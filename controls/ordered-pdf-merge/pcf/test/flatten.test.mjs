import assert from "node:assert/strict";
import { test } from "node:test";
import { createCanvas, DOMMatrix, ImageData, Path2D } from "@napi-rs/canvas";
import { degrees, PDFDocument, rgb } from "pdf-lib";
import { normalizeDownloadFileName } from "../OrderedPdfMerge/normalizeDownloadFileName.ts";

Object.assign(globalThis, { DOMMatrix, ImageData, Path2D });
const { flattenOrderedPdfs } = await import("../OrderedPdfMerge/flattenOrderedPdfs.ts");
const { mergeOrderedPdfs } = await import("../OrderedPdfMerge/mergeOrderedPdfs.ts");
const { openOfflinePdf } = await import("../OrderedPdfMerge/offlinePdfRenderer.ts");

function rasterCanvas() {
    const canvas = createCanvas(1, 1);
    canvas.toBlob = callback => callback(new Blob([canvas.toBuffer("image/png")], { type: "image/png" }));
    return canvas;
}

async function makePdf(id, pages) {
    const pdf = await PDFDocument.create();
    for (const { width, height, rotation, marker, color, crop } of pages) {
        const page = pdf.addPage([width, height]);
        if (crop) page.setCropBox(...crop);
        page.setRotation(degrees(rotation));
        page.drawRectangle({ x: 34, y: 31, width: 56, height: 39, color: rgb(...color) });
        page.drawText(marker, { x: 16, y: 84, size: 12 });
    }
    return { id, contentBase64: Buffer.from(await pdf.save()).toString("base64") };
}

async function inspect(bytes) {
    const source = openOfflinePdf(Uint8Array.from(bytes));
    try {
        const pdf = await source.pdf;
        const pages = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const viewport = page.getViewport({ scale: 2 });
            const canvas = createCanvas(viewport.width, viewport.height);
            const context = canvas.getContext("2d", { alpha: false });
            await page.render({ canvas, canvasContext: context, viewport, intent: "print" }).promise;
            const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
            const text = (await page.getTextContent()).items.map(item => item.str).join(" ");
            pages.push({ width: viewport.width, height: viewport.height, rotation: page.rotate, text, data });
            page.cleanup();
        }
        return pages;
    } finally {
        await source.close();
    }
}

test("searchable and flattened output preserve document/page order, crop size, rotation, and appearance", async () => {
    const first = await makePdf(9, [
        { width: 160, height: 192, rotation: 0, marker: "Source 9 page 1", color: [0.8, 0.2, 0.1], crop: [8, 10, 145, 161] },
        { width: 220, height: 146, rotation: 180, marker: "Source 9 page 2", color: [0.2, 0.7, 0.1] },
    ]);
    const second = await makePdf(2, [
        { width: 130, height: 108, rotation: 90, marker: "Source 2 page 1", color: [0.1, 0.3, 0.8] },
    ]);
    const inputOrder = [second, first, second];
    const payload = JSON.stringify(inputOrder);
    const expected = [];
    for (const file of inputOrder) expected.push(...await inspect(Buffer.from(file.contentBase64, "base64")));
    const regular = await mergeOrderedPdfs(payload);
    const flattened = await flattenOrderedPdfs(payload, undefined, rasterCanvas);
    assert.deepEqual([regular.fileCount, regular.pageCount, flattened.fileCount, flattened.pageCount], [3, 4, 3, 4]);

    const regularPages = await inspect(regular.bytes);
    const flattenedPages = await inspect(flattened.bytes);
    assert.deepEqual(regularPages.map(page => page.text), ["Source 2 page 1", "Source 9 page 1", "Source 9 page 2", "Source 2 page 1"]);
    assert.deepEqual(flattenedPages.map(page => page.text), ["", "", "", ""]);
    const geometry = pages => pages.map(({ width, height, rotation }) => [width, height, rotation]);
    assert.deepEqual(geometry(regularPages), geometry(expected));
    assert.deepEqual(geometry(flattenedPages), geometry(expected));

    for (const [index, original] of expected.entries()) {
        const actual = flattenedPages[index].data;
        assert.equal(actual.length, original.data.length);
        let difference = 0;
        for (let channel = 0; channel < actual.length; channel++) {
            difference += Math.abs(actual[channel] - original.data[channel]);
        }
        assert.ok(difference / actual.length < 0.5, `Page ${index + 1} changed visually`);
    }
});

test("flattening releases the current page and produces no partial file when replaced", async () => {
    const input = await makePdf(9, [{ width: 150, height: 110, rotation: 0, marker: "Cancelled", color: [1, 0, 0] }]);
    let current = true;
    const file = await flattenOrderedPdfs(JSON.stringify([input]), () => current, () => {
        current = false;
        return rasterCanvas();
    });
    assert.equal(file, undefined);
});

test("normalizes the optional download filename without adding a format suffix", () => {
    assert.equal(normalizeDownloadFileName(null), "merged.pdf");
    assert.equal(normalizeDownloadFileName("  "), "merged.pdf");
    assert.equal(normalizeDownloadFileName("FY26 Scorecard"), "FY26 Scorecard.pdf");
    assert.equal(normalizeDownloadFileName("FY26 Scorecard.PDF "), "FY26 Scorecard.PDF");
    assert.equal(normalizeDownloadFileName("Scorecard/Q4: Final?.pdf"), "Scorecard_Q4_ Final_.pdf");
    assert.equal(normalizeDownloadFileName('C:\\some\\file*"<>|.pdf'), "C__some_file_____.pdf");
    assert.equal(normalizeDownloadFileName("LPT3.pdf"), "_LPT3.pdf");
    assert.equal(normalizeDownloadFileName("..."), "merged.pdf");
    assert.equal(normalizeDownloadFileName(".".repeat(250) + "A"), "merged.pdf");
    assert.equal(new TextEncoder().encode(normalizeDownloadFileName("報".repeat(300))).length, 244);
});

test("changes the live download filename without remerging either selected format", async () => {
    const { resolveObjectURL } = await import("node:buffer");
    const { setTimeout: pause } = await import("node:timers/promises");
    const { OrderedPdfMerge } = await import("../OrderedPdfMerge/index.ts");
    class Element extends EventTarget {
        children = [];
        append(...items) { this.children.push(...items); }
        setAttribute(name, value) { this[name] = value; }
        removeAttribute(name) { delete this[name]; }
        remove() {}
    }
    const originalDocument = globalThis.document;
    globalThis.document = { createElement: name => name === "canvas" ? rasterCanvas() : new Element() };
    const host = new Element();
    const pcf = new OrderedPdfMerge();
    pcf.init({}, () => {}, {}, host);
    const [formats, status, download] = host.children[0].children;
    const [, searchable, flattened] = formats.children.map(label => label.children[0]);
    const otherHost = new Element();
    const other = new OrderedPdfMerge();
    other.init({}, () => {}, {}, otherHost);
    const pdf = await makePdf(2, [{ width: 180, height: 110, rotation: 90, marker: "Filename fixture", color: [0, 0, 0] }]);
    const payload = JSON.stringify([pdf]);
    function update(name, message, input = payload, ready) {
        pcf.updateView({
            parameters: {
                Payload: { raw: input },
                FileName: { raw: name },
                EmptyStateText: { raw: message },
                ReadyStateText: { raw: ready },
            },
        });
    }
    async function waitForDownload() {
        const deadline = Date.now() + 20_000;
        while (download.hidden && Date.now() < deadline) await pause(30);
        assert.equal(download.hidden, false, "The control did not produce a download.");
        assert.ok(resolveObjectURL(download.href));
    }

    try {
        assert.equal(searchable.checked, true);
        const [otherFormats] = otherHost.children[0].children;
        const otherSearchable = otherFormats.children[1].children[0];
        assert.equal(searchable.name, flattened.name);
        assert.notEqual(searchable.name, otherSearchable.name);
        update(null, null, "");
        assert.equal(status.textContent, "Choose PDF documents to merge.");
        update(null, "<b>Select documents</b>", "");
        assert.equal(status.textContent, "<b>Select documents</b>");
        update(null, "   ", "");
        assert.equal(status.textContent, "Choose PDF documents to merge.");
        update(null);
        await waitForDownload();
        assert.equal(download.download, "merged.pdf");
        const originalHref = download.href;
        const regularStatus = status.textContent;
        update("Scorecard/Regular", "Empty message ignored while this download is ready");
        assert.match(regularStatus, /^Searchable PDF ready/);
        assert.equal(status.textContent, regularStatus);
        update("Scorecard/Regular", "", payload, "<b>Your PDF is ready to download</b>");
        assert.equal(status.textContent, "<b>Your PDF is ready to download</b>");
        update("Scorecard/Regular", "", payload, "   ");
        assert.equal(status.textContent, regularStatus);
        assert.equal(download.download, "Scorecard_Regular.pdf");
        assert.equal(download.href, originalHref);
        assert.equal((await inspect(new Uint8Array(await resolveObjectURL(download.href).arrayBuffer())))[0].text, "Filename fixture");

        flattened.checked = true;
        flattened.dispatchEvent(new Event("change"));
        update("Scorecard/Regular", "", payload, "Your PDF is ready to download");
        assert.match(status.textContent, /Rendering pages/);
        await waitForDownload();
        assert.equal(download.download, "Scorecard_Regular.pdf");
        assert.equal(status.textContent, "Your PDF is ready to download");
        const flattenedHref = download.href;
        assert.notEqual(flattenedHref, originalHref);
        assert.equal(resolveObjectURL(originalHref), undefined);
        update("Scorecard Image.PDF");
        assert.equal(download.download, "Scorecard Image.PDF");
        assert.match(status.textContent, /^Flattened PDF ready/);
        assert.equal(download.href, flattenedHref);
        assert.equal((await inspect(new Uint8Array(await resolveObjectURL(download.href).arrayBuffer())))[0].text, "");
    } finally {
        other.destroy();
        pcf.destroy();
        if (originalDocument) globalThis.document = originalDocument;
        else delete globalThis.document;
    }
});
