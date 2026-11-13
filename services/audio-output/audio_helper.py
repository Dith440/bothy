#!/usr/bin/env python3
import json, os, subprocess, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
HOST='127.0.0.1'; PORT=8791; STATE=Path.home()/'.config'/'bothy'/'audio-output.json'

def run(*args,timeout=4):
    p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=timeout)
    if p.returncode: raise RuntimeError((p.stderr or p.stdout or 'command failed').strip())
    return p.stdout

def outputs():
    try:
        data=json.loads(run('pactl','-f','json','list','sinks')); result=[]
        for s in data:
            active=s.get('active_port') or {}
            result.append({'name':s.get('name',''),'description':s.get('description') or s.get('name',''),'state':s.get('state',''),'port':active.get('name','') if isinstance(active,dict) else '','port_description':active.get('description','') if isinstance(active,dict) else ''})
        return [x for x in result if x['name']]
    except Exception:
        raw=run('pactl','list','sinks'); result=[]; cur=None
        for line in raw.splitlines():
            s=line.strip()
            if s.startswith('Sink #'):
                if cur and cur.get('name'): result.append(cur)
                cur={'name':'','description':'','state':'','port':'','port_description':''}
            elif cur is not None:
                if s.startswith('Name:'): cur['name']=s.split(':',1)[1].strip()
                elif s.startswith('Description:'): cur['description']=s.split(':',1)[1].strip()
                elif s.startswith('State:'): cur['state']=s.split(':',1)[1].strip()
                elif s.startswith('Active Port:'): cur['port']=s.split(':',1)[1].strip()
        if cur and cur.get('name'): result.append(cur)
        for x in result:
            if not x['description']: x['description']=x['name']
        return result

def default_sink():
    try:return run('pactl','get-default-sink').strip()
    except Exception:
        for line in run('pactl','info').splitlines():
            if line.startswith('Default Sink:'):return line.split(':',1)[1].strip()
        return ''

def backend_name():
    try:
        for line in run('pactl','info').splitlines():
            if line.startswith('Server Name:'):return line.split(':',1)[1].strip()
    except Exception:pass
    return 'PipeWire / PulseAudio'

def snapshot():return {'ok':True,'outputs':outputs(),'default':default_sink(),'backend':backend_name()}

def save(name):
    STATE.parent.mkdir(parents=True,exist_ok=True); tmp=STATE.with_suffix('.tmp'); tmp.write_text(json.dumps({'name':name},indent=2)+'\n'); os.chmod(tmp,0o600); tmp.replace(STATE)

def set_default(name,persist=True):
    if name not in {x['name'] for x in outputs()}:raise ValueError('Selected audio output is no longer available')
    run('pactl','set-default-sink',name)
    if persist:save(name)

def restore_saved():
    if not STATE.exists():return
    try:name=json.loads(STATE.read_text()).get('name','')
    except Exception:return
    for _ in range(30):
        try:
            if name and name in {x['name'] for x in outputs()}:set_default(name,False);return
        except Exception:pass
        time.sleep(1)

class Handler(BaseHTTPRequestHandler):
    server_version='BothyAudioOutput/1.0'
    def log_message(self,fmt,*args):print('%s - %s'%(self.address_string(),fmt%args),flush=True)
    # Only the Settings service talks to this helper (/api/settings/audio, which needs a Settings session).
    # No CORS headers, and any request a browser sent itself (it carries Origin) is refused, so web pages
    # opened on the deck can't change the audio output.
    def cors(self):
        self.send_header('Cache-Control','no-store')
    def from_browser(self):
        if self.headers.get('Origin') or self.headers.get('Sec-Fetch-Site'):
            self.send_json(403,{'ok':False,'error':'use Settings > Audio'});return True
        return False
    def send_json(self,status,obj):
        body=json.dumps(obj,separators=(',',':')).encode();self.send_response(status);self.cors();self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def do_OPTIONS(self):self.send_json(403,{'ok':False,'error':'use Settings > Audio'})
    def do_GET(self):
        if self.from_browser():return
        if self.path.rstrip('/')!='/api/audio':return self.send_json(404,{'ok':False,'error':'not found'})
        try:self.send_json(200,snapshot())
        except Exception as e:self.send_json(503,{'ok':False,'error':str(e)})
    def do_POST(self):
        if self.from_browser():return
        if self.path.rstrip('/')!='/api/audio/default':return self.send_json(404,{'ok':False,'error':'not found'})
        try:
            length=min(int(self.headers.get('Content-Length','0') or 0),4096); data=json.loads(self.rfile.read(length) or b'{}'); name=str(data.get('name','')).strip()
            if not name:raise ValueError('No audio output selected')
            set_default(name);self.send_json(200,snapshot())
        except ValueError as e:self.send_json(400,{'ok':False,'error':str(e)})
        except Exception as e:self.send_json(503,{'ok':False,'error':str(e)})

if __name__=='__main__':threading.Thread(target=restore_saved,daemon=True).start();ThreadingHTTPServer((HOST,PORT),Handler).serve_forever()
