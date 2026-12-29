import {getCodingLength, getCodingStart, getCodingEnd} from "../feature/exonUtils.js"
import {searchFeatures} from "../searchFeatures.js"

const log = console

function isValidHGVS(notation) {
    if (!notation) return false
    // We only need to validate that we can parse the notation in the search method.
    // Check for basic structure: <accession>:g.<position> or <accession>:c.<position> or <accession>:p.<position>
    // We don't validate the variant details since we only need the position for searching.

    // Genomic: g.\d+ (with optional range and anything after)
    const genomic = "g\\.\\d+.*"
    // Coding: c. followed by optional -, *, then digits, with optional intronic offset and anything after
    const coding = "c\\.[-*]?\\d+.*"
    // Non-coding: n. followed by optional leading '-' then digits, anything after
    const nonCoding = "n\\.-?\\d+.*"
    // Protein: p. followed by optional AA letters, digits, with optional range and anything after
    const protein = "p\\.[A-Za-z*]*\\d+.*"
    // Optional gene symbol in parentheses immediately after accession
    const accessionWithOptionalGene = "^[A-Za-z0-9_.]+(?:\\([^)]+\\))?"

    const pattern = new RegExp(accessionWithOptionalGene + ":(?:" + genomic + "|" + coding + "|" + nonCoding + "|" + protein + ")$")
    return pattern.test(notation)
}

/**
 * Searches for the given HGVS notation in the provided genome.
 * Returns the locus {chr, start, end} if found, otherwise null.  If the notation was read but can not be
 * located reliably (the reference base does not match the genome, for example) returns {message}, with no locus.
 */
async function search(hgvs, browser) {

    if (!isValidHGVS(hgvs)) {
        return null
    }

    const genome = browser.genome

    // Determine type and extract accession and position
    const idxG = hgvs.indexOf(":g.")
    const idxC = hgvs.indexOf(":c.")
    const idxP = hgvs.indexOf(":p.")
    const idxN = hgvs.indexOf(":n.")
    let type
    let idx
    if (idxG >= 0) {
        type = "g"
        idx = idxG
    } else if (idxC >= 0) {
        type = "c"
        idx = idxC
    } else if (idxN >= 0) {
        type = "n"
        idx = idxN
    } else if (idxP >= 0) {
        type = "p"
        idx = idxP
    } else {
        return null
    }
    let accession = hgvs.substring(0, idx)
    // Strip optional trailing gene symbol in parentheses, e.g., "NM_000302.3(PLOD1)" -> "NM_000302.3"
    if (accession.endsWith(")")) {
        const openIdx = accession.lastIndexOf('(')
        if (openIdx > 0) {
            accession = accession.substring(0, openIdx)
        }
    }
    const positionPart = hgvs.substring(idx + 3) // skip ':g.' or ':c.' or ':p.'

    if (type === "g") {
        // Handle both single positions (123) and ranges (123_456)
        const matcher = positionPart.match(/^(\d+)(?:_(\d+))?/)
        if (!matcher) return null
        if (isIncomplete(positionPart, matcher)) return incompleteResult(hgvs)
        const start = parseInt(matcher[1], 10)
        const end = matcher[2] !== undefined ? parseInt(matcher[2], 10) : start
        const aliasRecord = await genome.getAliasRecord(accession)
        const chr = aliasRecord ? aliasRecord.chr : accession
        // UCSC style: 0-based start, half-open end. HGVS g. is 1-based inclusive.
        return createResult(hgvs, positionPart.substring(matcher[0].length), genome, accession, null, chr, start - 1, end)

    } else if (type === "p") {

        // Protein notation not supported for search currently.  The code below is ported from Java and kept for
        // future reference.
        return null

        // // Protein position mapping: map codon(s) to genomic span.
        // const transcript = await getTranscript(browser, accession)
        // if (!transcript) return null
        //
        // const proteinPart = positionPart
        // const pm = proteinPart.match(/^[A-Za-z*]{0,3}(\d+)(?:_[A-Za-z*]{0,3}(\d+))?/)
        // if (!pm) return null
        // let p1 = parseInt(pm[1], 10)
        // const p2Str = pm[2]
        // let p2 = p1
        // if (p2Str) {
        //     p2 = parseInt(p2Str, 10)
        // }
        //
        // const codon1 = transcript.getCodon(genome, transcript.chr, p1)
        // if (!codon1 || !codon1.isGenomePositionsSet()) return null
        // let start1 = Math.min(...codon1.getGenomePositions())
        // let end1 = Math.max(...codon1.getGenomePositions())
        //
        // let regionStart = start1
        // let regionEnd = end1
        // if (p2 !== p1) {
        //     const codon2 = transcript.getCodon(genome, transcript.chr, p2)
        //     if (!codon2 || !codon2.isGenomePositionsSet()) return null
        //     let start2 = Math.min(...codon2.getGenomePositions())
        //     let end2 = Math.max(...codon2.getGenomePositions())
        //     regionStart = Math.min(start1, start2)
        //     regionEnd = Math.max(end1, end2)
        // }
        // const halfOpenEnd = regionEnd + 1
        // return {chr: transcript.chr, start: regionStart, end: halfOpenEnd}

    } else if (type === "n") {

        // Non-coding transcript mapping: n.123 or n.-123 maps relative to transcript start
        const transcript = await getTranscript(browser, accession)
        if (!transcript) return null

        // Each end of the range has an optional intronic offset (e.g., n.123, n.123_456, n.-7080_-1781, n.123+5_200-3)
        const matcher = positionPart.match(/^(-?\d+)([+-]\d+)?(?:_(-?\d+)([+-]\d+)?)?/)
        if (!matcher) return null
        if (isIncomplete(positionPart, matcher)) return incompleteResult(hgvs)

        // Adjust for transcript bases missing from the genome
        const gaps = await getTranscriptGaps(genome, accession, transcript, false)
        if (!gaps) return null

        for (const i of [1, 3]) {
            if (matcher[i] === undefined || matcher[i].startsWith("-")) continue
            const error = await checkIntronAnchor(hgvs, transcript, "n.", parseInt(matcher[i], 10), matcher[i + 1],
                n => nonCodingToGenomicPosition(transcript, n, undefined, gaps))
            if (error) return error
        }

        // Map both ends to genomic; if single, both are the same
        const g1 = nonCodingToGenomicPosition(transcript, parseInt(matcher[1], 10), matcher[2], gaps)
        const g2 = matcher[3] === undefined ? g1 :
            nonCodingToGenomicPosition(transcript, parseInt(matcher[3], 10), matcher[4], gaps)
        if (g1 <= 0 || g2 <= 0) return null

        // Normalize to genomic span regardless of strand
        return createResult(hgvs, positionPart.substring(matcher[0].length), genome, accession, transcript,
            transcript.chr, Math.min(g1, g2), Math.max(g1, g2) + 1)

    } else { // "c"

        // Coding / UTR mapping
        const transcript = await getTranscript(browser, accession)
        if (!transcript) return null

        // Each end of the range has an optional 5' UTR (-) or 3' UTR (*) prefix and an optional intronic
        // offset (e.g., c.215, c.-211-1058, c.*526_*529, c.-5_10, c.96+1_97-1)
        const matcher = positionPart.match(/^([-*]?)(\d+)([+-]\d+)?(?:_([-*]?)(\d+)([+-]\d+)?)?/)
        if (!matcher) return null
        if (isIncomplete(positionPart, matcher)) return incompleteResult(hgvs)

        for (const i of [1, 4]) {
            if (matcher[i + 1] === undefined) continue
            const prefix = matcher[i]
            const error = await checkIntronAnchor(hgvs, transcript, "c." + prefix, parseInt(matcher[i + 1], 10), matcher[i + 2],
                n => codingToGenomicPosition(genome, accession, transcript, prefix, n, undefined))
            if (error) return error
        }

        const g1 = await codingToGenomicPosition(genome, accession, transcript, matcher[1], parseInt(matcher[2], 10), matcher[3])
        const g2 = matcher[5] === undefined ? g1 :
            await codingToGenomicPosition(genome, accession, transcript, matcher[4], parseInt(matcher[5], 10), matcher[6])
        if (g1 <= 0 || g2 <= 0) return null

        return createResult(hgvs, positionPart.substring(matcher[0].length), genome, accession, transcript,
            transcript.chr, Math.min(g1, g2), Math.max(g1, g2) + 1)
    }

}

/**
 * True if only part of the position could be parsed, for example the uncertain range "c.96+?_97-?".  The
 * location would be misleading.
 */
function isIncomplete(positionPart, matcher) {
    const next = positionPart.charAt(matcher[0].length)
    return next !== "" && "_+-?*".includes(next)
}

/**
 * For error messages.  Names the transcript used if the notation does not, e.g. "BRAF:c.1799T>A".
 */
function withTranscript(hgvs, transcript) {
    if (!transcript) return hgvs
    const id = transcript.id || transcript.name
    const ncbiId = transcript.ncbiId   // MANE transcripts are named by Ensembl id
    const accession = hgvs.substring(0, hgvs.indexOf(':')).replace(/\(.*/, "").toUpperCase()
    if (!id || accession === String(id).toUpperCase() || (ncbiId && accession === ncbiId.toUpperCase())) return hgvs
    return `${hgvs} (transcript ${ncbiId || id})`
}

/**
 * A result for a notation that can not be located reliably.  The message says why.
 */
function errorResult(message) {
    return {message}
}

function incompleteResult(hgvs) {
    return errorResult(`${hgvs}: the position is uncertain or can not be read`)
}

/**
 * Convert one end of a coding (c.) position to a 0-based genomic position.  Returns -1 if it can not be mapped.
 *
 * @param prefix "-" for the 5' UTR, "*" for the 3' UTR, otherwise empty
 * @param n the position, without the prefix
 * @param offset intronic offset, or undefined
 */
async function codingToGenomicPosition(genome, accession, transcript, prefix, n, offset) {
    let position
    if (!prefix) {
        // Adjust for transcript bases missing from the genome
        const gaps = await getTranscriptGaps(genome, accession, transcript, true)
        if (!gaps) return -1
        const p = removeGaps(n, gaps)
        if (p === undefined) return -1
        position = codingToGenomePosition(transcript, p)
    } else {
        // UTR positions are counted along the exons from the first or last coding base
        const utr5 = prefix === "-"
        const gaps = await getTranscriptGaps(genome, accession, transcript, false)
        if (!gaps) return -1
        const codingBase = utr5 ? await firstCodingBase(genome, accession, transcript, gaps) : lastCodingBase(transcript, gaps)
        if (codingBase === undefined) return -1
        position = utrToGenomicPosition(transcript, utr5 ? codingBase - n : codingBase + n, gaps)
    }
    if (position <= 0) return -1
    return applyOffset(transcript, position, offset)
}

/**
 * Convert one end of a non-coding (n.) position to a 0-based genomic position.  Returns -1 if it can not be mapped.
 *
 * @param offset intronic offset, or undefined
 */
function nonCodingToGenomicPosition(transcript, t, offset, gaps) {
    if (t > 0) t = removeGaps(t, gaps)
    if (t === undefined) return -1
    const position = transcriptPositionToGenomicPosition(transcript, t)
    if (position <= 0) return -1
    return applyOffset(transcript, position, offset)
}

/**
 * An intronic offset is counted from the last base of an exon (+) or the first base of an exon (-).  Returns an
 * error result if the position the offset is counted from is neither, the notation is not valid and the
 * location would not be the one intended.  A valid position is suggested if there is one nearby.
 *
 * @param label     notation up to the position, for example "c." or "c.*"
 * @param n         the position the offset is counted from
 * @param offset    intronic offset, or undefined
 * @param toGenomic converts a position to a 0-based genomic position, can be async
 * @return an error result, or null if the notation is valid
 */
async function checkIntronAnchor(hgvs, transcript, label, n, offset, toGenomic) {
    if (offset === undefined || !transcript.exons) return null
    const last = offset.startsWith("+")
    const position = await toGenomic(n)
    if (position <= 0 || isExonEdge(transcript, position, last)) return null

    // Outside the transcript there are no introns, the offset is a plain count of bases (e.g. c.-211-1058)
    const target = applyOffset(transcript, position, offset)
    if (position < transcript.start || position >= transcript.end ||
        target < transcript.start || target >= transcript.end) return null

    let message = `${withTranscript(hgvs, transcript)}: ${label}${n} is not the ${last ? "last" : "first"} base of an exon.`
    // The search is limited to a few bases, a suggestion further away is as likely to be wrong
    for (let k = 1; k <= 5 && !message.endsWith("?"); k++) {
        for (const candidate of [n - k, n + k]) {
            if (candidate > 0 && isExonEdge(transcript, await toGenomic(candidate), last)) {
                message += `  Did you mean ${label}${candidate}${offset}?`
                break
            }
        }
    }
    return errorResult(message)
}

/**
 * True if the 0-based genomic position is the last, or first, base of an exon in the direction of transcription.
 */
function isExonEdge(transcript, position, last) {
    const end = last === (transcript.strand === '+')
    return transcript.exons.some(exon => position === (end ? exon.end - 1 : exon.start))
}

/**
 * Apply an intronic offset, which is in the direction of transcription.
 */
function applyOffset(transcript, position, offset) {
    if (offset === undefined) return position
    const o = parseInt(offset, 10)
    return transcript.strand === '-' ? position - o : position + o
}

/**
 * Create the search result for a location, 0-based and half-open.  If the notation is a substitution, for
 * example "c.215C>G", its reference base is compared to the genome.  A difference means the location is not the
 * one intended, the result is an error.
 *
 * @param variant    the notation following the position, e.g. "C>G"
 * @param transcript the transcript for "c" and "n" notations, otherwise null
 */
async function createResult(hgvs, variant, genome, accession, transcript, chr, start, end) {

    const matcher = variant.match(/^([ACGTU])>/i)
    const sequence = end - start === 1 && matcher ? await getSequence(genome, chr, start, end) : undefined
    if (sequence && sequence.length === 1) {
        const negative = transcript && transcript.strand === '-'
        const genomeBase = negative ? complementBase(sequence.toUpperCase()) : sequence.toUpperCase()
        let base = matcher[1].toUpperCase()
        if (base === 'U') base = 'T'
        if (base !== genomeBase && !(await isKnownMismatch(genome, accession, transcript, start))) {
            return errorResult(`${withTranscript(hgvs, transcript)}: reference base ${base} does not match the genome, ` +
                `which has ${genomeBase} at ${chr}:${end}${negative ? " (reverse strand)" : ""}`)
        }
    }
    // Not a deletion-insertion, which can also be written with the deleted bases ("delAGinsGC")
    if (/^(del|dup)(?!.*ins)/i.test(variant)) {
        const shift = await leftAlignShift(genome, chr, start, end)
        start -= shift
        end -= shift
    }
    return {chr, start, end}
}

/**
 * Return the genome sequence, or undefined if it is not available.
 */
async function getSequence(genome, chr, start, end) {
    try {
        return await genome.getSequence(chr, start, end)
    } catch (e) {
        log.error("Error fetching sequence", e)
        return undefined
    }
}

/**
 * A deletion or duplication in a repeat has the same result at more than one position.  HGVS names the position
 * furthest along the transcript, alignments and VCF files use the leftmost position on the genome.  Returns the
 * number of bases the 0-based half-open interval can be moved left with the same result.
 */
async function leftAlignShift(genome, chr, start, end) {
    const chunk = 100
    let shift = 0
    while (start - shift > 0) {
        const n = Math.min(chunk, start - shift)
        const left = await getSequence(genome, chr, start - shift - n, start - shift)
        const right = await getSequence(genome, chr, end - shift - n, end - shift)
        if (!left || !right || left.length !== n || right.length !== n) break
        let i = 0
        while (i < n && "ACGT".includes(left.charAt(n - 1 - i).toUpperCase()) &&
        left.charAt(n - 1 - i).toUpperCase() === right.charAt(n - 1 - i).toUpperCase()) {
            i++
        }
        shift += i
        if (i < n) break
    }
    return shift
}

/**
 * True if the transcript is known to differ from the genome at the position.
 */
async function isKnownMismatch(genome, accession, transcript, position) {
    const diffs = transcript ? await genome.getRefseqDiffs(accession, transcript) : null
    return (diffs || []).some(diff =>
        diff.name && diff.name.startsWith("Mismatch") && diff.start <= position && position < diff.end)
}

async function getTranscript(browser, accession) {
    return searchFeatures(browser, accession)
}

/**
 * Convert a transcript position (1-based, from transcription start) to genomic position
 * for non-coding transcripts. Walks through exons to find the genomic coordinate.
 */
function transcriptPositionToGenomicPosition(transcript, transcriptPos) {
    // Handle positions upstream of transcript start (negative n. values)
    if (transcriptPos <= 0) {
        const d = Math.abs(transcriptPos)
        return transcript.strand === '+' ? (transcript.start - d) : (transcript.end + d - 1)
    }

    const exons = transcript.exons
    if (!exons || exons.length === 0) {
        // No exons, treat as simple feature
        if (transcript.strand === '+') {
            return transcript.start + transcriptPos - 1
        } else {
            return transcript.end - transcriptPos + 1
        }
    }

    const positive = transcript.strand === '+'
    let accumulatedLength = 0

    // Sort exons appropriately based on strand
    const sortedExons = exons.slice()
    if (!positive) {
        sortedExons.sort((e1, e2) => e2.start - e1.start)
    } else {
        sortedExons.sort((e1, e2) => e1.start - e2.start)
    }

    for (const exon of sortedExons) {
        const exonLength = exon.end - exon.start
        if (accumulatedLength + exonLength >= transcriptPos) {
            // Position is in this exon
            const offsetInExon = transcriptPos - accumulatedLength - 1
            if (positive) {
                return exon.start + offsetInExon
            } else {
                return exon.end - offsetInExon - 1
            }
        }
        accumulatedLength += exonLength
    }

    // Position beyond transcript end
    return -1
}

/**
 * Return the differences in length between the transcript and its genomic exons, in transcription order.  Each gap
 * is {position, length}, where position is the number of exon bases preceding the difference, and length is the
 * number of transcript bases missing from the exons at that point (negative if the exons have extra bases).  Returns
 * null if the differences could not be read, in which case positions are unreliable.
 *
 * @param coding if true count coding bases only (c. notation), otherwise all exon bases (n. notation)
 * @return {Promise<[{position: number, length: number}]|null>}
 */
async function getTranscriptGaps(genome, accession, transcript, coding) {

    const exons = transcript.exons
    if (!exons) return []

    const diffs = await genome.getRefseqDiffs(accession, transcript)
    if (!diffs) return null

    const gaps = new Map()
    const addGap = (position, length) => gaps.set(position, (gaps.get(position) || 0) + length)

    const positive = transcript.strand === '+'
    const introns = new Set()
    for (const diff of diffs) {

        // Unaligned bases at the start of the transcript, e.g. "Transcript Skip: first213del", c.-183_30del
        if (diff.name && diff.name.startsWith("Transcript Skip: first")) {
            if (coding) {
                const match = diff.hgvsCN.match(/:c\.(?:.*_)?(\d+)del/)
                if (match) addGap(0, parseInt(match[1], 10))
            } else {
                addGap(0, parseInt(diff.txEnd, 10))
            }
            continue
        }

        const txSkipped = parseInt(diff.txSkipped, 10)
        const gSkipped = parseInt(diff.gSkipped, 10)
        // Skip base mismatches, and the "shifted" duplicate record of gaps with ambiguous placement
        if ((txSkipped === 0 && gSkipped === 0) || diff.shiftL !== "0" || diff.shiftR !== "0") {
            continue
        }

        let {start, end} = diff
        let length = txSkipped - gSkipped

        // Gaps are often represented by an intron, which can also exclude a few aligned bases.  Count these
        // as missing.  An intron can contain more than 1 gap.
        for (let i = 1; i < exons.length; i++) {
            const intronStart = exons[i - 1].end
            const intronEnd = exons[i].start
            if ((intronStart <= start && end <= intronEnd) || (start < intronEnd && end > intronStart)) {
                start = Math.min(start, intronStart)
                end = Math.max(end, intronEnd)
                if (!introns.has(i)) {
                    introns.add(i)
                    length += intronEnd - intronStart
                }
                break
            }
        }

        let position = 0
        for (const exon of exons) {
            if (coding && getCodingLength(exon) === 0) continue
            const exonStart = coding ? getCodingStart(exon) : exon.start
            const exonEnd = coding ? getCodingEnd(exon) : exon.end
            position += Math.max(0, positive ?
                Math.min(exonEnd, start) - exonStart :
                exonEnd - Math.max(exonStart, end))
        }
        // A gap before the first coding base is in the UTR and does not affect coding positions
        if (!coding || position > 0) {
            addGap(position, length)
        }
    }

    return Array.from(gaps, ([position, length]) => ({position, length})).sort((a, b) => a.position - b.position)
}

/**
 * Convert a 1-based transcript position to the equivalent position counting only bases in the genomic exons.
 * Returns undefined if the position is in a gap.
 */
function removeGaps(position, gaps) {
    for (const gap of gaps) {
        // Preceding gaps have been removed from "position" at this point
        if (position <= gap.position) break
        if (position <= gap.position + gap.length) return undefined
        position -= gap.length
    }
    return position
}

/**
 * Inverse of removeGaps
 */
function addGaps(position, gaps) {
    let missing = 0
    for (const gap of gaps) {
        if (gap.position < position) missing += gap.length
    }
    return position + missing
}

/**
 * Return the 1-based transcript position of a genomic position, which must be in an exon.
 */
function genomicToTranscriptPosition(transcript, position, gaps) {
    const positive = transcript.strand === '+'
    let count = 0
    for (const exon of transcript.exons) {
        count += Math.max(0, positive ?
            Math.min(exon.end, position + 1) - exon.start :
            exon.end - Math.max(exon.start, position))
    }
    return addGaps(count, gaps)
}

/**
 * Return the transcript position of c.1, or undefined if the transcript is not coding.
 */
async function firstCodingBase(genome, accession, transcript, gaps) {
    const genomePosition = codingToGenomePosition(transcript, 1)
    if (genomePosition <= 0) return undefined
    let position = genomicToTranscriptPosition(transcript, genomePosition, gaps)
    if (gaps.length > 0 && gaps[0].position === 0) {
        // The start of the transcript is not aligned, this can include coding bases
        const codingGaps = await getTranscriptGaps(genome, accession, transcript, true)
        if (!codingGaps) return undefined
        if (codingGaps.length > 0 && codingGaps[0].position === 0) {
            position -= codingGaps[0].length
        }
    }
    return position
}

/**
 * Return the transcript position of the last coding base, or undefined if the transcript is not coding.
 */
function lastCodingBase(transcript, gaps) {
    let codingLen = 0
    for (const exon of transcript.exons || []) {
        codingLen += getCodingLength(exon)
    }
    const genomePosition = codingToGenomePosition(transcript, codingLen)
    return genomePosition <= 0 ? undefined : genomicToTranscriptPosition(transcript, genomePosition, gaps)
}

/**
 * Convert a transcript position to a genomic position.  Positions beyond the ends of the transcript are counted
 * along the genome.  Returns -1 if the position is missing from the genome.
 */
function utrToGenomicPosition(transcript, position, gaps) {
    const positive = transcript.strand === '+'
    if (position < 1) {
        return positive ? transcript.start + position - 1 : transcript.end - position
    }
    position = removeGaps(position, gaps)
    if (position === undefined) return -1

    let length = 0
    for (const exon of transcript.exons) {
        length += exon.end - exon.start
    }
    if (position > length) {
        const distance = position - length
        return positive ? transcript.end + distance - 1 : transcript.start - distance
    }
    return transcriptPositionToGenomicPosition(transcript, position)
}

/**
 * Return the coding (c.) position of an exon base, for example "123", "-45" (5' UTR), or "*6" (3' UTR).
 * Returns undefined if it can not be determined.
 */
async function getCodingPosition(genome, accession, transcript, position) {

    const positive = transcript.strand === '+'
    for (const exon of transcript.exons) {
        if (getCodingLength(exon) > 0 && position >= getCodingStart(exon) && position < getCodingEnd(exon)) {
            const gaps = await getTranscriptGaps(genome, accession, transcript, true)
            return gaps ? `${addGaps(genomeToCodingPosition(position, positive, transcript.exons) + 1, gaps)}` : undefined
        }
    }

    const gaps = await getTranscriptGaps(genome, accession, transcript, false)
    if (!gaps) return undefined
    const firstCoding = await firstCodingBase(genome, accession, transcript, gaps)
    const lastCoding = lastCodingBase(transcript, gaps)
    if (firstCoding === undefined || lastCoding === undefined) return undefined

    const transcriptPosition = genomicToTranscriptPosition(transcript, position, gaps)
    return transcriptPosition < firstCoding ?
        `-${firstCoding - transcriptPosition}` :
        `*${transcriptPosition - lastCoding}`
}

/**
 * Translate a 1-based coding position to a 0-based genomic position.  Supports HGVS parsing
 *
 * @param codingPosition 1-based coding position
 * @return 0-based genomic position, or -1 if not found.
 */
function codingToGenomePosition(feature, codingPosition) {
    if (codingPosition <= 0) {
        return -1
    }
    const cdna = codingPosition - 1  // Convert to 0-based

    const exons = feature.exons
    if (!exons) {
        return -1
    }

    const strand = feature.strand
    // if (strand === 'NONE') {
    //     throw new Error("Cannot translate from coding position on an unstranded feature.")
    // }
    const positive = strand === '+'

    let codingLength = 0
    for (let i = 0; i < exons.length; i++) {
        const exon = positive ? exons[i] : exons[exons.length - 1 - i]
        const exonCodingLength = getCodingLength(exon)
        if (codingLength + exonCodingLength > cdna) {
            const cdnaOffset = cdna - codingLength
            if (positive) {
                return getCodingStart(exon) + cdnaOffset
            } else {
                return getCodingEnd(exon) - 1 - cdnaOffset
            }
        }
        codingLength += exonCodingLength
    }

    return -1
}

/**
 * Returns genomic HGVS notation: <RefSeqAccession>:g.<position>
 * Example: NC_000001.11:g.1234567
 */
async function getHGVSPosition(genome, chr, position) {
    try {
        const aliasRecord = await genome.getAliasRecord(chr)
        let accession = null

        if (aliasRecord) {
            for (const alias of Object.values(aliasRecord)) {
                if (alias.startsWith("NC_") || alias.startsWith("NT_") || alias.startsWith("NW_") ||
                    alias.startsWith("NG_") || alias.startsWith("NM_") || alias.startsWith("NR_") ||
                    alias.startsWith("NP_")) {
                    accession = alias
                    break
                }
            }
        }

        if (!accession) {
            accession = chr
        }

        return `${accession}:g.${position}`
    } catch (e) {
        log.error("Error getting HGVS position", e)
        return null
    }
}

/**
 * Returns HGVS annotation for the position, for ref and alt bases.  If a MANE transcript is available that is
 * used with coding notation (c.), otherwise genome position is used with genomic notation (g.).
 * Example: NM_000302.3:c.1234A>G or NM_000302.3:c.123+5T>C (intronic) or NC_000001.11:g.1234567G>A
 *
 * @param genome The genome
 * @param chr The chromosome name
 * @param position The genomic position (0-based)
 * @param reference The reference base (single-character string)
 * @param alternate The alternate base (single-character string)
 * @return {Promise<string|null>} HGVS notation string, or null if error
 */
async function createHGVSAnnotation(genome, chr, position, reference, alternate) {

    try {
        const transcript = await genome.getManeTranscriptAt(chr, position)

        if (transcript && transcript.exons) {

            // Ensure bases are uppercase
            reference = reference.toUpperCase()
            alternate = alternate.toUpperCase()

            if (transcript.strand === '-') {
                reference = complementBase(reference)
                alternate = complementBase(alternate)
            }


            let positionString = ""

            let transcriptName = transcript.name
            for (const key of Object.keys(transcript)) {
                const value = transcript[key]
                if (typeof value === 'string' && (value.startsWith("NM_") || value.startsWith("NR_"))) {
                    transcriptName = value
                    break
                }
            }

            if (transcriptName) {
                // Check if position is within an exon (coding or non-coding)
                let positionIsInExon = false
                for (const exon of transcript.exons) {
                    if (position >= exon.start && position < exon.end) {
                        positionIsInExon = true
                        break
                    }
                }

                const positive = transcript.strand === '+'

                if (positionIsInExon) {
                    const codingPosition = await getCodingPosition(genome, transcriptName, transcript, position)
                    if (codingPosition) {
                        positionString = `${transcriptName}:c.${codingPosition}`
                    }
                } else {
                    // Position is intronic - find nearest exon boundary
                    // For HGVS, we reference the nearest base in the nearest exon
                    let nearestExonEdge = -1
                    let minDistance = Number.MAX_SAFE_INTEGER

                    for (const exon of transcript.exons) {
                        // Check distance to the base at the start side of the exon
                        // exon.start is 0-based inclusive
                        const distToStart = Math.abs(position - exon.start)
                        if (distToStart > 0 && distToStart < minDistance) {
                            minDistance = distToStart
                            nearestExonEdge = exon.start
                        }

                        // Check distance to the base at the end side of the exon
                        // exon.end is 0-based exclusive, so last base is at end-1
                        const distToEnd = Math.abs(position - (exon.end - 1))
                        if (distToEnd > 0 && distToEnd < minDistance) {
                            minDistance = distToEnd
                            nearestExonEdge = exon.end - 1
                        }
                    }

                    const codingPosition = nearestExonEdge < 0 ? undefined :
                        await getCodingPosition(genome, transcriptName, transcript, nearestExonEdge)
                    if (codingPosition) {
                        // Calculate offset: positive = downstream of exon, negative = upstream of exon
                        let offset = position - nearestExonEdge
                        // For positive strand: + means to the right, - means to the left
                        // For negative strand: + means to the left (genomically), - means to the right
                        // But in HGVS, the sign is relative to transcript direction, so we need to flip for negative strand
                        if (!positive) {
                            offset = -offset
                        }
                        const sign = offset >= 0 ? "+" : ""
                        positionString = `${transcriptName}:c.${codingPosition}${sign}${offset}`
                    }
                }
            }

            if (positionString) {
                return positionString + reference + ">" + alternate
            }

            // No coding position, restore the genomic strand for the fallback
            if (transcript.strand === '-') {
                reference = complementBase(reference)
                alternate = complementBase(alternate)
            }
        }

        // Fallback to genomic notation
        const aliasRecord = await genome.getAliasRecord(chr)
        let accession = chr

        if (aliasRecord) {
            for (const alias of Object.values(aliasRecord)) {
                if (alias.startsWith("NC_") || alias.startsWith("NT_") || alias.startsWith("NW_") ||
                    alias.startsWith("NG_") || alias.startsWith("NM_") || alias.startsWith("NR_") ||
                    alias.startsWith("NP_")) {
                    accession = alias
                    break
                }
            }
        }

        // HGVS genomic coordinate is 1-based; position parameter is 0-based
        return `${accession}:g.${position + 1}${reference}>${alternate}`
    } catch (e) {
        log.error("Error creating HGVS annotation", e)
        return null
    }
}

// Helper function to complement a base (string)
function complementBase(base) {
    const complementMap = { 'A': 'T', 'T': 'A', 'C': 'G', 'G': 'C' }
    return complementMap[base] || base
}

function genomeToCodingPosition(genomePosition, positive, exons) {

    if (exons) {

        /*
         We loop over all exons, either from the beginning or the end.
         Increment position only on coding regions.
         */

        let codingOffset = 0

        for (let exnum = 0; exnum < exons.length; exnum++) {

            const exon = positive ? exons[exnum] : exons[exons.length - 1 - exnum]

            if (exon.start <= genomePosition && exon.end > genomePosition) {
                const delta = positive
                    ? genomePosition - getCodingStart(exon)
                    : getCodingEnd(exon) - genomePosition - 1
                return codingOffset + delta
            }

            codingOffset += getCodingLength(exon)
        }
    }
    return -1
}



export const HGVS = {
    isValidHGVS,
    search,
    getHGVSPosition,
    createHGVSAnnotation
}
