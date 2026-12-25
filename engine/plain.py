"""A council's own title, made short and plain with no AI. It cuts words, it never adds a meaning, and it leaves people's names out."""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from engine import privacy

MOST = 150
VERBS = {"approving": "approve", "authorizing": "authorize", "amending": "amend", "adopting": "adopt", "establishing": "establish", "accepting": "accept",
         "directing": "direct", "granting": "grant", "creating": "create", "declaring": "declare", "appropriating": "appropriate", "adding": "add",
         "repealing": "repeal", "requesting": "request", "supporting": "support", "setting": "set", "transferring": "transfer", "awarding": "award",
         "ratifying": "ratify", "designating": "designate", "determining": "determine", "levying": "levy", "vacating": "vacate", "annexing": "annex",
         "rezoning": "rezone", "changing": "change", "allowing": "allow", "prohibiting": "prohibit", "requiring": "require", "calling": "call",
         "urging": "urge", "opposing": "oppose", "increasing": "increase", "reducing": "reduce", "extending": "extend", "providing": "provide",
         "purchasing": "buy", "selling": "sell", "imposing": "impose", "waiving": "waive", "revising": "revise", "updating": "update",
         "confirming": "confirm", "initiating": "start", "certifying": "certify", "conveying": "convey", "dedicating": "dedicate", "renaming": "rename", "replacing": "replace", "restating": "restate", "reenacting": "reenact", "modifying": "modify", "releasing": "release", "renewing": "renew",
         "removing": "remove", "reappropriating": "reappropriate", "entering": "enter", "encouraging": "encourage", "affirming": "affirm"}
ING = "|".join(VERBS)
COUNTING = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\\w{3,5}teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|and|no"
LONGEST = 1500
UNSEEN = re.compile("[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\U000e0000-\U000e007f\x00-\x08\x0e-\x1f]")
LEAD = [re.compile(p, re.I) for p in (
    r"^actions? (?:pertaining|related|relating) to (?:the )?(?=\S)", r"^(?:public )?hearing (?:to|for) (?:consider(?:ation of)? )?(?=\S)",
    r"^zoning case (?:no\.? ?)?[\w-]+,? [^;:()]{3,90}\([^()]{3,20}\)\. (?=(?:ordinance|resolution) )",          # Corpus Christi puts whoever asked before what was asked.
    r"^[^\w$\"“(]+", r"^and ", r"^motion (?=[a-z])", r"^\((?:for )?(?:final )?(?:adoption|introduction|passage)[^()]{0,30}\)\s*[-:]?\s*", r"^to (?=[a-z]+ )",
    r"^(?:report|ordinance|resolution|motion|communication|letter)(?: \(emergency\))?,? (?:dated [\d/]+,? )?(?:submitted by|from) .{5,110}?(?:,? (?:regarding|relative to|concerning|recommending),? |, on [\d/]+, )",
    r"^(?:item|agenda item|file|case|bill|ordinance|resolution|report|zoning case|master case|res|ord|cb|ro|rs|r|o)\s*(?:no\.?|number|#)?\s*:?\s*[A-Z]{0,4}[-. ]?\d[\w./-]*\s*[-–—:,.]?\s+(?=\S)",
    r"^(?:proposed |substitute |amended |revised |charter |emergency |joint |administrative |bos |consent )*(?:resolution|ordinance|motion|order|report|communication|recommendation|bill|item|action|petition|substitute|co|"
    r"public hearing|hearing|discussion|agreement)\s*[-–—:]\s*",
    r"^\(?(?:for introduction|first reading|second reading|final reading|public hearing|introduction|consent|1st reading|2nd reading|district\(?s?\)? ?[\d, &]+|ward ?\d+)\)?\s*[-–—:]?\s+",
    r"^(?:hold|conduct|open) (?:a |the )?public hearing (?:and|to) ",
    r"^(?:to )?(?:discuss(?:ion)?|consider(?:ation)?|deliberat\w+)(?: of| on| and| to|,)*(?: and| possible| possibly| take| taking| appropriate| any| necessary|/or| act| action|,)*(?: on| to| regarding| concerning| of| relating to| a| an| the)* ",
    r"^(?:take |taking |possible |action |on |to )*(?:request(?:ing)?|recommend(?:ation|ing)?)(?: for| to| that| of| from| the| board| council| commission| city)* (?=approv|adopt|authori|accept|award)",
    rf"^(?:an? |the )?(?:(?:proposed|substitute|charter|emergency|general|special|joint|bond|supplemental|administrative|non-?emergency|city|county|council) )*(?:ordinance|resolution|order|motion|act|by-?law)"
    rf"(?: number| no\.?)?(?: [A-Z]{{0,4}}-?\d[\w-]*)?(?: (?:of|by) (?:the )?[^,;:]{{3,90}}?(?:, [A-Z][\w .]+?)?)??,? (?:to |(?={ING}|to|relating|related|regarding|concerning|for|in |on |pertaining|entitled|titled))",
    r"^(?:whereas,? .{0,400}?)?(?:now,? ?therefore,? ?)?(?:let it )?be it (?:further |hereby )?(?:resolved|ordained|enacted)(?: by [^,;]{3,120})?,? (?:that )?",
    r"^(?:a )?bill for an ordinance (?=[a-z])",
    r"^that (?:the )?(?:council|city council|board|commission)(?: of the [\w ]{3,40}?)? (?:hereby )?(?=[a-z]+s )",
    r"^by the (?:board|council|commission)\b[^,;:]{0,40}? to (?=[a-z]+ )", rf"^of (?:the )?(?:board|city|county|town|council|mayor|commission)\b[^;:]{{3,110}}?,? (?:to (?=[a-z]+ )|(?={ING}\b))",
    r"^(?:adoption|approval|passage|introduction|enactment|first reading|second reading|final reading|reading) (?:of|and [\w ]+ of) (?:an? |the )?(?:(?:proposed|attached) )?(?:ordinance|resolution|order|motion)\s*(?:no\.? ?[\w-]+)?,? (?:to )?",
    r"^(?:approve|adopt|pass|introduce|approval of|adoption of|move to|motion to)(?: and (?:adopt|approve))? (?:an? |the )?(?:ordinance|resolution|order|motion)\s*(?:no\.? ?[\w-]+)?,? (?:to )?(?=[a-z])",
    r"^(?:approval|adoption|acceptance|authorization|award|ratification|confirmation) (?:of|to|for) (?:the |an? )?",
)]
AUTHORIZE = re.compile(r"^(?:to )?(?:(?:approv(?:e|es|al|ing)|authori[sz](?:e|es|ing|ation)|direct(?:s|ing)?|empower(?:s|ing)?|retroactively|ratif(?:y|ying))(?:,? and |, |/| )*)+(?:for |of )?(?:the |its |an? )?[^;:$]{4,130}?,? to "
                       r"(?:(?:(?:negotiate|execute|sign|submit|issue|finalize|deliver|enter)(?: into)?(?:,? and/or |,? and |,? or |, |/| )?)+(?:into |on behalf of the (?:city|county|town) )*(?:any and all |all |any |an? |the )?"
                       r"|(?=(?:renew|modify|extend|amend|accept|apply|purchase|pay|sell|buy|acquire|convey|expend|reimburse|establish|increase|provide|hire|lease|award|contract|make|transfer|donate|settle|dispose)\b))", re.I)
NOUNS = tuple((re.compile(rf"^(?:the )?{noun} of (?:the (?=\w+ of ))?(?=\S)", re.I), verb) for noun, verb in (          # "The acquisition of a parcel" is "Acquire a parcel".
    ("issuance and sale", "issue and sell"), ("acceptance and funding", "accept and fund"), ("acquisition", "acquire"), ("issuance", "issue"), ("purchase(?! of service)", "buy"), ("sale", "sell")))
CODE = re.compile(rf"^amend(?:ing)? [^;]{{5,260}}?,? by (?=(?:{ING}|deleting|inserting|replacing|modifying|removing)\b)", re.I)
LABEL = re.compile(r"^(?:sponsors?|vendor|other part\(?(?:y|ies)\)?|grantee|grantor|dept|department|agency|applicant|owner|location|staff|presenters?|contact|council district|committee substitute|substitute|district|ward|request|petitioner|file|case|type of service|action|appointee|consent section|"
                   r"introduction (?:and|&) referral|proposed (?:appointment|resolution|ordinance|contract|agreement|grant|interagency)[\w ()/-]*|commission district)\b[^:]{0,40}(?::|$)", re.I)
SUBJECT = re.compile(r"^(?:report title|purpose|subject|title|description|proposed action|request|reason|good\(?s?\)? (?:or|and) service\(?s?\)?)\s*:\s*(?=\S.{8})", re.I)
RULES = re.compile(r"^(?:(?:amend|add)(?:ing)? (?:the )?(?:title|chapter|article|section|division|part)s? [^;]{1,140}?|that [^;]{1,200}? be amended),? (?:regarding|concerning|relating to|relative to|pertaining to|with respect to) (?:the )?(?=\S.{8})", re.I)
SPELLED = re.compile(r"\b(not[- ]to[- ]exceed|in the amount of|amount of|sum of) [A-Za-z][A-Za-z ,-]{5,140}?\((\$[\d,.]+)\)(?: dollars)?", re.I)      # "not to exceed FIFTY THOUSAND DOLLARS ($50,000.00)"
AMOUNT = re.compile(rf"\b(?:(?:{COUNTING}|dollars|cents|zero)\b[ ,-]*){{3,}}\((\$[\d,.]+)\)", re.I)       # "by SEVENTY-FIVE THOUSAND, TWO HUNDRED DOLLARS AND FIFTY CENTS ($75,200.50)"
BEHALF = re.compile(r",? on behalf of the (?:City|County|Town|Village) of [A-Z][\w.]*(?: [A-Z]\w+)*,? ")
STATE = re.compile(r"(?<=[a-z]), (?:Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|"
                   r"Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|"
                   r"Washington|West Virginia|Wisconsin|Wyoming)\b,?(?= [a-z])")
DATES = re.compile(r"^(?:the )?(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, \d{4},? (?:through|to|until|-) (?:[A-Z][a-z]+ \d{1,2}, )?\d{4},? (?=[A-Z])")
ABOUT = re.compile(r"^(?:representing|relating|related|pertaining|regarding|concerning|in regards? to|with regards? to|with respect to)(?: to)? (?:the )?", re.I)
TAIL = [re.compile(p, re.I | re.S) for p in (
    r"[\s,:]+(?:(?:to the following [\w ]{3,40} )?as follows|as (?:presented|shown|contained|provided|outlined) in (?:the |a )?(?:draft|attach|exhibit|staff|memo)).*$",
    r"\s*[;,.]\s*(?:and )?(?:to )?ratif\w+ (?:and confirm\w+ )?(?:all |any |certain )*prior acts.*$",
    r"\s*[;,.]?\s*(?:and )?(?:declaring|providing for|provide for|repealing|establishing|containing|prescribing|fixing) (?:an? |the |all )*(?:emergency|severability|conflict\w*|effective date|codification|"
    r"savings|publication|penalt\w+|ordinances in conflict|scrivener|immediate|repeal\w*|applicability|inclusion|open meetings?|notice).*$",
    r"\s*[;,.]\s*(?:and )?(?:to )?(?:find(?:ing)?|determin\w+) (?:that |this |the )*(?:action|project|item|activity)?.{0,40}(?:exempt|CEQA|categorical).*$",
    r"\s*[;,.(]\s*(?:CEQA|related CEQA|categorically exempt|exempt from|not a project).*$",
    r"\s*[,;(]?\s*(?:pursuant to|in accordance with|as provided (?:in|by)|as required by|under the provisions of|in substantially the form|in a form|subject to (?:the )?(?:approval|review|terms)|as set forth|as more (?:fully|particularly)|"
    r"as described in|as recommended by|and all matters|and related matters|and for other purposes|and other related|and to take|and take|or take other|and any other|with a finding|be it (?:ordained|resolved)|whereas|now,? therefore).*$",
    r"\s*\((?:[^()]*(?:recommend|vote|reading|sponsor|continued|laid over|public hearing|companion|district|ward|introduc|committee|council|department|staff|attorney|manager|finance|all|for possible action|consent|"
    r"\d+/\d+|file|see|attach|refer|approved|quasi)[^()]*)\)",
    r"\s*[-–—(,]?\s*(?:\b(?:at|on|for|upon) )?(?:the )?(?:first|second|third|1st|2nd|3rd|final) (?:and final )?reading\b.*$",
    r"\s*[;.:]?\s*(?:sponsors?|requested by|submitted by|introduced by|presented by|staff contact|fiscal impact|summary|background|funding source|strategic plan|recommendation|sponsored by)\s*:.*$",
)]
SMALLER = [(re.compile(p, re.I), r) for p, r in (
    (r"\b(?:generally )?located (?=(?:at|on|in|along|near|between|within|north|south|east|west)\b)", ""), (r"\(?\bAPNs?:? ?\d[\d-]*T?\b(?:, ?\d[\d-]*T?\b)*\)?", ""),
    (r"\bfor a new total (?:amount )?(?:not[- ]to[- ]exceed|of) (?=\$)", "to a new total of up to "), (r"\b(?:in|for) (?:a|an) (?:gross )?(?:total )?(?:not[- ]to[- ]exceed )?amount (?:of )?(?:not[- ]to[- ]exceed )?(?:of )?(?=\$)", "for up to "),
    (r",? ?(?:in )?(?:an? |the )?(?:gross |total |annual |aggregate |maximum )*(?:amount )?(?:not[- ]to[- ]exceed|not exceeding)(?: (?:an? |the )?(?:total )?(?:amount )?(?:of )?)?(?=\$)", " for up to "),
    (r"\bin the (?:total |estimated )*amount of (?=\$)", "for "), (r"(\$[\d,]+)\.00\b", r"\1"), (rf"\b(?:(?:{COUNTING})[ -]+)+dollars \((\$[\d,.]+)\)", r"\1"), (r"\b(\w+) \(\d+\)", r"\1"),
    (r",? (?:as )?(?:the )?(?:lowest|low)(?: and best)?,? ?(?:responsive|responsible)[\w ,&]*bidder,?", ""), (r"\bfiscal years?\b|\bFY ?(?=\d)", "budget year "),
    (r"budget year +(?:FY )?", "budget year "), (r"\ba request (?:for|to)\b", ""), (r"\bthe provisions of\b", ""), (r"\b(?:hereby|thereof|therefor|herein)\b", ""), (r"\s{2,}", " "),
    (r"\ball (?:of )?(?:the city's|its|the county's) rights?,? title,? and interests?,?(?: if any,?)? (?:in and to|in|to) (?=\w)", "the city's rights to "), (r"\$ (?=\$)", ""), (r"\bcosts?,? for up to ", "cost of up to "), (r"\bfor for\b", "for"), (r"(?:up to,? (?:but )?|of )?for up to (?:for up to )?(?=\$)", "for up to "), (r"\s+([,.;:])", r"\1"))]
STATE_TAIL = re.compile(r"^(?:the )?(?:city|town|village|county) of [A-Z][\w .]+?(?:, [A-Z][a-z]+)?,? (?=[a-z])")
HERE = Path(__file__).resolve().parent


@lru_cache(maxsize=1)
def words() -> frozenset[str]:
    """Words councils usually print in small letters. Learned from the titles of 230 councils, so no name is in it on purpose."""
    return frozenset(line for line in (HERE / "plain_words.txt").read_text(encoding="utf-8").split("\n") if line)


@lru_cache(maxsize=1)
def placed() -> frozenset[str]:
    """Those, and more ordinary words that stand in titles with a capital: Affirmative, Overlay, Zoning. Each one is printed by four councils or more, or is an English word that some council also
    writes in small letters. Bond, Hill and the months are last or first names too, and a first name before one of those is still a person: unknown() looks for that."""
    return words() | frozenset(line for line in (HERE / "plain_capitals.txt").read_text(encoding="utf-8").split("\n") if line)


def title(printed: str) -> str:
    """The subject of an item. Blank when nothing is left to say."""
    text = privacy._plain(UNSEEN.sub("", printed[:LONGEST]).replace("“", '"').replace("”", '"')).replace("–", "-").replace("—", "-")
    lines = [p.strip() for p in re.split(r"\s*[\r\n]+\s*", text.strip()) if len(re.findall(r"[A-Za-z]{2,}", p)) >= 2]
    listed = [p for p in lines if re.match(r"\d{1,2}[.)] ", p)]
    if len(lines) > 1 and re.search(r"\bfor:$", lines[0]) and lines[1] in listed:      # "Receive Sealed Bids for:" says nothing without the first of them.
        lines = [f"{lines[0][:-1]} {re.sub(r'^[0-9]+[.)] ', '', lines[1]).rstrip('.')}" + (f", and {len(listed) - 1} more" if len(listed) > 1 else "")]
    if len(lines) > 1 and re.search(r"\b(?:on|for|of|to|the|and|with|in|by|from)$", lines[0]):
        lines = [f"{lines[0]} {lines[1]}", *lines[2:]]
    whole = []
    for n, line in enumerate(lines):
        if SUBJECT.match(line):         # Newark breaks the sentence after "Purpose:" over several lines. The next label ends it.
            rest = []
            for more in lines[n + 1:n + 4]:
                if re.match(r"[A-Z][\w /&().'-]{1,60}:", more) or re.search(r"[.;]$", (rest or [line])[-1]):
                    break
                rest.append(more)
            whole.append(SUBJECT.sub("", " ".join([line, *rest])))
    named = [p for p in whole if subject(p)]
    kept = named or [p for p in lines if not LABEL.match(p)] or lines
    text = re.sub(r"\s+", " ", kept[0] + (" " + kept[1] if len(kept) > 1 and not named and not re.search(r"[.;:]$", kept[0]) and kept[1][:1].islower() else "") if kept else text).strip()
    text = _calm(BEHALF.sub(" ", AMOUNT.sub(r"\1", SPELLED.sub(r"\1 \2", SUBJECT.sub("", text)))))
    for _ in range(3):
        before = text
        for cut in LEAD:
            left = cut.sub("", text, count=1)
            text = left if len(left) > 12 else text
        left = STATE_TAIL.sub("", CODE.sub("", AUTHORIZE.sub("", text, count=1), count=1), count=1)
        text = left if len(left) > 12 else text
        text = RULES.sub("change the rules on ", text)
        if text == before:
            break
    for cut in TAIL:
        left = cut.sub("", text)
        text = left if len(re.findall(r"[A-Za-z]{3,}", left)) >= 2 else text
    for find, put in SMALLER:
        text = find.sub(put, text)
    text = STATE.sub("", text)
    text = re.sub(r"^(?:on|for) (?=[A-Za-z])", "", DATES.sub("", ABOUT.sub("", text)), flags=re.I)
    text = re.sub(rf"^({ING})\b", lambda m: VERBS[m[1].lower()], text, flags=re.I)
    for noun, verb in NOUNS:
        text = noun.sub(verb + " ", text)
    text = re.sub(rf"^(\w+)(,? and|,) ({ING})\b", lambda m: f"{m[1]}{m[2]} {VERBS[m[3].lower()]}", text, flags=re.I)
    text = _short(re.sub(r"[\s(]+$", "", text.strip(" ,;:.-\"'")))
    return text[:1].upper() + text[1:]


def _calm(text):
    """PRINTED IN BLOCK LETTERS becomes an ordinary sentence. Printed Like This stays, because a company's name can't be told from the rest."""
    letters = re.findall(r"[A-Za-z]", text)
    if not letters or sum(c.isupper() for c in letters) <= .6 * len(letters):
        return text
    known, small = words(), {"the", "and", "for", "from", "with", "into", "its", "not", "are", "any", "all", "has", "per"}

    def one(m):
        word = m[0].lower()
        return word if word in known or word in small or word in ("of", "to", "in", "by", "on", "at", "an", "a", "or", "as", "be", "is", "it") else m[0] if len(word) < 4 else word.capitalize()

    return re.sub(r"[A-Za-z]+(?:'[A-Za-z]+)?", one, text)


NOT_A_SUBJECT = frozenset("january february march april june july august september october november december through between representing regarding concerning relating pertaining approval request resolution ordinance number "
                          "city town county council board right title interest authorization extend contract execute enter renew increase procurement officer chief amend amount accept grant agreement proposed payment refer committee interagency intergovernmental following funds fiscal year years effective dated period beginning ending from with that this said certain various and for the term".split())


def subject(text: str) -> bool:
    """Does this still say what it is about? "Representing the October 1, 2026, through September 30, 2029" doesn't."""
    return len({w for w in re.findall(r"[a-z]{4,}", text.lower()) if w not in NOT_A_SUBJECT}) >= 2


def _short(text):
    """Stops at the end of a thought. A cut in the middle of one can turn its meaning around, and one before the subject leaves nothing."""
    if len(text) <= MOST:
        return text
    room = text[:MOST + 1]
    for mark in (r"; |(?<=[a-z]{4})\. ", r", (?=and |to |for |in |with |which |by |from |at )", r", ", r" (?=for |to |with |from |between |within |located |through |regarding )"):
        ends = [m.start() for m in re.finditer(mark, room) if m.start() >= 45 and subject(room[:m.start()])]
        if ends:
            return _closed(room[:ends[-1]])
    return _closed(room.rsplit(" ", 1)[0])


def brief(text: str, most: int = 14) -> str:
    """The first words of a title, up to where a thought ends."""
    words = text.split()
    if len(words) <= most:
        return text
    ends = [n for n in range(5, most + 1) if re.fullmatch(r"(?:in|for|to|of|with|on|at|from|by|who|that|which|and|through|between|within|under|located|including)", words[n], re.I) or words[n - 1].endswith((",", ";"))]
    return _closed(" ".join(words[:ends[-1] if ends else most]))


def _closed(text):
    text = re.sub(r"\s*\([^)]*$", "", text.rstrip(" ("))
    return re.sub(r"(?:[ ,;]+(?:and|or|the|a|an|up|of|to|for|in|with|by|on|at|from|between|as|that|its|no\.?|related|relating|regarding|concerning|located))+$", "", text, flags=re.I).rstrip(" ,;:-")
