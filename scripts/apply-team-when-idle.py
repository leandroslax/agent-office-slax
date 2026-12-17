"""Install the prepared OpenCode configuration (Central, team and AI Software House) when idle.

This replaces only the OpenCode agent/MCP configuration. It waits for every OpenCode
session, pending permission/question, daily research call and in-flight Software
House task to settle, then restarts agent-office-runner with a backup and rollback.
"""
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

RUNTIME = Path('/home/ubuntu/.agent-office-3d')
STAGED = Path('/opt/agent-office-3d/deploy/host-runner/opencode.json')
CATALOG = Path('/opt/agent-office-3d/shared/software-house.json')
MCP_SCRIPT = Path('/opt/agent-office-3d/deploy/host-runner/software-house-mcp.mjs')
TOKEN_FILE = RUNTIME / 'software-house-token'
ACTIVE = Path('/opt/agent-office-host/config/opencode/opencode.json')
MARKER = RUNTIME / 'runner-maintenance'
PASSWORD = (RUNTIME / 'opencode-password').read_text().strip()
HEADERS = {'Authorization': 'Basic ' + base64.b64encode(('opencode:' + PASSWORD).encode()).decode()}
EXPECTED = hashlib.sha256(STAGED.read_bytes()).hexdigest()
COMPANY = {agent['id'] for agent in json.loads(CATALOG.read_text())['agents']}
TEAM = {'projetos', 'build', 'frontend', 'backend', 'qa', 'devops'}
ROLES = COMPANY | TEAM


def get(route, directory='/workspace'):
    url = 'http://127.0.0.1:14522' + route + '?' + urllib.parse.urlencode({'directory': directory})
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=20) as response:
        return json.load(response)


def software_house_tasks():
    try:
        with urllib.request.urlopen('http://127.0.0.1:14521/api/software-house', timeout=10) as response:
            data = json.load(response)
        if not data.get('enabled'):
            return 0
        return sum(1 for task in (data.get('state') or {}).get('tasks', []) if task.get('status') == 'in_progress')
    except urllib.error.HTTPError as error:
        if error.code in (404, 503):
            return 0
        raise
    except urllib.error.URLError:
        return 0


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
    return len(active), len(pending), research, software_house_tasks()


if '--check-only' in sys.argv:
    print('Active sessions, pending decisions, daily research, Software House tasks:', counts(), flush=True)
    raise SystemExit(0)

if '--check-only' not in sys.argv and os.geteuid() != 0:
    print('Run this installer with sudo: sudo python3 scripts/apply-team-when-idle.py', flush=True)
    raise SystemExit(1)

last = None
while True:
    try:
        current = counts()
        if current != last:
            print('Waiting for idle (sessions, decisions, research, company tasks):', current, flush=True)
            last = current
        if current != (0, 0, False, 0):
            time.sleep(30)
            continue
        MARKER.write_text('Updating AI Software House configuration\n')
        os.chmod(MARKER, 0o600)
        time.sleep(17)
        if counts() != (0, 0, False, 0):
            MARKER.unlink(missing_ok=True)
            time.sleep(30)
            continue
        if hashlib.sha256(STAGED.read_bytes()).hexdigest() != EXPECTED:
            raise RuntimeError('Prepared configuration changed; refusing deployment')
        prepared = json.loads(STAGED.read_text())
        if not ROLES.issubset(prepared['agent']):
            raise RuntimeError('Incomplete Central/team/Software House agent configuration')
        mcp = (prepared.get('mcp') or {}).get('softwarehouse') or {}
        if mcp.get('type') != 'local' or not mcp.get('command') or not MCP_SCRIPT.exists():
            raise RuntimeError('Software House MCP configuration is incomplete')
        if not TOKEN_FILE.exists() or len(TOKEN_FILE.read_text().strip()) < 32:
            raise RuntimeError('Software House local token is missing; deploy and start the Office service first')
        backup = Path('/opt/agent-office-3d/backups/software-house-' + str(int(time.time())))
        backup.mkdir(mode=0o700, parents=True)
        shutil.copy2(ACTIVE, backup / 'opencode-before.json')
        temporary = ACTIVE.with_suffix('.software-house.tmp')
        temporary.write_text(json.dumps(prepared, ensure_ascii=False, indent=2) + '\n')
        temporary.chmod(0o644)
        stat = ACTIVE.stat()
        os.chown(temporary, stat.st_uid, stat.st_gid)
        temporary.replace(ACTIVE)
        subprocess.run(['systemctl', 'restart', 'agent-office-runner'], check=True)
        for _ in range(75):
            try:
                agents = get('/agent')
                if ROLES.issubset({agent['name'] for agent in agents}):
                    print('AI Software House configuration activated with all prior work idle.', flush=True)
                    raise SystemExit(0)
            except (OSError, ValueError, KeyError):
                pass
            time.sleep(2)
        shutil.copy2(backup / 'opencode-before.json', ACTIVE)
        subprocess.run(['systemctl', 'restart', 'agent-office-runner'], check=True)
        raise RuntimeError('Software House configuration did not become ready; previous config restored')
    except (OSError, ValueError) as error:
        print('Runner unavailable; update deferred:', type(error).__name__, flush=True)
        time.sleep(30)
    finally:
        MARKER.unlink(missing_ok=True)
