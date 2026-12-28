import "./utils/mockObjects.js"
import {assert} from 'chai'
import {ClinVar} from "../js/genome/clinVar.js"


suite("test ClinVar", function () {

    test("ClinVar record exists", async function () {
        const existingHgvs = "NM_000546.5:c.215C>G" // Known to exist
        const nonExistingHgvs = "NM_000000.0:c.9999A>T" // Known not to exist
        const existingResult = await ClinVar.getClinVarURL(existingHgvs)
        const expectedValue = "https://www.ncbi.nlm.nih.gov/clinvar/variation/237944/"
        assert.equal(existingResult, expectedValue)

        const nonExistingResult = await ClinVar.getClinVarURL(nonExistingHgvs)
        assert.isNull(nonExistingResult)
    })

    test("No request when lookup is off", async function () {
        const hgvs = "NM_000546.5:c.215C>G"
        const savedFetch = globalThis.fetch
        const requests = []
        globalThis.fetch = async (url) => {
            requests.push(url)
            return {ok: true, json: async () => ({esearchresult: {count: 1, idlist: ["237944"]}})}
        }
        try {
            const off = await ClinVar.popupRow(hgvs, false)
            assert.equal(requests.length, 0)
            assert.equal(off.name, "HGVS")
            assert.equal(off.value, hgvs)

            const on = await ClinVar.popupRow(hgvs, true)
            assert.equal(requests.length, 1)
            assert.equal(on.name, "ClinVar")
            assert.include(on.value, "clinvar/variation/237944/")
        } finally {
            globalThis.fetch = savedFetch
        }
    })

})
