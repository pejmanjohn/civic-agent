/* Every kind of sentence that the pages and the answers use, once each with a real example. A number becomes #, a name X.
   node scripts/kinds.mjs            write them to build/kinds.txt, those that nobody has read yet first
   node scripts/kinds.mjs --check    fail when one is not in scripts/kinds-read.txt. About a minute
   node scripts/kinds.mjs --read     after reading them all: add the new ones to scripts/kinds-read.txt */
import { fork } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const here = import.meta.dirname, READ = join(here, 'kinds-read.txt'), build = resolve(process.env.MCP_BUILD ?? join(here, '../../build')), OUT = join(build, 'kinds.txt'), PARTS = 4;
/** What each state takes off a home's tax was written and checked by hand, state by state. */
const OWN = /\/home-tax-/;
/** Places of each kind whose answers are opened. Their number doesn't grow with the country, and the same ones come every time. */
const ASKED = { city: 72, town: 72, county: 72, school: 72, district: 32, state: 60 }, MOST = 40, EXTRA = ['tax-rate', 'property-tax-why', 'receipt', 'money-in', 'crime', 'property-crime', 'debt'];

async function bundled() {
  const { rolldown } = await import('rolldown'), out = join(mkdtempSync(join(tmpdir(), 'civic-kinds-')), 'kinds.mjs'), src = (f) => JSON.stringify(join(here, '../src/country', f));
  const entry = `export { rows, documents } from ${src('rows.ts')}; export { view, NOWHERE } from ${src('view.ts')}; export { slots, pictured, opening } from ${src('slots.ts')}; export { sentences } from ${src('words.ts')};`;
  await (await rolldown({ input: 'entry', plugins: [{ name: 'entry', resolveId: (id) => (id === 'entry' ? id : null), load: (id) => (id === 'entry' ? entry : null) }] })).write({ file: out, format: 'esm' });
  return pathToFileURL(out).href;
}

/* ---------- a sentence without its names and numbers ---------- */

const MONTH = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/g;
const OURS = new Set('U.S U.S. FBI Congress Senate House Representatives Census Bureau Department National Center Education Statistics Republicans Democrats Republican Democrat State ERAF NAEP Medicaid Medicare English Yes No I'.split(' '));
const SMALL = new Set('The A An In At On Of For From To By With Without Since Before After Where What When Which Who Why How Is Are Was Were Has Have Had Does Do Did Can It Its That This These Those They There Here Both And But Or If Not Nobody Among Together Of Next Police Schools Cities Towns Counties Places Townships School Special City Town Village Borough Public High Four Fourth Eighth Fewer More Less Most All Every One Two Three'.split(' '));
const NUMBER = /(?<!\d)-?\$?\d(?:[\d,]*\d)?(?:\.\d+)?(?:st|nd|rd|th)?(?: (?:thousand|million|billion|trillion))?/g;
const cap = (w) => /^[A-Z][\w.'&/-]*$/.test(w) && !OURS.has(w);
/** `names` are those the sentence can hold, the longest first. What is left of other names is found by its capitals. */
function kind(text, names) {
  /* An address is a place's own, and the sentence around it is the same. */
  let t = String(text ?? '').replace(/https:\/\/civic\.sh\/\S*[^\s.]/g, 'X').replace(/<[^>]+>/g, ' ').replaceAll('&amp;', '&').replaceAll('’', "'").replaceAll('**', '').replace(/\s+/g, ' ').trim();
  for (const n of names) if (t.includes(n)) t = t.replace(new RegExp(`(?<!\\w)${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'g'), 'X');
  t = t.replace(/(?<=\bwater systems? called |The EPA's (?:map has|files point to) ).+?(?=\.(?: |$)(?!.*\bcalled\b)| for X\.|, and doesn't settle)/, 'X');     // The names are the EPA's.
  /* Which tests were late is another list in each town. registry/check_late_tests.py holds every one of them against the EPA's rows. */
  t = t.replace(/^(The test|Tests) (?:for|of) .+(?= (?:wasn|weren)'t done or reported as required,? (?:once|twice|[\d,]+ times)\b)/, '$1 X').replace(/(?<= lists )(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)(?= of those tests as )/, '#');
  t = t.replace(MONTH, 'Month').replace(NUMBER, (n) => (n.includes('$') ? '$#' : '#'));
  let start = true;
  const words = t.split(' '), bare = words.map((w) => w.replace(/^[^\w#$]+|[^\w#$]+$/g, '').replace(/'s$/, ''));
  t = words.map((w, i) => {
    const b = bare[i], first = start;
    if (w) start = /[.?!|:…]["”)]?$/.test(w);
    return b && b !== 'X' && b !== 'Month' && cap(b) && (!first || (!SMALL.has(b) && (/^[A-Z]\.?$/.test(b) || cap(bare[i + 1] ?? '')))) ? w.replace(b, 'X') : w;
  }).join(' ');
  return t.replace(/X(?:(?:,? (?:of|and|the|&|de|la|del|du|in|at|for|on) |[ /-]|, |\. )X\b|(?: No\.)? #[A-Z]?(?=[ ?)]|$))+/g, 'X').replace(/(?:# )?\(X\)/g, '(X)').replace(/(?:the )?X(?: (?:County|City))?\b/g, 'X');
}
/** Members of Congress and of a legislature: what is left of a name, such as M. or "Chuy", and how many of them there are. */
const PERSON = /X\.?(?:[ ,]*(?:X\b\.?|[A-Z]\.?(?=[ ,.)]|$)|"[^"]*"|(?:Jr|Sr)\b\.?|I{2,3}\b|[A-Z][\wà-ÿ'-]+\b(?<!\b(?:Senate|House|Congress|District|Republicans|Democrats))))*/g;
const people = (t) => t.replace(/[A-ZÀ-Ý][\wÀ-ÿ'-]*/g, (w) => (w === 'X' || w === 'Month' || OURS.has(w) || SMALL.has(w) || /^(?:District|Land|Right|Independent|Independents)$/.test(w) ? w : 'X')).replace(PERSON, 'X').replace(/X(?:(?:,| and|, and| of) X)+/g, 'X')
  .replace(/(?:(?:,| and|, and)? ?(?:[Tt]he |District )?#?(?:\w\w)? ?\(X\.?\)(?: with (?:over |under )?#%(?: of its land)?)?)+(?: and # more)?/g, ' (X)');
/** A list says the same things in another order in every town, so each part of it is a kind of its own. */
const items = (list) => list.split(/;? and |; |, /).filter(Boolean).map((x) => `… ${x.replace(/^the /, '').replace(/\.$/, '')} …`);
function parts(t) {
  if (/ (?:gets?|got) #(?:, | and )/.test(t)) return ['… gets #, … and … gets #.'];
  const told = /^(.*?(?:kinds?|wrong)): (.+)$/.exec(t);
  if (told) return [`${told[1]}: …`, ...told[2].split(/; (?:and )?/).map((x) => `… ${x.replace(/\.$/, '').replace(/,? (?:from Month #,? # to Month #,? #|since Month #,? #)$/, '')}`)];
  const list = /^(Without|That includes|Two counts don't fit together on|The number for|# public bodies tax or serve people in X:) (.+?)(, that is .+|, which many .+|, so nobody .+| isn't in this list.+|\.)$/.exec(t);
  return list ? [`${list[1]} …${list[3]}`, ...items(list[2])] : [t.replace(/(That is .+ (?:# X|# U\.S\.|X|U\.S\.)) (?:cities|towns and townships|towns|townships|places|counties|school districts) (of similar size|closest in size)/, '$1 places $2')];
}

/* ---------- one part of all places ---------- */

if (process.argv[2] === 'part') {
  const [code, part, answers] = JSON.parse(process.argv[3]), { rows, documents, view, NOWHERE, slots, pictured, opening, sentences } = await import(code);
  const db = new DatabaseSync(join(build, 'us.db'), { readOnly: true }), kept = new Map(), sql = { all: async (text, ...values) => (/FROM counties c/.test(text) ? [] : (kept.get(text) ?? kept.set(text, db.prepare(text)).get(text)).all(...values)) };
  const states = new Map(db.prepare("SELECT id, name FROM places WHERE kind = 'state'").all().map((s) => [s.id, s.name])), found = new Map();
  const note = (where, text, names, example) => { const told = kind(text, names); for (const p of parts(/congress|legislature/.test(where) ? people(told) : told)) { const key = `${where} | ${p}`; if (p && !found.has(key)) found.set(key, String(example).replace(/<[^>]+>/g, ' ').replaceAll('**', '').replace(/\s+/g, ' ').slice(0, 300)); } };
  const named = (...all) => [...new Set(all.flatMap((n) => (n ? [n, n.replace(/^(?:Town|Village|City) of /, ''), n.replace(/ (?:County|Parish|Borough|Township)$/, '')] : [])))].filter((n) => n.length > 2 && n !== 'Bureau' && !SMALL.has(n)).sort((a, b) => b.length - a.length);
  /* What people wrote themselves, such as the title of a law, isn't a kind of sentence. A number's name ends in its year. */
  const free = (q) => !/, (?:(?:fiscal year )?\d{4}(?:-\d\d)?|\w+ to \w+ \d{4})$/.test(q);
  if (!answers) for (const { json } of db.prepare(`SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE p.active = 1 AND p.pk % ${PARTS} = ${part}`).iterate()) {
    const card = JSON.parse(json), v = await view(sql, card.id, NOWHERE, card), names = named(card.name, v.card.name, v.stateName, states.get(card.state), ...v.counties.map((c) => c.name), ...v.schools.map((s) => s.name)), at = `/${card.id}: `;
    for (const r of rows(v)) note(`row ${r.id}`, `${r.question} ${r.answer} ${r.when}`, names, `${at}${r.question} ${r.answer} ${r.when}`);
    /* What somebody brought for one place was read in its own pull request. Otherwise every merged record would stop the next change of the program here. */
    for (const r of documents(v)) if (!card.id.includes('/') || !r.href.startsWith(`/${card.id}/`)) note(`document ${r.id}`, free(r.question) ? (/\d/.test(r.answer) && !/taxes-rules$/.test(r.href) ? `… ${r.answer.replace(/(?<= [ap]m\*?\*?), .*$/, ', …')}` : '') : `${r.question} ${r.answer}`, names, `${at}${r.question} ${r.answer}`);
    const lead = opening(v, NOWHERE), p = pictured(v), own = v.news.length > 0;
    if (!own) for (const [where, texts] of [['top', [`${lead.question} ${lead.answer}`]], ['under the top', sentences(lead.against)], ['search result', sentences(slots(v, NOWHERE).description)], ['picture', [p.question, [p.big, p.tells].filter(Boolean).join(' '), p.other && `${p.other.name}: ${p.other.says}`, ...sentences(p.more ?? '')]]])
      for (const x of texts.filter(Boolean)) note(where, x, names, at + x);
    for (const f of v.facts) for (const x of sentences(f.say)) note(`fact ${f.id}`, x, names, at + x);
  }
  else {
    const { at: answer } = await import('./answers.mjs'), chosen = Object.entries(ASKED).flatMap(([kind_, many]) => db.prepare("SELECT c.json FROM cards c JOIN places p ON p.id = c.id WHERE p.active = 1 AND p.kind = ? ORDER BY (p.pk * 7919) % 100003, p.pk LIMIT ?").all(kind_, many)).filter((_, i) => i % PARTS === part);
    for (const { json } of chosen) {
      const card = JSON.parse(json), v = await view(sql, card.id, NOWHERE, card), line = [...rows(v).map((r) => r.href).filter((h) => h.includes('/ask/')), ...EXTRA.map((x) => `/${card.id}/ask/${x}`)], seen = new Set();
      while (line.length && seen.size < MOST) {
        const href = line.shift();
        if (seen.has(href) || OWN.test(href)) continue;
        seen.add(href);
        const a = await answer(href);
        if (!a || a.council) continue;
        const where = `answer ${href.split('/ask/')[1].split('/')[0]}`, names = named(card.name, v.card.name, a.place?.name, a.place?.state, v.stateName, states.get(card.state), ...v.counties.map((c) => c.name), ...v.schools.map((s) => s.name));
        for (const x of [a.question, a.word, ...sentences(a.say ?? ''), ...sentences(a.line ?? ''), ...sentences(a.cannot ?? ''), a.tells && `${a.big} ${a.tells}`, a.draw?.what]) if (x) note(where, x, names, `${href}: ${x}`);
        for (const m of a.more ?? []) if (m.link?.startsWith?.(`/${card.id}/ask/`)) line.push(m.link);
      }
    }
  }
  process.send([...found], () => process.exit());
} else if (process.argv[1] === import.meta.filename) {
  const code = await bundled(), run = (answers) => Array.from({ length: PARTS }, (_, part) => new Promise((done, fail) => fork(import.meta.filename, ['part', JSON.stringify([code, part, answers])]).once('message', done).once('error', fail).once('exit', (bad) => bad && fail(new Error('A part of the places stopped.')))));
  const all = new Map((await Promise.all(run(false))).flat());
  for (const [k, e] of (await Promise.all(run(true))).flat()) if (!all.has(k)) all.set(k, e);
  /* The words that stand with a number in the states' own files. A page prints them with every number of that kind. */
  for (const f of ['us', ...new DatabaseSync(join(build, 'us.db'), { readOnly: true }).prepare("SELECT id FROM places WHERE kind = 'state'").all().map((s) => s.id)]) if (existsSync(join(build, `${f}.db`))) {
    const db = new DatabaseSync(join(build, `${f}.db`), { readOnly: true });
    for (const m of db.prepare('SELECT id, label, unit FROM measures').all()) if (m.id.split('/').length < 4) { const k = `number | ${kind(m.label, [])} (${m.unit})`; if (!all.has(k)) all.set(k, m.id); }
  }
  const read = new Set(existsSync(READ) ? readFileSync(READ, 'utf8').split('\n').filter(Boolean) : []), sorted = [...all].sort(([a], [b]) => (a < b ? -1 : 1)), fresh = sorted.filter(([k]) => !read.has(k)), line = ([k, e]) => `${k}\n      ${e}`;
  writeFileSync(OUT, `${fresh.length} KINDS THAT NOBODY HAS READ YET\n\n${fresh.map(line).join('\n')}\n\n\n${sorted.length - fresh.length} KINDS THAT SOMEBODY HAS READ\n\n${sorted.filter(([k]) => read.has(k)).map(line).join('\n')}\n`);
  if (process.argv[2] === '--read') { writeFileSync(READ, `${[...new Set([...read, ...all.keys()])].sort().join('\n')}\n`); console.log(`${fresh.length} added to scripts/kinds-read.txt.`); }
  else {
    console.log(`${sorted.length} kinds of sentences, ${fresh.length} that nobody has read yet. All of them with an example are in ${OUT}.`);
    for (const f of fresh.slice(0, 40)) console.log(line(f));
    if (process.argv[2] === '--check' && fresh.length) { console.log('\nRead each one as somebody who lives there. Fix the false and the odd ones, then run: npm run kinds -- --read'); process.exitCode = 1; }
  }
}
