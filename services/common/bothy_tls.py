"""BOTHY_TLS_V1: the certificate other devices reach this Bothy with (https://).

Each Bothy makes its own small certificate authority once (/etc/bothy-tls/ca.key and ca.crt, 10 years) and signs
the web server's certificate with it (server.key, server.crt). The server certificate names the host name,
<host name>.local, localhost, the hotspot address and the addresses the Bothy has; it is made again when a new
address appears or 60 days before it runs out (800 days: Apple devices refuse longer ones). The authority stays,
so a phone that trusts it keeps trusting the Bothy.

A browser warns once about a certificate it doesn't know. Installing the authority (served at /bothy-ca.crt) on a
phone or laptop takes the warning away. The Bothy's own screen uses http://127.0.0.1/ and needs none of this.

    bothy-tls            make or renew what is missing; print the address and the fingerprint
    bothy-tls --reload   the same, and reload nginx when the server certificate changed (the timer runs this)
"""
import datetime
import ipaddress
import json
import os
import socket
import subprocess
import sys

TLS_DIR = "/etc/bothy-tls"
PUBLIC_CA = "/var/www/html/bothy-ca.crt"
HOTSPOT = "10.42.0.1"           # NetworkManager's shared-connection address (the field hotspot)
SERVER_DAYS = 800
RENEW_DAYS = 60
MAX_ADDRESSES = 24              # addresses kept from earlier certificates, so moving between networks settles


def _crypto():
    from cryptography import x509
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID
    return x509, hashes, serialization, ec, ExtendedKeyUsageOID, NameOID


def current_addresses():
    """The Bothy's own addresses other devices could use: no loopback, no link-local."""
    found = set()
    try:
        out = subprocess.run(["ip", "-j", "addr", "show"], capture_output=True, text=True, timeout=10).stdout
        for link in json.loads(out or "[]"):
            for info in link.get("addr_info", []):
                found.add(info.get("local", ""))
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    kept = set()
    for value in found:
        try:
            address = ipaddress.ip_address(value)
        except ValueError:
            continue
        if not (address.is_loopback or address.is_link_local or address.is_unspecified or address.is_multicast):
            kept.add(address)
    return kept


def wanted_names(hostname=None, addresses=None):
    host = (hostname or socket.gethostname() or "bothy").strip().lower().rstrip(".")
    names = {host, host + ".local", "localhost"} if host != "localhost" else {"localhost"}
    ips = {ipaddress.ip_address("127.0.0.1"), ipaddress.ip_address("::1"), ipaddress.ip_address(HOTSPOT)}
    ips |= current_addresses() if addresses is None else set(addresses)
    return host, names, ips


def _write(path, data, mode):
    tmp = path + ".tmp"
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    with os.fdopen(fd, "wb") as fh:
        fh.write(data)
    os.chmod(tmp, mode)
    os.replace(tmp, path)


def _load(path, loader):
    try:
        with open(path, "rb") as fh:
            return loader(fh.read())
    except (OSError, ValueError):
        return None


def fingerprint(cert):
    x509, hashes, serialization, *_ = _crypto()
    digest = cert.fingerprint(hashes.SHA256()).hex().upper()
    return ":".join(digest[i:i + 2] for i in range(0, len(digest), 2))


def ensure(root="/", hostname=None, addresses=None, now=None):
    """Make the authority and the server certificate if they are missing, outdated or lack a name; returns
    (server certificate changed, CA fingerprint)."""
    x509, hashes, serialization, ec, ExtendedKeyUsageOID, NameOID = _crypto()
    base = os.path.join(root, TLS_DIR.lstrip("/"))
    os.makedirs(base, exist_ok=True)
    os.chmod(base, 0o755)
    now = now or datetime.datetime.now(datetime.timezone.utc)
    host, names, ips = wanted_names(hostname, addresses)
    pem = serialization.Encoding.PEM

    ca_key = _load(os.path.join(base, "ca.key"), lambda b: serialization.load_pem_private_key(b, None))
    ca_cert = _load(os.path.join(base, "ca.crt"), x509.load_pem_x509_certificate)
    if ca_key is None or ca_cert is None or ca_cert.public_key().public_numbers() != ca_key.public_key().public_numbers() \
            or ca_cert.not_valid_after_utc - now < datetime.timedelta(days=RENEW_DAYS):
        ca_key = ec.generate_private_key(ec.SECP256R1())
        subject = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, f"Bothy {host} local authority"),
                             x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Bothy")])
        ca_cert = (x509.CertificateBuilder().subject_name(subject).issuer_name(subject)
                   .public_key(ca_key.public_key()).serial_number(x509.random_serial_number())
                   .not_valid_before(now - datetime.timedelta(minutes=5))
                   .not_valid_after(now + datetime.timedelta(days=3650))
                   .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
                   .add_extension(x509.KeyUsage(digital_signature=False, content_commitment=False,
                                                key_encipherment=False, data_encipherment=False, key_agreement=False,
                                                key_cert_sign=True, crl_sign=True, encipher_only=False,
                                                decipher_only=False), critical=True)
                   .add_extension(x509.SubjectKeyIdentifier.from_public_key(ca_key.public_key()), critical=False)
                   .sign(ca_key, hashes.SHA256()))
        _write(os.path.join(base, "ca.key"), ca_key.private_bytes(
            pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()), 0o600)
        _write(os.path.join(base, "ca.crt"), ca_cert.public_bytes(pem), 0o644)

    cert = _load(os.path.join(base, "server.crt"), x509.load_pem_x509_certificate)
    key = _load(os.path.join(base, "server.key"), lambda b: serialization.load_pem_private_key(b, None))
    have_names, have_ips = set(), set()
    fresh = False
    if cert is not None and key is not None:
        try:
            san = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
            have_names = {n.lower() for n in san.get_values_for_type(x509.DNSName)}
            have_ips = set(san.get_values_for_type(x509.IPAddress))
            ca_cert.public_key().verify(cert.signature, cert.tbs_certificate_bytes,
                                        ec.ECDSA(cert.signature_hash_algorithm))
            fresh = (cert.issuer == ca_cert.subject
                     and cert.public_key().public_numbers() == key.public_key().public_numbers()
                     and cert.not_valid_after_utc - now >= datetime.timedelta(days=RENEW_DAYS)
                     and names <= have_names and ips <= have_ips)
        except Exception:  # missing names, another authority, a broken file: make a new one
            fresh = False
    changed = not fresh
    if changed:
        # Keep addresses the last certificate named (another network the Bothy joins now and then), within reason.
        older = sorted(have_ips - ips, key=str)[:max(0, MAX_ADDRESSES - len(ips))]
        key = ec.generate_private_key(ec.SECP256R1())
        alt = [x509.DNSName(n) for n in sorted(names)] + [x509.IPAddress(i) for i in sorted(ips | set(older), key=str)]
        cert = (x509.CertificateBuilder()
                .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, host)]))
                .issuer_name(ca_cert.subject).public_key(key.public_key())
                .serial_number(x509.random_serial_number())
                .not_valid_before(now - datetime.timedelta(minutes=5))
                .not_valid_after(now + datetime.timedelta(days=SERVER_DAYS))
                .add_extension(x509.SubjectAlternativeName(alt), critical=False)
                .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
                .add_extension(x509.KeyUsage(digital_signature=True, content_commitment=False, key_encipherment=False,
                                             data_encipherment=False, key_agreement=False, key_cert_sign=False,
                                             crl_sign=False, encipher_only=False, decipher_only=False), critical=True)
                .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
                .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(ca_cert.public_key()), critical=False)
                .sign(ca_key, hashes.SHA256()))
        _write(os.path.join(base, "server.key"), key.private_bytes(
            pem, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()), 0o600)
        _write(os.path.join(base, "server.crt"), cert.public_bytes(pem) + ca_cert.public_bytes(pem), 0o644)

    public = os.path.join(root, PUBLIC_CA.lstrip("/"))
    if os.path.isdir(os.path.dirname(public)) and _load(public, lambda b: b) != ca_cert.public_bytes(pem):
        _write(public, ca_cert.public_bytes(pem), 0o644)
    return changed, fingerprint(ca_cert)


def main(argv):
    reload = "--reload" in argv
    if os.geteuid() != 0:
        raise SystemExit("bothy-tls needs root (it writes /etc/bothy-tls).")
    changed, ca_fingerprint = ensure()
    host = socket.gethostname()
    print(f"https://{host}.local/ and https://{HOTSPOT}/ (hotspot)")
    print(f"Certificate authority: /bothy-ca.crt, SHA-256 {ca_fingerprint}")
    if changed:
        print("Made a new server certificate.")
        if reload and subprocess.run(["systemctl", "is-active", "--quiet", "nginx"]).returncode == 0:
            subprocess.run(["systemctl", "reload", "nginx"], check=False)


if __name__ == "__main__":
    main(sys.argv[1:])
