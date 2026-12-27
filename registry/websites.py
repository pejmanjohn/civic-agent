"""Do the official websites in this directory still open, and are they still whose we say they are?

    python3 -I registry/websites.py look <list.csv> <out.jsonl>     open each address once. The list has the columns id and url
    python3 -I registry/websites.py all <visits.jsonl> [8] [2000]   visit every website in the registry once, 8 at a time, first or only places of that many people. It goes on where it stopped
    python3 -I registry/websites.py settle <visits.jsonl> <settled.json>   open the lost ones a second time, and find a proven address for a place that has none
    python3 -I registry/websites.py settled <settled.json> <visits.jsonl> [lost|new]  write that into websites/checked.csv, websites/unsure.csv and the state files, all at once or only one part
    python3 -I registry/websites.py month <websites.json>           open them all, and list the dead. Once a month, on GitHub
    python3 -I registry/websites.py take <websites.json>            write the dead of a month into websites/checked.csv
    python3 -I registry/websites.py apply                           write what websites/checked.csv says into the state files
    python3 -I registry/websites.py sent <sent.json> <out.json>     open the websites that people sent for places we have none for, and say whose they are
    python3 -I registry/websites.py gov <current-full.csv>          write websites/gov.csv, which .gov name the federal list gives to which place.
    python3 -I registry/websites.py water <SDWA_PUB_WATER_SYSTEMS.csv>    write websites/water.csv, at which name a town's own water system gets its mail, from EPA's https://echo.epa.gov/files/echodownloads/SDWA_latest_downloads.zip
                                                                    The list: https://github.com/cisagov/dotgov-data

Polite: it reads robots.txt, stops when a site asks programs to stay out, opens one page of each site, waits between two
requests to one host, and says plainly what it is. A site that refuses us may open for a person, so nobody calls it dead.
An address is lost when it is seen twice, at least half an hour apart, to have no such name, no page (404, 410, or a web company's empty one), a seller of
names or somebody else's page. When nothing answers, the Internet Archive must not have been there lately either. verdict() has the rule. Of a visit only counts and addresses
are kept, and never a word that a stranger wrote."""
from __future__ import annotations

import csv
import gzip
import hashlib
import html
import http.client
import json
import re
import socket
import ssl
import sys
import tempfile
import threading
import time
import urllib.request
import warnings
import zlib
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote, urljoin, urlsplit
from urllib.robotparser import RobotFileParser

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from engine import download, registry

CHECKED = ROOT / "websites" / "checked.csv"
BY_EYE = ROOT / "websites" / "by-eye.csv"               # Pages that say so little that verdict() takes them for a stranger's, and that somebody opened and knew.
UNSURE_LIST = ROOT / "websites" / "unsure.csv"          # The addresses that stay, and that no program can vouch for. Pages say "website" there, and not "own website".
FIELDS = "place was what_happened website proof checked".split()
AGENT, HOPS, MOST, PAUSE = download.AGENT, 6, 400_000, 1.5
CONNECT, READ, EACH = 12, 20, 120
FIRST = 2000
# What a visit can end in. The last four are dead, or as good as dead once they are asked again.
OPENS, REFUSED, STAY_OUT, SILENT, ERROR, GONE, NO_ANSWER, NO_NAME, FOR_SALE, TAKEN = "opens refused stay-out silent error gone no-answer no-name for-sale taken".split()
EMPTY = "empty"
DEAD = {NO_NAME, FOR_SALE, TAKEN}


class Trouble(Exception):
    pass


def _context(strict):
    context = ssl.create_default_context() if not strict else download._trusted()
    if not strict:      # Only to see whose page it is. A person's browser would show a warning.
        context.check_hostname, context.verify_mode = False, ssl.CERT_NONE
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            context.minimum_version = ssl.TLSVersion.TLSv1
        context.set_ciphers("DEFAULT:@SECLEVEL=0")
    return context


def _connect(scheme, host, port):
    try:
        found = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (OSError, UnicodeError):
        raise Trouble(NO_NAME) from None
    addresses = [a for a in dict.fromkeys(item[4][0] for item in found) if download._public(a)]
    if not addresses:
        raise Trouble(NO_NAME)
    trouble = None
    for address in sorted(addresses, key=lambda a: ":" in a)[:2]:
        try:
            raw = socket.create_connection((address, port), timeout=CONNECT)
        except OSError as error:
            trouble = error
            continue
        if scheme == "http":
            return raw, True
        try:
            return download._trusted().wrap_socket(raw, server_hostname=host), True
        except ssl.SSLCertVerificationError:
            raw = socket.create_connection((address, port), timeout=CONNECT)
            try:
                return _context(False).wrap_socket(raw, server_hostname=host), False
            except OSError:
                raise Trouble(SILENT) from None
        except OSError:
            raise Trouble(SILENT) from None
    raise Trouble(NO_ANSWER) from trouble


def _hang_up(raw, cut):
    cut.set()
    try:
        raw.shutdown(socket.SHUT_RDWR)
    except OSError:
        pass


def ask(url, most=MOST):
    """One page, following redirects: {status, url, headers, body, safe}."""
    safe = True
    for _ in range(HOPS):
        parts = urlsplit(url)
        host = (parts.hostname or "").rstrip(".")
        if parts.scheme not in ("http", "https") or not re.fullmatch(r"[a-z0-9.-]+\.[a-z0-9-]{2,}", host) or parts.port not in (None, 80, 443):
            raise Trouble(ERROR)
        raw, good = _connect(parts.scheme, host, parts.port or (443 if parts.scheme == "https" else 80))
        safe = safe and good
        # A site that sends a byte now and then would never run into the limit of one read. This ends the whole answer.
        cut = threading.Event()
        late = threading.Timer(READ, _hang_up, (raw, cut))
        late.daemon = True
        late.start()
        try:
            raw.settimeout(READ)
            connection = http.client.HTTPConnection(host)
            connection.sock = raw
            path = quote(parts.path or "/", safe="%/:=&~+!$,;'@()*[]") + ("?" + quote(parts.query, safe="%/:=&?~+!$,;'@()*[]") if parts.query else "")
            connection.request("GET", path, headers={"User-Agent": AGENT, "Accept": "text/html,*/*;q=0.5", "Accept-Encoding": "gzip"})
            answer = connection.getresponse()
            if answer.status in (301, 302, 303, 307, 308) and answer.getheader("Location"):
                url = urljoin(url, quote(answer.getheader("Location"), safe="%/:=&?~#+!$,;'@()*[]"))
                continue
            body = b""
            while len(body) < most:
                block = answer.read1(1 << 15)
                if not block:
                    break
                body += block
            if cut.is_set() and not body:
                raise Trouble(SILENT)
            if answer.getheader("Content-Encoding", "").lower() == "gzip":
                body = zlib.decompressobj(47).decompress(body, most)
            return dict(status=answer.status, url=url, body=body, safe=safe, server=(answer.getheader("Server") or "")[:40])
        except (OSError, http.client.HTTPException, zlib.error, ValueError):
            raise Trouble(SILENT) from None
        finally:
            late.cancel()
            raw.close()
    raise Trouble(ERROR)


def exists(host):
    """Does a second name server know this name? Ours can fail under load. None when that one can't be asked."""
    for kind in ("A", "AAAA"):
        try:
            asked = urllib.request.Request(f"https://cloudflare-dns.com/dns-query?name={quote(host)}&type={kind}", headers={"Accept": "application/dns-json", "User-Agent": AGENT})
            with urllib.request.urlopen(asked, timeout=15) as answer:
                said = json.load(answer)
        except (OSError, ValueError):
            return None
        if any(item.get("type") in (1, 28) for item in said.get("Answer") or ()):
            return True
    return False        # No such name, or its own name servers are gone. A person gets the same.


CHALLENGE = re.compile(rb"just a moment|cf-chl|captcha|access denied|request (?:unsuccessful|rejected)|incapsula|attention required|checking your browser|pardon our interruption|enable javascript and cookies|akamai", re.I)
SALE = re.compile(r"(?:this |the )?domain(?: name)?(?: \S{1,80})? (?:is|may ?be|could be) (?:available )?for sale|\b[a-z0-9-]+\.(?:com|net|org|us|info) (?:is )?for sale|buy this domain|domain (?:is )?parked|parked (?:free|domain)|hugedomains|sedoparking|"
                  r"this domain has expired|domain has been registered|make an offer on this domain|/lander[\"']|parkingcrew|bodis\.com|related searches", re.I)
SELLERS = re.compile(r"(?:^|\.)(?:hugedomains|afternic|sedo|dan|bodis|parkingcrew|undeveloped|domainmarket|buydomains|atom|squadhelp)\.com$|^ww\d+\.|forsale\.godaddy")
BETS = re.compile(r"\b(?:slot gacor|situs|judi|togel|casino|betting|sportsbook|poker online|viagra|cialis|porn|xxx|escort)\b", re.I)
# Somebody else bought a town's old name. Only the title counts, because the page of a town can write about a casino in it.
OTHERS = re.compile(r"\b(?:slots? gacor|gacor|slots? online|online slots?|slot ?\d{2,4}|(?:login|link|rtp|demo|depo|situs|main) slot|slot (?:login|qris|resmi|koi)|situs|judi|\w{0,20}(?:togel|toto)|toto (?:hk|macau|slot)|sbobet|ufabet|1win|"
                    r"baccarat|maxwin|daftar|terpercaya|resmi|terkini|r\u0259smi|sabung ayam|live draw|keluaran|pengeluaran|(?:online|crypto|live|new|\w+) casino (?:online|greece|canada|australia|login|bonus|guide|sites?|\w+ \u2014)|(?:online|crypto) casinos?|casinos? (?:online|sites?)|"
                    r"(?:sports|crypto|online) betting|betting (?:sites?|tips|platform)|sportsbooks?|bookmakers?|phone sex|sex videos?|escorts?|porn)\b|\u0e2a\u0e25\u0e47\u0e2d\u0e15", re.I)
# What a seller's page or an empty one is called.
UNUSED = re.compile(r"\bdomain (?:is )?(?:for sale|expired|suspended|parked|marketplace|acquisition)|\b(?:suspended|expired|premium|parked|brand new|new|neue) domain\b|\.(?:com|net|org|us|info) (?:is )?for sale|bid on the domain|domain names?\b.*\bmarketplace|marketplace\b.*\bdomain", re.I)
# Anybody can buy a name that ends in .us. One under its state, such as ci.salem.or.us, is given to a government.
# What a web company or a new server shows where nobody has put a page, or has taken it away. Only at the beginning of a page with few words: a town's own page can say "under construction", too.
NOTHING = re.compile(r"(?:iis windows server|internet information services|welcome to (?:nginx|wildfly|centos)|nginx proxy - ready|(?:\S+ ){0,4}apache2? \S* ?default page|it works!$|(?:www\.)?web page under construction|"
                     r"(?:error )?404(?: error)?(?: ?[-:])? ?(?:file|page|not|the)\b|(?:sorry, )?page (?:was )?not found|account suspended|site ready this site is ready|index of /|live \d$|namebright - coming soon|welcome \S+ - \w+\.com affordable|"
                     r"error\. page cannot be displayed|do not sell or share my personal information$|default web ?(?:site )?page)", re.I)
OFFICIAL = re.compile(r"\.(?:gov|edu|mil)$|\.[a-z]{2}\.us$")
OFFICES = re.compile(r"\b(city|town|village|borough|township|county|parish) (?:council|hall|clerk|manager|administrator|commission(?:ers)?|board|attorney|treasurer|court)\b|"
                     r"\b(board of (?:education|trustees|commissioners|supervisors|selectmen|directors)|school board|superintendent|select ?board|public works|police department|building permit|"
                     r"agendas?(?: (?:and|&) minutes)?|ordinances?|bids|rfps?|utility billing|enrollment|lunch menus?|bell schedule|assessor|sheriff|recorder|planning (?:and|&) zoning)\b", re.I)
GOVERNMENT_ONLY = re.compile(r"civicplus|civicengage|govoffice|revize|municode|granicus|legistar|civiclive|municipalimpact|townweb|town ?web design|catalis|evogov|municipalcms|ecode360|boarddocs|"
                             r"apptegy|thrillshare|finalsite|edlio|blackboard|schoolwires|schoolblocks|parentsquare|edlioschool|schoolinsites|aptg|governmentwindow|gov\.web|heygov|generalcode|proudcity", re.I)
SKIPPED = ("script", "style", "noscript", "template", "svg")
ATTRIBUTE = re.compile(r"""\b(name|property|content|alt|href)\s{0,5}=\s{0,5}(?:"([^"]{0,2000})"|'([^']{0,2000})')""", re.I)


# A website writes this on a link that it doesn't answer for, most often one in a comment.
STRANGERS = {"nofollow", "ugc", "sponsored"}
# One attribute after the other, as a browser takes them. So nothing that stands inside a value can pass for one, such as an address that ends with "?rel=".
ONE = re.compile(r"""[\s/]*([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>][^\s>]*)))?""")


def attributes(tag):
    """{"href": …, "rel": …} of the inside of one tag, or None when it can't be read to its end. The first of two with one name counts, as in a browser."""
    found, at = {}, len(re.match(r"/?[a-zA-Z0-9]*", tag)[0])
    if len(tag) > 6000:
        return None
    while tag[at:].strip(" \t\r\n\f/"):
        one = ONE.match(tag, at)
        if not one or not one[1] or tag[one.end():].lstrip().startswith("="):              # What follows belongs to it, and isn't a value.
            return None
        found.setdefault(one[1].lower(), plain(next((v for v in one.groups()[1:] if v is not None), "")))
        at = one.end()
    return found


def pieces(page):
    """The tags and the words of a page, in one pass: a stranger's page can be written to make a pattern take hours."""
    at, low = 0, page.lower()
    while at < len(page):
        start = page.find("<", at)
        if start < 0:
            break
        if start > at:
            yield "", page[at:start]
        if low.startswith("<!--", start):
            end = page.find("-->", start)
            if end < 0:
                return
            at = end + 3
            continue
        end = page.find(">", start)
        if end < 0:
            return
        tag = page[start + 1:end]
        name = re.match(r"/?[a-z0-9]{0,20}", low[start + 1:start + 23])[0]
        yield name or "?", tag
        at = end + 1
        if name in SKIPPED and not tag.endswith("/"):
            at = low.find(f"</{name}", at)
            if at < 0:
                return
    yield "", page[at:]


def plain(text):
    return " ".join(html.unescape(text).split())


# The page of a county that lists its towns, by the words of the link to it.
LISTS_TOWNS = re.compile(r"\b(?:cities|towns|villages|townships|boroughs|communities|municipal(?:ity|ities)|incorporated areas|local (?:governments?|units?|municipal\w*))\b", re.I)


def reads(got):
    """What a page says about itself. No name, address or number of a person is kept."""
    page = got["body"][:MOST].decode("utf-8", "replace")
    title, heads, named, logos, links, text, inside = [], [], [], [], {}, [], ""
    pages, here = {}, (urlsplit(got["url"]).hostname or "").lower().removeprefix("www.")            # Where the site's own links lead, with their words.
    under = defaultdict(list)            # How many headings stood above each link to another site.
    led = None            # The words of the link that we are in.
    vouches = {}            # Every address on another site that it links to in its own name.
    for name, held in pieces(page):
        if not name:
            text.append(held)
            if led:
                led[-1] += " " + held[:80]
            if inside:
                (title if inside == "title" else heads[-1]).append(held)
        elif name in ("title", "h1", "h2", "h3"):
            inside = name
            if name != "title":
                heads.append([])
        elif name.startswith("/") and name[1:] == inside:
            inside = ""
        elif name == "/a":
            led = None
        elif name in ("meta", "img", "a", "link"):
            led = None if name == "a" else led            # A browser ends one link where the next begins.
            said = {k.lower(): plain(a or b) for k, a, b in ATTRIBUTE.findall(held[:6000])}
            if name == "meta" and (said.get("property") or said.get("name", "")).lower() in ("og:site_name", "og:title", "description"):
                named.append(said.get("content", "")[:160])
            elif name == "img" and len(said.get("alt", "")) > 3:
                logos.append(said["alt"][:120])
                if led:
                    led[-1] += " " + said["alt"][:80]
            elif said.get("href"):
                try:
                    whole = urljoin(got["url"], said["href"])
                    to, far = (urlsplit(whole).hostname or "").lower().removeprefix("www."), said["href"].startswith(("http://", "https://"))
                    if far:
                        links.setdefault(to, [])
                    whole_tag = attributes(held) if name == "a" and far else {}
                    if whole_tag is None or STRANGERS & set(whole_tag.get("rel", "").lower().split()) or whole_tag and whole_tag.get("href") != said["href"]:
                        continue
                    if name == "a" and far and to != here and len(vouches) < 2000 and len(whole) <= 2000:
                        vouches[whole.partition("#")[0]] = True
                    if name == "a" and whole.startswith("http") and len(pages) < 600:
                        led = links[to] if far and to != here else pages.setdefault(whole.partition("#")[0], [])
                        led = led if len(led) < 20 else None
                        if led is not None:
                            led.append("")
                            if led is links.get(to):
                                under[to].append(len(heads))
                except ValueError:
                    pass
    text, host = plain(" ".join(text)), here
    heads = [plain(" ".join(h))[:120] for h in heads]
    alone = defaultdict(set)
    for to, above in under.items():
        for n in above:
            alone[n].add(to)
    for to, above in under.items():            # "Visit site" says nothing, so the heading over it speaks, when no other site stands under it.
        links[to] = [heads[n - 1] if n and len(alone[n]) == 1 and s.strip() and set(re.findall("[a-z]+", s.lower())) <= LINK_WORDS else s for s, n in zip(links[to], above)]
    return dict(towns=[to for to, said in pages.items() if any(LISTS_TOWNS.search(plain(s)[:120]) for s in said)][:3], title=plain(" ".join(title))[:200], heads=[h for h in heads[:14] if h], meta=named[:3], logos=logos[:12],
                zips=sorted(set(re.findall(r"\b(\d{5})(?:-\d{4})?\b", text)))[:60], text=text[:200_000],
                offices=sorted({(a and "council or hall" or b).lower() for a, b in OFFICES.findall(text)})[:12],
                platform=sorted({m.lower() for m in GOVERNMENT_ONLY.findall(page)})[:3],
                own_mail=bool(host and re.search(rf"@(?:[\w-]{{1,60}}\.){{0,4}}{re.escape(host)}\b", page, re.I)),
                links=sorted(h for h in links if h and h != host)[:300], called={h: [plain(s)[:120] for s in said if s.strip()] for h, said in sorted(links.items())[:300] if h and h != host and any(s.strip() for s in said)}, vouches=list(vouches), sale=bool(SALE.search(page[:60_000])) and len(text) < 4000, bets=len(BETS.findall(text[:40_000])))


def look(url):
    """Visit one site: {state, status, url, ...what the page says}."""
    parts = urlsplit(url)
    host, start = parts.hostname or "", url
    rules, met = None, None
    for scheme in dict.fromkeys((parts.scheme, "https", "http")):
        try:
            met = ask(f"{scheme}://{parts.netloc}/robots.txt", 200_000)
            start = url if scheme == parts.scheme else f"{scheme}://{parts.netloc}{parts.path or '/'}"
            break
        except Trouble as trouble:
            why = str(trouble)
            if why == NO_NAME:
                known = exists(host)
                return dict(state=NO_NAME if known is False else NO_ANSWER, url=url)
            met = None if why == NO_ANSWER else {}
            if why != NO_ANSWER:      # Something is there, and it doesn't want to talk to us about its rules.
                break
    if met is None:
        return dict(state=NO_ANSWER, url=url)
    if met.get("status") == 200 and b"<html" not in met["body"][:2000].lower():
        rules = RobotFileParser()
        rules.parse(met["body"].decode("utf-8", "replace").splitlines())
        if not rules.can_fetch(AGENT, start):
            return dict(state=STAY_OUT, url=start)
    if met.get("status") in (401, 403, 429) :
        return dict(state=REFUSED, url=start, status=met["status"])
    time.sleep(PAUSE)
    try:
        got = ask(start)
    except Trouble as trouble:
        return dict(state=str(trouble), url=start)
    status, seller = got["status"], SELLERS.search(urlsplit(got["url"]).hostname or "")
    about = dict(url=got["url"], status=status, safe=got["safe"], server=got["server"])
    if status in (401, 402, 403, 405, 406, 409, 418, 429, 451) or status in (202, 503) or len(got["body"]) < 40_000 and CHALLENGE.search(got["body"]):
        return dict(state=REFUSED, **about)
    if status in (404, 410):
        return dict(state=GONE, **about)
    if status >= 400:
        return dict(state=ERROR, **about)
    said = reads(got)
    on = GOES_ON.search(got["body"][:60_000]) if len(said["text"]) < 600 else None
    try:
        said["goes_on"] = (urlsplit(urljoin(got["url"], on[1].decode("ascii", "ignore"))).hostname or "").lower() if on else ""
    except ValueError:
        said["goes_on"] = ""
    host = (urlsplit(got["url"]).hostname or "").lower().removeprefix("www.")
    text = plain(said["text"]).strip()
    if len(text) < 900 and (NOTHING.match(text) or "/cgi-sys/" in (on[1].decode("ascii", "ignore") if on else got["url"]) or text.lower().count(host) > 3 and len(re.sub(re.escape(host), "", text, flags=re.I).split()) < 3):
        return dict(state=EMPTY, **about, **said)
    others = OTHERS.search(said["title"]) and not OFFICIAL.search(urlsplit(got["url"]).hostname or "")
    return dict(state=TAKEN if others else FOR_SALE if seller or said["sale"] or UNUSED.search(said["title"]) else OPENS, **about, **said)


def answers(out):
    """The lines of a round. A title can hold characters that Python takes for the end of a line, so only a real one ends it."""
    for line in Path(out).read_text(encoding="utf-8").split("\n") if Path(out).exists() else ():
        try:
            yield json.loads(line)
        except ValueError:      # Empty, or cut when a round was stopped.
            continue


# Whose page is it? Only counts, yes or no, and addresses are kept of a page, and never its words.

GENERIC = frozenset("""city town village county parish borough township of the and charter municipality school schools district districts isd usd cusd csd consolidated independent unified union joint community public
    area regional region central elementary high reorganized special water sewer sanitation fire protection rescue improvement authority board commission metropolitan conservation soil hospital cemetery library park parks
    recreation drainage levee irrigation utility utilities service services no nation tribe tribes band indian reservation rancheria pueblo state municipal supervisory agency cooperative educational education system
    department housing development redevelopment transit airport port health center corporation inc city-county""".split())
SCHOOL_WORDS = re.compile(r"\b(?:schools?|students?|teachers?|superintendent|enroll\w*|principal|grades?|kindergarten|classrooms?|academics|athletics|staff directory)\b", re.I)
PUBLIC_WORDS = re.compile(r"\b(?:residents?|municipal\w*|mayor|trustees?|commission(?:ers)?|council|ordinances?|agendas?|minutes|permits?|board (?:meeting|members|of)|public (?:notice|hearing|works|records)|budget|taxes|district|government|election|utility|"
                          r"fire department|ems|police|sheriff|library|cemetery|water|sewer|conservation|tribal|tribe)\b", re.I)
SHOP_WORDS = re.compile(r"\b(?:add to cart|shopping cart|checkout|buy now|free shipping|coupons?|discounts?|hotels?|resorts?|book now|casinos?|bonus|jackpot|affiliate|sponsored|cookies policy|crypto|bitcoin|loans?|insurance quotes?|"
                        r"essays?|replica|supplements?|weight loss|seo|web hosting|wordpress theme|blog posts?|guest post|webshop|online shop|price|products?|customers?)\b", re.I)
GOES_ON = re.compile(rb"""(?:http-equiv\s{0,3}=\s{0,3}["']?refresh["']?[^>]{0,80}?url\s{0,3}=\s{0,3}["']?|(?:window|document|top|self|parent)?\.?location(?:\.href)?\s{0,3}=\s{0,3}["']|location\.(?:replace|assign)\(\s{0,3}["'])([^"'>\s]{1,300})""", re.I)


def tokens(name):
    """The words of a name that are its own: Kalama for Kalama School District."""
    words = re.findall(r"[a-z0-9]+", name.lower().replace("'", ""))
    return [w for w in words if w not in GENERIC and (len(w) > 2 or w.isdigit())] or [w for w in words if w not in ("of", "the", "and")]              # Union County, and Fire District 2.


def marks(place, found):
    """What one visit says about whose page it is, as counts and addresses: enough for verdict(), and nothing a stranger wrote."""
    mark = dict(id=place.id, asked=place.website, state=found["state"], status=found.get("status"), host=(urlsplit(found["url"]).hostname or "").lower(), path=len(urlsplit(found["url"]).path.strip("/")) > 0, safe=found.get("safe"),
                on=time.strftime("%Y-%m-%d", time.gmtime()))
    if "text" not in found:
        return mark
    front = " | ".join([found["title"], *found["heads"], *found["meta"], *found["logos"]])
    text = front + " | " + found["text"]
    squeezed, own, words = re.sub("[^a-z0-9]", "", text.lower()), tokens(place.name), set(re.findall(r"[a-z0-9]+", text.lower().replace("'", "")))
    here = lambda where: bool(own) and (all(w in set(re.findall(r"[a-z0-9]+", where.lower().replace("'", ""))) for w in own) or len("".join(own)) > 4 and "".join(own) in re.sub("[^a-z0-9]", "", where.lower()))
    state = registry.place(place.state)
    zips, near = {z for z, (touched, _) in registry.zips().items() if place.id in touched}, [c.name for c in map(registry.place, place.counties) if c]
    counts = {s.id: len(re.findall(rf"\b{re.escape(s.name)}\b", text)) for s in map(registry.place, registry.states()) if s and s.kind == "state" and s.id not in (place.state, "wa") and s.name.lower() not in " ".join([place.name, *near]).lower()}
    other = max(counts, key=counts.get)              # Washington is a president, and Delaware a county in Ohio.
    label = re.sub("[^a-z0-9]", "", (urlsplit(place.website if "//" in place.website else "http://" + place.website).hostname or "").lower().removeprefix("www.").rsplit(".", 1)[0])
    letters = [c for c in text[:20_000] if c.isalpha()]
    return dict(mark, title_named=here(found["title"]), front_named=here(front), named=here(text), some=sum(w in words for w in own), of=len(own), state_named=_names_state(place.id, found), state_times=len(re.findall(rf"\b{re.escape(state.name)}\b", text)) if state else 0,
                other_state=other if counts[other] else "", other_times=counts[other], county=any(c.lower() in text.lower() for c in near), zip=bool(zips & set(found["zips"])), zips=len(found["zips"]), label=len(label) > 3 and label in squeezed,
                offices=len(found["offices"]), school=min(99, len(SCHOOL_WORDS.findall(found["text"][:60_000]))), public=min(99, len(PUBLIC_WORDS.findall(found["text"][:60_000]))), shop=min(99, len(SHOP_WORDS.findall(found["text"][:60_000]))), bets=found["bets"],
                platform=bool(found["platform"]), mail=found["own_mail"], gov=sum(h.endswith(".gov") for h in found["links"]), links=len(found["links"]), length=len(found["text"]),
                foreign=round(sum(ord(c) > 0x24F for c in letters) / max(1, len(letters)), 2), goes_on=found.get("goes_on", ""), title=hashlib.sha256(found["title"].encode()).hexdigest()[:12] if found["title"] else "")


OWN, DEAD_NOW, SOLD, TAKEN_BY, KEEPS_OUT, UNSURE = "own", "dead", "for sale", "taken", "refuses", "unsure"


def verdict(mark, listed=None):
    """(whose it is, why in a few words), from marks() alone. `listed` is the federal list, {"bristolri.gov": "ri/bristol-town"}.
    `taken` needs a page where nothing speaks for this government, and that is full of something else, or doesn't even say which place it is about. Any other is only unsure."""
    state, place = mark["state"], mark["id"]
    if state in (NO_NAME, GONE, EMPTY, NO_ANSWER):
        return DEAD_NOW, {NO_NAME: "no such name", GONE: "that page is gone", EMPTY: "an empty page", NO_ANSWER: "nothing answers"}[state]
    if state == FOR_SALE:
        return SOLD, "the name is for sale"
    if state == TAKEN:
        return TAKEN_BY, "bets or worse"
    host = mark["host"].removeprefix("www.")
    if (listed or {}).get(host) == place:              # The list says so, whether or not its page lets a program in today.
        return OWN, "the federal list of .gov names gives it to this government"
    if state in (REFUSED, STAY_OUT):
        return KEEPS_OUT, "it refuses programs"
    if state != OPENS or "length" not in mark:
        return UNSURE, "it doesn't open for us today"
    official = _official(host, place.split("/")[0]) or host.endswith((".edu", ".mil")) or bool(re.search(r"\.[a-z]{2}\.us$", host))
    school = "/schools/" in place
    speaks = min(mark["public"], 12) + 3 * min(mark["offices"], 4) + 6 * mark["platform"] + 4 * mark["zip"] + 4 * mark["mail"] + 2 * mark["county"] + (min(mark["school"], 12) if school else 0)
    here = mark["state_named"] or mark["zip"] or mark["county"]
    many = mark.get("shares", 1) > 1 and not mark["title_named"]              # A page that several places have for theirs, and that isn't called by the name of this one.
    if not many and here and (mark["front_named"] and (official or speaks >= 10) or mark["named"] and speaks >= 16) or not many and mark["front_named"] and speaks >= 20 and mark["other_times"] < 3:
        return OWN, "its name is on the page, with the state and its offices"
    if official:
        return UNSURE, "an official website that doesn't name this government on its front page"
    if mark.get("safe") is False:              # A server that has no certificate for a name answers with the page of any of its customers.
        return UNSURE, "its certificate is another website's"
    # metro.net never says "Los Angeles County Metro Transit Authority". Whoever knew it by sight speaks for a year, and only for what a page doesn't say, the shops of an airport and another state's name.
    # Nobody sees everything: dozens of links to bets are hidden in Mooresville, Alabama's own page.
    seen = by_eye().get((place, host), "")
    known = bool(seen) and mark["on"] < f"{int(seen[:4]) + 1}{seen[4:]}"
    # Our list doesn't say which state a tribe is in, so no page can name the wrong one.
    if not place.startswith("tribes/") and not known and mark["other_times"] >= 4 and not mark["state_named"] and not mark["zip"] and not mark["county"]:
        return TAKEN_BY, "the page of a place in another state"
    if mark["length"] < 400:
        return (SOLD, "it only leads to a seller of names") if SELLERS.search(mark["goes_on"]) else (UNSURE, "its front page has hardly a word that a program can read")
    asked = (urlsplit(mark["asked"] if "//" in mark["asked"] else "http://" + mark["asked"]).hostname or "").lower().removeprefix("www.")
    moved = asked.split(".")[-2:] != host.split(".")[-2:]
    other = 6 * mark["bets"] + 12 * (mark["foreign"] > 0.3) + (0 if known else mark["shop"] + 5 * moved)
    # A page that fills a screen, and says neither the place's name and state nor one word about a council, an office, water or taxes, isn't a government's. With the name and
    # the state on it, that silence says nothing: a small town writes about its parks and its history. A special district is often known by a short name, the one
    # in its address. Anybody's page can repeat that, so it has to say where it is, too.
    silent = not known and speaks <= 3 and mark["length"] >= 1200 and not (mark["front_named"] and mark["state_named"]) and not ("/districts/" in place and here and (mark["named"] or mark["label"]))
    if not (mark["offices"] or mark["platform"] or mark["mail"]) and (silent or speaks < 7 and other >= 8 and other > 2 * speaks):
        return TAKEN_BY, "somebody else's page"
    return UNSURE, "nothing on its front page says for sure whose it is"


@lru_cache(maxsize=1)
def by_eye():
    with BY_EYE.open(encoding="utf-8", newline="") as stream:
        return {(r["place"], r["host"]): r["on"] for r in csv.DictReader(stream)}


def visit(todo, out, workers=60, seconds=None):
    """Look at every (id, url) and write one line for each as it ends. What is there already isn't asked again."""
    out = Path(out)
    done = {(o["id"], o["asked"]) for o in answers(out)}
    hosts, lock, ends = defaultdict(threading.Lock), threading.Lock(), time.monotonic() + seconds if seconds else None

    def one(item):
        place, url = item
        if ends and time.monotonic() > ends:
            return
        with hosts[urlsplit(url).hostname]:     # Two places on one host never at the same time.
            try:
                found = look(url)
            except Exception as error:          # One odd page must not end the round.
                found = dict(state=ERROR, url=url, odd=type(error).__name__)
            time.sleep(PAUSE)
        line = json.dumps(dict(id=place, asked=url, **{k: v for k, v in found.items() if k != "text"}, state_named=_names_state(place, found)))
        with lock, out.open("a", encoding="utf-8") as file:
            file.write(line + "\n")

    with ThreadPoolExecutor(workers) as pool:
        list(pool.map(one, [t for t in todo if t not in done]))


def _host(url):
    return (urlsplit(url if "//" in url else "http://" + url).hostname or "").lower().rstrip(".").removeprefix("www.")


def _walk(groups, workers, take, seconds=None):
    """Open each address once, and hand on what its page says about every place that has it: take(url, [marks]). `groups` is {address: [places]}. Two on one host never go
    at the same time."""
    hosts, ends = defaultdict(threading.Lock), time.monotonic() + seconds if seconds else None

    def one(item):
        url, places = item
        if ends and time.monotonic() > ends:
            return
        with hosts[_host(url)]:
            try:
                found = _within(EACH, look, url if "//" in url else "http://" + url) or dict(state=SILENT, url=url)
            except Exception as error:          # One odd page must not end the round.
                found = dict(state=ERROR, url=url, odd=type(error).__name__)
        take(url, [marks(p, found) for p in places])
    with ThreadPoolExecutor(int(workers)) as pool:
        list(pool.map(one, groups.items()))


def ours():
    """Every place whose website people are sent to: all of them, the smallest cemetery district, too."""
    return [p for s in registry.states() for p in registry.places(s).values() if p.website and p.active and p.kind != "country"]


def every(out, workers=8, least=0):
    """Every website in the registry once: places with FIRST people or more first, and then in an order that says nothing, so any part of the round tells about all of it.
    One visit for each host, a few at a time. It can be stopped and goes on where it was."""
    out, done, groups, first = Path(out), set(), {}, {}
    if out.exists():
        done = {json.loads(line)["visited"] for line in out.read_text(encoding="utf-8").splitlines()}
    for place in sorted((p for p in ours() if (p.population or 0) >= least), key=lambda p: ((p.population or 0) < FIRST, hashlib.sha256(p.id.encode()).hexdigest())):
        groups.setdefault(first.setdefault(_host(place.website), place.website), []).append(place)
    todo, lock = {url: places for url, places in groups.items() if _host(url) not in done}, threading.Lock()

    def take(url, held):
        lines = "".join(json.dumps(dict(m, visited=_host(url), shares=len(held)), separators=(",", ":")) + "\n" for m in held)
        with lock, out.open("a", encoding="utf-8") as file:
            file.write(lines)
    print(f"{len(groups):,} websites, {len(todo):,} still to visit.", flush=True)
    _walk(todo, workers, take)


def _names_state(place, found):
    state = registry.place(place.split("/")[0])
    text = " ".join([found.get("title", ""), *found.get("meta", ()), found.get("text", "")])
    # Arkansas isn't Kansas, and West Virginia isn't Virginia.
    return bool(state and text and (re.search(rf"(?<!west )\b{re.escape(state.name)}\b", text, re.I) or re.search(rf"(?:, ?|\s){state.id.upper()}\b\.?(?:\s+\d{{5}})?", text)))


def rows():
    for path in sorted(ROOT.glob("*.csv")):
        if path.stem != "changes":
            with path.open(encoding="utf-8", newline="") as stream:
                yield path, list(csv.DictReader(stream))


ANOTHER_BODY = re.compile(r"chamber of commerce|\bvisit\b|tourism|planning (?:commission|council)|downtown|convention|visitors? (?:guide|center)|economic development|\bedc\b|real estate|historical society", re.I)
KIND_WORDS = re.compile(r"\b(?:city|town|village|county|parish|borough|township|of|the|charter|municipality|and)\b|&", re.I)
SAYS_KIND = {"county": r"county|parish|borough|police jury", "town": r"town|township", "city": r"city|town|village|borough|municipal|official", "school": r"school|district|isd|usd"}


def _core(name):
    return re.sub(r"[^a-z]", "", KIND_WORDS.sub(" ", name.lower()))


@lru_cache(maxsize=None)
def _has_twin(id):
    """Is there another one by this name in the same county, such as the village inside the Town of Lancaster?"""
    place = registry.place(id)
    return any(p.id != id and p.active and p.kind in ("city", "town") and _core(p.name) == _core(place.name) and set(p.counties) & set(place.counties) for p in registry.places(place.state).values())


def _which(place):
    """The words that tell a place from its twin."""
    said = f"{place.name} {place.id}".lower()
    return r"\b(?:township|twp)\b" if "township" in said else r"\btown of\b" if place.id.endswith("-town") else r"\b(?:city|village|borough)\b"


def whose(place, found, vouched=""):
    """("why this is the place's own website", "") or ("", "why we can't tell"). `found` is what look() saw. The rules are the ones that
    put 856 addresses right in December 2026, and on the same 1,263 visits this takes none that they didn't. A chamber of commerce, a
    tourist office, a namesake in another state and a name that a betting site bought all say the town's name. Only its own site also
    has its offices, its ZIP code and so on. Many small towns write little on their front page. So when somebody official
    vouches for it, less is enough: a page that fits when an official website links to it by the place's name ("link"), and one that fits and names
    offices when the town's own water system gets its mail there ("mail"), because a local internet provider can have the town's name, too."""
    host = (urlsplit(found["url"]).hostname or "").lower().removeprefix("www.")
    if found["state"] != OPENS:
        return "", {REFUSED: "it refuses programs", STAY_OUT: "it asks programs to stay out", FOR_SALE: "the name is for sale", TAKEN: "somebody else has the name now"}.get(found["state"], "it doesn't open")
    if not found.get("safe", True):
        return "", "its certificate is wrong"
    said = [found["title"], *found["heads"], *found["meta"], *found["logos"]]
    if ANOTHER_BODY.search(found["title"]) or re.search("chamber|visit|tourism", host):
        return "", "it belongs to another body, such as a chamber of commerce"
    if found["bets"] > 1:
        return "", "it advertises bets"
    name, front = _core(place.name), _core(found["title"])
    if len(name) < 3 or name not in _core(" | ".join(said)):
        return "", "no title or heading has the place's name"
    # A city's site names its county in a heading, and a county's site its towns. The title says whose it is.
    if front and name not in front and re.search(r"\b(?:city|town|village|borough|county|parish|township) of\b|\b(?:county|parish|township)\b", found["title"], re.I):
        return "", "its title names another place"
    if place.kind in ("city", "town") and _has_twin(place.id) and not re.search(_which(place), " | ".join(said), re.I):
        return "", "another place in the county has the same name, and no title or heading says which one it is"
    if name not in _core(host) and urlsplit(found["url"]).path.strip("/") and not re.search(rf"\.gov$|\.{place.state}\.us$", host):
        return "", "it is one page on somebody else's site"
    if not found.get("state_named", _names_state(place.id, found)):            # Any .gov can link to a Springfield.
        return "", "it never names the state"
    if vouched == "link":
        return "Its name is on the page, with the state", ""
    says = re.search(SAYS_KIND.get(place.kind, "district"), " ".join(said), re.I)
    if place.kind == "county" and not says or not (says or found["offices"]):
        return "", "nothing on it says that it is the place's own"
    if re.search(rf"\.gov$|\.{place.state}\.us$", host):
        return "Its name is on the page, on an official domain, with the state", ""
    zipped = {z for z, (touched, _) in registry.zips().items() if place.id in touched} & set(found["zips"])
    if len(found["offices"]) < 2:
        return "", "it has no official domain, and names fewer than two offices"
    if found["platform"]:
        return "Its name is on the page, with the state and its offices, on a website service only governments use", ""
    if zipped and found["own_mail"]:
        return "Its name is on the page, with its own ZIP code, its offices, and mail on its own domain", ""
    if vouched == "mail":
        return "Its name is on the page, with the state and its offices", ""
    return "", "it has no official domain, and too little on the page says whose it is"


def lost_names(*urls):
    """Names that stopped being a place's own: these, and every one in checked.csv that another took the place of. Old links to them still stand, and whoever has one now can write
    the town's name on a page. So nothing that a program finds brings one back."""
    return {_host(u) for u in urls} | {_host(w) for r in checked().values() for w in r["was"].split() if _host(w) != _host(r["website"])}


def _was_lost(url, names, state):
    """Is this one of those names, or under one? A name that only a government gets can't be bought."""
    parts = _host(url).split(".")
    return not _official(_host(url), state) and any(".".join(parts[i:]) in names for i in range(len(parts) - 1))


def _is_lost(place, url):
    """Is this no longer the place's own address? As month() has it, with one look: gone, for sale, or somebody else's. Where nothing answers, the Internet Archive must not have been there lately either."""
    kind, why = verdict(marks(replace(place, website=url), look(url if "//" in url else "http://" + url)), federal())
    return kind in LOST and (why != "nothing answers" or seen_lately(url if "//" in url else "http://" + url) is False)


def _official(host, state):
    """Names that only a government gets: any .gov, and ci.marfa.tx.us, co.lane.or.us or sos.state.tx.us. Anybody can have friends.marfa.tx.us."""
    return bool(re.search(rf"\.gov$|(?:^|\.)(?:(?:ci|city|town|vil|village|boro|borough|twp|township|co|county|parish)\.[a-z0-9-]+|state|k12)\.{state}\.us$", host))


LINK_WORDS = set("city town village county parish borough township municipality of the official website site web home page visit go to s www com org net gov us external link links opens open in a new tab window click here view more info".split())


def _calls(label, place):
    """Do the words of a link name this place and nothing else? "City of Marfa, Texas" does. "Marfa Chamber" and "Stay in Marfa" don't."""
    state = registry.place(place.state)
    words, name = re.findall("[a-z]+", label.lower()), [w for w in re.findall("[a-z]+", place.name.lower())]
    rest = [w for w in words if w not in name and w not in LINK_WORDS and w not in {*re.findall("[a-z]+", state.name.lower()), place.state}]
    own = [w for w in name if w not in LINK_WORDS] or name            # Some towns are called City or County.
    return not rest and all(w in words for w in own) and len("".join(own)) > 2


def _links_to(page, host, state, above, place, names, further=True):
    """Does this page of an official website link to that host, and call it by the place's name? A county often lists its towns one page
    further. `above` has the websites of the county, as our list has them: {website: the county}. One that isn't official speaks only while its page is still the county's,
    because a county can lose its name to a stranger, too. None of `names` speaks for anybody."""
    whose_page = urlsplit(page).hostname or ""
    if whose_page.split(".")[-2:] == host.split(".")[-2:] and not _official(host, state):            # Nobody speaks for themselves.
        return False
    county = {_host(a): c for a, c in above.items()}.get(_host(page))
    if not (_official(whose_page, state) or county):
        return False
    found = look(page)
    ends = urlsplit(found["url"])
    ends_at = (ends.hostname or "").removeprefix("www.")
    # A county can move, and its old address in our list leads to the new one. Any other page has to be where it says.
    if not (found["state"] == OPENS and found.get("safe") is True and ends.scheme == "https" and (ends_at == whose_page.removeprefix("www.") or page in above and ends_at != host.removeprefix("www."))) or _was_lost(found["url"], names, state):
        return False
    if further and not _official(whose_page, state) and verdict(marks(county, found if page in above else look(f"https://{whose_page}/")))[0] != OWN:
        return False
    return any(_calls(label, place) for label in found["called"].get(host.removeprefix("www."), ())) or further and any(
        _links_to(to, host, state, {found["url"]: county}, place, names, further=False) for to in found["towns"])


MAIL = ROOT / "websites" / "water.csv"
WATER = re.compile(r"\b(?:water|waterworks|wtr|works|department|dept|system|sys|supply|utility|utilities|sewer|wastewater|public|municipal|pwd|pws|ws|wd|svc|service|services)\b", re.I)


@lru_cache(maxsize=1)
def _mail():
    with MAIL.open(encoding="utf-8", newline="") as stream:
        return {r["name"]: r["place"] for r in csv.DictReader(stream)}


# Who keeps the list of these names, from https://data.iana.org/rdap/dns.json. .us isn't in there yet.
KEEPERS = {"com": "https://rdap.verisign.com/com/v1/domain/", "net": "https://rdap.verisign.com/net/v1/domain/", "org": "https://rdap.publicinterestregistry.org/rdap/domain/", "us": "https://rdap.nic.us/domain/"}


def _held_for_years(host, years=2):
    """Has somebody held this name all that time? EPA's list is public, and a town can let its name go. Whoever buys it then begins anew."""
    name = ".".join(host.split(".")[-3 if re.search(r"\.[a-z]{2}\.us$", host) else -2:])            # yorkville.il.us, and never il.us
    keeper = KEEPERS.get(name.rpartition(".")[2])
    if not keeper:
        return False
    try:
        with urllib.request.urlopen(urllib.request.Request(keeper + quote(name), headers={"User-Agent": AGENT, "Accept": "application/rdap+json"}), timeout=15) as answer:
            said = json.loads(answer.read(200_000))
        events = said["events"] if said["ldhName"].lower() == name else []
        since = [e["eventDate"] for e in events if e.get("eventAction") in ("registration", "reregistration", "transfer")]
        return bool(since) and max(since)[:10] <= time.strftime("%Y-%m-%d", time.gmtime(time.time() - years * 365.25 * 86400))
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return False


def _named_for(host, place):
    """cityofmarfa.com, hollyvillage.org, newbrightonpa.org or ci.marfa.tx.us: the town's name with what it is or where it is, and nothing else.
    The site of its water office, its tourist office or a local internet provider has another word in it."""
    if _official(host, place.state):
        return True
    name, state = re.sub("[^a-z]", "", OWNER.sub(" ", place.name.lower())), registry.place(place.state)
    kind = "cityhall|townhall|city|town|village|borough|boro|township|twp|gov"
    return bool(re.fullmatch(rf"(?:(?:the)?(?:{kind})of)?{name}(?:{kind})?(?:{place.state}|{re.sub('[^a-z]', '', state.name.lower())})?(?:{kind})?", re.sub(r"[^a-z]", "", host.removeprefix("www.").rpartition(".")[0])))


def _within(seconds, do, *given):
    """What it answers, or None when it takes longer. A name server, a handshake and six redirects can each be slow on purpose, and no limit
    of a single read ends that. What still runs then is left alone, and ends with the program."""
    said = []
    worker = threading.Thread(target=lambda: said.append(do(*given)), daemon=True)
    worker.start()
    worker.join(seconds)
    return said[0] if said else None


def sent(path, out, workers=20):
    """What people sent to civic.sh/send for places we know no website of: {"websites": [{"place", "host", "on"}], "lost": [places whose address in our list was lost], "names": [names that were lost]}.
    Each is opened once.
    Whoever sends it may have made it: a name costs ten dollars, and a page can say anything. So it has to look like the place's own,
    and something has to speak for it that they can't make: an official domain, or a link on an official website. `on` is the page
    where they saw one, and the county's front page is asked, too. Many towns' sites refuse every program. Then the town's name in
    the address has to do, with that link. An address that we have is only replaced when it was lost,
    or by a .gov when ours is none and the county itself links to the new one. A name that was lost never comes back this way: old links to it still stand, and whoever has it
    now can write the town's name on a page. Only a round that sees the town's own page there again brings it back.

    `state` is proven, not-proven, or not-opened when another day may tell more. No address gets more than EACH seconds, so a round
    takes EACH for every `workers` of them, whatever their sites do."""
    listed = {r["id"]: r for _, held in rows() for r in held if r["active"] != "N"}
    known = {i: r["website"] for i, r in listed.items()}
    before = json.loads(Path(out).read_text(encoding="utf-8")) if Path(out).exists() else []
    done = {(o["place"], o["host"], o["on"]) for o in before}
    given = json.loads(Path(path).read_text(encoding="utf-8"))
    lost = {i for i in given.get("lost") or () if known.get(i)}
    names = lost_names(*(known[i] for i in lost), *(given.get("names") or ()))
    todo = [(w["place"], w["host"], str(w.get("on") or "")) for w in given["websites"][:200] if w.get("place") in known and re.fullmatch(r"[a-z0-9.-]{4,120}", str(w.get("host")))]
    todo = [item for item in dict.fromkeys(todo) if item not in done]

    def one(item):
        try:
            place, found = registry.place(item[0]), look(f"https://{item[1]}/")
            host = urlsplit(found["url"]).hostname or ""
            if host.removeprefix("www.") != item[1].removeprefix("www."):            # It leads to another website, so that one is asked, and its front page.
                found = look(f"https://{host}/")
            same = (urlsplit(found["url"]).hostname or "") == host
            proof, why = whose(place, found) if same else ("", "it leads from one website to the next")
            name, own, old = _core(place.name), _official(host, place.state), known[item[0]]
            closed = same and found["state"] in (REFUSED, STAY_OUT) and found.get("safe", True) and len(name) > 2 and name in _core(host) and not re.search("chamber|visit|tourism", host)
            above = {listed[c]["website"]: registry.place(c) for c in listed[item[0]].get("county", "").split("|")
                     if c in listed and listed[c]["website"] and not _was_lost(listed[c]["website"], names, place.state)}
            speaks = lambda *pages: next((o for o in dict.fromkeys(filter(None, pages)) if _links_to(o, host, place.state, above, place, names)), "")
            mailed = _mail().get(host.removeprefix("www.")) == place.id
            told = whose(place, found, vouched="mail")[0] if mailed and same else ""
            mailed = bool(told) and (own or _held_for_years(host))
            proof = proof or (told if mailed else "")
            fits = same and bool(whose(place, found, vouched="link")[0])
            if not (proof or closed or fits):
                pass
            elif _was_lost(host, names, place.state) or not own and _host(host) == _host(old):
                proof, why = "", "it is the one we have, or one that was lost"
            elif old and item[0] not in lost and not _is_lost(place, old) and not (proof and host.endswith(".gov") and not _official(urlsplit(old).hostname or "", place.state) and speaks(*above)):
                proof, why = "", f"the one we have, {old}, still leads somewhere"
            elif proof and mailed:
                proof, why = f"The town's own water system gets its mail there, says the EPA. {proof}", ""
            elif not (proof and own):
                by = speaks(*(() if closed else (item[2],)), *above)            # Any .gov can link to a Springfield, and this one doesn't show us its state.
                proof, why = (f"{urlsplit(by).hostname} links to it. " + (proof or ("Its address has the place's name, and it refuses programs" if closed else "Its name is on the page")), "") if by else (
                    "", (why if fits and not proof else "it refuses programs" if closed else "it looks right") + ", and no official website that we know of links to it")
        except Exception as error:          # One odd page must not end the round.
            found, proof, why = dict(url="", state=ERROR), "", f"it can't be read ({type(error).__name__})"
        address = urlsplit(found["url"])
        return dict(place=item[0], host=item[1], on=item[2], website=f"{address.scheme}://{address.hostname}/" if proof else "", proof=proof,
                    state="proven" if proof else "not-opened" if found["state"] in (SILENT, ERROR, NO_ANSWER) else "not-proven", why_not=why, checked=time.strftime("%Y-%m-%d", time.gmtime()))
    with ThreadPoolExecutor(workers) as pool:
        now = list(pool.map(lambda item: _within(EACH, one, item) or dict(
            place=item[0], host=item[1], on=item[2], website="", proof="", state="not-opened", why_not="it takes too long", checked=time.strftime("%Y-%m-%d", time.gmtime())), todo))
    Path(out).write_text(json.dumps(before + now, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return now


GOV = ROOT / "websites" / "gov.csv"
KIND_OF = {"City": ("city", "town"), "County": ("county",), "School district": ("school",)}
# An office of a place has a name of its own, and that one isn't the place's website.
OFFICE = re.compile(r"police|sheriff|court|clerk|marshal|library|fire|water|utilit|airport|transit|housing|treasurer|assessor|attorney|health|election|auditor|touris|park|economic|school|authority|recorder|judge|probate|"
                    r"emergency|museum|tax|appraisal|assessment|911|district|jail|correction|hospital|port\b|road|commission on|redevelopment|retirement", re.I)
# In a name without spaces: doralpd-fl.gov is Doral's police, and votesantarosa.gov the county's elections.
SHORT = re.compile(r"[pf]d(?:[a-z]{2})?gov$|vote")
OWNER = re.compile(r"\b(?:city|town|village|county|parish|borough|township|of|the|charter|municipality|municipal|government|corporation|board|commissioners?|council|administration)\b", re.I)


def gov(listed, places=None):
    """{"morgantownwv.gov": "wv/morgantown"}, from the federal list's kind, state and name of who holds each. Only where exactly one place
    of ours fits: New York has a village and a town called Naples, and nobody can tell from the list which one is meant."""
    bare = lambda name: re.sub("[^a-z]", "", OWNER.sub(" ", name.lower()))
    by, found = defaultdict(set), {}
    for r in places if places is not None else (r for _, held in rows() for r in held if r["active"] != "N"):
        by[r["id"][:2], r["kind"], bare(r["name"])].add(r["id"])
    for r in listed:
        state, name = r["State"].strip().lower(), r["Organization name"].strip()
        kinds = KIND_OF.get(r["Domain type"], ())
        if not kinds or OFFICE.search(name) and r["Domain type"] != "School district":
            continue
        full = registry.place(state)
        core = bare(re.sub(rf",?\s+(?:{re.escape(full.name) if full else state}|{state})\.?$", "", name, flags=re.I))
        fits = set().union(*(by.get((state, kind, core), set()) for kind in kinds)) if core else set()
        if len(fits) == 1:
            found[r["Domain name"].strip().lower()] = fits.pop()
    # A place with several names has offices among them, and nobody can tell from the list which one is its website.
    held = defaultdict(list)
    for name, place in found.items():
        held[place].append(name)
    rest = lambda name, place: re.sub("[^a-z]", "", name).replace(bare(registry.place(place).name) if registry.place(place) else "", " ")
    return {names[0]: place for place, names in held.items() if len(names) == 1 and not OFFICE.search(rest(names[0], place)) and not SHORT.search(rest(names[0], place))}


def water(systems, places=None):
    """{"cityofmarfa.com": "tx/marfa"}: where the water system of a town gets its mail, from EPA's list of every public water system. Only one that a local government owns,
    that is called by the town's name and nothing else, and whose address is that name, too. No name of a person and no address of one is kept."""
    bare = lambda name: re.sub("[^a-z]", "", OWNER.sub(" ", WATER.sub(" ", name.lower())))
    by, found = defaultdict(set), defaultdict(set)
    for r in places if places is not None else (r for _, held in rows() for r in held if r["active"] != "N"):
        if r["kind"] in ("city", "town"):
            by[r["id"][:2], bare(r["name"])].add((r["kind"], r["id"]))
    for s in systems:
        host, called = s["EMAIL_ADDR"].strip().lower().rpartition("@")[2], s["PWS_NAME"]
        name = bare(called)
        if not host or s["PWS_ACTIVITY_CODE"] != "A" or s["PWS_TYPE_CODE"] != "CWS" or s["OWNER_TYPE_CODE"] != "L":
            continue
        fits = by.get((s["PRIMACY_AGENCY_CODE"].lower(), name), set())
        if len(fits) > 1:          # Holly is a village in Holly Township.
            township = re.search(r"\b(?:township|twp)\b", called, re.I)
            fits = {f for f in fits if f[0] == "town"} if township else {f for f in fits if f[0] == "city"} if re.search(r"\b(?:village|city|borough|boro)\b", called, re.I) else set()
        found[host].add((name, next(iter(fits))[1] if len(fits) == 1 and len(name) > 2 and name in re.sub("[^a-z]", "", host) else ""))
    mine = {}
    for host, held in found.items():
        towns = {(name, place) for name, place in held if place}
        # The town's airport can have the same mail. The water of other towns can't, or it is a company's.
        if len(towns) == 1 and all(next(iter(towns))[0] in name for name, _ in held) and re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}", host):
            place = registry.place(next(iter(towns))[1])
            if place and _named_for(host, place):
                mine[host] = place.id
    return mine


def seen_lately(url, days=200):
    """Has the Internet Archive opened this site lately? Then it is only closed to us. None when the Archive can't be asked."""
    try:
        asked = urllib.request.Request("https://archive.org/wayback/available?url=" + quote(urlsplit(url).hostname), headers={"User-Agent": AGENT})
        with urllib.request.urlopen(asked, timeout=30) as answer:
            found = json.load(answer).get("archived_snapshots", {}).get("closest") or {}
        return bool(found) and found.get("status", "").startswith("2") and time.time() - time.mktime(time.strptime(found["timestamp"][:8], "%Y%m%d")) < days * 86400
    except (OSError, ValueError, KeyError):
        return None


# What people read about an address that was taken out. .github/ci/today.py refuses any other reason.
WHAT = {"no such name": "There is no website by that name.", "that page is gone": "That page is gone.", "an empty page": "Nobody has put a page there.", "nothing answers": "Nothing answers.", "the name is for sale": "The name is for sale.",
        "it only leads to a seller of names": "The name is for sale.", "bets or worse": "Somebody else has the name now, for bets or worse.", "somebody else's page": "It leads to somebody else's page now.",
        "the page of a place in another state": "It leads to somebody else's page now."}
LOST = {DEAD_NOW, SOLD, TAKEN_BY}


def federal():
    """Whose each .gov name is, as far as the federal list says it for sure."""
    with GOV.open(encoding="utf-8", newline="") as stream:
        return {r["name"]: r["place"] for r in csv.DictReader(stream)}


def lost(places, wait=1800, seconds=100 * 60, workers=60):
    """({(place, address): why it is no longer the place's own}, {(place, address): whose it is} for every one that was opened). Every lost one is opened a second time, later, before
    anybody believes it: a website can be down for an hour, and nobody sells a name for an hour."""
    began, listed, kinds, why = time.monotonic(), federal(), {}, {}
    for turn in range(2):
        groups, now = defaultdict(list), {}
        for p in places:
            groups[p.website].append(p)
        _walk(groups, workers, lambda url, held: now.update({(m["id"], m["asked"]): verdict(m, listed) for m in held}), None if turn else seconds)
        kinds.update({i: kind for i, (kind, _) in now.items()})
        why = {i: reason for i, (kind, reason) in now.items() if kind in LOST}
        places = [p for p in places if (p.id, p.website) in why]
        if turn or not places:
            break
        time.sleep(max(0, min(wait, began + seconds - time.monotonic())))
    with ThreadPoolExecutor(4) as pool:              # Asked from here, nothing answers. The Internet Archive may have been there lately.
        silent = [p for p in places if why[p.id, p.website] == "nothing answers"]
        shut = {(p.id, p.website) for p, lately in zip(silent, pool.map(lambda p: seen_lately(p.website if "//" in p.website else "http://" + p.website), silent)) if lately is not False}
    return {i: reason for i, reason in why.items() if i not in shut}, kinds


def month(path, places=None, **more):
    """Every website in the registry, and the proven ones that people sent, {"asked": {place: address}}. `path` holds what last month found, and gets what this month did. What was lost stays lost until its page is seen to be the place's own
    again: a stranger's page that is slow, empty or closed to programs today is still a stranger's. The order is another one each month, so a round that runs out of time
    leaves out others than the last."""
    path, places, now = Path(path), places or ours(), time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    before, site = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}, {p.id: p.website for p in places}
    asked = {i: w for i, w in before.get("asked", {}).items() if registry.place(i)}
    everyone = [*places, *(replace(registry.place(i), website=w) for i, w in asked.items())]
    why, kinds = lost(sorted(everyone, key=lambda p: hashlib.sha256((now[:7] + p.id).encode()).digest()), **more)
    still = {i: o for i, o in before.get("dead", {}).items() if site.get(i) == o["site"] and kinds.get((i, o["site"])) != OWN}
    told = dict(sorted({**still, **{i: dict(site=w, what=WHAT[reason]) for (i, w), reason in why.items() if site.get(i) == w}}.items()))
    path.write_text(json.dumps(dict(at=now, looked=len(kinds), first="dead" not in before,
                                    new=sorted(i for i, o in told.items() if before.get("dead", {}).get(i, {}).get("site") != o["site"]), dead=told,
                                    sent={i: w for i, w in sorted(asked.items()) if (i, w) in why}), ensure_ascii=False), encoding="utf-8")


def settle(visits, out, workers=8, only=None):
    """After every(): look at each lost one a second time, hours later, and for each place without an address find a proven one. Writes {"dead", "found", "unsure"} for settled(),
    and goes on where it was."""
    out, listed, places = Path(out), federal(), {p.id: p for p in ours()}
    seen = {}
    for line in Path(visits).read_text(encoding="utf-8").splitlines():
        mark = json.loads(line)
        if mark["id"] in places and places[mark["id"]].website == mark["asked"]:
            seen[mark["id"]] = mark
    held = json.loads(out.read_text(encoding="utf-8")) if out.exists() else {"again": {}, "found": {}, "tried": []}
    lock, last = threading.Lock(), [0.0]

    def save(force=False):
        if force or time.monotonic() - last[0] > 3:
            out.write_text(json.dumps(held, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
            last[0] = time.monotonic()
    first = {i: verdict(m, listed) for i, m in seen.items()}
    # A page that is gone says nothing about another page on that website, and one visit was made for each website.
    todo = [places[i] for i, (kind, _) in first.items() if kind in LOST and i not in held["again"]] + [places[i] for i, m in seen.items() if m["state"] in (ERROR, SILENT) and i not in held["again"]]
    groups = defaultdict(list)
    for p in todo:
        groups[p.website].append(p)

    def take(url, marks_):
        with lock:
            held["again"].update({m["id"]: [m["state"], *verdict(m, listed)] for m in marks_})
            save()
    print(f"{len(seen):,} looked at, {len(todo):,} to open a second time.", flush=True)
    _walk(groups, workers, take)
    silent = [i for i, a in held["again"].items() if a[2] == "nothing answers" and len(a) == 3]
    with ThreadPoolExecutor(4) as pool:
        for i, lately in zip(silent, pool.map(lambda i: seen_lately(places[i].website if "//" in places[i].website else "http://" + places[i].website), silent)):
            held["again"][i].append(lately)
    save(force=True)
    gone = lost_ones(held)
    by_place, names = {place: name for name, place in listed.items()}, lost_names(*(places[i].website for i in gone))
    # Nobody can tell whose the address is, and the federal list has one that is the place's for sure.
    vague = {i for i, (kind, _) in first.items() if kind == UNSURE and i in by_place and not _official(_host(places[i].website), places[i].state)}
    bare = [p for s in registry.states() for p in registry.places(s).values() if p.active and p.kind != "country" and (not p.website or p.id in gone or p.id in vague) and p.id not in held["found"] and p.id not in held["tried"] and (only is None or p.id in only)]
    print(f"{len(gone):,} are lost. {sum(p.id in by_place for p in bare):,} places without a sure address have a name in the federal list.", flush=True)

    def new(place):
        try:
            got = _within(EACH, proven, place, by_place.get(place.id, ""), names, place.website if gone.get(place.id) == "that page is gone" else "")
        except Exception:
            got = None
        with lock:
            held["found"].update({place.id: got} if got else {})
            held["tried"].append(place.id)
            save()
    with ThreadPoolExecutor(int(workers)) as pool:
        list(pool.map(new, [p for p in bare if p.id in by_place or p.id in gone and (p.kind in ("city", "town") or gone[p.id] == "that page is gone")]))
    save(force=True)
    print(f"{len(held['found']):,} proven addresses.", flush=True)


def lost_ones(held):
    """{place: why} for those that were lost both times. Where nothing answers us, the Internet Archive must not have been there lately either."""
    return {i: a[2] for i, a in held["again"].items() if a[1] in LOST and not (a[2] == "nothing answers" and a[3:] != [False])}


@lru_cache(maxsize=None)
def _lists_towns(id):
    """The front page of a county's own website and the page where it lists its towns, opened once for all of them. Nothing when the front page isn't seen to be the county's."""
    county = registry.place(id)
    front = look(county.website if "//" in county.website else "http://" + county.website)
    if front["state"] != OPENS or front.get("safe") is not True or not front["url"].startswith("https://") or verdict(marks(county, front))[0] != OWN:
        return ()
    return (front, *(look(u) for u in front["towns"][:1]))


def proven(place, name, names=frozenset(), gone=""):
    """[address, proof] of a place's own website, or None. `name` is its .gov in the federal list. `gone` is an address where only the page is gone, so the front page may still be its
    own. Otherwise its county's website has to link to one by the place's name, and that page has to fit, and none of `names` counts. Nothing is ever guessed."""
    if name:
        found = look(f"https://{name}/")
        host = (urlsplit(found["url"]).hostname or "").lower()
        if found["state"] in (OPENS, REFUSED, STAY_OUT) and found.get("safe", True) and (host == name or host.endswith("." + name)):
            return [f"https://{host}/", "The federal list of .gov names gives it to this government."]
        return None
    if gone:
        front = f"{urlsplit(gone).scheme or 'http'}://{urlsplit(gone if '//' in gone else 'http://' + gone).hostname}/"
        found = look(front)
        kind, why = verdict(marks(replace(place, website=front), found), federal())
        # A service center names all its schools on its front page, and a borough's website isn't its school district's.
        title = found.get("title", "")
        its = marks(place, found).get("title_named") and whose(place, found, "link")[0] and (place.kind not in ("school", "district") or re.search(SAYS_KIND.get(place.kind, "district|authority|board"), title, re.I))
        its = its and sum(_host(p.website) == _host(front) for p in ours()) == 1
        if kind == OWN and its and found.get("safe") is True and _host(found["url"]) == _host(front):
            return [front, f"Only the page was gone. On the front page of the same website, {why}."]
    for county in filter(None, map(registry.place, place.counties)):
        if not county.website or _was_lost(county.website, names, place.state):
            continue
        for page in (p for p in _lists_towns(county.id) if not _was_lost(p["url"], names, place.state)):
            for host, labels in (page.get("called") or {}).items():
                if any(_calls(label, place) for label in labels) and not download.address_problem(f"https://{host}/"):
                    found = look(f"https://{host}/")
                    proof, _ = whose(place, found, "link")
                    ends = _host(found["url"])
                    if proof and (ends == _host(host) or _official(ends, place.state)) and not _was_lost(ends, names, place.state) and verdict(marks(place, found))[0] == OWN:
                        return [f"https://{urlsplit(found['url']).hostname}/", f"{_host(county.website)} links to it. {proof}."]
    return None


def _out(place, site, what, day, before=None):
    """The row of an address that was taken out. The lists still have the first one, also when a second that was proven later is lost, too, so all of them stay in `was`."""
    return dict(place=place, was=" ".join(dict.fromkeys([*(before or {}).get("was", "").split(), site])), what_happened=what, website="", proof="", checked=day)


def settled(out, visits, part="all"):
    """Write what settle() found into checked.csv, unsure.csv and the lists of each state. `part` is "lost" for the ones this round took out or put right, "new" for the ones that
    never had an address or had one that nobody can vouch for, or "all" for both at once. The two are separate commits, so one can be left out without the other."""
    held, sites, today = json.loads(Path(out).read_text(encoding="utf-8")), {p.id: p.website for s in registry.states() for p in registry.places(s).values()}, time.strftime("%Y-%m-%d", time.gmtime())
    rows_, gone, listed = checked(), lost_ones(held), federal()
    found = {i: v for i, v in held["found"].items() if part == "all" or (i in gone) == (part == "lost")}
    if part != "new":
        for i, why in gone.items():
            rows_[i] = _out(i, sites[i], WHAT[why], today, rows_.get(i))
    for i, (website, proof) in found.items():
        row = rows_.get(i) or dict(place=i, was="", what_happened="No program could tell whose page it is." if sites[i] else "There was no address.")
        # The address that is there now has to be in `was`, also when the row is an old one, or right() keeps it.
        rows_[i] = dict(row, was=" ".join(dict.fromkeys([*row["was"].split(), *sites[i].split()])), website=website, proof=proof, checked=today)
    keep(rows_)
    changed, unsure, now = apply(), {}, {r["id"]: right(r, rows_) for _, listed_ones in rows() for r in listed_ones if r["active"] != "N"}
    kinds = {}
    for line in Path(visits).read_text(encoding="utf-8").splitlines():
        mark = json.loads(line)
        kinds[mark["id"], mark["asked"]] = verdict(mark, listed)[0] if mark["id"] not in held["again"] else held["again"][mark["id"]][1]
    for i, url in now.items():
        row, kind = rows_.get(i, {}), kinds.get((i, url))
        # Whatever of this was left out, the old address is still there, and nobody vouches for it. Nor for one that nobody has looked at yet.
        # A list or an older proof speaks for it only as long as no look says otherwise.
        vouched = kind in (None, KEEPS_OUT) and (listed.get(_host(url)) == i or row.get("proof") and row["website"] == url)
        if url and kind != OWN and not vouched:
            unsure[i] = "refuses" if kind == KEEPS_OUT else "unsure" if kind else "not looked at yet"
    UNSURE_LIST.write_text("place,why\n" + "".join(f"{i},{why}\n" for i, why in sorted(unsure.items())), encoding="utf-8")
    return changed, len(gone) if part != "new" else 0, len(found), len(unsure)


def checked():
    with CHECKED.open(encoding="utf-8", newline="") as stream:
        return {r["place"]: r for r in csv.DictReader(stream)}


def keep(held):
    CHECKED.parent.mkdir(exist_ok=True)
    with CHECKED.open("w", encoding="utf-8", newline="") as stream:
        out = csv.DictWriter(stream, FIELDS, lineterminator="\n")
        out.writeheader()
        out.writerows(held[i] for i in sorted(held))


def take(path):
    """The dead of a month lose their address. The page then offers a search, until somebody finds the new one."""
    found, held = json.loads(Path(path).read_text(encoding="utf-8")), checked()
    for i, o in found["dead"].items():
        held[i] = _out(i, o["site"], o["what"], found["at"][:10], held.get(i))
    keep(held)
    return apply()


def right(row, held):
    """The address a place has now. A row holds only while the lists that the directory is built from still say what it replaced, or nothing."""
    found = held.get(row["id"])
    return found["website"] if found and row["website"] in ("", *found["was"].split(), found["website"]) else row["website"]


def apply():
    held, changed = checked(), 0
    for path, listed in rows():
        fixed = [dict(r, website=right(r, held)) for r in listed]
        if fixed != listed:
            changed += sum(a != b for a, b in zip(fixed, listed))
            with path.open("w", encoding="utf-8", newline="") as stream:
                out = csv.DictWriter(stream, listed[0].keys(), lineterminator="\n")
                out.writeheader()
                out.writerows(fixed)
    return changed


if __name__ == "__main__":
    job, given = sys.argv[1], sys.argv[2:]
    if job == "look":
        with open(given[0], encoding="utf-8", newline="") as stream:
            visit([(r["id"], r["url"]) for r in csv.DictReader(stream)], given[1], int(given[2]) if given[2:] else 60)
    elif job == "all":
        every(given[0], *(int(n) for n in given[1:3]))
    elif job == "settle":
        settle(*given[:2], *(int(n) for n in given[2:3]))
    elif job == "settled":
        print("{:,} addresses changed: {:,} lost, {:,} proven, and {:,} that no program can vouch for.".format(*settled(*given[:2], *given[2:3])))
    elif job == "month":
        month(given[0])
    elif job == "gov":
        with open(given[0], encoding="utf-8-sig", newline="") as stream:
            held = gov(csv.DictReader(stream))
        GOV.write_text("name,place\n" + "".join(f"{name},{place}\n" for name, place in sorted(held.items())), encoding="utf-8")
        print(f"{len(held):,} names, each with one place.")
    elif job == "water":
        with open(given[0], encoding="utf-8", errors="replace", newline="") as stream:
            held = water(csv.DictReader(stream))
        MAIL.write_text("name,place\n" + "".join(f"{name},{place}\n" for name, place in sorted(held.items())), encoding="utf-8")
        print(f"{len(held):,} names, each with one place.")
    elif job == "sent":
        for o in sent(*given[:2]):
            print(o["place"], o["host"], o["proof"] or "No: " + o["why_not"])
    else:
        print(f"{take(given[0]) if job == 'take' else apply():,} addresses changed in the state files.")
