import "./utils/mockObjects.js"
import VcfParser from "../js/variant/vcfParser.js"
import FeatureFileReader from "../js/feature/featureFileReader.js"
import {igvxhr} from "../node_modules/igv-utils/src/index.js"
import {assert} from 'chai'
import getDataWrapper from "../js/feature/dataWrapper.js"
import {createGenome} from "./utils/MockGenome.js"
import pack from "../js/feature/featurePacker.js"
import Browser from "../js/browser.js"
import VariantTrack from "../js/variant/variantTrack.js"

const genome = createGenome()
const browser = {genome}

suite("testVariant", function () {

    test("Test gcvf non-ref variants", async function () {
        const url = "test/data/vcf/gvcf_non_ref.vcf"

        const data = await igvxhr.loadString(url)
        const parser = new VcfParser()

        let dataWrapper = getDataWrapper(data)
        const header = await parser.parseHeader(dataWrapper)

        dataWrapper = getDataWrapper(data)
        const variants = await parser.parseFeatures(dataWrapper)
        assert.equal(variants.length, 4)
        for (let v of variants) {
            assert.equal(v.type, "NONVARIANT")
        }
    })

    test("Test gcvf mixed variants", async function () {
        const url = "test/data/vcf/gvcf_mixed.vcf"

        const data = await igvxhr.loadString(url)
        const parser = new VcfParser()
        let dataWrapper = getDataWrapper(data)
        const header = await parser.parseHeader(dataWrapper)

        dataWrapper = getDataWrapper(data)
        const variants = await parser.parseFeatures(dataWrapper)
        assert.equal(variants.length, 5)
        for (let v of variants) {
            assert.equal(v.type, "MIXED")
            assert.ok(!v.isFiltered())
        }
    })

    test("Allele frequency with multiple alternate alleles", async function () {

        // One AF value per alternate allele, "." if missing
        const vcf = (af) => "##fileformat=VCFv4.2\n" +
            '##INFO=<ID=AF,Number=A,Type=Float,Description="Allele Frequency">\n' +
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n" +
            `chr1\t100\t.\tA\tC,G\t.\tPASS\t${af}\n`

        const draw = async (af) => {
            const url = "data:," + encodeURIComponent(vcf(af))
            const track = await Browser.prototype.createTrack.call(browser, {url, format: "vcf", indexed: false})
            await track.postInit()
            assert.equal(track.colorBy, "AF")
            const features = await track.getFeatures("chr1", 0, 200)
            assert.equal(features.length, 1)

            const rects = []
            const context = {
                save() {}, restore() {},
                fillRect(x, y, w, h) { rects.push({color: this.fillStyle, h}) }
            }
            track.draw({context, pixelWidth: 200, pixelHeight: 50, bpPerPixel: 1, bpStart: 0, pixelTop: 0, features})
            const {refColor, altColor, expandedVariantHeight} = track
            const fraction = (color) => rects.filter(r => r.color === color)
                .reduce((sum, r) => sum + r.h / expandedVariantHeight, 0)
            return {ref: fraction(refColor), alt: fraction(altColor), gray: fraction("gray")}
        }

        const check = async (af, expected) => {
            const actual = await draw(af)
            for (let key of Object.keys(expected)) {
                assert.closeTo(actual[key], expected[key], 1e-6, `${af} ${key}`)
            }
        }

        await check("AF=0.25", {ref: 0.75, alt: 0.25, gray: 0})
        await check("AF=0", {ref: 1, alt: 0, gray: 0})
        await check("AF=0.25,0.5", {ref: 0.25, alt: 0.75, gray: 0})
        await check("AF=0.25,.", {ref: 0.75, alt: 0.25, gray: 0})
        await check("AF=.", {ref: 0, alt: 0, gray: 1})   // Same as no AF
        await check("DP=10", {ref: 0, alt: 0, gray: 1})
    })

    test("No variants", async function () {
        const reader = new FeatureFileReader({
            format: "vcf",
            url: "test/data/vcf/NoVariantsVCF/novariants.vcf.gz",
            indexURL: "test/data/vcf/NoVariantsVCF/novariants.vcf.gz.tbi"
        })

        const features = await reader.readFeatures("chr1", 1, 1000)
        assert.equal(features.length, 0)
    })

    test("VCF parser", async function () {

        // 20	14370	rs6054257	G	A
        // 20	1110696	rs6040355	A	G,A
        // 20	1230237	.	        T  	.
        // 20	1234567	microsat1	CAG	C,CAGT
        // 20	1234575	deletion	CTA	C
        // 20	1234580	insertion	ACA	ACAT

        const url = "test/data/vcf/example.vcf"

        // Example from 4.2 spec
        const data = await igvxhr.loadString(url, {})
        const parser = new VcfParser()

        let dataWrapper = getDataWrapper(data)
        await parser.parseHeader(dataWrapper)

        dataWrapper = getDataWrapper(data)
        const featureList = await parser.parseFeatures(dataWrapper)
        const len = featureList.length
        assert.equal(8, len)   // # of features (determined by greping file)

        // Snp
        const snp = featureList[0]
        assert.equal(snp.pos, 14370)
        assert.equal(snp.start, 14369)
        assert.equal(snp.end, 14370)

        // The microsatellite
        const micro = featureList[4]
        assert.equal(micro.start, 1234567)
        assert.equal(micro.end, 1234569)
        assert.equal(2, micro.alleles.length)

        // Deletion
        const del = featureList[5]
        assert.equal(del.pos, 1234575)
        assert.equal(del.start, 1234575)
        assert.equal(del.end, 1234577)

        // Insertion
        const ins = featureList[6]
        assert.equal(ins.pos, 1234580)
        assert.equal(ins.start, 1234581.5)
        assert.equal(ins.end, 1234582.5)

    })

    test("CNV (explicit END field)", async function () {

        const url = "test/data/vcf/cnv.vcf"

        const data = await igvxhr.loadString(url, {})
        const parser = new VcfParser()
        let dataWrapper = getDataWrapper(data)
        await parser.parseHeader(dataWrapper)

        dataWrapper = getDataWrapper(data)
        const featureList = await parser.parseFeatures(dataWrapper)

        // deletion
        // 1	69091	CNVR1.1	N	<DEL>	6.95	LOWBFSCORE	CN=0;SVTYPE=DEL;END=70008;EXPECTED=31;OBSERVED=0;RATIO=0;BF=6.95	GT	1/1
        const del = featureList[0]
        assert.equal(del.pos, 69091)
        assert.equal(del.start, 69090)
        assert.equal(del.end, 70008)
        assert.ok(del.isFiltered())
    })


    //SKBR3_Sniffles_variants_tra.vcf
    test("Sniffles <TRA> records", async function () {

        const url = "test/data/vcf/SKBR3_Sniffles_variants_tra.vcf"

        const data = await igvxhr.loadString(url, {})
        const parser = new VcfParser()
        let dataWrapper = getDataWrapper(data)
        await parser.parseHeader(dataWrapper)

        dataWrapper = getDataWrapper(data)
        const featureList = await parser.parseFeatures(dataWrapper)

        // 1	564466	26582	N	<TRA>	.	PASS	PRECISE;SVMETHOD=Snifflesv1.0.2;CHR2=MT;END=3916;STD_quant_start=198.695999;STD_quant_stop=234.736235;Kurtosis_quant_start=0.913054;Kurtosis_quant_stop=-0.183504;SVTYPE=TRA;SUPTYPE=SR;SVLEN=-1199826434;STRANDS=-+;STRANDS2=2,9,2,9;RE=11	GT:DR:DV	./.:.:11
        const tra = featureList[0]
        assert.equal(tra.pos, 564466)
        assert.equal(tra.start, 564465)
        assert.equal(tra.end, 564466)
        assert.ok(!tra.isFiltered())
    })

    test("tribble indexed - large header", async function () {
        const config = {
            url: "test/data/vcf/large_header.vcf",
            indexURL: "test/data/vcf/large_header.vcf.idx"
        }

        const track = await Browser.prototype.createTrack.call(browser, config)
        assert.equal(track.type, "variant")

        const chr = "chr1"
        const start = 1
        const end = 1298832
        const features = await track.getFeatures(chr, start, end)

        assert.equal(features.length, 3)

        const attrs = track.getFilterableAttributes();
        assert.ok(attrs);
        assert.equal(Object.keys(attrs).length, 11)
        const strObj = attrs["STR"]
        assert.equal(strObj["Number"], "0")
        assert.equal(strObj["Type"], "Flag")

    })

    test("tabix indexed - large header", async function () {

        const config = {
            url: "test/data/vcf/large_header.vcf",
            indexURL: "test/data/vcf/large_header.vcf.idx"

        }

        const track = await Browser.prototype.createTrack.call(browser, config)
        assert.equal(track.type, "variant")

        const chr = "chr1"
        const start = 1
        const end = 1298832
        const features = await track.getFeatures(chr, start, end)

        assert.equal(features.length, 3)
    })

    test("parse svtype = BND ", async function () {

        const url = "test/data/vcf/svtype_BND.vcf"

        const data = await igvxhr.loadString(url, {})
        const parser = new VcfParser()
        let dataWrapper = getDataWrapper(data)
        await parser.parseHeader(dataWrapper)

        dataWrapper = getDataWrapper(data)
        const featureList = await parser.parseFeatures(dataWrapper)

        assert.equal(featureList.length, 6)
    })

    test("track svtype = BND", async function () {

        const config = {
            url: "test/data/vcf/svtype_BND.vcf",
            indexed: false
        }
        const track = await Browser.prototype.createTrack.call(browser, config)
        assert.equal(track.type, "variant")
        const chr = "chr2"
        const start = 321681
        const end = 321682
        const features = await track.getFeatures(chr, start, end)
        assert.equal(features.length, 2)
    })

    test("track chrom alias", async function () {

        const config = {
            url: "test/data/vcf/svtype_BND.vcf",
            indexed: false
        }
        const browser = {genome: createGenome("ncbi")}
        const track = await Browser.prototype.createTrack.call(browser, config)
        assert.equal(track.type, "variant")
        const chr = "2"
        const start = 321681
        const end = 321682
        const features = await track.getFeatures(chr, start, end)
        assert.equal(features.length, 2)
    })

    test("Zygosity", async function () {

        const expected = {
            "0/0": ["Homozygous reference", "homrefColor"],
            "0/1": ["Heterozygous", "hetvarColor"],
            "0/2": ["Heterozygous", "hetvarColor"],
            "1/1": ["Homozygous variant", "homvarColor"],
            "2|2": ["Homozygous variant", "homvarColor"],
            "1/2": ["Heterozygous", "hetvarColor"],    // Two different alternate alleles
            "2|1": ["Heterozygous", "hetvarColor"],
            "1": ["Homozygous variant", "homvarColor"],
            "1/1/2": ["Heterozygous", "hetvarColor"],
            "./.": [undefined, "noCallColor"],
            "./1": [undefined, "noCallColor"]
        }
        const genotypes = Object.keys(expected)
        const vcf = "##fileformat=VCFv4.2\n" +
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\t" + genotypes.map((g, i) => `s${i}`).join("\t") + "\n" +
            "chr1\t100\t.\tA\tC,G\t.\tPASS\t.\tGT\t" + genotypes.join("\t") + "\n"

        const url = "data:," + encodeURIComponent(vcf)
        const track = await Browser.prototype.createTrack.call(browser, {url, format: "vcf", indexed: false})
        await track.postInit()
        const features = await track.getFeatures("chr1", 0, 200)

        const labels = features[0].calls.map(c => c.popupData().find(d => "Zygosity" === d.name)?.value)
        assert.deepEqual(labels, genotypes.map(g => expected[g][0]))

        const colors = []
        const context = {
            save() {}, restore() {},
            fillRect() { colors.push(this.fillStyle) }
        }
        track.draw({context, pixelWidth: 200, pixelHeight: 200, bpPerPixel: 1, bpStart: 0, pixelTop: 0, features})
        assert.deepEqual(colors.slice(-genotypes.length), genotypes.map(g => track[expected[g][1]]))
    })

    test("Popup values", async function () {

        const vcf = "##fileformat=VCFv4.2\n" +
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\ts1\n" +
            "chr1\t100\t.\tA\tC\t.\tPASS\tDP=20;SOMATIC;HGVS=p.Leu5=;NOTE=a%3Db%3B 5%;BAD=%E9\tGT:FREQ:FT\t0/1:45.5%:q10%2Cs50\n"

        const url = "data:," + encodeURIComponent(vcf)
        const track = await Browser.prototype.createTrack.call(browser, {url, format: "vcf", indexed: false})
        await track.postInit()
        const [variant] = await track.getFeatures("chr1", 0, 200)

        const popupData = track.popupData({genomicLocation: 99}, [variant, variant.calls[0]])
        const value = (name) => popupData.find(d => name === d.name)?.value
        assert.equal(value("DP"), "20")
        assert.equal(value("SOMATIC"), "true")
        assert.equal(value("HGVS"), "p.Leu5=")
        assert.equal(value("NOTE"), "a=b; 5%")
        assert.equal(value("BAD"), "%E9")
        assert.equal(value("FREQ"), "45.5%")
        assert.equal(value("FT"), "q10,s50")
    })

    test("Packing with insertion", async function () {

        // chr14	105246530	.	G	GT	.	.	Gene=AKT1;MutationCDS=c.100G>GT;MutationAA=p.C3D
        // chr14	105246530	.	G	T	.	.	Gene=AKT1;MutationCDS=c.100C>T;MutationAA=p.A1B
        // chr14	105246530	.	GC	G	.	.	Gene=AKT1;MutationCDS=c.100GC>G;MutationAA=p.B2C
        // chr14	105246530	.	G	C	.	.	Gene=AKT1;MutationCDS=c.100G>C;MutationAA=p.D4E

        const url = "test/data/vcf/targeted_variants.vcf"

        // Example from 4.2 spec
        const data = await igvxhr.loadString(url, {})
        const parser = new VcfParser()

        let dataWrapper = getDataWrapper(data)
        await parser.parseHeader(dataWrapper)

        dataWrapper = getDataWrapper(data)
        const featureList = await parser.parseFeatures(dataWrapper)
        const len = featureList.length
        assert.equal(4, len)   // # of features (determined by greping file)


        pack(featureList, Number.MAX_SAFE_INTEGER)
        const maxRow = featureList.reduce((max, f) => Math.max(max, f.row), 0);
        assert.equal(maxRow, 2)

        assert.ok(featureList)

    })

    test("Test no info fields", async function () {

        const url = "test/data/vcf/noheader.vcf"

        const config = {url}

        const track = await Browser.prototype.createTrack.call(browser, config)

        await track.postInit()

        const variants = await track.getFeatures("chr6", 0, Number.MAX_SAFE_INTEGER)

        assert.equal(variants.length, 3)

        for (let v of variants) {
            assert.equal(v.type, "SNP")
        }

    })


})

