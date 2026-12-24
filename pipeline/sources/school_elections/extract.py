"""OSPI ballot requests and all linked official election returns."""

import collections
import concurrent.futures
import datetime
import gzip
import hashlib
import json
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parents[1]), str(HERE)]
import contract  # noqa: E402
from sources.school_finance.agency_files import Workbook  # noqa: E402
import votes  # noqa: E402

INDEX = "https://ospi.k12.wa.us/policy-funding/school-apportionment/levy-data-tools-and-election-results-data"
HISTORY = "https://ospi.k12.wa.us/safs-data-files"
ROOT = "https://ospi.k12.wa.us/sites/default/files/"
BOOKS = {
    "history": "2023-08/2010to2022levyelectionforposting.xlsx",
    "august": "2026-08/finalaugust2026electionresults.xlsx",
    "november": "2026-11/november2026finalelectionresults.xlsx",
    "feb18": "2023-08/februaryunofficial2018.xlsx",
    "feb26": "2026-02/electiontotalsallfeb2026.xlsx",
    "apr26": "2026-05/electiontotalsallapril2026.xlsx",
}
RULES = [
    "https://app.leg.wa.gov/RCW/default.aspx?cite=84.52.056",
    "https://app.leg.wa.gov/RCW/default.aspx?cite=84.52.053",
    "https://leg.wa.gov/state-laws-and-rules/washington-state-constitution/?section=dbfbe753-d62b-45a4-b6a5-92322f340d19",
]
TURNOUT = [
    "https://kingcounty.gov/en/dept/elections/results/2019/february-special",
    "https://aqua.kingcounty.gov/elections/2019/feb-special/results.pdf",
]
DATES = {
    "2011-08-17": "2011-08-16",
    "2012-04-14": "2012-04-17",
    "2012-08-01": "2012-08-07",
    "2013-11-02": "2013-11-05",
    "2014-02-12": "2014-02-11",
    "2019-04-02": "2019-04-23",
}
DUPLICATES = {
    ("39201", "2014-02-11", "BO", 8500000): "39203",
    ("03050", "2019-04-23", "CP", 411190): "24122",
    ("38265", "2013-02-12", "M&O", 270000): "38264",
}
# The county ballot title identifies the district. Retain the workbook keys for audit.
REVIEW = {
    ("11051", "2016-11-08", "BO", 157000000): (
        "27402",
        "2016-11-08",
        "Pierce lists Franklin Pierce, same amount and date.",
    ),
    ("36140", "2017-02-14", "BO", 4500000): (
        "36400",
        "2017-02-14",
        "Walla Walla County lists Columbia No. 400, same date and share.",
    ),
    ("32363", "2015-02-10", "BO", 56500000): (
        "39208",
        "2015-04-28",
        "Yakima lists West Valley No. 208 in April, same amount and share.",
    ),
}
TYPES = {
    "BO": "Bond",
    "ENRICH": "Enrichment levy",
    "M&O": "Maintenance and operations levy",
    "TVF": "School vehicle levy",
    "CP": "Capital levy",
}
MEASURES = {
    "school_ballot_request": (
        "Amount requested",
        "usd",
        "proposed_budget",
        "Bond principal once or the sum over all listed collection years of one levy. Repeat votes are separate. No interest or tax actually billed.",
    ),
    "school_ballot_yes": (
        "Yes vote",
        "percent",
        "context",
        "Share of yes and no votes in matched returns. Otherwise the share reported by OSPI.",
    ),
    "school_ballot_threshold": (
        "Yes vote needed",
        "percent",
        "context",
        "A levy needs more than 50%. Excess-tax bonds need at least 60% and must meet a turnout requirement.",
    ),
    "school_ballot_ospi_yes": (
        "Yes vote in OSPI file",
        "percent",
        "context",
        "OSPI election history or results workbook, before any correction. See the ballot record for conflicting rows.",
    ),
    "school_ballot_passed": (
        "Result under voting rules",
        "percent",
        "context",
        "100 means passed and 0 means failed. Bond passes are provisional where validation turnout is unknown. Missing outcomes are unresolved.",
    ),
    "school_ballot_ospi_passed": (
        "Passed in OSPI file",
        "percent",
        "context",
        "Original OSPI flag, 100 for passed and 0 for failed, including known discrepancies.",
    ),
}


def download(url):
    request = urllib.request.Request(
        url, headers={"User-Agent": "civic-data-client/1.0"}
    )
    with urllib.request.urlopen(request, timeout=40) as response:
        return response.read()


def read_book(book, name):
    if name == "history":
        expected = ["2010-2026 Election"]
    elif name == "feb18":
        expected = ["Summary", "M&O", "Bonds", "Capital", "Transp."]
    else:
        expected = ["Elections", "Comments", "Summary"]
    if book.sheets != expected:
        raise ValueError((name, book.sheets))
    if name == "feb18":
        return []
    header, *rows = book.rows(expected[0])
    result = []
    for idx, row in enumerate(rows, 2):
        r = dict(zip(header, row))
        if not r.get("CCDDD"):
            if r.get("District") and r.get("Election Date"):
                raise ValueError((name, idx))
            continue
        date = (
            datetime.date(1899, 12, 30)
            + datetime.timedelta(days=int(r["Election Date"]))
        ).isoformat()
        code = f"{int(r['CCDDD']):05d}"
        pct = r["Percent"]
        bp = round(pct * (100 if pct > 1 else 10000))
        passed = r["Pass/Fail"].strip()
        amounts = [int(r.get(k) or 0) for k in ("Pass", "Fail")]
        if (
            passed not in ("P", "F")
            or not 0 <= bp <= 10000
            or sum(bool(x) for x in amounts) != 1
        ):
            raise ValueError((name, idx))
        result.append(
            dict(
                code=code,
                date=date,
                type=r["Election Type"].strip(),
                detail=str(r.get("Additional") or "").strip(),
                collection=int(r["Year"]),
                amount=sum(amounts),
                bp=bp,
                flag=passed,
                row=idx,
                book=name,
            )
        )
    return result


def ballots(rows, returns):
    grouped = collections.defaultdict(list)
    for r in rows:
        key = (
            r["code"],
            r["date"],
            r["type"],
            r["detail"],
            r["bp"] if r["type"] == "BO" else "",
        )
        grouped[key].append(r)
    used = set()
    for (code, original, kind, detail, bp), parts in sorted(grouped.items()):
        date = DATES.get(original, original)
        key = f"{code} {date.replace('-', '')} {kind} {detail} {bp}"
        match = returns.get(key)
        if match:
            used.add(key)
        flags = {r["flag"] for r in parts}
        if len(flags) != 1:
            raise ValueError(key)
        flag = flags.pop()
        bond = kind == "BO"
        amounts = {(r["collection"], r["amount"]) for r in parts}
        if bond:
            if len({a for _, a in amounts}) != 1:
                raise ValueError(key)
            amount = parts[0]["amount"]
        else:
            amount = sum(a for _, a in amounts)
        shares = sorted({r["bp"] for r in parts})
        pct = shares[0] / 100 if len(shares) == 1 else None
        if match:
            y, n = match["yes"], match["no"]
            support = round(100 * y / (y + n), 6)
            meets = 5 * y >= 3 * (y + n) if bond else y > n
        else:
            support = pct
            outcomes = {x >= 6000 if bond else x > 5000 for x in shares}
            if len(outcomes) != 1:
                raise ValueError(key)
            meets = outcomes.pop()
        passed = meets
        reason = ""
        validation = None
        if code == "17403" and date == "2019-02-12" and bond:
            validation = dict(ballots=17190, minimum=18578, urls=TURNOUT)
            passed = meets and validation["ballots"] >= validation["minimum"]
            reason = "King County counted 17,190 ballots. The minimum was 18,578."
        if code == "27003" and date in ("2025-02-11", "2025-04-22") and bond:
            passed = False if flag == "F" else None
            reason = "Above 60%. Turnout validation unconfirmed. OSPI reports an April failure after the same request in February. Exclude February from settled results."
        if passed is not None and passed != (flag == "P") and not reason:
            if not match:
                raise ValueError("Need county evidence for " + key)
            reason = f"Returns show {y:,} yes and {n:,} no. " + (
                "Bonds need at least 60%."
                if bond
                else "A levy requires more yes votes than no votes."
            )
        if len(shares) > 1:
            reason += " OSPI lists different shares across collection years."
        if not bond and len(amounts) != len(parts):
            reason += " Identical collection year and amount repeated. Counted once."
        if not bond and len({i for i, a in amounts}) != len(amounts):
            reason += " OSPI repeats a collection year with different amounts. Both are in the request."
        filed = code
        identity = code, date, kind, amount
        duplicate = DUPLICATES.get(identity)
        if duplicate:
            reason = f"Apparent duplicate of district {duplicate}. Only that district has matching returns. Exclude this row."
            passed = meets = support = None
        if identity in REVIEW:
            if not match:
                raise ValueError(key)
            code, date, explanation = REVIEW[identity]
            reason += (
                f" Reviewed attribution from OSPI {filed} on {original}. {explanation}"
            )
        if bond and passed and flag == "F":
            reason += " Share cleared. Validation turnout has not been independently verified."
        label = f"{date} {TYPES[kind]}"
        if detail:
            label += " (" + detail + ")"
        if bond:
            label += f" ${amount:,}"
        status = "final"
        if duplicate:
            status = "excluded"
        elif passed is None:
            status = "unresolved"
        elif not match or (bond and meets and not validation):
            status = "provisional"
        yield dict(
            code=code,
            ospi_code=filed,
            duplicate_of=duplicate,
            date=date,
            ospi_date=original,
            type=kind,
            detail=detail,
            category=label,
            result_status=status,
            validation=validation,
            amount=amount,
            threshold=60 if bond else 50,
            yes_percent=support,
            ospi_percent=pct,
            ospi_flag=flag,
            clears_share=meets,
            passed=passed,
            reason=reason.strip(),
            returns=match,
            book=parts[0]["book"],
            rows=[[r["row"], r["collection"], r["amount"], r["bp"]] for r in parts],
        )
    if set(returns) != used:
        raise ValueError(sorted(set(returns) - used)[:5])


def main():
    returns = votes.load()
    urls = [ROOT + p for p in BOOKS.values()] + [INDEX, HISTORY] + TURNOUT
    for item in returns.values():
        urls.extend(p[0] for p in item["parts"])
    urls = sorted(set(urls))
    with concurrent.futures.ThreadPoolExecutor(10) as pool:
        data = dict(zip(urls, pool.map(download, urls)))
    votes.verify(returns, data)
    if (
        b"18,578" not in data[TURNOUT[0]]
        or hashlib.sha256(data[TURNOUT[1]]).hexdigest()
        != "c4e51fc9c763b6005befa499f5d2948570d892538b24eaa122740c4e7e336e27"
    ):
        raise ValueError("Review the Renton validation minimum and ballots cast")
    books = {k: Workbook(data[ROOT + u]) for k, u in BOOKS.items()}
    parsed = {k: read_book(b, k) for k, b in books.items()}
    if [len(parsed[k]) for k in BOOKS] != [8466, 14, 79, 0, 617, 28]:
        raise ValueError({k: len(v) for k, v in parsed.items()})
    for name, dt in [("feb26", "2026-02-10"), ("apr26", "2026-04-28")]:

        def signature(values):
            return sorted(
                (
                    r["code"],
                    r["type"],
                    r["amount"],
                    None if r["type"] == "BO" else r["collection"],
                )
                for r in values
            )

        if signature(parsed[name]) != signature(
            [r for r in parsed["history"] if r["date"] == dt]
        ):
            raise ValueError(f"{dt} overlap differs")
    records = list(
        ballots(parsed["history"] + parsed["august"] + parsed["november"], returns)
    )
    if len(records) != 3016 or {r["date"][:4] for r in records} != {
        str(y) for y in range(2010, 2027)
    }:
        raise ValueError("Contest coverage changed")
    govs = {
        r["id"]: r
        for r in json.loads(
            (HERE.parent / "school_finance" / "governments.json").read_text()
        )
    }
    figures, notes, disputes = [], [], []
    for r in records:
        gov = "school:" + r["code"]
        r["district"] = govs[gov]["name"]
        if r["duplicate_of"]:
            (other,) = [
                s
                for s in records
                if s["code"] == r["duplicate_of"]
                and s["date"] == r["date"]
                and s["type"] == r["type"]
                and s["amount"] == r["amount"]
                and s["ospi_percent"] == r["ospi_percent"]
                and s["returns"]
            ]
            r["duplicate_evidence"] = other["returns"]["parts"]
        dispute = not r["duplicate_of"] and (
            r["passed"] != (r["ospi_flag"] == "P")
            or r["clears_share"] != (r["ospi_flag"] == "P")
        )
        values = dict(
            request=r["amount"],
            yes=r["yes_percent"],
            threshold=r["threshold"],
            ospi_yes=r["ospi_percent"],
            ospi_passed=100 * int(r["ospi_flag"] == "P"),
            passed=None if r["passed"] is None else 100 * int(r["passed"]),
        )
        for suffix, value in values.items():
            if value is None:
                continue
            item = dict(
                government_id=gov,
                measure_id="school_ballot_" + suffix,
                category=r["category"],
                period=r["date"][:4],
            )
            status = r["result_status"] if suffix == "passed" else "final"
            figures.append(
                dict(
                    item,
                    period_type="calendar_year",
                    status=status,
                    data_through="",
                    value=value,
                )
            )
            if r["reason"] and suffix in ("ospi_passed", "request"):
                error = r["duplicate_of"] or (
                    suffix == "ospi_passed"
                    and dispute
                    and r["result_status"] == "final"
                )
                notes.append(
                    dict(
                        item,
                        kind="likely_error" if error else "context",
                        note=r["reason"],
                    )
                )
        if dispute:
            disputes.append(r)
    source = dict(
        id="school_elections",
        title="School levies and bonds on the ballot",
        publisher="Washington OSPI and Secretary of State, county election returns",
        url=INDEX,
        retrieved_at=datetime.date.today().isoformat(),
        data_through="2026-11-03",
        covers="District requests in the OSPI history from February 2010 through April 2026, then August and November results. Each repeat attempt counts separately.",
        leaves_out="Not a complete canvass. OSPI percentages are used when no vote match is available. Bond validation turnout was not independently verified statewide. Missing districts and ballots are not zeros. Requested amounts are neither collections nor spending.",
        update_cadence="After each election. Reconcile new district contests and the history overlap.",
        history=HISTORY,
        types=TYPES,
        rules=RULES,
        turnout=TURNOUT,
        law="Voters approved HJR 4204 on November 6, 2007. School levies changed from the 60% rule to a simple majority without a turnout minimum. Throughout this series, excess-tax bonds require at least 60% and turnout of at least 40% of the last general state election.",
        dates=DATES,
        calendar="https://www.sos.wa.gov/elections/data-research/election-data-and-maps/election-results-and-voters-pamphlets",
        files={
            k: dict(
                url=ROOT + u,
                sha256=hashlib.sha256(data[ROOT + u]).hexdigest(),
                sheets=books[k].sheets,
                rows=len(parsed[k]),
            )
            for k, u in BOOKS.items()
        },
    )
    measures = [
        dict(id=k, label=label, unit=u, basis=b, definition=d, source_id=source["id"])
        for k, (label, u, b, d) in MEASURES.items()
    ]
    districts = sorted({"school:" + r["code"] for r in records})
    contract.write_source(
        source, measures, figures, [govs[k] for k in districts], notes
    )
    (HERE / "elections.json.gz").write_bytes(
        gzip.compress(json.dumps(records, separators=(",", ":")).encode(), mtime=0)
    )
    (HERE / "disagreements.json").write_text(json.dumps(disputes, indent=2) + "\n")
    audit = [
        r
        for r in records
        if r["duplicate_of"]
        or r["code"] != r["ospi_code"]
        or r["date"] != r["ospi_date"]
        or (r["returns"] and round(r["yes_percent"], 2) != r["ospi_percent"])
    ]
    (HERE / "differences.json.gz").write_bytes(
        gzip.compress(json.dumps(audit, separators=(",", ":")).encode(), mtime=0)
    )
    saved = contract.read_source(HERE)
    errors = contract.problems([saved])
    if errors:
        raise ValueError(errors[:4])
    asks = {
        (f["government_id"], f["category"]): int(f["value"])
        for f in saved["figures"]
        if f["measure_id"] == "school_ballot_request"
    }
    summary = books["feb18"].rows("Summary")
    control = next(r for r in summary if r and str(r[0]).strip() == "Dollar Amount")
    for dt, flag, expected in [
        ("2018-02-13", "P", control[4]),
        ("2018-02-13", "F", control[6]),
        ("2026-02-10", "P", books["feb26"].rows("Summary")[14][1]),
    ]:
        value = sum(
            asks["school:" + r["code"], r["category"]]
            for r in records
            if r["date"] == dt
            and r["ospi_flag"] == flag
            and (dt.startswith("2026") or r["type"] == "BO")
        )
        print(dt, flag, value, expected)
        if value != expected:
            raise ValueError("OSPI dollar control failed")
    print(
        len(records),
        "contests,",
        len(districts),
        "districts,",
        len(returns),
        "vote matches,",
        len(figures),
        "figures",
    )
    for r in disputes:
        print(r["date"], r["district"], r["ospi_flag"], r["yes_percent"], r["passed"])


if __name__ == "__main__":
    main()
