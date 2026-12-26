import { NEXT } from "../../site/src/country/seats.ts";
import { next, options, placeOf, type Answer } from "./answer.ts";
import { open } from "./book.ts";
import { publicBase } from "./config.ts";
import { aboutCongress, congress, day, list } from "./congress.ts";
import type { Databases } from "./data.ts";
import { asksHowTheyVoted } from "./find.ts";
import { askLine } from "./help.ts";
import { asksVotes, finder, inLegislature, legislature } from "./legislature.ts";
import { normalize, type Place } from "./lookup.ts";
import { closest, linkTo } from "./straight.ts";
import { nothing } from "./steady.ts";

/* The people who are elected for a place, in the question box: how they voted in Congress, and who sits in the state's
   legislature. The records and the rules are in congress.ts and legislature.ts, which find_data uses too. Here they are cut
   to a word and a sentence. */

const possessive = (name: string) => name + (name.endsWith("s") ? "’" : "’s");
const count = (n: number) =>
  "no one two three four five six seven eight nine".split(" ")[n] ?? n.toLocaleString("en-US");

const upper = (s: string) => s[0].toUpperCase() + s.slice(1);

async function which(env: Databases, places: Place[], subject: string, say: string): Promise<Answer> {
  return {
    kind: "choose",
    question: "Which place do you mean?",
    say,
    choose: await options(env, places.slice(0, 6), (id) => linkTo(id, subject)),
    more: [],
  };
}

/* How they voted */

type Vote = {
  chamber: "House" | "Senate";
  date: string;
  question: string;
  result: string;
  url: string;
  members?: { name: string; vote: string; note?: string }[];
  vote?: string;
};
type Missed = { name: string; missed: number; of: number };
type Told = {
  clarify?: string;
  alternatives?: Place[];
  record?: string;
  place?: { id: string; name: string };
  as_of?: string;
  bill?: { bill?: string; name: string; law?: string };
  matters?: unknown[];
  not_held?: true;
  votes?: Vote[];
  answers?: { member: { name: string }; not_held?: true; votes?: Vote[]; missed?: Missed; term_ended?: string }[];
  missed?: Missed[];
  last_congress?: true;
};

const SIDE: Record<string, string> = { yes: "Yes.", no: "No.", present: "Present.", absent: "Didn’t vote." };
const DID: Record<string, string> = {
  yes: "voted yes",
  no: "voted no",
  present: "voted present",
  absent: "didn’t vote",
};
const cut = (s: string, most: number) =>
  s.length <= most ? s : s.slice(0, most).replace(/[\s,;]+\S*$/, "") + "…";
/** What was voted on, as people call it: "the Laken Riley Act". A yes to set a thing aside is a vote against it, so a vote
    that wasn't simply to pass it keeps the words of its question. */
function thing({ question }: Vote) {
  const [, passed] = /^(?:Pass|Accept the \w+'s changes to) (?:H|S)\.[\w. ]*?\d+, (.+)$/.exec(question) ?? [];
  if (passed && !/President's veto/.test(question)) {
    // "With more changes, by adopting H.Res. 1689," says how the House did it, and not to what.
    const what = passed.replace(/^with (?:more |further )?changes, (?:by adopting [\w. ]*\d+, )?/i, "");
    const name = what.replace(/^the /i, "").split(/, (?=(?:to|an?|which|as) )/)[0];
    if (/\bAct\b/.test(name)) return `the ${name}`;
    return cut(name.replace(/^which would cancel/, "canceling"), 90);
  }
  const [, again] = /^Pass (?:H|S)\.[\w. ]*?\d+ over the President's veto, ([^,]+)/.exec(question) ?? [];
  if (again) return `passing the ${again} over the President’s veto`;
  const [, who] = /^Confirm (.+?), of /.exec(question) ?? [];
  return who ? `confirming ${who}` : `the question “${cut(question, 90)}”`;
}
/** "Passed, 263 yes to 156 no." without how many were away. */
const outcome = (v: Vote) => /^[^.]+\./.exec(v.result)?.[0] ?? "";
const when = (v: Vote) => `in the ${v.chamber} on ${day(v.date)}`;

/** What each of them did in one vote: a word when all did the same. */
function together(v: Vote): Pick<Answer, "word" | "say"> | undefined {
  const cast = (v.members ?? []).filter((m) => DID[m.vote]);
  if (!cast.length) return;
  const sides = [...new Set(cast.map((m) => m.vote))];
  if (sides.length === 1 && cast.length < 5) {
    const names = `**${list(cast.map((m) => m.name))}**`;
    return {
      word: SIDE[sides[0]],
      say:
        cast.length === 1
          ? `That was ${possessive(names)} vote ${when(v)}.`
          : `That goes for ${names} ${when(v)}.`,
    };
  }
  const said = sides.map((side) => {
    const them = cast.filter((m) => m.vote === side);
    return `${them.length < 4 ? `**${list(them.map((m) => m.name))}**` : `**${them.length}** of them`} ${DID[side]}`;
  });
  return { say: `${list(said)} ${when(v)}.` };
}
/** The newest vote of each chamber. */
const newest = (votes: Vote[]) =>
  votes.filter((v, i) => votes.findIndex((x) => x.chamber === v.chamber) === i);

const HOUSES = "The U.S. House and the U.S. Senate";
const source = (url = "https://clerk.house.gov/Votes") => ({
  name: HOUSES,
  url,
  page: publicBase + "/us/laws-congress",
});

/** "How did Marcy Kaptur vote" names a member, and congress() finds out if it does. */
const NAMED =
  /\bcongress\b|\b(?:did|does|has|have|do)\b.*\bvote[ds]?\b|\bvotes?\b.*\b(?:miss\w*|skip\w*)\b|\b(?:miss\w*|skip\w*)\b.*\bvotes?\b/i;
const COMMON =
  /^(?:about|against|bills?|congress\w*|delegates?|does|from|have|house|laws?|members?|pass(?:ed)?|people|represent\w*|resolution|senat\w*|states?|that|their|this|vote[ds]?|voting|what|when|which|with|your|lately|recently|last)$/;
/** Whether the title of a vote has a word of the question. A vote can also be about it only in its summary. */
const names = (q: string, v: Vote) => {
  const title = normalize(v.question);
  return normalize(q)
    .split(" ")
    .some((w) => w.length > 3 && !COMMON.test(w) && title.includes(w.slice(0, 6)));
};
/** People don't say "appropriations". The No New Burma Funds Act has the word "fund" in it and funds no government. */
const inItsWords = (q: string) =>
  q.replace(
    /\b(?:fund(?:ing|ed)?|keep(?:ing)?) (?:the |our )?(?:government|govt)(?: open| funded)?\b|\b(?:government|govt) (?:funding|shut ?down)(?: bill| vote)?\b|\bshut ?down\b|\b(?:spending|budget|funding) (?:bill|act|deal|package|thing|law|vote)\b/gi,
    "continuing appropriations",
  );
export async function votedInCongress(env: Databases, q: string, here?: string): Promise<Answer | undefined> {
  if (!asksHowTheyVoted(q) && !aboutCongress(q) && !NAMED.test(q)) return;
  const look = async (text: string) =>
    (await congress(env.DB_us, inItsWords(text)).catch(nothing)) as Told | undefined;
  let said = await look(q);
  // "How did my representative vote", on the page of a place.
  if (here && said && !said.place && !said.answers && /\b(?:my|our)\b/i.test(q))
    said = await look(`${q} in ${here}`);
  if (said?.clarify && asksHowTheyVoted(q) && said.alternatives?.length)
    return which(env, said.alternatives, "congress", "Each has its own members of Congress.");
  if (said?.record !== "laws" && !said?.not_held) return;
  const b = said.place && (await open(env, said.place.id));
  const place = b && placeOf(b);
  const base = { more: b ? next(b, "congress", "level") : [], ...(place && { place }) };
  const [person] = said.answers ?? [];
  const spoke = said.last_congress ? "represented" : "represent";
  const them = person ? person.member.name : b ? `the people who ${spoke} ${b.name}` : "Congress";
  if (said.not_held || person?.not_held)
    return {
      kind: "missing",
      question: person || b ? `That vote by ${them}` : "That vote in Congress",
      say: "We don’t have a vote in Congress by that name.",
      missing: {
        record: "",
        who: HOUSES,
        url: source().url,
        note: "We have the votes that decided something, from January 2025 on.",
        ask: "",
      },
      ...base,
    };
  const newer = person?.term_ended
    ? `${possessive(person.member.name)} term ended on ${day(person.term_ended)}. We can’t say yet who holds the seat now.`
    : said.last_congress
      ? `A new Congress began on ${day(NEXT.from)}. We don’t have its members or votes yet.`
      : "";
  const asOf = said.as_of && { as_of: day(said.as_of) };
  const away = person ? person.missed && [person.missed] : said.missed;
  if (away?.length && /\bmiss|\battend|\bskip/i.test(q)) {
    const [first] = away;
    return {
      kind: "answer",
      question: away[1]
        ? `How many votes have the people who ${spoke} ${b!.name} missed?`
        : `How many votes has ${first.name} missed?`,
      say: away[1]
        ? `${list(away.slice(0, 4).map((a) => `${a.name} missed **${a.missed}**`))}.`
        : `**${first.missed}** of the ${first.of} votes in Congress that we have.`,
      line: "Since January 2025. Only votes that decided something are counted.",
      ...(newer && { cannot: newer }),
      source: source(),
      ...asOf,
      ...base,
    };
  }
  const votes = (person?.votes ?? said.votes ?? []).map((v) =>
    person && v.vote ? { ...v, members: [{ name: person.member.name, vote: v.vote }] } : v,
  );
  const fitting = votes.filter((v) => names(q, v));
  const [v] = said.bill || !fitting.length ? votes : fitting;
  if (!v) return;
  const several = said.matters?.length ?? (said.bill || person || b ? 0 : new Set(votes.map(thing)).size);
  const instead =
    several > 1
      ? fitting.length
        ? `${count(several)} votes fit. This is the newest.`
        : `${count(several)} votes are about this in part. This is the newest.`
      : said.bill && !fitting.length && !/\d/.test(q)
        ? "This is the closest vote we have."
        : undefined;
  if (!person && !b) {
    const both = newest(votes.filter((x) => thing(x) === thing(v)));
    const became = said.bill?.law && !/^Failed/.test(outcome(v));
    return {
      kind: "answer",
      ...(instead && { instead: upper(instead) }),
      question: became ? `Did Congress pass ${thing(v)}?` : `How did Congress vote on ${thing(v)}?`,
      ...(became && { word: "Yes." }),
      say: `${both
        .map((x) => {
          const [, yes, no] = /(\d+) yes to (\d+) no/.exec(x.result) ?? [];
          return yes ? `The ${x.chamber} voted **${yes} to ${no}** on ${day(x.date)}` : "";
        })
        .filter(Boolean)
        .join(". ")}.`,
      line: [
        became ? `It is ${said.bill!.law}.` : outcome(v),
        "Add a town, and we’ll say how its members of Congress voted.",
      ].join(" "),
      source: source(v.url),
      ...base,
    };
  }
  const about = said.bill ? newest(votes) : [v];
  const each = about.map(together).filter((x) => x !== undefined);
  if (!each.length) return;
  const [one] = each;
  const lately = !said.bill && !said.matters && !person;
  const note = about.flatMap((x) => x.members ?? []).find((m) => m.note);
  return {
    kind: "answer",
    question: lately
      ? `How did the people who ${spoke} ${b!.name} last vote in Congress?`
      : `How did ${them} vote on ${thing(v)}?`,
    ...(instead && { instead: upper(instead) }),
    ...(each.length === 1 && one.word
      ? one
      : { say: each.map((x) => (x.word ? sentence(x) : x.say)).join(" ") }),
    line: [lately ? `It was on ${thing(v)}.` : "", outcome(v)].filter(Boolean).join(" "),
    ...((note || newer) && { cannot: [note && `${note.name}: ${note.note}`, newer].filter(Boolean).join(" ") }),
    source: source(v.url),
    ...asOf,
    ...base,
  };
}
/** The word and its sentence as one, for two chambers beside each other. */
const sentence = ({ word, say }: Pick<Answer, "word" | "say">) =>
  say
    .replace(/^That was (.*)(?:’s|’) vote /, (_, name) => `${name} ${DID[sideOf(word!)]} `)
    .replace(/^That goes for (.*?\*\*) /, (_, names) => `${names} ${DID[sideOf(word!)]} `);
const sideOf = (word: string) => Object.keys(SIDE).find((k) => SIDE[k] === word)!;

/* Who sits in the state's legislature */

const ID = "legislature";
const body = (id: string, state: string) =>
  id.startsWith("dc") ? "the D.C. Council" : `the ${state} legislature`;

/** The answer at /id/boise/ask/legislature, for a place and for a whole state. */
export async function legislatureAt(env: Databases, id: string): Promise<Answer | undefined> {
  const b = await open(env, id);
  if (!b || !["city", "town", "county", "school", "state"].includes(b.kind)) return;
  const place = placeOf(b)!;
  const [state] = id.split("/");
  const theirs = body(state, place.state);
  const link = linkTo(id, ID);
  const plain = (name = "") => name.replace(/ "[^"]+"/, "");
  const [said, near] = await Promise.all([
    inLegislature(env, b.place),
    closest(env, id, "congress", b.system.split(" ")[0]),
  ]);
  const base = {
    more: [
      ...(near ? [{ question: near.question, say: near.say, link: near.link }] : []),
      ...next(b, "congress", "level"),
    ],
    place,
    link,
    picture: "/card" + link + ".png",
  };
  if (!said) {
    return {
      kind: "missing",
      question: b.kind === "state" ? `Who sits in ${theirs}` : `Who represents ${b.name} in ${theirs}`,
      say: `We don’t have the members of ${theirs}.`,
      missing: {
        record: "officials",
        who: upper(theirs),
        url: finder(state),
        page: "Find your legislators",
        note: "Which members are yours depends on where you live.",
        ask: askLine(state, place.state, "officials").paste,
      },
      ...(near && {
        near: {
          question: near.question,
          ...(near.word && { word: near.word }),
          say: near.say,
          ...(near.line && { line: near.line }),
          link: near.link,
        },
      }),
      ...base,
    };
  }
  const chambers = said.chambers.map((c) => ({
    ...c,
    short: c.chamber
      .replace(new RegExp(`^${place.state} (?:State )?`), "")
      .replace("House of Representatives", "House"),
    members: (c.members ?? []) as { name?: string; seat?: string; share_of_land?: string }[],
  }));
  const about = {
    source: {
      name: upper(theirs),
      url: said.look_up.state_legislators,
      page: `${publicBase}/${state}/officials-legislature`,
    },
    as_of: day(said.as_of),
    ...base,
  };
  // New members start after an election, and a list can be older than they are.
  const late = /New members started on [^.]*?, \d{4}/.exec(said.summary)?.[0];
  const old = late && `${late}, and we don’t have all of them yet.`;
  if (b.kind === "state") {
    const [first, ...rest] = said.summary.split(/(?<=\.) (?=The )/);
    return {
      kind: "answer",
      question: `Who sits in ${theirs}?`,
      say: first.replace(/\d+(?= seats)/, "**$&**"),
      line:
        old ||
        rest
          .filter((x) => x.includes(" seats"))
          .join(" ")
          .replace(/ That is as of .*/, ""),
      ...about,
    };
  }
  const question = `Who represents ${b.name} in ${theirs}?`;
  const split = Math.max(
    ...chambers.map((c) => new Set(c.members.map((m) => m.seat?.replace(/, .*/, ""))).size),
  );
  if (split > 1)
    return {
      kind: "answer",
      question,
      say: `It depends on the address. ${b.name} is split between **${count(split)}** districts.`,
      line: old || "Type a street address in the box, and we’ll say who it is.",
      cannot: chambers
        .map(
          (c) =>
            `${c.short}: ${c.members
              .slice(0, 12)
              .map((m) => `${plain(m.name)} (${m.seat}, ${m.share_of_land} of the land)`)
              .join(", ")}.`,
        )
        .join(" "),
      ...about,
    };
  return {
    kind: "answer",
    question,
    // Whoever stands first in the sentence is drawn larger than the others, so the chamber does.
    say: chambers
      .map(
        (c) =>
          `In the ${c.short}: **${list(c.members.map((m) => (m.name === "Empty seat" ? "an empty seat" : plain(m.name))))}**.`,
      )
      .join(" "),
    line: [chambers[0]?.members[0]?.seat?.replace(/, .*/, "") + ".", old].filter(Boolean).join(" "),
    ...about,
  };
}

/** The same from what somebody typed. A district or a member that they name is answered by itself. */
export async function asksLegislature(env: Databases, q: string, here?: string): Promise<Answer | undefined> {
  let said = await legislature(env, q);
  const text = normalize(q);
  const meant =
    said && "clarify" in said
      ? (said.alternatives ?? []).filter((p) => text.includes(normalize(p.name)))
      : [];
  // On a place's own page, a question that names no place is about that one.
  if (said && "clarify" in said && !meant.length && here) said = await legislature(env, `${q} ${here}`);
  if (!said) return;
  if ("clarify" in said)
    return which(
      env,
      meant,
      ID,
      "Every state has its own legislature, and who is yours depends on where you live.",
    );
  const { id } = said.place;
  const whole = await legislatureAt(env, id);
  if (!whole || whole.kind === "missing") return whole;
  const theirs = body(id, whole.place!.state);
  if (asksVotes(q))
    return {
      kind: "missing",
      question: `How the members of ${theirs} voted`,
      say: `We don’t have votes in ${theirs}.`,
      missing: { record: "", who: upper(theirs), url: whole.source!.url, ask: "" },
      near: {
        question: whole.question,
        say: whole.say,
        ...(whole.line && { line: whole.line }),
        source: whole.source,
        as_of: whole.as_of,
        link: whole.link!,
      },
      more: whole.more,
      place: whole.place,
    };
  if ("members" in said && said.members?.length) {
    const [first] = said.summary.split(/ (?=That is as of )/);
    const [one] = said.members;
    const { link: _, picture: __, line: ___, ...rest } = whole;
    return {
      ...rest,
      question: /\b(?:district|ward) \d/i.test(q)
        ? `Who represents ${one.seat!.replace(/, .*/, "")} in ${theirs}?`
        : `Which seat does ${one.name} hold in ${theirs}?`,
      say: first,
    };
  }
  return whole;
}
