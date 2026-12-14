import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { flattenOrderedPdfs } from "./flattenOrderedPdfs";
import { mergeOrderedPdfs } from "./mergeOrderedPdfs";
import { normalizeDownloadFileName } from "./normalizeDownloadFileName";

type PdfFormat = "searchable" | "flattened";

const defaultEmptyState = "Choose PDF documents to merge.";

export class OrderedPdfMerge implements ComponentFramework.StandardControl<IInputs, IOutputs> {
    private root: HTMLDivElement;
    private status: HTMLParagraphElement;
    private download: HTMLAnchorElement;
    private payload: string | undefined;
    private downloadUrl: string | undefined;
    private format: PdfFormat = "searchable";
    private emptyStateText = defaultEmptyState;
    private readyStateText: string | undefined;
    private readyStatus: string | undefined;
    private request = 0;
    private pending = Promise.resolve();

    public init(
        _context: ComponentFramework.Context<IInputs>,
        _notifyOutputChanged: () => void,
        _state: ComponentFramework.Dictionary,
        container: HTMLDivElement,
    ): void {
        this.root = document.createElement("div");
        this.root.className = "ordered-pdf-merge";
        const formats = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = "PDF format";
        formats.append(legend);
        const group = `ordered-pdf-format-${crypto.randomUUID()}`;
        const choices: [PdfFormat, string][] = [
            ["searchable", "Searchable PDF"],
            ["flattened", "Flattened PDF (image only)"],
        ];
        for (const [format, text] of choices) {
            const label = document.createElement("label");
            const radio = document.createElement("input");
            radio.type = "radio";
            radio.name = group;
            radio.checked = format === this.format;
            radio.addEventListener("change", () => {
                if (!radio.checked || this.format === format) return;
                this.format = format;
                this.refreshDownload();
            });
            label.append(radio, text);
            formats.append(label);
        }

        this.status = document.createElement("p");
        this.status.setAttribute("role", "status");
        this.download = document.createElement("a");
        this.download.textContent = "Download merged PDF";
        this.download.download = normalizeDownloadFileName();
        this.download.hidden = true;
        this.root.append(formats, this.status, this.download);
        container.append(this.root);
    }

    public updateView(context: ComponentFramework.Context<IInputs>): void {
        // Canvas can change a filename formula while the merged bytes are ready to download.
        this.download.download = normalizeDownloadFileName(context.parameters.FileName?.raw);
        const payload = context.parameters.Payload.raw ?? "";
        const emptyState = context.parameters.EmptyStateText?.raw;
        this.emptyStateText = emptyState?.trim() ? emptyState : defaultEmptyState;
        const readyState = context.parameters.ReadyStateText?.raw;
        this.readyStateText = readyState?.trim() ? readyState : undefined;
        if (payload === this.payload) {
            if (!payload) this.status.textContent = this.emptyStateText;
            else if (this.readyStatus) this.status.textContent = this.readyStateText ?? this.readyStatus;
            return;
        }
        this.payload = payload;
        this.refreshDownload();
    }

    public getOutputs(): IOutputs {
        return {};
    }

    public destroy(): void {
        ++this.request;
        this.clearDownload();
        this.payload = undefined;
        this.root.remove();
    }

    private refreshDownload(): void {
        const request = ++this.request;
        this.clearDownload();
        const payload = this.payload;
        if (!payload) {
            this.status.textContent = this.emptyStateText;
            return;
        }

        const flatten = this.format === "flattened";
        this.status.textContent = flatten ? "Rendering pages for a flattened PDF…" : "Merging PDF pages…";
        // Let a replaced flattening request release its current canvas before starting another.
        this.pending = this.pending.then(() => this.prepareDownload(payload, flatten, request));
    }

    private async prepareDownload(payload: string, flatten: boolean, request: number): Promise<void> {
        const isCurrent = () => request === this.request;
        if (!isCurrent()) return;

        try {
            const merge = flatten ? flattenOrderedPdfs : mergeOrderedPdfs;
            const result = await merge(payload, isCurrent);
            if (!result || !isCurrent()) return;

            const bytes = new Uint8Array(result.bytes);
            this.downloadUrl = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
            this.download.href = this.downloadUrl;
            this.download.hidden = false;
            const format = flatten ? "Flattened" : "Searchable";
            this.readyStatus = `${format} PDF ready. ${result.pageCount} pages from ${result.fileCount} PDF files.`;
            this.status.textContent = this.readyStateText ?? this.readyStatus;
        } catch (error) {
            if (!isCurrent()) return;
            this.status.textContent = error instanceof Error ? error.message : "The PDF merge failed.";
        }
    }

    private clearDownload(): void {
        this.readyStatus = undefined;
        this.download.hidden = true;
        this.download.removeAttribute("href");
        if (this.downloadUrl) URL.revokeObjectURL(this.downloadUrl);
        this.downloadUrl = undefined;
    }
}
