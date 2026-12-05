// The Herding Sparks API, at https://$HSCLI_API_HOST/v1. The host is never
// built in: Hull grants only "$HSCLI_API_HOST" (app.ts), and refuses every
// other host, and all of them when the variable is unset. The variable is
// checked here first, so the message says what to set; a refusal Hull still
// gives (code "denied") is named as one.
import { httpClient } from "hull:http-client";
import type { HttpResponse, HttpStream } from "hull:http-client";
import { fs } from "hull:fs";
import { encoding } from "hull:encoding";
import type { Description, Env } from "./types.ts";
import { keyReport, modelList, record } from "./wire.ts";

export const KEY_FILE = "@state/api-key";
export const KEY_RE = /^hsk_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/;
const HOST_RE = /^(?=.{1,253}$)([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export class HscliError extends Error {
    readonly rc: number;
    constructor(message: string, rc = 1) { super(message); this.rc = rc; }
}

// -> the host, or throws naming the variable.
export function host(env: Env): string {
    const h = env.HSCLI_API_HOST;
    if (!h) throw new HscliError("set HSCLI_API_HOST to the API's host name, sent with your key", 2);
    if (!HOST_RE.test(h)) throw new HscliError(`HSCLI_API_HOST is a bare host name, not a URL or host:port: ${h}`, 2);
    return h;
}

export function baseUrl(env: Env): string { return `https://${host(env)}/v1`; }

export function readKey(): string {
    let bytes: ArrayBuffer;
    try {
        bytes = fs.read(KEY_FILE);
    } catch (e) {
        if (record(e) && e.code === "not_found") throw new HscliError("no key stored: run hscli login");
        throw new HscliError("cannot read stored API key: check state directory access");
    }
    const key = encoding.utf8.decode(encoding.bytes.toU8(bytes))?.trim();
    if (!key || !KEY_RE.test(key)) throw new HscliError("invalid stored API key: run hscli login");
    return key;
}

// A reply: its status, headers (lowercased names), raw body, and the body as
// JSON, or null if it is not JSON.
export interface Reply { status: number; headers: Record<string, string>; body: string; doc: unknown }

// POST a JSON document and hand back the reply as it arrives: its status and
// headers once they come, the body read from the stream. `timeoutMs` bounds
// the wait for the headers and the whole stream's life alike.
export async function postStream(env: Env, path: string, key: string, doc: unknown, timeoutMs: number): Promise<HttpStream> {
    const url = `${baseUrl(env)}${path}`;
    const headers: Record<string, string> = {
        Authorization: `Bearer ${key}`, Accept: "text/event-stream", "Content-Type": "application/json",
    };
    try {
        return await httpClient.async.stream("POST", url, { headers, body: JSON.stringify(doc), timeoutMs, lifeMs: timeoutMs, maxBytes: 16 * 1024 * 1024 });
    } catch (e) {
        throw reachError(url, e);
    }
}

// Keep a bounded diagnostic prefix, even when the upstream error is much larger.
export async function readAll(s: HttpStream): Promise<Reply> {
    const parts: string[] = [];
    let remaining = 8192;
    try {
        while (remaining > 0) {
            const t = await s.readText();
            if (t === null) break;
            parts.push(t.slice(0, remaining));
            remaining -= t.length;
        }
    } finally {
        s.close();
    }
    const text = parts.join("");
    let doc: unknown = null;
    try { doc = JSON.parse(text); } catch (_e) { doc = null; }
    return { status: s.status, headers: s.headers ?? {}, body: text, doc };
}

function reachError(url: string, e: unknown): HscliError {
    const x = e as { code?: string; host?: string; message?: string } | undefined;
    if (x?.code === "denied") return new HscliError(`hscli may not connect to ${x.host ?? url}: only the host in HSCLI_API_HOST is allowed`, 2);
    return new HscliError(`cannot reach ${url}: ${String(x?.message ?? e)}`);
}

async function get(env: Env, path: string, key: string): Promise<Reply> {
    const url = `${baseUrl(env)}${path}`;
    const headers: Record<string, string> = { Authorization: `Bearer ${key}`, Accept: "application/json" };
    let r: HttpResponse;
    try {
        r = await httpClient.async.request("GET", url, { headers });
    } catch (e) {
        throw reachError(url, e);
    }
    const text = typeof r.body === "string" ? r.body : encoding.utf8.decode(encoding.bytes.toU8(r.body)) ?? "";
    let doc: unknown = null;
    try { doc = JSON.parse(text); } catch (_e) { doc = null; }
    return { status: r.status, headers: r.headers ?? {}, body: text, doc };
}

// A warning when the key expires within WARN_DAYS, or null. The gateway gives
// expiry as YYYY-MM-DDTHH:MM:SS+0000; the colon is added for Date.parse.
export const WARN_DAYS = 14;
export function expiryWarning(expires: unknown, nowMs = Date.now()): string | null {
    if (typeof expires !== "string") return null;
    const t = Date.parse(expires.replace(/([+-]\d\d)(\d\d)$/, "$1:$2"));
    if (Number.isNaN(t) || t <= nowMs) return null;
    const days = Math.ceil((t - nowMs) / 86400000);
    if (days > WARN_DAYS) return null;
    return `hscli: your key expires on ${expires.slice(0, 10)}, in ${days} day${days === 1 ? "" : "s"}: `
        + "ask the operator for a new one, then hscli login with it";
}

// The API's error, for a message.
export function apiError(r: Reply): string {
    const e = record(r.doc) ? r.doc.error : undefined;
    return record(e) && typeof e.code === "string" && typeof e.message === "string"
        ? `${r.status} ${e.code}: ${e.message}` : `HTTP ${r.status}`;
}

export async function describe(env: Env, key: string): Promise<Description> {
    const k = await get(env, "/hs/key", key);
    if (k.status !== 200) throw new HscliError(`the API refused the key: ${apiError(k)}`);
    if (!keyReport(k.doc)) throw new HscliError("invalid /hs/key response");
    const m = await get(env, "/models", key);
    if (m.status !== 200) throw new HscliError(`cannot list the models: ${apiError(m)}`);
    if (!modelList(m.doc)) throw new HscliError("invalid /models response");
    return { key: k.doc, models: m.doc.data };
}
