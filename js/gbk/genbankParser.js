import {igvxhr} from "../../node_modules/igv-utils/src/index.js"
import getDataWrapper from "../feature/dataWrapper.js"
import Genbank from "./genbank.js"

const wsRegex = /\s+/

const genbankCache = new Map();

async function loadGenbank(url) {
    let genbank = genbankCache.get(url);

    if (!genbank) {
        const data = await igvxhr.loadString(url, {});
        genbank = parseGenbank(data);
        genbank.url = url
        genbankCache.set(url, genbank);
    }

    return genbank;
}


function parseGenbank(data) {


    if (!data) return null

    const dataWrapper = getDataWrapper(data)

    // Read locus
    let line = dataWrapper.nextLine()
    const tokens = line.split(/\s+/)
    if (tokens[0].toUpperCase() !== "LOCUS") {
        throw Error("Expected `LOCUS` line.  Found: " + line)
    }
    const locus = tokens[1].trim()

    // Loop until FEATURES section
    let accession, aliases
    do {
        line = dataWrapper.nextLine()
        if (line.startsWith("ACCESSION")) {
            const tokens = line.split(wsRegex)
            if (tokens.length < 2) {
                throw Error("Genbank file missing ACCESSION number.")
            } else {
                accession = tokens[1].trim()
            }
        } else if (line.startsWith("ALIASES")) {
            // NOTE - this is an IGV extension
            const tokens = line.split(wsRegex)
            if (tokens.length > 1) {
                aliases = tokens[1].split(",")
            }

        }
    }
    while (line && !line.startsWith("FEATURES"))

    const chr = accession || locus
    const {features, nextLine} = parseFeatures(chr, dataWrapper)

    // Skip any other section (e.g. CONTIG) to the sequence, or to the end of a record that has none
    line = nextLine
    while (line !== undefined && !line.startsWith("ORIGIN") && !line.startsWith("//")) {
        line = dataWrapper.nextLine()
    }
    const sequence = line !== undefined && line.startsWith("ORIGIN") ? parseSequence(dataWrapper) : ""

    return new Genbank({chr, locus, accession, aliases, features, sequence})
}


/**
 * Read the origin section.   Example...
 * <p/>
 * ORIGIN
 * 1 gatcctccat atacaacggt atctccacct caggtttaga tctcaacaac ggaaccattg
 * 61 ccgacatgag acagttaggt atcgtcgaga gttacaagct aaaacgagca gtagtcagct
 * 121 ctgcatctga agccgctgaa gttctactaa gggtggataa catcatccgt gcaagaccaa
 *
 * @param reader
 */
function parseSequence(dataWrapper) {

    let nextLine
    let sequence = ""

    while ((nextLine = dataWrapper.nextLine()) && !nextLine.startsWith("//")) {
        nextLine = nextLine.trim()
        const tokens = nextLine.split(/\s+/)
        for (let i = 1; i < tokens.length; i++) {
            sequence += tokens[i]
        }
    }
    return sequence
}

/**
 * FEATURES             Location/Qualifiers
 * source          1..105338
 * /organism="Homo sapiens"
 * /mol_type="genomic DNA"
 * /db_xref="taxon:9606"
 * /chromosome="10"
 * gene            1..105338
 * /gene="PTEN"
 * /note="Derived by automated computational analysis using
 * gene prediction method: BestRefseq."
 * /db_xref="GeneID:5728"
 * /db_xref="HGNC:9588"
 * /db_xref="HPRD:03431"
 * /db_xref="MIM:601728"
 * <p/>
 * CDS             join(1033..1111,30588..30672,62076..62120,67609..67652,
 * 69576..69814,88681..88822,94416..94582,97457..97681,
 * 101850..102035)
 * /gene="PTEN"
 *
 * @param reader
 * @throws IOException
 */
function parseFeatures(chr, dataWrapper) {

    // Process features until the next section (e.g. "ORIGIN"), the end of the record, or the end of the file
    const features = []
    let currentLocQualifier
    let nextLine
    let errorCount = 0
    let f

    do {
        nextLine = dataWrapper.nextLine()

        if (nextLine === "") {
            continue  // Not sure this is legal in a gbk file
        }

        // A line starting in column 0 (ORIGIN, CONTIG, "//") ends the feature table
        if (nextLine === undefined || !/\s/.test(nextLine.charAt(0))) {
            break
        }

        if (nextLine.length < 6) {
            if (errorCount < 10) {
                console.warn("Unexpected line in genbank file (skipping): " + nextLine)
            }
            errorCount++
            continue
        }

        if (nextLine.charAt(5) !== ' ') {

            if (f) {
                addLocQualifier(f, currentLocQualifier, chr)
            }

            let featureType = nextLine.substring(5, 21).trim()
            f = {
                chr: chr,
                type: featureType,
                attributes: {},
                getAttributeValue: function(key) {return this.attributes[key]}
            }
            currentLocQualifier = nextLine.substring(21)

            if (featureType.toLowerCase() !== "source") {
                features.push(f)
            }

        } else if (f) {
            let tmp = nextLine.substring(21).trim()
            if (tmp.length > 0) {

                // A line of a quoted value can start with '/', e.g. "... and" wrapped before "/or ..."
                const inQuotedValue = currentLocQualifier.startsWith("/") && hasOpenQuote(currentLocQualifier)
                if (tmp.startsWith("/") && !inQuotedValue) {
                    addLocQualifier(f, currentLocQualifier, chr)
                    currentLocQualifier = tmp
                } else {
                    // Lines of a quoted value are joined with a space.  Lines of a location, or of a value
                    // that is not quoted, e.g. /transl_except=(pos:join(10..11,15..15),aa:TERM), are not.
                    currentLocQualifier = currentLocQualifier + (inQuotedValue ? " " : "") + tmp
                }
            }
        }
    }
    while (true)

    if (f) {
        addLocQualifier(f, currentLocQualifier, chr)
    }

    // Leave out features that have no location in this sequence, or one that igv cannot interpret
    return {
        features: features.filter(f => f.start !== undefined),
        nextLine
    }
}

/**
 * Add a complete location or qualifier, which can span several lines in the file, to a feature.
 *
 * @param f
 * @param locQualifier - location string, or qualifier starting with "/"
 * @param chr
 */
function addLocQualifier(f, locQualifier, chr) {

    if (locQualifier.startsWith("/")) {
        // Split at the first "=", the value can contain others
        const idx = locQualifier.indexOf("=")
        if (idx > 0) {
            const keyName = locQualifier.substring(1, idx)
            let value = stripQuotes(locQualifier.substring(idx + 1))
            if (keyName === "translation") {
                // A sequence, the line breaks are not word breaks
                value = value.replace(/\s+/g, "")
            }
            f.attributes[keyName] = value

        } else {
            // TODO -- don't know how to interpret, log?
        }
    } else {
        // Assumed to be a continuation of the location string.  There are many forms of this string,
        // igv only supports "join()"

        // A complemented span of another sequence, e.g. complement(J00194.1:100..202), says nothing of the strand
        // here.  Other spans of another sequence are left out by createExons.
        const local = locQualifier.replace(/complement\([^(),]*:[^(),]*\)/g, "")

        // Crude test for strand
        const strand = local.includes("complement") ? "-" : "+"
        f.strand = strand

        // Operators can be nested and repeated, e.g. complement(join(<1..50,70..>90))
        const joinString = local.replace(/join|order|complement|[()<>]/g, "")

        // A single position is a span of one base
        const exons = createExons(joinString, chr, strand)
        if (exons.length > 0) {
            const firstExon = exons[0]
            f.start = firstExon.start
            const lastExon = exons[exons.length - 1]
            f.end = lastExon.end
            if (exons.length > 1) {
                f.exons = exons
            }
        }
    }
}

/**
 * Create a list of Exon objects from the Embl join string.  Apparently exons in embl
 * format are represented by a single CDS record.
 *
 * @param joinString
 */
function createExons(joinString, chr, strand) {

    const lociArray = joinString.split(",")
    const exons = []
    const isNegative = joinString.includes("complement")

    for (const loci of lociArray) {
        if (loci.includes(":")) {
            continue   // A span of another sequence, e.g. J00194.1:100..202
        }
        const tmp = loci.split("..")
        let exonStart = 0 // - (isNegative ? 0 : 1);

        try {
            exonStart = parseInt(tmp[0]) - 1
        } catch (e) {
            console.error(e) // Handle error appropriately
        }

        let exonEnd = exonStart + 1
        if (tmp.length > 1) {
            exonEnd = parseInt(tmp[1])
        }

        if (!Number.isFinite(exonStart) || !Number.isFinite(exonEnd)) {
            continue   // A form of location that igv does not interpret
        }

        exons.push({
            chr: chr,
            start: exonStart,
            end: exonEnd,
            strand: strand
        })
    }
    exons.sort(function (a, b) {
        return a.start - b.start
    })

    return exons

}

/**
 * Return true if a qualifier has a quoted value that is not yet closed, i.e. it continues on the next line.
 * A quote within a value is written as two quotes, so a complete value has an even number of them.
 *
 * @param qualifier - qualifier starting with "/", as read so far
 */
function hasOpenQuote(qualifier) {
    const value = qualifier.substring(qualifier.indexOf("=") + 1)
    return value.startsWith('"') && value.split('"').length % 2 === 0
}

function stripQuotes(value) {
    if (value.startsWith('"') && value.endsWith('"')) {
        // A quote within a value is written as two quotes
        value = value.substring(1, value.length - 1).replaceAll('""', '"')
    }
    return value
}

export {loadGenbank, parseGenbank}
