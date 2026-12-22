#!/bin/bash
# Offline launcher controls. Use only a temporary profile.
set -eu
cd "$(dirname "$0")/.."
. integrations/forge/pin.sh
PATH=$PWD:$PATH
export PATH
umask 077
profile=$(mktemp -d)
trap 'rm -rf "$profile"' EXIT
export HULL_STATE_DIR=$profile
unset HSCLI_API_HOST
eval "$(command hscli shell-init)"
hscli --version | grep -F 'hscli '
hscli forge --version | grep -Fx "Hull Forge $version"
hscli forge --help > "$profile/help"
grep -F HSCLI_API_HOST "$profile/help"
if grep -E -- '--provider|--stdio|--check-provider|FORGE_' "$profile/help"; then exit 1; fi
hs-forge --list --include README.md | grep -F '"paths":["README.md"]'
hscli forge --definition host --include lib/api.ts | grep -F '"total":1'
if hscli forge --list --include @state/api-key; then exit 1; fi
if hscli forge --provider compatible --include README.md; then exit 1; fi
if hscli forge --model example --include README.md; then exit 1; fi
export HSCLI_API_HOST=fixture.invalid
if hscli forge --model example --include README.md; then exit 1; fi
# A syntactically valid synthetic login, no submitted task and no provider I/O.
printf 'hsk_%012d_%043d\n' 0 0 > "$profile/api-key"
TERM=xterm-256color expect <<'END'
set timeout 6
log_user 0
set stty_init "cols 95 rows 25"
spawn hscli-forge --model example --include README.md
expect {
    -exact "forge ❯" {
        if {[regexp {hsk_|Provider key>} $expect_out(buffer)] || ![string match "*example @ fixture.invalid*" $expect_out(buffer)]} {exit 2}
        send -- "/quit\r"
    }
    timeout {exit 3}
    eof {exit 4}
}
expect {
    eof {exit [lindex [wait] 3]}
    timeout {exit 5}
}
END
echo 'PASS offline Forge launch and selection controls'
