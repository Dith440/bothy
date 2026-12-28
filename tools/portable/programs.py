"""The programs "Bothy in the browser" brings along from other projects: exact files, checked by their SHA-256.

    tools/portable/programs.py DIR     downloads them into DIR (for make-portable.py and build-image.sh)

Python and kiwix-serve for Windows and Linux, and the Python libraries of the Vault and Translate. Kiwix publishes only
MD5 sums; the SHA-256 here are those of the files whose MD5 matched. The libraries are the versions of
install/requirements-translator.txt, built for the Python named here: change them together.
"""
import hashlib
import os
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

KIWIX = "https://download.kiwix.org/release/kiwix-tools/"
PROGRAMS = {
    "python-windows": {
        "name": "Python 3.14.11 for Windows (embeddable package)",
        "url": "https://www.python.org/ftp/python/3.14.11/python-3.14.11-embed-amd64.zip",
        "sha256": "52b9775fe08eb7344068fb2ea161482cd78fdccbbe921603271cd60aaaec5964",
        "licence": "Python Software Foundation License",
        "source": "https://www.python.org/ftp/python/3.14.11/"},
    "python-linux": {
        "name": "Python 3.14.11 for Linux (python-build-standalone), without its tests and tools",
        "url": "https://github.com/astral-sh/python-build-standalone/releases/download/20261215/"
               "cpython-3.14.11%2B20261215-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz",
        "sha256": "af8720bd1e0d71d84f3da6cbf0d8ac93fc1bc381e868f173c880a3f134bd0b19",
        "licence": "Python Software Foundation License; its libraries: see lib/python3.14/LICENSE.txt",
        "source": "https://github.com/astral-sh/python-build-standalone"},
    "kiwix-windows": {
        "name": "kiwix-serve 4.0.0 for Windows",
        "url": KIWIX + "kiwix-tools_win-x86_64-4.0.0.zip",
        "sha256": "cb825b9207b59932787901fed21f9dae3af0aaef98e61d3dfba27d8f98bad168",
        "licence": "GPL-3.0-or-later",
        "source": "https://github.com/kiwix/kiwix-tools"},
    "kiwix-linux": {
        "name": "kiwix-serve 4.0.0 for Linux",
        "url": KIWIX + "kiwix-tools_linux-x86_64-musl-4.0.0.tar.gz",
        "sha256": "9659a98a86a29057a8e2d806e48985b580135eade07eec2c3da1f0c59eaeb1fe",
        "licence": "GPL-3.0-or-later",
        "source": "https://github.com/kiwix/kiwix-tools"},
}
# The libraries: name and version, licence, what for, and the file for each system ("any" fits both).
LIBRARIES = {
    "cryptography 51.0.1": {
        "licence": "Apache-2.0 OR BSD-3-Clause", "what": "the Vault's encryption",
        "windows": ("https://files.pythonhosted.org/packages/18/83/bf4889a36372945397435ab22b9129de03c8c3c6ae5f511fdb160e97797f/"
                "cryptography-51.0.1-cp311-abi3-win_amd64.whl",
                "4cff43c6fde29acf0466adca952a9be5832e08fc4486d2e2bc500578b15c4854"),
        "linux": ("https://files.pythonhosted.org/packages/58/f5/f32332f6ed7c4938c234a69c8a67bb6392fc9923374a7ebc05a405f96d4b/"
                "cryptography-51.0.1-cp311-abi3-manylinux2014_x86_64.manylinux_2_17_x86_64.whl",
                "aed7bd2c5880af4e8dca50e56433c2f796a024fd6320f6eec904e228fccecae9"),
    },
    "cffi 2.1.1": {
        "licence": "MIT-0", "what": "needed by cryptography",
        "windows": ("https://files.pythonhosted.org/packages/a7/06/1c3e01e3ba14c39f6d10bfbac52753b7e22259e38088e5cfe1d704918690/"
                "cffi-2.1.1-cp314-cp314-win_amd64.whl",
                "3222ba5d678f80a030e6afbcc33dc1ae5cb45facabb61cee2c7016b8432fde48"),
        "linux": ("https://files.pythonhosted.org/packages/e9/02/4e7d553a7ac4b4238b38b3c1b80d486e9d4436f8d2acbf87a0997fe3f402/"
                "cffi-2.1.1-cp314-cp314-manylinux2014_x86_64.manylinux_2_17_x86_64.whl",
                "b0431303acaea1089ad4b3e9ce4e6518193def1118d4073ca848635ee4ea2e96"),
    },
    "ctranslate2 4.8.1": {
        "licence": "MIT", "what": "runs the translation models",
        "windows": ("https://files.pythonhosted.org/packages/6c/dc/22a2c874ca8bb6caa7018dfefdff92dddd487db31cf169891c4c6d408091/"
                "ctranslate2-4.8.1-cp314-cp314-win_amd64.whl",
                "a2dcce0a57beee984a691d9daa8fc3fd389f5b6cada2644c34571011833bd5b1"),
        "linux": ("https://files.pythonhosted.org/packages/ee/d0/9816494d5ff0745bdf9abe5af04e57a103a416444e604cbe83a6eb0aed7b/"
                "ctranslate2-4.8.1-cp314-cp314-manylinux_2_27_x86_64.manylinux_2_28_x86_64.whl",
                "e3e3aef4670a6c8dcea367401675f82b49b02c18f5837221bcd7cca90b1707a8"),
    },
    "numpy 2.5.1": {
        "licence": "BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0", "what": "needed by ctranslate2",
        "windows": ("https://files.pythonhosted.org/packages/c1/1a/837f9ed7405adcd7a40538792eb169eddd8fa5630c16a1ef49dae71a30f4/"
                "numpy-2.5.1-cp314-cp314-win_amd64.whl",
                "24d0eb82c0541d3415a33425db64ae439dffccd7b4dbcb30e7c35120205c506a"),
        "linux": ("https://files.pythonhosted.org/packages/41/5f/0f992cb24560673496c5d68de61913b57166ce530ffda07c1f280e0cc464/"
                "numpy-2.5.1-cp314-cp314-manylinux_2_27_x86_64.manylinux_2_28_x86_64.whl",
                "54ad769f17bc2d833b620851989f62054fb9ab93c969d9e1dc3c8e3d56beea21"),
    },
    "sentencepiece 0.2.2": {
        "licence": "Apache-2.0", "what": "splits text for the translation models",
        "windows": ("https://files.pythonhosted.org/packages/33/fe/4906f12c458274edd96387e4baaad7c6f064a2b7c11a1cc2401c8a7bd483/"
                "sentencepiece-0.2.2-cp314-cp314-win_amd64.whl",
                "63250cfab8b80a1ef82a614eb2b3cadfec2c405f870cedc139d08e2f063eb708"),
        "linux": ("https://files.pythonhosted.org/packages/24/b3/718847349da7b25c8220ed86d85b89080af94740b2d87a59198104ae5c51/"
                "sentencepiece-0.2.2-cp314-cp314-manylinux_2_27_x86_64.manylinux_2_28_x86_64.whl",
                "8d44b20234905ff022b7d535f79d1f823ad7670c9851cc4f03cdc34787cdb3ab"),
    },
    "PyYAML 6.0.3": {
        "licence": "MIT", "what": "needed by ctranslate2",
        "windows": ("https://files.pythonhosted.org/packages/23/20/bb6982b26a40bb43951265ba29d4c246ef0ff59c9fdcdf0ed04e0687de4d/"
                "pyyaml-6.0.3-cp314-cp314-win_amd64.whl",
                "4a2e8cebe2ff6ab7d1050ecd59c25d4c8bd7e6f400f5f82b96557ac0abafd0ac"),
        "linux": ("https://files.pythonhosted.org/packages/88/f9/16491d7ed2a919954993e48aa941b200f38040928474c9e85ea9e64222c3/"
                "pyyaml-6.0.3-cp314-cp314-manylinux2014_x86_64.manylinux_2_17_x86_64.manylinux_2_28_x86_64.whl",
                "c458b6d084f9b935061bc36216e8a69a7e293a2f1e68bf956dcd9e6cbcd143f5"),
    },
    "regex 2026.7.10": {
        "licence": "Apache-2.0 AND CNRI-Python", "what": "needed by sacremoses",
        "windows": ("https://files.pythonhosted.org/packages/99/16/5c7050e0ef7dd8889441924ff0a2c33b7f0587c0ccb0953fe7ca997d673b/"
                "regex-2026.7.10-cp314-cp314-win_amd64.whl",
                "2129e4a5e86f26926982d883dff815056f2e98220fdf630e59f961b578a26c43"),
        "linux": ("https://files.pythonhosted.org/packages/a2/ca/a3126888b2c6f33c7e29144fedf85f6d5a52a400024fa045ad8fc0550ef1/"
                "regex-2026.7.10-cp314-cp314-manylinux2014_x86_64.manylinux_2_17_x86_64.manylinux_2_28_x86_64.whl",
                "38a5926601aaccf379512746b86eb0ac1d29121f6c776dac6ac5b31077432f2c"),
    },
    "sacremoses 0.1.1": {
        "licence": "MIT", "what": "splits text for older translation models",
        "any": ("https://files.pythonhosted.org/packages/0b/f0/89ee2bc9da434bd78464f288fdb346bc2932f2ee80a90b2a4bbbac262c74/"
                "sacremoses-0.1.1-py3-none-any.whl",
                "31e04c98b169bfd902144824d191825cd69220cdb4ae4bcf1ec58a7db5587b1a"),
    },
    "joblib 1.6.0": {
        "licence": "BSD-3-Clause", "what": "needed by sacremoses",
        "any": ("https://files.pythonhosted.org/packages/18/53/84099323c2ec4be98d935f63c033ac4151ee83836ca1050ede3b3aadf155/"
                "joblib-1.6.0-py3-none-any.whl",
                "3dbbf9f6e4b592a2357b854608e980fe6390d131d7a82f011a377ef2ebef7aba"),
    },
    "cloudpickle 3.1.3": {
        "licence": "BSD-3-Clause", "what": "needed by joblib",
        "any": ("https://files.pythonhosted.org/packages/a4/42/3b121b42b114919ffc6195a81c1c7065a465f62f46477fbdb87a07699e51/"
                "cloudpickle-3.1.3-py3-none-any.whl",
                "1654f4f18e416447210a63c5c25a135d65a292156aa5fa519dfa4baf7726dddb"),
    },
    "click 8.5.1": {
        "licence": "BSD-3-Clause", "what": "needed by sacremoses",
        "any": ("https://files.pythonhosted.org/packages/31/7d/164b7ffc8624fe9efb4221bf9af485d5c1e41b9ae118045d2b6dc5457d8b/"
                "click-8.5.1-py3-none-any.whl",
                "8bb5376d2006950386f8c6427613334a2acadc5f559cb80e638d00b4df957e37"),
    },
    "tqdm 4.68.4": {
        "licence": "MPL-2.0 AND MIT", "what": "needed by sacremoses",
        "any": ("https://files.pythonhosted.org/packages/22/2a/5e5e750890ada51017d18d0d4c30da696e5b5bd3180947729927628fc3cb/"
                "tqdm-4.68.4-py3-none-any.whl",
                "5168118b2368f48c561afda8020fd79195b1bdb0bdf8086b88442c267a315dc2"),
    },
}
for _name, _library in LIBRARIES.items():
    for _system in ("windows", "linux", "any"):
        if _system in _library:
            PROGRAMS[f"{_name} {_system}"] = {
                "name": f"{_name}, {_library['what']}", "licence": _library["licence"],
                "url": _library[_system][0], "sha256": _library[_system][1],
                "source": f"https://pypi.org/project/{_name.split()[0]}/{_name.split()[1]}/"}


def libraries(system):
    """The keys of the libraries for "windows" or "linux"."""
    return [f"{name} {kind}" for name, library in LIBRARIES.items() for kind in (system, "any") if kind in library]


def path_of(folder, key):
    return Path(folder) / urllib.parse.unquote(PROGRAMS[key]["url"].rsplit("/", 1)[-1])


def checked(folder, key):
    """The downloaded file, only if it is exactly the one named here."""
    path = path_of(folder, key)
    digest = hashlib.sha256()
    with open(path, "rb") as fh:
        while piece := fh.read(1024 * 1024):
            digest.update(piece)
    if digest.hexdigest() != PROGRAMS[key]["sha256"]:
        raise SystemExit(f"{path} isn't the expected file (SHA-256 {digest.hexdigest()}).")
    return path


def fetch_one(folder, key, end):
    program, path = PROGRAMS[key], path_of(folder, key)
    if not path.is_file():
        request = urllib.request.Request(program["url"], headers={"User-Agent": "bothy-build"})
        part = path.with_name(path.name + ".part")
        with urllib.request.urlopen(request, timeout=60) as reply, open(part, "wb") as fh:
            while piece := reply.read(64 * 1024):
                fh.write(piece)
                if time.monotonic() > end:
                    raise TimeoutError("the internet connection is too slow")
        part.replace(path)
    checked(folder, key)
    print(f"  ok  {path.name}", flush=True)


def fetch(folder, minutes=60):
    """All of them. After so many minutes it gives up (TimeoutError)."""
    os.makedirs(folder, exist_ok=True)
    end = time.monotonic() + minutes * 60
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda key: fetch_one(folder, key, end), PROGRAMS))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__.strip())
    fetch(sys.argv[1])
