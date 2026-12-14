# Bundled third-party components

The PCF uses pdf-lib and PDF.js with their bundled dependencies. The native solution's `bundle.js.LICENSE.txt` includes the third-party texts, including the PDF.js, CMap, decoder, color management, Foxit font, and Liberation font notices. See [PCF dependency notices](../controls/ordered-pdf-merge/pcf/THIRD-PARTY-NOTICES.txt).

The four Liberation Sans fonts in the locked PDF.js package identify themselves as version 1.07.4. The [corresponding font source archive](liberation-fonts-1.07.4.tar.gz) includes the editable SFD files, build scripts, Makefile, GPL v2 text, and font exception. Its SHA-256 is `ad98b7498dc2992f7f0868f79b65ce4a720a3acdb63ab3f1f1cb6881117a5406`. The archive was retrieved from the [Debian source mirror](https://deb.debian.org/debian/pool/main/f/fonts-liberation/fonts-liberation_1.07.4.orig.tar.gz).

The offline generated worker embeds PDF.js decoder fallbacks and uses local rendering resources. The PDF.js source and standard-font tooling are available from [Mozilla](https://github.com/mozilla/pdf.js/tree/master/external/standard_fonts).
