# Ordered PDF Merge

## Install

1. Download the [unmanaged solution ZIP](https://github.com/darsoohoo/pcf-controls/releases/download/ordered-pdf-merge-v1.1.1/OrderedPdfMergePortable-1.1.1.zip).
2. In the target Power Apps environment, enable code components for Canvas apps if required and import the **Ordered PDF Merge Portable** solution.
3. In Canvas Studio, open **Insert → Get more components → Code**, add **Ordered PDF Merge**, and place it on a screen. The publisher is **PDF Tools** and the registered name is `pdftools_PdfTools.OrderedPdfMerge`.

## Configure the control

| Canvas input | Value |
| --- | --- |
| `Payload` | JSON text with an ordered array of records. Each record has a numeric `id` and a `contentBase64` string containing a PDF. Array order determines the output order. |
| `FileName` | Optional text for either download. The control adds `.pdf` as needed and uses `merged.pdf` when the field is blank. |
| `EmptyStateText` | Optional status text when the payload is empty. |
| `ReadyStateText` | Optional status text when a download is ready. |

For example, on a button's **OnSelect**, build a payload from two base64 strings already available to your app.

```powerfx
Set(
    varPdfPayload,
    JSON(
        Table(
            { id: 2, contentBase64: pdf2Base64 },
            { id: 1, contentBase64: pdf1Base64 }
        ),
        JSONFormat.Compact
    )
)
```

Set the control's **Payload** property to `varPdfPayload` and its **FileName** property to `"Combined documents.pdf"`. Use text formulas such as `"Choose documents"` and `"Your download is ready"` for the two status inputs. Use `Blank()` for the payload when there are no documents.

**Searchable PDF** copies pages with their text. **Flattened PDF (image only)** renders pages locally at up to 144 DPI with resolution limits on large pages. Flattened pages preserve the displayed page sizes and orientation. They contain no searchable text. Repeated IDs are accepted and follow the input array order.

The desktop browser control accepts up to 25 PDFs, with a 4 MiB limit per file and an 8 MiB combined base64 limit. Encrypted, invalid, or oversized inputs fail with a status message. The release is tested with generated PDFs and a local packaged runtime. Live tenant import and app behavior require validation in the target environment.

## Build from source

The `pcf` folder contains the Canvas control code and Node dependencies. The `Solution` folder contains the unmanaged Dataverse solution project and the PDF Tools publisher metadata.

From this directory, run PowerShell 7 on Windows with Node.js 22.13 or later and the .NET SDK.

```powershell
npm --prefix pcf ci --no-audit --no-fund
npm --prefix pcf test
dotnet build Solution/Solution.cdsproj -c Release -p:SolutionPackageType=Unmanaged -p:PcfEnableAutoNpmInstall=false
```

The native import file is `Solution/bin/Release/Solution.zip`. The release publishes it as `OrderedPdfMergePortable-1.1.1.zip`. The source ZIP is for building the control from scratch. [Third-party notices and Liberation font source](../../third-party/README.md) accompany the public release. Both formats, the Canvas inputs, and download filenames are covered by the tests. Import and deployment are separate Power Apps operations.

## Dependency notices

The release bundle includes the bundled library and font licenses in `bundle.js.LICENSE.txt`. The control adapts PDF.js to use an offline worker and local image decoders. Liberation Sans files supplied by PDF.js report version 1.07.4. The accompanying source release carries the corresponding font source and license. The source license for PDF.js is Apache 2.0. The remaining bundled assets retain their respective license terms.
