#!/usr/bin/env bash
# Copy the project to a Linux-side build dir (node_modules on /mnt is slow) and run a command there.
# Usage: tools/sync.sh [npm-script-or-command...]
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
DST="${PATTERN_STUDIO_BUILD:-$HOME/build/pattern-studio}"
mkdir -p "$DST"
rsync -a --delete --exclude node_modules --exclude dist --exclude '*.log' "$SRC/" "$DST/"
cd "$DST"
[ -d node_modules ] || npm install
[ $# -gt 0 ] && "$@"
