import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "./client.mjs";

const { call } = await connect();
// Questions as people ask them, and the page that should come first. null means the figures answer it better.
const everyday = {
  "Are taxes higher in Washington than Oregon?": "are-taxes-high-in-washington",
  "How do Washington taxes compare to other states?": "are-taxes-high-in-washington",
  "do we pay more taxes than people in idaho": null,
  "do we pay more taxes in Washington than people in idaho": "are-taxes-high-in-washington",
  "How much debt does Washington State have?": "what-the-state-owes",
  "Can Washington go bankrupt?": "what-the-state-owes",
  "Why did my school bond fail?": "why-school-bonds-fail",
  "Why do bonds need 60 percent?": "why-school-bonds-fail",
  "How often do school bonds pass?": "why-school-bonds-fail",
  "Why is my school district closing schools?": "school-reserves",
  "my kids school might close, why are they out of money": "school-reserves",
  "Why is the I-5 bridge so expensive?": "why-road-projects-cost-more",
  "Why do highway projects go over budget?": "why-road-projects-cost-more",
  "What tax breaks does the state give companies?": "what-tax-breaks-cost",
  "what loopholes do corporations get on taxes": "what-tax-breaks-cost",
  "Where does the state budget go?": "state-budget-what-it-pays-for",
  "How is my tax money spent by the state?": "state-budget-what-it-pays-for",
  "Where do my property taxes go?": "where-property-tax-goes",
  "Which insurance company gets the most state money?": "who-the-state-pays-most",
  "Is crime up in Washington?": "is-crime-going-up",
  "Are the streets safer than a few years ago?": "is-crime-going-up",
  "are cops giving out fewer speeding tickets": "are-police-writing-fewer-tickets",
  "Do red light cameras make roads safer?": "are-traffic-cameras-about-safety-or-money",
  "Are traffic cameras a cash grab?": "are-traffic-cameras-about-safety-or-money",
  "Does a camera ticket go on my record?": "are-traffic-cameras-about-safety-or-money",
  "where does the red light camera money go": "are-traffic-cameras-about-safety-or-money",
  "Are public pensions going broke?": "is-there-enough-for-public-pensions",
  "is my teacher pension safe": "is-there-enough-for-public-pensions",
  "Did the state raid the firefighters' pension?": "is-there-enough-for-public-pensions",
  "What is happening to LEOFF 1?": "is-there-enough-for-public-pensions",
  "Why is Medicaid so expensive here?": "why-state-health-costs-are-rising",
  "Why does Apple Health cost more every year?": "why-state-health-costs-are-rising",
  "Where is the health money going?": "why-state-health-costs-are-rising",
  "Where is the health care money going?": "why-state-health-costs-are-rising",
  "How much do we spend on health care for immigrants?": "why-state-health-costs-are-rising",
  "Why did long-term care costs double?": "why-state-health-costs-are-rising",
  "Did the federal government stop paying its share of Medicaid?": null,
  "Washington State: Did the federal government stop paying its share of Medicaid?": "why-state-health-costs-are-rising",
  "Is health care the reason for the deficit?": "why-washington-has-a-deficit",
  "Is it all Medicaid fraud?": "why-state-health-costs-are-rising",
  "Are insurers getting rich off Medicaid?": "why-state-health-costs-are-rising",
  "Do other states spend more on Medicaid too?": "why-state-health-costs-are-rising",
  "What happens if Medicaid gets cut?": "why-state-health-costs-are-rising",
  "Why is Washington in a budget deficit?": "why-washington-has-a-deficit",
  "Did Medicaid cuts cause the state deficit?": "why-washington-has-a-deficit",
  "Is my city wasting money?": "city-spending-per-resident",
  "why does Seattle schools spend more than Yakima": null,
  "What are counties spending more on?": "what-cities-and-counties-spend-more-on",
  "Is homelessness getting worse?": "homelessness-spending",
  "How much did Microsoft get in tax breaks?": null,
  "How much would the Interstate Bridge cost?": null,
  "What is the debt of Tacoma?": null,
  "How much did King County collect in property tax?": null,
  "How many people died in crashes on state roads?": null,
  "Why does California have a deficit?": null,
  "why are taxes so high in new jersey": null,
  "Is crime going up in Texas?": null,
  "Why do school bonds fail in Idaho?": null,
};
test("everyday questions reach their page", async () => {
  const wrong = [];
  for (const [query, page] of Object.entries(everyday)) {
    const first = (await call("search", { query })).results[0]?.id ?? "";
    const got = first.startsWith("answer:") ? first.slice(7) : null;
    if (got !== page) wrong.push(`${query} -> ${got ?? "figures"}`);
  }
  assert.deepEqual(wrong, []);
});
