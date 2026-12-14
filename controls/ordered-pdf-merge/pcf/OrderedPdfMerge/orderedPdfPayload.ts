const maxFiles = 25;
const maxFileBase64 = 5_592_408; // 4 MiB with base64 padding.
const maxTotalBase64 = 8_388_608; // Up to 6 MiB of PDF bytes.
const maxItemId = 2_147_483_647;

export interface PdfMergeResult {
    bytes: Uint8Array;
    fileCount: number;
    pageCount: number;
}

export function* readOrderedPdfs(payload: string): Generator<{ itemId: number; bytes: Uint8Array }> {
    // Allow room for the array and per-file JSON fields around the base64.
    if (payload.length > maxTotalBase64 + 4096) {
        throw new Error("This batch exceeds the 6 MiB PDF limit.");
    }

    let files: unknown;
    try {
        files = JSON.parse(payload);
    } catch {
        throw new Error("The flow returned invalid PDF data. Fetch the files again.");
    }
    if (!Array.isArray(files) || files.length === 0 || files.length > maxFiles) {
        throw new Error("The flow must return between 1 and 25 PDF files.");
    }

    let encodedTotal = 0;
    for (const [index, file] of files.entries()) {
        const itemId: unknown = file?.id;
        const encoded: unknown = file?.contentBase64;
        if (typeof itemId !== "number" || !Number.isInteger(itemId) || itemId < 1 || itemId > maxItemId) {
            throw new Error(`The flow returned an invalid item ID at position ${index + 1}.`);
        }
        if (typeof encoded !== "string" || !encoded.startsWith("JVBERi0") || encoded.length % 4 !== 0) {
            throw new Error(`SharePoint item ${itemId} is missing valid PDF content.`);
        }

        const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
        if (encoded.length > maxFileBase64 || encoded.length * 0.75 - padding > 4 * 1024 * 1024) {
            throw new Error(`SharePoint item ${itemId} exceeds the 4 MiB per-file limit.`);
        }
        encodedTotal += encoded.length;
        if (encodedTotal > maxTotalBase64) {
            throw new Error("This batch exceeds the 6 MiB PDF limit.");
        }

        try {
            const binary = atob(encoded);
            const bytes = new Uint8Array(binary.length);
            for (let offset = 0; offset < binary.length; offset++) {
                bytes[offset] = binary.charCodeAt(offset);
            }
            yield { itemId, bytes };
        } catch {
            throw new Error(`SharePoint item ${itemId} could not be read as a nonempty PDF.`);
        }
    }
}
