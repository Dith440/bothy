"""Isolated regression checks: no device content or services are changed."""
import contextlib
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import sys
import tempfile
import threading
import time
import types
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET

sys.modules['bothy_conf'] = types.SimpleNamespace(content=lambda *_: '/unused')
spec = importlib.util.spec_from_file_location('library', Path(__file__).resolve().parents[2] / 'services/library/bothy_library.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
raw = b'ZIM\x04' + bytes(range(256)) * 8192
entry = {'id': 'fixture', 'title': 'Test book', 'filename': 'test-book.zim', 'size': len(raw),
         'meta4': 'https://lb.download.kiwix.org/zim/devdocs/test-book.zim.meta4'}
metal = '<metalink xmlns="urn:ietf:params:xml:ns:metalink"><file name="test-book.zim"><size>%s</size><hash type="sha-256">%s</hash></file></metalink>'
original_open, original_xml = m.open_url, m.xml_url

class Response(io.BytesIO):
    def __init__(self, data, status=200, headers=None):
        super().__init__(data)
        self.status, self.headers = status, headers or {}

with tempfile.TemporaryDirectory() as directory:
    m.ROOT = Path(directory) / 'kiwix'
    m.STATE = Path(directory) / 'state'
    m.ROOT.mkdir(); m.STATE.mkdir()
    m.reindex = lambda: None
    checksum = hashlib.sha256(raw).hexdigest()
    m.xml_url = lambda *_: ET.fromstring(metal % (len(raw), checksum))
    requests = []
    def opened(url, headers=None):
        headers = headers or {}
        requests.append(headers)
        offset = int(headers['Range'][6:-1]) if 'Range' in headers else 0
        return Response(raw[offset:], 206 if offset else 200,
                        {'Content-Range': f'bytes {offset}-{len(raw)-1}/{len(raw)}'} if offset else {})
    m.open_url = opened
    def reset():
        m.STOP.clear(); m.JOB.clear(); m.JOB.update(entry)
        part, dest = m.paths(m.JOB)
        part.unlink(missing_ok=True); dest.unlink(missing_ok=True)
        return part, dest
    part, dest = reset()
    m.worker()
    assert m.JOB['state'] == 'ready' and dest.read_bytes() == raw
    print('PASS streaming download, SHA-256 check and publication')
    part, dest = reset(); part.write_bytes(raw[:12345]); m.worker()
    assert requests[-1]['Range'] == 'bytes=12345-' and dest.read_bytes() == raw
    print('PASS partial download resumes at exact offset')
    part, dest = reset(); part.write_bytes(raw[:12345]); m.STOP.set(); m.worker()
    assert m.JOB['state'] == 'paused' and part.exists() and not dest.exists()
    print('PASS pause keeps unfinished files out of Library')
    part, dest = reset()
    m.xml_url = lambda *_: ET.fromstring(metal % (len(raw), 'a'*64))
    m.worker()
    assert m.JOB['state'] == 'failed' and not part.exists() and not dest.exists()
    print('PASS corrupt download rejected and removed')
    part, dest = reset(); dest.write_bytes(b'existing-book'); m.worker()
    assert dest.read_bytes() == b'existing-book'
    print('PASS existing archives remain unchanged')
    part.write_bytes(raw)
    try: m.publish(part, dest)
    except FileExistsError: pass
    else: raise AssertionError('Concurrent import could be overwritten')
    assert dest.read_bytes() == b'existing-book' and part.exists()
    print('PASS atomic publication cannot overwrite a concurrent import')
    for name in ['../bad.zim', '/tmp/bad.zim', 'bad.zim/xx', '.hidden.zim', 'bad.ZIM.exe']:
        try: m.paths(dict(filename=name))
        except m.Problem: pass
        else: raise AssertionError(name)
    for url in ['http://lb.download.kiwix.org/zim/x.zim.meta4', 'https://evil.example/zim/x.zim.meta4', 'https://lb.download.kiwix.org@evil.example/zim/x.zim.meta4']:
        assert not m.official(url)
    print('PASS filenames and untrusted source URLs rejected')
    # Kiwix's catalogue links the book itself; until December 2026 it linked the checksum file beside it.
    feed = ('<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Test</title><link type="application/x-zim" length="5" '
            'href="https://lb.download.kiwix.org/zim/devdocs/test-book.zim%s"/></entry></feed>')
    choices, m.category_choices = m.category_choices, lambda: []
    for ending in ('', '.meta4'):
        m.CACHE.clear(); m.CHOICES.clear()
        m.xml_url = lambda *_: ET.fromstring(feed % ending)
        assert [book['filename'] for book in m.catalogue({})['items']] == ['test-book.zim'], ending
        assert [choice['meta4'] for _, choice in m.CHOICES.values()] == [entry['meta4']], ending
    m.category_choices = choices
    print('PASS the catalogue lists books with either kind of link')
    m.TOKEN = 'fixture-secret'
    server = m.ThreadingHTTPServer(('127.0.0.1', 0), m.Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}'
    try:
        try: urllib.request.urlopen(urllib.request.Request(url+'/api/download', data=b'{}'))
        except urllib.error.HTTPError as exc: assert exc.code == 403
        else: raise AssertionError('Unauthenticated mutation allowed')
        request = urllib.request.Request(url+'/api/discard', data=b'{}', headers={'X-Bothy-Gateway': m.TOKEN})
        assert json.load(urllib.request.urlopen(request))['ok']
        assert dest.read_bytes() == b'existing-book'
        print('PASS protected mutations and discard preserves completed books')
    finally: server.shutdown(); server.server_close()
    m.JOB.clear()
    (m.STATE/'job.json').write_text(json.dumps(dict(entry, state='downloading', downloaded=12345)))
    original_server = m.ThreadingHTTPServer
    m.ThreadingHTTPServer = lambda *_: types.SimpleNamespace(serve_forever=lambda: None)
    m.main()
    assert m.JOB['state'] == 'paused' and m.JOB['filename'] == entry['filename']
    m.ThreadingHTTPServer = original_server
    print('PASS interrupted download state survives a service restart')

with tempfile.TemporaryDirectory() as directory:
    base = Path(directory)
    m.ROOT = base/'kiwix'; m.STATE = base/'state'
    m.ROOT.mkdir(); m.STATE.mkdir()
    m.JOB.clear(); m.REMOVAL.clear()
    m.refresh_index = lambda: None
    good = m.ROOT/'manual.zim'; good.write_bytes(raw)
    keep = m.ROOT/'keep.zim'; keep.write_bytes(b'keep')
    (m.ROOT/'not-a-book.txt').write_text('keep')
    outside = base/'outside'; outside.mkdir()
    (outside/'external.zim').write_bytes(b'external')
    (m.ROOT/'linked.zim').symlink_to(outside/'external.zim')
    (m.ROOT/'linked-folder').symlink_to(outside, target_is_directory=True)
    books = m.archives()
    assert {b['filename'] for b in books} == {'manual.zim','keep.zim'}
    book = next(b for b in books if b['filename']=='manual.zim')
    for body in ({'id':book['id']}, {'id':book['id'],'confirmed':1}, {'id':'../keep.zim','confirmed':True}):
        try: m.remove(body)
        except m.Problem: pass
        else: raise AssertionError('Unconfirmed or invalid removal was allowed')
        assert good.exists()
    good.write_bytes(raw+b'changed')
    try: m.remove({'id':book['id'],'confirmed':True})
    except m.Problem as exc: assert exc.code==409
    else: raise AssertionError('Stale confirmation deleted a changed book')
    assert good.exists()
    book = next(b for b in m.archives() if b['filename']=='manual.zim')
    m.JOB.update(filename='manual.zim',state='ready')
    assert m.remove({'id':book['id'],'confirmed':True})['ok']
    for _ in range(100):
        if m.REMOVAL.get('state')=='ready': break
        time.sleep(.01)
    assert m.REMOVAL['state']=='ready' and not good.exists() and not m.JOB
    assert keep.read_bytes()==b'keep' and (outside/'external.zim').read_bytes()==b'external'
    assert (m.ROOT/'not-a-book.txt').exists()
    print('PASS explicit delete confirmation, stale-file protection, symlink rejection and unrelated-file preservation')
    for folder in ('one','two'):
        (m.ROOT/folder).mkdir(); (m.ROOT/folder/'same.zim').write_bytes(folder.encode())
    book=next(b for b in m.archives() if b['file']=='one/same.zim')
    m.delete_archive(book)
    assert not (m.ROOT/'one/same.zim').exists() and (m.ROOT/'two/same.zim').read_bytes()==b'two'
    print('PASS duplicate filenames in subfolders target only the selected file')
    fake={'file':'linked-folder/external.zim','id':m.archive_id('linked-folder/external.zim',(outside/'external.zim').stat())}
    try: m.delete_archive(fake)
    except OSError: pass
    else: raise AssertionError('A symlinked directory was followed')
    assert (outside/'external.zim').read_bytes()==b'external'
    m.JOB.update(state='downloading')
    book=next(b for b in m.archives() if b['filename']=='keep.zim')
    try: m.remove({'id':book['id'],'confirmed':True})
    except m.Problem as exc: assert exc.code==409
    else: raise AssertionError('Removal raced an active download')
    assert keep.exists()
    m.JOB.clear()
    print('PASS symlinked parent rejection and active-download exclusion')

# Real catalogue: pagination, trusted URLs and bounded responses.
m.xml_url, m.open_url = original_xml, original_open
if '--online' in sys.argv:
    first = m.catalogue({'q':['devdocs'], 'language':['eng'], 'start':['0']})
    second = m.catalogue({'q':['devdocs'], 'language':['eng'], 'start':['24']})
    assert first['items'] and second['items'] and first['next'] == 24
    assert {i['id'] for i in first['items']}.isdisjoint(i['id'] for i in second['items'])
    assert all(i['size'] > 0 for i in first['items'])
    print('PASS live Kiwix catalogue, sizes and pagination')
    for category, language in [('wikivoyage','eng'),('iFixit','deu')]:
        filtered = m.catalogue({'category':[category], 'language':[language]})
        assert filtered['items'] and category in filtered['categories']
        assert all(i['category'] == category and language in i['language'].split(',') for i in filtered['items'])
    # Identical search/language pages in different categories must not share cache entries.
    voyage = m.catalogue({'category':['wikivoyage'], 'language':['eng']})
    repair = m.catalogue({'category':['iFixit'], 'language':['eng']})
    assert repair['items'] and all(i['category'] == 'iFixit' for i in repair['items'])
    assert voyage['items'] != repair['items']
    first = m.catalogue({'category':['wikipedia'], 'language':['eng']})
    assert first['next'] == 24
    second = m.catalogue({'category':['wikipedia'], 'language':['eng'], 'start':['24']})
    assert second['items'] and all(i['category'] == 'wikipedia' for i in second['items'])
    assert {i['id'] for i in first['items']}.isdisjoint(i['id'] for i in second['items'])
    print('PASS combined category/language filters, cache separation and category pagination')
