"""Do the official websites in this directory still open, and are they still whose we say they are?

    python3 -I registry/websites.py look <list.csv> <out.jsonl>     open each address once. The list has the columns id and url
    python3 -I registry/websites.py month <websites.json>           open them all, and list the dead. Once a month, on GitHub
    python3 -I registry/websites.py take <websites.json>            write the dead of a month into websites/checked.csv
    python3 -I registry/websites.py apply                           write what websites/checked.csv says into the state files
    python3 -I registry/websites.py sent <sent.json> <out.json>     open the websites that people sent for places we have none for, and say whose they are
    python3 -I registry/websites.py gov <current-full.csv>          write websites/gov.csv, which .gov name the federal list gives to which place.
    python3 -I registry/websites.py water <SDWA_PUB_WATER_SYSTEMS.csv>    write websites/water.csv, at which name a town's own water system gets its mail, from EPA's https://echo.epa.gov/files/echodownloads/SDWA_latest_downloads.zip
                                                                    The list: https://github.com/cisagov/dotgov-data

Polite: it reads robots.txt, stops when a site asks programs to stay out, opens one page of each site, waits between two
requests to one host, and says plainly what it is. A site that refuses us may open for a person, so nobody calls it dead.
Dead means that two name servers know no such name, that a domain seller answers, or that nothing answers twice, half an hour
apart, and the Internet Archive hasn't seen it lately either."""
from __future__ import annotations

import csv
import gzip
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
from functools import lru_cache
from pathlib import Path
from urllib.parse import quote, urljoin, urlsplit
from urllib.robotparser import RobotFileParser

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from engine import download, registry

CHECKED = ROOT / "websites" / "checked.csv"
FIELDS = "place was what_happened website proof checked".split()
AGENT, HOPS, MOST, PAUSE = download.AGENT, 6, 400_000, 1.5
CONNECT, READ, EACH = 12, 20, 120
# What a visit can end in. The last four are dead, or as good as dead once they are asked again.
OPENS, REFUSED, STAY_OUT, SILENT, ERROR, GONE, NO_ANSWER, NO_NAME, FOR_SALE, TAKEN = "opens refused stay-out silent error gone no-answer no-name for-sale taken".split()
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


CHALLENGE = re.compile(rb"just a moment|cf-chl|captcha|access denied|request unsuccessful|incapsula|attention required|checking your browser|pardon our interruption|enable javascript and cookies|akamai", re.I)
SALE = re.compile(r"(?:this |the )?domain(?: name)?(?: \S{1,80})? (?:is|may be|could be) (?:available )?for sale|buy this domain|domain (?:is )?parked|parked (?:free|domain)|hugedomains|sedoparking|"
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
OFFICIAL = re.compile(r"\.(?:gov|edu|mil)$|\.[a-z]{2}\.us$")
OFFICES = re.compile(r"\b(city|town|village|borough|township|county|parish) (?:council|hall|clerk|manager|administrator|commission(?:ers)?|board|attorney|treasurer|court)\b|"
                     r"\b(board of (?:education|trustees|commissioners|supervisors|selectmen|directors)|school board|superintendent|select ?board|public works|police department|building permit|"
                     r"agendas?(?: (?:and|&) minutes)?|ordinances?|bids|rfps?|utility billing|enrollment|lunch menus?|bell schedule|assessor|sheriff|recorder|planning (?:and|&) zoning)\b", re.I)
GOVERNMENT_ONLY = re.compile(r"civicplus|civicengage|govoffice|revize|municode|granicus|legistar|civiclive|municipalimpact|townweb|town ?web design|catalis|evogov|municipalcms|ecode360|boarddocs|"
                             r"apptegy|thrillshare|finalsite|edlio|blackboard|schoolwires|schoolblocks|parentsquare|edlioschool|schoolinsites|aptg|governmentwindow|gov\.web|heygov|generalcode|proudcity", re.I)
SKIPPED = ("script", "style", "noscript", "template", "svg")
ATTRIBUTE = re.compile(r"""\b(name|property|content|alt|href)\s{0,5}=\s{0,5}(?:"([^"]{0,2000})"|'([^']{0,2000})')""", re.I)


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
                links=sorted(h for h in links if h and h != host)[:300], called={h: [plain(s)[:120] for s in said if s.strip()] for h, said in sorted(links.items())[:300] if h and h != host and any(s.strip() for s in said)}, sale=bool(SALE.search(page[:60_000])) and len(text) < 4000, bets=len(BETS.findall(text[:40_000])))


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
    others = OTHERS.search(said["title"]) and not OFFICIAL.search(urlsplit(got["url"]).hostname or "")
    return dict(state=TAKEN if others else FOR_SALE if seller or said["sale"] or UNUSED.search(said["title"]) else OPENS, **about, **said)


def answers(out):
    """The lines of a round. A title can hold characters that Python takes for the end of a line, so only a real one ends it."""
    for line in Path(out).read_text(encoding="utf-8").split("\n") if Path(out).exists() else ():
        try:
            yield json.loads(line)
        except ValueError:      # Empty, or cut when a round was stopped.
            continue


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


def ours():
    """The websites people are sent to: of states, counties, school districts, and cities and towns with 1,000 people."""
    return [(r["id"], r["website"]) for _, held in rows() for r in held if r["website"] and r["active"] != "N" and
            (r["kind"] in ("state", "county", "school") or r["kind"] in ("city", "town") and int(r["population"] or 0) >= 1000)]


ANOTHER_BODY = re.compile(r"chamber of commerce|\bvisit\b|tourism|planning (?:commission|council)|downtown|convention|visitors? (?:guide|center)|economic development|real estate|historical society", re.I)
KIND_WORDS = re.compile(r"\b(?:city|town|village|county|parish|borough|township|of|the|charter|municipality|and)\b|&", re.I)
SAYS_KIND = {"county": r"county|parish|borough|police jury", "town": r"town|township", "city": r"city|town|village|borough|municipal|official", "school": r"school|district|isd|usd"}


def _core(name):
    return re.sub(r"[^a-z]", "", KIND_WORDS.sub(" ", name.lower()))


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


def _leads_nowhere(url):
    """As month() has it: no such name, for sale, or no answer now and none for the Internet Archive lately. None when nobody can say."""
    state = look(url)["state"]
    return True if state in DEAD else {False: True}.get(seen_lately(url)) if state == NO_ANSWER else False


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


def _links_to(page, host, state, above, place, further=True):
    """Does this page of an official website link to that host, and call it by the place's name? A county often lists its towns one page
    further. `above` has the websites of the county, as our list has them."""
    whose_page = urlsplit(page).hostname or ""
    if whose_page.split(".")[-2:] == host.split(".")[-2:] and not _official(host, state):            # Nobody speaks for themselves.
        return False
    if not (_official(whose_page, state) or whose_page.removeprefix("www.") in {(urlsplit(a).hostname or "").removeprefix("www.") for a in above}):
        return False
    found = look(page)
    ends = urlsplit(found["url"])
    ends_at = (ends.hostname or "").removeprefix("www.")
    # A county can move, and its old address in our list leads to the new one. Any other page has to be where it says.
    if not (found["state"] == OPENS and found.get("safe") is True and ends.scheme == "https" and (ends_at == whose_page.removeprefix("www.") or page in above and ends_at != host.removeprefix("www."))):
        return False
    return any(_calls(label, place) for label in found["called"].get(host.removeprefix("www."), ())) or further and any(
        _links_to(to, host, state, [*above, found["url"]], place, further=False) for to in found["towns"])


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
    """What people sent to civic.sh/send for places we know no website of: {"websites": [{"place", "host", "on"}]}. Each is opened once.
    Whoever sends it may have made it: a name costs ten dollars, and a page can say anything. So it has to look like the place's own,
    and something has to speak for it that they can't make: an official domain, or a link on an official website. `on` is the page
    where they saw one, and the county's front page is asked, too. Many towns' sites refuse every program. Then the town's name in
    the address has to do, with that link. An address that we have is only replaced when it leads nowhere,
    or by a .gov when ours is none and the county itself links to the new one.

    `state` is proven, not-proven, or not-opened when another day may tell more. No address gets more than EACH seconds, so a round
    takes EACH for every `workers` of them, whatever their sites do."""
    listed = {r["id"]: r for _, held in rows() for r in held if r["active"] != "N"}
    known = {i: r["website"] for i, r in listed.items()}
    before = json.loads(Path(out).read_text(encoding="utf-8")) if Path(out).exists() else []
    done = {(o["place"], o["host"], o["on"]) for o in before}
    todo = [(w["place"], w["host"], str(w.get("on") or "")) for w in json.loads(Path(path).read_text(encoding="utf-8"))["websites"][:200] if w.get("place") in known and re.fullmatch(r"[a-z0-9.-]{4,120}", str(w.get("host")))]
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
            above = [listed[c]["website"] for c in listed[item[0]].get("county", "").split("|") if c in listed and listed[c]["website"]]
            speaks = lambda *pages: next((o for o in dict.fromkeys(filter(None, pages)) if _links_to(o, host, place.state, above, place)), "")
            mailed = _mail().get(host.removeprefix("www.")) == place.id
            told = whose(place, found, vouched="mail")[0] if mailed and same else ""
            mailed = bool(told) and (own or _held_for_years(host))
            proof = proof or (told if mailed else "")
            fits = same and bool(whose(place, found, vouched="link")[0])
            if not (proof or closed or fits):
                pass
            elif old and _leads_nowhere(old) is not True and not (proof and host.endswith(".gov") and not _official(urlsplit(old).hostname or "", place.state) and speaks(*above)):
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
    return {names[0]: place for place, names in held.items() if len(names) == 1 and not OFFICE.search(re.sub("[^a-z]", "", names[0]).replace(bare(registry.place(place).name) if registry.place(place) else "", " "))}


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


WHAT = {NO_NAME: "There is no website by that name.", FOR_SALE: "The name is for sale.", NO_ANSWER: "Nothing answers.", TAKEN: "Somebody else has the name now, for bets or worse."}


def month(path, sites=None, wait=1800, seconds=100 * 60, workers=200):
    """Every website once, and those that seem dead once more. `path` holds what last month found, and gets what this month did."""
    path = Path(path)
    before = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    began, found = time.monotonic(), {}
    with tempfile.TemporaryDirectory() as folder:
        for turn, todo in enumerate((sites or ours(), None)):
            if todo is None:
                todo = [(i, o["asked"]) for i, o in found.items() if o["state"] in WHAT]
                time.sleep(max(0, min(wait, began + seconds - time.monotonic())) if todo else 0)
            out = Path(folder) / f"{turn}.jsonl"
            visit(todo, out, workers, seconds if not turn else None)
            again = {o["id"]: o for o in answers(out)}
            looked = len(again) if not turn else looked
            found = again
    dead = {i: o for i, o in found.items() if o["state"] in WHAT}
    with ThreadPoolExecutor(4) as pool:
        silent = [i for i, o in dead.items() if o["state"] == NO_ANSWER]
        shut = {i for i, lately in zip(silent, pool.map(lambda i: seen_lately(dead[i]["asked"]), silent)) if lately is not False}
    told = {i: dict(site=o["asked"], what=WHAT[o["state"]]) for i, o in sorted(dead.items()) if i not in shut}
    path.write_text(json.dumps(dict(at=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), looked=looked, first="dead" not in before,
                                    new=sorted(i for i, o in told.items() if before.get("dead", {}).get(i, {}).get("site") != o["site"]), dead=told), ensure_ascii=False), encoding="utf-8")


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
        held[i] = dict(place=i, was=o["site"], what_happened=o["what"], website="", proof="", checked=found["at"][:10])
    keep(held)
    return apply()


def right(row, held):
    """The address a place has now. A row holds only while the lists that the directory is built from still say what it replaced."""
    found = held.get(row["id"])
    return found["website"] if found and row["website"] in (found["was"], found["website"]) else row["website"]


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
