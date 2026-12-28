import DOMPurify from "../../node_modules/dompurify/dist/purify.es.mjs"

const config = {
    // DOMPurify drops "target" unless told to keep it.  The hook below sets it on links.
    ADD_ATTR: ['target'],
    // DOMPurify keeps only a short list of URL schemes by default, which would break links such as gs:// or file:
    // built from a track's infoURL.  Keep every scheme but the ones that run script.
    ALLOWED_URI_REGEXP: /^(?!(?:javascript|vbscript|data):)/i,
    // Elements that load a resource as soon as they are shown, which tells a third party the html was viewed,
    // and form controls, which can pose as part of the application
    FORBID_TAGS: ['img', 'picture', 'source', 'video', 'audio', 'track', 'image', 'feimage', 'style',
        'form', 'input', 'button', 'textarea', 'select', 'option', 'optgroup',
        // dialog is positioned over the page by the browser's own stylesheet; the svg animations can apply a transform
        'dialog', 'animate', 'animatetransform', 'animatemotion', 'animatecolor', 'set'],
    // class and id are refused because the html is shown inside the browser's shadow root, where a class of
    // igv.js's own stylesheet (some are position: fixed) would apply to it
    FORBID_ATTR: ['src', 'background', 'poster', 'srcset', 'action', 'formaction', 'class', 'id']
}

// A style (or an svg presentation attribute) that loads a resource: url(...), src(...), image-set(...), image(...).
// A backslash is refused as well, since css escapes can spell any of these.
const loadsResource = /\\|url\s*\(|src\s*\(|image(-set)?\s*\(/i

// A style that can lay an element over the rest of the page, for example an invisible link that takes every
// click.  Comments are refused as well, since they can split a property name from its colon.
const overlays = /(^|[^-\w])(-\w+-)?(position|transform|translate|scale|zoom|inset)\s*:|\/\*/i

// Attributes that hold plain text, and are not interpreted as css
const notCSS = new Set(['title', 'alt'])

const hrefAttributes = new Set(['href', 'xlink:href'])

const isLink = (node) => node.nodeName.toLowerCase() === 'a'

// A URL that refers to the document it is in
const isLocal = (url) => url.trim().startsWith('#')

let purify = createPurifier(globalThis.window)

/**
 * Create a DOMPurify instance of our own, so the hook does not affect other users of DOMPurify on the page.
 */
function createPurifier(win) {
    const instance = DOMPurify(win)
    if (instance.isSupported) {
        instance.addHook('uponSanitizeAttribute', (node, data) => {
            if (hrefAttributes.has(data.attrName)) {
                // Only a link takes a URL.  On other elements (svg textPath, gradients, patterns, ...) href names
                // a resource to load, and is kept only if it refers to this document.
                if (!isLink(node) && !isLocal(data.attrValue)) {
                    data.keepAttr = false
                }
            } else if (!notCSS.has(data.attrName) && loadsResource.test(data.attrValue)) {
                data.keepAttr = false
            } else if ('style' === data.attrName && overlays.test(data.attrValue)) {
                data.keepAttr = false
            } else if ('transform' === data.attrName) {
                // The svg attribute, which can scale an element over the page as the style can
                data.keepAttr = false
            }
        })
        instance.addHook('afterSanitizeAttributes', (node) => {
            // A link to another page opens in a new tab, which gets no handle on this one.  Otherwise a link
            // could replace this page, or the page that embeds it (target=_top), or open one that can (rel=opener).
            const href = isLink(node) ? node.getAttribute('href') ?? node.getAttribute('xlink:href') : null   // xlink:href for an svg link
            if (href !== null && !isLocal(href)) {
                node.setAttribute('target', '_blank')
                node.setAttribute('rel', 'noopener noreferrer')
            } else {
                node.removeAttribute('target')
            }
        })
    }
    return instance
}

/**
 * Make html that is about to be assigned to innerHTML safe to show, leaving other markup as it is.  Use this for
 * any html that includes text from a data file, a file name, or a session.  Removed are
 *   - everything that can run script (event handler attributes, script elements, javascript: URLs, ...)
 *   - images, media, and styles that load a resource
 *   - forms and form controls
 *   - styles that position an element over the page
 * Links to another page are made to open in a new tab, with rel="noopener noreferrer".
 *
 * @param html an html string.  Any other value is sanitized as the string innerHTML would make of it, since a
 * name from a session can be an array or object.  null and undefined are returned unchanged.
 * @returns {string}
 */
function sanitizeHTML(html) {
    if (html === null || html === undefined) {
        return html
    }
    html = String(html)
    // DOMPurify is supported wherever there is a DOM, so in any browser.  Without one (the mock document of the
    // Node tests) it has no sanitize function, and there is nothing that could run the html either.
    return purify.isSupported ? purify.sanitize(html, config) : html
}

/**
 * Sanitize with the DOM of the given window, or of the global window if none is given.  DOMPurify binds to a
 * window when it is created, and does nothing without a real DOM, so tests running in Node use this to supply one.
 *
 * @param win a window object, for example from jsdom
 */
function setSanitizerWindow(win) {
    purify = createPurifier(win || globalThis.window)
}

export {sanitizeHTML, setSanitizerWindow}
