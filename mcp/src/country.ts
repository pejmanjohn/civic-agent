import type { Databases } from "./data.ts";
import { opening, stateSays, storySays } from "../../site/src/country/unsettled.ts";
import { UserError } from "./errors.ts";
import { normalize, weak, type Place } from "./lookup.ts";
import { pages } from "./routes.ts";
import { published } from "./wanted.ts";
import { nothing } from "./steady.ts";

/** An answer about the whole country, and where it keeps its line about each place. */
type Told = {
  slug: string;
  question: string;
  answer: string;
  here: {
    id: string;
    question: string;
    kinds: string[];
    held: Record<string, string[]>;
    states: Record<string, string>;
  }[];
};
type Kept = { document: { summary: Record<string, unknown> } & Record<string, unknown> } & Record<
  "body" | "outside" | "notes",
  unknown[][] | null
>;

// People ask for these in other words than the page's own question.
const other: Record<string, RegExp> = {
  "is-my-town-shrinking":
    /\b(?:shrinking|losing people|population (?:loss|decline|growth|change|grow\w*|shr\w+|drop\w*|fall\w*)|(?:grow|growing|shrink|bigger|smaller)\b.*\b(?:town|city|county|place)|(?:town|city|county|place)\b.*\b(?:grow|growing|grown|shrink|smaller|bigger))\b/,
  "fewer-students":
    /\b(?:(?:losing|lost|fewer|gain\w*|more) (?:students|kids|pupils)|enrollment\b.*\b(?:grow\w*|shrink\w*|drop\w*|fall\w*|fell|down|up|declin\w*|chang\w*)|(?:grow\w*|shrink\w*|drop\w*|declin\w*|chang\w*)\b.*\benrollment)\b/,
  "are-students-doing-better":
    /\b(?:students|kids|schools?|scores?)\b.*\b(?:doing better|getting better|improv\w*|learning more|paying off|worth it)\b/,
  "what-cities-spend-most-on":
    /\bspends? (?:the )?most(?: of)?(?: its| the| my| our)?(?: money)? on\b|\b(?:biggest|largest) (?:bill|expense|cost)s?\b|\bwhere does (?:my|our|the) (?:city|town|county)[’']?s? money go\b/,
  "special-districts-where-i-live":
    /\bhow many (?:local )?(?:governments|taxing (?:districts|bodies)|special districts|public bodies)\b|\bspecial districts?\b/,
};
const filler = new Set(
  "about are been country does doing from have how into is it its many more most much my national not now of our people place really the they united states usa was what when where which who why with year years".split(
    " ",
  ),
);
const bare = (text: string) =>
  new Set(
    normalize(text)
      .split(" ")
      .filter((w) => w.length > 2 && !weak.has(w) && !filler.has(w))
      .map((w) => w.replace(/(?:ing|s)$/, "")),
  );

const all = (assets: Fetcher) => published<Told[]>(assets, "/national/index.json", []);

/** The page about the country that fits a question, with its line about the place when it has one. `named` holds the
    words that were the place's name. */
export async function countryAnswer(assets: Fetcher, query: string, place?: Place, named: string[] = []) {
  const said = normalize(query);
  const names = new Set([...named, place?.name ?? ""].flatMap((n) => normalize(n).split(" ")));
  const asked = [...bare(query)].filter((w) => !names.has(w));
  const fits = (a: Told) => {
    const slug = a.slug.slice(3);
    if (other[slug]?.test(said)) return 100;
    const own = bare(a.question + " " + slug.replaceAll("-", " "));
    const hits = asked.filter((w) => own.has(w)).length;
    return hits >= 2 && hits >= asked.length * 0.7 ? hits : 0;
  };
  const [best] = (await all(assets))
    .map((a) => ({ a, score: fits(a) }))
    .filter((x) => x.score)
    .sort((x, y) => y.score - x.score);
  if (!best) return;
  const { slug, question, answer, here } = best.a;
  return {
    id: "answer:" + slug,
    slug,
    question,
    answer: storySays(slug, answer),
    page: pages.answer(slug.slice(3), "us"),
    here: place && !NOT_BY_PLACE.has(slug) ? await line(assets, here, place) : undefined,
  };
}

/** Its lines name what single places spent, from a file that nobody checks place by place. The answer about the place itself says what
    is known, so that one comes instead. See site/src/country/unsettled.ts. */
const NOT_BY_PLACE = new Set(["us/what-cities-spend-most-on"]);
async function line(assets: Fetcher, blocks: Told["here"], place: Place) {
  const state = place.id.split("/")[0];
  for (const block of blocks) {
    if (place.id === state) {
      if (block.states[state]) return plain(block, place, stateSays(block.id, block.states[state]));
      continue;
    }
    const firsts = block.held[state];
    if (!firsts) continue;
    const part = Math.max(
      0,
      firsts.findLastIndex((first) => first <= place.id),
    );
    const { rows } = await published(assets, `/data/your-place/${block.id}/${state}-${part}.json`, {
      rows: [] as { id: string; say: string }[],
    }).catch((error) => (nothing(error), { rows: [] }));
    const row = rows.find((r) => r.id === place.id);
    if (row) return plain(block, place, row.say);
  }
}
/** The site prints the words between ** marks in blue, and "Yes" below the page's own question. Here somebody may have
    asked it the other way around, so the question comes along. */
function plain({ question }: Told["here"][number], place: Place, say: string) {
  const said = say.replaceAll("**", "");
  return /^(?:yes|no|not|about)\b/i.test(said) ? question.replace("{place}", place.name) + " " + said : said;
}

/** One answer in full, or one piece of it, in the shape of Washington's. */
export async function countryDocument(env: Databases, slug: string, part?: string, number?: string) {
  if (!(await all(env.ASSETS)).some((a) => a.slug === slug))
    throw new UserError("Unknown answer. Use the exact id from search.");
  const kept = await published<Kept | undefined>(
    env.ASSETS,
    "/national/" + slug.slice(3) + ".json",
    undefined,
  );
  const piece = part === undefined ? undefined : kept?.[part as "body"]?.[Number(number) - 1];
  if (!kept || (part !== undefined && !piece))
    throw new UserError("Unknown answer. Use the exact id from search.");
  const { summary, ...detail } = kept.document;
  summary.answer = storySays(slug, String(summary.answer));
  if (Array.isArray(detail.body)) detail.body = opening(slug, detail.body);
  return {
    title: String(summary.question),
    url: pages.answer(slug.slice(3), "us"),
    text: JSON.stringify(piece ?? { ...summary, ...detail }),
  };
}
