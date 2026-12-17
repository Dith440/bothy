#!/usr/bin/env python3
"""Isolated update and adaptive-power regression checks. No system devices or services are modified."""
import json
import os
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


with tempfile.TemporaryDirectory() as tmp:
    recovery(Path(tmp))
    battery(Path(tmp))
print('Recovery and adaptive power checks passed')
