import assert from "node:assert/strict"
import AlignmentContainer from "../js/bam/alignmentContainer.js"
import BamUtils from "../js/bam/bamUtils.js"

suite("Alignment sampling defaults", function () {

    test("preserves the track default when no sampling depth is configured", function () {
        const reader = {}
        BamUtils.setReaderDefaults(reader, {})
        const container = new AlignmentContainer("toy", 0, 8, {})
        assert.equal(container.samplingDepth, 1000)
        assert.equal(reader.samplingDepth, container.samplingDepth)
    })

    test("uses an explicitly configured sampling depth", function () {
        const config = {samplingDepth: 125}
        const reader = {}
        BamUtils.setReaderDefaults(reader, config)
        const container = new AlignmentContainer("toy", 0, 8, config)
        assert.equal(reader.samplingDepth, 125)
        assert.equal(container.samplingDepth, 125)
    })
})
