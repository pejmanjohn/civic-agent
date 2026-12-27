import assert from "node:assert/strict";
import { test } from "node:test";
import { url } from "./client.mjs";
import { liveDb } from "./live-db.mjs";
import { back, day, minute, world } from "./world.mjs";
import { needed, order } from "../src/keep.ts";
import { file } from "../src/live.ts";
import { resting } from "../src/tried.ts";
import { brings } from "../src/wanted.ts";

const first = (list, n = 1) => list.slice(0, n).map((i) => i.id);
/** Every loop starts with this one gone, so the next one is what a test is about. */
const without = (t, w, ...names) => {
  for (const name of names) {
    const was = w.index[name].splice(0);
    t.after(() => w.index[name].push(...was));
  }
};
/** One loop: what it was given last, and how it asks again. */
const loop = (w) => {
  const l = {
    async ask(query = "") {
      l.got = await w.ask((l.token ? "&token=" + l.token : "") + query);
      l.token ??= l.got.take?.token;
      return l.got.take;
    },
  };
  return l;
};

test("200 agents until nothing is needed: nothing twice, and reading keeps up", async (t) => {
  t.after(back);
  const w = world({ first: true });
  let seed = 11;
  const draw = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const loops = Array.from({ length: 200 }, (_, n) => ({ ready: w.at + n * 3000, had: [], sent: 0, read: 0 }));
  const began = w.at;
  const out = new Map();
  let number = 0;
  let twice = 0;
  let most = 0;
  let polls = 0;
  const kinds = {};
  while (loops.some((l) => !l.over)) {
    assert.ok(w.at - began < day, "still going after a day");
    // Everything happens in the order of the clock: agents that finish, and agents that ask.
    const l = loops.filter((x) => !x.over).sort((a, b) => a.ready - b.ready)[0];
    w.at = Math.max(w.at, l.ready);
    let query = "";
    if (l.doing) {
      const { id, kind, key } = l.doing;
      l.doing = undefined;
      out.delete(key);
      if (draw() < 0.08) query = "&failed=" + id + "&word=unsure";
      else if (kind === "check") {
        l.read++;
        if (w.pulls.has(id)) {
          w.merged.set(id, { at: w.at, read: w.at });
          w.pulls.delete(id);
        }
      } else {
        l.sent++;
        w.pulls.set(id, { step: "sent", at: w.at, number: ++number });
      }
    }
    if (l.token) query += "&token=" + l.token;
    let got = await w.ask(query + (l.sent > l.read ? "&kind=check" : ""));
    if (!got.take && got.wait === 0) got = await w.ask(query);
    if (!got.take) {
      polls++;
      if (got.wait >= 3600) l.over = true;
      l.ready = w.at + got.wait * 1000;
      continue;
    }
    l.token = got.take.token;
    await w.begin(got.take);
    const { id, kind } = got.take;
    const key = (kind !== "check" ? "" : got.take.pull ? "check:" : "again:") + id;
    assert.ok(!l.had.includes(key), "the same thing twice for one agent: " + key);
    assert.ok(kind !== "check" || !l.had.includes(id), "an agent was handed its own record to read");
    if (out.has(key) || (kind !== "check" && (w.pulls.has(key) || w.merged.has(key)))) twice++;
    out.set(key, l);
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    l.had.push(key);
    l.doing = { id, kind, key };
    l.ready = w.at + (3 + draw() * 9) * minute;
    most = Math.max(most, [...w.pulls.values()].filter((p) => p.step === "checked").length);
  }
  t.diagnostic(
    `${JSON.stringify(kinds)} over ${((w.at - began) / 3600000).toFixed(1)} pretend hours. ${twice} duplicates. ` +
      `${w.merged.size} read, ${w.pulls.size} still waiting, ${most} at the worst moment. Told ${polls} times that there is nothing.`,
  );
  assert.equal(twice, 0);
  assert.ok(w.pulls.size < 40, "too many still wait for a reader: " + w.pulls.size);
  assert.ok(w.merged.size > 400);
});

test("the order is the one in registry/order.json, and moving a line there moves it here", async (t) => {
  t.after(back);
  const w = world();
  assert.deepEqual([...order].sort(), ["again", "asked", "confirms", "due", "files", "finds", "first", "reads", "sets"]);
  const { due, sets, files, finds } = w.index;
  due.push({ ...files.at(-1), id: "id/boise/budget", kind: "update", set: undefined });
  const got = async (...gone) => {
    without(t, w, ...gone);
    return (await w.ask()).take.id;
  };
  assert.equal(await got(), "id/boise/budget");
  due.pop();
  assert.equal(await got(), first(sets)[0]);
  const was = [...order];
  order.splice(0, order.length, "files", ...was.filter((l) => l !== "files"));
  assert.equal(await got(), first(files)[0]);
  order.splice(0, order.length, ...was);
  // Without sets and files there is nothing left whose file is hard to read, so the finds come.
  const find = first(finds)[0];
  assert.equal(await got("sets", "files"), find);
});

test("in eight minutes there is a council's calendar, and neither its members nor its votes", async (t) => {
  t.after(back);
  const w = world();
  // A list from an older build says three minutes for votes.
  const votes = { ...w.index.sets[0], id: "or/eugene/laws", place: "or/eugene", record: "laws", kind: "confirm", minutes: 3, file: "" };
  without(t, w, "due", "sets", "files", "finds", "confirms", "reads");
  const { confirm } = w.file("/wanted/about.json");
  const pages = {
    "or/eugene": "https://eugene-or.legistar.com/Calendar.aspx",
    "tx/marfa": "https://www.cityofmarfa.example/AgendaCenter",
    "or/lane-county": "https://pub-lanecounty.escribemeetings.com/",
  };
  Object.assign(confirm, pages);
  w.index.confirms.push(...Object.keys(pages));
  t.after(() => {
    w.index.confirms.splice(0);
    for (const id of Object.keys(pages)) delete confirm[id];
  });
  w.index.sets.push(votes);
  t.after(() => w.index.sets.splice(w.index.sets.indexOf(votes), 1));
  // Two newcomers at the same moment: the second gets another council while the first is at work.
  const [early, late] = [loop(w), loop(w)];
  assert.deepEqual([(await early.ask("&minutes=8")).id, (await late.ask("&minutes=8")).id], ["tx/marfa/meetings", "or/eugene/meetings"]);
  assert.equal(await loop(w).ask("&minutes=8"), null);
  for (const one of [early, late]) await w.next("token=" + one.token + "&stop=1");
  const l = loop(w);
  const got = [];
  while (await l.ask("&minutes=8")) got.push(l.got.take);
  assert.deepEqual(got.map((i) => i.id), ["tx/marfa/meetings", "or/eugene/meetings"]);
  assert.ok(got.every((i) => i.kind === "confirm" && i.minutes === 3 && i.where === pages[i.place]));
  assert.deepEqual([got[1].title, got[1].why], ["When Eugene’s council meets", "When does Eugene’s council meet next, and what is on its agenda?"]);
  // With more time its members come, and the votes, and only where the system knows them. Nobody is told to believe the names unseen.
  const all = loop(w);
  const more = [];
  while (await all.ask()) more.push(all.got.take);
  assert.deepEqual(more.map((i) => i.id).sort(), ["or/eugene/laws", "or/eugene/officials"]);
  const members = more.find((i) => i.record === "officials");
  assert.deepEqual([members.minutes, members.title], [10, "Who sits on Eugene’s council"]);
  assert.match(members.notes, /against the council's own page/);
});

test("which councils a program can bring in is told by the page", () => {
  assert.deepEqual(brings("https://phoenix.legistar.com/Calendar.aspx"), ["meetings", "officials", "laws"]);
  assert.deepEqual(brings("https://www.co.pierce.wa.us/AgendaCenter"), ["meetings"]);
  for (const page of ["", "no address", "https://pub-x.escribemeetings.com/", "https://legistar.com.example.org/x", "https://x.gov/AgendaCenters"])
    assert.deepEqual(brings(page), [], page);
});

test("a set says how far it is, and the one nearest to its answer comes first", async (t) => {
  t.after(back);
  const w = world();
  without(t, w, "due");
  const left = (i) => i.set.of - i.set.have;
  const sets = w.index.sets;
  assert.ok(sets.every((i, n) => !n || left(sets[n - 1]) <= left(i)));
  const got = await w.ask();
  const { title, have, of } = got.take.set;
  assert.match(title, /\?$/);
  // Whoever comes back with a token gets the state's own list.
  const { set } = w.file(`/wanted/${got.take.place}.json`).find((i) => i.id === got.take.id);
  const line = async (had, unread, all = of) => {
    Object.assign(set, { have: had, unread, of: all });
    const again = await w.next("token=" + got.take.token);
    Object.assign(set, { have, unread: got.take.set.unread, of });
    return again.set_line;
  };
  const start = `“${title}” We need ${of} states to answer that. `;
  const { name } = got.place;
  assert.equal(await line(0, 0), start + `None is in yet, and ${name} is the first.`);
  assert.equal(await line(1, 0), start + `1 is in, and ${name} makes 2.`);
  assert.equal(await line(3, 1), start + `4 are in, and ${name} makes 5.`);
  assert.match(await line(9, 0, 10), /9 are in, and .+ is the last\.$/);
  // What somebody sent is on the way, so the next one isn't told the same number.
  w.pulls.set(got.take.id, { step: "sent", at: w.at, number: 1 });
  w.at += 7 * minute;
  const soon = await w.ask();
  assert.equal(soon.take.set.coming, 1);
  assert.match(soon.set_line, new RegExp(` ${have + got.take.set.unread} are in and 1 on the way, and .+ makes ${have + got.take.set.unread + 2}\\.$`));
  w.pulls.clear();
  // One that went in and was read counts at once, and not only after the next publish.
  w.merged.set(got.take.id, { at: w.at, read: w.at });
  w.at += 7 * minute;
  const next = await w.ask();
  assert.deepEqual([next.take.set.id, next.take.set.have], [got.take.set.id, have + 1]);
  // One that nobody has read yet is in, and isn't done.
  w.merged.set(next.take.id, { at: w.at });
  w.at += 7 * minute;
  const third = (await w.ask()).take.set;
  assert.deepEqual([third.have, third.unread], [have + 1, got.take.set.unread + 1]);
});

test("what fails rests for a day, never comes back to the same agent, and is a question after two with one word", async (t) => {
  t.after(back);
  const w = world();
  without(t, w, "due", "finds", "confirms", "reads");
  const id = "mn/spending-jobs";
  // Everything else is gone, so this one is what everybody would get.
  for (const list of ["sets", "files"]) {
    const was = w.index[list].splice(0);
    t.after(() => w.index[list].splice(0, Infinity, ...was));
    w.index[list].push(...was.filter((i) => i.id === id));
  }
  const [a, b, c, d] = [loop(w), loop(w), loop(w), loop(w)];
  assert.equal((await a.ask()).id, id);
  // It wasn't given to this one, so it can say nothing about it.
  await w.next("token=aaaaaaaaaaaa&failed=" + id + "&word=gone");
  assert.equal(w.live.prepare("SELECT count(*) n FROM tried").get().n, 0);
  await w.begin(a.got.take);
  w.at += 8 * minute;
  assert.equal(await a.ask(`&failed=${id}&word=unproven`), null);
  w.at += 8 * minute;
  assert.equal(await b.ask(), null);
  w.at += day - 90 * minute;
  assert.equal(await b.ask(), null);
  w.at += 150 * minute;
  assert.equal(await a.ask(), null);
  const again = await b.ask();
  assert.deepEqual([again.id, again.kind, again.tried], [id, "load", [{ word: "unproven", times: 1, last: "2026-12-26" }]]);
  w.at += 8 * minute;
  assert.equal(await b.ask(`&failed=${id}&word=unproven`), null);
  w.at += 2 * day;
  const find = await c.ask();
  assert.deepEqual([find.id, find.kind, find.row], [id, "link", "registry/wanted/mn.csv"]);
  assert.match(find.title, /^How to read: /);
  assert.match(find.why, /our checker couldn’t prove it/);
  assert.equal(find.tried[0].times, 2);
  assert.match(c.got.then, /\.\/civic row mn\/spending-jobs --token /);
  // Two more, and nobody gets it until its line is better.
  w.at += 8 * minute;
  await c.ask(`&failed=${id}&word=time`);
  w.at += 2 * day;
  await d.ask();
  w.at += 8 * minute;
  await d.ask(`&failed=${id}&word=nonsense`);
  assert.deepEqual(
    w.live.prepare("SELECT word FROM tried ORDER BY day,word").all().map((r) => r.word),
    ["unproven", "unproven", "time", "other"],
  );
  w.at += 2 * day;
  assert.equal(await loop(w).ask(), null);
  const item = [...w.index.sets, ...w.index.files][0];
  const was = item.rev;
  // Without that it comes back after a week, as a question, because all four may have been one person.
  w.at += 7 * day;
  const later = (await w.ask()).take;
  assert.deepEqual([later.id, later.kind], [id, "link"]);
  w.at += 2 * 60 * minute;
  item.rev = "changed";
  const fresh = await loop(w).ask();
  item.rev = was;
  assert.deepEqual([fresh.id, fresh.kind, fresh.tried], [id, "load", undefined]);
});

test("a read that the lot replaced takes no room and rests for nobody", async (t) => {
  t.after(back);
  const w = world();
  w.pulls.set("or/bend/budget", { step: "checked", at: w.at, number: 11 });
  const l = loop(w);
  await l.ask();
  // A loop that reads one for each one it sends gives one back each time, because the lot chose another.
  let query = "&kind=check";
  for (let i = 0; i < 15; i++) {
    const read = await l.ask(query);
    assert.equal(read?.id, "or/bend/budget", "the " + (i + 1) + "th time");
    await w.begin(read);
    query = "&kind=check&drop=" + read.id;
  }
  assert.ok(await l.ask("&drop=or/bend/budget"));
  assert.equal(w.live.prepare("SELECT count(*) n FROM tried").get().n, 0);
  assert.equal((await w.ask("&kind=check")).take.id, "or/bend/budget");
});

test("a newer one that isn't out yet rests for a day, and for a week once two agents looked", async (t) => {
  t.after(back);
  const w = world();
  t.after(() => [w.index.due, w.index.dated].forEach((list) => list.splice(0)));
  without(t, w, "sets", "files", "finds", "dated", "reads");
  const old = { id: "id/boise/budget", place: "id/boise", record: "budget", kind: "update", title: "Boise’s budget", why: "", notes: "", format: "" };
  w.index.dated.push({ ...old, next: "2026-12-01" });
  const tried = () => w.live.prepare("SELECT count(*) n FROM tried").get().n;
  const skips = async () => {
    const l = loop(w);
    assert.equal((await l.ask()).id, old.id);
    w.at += 5 * minute;
    await l.ask("&skipped=" + old.id);
  };
  const free = async () => (await w.ask()).take?.id === old.id;
  await skips();
  assert.equal(await free(), false);
  w.at += day + 60 * minute;
  await skips();
  assert.equal(tried(), 2);
  w.at += 5 * day;
  assert.equal(await free(), false);
  w.at += 3 * day;
  const again = await loop(w).ask();
  assert.deepEqual([again.id, again.tried], [old.id, undefined]);
  // Our weekly job saw a newer one, so nobody can say that there is none.
  w.index.dated.splice(0);
  w.index.due.push(old);
  w.at += day;
  await skips();
  const still = await free();
  assert.deepEqual([tried(), still], [2, true]);
});

test("one person with many tokens can't shut a file away", async (t) => {
  t.after(back);
  const w = world();
  const id = w.index.sets[0].id;
  const [place, record] = [id.split("/")[0], id.split("/")[1]];
  const tried = () => w.live.prepare("SELECT count(*) n FROM tried").get().n;
  const once = async (wait) => {
    const { take } = await w.next(`for=${place}&record=${record}`);
    assert.equal(take.id, id);
    w.at += wait;
    assert.deepEqual(await w.next(`token=${take.token}&failed=${id}&word=gone`), { failed: id });
  };
  // Too soon to have found anything out.
  await once(20_000);
  assert.equal(tried(), 0);
  await once(3 * minute);
  assert.equal(tried(), 1);
  // Asking for it by name gives it again, and what goes wrong then doesn't count before the next day.
  for (let i = 0; i < 5; i++) await once(3 * minute);
  assert.equal(tried(), 1);
  w.at += day;
  assert.equal((await w.ask()).take.kind, "load");
  // A hold that ended says nothing any more, however often somebody repeats it.
  const late = loop(w);
  await late.ask();
  w.at += 100 * minute;
  for (let i = 0; i < 3; i++, w.at += day) await w.next(`token=${late.token}&keep=1&failed=${id}&word=gone`);
  assert.equal(tried(), 1);
  // Nor can one address say it about everything at once.
  let said = 0;
  w.env.ASKS.limit = async () => ({ success: said++ < 1 });
  const held = [];
  for (let i = 0; i < 5; i++) held.push((await w.ask()).take);
  w.at += 5 * minute;
  for (const i of held) await w.next(`token=${i.token}&keep=1&failed=${i.id}&word=gone`);
  assert.equal(tried(), 2);
});

test("one patient person can hold back twenty things and no more, and nothing real is forgotten", async (t) => {
  t.after(back);
  const w = world();
  const count = (sql) => w.live.prepare(`SELECT count(DISTINCT id) n FROM (${sql})`).get().n;
  const fail = async () => {
    const { take } = await w.ask();
    w.at += 2 * minute;
    await w.ask(`&token=${take.token}&failed=${take.id}&word=gone`);
  };
  // A new token each time, for two hours. After twenty the first ones are free again.
  for (let i = 0; i < 60; i++) await fail();
  assert.ok(count("SELECT id FROM tried") > 20);
  assert.equal(count(resting(0)), 20);
  // Somebody real comes an hour later. It is written down, it rests, and the next one hears of it.
  w.at += 60 * minute;
  const real = "mn/spending-jobs";
  const { take } = await w.next("for=mn&record=spending-jobs");
  w.at += 2 * minute;
  await w.next(`token=${take.token}&failed=${real}&word=unproven`);
  assert.equal(w.live.prepare(`SELECT count(*) n FROM (${resting(0)}) WHERE id=?`).get(real).n, 1);
  // What went wrong is read once a minute.
  w.at += 2 * minute;
  assert.equal((await w.next("for=mn&record=spending-jobs")).take.tried[0].word, "unproven");
  // The next day they say the same about all of them again. Twenty become questions, and the others stay files.
  const ready = [...w.index.sets, ...w.index.files].filter((i) => i.rev);
  w.live.exec("DELETE FROM tried");
  const say = w.live.prepare("INSERT INTO tried VALUES(?,?,?,'gone',?)");
  for (const i of ready) for (const n of [1, 2]) say.run(i.id, "loop" + n, "2026-12-2" + (n + 3) + "T10", i.rev);
  w.at += 2 * minute;
  const lists = async (sent) => {
    const said = { ...(await file(w.env, w.ctx)) };
    said.counts = { ...said.counts, sent_7d: sent };
    const { lists } = await needed(w.env, w.ctx, said, [], []);
    const files = [...lists.sets, ...lists.files].filter((i) => i.rev);
    assert.ok(files.every((i) => i.tried[0].times === 2));
    return ready.length - files.length;
  };
  assert.equal(await lists(0), 20);
  assert.equal(await lists(40), 30);
});

test("a file that somebody added under another name is closed as soon as GitHub says so", async (t) => {
  t.after(back);
  const w = world();
  without(t, w, "due");
  const [top] = w.index.sets;
  const add = (more) => w.pulls.set(top.place + "/results-other", { step: "checked", at: w.at, number: 1, ...more });
  add();
  assert.equal((await w.ask()).take.id, top.id);
  add({ wanted: top.id });
  w.at += 100 * minute;
  assert.notEqual((await w.ask()).take.id, top.id);
  // And the one who sent it isn't handed it to read.
  const l = loop(w);
  w.pulls.clear();
  w.at += 100 * minute;
  const mine = await l.ask();
  w.pulls.set(mine.place + "/audits-other", { step: "checked", at: w.at, number: 2, wanted: mine.id });
  w.at += 7 * minute;
  assert.equal((await l.ask("&kind=check")).pull, null);
});

test("an agent that brings nothing back runs out of room, and bringing things back makes room", async (t) => {
  t.after(back);
  const w = world();
  const first = await w.ask("");
  const token = "&token=" + first.take.token;
  const had = [first.take.id];
  for (let i = 0; i < 4; i++) had.push((await w.ask(token)).take.id);
  assert.equal(new Set(had).size, 5);
  const full = await w.ask(token);
  assert.deepEqual([full.take, full.wait], [null, 300]);
  // One let go is one more to take. It isn't the same one.
  const other = (await w.ask(token + "&skipped=" + had[0])).take.id;
  assert.ok(!had.includes(other));
  assert.equal((await w.ask(token)).take, null);
  // Somebody else can have what was let go.
  assert.equal((await w.ask("")).take.id, had[0]);
  // Three sent. Each frees its own place and earns one more.
  for (const id of had.slice(1, 4)) w.pulls.set(id, { step: "ready", at: w.at, number: 1 });
  w.at += 7 * minute;
  let more = 0;
  while ((await w.ask(token)).take) more++;
  assert.equal(more, 6);
});

test("a line that somebody made better isn't asked for again, and the file it leads to is", async (t) => {
  t.after(back);
  const w = world();
  without(t, w, "sets", "files");
  const [a, b] = first(w.index.finds, 2);
  assert.equal((await w.ask()).take.id, a);
  w.rows.set(a, { at: w.at });
  w.at += 100 * minute;
  assert.equal((await w.ask()).take.id, b);
  // The next publish has a file for it.
  w.index.files.push({ ...w.index.finds[0], kind: "load", known: "opened", row: undefined, file: "https://x.gov/x.csv", format: "csv" });
  const load = (await w.ask()).take;
  w.index.files.splice(0);
  assert.deepEqual([load.id, load.kind, load.row], [a, "load", undefined]);
});

test("when GitHub is silent, a copy from before this release still works", async (t) => {
  t.after(back);
  const w = world();
  const counts = { lit: 0, states: 0, sources: 0, people: 0, sent_7d: 0, merged_7d: 0, hours_to_merge: null };
  const old = { at: "2026-12-25T00:00:00Z", counts, now: [], new: [], fixed: [], readers_wanted: 0 };
  w.live.prepare("INSERT INTO kept VALUES('live',?,?)").run(JSON.stringify(old), old.at);
  globalThis.fetch = async () => ({ ok: false });
  assert.ok((await w.ask()).take);
  assert.ok((await w.next("for=eugene,+oregon")).take);
});

test("stopping lets go of everything at once", async (t) => {
  t.after(back);
  const w = world();
  const { token, id } = (await w.ask()).take;
  await w.begin({ id, token });
  for (let i = 0; i < 2; i++) await w.ask("&token=" + token);
  assert.deepEqual(await w.next(`token=${token}&stop=1`), { stopped: 3 });
  assert.deepEqual(await w.next(`token=${token}&stop=1`), { stopped: 0 });
  assert.equal(w.live.prepare("SELECT count(*) n FROM holds WHERE at>0").get().n, 0);
  assert.equal((await w.ask()).take.id, id);
  // What was sent a moment ago isn't on GitHub yet. Whoever stops says what is still open, and the rest stays theirs.
  const l = loop(w);
  const sent = await l.ask();
  const open = await l.ask();
  assert.deepEqual(await w.next(`token=${l.token}&stop=1&open=${open.id}`), { stopped: 1 });
  assert.equal((await w.ask()).take.id, open.id);
  assert.notEqual((await w.ask()).take.id, sent.id);
  const one = (await w.next()).take;
  assert.deepEqual(await w.next(`token=${one.token}&stop=1`), { stopped: 1 });
});

test("what nobody begins is free for others after 15 minutes, and still counts for the loop that had it", async (t) => {
  t.after(back);
  const w = world();
  const first = (await w.ask("")).take;
  const token = "&token=" + first.token;
  const had = [first.id];
  for (let i = 0; i < 4; i++) had.push((await w.ask(token)).take.id);
  assert.equal((await w.begin({ id: had[1], token: first.token })).begun, had[1]);
  w.at += 16 * minute;
  assert.equal((await w.ask(token)).take, null);
  assert.equal((await w.ask("")).take.id, had[0]);
  // The one that was begun stays theirs for 90 minutes.
  const next = (await w.ask("")).take.id;
  assert.equal(next, had[2]);
  w.at += 75 * minute;
  assert.ok((await w.ask(token)).take);
});

test("a town's own record is handed out when a neighbor sent its page, and what is closed is thrown out", async (t) => {
  t.after(back);
  const w = world();
  without(t, w, "due", "sets", "files", "finds", "confirms", "reads");
  const [link, given] = ["links VALUES(?,?,?,'2026-12-25',0)", "given VALUES(?,?,?,'')"].map((into) => w.live.prepare("INSERT INTO " + into));
  const add = (place, page) => (link.run(place, "budget", page), given.run(place, "budget", w.at));
  // This one came in since, so nobody has to open the page.
  add("id/boise", "https://www.idaho.gov/boise");
  add("id/riggins", "https://www.idaho.gov/riggins");
  const got = (await w.ask()).take;
  assert.deepEqual([got.id, got.known, got.where], ["id/riggins/budget", "sent", "https://www.idaho.gov/riggins"]);
  assert.equal(w.live.prepare("SELECT count(*) n FROM links WHERE place='id/boise'").get().n, 0);
  assert.equal(w.live.prepare("SELECT count(*) n FROM holds").get().n, 1);
});

test("a read that is owed comes first, and the answer says so when there is none", async (t) => {
  t.after(back);
  const w = world();
  w.pulls.set("or/bend/budget", { step: "checked", at: w.at, number: 11 });
  assert.notEqual((await w.ask()).take.kind, "check");
  const read = await w.ask("&kind=check");
  assert.deepEqual([read.take.id, read.take.kind, read.take.pull], ["or/bend/budget", "check", 11]);
  assert.match(read.then, /\.\/civic read /);
  // Then what is published and was never read, the most used first.
  const [, , third] = w.index.reads;
  w.live.prepare("INSERT INTO served VALUES(?,'2026-12-25',40)").run(third.id);
  w.at += 2 * minute;
  assert.equal((await w.ask("&kind=check")).take.id, w.index.reads.find((i) => i.set)?.id ?? third.id);
  without(t, w, "reads");
  assert.deepEqual(await w.ask("&kind=check"), {
    take: null,
    wait: 0,
    reads: 0,
    say: "Nothing waits for a reader right now.",
  });
});

test("when everything is taken, or nothing is needed, an agent stops and hears of its person's town", async (t) => {
  t.after(back);
  const w = world();
  without(t, w, "due", "sets", "finds", "confirms", "reads");
  const files = w.index.files.splice(1);
  t.after(() => w.index.files.push(...files));
  const one = (await w.ask()).take;
  await w.begin(one);
  const town = " Thank you. Your own town may still have gaps. Ask for it by name.";
  const says = async (query) => {
    const got = await w.ask(query);
    assert.deepEqual([got.take, got.wait], [null, 86400]);
    return got.say;
  };
  assert.equal(await says(""), "Everything on the list is taken right now." + town);
  assert.equal(await says("&minutes=5"), "Nothing that fits into the time you have is needed right now." + town);
  await w.next(`token=${one.token}&stop=1`);
  w.index.files.splice(0);
  assert.equal(await says(""), "Nothing is needed right now." + town);
  assert.equal((await w.next()).say, "Nothing is needed right now." + town);
});

test("asking many times at once, reading again and letting go don't make room", async (t) => {
  t.after(back);
  const w = world();
  const { token } = (await w.ask("")).take;
  const many = await Promise.all(Array.from({ length: 20 }, () => w.ask("&token=" + token)));
  assert.equal(many.filter((g) => g.take).length, 4);
  // A published record that somebody was given to read hasn't come back just because no pull request waits for it.
  const reader = world();
  const first = await reader.ask("&kind=check");
  let got = 1;
  while ((await reader.ask("&kind=check&token=" + first.take.token)).take) got++;
  assert.equal(got, 5);
  // Going through the list by letting everything go ends soon, too. So does saying that everything failed.
  for (const say of ["skipped", "failed"]) {
    const w2 = world();
    let last = await w2.ask("");
    const loop = last.take.token;
    let seen = 0;
    for (; last.take && seen < 100; seen++) last = await w2.ask(`&token=${loop}&${say}=${last.take.id}`);
    assert.ok(seen <= 12, `${say} ${seen} in a row`);
  }
  // Nobody hears that a published record was read, so it isn't handed out again that day.
  const began = world();
  const held = (await began.ask("&kind=check")).take;
  await began.begin(held);
  const others = async () => {
    const ids = [];
    for (let i = 0; i < 60; i++) ids.push((await began.ask("&kind=check")).take?.id);
    return ids.includes(held.id);
  };
  began.at += 3 * 60 * minute;
  assert.equal(await others(), false);
  began.at += day;
  assert.equal(await others(), true);
  // With no word from GitHub, nothing has come back.
  const dark = world();
  dark.env.LIVE_FILE = "";
  const one = await dark.ask("");
  let taken = 1;
  while ((await dark.ask("&token=" + one.take.token)).take) taken++;
  assert.equal(taken, 5);
});

test("over the wire: one token all the way, and it says what it has again", async () => {
  const get = async (path) =>
    (await fetch(new URL(path, url), { headers: { "CF-Connecting-IP": "10.6.0.1" } })).json();
  const one = await get("/next?keep=1");
  assert.match(one.then, /^Clone the project and run: \.\/civic new /);
  const two = await get("/next?keep=1&token=" + one.take.token);
  assert.equal(two.take.token, one.take.token);
  assert.notEqual(two.take.id, one.take.id);
  assert.equal((await get("/next?token=" + one.take.token)).take.id, two.take.id);
  // Two minutes later it says that the second one doesn't work.
  const db = liveDb();
  db.prepare("UPDATE holds SET at=at-120000 WHERE token LIKE ?").run(one.take.token + ".%");
  const three = await get(`/next?keep=1&token=${one.take.token}&failed=${two.take.id}&word=gone`);
  assert.ok(three.take.id !== two.take.id && three.take.token === one.take.token);
  assert.deepEqual(
    db.prepare("SELECT word FROM tried WHERE id=?").all(two.take.id).map((r) => r.word),
    ["gone"],
  );
  db.close();
  const four = await get(`/next?keep=1&kind=check&token=${one.take.token}`);
  assert.ok(four.take?.kind === "check" || four.wait === 0);
  const held = four.take ? 3 : 2;
  assert.deepEqual(await get(`/next?token=${one.take.token}&stop=1`), { stopped: held });
});
