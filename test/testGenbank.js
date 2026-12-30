import "./utils/mockObjects.js"
import {igvxhr} from "../node_modules/igv-utils/src/index.js"
import {loadGenbank, parseGenbank} from "../js/gbk/genbankParser.js"
import GenbankFeatureSource from "../js/gbk/genbankFeatureSource.js"
import StaticFeatureSource from "../js/feature/staticFeatureSource.js"
import {assert} from 'chai'


//https://ftp.ncbi.nlm.nih.gov/genomes/archive/old_genbank/Fungi/Candida_dubliniensis_CD36_uid38659/FM992689.gbk
suite("testGenbank", function () {

    const ORIGIN = "ORIGIN\n        1 acgtacgtac\n//\n"

    /**
     * Parse a record with the given feature table, followed by the sequence or by another end of the record.
     */
    function parseRecord(featureTable, end = ORIGIN) {
        return parseGenbank("LOCUS       TEST 6000 bp DNA linear\nACCESSION   TEST\n" +
            "FEATURES             Location/Qualifiers\n" + featureTable + end)
    }

    test("pten genbank", async function () {

        const url = "test/data/gbk/pten_test.gbk"

        const genbank = await loadGenbank(url)
        assert.equal(genbank.locus, "NT_030059")
        assert.equal(genbank.accession, "NT_030059")

        const expectedTypes = ["gene", "mRNA", "CDS", "gene", "variation", "variation"]
        const expectedStarts = [0, 0, 1032, 82042, -79, 10554]
        const expectedEnds = [105338, 105338, 102035, 82643, -78, 10555]

        for (let i = 0; i < expectedTypes.length; i++) {
            const bf = genbank.features[i]
            assert.equal(expectedTypes[i], bf.type)
            assert.equal(expectedStarts[i], bf.start)
            assert.equal(expectedEnds[i], bf.end)
        }

        // Test exons
        //join(1..1111,30588..30672,62076..62120,67609..67652,
        //    69576..69814,88681..88822,94416..94582,97457..97681,
        //    101850..105338)
        const mRNA = genbank.features[1]
        assert.equal(mRNA.exons.length, 9)
        const thirdExon = mRNA.exons[2]
        assert.equal(thirdExon.start, 62076-1)
        assert.equal(thirdExon.end, 62120)

        // Sequence
        const expectedSequence = "gatgtggcgg"
        const start = 120
        const end = start + expectedSequence.length
        const seq = await genbank.getSequence(genbank.chr, start, end)
        assert.equal(seq, expectedSequence)

    })

    test("quoted qualifiers", async function () {

        const url = "test/data/gbk/pten_test.gbk"

        const genbank = await loadGenbank(url)
        assert.equal(genbank.features[0].getAttributeValue("gene"), "PTEN")
        assert.equal(genbank.features[3].getAttributeValue("gene"), "RPL11P3")

        const source = new GenbankFeatureSource({url})
        await source.getFeatures({chr: "NT_030059", start: 0, end: 105338})
        assert.equal(source.search("RPL11P3").start, 82042)
    })

    test("reverse strand locations", async function () {

        // The first two joins are from the INSDC feature table documentation
        const locations = [
            "340..565",
            "complement(join(2691..4571,4918..5163))",
            "join(complement(4918..5163),complement(2691..4571))",
            "complement(order(2691..4571,4918..5163))",
            "complement(join(<2691..4571,4918..>5163))",
            "complement(<345)"
        ]
        const {features} = parseRecord(`${locations.map(loc => `     CDS             ${loc}
                     /gene="abc"`).join("\n")}
`)
        assert.deepEqual(features.map(f => [f.strand, f.start, f.end]), [
            ["+", 339, 565],
            ["-", 2690, 5163],
            ["-", 2690, 5163],
            ["-", 2690, 5163],
            ["-", 2690, 5163],
            ["-", 344, 345]
        ])
        for (const f of features.slice(1, 5)) {
            assert.deepEqual(f.exons.map(e => [e.start, e.end]), [[2690, 4571], [4917, 5163]])
        }

        const source = new StaticFeatureSource({features})
        const found = await source.getFeatures({chr: "TEST", start: 0, end: 6000})
        assert.equal(found.length, locations.length)
    })

    test("last qualifier", async function () {

        const {features} = parseRecord(`     source          1..6000
                     /organism="abc"
     gene            10..20
                     /locus_tag="abc_1"
     CDS             10..20
                     /locus_tag="abc_1"
                     /product="first line
                     second line"
     repeat_region   complement(30..40)
     gene            50..60
                     /gene="abc"
                     /locus_tag="abc_2"
`)
        assert.deepEqual(features.map(f => [f.type, f.strand, f.start, f.end]), [
            ["gene", "+", 9, 20],
            ["CDS", "+", 9, 20],
            ["repeat_region", "-", 29, 40],
            ["gene", "+", 49, 60]
        ])
        assert.deepEqual(features[0].attributes, {locus_tag: "abc_1"})
        assert.equal(features[1].getAttributeValue("product"), "first line second line")
        assert.deepEqual(features[3].attributes, {gene: "abc", locus_tag: "abc_2"})
    })

    test("qualifier values", async function () {

        const {features} = parseRecord(`     CDS             join(10..20,
                     30..40)
                     /note="a=b; c=d"
                     /function="either this and
                     /or that, a ""quoted"" word and
                     /codon_start=2 in the text"
                     /pseudo
                     /transl_except=(pos:join(10..11,
                     15..15),aa:TERM)
                     /codon_start=1
                     /translation="MTAII
                     KEIVS"
     gene            50..60
                     /gene="abc"
`)
        assert.equal(features.length, 2)
        assert.deepEqual(features[0].exons.map(e => [e.start, e.end]), [[9, 20], [29, 40]])
        assert.deepEqual(features[0].attributes, {
            note: "a=b; c=d",
            function: 'either this and /or that, a "quoted" word and /codon_start=2 in the text',
            codon_start: "1",
            transl_except: "(pos:join(10..11,15..15),aa:TERM)",
            translation: "MTAIIKEIVS"
        })
        assert.deepEqual(features[1].attributes, {gene: "abc"})
    })

    test("lines out of place", async function () {

        // A line before the first feature, and lines indented with tabs
        const {features} = parseRecord(`                     continued header
     gene            50..60
\t\t/gene="abc"
     gene            70..80
                     /gene="def"
`)
        assert.deepEqual(features.map(f => [f.start, f.end]), [[49, 60], [69, 80]])
        assert.equal(features[1].attributes.gene, "def")
    })

    test("end of the feature table", async function () {

        const contig = "CONTIG      join(CP000001.1:1..5000,\n            CP000002.1:1..1000)\n"
        const nextRecord = "LOCUS       TEST2 6000 bp DNA linear\nACCESSION   TEST2\n" + ORIGIN

        // The end of the record, and the sequence expected
        const ends = [
            [contig + ORIGIN, "acgtacgtac"],
            ["//\n" + nextRecord, ""],
            [contig + "//\n" + nextRecord, ""],
            ["", ""]
        ]
        for (const [end, expected] of ends) {
            const {features, sequence} = parseRecord(`     gene            50..60
                     /gene="abc"
`, end)
            assert.deepEqual(features.map(f => [f.start, f.end, f.attributes.gene]), [[49, 60, "abc"]])
            assert.equal(sequence, expected)
        }
    })

    test("locations in another sequence", async function () {

        const {features} = parseRecord(`     CDS             join(J00194.1:100..202,10..20,30..40)
                     /gene="abc"
     CDS             join(J00194.1:100..202,50..60)
                     /gene="def"
     CDS             J00194.1:100..202
                     /gene="ghi"
     variation       J00194.1:100
     variation       join(J00194.1:100,65)
                     /gene="mno"
     CDS             join(complement(J00194.1:100..202),82..84,86..88)
                     /gene="pqr"
     gene            70..80
                     /gene="jkl"
`)
        assert.deepEqual(features.map(f => [f.attributes.gene, f.start, f.end]), [
            ["abc", 9, 40],
            ["def", 49, 60],
            ["mno", 64, 65],
            ["pqr", 81, 88],
            ["jkl", 69, 80]
        ])
        assert.equal(features[3].strand, "+")
        assert.deepEqual(features[0].exons.map(e => [e.start, e.end]), [[9, 20], [29, 40]])
        assert.isUndefined(features[1].exons)
    })

    /*
        String chr = genbankParser.getChr();
        int start = 60;
        int end = 70;
        String expectedSequence = "ttccgaggcg";
        byte[] seqbytes = genbankParser.getSequence(chr, start, end);
        String sequence = new String(seqbytes);
        assertEquals(expectedSequence, sequence);

        // Test end of sequence
        expectedSequence = "tcttgtca";
        end = 105338;
        start = end - expectedSequence.length();
        seqbytes = genbankParser.getSequence(chr, start, end);
        sequence = new String(seqbytes);
        assertEquals(expectedSequence, sequence);


        assertEquals(105338, genbankParser.getSequenceLenth());*/

})