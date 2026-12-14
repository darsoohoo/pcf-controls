const defaultFileName = "merged.pdf";

export function normalizeDownloadFileName(value?: string | null): string {
    const clean = value?.trim().replace(/[<>:"/\\|?*\p{Cc}]/gu, "_") ?? "";
    const extension = clean.match(/\.pdf$/i)?.[0];
    let basename = (extension ? clean.slice(0, -extension.length) : clean).replace(/[. ]+$/, "");
    if (!basename) return defaultFileName;

    // Windows reserves these device names even when they have an extension.
    if (/^(con|prn|aux|nul|(?:com|lpt)[1-9¹²³])(?:\.|$)/i.test(basename)) basename = "_" + basename;
    const encoder = new TextEncoder();
    let length = 0;
    let truncated = "";
    for (const character of basename) {
        length += encoder.encode(character).length;
        if (length > 240) break;
        truncated += character;
    }
    basename = truncated.replace(/[. ]+$/, "");
    return basename ? basename + (extension ?? ".pdf") : defaultFileName;
}
