import "./utils/mockObjects.js"
import {assert} from 'chai'
import fs from 'fs'
import os from 'os'
import path from 'path'
import Trix from "../js/bigwig/trix.js"
import BWReader from "../js/bigwig/bwReader.js"

suite("ucsc utilities", function () {

    test("trix", async function () {

        this.timeout(200000)
        const ixFile = "test/data/bb/ixIxx/GCF_000009045.1_ASM904v1.ncbiGene.ix"
        const ixxFile = "test/data/bb/ixIxx/GCF_000009045.1_ASM904v1.ncbiGene.ixx"
        const trix = new Trix(ixxFile, ixFile)
        const results = await trix.search("ykoX")
        assert.ok(results)

        const exactMatches = results.get('ykox')
        assert.ok(exactMatches)
        assert.ok(exactMatches[0].startsWith('NP_389226.1'))
        console.log(results)

        const nomatches = await trix.search("zzzz");
        assert.isUndefined(nomatches);
    })

    // Index blocks can be larger than 64 kb, all terms in the block should be found.
    test("trix large block", async function () {

        let ix = ""
        for (let i = 0; i < 10000; i++) {
            ix += `nm_${String(i).padStart(6, '0')} ID${i},1\n`
        }
        const nextBlock = ix.length
        assert.isAbove(nextBlock, 2 * 65536)
        ix += "zzz1 ID_LAST,1\n"
        const address = (n) => n.toString(16).toUpperCase().padStart(10, '0')
        const ixx = `nm_00${address(0)}\nzzz1${address(nextBlock)}\n`

        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trix"))
        try {
            const ixFile = path.join(dir, "test.ix")
            const ixxFile = path.join(dir, "test.ixx")
            fs.writeFileSync(ixFile, ix)
            fs.writeFileSync(ixxFile, ixx)
            const trix = new Trix(ixxFile, ixFile)
            for (const [term, id] of [["nm_000000", "ID0"], ["nm_009999", "ID9999"], ["zzz1", "ID_LAST"]]) {
                const results = await trix.search(term)
                assert.ok(results, term)
                assert.equal(results.get(term)[0], id)
            }
        } finally {
            fs.rmSync(dir, {recursive: true})
        }
    })

    test("test gene bb extra index search", async function () {

        const config = {
            url: "test/data/bb/GCF_000009045.1_ASM904v1.ncbiGene.bb",
            format: "bigbed",
            searchTrix: "test/data/bb/ixIxx/GCF_000009045.1_ASM904v1.ncbiGene.ix"
        }

        const bbReader = new BWReader(config)

        // Search by name, which is the index parameter, does not require trix
        const name = 'NP_389226.1'
        const f = await bbReader.search(name)
        assert.equal(f.name.toLowerCase(), name.toLowerCase())


        // Search by alternate name,  does require trix
        const name2 ='ykoX'
        const f2 = await bbReader.search(name2)
        assert.equal(f2.name2.toLowerCase(), name2.toLowerCase())

    })




})

