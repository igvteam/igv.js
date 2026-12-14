import "./utils/mockObjects.js"
import {assert} from 'chai'
import {reverseComplementSequence, complementSequence, complementBase} from "../js/util/sequenceUtils.js"

suite("testSequenceUtils", function () {


    test("Complement sequence", async function () {


        const sequence = "ATCG"
        const expectedSequence = "TAGC"
        const compSequence = complementSequence(sequence)
        assert.equal(compSequence, expectedSequence)
        assert.equal(complementSequence("*"), "*")

    })

    test("Reverse complement sequence", function () {

        const sequence = "ACCTGAG"
        const expectedSequence = "CTCAGGT"
        const revCompSequence = reverseComplementSequence(sequence)
        assert.equal(revCompSequence, expectedSequence)
        assert.equal(reverseComplementSequence("*"), "*")
    })

    test("Complement base", function () {

        assert.equal(complementBase('A'), 'T')
        assert.equal(complementBase('a'), 't')
        assert.equal(complementBase('C'), 'G')
        assert.equal(complementBase('c'), 'g')
        assert.equal(complementBase('G'), 'C')
        assert.equal(complementBase('g'), 'c')
        assert.equal(complementBase('T'), 'A')
        assert.equal(complementBase('t'), 'a')

        assert.equal(complementBase('N'), 'N')
        assert.equal(complementBase('n'), 'n')
        assert.equal(complementBase('X'), 'X')
        assert.equal(complementBase('*'), '*')

    })

    test("Complement IUPAC ambiguity codes", function () {

        // W (A|T) and S (C|G) are self-complementary
        assert.equal(complementBase('W'), 'W')
        assert.equal(complementBase('w'), 'w')
        assert.equal(complementBase('S'), 'S')
        assert.equal(complementBase('s'), 's')

        const expected = {
            R: 'Y', Y: 'R',
            K: 'M', M: 'K',
            B: 'V', V: 'B',
            D: 'H', H: 'D',
            W: 'W', S: 'S',
            N: 'N'
        }
        for (const [base, comp] of Object.entries(expected)) {
            assert.equal(complementBase(base), comp, base)
            assert.equal(complementBase(base.toLowerCase()), comp.toLowerCase(), base.toLowerCase())
        }

        assert.equal(complementSequence("ACGTRYKMBVDHWSN"), "TGCAYRMKVBHDWSN")
        assert.equal(complementSequence("acgtrykmbvdhwsn"), "tgcayrmkvbhdwsn")
        assert.equal(complementSequence("WSws"), "WSws")

        assert.equal(reverseComplementSequence("ACGTRYKMBVDHWSN"), "NSWDHBVKMRYACGT")
        assert.equal(reverseComplementSequence("acgtrykmbvdhwsn"), "nswdhbvkmryacgt")
        assert.equal(reverseComplementSequence("AWSG"), "CSWT")
    })


})