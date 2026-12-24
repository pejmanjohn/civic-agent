"""Open an official document from an address a stranger wrote. Every download is treated as hostile."""
from __future__ import annotations

import hashlib
import http.client
import ipaddress
import os
import socket
import ssl
import tempfile
import time
import zlib
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote, urljoin, urlsplit

AGENT = "civic-data-client/1.0"
BIGGEST = 300_000_000
SECONDS = 90
HOPS = 6


class DownloadError(Exception):
    """The address isn't one we will open."""


class CouldNotOpen(DownloadError):
    """The address is fine and the site didn't give us the document. A person may still be able to open it."""


class TooLarge(DownloadError):
    """The document is real and bigger than we will fetch."""


@dataclass
class Opened:
    path: Path
    url: str
    sha256: str
    kind: str
    size: int


def address_problem(url: str) -> str | None:
    """Why an address can't be used at all, or None. Looks only at the text."""
    if not isinstance(url, str) or not url or any(c.isspace() or ord(c) < 32 for c in url):
        return "is empty or has a space in it"
    try:
        parts = urlsplit(url)
        host, port = parts.hostname, parts.port
    except ValueError:
        return "isn't a web address"
    if parts.scheme != "https":
        return "has to start with https://"
    if not host or "." not in host:
        return "has no website in it"
    if parts.username or parts.password:
        return "has a sign-in name in it"
    if port not in (None, 443):
        return "uses an unusual port"
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return None
    return "is a bare number instead of a website name"


def fetch(url: str, into: Path, limit: int = BIGGEST, seconds: float = SECONDS) -> Opened:
    """Download to a file in the folder `into`, following redirects one by one and checking each."""
    ends = time.monotonic() + seconds
    first = urlsplit(url).hostname if not address_problem(url) else ""
    for _ in range(HOPS):
        problem = address_problem(url)
        if problem:
            raise DownloadError(f"{url[:200]} {problem}")
        connection = _connect(urlsplit(url).hostname, ends)
        try:
            answer = _ask(connection, url)
            if answer.status in (301, 302, 303, 307, 308):
                url = urljoin(url, quote(answer.getheader("Location") or "", safe="%/:=&?~#+!$,;'@()*[]"))
                continue
            if answer.status != 200:
                raise CouldNotOpen(f"{first} answered with error {answer.status}")
            return _save(answer, url, Path(into), limit, ends)
        except (OSError, http.client.HTTPException, zlib.error) as error:
            raise CouldNotOpen(f"{first} didn't send the document ({type(error).__name__})") from None
        finally:
            connection.close()
    raise CouldNotOpen(f"{first} kept sending us to another address")


def keep(url: str, sha256: str, path: Path) -> None:
    """Fetch a large national file once and keep it under its fingerprint."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as folder:
        got = fetch(url, Path(folder), limit=2_000_000_000, seconds=1800)
        if got.sha256 != sha256.lower():
            raise DownloadError("The download doesn't match its fingerprint in source.json")
        os.replace(got.path, path)


def _connect(host, ends):
    try:
        found = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        raise CouldNotOpen(f"there is no website called {host}") from None
    addresses = [item[4][0] for item in found]
    if not all(_public(a) for a in addresses):
        raise DownloadError(f"{host} points inside a private network")
    trouble = None
    for address in dict.fromkeys(addresses):
        try:
            connection = http.client.HTTPSConnection(host, timeout=_left(ends, 20))
            # Connect to the address that was just checked, so a second lookup can't give another one.
            raw = socket.create_connection((address, 443), timeout=_left(ends, 20))
            connection.sock = ssl.create_default_context().wrap_socket(raw, server_hostname=host)
            return connection
        except OSError as error:
            trouble = error
    raise CouldNotOpen(f"{host} didn't answer ({type(trouble).__name__})")


def _public(address):
    ip = ipaddress.ip_address(address.split("%")[0])
    ip = getattr(ip, "ipv4_mapped", None) or ip
    return ip.is_global and not ip.is_multicast


def _left(ends, most):
    left = ends - time.monotonic()
    if left <= 0:
        raise CouldNotOpen("the document took too long to arrive")
    return min(left, most)


def _ask(connection, url):
    parts = urlsplit(url)
    path = quote(parts.path or "/", safe="%/:=&~+!$,;'@()*[]") + (
        "?" + quote(parts.query, safe="%/:=&?~+!$,;'@()*[]") if parts.query else "")
    connection.request("GET", path, headers={"User-Agent": AGENT, "Accept": "*/*", "Accept-Encoding": "identity"})
    return connection.getresponse()


def _save(answer, url, into, limit, ends):
    unpack = zlib.decompressobj(47) if answer.getheader("Content-Encoding", "").lower() in ("gzip", "deflate") else None
    digest, size = hashlib.sha256(), 0
    with tempfile.NamedTemporaryFile(dir=into, delete=False) as out:
        while True:
            _left(ends, 1)
            block = answer.read(1 << 16)
            if not block:
                break
            pieces = [block]
            if unpack:
                pieces = [unpack.decompress(block, 1 << 22)]
                while unpack.unconsumed_tail and size + sum(map(len, pieces)) <= limit:
                    pieces.append(unpack.decompress(unpack.unconsumed_tail, 1 << 22))
            for piece in pieces:
                size += len(piece)
                if size > limit:
                    raise TooLarge(f"the document is over {limit // 1_000_000} MB")
                digest.update(piece)
                out.write(piece)
    return Opened(Path(out.name), url, digest.hexdigest(), answer.getheader("Content-Type", "").split(";")[0].lower(), size)
