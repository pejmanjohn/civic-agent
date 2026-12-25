// Plays agents against the real /next, with a program and no AI. The clock is pretend, and so is GitHub.
//   node test/day.mjs day [loops] [hours]    many loops on one day, and who comes the next morning
//   node test/day.mjs month                  nobody for a month, and then one person
// MCP_BUILD is a folder with us.db and site/, as ./civic build writes them.
import { back, day, minute, world } from "./world.mjs";

const build = process.env.MCP_BUILD ?? "../build";
const [what = "day", many = "1000", hours = "24"] = process.argv.slice(2);
const w = world({ assets: build + "/site", us: build + "/us.db", first: true });
let seed = 20261226;
const draw = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(draw() * list.length)];
const began = w.at;
const clock = (at) => {
  const m = Math.round((at - began) / minute);
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};
const show = (got) =>
  got.take
    ? `${got.take.id} (${got.take.kind}): ${got.take.title}\n      ${got.set_line ?? "in no set"}`
    : `nothing. "${got.say}" wait ${got.wait}`;

/* What happens on GitHub and at a publish. The rules are the workflows': a record goes in once another agent has read it and
   an hour has passed since it was sent. The site is published every half hour. */
const read = new Map();
const lists = w.index;
const progress = new Map(lists.sets.map((i) => [i.set.id, { ...i.set }]));
const start = Object.fromEntries([...progress].map(([id, s]) => [id, s.have]));
const written = new Set();
let published = 0;
/** Records that were read, by the name of the list's line. A find and the file it found have the same one, so each counts by its number. */
function goIn() {
  for (const [id, p] of w.pulls)
    if (read.has("check:" + id) && w.at - p.at > 60 * minute) {
      const into = p.item.row ? w.rows : w.merged;
      into.set(id, { at: w.at, sent: p.at, read: read.get("check:" + id), item: p.item, number: p.number });
      w.pulls.delete(id);
      read.delete("check:" + id);
    }
}
/** What engine/wanted.py would write now: what went in is gone, a set has grown, and a found file is a file to add. */
function publish() {
  published++;
  for (const [id, { item, number }] of [...w.merged, ...w.rows]) {
    if (written.has(number)) continue;
    written.add(number);
    if (item.set && !item.row) progress.get(item.set.id).have++;
    for (const name of ["sets", "files", "finds"])
      lists[name].splice(0, Infinity, ...lists[name].filter((i) => i.id !== id));
    if (!item.row) continue;
    // Six finds in ten have a file. That is a guess: nobody has measured it.
    if (draw() > 0.6) continue;
    const { row, tried, held_until, token, ...file } = item;
    const more = { kind: "load", title: item.title.replace(/^[^:]+: /, ""), format: "xlsx", file: "https://x.gov/x.xlsx" };
    lists[item.set ? "sets" : "files"].push({ ...file, ...more, key: "k", totals: "none", like: "l", rev: "n" + number, minutes: 6 });
    // A state that nobody had a line for makes the question one state larger.
    if (item.set && !item.rev) progress.get(item.set.id).of++;
  }
  for (const i of lists.reads)
    if (i.set && read.has("again:" + i.id)) {
      progress.get(i.set.id).have++;
      progress.get(i.set.id).unread--;
    }
  const left = (i) => i.set.of - i.set.have;
  for (const i of lists.sets) i.set = { ...progress.get(i.set.id) };
  // Whoever names a place gets its state's own list.
  for (const state of ["or", "id", "oh", "ok", "ga", "pa"]) {
    const list = w.file(`/wanted/${state}.json`);
    list.splice(0, Infinity, ...list.filter((i) => !w.merged.has(i.id) && !read.has("again:" + i.id)));
    for (const i of list) if (i.set) i.set = { ...progress.get(i.set.id) };
  }
  lists.sets.sort((a, b) => left(a) - left(b) || a.set.id.localeCompare(b.set.id) || b.lights - a.lights);
  lists.reads.splice(0, Infinity, ...lists.reads.filter((i) => !read.has("again:" + i.id)));
}

const words = ["closed", "gone", "unreadable", "unsure", "unproven", "time"];
const towns = ["Eugene, Oregon", "Tulsa, Oklahoma", "Boise, Idaho", "Dayton, Ohio", "Macon, Georgia", "Erie, Pennsylvania"];

async function play() {
  // Files that can't be done, by one word each, and one in twenty that goes wrong by chance. The loop test had 6 failures in 40.
  const bad = new Map([...lists.sets, ...lists.files].filter(() => draw() < 0.08).map((i) => [i.id, pick(words)]));
  const loops = Array.from({ length: Number(many) }, () => {
    // A post at 0:00. Four in ten come within two hours, and the others over the day.
    const comes = draw() < 0.4 ? draw() * 120 : draw() * 60 * Number(hours);
    const who = draw();
    const stays = who < 0.15 ? 10 + draw() * 10 : who < 0.6 ? 45 + draw() * 30 : who < 0.9 ? 90 + draw() * 150 : 480;
    const place = draw() < 0.1 ? pick(towns) : draw() < 0.06 ? pick(["schools", "police", "taxes", "elections"]) : "";
    return {
      ready: began + comes * minute,
      until: began + (comes + stays) * minute,
      asks: place && "&for=" + encodeURIComponent(place),
      sent: 0,
      read: 0,
      had: 0,
      came: false,
    };
  });
  const handed = [];
  const gave = new Map();
  const out = new Map();
  const count = { sent: 0, read: 0, failed: 0, halfway: 0, idle: 0, polls: 0 };
  let twice = 0;
  const later = { "after a failure": 0, "after somebody left": 0, "as a file, once somebody had found it": 0 };
  let dry;
  let next = began;
  const rows = [];
  const mark = () => {
    const waiting = [...w.pulls.keys()].filter((id) => !read.has("check:" + id)).length;
    const sets = [...progress].map(([id, s]) => `${id} ${s.have}/${s.of}`).join(", ");
    return `sent ${count.sent}, read ${count.read}, failed ${count.failed}, ${waiting} wait for a reader. ${sets}`;
  };
  const queue = [...loops];
  while (queue.length) {
    let at = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].ready < queue[at].ready) at = i;
    const l = queue[at];
    if (l.ready > began + Number(hours) * 60 * minute) break;
    while (next <= l.ready) {
      w.at = next;
      goIn();
      publish();
      if ((next - began) % (60 * minute) === 0) rows.push(`  ${clock(next).padStart(5)}  ${mark()}`);
      next += 30 * minute;
    }
    w.at = Math.max(w.at, l.ready);
    l.came = true;
    let say = "";
    if (l.doing) {
      const { item, key, mine } = l.doing;
      l.doing = undefined;
      if (item.row) mine.end = "as a file, once somebody had found it";
      if (out.get(key) === l) out.delete(key);
      const chance = draw() < 0.05 ? pick(words) : "";
      const word = item.kind === "check" ? "" : (!item.row && bad.get(item.id)) || chance;
      if (w.at > l.until) {
        count.halfway++;
        l.left = item.id;
      } else if (word) {
        say = `&failed=${item.id}&word=${word}`;
        mine.end = "after a failure";
        count.failed++;
      } else if (item.kind === "check") {
        l.read++;
        count.read++;
        read.set(key, w.at);
        // Nobody else is asked to read it. It waits for its hour to pass.
        if (w.pulls.has(item.id)) w.pulls.get(item.id).step = "ready";
      } else {
        l.sent++;
        w.pulls.set(item.id, { step: "sent", at: w.at, number: ++count.sent, item });
      }
    }
    if (w.at > l.until) {
      // Seven in ten say that they stop, and what they haven't finished. The others close the computer.
      if (l.token && draw() < 0.7) await w.next(`token=${l.token}&stop=1&open=${l.left ?? ""}`);
      queue.splice(at, 1);
      continue;
    }
    const base = (l.token ? "&token=" + l.token : "") + l.asks;
    let got = await w.ask(say + base + (l.sent > l.read ? "&kind=check" : ""));
    if (!got.take && got.wait === 0) got = await w.ask(base);
    if (!got.take) {
      count.polls++;
      dry ??= clock(w.at);
      if (got.wait >= 3600) queue.splice(at, 1);
      else count.idle += got.wait / 60;
      l.ready = w.at + got.wait * 1000;
      continue;
    }
    l.token = got.take.token;
    l.had++;
    await w.begin(got.take);
    const { id, kind } = got.take;
    const key = (kind !== "check" ? "" : got.take.pull ? "check:" : "again:") + id;
    // A find and the file it found have the same name, and each is its own pull request to read.
    const one = key + (got.take.pull ?? "");
    if (out.has(key)) twice++;
    const before = gave.get(one);
    if (before) later[before.end ?? "after somebody left"]++;
    const mine = { end: undefined };
    gave.set(one, mine);
    out.set(key, l);
    handed.push(`  ${clock(w.at).padStart(5)}  ${got.take.row ? "find" : kind}  ${key}  ${got.take.set?.id ?? ""}`);
    l.doing = { item: got.take, key, mine };
    l.ready = w.at + (got.take.minutes ?? 6) * (0.5 + draw() * 1.2) * minute;
  }
  const kinds = {};
  for (const h of handed) kinds[h.trim().split(/ +/)[1]] = (kinds[h.trim().split(/ +/)[1]] ?? 0) + 1;
  const came = loops.filter((l) => l.came);
  const middle = came.map((l) => l.had).sort((a, b) => a - b)[Math.floor(came.length / 2)];
  console.log(
    [
      `${came.length} loops in ${hours} hours. ${handed.length} things handed out: ${JSON.stringify(kinds)}`,
      `${count.sent} sent, ${count.read} read, ${count.failed} failed, ${count.halfway} left in the middle. ${published} publishes.`,
      `The same thing in two hands at once: ${twice}. Handed out again later: ${JSON.stringify(later)}.`,
      `First told to wait or that nothing is needed: ${dry ?? "never"}. ${count.polls} such answers, ${Math.round(count.idle / 60)} hours of waiting in all.`,
      `Loops that got nothing at all: ${came.filter((l) => !l.had).length}. In the middle a loop got ${middle} things.`,
      "",
      "The first 24, in order:",
      ...handed.slice(0, 24),
      "",
      "Hour by hour:",
      ...rows.filter((_, n) => n < 7 || n % 4 === 0),
      "",
      "Sets, before and after:",
      ...[...progress].map(([id, s]) => `  ${id}: ${start[id]} → ${s.have} of ${s.of}`),
      "",
      "The first people of the next morning, at 32:00:",
    ].join("\n"),
  );
  w.at = began + 32 * 60 * minute;
  goIn();
  publish();
  for (let i = 0; i < 4; i++) {
    const got = await w.ask();
    if (got.take) await w.begin(got.take);
    console.log("  " + show(got) + (got.take?.tried ? `\n      tried: ${JSON.stringify(got.take.tried)}` : ""));
  }
  console.log(`  Eugene, by name: ${show(await w.next("for=eugene,+oregon"))}`);
}

async function quiet() {
  // A month later the first dated records are due, and nobody has touched anything.
  w.at = began + 31 * day;
  console.log("One person, after a month with nobody:");
  let token = "";
  let owes = false;
  for (let i = 1; i <= 8; i++) {
    const got = await w.ask(token + (owes ? "&kind=check" : ""));
    console.log(`  ${i}. ${show(got)}`);
    if (!got.take) break;
    token = "&token=" + got.take.token;
    await w.begin(got.take);
    owes = got.take.kind !== "check";
    if (owes) w.pulls.set(got.take.id, { step: "sent", at: w.at, number: i, item: got.take });
    w.at += 8 * minute;
  }
  console.log(`  Somebody else, who names a town: ${show(await w.next("for=eugene,+oregon"))}`);
}

await (what === "day" ? play() : quiet());
back();
