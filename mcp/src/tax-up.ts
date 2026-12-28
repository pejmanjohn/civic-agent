import type { Said, Topic } from "./asks.ts";
import type { Book, MissingFile } from "./book.ts";
import { publicBase } from "./config.ts";
import { LIMITED, ownBreak } from "./own-break.ts";
import { receiptTopic } from "./receipt-answer.ts";
import { onDay } from "./rule-years.ts";
import { lawsOf, rulesOn } from "./taxes.ts";
import { published } from "./wanted.ts";
import { chargesOr, printed, rowsOf, taxed, told, yearlyOr } from "./charged.ts";
import type { Mine } from "../../site/src/country/my-bill.ts";
import type { Rise } from "../../site/src/country/rise.ts";

/* "Why is my property tax going up?" A bill is what the home is worth to the tax office, times the rate, less what is taken off.
   engine/rise.py says what happened to the rate and to the typical bill. The state's law says the other two, and somebody
   finds them on their own two bills. Nothing here says why a rate changed, or that it was the reason for one bill. */

/** Who sets the value of a home, as the state's own record names them in <state>/taxes-rules. */
export const OFFICE: Record<string, string> = Object.fromEntries(
  Object.entries({
    "your county assessor": "ar az ca co id mo nc ne nm nv ok or sc ut wa wy".split(" "),
    "your county": "al de hi".split(" "),
    "your county appraiser": ["ks"],
    "your county property appraiser": ["fl"],
    "your county auditor": ["oh"],
    "your county’s board of tax assessors": ["ga"],
    "your county’s property valuation administrator": ["ky"],
    "your county’s Tax Assessor": ["ms"],
    "your county’s assessment office": ["pa"],
    "your county’s director of equalization": ["sd"],
    "your county’s appraisal district": ["tx"],
    "your county board of equalization": ["tn"],
    "your parish assessor": ["la"],
    "your county or city assessor": ["ia"],
    "your local assessor": "il in mn nd va wi wv".split(" "),
    "the assessor of your city or town": "ct ma me mi nh nj ny ri".split(" "),
    "the assessor of your city or borough": ["ak"],
    "your town’s listers": ["vt"],
    "the state’s assessment office": ["md"],
    "the state’s Department of Revenue": ["mt"],
    "the Office of Tax and Revenue": ["dc"],
    CRIM: ["pr"],
  }).flatMap(([office, states]) => states.map((s) => [s, office])),
);

/** Where the first sentence of the answer already is the limit, what comes after it. From <state>/taxes-rules: yearly-rise, yearly-rise-rate. */
const AFTER: Record<string, Rise["home"]> = {
  ca: [
    {
      what: "A new owner.",
      say: "Then the taxed value usually starts again at market value. For exceptions, ask your county assessor.",
    },
    {
      what: "What comes on top.",
      say: "Voter-approved debts, and fees for special districts, are added to the 1%.",
    },
  ],
};
/** Who is left out of a rule in AFTER. It stands under "How we know", because a phone's first screen has no room for it. California: Board of Equalization, Proposition 19. */
const EXCEPT: Record<string, string> = {
  ca: "A home that goes to a child, or the next home of an owner who is disabled or at least 55, can keep a lower taxed value.",
};
/** The two things to look for on one's own bill, in the words of the state's law. */
const percent = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;
type Rates = NonNullable<NonNullable<ReturnType<Book["fact"]>>["rise"]>["rates"];
/** What a home's value did to its bill. A bill is value times rate, so a rate that fell leaves room for the value to rise. */
function worth(b: Book, r: Rates) {
  const c = b.charges;
  const neighbors =
    "If your home’s value went up more than your neighbors’, your bill can go up more than theirs.";
  if (r?.of !== "rate") return neighbors;
  const mine =
    r.whole !== undefined && r.whole <= -0.01
      ? `At the new rate, a bill goes up only where the home’s taxed value rose by more than ${percent(1 / (1 + r.whole) - 1)}.`
      : r.rows.some((x) => x.change! <= -0.01) // With lower rates, a home that is worth a little more can still pay less.
        ? neighbors
        : "If it went up, your bill can go up with it.";
  // Over the same years as the charges where the state prints both values. Otherwise the page's own, from last year to this one.
  const own = c?.value !== undefined;
  const value = own ? c.value : r.value;
  const all =
    value !== undefined &&
    `All taxed values in ${b.name} ${Math.abs(value) < 0.01 ? "stayed about the same" : `went ${value > 0 ? "up" : "down"} ${percent(value)}`} from ${own ? `${c.was} to ${c.now}` : `${r.was} to ${r.now}`}, new homes included.`;
  return [mine, all].filter(Boolean).join(" ");
}
function home(b: Book, rates: Rates): Rise["home"] {
  const state = b.id.split("/")[0];
  /** The rule as it holds today. */
  const { all, today = "", place } = b.laws ?? { all: [], place: b.place };
  const who = { id: b.id, kind: b.kind, county: place?.county ?? "" };
  const rule = (id: string) => onDay(all, state, today).find((x) => x.id === id && x.status === "done");
  const office = OFFICE[state];
  const cap = rule("yearly-rise") && LIMITED[state];
  const own = ownBreak(rule("own-home"), who);
  return [
    ...(AFTER[state] ?? [
      {
        what: "Your home’s value.",
        say: [
          cap ? `${cap}.` : worth(b, rates),
          office ? `Ask ${office}.` : "Ask whoever sets it where you live.",
        ].join(" "),
      },
    ]),
    {
      what: /paid to them/.test(own.say) ? "What you get back." : "Discounts.",
      say: own.say,
      ...(own.see && { see: { say: own.see, href: `/${b.id}/ask/home-tax-own` } }),
    },
  ];
}

const joined = (years: number[]) =>
  years.length < 2 ? years.join("") : `${years.slice(0, -1).join(", ")} and ${years.at(-1)}`;
const from = (f: MissingFile) => (f.publisher ? `, from the ${f.publisher.replace(/^The /, "")}` : "");
/** Exactly what is missing, so that somebody can see that it is one file and whose. */
const wanted = ({ name, file: f }: Book) =>
  !f?.years.length
    ? `We don’t have it for ${name} yet.`
    : f.add
      ? `For ${name} we have one year. The tax rates of ${joined(f.years)} are missing${from(f)}.`
      : `For ${name} one file is missing: the tax rates of ${joined(f.years)}${from(f)}.`;
/** The third part of a bill, where nobody has brought us the rates of two years. */
function missing(b: Book, rise: NonNullable<ReturnType<Book["fact"]>>["rise"]): Rise["home"] {
  if (rise?.rates?.of === "rate" || AFTER[b.id.split("/")[0]]) return [];
  const say = "A higher rate can raise your bill.";
  if (!["city", "town"].includes(b.kind))
    return [{ what: "The tax rate.", say: `${say} Every town has its own, so ask about yours.` }];
  return [
    {
      what: "The tax rate.",
      say: `${say} Most bills print it. ${wanted(b)}`,
      help: `/${b.id}/ask/tax-rate`,
    },
  ];
}
/** The schools never stand alone: whoever is missing may have gone up as well. */
const schools = (s: { name: string; change: number; was: string; now: string; beside: string }) =>
  `${s.name} took in ${percent(s.change)} ${s.change < 0 ? "less" : "more"} property tax in ${s.now} than in ${s.was}, ${s.beside} inflation. We don’t have the others on the bill, and they may have gone up, too.`;

/** What the page knows about the two bills somebody holds. Nothing they type ever comes back here. */
export function mine(b: Book, rates: Rates): Mine {
  const state = b.id.split("/")[0];
  const here = rates?.of === "rate" && ["city", "town"].includes(b.kind) ? rates : undefined;
  // STATE FORM 53569, TS-1A, Table 1: value times rate is line 4, credits are 4a to 4g, and what is paid is line 5.
  const lines = state === "in" && {
    value: "Line 3, net assessed value",
    tax: "Line 4, gross tax",
    paid: "Line 5, total tax",
  };
  const known = here && (here.printed || lines) ? here : undefined;
  const printed = lines ? undefined : known?.printed;
  const who = (known?.rows ?? []).flatMap((r): [string, number, number][] =>
    r.rate ? [[r.name, ...r.rate]] : [],
  );
  // Whose rate did what is only said when their rates add up to the printed one. Each is rounded to a tenth of a cent.
  const whole = printed?.every(
    (p, i) => Math.abs(who.reduce((n, r) => n + (i ? r[2] : r[1]), 0) - p) < 0.0025,
  );
  return {
    name: b.name,
    ...(known && { was: known.was, now: known.now, ...(known.value !== undefined && { town: known.value }) }),
    ...(printed && { printed, ...(whole && { who }) }),
    ...(lines && { lines }),
    // The state's rate leaves out fire districts. See leaves_out in nj/taxes.
    ...(state === "nj" && { also: "a fire district" }),
  };
}

/** The years of the rates or charges: "from 2025 to 2026", or "on the 2025 and 2026 bills" where they come a year later. New York's
    schools count from summer to summer, so there the last one is "2025-26". */
function yearsOf(r: NonNullable<Rates>) {
  const last = [r.now, ...r.rows.map((x) => x.year ?? "")].sort().at(-1)!;
  return r.later
    ? { short: `${r.was} and ${r.now} bills`, long: `on the ${r.was} and ${r.now} bills` }
    : { short: `${r.was} to ${last}`, long: `from ${r.was} to ${last}` };
}
/** The number that answers: how much the rate changed, or else what the typical bill is now. "About the same" has none. */
const marked = (lead: string) =>
  lead.replace(/%/.test(lead) ? /\d[\d.]*%/ : /\$\d[\d,]*(?: or more)?(?!.*\$\d)/, "**$&**");
/** Under "How we know": every number of the answer, with who counted it and for which years. */
function counted(b: Book, { rates, bill, school }: NonNullable<ReturnType<Book["fact"]>>["rise"] & object) {
  const paper = b.fact("receipt");
  const cents = rates?.rows.some((r) => r.cents);
  return [
    rates?.by &&
      (rates.of === "rate"
        ? `The tax rates ${yearsOf(rates).long} come from the ${rates.by}.`
        : `What each one charged ${yearsOf(rates).long} comes from the ${rates.by}.`),
    // Where the parts of the rate are printed, the cents are worked out from them.
    cents &&
      (rates!.printed
        ? "The cents are each one’s part of the whole rate."
        : paper &&
          `The cents of each dollar come from the ${paper.by}, for ${rates!.later ? `the ${rates!.dollar ?? rates!.now} bills` : (rates!.dollar ?? rates!.now)}.`),
    rates?.value !== undefined &&
      "The value of everything together is the one the state prints, or what is charged divided by the rate.",
    school &&
      `What the schools took in comes from the U.S. Census Bureau’s yearly count of school money, for ${school.was} and ${school.now}.`,
    bill &&
      "The typical bills are what homeowners told the U.S. Census Bureau from 2015 to 2019 and from 2020 to 2024, in dollars of 2019 and of 2024.",
    b.laws && "Limits and discounts are in the state’s law.",
    EXCEPT[b.id.split("/")[0]],
  ]
    .filter(Boolean)
    .join(" ");
}

/** The page's sentence for a rate that didn't go up. It is true, and it is no answer to "why". */
const notTheRate = /^It’s not the tax rate/;
/** The same as something to know: "The tax rates of Riverton, its schools and Oak County together went down 7% from 2025 to 2026." */
const theRate = (lead: string) =>
  lead
    .replace(/^It’s not the tax rate\. In (.+?) that /, "The tax rate in $1 ")
    .replace(/^It’s not the tax rate of (.+?)\. That /, "The tax rate of $1 ")
    .replace(/^It’s not the tax rates of (.+) or (.+?)\. Together they /, "The tax rates of $1 and $2 together ");
const LOWER = "A rate goes down when values rise faster than the charges, so a lower rate doesn’t mean a lower bill.";
const CANT = "We can’t say why.";

export const taxWhy: Omit<Topic, "words" | "parts"> & {
  tell: (b: Book) => Said | undefined;
} = {
  id: "property-tax-why",
  record: "taxes",
  up: "county",
  read: { wa: "who-raised-my-property-tax" },
  next: ["receipt", "home-tax-seniors", "home-tax-appeal", "tax-bill", "property-tax"],
  async load(env, b) {
    const [laws, sets] = await Promise.all([
      lawsOf(env, b.place, b.place.stateName || b.place.name),
      published(env.ASSETS, "/sets.json", [] as { id: string; missing?: Record<string, MissingFile> }[]),
    ]);
    b.laws = laws;
    b.file = sets.find((s) => s.id === "tax-up")?.missing?.[b.id.split("/")[0]];
    // Whether "Where does property tax go?" can be offered next.
    await receiptTopic.load?.(env, b);
    if (notTheRate.test(b.fact("tax-up")?.say ?? "")) b.charges = await chargesOr(env, b);
    else if (b.fact("tax-up")?.rise?.rates?.of === "levy") b.charges = await yearlyOr(env, b);
  },
  tell(b) {
    const f = b.fact("tax-up");
    if (!f?.rise) return;
    const { rates, bill } = f.rise;
    // The survey's highest answer is no bill. "The survey prints no exact bill above that" didn't tell anybody.
    const part = (from: number, to?: number) =>
      f.say
        .slice(from, to)
        .trim()
        .replace(
          /The survey prints no exact bill above that(?=[.,])/,
          "The Census Bureau says no more than that",
        );
    const [lead, note, then] = [part(0, f.rise.lead), part(f.rise.lead, f.rise.note), part(f.rise.note)];
    const s = f.rise.school;
    const c = b.charges;
    const went = c && told(c, b.place.name, rates?.later, (from, to) => b.worth(from, to));
    const rate = notTheRate.test(lead) ? theRate(lead) : undefined;
    // The typical bill, or a rate that didn't go up, is no reason. So the answer says first that it has none.
    const cant = !went?.up && (!!rate || (/^The typical bill/.test(lead) && /^Why/.test(f.question)));
    const more = rate && went
      ? { what: "The tax rates", say: [rate, went.up && /went down/.test(rate) && LOWER, then].filter(Boolean).join(" ") }
      : then
      ? {
          what: f.source.includes("/taxes")
            ? "Over five years"
            : rates?.of === "rate"
              ? "The tax rates"
              : "What each one charges",
          say: theRate(then),
        }
      : s && { what: "What the schools took in", say: schools(s) };
    const own = [...home(b, rates), ...missing(b, f.rise)];
    // What we know about the rate decides what is left to look for.
    const whole = rates?.whole;
    const ask =
      whole !== undefined && whole >= 0.01
        ? `Did yours go up by more than ${percent(whole)}? On your bills:`
        : cant
          ? "Your last two bills can say it. Look for:"
          : "On your bills:";
    const how = [c && printed(c, rates?.later), counted(b, f.rise)].filter(Boolean).join(" ");
    const under = went ? went.note : rate && !went ? "" : note;
    const rise: Rise = {
      ...(rates && {
        of: rates.of,
        was: rates.was,
        now: rates.now,
        ...(rates.dollar && { dollar: rates.dollar }),
        rows: rates.rows,
      }),
      // New Jersey prints no parts of what is charged, so its table keeps the rates.
      ...(c && !c.whole && { of: "levy" as const, was: taxed(c, rates?.later)[0], now: taxed(c, rates?.later)[1], rows: rowsOf(c) }),
      ...(under && { note: under }),
      ask,
      mine: mine(b, rates),
      home: own,
      ...(more && { more }),
      ...(how && { how }),
    };
    return {
      question: f.question,
      say: went?.up ? went.say! : cant ? `${CANT} ${went?.say ?? marked(rate ?? lead)}` : marked(lead),
      // For an agent, and for whoever passes it on. The page draws the same from `rise`.
      line: [
        under,
        rise.rows &&
          rise.rows.length > 1 &&
          `${went && rise.of === "rate" ? "Their tax rates: " : ""}${rise.rows.map((r) => `${r.name}: ${r.change === undefined ? "unknown" : r.change ? `${r.change > 0 ? "up" : "down"} ${(Math.abs(r.change) * 100).toFixed(1).replace(".0", "")}%` : "the same"}${r.paid ? `, ${r.paid}` : ""}${r.cents ? `, ${r.cents} cents of each dollar${rise.dollar ? ` in ${rise.dollar}` : ""}` : ""}`).join(". ")}.`,
        more?.say,
        `${ask} ${own.map((h) => [h.what, h.say, h.see && `${h.see.say}: ${publicBase}${h.see.href}.`].filter(Boolean).join(" ")).join(" ")}`,
      ]
        .filter(Boolean)
        .join(" "),
      cannot: "We can’t see one home’s bill, so what changed on yours stands only on your two bills.",
      rise,
      // The years of what the answer leads with: the law, the rates, or the typical bill five years apart.
      as_of: f.source.endsWith("-rules")
        ? b.laws && rulesOn(b.laws, { about: ["yearly-rise"] })?.as_of
        : went
          ? went.when ?? (rates!.later ? `${c!.was} and ${c!.now} bills` : `${c!.was} to ${c!.now}`)
          : rates && f.source.includes("/taxes")
            ? yearsOf(rates).short
            : "2019 to 2024",
      ...(went?.up ? { big: went.big, tells: went.tells } : f.short && !rate && { big: f.short, tells: f.label }),
      source: { name: f.by, url: f.url, page: `https://civic.sh/${f.source}` },
      covers: bill?.of ? `the typical bill in all of ${bill.of}` : "the typical bill, and not one home’s",
    };
  },
};
