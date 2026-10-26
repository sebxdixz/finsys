#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
bank_sync_venv="${XDG_CACHE_HOME:-$HOME/.cache}/finsys/santander-venv"
if [[ ! -x "$bank_sync_venv/bin/python3" ]]; then
  python3 -m venv "$bank_sync_venv" 2>/dev/null || true
fi
if ! "$bank_sync_venv/bin/python3" -c 'import fintself, dotenv' >/dev/null 2>&1; then
  python3 -m pip --python "$bank_sync_venv/bin/python3" install -r bank-sync/requirements.txt
fi
if [[ "${1:-}" == "--setup" ]]; then
  "$bank_sync_venv/bin/python3" -m playwright install chromium
  exit 0
fi
exec "$bank_sync_venv/bin/python3" bank-sync/santander.py "$@"
