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
# its dependencies installed (the script uses the same Vite config as build:render).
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

# Re-export the renderer's own master parser for server-side upload validation.
# Extend the entry in memory, never patch the upstream checkout or minified names.
(cd "$art" && node --input-type=module -e '
  import { build } from "vite"
  await build({
    configFile: "vite.render.config.ts",
    plugins: [{
      name: "export-master-parser",
      transform(code, id) {
        if (id.endsWith("/src/render/plates.ts")) {
          return code + "\nexport { unpackMaster } from \"../model/files\";\n"
        }
      },
    }],
  })
')

mkdir -p "$site/vendor/label-render" "$site/public/label-fonts"
cp "$art/dist-render/label-render.js" "$art/dist-render/label-render.d.ts" "$site/vendor/label-render/"
printf '\n/** Validates a master exactly as renderLabelPlates does. */\nexport declare function unpackMaster(bytes: Uint8Array): { master: { id: string; name: string } };\n' >> "$site/vendor/label-render/label-render.d.ts"

# Drop faces and notices from earlier runs so a face that left the catalog does not linger.
rm -f "$site"/public/label-fonts/*.ttf "$site"/public/label-fonts/*-OFL.txt

# Only the six faces the catalog uses (not Poppins-Medium).
for face in Poppins-Regular Poppins-SemiBold Poppins-Bold \
  BarlowCondensed-Regular BarlowCondensed-SemiBold BarlowCondensed-Bold; do
  cp "$art/src/assets/fonts/$face.ttf" "$site/public/label-fonts/"
done

# art-files ships a notice for some families only; copy whatever it has, but let a failed copy fail.
licenses=("$art"/public/licenses/*-OFL.txt)
if [ -e "${licenses[0]}" ]; then
  cp "${licenses[@]}" "$site/public/label-fonts/"
fi

# Last, so a run that fails above leaves SOURCE naming the bundle it was copied with.
git -C "$art" rev-parse HEAD > "$site/vendor/label-render/SOURCE"

echo "vendored $(cat "$site/vendor/label-render/SOURCE") from $art"
