import "./utils/mockObjects.js"
import {assert} from 'chai'
import fs from "fs"
import {createGenome} from "./utils/MockGenome.js"
import search, {parseLocusString, searchWebService} from "../js/search.js"
import FeatureSource from "../js/feature/featureSource.js"
import {searchFeatures} from "../js/searchFeatures.js"

const genome = createGenome()

suite("testSearch", function () {

    const browser = {
        genome: genome,

        tracks: [],

        config: {
            // This looks redundant, but its important for the test
            search: {
                type: "plain",
                url: 'https://igv.org/genomes/locus.php?genome=$GENOME$&name=$FEATURE$',
                coords: 0,
                chromosomeField: "chromosome",
                startField: "start",
                endField: "end",
                geneField: "gene",
                snpField: "snp"
            }
        },

        searchConfig: {
            type: "plain",
            url: 'https://igv.org/genomes/locus.php?genome=$GENOME$&name=$FEATURE$',
            coords: 0,
            chromosomeField: "chromosome",
            startField: "start",
            endField: "end",
            geneField: "gene",
            snpField: "snp"
        },

        isSoftclipped: () => false

    }

    test("locus strings", function () {
        const s1 = "chr1:100-200"
        const locus1 = parseLocusString(s1)
        assert.equal(locus1.chr, "chr1")
        assert.equal(locus1.start, 99)
        assert.equal(locus1.end, 200)


        // Single base
        const s3 = "1:100"
        const locus3 = parseLocusString(s3)
        assert.equal(locus3.chr, "1")
        assert.equal(locus3.start, 79)
        assert.equal(locus3.end, 120)

    })

    test("webservice", async function () {

        this.timeout(10000)

        // myc =>  chr8:127,735,434-127,742,951 (+), chr8:127,736,231-127,742,951 (+)
        const gene = "myc"
        const locus = await searchWebService(browser, gene, browser.searchConfig)
        assert.equal(locus.chr, "chr8")
        assert.equal(locus.start, 127735432)
        assert.equal(locus.end, 127742951)
    })

    test("search (main function)", async function () {

        this.timeout(10000)

        const s1 = "chr1:100-200"
        const s2 = "myc"
        const s3 = "muc1"

        const results = await search(browser, `${s1} ${s2} ${s3}`)

        const locus1 = results[0]
        assert.equal(locus1.chr, "chr1")
        assert.equal(locus1.start, 99)
        assert.equal(locus1.end, 200)
        assert.isUndefined(locus1.name)

        const locus2 = results[1]
        assert.equal(locus2.chr, "chr8")
        assert.equal(locus2.start, 127735432)
        assert.equal(locus2.end, 127742951)
        assert.equal(locus2.name, 'MYC')

        const locus3 = results[2]
        assert.equal(locus3.chr, "chr1")
        assert.equal(locus3.start, 155185822)
        assert.equal(locus3.end, 155192916)
        assert.equal(locus3.name, 'MUC1')
    })

    test("search name with spaces from bed file", async function () {

        const config = {
            format: "bed",
            delimiter: "\t",
            url: "test/data/bed/names_with_spaces.bed",
            indexed: false,
            searchable: true
        }
        const featureSource = FeatureSource(config)
        await featureSource.getFeatures({chr: "1", start: 0, end: Number.MAX_SAFE_INTEGER})

        const mockBrowser = {
            genome: {
                loadChromosome: async (chr) => {
                    return "chr1" === chr ? {name: chr, bpLength: Number.MAX_SAFE_INTEGER} : undefined
                },
                getChromosomeName: (chr) => chr,
                getChromosome: (chr) => {
                    return "chr1" === chr ? {name: chr, bpLength: Number.MAX_SAFE_INTEGER} : undefined
                },
                getManeTranscript() {
                    return null
                }
            },
            tracks: [{
                featureSource: featureSource,
                searchable: true,
                search: (term) => featureSource.search(term)
            }]
        }

        const found = await search(mockBrowser, "kan2 marker")
        assert.equal(found.length, 1)
        const locus = found[0]
        assert.equal(locus.chr, "chr1")
        assert.equal(locus.start, 1849)
        assert.equal(locus.end, 2665)
        assert.equal(locus.name, 'KAN2 MARKER')

        assert.ok(found)
    })


    /**
     * Searchable non-indexed tracks build their name index when the file is read.  Search must work before the
     * track is first drawn, e.g. for an initial locus.  See issue #2105
     */
    test("search non-indexed searchable track", async function () {

        const featureSource = FeatureSource({
            url: "test/data/bed/myc.refgene",
            format: "refgene",
            searchable: true
        }, genome)
        const track = {
            searchable: true,
            featureSource,
            search: name => featureSource.search(name)
        }
        const trackBrowser = {genome, tracks: [track], config: {search: false}}

        const feature = await searchFeatures(trackBrowser, "MYC")
        assert.ok(feature)
        assert.equal(feature.chr, "chr8")
        assert.equal(feature.start, 127735433)
    })

    test("search non-indexed searchable track with missing file", async function () {

        const featureSource = FeatureSource({
            url: "test/data/bed/doesNotExist.refgene",
            format: "refgene",
            searchable: true
        }, genome)

        assert.isUndefined(await featureSource.search("MYC"))
    })

    test("webservice not-found results are cached", async function () {

        const searchConfig = {type: "plain", url: "test/data/search_$FEATURE$.tmp.txt", coords: 0}
        const file = "test/data/search_NOSUCHGENE.tmp.txt"
        fs.writeFileSync(file, "")   // Empty response => not found
        try {
            assert.isUndefined(await searchWebService(browser, "nosuchgene", searchConfig))
        } finally {
            fs.unlinkSync(file)
        }

        // Response file is gone, a second request would throw.  Expect the cached miss instead.
        assert.isUndefined(await searchWebService(browser, "nosuchgene", searchConfig))
    })

    test("search non-indexed searchable track, genome without chromosomeNames", async function () {

        // Genome with no chromosome list, only the chromosome loaded for the initial locus
        const sparseGenome = createGenome()
        sparseGenome.chromosomeNames = undefined
        sparseGenome.chromosomes = new Map([["chr1", sparseGenome.chromosomes.get("chr1")]])

        const featureSource = FeatureSource({
            url: "test/data/bed/myc.refgene",
            format: "refgene",
            searchable: true
        }, sparseGenome)

        const feature = await featureSource.search("MYC")
        assert.ok(feature)
        assert.equal(feature.chr, "chr8")
    })

    test("search prefers main chromosomes", async function () {

        // The scaffold copy of GENE1 is the longest.  GENE2 is only on scaffolds.
        const lines = [
            ["1", 1000, 2000, "GENE1"],
            ["1", 1000, 3000, "GENE1"],
            ["1", 1000, 1500, "GENE1"],
            ["chr1_fix", 1000, 5000, "GENE1"],
            ["chr1_fix", 1000, 5000, "GENE2"],
            ["chr2_alt", 1000, 6000, "GENE2"],
            ["chrM", 1000, 2500, "GENE3"],
            ["1", 1000, 1300, "GENE3"],
            ["chr1_fix", 1000, 9000, "GENE3"]
        ]

        // The file uses an alias for chr1.  chrM is not in the whole genome view, but is not a scaffold: the copy of
        // GENE3 there is longer than the one on chr1.
        const genome = {
            wgChromosomeNames: ["chr1", "chr2"],
            chromosomeNames: ["chr1", "chr2", "chrM", "chr1_fix", "chr2_alt"],
            getChromosomeName: (chr) => chr === "1" ? "chr1" : chr,
            getAliasRecord: async () => undefined,
            getChromosome: (chr) => ({name: chr, bpLength: 10000})
        }

        // Result should not depend on order
        for (const ordered of [lines, lines.slice().reverse()]) {

            const bed = ordered.map(tokens => tokens.join("\t")).join("\n")
            const fileSource = FeatureSource({url: "data:," + encodeURIComponent(bed), format: "bed"}, genome)
            const features = ordered.map(([chr, start, end, name]) => ({chr, start, end, name}))
            const staticSource = FeatureSource({features}, genome)

            for (const source of [fileSource, staticSource]) {
                const gene1 = await source.search("GENE1")
                assert.equal(genome.getChromosomeName(gene1.chr), "chr1")
                assert.equal(gene1.end, 3000)
                const gene2 = await source.search("GENE2")
                assert.equal(gene2.chr, "chr2_alt")
                const gene3 = await source.search("GENE3")
                assert.equal(gene3.chr, "chrM")
            }
        }
    })
})
