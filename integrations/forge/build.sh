#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
repo=${1:?Pass the path to a trusted local hull-forge Git repository}
. integrations/forge/pin.sh
hull --version | grep -Fx 'hull 0.30.3'
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
git -C "$repo" archive "$pin" > "$stage/forge.tar"
mkdir "$stage/source" "$stage/out"
tar -xf "$stage/forge.tar" -C "$stage/source"
(cd "$stage/source" && HULL_STATE_DIR="$stage/out" hull stage-forge.ts -d :memory: -- --arch="$(uname -m)")
src=$stage/out/src
mkdir "$src/hs"
cp lib/api.ts lib/wire.ts lib/types.ts "$src/hs/"
cp integrations/forge/startup.ts.in "$src/startup.ts"
cp integrations/forge/app.ts.in "$src/app.ts"
if [ -x ./node_modules/.bin/tsc ]; then
    cp "$stage/source/tsconfig.json" "$src/"
    hull types "$src" -o "$src/types" >/dev/null
    ./node_modules/.bin/tsc -p "$src"
fi
hull build "$src" -o "$stage/hscli-forge"
HULL_STATE_DIR="$stage/out" "$stage/hscli-forge" --version | grep -Fx "Hull Forge $version"
install -m 755 "$stage/hscli-forge" ./hscli-forge
