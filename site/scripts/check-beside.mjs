/* Who stands beside whom in the explorer, under which name, and whose count it is. A reviewer found these on December 26, 2026, and each is looked for in every state. What is
   true is read from build/*.db, and never from the sentence or from the files of the explorer.
   1. The schools of a county: one system of several speaks under its own name, and so does a county's own one where others run schools there, too.
   2. No line and no answer goes from a year in which California counted its charter schools with their districts to a later one, and none over a merger.
   3. Two of one name in a state never look the same.
   4. Whom /ask won't compare stands in no line.
   5. The word for a group is what the ones in it are.
   6. A link leads to the same number from the same office, and never to a page that isn't there.
   7. The limit that is said is the one that is used.
   Needs build/*.db, the packages in mcp/ and .astro/homes from homes.mjs and explore.mjs.   npm run check:beside      ONLY=nc,la      SHOW=20 */
import { fork } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { explorer, held, linked, measures, PAGES, sentence, source, view, wideFile } from '../src/country/explore.ts';
import { homeFile, homeIn } from '../src/country/home.ts';
import { townSlots } from '../src/country/town.ts';
import { called, plainName } from '../src/country/words.ts';

const root = join(import.meta.dirname, '../..'), build = resolve(process.env.HOMES_BUILD ?? join(root, 'build')), homes = resolve(process.env.HOMES ?? join(root, 'site/.astro/homes')), dir = join(homes, 'explore'), only = process.env.ONLY?.split(','), started = performance.now(), today = new Date().toISOString().slice(0, 10);
const states = (existsSync(dir) ? readdirSync(dir) : []).filter((f) => /^\w\w\.json$/.test(f)).map((f) => f.slice(0, 2)).filter((s) => !only || only.includes(s));
if (!states.length) { console.error('No numbers here. Run node scripts/homes.mjs and node scripts/explore.mjs first.'); process.exit(1); }
const bad = new Map(), seen = { counties: 0, towns: 0, shared: 0, silent: 0, systems: 0, marked: 0, twins: 0, asked: 0, groups: 0, links: 0, unlinked: 0, classes: 0 }, wrong = (what, line) => (bad.get(what) ?? bad.set(what, []).get(what)).push(line);

/* Four at once, the largest states first. The files of the whole country are read by the first of them. */
if (!process.send) {
  const left = [...states].sort((a, b) => readFileSync(join(dir, `${b}.json`)).length - readFileSync(join(dir, `${a}.json`)).length), jobs = [{ WIDE: '1' }, ...left.map((s) => ({ STATE: s }))];
  await Promise.all(Array.from({ length: 4 }, async () => { for (let next; (next = jobs.shift());) { const got = await new Promise((done, fail) => { let m_; const c = fork(import.meta.filename, [], { env: { ...process.env, ...next } }); c.on('message', (m) => { m_ = m; }); c.once('exit', () => (m_ ? done(m_) : fail(new Error(`${Object.values(next)} stopped`)))); }); for (const k of Object.keys(seen)) seen[k] += got.seen[k]; for (const [what, list] of got.bad) for (const line of list) wrong(what, line); } }));
  for (const [what, list] of bad) { console.error(`${what}: ${list.length.toLocaleString('en-US')}`); for (const line of list.slice(0, Number(process.env.SHOW ?? 5))) console.error(`   ${line}`); }
  const n = (k) => seen[k].toLocaleString('en-US'), total = [...bad.values()].reduce((a, x) => a + x.length, 0);
  console.log(`${n('counties')} numbers of counties that run schools, on their pages and on ${n('towns')} of towns, ${n('shared')} pages of towns that several districts share (${n('silent')} more have no building for schools), and ${n('systems')} systems without a page, ${n('marked')} answers of places whose count changed, ${n('twins')} places that share their name, ${n('asked')} numbers that /ask compares, ${n('groups')} groups, ${n('links')} links to another state and ${n('unlinked')} places without one, and ${n('classes')} graduating classes were looked at in ${Math.round((performance.now() - started) / 1000)} seconds. ${total ? `${total.toLocaleString('en-US')} are wrong.` : 'None is wrong.'}`);
  if (!seen.groups || (!only && (!seen.twins || !seen.marked || !seen.unlinked || !seen.classes))) { console.error('That is too little to say anything.'); process.exit(1); }
  process.exit(total ? 1 : 0);
}

const us = new DatabaseSync(join(build, 'us.db'), { readOnly: true }), kept = new Map(), read = (f) => kept.get(f) ?? kept.set(f, JSON.parse(readFileSync(join(homes, f), 'utf8'))).get(f), stateOf = (s) => read(`explore/${s}.json`), of = (id) => id.slice(0, 2), tail = (id) => id.slice(3);
const tails = new WeakMap(), seat = (list, end) => (tails.get(list) ?? tails.set(list, new Map(list.map((p, i) => [p[0], i]))).get(list)).get(end);
const { spoken } = await import('../../mcp/src/systems.ts'), { subjects, isWhy } = await import('../../mcp/src/subjects.ts');
/* Every number of one kind at once, for this state or for the country. One by one they would take minutes. */
const loaded = new Map(), load = (measure) => { const got = new Map(); for (const { id, ...f } of us.prepare(`SELECT p.id, f.value, f.status, f.period, f.category FROM figures f JOIN places p ON p.pk = f.place WHERE f.measure = (SELECT pk FROM measures WHERE id = ?) AND p.kind != 'state' ${process.env.STATE ? 'AND p.state = ?' : ''} ORDER BY f.period`).iterate(`us/${measure}`, ...(process.env.STATE ? [process.env.STATE] : []))) (got.get(id) ?? got.set(id, []).get(id)).push(f); return got; };
const all = (id, measure) => (loaded.get(measure) ?? loaded.set(measure, load(measure)).get(measure)).get(id) ?? [], one = (id, [measure, category, period]) => all(id, measure).find((f) => f.category === category && f.period === period);
/** Two amounts are the same when they are printed the same. */
const same = (m, a, b) => measures.get(m).f(a) === measures.get(m).f(b);

/* 4. What /ask would say about a place, had somebody asked how it compares. An estimate is another matter, with a check of its own, and "$10,000 or more" is a number. */
const SUBJECTS = [['student', 'per-student'], ['class', 'class-size'], ['bill', 'tax-bill'], ['violent', 'violent-crime'], ['theft', 'property-crime']].map(([m, id]) => [m, subjects.find((s) => s.id === id)]), everybody = new Map(us.prepare("SELECT id, name, kind, state, population AS people, function AS does FROM places WHERE active = 1 AND kind IN ('city', 'town', 'county', 'school')").all().map((p) => [p.id, p])), placeOf = everybody;
function refused(m, id, office) {
  const subject = SUBJECTS.find(([k]) => k === m)?.[1], p = subject && placeOf.get(id);
  if (!p || /State|Sheriffs|Superintendent/.test(office)) return;
  for (const year of subject.years) {
    const got = Object.fromEntries(Object.entries(subject.series(year)).map(([k, key]) => [k, one(id, key)]));
    /* A county or a city can keep its schools under the system's own name. */
    if (p.kind !== 'school' && ['student', 'class'].includes(m) && !Object.values(got).some(Boolean)) return;
    const v = subject.value(got, { kind: p.kind, people: p.people ?? 0, state: p.state, name: p.name, does: p.does ?? '', year });
    seen.asked++;
    /* Where a year isn't in the file, /ask takes the one before, and the explorer's line has that one, too. */
    if (isWhy(v) && !v.estimate && !v.beyond && !/we don’t know why/.test(v.why)) return v.why;
    if (v !== undefined && !isWhy(v)) return;
  }
}

if (process.env.WIDE) {
  for (const f of readdirSync(dir).filter((x) => /-\d+\.json$/.test(x))) {
    const { places, rows } = read(`explore/${f}`), pool = f.split('-')[0], names = new Map();
    for (const [id, name] of places) { if (names.has(name.toLowerCase())) wrong('two places with one name', `${f}: ${name} is ${id} and ${names.get(name.toLowerCase())}`); names.set(name.toLowerCase(), id); }
    for (const [m, r] of Object.entries(rows)) for (const i of Object.keys(r.r).map(Number)) {
      const [id] = places[i];
      if (!states.includes(of(id))) continue;
      const file = stateOf(of(id)), v = { m: measures.get(m), rows: r, places, pool }, link = linked(file, v, i), theirs = file.rows[`${m}.${pool}`], mine = theirs?.r[seat(file.places[pool], tail(id))], k = r.r[i].findLastIndex((x) => x !== null), q = theirs ? theirs.y.indexOf(r.y[k]) : -1;
      if (link) { seen.links++; if (!placeOf.get(id)) wrong('a link to a page that isn’t there', `${f} ${id}`); if (!mine || q < 0 || mine[q] === null || !same(m, mine[q], r.r[i][k]) || theirs.by !== r.by) wrong('a link to another number under the same name', `${f} ${id} ${m}: ${r.r[i][k]} from ${r.by}, and its page has ${mine?.[q]} from ${theirs?.by}`); }
      else { seen.unlinked++; if (PAGES.includes(pool) && !m.endsWith('-few') && placeOf.get(id) && theirs?.by === r.by) wrong('no link, and its page has the same number', `${f} ${id} ${m}`); }
      const why = refused(m, id, r.by);
      if (why) wrong('a place that /ask won’t compare', `${f} ${id} ${m}: ${why}`);
    }
  }
  process.send({ bad: [...bad], seen }, () => process.exit(0));
} else {
  const st = process.env.STATE, file = stateOf(st), info = new Map(us.prepare('SELECT id, name, kind, county, population AS people, function AS does, active FROM places WHERE state = ? AND active = 1').all(st).map((p) => [p.id, p])), plain = (id) => plainName(called(info.get(id).name));
  /** What stands on the page of a place, and what its answers know about its schools and its county. */
  const lines = (id) => { const f = homeFile(id).replace('/homes/', ''); return existsSync(join(homes, f)) ? homeIn(read(f), id) : undefined; }, about = (id) => { const h = lines(id); return { s: h?.s, c: h?.c }; }, POOL = { city: 'city', town: 'town', county: 'county', school: 'schools' };
  const who = (id) => ({ id, pool: POOL[info.get(id).kind], name: plain(id), ...about(id) });

  /* 1. The schools of the counties. */
  const students = new Map(), few = (n, people) => n / people < 0.03;
  for (const { id, category, value } of us.prepare("SELECT p.id, f.category, f.value FROM figures f JOIN places p ON p.pk = f.place WHERE p.state = ? AND p.active = 1 AND f.measure = (SELECT pk FROM measures WHERE id = 'us/services-schools/students') ORDER BY f.period").iterate(st)) (students.get(id) ?? students.set(id, new Map()).get(id)).set(category, value);
  const others = new Set(), runs = new Map();
  for (const [id, by] of students) { const p = info.get(id); if (p && p.kind !== 'county' && p.kind !== 'state' && !/Vocational|Post-Secondary|Non-Operating|Charter|Tribal/.test(p.does ?? '') && [...by.values()].some((n) => n > 0)) for (const c of (p.county ?? '').split('|')) others.add(c); }
  for (const [id, by] of students) {
    const p = info.get(id);
    if (p?.kind !== 'county') continue;
    const i = seat(file.places.schools, tail(id)), sum = [...by.values()].reduce((a, b) => a + b, 0), systems = [...by].filter(([name]) => name).sort(([, a], [, b]) => b - a);
    if (few(sum, p.people)) { if (i !== undefined) wrong('a county that runs only a few schools', id); continue; }
    const named = systems.length ? spoken(systems[0][0]) : others.has(id) ? `${plain(id)} school system` : '';
    runs.set(id, named);
    for (const m of ['student', 'class']) {
      const v = view(file, who(id), { m }, today);
      if (v?.m.id !== m || v.places[v.me][0] !== tail(id)) continue;
      seen.counties++;
      const say = sentence(v).join(''), html = explorer(file, who(id), today, () => true, 'schools');
      if (v.whose !== named || (named && (!say.includes(named) || v.label !== named || !html.includes(`ex-whose">${named.replaceAll('&', '&amp;')}<`)))) wrong('one of several systems speaks for a county', `${id}: ${say} (${v.whose || 'no name'}, and it is ${named || 'the county’s'})`);
      const measure = m === 'student' ? 'spending-schools/current' : 'services-schools/students_per_teacher', real = all(id, measure).filter((f) => f.category === (systems[0]?.[0] ?? '')).at(-1);
      if (!real || !same(m, real.value, v.rows.r[v.me].findLast((x) => x !== null))) wrong('the number of another system', `${id} ${m}: ${say} (${real?.value})`);
    }
    for (const [name, n] of systems.slice(1)) {
      if (n < 50) continue;
      seen.systems++;
      const at = file.places.schools.findIndex((x) => x[1].replace(/, [^,]+ County$/, '') === spoken(name) && x[0].startsWith(`${tail(id)}/`));
      if (at < 0) { wrong('a school system that isn’t in the line', `${id}: ${name}`); continue; }
      for (const [m, measure] of [['student', 'spending-schools/current'], ['class', 'services-schools/students_per_teacher']]) { const real = all(id, measure).filter((f) => f.category === name && f.status !== 'estimated').at(-1), ours = file.rows[`${m}.schools`]?.r[at]?.findLast((x) => x !== null); if (real && (ours == null || !same(m, real.value, ours))) wrong('the number of another system', `${id} ${name} ${m}: ${ours}, and it is ${real.value}`); }
    }
  }

  /* The page of a town has the number of the county that runs its schools, and says whose it is. */
  for (const [id, p] of info) {
    if (!['city', 'town'].includes(p.kind)) continue;
    const w = who(id);
    if (!runs.has(w.s) || seat(file.places[w.pool], tail(id)) === undefined) continue;
    for (const m of ['student', 'class']) { const v = view(file, w, { m }, today), named = runs.get(w.s) || plain(w.s); if (v?.m.id !== m || v.places[v.me][0] !== tail(w.s)) continue; seen.towns++; const say = sentence(v).join(''); if (v.whose !== named || !say.includes(named)) wrong('the schools of a town under a wrong name', `${id}: ${say} (it is ${named})`); }
  }

  const cards = us.prepare('SELECT json FROM cards WHERE id = ?'), pageOf = (id) => { const own = lines(id), card = JSON.parse(cards.get(id).json); return townSlots({ card: { ...card, name: called(card.name) }, own, schools: own.s && lines(own.s), county: own.c && lines(own.c), numbers: file, today }).town; };
  /* Where a county runs the schools of most people: the page of a town, its explorer and /ask have the same system, each of them says which, and names everybody else in whose
     schools somebody lives. Who that is comes from the count of people (registry/evidence/town-districts.tsv), and their names from the Census Bureau's map by way of the registry. */
  const { at, ready } = await import('./answers.mjs'), rows_ = (f) => readFileSync(join(root, 'registry/evidence', f), 'utf8').trim().split('\n').slice(1).map((l) => l.split('\t')), count_ = (h) => /\*\*([\d,]+)\*\*/.exec(h?.a.find((l) => l[0] === 'students')?.[1] ?? '')?.[1];
  const runner = new Map(rows_('school-systems.tsv').map(([lea, id]) => [lea, id])), number = new Map(us.prepare("SELECT nces_id AS lea, id FROM places WHERE kind = 'school' AND nces_id != ''").all().map((r) => [r.lea, r.id])), names_ = JSON.parse(readFileSync(join(root, 'registry/town-districts.json'), 'utf8'));
  if (ready && ['ak', 'md', 'nc', 'tn', 'va'].includes(st)) for (const [id, , districts] of rows_('town-districts.tsv').filter(([t]) => t.startsWith(`${st}/`))) {
    const p = info.get(id), theirs = (districts ?? '').split(' ').filter(Boolean).map((d) => d.split(':')), top = runner.get(theirs[0]?.[0]);
    if (!p || seat(file.places[POOL[p.kind]], tail(id)) === undefined || !top || top === id || number.has(theirs[0][0])) continue;
    const home = lines(id), a = await at(`/${id}/ask/students`), html = pageOf(id), sentence_ = a?.instead ?? '', plainly = html.replace(/<[^>]+>/g, ''), several = new Set(theirs.map(([lea]) => number.get(lea) ?? runner.get(lea) ?? lea)).size > 1 || theirs.length > 1;
    if (!home || !a) continue;
    seen.towns++;
    /* 1. The same system everywhere. */
    const said = /^How many students does (.+) have\?$/.exec(a.question)?.[1], shown = home.s ? lines(home.s) : home, v = view(file, { ...who(id), s: home.s ?? `${st}/${file.places.schools.find((x) => x[1] === home.system)?.[0]}` }, { m: 'class' }, today);
    if (/\*\*([\d,]+)\*\*/.exec(a.say)?.[1] !== count_(shown)) wrong('another school system than the one in /ask', `${id}: the page has ${count_(shown)} students, and /ask ${a.question} ${a.say}`);
    if (said && v?.m.id === 'class' && v.whose && v.whose !== said && !v.whose.startsWith(said)) wrong('another school system than the one in /ask', `${id}: the explorer has ${v.whose}, and /ask ${said}`);
    /* 2. Nobody is the only one who isn't, and everybody is named. */
    if (/\bruns the schools (?:here|in )|^The schools in .* are /.test(`${sentence_} ${plainly}`) && several) wrong('the only one, and it isn’t', `${id}: ${sentence_} (${districts})`);
    if (several) for (const [who_, , name = ''] of names_[id] ?? []) { const title = name || (who_ && plain(who_)); if (!info.has(who_) && who_) continue; if (!sentence_.includes(title)) wrong('somebody teaches there and isn’t named', `${id}: ${title}, and /ask says "${sentence_}"`); if (!plainly.includes(title)) wrong('somebody teaches there and isn’t named', `${id}: ${title}, and not on its page`); }
    /* 3. "Most people" only when it is more than half of the people. */
    const most = /^Most people in .+? belong to (.+?)\. Some/.exec(sentence_)?.[1], people = theirs.reduce((n, [, x]) => n + Number(x), 0);
    if (most && theirs[0][1] * 2 <= people && !theirs.slice(1).every(([lea]) => runner.get(lea) === top)) wrong('most people, and it isn’t', `${id}: ${sentence_} (${districts})`);
  }

  /* Every town of the state in which people live in more than one district: its page names each of them, in sight or one touch away, and calls none the only one. */
  const { unlisted } = await import('../../mcp/src/levels.ts');
  for (const [id, parts] of Object.entries(names_)) {
    if (parts.length < 2 || !id.startsWith(`${st}/`) || !info.has(id) || !lines(id)) continue;
    const html = pageOf(id), text = html.replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replaceAll('&#39;', "'"), room = /<section class="room1" data-room="schools".*?<\/section>/s.exec(html)?.[0] ?? '';
    /* A page without a building for the schools says nothing about them. */
    if (!room) { seen.silent++; continue; }
    seen.shared++;
    for (const [who_, , name = ''] of parts) { const title = who_ === id ? 'own school system' : name ? (who_ ? name : unlisted(name)) : info.has(who_) ? plain(who_) : undefined; if (title && !text.includes(title)) wrong('somebody teaches there and isn’t named', `${id}: ${title}, and not on its page (${lines(id).shared ?? 'nothing'})`.slice(0, 400)); }
    /* What the sentence says of each: which grades it has, and whether most people live in it. */
    const say = lines(id).shared ?? '', grades_ = (title, g) => parts.filter(([w, , x = '', y]) => (x || (info.has(w) ? plain(w) : '')) === title && (!y || y === g)).reduce((n, [, x]) => n + x, 0), all_ = Math.max(...['lower', 'upper'].map((g) => parts.filter(([, , , y]) => !y || y === 'all' || y === g).reduce((n, [, x]) => n + x, 0)));
    const only_ = /^(.+?) has only the (lower|upper) grades\./.exec(say), most_ = /^(Most|Some) people in .+? belong to (.+?)\.(?: |$)/.exec(say);
    if (only_ && grades_(only_[1], only_[2] === 'lower' ? 'upper' : 'lower')) wrong('has only these grades, and it has more', `${id}: ${say.slice(0, 300)}`);
    if (most_ && !/ or | and [A-Z]/.test(most_[2])) { const n_ = Math.min(grades_(most_[2], 'lower'), grades_(most_[2], 'upper')); if (n_ && n_ * 2 > all_ !== (most_[1] === 'Most')) wrong('most people, and it isn’t', `${id}: ${say.slice(0, 200)} (${n_} of ${all_})`); }
    if (/\bruns the schools here|\bEvery home here\b/.test(room.replace(/<[^>]+>/g, '')) && parts.every(([, , , g]) => !g)) wrong('the only one, and it isn’t', id);
  }

  /* Where one district has nine tenths of a town, no page has somebody else's schools: registry/main-schools.tsv. A district of the town's own name is its own. */
  const words = (t) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  for (const line of readFileSync(join(root, 'registry/main-schools.tsv'), 'utf8').split('\n')) {
    const [id, one, more] = line.trimEnd().split('\t');
    if (!info.has(id) || !one || /[ ,|]/.test(one) || more) continue;
    const { s } = about(id);
    /* In a town that several share, people decide and not land, and that is read above. */
    if (!s || s === names_[id]?.[0]?.[0] || (runner.has(names_[id]?.[0]?.[0]) || (names_[id]?.[0]?.[0] && !names_[id][0][0].includes('/schools/')))) continue;
    seen.towns++;
    if (s !== one && !(s.includes('/schools/') && words(info.get(s)?.name ?? '').includes(words(plain(id))))) wrong('the schools of somebody else', `${id}: its page has ${s}, and ${one} covers it`);
  }

  /* 2. The answers. The files are read by check:explore. Every mark of a changed count of students, and the day of every merger. */
  const YEAR = /\b((?:19|20)\d\d)(?:-\d\d)?\b/g, anew = new Map(us.prepare("SELECT p.id FROM notes n JOIN places p ON p.pk = n.place WHERE p.state = ? AND n.kind = 'series_break' AND n.measure = (SELECT pk FROM measures WHERE id = 'us/services-schools/students')").all(st).map((n) => [n.id, { spending: '2018-19', services: '2020-21' }]));
  for (const line of readFileSync(join(root, 'registry/changes.csv'), 'utf8').trim().split('\n').slice(1)) { const [day, what, , into] = line.split(','), y = Number(day.slice(0, 4)); if (what === 'merge' && into.startsWith(`${st}/schools/`)) anew.set(into, { spending: `${y}-${String(y + 1).slice(2)}`, services: `${y}-${String(y + 1).slice(2)}` }); }
  if (ready) for (const id of anew.keys()) {
    if (!info.has(id) || !students.has(id)) continue;
    for (const [topic, measure] of [['per-student', 'spending-schools/current'], ['students', 'services-schools/students'], ['schools', 'services-schools/schools'], ['class-size', 'services-schools/students_per_teacher']]) {
      const from = anew.get(id)[measure.split('-')[0]];
      if (!all(id, measure).some((f) => f.period >= from)) continue;
      for (const aspect of ['', '-over-time']) {
        const a = await at(`/${id}/ask/${topic}${aspect}`), text = [a?.word, a?.say, a?.line, ...(a?.draw?.rows ?? []).map((r) => r.name)].filter(Boolean).join(' ');
        if (!a) continue;
        seen.marked++;
        if ([...text.matchAll(YEAR)].some(([, y]) => Number(y) < Number(from.slice(0, 4)))) wrong('an answer over a year in which the count changed', `${id}/ask/${topic}${aspect}: ${text}`);
      }
    }
  }

  /* 3. Two of one name. Each has its county, or else what it is. */
  for (const [pool, list] of Object.entries(file.places)) {
    const names = Map.groupBy(list, (p) => p[1].toLowerCase());
    for (const [name, some] of names) if (some.length > 1) wrong('two places with one name', `${st} ${pool}: ${name} is ${some.map((p) => p[0]).join(' and ')}`);
    const real = Map.groupBy([...info.values()].filter((p) => POOL[p.kind] === pool && seat(list, tail(p.id)) !== undefined), (p) => plain(p.id).toLowerCase());
    for (const some of real.values()) if (some.length > 1) for (const { id, county, does } of some) {
      const w = who(id), m = held(file, w)[0], v = m && view(file, w, { m: m.id }, today);
      if (!v || v.places[v.me][0] !== tail(id)) continue;
      seen.twins++;
      const say = sentence(v).join(''), where = county ? county.split('|').map((c) => info.get(c) && plain(c)).filter(Boolean) : ['Marion County'];
      if (!where.some((c) => say.includes(`${plain(id)} in ${c}`) && v.label === `${plain(id)}, ${c}`) && !say.includes(`${does} of ${plain(id)}`)) wrong('one of two of the same name, and nobody knows which', `${id}: ${say}`);
    }
  }

  /* 4. and 7. Nobody whom /ask won't compare, no district and no class of a few. */
  for (const [name, r] of Object.entries(file.rows)) { const [m, pool] = name.split('.'); for (const i of Object.keys(r.r)) { const id = `${st}/${file.places[pool][i][0]}`, why = refused(m, id, r.by); if (why) wrong('a place that /ask won’t compare', `${id} ${m}: ${why}`); if (['student', 'class'].includes(m) && file.places[pool][i][2] < 50) wrong('a district of fewer students than the page says', `${id} ${m}: ${file.places[pool][i][2]}`); } }
  for (const m of ['student', 'class']) { const r = file.rows[`${m}.schools`]; if (r && !/Districts with fewer than 50 students aren’t in it\./.test(measures.get(m).note(r, 'schools'))) wrong('a limit that isn’t said', `${st} ${m}`); }
  const grad = file.rows['grad.schools'], own = existsSync(join(build, `${st}.db`)) ? new DatabaseSync(join(build, `${st}.db`), { readOnly: true }) : undefined;
  if (grad && own) {
    const sizes = new Map(own.prepare("SELECT government_id || '|' || period AS k, value FROM figures WHERE measure_id IN (?, ?) AND category = ''").all(`${st}/results/class`, `${st}/results-schools/class`).map((f) => [f.k, f.value])), says = /Classes of fewer than (\d+) students aren’t in it\./.exec(source({ m: measures.get('grad'), rows: grad, pool: 'schools' })[1])?.[1];
    if (!!sizes.size !== !!says) wrong('a limit that isn’t known, or isn’t said', `${st}: ${says ?? 'nothing'}`);
    for (const [i, r] of Object.entries(grad.r)) for (const [k, x] of r.entries()) { if (x === null) continue; const n = sizes.get(`${st}/${file.places.schools[i][0]}|${grad.y[k]}`); seen.classes++; if (n !== undefined && n < Number(says)) wrong('a class of fewer students than the page says', `${st}/${file.places.schools[i][0]} ${grad.y[k]}: ${n}`); }
    const hides = /hide|masked/i.test(own.prepare("SELECT leaves_out FROM sources WHERE id = (SELECT source_id FROM measures WHERE id LIKE ?)").get(`${st}/results-schools/%graduation%`)?.leaves_out ?? '');
    if (!says && hides !== /The state hides the rate of small classes\./.test(measures.get('grad').note(grad, 'schools'))) wrong('a limit that isn’t known, or isn’t said', `${st}: does the state hide small classes? ${hides}`);
  }

  /* 5. The words for a group, from what the Census Bureau calls each one in it. */
  const WORD = { City: 'cities', Town: 'towns', Village: 'villages', Borough: 'boroughs', Township: 'townships', 'Charter Township': 'townships', 'Civil Township': 'townships', Plantation: 'plantations', Parish: 'parishes', County: 'counties' }, USUAL = { city: 'cities', town: 'towns', county: 'counties' }, does = new Map(), counts = new WeakMap(), looked = new WeakMap();
  const word = (id, pool) => { if (!does.has(id)) does.set(id, WORD[placeOf.get(id)?.does] ?? USUAL[pool]); const w = does.get(id); return pool === 'city' && !['towns', 'villages', 'boroughs'].includes(w) ? 'cities' : pool === 'county' && !['parishes', 'boroughs'].includes(w) ? 'counties' : w; };
  for (const [id, p] of info) {
    const pool = POOL[p.kind];
    if (!pool || seat(file.places[pool], tail(id)) === undefined) continue;
    const w = who(id);
    for (const m of held(file, w)) {
      const first = view(file, w, { m: m.id }, today);
      for (const g of first.gs) {
        /* A group of the whole state is the same for everybody in it, except for the word of the place itself. */
        const wide = g.id === 'wide' ? read(wideFile(first, file).replace('/homes/', '')) : undefined, v = wide ? view(file, w, { m: m.id, g: g.id }, today, wide) : { ...first, g }, own_ = `${wide ? id : ''}${g.of}`, before = looked.get(v.g.idx) ?? looked.set(v.g.idx, new Set()).get(v.g.idx);
        if (before.has(own_)) continue;
        before.add(own_);
        const id_ = (i) => (wide ? v.places[i][0] : `${st}/${v.places[i][0]}`), said = v.g.of.split(/ (?:in|of its size) /)[0];
        seen.groups++;
        if (v.pool === 'schools') { const some = v.g.idx.some((i) => placeOf.get(id_(i))?.kind !== 'school'); if ((said === 'school systems') !== some) wrong('a group with another word', `${id} ${m.id}: ${v.g.of}`); continue; }
        let n = counts.get(v.g.idx); if (!n) { n = new Map(); for (const i of v.g.idx) { const x = word(id_(i), v.pool); n.set(x, (n.get(x) ?? 0) + 1); } counts.set(v.g.idx, n); }
        const mine = word(id_(v.me), v.pool), all_ = [...n].filter(([x, c]) => c * 20 >= v.g.idx.length || x === mine).map(([x]) => x).sort().join(), got = said.split(/, | and /).sort().join();
        if (got !== all_) wrong('a group with another word', `${id} ${m.id}: ${v.g.of}, and they are ${[...n].map(([x, c]) => `${c} ${x}`).join(', ')}`);
      }
    }
  }
  process.send({ bad: [...bad], seen }, () => process.exit(0));
}
