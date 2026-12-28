#!/bin/sh
# Builds the TV app and the setup programs. Needs Node.js 20+ and Go 1.24+.
# ./build.sh          everything into release/
# ./build.sh app      only the TV app, both versions, into app/dist
set -e
cd "$(dirname "$0")"
VERSION=$(sed -n 's/.*ns\/widgets" version="\([0-9.]*\)".*/\1/p' app/static/config.xml)
REPO=${REPO:-$(git config --get remote.origin.url 2>/dev/null | sed -n 's#.*github.com[:/]\(.*\)#\1#p' | sed 's/\.git$//')}
(cd app && { [ -d node_modules ] || npm ci; } && node build.mjs)
[ "$1" = app ] && exit 0

rm -rf installer/bundle release
mkdir -p installer/bundle/bridge release
cp -r app/dist/new installer/bundle/app-new
cp -r app/dist/old installer/bundle/app-old
rm -f installer/bundle/app-*/config.js
cp app/news-sources.json installer/bundle/
cp bridge/server.cjs bridge/package.json installer/bundle/bridge/
node tools/options.mjs > installer/bundle/options.json
for kind in new old; do (cd installer/bundle/app-$kind && zip -qrX9 ../../../release/app-$kind.zip .); done

cd installer
go vet ./...
one() {
  CGO_ENABLED=0 GOOS=$1 GOARCH=$2 go build -trimpath -ldflags "-s -w $4 -X main.Version=$VERSION -X main.Repo=$REPO" -o "../release/$3" .
}
one windows amd64 CleanHomeSetup-Windows.exe "-H windowsgui"
one darwin arm64 CleanHomeSetup-macOS-AppleSilicon
one darwin amd64 CleanHomeSetup-macOS-Intel
one linux amd64 CleanHomeSetup-Linux-x64
one linux arm64 CleanHomeSetup-Linux-arm64
cd .. && node tools/exe-icon.mjs release/CleanHomeSetup-Windows.exe "$VERSION"
(cd release && sha256sum app-*.zip Clean* > SHA256SUMS.txt && ls -l)
