import { degrees, PDFDocument, PDFStream } from "pdf-lib";
import { openOfflinePdf } from "./offlinePdfRenderer";
import { PdfMergeResult, readOrderedPdfs } from "./orderedPdfPayload";

const targetScale = 2; // 144 DPI at ordinary page sizes.
const maxCanvasSide = 4096;
const maxCanvasPixels = 6_000_000;
const maxEmbeddedImageBytes = 64 * 1024 * 1024;

export async function flattenOrderedPdfs(
    payload: string,
    isCurrent: () => boolean = () => true,
    createCanvas: () => HTMLCanvasElement = () => document.createElement("canvas"),
): Promise<PdfMergeResult | undefined> {
    if (!isCurrent()) return;
    const output = await PDFDocument.create();
    let fileCount = 0;
    let embeddedImageBytes = 0;

    for (const { itemId, bytes } of readOrderedPdfs(payload)) {
        if (!isCurrent()) return;
        const source = openOfflinePdf(bytes);
        try {
            const pdf = await source.pdf.catch((error: unknown) => {
                if (error instanceof Error && error.name === "PasswordException") {
                    throw new Error(`SharePoint item ${itemId} is encrypted. Choose an unencrypted PDF.`);
                }
                throw new Error(`SharePoint item ${itemId} could not be opened as a PDF.`);
            });
            if (!pdf.numPages) throw new Error(`SharePoint item ${itemId} has no PDF pages.`);

            for (let number = 1; number <= pdf.numPages; number++) {
                if (!isCurrent()) return;
                const page = await pdf.getPage(number);
                const canvas = createCanvas();
                const size = page.getViewport({ scale: 1, rotation: 0 });
                let png: Uint8Array;
                try {
                    const scale = Math.min(
                        targetScale,
                        maxCanvasSide / Math.max(size.width, size.height),
                        Math.sqrt(maxCanvasPixels / (size.width * size.height)),
                    );
                    const viewport = page.getViewport({ scale, rotation: 0 });
                    canvas.width = Math.max(1, Math.floor(viewport.width));
                    canvas.height = Math.max(1, Math.floor(viewport.height));
                    const context = canvas.getContext("2d", { alpha: false });
                    if (!context) throw new Error("Canvas is unavailable");
                    await page.render({
                        canvas,
                        canvasContext: context,
                        viewport,
                        transform: [canvas.width / viewport.width, 0, 0, canvas.height / viewport.height, 0, 0],
                        background: "rgb(255,255,255)",
                        intent: "print",
                    }).promise;
                    if (!isCurrent()) return;
                    const blob = await new Promise<Blob>((resolve, reject) => {
                        canvas.toBlob(value => {
                            if (value) resolve(value);
                            else reject(new Error("Canvas could not encode the page"));
                        }, "image/png");
                    });
                    png = new Uint8Array(await blob.arrayBuffer());
                } catch {
                    throw new Error(`Could not render page ${number} of SharePoint item ${itemId} for the flattened PDF.`);
                } finally {
                    canvas.width = 0;
                    canvas.height = 0;
                    page.cleanup();
                }

                if (!isCurrent()) return;
                const image = await output.embedPng(png);
                // Compress each page before moving on so pdf-lib releases the decoded raster.
                await image.embed();
                embeddedImageBytes += output.context.lookup(image.ref, PDFStream).getContentsSize();
                if (embeddedImageBytes > maxEmbeddedImageBytes) {
                    throw new Error("The flattened PDF exceeds the 64 MiB image limit. Try a smaller batch.");
                }
                const sheet = output.addPage([size.width, size.height]);
                sheet.setRotation(degrees(page.rotate));
                sheet.drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
            }
            fileCount++;
        } finally {
            await source.close();
        }
    }

    if (!isCurrent()) return;
    output.setTitle("Flattened PDF");
    return { bytes: await output.save(), fileCount, pageCount: output.getPageCount() };
}
