import { cardFor } from "./cards";
import { publicBase } from "./config";
import type { Databases } from "./data";
import { ask, enough, asked, type Miss } from "./live";
import { missing, open, spot, statewide, titled } from "./next";
import { askFor, listed, nameOf } from "./wanted";

/** The request a tool is answering. The address only meets Cloudflare's limiter. */
export type Visit = { ctx: ExecutionContext; address: string };

function help(id: string, name: string, record?: string) {
  const ask = record ? askFor(record) : "";
  const line = id === "us" ? "add my town’s public records" : ask ? `add ${ask} for ${name}` : "add " + name;
  return {
    paste: `Help me ${line} to civic.sh. Start here: ${publicBase}/start`,
    keep_going: `Help build civic.sh. Take whatever is needed most, and keep going until I stop you. Start here: ${publicBase}/start`,
    next: `${publicBase}/next/${id}${record && record !== "payments" ? "/" + record : ""}`,
    send: `${publicBase}/send?place=${id}&record=${record ?? "RECORD"}&link=OFFICIAL_ADDRESS`,
  };
}

/** Three things this place still needs, and what an agent does to add one. */
export async function wantedHere(env: Databases, { ctx }: Visit, id: string) {
  const place = await spot(env.DB_us, id);
  if (!place || id === "us") return;
  const [mine, list, holds, counts] = await Promise.all([
    missing(env, place, place.home),
    listed(env.ASSETS, place.state),
    open(env, ctx),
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

/** Two sentences for a record we don't hold: what is missing and where the official page is, then how to add it. */
export async function notHere(env: Databases, { ctx, address }: Visit, miss: Miss) {
  const place = await spot(env.DB_us, miss.place);
  if (!place) return;
  ctx.waitUntil(ask(env, address, miss));
  const { squares } = await cardFor(env.ASSETS, miss.place);
  const item = (await missing(env, place, place.home)).find((i) => i.record === miss.record);
  const how = help(place.id, titled(place), miss.record);
  const page = !item?.where
    ? ""
    : item.known === "none"
      ? `, and nobody has found the page, so start at its own site, ${item.where}`
      : (squares as Record<string, { own?: string }>)[miss.record]?.own === "link"
        ? `, but the official page is ${item.where}`
        : `, but a machine found this page, which nobody has checked: ${item.where}`;
  const add =
    miss.record === "payments"
      ? `Payment lists can hold private names, so only maintainers load them, but you can send the official page with ${how.send}`
      : `To add it, read ${publicBase}/start and open ${how.next}, which holds it for you while you work`;
  return {
    say: `For ${titled(place)}, civic.sh doesn’t have ${miss.record === "budget" ? "the budget" : askFor(miss.record) || nameOf(miss.record)} yet${page}. ${add}.`,
    help: how,
  };
}
