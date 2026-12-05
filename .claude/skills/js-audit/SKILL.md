---
name: js-audit
description: Audit hscli TypeScript, Hull capabilities, generated harness configuration and its regression drivers.
---

# Audit hscli

Use Hull’s ten-category [upstream checklist](https://github.com/artalis-io/hull/blob/dce227ae40d4723fde750be908410078aca461bb/.claude/skills/js-audit/SKILL.md). Follow the repository's HULL_VERSION and generated types/hull declarations for runtime behavior. Default to reporting findings. Apply remediation only when explicitly requested.

1. Record the revision and inventory tracked TS, JS and MJS files with `git ls-files`. Review the manifest and import graph. Distinguish application modules, type-only imports, generated downstream source and the Node test driver.
2. Trace the host and bearer from login through status, discovery, configuration and inference. Map each fs or HTTP operation to the corresponding manifest grant. Inspect shell launchers, credential lifetime, host and state changes, concurrent refreshes and downstream substitutions.
3. Review all ten categories: sandbox safety, input/injection, errors, runtime type checks, resources, authentication, API consistency, generated templates, QuickJS compatibility, and dead code. For parity compare the CLI to the pinned Hull declarations and gateway contract. Record whether Lua, SQL, HTML or template inheritance are in scope.
4. At each JSON boundary check real runtime narrowing, aliases, optional values and limits. Inspect stream framing, partial output, cancellation, byte limits, deadlines, flushing and disposal. Inspect each emitted language using its own quoting and expansion rules.
5. Run `make from-source` (or `make HULL="$PWD/toolchain/bin/hull"` with the pinned toolchain installed) and `sh tests/smoke.sh ./hscli`. Review existing fixtures and failure coverage. Use local synthetic checks for missing behavioral coverage. Never include a real bearer or private profile contents in evidence.
6. Report severity, file and line, evidence, impact and proposed remediation for each finding. Distinguish static findings, exercised behavior, inapplicable categories and unverified assumptions. Report what passed independently of open findings.
