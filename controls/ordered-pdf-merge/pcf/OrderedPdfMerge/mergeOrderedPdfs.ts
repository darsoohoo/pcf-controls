import { EncryptedPDFError, PDFDocument } from "pdf-lib";
import { PdfMergeResult, readOrderedPdfs } from "./orderedPdfPayload";

export async function mergeOrderedPdfs(
    payload: string,
    isCurrent: () => boolean = () => true,
): Promise<PdfMergeResult | undefined> {
    if (!isCurrent()) return;
    const merged = await PDFDocument.create();
    let fileCount = 0;

    for (const { itemId, bytes } of readOrderedPdfs(payload)) {
        if (!isCurrent()) return;
        try {
            const source = await PDFDocument.load(bytes);
            const pageIndices = source.getPageIndices();
            if (!pageIndices.length) throw new Error("Empty PDF");
            const pages = await merged.copyPages(source, pageIndices);
            for (const page of pages) merged.addPage(page);
            fileCount++;
        } catch (error) {
            if (error instanceof EncryptedPDFError) {
                throw new Error(`SharePoint item ${itemId} is encrypted. Choose an unencrypted PDF.`);
            }
            throw new Error(`SharePoint item ${itemId} could not be read as a nonempty PDF.`);
        }
    }

    if (!isCurrent()) return;
    merged.setTitle("Merged PDF");
    return { bytes: await merged.save(), fileCount, pageCount: merged.getPageCount() };
}
