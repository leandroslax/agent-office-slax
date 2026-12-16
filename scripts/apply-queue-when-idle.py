"""One-shot deployment drain. Never stops an active or approval-blocked OpenCode task."""
import base64
import json
import os
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HOME = Path('/home/ubuntu/.agent-office-3d')
COMPOSE = '/opt/agent-office-3d/compose.ec2.yaml'
MARKER = HOME / 'runner-maintenance'
PASSWORD = (HOME / 'opencode-password').read_text().strip()
HEADERS = {'Authorization': 'Basic ' + base64.b64encode(('opencode:' + PASSWORD).encode()).decode()}


def get(route, project=None):
    url = 'http://127.0.0.1:14522' + route
    if project is not None:
        url += '?' + urllib.parse.urlencode({'directory': '/workspace/' + project})
    with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=20) as response:
        return json.load(response)


def counts():
    registry = json.loads((HOME / 'workbench.json').read_text())
    active = pending = 0
    for project in registry['projects']:
        states = get('/session/status', project['name'])
        active += sum(state['type'] != 'idle' for state in states.values())
        pending += len(get('/permission', project['name'])) + len(get('/question', project['name']))
    return active, pending


if '--check-only' in sys.argv:
    print('Active sessions and pending approvals/questions:', counts(), flush=True)
    raise SystemExit(0)

last = None
while True:
    try:
        current = counts()
        if current != last:
            print('Waiting for idle; active and pending:', current, flush=True)
            last = current
        if current != (0, 0):
            time.sleep(30)
            continue
        # Block new web prompts, drain in-flight 15-second gateway requests, recheck.
        MARKER.write_text('Updating NVIDIA queue\n')
        os.chmod(MARKER, 0o600)
        time.sleep(17)
        if counts() != (0, 0):
            MARKER.unlink(missing_ok=True)
            time.sleep(30)
            continue
        cmd = ['docker', 'compose', '-p', 'agent-office-3d', '-f', COMPOSE]
        config = json.loads(subprocess.check_output(cmd + ['config', '--format', 'json']))
        if config['services']['opencode']['image'] != 'agent-office-3d:opencode-queue-1.19.6':
            raise RuntimeError('Prepared runner image changed; refusing deployment')
        subprocess.run(cmd + ['up', '-d', '--no-deps', '--no-build', 'opencode'], check=True)
        for _ in range(60):
            try:
                config = get('/config', 'validacao-web-chat')
                if config['provider']['nvidia']['options']['baseURL'] == 'http://127.0.0.1:4097/v1':
                    print('NVIDIA queue activated after all tasks completed.', flush=True)
                    raise SystemExit(0)
            except (OSError, ValueError, KeyError):
                pass
            time.sleep(2)
        raise RuntimeError('Runner did not become ready after update')
    except (OSError, ValueError) as error:
        print('Runner unavailable; deployment deferred:', type(error).__name__, flush=True)
        time.sleep(30)
    finally:
        MARKER.unlink(missing_ok=True)
