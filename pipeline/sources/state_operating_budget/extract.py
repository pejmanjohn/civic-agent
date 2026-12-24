"""Washington omnibus operating budgets by fund view, enactment and proposal."""
from collections import defaultdict

from fiscal import Budget, NOTES, PUBLISHER, check, figure, measure, parallel, save

ID = "state_operating_budget"
VIEWS = {"Total Budgeted": ("total", "all budgeted funds"),
         "Outlook Funds (NGF-O)": ("outlook", "Outlook funds")}
LABELS = {"DSHS": "Department of Social and Health Services",
          "Legislative Evaluation & Accountability Pgm Cmte": "Legislative Evaluation and Accountability Program Committee"}
TABLES = dict(f="Operating_Funding", v="Operating_VersionInfo", c="ComboFundBridge")
PERIODS = [f"{y}-{str(y + 2)[2:]}" for y in range(2013, 2026, 2)]


def main():
    history, current = parallel(
        lambda: Budget("operatingsummarygraphicprior", "BudOpSummaryBudgetVersionsPrior"),
        lambda: Budget("operatingsummarycomparisonbien", "BudOpSummaryComparisonBien"))
    dims = ["f.Biennium", "v.SessionType", "v.Verttl", "c.Title35"]
    where = {"v.Title35": ["Enacted"], "c.Title35": list(VIEWS)}
    totals, areas, agencies, proposal = parallel(
        lambda: history.rows(TABLES, dims, ["Amount"], where),
        lambda: history.rows(dict(**TABLES, a="Titles_FunctionalArea"), dims + ["a.Title35"], ["Amount"], where),
        lambda: history.rows(dict(**TABLES, a="Titles_Agency"), dims + ["a.Agency", "a.Title50"], ["Amount"], where),
        lambda: current.rows(TABLES, ["f.Biennium", "v.Verttl", "c.Fundname"], ["Amount"],
                             {"v.Title35": ["Governor Proposed"], "c.Fundname": list(VIEWS)}))
    check("total, area and agency counts", (len(totals), len(areas), len(agencies)), (40, 440, 3690))
    groups = defaultdict(list)
    for p, session, version, view, *detail, value in areas + agencies:
        groups[p, session, version, view, "area" if len(detail) == 1 else "agency"].append((detail[-1], value))
    figures, measures, dates = [], [], {}
    expected = {(p, s, view) for p in PERIODS for s in ("R1", "S1", "S2")
                if (p, s) != ("2025-27", "S2") for view in VIEWS}
    check("version coverage", {(p, s, view) for p, s, _, view, _ in totals}, expected)
    for view, (suffix, words) in VIEWS.items():
        scope = ("Includes federal and other budgeted accounts." if suffix == "total" else
                 "Near General Fund-Outlook (NGF-O), the state General Fund and related accounts in the budget outlook. Fund membership can change.")
        for stage, title, definition in [
            ("original", "original", "First enactment for each biennium, including May 20, 2025 for 2025-27."),
            ("revised", "revised", "Latest enacted version for each period, including April 1, 2026 for 2025-27.")]:
            name = f"operating_{suffix}_{stage}"
            for ending, group in [("", "by area"), ("_agency", "by agency")]:
                measures.append(measure(ID, name + ending, f"Operating budget {group}, {words} ({title})",
                                        f"{definition} {scope} Excludes the separate transportation and capital budgets."))
        measures.append(measure(ID, f"operating_{suffix}_proposed", f"Governor's proposed operating budget, {words}",
                                f"December 18, 2026 proposal for 2027-29. {scope} Before expected unspent amounts. Excludes the separate transportation and capital budgets.",
                                "proposed_budget"))

    for p, session, version, view, total in totals:
        for kind in ["area", "agency"]:
            data = groups[p, session, version, view, kind]
            check((p, session, view, kind), sum(v for _, v in data), total)
            check("unique labels", len(set(k for k, _ in data)), len(data))
            if session == "S1" and p != "2025-27":
                continue  # Earlier biennia have a second supplemental.
            stage = "original" if session == "R1" else "revised"
            name = f"operating_{VIEWS[view][0]}_{stage}"
            dates.setdefault(p, {})[stage] = version
            if kind == "area":
                figures.append(figure(name, p, total * 1000))
            else:
                name += "_agency"
            figures.extend(figure(name, p, v * 1000, LABELS.get(k, k)) for k, v in data)
    check("periods", sorted(dates), PERIODS)
    check("current enactments", dates["2025-27"], {"original": "Enacted - 5/20/2025", "revised": "Enacted - 4/1/2026"})
    for p, version, view, value in proposal:
        check("governor", (p, version), ("2027-29", "Governor Proposed - 12/18/2026"))
        figures.append(figure(f"operating_{VIEWS[view][0]}_proposed", p, value * 1000, status="proposed"))

    # Legislative Budget Notes, omnibus operating statewide table, and Fiscal WA governor proposal.
    check("statewide dollars", {r["measure_id"]: r["value"] for r in figures if not r["category"] and r["period"] >= "2025-27"},
          dict(operating_total_original=150411096000, operating_outlook_original=77857672000,
               operating_total_revised=157299314000, operating_outlook_revised=80203984000,
               operating_total_proposed=160046813000, operating_outlook_proposed=83022187000))
    # Transcribed from the 2026 Legislative Budget Notes, O-231, dollars in thousands.
    # Item 17 is marked "Custom" on O-233. It is not all recurring or all one-time.
    liability = "operating_dcyf_liability_premium"
    measures.append(measure(ID, liability, "Children, Youth, and Families liability insurance adjustment",
                            "2026 Legislative Budget Notes, page O-231, Program Support, item 17, Self-Insurance Liability Premium. "
                            "Already included in the department's revised 2025-27 budget."))
    check("item 17, Outlook funds plus other funds", 952_027 + 142_258, 1_094_285)
    figures.append(figure(liability, "2025-27", 1_094_285 * 1000))
    save(dict(id=ID, title="Washington operating budgets", publisher=PUBLISHER, url=history.url,
              liability_url=NOTES + "#page=243",
              proposal_url=current.url, checks_url=NOTES, enactments=dates, data_through="2026-12-18",
              covers="Original and latest enacted omnibus budgets since 2013-15, by area and agency. The governor's 2027-29 proposal is separate.",
              leaves_out="No actual spending. Fund views overlap. An agency and its functional area cover the same money. Use one view and version at a time.",
              update_cadence="At budget enactment and proposal releases"), measures, figures)


if __name__ == "__main__":
    main()
