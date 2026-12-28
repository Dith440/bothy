#!/usr/bin/env python3
"""Manage official Argos-compatible language packages for Bothy Translator.

The manager uses only the Python standard library. It validates zip paths,
checks package metadata, creates a rollback snapshot for every change, and
never modifies media, Kiwix, maps, or library data directories.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
import http.client
import zipfile
from pathlib import Path
from typing import Any, Iterable

CONFIG_PATH = Path(os.environ.get("BOTHY_TRANSLATOR_CONFIG", "/etc/bothy-translator/config.json"))
DEFAULT_INDEX = "https://raw.githubusercontent.com/argosopentech/argospm-index/main/index.json"
DEFAULT_ROOT = Path("/var/lib/bothy-translator/packages")
INDEX_CACHE = Path(os.environ.get("BOTHY_TRANSLATOR_INDEX_CACHE", "/var/lib/bothy-translator/package-index.json"))
BACKUP_ROOT = Path(os.environ.get("BOTHY_TRANSLATOR_MODEL_BACKUPS", "/var/backups/bothy/translator-models"))
LAST_CHANGE = BACKUP_ROOT / "LAST_CHANGE"
SUPPORTED = ("en", "zh", "hi", "es", "ar", "fr", "bn", "pt", "id", "ur", "de")
HUB_LANGUAGES = tuple(code for code in SUPPORTED if code != "en")
GROUPS = {
    "core": (("en", "de"), ("de", "en"), ("en", "es"), ("es", "en"), ("en", "fr"), ("fr", "en")),
    "all": tuple(pair for code in HUB_LANGUAGES for pair in ((code, "en"), ("en", code))),
}


def load_config() -> dict[str, Any]:
    data: dict[str, Any] = {}
    if CONFIG_PATH.is_file():
        try:
            loaded = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                data.update(loaded)
        except Exception as exc:
            raise SystemExit(f"Unable to read {CONFIG_PATH}: {exc}")
    return data


CONFIG = load_config()
PACKAGES_ROOT = Path(str(CONFIG.get("packages_dir") or DEFAULT_ROOT))
INDEX_URL = str(CONFIG.get("package_index_url") or DEFAULT_INDEX)


def require_root() -> None:
    if os.geteuid() != 0:
        raise SystemExit("Run this command with sudo.")


def version_key(value: str) -> tuple[tuple[int, Any], ...]:
    result: list[tuple[int, Any]] = []
    for part in re.split(r"[._+-]", value or "0"):
        result.append((0, int(part)) if part.isdigit() else (1, part.casefold()))
    return tuple(result)


def read_metadata(path: Path) -> dict[str, Any]:
    data = json.loads((path / "metadata.json").read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("metadata.json is not an object")
    source = str(data.get("from_code") or "")
    target = str(data.get("to_code") or "")
    if data.get("type", "translate") != "translate" or not source or not target:
        raise ValueError("not a translation package")
    if not (path / "model").is_dir():
        raise ValueError("model/ directory missing")
    if not ((path / "sentencepiece.model").is_file() or (path / "bpe.model").is_file()):
        raise ValueError("tokenizer model missing")
    return data


def installed_packages() -> dict[tuple[str, str], tuple[Path, dict[str, Any]]]:
    PACKAGES_ROOT.mkdir(parents=True, exist_ok=True)
    result: dict[tuple[str, str], tuple[Path, dict[str, Any]]] = {}
    for metadata in PACKAGES_ROOT.glob("**/metadata.json"):
        try:
            path = metadata.parent.resolve()
            data = read_metadata(path)
            pair = (str(data["from_code"]), str(data["to_code"]))
            previous = result.get(pair)
            if previous is None or version_key(str(data.get("package_version") or "0")) > version_key(str(previous[1].get("package_version") or "0")):
                result[pair] = (path, data)
        except Exception:
            continue
    return result


def fetch_index(force: bool = False) -> list[dict[str, Any]]:
    if not force and INDEX_CACHE.is_file() and time.time() - INDEX_CACHE.stat().st_mtime < 86400:
        try:
            data = json.loads(INDEX_CACHE.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return [item for item in data if isinstance(item, dict)]
        except Exception:
            pass
    request = urllib.request.Request(INDEX_URL, headers={"User-Agent": "Bothy-Translator/2.0"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            raw = response.read()
    except urllib.error.URLError as exc:
        if INDEX_CACHE.is_file():
            print(f"WARNING: index update failed ({exc}); using cached copy.", file=sys.stderr)
            data = json.loads(INDEX_CACHE.read_text(encoding="utf-8"))
            return [item for item in data if isinstance(item, dict)]
        raise SystemExit(f"Unable to download package index: {exc}")
    data = json.loads(raw.decode("utf-8"))
    if not isinstance(data, list):
        raise SystemExit("Remote package index has an invalid format")
    INDEX_CACHE.parent.mkdir(parents=True, exist_ok=True)
    temporary = INDEX_CACHE.with_suffix(".tmp")
    temporary.write_bytes(raw)
    os.replace(temporary, INDEX_CACHE)
    return [item for item in data if isinstance(item, dict)]


def choose_entry(index: list[dict[str, Any]], source: str, target: str) -> dict[str, Any]:
    matches = [item for item in index if item.get("type", "translate") == "translate" and item.get("from_code") == source and item.get("to_code") == target]
    if not matches:
        raise SystemExit(f"No official package is listed for {source} -> {target}")
    return max(matches, key=lambda item: version_key(str(item.get("package_version") or "0")))


def secure_zip_members(archive: zipfile.ZipFile) -> None:
    for member in archive.infolist():
        name = member.filename.replace("\\", "/")
        path = Path(name)
        if path.is_absolute() or ".." in path.parts:
            raise ValueError(f"Unsafe path in model archive: {member.filename}")
        mode = member.external_attr >> 16
        if stat.S_ISLNK(mode):
            raise ValueError(f"Symbolic links are not accepted in model archives: {member.filename}")


def download_entry(entry: dict[str, Any], destination: Path) -> Path:
    links = [str(link) for link in entry.get("links", []) if str(link).startswith("https://")]
    if not links:
        raise SystemExit(f"No HTTPS download is available for {entry.get('from_code')} -> {entry.get('to_code')}")
    last_error: Exception | None = None
    destination.parent.mkdir(parents=True, exist_ok=True)
    pending = links
    for attempt in range(3):
        retry = []
        for link in pending:
            temporary = destination.with_suffix(destination.suffix + ".part")
            temporary.unlink(missing_ok=True)
            try:
                print(f"Downloading {entry.get('from_code')} -> {entry.get('to_code')} from {link}")
                request = urllib.request.Request(link, headers={"User-Agent": "Bothy-Translator/2.0"})
                with urllib.request.urlopen(request, timeout=60) as response, temporary.open("wb") as output:
                    total = int(response.headers.get("Content-Length") or 0)
                    received = 0
                    next_report = 16 * 1024 * 1024
                    while True:
                        block = response.read(1024 * 1024)
                        if not block:
                            break
                        output.write(block)
                        received += len(block)
                        if received >= next_report:
                            if total:
                                print(f"  {received / 1048576:.0f} / {total / 1048576:.0f} MiB")
                            else:
                                print(f"  {received / 1048576:.0f} MiB")
                            next_report += 16 * 1024 * 1024
                if total and received < total:
                    raise http.client.IncompleteRead(b"", total - received)
                if not zipfile.is_zipfile(temporary):
                    raise ValueError("download is not a valid .argosmodel zip archive")
                os.replace(temporary, destination)
                print(f"Downloaded: {destination} ({destination.stat().st_size / 1048576:.1f} MiB)")
                return destination
            except Exception as exc:
                last_error = exc
                temporary.unlink(missing_ok=True)
                print(f"  failed: {exc}", file=sys.stderr)
                if isinstance(exc, urllib.error.HTTPError):
                    transient = exc.code in (408, 429, 500, 502, 503, 504)
                else:
                    transient = isinstance(exc, (ConnectionError, TimeoutError, urllib.error.URLError,
                                                 http.client.IncompleteRead))
                if transient:
                    retry.append(link)
        if not retry or attempt == 2:
            break
        print("  Retrying interrupted model download...", flush=True)
        time.sleep(2 ** attempt)
        pending = retry
    raise SystemExit(f"All model download links failed: {last_error}")


def package_roots(extracted: Path) -> list[Path]:
    roots: list[Path] = []
    for metadata in extracted.glob("**/metadata.json"):
        path = metadata.parent
        try:
            read_metadata(path)
            roots.append(path)
        except Exception:
            continue
    # Keep only outermost valid package roots if an unusual archive nests files.
    roots.sort(key=lambda path: len(path.parts))
    selected: list[Path] = []
    for path in roots:
        if not any(parent in path.parents for parent in selected):
            selected.append(path)
    return selected


def safe_name(data: dict[str, Any]) -> str:
    source = re.sub(r"[^a-zA-Z0-9_-]+", "-", str(data.get("from_code") or "source"))
    target = re.sub(r"[^a-zA-Z0-9_-]+", "-", str(data.get("to_code") or "target"))
    version = re.sub(r"[^a-zA-Z0-9_.-]+", "-", str(data.get("package_version") or "0"))
    return f"translate-{source}_{target}-{version}"


def new_change(action: str) -> tuple[Path, dict[str, Any]]:
    stamp = time.strftime("%Y%m%d-%H%M%S") + f"-{os.getpid()}"
    backup = BACKUP_ROOT / stamp
    backup.mkdir(parents=True, exist_ok=False)
    manifest: dict[str, Any] = {"action": action, "created": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "installed": [], "removed": [], "restorable": []}
    return backup, manifest


def write_manifest(backup: Path, manifest: dict[str, Any]) -> None:
    """Persist the partial transaction so an interrupted operation can roll back."""
    temporary = backup / "manifest.json.tmp"
    temporary.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temporary, backup / "manifest.json")


def save_manifest(backup: Path, manifest: dict[str, Any]) -> None:
    write_manifest(backup, manifest)
    BACKUP_ROOT.mkdir(parents=True, exist_ok=True)
    LAST_CHANGE.write_text(str(backup) + "\n", encoding="utf-8")


def archive_existing(path: Path, backup: Path, manifest: dict[str, Any]) -> None:
    if not path.exists():
        return
    # tarfile cannot append to compressed archives. Keep one archive per path.
    archive = backup / f"previous-{len(manifest['restorable']):02d}.tar.gz"
    with tarfile.open(archive, "w:gz") as tar:
        tar.add(path, arcname=str(path).lstrip("/"), recursive=True)
    manifest["restorable"].append({"path": str(path), "archive": archive.name})
    write_manifest(backup, manifest)
    shutil.rmtree(path)


def install_archive(archive_path: Path, requested_pair: tuple[str, str] | None = None, action: str = "install-file") -> list[tuple[str, str]]:
    require_root()
    if not archive_path.is_file() or not zipfile.is_zipfile(archive_path):
        raise SystemExit(f"Not a valid .argosmodel archive: {archive_path}")
    backup, manifest = new_change(action)
    installed_pairs: list[tuple[str, str]] = []
    write_manifest(backup, manifest)
    try:
        with tempfile.TemporaryDirectory(prefix="bothy-model-") as temp_name:
            temp = Path(temp_name)
            with zipfile.ZipFile(archive_path) as archive:
                secure_zip_members(archive)
                archive.extractall(temp)
            roots = package_roots(temp)
            if not roots:
                raise ValueError("archive does not contain a valid translation package")
            archive_pairs = []
            for root in roots:
                data = read_metadata(root)
                archive_pairs.append((str(data["from_code"]), str(data["to_code"])))
            if requested_pair and requested_pair not in archive_pairs:
                raise ValueError(f"archive did not contain requested pair {requested_pair[0]} -> {requested_pair[1]}")

            PACKAGES_ROOT.mkdir(parents=True, exist_ok=True)
            for root in roots:
                data = read_metadata(root)
                pair = (str(data["from_code"]), str(data["to_code"]))
                destination = PACKAGES_ROOT / safe_name(data)
                # Replace the currently selected version for this direction, even
                # when its versioned directory name differs from the new package.
                current = installed_packages().get(pair)
                archive_paths: list[Path] = []
                if current:
                    archive_paths.append(current[0])
                if destination.exists() and destination not in archive_paths:
                    archive_paths.append(destination)
                for previous_path in archive_paths:
                    archive_existing(previous_path, backup, manifest)
                manifest["installed"].append(str(destination))
                write_manifest(backup, manifest)
                shutil.copytree(root, destination)
                for directory in [destination, *[p for p in destination.rglob("*") if p.is_dir()]]:
                    directory.chmod(0o755)
                for file_path in [p for p in destination.rglob("*") if p.is_file()]:
                    file_path.chmod(0o644)
                try:
                    shutil.chown(destination, user="www-data", group="www-data")
                    for child in destination.rglob("*"):
                        shutil.chown(child, user="www-data", group="www-data")
                except (LookupError, PermissionError):  # PermissionError: a drive without owners (exFAT)
                    pass
                installed_pairs.append(pair)
                print(f"Installed {pair[0]} -> {pair[1]} version {data.get('package_version', '?')} at {destination}")
        save_manifest(backup, manifest)
        restart_service()
        return installed_pairs
    except Exception:
        rollback_change(backup, update_pointer=False)
        raise


def restart_service() -> None:
    if os.environ.get("BOTHY_SKIP_SYSTEMD") == "1":
        return
    if shutil.which("systemctl") and Path("/etc/systemd/system/bothy-translator-api.service").exists():
        subprocess.run(["systemctl", "restart", "bothy-translator-api.service"], check=False)


def install_pair(source: str, target: str, force: bool = False, index: list[dict[str, Any]] | None = None) -> bool:
    require_root()
    if source not in SUPPORTED or target not in SUPPORTED or source == target:
        raise SystemExit(f"Unsupported pair: {source} -> {target}")
    index = index or fetch_index()
    entry = choose_entry(index, source, target)
    current = installed_packages().get((source, target))
    wanted_version = str(entry.get("package_version") or "0")
    if current and not force and version_key(str(current[1].get("package_version") or "0")) >= version_key(wanted_version):
        print(f"Already installed: {source} -> {target} version {current[1].get('package_version', '?')}")
        return False
    with tempfile.TemporaryDirectory(prefix="bothy-download-") as temp_name:
        filename = re.sub(r"[^a-zA-Z0-9_.-]", "-", f"translate-{source}_{target}-{wanted_version}.argosmodel")
        archive = download_entry(entry, Path(temp_name) / filename)
        install_archive(archive, requested_pair=(source, target), action=f"install {source}->{target}")
    return True


def estimate_missing(group: str) -> tuple[list[tuple[tuple[str, str], dict]], int]:
    installed = installed_packages()
    missing = [pair for pair in GROUPS[group] if pair not in installed]
    if not missing:
        return [], 0
    index = fetch_index()
    plan = []
    total = 0
    for pair in missing:
        entry = choose_entry(index, *pair)
        for link in entry.get("links", []):
            if not isinstance(link, str) or not link.startswith("https://"):
                continue
            size = 0
            for method in ("HEAD", "GET"):
                headers = {"User-Agent": "Bothy-Translator/2.0", "Accept-Encoding": "identity"}
                if method == "GET":
                    headers["Range"] = "bytes=0-0"
                try:
                    request = urllib.request.Request(link, method=method, headers=headers)
                    with urllib.request.urlopen(request, timeout=8) as response:
                        if response.status == 206:
                            size = int(response.headers.get("Content-Range", "").rsplit("/", 1)[-1])
                        else:
                            size = int(response.headers.get("Content-Length") or 0)
                except (OSError, ValueError):
                    continue
                if size > 0:
                    break
            if size > 0:
                plan.append((pair, dict(entry, links=[link])))
                total += size
                break
        else:
            raise ValueError(f"Could not check the download size for {pair[0]} → {pair[1]}.")
    return plan, total


def install_missing(pair: tuple[str, str], entry: dict) -> None:
    """Install one official missing direction as the translator service user."""
    if pair in installed_packages():
        return
    with tempfile.TemporaryDirectory(prefix=".bothy-pack-", dir=PACKAGES_ROOT.parent) as work:
        work = Path(work)
        archive_path = download_entry(entry, work / "package.argosmodel")
        with zipfile.ZipFile(archive_path) as archive:
            secure_zip_members(archive)
            archive.extractall(work / "extracted")
        roots = package_roots(work / "extracted")
        if len(roots) != 1:
            raise ValueError("Expected one model in the official archive.")
        root = roots[0]
        data = read_metadata(root)
        if (data["from_code"], data["to_code"]) != pair:
            raise ValueError("The model archive contains a different translation direction.")
        if pair not in installed_packages():
            root.rename(PACKAGES_ROOT / safe_name(data))



def install_group(name: str, force: bool = False) -> None:
    require_root()
    pairs = GROUPS[name]
    index = fetch_index()
    changed = 0
    failures: list[str] = []
    for number, (source, target) in enumerate(pairs, 1):
        print(f"\n[{number}/{len(pairs)}] {source} -> {target}")
        try:
            changed += int(install_pair(source, target, force=force, index=index))
        except BaseException as exc:
            failures.append(f"{source}->{target}: {exc}")
            print(f"ERROR: {source} -> {target}: {exc}", file=sys.stderr)
    print(f"\nGroup '{name}' complete: {changed} package archive(s) changed.")
    if failures:
        print("Failures:", file=sys.stderr)
        for failure in failures:
            print(f"  {failure}", file=sys.stderr)
        raise SystemExit(1)


def remove_pair(source: str, target: str) -> None:
    require_root()
    packages = installed_packages()
    selected = packages.get((source, target))
    if not selected:
        raise SystemExit(f"Package is not installed: {source} -> {target}")
    path, _ = selected
    backup, manifest = new_change(f"remove {source}->{target}")
    write_manifest(backup, manifest)
    archive_existing(path, backup, manifest)
    manifest["removed"].append(str(path))
    save_manifest(backup, manifest)
    restart_service()
    print(f"Removed {source} -> {target}. Roll back with: sudo bothy-translator-models rollback-last")


def rollback_change(backup: Path, update_pointer: bool = True) -> None:
    require_root()
    manifest_path = backup / "manifest.json"
    if not manifest_path.is_file():
        return
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for path_text in reversed(manifest.get("installed", [])):
        path = Path(path_text)
        if path.exists():
            shutil.rmtree(path)
    for item in manifest.get("restorable", []):
        path = Path(str(item["path"]))
        if path.exists():
            shutil.rmtree(path)
        with tarfile.open(backup / str(item["archive"]), "r:gz") as tar:
            safe_extract_tar(tar, Path("/"))
    if update_pointer:
        LAST_CHANGE.unlink(missing_ok=True)
    restart_service()
    print(f"Restored model state from {backup}")


def safe_extract_tar(tar: tarfile.TarFile, destination: Path) -> None:
    root = destination.resolve()
    for member in tar.getmembers():
        target = (destination / member.name).resolve()
        if root not in target.parents and target != root:
            raise RuntimeError(f"Unsafe path in backup: {member.name}")
    tar.extractall(destination)


def rollback_last() -> None:
    require_root()
    if not LAST_CHANGE.is_file():
        raise SystemExit("No model change is available for rollback")
    backup = Path(LAST_CHANGE.read_text(encoding="utf-8").strip())
    if not backup.is_dir():
        raise SystemExit(f"Model backup not found: {backup}")
    rollback_change(backup)


def show_status() -> None:
    packages = installed_packages()
    print(f"Package directory: {PACKAGES_ROOT}")
    print(f"Installed translation directions: {len(packages)}")
    if packages:
        for pair in sorted(packages):
            path, data = packages[pair]
            print(f"  {pair[0]:>2} -> {pair[1]:<2}  v{data.get('package_version', '?'):<8} {path.name}")
    else:
        print("  none")
    print("\nEnglish hub coverage:")
    for code in HUB_LANGUAGES:
        incoming = "yes" if (code, "en") in packages else "no"
        outgoing = "yes" if ("en", code) in packages else "no"
        print(f"  {code:>2}: {code}->en {incoming:>3}   en->{code} {outgoing:>3}")


def download_group(name: str, output: Path) -> None:
    output.mkdir(parents=True, exist_ok=True)
    index = fetch_index()
    for number, (source, target) in enumerate(GROUPS[name], 1):
        entry = choose_entry(index, source, target)
        version = str(entry.get("package_version") or "0")
        filename = re.sub(r"[^a-zA-Z0-9_.-]", "-", f"translate-{source}_{target}-{version}.argosmodel")
        destination = output / filename
        if destination.is_file() and zipfile.is_zipfile(destination):
            print(f"[{number}/{len(GROUPS[name])}] already downloaded: {destination.name}")
        else:
            print(f"[{number}/{len(GROUPS[name])}]")
            download_entry(entry, destination)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Bothy offline translator model manager")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("status", help="Show installed language directions")
    sub.add_parser("update-index", help="Refresh the official package index")

    install = sub.add_parser("install", help="Install the core or complete English-hub package set")
    install.add_argument("group", choices=sorted(GROUPS))
    install.add_argument("--force", action="store_true")

    pair = sub.add_parser("install-pair", help="Install one language direction")
    pair.add_argument("source", choices=SUPPORTED)
    pair.add_argument("target", choices=SUPPORTED)
    pair.add_argument("--force", action="store_true")

    local = sub.add_parser("install-file", help="Install a local .argosmodel file")
    local.add_argument("archive", type=Path)

    remove = sub.add_parser("remove-pair", help="Remove one installed direction with backup")
    remove.add_argument("source", choices=SUPPORTED)
    remove.add_argument("target", choices=SUPPORTED)

    download = sub.add_parser("download", help="Download model archives without installing them")
    download.add_argument("group", choices=sorted(GROUPS))
    download.add_argument("--output", type=Path, required=True)

    sub.add_parser("rollback-last", help="Undo the latest model install/remove operation")
    return parser


def main() -> int:
    args = build_parser().parse_args()
    if args.command == "status":
        show_status()
    elif args.command == "update-index":
        fetch_index(force=True)
        print(f"Package index updated: {INDEX_CACHE}")
    elif args.command == "install":
        install_group(args.group, force=args.force)
    elif args.command == "install-pair":
        install_pair(args.source, args.target, force=args.force)
    elif args.command == "install-file":
        install_archive(args.archive.resolve())
    elif args.command == "remove-pair":
        remove_pair(args.source, args.target)
    elif args.command == "download":
        download_group(args.group, args.output.resolve())
    elif args.command == "rollback-last":
        rollback_last()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
