import "./utils/mockObjects.js"
import {assert} from 'chai'
import {JSDOM} from 'jsdom'
import {sanitizeHTML, setSanitizerWindow} from "../js/util/sanitize.js"
import TrackViewport, {formatPopoverText} from "../js/trackViewport.js"
import ROIMenu from "../js/roi/ROIMenu.js"
import MenuPopup from "../js/ui/menuPopup.js"
import {Variant} from "../js/variant/variant.js"

/**
 * Text from data files, file names, and sessions reaches innerHTML in feature popups, track labels, and the ROI
 * menu.  These tests check that nothing in it can run script, and that the markup igv.js itself puts in popups
 * is left alone.  DOMPurify needs a real DOM, so the sanitizer is pointed at a jsdom window.
 */
suite("testSanitize", function () {

    let dom

    suiteSetup(function () {
        dom = new JSDOM("<!DOCTYPE html><body></body>")
        setSanitizerWindow(dom.window)
    })

    suiteTeardown(function () {
        setSanitizerWindow(undefined)
        dom.window.close()
    })

    // Markup that runs script when assigned to innerHTML, in several forms
    const payloads = [
        `<img src=x onerror=alert(1)>`,
        `<img/src="x"/onerror=alert(1)>`,
        `"><img src=x onerror=alert(1)>`,          // breaks out of the title attribute
        `'><svg onload=alert(1)>`,
        `<script>alert(1)</script>`,
        `<a href="javascript:alert(1)">link</a>`,
        `<iframe src="javascript:alert(1)"></iframe>`,
        `<div onmouseover=alert(1)>text</div>`
    ]

    function parse(html) {
        const div = dom.window.document.createElement('div')
        div.innerHTML = html
        return div
    }

    /**
     * Set a track label as TrackViewport does, and return the label element
     */
    function setTrackLabel(label) {
        const trackLabelElement = dom.window.document.createElement('div')
        TrackViewport.prototype.setTrackLabel.call({trackLabelElement}, label)
        return trackLabelElement
    }

    /**
     * The link of a popup whose one value is the given html
     */
    function popupLink(html) {
        return parse(formatPopoverText([{name: 'Name', value: html}])).querySelector('a')
    }

    /**
     * Assert that the html has nothing that can run script
     */
    function assertInert(html) {
        const div = parse(html)
        assert.equal(div.querySelectorAll('script, iframe, object, embed').length, 0, html)
        for (const el of div.querySelectorAll('*')) {
            for (const name of el.getAttributeNames()) {
                assert.isFalse(name.toLowerCase().startsWith('on'), `${name} attribute in ${html}`)
                const value = el.getAttribute(name).replace(/\s/g, '').toLowerCase()
                assert.isFalse(value.startsWith('javascript:'), `${name}=${value} in ${html}`)
            }
        }
    }

    test("the test payloads are live without the sanitizer", function () {
        // Guards against assertInert passing because it cannot see the payloads
        for (const payload of payloads) {
            assert.throws(() => assertInert(`<div>${payload}</div>`), undefined, undefined, payload)
        }
    })

    test("popup - name/value pairs and strings from a data file", function () {
        for (const payload of payloads) {
            assertInert(formatPopoverText([{name: 'ID', value: payload}]))
            assertInert(formatPopoverText([{name: payload, value: 'x'}]))
            assertInert(formatPopoverText([payload]))
            assertInert(formatPopoverText([{html: payload}]))
        }
    })

    test("popup - VCF fields", function () {
        for (const payload of payloads) {
            const info = `KEY=${encodeURIComponent(payload)}`     // INFO values are percent decoded for the popup
            for (const tokens of [
                ['chr1', '100', payload, 'A', 'G', '99', 'PASS', '.'],        // ID
                ['chr1', '100', '.', payload, 'G', '99', 'PASS', '.'],        // REF
                ['chr1', '100', '.', 'A', payload, '99', 'PASS', '.'],        // ALT
                ['chr1', '100', '.', 'A', 'G', payload, 'PASS', '.'],         // QUAL
                ['chr1', '100', '.', 'A', 'G', '99', payload, '.'],           // FILTER
                ['chr1', '100', '.', 'A', 'G', '99', 'PASS', info]            // INFO
            ]) {
                const variant = new Variant(tokens)
                assertInert(formatPopoverText(variant.popupData(100, 'hg38')))
            }
        }
    })

    test("popup - link built from a feature name and an infoURL", function () {
        // As built in FeatureTrack.popupData.  The infoURL can come from a track line in the file.
        const link = (infoURL, name) => `<a target=_blank href=${infoURL.replace("$$", name)}>${name}</a>`
        assertInert(formatPopoverText([{name: 'Name', value: link('javascript:alert(1)//$$', 'BRCA1')}]))
        assertInert(formatPopoverText([{name: 'Name', value: link('https://example.org/$$', 'x onmouseover=alert(1)')}]))
    })

    test("popup - markup igv.js puts in popups is kept", function () {

        const html = formatPopoverText([
            {name: 'ClinVar', value: `<a href='https://www.ncbi.nlm.nih.gov/clinvar/variation/1/' target='_blank'>NM_1:c.1A>G</a>`},
            {name: 'Name', value: `<a target=_blank href=https://example.org/gene/BRCA1>BRCA1</a>`},
            {name: 'Rel', value: `<a target=_blank href=genes/BRCA1.html>BRCA1</a>`},
            '<hr/>',
            '<hr>',
            {html: '<hr style="border-top: dotted 1px;border-color: #c9c3ba" />'},
            '<ul>',
            '<li>chr1:1-2 (+) = 1bp @MAPQ: 60 NM: 0</li>',
            '</ul>',
            '<b>Base modifications:</b>',
            `<div style=background-color:rgb(245,245,245);font-weight:bold >Track A</div>`,
            {name: 'Value:&nbsp;&nbsp;&nbsp;', value: '1.5'},
            {name: 'Alt', value: '&lt;DEL>'}
        ])
        const div = parse(html)

        const anchors = [...div.querySelectorAll('a')]
        assert.equal(anchors.length, 3)
        for (const a of anchors) {
            assert.equal(a.getAttribute('target'), '_blank')
        }
        assert.equal(anchors[0].getAttribute('href'), 'https://www.ncbi.nlm.nih.gov/clinvar/variation/1/')
        assert.equal(anchors[0].textContent, 'NM_1:c.1A>G')
        assert.equal(anchors[1].getAttribute('href'), 'https://example.org/gene/BRCA1')
        assert.equal(anchors[2].getAttribute('href'), 'genes/BRCA1.html')

        assert.equal(div.querySelectorAll('hr').length, 3)
        assert.include(div.querySelector('hr[style]').getAttribute('style'), 'dotted')
        assert.equal(div.querySelectorAll('ul').length, 1)
        assert.equal(div.querySelector('li').textContent, 'chr1:1-2 (+) = 1bp @MAPQ: 60 NM: 0')
        assert.equal(div.querySelector('b').textContent, 'Base modifications:')
        assert.include(div.querySelector('div[style]').getAttribute('style'), 'font-weight')
        assert.include(div.textContent, 'Value:\u00a0\u00a0\u00a0')
        assert.include(div.textContent, '<DEL>')
    })

    test("popup - links keep their URL scheme", function () {
        // An infoURL is not limited to http
        for (const href of ['gs://bucket/reports/BRCA1', 'file:///reports/BRCA1.html', 's3://bucket/BRCA1',
            'myapp://gene/BRCA1', 'ftp://example.org/BRCA1', 'mailto:someone@example.org', '/genes/BRCA1', '#BRCA1']) {
            assert.equal(popupLink(`<a target=_blank href=${href}>BRCA1</a>`).getAttribute('href'), href)
        }
        // Schemes that run script are removed, however they are written
        for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java&#9;script:alert(1)',
            'vbscript:msgbox(1)', 'data:text/html,<script>alert(1)</script>']) {
            assert.isNull(popupLink(`<a target="_blank" href="${href}">BRCA1</a>`).getAttribute('href'), href)
        }
    })

    test("nothing that loads a resource when shown", function () {
        const url = 'https://tracker.example/t.gif'
        const markup = [
            `<img src="${url}">`,
            `<img src="data:image/png;base64,iVBORw0KGgo=">`,
            `<picture><source srcset="${url}"><img src="${url}"></picture>`,
            `<video poster="${url}" src="${url}"></video>`,
            `<audio src="${url}"></audio>`,
            `<svg><image href="${url}"/></svg>`,
            `<svg><rect fill="url(${url}#a)"/></svg>`,
            `<input type=image src="${url}">`,
            `<table background="${url}"><tr><td>x</td></tr></table>`,
            `<div style="background:url(${url})">x</div>`,
            `<div style="background: URL ( '${url}' )">x</div>`,
            `<div style="background:\\75rl(${url})">x</div>`,
            `<div style="background-image:image-set('${url}' 1x)">x</div>`,
            `<div style="background-image:-webkit-image-set('${url}' 1x)">x</div>`,
            `<div style="background:src('${url}')">x</div>`,
            `<div>x<style>@import "${url}"; div {background: url(${url})}</style></div>`,
            `<svg><style>@import "${url}";</style></svg>`,
            `<svg><filter id="f"><feImage href="${url}"/></filter></svg>`,
            `<svg><filter id="f"><feImage xlink:href="${url}"/></filter></svg>`,
            `<math><mglyph src="${url}"></mglyph></math>`,
            `<div src="${url}">x</div>`,
            `<svg><text><textPath href="${url}#p">a</textPath></text><linearGradient id="g" href="${url}#g"/><pattern href="${url}#p"/></svg>`
        ]
        const check = (html) => {
            const div = parse(html)
            // No element that loads its src, ...
            assert.equal(div.querySelectorAll(
                'img, picture, source, video, audio, track, image, feImage, style, input, iframe, embed, object, script').length, 0, html)
            assert.notInclude(div.textContent, 'tracker.example', html)
            // ... and no other attribute that refers to the resource
            for (const el of div.querySelectorAll('*')) {
                for (const name of el.getAttributeNames()) {
                    if (name !== 'title') {
                        assert.notInclude(el.getAttribute(name), 'tracker.example', html)
                    }
                }
            }
        }
        for (const m of markup) {
            check(formatPopoverText([{name: 'ID', value: m}]))
            check(formatPopoverText([m]))
            check(setTrackLabel(m).innerHTML)
        }
    })

    test("links open in a new tab and get no handle on the page", function () {
        for (const html of [
            `<a href="https://example.org">x</a>`,
            `<a href="https://example.org" target="_top">x</a>`,
            `<a href="https://example.org" target="_parent">x</a>`,
            `<a href="https://example.org" target="_self">x</a>`,
            `<a href="https://example.org" target="_blank" rel="opener">x</a>`,
            `<a target = "blank" href = "https://example.org">x</a>`,
            `<svg><a href="https://example.org" target="_top"><text>x</text></a></svg>`,
            `<svg><a xlink:href="https://example.org"><text>x</text></a></svg>`
        ]) {
            const a = popupLink(html)
            assert.equal(a.getAttribute('href') ?? a.getAttribute('xlink:href'), 'https://example.org', html)
            assert.equal(a.getAttribute('target'), '_blank', html)
            assert.equal(a.getAttribute('rel'), 'noopener noreferrer', html)
        }
        // A link within the page stays in it
        const a = popupLink(`<a href="#section" target="_top">x</a>`)
        assert.equal(a.getAttribute('href'), '#section')
        assert.isFalse(a.hasAttribute('target'))
    })

    test("no styles that cover the page", function () {
        for (const style of [
            'position:fixed;top:0;left:0;width:100%;height:100%',
            'POSITION : absolute; inset: 0',
            'color:red;position:fixed',
            'position/**/:fixed',
            'transform:scale(100)',
            '-webkit-transform:scale(100)',
            'zoom:100',
            'inset:0'
        ]) {
            assert.isFalse(popupLink(`<a href="https://example.org" style="${style}">x</a>`).hasAttribute('style'), style)
        }
        // The svg transform attribute
        const svg = parse(formatPopoverText([{html: `<svg><a href="https://example.org" transform="scale(1000)"><text>x</text></a></svg>`}]))
        assert.isFalse(svg.querySelector('a').hasAttribute('transform'))
        // A dialog is positioned over the page by the browser's stylesheet, with no position style
        const dialog = parse(formatPopoverText([{html: `<dialog open style="top:-2000px;width:200vw;height:200vh;opacity:0"><a href="https://example.org">x</a></dialog>`}]))
        assert.isNull(dialog.querySelector('dialog'))
        // An svg animation can apply the transform
        for (const animation of [
            `<animateTransform attributeName="transform" type="scale" from="1000" to="1000" dur="1s" fill="freeze"/>`,
            `<animateMotion path="M0,0 L-2000,-2000" dur="1s" fill="freeze"/>`,
            `<set attributeName="transform" to="scale(1000)"/>`
        ]) {
            const animated = parse(formatPopoverText([{html: `<svg><a href="https://example.org"><rect width="10" height="10">${animation}</rect></a></svg>`}]))
            assert.equal(animated.querySelectorAll('rect').length, 1, animation)
            assert.equal(animated.querySelector('rect').children.length, 0, animation)
        }
        // A class of igv.js's own stylesheet, some of which are position: fixed
        const borrowed = parse(formatPopoverText([{html: `<a href="https://example.org" class="igv-ui-generic-container" id="x">x</a>`}]))
        assert.isFalse(borrowed.querySelector('a').hasAttribute('class'))
        assert.isFalse(borrowed.querySelector('a').hasAttribute('id'))
        // Other styles are kept, including properties that only end in a refused name
        for (const style of ['color: red', 'background-position: 0 0', 'font-weight:bold;border-bottom-style:dashed']) {
            const html = formatPopoverText([{html: `<div style="${style}">x</div>`}])
            assert.equal(parse(html).querySelector('div').getAttribute('style'), style)
        }
    })

    test("no forms", function () {
        const form = `<form action="https://example.org/"><input name=pw><button>OK</button>` +
            `<textarea></textarea><select><option>a</option></select></form>`
        const div = parse(formatPopoverText([{name: 'ID', value: form}, {name: 'Qual', value: '99'}]))
        assert.equal(div.querySelectorAll('form, input, button, textarea, select, option').length, 0)
        assert.include(div.textContent, 'Qual')
    })

    test("popup - sanitizing does not change plain content", function () {
        const nameValues = [
            {name: 'Chr', value: 'chr1'},
            {name: 'Qual', value: 99},
            {name: 'Note', value: 'a & b, 5 < 6'},
            '<hr/>',
            {name: 'Location', value: 'chr1:1,000-2,000'}
        ]
        const sanitized = formatPopoverText(nameValues)
        let raw
        try {
            setSanitizerWindow({})       // No DOM: the html is returned as it was built
            raw = formatPopoverText(nameValues)
        } finally {
            setSanitizerWindow(dom.window)
        }
        assert.notEqual(raw, '')
        assert.equal(parse(sanitized).innerHTML, parse(raw).innerHTML)
    })

    test("track label", function () {

        for (const payload of payloads) {
            assertInert(setTrackLabel(`reads ${payload}`).innerHTML)
        }

        // Rich labels are allowed
        const el = setTrackLabel(`<i>Homo sapiens</i> <span style="color:red">genes</span>`)
        assert.equal(el.querySelector('i').textContent, 'Homo sapiens')
        assert.include(el.querySelector('span').getAttribute('style'), 'red')
        assert.equal(el.getAttribute('title'), 'Homo sapiens genes')

        // A plain name is unchanged
        assert.equal(setTrackLabel('sample_1.bam').textContent, 'sample_1.bam')
    })

    test("menus", function () {

        // The menu builds elements the mock document does not support
        const withDocument = (fn) => {
            const mockDocument = global.document
            const mockNode = global.Node
            try {
                global.document = dom.window.document
                global.Node = dom.window.Node
                return fn()
            } finally {
                global.document = mockDocument
                global.Node = mockNode
            }
        }
        const event = {clientX: 0, clientY: 0}

        withDocument(() => {
            const parent = document.createElement('div')
            const menuPopup = new MenuPopup(parent)
            const roiMenu = new ROIMenu({findTracks: () => []}, parent)

            for (const payload of payloads) {

                // Track gear menu: a label can hold a value from a session, such as an alignment track's group-by tag
                const parsed = menuPopup.parseMenuList(undefined, [{label: `tag:${payload}`}, payload, `<div>${payload}</div>`])
                assert.equal(parsed.length, 3)
                for (const {element} of parsed) {
                    assertInert(element.outerHTML)
                }

                // Context menu, with the items of the ROI menu
                const feature = {chr: 'chr1', start: 100, end: 200, name: payload}
                const items = [...roiMenu.menuItems(feature, {name: payload}), {label: payload}]
                menuPopup.presentTrackContextMenu(event, items)
                assert.isAtLeast(menuPopup.popoverContent.children.length, 4)
                assertInert(menuPopup.popoverContent.innerHTML)
            }

            // Plain names and markup in labels are shown as before
            const items = roiMenu.menuItems({chr: 'chr1', start: 100, end: 200, name: 'Peak 1'}, {name: 'My regions'})
            menuPopup.presentTrackContextMenu(event, [...items, {label: '<i>Homo sapiens</i> genes'}])
            const content = menuPopup.popoverContent
            assert.equal(content.querySelectorAll('b')[0].textContent, 'Peak 1')
            assert.equal(content.querySelectorAll('b')[1].textContent, 'ROI Set: My regions')
            assert.equal(content.querySelector('hr') !== null, true)
            assert.equal(content.querySelector('i').textContent, 'Homo sapiens')
            const [labelled] = menuPopup.parseMenuList(undefined, [{label: '<b>Set</b> track color'}])
            assert.equal(labelled.element.innerHTML, '<b>Set</b> track color')
        })
    })

    test("values that are not strings", function () {
        // innerHTML turns any value into a string, so these are sanitized as that string.  A name in a session
        // can be an array or an object.
        for (const payload of payloads) {
            assertInert(sanitizeHTML([payload]))
            assertInert(sanitizeHTML({toString: () => payload}))
            assertInert(setTrackLabel([payload]).innerHTML)
        }
        assert.equal(sanitizeHTML(42), '42')
        assert.isUndefined(sanitizeHTML(undefined))
        assert.isNull(sanitizeHTML(null))
    })
})
