#!/bin/bash
# Build the installable gcalls-measurement ZIP.
#
# Always from the COMMITTED tree, because 0.2.0 shipped a ZIP containing a stale
# README: it was zipped before the docs were rewritten, so the artifact claimed a
# version whose files it did not all contain. Hand-zipping is how that happens,
# so this script is the only supported way to build it.
#
# Repeat runs on the same working tree produce a byte-identical ZIP, but `zip`
# stores file mtimes, so a `git checkout` of the same content yields a DIFFERENT
# hash. The hash is therefore a property of one build, not of the version:
# always trust the SHA256SUMS file written next to the artifact you are shipping.
#
# Refuses to build from a dirty plugin directory, names the ZIP after the version
# declared in the plugin header, and writes a full SHA-256 next to it.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
PLUGIN="wordpress/wp-content/plugins/gcalls-measurement"

if [ -n "$(git status --porcelain "$PLUGIN")" ]; then
  echo "refusing to package: $PLUGIN has uncommitted changes" >&2
  git status --short "$PLUGIN" >&2
  exit 1
fi

VERSION="$(sed -n 's/^ \* Version: *\([0-9.]*\).*/\1/p' "$PLUGIN/gcalls-measurement.php" | head -1)"
CONST="$(sed -n "s/.*GCALLS_MEASUREMENT_VERSION', '\([0-9.]*\)'.*/\1/p" "$PLUGIN/gcalls-measurement.php" | head -1)"
if [ "$VERSION" != "$CONST" ]; then
  echo "refusing to package: header says $VERSION but the constant says $CONST" >&2
  exit 1
fi

OUT="${OUT:-$HOME/Desktop/Gcalls/measurement-release-$(date +%Y%m%d)}"
mkdir -p "$OUT"
ZIP="$OUT/gcalls-measurement-$VERSION.zip"
rm -f "$ZIP"

# -X drops extended attributes and the uid/gid; mtimes still vary (see above).
( cd "$(dirname "$PLUGIN")" && zip -rqX "$ZIP" "$(basename "$PLUGIN")" \
    -x '*.DS_Store' -x '__MACOSX*' )

( cd "$OUT" && shasum -a 256 "$(basename "$ZIP")" > "SHA256SUMS-$VERSION.txt" )

echo "built  $ZIP"
echo "commit $(git rev-parse --short HEAD)"
cat "$OUT/SHA256SUMS-$VERSION.txt"

# Prove the artifact matches the tree it claims to come from.
T="$(mktemp -d)"; unzip -q "$ZIP" -d "$T"
if diff -r "$T/gcalls-measurement" "$PLUGIN" >/dev/null; then
  echo "verify ZIP contents identical to $PLUGIN"
else
  echo "verify FAILED: ZIP differs from source" >&2; diff -r "$T/gcalls-measurement" "$PLUGIN" >&2
  rm -rf "$T"; exit 1
fi
rm -rf "$T"
