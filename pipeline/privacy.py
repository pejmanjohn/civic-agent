"""Decide once, before indexing. Only an organization can be published."""
from __future__ import annotations

import json
import re
from pathlib import Path

SOURCE = Path(__file__).resolve().parent / "sources/state_payments"
REVIEW = json.loads((SOURCE / "reviewed_vendors.json").read_text())
GIVEN = set(REVIEW["census"]["names"].split())
ALIASES = {name for group in json.loads((SOURCE / "vendor_aliases.json").read_text())
           for name in [group["display_name"], *group["raw_names"]]}
APPROVED = set(REVIEW["organization"])
LABEL = "Name withheld (may be a person)"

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


def classify(name: str) -> str:
    """Before manual review. Keep the original spacing and punctuation as evidence."""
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


def decision(name: str) -> str:
    if name in APPROVED or name in ALIASES:
        return "organization"
    return classify(name)


def organization(name: str) -> bool:
    return decision(name) == "organization"


def check_answer(db, page):
    """Reject a payment answer containing unpublished labels, SQL strings or parameters."""
    if not any(f["source_id"] == "state_payments" for f in page["figures"].values()):
        return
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
