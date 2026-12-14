import { getDocument, PDFWorker } from "pdfjs-dist/legacy/build/pdf.mjs";
import { offlinePdfAssets } from "./generated/offlinePdfAssets";
import { WorkerMessageHandler } from "./generated/offlinePdfWorker.mjs";

let assets: Promise<Record<string, string>> | undefined;

class OfflineBinaryDataFactory {
    public async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
        assets ??= this.unpackAssets();
        const files = await assets;
        if (!Object.prototype.hasOwnProperty.call(files, filename)) {
            throw new Error(`PDF rendering resource is unavailable: ${filename}`);
        }
        return Uint8Array.from(atob(files[filename]), character => character.charCodeAt(0));
    }

    private async unpackAssets(): Promise<Record<string, string>> {
        const bytes = Uint8Array.from(atob(offlinePdfAssets), character => character.charCodeAt(0));
        const gzip = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        return JSON.parse(await new Response(gzip).text()) as Record<string, string>;
    }
}

export function openOfflinePdf(data: Uint8Array) {
    // The PDF.js message handlers use the Worker-compatible methods of MessagePort.
    const { port1, port2 } = new MessageChannel();
    const worker = PDFWorker.create({ port: port1 as unknown as Worker });
    const release = () => {
        worker.destroy();
        port1.close();
        port2.close();
    };
    try {
        WorkerMessageHandler.initializeFromPort(port2);
        port1.start();
        port2.start();
        const task = getDocument({
            data,
            worker,
            BinaryDataFactory: OfflineBinaryDataFactory,
            useWorkerFetch: false,
            disableWorkerRendering: true,
            disableFontFace: true,
            useSystemFonts: false,
            stopAtErrors: true,
        });
        return {
            pdf: task.promise,
            async close(): Promise<void> {
                try {
                    await task.destroy();
                } finally {
                    release();
                }
            },
        };
    } catch (error) {
        release();
        throw error;
    }
}
