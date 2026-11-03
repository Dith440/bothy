#!/usr/bin/env python3
import json, os, re, socket, subprocess, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import sys

sys.path.insert(0, "/usr/local/lib/cyberdeck")
import cyberdeck_conf  # noqa: E402  (deck settings: content folder, desktop user)

HOST='0.0.0.0'; PORT=8092

def run(cmd, timeout=2):
    try:
        return subprocess.check_output(cmd, stderr=subprocess.DEVNULL, timeout=timeout, text=True).strip()
    except Exception:
        return ''

def temp_c():
    out = run(['vcgencmd','measure_temp'])
    m = re.search(r"temp=([0-9.]+)'C", out)
    if m: return float(m.group(1))
    for p in ['/sys/class/thermal/thermal_zone0/temp']:
        try: return int(open(p).read().strip())/1000.0
        except Exception: pass
    return None

def primary_ip():
    ip = run(['hostname','-I']).split()
    return ip[0] if ip else ''

def service(name):
    out = run(['systemctl','is-active',name])
    return out or 'unknown'

def disk(path):
    out = run(['df','-h',path])
    lines = out.splitlines()
    if len(lines) >= 2:
        parts = lines[1].split()
        if len(parts) >= 5:
            return {'size':parts[1], 'used':parts[2], 'available':parts[3], 'percent':parts[4]}
    return {'size':'--','used':'--','available':'--','percent':'--'}

def status():
    t=temp_c()
    throttle = run(['vcgencmd','get_throttled']) or 'unknown'
    throttle_short = 'OK' if throttle in ('throttled=0x0','0x0') else throttle.replace('throttled=','')
    return {
        'hostname': socket.gethostname(),
        'primary_ip': primary_ip(),
        'local_time': time.strftime('%H:%M'),
        'temp_c': t,
        'temp_display': f'{t:.1f}°C' if t is not None else '--.-°C',
        'throttle': throttle,
        'throttle_short': throttle_short,
        'services': {
            'nginx': service('nginx'),
            'kiwix-medical': service('kiwix-medical'),
            'askzim-web': service('askzim-web'),
            'ollama': service('ollama')
        },
        'data_disk': disk(cyberdeck_conf.CONTENT) if os.path.exists(cyberdeck_conf.CONTENT) else disk('/')
    }

class Handler(BaseHTTPRequestHandler):
    def headers(self, code=200, ctype='application/json'):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Cache-Control','no-store')
        self.send_header('Access-Control-Allow-Origin','*')
        self.send_header('Access-Control-Allow-Methods','GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers','Content-Type')
        self.end_headers()
    def do_OPTIONS(self): self.headers(204)
    def do_GET(self):
        if self.path.startswith('/api/status'):
            data=json.dumps(status()).encode()
            self.headers(200)
            self.wfile.write(data)
        else:
            self.headers(404,'text/plain')
            self.wfile.write(b'not found')
    def log_message(self, fmt, *args): pass

if __name__ == '__main__':
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
