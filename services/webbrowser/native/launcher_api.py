#!/usr/bin/env python3
"""Loopback-only launcher; no graphical process starts until Open is pressed."""
import argparse
import hmac
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit
from browser_common import desktop_environment, normalize_target, read_web_config, validate_display_scale, validate_appearance, validate_saved

VERSION='5.0.0'
LAUNCH_LOCK=threading.Lock()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def origin_allowed(self):
        origin=self.headers.get('Origin')
        if not origin:
            return True
        parsed=urlsplit(origin)
        return parsed.scheme in {'http','https'} and parsed.hostname in {'127.0.0.1','localhost','::1'}

    def cors(self):
        origin=self.headers.get('Origin')
        if origin and self.origin_allowed():
            self.send_header('Access-Control-Allow-Origin',origin)
            self.send_header('Vary','Origin')
            self.send_header('Access-Control-Allow-Private-Network','true')
        self.send_header('Access-Control-Allow-Headers','Content-Type, X-Bothy-Token')
        self.send_header('Access-Control-Allow-Methods','GET, POST, OPTIONS')
        self.send_header('Cache-Control','no-store')

    def reply(self,code,data):
        body=json.dumps(data).encode()
        self.send_response(code);self.cors()
        self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)))
        self.end_headers();self.wfile.write(body)

    def authorized(self):
        return self.origin_allowed() and hmac.compare_digest(self.headers.get('X-Bothy-Token',''),self.server.token)

    def do_OPTIONS(self):
        self.send_response(204 if self.origin_allowed() else 403);self.cors();self.end_headers()

    def do_GET(self):
        if self.path=='/return':
            if not self.authorized():
                return self.reply(403,{'ok':False,'error':'Browser authorization does not match.'})
            return self.reply(200,{'ok':True,'path':take_return(),'open':window_open()})
        if self.path!='/health':
            return self.reply(404,{'ok':False,'error':'Not found'})
        if not self.authorized():
            return self.reply(403,{'ok':False,'error':'Browser authorization does not match.'})
        env,ready=desktop_environment(Path.home(),os.getuid())
        self.reply(200,{'ok':True,'version':VERSION,'pyqt6':qt_available(),'display_ready':ready,'display':env.get('QT_QPA_PLATFORM'),'kiosk_scale':float(env.get('BOTHY_KIOSK_SCALE','1')),'layout':'stacked'})

    def do_POST(self):
        if self.path!='/open':
            return self.reply(404,{'ok':False,'error':'Not found'})
        if not self.authorized():
            return self.reply(403,{'ok':False,'error':'Browser authorization does not match.'})
        try:
            size=int(self.headers.get('Content-Length','0'))
            if not 0<size<=16384:
                raise ValueError('Invalid request size.')
            payload=json.loads(self.rfile.read(size))
            if not isinstance(payload,dict):
                raise ValueError('Invalid request.')
            target=normalize_target(payload.get('url',''))
            scale=validate_display_scale(payload['display_scale']) if 'display_scale' in payload else None
            appearance=validate_appearance(payload.get('appearance'))
            saved=validate_saved(payload.get('saved'))
        except (ValueError,TypeError):
            return self.reply(400,{'ok':False,'error':'Enter a valid website address or search text.'})
        env,ready=desktop_environment(Path.home(),os.getuid())
        if not ready:
            return self.reply(503,{'ok':False,'error':'The desktop is not ready. Sign in on the Bothy\'s own screen, then retry.'})
        if not qt_available():
            return self.reply(503,{'ok':False,'error':'Browser dependencies are missing. Run the browser installer.'})
        app=Path(__file__).with_name('browser_shell.py')
        log=Path.home()/'.cache/bothy-native-webbrowser/launcher.log'
        log.parent.mkdir(parents=True,exist_ok=True)
        env['BOTHY_WEB_ORIGIN']=self.server.origin
        if scale is not None:
            env['BOTHY_KIOSK_SCALE']=str(scale)
        if appearance is not None:
            env['BOTHY_BROWSER_APPEARANCE']=json.dumps(appearance)
        if saved is not None:
            env['BOTHY_BROWSER_SAVED']=json.dumps(saved)
        try:
            with LAUNCH_LOCK,log.open('ab') as stream:
                proc=subprocess.Popen([sys.executable,str(app),'--url',target],stdin=subprocess.DEVNULL,stdout=stream,stderr=stream,env=env,start_new_session=True)
                # A link handed to an existing window exits quickly. Return as
                # soon as it does instead of adding an unconditional delay.
                for _ in range(16):
                    if proc.poll() is not None:
                        break
                    time.sleep(.05)
                code=proc.poll()
                if code not in {None,0}:
                    return self.reply(503,{'ok':False,'error':'The browser could not start. Run ./check.sh for desktop diagnostics.'})
        except OSError:
            return self.reply(503,{'ok':False,'error':'The browser could not start. Run ./check.sh.'})
        self.reply(200,{'ok':True,'version':VERSION,'display_ready':True,'target':target})


RETURN_FILE=Path.home()/'.cache/bothy-native-webbrowser/return.json'
def take_return():
    """The Bothy page chosen in the window (once, and only if recent): the kiosk's Browser page goes there."""
    try:
        data=json.loads(RETURN_FILE.read_text(encoding='utf-8'))
        RETURN_FILE.unlink()
    except (OSError,ValueError):
        return None
    path=data.get('path') if isinstance(data,dict) else None
    if not isinstance(path,str) or not path.startswith('/') or path.startswith('//') or len(path)>2048 or any(ord(c)<32 for c in path):
        return None
    return path if time.time()-float(data.get('at',0))<120 else None
def window_open():
    """Whether a Bothy window is running for this user."""
    uid=os.getuid()
    for proc in Path('/proc').iterdir():
        if not proc.name.isdigit():
            continue
        try:
            if proc.stat().st_uid==uid and b'browser_shell.py' in (proc/'cmdline').read_bytes():
                return True
        except OSError:
            continue
    return False
def qt_available():
    try:
        return importlib.util.find_spec('PyQt6.QtWebEngineWidgets') is not None
    except (ModuleNotFoundError,ValueError):
        return False


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--web-root',default='/var/www/html');parser.add_argument('--origin',default='http://127.0.0.1')
    args=parser.parse_args();cfg=read_web_config(args.web_root)
    api=urlsplit(cfg.get('api','http://127.0.0.1:18790'))
    if api.hostname not in {'127.0.0.1','localhost'}:
        raise SystemExit('The browser launcher must bind to loopback.')
    server=ThreadingHTTPServer(('127.0.0.1',api.port or 18790),Handler)
    server.token=cfg['token'];server.origin=args.origin.rstrip('/')
    server.serve_forever()


if __name__=='__main__':
    main()
