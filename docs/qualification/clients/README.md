# Client onboarding, 28 December 2026

All probes used an existing internal login with one visible model,
`mistral5-nano-e32-sm121-tp1`. Its discovery response gave a 1,048,576
token context and a 32,768 token completion cap. These values belong to
this login and model. The launchers use authenticated discovery.

| Probe | Result |
| --- | --- |
| hscli models, plain and JSON | One eligible model, positive completion limit |
| Claude Code 2.1.332, bare print | OK, successful result |
| OpenAI Python SDK Chat Completions | OK with JSON and streaming |
| Codex CLI 0.180.0 direct Chat provider | Rejected by the CLI before a request |
| Codex CLI through the local adapter | Text passed and the read-only tool returned the exact file value |
| Forge 0.1.2 offline launcher | Bash and Zsh passed |

Both coding clients warned about unrecognized model metadata. The
Claude smoke used the fleet Messages endpoint. Codex used a fresh
temporary profile with streaming Responses translated locally to
Chat Completions. This exercise did not qualify interactive Codex
edits, other tool families or long conversations.

## Reproduce

Build the candidate with the pinned Hull toolchain and put the directory
containing the built hscli first on PATH. Use a disposable project and the
[profile setup](../../../README.md#claude-code-codex-and-openai-compatible-clients).
Keep the internal credential outside the project. These calls use quota.

```sh
eval "$(hscli shell-init)"
hscli models
hscli models --json
hscli claude --bare --print --no-session-persistence -- 'Reply only OK.'
printf '%s\n' sample-value-742 > example.txt
hscli codex exec --ephemeral --skip-git-repo-check --sandbox read-only --no-subagents --web-search disabled \
  'Use exec_command to run only cat example.txt and reply with just its content.'
```

For the OpenAI smoke use the README example with a 512-token ceiling
and repeat without streaming if the key permits it.

## Local checks

The pinned Hull 0.30.6 build passed 29 unit tests, the streaming
regressions, config refresh and binary smoke checks. The loopback
fixture exercises profile rotation, credential mismatch, wrong session
token, model and budget rejection, split function arguments, a second
turn with tool output, missing stream termination and profile cleanup.
An initial fake Codex request selected the old fixture ID after rotation
and received HTTP 400. Correcting that fixture ID made the test pass.

The existing local Forge binary reported 0.1.1 and the shared cached
TUI library failed the 0.30.6 signature check. A temporary home with
the release-verified TUI feature and the pinned Forge source produced
0.1.2 and passed both offline shell checks.
