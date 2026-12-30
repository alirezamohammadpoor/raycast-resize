#!/usr/bin/env bash
# Compile helper/main.swift to assets/dia-resize. Without a Swift compiler the
# extension still works: Dia is then resized through osascript, only slower.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
SRC="$ROOT/helper/main.swift"
OUT="$ROOT/assets/dia-resize"

if ! xcrun --find swiftc >/dev/null 2>&1; then
  rm -f "$OUT"
  echo "warning: no Swift compiler (xcode-select --install); Dia resizes will use the slower osascript path." >&2
  exit 0
fi

if [[ ! -x "$OUT" || "$SRC" -nt "$OUT" ]]; then
  xcrun swiftc -O "$SRC" -o "$OUT"
fi
