"""Install the prepared OpenCode team only after native tasks and daily research are idle."""
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

RUNTIME = Path('/home/ubuntu/.agent-office-3d')
STAGED = Path('/opt/agent-office-3d/deploy/host-runner/opencode.json')
ACTIVE = Path('/opt/agent-office-host/config/opencode/opencode.json')
MARKER = RUNTIME / 'runner-maintenance'
PASSWORD = (RUNTIME / 'opencode-password').read_text().strip()
HEADERS = {'Authorization': 'Basic ' + base64.b64encode(('opencode:' + PASSWORD).encode()).decode()}
EXPECTED = hashlib.sha256(STAGED.read_bytes()).hexdigest()
ROLES = {'projetos', 'build', 'frontend', 'backend', 'qa', 'devops'}


def get(route, directory='/workspace'):
    url = 'http://127.0.0.1:14522' + route + '?' + urllib.parse.urlencode({'directory': directory})
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=20) as response:
        return json.load(response)


def counts():
    registry = json.loads((RUNTIME / 'workbench.json').read_text())
    directories = {'/workspace'} | {'/workspace/' + project['name'] for project in registry['projects']}
    active, pending = set(), set()
    for directory in directories:
        active.update(k for k, v in get('/session/status', directory).items() if v['type'] != 'idle')
        for route in ['/permission', '/question']:
            pending.update((route, request['id']) for request in get(route, directory))
    with urllib.request.urlopen('http://127.0.0.1:14521/api/ideas', timeout=10) as response:
        research = json.load(response)['status'] == 'researching'
    return len(active), len(pending), research


if '--check-only' in sys.argv:
    print('Active tasks, pending decisions, daily research:', counts(), flush=True)
    raise SystemExit(0)

last = None
while True:
    try:
        current = counts()
        if current != last:
            print('Waiting for idle (tasks, decisions, research):', current, flush=True)
            last = current
        if current != (0, 0, False):
            time.sleep(30)
            continue
        MARKER.write_text('Updating specialized team\n')
        os.chmod(MARKER, 0o600)
        time.sleep(17)
        if counts() != (0, 0, False):
            MARKER.unlink(missing_ok=True)
            time.sleep(30)
            continue
        if hashlib.sha256(STAGED.read_bytes()).hexdigest() != EXPECTED:
            raise RuntimeError('Prepared team changed; refusing deployment')
        prepared = json.loads(STAGED.read_text())
        if not ROLES.issubset(prepared['agent']):
            raise RuntimeError('Incomplete team configuration')
        backup = Path('/opt/agent-office-3d/backups/team-' + str(int(time.time())))
        backup.mkdir(mode=0o700, parents=True)
        shutil.copy2(ACTIVE, backup / 'opencode-before.json')
        temporary = ACTIVE.with_suffix('.team.tmp')
        temporary.write_text(json.dumps(prepared, ensure_ascii=False, indent=2) + '\n')
        temporary.chmod(0o644)
        stat = ACTIVE.stat()
        os.chown(temporary, stat.st_uid, stat.st_gid)
        temporary.replace(ACTIVE)
        subprocess.run(['systemctl', 'restart', 'agent-office-runner'], check=True)
        for _ in range(60):
            try:
                agents = get('/agent')
                if ROLES.issubset({agent['name'] for agent in agents}):
                    print('Specialized team activated with all prior tasks idle.', flush=True)
                    raise SystemExit(0)
            except (OSError, ValueError, KeyError):
                pass
            time.sleep(2)
        shutil.copy2(backup / 'opencode-before.json', ACTIVE)
        subprocess.run(['systemctl', 'restart', 'agent-office-runner'], check=True)
        raise RuntimeError('Team did not become ready; previous config restored')
    except (OSError, ValueError) as error:
        print('Runner unavailable; update deferred:', type(error).__name__, flush=True)
        time.sleep(30)
    finally:
        MARKER.unlink(missing_ok=True)
