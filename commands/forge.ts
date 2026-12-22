// Shell-init owns host installation. The Hull application has no GitHub or bin-directory grant.
export const forgeShell = `hs-install-forge() (
    [ "$#" -eq 0 ] || { echo 'usage: hscli install forge' >&2; exit 2; }
    umask 077
    dir=\${HSCLI_BIN_DIR:-"$HOME/.local/bin"}
    case "$dir" in /*) ;; *) echo 'Use an absolute HSCLI_BIN_DIR' >&2; exit 2;; esac
    case "$(uname -s)-$(uname -m)" in
        Darwin-arm64) target=macos-arm64 ;;
        Linux-x86_64) target=linux-x86_64 ;;
        Linux-aarch64|Linux-arm64) target=linux-arm64 ;;
        *) echo 'Unsupported Forge platform' >&2; exit 1 ;;
    esac
    release=$(command hscli --version) || exit 1
    v=\${release#hscli }
    case "$v" in ""|*[!0-9.]*) echo 'Invalid hscli version' >&2; exit 1;; esac
    name="hscli-forge-$v-$target"
    base="https://github.com/herdingsparks/hscli/releases/download/v$v"
    dest="$dir/hscli-forge"
    if [ -L "$dest" ] || { [ -e "$dest" ] && [ ! -f "$dest" ]; }; then
        echo 'Refusing to replace a link or non-file' >&2; exit 1
    fi
    mkdir -p "$dir" || exit 1
    stage=$(mktemp -d "$dir/.hscli-forge.XXXXXX") || exit 1
    trap 'rm -rf "$stage"' EXIT
    trap 'exit 1' HUP INT TERM
    for asset in SHA256SUMS "$name.tar.gz"; do
        curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 "$base/$asset" -o "$stage/$asset" || exit 1
    done
    want=$(awk -v f="$name.tar.gz" '$2 == f { print $1 }' "$stage/SHA256SUMS") || exit 1
    if command -v sha256sum >/dev/null 2>&1; then
        sum=$(sha256sum < "$stage/$name.tar.gz") || exit 1
    else
        sum=$(shasum -a 256 < "$stage/$name.tar.gz") || exit 1
    fi
    if [ -z "$want" ] || [ "$want" != "\${sum%% *}" ]; then
        echo 'Forge archive failed checksum verification' >&2; exit 1
    fi
    tar -xOzf "$stage/$name.tar.gz" "$name/hscli-forge" > "$stage/hscli-forge" || exit 1
    chmod 755 "$stage/hscli-forge" || exit 1
    label=$(HULL_STATE_DIR="$stage" "$stage/hscli-forge" --version) || exit 1
    case "$label" in 'Hull Forge '*) ;; *) echo 'Unexpected companion' >&2; exit 1;; esac
    mv -f "$stage/hscli-forge" "$dest" || exit 1
    echo "$label installed at $dest"
    case ":$PATH:" in *":$dir:"*) ;; *) echo "Add $dir to PATH before launching Forge." ;; esac
)
hs-forge() (
    command -v hscli-forge >/dev/null 2>&1 || { echo 'Run hscli install forge first.' >&2; exit 127; }
    if [ "$#" -eq 0 ] && [ -t 0 ] && [ -t 1 ] && [ "\${TERM-}" != dumb ]; then
        export HSCLI_FORGE_INTERACTIVE=1
    else
        unset HSCLI_FORGE_INTERACTIVE
    fi
    command hscli-forge "$@"
)
hscli() {
    if [ "\${1-}" = forge ]; then shift; hs-forge "$@"
    elif [ "\${1-}" = install ] && [ "\${2-}" = forge ]; then shift 2; hs-install-forge "$@"
    else command hscli "$@"; fi
}`;
