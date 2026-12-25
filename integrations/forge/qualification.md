# Companion and activity display qualification

Local macOS ARM64 run on 2026-12-21. The unpublished hscli worktree starts at 45d134e0a6876f02683e3bb8829f56d5ffd0dbb6. Run `shasum -a 256 -c integrations/forge/qualification-rc.sha256` from the original candidate checkout to check those historical changes. For the later release-pin hashes use hscli commit 367c8b5.

The original stable companion used Forge 93065b07db92eb3c36914e9677f7546ed394ca93. The disposable candidate used that base plus the reviewed activity increment and the string 0.1.1-rc.1 in lib/standalone/options.ts and .github/workflows/ci.yml. All 372 files in the exported candidate tree matched the expected contents. The temporary Git tree was dca7fff5deadcf843e99c0e5dbec4ea3f2da9fc5. No release tag points at this object.

## Results

- Forge on Hull 0.30.3 passed strict type checking, 141 core tests, 66 staged tests, the 140-module architecture check, offline mediation controls and terminal qualification. The standalone activity fixture showed estimated and settled context, one tool invocation, missing usage, successful compaction and a 42-column redraw.
- The hscli suite passed 28 native tests, streaming and profile refresh checks, and smoke tests. Both stable and candidate builds passed Bash and Zsh launch checks, synthetic model selection, refusal of routed-only discovery and headless session resumption.
- The candidate resumed through the Bash launcher in a pseudo-terminal. It reported 120 of 32,768 context tokens and 0 of 64 project tool calls. Reported totals included the provider probe and reached 220 input and 20 output tokens. Manual compaction advanced the counter from zero to one.
- Independent source re-review cleared the pin coverage, activity sample retention, model selection and help findings. The implementing agent ran the tests and compared the source tree. The reviewer did not reproduce those runs.

The companion test substitutes discovery and transport with local fixtures. It uses a disposable profile and synthetic credential. Live provider interoperability, Linux candidate builds, hosted CI and release packaging remain outside this run. See README.md for the two build paths.

## Released Forge pin on 2026-12-22

The local companion now embeds Forge v0.1.1 at e8ed0f6229fd0d01c2be13b39f5ccbe44dbe8bf7. The release build passed the Bash and Zsh launch checks, synthetic discovery and refusal controls, headless resumption and the terminal counter and compaction checks on macOS ARM64. The updated file hashes are in integrations/forge/qualification.sha256. This integration is unpublished. No live inference was used.

## Live headless smoke test on 2026-12-22

On macOS ARM64, the shell launcher used the existing hscli login at api.sparks.herdingsparks.ai. The only selected file was a synthetic fixture.ts containing `export function fixtureBadge() { return "copper-817"; }`. The operator requested only the return string. Limits were 16,384 context tokens, 1,024 output tokens, two tool calls, three rounds and 90 seconds.

- All three requests reported the requested and served ID qwen38-flash-fp4l-sm121-tp1. Reported usage was 2,279 input and 238 output tokens in 8,265 ms.
- The read tool completed once. No tool errors, pending edits or applied changes were recorded. The source remained unchanged. Offline history was accessible with the host unset.
- The raw answer was `"\n\ncopper-817"`. The value was correct after trimming whitespace. The strict byte comparison failed. Forge recorded the engineering outcome as unverified.

This single turn exercises live authentication, inference, tool dispatch and persistence. It leaves live interactive steering and broader coding effectiveness unqualified.

## Live interactive observations on 2026-12-22

Two synthetic terminal runs against the same explicit deployment displayed the expected return value and the tool counter. The second showed 2,267 input and 272 output tokens. Offline history preserved the answer without pending changes. Reopening and quitting succeeded. Both live screen assertions timed out waiting for Ready in a particular order. A simulated replay observed Ready before the answer. Live return-to-idle timing remains unqualified.

## Forge v0.1.2 pin on 2026-12-25

The companion now embeds Forge v0.1.2 at 1e623795a00ec7fd5ce6cf13bda40ae2fb8974eb, which is Forge v0.1.1 rebuilt with Hull 0.30.6. It builds with Hull 0.30.6. On macOS ARM64, `integrations/forge/qualify.sh` passed:

- Bash and Zsh launch checks
- synthetic discovery and refusal controls
- headless resumption
- the terminal counter and compaction checks
- the upstream archive checksum
- the packaged launcher

No live inference was used. `integrations/forge/qualification.sha256` now lists the files at this pin. For the v0.1.1 pin hashes, use hscli commit 7d8b6de.
