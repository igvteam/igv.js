/**
 * Expand "panel" entries in a session's track list.  IGV desktop writes these when its optional 2.x panel layout
 * is in use.  A panel is a container with a name, a height, and a "tracks" array.  igv.js has no panels, so the
 * container is ignored and its tracks are presented in the order they appear in the file.  To that end tracks in
 * a panel are given an explicit order matching their position, replacing any order recorded for the panel layout,
 * which is not comparable between panels.
 *
 * @param tracks array of track configurations, possibly including panels
 * @returns {Array} track configurations with the panels replaced by their tracks
 */
function flattenPanels(tracks) {
    const flat = []
    for (const config of tracks) {
        if (config && "panel" === config.type) {
            for (const child of config.tracks || []) {
                flat.push(child)
                child.order = flat.length
            }
        } else {
            flat.push(config)
        }
    }
    return flat
}

export {flattenPanels}
