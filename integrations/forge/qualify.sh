#!/bin/bash
# Called after the normal hscli build in CI and release jobs.
set -euo pipefail
cd "$(dirname "$0")/../.."
. integrations/forge/pin.sh
case "$(uname -s)-$(uname -m)" in
    Darwin-arm64)
        target=macos-arm64
        compiler=darwin-arm64
        hull_sha=e955b5a96b79a70a00baba92ec94137f4deab216120a5afd2d55ecc0e85a8d46
        forge_sha=d4c1162efa15aa241caed434d7b26c0fdcf80dcb65ba621574a031679bfc0eee ;;
    Linux-aarch64)
        target=linux-arm64
        compiler=linux-aarch64
        hull_sha=5759cf618d2108182d5862772053743a22d67aa07ee23cd51ad9b62fba5ef369
        forge_sha=251bef9b324930b2bd3f1572f016ae32d5f9b74119e16996e31e947ccce1bb14 ;;
    Linux-x86_64)
        target=linux-x86_64
        compiler=linux-x86_64
        hull_sha=af87efaebd4bf283d3d73a42474e6a74eec2dab3876d84ea29c211f8080cfe0e
        forge_sha=4202f52c224a04e0fbeed3547c146ab5f9ad272b9e83ff2efdc9dfdefe47cb77 ;;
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
download "hull/releases/download/v0.30.3/hull-$compiler" hull "$hull_sha"
chmod +x "$tmp/hull"
export PATH="$tmp:$PATH"
hull feature install tui
git init -q "$tmp/repo"
git -C "$tmp/repo" fetch --no-tags --depth=1 https://github.com/artalis-io/hull-forge.git "$pin"
test "$(git -C "$tmp/repo" rev-parse FETCH_HEAD)" = "$pin"
sh integrations/forge/build.sh "$tmp/repo"
bash tests/forge-install.sh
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
