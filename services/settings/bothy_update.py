"""Check official stable GitHub releases and run the existing Bothy installer."""

import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
import uuid


REPOSITORY = 'Dith440/bothy'
LATEST_URL = f'https://api.github.com/repos/{REPOSITORY}/releases/latest'
CURRENT = Path('/opt/bothy/current')
INSTALL_STATE = Path('/var/lib/bothy/install.json')
STATE = Path('/var/lib/bothy-updater/status.json')
UNIT = 'bothy-software-update'
# How far along each phase takes the progress bar in Settings, in percent: the download is quick,
# the test install skips the system packages, the real install takes longest.
PROGRESS = {'download': (0, 15), 'validate': (15, 35), 'install': (35, 99)}
STEP_LINE = re.compile(r'== \[(\d{1,3})/(\d{1,3})\] (.{1,80})')
MAX_DOWNLOAD = 512 * 1024**2
MAX_UNPACKED = 1536 * 1024**2
TAG = re.compile(r'v?(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})(-[A-Za-z0-9.-]{1,48})?\Z')
DIGEST = re.compile(r'sha256:[a-f0-9]{64}\Z')
SIMULATION = Path('/.dockerenv').exists() or Path('/run/.containerenv').exists()
sys.path.insert(0, '/usr/local/lib/bothy')


class UpdateError(RuntimeError):
    pass


def installed_version():
    return (CURRENT / 'VERSION').read_text(encoding='utf-8').strip()


def version_key(tag):
    match = TAG.fullmatch(tag)
    if not match:
        raise UpdateError('Unsupported Bothy version format.')
    return (*map(int, match.groups()[:3]), match[4] is None)


class GitHubRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        url = urlsplit(newurl)
        if (url.scheme != 'https' or url.netloc != 'release-assets.githubusercontent.com'
                or urlsplit(req.full_url).hostname not in {'github.com', 'release-assets.githubusercontent.com'}):
            raise UpdateError('GitHub redirected to an unexpected download host.')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def github_open(url):
    headers = {'User-Agent': 'Bothy-Software-Update/1'}
    if url == LATEST_URL:
        headers['Accept'] = 'application/vnd.github+json'
    request = Request(url, headers=headers)
    return build_opener(GitHubRedirects()).open(request, timeout=15)


def latest_release():
    current = installed_version()
    base = {'current': current, 'simulation': SIMULATION}
    try:
        with github_open(LATEST_URL) as response:
            raw = response.read(1024**2 + 1)
        if len(raw) > 1024**2:
            raise UpdateError('GitHub release metadata was too large.')
        release = json.loads(raw)
    except HTTPError as exc:
        if exc.code == 404:
            return {**base, 'status': 'unpublished'}
        if exc.code in {403, 429}:
            return {**base, 'status': 'rate-limited'}
        raise UpdateError('Could not check GitHub releases.') from exc
    except (URLError, OSError, ValueError) as exc:
        raise UpdateError('Could not check GitHub releases.') from exc

    if not isinstance(release, dict):
        raise UpdateError('GitHub returned invalid release metadata.')
    tag = release.get('tag_name', '')
    match = TAG.fullmatch(tag) if isinstance(tag, str) else None
    if not match or match[4] or release.get('draft') or release.get('prerelease'):
        return {**base, 'status': 'incompatible'}
    if version_key(tag) <= version_key(current):
        return {**base, 'status': 'current', 'tag': tag}
    name = f'bothy-{tag.removeprefix("v")}.tar.gz'
    url = f'https://github.com/{REPOSITORY}/releases/download/{tag}/{name}'
    assets = [asset for asset in (release.get('assets') or []) if isinstance(asset, dict) and asset.get('name') == name]
    if len(assets) == 1:
        asset = assets[0]
        digest = asset.get('digest')
        size = asset.get('size')
        if (asset.get('browser_download_url') == url and isinstance(digest, str)
                and DIGEST.fullmatch(digest) and type(size) is int and 0 < size <= MAX_DOWNLOAD):
            return {**base, 'status': 'available', 'tag': tag, 'digest': digest, 'size': size, 'url': url}
    return {**base, 'status': 'incompatible', 'tag': tag}


def job_status():
    try:
        job = json.loads(STATE.read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}
    if job.get('phase') in {'download', 'validate', 'install'} and time.time() - job.get('updated', 0) > 1850:
        job.update(phase='failed', message='The update job was interrupted.')
    return job


def start_update(tag, digest):
    if not TAG.fullmatch(tag) or not DIGEST.fullmatch(digest):
        raise UpdateError('Check for an update before installing it.')
    job_id = uuid.uuid4().hex
    result = subprocess.run([
        'systemd-run', '--no-block', '--collect', f'--unit={UNIT}',
        '--property=Type=exec', '--property=RuntimeMaxSec=30min',
        '--property=StateDirectory=bothy-updater', '--property=StateDirectoryMode=0755',
        '/usr/bin/python3', str(Path(__file__).resolve()), 'run', job_id, tag, digest,
    ], capture_output=True, text=True, timeout=10)
    if result.returncode:
        raise UpdateError('Could not start the updater. Check whether an update is already running.')
    return {'id': job_id}


def save_status(job_id, tag, phase, message='', **detail):
    value = {'id': job_id, 'tag': tag, 'phase': phase, 'message': message, 'updated': int(time.time())}
    if phase in PROGRESS:
        start, end = PROGRESS[phase]
        value['progress'] = start + round((end - start) * min(max(detail.pop('fraction', 0), 0), 1))
    elif phase in {'installed', 'tested'}:
        value['progress'] = 100
    value.update(detail)
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=STATE.parent, delete=False) as target:
        path = Path(target.name)
        json.dump(value, target)
    try:
        path.chmod(0o644)
        path.replace(STATE)
    finally:
        path.unlink(missing_ok=True)


def download_release(release, archive, report=None):
    digest = hashlib.sha256()
    size = 0
    reported = 0.0
    with github_open(release['url']) as response, archive.open('wb') as output:
        while chunk := response.read(256 * 1024):
            size += len(chunk)
            if size > release['size']:
                raise UpdateError('The package exceeded its published size.')
            output.write(chunk)
            digest.update(chunk)
            if report and time.monotonic() - reported >= 0.5:
                reported = time.monotonic()
                report(size)
    if size != release['size'] or 'sha256:' + digest.hexdigest() != release['digest']:
        raise UpdateError('The package did not match its published SHA-256 checksum.')


def unpack_release(archive, dest, tag):
    total = 0
    names = set()
    with tarfile.open(archive, 'r|gz') as package:
        for member in package:
            path = Path(member.name)
            if not path.parts and member.isdir():
                continue
            if (path.is_absolute() or '..' in path.parts or not path.parts or '\\' in member.name
                    or path in names or not (member.isdir() or member.isfile())):
                raise UpdateError('The package contains an unsafe archive entry.')
            names.add(path)
            total += member.size
            if len(names) > 20000 or total > MAX_UNPACKED:
                raise UpdateError('The unpacked release would exceed the size limit.')
            package.extract(member, dest, filter='data')
    root = dest
    children = list(dest.iterdir())
    if len(children) == 1 and children[0].is_dir():
        root = children[0]
    required = ('VERSION', 'install.sh', 'install/bothy-install.py', 'install/files.tsv')
    if not all((root / name).is_file() for name in required):
        raise UpdateError('This package is missing the Bothy installer or its file list.')
    if (root / 'VERSION').read_text(encoding='utf-8').strip() != tag.removeprefix('v'):
        raise UpdateError('The package version does not match the GitHub release tag.')
    return root


def install_package(root, dry_root=None, report=None):
    command = ['/bin/sh', str(root / 'install.sh'), '--no-kiosk', '--plain']
    if dry_root is not None:
        import bothy_conf
        command.extend(['--root', str(dry_root), '--user', bothy_conf.USER, '--content', bothy_conf.CONTENT,
                        '--generate-pin', '--no-packages'])
    elif not Path('/etc/bothy-settings/security.json').is_file() or not Path('/etc/bothy/bothy.conf').is_file():
        raise UpdateError('The updater requires an existing configured Bothy installation.')
    # The installer's output still goes to the service log; its step lines ("== [07/18] System packages")
    # move the progress bar.
    process = subprocess.Popen(command, cwd=root, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                               stderr=subprocess.STDOUT, text=True, encoding='utf-8', errors='replace',
                               start_new_session=True,
                               env={'PATH': '/usr/sbin:/usr/bin:/sbin:/bin:/usr/local/bin',
                                    'DEBIAN_FRONTEND': 'noninteractive'})
    def stop():  # the whole group: a child left running would keep the output open
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass

    watchdog = threading.Timer(1500, stop)
    watchdog.start()
    try:
        for line in process.stdout:
            sys.stdout.write(line)
            step = STEP_LINE.match(line.strip())
            if report and step and 0 < int(step[1]) <= int(step[2]):
                report(int(step[1]), int(step[2]), step[3])
        process.wait()
    finally:
        timed_out = not watchdog.is_alive() and process.returncode not in (0, None)
        watchdog.cancel()
        if process.poll() is None:
            stop()
            process.wait()
    sys.stdout.flush()
    if timed_out:
        raise subprocess.TimeoutExpired(command, 1500)
    if process.returncode:
        raise subprocess.CalledProcessError(process.returncode, command)


def snapshot_links(old_state, candidate_state):
    old_links = json.loads(old_state).get('links', []) if old_state else []
    new_links = json.loads(candidate_state.read_bytes())['links']
    result = {}
    for name in set(old_links) | set(new_links):
        path = Path(name)
        if not path.is_absolute() or '..' in path.parts:
            raise UpdateError('The installer reported an invalid managed path.')
        if path.is_symlink():
            result[path] = ('link', os.readlink(path))
        else:
            result[path] = ('file' if path.exists() else 'absent', None)
    return result


def restore_version(previous_link, state, links):
    # The native installer keeps the old release files. Restore its active link
    # and state if an install fails after switching to the new version.
    replacement = CURRENT.with_name(f'.current-update-{uuid.uuid4().hex}')
    replacement.symlink_to(previous_link)
    replacement.replace(CURRENT)
    for path, (kind, target) in links.items():
        current_target = os.readlink(path) if path.is_symlink() else None
        if kind == 'link' and current_target == target:
            continue
        displaced = Path('/var/lib/bothy/displaced') / path.relative_to('/')
        if current_target is not None and current_target.startswith(str(CURRENT) + '/'):
            path.unlink()
        if not os.path.lexists(path):
            if kind == 'link':
                path.symlink_to(target)
            elif kind == 'file' and os.path.lexists(displaced):
                displaced.replace(path)
    if state is not None:
        INSTALL_STATE.write_bytes(state)
    subprocess.run(['systemctl', 'daemon-reload'], check=True, timeout=30)
    units = (CURRENT / 'install/units.txt').read_text(encoding='utf-8').splitlines()
    services = [line.split()[0] for line in units if line.strip() and not line.lstrip().startswith('#') and line.split()[0].endswith('.service')]
    subprocess.run(['systemctl', 'try-restart', *services], check=False, timeout=120)
    subprocess.run(['systemctl', 'reload-or-restart', 'nginx.service'], check=True, timeout=30)


def steps(job_id, tag, phase):
    def report(number, total, title):
        save_status(job_id, tag, phase, fraction=(number - 1) / total, step=number, steps=total, title=title)
    return report


def run_update(job_id, tag, digest):
    save_status(job_id, tag, 'download')
    try:
        release = latest_release()
        if release.get('status') != 'available' or release.get('tag') != tag or release.get('digest') != digest:
            raise UpdateError('The available release changed. Check for updates again.')
        with tempfile.TemporaryDirectory(prefix='package-', dir=STATE.parent) as temporary:
            work = Path(temporary)
            archive = work / 'bothy.tar.gz'
            download_release(release, archive, lambda done: save_status(
                job_id, tag, 'download', fraction=done / release['size'], bytes=done, total=release['size']))
            save_status(job_id, tag, 'validate')
            root = unpack_release(archive, work / 'release', tag)
            dry_root = work / 'test-install'
            install_package(root, dry_root=dry_root, report=steps(job_id, tag, 'validate'))
            if SIMULATION:
                save_status(job_id, tag, 'tested')
                return
            previous = os.readlink(CURRENT)
            state = INSTALL_STATE.read_bytes() if INSTALL_STATE.is_file() else None
            links = snapshot_links(state, dry_root / INSTALL_STATE.relative_to('/'))
            save_status(job_id, tag, 'install')
            try:
                install_package(root, report=steps(job_id, tag, 'install'))
                if installed_version() != tag.removeprefix('v'):
                    raise UpdateError('The installer did not activate the requested version.')
                for service in ['nginx.service', 'bothy-settings-api.service']:
                    subprocess.run(['systemctl', 'is-active', '--quiet', service], check=True, timeout=20)
            except (UpdateError, OSError, subprocess.SubprocessError):
                if os.readlink(CURRENT) != previous:
                    restore_version(previous, state, links)
                raise
        save_status(job_id, tag, 'installed')
    except Exception as exc:
        print(f'Bothy software update failed: {exc}', file=sys.stderr)
        message = str(exc) if isinstance(exc, UpdateError) else 'Update failed. See the Bothy software update service log.'
        save_status(job_id, tag, 'failed', message)
        return 1
    return 0


if __name__ == '__main__':
    if len(sys.argv) != 5 or sys.argv[1] != 'run' or not re.fullmatch(r'[a-f0-9]{32}', sys.argv[2]):
        raise SystemExit('Run through the protected Bothy Settings update action.')
    raise SystemExit(run_update(*sys.argv[2:]) or 0)
