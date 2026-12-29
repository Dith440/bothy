#!/usr/bin/env python3
"""Isolated update and adaptive-power regression checks. No system devices or services are modified."""
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
from pathlib import Path
from unittest.mock import patch
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader

repo = Path(__file__).resolve().parents[2]
sys.dont_write_bytecode = True
sys.path.insert(0, str(repo / 'services/common'))


def module(name, path):
    spec = spec_from_loader(name, SourceFileLoader(name, str(repo / path)))
    result = module_from_spec(spec)
    spec.loader.exec_module(result)
    return result


u = module('updater', 'services/settings/bothy_update.py')
power = module('power', 'services/power/bin/bothy-power')


def recovery(root):
    u.CURRENT = root / 'current'
    u.STATE = root / 'status.json'
    u.INSTALL_STATE = root / 'install.json'
    for version in ('0.1.20', '0.1.21'):
        dest = root / 'releases' / version
        (dest / 'install').mkdir(parents=True)
        (dest / 'VERSION').write_text(version)
        (dest / 'install/units.txt').write_text('bothy-settings-api.service\n')
        (dest / 'index.html').write_text(version)
    old, new = root / 'releases/0.1.20', root / 'releases/0.1.21'
    u.CURRENT.symlink_to(new)
    previous = json.dumps(dict(version='0.1.20',releaseHashes=u.release_hashes(old))).encode()
    u.INSTALL_STATE.write_text(json.dumps(dict(version='0.1.21',releaseHashes=u.release_hashes(new))))
    u.remember(str(old),previous,{},'core.tar.gz')
    assert u.review()['previous']=='0.1.20'
    assert u.changes({'a':'1','b':'2'}, {'a':'3','c':'4'})==['~ a','- b','+ c']
    with patch.object(u.subprocess,'run'), patch.object(u,'backup_core',return_value='backup') as backup:
        (new / 'edit.txt').write_text('local edit')
        assert u.review()['count']==1 and u.rollback('test')==1
        assert u.CURRENT.resolve()==new and not backup.called
        (new / 'edit.txt').unlink()
        (old / 'VERSION').write_text('invalid')
        assert u.review()['previous'] is None and u.rollback('test')==1
        (old / 'VERSION').write_text('0.1.20')
        assert u.rollback('test')==0 and u.CURRENT.resolve()==old
        assert backup.called and not u.integrity()
        assert u.job_status()['phase']=='installed'


def battery(root):
    power.ADAPTIVE = root / 'policy.json'
    power.BATTERY = root / 'battery.json'
    power.require_root = lambda: None
    power.atomic_json = lambda path,data:path.write_text(json.dumps(data))
    cpu = {'max_mhz':2400,'hardware_min_mhz':1500}
    power.cpu_status = lambda:cpu
    power.apply_cpu = lambda governor,target,warnings:cpu.update(max_mhz=target)
    def tick(percent,external,expected,age=0,mode='adapt'):
        power.BATTERY.write_text(json.dumps(dict(timestamp_epoch=power.time.time()-age,
            battery={'estimated_percent':percent},charger_present=external)))
        power.adapt(mode)
        assert cpu['max_mhz']==expected,(percent,external,cpu)
    tick(20,False,2400)
    tick(20,False,1500,mode='adaptive-on')
    tick(30,False,1500)
    tick(35,False,2400)
    tick(23,False,1500)
    tick(24,True,2400)
    tick(10,False,1500)
    tick(10,False,2400,age=90)
    tick(10,False,1500)
    tick(10,False,2400,mode='adaptive-off')


def same_version_again(root):
    """Installing the running version once more: its files are never missing, and a failed swap keeps the old ones."""
    install = module('installer', 'install/bothy-install.py')
    rel, staging, current = root / 'again/0.1.21', root / 'again/0.1.21.new', root / 'again/current'
    def stage(text):
        (staging / 'web').mkdir(parents=True)
        (staging / 'web/index.html').write_text(text)
    page = current / 'web/index.html'
    stage('first')
    current.symlink_to(rel)
    install.replace_folder(str(staging), str(rel))
    assert page.read_text()=='first'
    stage('second')
    seen, remove = [], shutil.rmtree
    def watched(path, **kw):
        seen.append(page.read_text())
        remove(path, **kw)
        seen.append(page.read_text())
    with patch.object(install.shutil,'rmtree',watched):
        install.replace_folder(str(staging), str(rel))
    assert seen==['first','first','second','second'],seen
    stage('third')
    rename = os.rename
    def refused(source, target):
        if source==str(staging):
            raise OSError('disk full')
        rename(source, target)
    with patch.object(install.os,'rename',refused):
        try:
            install.replace_folder(str(staging), str(rel))
        except OSError:
            pass
        else:
            raise AssertionError('a failed swap went unnoticed')
    assert page.read_text()=='second'
    remove(staging)
    assert sorted(p.name for p in rel.parent.iterdir())==['0.1.21','current']


# Runs a root helper with its connection as systemd gives it, without root and without doing anything.
CUT_OFF = '''
import os, sys
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from types import SimpleNamespace
sys.dont_write_bytecode = True
path, answer = sys.argv[1:3]
sys.path[:0] = sys.argv[3:]
spec = spec_from_loader('helper', SourceFileLoader('helper', path))
helper = module_from_spec(spec)
spec.loader.exec_module(helper)
os.geteuid = lambda: 0
helper.load_config = lambda: SimpleNamespace(user='root')
helper.peer_uid = lambda: 0
setattr(helper, answer, lambda *_: {'ok': True, 'text': 'x' * 100000})
raise SystemExit(helper.main())
'''


def cut_off():
    """A root helper whose caller restarts before it has the answer ends normally: no failed service stays behind."""
    paths = [str(repo / p) for p in ('services/common','services/settings','services/gaming')]
    for path, answer in (('services/settings/libexec/bothy-settings-helper','dispatch'),
                         ('services/gaming/libexec/bothy-gaming-helper','handle')):
        for waits in (True, False):
            ours, theirs = socket.socketpair()
            ours.sendall(b'{"command":"status","args":{}}\n')
            if not waits:
                ours.close()
            helper = subprocess.Popen([sys.executable,'-c',CUT_OFF,str(repo / path),answer,*paths],
                                      stdin=theirs,stdout=theirs,stderr=subprocess.PIPE,text=True)
            theirs.close()
            if waits:
                with ours, ours.makefile() as reader:
                    assert json.loads(reader.readline())['ok'] is True,path
            errors = helper.communicate(timeout=30)[1]
            assert helper.returncode==0,(path,waits,helper.returncode,errors[-600:])
            assert 'Traceback' not in errors and ('was gone' in errors)==(not waits),(path,waits,errors[-600:])


with tempfile.TemporaryDirectory() as tmp:
    recovery(Path(tmp))
    battery(Path(tmp))
    same_version_again(Path(tmp))
cut_off()
print('Recovery, reinstall, cut-off helpers and adaptive power checks passed')
