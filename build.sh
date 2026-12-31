#!/bin/sh
# Builds the TV app and the setup programs. Needs Node.js 20+ and Go 1.26+.
# ./build.sh          desktop builds for this host into release/
# ./build.sh app      only the TV app, both versions, into app/dist
set -e
cd "$(dirname "$0")"
# VERSION is the TV app's version (from the app). SETUP_VERSION is this setup program's own version,
# which rises on its own. The setup carries the app version so it can update the app on the TV.
VERSION=$(sed -n 's/.*ns\/widgets" version="\([0-9.]*\)".*/\1/p' app/static/config.xml)
SETUP_VERSION=$(tr -d ' \t\r\n' < installer/setup.version)
REPO=${REPO:-$(git config --get remote.origin.url 2>/dev/null | sed -n 's#.*github.com[:/]\(.*\)#\1#p' | sed 's/\.git$//')}
(cd app && { [ -d node_modules ] || npm ci; } && node build.mjs)
[ "$1" = app ] && exit 0

rm -rf installer/bundle release
mkdir -p installer/bundle/bridge release
cp phone/index.html installer/ui/phone.html
cp -r app/dist/new installer/bundle/app-new
cp -r app/dist/old installer/bundle/app-old
rm -f installer/bundle/app-*/config.js
cp app/news-sources.json installer/bundle/
cp bridge/server.cjs bridge/package.json installer/bundle/bridge/
node tools/options.mjs > installer/bundle/options.json
for kind in new old; do (cd installer/bundle/app-$kind && zip -qrX9 ../../../release/app-$kind.zip .); done

cd installer
tags=desktop,production
if [ "$(go env GOOS)" = darwin ]; then
  export MACOSX_DEPLOYMENT_TARGET=11.0
  export CGO_LDFLAGS="-framework UniformTypeIdentifiers ${CGO_LDFLAGS:-}"
fi
if [ "$(go env GOOS)" = linux ]; then tags="$tags,webkit2_41"; fi
go vet -tags "$tags" ./...
go test -tags "$tags" ./...
build() {
  CGO_ENABLED=$1 GOOS=$2 GOARCH=$3 go build -tags "$tags" -trimpath -ldflags "-s -w $5 -X main.Version=$SETUP_VERSION -X main.AppVersion=$VERSION -X main.Repo=$REPO" -o "../release/$4" .
}
case "$(go env GOOS)" in
  darwin)
    for arch in arm64 amd64; do
      label=AppleSilicon; [ "$arch" = amd64 ] && label=Intel
      bundle="Clean Home.app"
      mkdir -p "../release/$bundle/Contents/MacOS"
      build 1 darwin "$arch" "$bundle/Contents/MacOS/CleanHome" ""
      (
        cd ../release
        cat > "$bundle/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Clean Home</string>
<key>CFBundleExecutable</key><string>CleanHome</string>
<key>CFBundleIdentifier</key><string>io.github.obassn.cleanhome</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>$SETUP_VERSION</string>
<key>CFBundleShortVersionString</key><string>$SETUP_VERSION</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
EOF
        codesign --force --sign - "$bundle"
        ditto -c -k --keepParent "$bundle" "CleanHomeSetup-macOS-$label.zip"
        # Validate what users will extract, including the executable bit and ad-hoc signature.
        check=$(mktemp -d)
        ditto -x -k "CleanHomeSetup-macOS-$label.zip" "$check"
        binary="$check/$bundle/Contents/MacOS/CleanHome"
        test -x "$binary"
        cpu=arm64
        if [ "$arch" = amd64 ]; then cpu=x86_64; fi
        test "$(lipo -archs "$binary")" = "$cpu"
        plutil -lint "$check/$bundle/Contents/Info.plist"
        codesign --verify --strict --verbose=2 "$check/$bundle"
      )
    done
    ;;
  linux)
    case "$(go env GOARCH)" in
      amd64)
        build 1 linux amd64 CleanHomeSetup-Linux-x64 ""
        build 0 windows amd64 CleanHomeSetup-Windows.exe "-H windowsgui"
        (cd .. && node tools/exe-icon.mjs release/CleanHomeSetup-Windows.exe "$SETUP_VERSION")
        ;;
      arm64) build 1 linux arm64 CleanHomeSetup-Linux-arm64 "";;
    esac
    ;;
  windows)
    build 0 windows amd64 CleanHomeSetup-Windows.exe "-H windowsgui"
    (cd .. && node tools/exe-icon.mjs release/CleanHomeSetup-Windows.exe "$SETUP_VERSION")
    ;;
esac
