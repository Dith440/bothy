"""Linux integration checks. Uses a disposable library, cache and loopback server."""
import json
import os
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / "services" / name) for name in ("settings", "media", "common")]
import bothy_storage
import media_api_v2 as media


def check(root):
    folder = root / 'media'
    folder.mkdir()
    (folder / 'one.txt').write_bytes(b"one")
    (folder / 'two.txt').write_bytes(b"one")
    (folder / 'other.txt').write_bytes(b"two")
    (folder / 'link.txt').symlink_to(folder / 'one.txt')
    (root / 'maps').symlink_to(folder)
    (root / 'backups').mkdir()
    (root / 'backups' / 'a').write_bytes(b'one')
    calls = []
    result = bothy_storage.analyze(root, True, before_hash=lambda: calls.append(True))
    assert calls == [True]
    assert result['folders'][0]['count'] == 3
    assert result['checked'] == 3 and result['reclaimable'] == 3
    assert set(result['duplicates'][0]['paths']) == {'media/one.txt', 'media/two.txt'}
    assert bothy_storage.analyze(root, True, budget=0)['skipped'] == 3
    assert bothy_storage.analyze(root, limit=1)['partial']
    assert not bothy_storage.analyze(root)['duplicates']
    cache = root / 'art'
    config = root / "config.json"
    config.write_text(json.dumps(dict(media_root=str(folder), database=str(root / 'test.db'), artwork_dir=str(cache))))
    vault = media.MediaVault(media.Config.load(str(config)))
    media.GATEWAY_MARKER = "local-test"
    with media.MediaHTTPServer(('127.0.0.1', 0), media.MediaRequestHandler, vault) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()

        def request(path, authorized=True):
            headers = {'X-Bothy-Gateway': 'local-test'} if authorized else {}
            req = urllib.request.Request('http://127.0.0.1:%s/api/%s' % (server.server_port, path), b'{}', headers)
            with urllib.request.urlopen(req, timeout=3) as reply:
                return json.load(reply)

        preview = cache / ('a'*20 + '-w384.jpg')
        preview.write_bytes(b'preview')
        original = cache / 'poster.jpg'
        original.write_bytes(b'photo')
        link = cache / ('b'*20 + '.jpg')
        link.symlink_to(original)
        try:
            request('cache/clear', False)
            raise AssertionError('unguarded cache')
        except HTTPError as exc:
            assert exc.code == 403
        assert request('cache/clear')['removed'] == 1
        assert original.read_bytes() == b'photo' and link.is_symlink() and not preview.exists()
        entered, release = threading.Event(), threading.Event()

        def files():
            entered.set()
            assert release.wait(5)
            yield folder / 'one.txt', Path('one.txt'), 'photo'

        vault._iter_media_files = files
        for action in ['resume','cancel']:
            entered.clear()
            release.clear()
            assert request('scan')['started']
            assert entered.wait(4)
            assert request('scan/pause')['paused']
            release.set()
            time.sleep(.35)
            assert vault.scan_state['running'] and not vault.scan_state['seen']
            request('scan/' + action)
            assert vault.scan_lock.acquire(timeout=6)
            vault.scan_lock.release()
            assert not vault.scan_paused.is_set()
            assert vault.scan_state['cancelled'] == (action == 'cancel')
            assert not vault.scan_state['error'], vault.scan_state['error']
        server.shutdown()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as directory:
        check(Path(directory))
    print("Storage, duplicates, cache protection, media pause, resume and cancel passed.")
