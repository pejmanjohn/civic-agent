// Which address of an office a person can read. No server and no database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { isCode, isSheet, officialPage } from "../../site/src/country/official.ts";

test("a file for programs gives way to the office's own page, or to none", () => {
  assert.equal(officialPage("https://portal.sao.wa.gov/FIT/api/Snapshots(34)/GovernmentMetrics?$count=true"), "https://portal.sao.wa.gov/FIT/");
  assert.equal(officialPage("https://www2.census.gov/programs-surveys/acs/summary_file/2025/table-based-SF/data/1YRData/acsdt1y2025-b25064.dat"), "https://data.census.gov/");
  for (const code of ["https://data.bls.gov/cew/data/api/2025/a/industry/10.csv", "https://downloadt.bls.gov/pub/time.series/cu/cu.data.10.OtherWest", "https://api.usaspending.gov/api/v2/recipient/state/awards/50/?year=2026", "https://clerk.house.gov/xml/lists/MemberData.xml"]) assert.equal(officialPage(code), undefined, code);
  assert.equal(officialPage(""), undefined);
});

test("a page stays a page, also where its address looks like a program's", () => {
  for (const page of ["https://tax.illinois.gov/research/taxstats/propertytaxstatistics.html", "https://sdlegislature.gov/api/Statutes/10-11-16.html", "https://www.nationsreportcard.gov/api_documentation.aspx", "https://echo.epa.gov/tools/data-downloads/sdwa-download-summary", "https://esd.wa.gov/media/pdf/5340/paid-leave-4pdf/download?inline="]) {
    assert.equal(isCode(page), false, page);
    assert.equal(officialPage(page), page);
  }
  const sheet = "https://files.tax.utah.gov/tax/salestax/rate/26q4simple.xlsx";
  assert.deepEqual([isSheet(sheet), isCode(sheet), officialPage(sheet)], [true, false, sheet], "a spreadsheet opens, and its link says what it is");
});
