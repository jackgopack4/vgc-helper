#!/usr/bin/env bash
# Build @smogon/calc from smogon/damage-calc master and install it into a package dir.
# Usage: tools/update-calc.sh <package-dir>   (default: repo root)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${1:-$ROOT}"
TMP="$(mktemp -d)"
git clone --depth 1 https://github.com/smogon/damage-calc.git "$TMP/damage-calc"
SHA="$(git -C "$TMP/damage-calc" rev-parse HEAD)"
(cd "$TMP/damage-calc/calc" && npm install --ignore-scripts && npm run compile && npm pack --ignore-scripts --pack-destination "$ROOT/vendor" >/dev/null)
TGZ="$ROOT/vendor/smogon-calc-master.tgz"
mv "$ROOT"/vendor/smogon-calc-0.12.0.tgz "$TGZ"
(cd "$DEST" && npm install "$TGZ")
echo "$SHA" > "$ROOT/vendor/smogon-calc-master.sha"
echo "calc master @ $SHA"
