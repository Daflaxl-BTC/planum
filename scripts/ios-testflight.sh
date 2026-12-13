#!/usr/bin/env bash
set -euo pipefail

# Archiviert die iOS-App und lädt sie nach TestFlight hoch.
# Voraussetzungen: Xcode mit eingeloggtem Apple-Account (fürs Distribution-Signing),
# ASC-API-Key unter ~/.appstoreconnect/private_keys/AuthKey_$ASC_KEY_ID.p8

ASC_KEY_ID="${ASC_KEY_ID:-RBYN3WZRNP}"
ASC_ISSUER_ID="${ASC_ISSUER_ID:-9bbf174e-88c2-477d-a2ff-351cf4fb981c}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$REPO_ROOT/app"
IOS_DIR="$APP_DIR/ios/App"
ARCHIVE="$IOS_DIR/build/Planum.xcarchive"
EXPORT_DIR="$IOS_DIR/build/export"

cd "$APP_DIR"
# build:ios setzt Vite-base auf '/', der Web-Deploy liegt dagegen unter '/app/'.
# Mit dem falschen Base laedt die WebView keine Assets -> White Screen.
npm run build:ios
npx cap sync ios

# Capacitor-CLI leitet den SPM-Paketnamen aus dem npm-Scope ab (ExxiliCapacitorNfc),
# das Plugin selbst heisst intern CapacitorNfc -> SPM-Resolve schlaegt fehl.
NFC_PKG="$APP_DIR/node_modules/@exxili/capacitor-nfc/Package.swift"
/usr/bin/sed -i '' 's/"CapacitorNfc"/"ExxiliCapacitorNfc"/g' "$NFC_PKG"

cd "$IOS_DIR"
rm -rf "$ARCHIVE" "$EXPORT_DIR"

xcodebuild archive \
  -project App.xcodeproj \
  -scheme App \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$ARCHIVE" \
  -allowProvisioningUpdates

# capacitor-swift-pm bettet Capacitor.framework in Cordova.framework ein.
# App Store lehnt verschachtelte Bundles ab (Fehler 90205/90206/90685).
rm -rf "$ARCHIVE/Products/Applications/App.app/Frameworks/Cordova.framework/Frameworks"

xcodebuild -exportArchive \
  -archivePath "$ARCHIVE" \
  -exportPath "$EXPORT_DIR" \
  -exportOptionsPlist ExportOptions.plist \
  -allowProvisioningUpdates

xcrun altool --upload-app -f "$EXPORT_DIR/App.ipa" -t ios \
  --apiKey "$ASC_KEY_ID" --apiIssuer "$ASC_ISSUER_ID"
