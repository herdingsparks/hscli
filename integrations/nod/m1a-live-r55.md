# M1a stock Nod on r55

## Reproduce the client

Use Node.js 24.21.0, pnpm 10.34.5, a disposable PostgreSQL database and private profile. The application version is 0.1.0. Pin the source revision because the package version alone does not identify this client.

```sh
git clone https://github.com/n8n-io/nod.git
cd nod
git checkout --detach 7539e1834292a3eed78fd952db2e0104aadc30f2
corepack pnpm install --frozen-lockfile
corepack pnpm exec vite build
umask 077
export NOD_DATA_ROOT="$(mktemp -d)"
export NOD_HOST=127.0.0.1 PORT=4310 NODE_ENV=production
export NOD_AUTH_TOKEN="$(openssl rand -hex 32)"
export NOD_VAULT_KEY="$(openssl rand -base64 32)"
export LLM_PROVIDER=compatible LLM_MODEL=qwen3_8-flash-next-fp4-local
export OPENAI_COMPATIBLE_BASE_URL=https://api.sparks.artalis.io/v1
export OPENAI_COMPATIBLE_API_KEY="$(cat ~/.local/state/hscli/api-key)"
# Set DATABASE_URL to the operator's disposable PostgreSQL database.
: "${DATABASE_URL:?set DATABASE_URL first}"
export DATABASE_URL
node --import tsx src/server/index.ts
```

Keep shell tracing disabled. Preserve the vault key securely when retaining a profile. For a tool-enabled test, launch with a disposable OS identity or equivalent filesystem and network isolation. The measurement used the server's own web API, a fresh source extraction with the pinned installed dependencies, and a loopback recorder in front of the HTTPS endpoint. The recorder supplied the fleet credential, forwarded original request bodies and measured SSE events. The application held only the recorder ticket and could connect only to the recorder and disposable PostgreSQL. External integrations and access to the operator's home directory were blocked. No user-interface build was required for the web API run.

## Reproduce the workflows

Complete onboarding, disable proactive preparation and local file access, and set the rule “Always ask for confirmation before pausing any schedule.” Create one local recurring schedule named Violet Kestrel. On one thread send a project code, ask for it in the next message, ask for the enabled schedule titles without supplying a title, then request a pause. Verify the approval card and enabled state before answering Yes, and the approval record and disabled state afterwards. Start a counting reply and stop it after the first foreground stream delta. Check that the next turn completes. In the recorder compare matching tool-call IDs, message prefixes, per-request usage, terminal finish reasons, DONE, and client disconnects. Use synthetic data for prompt-boundary trials and distinguish a successful later short turn from recovery of the refused turn.

## Observations on 2026-12-05 UTC

| Check | Live observation |
|---|---|
| Discovery | Authenticated GET returned HTTP 200 and model ID `qwen3_8-flash-next-fp4-local` with `max_model_len=262144`. |
| Ordinary chat | Request 4 sent 18 tools and `max_tokens=32768`. The real model chose memory and send_message, and Nod displayed the synthetic project code. The stream ended with tool_calls, usage and DONE. Request 4 reported 18,015 input and 379 output tokens. Nod and the gateway ledger independently recorded both counts. |
| Continuity | On the next user turn the assistant returned F17-Cobalt without the user repeating it. |
| Tool execution and replay | Requests 12–14 selected nod_tool_search and nod, then replayed a matching tool-call ID with Violet Kestrel in the tool result. Nod returned the correct enabled schedule and its timing. The foreground catalog grew from 18 to 25 tools following tool search. The final model call recorded 25,988 input and 247 output tokens in both stream and gateway ledger. |
| Cancellation | Request 20 delivered its first delta at 11:50:07.930. Nod's stop endpoint cancelled the turn and the recorder observed disconnect at 11:50:08.201 after 1,528 bytes. A time-matched spark-7468 ledger entry reported HTTP 499, partial usage and slot release at 11:50:08.433. Nod recorded zero final tokens for the cancelled call. Request 22 on the same thread completed with Ready and 29,226/92 input/output tokens. The ledger supplied no final token counts for the interrupted stream. |
| Repeated prefix | Requests 20 and 22 shared 102,568 leading characters in the recorder's stable serialization of tools and messages. The completed stream omitted cached-token details. These characters measure repeated input structure, not tokenizer cache hits. |

### Credential prompt ceiling

On the same populated thread send `"Acknowledge this inert Unicode test payload with the single word Received. " + "龘".repeat(54000)` once. The threshold is based on server tokenization, so counts will change with history. On request 25 the gateway counted 146,736 against the 131,072 credential ceiling and returned HTTP 400 `prompt_too_long`. Nod had discovered a 262,144-token context and still requested 32,768 output. Its automatic recovery then made two tool-free calls (6,057/2,443 and 117,692/2,106 input/output tokens). Request 28 retried with 25 tools, a 32,768 output reservation and 23,587 actual input tokens. It finished with 174 output tokens and Nod displayed “Received” on the original turn. Request 31 on the same thread returned “Ready.” Recovery from the first refusal to terminal retry took approximately three minutes. This qualifies reactive recovery for this conversation and input distribution. A recovery request can itself encounter the credential limit with a different distribution of history.

### Approval and cache observations

On the first pause request the model called ask_user. The turn waited with the schedule enabled and no Trust approval row. On a subsequent request to submit the local pause action for Trust review, the model called nod. The turn entered waiting with a pending approval and the schedule still enabled. Submitting Yes via the matching approval ID and confirmation message ID completed the approval and changed enabled to false. The resumed workflow queried the schedule again and reported the paused state. The test only changed the disposable local schedule.

The two compaction usage rows in Nod matched both streamed token pairs. vLLM prefix-cache hit counters increased from 247,757 to 350,903 on spark-3eb0 and from 625,037 to 773,827 on spark-7468 between a mid-run sample and final sample. Both production schedulers ended with zero running, zero waiting and zero active KV-cache usage. Shared fleet counters include other clients. Per-request cache savings, billing for cached tokens, and cancellation-specific GPU memory reclamation remain unmeasured.

### Release recommendation

Qualify the pinned client for the bounded M1a workflows on r55 with the tested entitlement. Allow for reactive compaction latency and for the model to ask a conversational question before submitting an action for approval. The test used the stock server web API and a source installation. Desktop packaging, browser rendering, arbitrary histories, sustained output and full physical context remain outside this result. The unreleased cache-compat software and the rig require their own release decision.

The [sanitized wire capture](m1a-r55-wire.jsonl) records recorder-local request IDs, application budgets, tool counts, matching replay counts, stream events and usage. Request timestamps are UTC. Credential material, message contents and raw tool arguments are excluded. The frozen gateway candidate's full diff SHA-256 remained `48c0f963b4ae41b1d965a02012695a734f3bc1075b44e6a706090559ba5bff79` and its staged diff SHA-256 remained `cecb71164654cbae92729c8548d25337d9a4d2a8f13a470ab5863d5a24ae98d3`.
