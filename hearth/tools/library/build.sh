#!/bin/sh
# Rebuilds public/assets/library from its sources. See the header of each script for what the inputs are.
# usage: build.sh <python with fonttools+brotli> <npm node_modules with fonts> <dir with pg*.txt + hyph-en-us.tex> <scratch dir>
set -e
cd "$(dirname "$0")/../.."
"$1" tools/library/build-fonts.py "$2" node_modules/pdfjs-dist "$4" >/dev/null
node tools/library/build-texts.mjs "$3" "$4/books"
node tools/library/build-packs.mjs "$4" "$3/hyph-en-us.tex" node_modules/pdfjs-dist public/assets/library
node tools/library/build-licenses.mjs "$3/hyph-en-us.tex" node_modules/pdfjs-dist public/assets/library/licenses.txt
