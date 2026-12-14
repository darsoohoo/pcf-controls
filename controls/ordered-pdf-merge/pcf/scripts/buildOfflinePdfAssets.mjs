import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const require = createRequire(import.meta.url);
const pdfjs = dirname(require.resolve("pdfjs-dist/package.json"));
const root = fileURLToPath(new URL("../", import.meta.url));
const generated = join(root, "OrderedPdfMerge", "generated");
mkdirSync(generated, { recursive: true });

const imageCodecs = ["jbig2", "openjpeg"];
const assets = {};
for (const [directory, include] of [
    ["cmaps", /\.bcmap$/],
    ["standard_fonts", /\.(pfb|ttf)$/],
    ["wasm", /^(jbig2|openjpeg|qcms_bg)\.wasm$/],
]) {
    for (const name of readdirSync(join(pdfjs, directory)).filter(name => include.test(name)).sort()) {
        assets[name] = readFileSync(join(pdfjs, directory, name)).toString("base64");
    }
}

const notices = [
    readFileSync(join(root, "THIRD-PARTY-NOTICES.txt"), "utf8"),
    ...["LICENSE", "cmaps/LICENSE", "standard_fonts/LICENSE_FOXIT", "standard_fonts/LICENSE_LIBERATION",
        "wasm/LICENSE_JBIG2", "wasm/LICENSE_OPENJPEG", "wasm/LICENSE_QCMS",
        "wasm/LICENSE_PDFJS_JBIG2", "wasm/LICENSE_PDFJS_OPENJPEG", "wasm/LICENSE_PDFJS_QCMS"]
        .map(name => `--- PDF.js ${name} ---\n${readFileSync(join(pdfjs, name), "utf8")}`),
].join("\n\n").replaceAll("*/", "* /");
const packed = gzipSync(JSON.stringify(assets), { level: 9 }).toString("base64");
writeFileSync(join(generated, "offlinePdfAssets.ts"),
    `/*! @license Ordered PDF Merge third-party notices\n${notices}\n*/\nexport const offlinePdfAssets = ${JSON.stringify(packed)};\n`);

const original = readFileSync(join(pdfjs, "legacy", "build", "pdf.worker.min.mjs"), "utf8");
// Embed the parser in the control without replacing the global worker of another app component.
// Resolve the stock JavaScript image fallbacks locally when the host blocks WebAssembly.
const globalAssignment = "globalThis.pdfjsWorker={WorkerMessageHandler};";
const imageFallback = /import\(\s*(?:\/\*[^*]*\*\/\s*)+`\$\{WasmImage\.[^}]+\}\$\{this\._noWasmFilename\}`\)/;
if (!original.includes(globalAssignment) || !imageFallback.test(original)) {
    throw new Error("The PDF.js worker layout changed. Review the offline worker adapters before updating PDF.js.");
}
const imports = imageCodecs.map(codec => {
    const file = `${codec}_nowasm_fallback`;
    copyFileSync(join(pdfjs, "wasm", `${file}.js`), join(generated, `${file}.mjs`));
    return `import ${codec} from "./${file}.mjs";`;
}).join("\n");
const worker = original.replace(globalAssignment, "").replace(imageFallback, "loadOfflineImageDecoder(this._noWasmFilename)");
writeFileSync(join(generated, "offlinePdfWorker.mjs"), `// PDF.js adapted for the in-app worker port and offline image decoders.
${imports}
function loadOfflineImageDecoder(file) {
    if (file === "jbig2_nowasm_fallback.js") return { default: jbig2 };
    if (file === "openjpeg_nowasm_fallback.js") return { default: openjpeg };
    throw new Error("Unknown offline PDF image decoder.");
}
${worker}\n`);
writeFileSync(join(generated, "offlinePdfWorker.d.mts"),
    "export const WorkerMessageHandler: { initializeFromPort(port: MessagePort): void };\n");
