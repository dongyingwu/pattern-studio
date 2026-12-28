#!/usr/bin/env bash
# Build the Windows installer (dist/PatternStudio-Setup-<version>.exe).
# On Windows: runs electron-builder directly. On WSL: uses tools/wsl-wine/wine so the NSIS
# uninstaller step runs natively on Windows, and makes electron-builder pass that step a
# Windows path (wslpath) instead of a wine Z: path. The edit touches only the local node_modules.
set -euo pipefail
cd "$(dirname "$0")/.."
if grep -qi microsoft /proc/version 2>/dev/null; then
  export PATH="$PWD/tools/wsl-wine:$PATH"
  target=node_modules/app-builder-lib/out/targets/nsis/NsisTarget.js
  if grep -q 'path.win32.join("Z:", uninstallerPath)' "$target"; then
    sed -i 's|path.win32.join("Z:", uninstallerPath)|require("child_process").execFileSync("wslpath", ["-w", path.dirname(uninstallerPath)]).toString().trim() + "\\\\" + path.basename(uninstallerPath)|' "$target"
  fi
fi
exec npx electron-builder --win nsis --x64
