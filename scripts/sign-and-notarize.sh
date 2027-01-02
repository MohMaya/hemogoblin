#!/usr/bin/env bash
set -euo pipefail

# Sign, notarize, staple, package DMG, and verify Linetap.app for public macOS distribution.
# Requires:
#   DEVELOPER_ID_APPLICATION  (e.g. "Developer ID Application: MohMaya Inc. (TEAMID)")
#   NOTARY_KEYCHAIN_PROFILE   (keychain profile stored via `xcrun notarytool store-credentials`)
# Optional:
#   NOTARY_KEYCHAIN           (explicit keychain path containing NOTARY_KEYCHAIN_PROFILE)
#   SKIP_BUILD=1              (reuse existing target/Linetap.app without rebuilding)

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

DEVELOPER_ID="${DEVELOPER_ID_APPLICATION:-}"
NOTARY_PROFILE="${NOTARY_KEYCHAIN_PROFILE:-}"
NOTARY_KEYCHAIN="${NOTARY_KEYCHAIN:-}"
SKIP_BUILD="${SKIP_BUILD:-0}"

NOTARY_ARGS=(--keychain-profile "$NOTARY_PROFILE")
CODESIGN_ARGS=()
if [[ -n "$NOTARY_KEYCHAIN" ]]; then
  NOTARY_ARGS+=(--keychain "$NOTARY_KEYCHAIN")
  CODESIGN_ARGS+=(--keychain "$NOTARY_KEYCHAIN")
fi

usage() {
  cat <<'EOF'
Usage: scripts/sign-and-notarize.sh [--skip-build]

Environment variables (required):
  DEVELOPER_ID_APPLICATION   Developer ID Application signing identity
  NOTARY_KEYCHAIN_PROFILE    Keychain profile configured for `xcrun notarytool`

Environment variables (optional):
  NOTARY_KEYCHAIN            Explicit keychain path for `codesign` and `xcrun notarytool`
  SKIP_BUILD=1               Reuse existing target/Linetap.app without rebuilding

Workflow:
  1. Build target/Linetap.app (unless --skip-build / SKIP_BUILD=1)
  2. Sign target/Linetap.app with Hardened Runtime + secure timestamp
  3. Build & verify submission archive via scripts/archive-macos.py submission
  4. Notarize app via `xcrun notarytool submit --wait` and staple ticket
  5. Build distribution DMG via scripts/archive-macos.py distribution
  6. Sign, notarize, and staple the DMG
  7. Finalize verified release + SHA-256 via scripts/archive-macos.py verify
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-build) SKIP_BUILD=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "error: unknown option '$1'" >&2; usage >&2; exit 2 ;;
  esac
  shift
done

if [[ -z "$DEVELOPER_ID" ]]; then
  echo "error: DEVELOPER_ID_APPLICATION is required." >&2
  exit 1
fi
if [[ -z "$NOTARY_PROFILE" ]]; then
  echo "error: NOTARY_KEYCHAIN_PROFILE is required." >&2
  exit 1
fi

VERSION="$(sed -nE 's/^[[:space:]]*version:[[:space:]]*"([^"]+)".*/\1/p' package.blood | head -n 1)"
if [[ -z "$VERSION" ]]; then
  echo "error: could not parse version from package.blood" >&2
  exit 1
fi

APP_DIR="target/Linetap.app"

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> Building release app bundle..."
  ./scripts/build-macos.sh
fi

if [[ ! -d "$APP_DIR" ]]; then
  echo "error: $APP_DIR does not exist." >&2
  exit 1
fi

echo "==> Signing ${APP_DIR} with Developer ID Application (Hardened Runtime + timestamp)..."
codesign \
  --force \
  --deep \
  --options runtime \
  --timestamp \
  ${CODESIGN_ARGS[@]+"${CODESIGN_ARGS[@]}"} \
  --sign "$DEVELOPER_ID" \
  "$APP_DIR"

codesign --verify --deep --strict --verbose=2 "$APP_DIR"

echo "==> Creating notarization submission archive..."
uv run --script scripts/archive-macos.py submission

SUBMISSION_ZIP="target/submission/Linetap-submission.zip"
echo "==> Submitting ${SUBMISSION_ZIP} to Apple Notary Service..."
xcrun notarytool submit "$SUBMISSION_ZIP" \
  "${NOTARY_ARGS[@]}" \
  --wait

echo "==> Stapling notarization ticket to ${APP_DIR}..."
xcrun stapler staple "$APP_DIR"
xcrun stapler validate "$APP_DIR"
syspolicy_check distribution "$APP_DIR"

echo "==> Building distribution DMG..."
uv run --script scripts/archive-macos.py distribution

DMG_PATH="target/signing/${VERSION}/Linetap.dmg"
echo "==> Signing ${DMG_PATH}..."
codesign \
  --force \
  --timestamp \
  ${CODESIGN_ARGS[@]+"${CODESIGN_ARGS[@]}"} \
  --sign "$DEVELOPER_ID" \
  "$DMG_PATH"
codesign --verify --strict "$DMG_PATH"

echo "==> Submitting ${DMG_PATH} to Apple Notary Service..."
xcrun notarytool submit "$DMG_PATH" \
  "${NOTARY_ARGS[@]}" \
  --wait

echo "==> Stapling notarization ticket to ${DMG_PATH}..."
xcrun stapler staple "$DMG_PATH"
xcrun stapler validate "$DMG_PATH"

echo "==> Verifying final DMG and writing SHA-256 checksum..."
uv run --script scripts/archive-macos.py verify

echo ""
echo "Release ready:"
echo "  DMG:    target/distribution/${VERSION}/Linetap.dmg"
echo "  SHA256: target/distribution/${VERSION}/Linetap.dmg.sha256"
