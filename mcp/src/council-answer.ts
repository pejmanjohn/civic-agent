import { next } from "./answer.ts";
import { open, type Book } from "./book.ts";
import { publicBase } from "./config.ts";
import { aboutCongress } from "./congress.ts";
import { askCouncil, bySeat, council, councilRecord, decisionOf, short, type CouncilAnswer } from "./council.ts";
import type { Databases } from "./data.ts";
import { immediate } from "./questions.ts";
import { nothing } from "./steady.ts";
import type { Answer } from "../../site/src/country/answer.ts";
import { termDate, termWhen } from "../../site/src/country/council-words.ts";
import { closed, inWords, its, sentences, upper } from "../../site/src/country/words.ts";

/* A council's answer in the question box, and at an address of its own. The words come from council.ts, which find_data
   uses too. Here they are cut to what fits beside a picture: a day, a vote, or a list of people. */

const LINE = 150;
const MONTHS =
  "January February March April May June July August September October November December".split(" ");
const day = (iso: string) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}`;
const full = (iso: string) => `${day(iso)}, ${iso.slice(0, 4)}`;
const end = (s: string) => (/[.!?]$/.test(s) ? s : s + ".");
const fits = (s: string) => (s.length <= LINE ? s : undefined);
const list = (items: string[]) =>
  items.length < 3 ? items.join(" and ") : items.slice(0, -1).join(", ") + " and " + items.at(-1);
/** "Fresno’s council". A county has a board or a commission, as its own record says. */
const whose = (c: CouncilAnswer) => c.group.replaceAll("'", "’");

const hall = (c: CouncilAnswer) => (c.place.kind === "county" || c.place.kind === "town" ? c.place.kind : "city");
const addressOf = (id: string, what: string, tail = "") => `/${id}/ask/${what}${tail && "/" + tail}`;
/** Who to ask when we don't have it. */
const clerk = (c: CouncilAnswer) =>
  `The ${c.place.name.replace(/^(?:Town|City|Village) of /, "")} ${c.place.kind === "county" || /\bCity$/.test(c.place.name) ? "" : c.place.kind === "town" ? "Town " : "City "}Clerk`;

/** Its title in a sentence, without the number that tells two votes of one day apart. */
const titleOf = (d: Decision, most: number) => closed(short(d.title.replace(/ \(vote \d+ of \d+ that day\)/, ""), most));

type Decision = NonNullable<CouncilAnswer["decisions"]>[number];
const linkOf = (c: CouncilAnswer, d: Decision) => addressOf(c.place.id, "decisions", d.id);
/** "It passed later in the meeting", for a vote that wasn't the last one on it. */
const after = (d: Decision) => d.result.match(/\bIt [^.]+ later in the meeting(?:, [^.]+)?\./)?.[0] ?? "";
/** "voted 12 to 3", and for what, when it wasn't for the thing itself. */
export function voted(d: Decision) {
  if (d.yes === undefined || d.no === undefined) return;
  const count = `**${d.yes} to ${d.no}**`;
  if (d.motion) return `${count} on whether to ${d.motion}${after(d) ? ". " + after(d) : ""}`;
  if (/^One (?:appointment|part)\b/.test(d.what)) return `${count} on one of several things under that title`;
  if (/^(?:A motion|The city wrote)\b/.test(d.what))
    return `${count} on a motion about it. We can’t say that the thing itself passed or failed`;
  return /^(?:Failed|Not )/.test(d.what) ? `${count}, and it failed` : count;
}
/** Where a vote is from when the city's own list of votes doesn't say it, or says another count. The link leads to that list. */
const sources = (d: Decision) =>
  (d.result.match(/[^.]*(?:clerk.s notes|list of votes)[^.]*\./g) ?? [])
    .map((s) => s.trim())
    .join(" ")
    .replace(/^This vote is from (the clerk.s notes\. The city.s) list of votes says/, "From $1 own list says");
const WORD = /^(?:Passed|Failed|Put off|Turned down|Confirmed)$/;

/** One vote: what it was on, how it went, and who was against. With `first`, the question didn't say which vote, so the answer begins with that. */
function forVote(c: CouncilAnswer, d: Decision, first = false): Partial<Answer> {
  const count = voted(d);
  const plain = d.result.match(/^[^.]+\./)?.[0] ?? "";
  const no = d.sides.no;
  const against = no.length ? fits(`On ${full(d.date)}. No: ${end(list(no))}`) : undefined;
  return {
    question: `How did ${whose(c)} vote on “${titleOf(d, 150)}”?`,
    ...(d.status !== "decided"
      ? { say: `That is on an agenda of ${whose(c)} for **${day(d.date)}**. Nothing is decided yet.` }
      : {
          word: first
            ? undefined
            : WORD.test(d.what)
              ? d.what + "."
              : count
                ? `${d.yes} to ${d.no}.`
                : undefined,
          say: first
            ? `${end(titleOf(d, 150))} ${count ? `${d.what}, **${d.yes} to ${d.no}**. ${after(d)}`.trim() : plain}`
            : count
              ? `${whose(c)} voted ${end(count)}`
              : `${plain} The record doesn’t say how each member of ${whose(c)} voted.`,
        }),
    line:
      [
        against ??
          (no.length
            ? `On ${full(d.date)}.` // Somebody may send this. The names are too many for it, and nothing is "below" in a message.
            : d.status === "decided" && `On ${full(d.date)}.${count && d.no === 0 ? " Nobody voted no." : ""}`),
        sources(d),
      ]
        .filter(Boolean)
        .join(" ") || undefined,
    ...(count &&
      d.status === "decided" && {
        council: {
          as: "vote",
          title: titleOf(d, 200),
          date: d.date,
          what: d.what,
          yes: d.yes!,
          no: d.no!,
          sides: d.sides,
          ...(against && { named: true as const }),
          url: d.url,
        },
      }),
    link: linkOf(c, d),
  };
}

function forMeeting(c: CouncilAnswer): Partial<Answer> {
  const m = c.meetings?.find((x) => x.agenda);
  const link = addressOf(c.place.id, "minutes");
  if (!m)
    return {
      say: `We don’t know of a coming meeting of ${whose(c)}.`,
      line: `That is by its ${c.by_agendas ? "agendas" : "calendar"} as of ${full(c.as_of)}. New ${c.by_agendas ? "ones" : "meetings"} are often posted only a few days ahead.`,
      link,
    };
  const where = m.room && m.room.length < 60 ? `, ${m.room}` : "";
  const what = m.agenda === "out" ? "The agenda is out" : "The agenda isn’t out yet";
  return {
    word: day(m.date) + ".",
    say: m.time
      ? `${whose(c)} meets at **${m.time}**${end(where)}`
      : c.by_agendas
        ? `${whose(c)} meets that day.`
        : `That is the next meeting of ${end(whose(c))}`,
    line: `${what}${m.items ? `, with ${m.items} items` : ""}.${c.by_agendas ? " A sooner meeting may not have one yet." : ""}`,
    council: {
      as: "meeting",
      body: m.body,
      date: m.date,
      agenda: m.agenda!,
      url: m.url,
      ...(m.time && { time: m.time }),
      ...(m.room && { room: m.room }),
      ...(m.items && { items: m.items }),
    },
    link,
  };
}

export function forPeople(c: CouncilAnswer): Partial<Answer> {
  const rows = c.members ?? [];
  const head = rows.find((p) => /mayor|chair|president|judge/i.test(p.seat) && !/\bvice\b|pro.?tem/i.test(p.seat));
  if (rows.length === 1 && rows[0].over)
    return {
      question: `Is ${rows[0].name} on ${whose(c)}?`,
      say: `${its(rows[0].name)} term ended ${termWhen(rows[0].term_ends!)}. We don’t know yet who came after.`,
      link: addressOf(c.place.id, "council"),
    };
  const { terms = 0, last = "" } = c.ended ?? {};
  const one = rows.length === 1 && !terms;
  const names = fits(`${end(list(rows.map((p) => p.name)))}`);
  const [{ name, seat, term_ends: ends } = { name: "", seat: "", term_ends: "" }] = rows;
  return {
    ...((one || head) && { word: (one ? name : head!.name) + "." }),
    ...(one && seat && { question: `Who is ${whose(c).replace(/^(.*[’']s?) .*/, "$1")} ${seat.replace(/^Council member/, "council member")}?` }),
    say: one
      ? `${rows[0].name} is on ${whose(c)}${/^(?:council ?member|commissioner|supervisor|alder\w*|member)$/i.test(rows[0].seat) ? "" : `, as ${rows[0].seat}`}.`
      : `${terms ? `We know **${rows.length} of the ${c.seats ?? rows.length + terms} people** on ${whose(c)} now` : c.seats ? `The ${hall(c)}’s own list names **${rows.length} of the ${c.seats} members** of ${whose(c)}` : `${whose(c)} has **${rows.length} people** on its list`}${head ? `. ${head.name} is ${/^(?:mayor|vice mayor)$/i.test(head.seat) ? "the mayor" : head.seat}` : ""}.`,
    line: one ? (ends ? `The term ends ${termWhen(ends)}.` : undefined) : names ?? `Their names, seats and terms are below, as of ${full(c.as_of)}.`,
    ...(terms && {
      cannot: `${terms === 1 ? `One term ended ${termWhen(last)}` : `${upper(inWords(terms))} terms on its list ended by ${termDate(last)}`}. We don’t know yet who came after.`,
    }),
    council: {
      as: "people",
      rows: rows.map((p) => ({ name: p.name, seat: p.seat, ...(p.term_ends && { until: p.term_ends }) })),
      url: c.source.url,
    },
    link: addressOf(c.place.id, "council"),
  };
}

/** Somebody who was asked about by name. The sentence about them is the answer. */
function forMember(c: CouncilAnswer, name: string): Partial<Answer> {
  const lines = c.summary.split("\n");
  const about = lines
    .flatMap(sentences)
    .find((s) => s.includes(name) && /\b(?:voted|abstained|stepped|absent|named|listed|list|split votes?)\b/.test(s));
  const [d] = c.decisions ?? [];
  const drawn = d && forVote(c, d);
  const whole = /\bsplit votes?\b/.test(about ?? "");
  return {
    question: whole || !d ? `How did ${name} vote?` : `How did ${name} vote on “${titleOf(d, 150)}”?`,
    say: about ? end(about) : `We don’t have a vote with ${name} in it.`,
    ...(d && {
      line: fits(
        `${whole ? "The newest" : "The vote"}: ${end(titleOf(d, 80))} ${d.result.match(/^[^.]+\./)?.[0] ?? ""}`,
      ),
      ...(drawn?.council && { council: drawn.council }),
    }),
    link: whole || !d ? addressOf(c.place.id, "council", c.member) : linkOf(c, d),
  };
}

/** What we hold about a council, in the slots that the page draws. */
function drawn(c: CouncilAnswer, b: Book, exact = true): Answer {
  const { place } = c;
  const [d, ...others] = c.decisions ?? [];
  const about: Partial<Answer> =
    c.record === "meetings" && !c.happened
      ? forMeeting(c)
      : c.record === "officials"
        ? c.members?.length
          ? forPeople(c)
          : { say: c.summary.split("\n")[0].replaceAll("'", "’"), link: addressOf(place.id, "council", /\bmayor\b/i.test(c.question) ? "mayor" : "") }
        : c.person
          ? forMember(c, c.person)
          : d
            ? { ...forVote(c, d, !exact), ...(!exact && { question: c.question.replaceAll("'", "’"), link: addressOf(place.id, "decisions") }) }
            : { say: c.summary.split("\n")[0].replaceAll("'", "’"), link: addressOf(place.id, "decisions") };
  const link = about.link!;
  const more: Answer["more"] = [];
  if (!c.person)
    for (const o of others.filter((o) => o.status === "decided").slice(0, 4))
      more.push({
        question: titleOf(o, 80),
        say: o.yes === undefined ? o.result.split(". ")[0] : `${o.what}, **${o.yes} to ${o.no}**.`,
        link: linkOf(c, o),
      });
  for (const [what, question] of [
    ["minutes", `When does ${whose(c)} meet next?`],
    ["decisions", `What did ${whose(c)} split on?`],
    ["council", `Who is on ${whose(c)}?`],
  ] as const)
    if (c.has.includes(what) && link !== addressOf(place.id, what))
      more.push({ question, link: addressOf(place.id, what) });
  return {
    kind: "answer",
    question: c.question.replaceAll("'", "’"),
    say: "",
    ...Object.fromEntries(Object.entries(about).filter(([, v]) => v !== undefined)),
    more: [...more, ...next(b, undefined, undefined, { most: 3 })],
    place: { id: place.id, name: place.name, state: place.state ?? "", link: "/" + place.id },
    source: { name: c.source.publisher, url: c.link || c.source.url, page: `${publicBase}/${c.source.id}` },
    as_of: full(c.as_of),
    picture: "/card" + link + ".png",
  };
}

/** We keep this council, and not what was asked about it. */
const unheard = (c: CouncilAnswer, b: Book): Answer => ({
  kind: "missing",
  question: `Do we have that vote of ${whose(c)}?`,
  say: "**Not that we can find.** The council’s own words can be different from the ones people use.",
  missing: { record: "", who: clerk(c), url: c.source.url, ask: "" },
  more: [
    ...(c.decisions ?? []).slice(0, 4).map((d) => ({
      question: titleOf(d, 150),
      say: d.result.split(". ")[0] + ".",
      link: linkOf(c, d),
    })),
    ...next(b, undefined, undefined, { most: 3 }),
  ],
  place: { id: c.place.id, name: c.place.name, state: c.place.state ?? "", link: "/" + c.place.id },
  source: { name: c.source.publisher, url: c.source.url, page: `${publicBase}/${c.source.id}` },
  as_of: full(c.as_of),
});

const dbOf = (env: Databases, id: string): D1Database | undefined => env[`DB_${id.split("/")[0]}`];

/** What somebody typed, when it is about a council we hold. On a place's own page a question can leave the place out. */
const COMMON = new Set("city town county council board commission vote votes voted about that this with from what when".split(" "));
export async function inCouncil(env: Databases, q: string, at?: string, today?: string): Promise<Answer | undefined> {
  if (immediate(q) || (aboutCongress(q) && !councilRecord(q) && !bySeat(q))) return;
  let c = await askCouncil(env, q, today).catch(nothing);
  if (!c && at && councilRecord(q)) {
    const b = await open(env, at);
    c = b && (await council(dbOf(env, at), b.place, q, today).catch(nothing));
  }
  if (!c) return;
  const b = await open(env, c.place.id);
  if (!b) return;
  if (c.none) return unheard(c, b);
  // One vote can fit because it is the only one. The question named it when they share a word.
  const [d] = c.decisions ?? [];
  const words = new Set(q.toLowerCase().match(/[a-z]{4,}/g));
  const named = !d || !!d.title.toLowerCase().match(/[a-z]{4,}/g)?.some((w) => words.has(w) && !COMMON.has(w) && !c.place.name.toLowerCase().includes(w));
  const answer = drawn(c, b, !!c.exact && named);
  return c.assumed
    ? { ...answer, choose: [], instead: `This is ${c.place.name}, ${c.place.state}.` }
    : answer;
}

const ASKS: Record<string, string> = {
  minutes: "When does the council meet next?",
  council: "Who is on the council?",
  decisions: "What did the council split on?",
};
/** What stands at an address: /ca/fresno/ask/minutes, or one vote at /wi/milwaukee/ask/decisions/item-500394. */
async function heldAt(
  env: Databases,
  id: string,
  what: string,
  tail = "",
  today?: string,
): Promise<{ c: CouncilAnswer; b: Book } | undefined> {
  const ask = Object.hasOwn(ASKS, what) && ASKS[what];
  const db = dbOf(env, id);
  if (!ask || !db) return;
  const b = await open(env, id);
  if (!b) return;
  let c: CouncilAnswer | undefined;
  if (what === "decisions" && tail) c = await decisionOf(db, b.place, tail, today);
  else if (what === "council" && tail === "mayor") c = await council(db, b.place, "Who is the mayor?", today);
  else if (what === "council" && tail) {
    const row = await db
      .prepare("SELECT text FROM entries WHERE government_id=? AND record='officials' AND id=?")
      .bind(id, tail)
      .first<{ text: string }>();
    c = row ? await council(db, b.place, `How did council member ${row.text} vote?`, today) : undefined;
  } else if (!tail) {
    c = await council(db, b.place, ask, today);
    if (what === "decisions" && c && !c.decisions?.length)
      c = await council(db, b.place, "What did the council decide last?", today);
  }
  return c && !c.none ? { c, b } : undefined;
}
export async function councilAt(...[env, id, what, tail, today]: Parameters<typeof heldAt>) {
  const held = await heldAt(env, id, what, tail, today);
  return held && drawn(held.c, held.b, !!tail);
}

/** The councils of a few places, for the page of an address: when each meets next, and who is on it. The ones we don't keep are left out. */
export async function councilsOf(env: Databases, places: { id: string; name: string; kind: string }[], today?: string) {
  const found = await Promise.all(
    places.map(async (place) => {
      const db = dbOf(env, place.id);
      if (!db) return;
      const [when, who] = await Promise.all(
        [ASKS.minutes, ASKS.council].map((q) => council(db, place, q, today).catch(() => undefined)),
      );
      const said = when ?? who;
      const m = when?.meetings?.find((x) => x.agenda);
      const names = who?.members?.map(({ name, seat }) => ({ name, seat }));
      const ended = names?.length && who?.ended && { ended: who.ended.terms };
      if (!said || !(m || names?.length)) return;
      const next = m && { date: m.date, agenda: m.agenda === "out", url: m.url, ...(m.time && { time: m.time }), ...(said.by_agendas && { by_agendas: true }) };
      return [
        place.id,
        { who: whose(said), ...(next && { meets: next }), ...(names?.length && { names }), ...ended },
      ] as const;
    }),
  );
  return new Map(found.filter((f) => f !== undefined));
}

const plain = (s = "") => s.replaceAll("**", "");
const CITED = "council:";
/** The same answers for search and fetch, which want a list of titles and then one text. */
export async function citedCouncil(env: Databases, q: string) {
  const a = await inCouncil(env, q);
  if (!a?.link) return;
  const own = a.more.filter((m) => /\/ask\/(?:minutes|council|decisions)\b/.test(m.link ?? ""));
  return [
    { question: a.question, link: a.link, say: [a.word, a.say, a.line].filter(Boolean).join(" ") },
    ...own.map((m) => ({ question: m.question, link: m.link!, say: m.say })),
  ].map(({ question, link, say }) => ({
    id: CITED + link,
    title: question,
    question,
    url: publicBase + link,
    ...(say && { answer: plain(say) }),
  }));
}
export async function councilText(env: Databases, id: string) {
  const [, place, what, tail] = /^council:\/([a-z]{2}\/[a-z0-9-]+)\/ask\/([a-z]+)(?:\/([a-z0-9-]+))?$/.exec(id) ?? [];
  const held = place && (await heldAt(env, place, what, tail));
  if (!held) return;
  const { has: _, exact: __, ...said } = held.c;
  return {
    id,
    title: drawn(held.c, held.b, !!tail).question,
    url: publicBase + id.slice(CITED.length),
    text: JSON.stringify(said),
  };
}
