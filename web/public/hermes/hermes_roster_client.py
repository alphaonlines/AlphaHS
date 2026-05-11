#!/usr/bin/env python3
import argparse, hashlib, json, os, platform, re, secrets, shutil, socket, subprocess, sys, time, urllib.request, urllib.error
from pathlib import Path

BASE = Path.home() / '.hermes' / 'roster-client'
CONFIG = BASE / 'config.json'
LOG = Path.home() / '.hermes' / 'logs' / 'roster-client.log'

SENSITIVE_KEYS = r'(?:authorization|api[_-]?key|access[_-]?token|refresh[_-]?token|agent[_-]?token|pair[_-]?code|pairCode|token|password|secret|cookie|private[_-]?key)'

def log(msg):
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with LOG.open('a', encoding='utf-8') as f:
        f.write(time.strftime('%Y-%m-%d %H:%M:%S ') + str(msg).replace('\n',' ')[:4000] + '\n')

def req(method, url, data=None, token=None, timeout=30):
    body = None if data is None else json.dumps(data).encode()
    headers = {'Content-Type': 'application/json', 'User-Agent': 'wolf-hermes-roster-client/0.5.3'}
    if token: headers['Authorization'] = 'Bearer ' + token
    r = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=timeout) as resp:
            text = resp.read().decode('utf-8', 'replace')
            return json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        text = e.read().decode('utf-8', 'replace')[:1000]
        raise RuntimeError(f'HTTP {e.code} from {url}: {text}')

def run_cmd(cmd, timeout=10):
    try:
        return subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout).stdout.strip()
    except Exception as e:
        return ''

def find_hermes():
    candidates = [shutil.which('hermes'), str(Path.home() / '.local/bin/hermes'), str(Path.home() / '.hermes/hermes-agent/venv/bin/hermes')]
    for c in candidates:
        if c and Path(c).exists() and os.access(c, os.X_OK):
            return c
    return 'hermes'

def local_ips():
    ips = set()
    try:
        for item in socket.getaddrinfo(socket.gethostname(), None):
            ip = item[4][0]
            if ':' not in ip and not ip.startswith('127.'):
                ips.add(ip)
    except Exception:
        pass
    ip_out = run_cmd(['sh','-c', "ip -o -4 addr show 2>/dev/null | awk '{print $2, $4}'"], timeout=5)
    interfaces = []
    for line in ip_out.splitlines()[:20]:
        parts = line.split()
        if len(parts) >= 2:
            interfaces.append({'name': parts[0], 'ipv4': parts[1]})
            if not parts[1].startswith('127.'):
                ips.add(parts[1].split('/')[0])
    return {'localIps': sorted(ips)[:20], 'interfaces': interfaces[:20]}

def wireguard_status():
    wg = shutil.which('wg')
    wgquick = shutil.which('wg-quick')
    if not wg:
        return {'installed': False, 'wgQuickInstalled': bool(wgquick), 'interfaces': []}
    names = run_cmd([wg, 'show', 'interfaces'], timeout=5).split()
    interfaces = []
    for name in names[:8]:
        if not name.replace('_','').replace('-','').isalnum():
            continue
        interfaces.append({
            'name': name,
            'publicKey': run_cmd([wg, 'show', name, 'public-key'], timeout=5)[:120],
            'listenPort': run_cmd([wg, 'show', name, 'listen-port'], timeout=5)[:20],
            'ipv4': run_cmd(['sh','-c', 'ip -o -4 addr show dev "$1" 2>/dev/null | awk \'{print $4}\' | paste -sd, -', 'sh', name], timeout=5)[:200]
        })
    return {'installed': True, 'wgQuickInstalled': bool(wgquick), 'interfaces': interfaces}

def system_info():
    hermes_cmd = find_hermes()
    hv = run_cmd([hermes_cmd, '--version'], timeout=10) or 'unknown'
    return {
        'hostname': socket.gethostname(),
        'platform': sys.platform,
        'osRelease': platform.platform(),
        'python': platform.python_version(),
        'hermesVersion': hv,
        'hermesCommand': hermes_cmd,
    }

def capabilities():
    caps = ['task.execute', 'outbound.relay', 'inventory.report']
    if shutil.which('wg'):
        caps.append('wireguard.status')
    if shutil.which('wg-quick'):
        caps.append('wireguard.quick')
    return caps

def save_config(c):
    BASE.mkdir(parents=True, exist_ok=True)
    CONFIG.write_text(json.dumps(c, indent=2), encoding='utf-8')
    os.chmod(CONFIG, 0o600)

def load_config():
    c = json.loads(CONFIG.read_text(encoding='utf-8'))
    c['server_url'] = normalize_server_url(c.get('server_url'))
    return c

def normalize_server_url(server):
    server = str(server or '').rstrip('/')
    insecure_ok = os.environ.get('WOLF_HERMES_ALLOW_INSECURE_HTTP') == '1'
    local_http = server.startswith('http://127.0.0.1') or server.startswith('http://localhost')
    if not (server.startswith('https://') or local_http or (insecure_ok and server.startswith('http://'))):
        raise RuntimeError('Server URL must use https://. Set WOLF_HERMES_ALLOW_INSECURE_HTTP=1 only for trusted local development.')
    return server

def new_agent_token():
    return secrets.token_urlsafe(32)

def sha256_hex(value):
    return hashlib.sha256(str(value).encode()).hexdigest()

def pair(args):
    server = normalize_server_url(args.server)
    payload = {
        'pairCode': args.pair_code,
        'displayName': args.display_name or args.name or socket.gethostname(),
        'systemInfo': system_info(),
        'networkInfo': local_ips(),
        'wireguardStatus': wireguard_status(),
        'capabilities': capabilities(),
    }
    out = req('POST', server + '/api/hermes/agents/enroll', payload, timeout=30)
    cfg = {
        'server_url': server,
        'agent_id': out['agentId'],
        'agent_token': out['token'],
        'display_name': payload['displayName'],
        'poll_interval_seconds': int(out.get('pollIntervalSeconds') or 5),
        'heartbeat_interval_seconds': int(out.get('heartbeatIntervalSeconds') or 30),
        'hermes_command': payload['systemInfo'].get('hermesCommand') or find_hermes(),
        'task_timeout_seconds': 3600,
    }
    save_config(cfg)
    print('Paired agent:', out['agentId'], 'approved:', out.get('approved'))

def request_access(args):
    server = normalize_server_url(args.server)
    display_name = args.display_name or args.name or socket.gethostname()
    agent_token = new_agent_token()
    payload = {
        'displayName': display_name,
        'role': args.role or 'request-access relay agent',
        'tags': [x.strip() for x in (args.tags or '').split(',') if x.strip()],
        'agentTokenHash': sha256_hex(agent_token),
        'agentTokenLastFour': agent_token[-4:],
        'systemInfo': system_info(),
        'networkInfo': local_ips(),
        'wireguardStatus': wireguard_status(),
        'capabilities': capabilities(),
    }
    out = req('POST', server + '/api/hermes/join-requests', payload, timeout=30)
    pending = {
        'server_url': server,
        'request_id': out['requestId'],
        'request_token': out['requestToken'],
        'agent_token': agent_token,
        'display_name': display_name,
        'poll_interval_seconds': int(out.get('pollIntervalSeconds') or 5),
        'heartbeat_interval_seconds': 30,
        'hermes_command': payload['systemInfo'].get('hermesCommand') or find_hermes(),
        'task_timeout_seconds': 3600,
        'pending_join_request': True,
    }
    save_config(pending)
    print('Join request submitted:', out['requestId'])
    if args.wait:
        wait_for_approval(args, pending)
    else:
        print('Waiting for admin approval. Poll with: hermes_roster_client.py wait')

def wait_for_approval(args, c=None):
    c = c or load_config()
    deadline = time.time() + int(getattr(args, 'timeout', 1800) or 1800)
    while True:
        out = req('POST', c['server_url'] + '/api/hermes/join-requests/' + c['request_id'] + '/status', {'requestToken': c['request_token']}, timeout=30)
        status = out.get('status')
        if status == 'approved':
            cfg = {
                'server_url': c['server_url'],
                'agent_id': out['agentId'],
                'agent_token': c['agent_token'],
                'display_name': c.get('display_name') or socket.gethostname(),
                'poll_interval_seconds': int(out.get('pollIntervalSeconds') or 5),
                'heartbeat_interval_seconds': int(out.get('heartbeatIntervalSeconds') or 30),
                'hermes_command': c.get('hermes_command') or find_hermes(),
                'task_timeout_seconds': int(c.get('task_timeout_seconds', 3600)),
            }
            save_config(cfg)
            heartbeat_once(cfg)
            print('Approved and paired agent:', out['agentId'])
            return
        if status in ('denied','expired'):
            raise SystemExit('Join request ' + status + '.')
        if time.time() >= deadline:
            raise SystemExit('Timed out waiting for approval. The join request is still pending unless it expired.')
        time.sleep(int(c.get('poll_interval_seconds', 5)))

def heartbeat_once(c, status='online'):
    req('POST', c['server_url'] + '/api/hermes/agents/' + c['agent_id'] + '/heartbeat', {
        'status': status,
        'systemInfo': system_info(),
        'networkInfo': local_ips(),
        'wireguardStatus': wireguard_status(),
        'capabilities': capabilities(),
    }, c['agent_token'], timeout=20)

def sanitize_output(text, limit=80000):
    text = str(text or '')
    text = re.sub(r'(?i)(Bearer\s+)[A-Za-z0-9._~+/\-]+=*', r'\1[REDACTED]', text)
    text = re.sub(r'(?i)([\"\']?' + SENSITIVE_KEYS + r'[\"\']?\s*[:=]\s*[\"\']?)([^\"\'\s,;}]{6,})([\"\']?)', r'\1[REDACTED]\3', text)
    text = re.sub(r'(?i)(--pair-code\s+)\S+', r'\1[REDACTED]', text)
    text = re.sub(r'(?i)(PAIR_CODE\s*=\s*)\S+', r'\1[REDACTED]', text)
    return text[-limit:]

def run_task(c, task):
    uuid = task['taskUuid']
    req('POST', c['server_url'] + '/api/hermes/agents/' + c['agent_id'] + '/tasks/' + uuid + '/event', {'type':'running','text':'Task started.'}, c['agent_token'], timeout=20)
    started = time.time()
    try:
        task_dir = BASE / 'tasks'; task_dir.mkdir(parents=True, exist_ok=True)
        prompt_file = task_dir / (uuid + '.prompt.txt')
        prompt_file.write_text(task.get('prompt') or '', encoding='utf-8')
        cmd = [c.get('hermes_command') or find_hermes(), 'chat', '-Q', '-q', prompt_file.read_text(encoding='utf-8')]
        p = subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=int(c.get('task_timeout_seconds',3600)))
        output = (p.stdout or '') + (('\nSTDERR:\n' + p.stderr) if p.stderr else '')
        payload = {'durationMs': int((time.time()-started)*1000)}
        if p.returncode == 0:
            payload['responseText'] = sanitize_output(output)
            req('POST', c['server_url'] + '/api/hermes/agents/' + c['agent_id'] + '/tasks/' + uuid + '/complete', payload, c['agent_token'], timeout=60)
        else:
            payload['errorText'] = sanitize_output(output, 4000)
            req('POST', c['server_url'] + '/api/hermes/agents/' + c['agent_id'] + '/tasks/' + uuid + '/fail', payload, c['agent_token'], timeout=60)
    except Exception as e:
        req('POST', c['server_url'] + '/api/hermes/agents/' + c['agent_id'] + '/tasks/' + uuid + '/fail', {'errorText': str(e), 'durationMs': int((time.time()-started)*1000)}, c['agent_token'], timeout=60)

def run(args):
    c = load_config(); last_hb = 0
    while True:
        try:
            if time.time() - last_hb > int(c.get('heartbeat_interval_seconds',30)):
                heartbeat_once(c); last_hb = time.time()
            out = req('POST', c['server_url'] + '/api/hermes/agents/' + c['agent_id'] + '/tasks/poll', {}, c['agent_token'], timeout=35)
            if out.get('task'):
                run_task(c, out['task'])
        except Exception as e:
            log('loop error: ' + str(e))
            time.sleep(min(int(c.get('poll_interval_seconds',5)) * 2, 60))
        time.sleep(int(c.get('poll_interval_seconds',5)))

def status(args):
    if not CONFIG.exists():
        print('Not paired.'); return
    c = load_config()
    print(json.dumps({k: ('[REDACTED]' if 'token' in k.lower() else v) for k,v in c.items()}, indent=2))
    print(json.dumps({'systemInfo': system_info(), 'networkInfo': local_ips(), 'wireguardStatus': wireguard_status(), 'capabilities': capabilities()}, indent=2))

def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest='cmd', required=True)
    sp = sub.add_parser('pair')
    sp.add_argument('--server', required=True)
    sp.add_argument('--pair-code', required=True)
    sp.add_argument('--display-name')
    sp.add_argument('--name')
    rp = sub.add_parser('request')
    rp.add_argument('--server', required=True)
    rp.add_argument('--display-name')
    rp.add_argument('--name')
    rp.add_argument('--role')
    rp.add_argument('--tags', default='')
    rp.add_argument('--wait', action='store_true')
    rp.add_argument('--timeout', type=int, default=1800)
    wp = sub.add_parser('wait')
    wp.add_argument('--timeout', type=int, default=1800)
    sub.add_parser('run')
    sub.add_parser('status')
    sub.add_parser('heartbeat')
    a = p.parse_args()
    if a.cmd == 'pair': pair(a)
    elif a.cmd == 'request': request_access(a)
    elif a.cmd == 'wait': wait_for_approval(a)
    elif a.cmd == 'run': run(a)
    elif a.cmd == 'heartbeat': heartbeat_once(load_config()); print('heartbeat ok')
    elif a.cmd == 'status': status(a)
if __name__ == '__main__': main()
