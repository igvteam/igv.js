/**
 * Expand "panel" entries in a session's track list.  IGV desktop writes these when its optional 2.x panel layout
 * is in use.  A panel is a container with a name, a height, and a "tracks" array.  igv.js has no panels, so the
 * container is ignored and its tracks are presented in the order they appear in the file.  To that end any order
 * recorded for a track in a panel is removed, as it is not comparable between panels, leaving the track to be
 * ordered by its position (see assignTrackOrder).
 *
 * @param tracks array of track configurations, possibly including panels.  A single configuration is accepted.
 * @returns {Array} track configurations with the panels replaced by their tracks
 */
function flattenPanels(tracks) {
    const flat = []
    for (const config of asArray(tracks)) {
        if (config && "panel" === config.type) {
            for (const child of asArray(config.tracks)) {
                if (child && typeof child === "object") {
                    delete child.order
                }
                flat.push(child)
            }
        } else {
            flat.push(config)
        }
    }
    return flat
}

/**
 * Give each track configuration without an explicit order one matching its position among such tracks, so that
 * tracks are presented in the order listed unless explicitly ordered.
 *
 * @param trackConfigurations array of track configurations, modified in place
 */
function assignTrackOrder(trackConfigurations) {
    let trackOrder = 1
    for (const t of trackConfigurations) {
        if (undefined === t.order) {
            t.order = trackOrder++
        }
    }
}

function asArray(value) {
    if (undefined === value || null === value) return []
    return Array.isArray(value) ? value : [value]
}

export {flattenPanels, assignTrackOrder}
