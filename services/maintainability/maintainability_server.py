#!/usr/bin/env python3
from __future__ import annotations
import argparse, json, os, pathlib, subprocess, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

sys.path.insert(0, '/usr/local/lib/cyberdeck')
from maintainability_lib import load_config, refresh_all

VERSION = '1.0.0'
MARKER = 'CYBERDECK_MAINTAINABILITY_FOUNDATION_V1'
MAX_BODY = 16 * 1024
ACTION_LOCK = threading.Lock()


def read_json(path: pathlib.Path, default):
    try:
        return json.loads(path.read_text(encoding='utf-8'))
    except Exception:
        return default


class Handler(BaseHTTPRequestHandler):
    server_version = 'CyberdeckMaintainability/1.0'
    def log_message(self, fmt, *args):
        sys.stderr.write('maintainability-api %s %s\n' % (self.address_string(), fmt % args))

    @property
    def cfg(self):
        return self.server.cfg

    def client_ip(self):
        forwarded = self.headers.get('X-Cyberdeck-Client-IP', '').strip()
        return forwarded or self.client_address[0]

    def local_client(self):
        ip = self.client_ip()
        return ip in {'127.0.0.1', '::1', 'localhost'} or ip.startswith('127.')

    def send_json(self, status, data):
        payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(payload)

    def state(self, name, default):
        return read_json(pathlib.Path(self.cfg['state_root']) / name, default)

    def do_GET(self):
        path = urlparse(self.path).path
        if path in {'/api/health', '/api/status'}:
            manifest = self.state('release-manifest.json', {})
            routes = self.state('route-registry.json', {})
            releases = self.state('installed-releases.json', {})
            assets = self.state('asset-report.json', {})
            latest_audit = self.state('audits/latest.json', {})
            latest_browser = self.state('browser-tests/latest.json', {})
            self.send_json(200, {
                'ok': True, 'version': VERSION, 'marker': MARKER,
                'local_actions': self.local_client(),
                'manifest': manifest,
                'summary': {
                    'routes': routes.get('route_count', 0),
                    'header_drift': len(routes.get('header_drift', [])),
                    'managed_releases': len(releases.get('managed', [])),
                    'legacy_rollback_points': len(releases.get('legacy_rollback_points', [])),
                    'obsolete_candidates': assets.get('candidate_count', 0),
                    'latest_audit_ok': latest_audit.get('ok'),
                    'latest_browser_ok': latest_browser.get('ok'),
                }
            })
            return
        mapping = {
            '/api/routes': ('route-registry.json', {}),
            '/api/releases': ('installed-releases.json', {}),
            '/api/manifest': ('release-manifest.json', {}),
            '/api/design': ('design-registry.json', {}),
            '/api/assets': ('asset-report.json', {}),
            '/api/audit': ('audits/latest.json', {}),
            '/api/browser-tests': ('browser-tests/latest.json', {}),
        }
        if path in mapping:
            name, default = mapping[path]
            self.send_json(200, self.state(name, default))
            return
        self.send_json(404, {'ok': False, 'error': 'not_found'})

    def do_POST(self):
        path = urlparse(self.path).path
        if not self.local_client():
            self.send_json(403, {'ok': False, 'error': 'local_only', 'message': 'Maintenance actions are available only on the Pi display.'})
            return
        length = int(self.headers.get('Content-Length', '0') or '0')
        if length > MAX_BODY:
            self.send_json(413, {'ok': False, 'error': 'too_large'})
            return
        body = self.rfile.read(length) if length else b'{}'
        try:
            data = json.loads(body or b'{}')
        except Exception:
            self.send_json(400, {'ok': False, 'error': 'invalid_json'})
            return
        actions = {
            '/api/actions/refresh': ['cyberdeck-maintain', 'refresh', '--json'],
            '/api/actions/audit': ['cyberdeck-maintain', 'audit', '--save', '--json'],
            '/api/actions/browser-test': ['cyberdeck-maintain', 'browser-test', '--json'],
            '/api/actions/screenshots': ['cyberdeck-maintain', 'browser-test', '--screenshots', '--json'],
        }
        cmd = actions.get(path)
        if cmd is None:
            self.send_json(404, {'ok': False, 'error': 'not_found'})
            return
        if not ACTION_LOCK.acquire(blocking=False):
            self.send_json(409, {'ok': False, 'error': 'busy', 'message': 'Another maintenance action is running.'})
            return
        try:
            proc = subprocess.run(cmd, text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=900)
            try:
                result = json.loads(proc.stdout) if proc.stdout.strip() else {}
            except Exception:
                result = {'output': proc.stdout[-4000:]}
            result['command_ok'] = proc.returncode == 0
            if proc.stderr.strip():
                result['stderr'] = proc.stderr[-4000:]
            self.send_json(200 if proc.returncode == 0 else 500, result)
        except subprocess.TimeoutExpired:
            self.send_json(504, {'ok': False, 'error': 'timeout'})
        finally:
            ACTION_LOCK.release()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--config', default='/etc/cyberdeck-maintainability.json')
    parser.add_argument('--self-test', action='store_true')
    args = parser.parse_args()
    cfg = load_config(pathlib.Path(args.config))
    if args.self_test:
        assert str(cfg.get('host', '127.0.0.1')) in {'127.0.0.1', '::1', 'localhost'}
        assert int(cfg.get('port', 8106)) > 0
        print(json.dumps({'ok': True, 'version': VERSION, 'marker': MARKER}))
        return
    pathlib.Path(cfg['state_root']).mkdir(parents=True, exist_ok=True)
    if not (pathlib.Path(cfg['state_root']) / 'release-manifest.json').exists():
        refresh_all(cfg)
    server = ThreadingHTTPServer((str(cfg.get('host', '127.0.0.1')), int(cfg.get('port', 8106))), Handler)
    server.cfg = cfg
    print(f'Cyberdeck Maintainability API v{VERSION} listening on {cfg.get("host", "127.0.0.1")}:{cfg.get("port", 8106)}', flush=True)
    server.serve_forever()

if __name__ == '__main__':
    main()
