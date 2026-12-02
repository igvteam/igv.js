import assert from "node:assert/strict"
import CramReader from "../js/cram/cramReader.js"

function createReader(getSequence, config = {}, browser) {
    const genome = {getChromosomeName: () => "toy", getSequence}
    const reader = new CramReader({fileHandle: {}, indexFileHandle: {}, ...config}, genome, browser)
    reader.header = {indexToChr: ["toy-alias"], chrToIndex: {"toy-alias": 0}}
    return reader
}

function readWithoutReference(browser) {
    const reader = createReader(async () => null, {}, browser)
    reader.indexedCramFile.getRecordsForRange = (seqId, start, end) =>
        reader.cramFile.fetchReferenceSequenceCallback(seqId, start + 1, end)
    return reader.readAlignments("toy-alias", 2, 6)
}

suite("CRAM reference callback", function () {

    for (const missing of [null, undefined]) {
        test(`describes a missing (${missing}) reference interval`, async function () {
            const reader = createReader(async () => missing)
            await assert.rejects(
                reader.cramFile.fetchReferenceSequenceCallback(0, 3, 6),
                /reference sequence.*toy:3-6/
            )
        })
    }

    test("passes a valid reference sequence through with the existing coordinates", async function () {
        const reader = createReader(async (...args) => {
            assert.deepEqual(args, ["toy", 2, 6])
            return "ACGT"
        })
        assert.equal(await reader.cramFile.fetchReferenceSequenceCallback(0, 3, 6), "ACGT")
    })

    test("preserves a configured callback", async function () {
        const seqFetch = async () => "ACGT"
        const reader = createReader(() => assert.fail("unexpected default fetch"), {seqFetch})
        assert.equal(await reader.cramFile.fetchReferenceSequenceCallback(0, 3, 6), "ACGT")
    })

    test("readAlignments preserves the reference error without an alert", async function () {
        for (const browser of [undefined, {}, {alert: {}}]) {
            await assert.rejects(readWithoutReference(browser), /reference sequence.*toy:3-6/)
        }
    })

    test("readAlignments presents the reference error when an alert is available", async function () {
        const messages = []
        const browser = {alert: {present: (error) => messages.push(error.message)}}
        await assert.rejects(readWithoutReference(browser), /reference sequence.*toy:3-6/)
        assert.equal(messages.length, 1)
        assert.match(messages[0], /reference sequence.*toy:3-6/)
    })
})
