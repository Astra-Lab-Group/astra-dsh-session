#!/usr/bin/env bash
# Prepare the executor image's Guix for use: start the daemon, then authorise the
# substitute servers it ships.
#
# Both steps exist because of measured failures, and both belong here rather than
# repeated in each workflow:
#
#   * The daemon is started by hand because the image does not run one, and
#     `--substitute-urls` is passed explicitly rather than inherited.
#   * The ACL is authorised because the image ships Guix without one, so every
#     substitute is rejected as unauthenticated and the job silently compiles
#     instead. That failure reads as a slow build, not a configuration fault.
#
# The mirror list matters more than it looks. This project's package manager comes
# from the organisation's channel, which the official servers cannot substitute; it
# is one of the mirrors in this list that carries it. Narrowing the list to
# `ci.guix.gnu.org` makes pnpm build from source, which fills the runner's disk and
# fails with `No space left on device` far from the cause - measured on the repo
# this script came from. So every source below stays; only the ORDER changed.
#
# Order is the fix for a measured failure on GitHub-hosted runners (overseas):
# sjtug used to lead, so every store path asked it first, and its TLS session
# died mid-transfer on a long install - `guix substitute: error: TLS error in
# procedure 'read_from_session_record_port': Decryption has failed` - which kills
# the whole substitute process instead of falling through to the next URL. Three
# runs failed at the same spot (77%, 89.8%). Official servers now lead because
# that is where the runner is; domestic mirrors follow as fallbacks, and nonguix
# stays in the list because no Guix server carries its kernel.
#
# OVERRIDE without a code change: set the repository Actions variable
# SUBSTITUTE_URLS (the workflow forwards it here; an unset or empty variable
# falls back to this default).
#
# Idempotent: an existing socket is reused, and authorising a key twice is a no-op.
set -euo pipefail

SUBS="${SUBSTITUTE_URLS:-https://hydra-guix-129.guix.gnu.org https://bordeaux.guix.gnu.org https://ci.guix.gnu.org https://mirror.sjtu.edu.cn/guix/ https://substitutes.nonguix.org https://mirrors.sjtug.sjtu.edu.cn/guix https://mirrors.sjtug.sjtu.edu.cn/guix-bordeaux}"

if [ ! -S /var/guix/daemon-socket/socket ]; then
    guix-daemon --build-users-group=guixbuild --substitute-urls="$SUBS" \
        >/tmp/guix-daemon.log 2>&1 < /dev/null &
fi

for _ in $(seq 1 30); do
    [ -S /var/guix/daemon-socket/socket ] && break
    sleep 1
done

if [ ! -S /var/guix/daemon-socket/socket ]; then
    echo "the Guix daemon did not create its socket" >&2
    tail -20 /tmp/guix-daemon.log >&2 || true
    exit 1
fi

for key in /gnu/store/*-guix-[0-9]*/share/guix/*.pub; do
    [ -f "$key" ] || continue
    guix archive --authorize < "$key"
done
