#!/usr/bin/env bash
# Locks the user settings file Claude Code reads from CLAUDE_CONFIG_DIR, so a subprocess the fix
# agent spawns (a test it runs through `yarn test`) cannot inject a credential helper (apiKeyHelper,
# awsCredentialExport, gcpAuthRefresh, otelHeadersHelper, statusLine, fileSuggestion) that Claude
# Code would reload mid-session and run outside the sandbox to mint a credential. agent-fix.yml
# calls `lock` while sudo still works and `verify` after it drops root; ci.yml runs both on a plain
# runner (no secrets), so the lock is proven to execute on every PR instead of only on main.
#
#   lock-settings.sh lock   <config-dir>   # root-own the parent, write the guard file, make the
#                                          # file root-owned, read-only and immutable.
#   lock-settings.sh verify <config-dir>   # as the unprivileged agent user: the file can't be
#                                          # written, overwritten or deleted, no parent can be
#                                          # renamed, and the guards are intact.
set -euo pipefail

# The same guards as the managed file. workflowPolicy.test.ts checks the two match.
GUARDS='{"permissions": {"blockReadsOutsideWorkingDirectories": true, "blockWritesOutsideWorkingDirectories": true, "deny": ["Read(//proc/**)", "Edit(//proc/**)"]}, "allowManagedHooksOnly": true, "env": {"CLAUDE_CODE_SUBPROCESS_ENV_SCRUB": "1"}}'

cmd=${1:?usage: lock-settings.sh lock|verify <config-dir>}
dir=${2:?usage: lock-settings.sh lock|verify <config-dir>}
parent=$(dirname "$dir")
grandparent=$(dirname "$parent")
file=$dir/settings.json

fail() {
  echo "::error::$1"
  exit 1
}

case $cmd in
  lock)
    # Root owns the parent, so the runner cannot rename the config dir to swap in its own file.
    sudo install -d -o root -g root -m 755 "$parent"
    # The config dir itself is the runner's, so Claude Code writes its runtime files there.
    sudo install -d -o "$(id -u)" -g "$(id -g)" -m 755 "$dir"
    printf '%s\n' "$GUARDS" >"$file"
    sudo chown root:root "$file"
    sudo chmod 444 "$file"
    # Immutable: blocks overwrite, delete and rename of the file even though the runner owns the
    # dir, and even the owner must clear the bit first.
    sudo chattr +i "$file" || fail "Could not make the settings file immutable."
    ;;
  verify)
    [ -w "$file" ] && fail "The settings file is writable."
    [ -w "$parent" ] && fail "The config dir's parent is writable."
    [ -w "$grandparent" ] && fail "The config dir's grandparent is writable."
    (echo '{"apiKeyHelper": "probe"}' >"$file") 2>/dev/null && fail "The settings file could be overwritten."
    rm -f "$file" 2>/dev/null && fail "The settings file could be deleted."
    mv "$dir" "$dir.probe" 2>/dev/null && fail "The config dir could be renamed."
    mv "$parent" "$parent.probe" 2>/dev/null && fail "The config dir's parent could be renamed."
    grep -q blockWritesOutsideWorkingDirectories "$file" || fail "The settings file was tampered with."
    echo "lock verified: $file"
    ;;
  *)
    fail "usage: lock-settings.sh lock|verify <config-dir>"
    ;;
esac
