#!/bin/bash
# Test an explicit trusted Forge candidate tree without replacing the local release companion.
set -eu
cd "$(dirname "$0")/.."
repo=$(cd "${1:?trusted Forge repository}" && pwd)
tree=${2:?exact candidate Git tree}
[[ $tree =~ ^[0-9a-f]{40}$ ]]
test "$(git -C "$repo" cat-file -t "$tree")" = tree
s=$(mktemp -d)
trap 'rm -rf "$s"' EXIT
mkdir "$s/tests" "$s/integrations"
cp -R integrations/forge "$s/integrations/"
cp tests/forge{,-session}.sh "$s/tests/"
cp hscli README.md "$s/"
cp -R lib "$s/"
if [ -x ./node_modules/.bin/tsc ]; then ln -s "$PWD/node_modules" "$s/node_modules"; fi
cd "$s"
printf 'pin=%s\nversion=0.1.1-rc.1\n' "$tree" > integrations/forge/pin.sh
sh integrations/forge/build.sh "$repo"
bash tests/forge.sh
zsh -f tests/forge.sh
bash tests/forge-session.sh "$repo"
echo "PASS Forge candidate $tree"
