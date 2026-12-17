"""On-demand metadata inventory. Drop privileges before opening file contents."""
import hashlib
import os
import shutil
import stat
import time
from pathlib import Path

FOLDERS = ('kiwix', 'maps', 'library', 'knowledge', 'media', 'gaming', 'bothy-transfer', 'bothy-imports', 'backups')


def analyze(root, verify=False, *, before_hash=None, limit=50000, budget=256 << 20, seconds=8):
    usage = shutil.disk_usage(root)
    result = dict(total=usage.total, free=usage.free, partial=False, folders=[], duplicates=[],
                  checked=0, skipped=0, reclaimable=0)
    end = time.monotonic() + seconds
    candidates, seen = {}, set()

    def missed(_):
        result['partial'] = True

    for folder in FOLDERS:
        base = Path(root) / folder
        if base.is_symlink() or not base.is_dir():
            continue
        row = dict(name=folder, size=0, count=0)
        result['folders'].append(row)
        for parent, dirs, names, fd in os.fwalk(base, onerror=missed, follow_symlinks=False):
            if time.monotonic() >= end or len(seen) >= limit:
                result['partial'] = True
                break
            for name in names:
                if time.monotonic() >= end or len(seen) >= limit:
                    result['partial'] = True
                    break
                try:
                    s = os.stat(name, dir_fd=fd, follow_symlinks=False)
                except OSError as exc:
                    missed(exc)
                    continue
                key = (s.st_dev, s.st_ino)
                if not stat.S_ISREG(s.st_mode) or key in seen:
                    continue
                seen.add(key)
                row['size'] += s.st_blocks * 512
                row['count'] += 1
                if verify and s.st_size and folder != 'backups' and s.st_nlink == 1:
                    candidates.setdefault(s.st_size, []).append((Path(parent) / name, s))
    if verify and before_hash:
        before_hash()
    # Equal length is only a filter. Report matches only after hashing both complete files.
    for size, files in sorted(candidates.items(), reverse=True):
        if len(files) < 2:
            continue
        matches = {}
        for path, before in files:
            if size > budget or time.monotonic() >= end:
                result['skipped'] += 1
                continue
            try:
                with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as f:
                    def unchanged():
                        now = os.fstat(f.fileno())
                        return os.path.samestat(before, now) and before.st_mtime_ns == now.st_mtime_ns and now.st_size == size
                    if not unchanged():
                        raise OSError()
                    digest = hashlib.sha256()
                    left = size
                    while left:
                        block = f.read(min(left, 262144))
                        if not block or time.monotonic() >= end:
                            raise OSError()
                        digest.update(block)
                        budget -= len(block)
                        left -= len(block)
                    if not unchanged():
                        raise OSError()
                result['checked'] += 1
                matches.setdefault(digest.digest(), []).append(str(path.relative_to(root)).encode("utf-8", "replace").decode()[:512])
            except OSError:
                result['skipped'] += 1
        for paths in matches.values():
            if len(paths) > 1:
                result['reclaimable'] += size * (len(paths) - 1)
                if len(result['duplicates']) < 20:
                    result['duplicates'].append(dict(size=size, count=len(paths), paths=paths[:4]))
    return result
