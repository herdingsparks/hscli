// Run the real CLI against a synthetic loopback gateway. Only the URL transport
// is substituted in the temporary copy so no production key, DNS or TLS is needed.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp, mkdir, cp, readFile, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {randomBytes} from 'node:crypto';

const exec = promisify(execFile);
const root = await mkdtemp(join(tmpdir(), 'hscli-refresh-'));
const hull = process.argv[2]?.includes('/') ? resolve(process.argv[2]) : process.argv[2] ?? "hull";
const key = () => 'hsk_' + randomBytes(6).toString('hex') + '_' + randomBytes(32).toString('base64url');
const profiles = [key(), key()];
const limits = {max_tokens: 1000, max_prompt_tokens: 2000};
let sameModel = false, requests = 0;
let invalidReport = false, invalidModels = false, revision = 0;
const reservations = [];
const codexRequests = [];
const server = createServer(async (req, res) => {
    requests++;
    const profile = profiles.indexOf(req.headers.authorization?.slice(7));
    if (profile < 0) { res.writeHead(401); res.end(); return; }
    const model = {id: 'model-' + (sameModel ? 0 : profile) + '-' + revision, max_model_len: 3000, max_completion_tokens: 123};
    if (req.url === '/v1/hs/key') res.end(JSON.stringify({key_id:'key', principal:'test', policy:'test', expires:null, limits,
        usage:{nodes:invalidReport ? [null] : []}}));
    else if (req.url === '/v1/models') res.end(JSON.stringify({data:invalidModels ? [null] : [model]}));
    else {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const chat = JSON.parse(Buffer.concat(chunks));
        if (chat.tools?.[0]?.function.name === "lookup") {
            codexRequests.push(chat);
            res.writeHead(200, {'Content-Type':'text/event-stream'});
            const chunk = (delta, finish_reason=null) => {
                const data = JSON.stringify({choices:[{delta,finish_reason}]});
                res.write('data: ' + data.slice(0,12));
                res.write(data.slice(12) + '\n\n');
            };
            if (codexRequests.length === 1) {
                chunk({tool_calls:[{index:0,id:"c",function:{name:"lookup",arguments:'{"x":'}}]});
                chunk({tool_calls:[{index:0,function:{arguments:'1}'}}]}, 'tool_calls');
            } else {
                chunk({content:'O'});
                chunk({content:'K'}, 'stop');
            }
            res.write('data: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":2}}\n\n');
            res.end(codexRequests.length === 3 ? '' : 'data: [DONE]\n\n');
            return;
        }
        reservations.push(chat.max_tokens);
        res.writeHead(200, {'Content-Type':'text/event-stream'});
        res.end('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n');
    }
});
try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    for (const file of ['app.ts', 'commands', 'lib'])
        await cp(new URL('../' + file, import.meta.url), join(root,file), {recursive:true});
    const app = join(root,'app.ts');
    await writeFile(app,(await readFile(app,'utf8')).replace('hosts: ["$HSCLI_API_HOST"]', 'hosts: ["127.0.0.1"]'));
    const api = join(root,'lib/api.ts');
    const original = await readFile(api,'utf8');
    const fixture = original.replaceAll('const url = `${baseUrl(env)}${path}`;',
        'const url = `http://127.0.0.1:' + server.address().port + '/v1${path}`;');
    assert.notEqual(fixture, original);
    await writeFile(api,fixture);
    const states = [join(root,'profile A'), join(root,"profile B's")];
    const env = {...process.env, HSCLI_MODEL:'', HSCLI_API_HOST:'profile-a.example.test', HULL_STATE_DIR:states[0]};
    for (const [i, state] of states.entries()) {
        await mkdir(state);
        await writeFile(join(state,'api-key'), profiles[i], {mode:0o600});
    }
    const cli = async (...args) => (await exec(hull,[join(root,'app.ts'),'--',...args],{env})).stdout;
    const launchers = await cli('shell-init');
    env.HSCLI_MODEL = "stale";
    await assert.rejects(() => cli('config','codex','--print-dir'), /select one available/);
    delete env.HSCLI_MODEL;
    const cliArgs = ['config','aider','--print-dir'];
    const first = (await cli(...cliArgs)).trim();
    revision++;
    const second = (await cli(...cliArgs)).trim();
    const [old, fresh] = await Promise.all([first,second].map(dir => readFile(join(dir,'model'),'utf8')));
    assert.deepEqual([old,fresh],['model-0-0\n','model-0-1\n']);
    // Simulate an interrupted refresh. The existing published generation stays usable.
    await rm(join(first,'model')); await mkdir(join(first,'model')); revision--;
    await assert.rejects(() => cli(...cliArgs));
    const current = join(states[0],'configs/aider/current');
    assert.equal((await readFile(current,'utf8')).trim(),second.split('/').pop());
    await rm(join(first,'model'),{recursive:true});
    assert.deepEqual(await Promise.all([cli(...cliArgs),cli(...cliArgs)]),[first+'\n',first+'\n']);
    env.HULL_STATE_DIR = states[1];
    env.HSCLI_API_HOST = 'profile-b.example.test';
    const shell = launchers + `
set -eu
hscli() { "$HULL_BIN" "$FIXTURE/app.ts" -- "$@"; }
pi() { test "$4" = herding-sparks/model-1-0 && grep -F "$HULL_STATE_DIR" "$2" >/dev/null; }
opencode() { grep -F 'herding-sparks/model-1-0' "$OPENCODE_CONFIG" >/dev/null; }
node() { test "$OPENAI_COMPATIBLE_BASE_URL" = "https://$HSCLI_API_HOST/v1" && test "$LLM_MODEL" = model-1-0 && test "$OPENAI_COMPATIBLE_API_KEY" = "$(cat "$HULL_STATE_DIR/api-key")"; }
aider() { test "$OPENAI_API_BASE" = "https://$HSCLI_API_HOST/v1" && test "$OPENAI_API_KEY" = "$(cat "$HULL_STATE_DIR/api-key")" && test "$2" = openai/model-1-0; }
hs-pi && hs-opencode && hs-nod && hs-aider`;
    await exec('bash',['-c',shell],{env:{...env,HULL_BIN:hull,FIXTURE:root,HSCLI_NOD_DIR:root}});
    assert.equal(await cli('models'), 'model-1-0\n');
    assert.equal(JSON.parse(await cli('models','--json'))[0].max_completion_tokens,123);
    const clientShell = shell + `
claude() { test "$ANTHROPIC_MODEL" = model-1-0 && test "$ANTHROPIC_BASE_URL" = "https://$HSCLI_API_HOST" &&
    test "$ANTHROPIC_API_KEY" = "$(cat "$HULL_STATE_DIR/api-key")" && test -z "\${ANTHROPIC_AUTH_TOKEN-}"; }
export ANTHROPIC_AUTH_TOKEN="foreign"
hs-claude
hs-openai sh -c 'test "$OPENAI_MODEL" = model-1-0 && test "$OPENAI_BASE_URL" = "https://$HSCLI_API_HOST/v1" && test "$OPENAI_API_KEY" = "$(cat "$HULL_STATE_DIR/api-key")"'
test -z "\${ANTHROPIC_API_KEY-}\${OPENAI_API_KEY-}"`;
    await exec('bash',['-c',clientShell],{env:{...env,HULL_BIN:hull,FIXTURE:root,HSCLI_NOD_DIR:root,
        ANTHROPIC_API_KEY:'',OPENAI_API_KEY:''}});
    const harnesses = ['pi', 'opencode', 'aider', 'nod','claude','openai','codex'];
    const before = requests;
    for (const harness of harnesses) {
        // Old shell functions execute the fixed-path launcher only on success.
        await assert.rejects(() => exec('bash', ['-c',
            '"$1" "$2" -- config "$3" --quiet && exit 99', 'legacy', hull, app, harness], {env}),
            err => err.code === 2 && err.stderr.includes('shell-init'));
    }
    assert.equal(requests, before);
    sameModel = true;
    const snapshots = async () => Promise.all(harnesses.map(async h => (await cli('config',h,'--print-dir')).trim()));
    const previous = await snapshots();
    const keyFile = join(states[1], 'api-key');
    await writeFile(keyFile, profiles[0]);
    const refreshed = await snapshots();
    for (const [i, h] of harnesses.entries()) {
        assert.notEqual(previous[i], refreshed[i], h);
        async function use(dir) {
            if (h === 'pi') {
                const js = await readFile(join(dir,'pi-herding-sparks.js'));
                const extension = await import('data:text/javascript;base64,' + js.toString('base64'));
                let registered = false;
                extension.default({registerProvider(_name, provider) {
                    assert.ok(provider.apiKey === profiles[0]);
                    registered = true;
                }});
                assert.ok(registered);
                return;
            }
            let variable = h === 'nod' ? 'OPENAI_COMPATIBLE_API_KEY' : 'OPENAI_API_KEY';
            if (h === 'claude') variable = 'ANTHROPIC_API_KEY';
            if (h === 'codex') {
                const file = join(dir,'profile.json');
                const profile = JSON.parse(await readFile(file,'utf8'));
                profile.base = 'http://127.0.0.1:' + server.address().port + '/v1';
                await writeFile(file,JSON.stringify(profile));
                await cp(new URL('./codex-fixture.mjs',import.meta.url),join(root,'fake.mjs'));
                await writeFile(join(root,'codex'), '#!/bin/sh\nexec node "$FIXTURE/fake.mjs" "$@"\n', {mode:0o700});
                const {stdout} = await exec(process.execPath,[join(dir,'adapter.mjs'),'one argument'],
                    {env:{...env, PATH:root+':'+env.PATH,FIXTURE:root,OPENAI_API_KEY:'foreign'}});
                await assert.rejects(readFile(join(stdout.trim(),'config.toml')), {code:'ENOENT'});
                assert.equal(codexRequests.length,3);
                assert.equal(codexRequests[0].messages[0].role,'system');
                assert.equal(codexRequests[0].max_tokens,123);
                assert.equal(codexRequests[1].messages.at(-1).tool_call_id,'c');
                return;
            }
            if (h === 'opencode') {
                const doc = JSON.parse(await readFile(join(dir,'opencode.json')));
                variable = /^\{env:(\w+)\}$/.exec(doc.provider['herding-sparks'].options.apiKey)[1];
            }
            await exec('bash', ['-c', '. "$1/provider.sh" && test "${!2}" = "$(cat "$3")"',
                'fixture', dir, variable, keyFile]);
        }
        await assert.rejects(() => use(previous[i]), /credential changed since discovery/);
        await use(refreshed[i]);
    }
    await cli('try','hello');
    await assert.rejects(() => cli('try','--max-tokens','124','hello'), /allows at most 123/);
    assert.deepEqual(reservations,[123]);
    invalidModels = true;
    await assert.rejects(() => cli('config','nod'), /invalid \/models response/);
    invalidModels = false; invalidReport = true;
    await assert.rejects(() => cli('status'), /invalid \/hs\/key response/);
    await rm(join(states[1],'api-key'));
    await assert.rejects(() => cli('status'), /no key stored/);
    await mkdir(join(states[1],'api-key'));
    await assert.rejects(() => cli('status'), /cannot read stored API key/);
    console.log('  PASS  authenticated profile switch, atomic snapshots, budgets, discovery, client launchers, Codex tool streaming and key errors');
} finally {
    await new Promise(resolve => server.close(resolve));
    await rm(root,{recursive:true,force:true});
}
