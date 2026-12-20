#!/usr/bin/env python3
"""Checks the deck-settings refactor without installing anything.

    check-settings.py REPO [ORIGINALS [OLD_NAME]]

1. Every Python file compiles, and every shell script passes `bash -n` (`sh -n` for sourced helpers).
2. Files using bothy_conf import it before the first use.
3. bothy_conf.py and bothy-conf.sh agree: defaults, conf file, environment override.
4. With ORIGINALS (the pre-template files at the same relative paths): rendering every template with
   the default settings gives back the original file byte for byte. With OLD_NAME, "bothy" in the
   rendered output is first mapped back to that name (keeping its case), for originals from before the rename.
Exit status is the number of failures.
"""
import ast
import os
import subprocess
import sys
import tempfile

repo = os.path.abspath(sys.argv[1])
originals = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else None
old_name = sys.argv[3] if len(sys.argv) > 3 else None
failures = []
EXPECTED_DIFFERENT = {
    "services/backup/config/bothy-backup.json",   # USB stick path cleared on purpose
    "services/ask/systemd/bothy-ask.service",     # Ask code moved from the home folder to /usr/local/lib/bothy-ask
    "nginx/bothy-main.conf",                      # routes for the compiled knowledge packs, their pictures and the editor
    "services/knowledge-editor/config/bothy-knowledge-editor",           # editor rewritten: packs folder, no LAN port
    "services/knowledge-editor/systemd/bothy-knowledge-editor.service",  # editor token from the gateway
    "services/knowledge-media/config/bothy-knowledge-media",  # media service only on the device; reached through nginx
    "services/knowledge-media/systemd/bothy-knowledge-media.service",  # TMPDIR in its cache folder for the standalone yt-dlp
    "services/kiwix/systemd/bothy-kiwix.service",  # runs as the bothy service user, not the desktop user
    "services/usb-automount/systemd/bothy-usb-automount.service",  # KillMode=process keeps a FUSE mount helper alive
    "services/trackpad/systemd/bothy-trackpad-settings.service",  # creates its state folder before the sandbox starts
    "services/webbrowser/systemd/bothy-native-webbrowser.service",  # the desktop user's name and group, not "user" and 1000
    "services/gaming/systemd/bothy-gaming.service",  # the gateway token that uploads from the Games page arrive with
    "services/maintainability/config/bothy-maintainability.json",  # also checks the Radio page
}


def fail(msg):
    failures.append(msg)
    print("FAIL", msg)


def files():
    for root, dirs, names in os.walk(repo):
        dirs[:] = [d for d in dirs if d not in (".git", "vendor")]
        for n in names:
            p = os.path.join(root, n)
            yield os.path.relpath(p, repo), p


def kind(path):
    if path.endswith(".py"):
        return "python"
    if path.endswith(".sh"):
        return "shell"
    try:
        with open(path, "rb") as fh:
            first = fh.readline()
    except OSError:
        return None
    if first.startswith(b"#!") and b"python" in first:
        return "python"
    if first.startswith(b"#!") and (b"bash" in first or b"/sh" in first):
        return "shell"
    return None


checked = {"python": 0, "shell": 0}
for rel, path in files():
    k = kind(path)
    if k == "python":
        checked[k] += 1
        try:
            tree = ast.parse(open(path, encoding="utf-8").read(), rel)
        except SyntaxError as exc:
            fail(f"{rel}: {exc}")
            continue
        imports = [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Import)
                   and any(a.name == "bothy_conf" for a in n.names)]
        uses = [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Name) and n.id == "bothy_conf"]
        if uses and not imports:
            fail(f"{rel}: uses bothy_conf without importing it")
        elif uses and min(uses) < min(imports):
            fail(f"{rel}: uses bothy_conf on line {min(uses)} before the import on line {min(imports)}")
    elif k == "shell":
        checked[k] += 1
        shell = "sh" if rel.endswith("bothy-conf.sh") else "bash"
        r = subprocess.run([shell, "-n", path], capture_output=True, text=True)
        if r.returncode:
            fail(f"{rel}: {shell} -n: {r.stderr.strip()}")
print(f"syntax: {checked['python']} Python files, {checked['shell']} shell scripts")

# The Python and shell helpers must agree.
common = os.path.join(repo, "services", "common")
probe_py = f"import sys; sys.path.insert(0, {common!r}); import bothy_conf as c; print(c.CONTENT, c.USER, c.HOME)"
probe_sh = f". {os.path.join(common, 'bothy-conf.sh')}; echo \"$BOTHY_CONTENT $BOTHY_USER $BOTHY_HOME\""
with tempfile.TemporaryDirectory() as tmp:
    conf = os.path.join(tmp, "bothy.conf")
    with open(conf, "w") as fh:
        fh.write('# test\nBOTHY_CONTENT="/srv/content"\nBOTHY_USER=nobody\nIGNORED=1\n')
    cases = [
        ("defaults", {"BOTHY_CONF": os.path.join(tmp, "missing")}, "/data user /home/user"),
        ("conf file", {"BOTHY_CONF": conf}, "/srv/content nobody /nonexistent"),
        ("environment wins", {"BOTHY_CONF": conf, "BOTHY_CONTENT": "/mnt/x", "BOTHY_HOME": "/h"},
         "/mnt/x nobody /h"),
    ]
    for name, env, want in cases:
        base = {k: v for k, v in os.environ.items() if not k.startswith("BOTHY_")}
        base.update(env)
        for label, cmd in (("python", [sys.executable, "-c", probe_py]), ("dash", ["sh", "-c", probe_sh]),
                           ("bash", ["bash", "-c", probe_sh])):
            got = subprocess.run(cmd, env=base, capture_output=True, text=True).stdout.strip()
            if got != want:
                fail(f"settings {name} ({label}): got {got!r}, want {want!r}")
print("settings helpers: checked defaults, conf file and environment override in Python, dash and bash")

if originals:
    env = {k: v for k, v in os.environ.items() if not k.startswith("BOTHY_")}
    env["BOTHY_CONF"] = "/nonexistent"
    count = 0
    for root, _, names in os.walk(originals):
        for n in names:
            rel = os.path.relpath(os.path.join(root, n), originals)
            r = subprocess.run([sys.executable, os.path.join(repo, "install", "render.py"), os.path.join(repo, rel)],
                               env=env, capture_output=True)
            count += 1
            rendered = r.stdout
            if old_name:
                for new, old in (("bothy", old_name.lower()), ("Bothy", old_name.capitalize()),
                                 ("BOTHY", old_name.upper())):
                    rendered = rendered.replace(new.encode(), old.encode())
            same = r.returncode == 0 and rendered == open(os.path.join(root, n), "rb").read()
            if rel in EXPECTED_DIFFERENT:
                print(f"render: {rel} differs on purpose" if not same else f"render: {rel} unexpectedly identical")
            elif not same:
                fail(f"render {rel}: differs from the original ({r.stderr.decode().strip()[:200]})")
    print(f"render: {count} templates compared with the deck originals")

print(f"{len(failures)} failure(s)")
sys.exit(min(len(failures), 100))
