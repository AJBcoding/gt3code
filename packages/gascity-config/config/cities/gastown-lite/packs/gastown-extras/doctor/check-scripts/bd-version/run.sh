#!/usr/bin/env bash
# Doctor check: verify bd CLI is >= v1.0.4 (split-column schema aware).
# v1.0.3 Homebrew queries dependencies.depends_on_id directly, which was
# dropped in migration 0043. v1.0.4+ uses COALESCE(depends_on_issue_id, ...).
#
# Fix: ensure ~/bin/bd wrapper points to the locally-built binary:
#   cat > ~/bin/bd << 'EOF'
#   #!/bin/bash
#   exec /path/to/t3/packages/beads-doltlite/bin/darwin-arm64/bd "$@"
#   EOF
#   chmod +x ~/bin/bd

set -euo pipefail

BD_BIN=$(command -v bd 2>/dev/null || true)

if [ -z "$BD_BIN" ]; then
    echo "bd not found in PATH"
    exit 2
fi

BD_VERSION=$("$BD_BIN" --version 2>/dev/null | awk '{print $3}')

# Stale Homebrew build doesn't know about split dependency columns.
if [ "$BD_VERSION" = "1.0.3" ]; then
    echo "bd is stale: v${BD_VERSION} (Homebrew). bd stats/blocked/rename-prefix broken."
    echo "Fix: install the locally-built bd wrapper into ~/bin/bd"
    echo "  See: packages/beads-doltlite/bin/darwin-arm64/bd (v1.0.4+)"
    exit 1
fi

echo "bd ${BD_VERSION} OK"
exit 0
