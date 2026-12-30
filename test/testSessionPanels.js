import {assert} from 'chai'
import {flattenPanels, assignTrackOrder} from '../js/session/flattenPanels.js'

suite('Session panels', function () {

    test('panels are replaced by their tracks, in file order', function () {
        const tracks = [
            {type: "panel", name: "DataPanel", height: 180, tracks: [{name: "a", order: 9}, {name: "b"}]},
            {name: "c", order: 7},
            {type: "panel", name: "Panel1", height: 300, tracks: []},
            {type: "panel", name: "FeaturePanel", height: 90, tracks: [{name: "d", type: "sequence", order: -9007199254740991}]}
        ]

        const flat = flattenPanels(tracks)

        assert.deepEqual(flat.map(t => t.name), ["a", "b", "c", "d"])
        // The panel layout's order is dropped, a track outside a panel is left alone
        assert.deepEqual(flat.map(t => t.order), [undefined, undefined, 7, undefined])
    })

    test('a track list without panels is unchanged', function () {
        const tracks = [{name: "a", order: 9}, {name: "b", type: "merged", tracks: [{name: "m1"}, {name: "m2"}]}]
        assert.deepEqual(flattenPanels(tracks), [{name: "a", order: 9}, {name: "b", type: "merged", tracks: [{name: "m1"}, {name: "m2"}]}])
    })

    test('panel tracks keep file order among genome tracks and tracks outside panels', function () {
        // As in Browser.loadSessionObject: genome tracks first, then the session's
        const genomeTracks = [{name: "g1"}, {name: "g2"}]
        const sessionTracks = [
            {type: "panel", name: "DataPanel", tracks: [{name: "a", order: 2}, {name: "b", order: 1}]},
            {name: "c"},
            {type: "panel", name: "FeaturePanel", tracks: [{name: "d", order: 1}]}
        ]
        const configs = genomeTracks.concat(flattenPanels(sessionTracks))
        assignTrackOrder(configs)

        assert.deepEqual(configs.map(t => t.order), [1, 2, 3, 4, 5, 6])
        const sorted = configs.slice().sort((x, y) => x.order - y.order)
        assert.deepEqual(sorted.map(t => t.name), ["g1", "g2", "a", "b", "c", "d"])
    })

    test('tracks that are not an array', function () {
        // A single track configuration in place of a list, as Array.concat accepted
        assert.deepEqual(flattenPanels({name: "a"}), [{name: "a"}])
        // A panel with a single track, or none
        assert.deepEqual(flattenPanels([{type: "panel", tracks: {name: "a", order: 3}}]), [{name: "a"}])
        assert.deepEqual(flattenPanels([{type: "panel"}, {type: "panel", tracks: null}]), [])
    })
})
