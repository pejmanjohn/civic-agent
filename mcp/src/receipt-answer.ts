import { billsRight } from "./bills.ts";
import { mainCounty } from "./lookup.ts";
import type { Topic } from "./asks.ts";
import type { Fact } from "./book.ts";
import { heldBack } from "./corrected.ts";
import type { Slip } from "../../site/src/country/receipt.ts";

/* "Where does my property tax go?" The receipt that opens a place's page, from engine/receipts.py, as an answer. The page prints
   it, and an agent gets every line of it in words. */

export const receiptTopic: Topic = {
  id: "receipt",
  record: "taxes",
  // "Pays for" and "goes to" reach this as "spending". See plainly() in wording.ts.
  words:
    /\bwhere\b.*\b(?:property|real estate|house|home) tax(?:es)?\b.*\b(?:go|goes|going|end up|spent)\b|\bwho (?:gets|receives|takes)\b.*\b(?:property|real estate|house|home) tax|\bwhat\b.*\b(?:property|real estate|house|home) tax(?:es)?\b.*\b(?:pay|pays|paying|spending|used|fund\w*)\b|\bhow much of\b.*\bproperty tax\w*\b.*\b(?:go|goes|gets?|for|spending)\b|\bbreak ?down\b.*\bproperty tax|\bproperty tax\w*\b.*\bbreak ?down\b/,
  not: /\b(?:sales|income|gas|federal)\b/,
  with: "where who what much property real estate house home tax taxes go goes going end up spent gets get receives takes pay pays paying spending for used fund funds bill dollar dollars cents break down breakdown school schools city county town money of my the",
  read: { wa: "where-property-tax-goes" },
  next: ["property-tax-why", "home-tax-own", "tax-bill"],
  async load(env, b) {
    if (b.fact("receipt") || !["city", "town"].includes(b.kind)) return;
    // Its county comes before its state: the one that most of its people live in, as on its page.
    const county = await env.DB_us.prepare(
      "SELECT p.id,p.name,j.value fact FROM places p JOIN facts f ON f.place=p.pk, json_each(f.json) j WHERE p.id IN (SELECT value FROM json_each(?)) AND json_extract(j.value,'$.id')='receipt' ORDER BY p.id=? DESC,p.population DESC LIMIT 1",
    )
      .bind(JSON.stringify(b.place.county.split("|")), mainCounty(b.id, b.place.county) ?? "")
      .first<{ id: string; name: string; fact: string }>();
    const [fact] = county ? (JSON.parse(billsRight(county.id, `[${county.fact}]`)) as Fact[]) : [];
    if (fact && !heldBack(county!.id, fact)) b.county = { name: county!.name, fact };
  },
  tell(b) {
    const own = b.fact("receipt");
    const wider = ["city", "town", "county"].includes(b.kind);
    const f = own ?? b.county?.fact ?? (wider ? b.home?.facts.find((x) => x.id === "receipt") : undefined);
    const r = f?.receipt;
    if (!f || !r) return;
    const state = b.place.stateName || b.name;
    const slip: Slip = own
      ? {
          name: b.name,
          state: b.kind === "state" ? "" : state,
          receipt: r,
          question:
            b.kind === "county" ? "Where does property tax go here?" : "Where does my property tax go?",
        }
      : {
          name: b.county?.name ?? state,
          state: b.county ? state : "",
          receipt: r,
          question: "Where does property tax go?",
          asked: b.name,
        };
    const lead = f.lead ?? f.say.length;
    const [say, rest] = [f.say.slice(0, lead), f.say.slice(lead).trim()];
    return {
      question: `Where does property tax go in ${b.name}?`,
      ...(!own && { instead: `We don’t have ${b.name} by itself.` }),
      say: say.replace(/less than a cent|every cent|nothing|\d+ cents?/, "**$&**"),
      line: [rest, r.small].filter(Boolean).join(" "),
      slip,
      as_of: r.year,
      covers: r.of === "town" ? "a bill here" : `all property tax charged in ${r.within ?? slip.name}`,
      big: f.short,
      tells: f.label,
      source: { name: f.by, url: f.url, page: `https://civic.sh/${f.source}` },
    };
  },
};
