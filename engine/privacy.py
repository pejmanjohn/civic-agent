"""Keep private people's names out. A message from here names the row, never the person."""
from __future__ import annotations

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
LABEL = "Name withheld (may be a person)"


def _names(file):
    lines = (HERE / file).read_text(encoding="utf-8").splitlines()
    return frozenset(" ".join(line for line in lines if not line.startswith("#")).split())


GIVEN = _names("given_names.txt")
SURNAMES = _names("surnames.txt")

PERSONAL = re.compile(
    r"\b(?:D ?B ?A|ATTN|C O|FBO|PAYEE|ESTATE OF|GUARDIAN|ET AL|V|VS|"
    r"INDIVIDUAL|FOSTER|CAREGIVER|PROVIDER NO|BENEFICIARY|TRUSTEE|CLIENT|"
    r"A ?F ?H\d*|ADULT F\w*|FAMILY HOM\w*|ADULT HOME|DAY ?CARE|CHILD ?CARE|HOME ?CARE|CARE GIVER|"
    r"A ?K ?A|PERSONAL|CUSTODIAN|JR|SR|M ?D|D ?D ?S|DMD|PH ?D|ESQ|ARNP|LMHC|LICSW|"
    r"DR|MSW|PSYD|LMP|CPA|LCSW|LAC|DO|ATTORNEY AT LAW|LAW OFFICES? OF|"
    r"ADULT CARE|CARE ?HOMES?|NURSE|DELEGATION|RN|DENTURE|PSYCHOLOGY|DDSPLLC|"
    r"(?:CARE|HOME|HEALTH AND WELLNESS|VILLA|HOUSE|LIVING|PLACE) (?:LLC|INC)|"
    r"^[A-Z]{1,2} [A-Z]+ (?:CONSULTING|INC|LLC)|^[A-Z]+ [A-Z] [A-Z]+ (?:INC|LLC))\b|[0-9]{6,}"
)
PUBLIC = re.compile(
    r"\b(?:(?:CITY|TOWN|PORT|STATE|DEPT|DEPARTMENT|COUNTY|UNIVERSITY) OF|"
    r"COUNTY|TRIBE|TRIBAL|NATION|PUD|DIST|SCH DIST|FIRE RESCUE|"
    r"PUBLIC SCHOOLS|DISTRICT|AUTHORITY|COMMISSION|GOVERNMENT|MUNICIPAL|TREASURER)\b"
)
BUSINESS = re.compile(
    r"\b(?:L L C|LLC|LLP|LP|INC|INCORPORATED|CORP|CORPORATION|LTD|LIMITED|COMPANY|CO|"
    r"CONSTRUCTION|ENGINEERING|TECHNOLOGIES|INDUSTRIES|ENTERPRISES|HOLDINGS|PROPERTIES|"
    r"PHARMACY|NETWORK|ASSOCIATES|CONSULTING|MANAGEMENT|PARTNERS|GROUP|SOLUTIONS|SYSTEMS|"
    r"ASSOCIATION|ASSN|FOUNDATION|UNIVERSITY|UNIV|COLLEGE|HOSPITAL|CLINIC|CREDIT UNION|"
    r"HEALTH SYSTEM|PUBLIC LIBRARY|ACADEMY|SCHOOLS|INSTITUTES?|ALLIANCE|COUNCIL|"
    r"VOLUNTEERS|MINISTRIES|CHURCH|SOCIETY|COOPERATIVE|BANK|SERVICES|SVCS|"
    r"HEALTHCARE|HEALTH CENTER|LEARNING CENTER|ASSISTED LIVING|SENIOR LIVING|"
    r"HEALTH PLAN|COMMUNITY CENTER|MEDICAL CENTER|TRANSIT|RAILROAD|RAILWAY|UTILITIES|"
    r"ENERGY|SCHOOL|HEALTH DIST|HEALTH DEPT|HEALTH CARE CENTER|COMMUNITY HEALTH|"
    r"EDUCATION CENTER|LEARNING CTR|EARLY LEARNING|ASSOC|CLUBS|YOUTH CENTER|"
    r"HEAD START|HEALTH SERVICES|TRANSPORTATION|REHABILITATION CENTER|LABORATORIES|"
    r"HOUSING|INTERNATIONAL|GENERAL FUND|FIRE PROTECTION|CLEAN AIR AGENCY|LAND TRUST|"
    r"PUBLIC TRANSPORT|PUBLIC WORKS|PUBLIC HEALTH|UNION|KINDERCARE|DEPT|PTBA|HOSP)\b"
)
SOLO = re.compile(r"\b(?:P L L C|PLLC|P S|PS|PC|P C|LAW|COUNSELING|THERAPY|DENTAL|DENTISTRY|CHIROPRACTIC)\b")

# Somebody in public office may be named beside the office.
OFFICE = (r"(?:Mayor|Vice Mayor|Council ?(?:[Mm]ember|man|woman|or|president)|Alder(?:man|woman|person)|Commissioner|"
          r"Supervisor|Trustee|Director|Governor|Lieutenant Governor|Senator|Sen\.|Representative|Rep\.|"
          r"Assembly ?(?:member|man|woman)|Delegate|Judge|Justice|Sheriff|Chief|Clerk|Auditor|Treasurer|Assessor|"
          r"Attorney General|Prosecutor|Prosecuting Attorney|District Attorney|City Attorney|Superintendent|"
          r"Secretary of State|Coroner|Manager|Administrator|President|Chair(?:man|woman|person)?)")
NAMED_AFTER = (r"(?:Street|St|Avenue|Ave|Road|Rd|Way|Drive|Boulevard|Blvd|Lane|Bridge|Parkway|Highway|Park|Pool|Field|"
               r"School|Elementary|Middle|High|Academy|College|University|Library|Center|Centre|Building|Hall|"
               r"Hospital|Clinic|Airport|Memorial|Foundation|Museum|Theater|Theatre|Stadium|Arena|Plaza|Square|"
               r"House|Trail|Dam|Lake|County|City|Township|Act|Law|Inc|LLC|Company|Fund|Grant|Program|Project|"
               r"Department|Division|District|Co|Schs?|Schools|Elem|Bridges?|Br|Terminal|Vicinity|Construction|Station|"
               r"Creek|River|Hill|Heights|Addition|Subdivision|Precinct|Ward|Day)")
WORD = r"[A-Z][a-z]+(?:[-'][A-Z][a-z]+)?"
FULL_NAME = re.compile(rf"\b(?=({WORD})((?: [A-Z]\.?)?) ({WORD})\b)")       # Looks ahead, so "Paid Mary Johnson" is read as Mary Johnson too.
LAST_FIRST = re.compile(rf"^\s*({WORD}|[A-Z]{{2,}}),\s+({WORD}|[A-Z]{{2,}})(?: [A-Z]\.?)?\s*$")
LAWSUIT = re.compile(r"\w,? (?:v|vs)\.? [A-Z]")
CONTACT = (
    (re.compile(r"\b\d{3}-\d{2}-\d{4}\b"), "a Social Security number"),
    (re.compile(r"[\w.+-]+@[\w-]+\.\w+"), "an email address"),
    (re.compile(r"(?<![\d-])\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?![\d-])"), "a phone number"),
)


def classify(name: str) -> str:
    """For a list of who gets paid: organization, person or unsure. Only an organization can be published."""
    clean = re.sub("[^A-Z0-9]+", " ", name.upper()).strip()
    words = clean.split()
    # A surname prefix separated by an apostrophe is not a first initial.
    if re.fullmatch(r"[A-Z]'[A-Z]{2,}, (?:INC\.?|LLC)", name.upper()):
        return "organization"
    if PERSONAL.search(clean) or re.search(r"[/@;:]", name):
        return "person"
    public = PUBLIC.search(clean)
    company = BUSINESS.search(clean)
    if re.search(r"\s{2,}|,", name.strip()) and not public:
        if not company:
            return "person"
        if not re.search(r",\s*(?:INC\.?|LLC|LTD\.?|CORP\.?)$", name, re.I):
            return "unsure"
    if len(words) == 3 and words[-1] == "COMMISSION" and all(w in GIVEN for w in words[:2]):
        return "unsure"
    if public or clean.startswith("VOLUNTEERS OF AMERICA"):
        return "organization"
    if re.search(r"\bDENTAL OF\b", clean):
        return "unsure"
    if SOLO.search(clean):
        return "person" if GIVEN.intersection(words) else "unsure"
    if company:
        return "unsure" if GIVEN.intersection(words) else "organization"
    if 2 <= len(words) <= 3 and (GIVEN.intersection(words) or (len(words) == 3 and len(words[1]) == 1)):
        return "person"
    return "unsure"


@lru_cache(maxsize=None)
def reviewed(folder: Path) -> frozenset[str]:
    """Payees a person has already looked at, in reviewed_vendors.json and vendor_aliases.json beside the figures."""
    found = set()
    names = Path(folder) / "reviewed_vendors.json"
    if names.is_file():
        found.update(json.loads(names.read_text(encoding="utf-8"))["organization"])
    aliases = Path(folder) / "vendor_aliases.json"
    if aliases.is_file():
        for group in json.loads(aliases.read_text(encoding="utf-8")):
            found.update([group["display_name"], *group["raw_names"]])
    return frozenset(found)


TRADE = re.compile(r"\b(?:INCORPORATION|CONTRACTORS?|PAVING|ENGINEERS|ARCHITECTS?|ARCHITECTURE|CONSULTANTS|EXCAVATING|ELECTRIC|ELECTRICAL|MECHANICAL|ROOFING|"
                   r"BUILDERS|BUILDING|BROS|SONS|PLUMBING|FABRICATORS|SPECIALISTS|INDUSTRY|INDUSTRIAL|INSPECTION|TECHNOLOGY|SURVEY|RECYCLING|RENEWABLES|COMPANIES|DESIGN|SALES)\b")


PLAIN_WORK = set("""airport and bridge bridges building buildings construction courthouse design engineering facilities facility for general
jail landfill library maintenance of park parks parking paving project projects repair repairs road roads sanitary school schools sewer sewers
storm street streets the transit treatment utilities utility wastewater water""".split())


def _trade(label):
    """A line of work in the name, and nothing in it that is anybody's name. Smith & Sons still has to be looked at."""
    whole = label.upper()
    name, _, held = whole.partition("(")
    if set(re.findall(r"\w+", held.lower())) - PLAIN_WORK:    # A person can hide in brackets, so somebody looks at anything but a plain word for the work.
        return False
    if not (TRADE.search(name) or BUSINESS.search(name)) or CARE.search(whole) or PERSONAL.search(whole) or SOLO.search(whole):
        return False
    split = (re.sub(r"'S\b", " ", whole).replace("'", " "), whole.replace("'", " "), whole.replace("'", ""))
    words = {w for form in split for w in re.findall(r"[A-Z]+", form)}
    return GIVEN.isdisjoint(words) and SURNAMES.isdisjoint(words)


CARE = re.compile(r"\b(?:CARE|CAREGIVER|FOSTER|ADULT|FAMILY|HOME|HOMES|TRUST|ESTATE|GUARDIAN|TRUSTEE|CLIENT|DBA|ATTN|FBO|NURSE|COUNSELING|THERAPY)\b|[/@;:]|\d{6,}")


def _plain(label):
    """One spelling for every rule: no accents, straight apostrophes, round brackets."""
    label = "".join(c for c in unicodedata.normalize("NFKD", label) if not unicodedata.combining(c))
    return re.sub(r"[\[{<]", "(", re.sub(r"[’‘`´ʼ]", "'", label))


def payee_problem(label: str, cleared=frozenset()) -> str | None:
    """Why a label in a list of payees can't be published, or None."""
    if not label or label == LABEL or label in cleared:
        return None
    label = _plain(label)
    if not label.isascii() or re.search(r"[\x00-\x1f]", label):
        return "has letters or signs the check can't read"
    if _trade(label):
        return None
    return {"person": "may be a private person's name",
            "unsure": "could be a company or a private person, and the check can't tell which",
            "organization": None}[classify(label)]


KING_STREET = re.compile(r"\bMartin Luther King,? Jr\.? (?:St|Street|Ave|Avenue|Blvd|Boulevard|Way|Dr|Drive|Pkwy|Parkway)\b")          # The comma hides that a street follows. This one street and no other name.


def text_problem(text: str, cleared=frozenset(), officials: bool = False, *, pending=None) -> str | None:
    """What private information a label or sentence seems to hold, or None. Never repeats it."""
    if not text or text in cleared:
        return None
    typed, text = text, _plain(text)
    for pattern, what in CONTACT:
        if pattern.search(typed) or pattern.search(re.sub("[\u2010-\u2015\u2212]", "-", text)):
            return f"seems to hold {what}"
    if officials:
        return None
    text = KING_STREET.sub("the street", text)
    if LAWSUIT.search(text):
        return "names the two sides of a lawsuit, and one may be a private person"
    match = LAST_FIRST.match(text)
    if match and match[1].upper() in SURNAMES and match[2].upper() in GIVEN:
        return "may be a private person's name"
    text = re.sub(r"\b(?!LLC\b)[A-Z]{2,}\b", lambda m: m[0].title(), text)
    for match in FULL_NAME.finditer(text):
        whole = text[match.start():match.end(3)]
        if match[1].upper() not in GIVEN or match[3].upper() not in SURNAMES or any(whole in _plain(c) for c in cleared):
            continue
        before, after = text[:match.start()], text[match.end(3):]
        # Where we can check an official list, the contributor's own title isn't proof.
        if pending is None and (re.search(OFFICE + r",? $", before) or re.match(r",? (?:the |acting |interim |as )*" + OFFICE, after, re.I)):
            continue
        if re.match(r"(?:'s)?(?: [A-Z][\w.]*){0,3} " + NAMED_AFTER + r"\b", after) or re.search(r"\b(?:Mount|Fort|Lake|Port|San|Santa) $", before):
            continue
        if re.fullmatch(NAMED_AFTER, match[3]) or whole.upper() in _place_names():
            continue
        if pending is not None:
            pending.add(whole)
            continue
        return "may hold a private person's name"
    return None


# A whole roster line, never a window around an office title in testimony or a case.
PUBLIC_SEAT = r"(?:(?:Vice |Deputy )?Mayor|Council ?(?:Member|man|woman|or|President)|Alder(?:man|woman|person)|Commissioner)"
SHARED = r"(?:Supervisor|Sheriff|Assessor|Treasurer|Auditor|Senator|Representative)"
GOVERNMENT = r"(?:City|County|Town|Village|Township|Borough|State)"
NUMBER = r"(?:[IVX]+|#?\d+|[A-Z])"
SEAT = rf"(?:{GOVERNMENT} )?(?:{PUBLIC_SEAT}|{SHARED})(?:,? (?:Ward|District|Seat|Position) {NUMBER})?"
AMBIGUOUS = re.compile(rf"{SHARED}(?:,? (?:Seat|Position) {NUMBER})?", re.I)
PERSON = rf"{WORD}(?: [A-Z]\.?)? {WORD}"
ROSTER = re.compile(rf"(?:((?i:{SEAT}))(?: *[:–—-] *| +)({PERSON})|({PERSON}) *(?:,|[-–—]) *((?i:{SEAT})))\.?")
OTHER_LABEL = re.compile(rf"(?:(?:Vice|Deputy|Acting|{GOVERNMENT}) {OFFICE}|City Hall|Public Works|Board Member)", re.I)
TERM = re.compile(r"Term (?:expires|ends|ended|ending):? ([A-Za-z]+ \d{4})\.?", re.I)
PROFILE = re.compile(rf"({SEAT}) \((?:Elected|Appointed); (?:\d+ Years? )?Term (?:Expires|Ends) ([A-Za-z]+ \d{{4}})\)", re.I)


def _office_rows(lines):
    """Office, name and term when a chart or a profile prints them on separate lines."""
    for i, (first, second) in enumerate(zip(lines, lines[1:])):
        # A chart with office headings on one line and their holders in the same columns below.
        headings = re.split(r"\t+| {3,}", first)
        if len(headings) > 1:
            names = re.split(r"\t+| {3,}", second)
            if len(headings) == len(names) and sum(bool(re.fullmatch(SEAT, h, re.I)) for h in headings) >= 2:
                for seat, name in zip(headings, names):
                    yield seat, name, ""
        # A dated office heading followed by the holder's name, sometimes with a contact link.
        if heading := PROFILE.fullmatch(first):
            name = re.split(r"\s+Email:", second, maxsplit=1)[0]
            yield heading[1], name, heading[2]
        # A title on the next line alone proves nothing. The profile must repeat both together.
        if i + 2 < len(lines) and lines[i + 2].lower().startswith(f"{second} {first} ".lower()):
            yield second, first, ""


def roster(text, own=()):
    """A whole labeled office and name. A following month belongs only to that line."""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if own:
        # These layouts can only confirm an exact entry that cites this document.
        for seat, name, term in _office_rows(lines):
            if ((name, seat.lower()) in own and re.fullmatch(SEAT, seat, re.I)
                    and re.fullmatch(PERSON, name) and not OTHER_LABEL.fullmatch(name)):
                yield name, term
    lines = [" ".join(line.split()) for line in lines]
    for i, line in enumerate(lines):
        found = ROSTER.fullmatch(line)
        if not found:
            continue
        seat, name = found[1] or found[4], found[2] or found[3]
        # A club's treasurer can sign a letter in a council packet. Require the government,
        # a district, or an entry for this office and person citing this very document.
        if OTHER_LABEL.fullmatch(name) or AMBIGUOUS.fullmatch(seat) and (name, seat.lower()) not in own:
            continue
        term = TERM.fullmatch(lines[i + 1]) if i + 1 < len(lines) else None
        yield name, term[1] if term else ""


@lru_cache(maxsize=1)
def _place_names():
    """Governments named after people, such as Franklin Pierce schools. Read only when a name is in doubt."""
    from engine import registry
    names = (row["name"].upper() for state in registry.states() for row in registry._rows(state))
    kinds = {"PARISH", "COUNTY", "CITY", "TOWN", "TOWNSHIP", "VILLAGE", "BOROUGH", "SCHOOL", "SCHOOLS", "DISTRICT"}
    # The first two words of a name, or a word before what kind of place it is, as in East Carroll Parish. Never any two words inside one.
    return frozenset(f"{first} {last}" for words in map(str.split, names) for n, (first, last) in enumerate(zip(words, words[1:]))
                     if first in GIVEN and (n == 0 or last in kinds))


def check_answer(db, page, organization):
    """Refuse a payment answer that holds a payee nobody has cleared. organization(name) says who is cleared."""
    def strings(item):
        if isinstance(item, str):
            yield item
        elif isinstance(item, (list, dict)):
            for value in item.values() if isinstance(item, dict) else item:
                yield from strings(value)

    labels = set(strings(page))
    for figure in page["figures"].values():
        labels.update(s.replace("''", "'") for s in re.findall(r"'((?:[^']|'')*)'", figure["sql"]))
    for label in labels:
        if label and db.execute("SELECT 1 FROM vendors WHERE name=?", (label,)).fetchone() and not organization(label):
            raise ValueError(f"Review unpublished vendor in answer {page['slug']}")
