// hscli - the Herding Sparks client: configures agent harnesses (Pi,
// OpenCode, Aider) from what the API says the user's key may do.
//
// It holds the user's API key and nothing else, and reaches nothing but the
// API, at https://$HSCLI_API_HOST/v1: the host is never built in (README.md).
// Its state directory (Hull's @state/: $XDG_STATE_HOME/hscli, else
// ~/.local/state/hscli, or $HULL_STATE_DIR) holds the key (mode 600) and the
// generated harness files, under configs/<harness>/.
import { app } from "hull:app";
import { display } from "./lib/display.ts";
import * as paths from "./lib/paths.ts";
import * as api from "./lib/api.ts";
import * as key from "./commands/key.ts";
import * as config from "./commands/config.ts";
import { tryIt } from "./commands/try.ts";
import type { CommandFn } from "./lib/types.ts";

const GENERATED = (Object.keys(config.FILES) as config.Harness[])
    .flatMap((h) => [
        `@state/${config.statePath(h, "current")}`,
        ...config.FILES[h].map(f => `@state/${config.statePath(h, "*/" + f)}`),
    ]);

app.manifest({
    modules: ["hull/http-client@1", "hull/sse-client@1", "hull/fs@1", "hull/encoding@1", "hull/crypto@1"],
    env: ["HSCLI_API_HOST", "HULL_STATE_DIR", "XDG_STATE_HOME", "HOME"],
    hosts: ["$HSCLI_API_HOST"],
    state: { name: "hscli" },
    fs: {
        read: ["@state/api-key"],
        write: ["@state/api-key", ...GENERATED],
    },
});

const VERSION = "0.1.10";

const COMMANDS: Record<string, { fn: CommandFn; help: string }> = {
    login: { fn: key.login, help: "Store your API key, read from stdin, once the API accepts it" },
    status: { fn: key.status, help: "Your key's tier, limits, expiry and today's use" },
    try: { fn: tryIt, help: "Ask the model one question, to see that everything works: hscli try [PROMPT]" },
    config: { fn: config.config, help: "Generate a harness's configuration (pi, opencode, aider, nod) and print it" },
    "shell-init": { fn: config.shellInit, help: "Enable hscli install forge, hscli forge and shell functions hs-forge, hs-pi, hs-opencode, hs-aider, hs-nod: eval \"$(hscli shell-init)\"" },
};

function usage(out: Hull.MainOutput): void {
    out.write("usage: hscli <command> [args]\n\ncommands:\n");
    for (const [name, c] of Object.entries(COMMANDS)) out.write(`  ${name.padEnd(11)} ${c.help}\n`);
    out.write(`\nThe API: https://$HSCLI_API_HOST/v1. State (api-key, harness files): ${display(String(paths.stateDir()))}\n`);
}

app.main(async (ctx) => {
    paths.init(ctx.env);
    const [cmd, ...rest] = ctx.args;
    if (cmd === undefined) { usage(ctx.stderr); return 2; }
    if (cmd === "-h" || cmd === "--help" || cmd === "help") { usage(ctx.stdout); return 0; }
    if (cmd === "--version" || cmd === "version") { ctx.stdout.write(`hscli ${VERSION}\n`); return 0; }
    if (cmd === "forge" || (cmd === "install" && rest[0] === "forge")) {
        ctx.stderr.write('Enable the shell launcher first with eval "$(hscli shell-init)" and rerun the command.\n');
        return 2;
    }
    if (!Object.hasOwn(COMMANDS, cmd)) { ctx.stderr.write(`hscli: unknown command '${display(cmd)}'\n\n`); usage(ctx.stderr); return 2; }
    try {
        return await COMMANDS[cmd].fn({ args: rest, env: ctx.env, stdin: ctx.stdin, stdout: ctx.stdout, stderr: ctx.stderr }, rest);
    } catch (e) {
        if (e instanceof api.HscliError) { ctx.stderr.write(`hscli ${display(cmd)}: ${display(e.message)}\n`); return e.rc; }
        throw e;
    }
});
