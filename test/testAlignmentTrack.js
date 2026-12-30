import "./utils/mockObjects.js"
import {assert} from 'chai'
import {JSDOM} from 'jsdom'
import BAMTrack from "../js/bam/bamTrack.js"
import {createGenome} from "./utils/MockGenome.js"

suite("testAlignmentTrack", function () {

    const browser = {
        genome: createGenome(),
        on: () => {
        },
        off: () => {
        }
    }

    const mockDocument = global.document
    let dom

    // Building the track menu requires a real DOM
    suiteSetup(function () {
        dom = new JSDOM("<!DOCTYPE html><body></body>")
        global.document = dom.window.document
    })

    suiteTeardown(function () {
        global.document = mockDocument
        dom.window.close()
    })

    function createTrack(config) {
        return new BAMTrack({type: 'alignment', format: 'bam', url: 'test/data/bam/gstt1_sample.bam', ...config}, browser)
    }

    /**
     * Return the "Group by" items of the track menu as {key, label, selected} objects
     */
    function groupByItems(track) {
        const items = []
        const alignmentTrack = track.alignmentTrack
        const groupByCB = alignmentTrack.groupByCB
        alignmentTrack.groupByCB = function (item, selected) {
            items.push({key: item.key, label: item.label, selected})
            return groupByCB.call(this, item, selected)
        }
        alignmentTrack.menuItemList()
        return items
    }

    // Options with an argument are added to the menu when a track is created from a config, for example when
    // loading a session.
    for (let groupBy of ["base:chr22:24,375,132", "insertion:chr22:24,375,132", "tag:HP"]) {

        test(`group by menu item restored from session - ${groupBy}`, function () {

            const track = createTrack()
            track.alignmentTrack.groupBy = groupBy
            const state = JSON.parse(JSON.stringify(track.getState()))
            assert.equal(state.groupBy, groupBy)

            const restored = createTrack(state)
            assert.equal(restored.alignmentTrack.groupBy, groupBy)

            const selected = groupByItems(restored).filter(item => item.selected)
            assert.deepEqual(selected, [{key: groupBy, label: groupBy, selected: true}])
        })
    }
})
