import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const bundlePath = new URL("../out/controls/OrderedPdfMerge/bundle.js", import.meta.url);
const bundle = readFileSync(bundlePath, "utf8");
// Webpack substitutes build-machine file URLs for import.meta.url. These two
// modules implement the browser runtime and its offline worker.
const relocatable = bundle.replace(
    /file:\/\/\/[^"'\s]+\/(pdfjs-dist\/legacy\/build\/pdf\.mjs|OrderedPdfMerge\/generated\/offlinePdfWorker\.mjs)/g,
    "file:///ordered-pdf-merge/$1",
);
if (relocatable === bundle || /file:\/\/\/(?!ordered-pdf-merge\/)/.test(relocatable)) {
    throw new Error("Inspect the generated browser bundle for unresolved local file URLs.");
}
writeFileSync(bundlePath, relocatable);

const read = path => readFileSync(path, "utf8");
const upstream = (name, paths) => {
    const root = dirname(require.resolve(name + "/package.json"));
    return paths.map(path => `--- ${name}/${path} ---\n${read(join(root, path))}`);
};
const notices = [
    read(new URL("../THIRD-PARTY-NOTICES.txt", import.meta.url)),
    ...upstream("pdfjs-dist", ["LICENSE", "cmaps/LICENSE", "iccs/LICENSE", "standard_fonts/LICENSE_FOXIT",
        "standard_fonts/LICENSE_LIBERATION", "wasm/LICENSE_JBIG2", "wasm/LICENSE_OPENJPEG",
        "wasm/LICENSE_QCMS", "wasm/LICENSE_PDFJS_JBIG2", "wasm/LICENSE_PDFJS_OPENJPEG",
        "wasm/LICENSE_PDFJS_QCMS", "wasm/LICENSE_QUICKJS", "wasm/LICENSE_PDFJS_QUICKJS"]),
    ...upstream("tslib", ["LICENSE.txt", "CopyrightNotice.txt"]),
    "PDF.js's offline worker and decoder loading are adapted in scripts/buildOfflinePdfAssets.mjs.",
    "Liberation Sans 1.07.4 corresponding source is distributed with the release source ZIP.",
].join("\n\n");
appendFileSync(new URL("../out/controls/OrderedPdfMerge/bundle.js.LICENSE.txt", import.meta.url), "\n\n" + notices + "\n");
