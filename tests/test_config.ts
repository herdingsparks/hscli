// hull test: hscli's harness files are derived from the API's answer, never
// fixed, and never hold the key; the API's host only ever comes from
// HSCLI_API_HOST. Runs with `hull check --types` (make check); the built
// binary is covered by tests/smoke.sh.
import { generate } from "../commands/config.ts";
import * as api from "../lib/api.ts";
import type { Description, Limits } from "../lib/types.ts";

const KEYFILE = "/home/u/.local/state/hscli/api-key";
const FINGERPRINT = "a".repeat(64);
const BASE = "https://api.example.test/v1";
const doc = (limits: Limits): Description => ({
    key: { key_id: "0123456789ab", principal: "p", policy: "third-party", expires: null, limits, usage: {} },
    models: [{ id: "qwen3_8-flash-next-fp4-local", max_model_len: 262144 }],
});
const STD = doc({ max_prompt_tokens: 65536, max_tokens: 16384 });
const LEGAL = doc({ max_prompt_tokens: 131072, max_tokens: 16384 });

test("pi: conservative context and credential output budget", () => {
    const std = generate("pi", STD, BASE, KEYFILE, FINGERPRINT)["pi-herding-sparks.js"];
    const legal = generate("pi", LEGAL, BASE, KEYFILE, FINGERPRINT)["pi-herding-sparks.js"];
    test.ok(std.includes('"contextWindow": 65536') && std.includes('"maxTokens": 16384'));
    test.ok(legal.includes('"contextWindow": 131072'));
    test.ok(std.includes(`baseUrl: "${BASE}"`));
    test.ok(std.includes(`readFileSync("${KEYFILE}"`));
    test.ok(std.includes('"thinkingFormat": "qwen-chat-template"') && std.includes('"maxTokensField": "max_tokens"'));
});

test("additive model discovery fields preserve existing hscli harness configuration", () => {
    const models = LEGAL.models.map(m => ({ ...m, max_prompt_tokens: 131072, max_tokens: 16384 }));
    for (const harness of ["pi", "opencode", "aider", "nod", "claude", "codex", "openai"]) {
        test.eq(JSON.stringify(generate(harness, { ...LEGAL, models }, BASE, KEYFILE, FINGERPRINT)),
                JSON.stringify(generate(harness, LEGAL, BASE, KEYFILE, FINGERPRINT)));
    }
});

test("no limit in the policy: the model's own context", () => {
    const f = generate("pi", doc({max_tokens: 1234}), BASE, KEYFILE, FINGERPRINT)["pi-herding-sparks.js"];
    test.ok(f.includes('"contextWindow": 262144') && f.includes('"maxTokens": 1234'));
    test.err(() => generate("pi", { ...doc({}), models: [{ id: "m" }] }, BASE, KEYFILE, FINGERPRINT), "no context");
});

test("opencode: a provider reading the key from its file, the model chosen", () => {
    const c = JSON.parse(generate("opencode", STD, BASE, KEYFILE, FINGERPRINT)["opencode.json"]);
    const p = c.provider["herding-sparks"];
    test.eq(p.options.baseURL, BASE);
    test.eq(p.options.apiKey, `{env:HSCLI_OPENCODE_KEY_${FINGERPRINT}}`);
    test.eq(p.models["qwen3_8-flash-next-fp4-local"].limit.context, 262144);
    test.eq(p.models["qwen3_8-flash-next-fp4-local"].limit.output, 16384);
    test.eq(c.model, "herding-sparks/qwen3_8-flash-next-fp4-local");
});

test("aider: metadata and max_tokens, which the API requires", () => {
    const f = generate("aider", LEGAL, BASE, KEYFILE, FINGERPRINT);
    const meta = JSON.parse(f["aider-models.json"])["openai/qwen3_8-flash-next-fp4-local"];
    test.eq(meta.max_input_tokens, 131072);
    test.eq(meta.max_output_tokens, 16384);
    test.ok(f["aider-settings.yml"].includes('- name: "openai/qwen3_8-flash-next-fp4-local"\n  extra_params:\n    max_tokens: 16384\n'));
});

test("no generated file holds a key", () => {
    for (const h of ["pi", "opencode", "aider", "nod", "claude", "codex", "openai"]) {
        for (const text of Object.values(generate(h, STD, BASE, KEYFILE, FINGERPRINT))) test.ok(!/hsk_/.test(text));
    }
});

test("an unknown harness is refused", () => {
    test.err(() => generate("vim", STD, BASE, KEYFILE, FINGERPRINT), "no harness");
});

test("the host only from HSCLI_API_HOST, and only a bare host name", () => {
    test.eq(api.host({ HSCLI_API_HOST: "api.example.test" }), "api.example.test");
    test.eq(api.baseUrl({ HSCLI_API_HOST: "api.example.test" }), "https://api.example.test/v1");
    test.err(() => api.host({}), "HSCLI_API_HOST");
    for (const bad of ["https://api.example.test/v1", "api.example.test:443", "api example", "localhost", "-x.test"]) {
        test.err(() => api.host({ HSCLI_API_HOST: bad }), "bare host name");
    }
});

test("a key expiring within 14 days is warned of, with the date and days left", () => {
    const now = Date.parse("2027-02-01T12:00:00Z");
    const w = api.expiryWarning("2027-02-15T00:00:00+0000", now);
    test.ok(w && w.includes("2027-02-15") && w.includes("in 14 days") && w.includes("hscli login"));
    test.ok((api.expiryWarning("2027-02-02T00:00:00+0000", now) ?? "").includes("in 1 day:"));
    test.eq(api.expiryWarning("2027-02-16T00:00:00+0000", now), null);   // 15 days: not yet
    test.eq(api.expiryWarning("2027-01-31T00:00:00+0000", now), null);   // already past: the API says key_expired
    test.eq(api.expiryWarning(null, now), null);
    test.eq(api.expiryWarning("soon", now), null);
});

test("credential and model refresh use the tighter model and key allowances", () => {
    const d = doc({max_prompt_tokens: 7000, max_tokens: 2000});
    d.models = [{id: "alpha", model_context: 12000, context_length: 8000, max_model_len: 8000, max_prompt_tokens: 6500, max_completion_tokens: 1800}];
    const limits = () => JSON.parse(generate("opencode", d, BASE, KEYFILE, FINGERPRINT)["opencode.json"]).provider["herding-sparks"].models;
    test.eq(limits().alpha.limit.input, 6500);
    test.eq(limits().alpha.limit.context, 8000);
    test.eq(limits().alpha.limit.output, 1800);
    test.eq(JSON.parse(generate("aider", d, BASE, KEYFILE, FINGERPRINT)["aider-models.json"])["openai/alpha"].max_input_tokens, 6200);
    d.key.limits = {max_tokens: 800, max_prompt_tokens: 3000};
    d.models[0].id = "beta";
    test.eq(limits().alpha, undefined);
    test.eq(limits().beta.limit.input, 3000);
    test.eq(limits().beta.limit.output, 800);
    const script = generate("nod", d, BASE, KEYFILE, FINGERPRINT)["provider.sh"];
    test.ok(script.includes("LLM_MODEL='beta'") && script.includes(BASE) && script.includes(KEYFILE));
    test.ok(!script.includes("alpha") && !script.includes("max_tokens"));
});

test("unknown budgets, empty discovery and invalid metadata cannot produce a configuration", () => {
    test.err(() => generate("pi", doc({}), BASE, KEYFILE, FINGERPRINT), "no output budget");
    test.err(() => generate("nod", {...STD, models: []}, BASE, KEYFILE, FINGERPRINT), "no available models");
    for (const bad of [0, -1, 0.5, Infinity]) {
        test.err(() => generate("aider", {...STD, models: [{id:"m", max_model_len:bad}]}, BASE, KEYFILE, FINGERPRINT), "invalid token count");
    }
});

test("Nod emits only a state-owned fragment, safely quoting model and key path", () => {
    const d = {...STD, models: [{id: "Bob's model", max_model_len: 4096}]};
    const files = generate("nod", d, BASE, "/tmp/test user's/key", FINGERPRINT);
    test.eq(Object.keys(files).join(","), "provider.sh");
    test.ok(files["provider.sh"].includes("LLM_MODEL='Bob'\\''s model'"));
    test.ok(files["provider.sh"].includes("cat '/tmp/test user'\\''s/key'"));
});

test("physical capacity alone supplies no credential window", () => {
    const models = [{id: "physical-only", model_context: 12000, max_completion_tokens: 1800}];
    test.err(() => generate("nod", {...STD, models}, BASE, KEYFILE, FINGERPRINT), "no context");
});

test("error response capture limits retained text and releases the stream", async () => {
    let reads = 0, closed = false;
    const stream = { status: 400, readText: async () => ++reads === 1 ? "x".repeat(9000) : null,
        close() { closed = true; } };
    const r = await api.readAll(stream as unknown as import("hull:http-client").HttpStream);
    test.eq(r.body.length, 8192);
    test.eq(reads, 1);
    test.eq(closed, true);
});

test("client launchers select only an unambiguous discovered model and respect limits", () => {
    const d = doc({max_tokens: 500, max_prompt_tokens: 2400, require_stream: true});
    d.models.push({id: "other", max_model_len: 4096, max_completion_tokens: 333});
    for (const name of ["claude", "openai", "codex"]) {
        test.err(() => generate(name, d, BASE, KEYFILE, FINGERPRINT), "select one");
        test.err(() => generate(name, d, BASE, KEYFILE, FINGERPRINT, "gone"), "select one");
    }
    const files = (h: string) => generate(h, d, BASE, KEYFILE, FINGERPRINT, "other");
    const claude = files("claude")["provider.sh"];
    test.ok(claude.includes("ANTHROPIC_BASE_URL='https://api.example.test'"));
    test.ok(claude.includes("ANTHROPIC_MODEL='other'") && claude.includes("MAX_OUTPUT_TOKENS=333"));
    const openai = files("openai")["provider.sh"];
    test.ok(openai.includes("OPENAI_BASE_URL='" + BASE + "'") && openai.includes("OPENAI_REQUIRE_STREAM=1"));
    test.ok(openai.includes("OPENAI_MODEL='other'") && openai.includes("OPENAI_MAX_TOKENS=333"));
    const profile = JSON.parse(files("codex")["profile.json"]);
    test.eq(profile.context, 2400);
    test.eq(profile.model, "other");
    test.eq(profile.output, 333);
});
