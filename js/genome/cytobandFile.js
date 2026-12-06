import {buildOptions, isDataURL} from "../util/igvUtils.js"
import {BGZip, igvxhr, StringUtils} from "../../node_modules/igv-utils/src/index.js"
import {Cytoband} from "./cytoband.js"
import Chromosome from "./chromosome.js"

class CytobandFile {

    cytobands = new Map()
    #loading

    constructor(url, config, genome) {
        this.url = url;
        this.config = config;
        this.genome = genome
    }

    async getCytobands(chr) {
        // The file is loaded once, on first use; a failed load is not retried
        this.#loading ??= this.#loadCytobands()
        await this.#loading
        const bands = this.cytobands.get(chr)
        if (bands) return bands

        const aliasRecord = await this.genome?.getAliasRecord(chr)
        if (aliasRecord) {
            for (const name of Object.values(aliasRecord)) {
                const matching = this.cytobands.get(name)
                if (matching) return matching
            }
        }
    }


    /**
     * Load a UCSC bigbed cytoband file. Features are in bed+4 format.
     * {
     *   "chr": "chr1",
     *   "start": 0,
     *   "end": 1735965,
     *   "name": "p36.33",
     *   "gieStain": "gneg"
     * }
     * @returns {Promise<*[]>}
     */
    async #loadCytobands() {

        let data
        if (isDataURL(this.url)) {
            const plain = BGZip.decodeDataURI(this.url)
            data = ""
            const len = plain.length
            for (let i = 0; i < len; i++) {
                data += String.fromCharCode(plain[i])
            }
        } else {
            data = await igvxhr.loadString(this.url, buildOptions(this.config))
        }

        let lastChr
        let bands = []
        const lines = StringUtils.splitLines(data)
        for (let line of lines) {

            const tokens = line.split("\t")
            const chrName = tokens[0]
            if (!lastChr) lastChr = chrName

            if (chrName !== lastChr) {
                this.cytobands.set(lastChr, bands)
                bands = []
                lastChr = chrName
            }

            if (tokens.length === 5) {
                //10	0	3000000	p15.3	gneg
                const start = parseInt(tokens[1])
                const end = parseInt(tokens[2])
                const name = tokens[3]
                const stain = tokens[4]
                bands.push(new Cytoband(start, end, name, stain))
            }
        }
        if(bands.length > 0) {
            this.cytobands.set(lastChr, bands)
        }

    }

}

export default CytobandFile

