#!/bin/bash
# Exercise only a temporary build with synthetic discovery and a local transport.
set -eu
cd "$(dirname "$0")/.."
root=$PWD
repo=${1:?Pass the path to a trusted local hull-forge Git repository}
. integrations/forge/pin.sh
test "${#pin}" = 40
s=$(mktemp -d)
trap 'rm -rf "$s"' EXIT
r=$s
mkdir "$s/source"
git -C "$repo" archive "$pin" > "$s/source.tar"
tar -xf "$s/source.tar" -C "$s/source"
cd "$s/source"
mkdir "$s/state" "$s/project"
echo "project" > "$s/project/README.md"
HULL_STATE_DIR="$s" hull stage-forge.ts -d :memory: -- --arch="$(uname -m)"
src=$s/src
mkdir "$src/hs"
cd "$root"
cp lib/{api,wire,types}.ts "$src/hs"
sed -e 's/{ standalone }/{ operator }/' -e 's/host, readKey, describe/host, readKey/' integrations/forge/app.ts.in > "$src/app.ts"
cat >> "$src/app.ts" <<'EOF'
const expected="hsk_"+"0".repeat(12)+"_"+"0".repeat(43);
async function describe(env, key) {
    if (env.HSCLI_API_HOST === "routed.invalid") return {models:[{id:"auto",hs_route:"auto"}]};
    if (env.HSCLI_API_HOST !== "fixture.invalid" || key !== expected) throw Error("bad discovery");
    return {models:[{id:"cloud",hs_route:"cloud"},{id:"fixture"}]};
}
function standalone(sql,id,host,key,model) {
    let count=0;
    return operator("project",host,key,[model],async (method,url,opts) => {
        if (opts.headers.Authorization !== "Bearer " + expected) throw Error("credential mismatch");
        if (!url.startsWith("https://fixture.invalid/v1/")) throw Error("host mismatch");
        if (url.endsWith("/models")) return body(JSON.stringify({data:[{id:"fixture",context_length:32768,max_completion_tokens:4096}]}));
        if (url.endsWith("/hs/key")) return body(JSON.stringify({limits:{max_tokens:4096}}));
        const doc=JSON.parse(opts.body);
        if(doc.model !== "fixture" || opts.body.includes(expected)) throw Error("bad projection");
        count++;
        const delta=count===1 ? {tool_calls:[{index:0,id:"echo",function:{name:"echo",arguments:JSON.stringify({value:"violet"})}}]} : {content:"fixture-answer"};
        const frame=data=>"data: "+JSON.stringify(data)+"\n\n";
        return body(frame({model,choices:[{index:0,delta,finish_reason:null}]})+
            frame({choices:[{index:0,delta:{},finish_reason:count===1?"tool_calls":"stop"}]})+
            frame({choices:[],usage:{prompt_tokens:110,completion_tokens:10,total_tokens:120}})+"data: [DONE]\n\n");
    });
}
function body(data) {
    return {status:200,headers:{"content-type":"text/event-stream"}, async readText(){const d=data;data="";return d||null;},close(){}};
}
EOF
hull build "$src" -o "$s/hscli-forge" > "$r/hs-fixture-build" 2>&1 || { tail "$r/hs-fixture-build";exit 1; }
umask 077
printf 'hsk_%012d_%043d\n' 0 0 > "$s/state/api-key"
export HULL_STATE_DIR="$s/state" HSCLI_API_HOST=fixture.invalid PATH="$s:$PWD:$PATH"
cd "$s/project"
eval "$(hscli shell-init)"
if HSCLI_API_HOST=routed.invalid hscli forge --headless --include README.md test 2>"$s/refused"; then exit 1; fi
grep -F 'no explicit deployment available' "$s/refused"
if hscli forge --continue --include README.md 2>"$s/refused"; then exit 1; fi
grep -F 'specify --model ID' "$s/refused"
hscli forge --headless --include README.md "Explain the project" > "$r/hs-result" || { jq '{error,exit}' "$r/hs-result";exit 1; }
jq -e '.answer=="fixture-answer" and .model=="fixture" and .usage.requests==2 and .status=="completed"' "$r/hs-result"
id=$(jq -r '.id' "$r/hs-result")
hscli forge --resume "$id" --model fixture --headless --include README.md "Continue" > "$r/hs-resume"
jq -e --arg id "$id" '.id==$id and .answer=="fixture-answer" and .status=="completed"' "$r/hs-resume"

if [ "$version" != 0.1.0 ]; then
NO_COLOR=1 TERM=xterm-256color SESSION="$id" expect <<'END'
set timeout 8
set stty_init "cols 95 rows 25"
log_user 0
proc see {pattern} {
    expect {
        -exact $pattern {puts "PASS $pattern"}
        timeout {puts "Missing $pattern"; exit 3}
        eof {exit 4}
    }
}
spawn bash --noprofile --norc -c {eval "$(hscli shell-init)"; hscli forge --model fixture --resume "$SESSION" --include README.md}
see "forge ❯"
send -- "Continue\r"
see "120 / 32,768"
see "Tools  0/64"
see "220 in · 20 out"
see "Compactions  0"
send -- "/compact\r"
see "Compactions  1"
send -- "/quit\r"
expect {
    eof {exit [lindex [wait] 3]}
    timeout {exit 5}
}
END
fi
