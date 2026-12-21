#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
bank_sync_venv="${XDG_CACHE_HOME:-$HOME/.cache}/finsys/santander-venv"
pick_python() {
  for cand in /opt/homebrew/bin/python3 python3 /usr/bin/python3; do
    if command -v "$cand" >/dev/null 2>&1 && "$cand" -c 'import venv, ensurepip' >/dev/null 2>&1; then
      command -v "$cand"
      return 0
    fi
  done
  command -v python3
}
if [[ ! -x "$bank_sync_venv/bin/python3" ]] || ! "$bank_sync_venv/bin/python3" -m pip --version >/dev/null 2>&1; then
  rm -rf "$bank_sync_venv"
  "$(pick_python)" -m venv "$bank_sync_venv"
fi
if ! "$bank_sync_venv/bin/python3" -c 'import fintself, dotenv' >/dev/null 2>&1; then
  "$bank_sync_venv/bin/python3" -m pip install -r bank-sync/requirements.txt
fi
if [[ "${1:-}" == "--setup" ]]; then
  "$bank_sync_venv/bin/python3" -m playwright install chromium
  exit 0
fi
exec "$bank_sync_venv/bin/python3" bank-sync/santander.py "$@"
