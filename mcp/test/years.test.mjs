import assert from "node:assert/strict";
import test from "node:test";
import { heldYears } from "../src/years.ts";

test("a record with gaps lists the years it has", () => {
  for (const [periods, said] of [
    [["FY2016", "FY2021", "FY2023"], "FY2016, FY2021 and FY2023"],
    [["2010", "2011", "2012", "2014"], "2010 to 2012 and 2014"],
    [["2009-10", "2010-11", "2011-12", "2013-14"], "2009-10 to 2011-12 and 2013-14"],
    [["1998-99", "1999-00", "2000-01"], "1998-99 to 2000-01"],
    [["2024-11", "2024-12", "2025-01", "2025-03"], "2024-11 to 2025-01 and 2025-03"],
    [["2023", "2024", "2024"], "2023 and 2024"],
    [["2024"], "2024"],
  ])
    assert.equal(heldYears(periods), said);
});
