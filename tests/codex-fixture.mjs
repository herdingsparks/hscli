// Executed as the fake Codex binary by config-refresh. No production credentials.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const cfg = readFileSync(join(process.env.CODEX_HOME, 'config.toml'), 'utf8');
const url = /base_url = "(http:\/\/127\.0\.0\.1:\d+\/v1)"/.exec(cfg)[1] + '/responses';
const token = process.env.HSCLI_SESSION;
assert.match(token, /^[a-f0-9]{64}$/);
assert.equal(process.env.OPENAI_API_KEY, undefined);
assert.equal(process.argv[2], 'one argument');
const post = (body, bearer = token) => fetch(url, {method:'POST',
    headers:{authorization:'Bearer ' + bearer}, body:JSON.stringify(body)});
const doc = {model:'model-0-0', stream:true, input:[
    {type:'message',role:'developer',content:[{type:'input_text',text:'rules'}]},
    {type:'message',role:'user',content:'test'}],
    tools:[{type:'function',name:'lookup',parameters:{type:'object'}}]};
assert.equal((await post(doc, 'wrong')).status, 401);
assert.equal((await post({...doc,model:'other'})).status, 400);
assert.equal((await post({...doc,max_output_tokens:124})).status, 400);
assert.equal((await post({...doc,previous_response_id:'prev'})).status, 400);
assert.equal((await post({...doc,input:[{type:'message',role:'user',content:[{type:'input_image'}]}]})).status, 400);
const events = async body => {
    const res = await post(body);
    assert.equal(res.status, 200);
    return (await res.text()).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)));
};
const first = await events(doc);
assert.equal(first.at(-1).type,'response.completed');
const [call] = first.at(-1).response.output;
assert.equal(call.name, 'lookup');
assert.deepEqual(JSON.parse(call.arguments), {x:1});
doc.input.push(call, {type:'function_call_output',call_id:call.call_id,output:'value'});
const last = await events(doc);
assert.equal(last.at(-1).response.output[0].content[0].text,'OK');
assert.equal(last.at(-1).response.usage.total_tokens,12);
assert.equal(last.filter(e=>e.type==='response.output_text.delta').map(e=>e.delta).join(''),'OK');
// The third upstream response ends before [DONE]. It must never complete.
await assert.rejects(events(doc));
console.log(process.env.CODEX_HOME);
