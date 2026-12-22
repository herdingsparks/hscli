# Local Hull Forge integration

This optional companion embeds the Forge v0.1.1 entry modules. The regular hscli executable keeps its original filesystem grants. No published hscli build contains this integration.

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

The companion is for local evaluation. Preserve Forge, Hull and third-party licenses and corresponding sources if distributing a combined build.

To check the 0.1.1-rc.1 activity display in a disposable companion, run `bash tests/forge-candidate.sh /absolute/path/to/trusted/forge-repo FULL_GIT_TREE_ID` after building hscli. The test requires the exact trusted source tree object, including the candidate version. It builds in a temporary directory, checks both shells, simulates model discovery and streamed usage, resumes a session and compacts history in a pseudo-terminal. The regular companion stays pinned to 0.1.1.
