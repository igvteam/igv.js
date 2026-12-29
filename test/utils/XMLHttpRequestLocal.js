/**
 * Emulate the browser XMLHttpRequest object for local files using the Node file system
 *  url will be a relative file path
 *  supports 'GET' only
 *  support range header, responseType
 **/

import fs from 'fs';

/**
 * Emulation of w3c XMLHttpRequest for local file paths -- useful for unit tests with no server.
 */
class XMLHttpRequestLocal {

    constructor() {
        this.status = undefined;
        this.onload = undefined;
        this.onerror = undefined;
        this.ontimeout = undefined;
        this.onabort = undefined;
        this.response = undefined;
        this.headers = new Map();
        this.responseHeaders = new Map();
    }

    open(method, url) {

        if ('POST' === method) {
            throw Error(method + " not supported");
        }
        this.path = url;
        this.method = method
    }

    setRequestHeader(key, value) {
        this.headers.set(key.toLowerCase(), value);
    }

    send() {

        if(this.method === 'HEAD') {
            const stats = fs.statSync(this.path)
            const fileSizeInBytes = stats.size
            this.responseHeaders.set('content-length', fileSizeInBytes)
            this.status = 200
            if (typeof this.onload === 'function') {
                this.onload();
                return
            }
        }

        let b;
        const rangeString = this.headers.get('range');
        if (rangeString && rangeString.startsWith('bytes=')) {
            const fd = fs.openSync(this.path, 'r');
            const tokens = rangeString.substring(6).split('-');
            const start = parseInt(tokens[0]);
            // An open ended range ("bytes=100-") reads to the end of the file
            const end = tokens[1] ? parseInt(tokens[1]) : fs.fstatSync(fd).size - 1;
            const length = Math.max(0, end - start + 1);
            b = Buffer.alloc(length);
            const bytesRead = fs.readSync(fd, b, 0, length, start);
            fs.closeSync(fd);
            // A server returns only the bytes that exist.  Truncate rather than return zero padding,
            // otherwise a read past the end of the file silently succeeds here but fails in a browser.
            if (bytesRead < length) {
                b = b.subarray(0, bytesRead);
            }
            this.status = 206;
        } else {
            b = fs.readFileSync(this.path);
            this.status = 200;
        }

        if ("arraybuffer" === this.responseType) {
            // Small node buffers can use shared backing buffers, thus the slice is neccessary.   See https://nodejs.org/dist/latest-v12.x/docs/api/buffer.html#buffer_buf_byteoffset
            const arrayBuffer = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
            this.response = arrayBuffer;
        } else {
            // Assume default (text)
            this.response = b.toString();
        }
        if (typeof this.onload === 'function') {
            this.onload();
        }
    }

    abort() {
        // Ignore
    }

    getResponseHeader(name) {
        return this.responseHeaders.get(name.toLowerCase())

    }
}

export {XMLHttpRequestLocal}


/*
// Example
const xhr = new XMLHttpRequestLocal();
xhr.open('GET', '../data/bed/4_columns.bed');
xhr.onload = function(buffer) {
    console.log(buffer);
}
xhr.send();
*/

