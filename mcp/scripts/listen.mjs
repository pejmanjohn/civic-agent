// Learns from ways/*.tsv which words go with which subject, and writes src/listen.json. npm run listen
//   ways/numbers.tsv  subject <tab> a way to ask for a number we have
//   ways/things.tsv   subject <tab> a way to ask for something that src/unheld.ts knows we don't have
//   ways/other.tsv    none <tab> something that belongs to nobody here
//                     - <tab> not a number we have, whatever it is
//                     ~police <tab> narrower than the number for the police, which is only near it
// It is a table of weights, one for each piece of a word and subject, fitted so that the written questions come out right
// (softmax regression). The same lines give the same file on the same machine. `--check` says if the file is older than the lines.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { numberOf, pieces, wordsOf } from "../src/listen.ts";
import { isWord } from "../src/evidence.ts";
import { signs } from "../src/meanings.ts";

const here = new URL("../", import.meta.url);
const OUT = new URL("src/listen.json", here);
// ways/help.tsv: danger, partner, despair, child, old or need <tab> a message of somebody who needs help tonight, and
// harmless <tab> a question in the same words. src/alarm.ts hears them with what is learned from these.
const ALARM = new URL("src/alarm.json", here);
const FILES = ["ways/numbers.tsv", "ways/things.tsv", "ways/other.tsv"];
/** Whoever asks about these can be in need, so they teach neither side. */
const NEAR =
  /^(?:housing-help|food-help|elder-abuse|child-support|eviction|benefits|medicaid|tenant|power-bill|police-report|drugs|court|~.*)$/;
/** Names of cities, towns and counties, from the registry. A town that stands in a message means nothing, so it is taken out
    before anything is learned. And a name alone, such as Hurt or Cold Spring, is no message. */
const names = () =>
  readdirSync(new URL("../registry/", here))
    .filter((f) => /^[a-z]{2}\.csv$/.test(f))
    .sort()
    .flatMap((f) => {
      const [head, ...rows] = readFileSync(new URL("../registry/" + f, here), "utf8").trimEnd().split("\n");
      const at = head.split(",").indexOf("name");
      return rows
        .map((row) => row.split(",")[at]?.replace(/^"|"$/g, ""))
        .filter(Boolean)
        .map((name) => [name, f.slice(0, 2)]);
    });
/** The messages, each three times, and every second one of the ordinary questions. */
export const alarmLines = (help = linesOf("ways/help.tsv"), all = names()) => {
  const towns = new Set(all.map(([name]) => wordsOf(name).join(" ")).filter((n) => n.length > 3 && !isWord(n)));
  const bare = (text) => {
    const words = wordsOf(text);
    for (let i = 0; i < words.length; i++)
      for (const n of [3, 2, 1])
        if (towns.has(words.slice(i, i + n).join(" "))) {
          words.splice(i, n);
          i--;
          break;
        }
    return signs(words.join(" ")).join(" ");
  };
  return [
    ...FILES.flatMap(linesOf)
      .filter(([id]) => !NEAR.test(id))
      .filter((_, i) => i % 2 === 0)
      .map(([, text]) => ["none", bare(text)]),
    ...all
      .filter((_, i) => i % 23 === 0)
      .flatMap(([name, state], i) => [["none", signs(i % 2 ? name : `${name}, ${state}`).join(" ")]]),
    ...help.flatMap(([need, text]) => Array(3).fill([need === "harmless" ? "none" : need, bare(text)])),
  ];
};
const FOR_ALARM = ["ways/help.tsv", "src/meanings.ts"];
export const alarmFrom = () => madeFrom(FOR_ALARM);
export const linesOf = (file) =>
  readFileSync(new URL(file, here), "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => line.split("\t"));
export const madeFrom = (more = []) => {
  const hash = createHash("sha256");
  for (const file of [...FILES, ...more, "scripts/listen.mjs", "src/listen.ts"])
    hash.update(readFileSync(new URL(file, here)));
  return hash.digest("hex").slice(0, 16);
};

const ROUNDS = 25;
const SEEDS = [7, 1234, 99991];
const STEP = 0.5;
/** Pulls every weight towards nothing, so that a word seen once doesn't decide. */
const CALM = 1e-4;
/** How sure it is to be of a number that is only near what somebody asked. */
const NEARLY = 0.3;
/** A weight smaller than this changes no answer, and leaving it out makes the file a tenth as large. */
const FAINT = 0.6;

/** `lines` are [subject, question]. Used by the check that hides a part of the lines from it. */
export function learn(lines, numbers) {
  const subjects = [...new Set(lines.map(([id]) => id).filter((id) => !/^(?:-|none|~.*)$/.test(id)))].concat(
    "none",
  );
  const S = subjects.length;
  const open = subjects.map((id) => !numbers.has(id));
  const read = lines.map(([, text]) => pieces(wordsOf(text)));
  const seen = new Map();
  for (const line of read) for (const piece of line.keys()) seen.set(piece, (seen.get(piece) ?? 0) + 1);
  const index = new Map();
  for (const [piece, n] of seen) if (n > 1) index.set(piece, index.size);
  const rare = Float64Array.from([...index.keys()], (piece) => Math.log(lines.length / seen.get(piece)));
  const examples = read.map((line) => {
    const list = [...line]
      .filter(([piece]) => index.has(piece))
      .map(([piece, x]) => [index.get(piece), x * rare[index.get(piece)]]);
    const size = Math.sqrt(list.reduce((a, [, x]) => a + x * x, 0)) || 1;
    return list.map(([i, x]) => [i, x / size]);
  });
  /** One learning, which takes the lines in an order of its own. */
  const once = (seed) => {
    const weight = new Float32Array(index.size * S);
    const moved = new Float32Array(index.size * S).fill(1e-6);
    const lean = new Float64Array(S);
    const order = examples.map((_, i) => i);
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < ROUNDS; round++) {
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      for (const k of order) {
        const says = Float64Array.from(lean);
        for (const [i, x] of examples[k]) for (let s = 0; s < S; s++) says[s] += weight[i * S + s] * x;
        const most = Math.max(...says);
        let all = 0;
        for (let s = 0; s < S; s++) all += says[s] = Math.exp(says[s] - most);
        const id = lines[k][0];
        let free = 0;
        for (let s = 0; s < S; s++) {
          says[s] /= all;
          if (open[s]) free += says[s];
        }
        for (let s = 0; s < S; s++) {
          const rest = open[s] ? says[s] / free : 0;
          const should =
            id === "-"
              ? rest
              : id[0] === "~"
                ? subjects[s] === id.slice(1)
                  ? NEARLY
                  : (1 - NEARLY) * rest
                : +(subjects[s] === id);
          const off = says[s] - should;
          if (Math.abs(off) < 1e-3) continue;
          lean[s] -= STEP * 0.01 * off;
          for (const [i, x] of examples[k]) {
            const at = i * S + s;
            const slope = off * x + CALM * weight[at];
            moved[at] += slope * slope;
            weight[at] -= (STEP * slope) / Math.sqrt(moved[at]);
          }
        }
      }
    }
    return { weight, lean };
  };
  // Three of them, and the middle of what they found. One alone answers a doubtful question another way each time a line is added.
  const all = SEEDS.map(once);
  const middle = (of, make) => make.from(of[0], (_, i) => of.reduce((a, w) => a + w[i], 0) / of.length);
  const weight = middle(
    all.map((a) => a.weight),
    Float32Array,
  );
  const lean = middle(
    all.map((a) => a.lean),
    Float64Array,
  );
  return pack({ subjects, numbers, index, rare, weight, lean });
}

const text = (array) => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString("base64");
function pack({ subjects, numbers, index, rare, weight, lean }) {
  const S = subjects.length;
  // What a piece says for all subjects alike changes nothing, so the middle of its weights is taken as nothing.
  for (let i = 0; i < index.size; i++) {
    const row = weight.subarray(i * S, (i + 1) * S);
    const middle = Float32Array.from(row).sort()[S >> 1];
    for (let s = 0; s < S; s++) row[s] -= middle;
  }
  const rarest = 255 / Math.max(...rare);
  const step = 127 / weight.reduce((a, w) => Math.max(a, Math.abs(w)), 0);
  const rows = new Map();
  for (const [piece, i] of index) {
    const list = [];
    for (let s = 0; s < S; s++) {
      const w = weight[i * S + s];
      if (Math.abs(w) >= FAINT && Math.round(w * step)) list.push([s, Math.round(w * step)]);
    }
    if (list.length) rows.set(numberOf(piece), [Math.round(rare[i] * rarest), list]);
  }
  const keys = Uint32Array.from(rows.keys()).sort();
  const from = new Uint32Array(keys.length + 1);
  const flat = [];
  keys.forEach((key, i) => {
    from[i] = flat.length;
    flat.push(...rows.get(key)[1]);
  });
  from[keys.length] = flat.length;
  return {
    subjects,
    numbers: subjects.filter((id) => numbers.has(id)),
    rarest: +rarest.toFixed(6),
    step: +step.toFixed(6),
    lean: Array.from(lean, (x) => +x.toFixed(5)),
    pieces: text(keys),
    rare: text(Uint8Array.from(keys, (key) => rows.get(key)[0])),
    from: text(from),
    subject: text(Uint8Array.from(flat, ([s]) => s)),
    weight: text(Int8Array.from(flat, ([, w]) => w)),
  };
}

export const written = () => {
  const [numbers, things, other] = FILES.map(linesOf);
  return { lines: [...numbers, ...things, ...other], numbers: new Set(numbers.map(([id]) => id)) };
};

if (import.meta.main) {
  const made = madeFrom();
  if (process.argv.includes("--check")) {
    const now = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")).made : "";
    if (now !== made) {
      console.error("src/listen.json is older than what it learns from. Run: npm run listen");
      process.exit(1);
    }
  } else {
    const say = (lines, result) =>
      console.log(
        `${lines.length} lines, ${result.subjects.length} subjects, ${Math.round(JSON.stringify(result).length / 1000)} KB`,
      );
    const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")).made : "";
    if (old !== made) {
      const { lines, numbers } = written();
      const result = learn(lines, numbers);
      writeFileSync(OUT, JSON.stringify({ made, ...result }) + "\n");
      say(lines, result);
    }
    const messages = alarmLines();
    const heard = learn(messages, new Set());
    writeFileSync(ALARM, JSON.stringify({ made: alarmFrom(), ...heard }) + "\n");
    say(messages, heard);
  }
}
