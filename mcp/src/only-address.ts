import { besideStreet, streetAddress, streetOf } from "../../site/src/country/typed.ts";
import { alarm, type Alarm } from "./alarm.ts";
import { shortNames } from "./evidence.ts";
import { normalize } from "./lookup.ts";

/* "12 Oak St, please send someone right now": the Census Bureau gets a house number, a street, a town, a state and a ZIP code, and never
   another word of the message. A page can be old, and somebody can send us an address without one. So this is held here. */

type Only = {
  /** What the Bureau may get. Nothing when the town and the ZIP code are both missing, because then it can find no house. */
  address?: string;
  /** Somebody may be in danger, so nobody looks up an address. */
  heard?: Alarm;
};
const WORD = /[\p{L}\d][\p{L}\d.'’-]*/gu;
/** These codes are words, too: "help me", "or", "in". */
const wordy = new Set("in or me ok hi oh la id de as pa ma al mo co mt".split(" "));

export async function onlyAddress(db: D1Database, text: string): Promise<Only> {
  const whole = streetAddress(text);
  if (!whole) return {};
  // "Ave NW", "County Road B" and "Highway 61" go on after the kind of street.
  const kind = streetOf(whole) ?? "";
  const more = kind && (/^\s+(?:[ns][ew]?|[ew])\b\.?(?!['’])/i.exec(whole.slice(kind.length))?.[0] ?? (/(?:road|rd|highway|hwy|route|rte)\.?$/i.test(kind) ? /^\s+(?:\d{1,4}[a-z]?|[a-z]{1,2})(?=\s*(?:,|$)|\s+\p{L}{3})/iu.exec(whole.slice(kind.length))?.[0] : undefined) ?? "");
  const street = kind + more;
  const tail = whole.slice(street.length);
  const words = [...tail.matchAll(WORD)].map((m) => ({ raw: m[0], at: m.index, w: normalize(m[0]) })).filter((x) => x.w);
  const zip = words.findLast((x, i) => /^\d{5}(?:-\d{4})?$/.test(x.raw) && (street || i > 0));
  const { results: states } = await db.prepare("SELECT id,name FROM places WHERE kind='state' AND active=1").all<{ id: string; name: string }>();
  const said = states.flatMap((s) => [normalize(s.name), ...shortNames(s.id), s.id].map((name) => ({ id: s.id, name, size: name.split(" ").length })));
  const by = (from: number, n: number) => words.slice(from, from + n).map((x) => x.w).join(" ");
  // Every name of one to four words with a state right after it, the first in the message first.
  const pairs = words.flatMap((_, i) =>
    said.filter((s) => i > 0 && by(i, s.size) === s.name).flatMap((s) => [4, 3, 2, 1].filter((n) => i - n >= 0).map((n) => ({ from: i - n, n, state: i, size: s.size, code: s.id, short: s.name === s.id }))),
  );
  const terms = [...new Set(pairs.map((p) => by(p.from, p.n)))];
  const { results: known } = terms.length
    ? await db
        .prepare(
          `SELECT n.term,p.state FROM name_index n JOIN places p ON p.id=n.id WHERE n.term IN (SELECT value FROM json_each(?1)) AND p.active=1 AND p.kind IN ('city','town','county','state')
          UNION SELECT a.term,p.state FROM areas a JOIN places p ON p.id=a.id WHERE a.term IN (SELECT value FROM json_each(?1))`,
        )
        .bind(JSON.stringify(terms))
        .all<{ term: string; state: string }>()
        .catch(() => ({ results: [] }))
    : { results: [] };
  const ours = pairs.find((p) => (p.code === "dc" && by(p.from, p.n) === "washington") || known.some((k) => k.term === by(p.from, p.n) && k.state === p.code));
  // Van Nuys is a name in the mail and no place in our list. It counts when nothing else stands between the street and a state that is no word.
  const postal = street ? pairs.find((p) => p.from === 0 && p.n <= 3 && (!p.short || !wordy.has(p.code) || /^\p{Lu}{2}$/u.test(words[p.state].raw)) && words.slice(0, p.n).every((x) => /^\p{L}+$/u.test(x.raw))) : undefined;
  const town = ours ?? postal;
  const cut = (from: number, n: number) => tail.slice(words[from].at, words[from + n - 1].at + words[from + n - 1].raw.length).replace(/[.,]+$/, "");
  // "200 The Embarcadero, San Francisco, CA" says no kind of street, so it is what stands before the town.
  const before = street || tail.slice(0, town && town.from > 1 ? words[town.from].at : (zip?.at ?? 0)).split(",")[0];
  const house = before.trim().replace(/[\s,.]+$/, "");
  const place = [town && `${cut(town.from, town.n)}, ${cut(town.state, town.size)}`, zip?.raw].filter(Boolean).join(" ");
  // What the Bureau doesn't get is still heard.
  const sent = ` ${normalize(`${house} ${place}`)} `;
  const left = normalize(besideStreet(text)).split(" ").some((w) => w && !sent.includes(` ${w} `));
  // "5 shots fired Oak St" has them where the name of a street stands. Old Fort Worth Highway sounds a little like danger, too.
  const named = house.replace(/\d+/g, " ").trim();
  const long = named.split(/\s+/).length > 3 ? alarm(named) : undefined;
  const told = long && (long.sure || long.p >= 0.15 || /\bshots?\b|\bshooting\b/i.test(named)) ? long : undefined;
  const heard = (left ? alarm(besideStreet(text)) : undefined) ?? told;
  return heard ? { heard } : { address: house && place ? `${house}, ${place}` : undefined };
}
