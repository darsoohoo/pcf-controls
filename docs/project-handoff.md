# Project handoff

PCF Controls distributes portable Power Apps Canvas code components. Its initial release is Ordered PDF Merge 1.1.1 under the PDF Tools publisher. The control parses an ordered JSON payload, uses pdf-lib for searchable PDFs and PDF.js for image-only PDFs, and downloads the result locally.

Build and test with the [control's guide](../controls/ordered-pdf-merge/README.md). Release a native unmanaged solution ZIP and a separate source ZIP from the same source revision. The source ZIP includes corresponding third-party font sources and the binary carries applicable notices. Future version changes should recheck dependencies, package registration, both PDF formats and release asset hashes.

## Session log

- **2026-12-14** — Prepared the initial Ordered PDF Merge catalog entry, portable solution, and standalone source. Local package and runtime checks cover both downloadable PDF formats. Live import remains an environment-specific validation step.
