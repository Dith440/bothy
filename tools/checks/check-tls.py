#!/usr/bin/env python3
"""The https:// certificate (services/common/bothy_tls.py) in a throwaway root: made once, kept while it fits,
made again for a new address or near its end, always signed by the same authority.

    python3 tools/checks/check-tls.py
"""
import datetime
import ipaddress
import os
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "services/common"))
import bothy_tls  # noqa: E402
from cryptography import x509  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ec  # noqa: E402

failures = []


def check(name, cond, detail=""):
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  -> {detail}"))
    if not cond:
        failures.append(name)


def load(root, name):
    return x509.load_pem_x509_certificate(Path(root, "etc/bothy-tls", name).read_bytes())


def names(cert):
    san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
    return set(san.get_values_for_type(x509.DNSName)), {str(i) for i in san.get_values_for_type(x509.IPAddress)}


root = tempfile.mkdtemp(prefix="bothy-tls-check-")
os.makedirs(os.path.join(root, "var/www/html"))
lan = [ipaddress.ip_address("192.168.1.20")]
changed, fp = bothy_tls.ensure(root, hostname="Bothy", addresses=lan)
ca, server = load(root, "ca.crt"), load(root, "server.crt")
dns, ips = names(server)
check("made on the first run", changed)
check("names the host, host.local and localhost", dns == {"bothy", "bothy.local", "localhost"}, dns)
check("names loopback, the hotspot and the LAN address", {"127.0.0.1", "::1", "10.42.0.1", "192.168.1.20"} <= ips, ips)
check("signed by the Bothy's own authority", server.issuer == ca.subject)
ca.public_key().verify(server.signature, server.tbs_certificate_bytes, ec.ECDSA(server.signature_hash_algorithm))
check("valid for at most 825 days (Apple's limit)",
      server.not_valid_after_utc - server.not_valid_before_utc <= datetime.timedelta(days=825))
check("for web servers only", x509.oid.ExtendedKeyUsageOID.SERVER_AUTH in
      server.extensions.get_extension_for_class(x509.ExtendedKeyUsage).value)
check("private keys readable by root only", all(os.stat(os.path.join(root, "etc/bothy-tls", k)).st_mode & 0o077 == 0
                                                for k in ("ca.key", "server.key")))
check("the authority is published for phones", Path(root, "var/www/html/bothy-ca.crt").read_bytes() == Path(root, "etc/bothy-tls/ca.crt").read_bytes())
check("kept on the next run", bothy_tls.ensure(root, hostname="Bothy", addresses=lan)[0] is False)
changed, fp2 = bothy_tls.ensure(root, hostname="Bothy", addresses=[ipaddress.ip_address("10.0.0.7")])
check("made again for a new address, and keeps the old one", changed and {"10.0.0.7", "192.168.1.20"} <= names(load(root, "server.crt"))[1])
check("the authority stays the same", fp2 == fp and load(root, "ca.crt").serial_number == ca.serial_number)
later = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(days=760)
check("renewed 60 days before its end", bothy_tls.ensure(root, hostname="Bothy", addresses=[], now=later)[0])
Path(root, "etc/bothy-tls/server.crt").write_text("broken")
check("a broken file is replaced", bothy_tls.ensure(root, hostname="Bothy", addresses=[])[0])
print(f"{len(failures)} failure(s)")
sys.exit(1 if failures else 0)
