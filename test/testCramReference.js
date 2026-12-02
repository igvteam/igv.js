import assert from "node:assert/strict"
import CramReader from "../js/cram/cramReader.js"

function createReader(getSequence, config = {}) {
    const genome = {getChromosomeName: () => "toy", getSequence}
    const reader = new CramReader({fileHandle: {}, indexFileHandle: {}, ...config}, genome)
    reader.header = {indexToChr: ["toy-alias"]}
    return reader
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
})
