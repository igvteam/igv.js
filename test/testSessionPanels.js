import {assert} from 'chai'
import {flattenPanels} from '../js/session/flattenPanels.js'

suite('Session panels', function () {

    test('panels are replaced by their tracks, in file order', function () {
        const tracks = [
            {type: "panel", name: "DataPanel", height: 180, tracks: [{name: "a", order: 9}, {name: "b"}]},
            {name: "c"},
            {type: "panel", name: "Panel1", height: 300, tracks: []},
            {type: "panel", name: "FeaturePanel", height: 90, tracks: [{name: "d", type: "sequence", order: -9007199254740991}]}
        ]

        const flat = flattenPanels(tracks)

        assert.deepEqual(flat.map(t => t.name), ["a", "b", "c", "d"])
        // Tracks from panels are ordered by position, a track outside a panel is left alone
        assert.deepEqual(flat.map(t => t.order), [1, 2, undefined, 4])
    })

    test('a track list without panels is unchanged', function () {
        const tracks = [{name: "a", order: 9}, {name: "b", type: "merged", tracks: [{name: "m1"}, {name: "m2"}]}]
        assert.deepEqual(flattenPanels(tracks), [{name: "a", order: 9}, {name: "b", type: "merged", tracks: [{name: "m1"}, {name: "m2"}]}])
    })
})
