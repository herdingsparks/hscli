# Hull Forge companion

This optional companion embeds the Forge v0.1.1 entry modules. The regular hscli executable keeps its original filesystem grants. The default hscli installer only installs hscli. The optional companion archive is versioned by the matching **hscli** release. Its `--version` reports the embedded **Forge** version.

## Install from a release

Use a [release](https://github.com/herdingsparks/hscli/releases) that includes both tools. Download the matching `hscli-forge-VERSION-PLATFORM.tar.gz` and `SHA256SUMS` from that release. With the matching hscli already installed, run the following in the download directory. Replace VERSION with the numeric hscli version and choose `macos-arm64`, `linux-arm64` or `linux-x86_64`.

```sh
package=hscli-forge-VERSION-macos-arm64
awk -v name="$package.tar.gz" '$2 == name' SHA256SUMS | shasum -a 256 -c - &&
  tar -xzf "$package.tar.gz" &&
  mkdir -p "$HOME/.local/bin" &&
  install -m 755 "$package/hscli-forge" "$HOME/.local/bin/hscli-forge"
export PATH="$HOME/.local/bin:$PATH"
eval "$(hscli shell-init)"
hscli forge --version
```

On Linux you can use `sha256sum -c -` in place of `shasum -a 256 -c -`. Reload shell-init in each existing shell after upgrading. The macOS companion is locally signed without Apple notarization.

## Build from source

Build hscli in the worktree root with its pinned toolchain. The companion separately uses Hull 0.30.3 with the TUI feature. Pass a trusted local Forge Git repository containing the pinned release commit. The build reads the Git object and ignores checkout changes.

```sh
make from-source
sh integrations/forge/build.sh ~/artalis.io/src/hull-forge
bash tests/forge.sh
bash tests/forge-session.sh ~/artalis.io/src/hull-forge
export PATH="$PWD:$PATH"
eval "$(hscli shell-init)"
```

In Bash or Zsh the shell function forwards ordinary commands to the real hscli and dispatches `hscli forge` to `hscli-forge`. The shortcut `hs-forge` and direct companion work too. Use trusted absolute directories on PATH. The test uses Expect and a disposable synthetic login.

From a trusted project, use your existing HSCLI_API_HOST and hscli login. Keep the profile outside the selected repository. Inspect the selection first. Directory selection ignores Git ignore rules.

```sh
hscli forge --list --include lib
hscli forge --include lib
hscli forge --model MODEL_ID --include lib "Explain this project"
hscli forge --model MODEL_ID --include lib --resume
```

Without a model override, hscli queries key status and models and chooses the first entry without a route. Existing sessions require an explicit model to avoid relying on catalog order. Offline review and export require an explicit model and configured host. The companion only supports the Herding Sparks provider. It does not expose the standalone stdio protocol or compatible-provider probe.

The companion reads the login once through Hull state and supplies it to Forge in memory. It leaves stdin attached to the terminal. It never writes a provider config or sets a key environment variable. Forge retains its disclosure and overlay checks. Its plaintext sessions use forge.db under the hscli profile, separate from ordinary standalone Forge sessions. Protect the entire profile. The companion has project read authority and access to the login, so run it only with trusted projects. General verification remains external.

Preserve Forge, Hull and third-party licenses and corresponding sources if distributing a combined build.

## Qualification

After building hscli, run `bash integrations/forge/qualify.sh` on a supported native host with Expect, jq, Zsh, Git and the build tools installed. This downloads pinned build inputs, installs the Hull TUI feature, runs offline tests, and checks the extracted archive. No provider account is required. CI runs this same script on all three platforms. The release workflow checks for a pair of archives per platform before publishing.

To check the 0.1.1-rc.1 activity display in a disposable companion, run `bash tests/forge-candidate.sh /absolute/path/to/trusted/forge-repo FULL_GIT_TREE_ID` after building hscli. The test requires the exact trusted source tree object, including the candidate version. It builds in a temporary directory, checks both shells, simulates model discovery and streamed usage, resumes a session and compacts history in a pseudo-terminal. The regular companion stays pinned to 0.1.1.
