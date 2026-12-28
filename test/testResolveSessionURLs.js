import {assert} from 'chai'
import {resolveSessionURLs} from "../js/session/resolveSessionURLs.js"

suite("testResolveSessionURLs", function () {

    test("relative urls resolve against the session url", function () {
        const file = {name: "local.bam"}
        const session = {
            reference: {
                id: "myGenome",
                fastaURL: "genome.fa",
                indexURL: "genome.fa.fai",
                twoBitURL: "../twobit/genome.2bit",
                cytobandURL: "https://example.org/cytoband.txt",
                tracks: [{name: "genes", url: "annotations/genes.bed"}]
            },
            tracks: [
                {name: "a", url: "a.bam", indexURL: "a.bam.bai"},
                {name: "data", url: "data:application/gzip;base64,H4sI"},
                {name: "gs", url: "gs://bucket/b.bam"},
                {name: "file", url: file},
                {type: "merged", tracks: [{url: "sub dir/c.bw"}]}
            ],
            sampleinfo: [{url: "samples.txt"}],
            roi: [{url: "roi.bed"}]
        }

        resolveSessionURLs(session, "https://host.org/dir/session.json?token=a/b")

        assert.equal(session.reference.id, "myGenome")
        assert.equal(session.reference.fastaURL, "https://host.org/dir/genome.fa")
        assert.equal(session.reference.indexURL, "https://host.org/dir/genome.fa.fai")
        assert.equal(session.reference.twoBitURL, "https://host.org/twobit/genome.2bit")
        assert.equal(session.reference.cytobandURL, "https://example.org/cytoband.txt")
        assert.equal(session.reference.tracks[0].url, "https://host.org/dir/annotations/genes.bed")
        assert.equal(session.tracks[0].url, "https://host.org/dir/a.bam")
        assert.equal(session.tracks[0].indexURL, "https://host.org/dir/a.bam.bai")
        assert.equal(session.tracks[0].name, "a")
        assert.equal(session.tracks[1].url, "data:application/gzip;base64,H4sI")
        assert.equal(session.tracks[2].url, "gs://bucket/b.bam")
        assert.strictEqual(session.tracks[3].url, file)
        assert.equal(session.tracks[4].tracks[0].url, "https://host.org/dir/sub%20dir/c.bw")
        assert.equal(session.sampleinfo[0].url, "https://host.org/dir/samples.txt")
        assert.equal(session.roi[0].url, "https://host.org/dir/roi.bed")
    })

    test("a relative session url is used as written", function () {
        const session = {reference: {fastaURL: "genome.fa"}}
        resolveSessionURLs(session, "test/data/session/session.json")
        assert.equal(session.reference.fastaURL, "test/data/session/genome.fa")
    })

    test("a genome definition url is resolved, a genome id is not", function () {
        for (const key of ["reference", "genome"]) {
            const session = {[key]: "genomes/myGenome.json"}
            resolveSessionURLs(session, "https://host.org/dir/session.json")
            assert.equal(session[key], "https://host.org/dir/genomes/myGenome.json")

            const idSession = {[key]: "hg38"}
            resolveSessionURLs(idSession, "https://host.org/dir/session.json")
            assert.equal(idSession[key], "hg38")
        }

        const session = {genome: {fastaURL: "genome.fa", tracks: [{url: "genes.bed"}]}}
        resolveSessionURLs(session, "https://host.org/dir/session.json")
        assert.equal(session.genome.fastaURL, "https://host.org/dir/genome.fa")
        assert.equal(session.genome.tracks[0].url, "https://host.org/dir/genes.bed")
    })

    test("urls nested in a track or reference are resolved", function () {
        const session = {
            reference: {
                fastaURL: "genome.fa",
                hubs: ["hub/hub.txt", "https://example.org/hub.txt"]
            },
            tracks: [
                {url: "a.bam", roi: [{url: "regions.bed"}, {url: "https://example.org/r.bed"}]},
                {type: "alignment", sources: {sequences: ["chr1"], url: "shards/$CHR.bam", indexURL: "shards/$CHR.bam.bai"}}
            ]
        }

        resolveSessionURLs(session, "https://host.org/dir/session.json")

        assert.deepEqual(session.reference.hubs, ["https://host.org/dir/hub/hub.txt", "https://example.org/hub.txt"])
        assert.equal(session.tracks[0].roi[0].url, "https://host.org/dir/regions.bed")
        assert.equal(session.tracks[0].roi[1].url, "https://example.org/r.bed")
        assert.equal(session.tracks[1].sources.url, "https://host.org/dir/shards/$CHR.bam")
        assert.equal(session.tracks[1].sources.indexURL, "https://host.org/dir/shards/$CHR.bam.bai")
        assert.deepEqual(session.tracks[1].sources.sequences, ["chr1"])
    })

    test("a track with no name keeps the file name as written", function () {
        const session = {
            tracks: [
                {url: "my sample.bam"},
                {url: "my sample.bam", name: "reads"},
                {url: "plain.bam"},
                {url: "https://example.org/other%20sample.bam"}
            ],
            roi: [{url: "my regions.bed"}]
        }

        resolveSessionURLs(session, "https://host.org/dir/session.json")

        assert.equal(session.tracks[0].url, "https://host.org/dir/my%20sample.bam")
        assert.equal(session.tracks[0].name, "my sample.bam")
        assert.equal(session.tracks[1].name, "reads")
        assert.isUndefined(session.tracks[2].name)
        assert.isUndefined(session.tracks[3].name)
        assert.equal(session.roi[0].name, "my regions.bed")
    })
})
