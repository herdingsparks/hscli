# Native Nod setup and release scope

The qualified stock source is Nod 0.1.0 at commit `7539e1834292a3eed78fd952db2e0104aadc30f2`. Install Node.js 24.21.0, Corepack with pnpm 10.34.5, and PostgreSQL. From Bash or Zsh, after installing hscli 0.1.8, exporting the issued HSCLI_API_HOST and running hscli login:

```sh
git clone https://github.com/n8n-io/nod.git
cd nod
git checkout --detach 7539e1834292a3eed78fd952db2e0104aadc30f2
corepack pnpm install --frozen-lockfile
corepack pnpm exec vite build
export HSCLI_NOD_DIR="$PWD"
eval "$(hscli shell-init)"
```

Use a dedicated empty database and profile for initial setup. Supply its PostgreSQL connection string through DATABASE_URL. Set NOD_HOST=127.0.0.1, NODE_ENV=production and NOD_DATA_ROOT to your private profile directory. Provision NOD_AUTH_TOKEN and NOD_VAULT_KEY through your secret manager. For a fresh disposable profile the following generates both. Retain the same vault key for subsequent launches of a persistent profile.

```sh
umask 077
export NOD_DATA_ROOT="$(mktemp -d)" NOD_HOST=127.0.0.1 NODE_ENV=production
export NOD_AUTH_TOKEN="$(openssl rand -hex 32)" NOD_VAULT_KEY="$(openssl rand -base64 32)"
: "${DATABASE_URL:?export a PostgreSQL connection string for Nod}"
export DATABASE_URL
hs-nod
```

The launcher runs the stock server in HSCLI_NOD_DIR. Use a trusted checkout. Start with a fresh Nod profile and database to avoid saved provider selections. Each launch authenticates to the configured API host, retrieves /v1/hs/key and /v1/models, selects the first visible model and regenerates only hscli-owned files. The generated shell fragment supplies the compatible provider, model and base URL, then reads the key file inside the launch subshell. Disable shell tracing when launching. Existing application settings files are preserved.

## Capabilities

On r55, discovery supplies the physical model context when known. Key status supplies policy ceilings, streaming requirements and operational restrictions including quota, queue and concurrency. The gateway enforces those restrictions. The application must reserve space for output within the combined window. Model-visible messages, tools and template overhead consume input space.

On r56, gateway contract v7 defines `context_length` and `max_model_len` as aliases for the effective combined window. `model_context` reports physical capacity. `max_prompt_tokens` and `max_completion_tokens` give the model-specific credential ceilings. `/v1/hs/key` reports the policy output ceiling as `limits.max_tokens`. hscli bounds configuration using the tighter applicable reported figures. An absent key restriction supplies no independent limit. Missing usable context or output budget stops configuration. Model capacity alone supplies no credential output entitlement. Model feature discovery beyond these fields awaits a gateway contract. [Gateway v7 contract](https://github.com/herdingsparks/herding-sparks/blob/203cea9687ee92494ad7bc40943870c18c657042/docs/third-party-contract.md)

| Application | Configuration behavior |
|---|---|
| Pi | Uses a conservative contextWindow bounded by the prompt ceiling and combined window, and a maxTokens bounded by that window and reported output. Retains the existing Sparks streaming and chat-template provider settings. |
| OpenCode | Receives separate context, input and output limits through the compatible provider. |
| Aider | Receives an explicit output reservation. Its configured input bound also accounts for the space left by that reservation. |
| Nod | Receives provider, URL and model ID and performs its own authenticated discovery. This stock version derives its ordinary output reservation from catalog context. It has no qualified override for separate credential limits. A smaller output policy can reject its first turn. |

hscli uses fresh discovery for each configuration. It shares no cached capability records between keys. Admission remains a gateway decision on the actual request. A successful admission does not measure completed inference, sustained decoding or concurrent capacity.

## Qualification evidence

The r55 stock workflow recovered from a 146,736-token prompt refused at a 131,072-token credential ceiling. Two compaction operations and the original turn's successful retry took about three minutes in that run. Timing and recovery depend on conversation content and available service capacity. The live test also covered ordinary streaming with 18 tools, tool replay, approval, continuity, cancellation and usage. Shared prefix hits did not establish per-request savings. [M1a report](m1a-live-r55.md) and [wire capture](m1a-r55-wire.jsonl)

Version 0.1.8 qualifies the tested third-party policy on the r56 Sparks deployment. Its physical model context was 262,144 tokens, effective combined window 163,840, prompt ceiling 131,072 and output ceiling 32,768. Streaming was mandatory. Each launcher reads current capabilities from the API.

On r56, Nod sent a 32,768-token reservation with all 18 initial tools enabled. Ordinary chat, continuity, natural schedule selection and tool-result replay succeeded. Cancelling an active turn closed the stream and the following turn completed. Nod also kept a schedule enabled while its approval was pending and disabled it after confirmation.

The gateway returned HTTP 400 `prompt_too_long` for a 143,841-token prompt. Nod compacted the conversation, retried with its original output reservation and delivered “Received” on the original turn. Recovery took approximately 2 minutes 12 seconds in this measurement. The next turn returned “Ready” and reported usage. [Initial r56 wire capture](m1a-r56-wire.jsonl) and [approval and recovery wire capture](m1a-r56-followup-wire.jsonl)

**Combined-only refusal testing is inapplicable to this policy.** Its individual ceilings sum to exactly 163,840. A request within both ceilings cannot independently exceed the combined window. Controlled combined-context regression evidence belongs to the separate gateway qualification. Additional policies, including live recovery where a combined-only refusal is reachable, await their own qualification.

The release covers client interoperability. Full physical context, sustained maximum-output generation, concurrent long-context capacity, resource reclamation under stress and the unreleased cache-compat build remain separate. Per-request prefix-cache savings were not measured.

Release verification used each generated launcher against the deployed API in a disposable workspace. Pi 0.73.1 returned ALDER, OpenCode 1.2.27 returned COBALT, and Aider 0.86.2 returned EMBER with 90 input and two output tokens. Aider's noninteractive run disabled its first-run release-notes prompt. These short exchanges verify configuration loading, authentication, model selection and inference.
