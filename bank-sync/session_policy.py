"""Persistent local login policy. This module never accesses the bank."""
import json
import os
import time
from pathlib import Path

STATE_DIR = Path(os.environ.get('XDG_STATE_HOME', str(Path.home() / '.local/state'))) / 'finsys/santander'
LOGIN_COOLDOWN = 24 * 60 * 60


class SessionRequired(Exception):
    pass


def read_state(directory=STATE_DIR):
    path = directory / 'policy.json'
    if not path.exists():
        return {'paused': True, 'last_login_at': None}
    return json.loads(path.read_text())


def save_state(state, directory=STATE_DIR):
    directory.mkdir(parents=True, mode=0o700, exist_ok=True)
    os.chmod(directory, 0o700)
    path = directory / 'policy.json'
    with open(path, 'w', opener=lambda name, flags: os.open(name, flags, 0o600)) as handle:
        json.dump(state, handle)
    os.chmod(path, 0o600)


def pause(directory=STATE_DIR, now=None):
    state = read_state(directory)
    state.update(paused=True, last_login_at=now if now is not None else time.time())
    save_state(state, directory)


def reserve_login(explicit=False, directory=STATE_DIR, now=None):
    now = now if now is not None else time.time()
    state = read_state(directory)
    if not explicit:
        raise SessionRequired('explicit_login_required')
    if state.get('last_login_at') is not None and now - state['last_login_at'] < LOGIN_COOLDOWN:
        raise SessionRequired('local_login_cooldown')
    # Reserve before contacting the bank, including failures or interrupted runs.
    save_state({'paused': False, 'last_login_at': now}, directory)
