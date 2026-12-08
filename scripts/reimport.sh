#!/bin/sh
# Reimport teal plays for one or more users (handle or DID). Lives on prod as
# /usr/local/bin/reimport:
#   ssh -t root@teal.town reimport treethought.xyz
#   ssh -t root@teal.town reimport @alice.bsky.social did:plc:abc123
# Safe to re-run: plays already stored are skipped. Refreshes stats and drops
# each user's cached wrapped page so it rebuilds. `-t` gives a live spinner;
# without it each step is still logged as it starts and finishes.
set -e
[ $# -gt 0 ] || { echo "usage: reimport <handle-or-did>..." >&2; exit 1; }
tty=; [ -t 2 ] && tty=-t
for who in "$@"; do
  who=${who#@}
  case $who in
    did:*) did=$who ;;
    *) did=$(curl -fsS "https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=$who" | jq -r .did) || true ;;
  esac
  case $did in did:*) ;; *) echo "could not resolve $who" >&2; continue ;; esac
  echo "reimporting $who ($did)"
  docker exec $tty pds-api-1 /app/import_scrobbles "$did"
done
