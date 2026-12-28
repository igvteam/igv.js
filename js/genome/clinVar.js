/**
 * ClinVar utilities for searching and retrieving ClinVar variation information
 */

/**
 * Get the ClinVar URL for the given HGVS notation
 * @param {string} hgvsNotation - The HGVS notation string to search for
 * @return {Promise<string|null>} The ClinVar variation URL, or null if not found or error occurs
 */
async function getClinVarURL(hgvsNotation) {
    try {
        const encodedHgvs = encodeURIComponent(hgvsNotation)
        const esearchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?` +
            `db=clinvar&term=${encodedHgvs}&retmode=json`

        const response = await fetch(esearchUrl)

        if (!response.ok) {
            console.error(`HTTP error! status: ${response.status}`)
            return null
        }

        // Parse JSON response to get the first ClinVar accession
        const json = await response.json()
        const esearchResult = json.esearchresult

        if (esearchResult.count > 0) {
            const uid = esearchResult.idlist[0]
            return `https://www.ncbi.nlm.nih.gov/clinvar/variation/${uid}/`
        } else {
            return null
        }

    } catch (e) {
        console.error("Error fetching ClinVar URL", e)
        return null
    }
}

/**
 * Popup row for a variant: the HGVS notation, linked to its ClinVar record if there is one.
 *
 * Looking the record up sends the notation to NCBI, so it is done only if "lookup" is true (the browser's
 * "clinvarLookup" option).  Otherwise the row is the notation alone and no request is made.
 *
 * @param {string} hgvsNotation
 * @param {boolean} lookup - search ClinVar for the notation
 * @return {Promise<{name: string, value: string}>}
 */
async function popupRow(hgvsNotation, lookup) {
    const clinVarURL = lookup ? await getClinVarURL(hgvsNotation) : null
    return clinVarURL ?
        {name: 'ClinVar', value: `<a href='${clinVarURL}' target='_blank'>${hgvsNotation}</a>`} :
        {name: 'HGVS', value: hgvsNotation}
}

export const ClinVar = {
    getClinVarURL,
    popupRow
}
