// JSON at the HTTP boundary is unknown until checked. Retain extension fields for status --json.
import type { KeyReport, Model } from "./types.ts";

export function record(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function count(v: unknown): v is number {
    return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

function numbers(obj: Record<string, unknown>, fields: string[], positive = false): boolean {
    return fields.every(field => {
        const v = obj[field];
        return v === undefined || (count(v) && (!positive || v > 0));
    });
}

export function keyReport(v: unknown): v is KeyReport {
    if (!record(v) || !record(v.limits) || !record(v.usage)) return false;
    const { limits, usage } = v;
    return ["key_id", "principal", "policy"].every(k => typeof v[k] === "string" && v[k] !== "")
        && (v.expires === null || typeof v.expires === "string")
        && numbers(limits, ["max_tokens", "max_prompt_tokens"], true)
        && numbers(limits, ["queue", "max_concurrent_streams", "tokens_per_day", "node_tokens_per_day"])
        && (limits.require_stream === undefined || typeof limits.require_stream === "boolean")
        && numbers(usage, ["tokens", "remaining"])
        && (usage.resets === undefined || typeof usage.resets === "string")
        && (usage.complete === undefined || typeof usage.complete === "boolean")
        && (usage.nodes === undefined || (Array.isArray(usage.nodes) && usage.nodes.every(n =>
            record(n) && typeof n.node === "string" && typeof n.state === "string" && numbers(n, ["tokens", "remaining"]))));
}

export function modelList(v: unknown): v is { data: Model[] } {
    return record(v) && Array.isArray(v.data) && v.data.every(m =>
        record(m) && typeof m.id === "string" && m.id.trim() !== "" && !/[\x00-\x1f\x7f-\x9f]/.test(m.id)
        && numbers(m, ["max_model_len", "context_length", "model_context", "max_prompt_tokens", "max_completion_tokens"], true));
}
