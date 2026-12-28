// Runs under Node in the generated snapshot, outside Hull, like the Pi extension.
// Only the adapter reads the profile key. Codex authenticates to a one-session
// loopback listener. No persisted Codex credentials or changes to ~/.codex.
export const codexAdapter = String.raw`import { createServer } from "node:http";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";

const profile = JSON.parse(readFileSync(new URL("./profile.json", import.meta.url), "utf8"));
const key = readFileSync(profile.keyFile, "utf8").trim();
if (createHash("sha256").update(key).digest("hex") !== profile.fingerprint)
    throw Error("hscli: credential changed since discovery; relaunch the harness");
const token = randomBytes(32).toString("hex");
const limit = 4 * 1024 * 1024;

function check(ok) {
    if (!ok) throw Error("unsupported request or incomplete stream");
}

function text(content) {
    if (typeof content === "string") return content;
    return content.map(b => {
        check(["input_text", "output_text"].includes(b.type) && typeof b.text === "string");
        return b.text;
    }).join("\n");
}

function chat(d) {
    check(d.model === profile.model && d.stream === true && !d.previous_response_id &&
        !d.store && !d.text?.format && (!d.tool_choice || d.tool_choice === "auto"));
    const messages = [];
    if (d.instructions) messages.push({ role: "system", content: d.instructions });
    for (const item of d.input) {
        if (item.type === "message") {
            check(["user", "assistant", "developer", "system"].includes(item.role));
            const role = item.role === "developer" ? "system" : item.role;
            const content = text(item.content);
            const last = messages.at(-1);
            if (role === "system" && last?.role === role) last.content += "\n" + content;
            else messages.push({ role, content });
        } else if (item.type === "function_call") {
            const call = { id: item.call_id, type: "function",
                function: { name: item.name, arguments: item.arguments } };
            const last = messages.at(-1);
            if (last?.role === "assistant") (last.tool_calls ??= []).push(call);
            else messages.push({ role: "assistant", content: null, tool_calls: [call] });
        } else if (item.type === "function_call_output") {
            messages.push({ role: "tool", tool_call_id: item.call_id, content: text(item.output) });
        } else check(false);
    }
    const tools = (d.tools || []).filter(t => t.type === "function" && t.name !== "view_image")
        .map(t => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));
    const max_tokens = d.max_output_tokens ?? profile.output;
    check(Number.isSafeInteger(max_tokens) && max_tokens > 0 && max_tokens <= profile.output);
    return { model: profile.model, stream: true, stream_options: { include_usage: true },
        max_tokens, messages, ...(tools.length && { tools }) };
}

async function respond(up, res, body) {
    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
    let sequence_number = 0;
    const emit = (type, data) => res.write("event: " + type + "\ndata: " +
        JSON.stringify({ type, sequence_number: sequence_number++, ...data }) + "\n\n");
    const output = [];
    const response = { id: "resp_" + randomUUID(), object: "response", model: profile.model,
        created_at: Math.floor(Date.now()/1000), status: "in_progress", output };
    emit("response.created", { response });
    let buffer = "", finish, usage, message, done = false, size = 0;
    const calls = new Map();
    for await (const chunk of up.body.pipeThrough(new TextDecoderStream())) {
        size += chunk.length;
        check(size <= 4 * limit);
        buffer += chunk;
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const raw = line.slice(5).trim();
            check(!done);
            if (raw === "[DONE]") { done = true; continue; }
            const frame = JSON.parse(raw);
            check(!frame.error);
            if (frame.usage) usage = frame.usage;
            const choice = frame.choices[0];
            if (!choice) continue;
            const delta = choice.delta;
            if (delta.content) {
                if (!message) {
                    message = { type: "message", id: "msg_" + randomUUID(), role: "assistant",
                        status: "in_progress", content: [] };
                    output.push(message);
                    emit("response.output_item.added", { output_index: 0, item: message });
                    const part = { type: "output_text", text: "", annotations: [] };
                    message.content.push(part);
                    emit("response.content_part.added", { item_id: message.id, output_index: 0, content_index: 0, part });
                }
                message.content[0].text += delta.content;
                emit("response.output_text.delta", { item_id: message.id, output_index: 0,
                    content_index: 0, delta: delta.content });
            }
            for (const part of delta.tool_calls || []) {
                check(Number.isSafeInteger(part.index) && part.index >= 0);
                const c = calls.get(part.index) || { name: "", arguments: "" };
                if (part.id) { check(!c.id || c.id === part.id); c.id = part.id; }
                c.name += part.function?.name || "";
                c.arguments += part.function?.arguments || "";
                calls.set(part.index, c);
            }
            if (choice.finish_reason) {
                check(!finish);
                finish = choice.finish_reason;
            }
        }
    }
    check(done && usage && Number.isSafeInteger(usage.prompt_tokens) && usage.prompt_tokens >= 0 &&
        Number.isSafeInteger(usage.completion_tokens) && usage.completion_tokens >= 0 &&
        (message || calls.size) && finish === (calls.size ? "tool_calls" : "stop"));
    const ids = new Set();
    for (const call of calls.values()) {
        const args = JSON.parse(call.arguments);
        check(call.id && !ids.has(call.id) && args && typeof args === "object" && !Array.isArray(args) &&
            body.tools?.some(t => t.function.name === call.name));
        ids.add(call.id);
    }
    if (message) {
        message.status = "completed";
        const pos = { item_id: message.id, output_index: 0, content_index: 0 };
        emit("response.output_text.done", { ...pos, text: message.content[0].text });
        emit("response.content_part.done", { ...pos, part: message.content[0] });
        emit("response.output_item.done", { output_index: 0, item: message });
    }
    for (const c of calls.values()) {
        const output_index = output.length;
        const item = { type: "function_call", id: "fc_" + randomUUID(), call_id: c.id, name: c.name,
            arguments: "", status: "in_progress" };
        emit("response.output_item.added", { output_index, item });
        item.arguments = c.arguments;
        item.status = "completed";
        output.push(item);
        emit("response.function_call_arguments.delta", { item_id: item.id, output_index, delta: c.arguments });
        emit("response.function_call_arguments.done", { item_id: item.id, output_index, arguments: c.arguments });
        emit("response.output_item.done", { output_index, item });
    }
    response.status = "completed";
    response.usage = { input_tokens: usage.prompt_tokens, output_tokens: usage.completion_tokens,
        total_tokens: usage.prompt_tokens + usage.completion_tokens };
    emit("response.completed", { response });
    res.end();
}

const server = createServer(async (req, res) => {
    const reject = status => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "hscli: request rejected (" + status + ")" } }));
    };
    if (req.headers.authorization !== "Bearer " + token) return reject(401);
    if (req.method !== "POST" || req.url !== "/v1/responses") return reject(404);
    const cancel = new AbortController();
    res.on("close", () => cancel.abort());
    let status = 400;
    try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req) {
            size += chunk.length;
            if (size > limit) return reject(413);
            chunks.push(chunk);
        }
        const body = chat(JSON.parse(Buffer.concat(chunks).toString()));
        status = 502;
        const up = await fetch(profile.base + "/chat/completions", {
            method: "POST", redirect: "error", signal: cancel.signal,
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
            body: JSON.stringify(body) });
        if (!up.ok) { await up.body?.cancel(); return reject(up.status); }
        await respond(up, res, body);
    } catch {
        if (res.headersSent) res.destroy();
        else if (!res.destroyed) reject(status);
    }
});

const home = mkdtempSync(join(tmpdir(), "hscli-codex-"));
try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    writeFileSync(join(home, "config.toml"), [
        'model_provider = "sparks"', 'model = ' + JSON.stringify(profile.model),
        'model_context_window = ' + profile.context, 'web_search = "disabled"',
        '[model_providers.sparks]', 'name = "Herding Sparks"', 'wire_api = "responses"',
        'base_url = "http://127.0.0.1:' + server.address().port + '/v1"',
        'env_key = "HSCLI_SESSION"', 'request_max_retries = 0', 'stream_max_retries = 0',
        'supports_websockets = false',
    ].join("\n"), { mode: 0o600 });
    const env = { ...process.env, CODEX_HOME: home, HSCLI_SESSION: token };
    for (const k of ["OPENAI_API_KEY", "OPENAI_BASE_URL", "CODEX_API_KEY", "ANTHROPIC_API_KEY"]) delete env[k];
    console.error("hscli: temporary Codex session, text and function tools only. No images, namespaces or web search.");
    const child = spawn("codex", process.argv.slice(2), { env, stdio: "inherit" });
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => child.kill(signal));
    const [code] = await once(child, "exit");
    process.exitCode = code ?? 1;
} finally {
    server.close();
    server.closeAllConnections();
    rmSync(home, { recursive: true, force: true });
}
`;
