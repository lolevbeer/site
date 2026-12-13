#!/usr/bin/env bash
# Refreshes the vendored copy of Label Lab's render bundle and fonts.
#
# Label Lab (the private art-files repo) builds dist-render/label-render.js, one
# self-contained ESM file the admin's Fill from label loads in the browser. The
# site commits a copy so Vercel builds need no token for that repo:
#   vendor/label-render/label-render.{js,d.ts}  the bundle and its types
#   vendor/label-render/SOURCE                  the art-files commit it came from
#   public/label-fonts/*.ttf                    the faces the bundle's catalog names
#   (and the OFL notice art-files ships for them, if it has one)
#
# Usage: scripts/vendor-label-render.sh <art-files checkout>
# The checkout must be clean (so SOURCE names exactly what was built) and have
# its dependencies installed (the script runs `npm run build:render` there).
# tests/int/label-render-vendor.int.spec.ts fails if the bundle names a font
# that is not in public/label-fonts.
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: $0 <art-files checkout>" >&2
  exit 1
fi
art="$(cd "$1" && pwd)"
site="$(cd "$(dirname "$0")/.." && pwd)"

if [ -n "$(git -C "$art" status --porcelain)" ]; then
  echo "refusing: $art has uncommitted changes, so SOURCE would not match the build" >&2
  exit 1
fi

(cd "$art" && npm run build:render)

mkdir -p "$site/vendor/label-render" "$site/public/label-fonts"
cp "$art/dist-render/label-render.js" "$art/dist-render/label-render.d.ts" "$site/vendor/label-render/"
git -C "$art" rev-parse HEAD > "$site/vendor/label-render/SOURCE"

# Only the six faces the catalog uses (not Poppins-Medium).
for face in Poppins-Regular Poppins-SemiBold Poppins-Bold \
  BarlowCondensed-Regular BarlowCondensed-SemiBold BarlowCondensed-Bold; do
  cp "$art/src/assets/fonts/$face.ttf" "$site/public/label-fonts/"
done
cp "$art"/public/licenses/*-OFL.txt "$site/public/label-fonts/" 2>/dev/null || true

echo "vendored $(cat "$site/vendor/label-render/SOURCE") from $art"
