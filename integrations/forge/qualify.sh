#!/bin/bash
# Called after the normal hscli build in CI and release jobs.
set -euo pipefail
cd "$(dirname "$0")/../.."
. integrations/forge/pin.sh
case "$(uname -s)-$(uname -m)" in
    Darwin-arm64)
        target=macos-arm64
        compiler=darwin-arm64
        hull_sha=a328507404bdc978db539fa270a0f09587460daf7869f1339abd8baf060773b2
        forge_sha=5ae71849857083241740bea3a7bc30e5dc5aada65a0284fd855d14e1620fb751 ;;
    Linux-aarch64)
        target=linux-arm64
        compiler=linux-aarch64
        hull_sha=f17c17ce0caa322d374a55aac1f54e87a39cdf9573600449c55efd4809dd0510
        forge_sha=718d531fccd60ea4df1e260d35a1fd79d1ea9ca58350e6536f255df97bd622cc ;;
    Linux-x86_64)
        target=linux-x86_64
        compiler=linux-x86_64
        hull_sha=49c1c56296e7394df96a4b9ce86d9107941be26ed491061b0dc400d4cc2fa30b
        forge_sha=7742fcab80eeea111904833c12030d8bd87dfae3c2ca5bcf0ec5d5d013cecd5c ;;
    *) echo "Unsupported native target" >&2; exit 1 ;;
esac
test "$target" = "${1:-$target}"
test -x ./hscli
test -x node_modules/.bin/tsc
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
download() {
    curl -fsSL --retry 5 --retry-all-errors "https://github.com/artalis-io/$1" -o "$tmp/$2"
    echo "$3  $tmp/$2" | shasum -a 256 -c -
}
download "hull/releases/download/v0.30.6/hull-$compiler" hull "$hull_sha"
chmod +x "$tmp/hull"
export PATH="$tmp:$PATH"
hull feature install tui
git init -q "$tmp/repo"
git -C "$tmp/repo" fetch --no-tags --depth=1 https://github.com/artalis-io/hull-forge.git "$pin"
test "$(git -C "$tmp/repo" rev-parse FETCH_HEAD)" = "$pin"
sh integrations/forge/build.sh "$tmp/repo"
bash tests/forge.sh
zsh -f tests/forge.sh
bash tests/forge-session.sh "$tmp/repo"

# Take only the attribution files from the verified matching Forge release.
base=forge-$version-$target
download "hull-forge/releases/download/v$version/$base.tar.gz" upstream.tar.gz "$forge_sha"
tar -xzf "$tmp/upstream.tar.gz" -C "$tmp" "$base/notices" "$base/LICENSING.md" "$base/docs/upstream-psi-inventory.md"
cli=$(sed -n 's/^const VERSION = "\([0-9.]*\)";$/\1/p' app.ts)
test -n "$cli"
name=hscli-forge-$cli-$target
dir=$tmp/$name
mkdir "$dir"
cp hscli-forge LICENSE integrations/forge/README.md "$dir/"
cp -R "$tmp/$base/notices" "$dir/"
cp "$tmp/$base/LICENSING.md" "$dir/notices/Forge-LICENSING.md"
cp "$tmp/$base/docs/upstream-psi-inventory.md" "$dir/notices/"
grep -F "/tree/$pin" "$dir/notices/SOURCES.txt"
echo "Companion sources and build scripts https://github.com/herdingsparks/hscli/tree/$(git rev-parse HEAD)/integrations/forge" >> "$dir/notices/SOURCES.txt"
COPYFILE_DISABLE=1 tar -czf "$tmp/$name.tar.gz" -C "$tmp" "$name"
mkdir "$tmp/check" "$tmp/profile"
tar -xzf "$tmp/$name.tar.gz" -C "$tmp/check"
cmp hscli-forge "$tmp/check/$name/hscli-forge"
(
    export HULL_STATE_DIR="$tmp/profile" PATH="$tmp/check/$name:$PWD:$PATH"
    unset HSCLI_API_HOST
    cd "$tmp/check/$name"
    eval "$(hscli shell-init)"
    hscli forge --version | grep -Fx "Hull Forge $version"
    hscli forge --list --include README.md | grep -F '"paths":["README.md"]'
)
mv "$tmp/$name.tar.gz" .
shasum -a 256 "$name.tar.gz"
