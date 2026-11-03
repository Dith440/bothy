#!/usr/bin/env python3
"""Checks the deck-settings refactor without installing anything.

    check-settings.py REPO [ORIGINALS]

1. Every Python file compiles, and every shell script passes `bash -n` (`sh -n` for sourced helpers).
2. Files using cyberdeck_conf import it before the first use.
3. cyberdeck_conf.py and cyberdeck-conf.sh agree: defaults, conf file, environment override.
4. With ORIGINALS (the pre-template files at the same relative paths): rendering every template with
   the default settings gives back the original file byte for byte.
Exit status is the number of failures.
"""
import ast
import os
import subprocess
import sys
import tempfile

repo = os.path.abspath(sys.argv[1])
originals = os.path.abspath(sys.argv[2]) if len(sys.argv) > 2 else None
failures = []
EXPECTED_DIFFERENT = {"services/backup/config/cyberdeck-backup.json"}  # USB stick path cleared on purpose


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
                   and any(a.name == "cyberdeck_conf" for a in n.names)]
        uses = [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Name) and n.id == "cyberdeck_conf"]
        if uses and not imports:
            fail(f"{rel}: uses cyberdeck_conf without importing it")
        elif uses and min(uses) < min(imports):
            fail(f"{rel}: uses cyberdeck_conf on line {min(uses)} before the import on line {min(imports)}")
    elif k == "shell":
        checked[k] += 1
        shell = "sh" if rel.endswith("cyberdeck-conf.sh") else "bash"
        r = subprocess.run([shell, "-n", path], capture_output=True, text=True)
        if r.returncode:
            fail(f"{rel}: {shell} -n: {r.stderr.strip()}")
print(f"syntax: {checked['python']} Python files, {checked['shell']} shell scripts")

# The Python and shell helpers must agree.
common = os.path.join(repo, "services", "common")
probe_py = f"import sys; sys.path.insert(0, {common!r}); import cyberdeck_conf as c; print(c.CONTENT, c.USER, c.HOME)"
probe_sh = f". {os.path.join(common, 'cyberdeck-conf.sh')}; echo \"$CYBERDECK_CONTENT $CYBERDECK_USER $CYBERDECK_HOME\""
with tempfile.TemporaryDirectory() as tmp:
    conf = os.path.join(tmp, "cyberdeck.conf")
    with open(conf, "w") as fh:
        fh.write('# test\nCYBERDECK_CONTENT="/srv/content"\nCYBERDECK_USER=nobody\nIGNORED=1\n')
    cases = [
        ("defaults", {"CYBERDECK_CONF": os.path.join(tmp, "missing")}, "/data user /home/user"),
        ("conf file", {"CYBERDECK_CONF": conf}, "/srv/content nobody /nonexistent"),
        ("environment wins", {"CYBERDECK_CONF": conf, "CYBERDECK_CONTENT": "/mnt/x", "CYBERDECK_HOME": "/h"},
         "/mnt/x nobody /h"),
    ]
    for name, env, want in cases:
        base = {k: v for k, v in os.environ.items() if not k.startswith("CYBERDECK_")}
        base.update(env)
        for label, cmd in (("python", [sys.executable, "-c", probe_py]), ("dash", ["sh", "-c", probe_sh]),
                           ("bash", ["bash", "-c", probe_sh])):
            got = subprocess.run(cmd, env=base, capture_output=True, text=True).stdout.strip()
            if got != want:
                fail(f"settings {name} ({label}): got {got!r}, want {want!r}")
print("settings helpers: checked defaults, conf file and environment override in Python, dash and bash")

if originals:
    env = {k: v for k, v in os.environ.items() if not k.startswith("CYBERDECK_")}
    env["CYBERDECK_CONF"] = "/nonexistent"
    count = 0
    for root, _, names in os.walk(originals):
        for n in names:
            rel = os.path.relpath(os.path.join(root, n), originals)
            r = subprocess.run([sys.executable, os.path.join(repo, "install", "render.py"), os.path.join(repo, rel)],
                               env=env, capture_output=True)
            count += 1
            same = r.returncode == 0 and r.stdout == open(os.path.join(root, n), "rb").read()
            if rel in EXPECTED_DIFFERENT:
                print(f"render: {rel} differs on purpose" if not same else f"render: {rel} unexpectedly identical")
            elif not same:
                fail(f"render {rel}: differs from the original ({r.stderr.decode().strip()[:200]})")
    print(f"render: {count} templates compared with the deck originals")

print(f"{len(failures)} failure(s)")
sys.exit(min(len(failures), 100))
