import "./utils/mockObjects.js"
import FeatureSource from "../js/feature/featureSource.js"
import FeatureFileReader from "../js/feature/featureFileReader.js"
import {assert} from 'chai'
import InteractionTrack from "../js/feature/interactionTrack.js"
import {createGenome} from "./utils/MockGenome.js"

const genome = createGenome()

suite("testBedpe", function () {

    test("No header line -- column 7 score", async function () {
        const chr = "chr12"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/GSM1872886_GM12878_CTCF_PET.bedpe.txt',
                format: 'bedpe'
            },
            genome
        )


        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 3)

        for (let f of features) {
            assert.ok(!isNaN(f.score))
        }
    })

    test("Header line -- no pound -- column 7 score all '.'", async function () {
        const chr = "chr9"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/hiccups_loops.bedpe',
                format: 'bedpe'
            },
            genome
        )


        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 5)

        for (let f of features) {
            assert.ok(isNaN(f.value))
        }
    })

    test("Multiple header lines -- column 8 score", async function () {
        const chr = "chr1"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/inter_chr_simulated.bedpe',
                format: 'bedpe'
            },
            genome
        )


        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 11)

        for (let f of features) {
            assert.ok(f.name)
            assert.ok(!isNaN(f.score))
        }
    })

    test("10X SV", async function () {
        const chr = "chr1"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/sv_calls.10X.bedpe',
                format: 'bedpe'
            },
            genome
        )


        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 6)
        for (let f of features) {
            assert.ok(f.name)
            assert.ok(f.score > 0)
        }
    })


    test("10X Large SVs", async function () {
        const chr = "chr1"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/large_sv_calls.10X.bedpe',
                format: 'bedpe'
            },
            genome
        )


        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 2)

        const extras = features[0].extras
        assert.equal(extras.length, 2)
    })

    test("Inter chr", async function () {

        const reader = new FeatureFileReader({
            format: 'bedpe',
            url: 'test/data/bedpe/inter_chr_simulated.bedpe'
        })


        const features = await reader.loadFeaturesNoIndex()
        assert.equal(features.length, 17)   // 5 intra + 6 (x2) inter

        // Test complementary trvotfd
        const chr1Y = features.filter(f => f.chr1 === "chr1" && f.chr2 === "chrY")
        assert.equal(chr1Y.length, 2)
        if (chr1Y[0].chr === "chr1") {
            assert.equal(chr1Y[1].chr, "chrY")
        } else {
            assert.equal(chr1Y[0].chr, "chrY")
        }

    })

    test("interact example 1", async function () {
        const chr = "chr12"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/interactExample1.txt',
                format: 'interact'
            },
            genome
        )

        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 4)
        for (let f of features) {
            assert.ok(f.name)
            assert.equal(f.score, 0)
            assert.ok(f.value > 0)
        }
    })

    test("longrange", async function () {
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/longrange.txt',
                format: 'longrange'
            },
            genome
        )

        const features = await featureSource.getFeatures({chr: "chr1", start: 0, end: Number.MAX_SAFE_INTEGER})
        assert.equal(features.length, 3)

        assert.equal(features[0].start2, 817868)
        assert.equal(features[0].end2, 818368)
        assert.deepEqual(features.map(f => f.score), [1, 0.017371, undefined])
    })

    test("longrange track -- lines with and without a score", async function () {
        const browser = {genome, on: () => {}, off: () => {}}
        const track = new InteractionTrack({url: 'test/data/bedpe/longrange.txt', format: 'longrange'}, browser)

        // The last line has no score, put it first
        const features = (await track.getFeatures("chr1", 0, Number.MAX_SAFE_INTEGER)).reverse()
        track.hasValue = undefined
        track.featureSource = {getFeatures: async () => features}
        await track.getFeatures("chr1", 0, Number.MAX_SAFE_INTEGER)
        assert.isTrue(track.hasValue)

        assert.deepEqual(track.doAutoscale(features), {min: 0, max: 1})
    })

    test("longrange track -- whole genome features, maximum score 1", async function () {
        const browser = {genome, on: () => {}, off: () => {}}
        const track = new InteractionTrack({url: 'test/data/bedpe/longrange.txt', format: 'longrange'}, browser)
        const features = await track.getFeatures("chr1", 0, Number.MAX_SAFE_INTEGER)

        const source = {genome, maxWGCount: 10000, getWGFeatures: track.featureSource.getWGFeatures}
        assert.equal(source.getWGFeatures({chr1: features}).length, 3)

        // More features than maxWGCount
        source.maxWGCount = 2
        assert.isAtMost(source.getWGFeatures({chr1: features}).length, 3)

        // A negative score
        assert.equal(source.getWGFeatures({chr1: [Object.assign({}, features[0], {score: -1})]}).length, 1)
    })

    test("alias", async function () {
        const chr = "12"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/interactExample1.txt',
                format: 'interact'
            },
            createGenome('ncbi')
        )

        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 4)
        for (let f of features) {
            assert.ok(f.name)
            assert.equal(f.score, 0)
            assert.ok(f.value > 0)
        }
    })


    test("hiccups (old format)", async function () {
        const chr = "chr1"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                url: 'test/data/bedpe/sv_calls.10X.bedpe',
                format: 'bedpe'
            },
            genome
        )


        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 6)
        for (let f of features) {
            assert.ok(f.name)
            assert.ok(f.score > 0)
        }
    })

    test("hiccups (ENCODE tsv)", async function () {
        const chr = "chr9"
        const start = 1
        const end = Number.MAX_SAFE_INTEGER
        const featureSource = FeatureSource({
                format: 'bedpe',
                url: 'test/data/bedpe/hiccups_encode.tsv'
            },
            genome
        )

        await featureSource.getHeader()
        const features = await featureSource.getFeatures({chr, start, end})
        assert.ok(features)
        assert.equal(features.length, 2)
    })
})
