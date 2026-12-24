"""Fiscal WA General Fund reports and OFM's separately published full-period tax estimates."""
import html
import io
import re
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlencode, urljoin
from urllib.request import Request
from xml.etree import ElementTree

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from state_operating_budget.fiscal import CLIENT, PUBLISHER, check, fetch, figure, measure, save
import extract_revenue as viewer

ID = "state_revenue"
BY_FUND = "https://fiscal.wa.gov/Revenue/RevenueByFund.aspx"
TABLE = "https://ofm.wa.gov/budget/state-budget-2027-29/proposed-biennial/summaries/table-12-new-law/"
GLOSSARY = "https://fiscal.wa.gov/HelpAndSupport/Glossary.aspx"
GUIDE = "https://ofm.wa.gov/wp-content/uploads/sites/default/files/public/budget/instructions/other/2025-27/2025-27AllotmentInstructions.pdf"
PERIODS = [f"{y}-{str(y + 2)[2:]}" for y in range(2003, 2026, 2)]
COUNTS = [146, 146, 147, 142, 147, 139, 140, 144, 146, 146, 137, 135]
GROUPS = {
    "Total Taxes": "Taxes",
    "Total Licenses, Permits, And Fees": "Licenses, permits and fees",
    "Total Federal Revenue": "Federal revenue",
    "Total State & Misc Revenue": "State and miscellaneous revenue",
    "Total Private/Local Revenue": "Private and local revenue",
    "Total Transfers": "Transfers",
    "Total Other Revenue & Finance": "Other revenue and financing",
    "Total Non Revenue Activities": "Non-revenue activities",
}
MAJOR = {"Retail Sales Tax", "Business and Occupation Tax", "Property Tax", "Insurance Premium Tax",
         "Compensating Tax", "Real Estate Excise Tax", "Public Utilities Tax"}


def export(url, period):
    # Each report needs its own form and cookies. Dropdown ordinals change between releases.
    opener = viewer.make_opener()

    def request(location, data=None):
        with opener.open(Request(location, data, {"User-Agent": CLIENT}), timeout=25) as response:
            return response.read()

    # Fiscal WA redirects the .aspx URL. A POST to the redirect loses the selected biennium.
    with opener.open(Request(url, headers={"User-Agent": CLIENT}), timeout=25) as response:
        url = response.geturl()
        form, fields = viewer.parse_report_form(response.read().decode())
    options = {o.text.split()[0]: o.value for o in viewer.biennium_select_options(fields)}
    check("reported biennia", sorted(options), PERIODS)
    form.update({viewer.BIENNIUM_FIELD: options[period], viewer.FUND_FIELD: viewer.resolve_general_fund_value(fields),
                 "__EVENTTARGET": viewer.BIENNIUM_FIELD, "__EVENTARGUMENT": ""})
    report = request(url, urlencode(form).encode()).decode()
    base = urljoin(url, viewer.report_export_base(report))
    xml = ElementTree.fromstring(request(base + "XML"))
    workbook = request(base + "EXCELOPENXML")
    with zipfile.ZipFile(io.BytesIO(workbook)) as archive:
        check("worksheets", [f for f in archive.namelist() if re.fullmatch(r"xl/worksheets/sheet\d+.xml", f)],
              ["xl/worksheets/sheet1.xml"])
    meta = viewer.parse_workbook_metadata(workbook)
    check("fund and period", (meta["fund"], meta["report_period_label"].split(" Biennium")[0]),
          ("General Fund (001)", period))
    if period == PERIODS[-1]:
        check("report date", meta["actual_data_through_label"], "Actual Data Through November 2026")
    if "(Dollars in Thousands)" not in str(viewer.parse_xlsx_rows(workbook, 10)):
        raise ValueError("Unexpected Fiscal WA units")
    return viewer.first_element(xml, "table1")


def amounts(node, first, second):
    return tuple(Decimal(node.attrib[key]) * 1000 for key in (first, second))


def revenue(period):
    table = export(BY_FUND, period)
    groups = viewer.elements_by_local_name(table, "table1_Group1")
    check(period, len(viewer.elements_by_local_name(table, "Detail")), COUNTS[PERIODS.index(period)])
    timing = dict(status="partial", through="2026-11") if period == PERIODS[-1] else {}
    totals = amounts(table, "textbox28", "textbox29")
    figures = []
    for i, suffix in enumerate(("estimate", "actual")):
        name = "general_fund_" + suffix
        figures.append(figure(name, period, totals[i], **timing))
        subtotal = 0
        for group in groups:
            label = GROUPS[group.attrib["textbox23"].strip()]
            value = amounts(group, "textbox24", "textbox25")[i]
            subtotal += value
            figures.append(figure(name, period, value, label, **timing))
            detail = viewer.elements_by_local_name(group, "Detail")
            check((period, label), sum(amounts(row, "Amount1", "Amount2")[i] for row in detail), value)
            if label == "Taxes":
                unnamed = sum(not row.attrib["textbox4"].strip() for row in detail)
                check((period, "unnamed tax lines"), unnamed, 32 if timing else 0)
                for row in detail:
                    tax = row.attrib["textbox4"].strip()
                    if tax:
                        figures.append(figure("general_fund_tax_" + suffix, period,
                                              amounts(row, "Amount1", "Amount2")[i], tax, **timing))
        check((period, suffix), subtotal, totals[i])
    return figures


def ofm_taxes():
    page = fetch(TABLE).decode()
    block = page.split("<h3>General Fund</h3>")[1].split("<tbody>")[0]
    check("periods", re.findall(r"<th>(\d{4}-\d\d [A-Za-z]+)</th>", page.split("<tbody>")[0]),
          ["2023-25 Actual", "2025-27 Estimated", "2027-29 Proposed"])
    rows = []
    for row in re.findall(r"<tr.*?>(.*?)</tr>", block, re.S):
        cells = [html.unescape(re.sub("<[^>]+>", "", c).strip()) for c in re.findall(r"<td.*?>(.*?)</td>", row, re.S)]
        if cells:
            label, *values = cells
            rows.append((label, [int(v.replace(",", "").replace("(", "-").replace(")", "")) if v else None for v in values]))
    check("Table 12 rows including total", len(rows), 133)
    label, totals = rows.pop()
    check("Table 12 General Fund", (label, totals), ("Total General Fund", [103786435000, 115256543000, 81302267000]))
    for i, total in enumerate(totals):
        check("Table 12 column", sum(v[i] for _, v in rows if v[i] is not None), total)
    figures = [figure("ofm_general_fund_tax_estimate", "2025-27", v[1], label, status="provisional")
               for label, v in rows if label in MAJOR and v[1] is not None]
    check("major taxes", len(figures), len(MAJOR))
    return figures


def main():
    with ThreadPoolExecutor(max_workers=6) as pool:
        full = pool.submit(ofm_taxes)
        statewide = pool.submit(export, viewer.REPORT_PAGE, "2025-27")
        figures = [row for batch in pool.map(revenue, PERIODS) for row in batch] + full.result()
    latest = {row["measure_id"]: row["value"] for row in figures if row["period"] == "2025-27" and not row["category"]}
    pair = (latest["general_fund_estimate"], latest["general_fund_actual"])
    check("statewide vs fund report", pair, amounts(statewide.result(), "textbox32", "textbox33"))
    check("November estimate and actual dollars", pair, (83328093214, Decimal("80485433946.72")))
    scope = "General Fund (001) includes federal and private money, transfers and other accounting entries. It differs from General Fund-State."
    measures = [
        measure(ID, "general_fund_estimate", "General Fund revenue plan by source",
                "Fiscal WA monthly allotments. The November report gives a partial comparison, without a separate estimate cutoff or single forecast date. " + scope, "forecast"),
        measure(ID, "general_fund_actual", "General Fund revenue recorded by source",
                "Reported amounts through November 2026 for 2025-27. " + scope, "filed_actual"),
        measure(ID, "general_fund_tax_estimate", "General Fund tax estimates by tax",
                "Fiscal WA's named detail within Taxes. Through 2023-25. Excludes other revenue.", "forecast"),
        measure(ID, "general_fund_tax_actual", "General Fund taxes recorded by tax",
                "Fiscal WA's named detail within Taxes. Through 2023-25. Includes tax adjustments and distributions where reported.", "filed_actual"),
        measure(ID, "ofm_general_fund_tax_estimate", "Selected General Fund taxes, full 2025-27 estimate",
                "OFM Table 12 in the December 2026 budget proposal. Seven taxes over all 24 months. Separate from Fiscal WA's partial allotments.", "forecast"),
    ]
    save(dict(id=ID, title="Washington General Fund revenue", publisher=PUBLISHER,
              url=BY_FUND, statewide_url=viewer.REPORT_PAGE, glossary_url=GLOSSARY, allotment_url=GUIDE,
              full_tax_estimate_url=TABLE, data_through="2026-11",
              covers="Fiscal WA General Fund (001) from 2003-05. Both 2025-27 columns are partial. OFM Table 12 supplies separate full-period estimates for selected taxes.",
              leaves_out="Only actuals have an explicit cutoff. Agencies revise monthly allotments. Fiscal WA identifies no single forecast date. The difference cannot establish a state budget shortfall. All 32 current tax detail labels are blank in Fiscal WA.",
              update_cadence="Monthly, with revisions. OFM tax estimates at budget release."), measures, figures)


if __name__ == "__main__":
    main()
