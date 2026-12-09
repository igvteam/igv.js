const schemeRegex = /^[a-zA-Z][a-zA-Z0-9+.-]*:/

/**
 * Resolve the relative urls of a session against the url of the session file, in place.  This is done only for
 * sessions with the "urlsRelativeToSession" flag, which IGV desktop sets.  Without the flag relative urls are left
 * for the browser to resolve against the web page.
 *
 * @param session - a session object
 * @param sessionURL - url the session was loaded from
 */
function resolveSessionURLs(session, sessionURL) {

    const resolveTracks = (tracks) => {
        if (Array.isArray(tracks)) {
            for (const track of tracks) {
                if (track && typeof track === 'object') {
                    resolveProperties(track, sessionURL)
                    resolveTracks(track.tracks)    // merged tracks
                }
            }
        }
    }

    if (session.reference && typeof session.reference === 'object') {
        resolveProperties(session.reference, sessionURL)
        resolveTracks(session.reference.tracks)
    }
    resolveTracks(session.tracks)
    for (const key of ['sampleinfo', 'roi']) {
        const value = session[key]
        resolveTracks(Array.isArray(value) ? value : [value])
    }
}

/**
 * Resolve the "url" and "...URL" string properties of an object.  File objects, functions, and promises are left
 * as they are.
 */
function resolveProperties(obj, sessionURL) {
    for (const key of Object.keys(obj)) {
        if ((key === 'url' || key.endsWith('URL')) && typeof obj[key] === 'string') {
            obj[key] = resolveURL(obj[key], sessionURL)
        }
    }
}

function resolveURL(url, sessionURL) {
    if (!url || schemeRegex.test(url)) {
        return url    // Absolute, including data: and blob: urls
    }
    try {
        const base = typeof document !== 'undefined' ? document.baseURI : undefined
        return new URL(url, new URL(sessionURL, base)).href
    } catch (e) {
        // The session url is itself relative and there is no document to resolve it against
        const path = sessionURL.split(/[?#]/)[0]
        return path.substring(0, path.lastIndexOf("/") + 1) + url
    }
}

export {resolveSessionURLs}
