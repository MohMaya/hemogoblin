#!/usr/bin/env bash
set -euo pipefail

# Primary build & packaging script for Hemogoblin on Apple Silicon macOS (arm64, macOS 15+).
export PATH="$HOME/.blood/bin:$PATH"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

SKIP_TESTS=0
NO_APP=0
DO_INSTALL=0
DO_OPEN=0
ALLOW_NON_ARM64=0
DEV_BUILD=0

usage() {
  cat <<'EOF'
Usage: scripts/build-macos.sh [OPTIONS]

Build Hemogoblin for Apple Silicon macOS (arm64) and package target/Hemogoblin.app.

Options:
  --dev              Build fast dev binary (target/hemogoblin-dev) and skip .app packaging
  --skip-tests       Skip running `blood test --show-output`
  --no-app           Build only target/hemogoblin (skip .app bundle packaging)
  --install          Install CLI to ~/.local/bin/hemogoblin and app to ~/Applications/Hemogoblin.app
  --open             Launch target/Hemogoblin.app after building
  --allow-non-arm64  Bypass the arm64 architecture check
  -h, --help         Show this help text and exit
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dev) DEV_BUILD=1 ;;
    --skip-tests) SKIP_TESTS=1 ;;
    --no-app) NO_APP=1 ;;
    --install) DO_INSTALL=1 ;;
    --open) DO_OPEN=1 ;;
    --allow-non-arm64) ALLOW_NON_ARM64=1 ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "error: unknown option '$1'" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done

OS_NAME="$(uname -s)"
ARCH_NAME="$(uname -m)"

if [[ "$OS_NAME" != "Darwin" ]]; then
  echo "error: scripts/build-macos.sh must run on macOS (got '$OS_NAME')" >&2
  exit 1
fi

if [[ "$ARCH_NAME" != "arm64" && "$ALLOW_NON_ARM64" -eq 0 ]]; then
  echo "error: Hemogoblin targets Apple Silicon (arm64) out of the gate (got '$ARCH_NAME')." >&2
  echo "       Pass --allow-non-arm64 to bypass this check." >&2
  exit 1
fi

if ! command -v clang >/dev/null 2>&1; then
  echo "error: clang not found. Install Xcode Command Line Tools: xcode-select --install" >&2
  exit 1
fi

if ! command -v blood >/dev/null 2>&1; then
  echo "error: blood not found on PATH (expected in ~/.blood/bin)." >&2
  echo "       Install Blood: curl -fsSL https://blood-lang.org/install.sh | sh" >&2
  exit 1
fi

VERSION="$(sed -nE 's/^[[:space:]]*version:[[:space:]]*"([^"]+)".*/\1/p' package.blood | head -n 1)"
VERSION="${VERSION:-0.1.0}"

echo "==> Hemogoblin v${VERSION} (${OS_NAME} ${ARCH_NAME})"
echo "==> Toolchain: $(blood --version)"

echo "==> Fetching Blood dependencies..."
blood pkg fetch

echo "==> Type-checking..."
blood check

if [[ "$SKIP_TESTS" -eq 0 ]]; then
  echo "==> Running test suite..."
  blood test --show-output
fi

if [[ "$DEV_BUILD" -eq 1 ]]; then
  echo "==> Building dev binary (target/hemogoblin-dev)..."
  mkdir -p target
  blood build --dev -o target/hemogoblin-dev
  FILE_INFO="$(file target/hemogoblin-dev)"
  echo "==> Binary: $FILE_INFO"
  BIN_SIZE="$(ls -lh target/hemogoblin-dev | awk '{print $5}')"
  echo ""
  echo "Done."
  echo "  Dev CLI:     target/hemogoblin-dev (${BIN_SIZE})"
  echo "  Debug UI:    ./target/hemogoblin-dev --debug --debug-log target/debug-trace.jsonl"
  echo "  Debug serve: ./target/hemogoblin-dev serve --debug --debug-log target/debug-trace.jsonl"
  exit 0
fi

echo "==> Building release binary (target/hemogoblin)..."
mkdir -p target
blood build --release -o target/hemogoblin

FILE_INFO="$(file target/hemogoblin)"
echo "==> Binary: $FILE_INFO"
if [[ "$ARCH_NAME" == "arm64" && "$FILE_INFO" != *"arm64"* ]]; then
  echo "error: expected an arm64 Mach-O binary, got: $FILE_INFO" >&2
  exit 1
fi

BIN_SIZE="$(ls -lh target/hemogoblin | awk '{print $5}')"
echo "==> Release size: ${BIN_SIZE}"

APP_DIR="target/Hemogoblin.app"

if [[ "$NO_APP" -eq 0 ]]; then
  echo "==> Packaging ${APP_DIR}..."
  rm -rf "$APP_DIR"
  mkdir -p "$APP_DIR/Contents/MacOS" "$APP_DIR/Contents/Resources"
  cp target/hemogoblin "$APP_DIR/Contents/MacOS/hemogoblin"
  chmod +x "$APP_DIR/Contents/MacOS/hemogoblin"

  ICON_TMP="$(mktemp -d)"
  ICONSET="${ICON_TMP}/AppIcon.iconset"
  ICON_GEN="${ICON_TMP}/hemo_icon_gen"
  mkdir -p "$ICONSET"
  if [[ ! -f native/macos_icon.m ]]; then
    rm -rf "$ICON_TMP"
    echo "error: native/macos_icon.m not found" >&2
    exit 1
  fi
  if ! command -v iconutil >/dev/null 2>&1; then
    rm -rf "$ICON_TMP"
    echo "error: iconutil not found (required to package AppIcon.icns)" >&2
    exit 1
  fi
  if ! clang -O2 -fobjc-arc -DHEMO_ICON_GEN_MAIN native/macos_icon.m -framework AppKit -framework CoreGraphics -o "$ICON_GEN"; then
    rm -rf "$ICON_TMP"
    echo "error: failed to compile macOS icon generator from native/macos_icon.m" >&2
    exit 1
  fi
  if ! "$ICON_GEN" "$ICONSET"; then
    rm -rf "$ICON_TMP"
    echo "error: failed to render AppIcon.iconset PNGs" >&2
    exit 1
  fi
  if ! iconutil -c icns "$ICONSET" -o "$APP_DIR/Contents/Resources/AppIcon.icns"; then
    rm -rf "$ICON_TMP"
    echo "error: failed to pack AppIcon.icns with iconutil" >&2
    exit 1
  fi
  rm -rf "$ICON_TMP"
  ICON_PLIST_ENTRY="  <key>CFBundleIconFile</key>
  <string>AppIcon</string>"
  echo "==> Generated multi-resolution AppIcon.icns from native/macos_icon.m"

  cat > "$APP_DIR/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>Hemogoblin</string>
  <key>CFBundleExecutable</key>
  <string>hemogoblin</string>
  <key>CFBundleIdentifier</key>
  <string>io.hemogoblin.app</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>Hemogoblin</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundleVersion</key>
  <string>${VERSION}</string>
${ICON_PLIST_ENTRY}
  <key>LSMinimumSystemVersion</key>
  <string>15.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSSupportsAutomaticGraphicsSwitching</key>
  <true/>
</dict>
</plist>
EOF

  plutil -lint "$APP_DIR/Contents/Info.plist"
  codesign --force --sign - "$APP_DIR"
  codesign --verify --strict --deep "$APP_DIR"
  echo "==> Verified local ad-hoc signature. Public distribution requires Developer ID and notarization."
fi

if [[ "$DO_INSTALL" -eq 1 ]]; then
  mkdir -p "$HOME/.local/bin" "$HOME/Applications"
  cp target/hemogoblin "$HOME/.local/bin/hemogoblin"
  chmod +x "$HOME/.local/bin/hemogoblin"
  echo "==> Installed CLI to $HOME/.local/bin/hemogoblin"
  if [[ "$NO_APP" -eq 0 && -d "$APP_DIR" ]]; then
    rm -rf "$HOME/Applications/Hemogoblin.app"
    cp -a "$APP_DIR" "$HOME/Applications/Hemogoblin.app"
    echo "==> Installed app to $HOME/Applications/Hemogoblin.app"
  fi
fi

echo ""
echo "Done."
echo "  CLI: target/hemogoblin (${BIN_SIZE})"
if [[ "$NO_APP" -eq 0 && -d "$APP_DIR" ]]; then
  echo "  App: ${APP_DIR}"
fi
echo "  Run UI:      ./target/hemogoblin"
echo "  Run gateway: ./target/hemogoblin serve"

if [[ "$DO_OPEN" -eq 1 && "$NO_APP" -eq 0 && -d "$APP_DIR" ]]; then
  open "$APP_DIR"
fi
