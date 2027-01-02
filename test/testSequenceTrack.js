/* global suite, test */
import "./utils/mockObjects.js"
import {assert} from "chai"
import SequenceTrack from "../js/sequenceTrack.js"
import IGVGraphics from "../js/igv-canvas.js"
import {translationDict} from "../js/util/translationDict.js"
import TrackBase from "../js/trackBase.js"

suite("testSequenceTrack", function () {
    for (const reversed of [false, true]) {
        test(`translation remains anchored across loaded intervals (${reversed ? "reverse" : "forward"})`, function () {
            const genome = "ACGTGCTACCGATGACCTAGTTCGACGTTACCGGATCCTGACCTAGGCTAACGTTGCA".repeat(4)
            const track = new SequenceTrack({frameTranslate: true, reversed}, {nucleotideColors: {}})
            const render = (start, end) => {
                const blocks = []
                const originalRect = IGVGraphics.fillRect
                const originalText = IGVGraphics.strokeText
                IGVGraphics.fillRect = (ctx, x, y, width, height, props) => {
                    if (height === 25) {
                        blocks.push({x, y, width, color: props.fillStyle})
                    }
                }
                IGVGraphics.strokeText = (ctx, text, x, y) => {
                    if (y > 25 && blocks.length) blocks[blocks.length - 1].label = text
                }
                try {
                    track.draw({context: {measureText: () => ({width: 0})}, features: {bpStart: start, sequence: genome.slice(start, end)}, bpStart: 30, pixelWidth: 180, bpPerPixel: 0.1})
                } finally {
                    IGVGraphics.fillRect = originalRect
                    IGVGraphics.strokeText = originalText
                }
                return blocks.filter(block => block.x >= 0 && block.x + block.width <= 180)
                    .sort((a, b) => a.y - b.y || a.x - b.x)
            }
            const reference = render(20, 60)
            for (const [start, end] of [[21, 61], [22, 62], [23, 63], [24, 64], [27, 51], [30, 48]]) {
                assert.deepEqual(render(start, end), reference, `loaded interval ${start}-${end}`)
            }
            for (const block of reference) {
                const pos = 30 + block.x / 10
                assert.equal(block.y, 25 + ((pos + (reversed ? 2 : 0)) % 3) * 30)
                let codon = genome.slice(pos, pos + 3)
                if (reversed) codon = codon.split("").reverse().map(base => ({A: "T", C: "G", G: "C", T: "A"})[base]).join("")
                const aa = translationDict[codon] || ""
                assert.equal(block.label, aa.includes("STOP") ? "STOP" : aa === "M" ? "START" : aa)
                const expectedColor = aa.includes("STOP") ? "rgb(255, 0, 0)" : aa === "M" ? "rgb(0, 153, 0)" : Math.floor(pos / 3) % 2 === 0 ? "rgb(160,160,160)" : "rgb(224,224,224)"
                assert.equal(block.color, expectedColor)
            }
        })
    }

    suite("session state", function () {

        // Save a track as browser.toJSON does, and create a new one from the result
        const save = track => JSON.parse(JSON.stringify(TrackBase.prepareConfigForSession(track.getState())))
        const restore = track => new SequenceTrack(save(track), {})

        test("default state", function () {
            assert.deepEqual(save(new SequenceTrack({type: "sequence"}, {})), {type: "sequence"})
        })

        for (const reversed of [false, true]) {
            for (const frameTranslate of [false, true]) {
                test(`reversed = ${reversed}, frameTranslate = ${frameTranslate}`, function () {
                    // Start from the opposite state, the menu items change the track and not its config
                    const track = new SequenceTrack({type: "sequence", reversed: !reversed, frameTranslate: !frameTranslate}, {})
                    track.reversed = reversed
                    track.frameTranslate = frameTranslate

                    const restored = restore(track)
                    assert.equal(restored.reversed, reversed)
                    assert.equal(restored.frameTranslate, frameTranslate)
                    assert.equal(restored.height, track.computePixelHeight())
                })
            }
        }

        test("session saved with 'revealed'", function () {
            const track = new SequenceTrack({type: "sequence", revealed: true}, {})
            assert.isTrue(track.reversed)
            assert.deepEqual(save(track), {type: "sequence", reversed: true})
        })

        for (const key of ["url", "fastaURL"]) {
            test(`track with its own sequence (${key})`, async function () {
                const browser = {genome: {getChromosomeName: name => name, getSequence: async () => "reference"}}
                const config = {type: "sequence", name: "Other", [key]: "test/data/fasta/sliced.fasta", reversed: true}
                const track = new SequenceTrack(config, browser)
                track.reversed = false

                const restored = new SequenceTrack(save(track), browser)
                assert.equal(restored.name, "Other")
                assert.isFalse(restored.reversed)
                const {sequence} = await restored.getFeatures("chr1", 1000000, 1000010)
                assert.equal(sequence, "GGGCACAGCC")
            })
        }

        test("local file is saved by name", function () {
            const track = new SequenceTrack({type: "sequence", url: new File([], "local.fa")}, {})
            assert.deepEqual(save(track), {type: "sequence", file: "local.fa"})
        })
    })
})
