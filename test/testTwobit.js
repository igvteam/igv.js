import "./utils/mockObjects.js"
import {assert} from 'chai'
import TwobitSequence from "../js/genome/twobit.js"
import BPTree from "../js/bigwig/bpTree.js"
import bundledAmbiguityCodes from "../js/genome/ambiguityCodes.js"


suite("testTwobit", function () {

    test("twobit", async function () {

        const expectedSequence = "NNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNNACTCTATCTATCTATCTATCTATCTTTTT" +
            "CCCCCCGGGGGGagagagagactc tagcatcctcctacctcacNNacCNctTGGACNCcCaGGGatttcNNNcccNNCCNCgN"

        const url = "test/data/twobit/foo.2bit"
        const twobit = new TwobitSequence({twoBitURL: url})
        const start = 5
        const end = 100
        const seqString = await twobit.readSequence("chr1", start, end)
        // assert.equal(seqString.length, end - start)
        assert.equal(seqString, expectedSequence.substring(start, end))
    })


    // A read starting where a block of "N"s ends, the later blocks of "N"s must still be recognized
    test("twobit read from end of N block", async function () {

        const expectedSequence = "ACTCTATCTATCTATCTATCTATCTTTTTCCCCCCGGGGGGagagagagactctagcatcctcctacctcacNNacCNctTGGACNCcCaGGGatttcNNNcccNNCCNCgN"

        const twobit = new TwobitSequence({twoBitURL: "test/data/twobit/foo.2bit"})
        assert.equal(await twobit.readSequence("chr1", 47, 159), expectedSequence)
    })

    test("twobit reads starting within a mask and at the end of an N block", async function () {
        const twobit = new TwobitSequence({twoBitURL: "test/data/twobit/foo.2bit"})
        assert.equal(await twobit.readSequence("chr1", 116, 136), "cacNNacCNctTGGACNCcC")
        assert.equal(await twobit.readSequence("chr1", 121, 141), "acCNctTGGACNCcCaGGGa")
    })

    // The table places an "R" at chr1:11 (1-based), replacing an "N", and a "Y" at chr1:50, which is a "T" and is
    // not replaced
    test("twobit with ambiguity table", async function () {

        const twobit = new TwobitSequence({
            twoBitURL: "test/data/twobit/foo.2bit",
            twoBitAmbiguityURL: "test/data/twobit/foo.ambiguity.tsv"
        })
        assert.equal(await twobit.readSequence("chr1", 5, 15), "NNNNNRNNNN")
        assert.equal(await twobit.readSequence("chr1", 10, 11), "R")
        assert.equal(await twobit.readSequence("chr1", 5, 10), "NNNNN")   // end is exclusive
        assert.equal(await twobit.readSequence("chr1", 11, 16), "NNNNN")
        assert.equal(await twobit.readSequence("chr1", 45, 52), "NNACTCT")
    })

    // Tables bundled for hg38 and hg19 are used when the reference has no table, or its table fails to load.  Their
    // positions are far beyond the local 2bit files, so tables for two made-up genome ids are added for the test.
    // Position 21 (1-based) of chr1 is an "N" in foo.2bit, and is not in foo.ambiguity.tsv.
    test("twobit with bundled ambiguity table", async function () {

        const url = "test/data/twobit/foo.2bit"
        bundledAmbiguityCodes.testGenome = [["chr1", 21, "B"]]
        bundledAmbiguityCodes.otherTestGenome = [["chr1", 21, "R"]]
        try {
            let twobit = new TwobitSequence({id: "testGenome", twoBitURL: url})
            assert.equal(await twobit.readSequence("chr1", 15, 25), "NNNNNBNNNN")

            // No table for this genome id, or no id
            twobit = new TwobitSequence({id: "other", twoBitURL: url})
            assert.equal(await twobit.readSequence("chr1", 15, 25), "NNNNNNNNNN")
            twobit = new TwobitSequence({twoBitURL: url})
            assert.equal(await twobit.readSequence("chr1", 15, 25), "NNNNNNNNNN")

            // The reference's table fails to load: the bundled table is used and no failure is recorded
            twobit = new TwobitSequence({id: "testGenome", twoBitURL: url, twoBitAmbiguityURL: "test/data/twobit/missing.ambiguity.tsv"})
            assert.equal(await twobit.readSequence("chr1", 15, 25), "NNNNNBNNNN")
            assert.equal(twobit.loadFailures.length, 0)

            // A table that loads is used rather than the bundled one
            twobit = new TwobitSequence({id: "testGenome", twoBitURL: url, twoBitAmbiguityURL: "test/data/twobit/foo.ambiguity.tsv"})
            assert.equal(await twobit.readSequence("chr1", 15, 25), "NNNNNNNNNN")
            assert.equal(await twobit.readSequence("chr1", 10, 11), "R")

            // Each genome id has its own table
            twobit = new TwobitSequence({id: "otherTestGenome", twoBitURL: url})
            assert.equal(await twobit.readSequence("chr1", 15, 25), "NNNNNRNNNN")
        } finally {
            delete bundledAmbiguityCodes.testGenome
            delete bundledAmbiguityCodes.otherTestGenome
        }

        // The tables that ship
        assert.sameMembers(Object.keys(bundledAmbiguityCodes), ["hg38", "hg19"])
        assert.deepInclude(bundledAmbiguityCodes.hg38, ["chr3", 16902883, "B"])
        assert.deepInclude(bundledAmbiguityCodes.hg19, ["chr3", 60830763, "R"])
    })

    /**
     * The 2bit file is a pruned copy of
     * https://raw.githubusercontent.com/igvteam/igv-data/refs/heads/main/data/test/twobit/GCF_000002655.1.2bit
     * (7.8 MB).  It is a valid 2bit file with the same 8 sequences, each cut short: NC_007194.1 to its first
     * 20,000 bases, the others to their first 10,000, with the N and mask blocks clipped to match.  The .bpt
     * file is the original index with the file offsets rewritten for the pruned file.
     */
    test("twobit metadata", async function () {
        const url = "test/data/twobit/GCF_000002655.1.pruned.2bit"
        const twobit = new TwobitSequence({twoBitURL: url})
        await twobit.init()
        const sequenceRecord = await twobit.getSequenceRecord("NC_007196.1")
        assert.deepEqual(sequenceRecord.dnaSize, 10000)
    })


    /**
     * The file is a pruned copy of
     * https://raw.githubusercontent.com/igvteam/igv-data/refs/heads/main/data/test/twobit/GCA_004363605.1.2bit.bpt
     * (29 MB, 1243540 keys in a tree 3 levels deep).  The header is unchanged.  The root and each second level node
     * keep 2 of their children, the one on the search path for the key below and a sibling next to it, with the
     * child offsets rewritten.  The 4 leaf nodes, 1024 keys, are unchanged.
     */
    test("twobit .bpt index", async function () {

        const url = "test/data/twobit/GCA_004363605.1.pruned.2bit.bpt"
        const bpTree = await BPTree.loadBpTree(url, {}, 0)
        assert.ok(bpTree)

        assert.equal(256, bpTree.header.blockSize);
        assert.equal(15, bpTree.header.keySize);
        assert.equal(8, bpTree.header.valSize);

        const result = await bpTree.search("RJWJ011179649.1")
        assert.ok(result)


    })

    test("twobit w bpt", async function () {

        // Read from the original file.  Includes a masked (lower case) block
        const expectedSequence = "TACTGCTTGGTCCTGcttggagaggaggagggaagGGACA"

        const url = "test/data/twobit/GCF_000002655.1.pruned.2bit"
        const bptUrl = "test/data/twobit/GCF_000002655.1.pruned.2bit.bpt"
        const twobit = new TwobitSequence({twoBitURL: url, twoBitBptURL: bptUrl})
        const chr = "NC_007194.1"
        const start = 12088
        const end = 12128
        const seqString = await twobit.readSequence(chr, start, end)
        assert.equal(seqString, expectedSequence)



    })


})