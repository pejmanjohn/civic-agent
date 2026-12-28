"""Open an official document from an address a stranger wrote. Every download is treated as hostile."""
from __future__ import annotations

import hashlib
import http.client
import ipaddress
import os
import re
import socket
import ssl
import subprocess
import sys
import tempfile
import time
import zlib
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote, urljoin, urlsplit
from urllib.robotparser import RobotFileParser

AGENT = "civic-data-client/1.0"
BIGGEST = 300_000_000
SECONDS = 90
HOPS = 6
PATIENCE = 600          # Seconds for a large document,
SLOWEST = 100_000       # as long as this many bytes arrive each second.
LONGEST_WAIT = 180      # Seconds that we wait when a site asks for it,
MOST_WAITING = 900      # and for one site altogether. A read says how often it may.


class DownloadError(Exception):
    """The address isn't one we will open."""


class CouldNotOpen(DownloadError):
    """The address is fine and the site didn't give us the document. A person may still be able to open it."""


class Busy(CouldNotOpen):
    """The site asks for a pause, and says how long."""

    def __init__(self, says, seconds):
        self.seconds = seconds
        super().__init__(says)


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
    if "\\" in url:
        return "has a backslash in it"
    try:
        parts = urlsplit(url)
        host, port = parts.hostname, parts.port
    except ValueError:
        return "isn't a web address"
    if parts.scheme != "https":
        return "has to start with https://"
    if not host or "." not in host:
        return "has no website in it"
    # Browsers and Python read odd characters differently, so only ordinary names pass. Others have to be in their xn-- form.
    if not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9-]*[a-z0-9]", host):
        return "has odd characters in the website's name"
    if parts.username or parts.password:
        return "has a sign-in name in it"
    if port not in (None, 443):
        return "uses an unusual port"
    try:
        ipaddress.ip_address(host)
    except ValueError:
        return None
    return "is a bare number instead of a website name"


def private_problem(url: str) -> str | None:
    """Why a person's browser shouldn't be sent to an address a stranger wrote, or None. Looks the website up."""
    problem = address_problem(url)
    if problem:
        return problem
    try:
        found = socket.getaddrinfo(urlsplit(url).hostname, 443, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        return "leads to no website"
    return None if all(_public(item[4][0]) for item in found) else "points inside a private network"


@lru_cache(maxsize=64)
def _robots(host):
    """The site's rules for programs, or None when it has none we can read."""
    with tempfile.TemporaryDirectory() as folder:
        try:
            said = fetch(f"https://{host}/robots.txt", Path(folder), limit=1_000_000, seconds=10).path.read_text(encoding="utf-8", errors="replace")
        except DownloadError:
            return None
    rules = RobotFileParser()
    rules.parse(said.splitlines())
    return rules


def allowed(rules, url):
    agents = (AGENT, "GPTBot", "ChatGPT-User", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "Claude-User",
              "Google-Extended", "CCBot", "PerplexityBot", "Amazonbot", "Meta-ExternalAgent", "Applebot-Extended", "Bytespider")
    return all(rules.can_fetch(agent, url) for agent in agents)


def read(url: str, into: Path, limit: int = BIGGEST, seconds: float = SECONDS, waits: int = 0) -> Opened:
    """fetch(), for a page somebody named in a source. A site that asks programs to stay away is left alone,
    and a large document may take longer, as long as it keeps arriving. `waits` is how often we may do as a site says that wants a pause."""
    rules = None if address_problem(url) else _robots(urlsplit(url).hostname)
    if rules and not allowed(rules, url):
        raise CouldNotOpen("this site asks programs not to read it")
    host = urlsplit(url).hostname
    for _ in range(waits):
        try:
            return fetch(url, into, limit, seconds, patient=True)
        except Busy as busy:
            wait_for(host, busy.seconds, busy)
    return fetch(url, into, limit, seconds, patient=True)


_waited: Counter = Counter()


def wait_for(host: str, seconds: int, busy: Busy | None = None) -> None:
    """Does what a site asks for. An agent hears that it can go on with something else, and doesn't try again on its own."""
    if seconds > LONGEST_WAIT or _waited[host] + seconds > MOST_WAITING:
        raise busy or CouldNotOpen(f"{host} asks for longer waits than we have time for")
    _waited[host] += seconds
    print(f"{host} asks programs to wait {seconds} seconds between two files. This waits by itself and then goes on. Leave it running, and do another step meanwhile.", file=sys.stderr, flush=True)
    time.sleep(seconds + 1)


ASKS_TO_WAIT = re.compile(r"\b(?:retry|try again|wait)\b[^0-9]{0,24}([0-9]{1,4})\s*(second|minute)s?\b", re.I)


def _pause(answer) -> int:
    """The seconds that a site asks us to stay away, from its header or in its own words, and 0 when it doesn't say."""
    said = (answer.getheader("Retry-After") or "").strip()
    if re.fullmatch(r"[0-9]{1,9}", said):
        return int(said)
    try:
        return max(1, round((parsedate_to_datetime(said) - datetime.now(timezone.utc)).total_seconds()))
    except (TypeError, ValueError, OverflowError):
        words = ASKS_TO_WAIT.search(answer.read(2000).decode("utf-8", "replace"))
        return int(words[1]) * (60 if words[2].lower() == "minute" else 1) if words else 0


def fetch(url: str, into: Path, limit: int = BIGGEST, seconds: float = SECONDS, patient: bool = False) -> Opened:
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
            pause = _pause(answer) if answer.status in (429, 503) else 0
            if pause:
                raise Busy(f"{first} answered with error {answer.status} and asks for {pause} seconds without us", pause)
            if answer.status != 200:
                raise CouldNotOpen(f"{first} answered with error {answer.status}")
            return _save(answer, url, Path(into), limit, ends, patient)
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


@lru_cache(maxsize=1)
def _trusted() -> ssl.SSLContext:
    """The certificates this computer trusts. A Python that didn't come with the Mac reads an old list and refuses sites that
    every browser opens, such as Texas's and California's data, so the Mac's own list of roots is added."""
    context = ssl.create_default_context()
    if sys.platform == "darwin":
        try:
            roots = subprocess.run(["/usr/bin/security", "find-certificate", "-a", "-p", "/System/Library/Keychains/SystemRootCertificates.keychain"],
                                   capture_output=True, timeout=10, text=True).stdout
            context.load_verify_locations(cadata=roots)
        except (OSError, subprocess.SubprocessError, ssl.SSLError, ValueError):
            pass
    return context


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
            connection.sock = _trusted().wrap_socket(raw, server_hostname=host)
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


def _save(answer, url, into, limit, ends, patient=False):
    began, told = time.monotonic(), str(answer.getheader("Content-Length", "") or "")
    if told.isdigit() and int(told) > limit:
        raise TooLarge(f"the document is {int(told) // 1_000_000} MB, over {limit // 1_000_000} MB")
    if patient and told.isdigit() and int(told) > 30_000_000:
        print(f"Downloading {int(told) // 1_000_000} MB from {urlsplit(url).hostname}. This can take a few minutes.", file=sys.stderr)
    unpack = zlib.decompressobj(47) if answer.getheader("Content-Encoding", "").lower() in ("gzip", "deflate") else None
    digest, size = hashlib.sha256(), 0
    with tempfile.NamedTemporaryFile(dir=into, delete=False) as out:
        while True:
            spent = time.monotonic() - began
            if not patient or spent > PATIENCE or size < SLOWEST * spent:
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
