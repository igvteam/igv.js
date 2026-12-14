import "./utils/mockObjects.js"
import {assert} from 'chai'
import ChromTree from "../js/bigwig/chromTree.js"

suite("test bbChromTree", function () {

    test("ID to name lookup", async function () {

        this.timeout(10000)

        const url = "test/data/bb/cytoBandMapped.bb"
        const bbChromTree = new ChromTree(url, {}, 757 )
        await bbChromTree.init()
        assert.equal(bbChromTree.getItemCount(), 24)

        const chrID = await bbChromTree.getIdForName("chr10");
        const chrName = await bbChromTree.getNameForId(chrID);
        assert.equal("chr10", chrName);

    })

    

    /**
     * Test a BB file with a small chrom tree (24 contigs), which fits in a single leaf node.  The estimate should
     * be the exact size.  The file is the first 2204 bytes (header and chrom tree, no data) of
     * https://hgdownload.soe.ucsc.edu/gbdb/hs1/ncbiRefSeq/ncbiRefSeqCurated.bb
     */
    test("Small genome size estimate", async function () {

        const url = "test/data/bb/hs1.ncbiRefSeqCurated.chromTree.bb"
        const bbChromTree = new ChromTree(url, {}, 1856)
        await bbChromTree.init()
        assert.equal(bbChromTree.getItemCount(), 24)
        const estSize = await bbChromTree.estimateGenomeSize()
        assert.equal(estSize, 3117275501)

    })

    /**
     * Test a BB file with a very large chrom tree (> 7 million contigs).  The estimate must be made from a sample
     * of the tree, not by reading all of it, and scaled by the item count in the tree header.  The accuracy of the
     * estimate is not crucial.  Actual size = 5335596729
     *
     * The file is the header and a pruned chrom tree (no data) of
     * https://hgdownload.soe.ucsc.edu/hubs/GCA/004/027/955/GCA_004027955.1/GCA_004027955.1.chromAlias.bb
     * The bigBed and tree headers, which give the item count of the whole tree, are unchanged.  The root keeps 2 of
     * its 118 children and each of those keeps 30 of its 256 leaves, evenly spaced, with the offsets in those 3
     * nodes rewritten.  The 60 leaf nodes, 15360 contigs, are unchanged.
     */
    test("Large genome size estimate", async function () {

        const url = "test/data/bb/GCA_004027955.1.chromAlias.chromTree.bb"
        const bbChromTree = new ChromTree(url, {}, 738)
        await bbChromTree.init()
        assert.equal(bbChromTree.getItemCount(), 7677333)
        const estSize = await bbChromTree.estimateGenomeSize()
        const ratio = estSize / 5335596729
        assert.ok(ratio > 0.25 && ratio < 4, "Estimate is off by more than a factor of 4: " + estSize)

        // Sampling stops after 10000 contigs: the root, its 2 children, and 40 of the 60 leaves
        assert.equal(bbChromTree.bpTree.nodeCache.size, 43)

    })

    /**
     * Test a tree with more than one level and names whose byte order, which the tree is sorted by, differs from
     * their locale order.  Written by bedGraphToBigWig -blockSize=4, which puts 4 names in each leaf and numbers the
     * chromosomes in byte order.
     */
    test("Name lookup - multi-level tree", async function () {

        this.timeout(10000)

        const url = "test/data/bb/chromTreeByteOrder.bw"
        const bbChromTree = new ChromTree(url, {}, 344)
        await bbChromTree.init()
        assert.equal(bbChromTree.getItemCount(), 8)

        const chrNames = ["Scaffold_1", "Scaffold_2", "chr1", "chr10", "chr1_KZ114834v1_alt", "chr2", "contig_1", "contig_2"]
        for (let id = 0; id < chrNames.length; id++) {
            assert.equal(await bbChromTree.getIdForName(chrNames[id]), id, chrNames[id])
        }
    })

})