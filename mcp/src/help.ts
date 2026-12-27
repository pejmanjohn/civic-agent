import { open } from "./book.ts";
import { cardFor } from "./cards.ts";
import { publicBase } from "./config.ts";
import { stillTheirs, withoutLost, type Databases } from "./data.ts";
import { ask, enough, asked, type Miss } from "./live.ts";
import { missing, open as holding, spot, statewide, titled, type Spot } from "./next.ts";
import { doorOf, spokenDoor } from "./offices.ts";
import { ANY, KEEP, promptFor } from "../../site/src/country/words.ts";
import { askFor, listed, nameOf } from "./wanted.ts";

/** The request a tool is answering. The address only meets Cloudflare's limiter. */
export type Visit = {
  ctx: ExecutionContext;
  address: string;
  /** Says if this address may still run something that reads many places. Without an answer, nothing like that runs. */
  analysis: () => Promise<boolean>;
  /** Counts an error that isn't the caller's, and lets the rest of the answer go on. */
  failed?: (error: unknown) => void;
};

export const askLine = (id: string, name: string, record?: string, words?: string) =>
  help(id, name, record, words);
function help(id: string, name: string, record?: string, words?: string) {
  const ask = words ?? (record ? askFor(record) : "");
  return {
    // The site prints the same line. It only looks, and it asks before it sends anything.
    paste: id === "us" ? ANY : promptFor(name, ask),
    keep_going: KEEP,
    next: `${publicBase}/next/${id}${record && record !== "payments" ? "/" + record : ""}`,
    send: `${publicBase}/send?place=${id}&record=${record ?? "RECORD"}&link=OFFICIAL_ADDRESS`,
  };
}

/** The place as it is in the list, without a website that somebody else has by now: its own, or its state's. */
async function known(env: Databases, id: string): Promise<Spot | undefined> {
  const place = await spot(env.DB_us, id);
  if (!place) return;
  const home = place.home && (await withoutLost(env, { id: place.state, website: place.home })).website;
  return withoutLost(env, { ...place, home });
}
/** Three things this place still needs, and what an agent does to add one. */
export async function wantedHere(env: Databases, { ctx }: Visit, id: string) {
  const place = await known(env, id);
  if (!place || id === "us") return;
  const [mine, list, holds, counts] = await Promise.all([
    missing(env, place, place.home),
    listed(env.ASSETS, place.state),
    holding(env, ctx),
    asked(env, ctx),
  ]);
  const files = await statewide(env, place, list, mine);
  const times = (i: { id: string; asked: number }) => counts.find((a) => a.id === i.id)?.times ?? i.asked;
  mine.sort((a, b) => times(b) - times(a));
  const chosen = [...files.slice(0, place.id === place.state ? 3 : 1), ...mine].filter(
    (i, n, all) => all.findIndex((x) => x.id === i.id) === n,
  );
  return {
    wanted: chosen.slice(0, 3).map((i) => {
      const now = holds(i);
      return {
        id: i.id,
        title: i.title,
        why: i.why,
        where: i.where,
        known: i.known,
        ...(i.lights > 1 && { lights: i.lights }),
        ...(times(i) >= enough && { asked_in_30_days: times(i) }),
        ...(now ? { state: now.step, since: now.since } : { state: "nobody has it" }),
      };
    }),
    help: help(id, titled(place)),
  };
}

/** What offices.ts calls the thing that a whole record is. */
const thing: Record<string, string> = {
  budget: "budget",
  officials: "council",
  laws: "decisions",
  meetings: "minutes",
  elections: "results",
  audits: "audit",
  lawsuits: "lawsuits",
  taxes: "tax-rate",
  spending: "spending",
  payments: "vendors",
};
const gaps: Record<Gap, string> = {
  congress: "congress",
  "home tax": "home-tax-rules",
  "sales tax": "sales-tax",
  mayor: "council",
};
/** Who has a record that we don't: the official page we know, or whoever a row of offices.ts names. */
async function holder(env: Databases, place: Spot, record: string, page: string, sure: boolean, about?: Gap) {
  if (page && sure) return `The official record is at ${page}.`;
  const b = await open(env, place.id);
  if (!b) return "";
  const door = await doorOf(
    env,
    b,
    about ? gaps[about] : (thing[record] ?? record),
    record,
    "We don’t know who has it.",
  );
  return [
    page && `A machine found this page, and nobody has opened it yet: ${page}.`,
    spokenDoor(door),
    record === "audits" &&
      place.id !== place.state &&
      "Places that spend a lot of federal money file their audit with the Federal Audit Clearinghouse: https://www.fac.gov.",
    about === "mayor" && place.kind === "county" && "Most counties are led by an elected board, not a mayor.",
  ]
    .filter(Boolean)
    .join(" ");
}
/** What a question is about, when that is narrower than a record. */
export type Gap = "congress" | "home tax" | "sales tax" | "mayor";

/** For a record we don't hold: that we don't, who does, and only then how to add it. An agent can stop looking here. */
export async function notHere(env: Databases, { ctx, address }: Visit, miss: Miss, about?: Gap) {
  const place = await known(env, miss.place);
  if (!place) return;
  ctx.waitUntil(ask(env, address, miss));
  const { squares } = await cardFor(env.ASSETS, miss.place);
  const item = (await missing(env, place, place.home)).find((i) => i.record === miss.record);
  const link = (squares as Record<string, { own?: string }>)[miss.record]?.own === "link";
  const page = item && item.known !== "none" ? item.where : "";
  const what =
    about === "home tax"
      ? "We don’t have the rules for taxing homes in"
      : about === "sales tax"
        ? "We don’t have the sales tax rate of"
        : about === "congress"
          ? "We can’t say yet which member of Congress serves"
          : miss.record === "officials"
            ? "We don’t know yet who holds office in"
            : miss.record === "budget"
              ? "We don’t have the budget of"
              : place.kind === "state" && miss.record === "laws"
                ? "We don’t have the votes on bills in the legislature of"
                : miss.record === "laws"
                  ? "We don’t have votes in public meetings in"
                  : `We don’t have ${askFor(miss.record) || nameOf(miss.record)} for`;
  const add =
    miss.record === "payments"
      ? "Lists of payments can hold private names, so only maintainers add them."
      : item?.easy
        ? "A program can bring it in from the place’s own meeting system, in minutes. An agent only has to start it. The line to paste is in help."
        : "Anyone can add it. The line to paste is in help.";
  return {
    say: `${what} ${titled(place)}. ${await holder(env, place, miss.record, page, link, about)} ${add}`,
    look_for: item?.notes,
    help: help(place.id, titled(place), miss.record),
  };
}
