#!/bin/bash
# Exercise the generated shell code with disposable downloads and no account.
set -eu
cd "$(dirname "$0")/.."
s=$(mktemp -d)
trap 'rm -rf "$s"' EXIT
export PATH="$s/mock:$PWD:$PATH" HSCLI_BIN_DIR="$s/bin test" HULL_STATE_DIR="$s/profile"
mkdir "$s/mock" "$HULL_STATE_DIR"
export FIXTURES=$s
version=$(./hscli --version | awk '{print $2}')
case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) target=macos-arm64 ;;
    Linux-aarch64) target=linux-arm64 ;;
    Linux-x86_64) target=linux-x86_64 ;;
    *) exit 1 ;;
esac
pkg="hscli-forge-$version-$target"
mkdir "$s/$pkg"
cp ./hscli-forge "$s/$pkg/"
(cd "$s" && tar -czf "$pkg.tar.gz" "$pkg" && shasum -a 256 "$pkg.tar.gz" > SHA256SUMS)
cat > "$s/mock/curl" <<'MOCK'
#!/bin/sh
set -eu
while [ "$#" -gt 0 ]; do
    case "$1" in
      https://github.com/herdingsparks/hscli/releases/download/v*) url=$1 ;;
      -o) shift; out=$1 ;;
    esac
    shift
done
src="$FIXTURES/${url##*/}"
case "$MODE" in
    interrupted) exit 22 ;;
    corrupt) if [ "$out" = "${out%SHA256SUMS}" ]; then echo bad > "$out"; else cp "$src" "$out"; fi ;;
    missing) if [ "$out" = "${out%SHA256SUMS}" ]; then cp "$src" "$out"; else : > "$out"; fi ;;
    *) cp "$src" "$out" ;;
esac
MOCK
chmod +x "$s/mock/curl"
for shell in bash zsh; do
    "$shell" -f -c '
        set -eu
        eval "$(command hscli shell-init)"
        export MODE=good
        hscli install forge
        dest="$HSCLI_BIN_DIR/hscli-forge"
        cmp "$dest" ./hscli-forge
        for MODE in interrupted corrupt missing; do
            if hscli install forge; then exit 1; fi
            cmp "$dest" ./hscli-forge
        done
        MODE=good
        if hscli install forge extra; then exit 1; fi
        echo old > "$dest"
        hscli install forge
        cmp "$dest" ./hscli-forge
        mv "$dest" "$dest.saved"
        ln -s "$dest.saved" "$dest"
        if hscli install forge; then exit 1; fi
        cmp "$dest.saved" ./hscli-forge
        unlink "$dest"
    '
done
echo 'PASS offline install, upgrade, failure preservation and link refusal'
