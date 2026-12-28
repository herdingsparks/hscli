// hscli login: store the key, after the API accepts it. hscli status: what
// the key may do and has done today, from the API (GET /v1/hs/key).
import { fs } from "hull:fs";
import { display } from "../lib/display.ts";
import * as api from "../lib/api.ts";
import type { Ctx } from "../lib/types.ts";

export async function login(ctx: Ctx, args: string[]): Promise<number> {
    if (args.length > 1 || (args.length === 1 && args[0] !== "--stdin")) {
        ctx.stderr.write("usage: hscli login [--stdin]   (paste the key at the prompt, or pipe it)\n");
        return 2;
    }
    api.host(ctx.env);
    // One line, echo off on a terminal; from a pipe, the first line.
    const key = String(ctx.stdin.readSecret("Herding Sparks API key: ") ?? "").trim();
    if (!api.KEY_RE.test(key)) throw new api.HscliError("that is not a Herding Sparks key (hsk_<12 hex>_<43 characters>)", 2);
    const d = await api.describe(ctx.env, key);
    fs.write(api.KEY_FILE, key + "\n", { private: true });
    ctx.stderr.write(`key ${display(d.key.key_id)} stored (policy ${display(d.key.policy)}, expires ${display(d.key.expires ?? "never")})\n`);
    const w = api.expiryWarning(d.key.expires);
    if (w) ctx.stderr.write(display(w) + "\n");
    return 0;
}

function n(x: number | string | null | undefined): string {
    if (x === undefined || x === null) return "-";
    return String(Math.trunc(Number(x))).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export async function models(ctx: Ctx, args: string[]): Promise<number> {
    return report(ctx, args, true);
}

export async function status(ctx: Ctx, args: string[]): Promise<number> {
    return report(ctx, args, false);
}

async function report(ctx: Ctx, args: string[], modelsOnly: boolean): Promise<number> {
    const json = args.includes("--json");
    if (args.some((a) => a !== "--json")) { ctx.stderr.write(`usage: hscli ${modelsOnly ? "models" : "status"} [--json]\n`); return 2; }
    api.host(ctx.env);
    const key = api.readKey();
    const d = await api.describe(ctx.env, key);
    const w = api.expiryWarning(d.key.expires);
    if (w) ctx.stderr.write(display(w) + "\n");
    if (modelsOnly) {
        if (json) ctx.stdout.write(JSON.stringify(d.models) + "\n");
        else for (const model of d.models) ctx.stdout.write(display(model.id) + "\n");
        return 0;
    }
    if (json) { ctx.stdout.write(JSON.stringify(d) + "\n"); return 0; }
    const k = d.key, l = k.limits, u = k.usage;
    const out = [
        `API          ${api.baseUrl(ctx.env)}`,
        `key          ${display(k.key_id)} (${display(k.principal)}), policy ${display(k.policy)}, expires ${display(k.expires ?? "never")}`,
        `models       ${d.models.map((m) => `${display(m.id)}${m.max_model_len ? ` (context ${n(m.max_model_len)})` : ""}`).join(", ")}`,
        `prompt       at most ${n(l.max_prompt_tokens)} tokens; output at most ${n(l.max_tokens)}`,
        `streams      ${n(l.max_concurrent_streams)} at once per node, queue ${n(l.queue)}${l.require_stream ? "; streaming required" : ""}`,
        `today (UTC)  ${n(u.tokens)} tokens used` + (u.remaining !== undefined ? `, ${n(u.remaining)} left of ${n(l.tokens_per_day ?? l.node_tokens_per_day)}` : "")
            + `; resets ${display(u.resets ?? "-")}`,
    ];
    for (const x of u.nodes ?? []) {
        out.push(`  ${display(x.node).padEnd(10)} ${x.state === "ok" ? `${n(x.tokens)} used${x.remaining !== undefined ? `, ${n(x.remaining)} left` : ""}` : display(x.state)}`);
    }
    if (u.complete === false) out.push("  (a node didn't answer: today's total leaves it out)");
    ctx.stdout.write(out.join("\n") + "\n");
    return 0;
}
