#!/usr/bin/env python3
"""Test-installs Bothy into a throwaway folder and checks the result. Changes nothing outside that folder.

    check-install.py [REPO]

Runs install.sh --root twice and checks that every listed file is in place, links resolve inside the test
root, no @BOTHY_*@ placeholder is left, programs arrive unchanged, secrets are private, and the second run
changes nothing.
Exit status is the number of failures.
"""
import json
import os
import re
import subprocess
import sys
import tempfile

repo = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "../.."))
failures = []


def fail(msg):
    failures.append(msg)
    print("FAIL", msg)


def install(root, *extra):
    env = {k: v for k, v in os.environ.items() if not k.startswith("BOTHY_")}
    r = subprocess.run(["sh", os.path.join(repo, "install.sh"), "--root", root, "--user", "user", *extra],
                       capture_output=True, text=True, env=env)
    if r.returncode:
        fail(f"installer exited with {r.returncode}: {r.stderr.strip()[-400:]}")
    return r.stdout


def resolve(root, path, depth=0):
    """Follow links inside the test root, treating absolute targets as root-relative."""
    while os.path.islink(path) and depth < 20:
        target = os.readlink(path)
        path = root + target if target.startswith("/") else os.path.join(os.path.dirname(path), target)
        depth += 1
    return path


with tempfile.TemporaryDirectory() as root:
    first = install(root)
    rows = [line.rstrip("\n").split("\t") for line in open(os.path.join(repo, "install/files.tsv"))
            if not line.startswith("#") and line.strip()]
    expected = [r for r in rows if r[1] != "-"]
    values = {"@BOTHY_HOME@": "/home/user", "@BOTHY_CONTENT@": "/data", "@BOTHY_USER@": "user"}
    missing = 0
    for repo_path, install_path, *_ in expected:
        for key, value in values.items():
            install_path = install_path.replace(key, value)
        p = root + install_path
        if not os.path.lexists(p) or not os.path.exists(resolve(root, p)):
            missing += 1
            if missing <= 10:
                fail(f"not in place: {install_path}")
    print(f"files: {len(expected) - missing} of {len(expected)} in place")

    links = 0
    for dirpath, dirnames, filenames in os.walk(root):
        for name in dirnames + filenames:
            p = os.path.join(dirpath, name)
            if os.path.islink(p) and not os.readlink(p).startswith("/data/"):
                links += 1
                if not os.path.exists(resolve(root, p)):
                    fail(f"broken link: {p[len(root):]} -> {os.readlink(p)}")
    print(f"links: {links} checked")

    release = os.path.join(root, "opt/bothy/current")
    left = [os.path.relpath(os.path.join(d, f), release) for d, _, fs in os.walk(os.path.realpath(release)) for f in fs
            if f != "render.py" and b"@BOTHY_" in open(os.path.join(d, f), "rb").read().replace(b"@BOTHY_*@", b"")]
    for p in left:
        fail(f"placeholder left in {p}")
    print(f"placeholders: {len(left)} left")

    # Programs must arrive exactly as in the repo: the installer fills placeholders in every file it copies, so a
    # program whose code spelled one out would be silently changed (bothy doctor once was).
    programs = [r[0] for r in expected if r[0].endswith(".py") or r[0].startswith("tools/") or "/bin/" in r[0]]
    changed = [p for p in programs
               if open(os.path.join(repo, p), "rb").read() != open(os.path.join(release, p), "rb").read()]
    for p in changed:
        fail(f"the installer changed the program {p} (it must not contain a literal placeholder)")
    print(f"programs: {len(programs) - len(changed)} of {len(programs)} installed unchanged")

    for secret in ("etc/bothy-settings/audit.key", "etc/bothy-api-gateway/upstreams.json",
                   "etc/bothy-api-gateway/media.env", "etc/bothy-api-gateway/knowledge-media.env",
                   "etc/bothy-tls/ca.key", "etc/bothy-tls/server.key",
                   "etc/bothy-native-webbrowser/token"):
        p = os.path.join(root, secret)
        if not os.path.isfile(p):
            fail(f"secret missing: /{secret}")
        elif os.stat(p).st_mode & 0o004:
            fail(f"secret readable by everyone: /{secret}")
    print("secrets: checked")

    # The services that read outside data run as the bothy service user, never as the desktop user (or root); the
    # ones that need the desktop session or its USB drives stay with the desktop user.
    service_user = {"bothy-ask", "bothy-kiwix", "bothy-maps", "bothy-library", "bothy-meshtastic-demo", "bothy-notes", "bothy-sdr"}
    desktop_user = {"bothy-terminal", "bothy-trackpad-settings", "bothy-transfer", "bothy-gaming",
                    "bothy-native-webbrowser", "bothy-knowledge-editor", "bothy-knowledge-media"}
    for unit in sorted(service_user | desktop_user):
        p = resolve(root, os.path.join(root, "etc/systemd/system", unit + ".service"))
        text = open(p).read() if os.path.isfile(p) else ""
        user = (re.search(r"^User=(\S+)", text, re.M) or [None, None])[1]
        want = "bothy" if unit in service_user else "user"
        if user != want:
            fail(f"{unit} runs as {user}, not {want}")
    print(f"service user: {len(service_user)} services run as bothy, {len(desktop_user)} as the desktop user")

    # The kiosk login link a kiosk install made (a test install doesn't make one) must survive a later run without
    # the kiosk step, as Settings -> Updates does: otherwise the device would boot to a login screen.
    kiosk = os.path.join(root, "etc/lightdm/lightdm.conf.d/90-bothy-kiosk.conf")
    kiosk_target = "/opt/bothy/current/kiosk/config/lightdm-bothy.conf"
    os.makedirs(os.path.dirname(kiosk), exist_ok=True)
    os.symlink(kiosk_target, kiosk)
    state_path = os.path.join(root, "var/lib/bothy/install.json")
    state = json.load(open(state_path))
    state["links"] = sorted(state["links"] + ["/etc/lightdm/lightdm.conf.d/90-bothy-kiosk.conf"])
    json.dump(state, open(state_path, "w"))

    second = install(root)
    m = re.search(r"(\d+) new links, \d+ unchanged, (\d+) settings files created", second)
    if not m or m.groups() != ("0", "0") or "created: nothing, all present" not in second:
        fail("a second run changed something:\n" + second[-600:])
    else:
        print("second run: nothing changed")
    releases = os.listdir(os.path.join(root, "opt/bothy/releases"))
    if releases != [os.path.basename(os.path.realpath(release))]:
        fail(f"a second run of the same version left something beside the release: {sorted(releases)}")
    kept = os.path.islink(kiosk) and os.readlink(kiosk) == kiosk_target
    recorded = "/etc/lightdm/lightdm.conf.d/90-bothy-kiosk.conf" in json.load(open(state_path))["links"]
    if not (kept and recorded):
        fail(f"the kiosk login link didn't survive a run without the kiosk step (kept {kept}, recorded {recorded})")
    else:
        print("kiosk login: kept by a run without the kiosk step")

    # The Design step (BOTHY_INSTALL_DESIGN_V1): Classic unless --design says otherwise, kept by later runs with the
    # device's theme, written to bothy.conf, the pages' copy (/bothy/look.js) and the install record.
    conf_path, page_path = os.path.join(root, "etc/bothy/bothy.conf"), os.path.join(root, "var/lib/bothy/look.js")

    def look():
        conf = open(conf_path, encoding="utf-8").read()
        values = dict(re.findall(r"^(BOTHY_DESIGN|BOTHY_THEME)=(.*)$", conf, re.M))
        page = re.search(r"BOTHY_DEVICE_LOOK = (\{.*\});", open(page_path).read()) if os.path.isfile(page_path) else None
        page = json.loads(page.group(1)) if page else {}
        return (values.get("BOTHY_DESIGN"), values.get("BOTHY_THEME"), page.get("design"), page.get("theme"),
                json.load(open(state_path)).get("design"))

    def expect(name, want):
        got = look()
        if got != want:
            fail(f"design: {name}: conf, page and record are {got}, not {want}")
        else:
            print(f"design: {name}")

    expect("a first install is Classic", ("classic", "", "classic", "peat", "classic"))
    install(root, "--design", "rugged")
    expect("--design rugged starts with Field kit", ("rugged", "field", "rugged", "field", "rugged"))
    conf = open(conf_path, encoding="utf-8").read()
    open(conf_path, "w", encoding="utf-8").write(conf.replace("BOTHY_THEME=field", "BOTHY_THEME=signal"))
    install(root)
    expect("an update keeps the design and the device's theme", ("rugged", "signal", "rugged", "signal", "rugged"))
    install(root, "--design", "ranger")
    expect("--design ranger starts with Forest", ("ranger", "forest", "ranger", "forest", "ranger"))
    install(root, "--design", "signal")
    expect("--design signal starts with Amber", ("signal", "amber", "signal", "amber", "signal"))
    install(root, "--design", "hearth")
    expect("--design hearth starts with Lamplight", ("hearth", "lamplight", "hearth", "lamplight", "hearth"))
    install(root, "--design", "classic")
    expect("--design classic switches back", ("classic", "peat", "classic", "peat", "classic"))
    conf = open(conf_path, encoding="utf-8").read()
    open(conf_path, "w", encoding="utf-8").write(re.sub(r"^BOTHY_(DESIGN|THEME)=.*\n", "", conf, flags=re.M))
    install(root)
    expect("an update from before designs adds the lines", ("classic", "peat", "classic", "peat", "classic"))

# A PC and a Pi get the packages meant for them, and a PC's own login (GDM, SDDM) is left alone.
import importlib.util  # noqa: E402
import types  # noqa: E402

spec = importlib.util.spec_from_file_location("bothy_install", os.path.join(repo, "install/bothy-install.py"))
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)
with tempfile.TemporaryDirectory() as root:
    def machine(pc, kiosk):
        fake = types.SimpleNamespace(pc=pc, kiosk=kiosk, root=root)
        fake.path = lambda p: os.path.join(root, p.lstrip("/"))
        return fake
    for pc, kiosk, has_raspi, has_lightdm in ((False, True, True, False), (True, True, False, True),
                                              (True, False, False, False)):
        wanted = installer.Installer.wanted_packages(machine(pc, kiosk))
        if ("raspi-utils" in wanted, "lightdm" in wanted) != (has_raspi, has_lightdm) or "pc" in wanted or "pi" in wanted:
            fail(f"packages for {'a PC' if pc else 'a Pi'}{' with the kiosk' if kiosk else ''}: "
                 f"raspi-utils {'raspi-utils' in wanted}, lightdm {'lightdm' in wanted}")
    manager = os.path.join(root, "etc/systemd/system/display-manager.service")
    found = [installer.Installer.other_display_manager(machine(True, True))]
    os.makedirs(os.path.dirname(manager))
    for unit in ("/lib/systemd/system/lightdm.service", "/lib/systemd/system/gdm3.service",
                 "/usr/lib/systemd/system/sddm.service"):
        if os.path.lexists(manager):
            os.remove(manager)
        os.symlink(unit, manager)
        found.append(installer.Installer.other_display_manager(machine(True, True)))
    if found != [None, None, "GDM", "SDDM"]:
        fail(f"display managers found: {found}")
    else:
        print("PC and Pi: the right packages; GDM and SDDM are left alone")

print(f"{len(failures)} failure(s)")
sys.exit(min(len(failures), 100))
