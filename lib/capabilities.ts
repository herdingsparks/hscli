// Configuration hints only. Admission and token accounting belong to the gateway.
import { HscliError } from "./api.ts";
import type { Description, Model, Limits } from "./types.ts";

function tokens(value: number | undefined, field: string): number | undefined {
    if (value !== undefined && (!Number.isSafeInteger(value) || value <= 0))
        throw new HscliError(`invalid token count for ${field}`);
    return value;
}

function least(...values: (number | undefined)[]): number | undefined {
    const known = values.filter((v): v is number => v !== undefined);
    return known.length ? Math.min(...known) : undefined;
}

function contextWindow(m: Model): number | undefined {
    const window = least(tokens(m.max_model_len, "max_model_len"), tokens(m.context_length, "context_length"));
    const physical = tokens(m.model_context, "model_context");
    return window === undefined ? undefined : least(window, physical);
}

export function outputLimit(m: Model, limits: Limits, window = contextWindow(m)): number {
    const output = least(tokens(m.max_completion_tokens, "max_completion_tokens"), tokens(limits.max_tokens, "key output limit"));
    if (!output) throw new HscliError(`the API gives no output budget for ${m.id}`);
    return Math.min(output, window ?? output, m.model_context ?? output);
}

export function capabilities(d: Description) {
    if (!d.models.length) throw new HscliError("the API lists no available models for this key");
    return d.models.map(m => {
        if (!m || typeof m.id !== "string" || !m.id.trim() || /[\x00-\x1f\x7f]/.test(m.id))
            throw new HscliError("invalid model id from discovery");
        const combined = contextWindow(m);
        const prompt = least(tokens(m.max_prompt_tokens, "max_prompt_tokens"), tokens(d.key.limits.max_prompt_tokens, "key prompt limit"));
        if (!combined) throw new HscliError(`the API gives no context for ${m.id}`);
        return { id: m.id, combined, input: Math.min(prompt ?? combined, combined), output: outputLimit(m, d.key.limits, combined) };
    });
}
