import "./utils/mockObjects.js"
import {assert} from 'chai'
import {renderFeature} from "../js/feature/render/renderFeature.js"
import SequenceInterval from "../js/genome/sequenceInterval.js"

suite("testRenderFeature", function () {

    // A feature spanning pixels 100-300, so its label is centered at x = 200
    const feature = {chr: "chr1", start: 100, end: 300, strand: "+", name: "GENE1", row: 0}

    const track = {
        color: "rgb(0,0,150)",
        displayMode: "EXPANDED",
        featureHeight: 14,
        expandedRowHeight: 30,
        margin: 10,
        arrowSpacing: 30,
        config: {},
        browser: {qtlSelections: {hasPhenotype: () => false}},
        getColorForFeature: () => "rgb(0,0,150)"
    }

    function drawOptions(axis) {
        const options = {
            pixelWidth: 1000,
            viewportWidth: 1000,
            pixelXOffset: 0,
            bpPerPixel: 1,
            drawLabel: true,
            rowLastLabelX: {}
        }
        if (axis) options.axis = axis
        return options
    }

    function labelDrawnWith(axis) {
        const ctx = new RecordingContext()
        renderFeature.call(track, feature, 0, 1, 100, ctx, drawOptions(axis))
        const label = ctx.texts.find(t => t.text === "GENE1")
        assert.isDefined(label, "label was not drawn")
        return label
    }

    test("label is drawn upright, centered on its feature, with no axis", function () {
        const label = labelDrawnWith(undefined)
        assert.equal(label.scaleX, 1)
        assert.equal(label.x, 200)
        assert.equal(label.textAlign, "center")
    })

    test("label is mirrored about its center on a y-axis track", function () {
        const label = labelDrawnWith("y")
        assert.equal(label.scaleX, -1)
        assert.equal(label.x, 200)
        assert.equal(label.textAlign, "center")
    })

    // ATG TAA at 10 pixels per bp: "M" spans pixels 0-30 and "*" (stop) spans 30-60. Each 6-pixel-wide letter is
    // centered in its codon, so on an x track it is anchored at its left edge, 12 and 42, and on a y track it is
    // flipped about its center, 15 and 45, which puts the anchor at its right edge, 18 and 48.
    const codingFeature = {
        chr: "chr1", start: 0, end: 6, strand: "+", name: "CDS1", row: 0,
        exons: [{start: 0, end: 6, readingFrame: 0}]
    }

    function aminoAcidsDrawnWith(axis) {
        const ctx = new RecordingContext()
        const bpPerPixel = 0.1
        const options = Object.assign(drawOptions(axis), {
            bpPerPixel,
            drawLabel: false,
            sequenceInterval: new SequenceInterval("chr1", 0, 6, "ATGTAA")
        })
        renderFeature.call(track, codingFeature, 0, bpPerPixel, 100, ctx, options)
        return ctx.texts
    }

    test("amino acids are drawn upright with no axis", function () {
        const [m, stop] = aminoAcidsDrawnWith(undefined)
        assert.deepEqual([m.text, m.scaleX, m.x], ["M", 1, 12])
        assert.deepEqual([stop.text, stop.scaleX, stop.x], ["*", 1, 42])
    })

    test("amino acids are mirrored about their centers on a y-axis track", function () {
        const [m, stop] = aminoAcidsDrawnWith("y")
        assert.deepEqual([m.text, m.scaleX, m.x], ["M", -1, 18])
        assert.deepEqual([stop.text, stop.scaleX, stop.x], ["*", -1, 48])
    })

    test("amino acids are drawn for a lower case (soft-masked) reference sequence", function () {
        for (const strand of ["+", "-"]) {
            const letters = ["ATGTAA", "atgtaa", "atGTaa"].map(sequence => {
                const ctx = new RecordingContext()
                const options = Object.assign(drawOptions(), {
                    bpPerPixel: 0.1,
                    drawLabel: false,
                    sequenceInterval: new SequenceInterval("chr1", 0, 6, sequence)
                })
                renderFeature.call(track, Object.assign({}, codingFeature, {strand}), 0, 0.1, 100, ctx, options)
                return ctx.texts.map(t => t.text).join("")
            })
            const expected = strand === "+" ? "M*" : "LH"
            assert.deepEqual(letters, [expected, expected, expected])
        }
    })

    // A codon split at an exon edge is completed from the neighbouring exon.  When there is no neighbour, as at the
    // first or last exon of a feature covering part of a protein, the split codon is skipped (igvteam/igv.js#2127).
    //                     0         1         2
    //                     0123456789012345678901234567
    const splitSequence = "ATGGCTAAAGGTTTTCCCGGGATGTAAC"

    function drawSplitFeature(strand, exons, sequenceStart = 0, sequenceEnd = splitSequence.length, sequence = splitSequence) {
        const ctx = new RecordingContext()
        const bpPerPixel = 0.1
        const splitFeature = {
            chr: "chr1", start: exons[0].start, end: exons[exons.length - 1].end, strand, name: "CDS2", row: 0, exons
        }
        const options = Object.assign(drawOptions(undefined), {
            bpPerPixel,
            drawLabel: false,
            sequenceInterval: new SequenceInterval("chr1", sequenceStart, sequenceEnd, sequence.substring(sequenceStart, sequenceEnd))
        })
        renderFeature.call(track, splitFeature, 0, bpPerPixel, 100, ctx, options)
        return ctx
    }

    // The amino acid letters drawn, from left to right whichever the strand
    function splitCodonsDrawnWith(strand, exons, sequenceStart, sequenceEnd) {
        const texts = drawSplitFeature(strand, exons, sequenceStart, sequenceEnd).texts
        return texts.sort((a, b) => a.x - b.x).map(t => t.text).join("")
    }

    test("split codon with no neighbouring exon - plus strand", function () {
        // Trailing split codon, no exon to the right
        assert.equal(splitCodonsDrawnWith("+", [{start: 0, end: 8, readingFrame: 0}]), "MA")
        // Leading split codon, no exon to the left
        assert.equal(splitCodonsDrawnWith("+", [{start: 1, end: 9, readingFrame: 2}]), "G*")
        // Leading split codon with no exon to the left, trailing one completed from the right exon
        assert.equal(splitCodonsDrawnWith("+",
            [{start: 1, end: 8, readingFrame: 2}, {start: 12, end: 19, readingFrame: 2}]), "G*NFP")
        // Leading split codon completed from the left exon is kept when the trailing one has no exon to the right
        assert.equal(splitCodonsDrawnWith("+",
            [{start: 0, end: 8, readingFrame: 0}, {start: 12, end: 18, readingFrame: 2}]), "MANNF")
    })

    test("split codon with no neighbouring exon - minus strand", function () {
        // Trailing split codon, no exon to the left
        assert.equal(splitCodonsDrawnWith("-", [{start: 0, end: 8, readingFrame: 0}]), "AL")
        // Leading split codon, no exon to the right
        assert.equal(splitCodonsDrawnWith("-", [{start: 0, end: 8, readingFrame: 2}]), "P*")
        // Leading split codon completed from the right exon, trailing one with no exon to the left
        assert.equal(splitCodonsDrawnWith("-",
            [{start: 0, end: 6, readingFrame: 2}, {start: 12, end: 20, readingFrame: 0}]), "AKKGP")
    })

    // Three exons, each split codon completed across an intron.  Fully loaded, the plus strand reads MAN NFP PV and
    // the minus strand AK KGQ QL, a split codon being drawn once in each of the two exons it spans.
    const threeExons = [{start: 0, end: 8, readingFrame: 0}, {start: 12, end: 18, readingFrame: 2}, {start: 22, end: 28, readingFrame: 2}]
    const threeExonsMinus = [{start: 0, end: 6, readingFrame: 2}, {start: 12, end: 18, readingFrame: 2}, {start: 22, end: 28, readingFrame: 2}]

    test("split codon with sequence missing on one side keeps the other side - plus strand", function () {
        assert.equal(splitCodonsDrawnWith("+", threeExons), "MANNFPPV")
        // The loaded sequence ends before the third exon: the middle exon's trailing split codon is skipped
        assert.equal(splitCodonsDrawnWith("+", threeExons, 0, 20), "MANNF")
        // The loaded sequence starts after the first exon: the middle exon's leading split codon is skipped
        assert.equal(splitCodonsDrawnWith("+", threeExons, 10), "FPPV")
    })

    test("split codon with one part in lower case (soft-masked)", function () {
        const sequence = splitSequence.substring(0, 10) + splitSequence.substring(10).toLowerCase()
        const letters = (strand, exons) => drawSplitFeature(strand, exons, 0, sequence.length, sequence).texts
            .sort((a, b) => a.x - b.x).map(t => t.text).join("")
        assert.equal(letters("+", threeExons), "MANNFPPV")
        assert.equal(letters("-", threeExonsMinus), "AKKGQQL")
    })

    test("split codon with sequence missing on one side keeps the other side - minus strand", function () {
        assert.equal(splitCodonsDrawnWith("-", threeExonsMinus), "AKKGQQL")
        // The loaded sequence ends before the third exon: the middle exon's leading split codon is skipped
        assert.equal(splitCodonsDrawnWith("-", threeExonsMinus, 0, 20), "AKKG")
        // The loaded sequence starts after the first exon: the middle exon's trailing split codon is skipped
        assert.equal(splitCodonsDrawnWith("-", threeExonsMinus, 10), "GQQL")
    })

    // A codon spanning three exons, the middle one a single base: G at 3, A at 8 and T at 12
    test("codon split across three exons", function () {
        // Plus strand: ATG G | A | T TTC CCG, the split codon GAT (D) drawn in each of its three exons
        const exons = [{start: 0, end: 4, readingFrame: 0}, {start: 8, end: 9, readingFrame: 1}, {start: 12, end: 19, readingFrame: 2}]
        assert.equal(splitCodonsDrawnWith("+", exons), "MDDDFP")
        // With the far exon's sequence not loaded the codon is skipped in all three
        assert.equal(splitCodonsDrawnWith("+", exons, 0, 10), "M")
        // Minus strand, translated right to left: the split codon is ATC (I), then E and R to its right and H to its left
        assert.equal(splitCodonsDrawnWith("-",
            [{start: 0, end: 4, readingFrame: 2}, {start: 8, end: 9, readingFrame: 1}, {start: 12, end: 19, readingFrame: 0}]), "HIIIER")
    })

    test("untranslated split codon is given a backdrop at either end", function () {
        // At 10 pixels per bp.  Plus strand: 1 bp leading at pixels 10-20, 2 bp trailing at 80-100
        const hasRect = (ctx, x, width) => ctx.rects.some(r => r.x === x && r.width === width)
        let ctx = drawSplitFeature("+", [{start: 1, end: 10, readingFrame: 2}])
        assert.isTrue(hasRect(ctx, 10, 10), "leading split codon")
        assert.isTrue(hasRect(ctx, 80, 20), "trailing split codon")
        // Minus strand: 1 bp leading at pixels 90-100, 2 bp trailing at 10-30
        ctx = drawSplitFeature("-", [{start: 1, end: 10, readingFrame: 2}])
        assert.isTrue(hasRect(ctx, 90, 10), "leading split codon")
        assert.isTrue(hasRect(ctx, 10, 20), "trailing split codon")
    })
})

/**
 * A minimal 2D context that tracks the current transform and records each text drawn,
 * with its anchor in canvas coordinates and the horizontal scale in effect.
 */
class RecordingContext {

    constructor() {
        this.matrix = [1, 0, 0, 1, 0, 0]
        this.stack = []
        this.texts = []
        this.rects = []
        this.textAlign = "start"
        this.fillStyle = undefined
        this.strokeStyle = undefined
    }

    save() {
        this.stack.push({matrix: [...this.matrix], textAlign: this.textAlign, fillStyle: this.fillStyle, strokeStyle: this.strokeStyle})
    }

    restore() {
        const s = this.stack.pop()
        if (s) Object.assign(this, s)
    }

    transform(a, b, c, d, e, f) {
        const [m0, m1, m2, m3, m4, m5] = this.matrix
        this.matrix = [
            m0 * a + m2 * b, m1 * a + m3 * b,
            m0 * c + m2 * d, m1 * c + m3 * d,
            m0 * e + m2 * f + m4, m1 * e + m3 * f + m5
        ]
    }

    translate(x, y) { this.transform(1, 0, 0, 1, x, y) }

    scale(x, y) { this.transform(x, 0, 0, y, 0, 0) }

    rotate(angle) {
        const c = Math.cos(angle), s = Math.sin(angle)
        this.transform(c, s, -s, c, 0, 0)
    }

    fillText(text, x, y) {
        const [a, b, c, d, e, f] = this.matrix
        this.texts.push({text, x: a * x + c * y + e, y: b * x + d * y + f, scaleX: a, textAlign: this.textAlign})
    }

    strokeText(text, x, y) { this.fillText(text, x, y) }

    measureText(text) {
        return {width: 6 * text.length, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2}
    }

    fillRect(x, y, width, height) { this.rects.push({x, y, width, height}) }
    clearRect() {}
    beginPath() {}
    moveTo() {}
    lineTo() {}
    stroke() {}
    fill() {}
    closePath() {}
}
