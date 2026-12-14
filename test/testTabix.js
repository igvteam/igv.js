import "./utils/mockObjects.js"
import {loadIndex} from "../js/bam/indexFactory.js"
import FeatureFileReader from "../js/feature/featureFileReader.js"
import {assert} from 'chai'
import {createGenome} from "./utils/MockGenome.js"
import TextFeatureSource from "../js/feature/textFeatureSource.js"

suite("testTabix", function () {

    test("TBI index", async function () {

        const refID = 26,
            beg = 55369194,
            end = 55369443,
            indexPath = "test/data/tabix/refGene.hg19.bed.gz.tbi"
        const config = {}

        const tbiIndex = await loadIndex(indexPath, config)
        assert.ok(tbiIndex)

        const blocks = tbiIndex.chunksForRange(refID, beg, end)
        assert.equal(blocks.length, 1)
        assert.equal(1640062, blocks[0].minv.block)

    })

    test("TBI index - aliasing", async function () {

        // The data file is the first 135452 bytes (31 bgzip blocks, chromosome 1 to 8.88 Mb) of
        // https://raw.githubusercontent.com/igvteam/igv-data/refs/heads/main/data/test/tabix/sorted.genes.gtf.gz
        // and the index is the index of the whole file, so the query must end before the data does.
        const chr = "chr1",
            start = 0,
            end = 8000000

        const source = new TextFeatureSource({
                format: "gtf",
                url: "test/data/tabix/sorted.genes.head.gtf.gz",
                indexURL: "test/data/tabix/sorted.genes.gtf.gz.tbi"
            },
            createGenome('ucsc'))

        const visibilityWindow = end - start
        const features = await source.getFeatures({chr, start, end, visibilityWindow})
        assert.ok(features)

        // Verify features are in query range.  The features immediately before and after query range are returned by design
        const len = features.length
        assert.ok(len > 0)
        for (let i = 1; i < len - 1; i++) {
            const f = features[i]
            assert.ok(f.chr === "1" && f.end >= start && f.start <= end)
        }
    })


    test("CSI index", async function () {

        const refID = 0,
            beg = 1226000,
            end = 1227000,
            indexPath = "test/data/tabix/csi-test.vcf.gz.csi"

        const config = {}

        const csiIndex = await loadIndex(indexPath, config)
        assert.ok(csiIndex)

        const blocks = csiIndex.chunksForRange(refID, beg, end)
        assert.ok(blocks.length > 0)

    })

    test("CSI query - vcf", async function () {

        const chr = "chr1",
            beg = 1226000,
            end = 1227000

        const reader = new FeatureFileReader({
            format: "vcf",
            url: "test/data/tabix/csi-test.vcf.gz",
            indexURL: "test/data/tabix/csi-test.vcf.gz.csi"
        })

        await reader.readHeader()
        const features = await reader.readFeatures(chr, beg, end)
        assert.ok(features)

        // Verify features are in query range.  The features immediately before and after query range are returned by design
        const len = features.length
        assert.ok(len > 0)
        for (let i = 1; i < len - 1; i++) {
            const f = features[i]
            assert.ok(f.chr === chr && f.end >= beg && f.start <= end)
        }
    })

    test("CSI query - aliasing", async function () {

        const chr = "1",
            start = 1226000,
            end = 1227000

        const source = new TextFeatureSource({
                format: "vcf",
                url: "test/data/tabix/csi-test.vcf.gz",
                indexURL: "test/data/tabix/csi-test.vcf.gz.csi"
            },
            createGenome('ncbi'))

        const visibilityWindow = end - start
        const features = await source.getFeatures({chr, start, end, visibilityWindow})
        assert.ok(features)

        // Verify features are in query range.  The features immediately before and after query range are returned by design
        const len = features.length
        assert.ok(len > 0)
        for (let i = 1; i < len - 1; i++) {
            const f = features[i]
            assert.ok(f.chr === "chr1" && f.end >= start && f.start <= end)
        }
    })

})



