const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { performance } = require("node:perf_hooks");
const { PDFArray, PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } = require("pdf-lib");
const { mergeOrderedPdfs } = require("../OrderedPdfMerge/mergeOrderedPdfs.ts");

async function fixture(id, paddingBytes = 0) {
    const pdf = await PDFDocument.create();
    for (let page = 1; page <= 2; page++) {
        const marker = `DOC-${id}-PAGE-${page}`;
        const sheet = pdf.addPage([600 + id, 800 + page]);
        sheet.drawText(marker);
        if (page === 2 && paddingBytes) {
            // Place high-entropy data in a PDF comment in the page stream, retaining valid page syntax.
            const comment = "%" + randomBytes(paddingBytes).toString("hex").slice(0, paddingBytes) + "\n";
            const stream = pdf.context.stream(comment);
            sheet.node.addContentStream(pdf.context.register(stream));
        }
    }
    return { id, contentBase64: Buffer.from(await pdf.save()).toString("base64") };
}

function pageContainsMarker(page, expected) {
    const streams = page.node.lookup(PDFName.of("Contents"), PDFArray);
    const marker = Buffer.from(expected, "ascii").toString("hex").toUpperCase();
    return streams.asArray().some(reference => {
        const stream = page.doc.context.lookup(reference, PDFRawStream);
        return Buffer.from(decodePDFRawStream(stream).decode()).toString("ascii").includes(marker);
    });
}

test("merges 20 substantial two-page PDFs in the submitted order", async t => {
    const ids = [12, 1, 16, 4, 7, 20, 6, 18, 10, 14, 2, 17, 9, 19, 8, 15, 13, 5, 11, 3];
    const files = await Promise.all(ids.map(id => fixture(id, 310_000)));
    const payload = JSON.stringify(files);
    const start = performance.now();
    const merged = await mergeOrderedPdfs(payload);
    assert.equal(merged.fileCount, 20);
    assert.equal(merged.pageCount, 40);
    const pdf = await PDFDocument.load(merged.bytes);
    assert.equal(pdf.getPageCount(), 40);
    for (const [index, page] of pdf.getPages().entries()) {
        const id = ids[Math.floor(index / 2)];
        const pageNumber = index % 2 + 1;
        assert.equal(page.getWidth(), 600 + id);
        assert.equal(page.getHeight(), 800 + pageNumber);
        assert.ok(pageContainsMarker(page, `DOC-${id}-PAGE-${pageNumber}`), `Page ${index + 1}`);
    }
    t.diagnostic(`${payload.length} payload characters, ${merged.bytes.length} output bytes, ${Math.round(performance.now() - start)} ms with readback`);
});

test("honors repeated item IDs and abandons a replaced request", async () => {
    const source = await fixture(2);
    const payload = JSON.stringify([source, source]);
    const merged = await mergeOrderedPdfs(payload);
    const pdf = await PDFDocument.load(merged.bytes);
    assert.deepEqual(pdf.getPages().map(page => page.getHeight()), [801, 802, 801, 802]);
    assert.equal(await mergeOrderedPdfs(payload, () => false), undefined);
});

test("rejects invalid, oversized, or corrupted entries with a useful error", async () => {
    const good = await fixture(1);
    await assert.rejects(mergeOrderedPdfs("{"), /invalid PDF data/);
    await assert.rejects(mergeOrderedPdfs("[]"), /between 1 and 25/);
    await assert.rejects(mergeOrderedPdfs(JSON.stringify(Array(26).fill(good))), /between 1 and 25/);
    await assert.rejects(mergeOrderedPdfs(JSON.stringify([{ ...good, id: "1" }])), /invalid item ID/);
    await assert.rejects(
        mergeOrderedPdfs(JSON.stringify([good, { id: 2, contentBase64: "JVBERi0xLjQ=" }])),
        /item 2 could not be read/,
    );
    await assert.rejects(
        mergeOrderedPdfs(JSON.stringify([{ id: 2, contentBase64: "JVBERi0x" + "A".repeat(5_592_404) }])),
        /4 MiB per-file/,
    );
    await assert.rejects(mergeOrderedPdfs(" ".repeat(8_392_705)), /6 MiB PDF limit/);
});
