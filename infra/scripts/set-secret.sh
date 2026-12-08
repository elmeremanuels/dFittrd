#!/usr/bin/env bash
# Put one secret into an env file on the server without it passing through a chat, a log or the shell history.
#
#   sudo curtain-set-secret /etc/curtain/curtain.env SHOPIFY_API_SECRET
#
# Asks for the value with the echo off (paste, then Enter), replaces the KEY= line or appends it, and keeps the file's
# owner and mode. Prints only the key name and the length of the value, never the value.
set -euo pipefail

file="${1:-}"
key="${2:-}"
if [ -z "$file" ] || [ -z "$key" ]; then
  echo "usage: curtain-set-secret <env file> <KEY>" >&2
  exit 2
fi
case "$key" in
  *[!A-Z0-9_]* | [0-9]*) echo "curtain-set-secret: KEY must be A-Z, 0-9 and _ (got ${#key} characters, not shown in case a value was typed there)" >&2; exit 2 ;;
esac
if [ ! -f "$file" ]; then
  install -m 640 -o root -g deploy /dev/null "$file"
fi

printf 'Value for %s (input hidden, then Enter): ' "$key" >&2
IFS= read -rs value
printf '\n' >&2
# A pasted value often carries a trailing newline or spaces; the env files hold one line per key.
value="${value#"${value%%[![:space:]]*}"}"
value="${value%"${value##*[![:space:]]}"}"
if [ -z "$value" ]; then
  echo "curtain-set-secret: empty value, nothing changed" >&2
  exit 1
fi
case "$value" in
  *$'\n'* | *'#'*) echo "curtain-set-secret: the value contains a newline or '#', nothing changed" >&2; exit 1 ;;
esac

tmp="$(mktemp "${file}.XXXXXX")"
trap 'rm -f "$tmp"' EXIT
chmod --reference="$file" "$tmp"
chown --reference="$file" "$tmp"
KEY="$key" VALUE="$value" awk '
  BEGIN { k = ENVIRON["KEY"]; v = ENVIRON["VALUE"]; done = 0 }
  index($0, k "=") == 1 { if (!done) { print k "=" v; done = 1 } ; next }
  { print }
  END { if (!done) print k "=" v }
' "$file" >"$tmp"
mv "$tmp" "$file"
trap - EXIT
echo "curtain-set-secret: $key set in $file (${#value} characters)" >&2
