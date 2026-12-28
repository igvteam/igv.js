import {FileUtils} from "../../node_modules/igv-utils/src/index.js"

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
                    const url = track.url
                    resolveProperties(track, sessionURL)
                    // The default name is the file name of the url.  Resolving percent-encodes the url ("my
                    // sample.bam" -> "my%20sample.bam"), so keep the name as it was written.
                    if (typeof url === 'string' && !track.name && !track.label &&
                        FileUtils.getFilename(track.url) !== FileUtils.getFilename(url)) {
                        track.name = FileUtils.getFilename(url)
                    }
                    resolveTracks(track.tracks)    // merged tracks
                    resolveTracks(track.roi)       // regions of interest of the track
                    if (track.sources && typeof track.sources === 'object') {
                        resolveProperties(track.sources, sessionURL)    // sharded bam
                    }
                }
            }
        }
    }

    // The genome is a reference object, or a string: a genome id or the url of a genome definition (json) file
    for (const key of ['reference', 'genome']) {
        const reference = session[key]
        if (isGenomeURL(reference)) {
            session[key] = resolveURL(reference, sessionURL)
        } else if (reference && typeof reference === 'object') {
            resolveProperties(reference, sessionURL)
            resolveTracks(reference.tracks)
            if (Array.isArray(reference.hubs)) {
                reference.hubs = reference.hubs.map(hub => typeof hub === 'string' ? resolveURL(hub, sessionURL) : hub)
            }
        }
    }
    resolveTracks(session.tracks)
    for (const key of ['sampleinfo', 'roi']) {
        const value = session[key]
        resolveTracks(Array.isArray(value) ? value : [value])
    }
}

// As GenomeUtils.isGenomeURL: a genome id never ends in .json
function isGenomeURL(string) {
    return typeof string === 'string' && "json" === FileUtils.getExtension(string)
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
