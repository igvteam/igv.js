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
    suite("trix large blocks", function () {

        const address = (n) => n.toString(16).toUpperCase().padStart(10, '0')

        // A run of terms nm_000000 ... larger than 2 * 64 kb
        const largeBlock = (prefix = "nm_") => {
            let ix = ""
            for (let i = 0; i < 10000; i++) {
                ix += `${prefix}${String(i).padStart(6, '0')} ID${i},1\n`
            }
            assert.isAbove(ix.length, 2 * 65536)
            return ix
        }

        async function searchAll(ix, ixx, expected) {
            const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trix"))
            try {
                const ixFile = path.join(dir, "test.ix")
                const ixxFile = path.join(dir, "test.ixx")
                fs.writeFileSync(ixFile, ix)
                fs.writeFileSync(ixxFile, ixx)
                const trix = new Trix(ixxFile, ixFile)
                for (const [term, id, count] of expected) {
                    const results = await trix.search(term)
                    assert.ok(results, term)
                    if (id) {
                        assert.equal(results.get(term)[0], id, term)
                    }
                    if (count) {
                        assert.equal(results.size, count, term)
                    }
                }
            } finally {
                fs.rmSync(dir, {recursive: true})
            }
        }

        test("first block", async function () {
            const block = largeBlock()
            const ix = block + "zzz1 ID_LAST,1\n"
            const ixx = `nm_00${address(0)}\nzzz1${address(block.length)}\n`
            await searchAll(ix, ixx, [["nm_000000", "ID0"], ["nm_009999", "ID9999"], ["zzz1", "ID_LAST"]])
        })

        // A search that reads the start of the block must not hide the rest of it from later searches
        test("search order", async function () {
            const block = largeBlock()
            const ix = block + "zzz1 ID_LAST,1\n"
            const ixx = `nm_00${address(0)}\nzzz1${address(block.length)}\n`
            await searchAll(ix, ixx, [["nm"], ["nm_009999", "ID9999"]])
        })

        test("last block", async function () {
            const first = "aaa1 ID_FIRST,1\n"
            const ix = first + largeBlock()
            const ixx = `aaa1${address(0)}\nnm_00${address(first.length)}\n`
            await searchAll(ix, ixx, [["aaa1", "ID_FIRST"], ["nm_000000", "ID0"], ["nm_009999", "ID9999"]])
        })

        // Index entries that are not in javascript string order
        test("unsorted index", async function () {
            const first = largeBlock("zeta_")
            const second = "abc ID_ABC,1\nabd ID_ABD,1\n"
            const ix = first + second
            const ixx = `zeta${address(0)}\nabc${address(first.length)}\n`
            await searchAll(ix, ixx, [["abd", "ID_ABD"], ["zeta_000005", "ID5"], ["zeta_009999", "ID9999"]])
        })

        // A prefix search returns all matching terms, including those in blocks with a key matching the prefix
        test("prefix search", async function () {
            const first = "aaa1 ID_FIRST,1\n"
            const block = largeBlock()
            const ix = first + block + "zzz1 ID_LAST,1\n"
            const ixx = `aaa1${address(0)}\nnm_00${address(first.length)}\nzzz1${address(first.length + block.length)}\n`
            await searchAll(ix, ixx, [["nm_00", undefined, 10000], ["nm", undefined, 10000], ["nm_0099", undefined, 100]])
            await searchAll(first + block, `aaa1${address(0)}\nnm_00${address(first.length)}\n`, [["nm_00", undefined, 10000]])
        })

        // Consecutive blocks with the same index key
        test("repeated key", async function () {
            const block = largeBlock()
            const half = block.indexOf("nm_005000")
            const ix = block + "zzz1 ID_LAST,1\n"
            const ixx = `nm_00${address(0)}\nnm_00${address(half)}\nzzz1${address(block.length)}\n`
            await searchAll(ix, ixx, [["nm_000001", "ID1"], ["nm_009999", "ID9999"], ["nm_00", undefined, 10000]])
        })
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

