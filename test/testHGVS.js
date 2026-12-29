import "./utils/mockObjects.js"
import {HGVS} from "../js/genome/hgvs.js"
import {assert} from 'chai'
import Genome from "../js/genome/genome.js"
import {getTrack} from "../js/trackFactory.js"
import search from "../js/search.js"
import fs from "fs"

// The data files are extracts of the hg38 files igv.js reads for HGVS, for the genes used in these tests.  See
// test/data/hgvs/readme.txt
const dataDir = "test/data/hgvs/"

const genomeConfig = {
    "id": "hg38",
    "name": "Human (hg38), HGVS test extract",
    "fastaURL": dataDir + "hg38.fa",
    "indexed": false,
    "aliasURL": dataDir + "hg38_alias.tab",
    "chromSizesURL": "test/data/genomes/hg38.chrom.sizes",
    "maneBbURL": dataDir + "mane.bb",
    "maneTrixURL": dataDir + "mane.ix",
    "rsdbURL": dataDir + "refSeqHistorical.bb",
    "refseqDiffURL": dataDir + "ncbiRefSeqGenomicDiff.bb",
    "chromosomeOrder": "chr1,chr2,chr3,chr4,chr5,chr6,chr7,chr8,chr9,chr10,chr11,chr12,chr13,chr14,chr15,chr16,chr17,chr18,chr19,chr20,chr21,chr22,chrX,chrY"
}

const refseqTrack = {
    "name": "Refseq All",
    "format": "refgene",
    "url": dataDir + "ncbiRefSeq.txt",
    "indexed": false
}

const browser = {
    genome: await Genome.createGenome(genomeConfig)
}
const track = getTrack("annotation", refseqTrack, browser)
browser.tracks = [track]
await track.getFeatures("chr1", 0, 1000000000)  // Pre-load features

/**
 * Return a browser that finds only the given copy of a transcript.  Some transcripts are also on patch scaffolds.
 */
async function transcriptBrowser(accession, chr, start = 0, end = Number.MAX_SAFE_INTEGER) {
    const features = await track.getFeatures(chr, start, end)
    const transcript = features.find(f => Object.values(f).includes(accession))
    return {genome: browser.genome, tracks: [{searchable: true, search: async () => transcript}]}
}

/**
 * Search for an HGVS notation, using the copy of its transcript on the given chromosome.
 */
async function searchOn(chr, hgvs) {
    return HGVS.search(hgvs, await transcriptBrowser(hgvs.split(/[(:]/)[0], chr))
}

suite("testHGVS", function () {

    test("isValid", function () {
        assert.isOk(HGVS.isValidHGVS("NC_000017.11:g.7579472C>G"))
        assert.isOk(HGVS.isValidHGVS("NC_000017.11:g.7579472"))
        assert.isOk(HGVS.isValidHGVS("NM_000546.5:c.215C>G"))
        assert.isOk(HGVS.isValidHGVS("ENST00000380152.6:c.215C>G"))
        assert.isOk(HGVS.isValidHGVS("NR_046018.2:n.100"))
        assert.isOk(HGVS.isValidHGVS("NR_046018.2:n.100A>G"))
        assert.isNotOk(HGVS.isValidHGVS("Invalid_HGVS_String"))
        assert.isNotOk(HGVS.isValidHGVS("No_Colon_Or_Type"))
    })

    test("genome search", async function () {

        this.timeout(20000)

        let hgvs = "NC_000017.11:g.7579472C>G"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        let result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr17")
        assert.equal(result.start, 7579471)

        // From UCSC tests
        // chr1	11850845	11867218	NC_000001.11:g.11850846_11867218dup16373	0	+
        hgvs = "NC_000001.11:g.11850846_11867218dup16373"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 11850845)

        // chr1	16782350	17359598	NC_000001.11:g.16782351_17359598del577248	0	+
        hgvs = "NC_000001.11:g.16782351_17359598del577248"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 16782350)

        // chr1	35570363	35656664	NC_000001.11:g.35570364_35656664dup86301	0	+
        hgvs = "NC_000001.11:g.35570364_35656664dup86301"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 35570363)

    })

    test("coding search", async function () {

        this.timeout(20000)

        let hgvs = "NM_000546.6(TP53):c.815T>G"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        let result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr17")
        assert.equal(result.start, 7673804)
    })

    test("search in introns", async function () {

        this.timeout(20000)

        // Adapted from UCSC tests
        // chr1	11256193	11256194	NM_004958.3(MTOR):c.505-2A>G	0	-
        let hgvs = "ENST00000361445.9:c.505-2A>G"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        let result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 11256193)

        // Requires searching browser tracks
        hgvs = "NM_004958.4(MTOR):c.505-2A>G"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 11256193)


        // chr1	11966984	11966985	NM_000302.3(PLOD1):c.1651-2delA	0	+
        hgvs = "ENST00000196061.5:c.1651-2delA"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 11966984)

        // chr1	40257002	40257003	NM_005857.4(ZMPSTE24):c.-211-1058C>G	0	+
        hgvs = "ENST00000372759.4:c.-211-1058C>G"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 40257002)

        // chr1	40073531	40073535	NM_000310.3(PPT1):c.*526_*529delATCA	0	-
        hgvs = "ENST00000642050.2:c.*526_*529delATCA"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 40073531)
    })

    // SHANK3 transcript NM_001372044.2 has 39 coding bases, c.1528_1566, that are missing from hg38 (igv issue #1950).
    // The expected position of c.5020 is from VariantValidator.
    test("transcript gaps", async function () {

        this.timeout(20000)

        const shank3 = await transcriptBrowser("NM_001372044.2", "chr22", 50672822, 50733212)
        const start = async (hgvs) => (await HGVS.search(hgvs, shank3))?.start

        assert.equal(await start("NM_001372044.2:c.5020C>G"), 50730910)
        // Last base before the gap, first base in the gap, first base after the gap
        assert.equal(await start("NM_001372044.2:c.1527"), 50695045)
        assert.isUndefined(await start("NM_001372044.2:c.1528"))
        assert.equal(await start("NM_001372044.2:c.1567"), 50697556)
    })

    test("unaligned transcript start", async function () {

        this.timeout(20000)

        // RYBP, the first 213 bases of the transcript (c.-183_30) do not align to the genome
        const rybp = await transcriptBrowser("NM_012234.7", "chr3", 72374596, 72446623)
        assert.isNull(await HGVS.search("NM_012234.7:c.30", rybp))
        assert.equal((await HGVS.search("NM_012234.7:c.31", rybp)).start, 72446622)
        assert.equal((await HGVS.search("NM_012234.7:n.214", rybp)).start, 72446622)
    })

    // UTR positions are counted along the exons.  The TP53 5' UTR is split by an intron between c.-29 and c.-28.
    test("utr", async function () {

        this.timeout(20000)

        for (const [hgvs, position] of [
            ["NM_000546.6:c.*1C>G", 7669607],       // First base of the 3' UTR
            ["NM_000546.6:c.-29G>C", 7687376],      // Last base of exon 1
            ["NM_000546.6:c.-29+5G>C", 7687371]]) {
            const [ref, alt] = hgvs.endsWith("C>G") ? ['G', 'C'] : ['C', 'G']   // TP53 is on the - strand
            assert.equal(await HGVS.createHGVSAnnotation(browser.genome, "chr17", position, ref, alt), hgvs)
            assert.equal((await HGVS.search(hgvs, browser)).start, position)
        }
    })

    // Single nucleotide variants with GRCh38 positions (1-based) from the ClinVar variant_summary file, covering both
    // strands for each region of the transcript.
    test("clinvar positions", async function () {

        this.timeout(60000)

        for (const [hgvs, chr, position] of [
            // 5' UTR, on the far side of an intron from the coding sequence
            ["NM_000059.4:c.-40G>A", "chr13", 32315667],     // BRCA2 +
            ["NM_004985.5:c.-27C>T", "chr12", 25250766],     // KRAS -
            // 5' UTR intron
            ["NM_000059.4:c.-39-2A>G", "chr13", 32316420],   // BRCA2 +
            ["NM_007294.4:c.-20+13C>T", "chr17", 43125258],  // BRCA1 -
            // 3' UTR intron
            ["NM_000455.5:c.*16+10G>A", "chr19", 1226673],   // STK11 +
            ["NM_000256.3:c.*27-44C>A", "chr11", 47331760],  // MYBPC3 -
            // Downstream of a transcript gap
            ["NM_015691.5:c.1738C>T", "chrX", 10117422],     // WWC3 +
            ["NM_152503.8:c.1076A>G", "chr20", 37155091],    // MROH8 -
            ["NM_012234.7:c.*345G>A", "chr3", 72378041],     // RYBP -
            // Non-coding transcripts
            ["NR_046473.1:n.1050-132C>A", "chr14", 100836035],  // +
            ["NR_047574.1:n.452-10G>A", "chr3", 194589845],     // +, downstream of a gap
            ["NR_001566.3:n.408C>G", "chr3", 169764653]         // TERC -
        ]) {
            const result = await searchOn(chr, hgvs)
            assert.equal(result.chr, chr, hgvs)
            assert.equal(result.start, position - 1, hgvs)
            assert.equal(result.end, position, hgvs)
        }
    })

    // Each end of a range is mapped separately.  Ranges (1-based) are from the ClinVar variant_summary file.
    test("ranges", async function () {

        this.timeout(60000)

        for (const [hgvs, chr, start, end] of [
            // Intron to exon
            ["NM_000548.5:c.2356-1_2356delinsTT", "chr16", 2074199, 2074200],    // TSC2 +
            ["NM_007294.4:c.5278-35_5317del", "chr17", 43051078, 43051152],      // BRCA1 -
            // 5' UTR to coding
            ["NM_000179.3:c.-1_6delinsACCT", "chr2", 47783233, 47783239],        // MSH6 +
            // Coding to 3' UTR intron
            ["NM_000477.7:c.1825_*23+1delinsAAAAT", "chr4", 73420293, 73420322], // ALB +
            // Non-coding transcript
            ["NR_027928.2:n.3441-17_3441del", "chr22", 50571043, 50571060],
            // In a repeat, the name is of the position furthest along the transcript.  The location is left aligned
            ["NM_003073.5:c.363-14_363-3del", "chr22", 23800928, 23800939],      // SMARCB1 +
            // A deletion-insertion is not moved
            ["NM_003073.5:c.363-14_363-3delinsA", "chr22", 23800930, 23800941],
            // Upstream of a transcript on the - strand, which ends at 1997842.  n.-1 is the next base.  The deletion
            // is n.-7080 (2004922) to n.-1781 (1999623), left aligned by one base
            ["NR_002196.3(H19):n.-7080_-1781del", "chr11", 1999622, 2004921]
        ]) {
            const result = await searchOn(chr, hgvs)
            assert.equal(result.chr, chr, hgvs)
            assert.equal(result.start, start - 1, hgvs)
            assert.equal(result.end, end, hgvs)
        }

        // An uncertain range can not be located
        assert.isOk((await HGVS.search("NM_000546.6:c.96+?_97-?del", browser)).message)
        assert.isOk((await HGVS.search("NC_000017.11:g.7676154_?del", browser)).message)
    })

    // A substitution whose reference base differs from the genome is refused, the location is not the one intended.
    test("reference base", async function () {

        this.timeout(60000)

        // TP53 is on the - strand, the genome has G at chr17:7676154
        assert.equal((await HGVS.search("NM_000546.6:c.215C>G", browser)).start, 7676153)
        for (const hgvs of ["NM_000546.6:c.215G>C", "TP53:c.215G>C", "NC_000017.11:g.7676154C>G"]) {
            const result = await HGVS.search(hgvs, browser)
            assert.isOk(result.message, hgvs)
            assert.isUndefined(result.chr, hgvs)
        }

        // SHANK3, the transcript has C at c.1568 where the genome has T
        const shank3 = await transcriptBrowser("NM_001372044.2", "chr22", 50672822, 50733212)
        assert.equal((await HGVS.search("NM_001372044.2:c.1568C>G", shank3)).start, 50697557)
        // The same by gene symbol and without a version, the transcript found for it has the differences
        assert.equal((await HGVS.search("SHANK3:c.1568C>G", shank3)).start, 50697557)
        assert.equal((await HGVS.search("NM_001372044:c.5020C>G", shank3)).start, 50730910)
    })

    // The base after the end of a transcript is not in it, the notation is genomic.  TP53 ends at chr17:7687490.
    test("annotation past transcript end", async function () {

        this.timeout(20000)

        assert.isOk((await HGVS.createHGVSAnnotation(browser.genome, "chr17", 7687489, 'C', 'G')).startsWith("NM_000546.6:c.-142"))
        assert.include(await HGVS.createHGVSAnnotation(browser.genome, "chr17", 7687490, 'C', 'G'), ":g.7687491")
    })

    // An intronic offset is counted from the last (+) or first (-) base of an exon.  Any other position is refused.
    test("intron anchor", async function () {

        this.timeout(60000)

        // TP53, c.96 is the last base of an exon and c.97 the first base of the next
        assert.equal((await HGVS.search("NM_000546.6:c.96+1", browser)).start, 7676380)
        for (const hgvs of ["NM_000546.6:c.95+1", "NM_000546.6:c.98-2", "NM_000546.6:c.-30+5G>C"]) {
            const result = await HGVS.search(hgvs, browser)
            assert.isOk(result.message, hgvs)
            assert.isUndefined(result.chr, hgvs)
        }

        // A position upstream of the transcript is not in an exon, the offset is a plain count of bases
        assert.isOk((await HGVS.search("NM_000546.6:c.-300+200", browser)).chr)

        // PHF6, the coding sequence ends at the end of an exon.  ClinVar names the intron c.*1098+1
        assert.equal((await HGVS.search("NM_001015877.2:c.1098+1G>T", browser)).start, 134425330)
        assert.isOk((await HGVS.search("NM_001015877.2:c.*1098+1G>T", browser)).message)
    })

    // Each term of a search is located separately, and a pasted en dash is read as a minus sign.  A term that is
    // refused has a message
    test("search terms", async function () {

        this.timeout(60000)

        let messages = []
        let results = await search(browser, "NM_000546.6:c.215C>G NM_000546.6:c.97\u20132", messages)
        assert.equal(results.length, 2)
        assert.equal(results[0].start, 7676153)
        assert.equal(results[1].start, 7676273)
        assert.equal(messages.length, 0)

        // The protein change at the end of a ClinVar name is ignored
        results = await search(browser, "NM_000546.6(TP53):c.215C>G (p.Pro72Arg)", messages)
        assert.equal(results.length, 1)
        assert.equal(results[0].start, 7676153)

        results = await search(browser, "NM_000546.6:c.215G>C", messages)
        assert.isUndefined(results)
        assert.equal(messages.length, 1)

        // A sequence the genome does not have is not a result
        assert.isUndefined(await search(browser, "NC_999999.1:g.100"))
    })

    // The type of a notation is the one that follows the accession.  This one has a transcript that is not in the
    // test data, and a genomic position of another sequence further on.
    test("notation within a notation", async function () {
        assert.isNull(await HGVS.search("NM_019098.4:c.904-2824_1782-8208delins[KY923049.1:g.1_466]", browser))
        assert.equal((await HGVS.search("NM_000546.6:c.215_216delins[KY923049.1:g.1_466]", browser)).start, 7676152)
    })

    // BRAF has a MANE Select and a MANE Plus Clinical transcript, a gene symbol refers to MANE Select (V600E).
    test("gene symbol MANE Select", async function () {

        this.timeout(20000)

        assert.equal((await HGVS.search("BRAF:c.1799T>A", browser)).start, 140753335)
        assert.equal((await HGVS.search("NM_001374258.1:c.1919T>A", browser)).start, 140753335)
        assert.isOk((await HGVS.createHGVSAnnotation(browser.genome, "chr7", 140753335, 'A', 'T')).startsWith("NM_004333.6:c.1799"))
    })

    test("historical refseq", async function () {

        this.timeout(20000)

        // Adapted from UCSC tests
        // chr1	11256193	11256194	NM_004958.3(MTOR):c.505-2A>G	0	-
        let hgvs = "NM_004958.3(MTOR):c.505-2A>G"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        let result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 11256193)

        // chr1	11966984	11966985	NM_000302.3(PLOD1):c.1651-2delA	0	+
        hgvs = "NM_000302.3(PLOD1):c.1651-2delA"
        assert.isOk(HGVS.isValidHGVS(hgvs))
        result = await HGVS.search(hgvs, browser)
        assert.equal(result.chr, "chr1")
        assert.equal(result.start, 11966984)

        // Position confirmed with VariantValidator.  UCSC's older refSeqHistorical.bb file has the wrong coding start
        assert.equal((await HGVS.search("NM_000546.5:c.215C>G", browser)).start, 7676153)
    })

    test("create annotation", async function () {

        this.timeout(20000)
        
        // - strand gene, coding exon. Validated at ClinVar, genome location 17:7673596
        let expected = "NM_000546.6:c.932A>C"
        let hgvs = await HGVS.createHGVSAnnotation(browser.genome, "chr17", 7673595, 'T', 'G')
        assert.equal(hgvs, expected)

        // Validated at ClinVar, genome location 17:7666193
        expected = "NC_000017.11:g.7666193C>T"
        hgvs = await HGVS.createHGVSAnnotation(browser.genome, "chr17", 7666192, 'C', 'T')
        assert.equal(hgvs, expected)

        // + strand gene, intronic position.  Validated at ClinVar, genome location 17:7653504
        expected = "NM_001678.5:c.241+2T>C"
        hgvs = await HGVS.createHGVSAnnotation(browser.genome, "chr17", 7653503, 'T', 'C')
        assert.equal(hgvs, expected)

        // + strand gene, promoter region. Validated at ClinVar, genome location 10:87864254
        expected = "NM_000314.8:c.-216C>T"
        hgvs = await HGVS.createHGVSAnnotation(browser.genome, "chr10", 87864253, 'C', 'T')
        assert.equal(hgvs, expected)
    })


    // Names from the ClinVar variant_summary file with the location ClinVar gives them, chosen to cover each region
    // of a transcript (coding, UTR, intron), each kind of change, both strands, and transcripts with bases missing
    // from the genome.  The location of a deletion or duplication is the left aligned one of ClinVar's VCF fields.
    // Positions are 1-based.  The same table can be used to test other implementations.
    test("clinvar table", async function () {

        this.timeout(60000)

        const rows = fs.readFileSync(dataDir + "clinvar.tsv", "utf8").split("\n")
            .filter(line => line && !line.startsWith("#"))
            .map(line => line.split("\t"))
        assert.isAbove(rows.length, 500)

        const failures = []
        for (const [hgvs, chr, start, end] of rows) {
            const result = await HGVS.search(hgvs, browser)
            const found = result && result.chr ? `${result.chr}:${result.start + 1}-${result.end}` : String(result && result.message)
            if (found !== `${chr}:${start}-${end}`) {
                failures.push(`${hgvs} expected ${chr}:${start}-${end} found ${found}`)
            }
        }
        assert.deepEqual(failures, [])
    })

    // The notation IGV shows for a base, searched for, must lead back to that base.  This is checked for every
    // exon base of the MANE transcripts in the test data, the first bases of each intron, and the bases just
    // outside each transcript.
    test("round trip", async function () {

        this.timeout(120000)

        const genome = browser.genome
        const genes = new Set(fs.readFileSync(dataDir + "clinvar.tsv", "utf8").split("\n")
            .filter(line => line && !line.startsWith("#"))
            .map(line => line.split("\t")[4]))

        const failures = []
        let count = 0
        let transcripts = 0
        for (const gene of genes) {
            const transcript = await genome.getManeTranscript(gene)
            if (!transcript || !transcript.exons) continue    // Not all are in MANE
            transcripts++
            const positions = new Set([transcript.start - 2, transcript.start - 1, transcript.end, transcript.end + 1])
            for (const exon of transcript.exons) {
                for (let p = exon.start - 3; p < exon.end + 3; p++) positions.add(p)
            }
            for (const position of positions) {
                const base = await genome.getSequence(transcript.chr, position, position + 1)
                if (!base || !"ACGT".includes(base.toUpperCase())) continue
                const ref = base.toUpperCase()
                const alt = ref === 'A' ? 'C' : 'A'
                const annotation = await HGVS.createHGVSAnnotation(genome, transcript.chr, position, ref, alt)
                const result = annotation ? await HGVS.search(annotation, browser) : undefined
                count++
                if (!(result && result.chr === transcript.chr && result.start === position && result.end === position + 1)) {
                    const found = result && result.chr ? `${result.chr}:${result.start}-${result.end}` : String(result && result.message)
                    failures.push(`${transcript.chr}:${position} ${annotation} found ${found}`)
                }
            }
        }
        assert.isAbove(transcripts, 15)
        assert.isAbove(count, 50000)
        assert.deepEqual(failures.slice(0, 20), [], `${failures.length} of ${count} positions`)
    })

})
