import "./utils/mockObjects.js"
import {assert} from 'chai'
import FastaSequence from "../js/genome/indexedFasta.js"
import NonIndexedFasta from "../js/genome/nonIndexedFasta.js"

suite("testFasta", function () {

    test("FastaSequence - Test getSequence", async function () {

        this.timeout(100000)

        const fasta = new FastaSequence({
            "fastaURL": "https://igv.org/genomes/data/hg19/hg19.fasta",
            "indexURL": "https://igv.org/genomes/data/hg19/hg19.fasta.fai",
            }
        )
        await fasta.init()

        // Note -- coordinates are UCSC style
        // chr22:29565177-29565216
        const sequence = await fasta.readSequence("chr22", 29565176, 29565216)
        const expectedSeqString = "CTTGTAAATCAACTTGCAATAAAAGCTTTTCTTTTCTCAA"
        const seqString = sequence.toUpperCase()
        assert.equal(seqString, expectedSeqString)

        const noSSequence = await fasta.readSequence("noSuchChr", 0, 10)
        assert.equal(null, noSSequence)

    })

    test("FastaSequence - Non-indexed fasta", async function () {

        const expectedSeqString = "tgactgcaacgggcaatatgtctctgtgtggattaaaaaaagagtgtctgatagcagcttctgaactggt"

        const fasta = new NonIndexedFasta({
                fastaURL: "test/data/fasta/ecoli_out.padded.fasta"
            }
        )
        await fasta.init()
        const sequence = await fasta.getSequence("NC_000913_bb", 30, 100)
        assert.equal(sequence, expectedSeqString)
    })

    test("FastaSequence - Leading comment lines", async function () {

        const fasta = new NonIndexedFasta({
            fastaURL: "test/data/fasta/comments.fasta"
        })
        await fasta.init()

        // No extra "undefined" chromosome from the comment lines
        assert.deepEqual(fasta.chromosomeNames, ["chr1", "chr2"])
        assert.equal(fasta.chromosomes.get("chr1").bpLength, 20)
        assert.equal(await fasta.getSequence("chr1", 0, 20), "ACGTACGTACGGGTTTAAAC")
        assert.equal(await fasta.getSequence("chr2", 0, 8), "TTTTGGGG")
    })

    test("FastaSequence - Leading blank lines", async function () {

        // Empty lines, and lines of only whitespace
        const fasta = new NonIndexedFasta({
            fastaURL: "data:application/octet-stream;base64," + btoa("\n  \n\t\r\n>chr1\nACGT\n")
        })
        await fasta.init()

        assert.deepEqual(fasta.chromosomeNames, ["chr1"])
        assert.equal(await fasta.getSequence("chr1", 0, 4), "ACGT")
    })

    /**
     * Test "old" syntax partial fasta (pre multi-locus support)
     */
    test("FastaSequence - Test partial fasta", async function () {
        // >chr1:1000001-1000025
        // GGGCACAGCCTCACCCAGGAAAGCA

        const fasta = new NonIndexedFasta({
            fastaURL: "test/data/fasta/sliced.fasta"
        })
        await fasta.init()

        let expected = "GGGCACAGCCTCACCCAGGAAAGCA"
        let seq = await fasta.getSequence("chr1", 1000000, 1000025)
        assert.equal(seq, expected)


        // Off left side
        expected = "*****GGGCA"
        seq = await fasta.getSequence("chr1", 999995, 1000005)
        assert.equal(seq, expected)

        // way....   Off left side
        expected = undefined

        seq = await fasta.getSequence("chr1", 10, 20)
        assert.equal(seq, expected)

        // length token
        const chr1 = fasta.chromosomes.get("chr1")
        assert.equal(chr1.bpLength, 249250621)

    })


    /**
     * Test multi-locus sliced fasta wiht 2 sequences on chr1
     */
    test("FastaSequence - Test mutli-slice partial fasta", async function () {

        // >chr1:2000001-2000025 @len=249250621
        // TTTGCTGAGGATTGGGCTTGGGTAC
        // >chr3:2000001-2000025 @len=198022430
        // TTTGCTGAGGATTGGGCTTGGGTAC
        // >chr1:1000001-1000025 @len=249250621
        // GGGCACAGCCTCACCCAGGAAAGCA

        const fasta = new NonIndexedFasta({
            fastaURL: "test/data/fasta/sliced2.fasta"
        })
        await fasta.init

        let expected = "GGGCACAGCCTCACCCAGGAAAGCA"
        let seq = await fasta.getSequence("chr1", 1000000, 1000025)
        assert.equal(seq, expected)


        // Off left side
        expected = "*****GGGCA"
        seq = await fasta.getSequence("chr1", 999995, 1000005)
        assert.equal(seq, expected)

        // way....   Off left side
        expected = undefined

        seq = await fasta.getSequence("chr1", 10, 20)
        assert.equal(seq, expected)

        expected = "TTTGCTGAGGATTGGGCTTGGGTAC"
        seq = await fasta.getSequence("chr1", 2000000, 2000025)
        assert.equal(seq, expected)


        // Off left side
        expected = "*****TTTGC"
        seq = await fasta.getSequence("chr1", 1999995, 2000005)
        assert.equal(seq, expected)

        const chr1 = fasta.chromosomes.get("chr1")
        assert.equal(chr1.bpLength, 249250621)


    })


})