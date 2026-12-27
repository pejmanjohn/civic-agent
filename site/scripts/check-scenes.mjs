/* One truth: what a page opens with has to be what /ask says. For every scene of every place, and not for some by lot: our own number against the answer's,
   the middle one, how many there are and "9 of 10" counted again from the files, and what /ask doesn't have worked out again from the tables. Then the words:
   nothing missing in them, three lines on a phone, no form on more than one page in ten, and nothing first that only shows a place worse than others.
   Needs .astro/homes from homes.mjs, explore.mjs and scenes.mjs, and ../build.   npm run check:scenes      ONLY=wa,mo  SHOW=10 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fixed, usd } from '../src/country/amounts.ts';
import { homeIn } from '../src/country/home.ts';
import { value, view, wanted } from '../src/country/explore.ts';
import { lightsOf } from '../src/country/lights.ts';
import { calls } from '../src/country/sky.ts';
import { CLAIMS, LEAD } from '../src/country/lead.ts';
import { inPicture, KINDS, lines, scenesIn } from '../src/country/scenes.ts';
import { plainName } from '../src/country/words.ts';
import sales from '../../registry/sales-reasons.json' with { type: 'json' };

const homes = resolve(process.env.HOMES ?? join(import.meta.dirname, '../.astro/homes')), build = resolve(process.env.HOMES_BUILD ?? join(import.meta.dirname, '../../build')), only = process.env.ONLY?.split(','), started = performance.now();
if (!existsSync(join(homes, 'scenes', 'made'))) { console.error('No openings here. Run node scripts/scenes.mjs first.'); process.exit(1); }
process.env.US_DB ??= join(build, 'us.db');
const { councilOf } = await import('../src/country/council.ts');
const read = (f) => JSON.parse(readFileSync(join(homes, f), 'utf8')), bad = new Map(), held = new Map(), wrong = (what, line) => (bad.get(what) ?? bad.set(what, []).get(what)).push(line), met = (k) => held.set(k, (held.get(k) ?? 0) + 1);
const us = new DatabaseSync(join(build, 'us.db'), { readOnly: true }), at = us.prepare('SELECT f.value FROM figures f JOIN measures m ON m.pk = f.measure JOIN places p ON p.pk = f.place WHERE p.id = ? AND m.id = ? AND f.category = ? AND f.period = ?'), table = (id, m, period, category = '') => at.get(id, `us/${m}`, category, period)?.value;
const n = (t) => (t === undefined || t === null ? undefined : Number(String(t).replace(/[$,%]/g, ''))), WORD = { no: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }, word = (t) => WORD[t?.toLowerCase()] ?? n(t);
const bold = (say) => /\*\*[^\d*]*?\$?([\d,]*\.?\d+)/.exec(say)?.[1], WAY = { polls: /on election day/, early: /early, in person/, mail: /by mail/ };
/** The number in the answer that a scene's number has to be, or nothing where the answer has none like it. */
const SAYS = {
  bill: ['tax-bill', (say) => (/or more/.test(say) ? '$10,000 or more' : `$${bold(say)}`)], cents: ['receipt', (say) => (/\*\*(\d+) cents?\*\*/.exec(say) ?? [])[1]], tax: ['property-tax', (say, l) => l[5] || /or (\$[\d,.]*\d) for each resident/.exec(say)?.[1]], student: ['per-student', (say) => `$${bold(say)}`], class: ['class-size', bold], pupils: ['students', bold], grad: ['graduation', bold],
  theft: ['property-crime-rate', (say) => (/ for every 1,000/.test(say) ? bold(say) : undefined)], violent: ['crime-rate', (say) => (/ for every 1,000/.test(say) ? bold(say) : undefined)], 'theft-few': ['property-crime-rate', (say) => (/ for every 1,000/.test(say) ? undefined : bold(say))], 'violent-few': ['crime-rate', (say) => (/ for every 1,000/.test(say) ? undefined : bold(say))],
  staff: ['staff', (say) => (/nobody/.test(say) ? '0' : bold(say))], owe: ['debt', (say) => /or (\$[\d,.]*\d) for each resident/.exec(say)?.[1]], spend: ['spending', (say, l) => (/^\*\*About|says \*\*about/.test(say) ? undefined : l[5] || /(\$[\d,.]*\d)\*\* for each/.exec(say)?.[1])], bodies: ['governments', bold], turnout: ['voted', (say) => (/adult citizens/.test(say) ? bold(say) : undefined)],
  water: ['water', (say) => (/^\*\*No broken/.test(say) ? '0' : /\*\*([\d,]+)\*\* broken/.exec(say)?.[1])], ...Object.fromEntries(Object.entries(WAY).map(([k, w]) => [k, ['how-people-vote', (say) => (w.test(say) ? bold(say) : undefined)]])),
};
const median = (l) => (l[(l.length - 1) >> 1] + l[l.length >> 1]) / 2, PRINT = { bill: usd, homerate: (v) => usd(Math.round(v / 10) * 10), cents: (v) => (v ? `${v} ${v === 1 ? 'cent' : 'cents'}` : 'under 1 cent'), tax: usd, student: usd, owe: usd, plan: usd, spend: usd, sales: (v) => `${+v.toFixed(4)}%`, fed: (v) => (v > 0 && fixed(v) === '0' ? 'less than $1' : `$${fixed(v)}`) };
const one = (v) => fixed(v, v && v < 0.095 ? 2 : 1), whole = (v) => fixed(v), share = (v) => `${fixed(v)}%`; for (const k of ['class', 'police', 'jobs', 'theft', 'violent', 'cars', 'burglary']) PRINT[k] = one; for (const k of ['pupils', 'staff', 'water', 'bodies', 'theft-few', 'violent-few']) PRINT[k] = whole; for (const k of ['polls', 'early', 'mail', 'turnout', 'vote', 'bus']) PRINT[k] = share; PRINT.levy = (v) => `${fixed(v)}%`; PRINT.build = (v) => `${fixed(v, 1)} times`; PRINT.grad = (v) => (v < 10 && +fixed(v, 1) % 1 ? fixed(v, 1) : fixed(v)) + '%';
/** A headline without its names and numbers. */
const form = (head) => head.replace(/\$?\d[\d,.]*%?/g, '#').replace(/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twice|half|a third|a quarter|a fifth|a tenth)\b/gi, '#').replace(/(?:about|nearly|more than|less than) #/g, '#').replace(/(?:# (?:times|or) )+#?/g, '# ').replace(/\b(?:City|Town|Village|Borough) hall|The (?:township|county|parish|plantation)|(?:city|town|village|borough) hall|the (?:township|county|parish|plantation)/g, 'HALL').replace(/\b(?:city|cities|towns?|villages?|cities and villages|boroughs?|townships?|county|counties|parish(?:es)?|plantation)\b/g, 'PLACE').replace(/\bin [A-Z][\w. ’-]* (?:County|Parish)/g, 'here');

const TODAY = process.env.TODAY ?? new Date().toISOString().slice(0, 10), QUARTER = `${TODAY.slice(0, 4)}-Q${Math.ceil(Number(TODAY.slice(5, 7)) / 3)}`, called = (name) => plainName(name ?? '').replace(/^(?:City|Town|Village|Township) of /i, '').toLowerCase();
/** What a page would list as missing, by the kind of number that says it is here. */
const MISSING = { bill: ['tax-bill'], homerate: ['tax-bill'], cents: ['receipt', 'property-tax'], tax: ['property-tax'], levy: ['property-tax'], sales: ['sales-tax'], student: ['per-student', 'school-money'], class: ['class-size'], pupils: ['students'], grad: ['graduation'], police: ['police-staff'], staff: ['staff'], jobs: ['staff'], theft: ['property-crime'], violent: ['crime'], 'theft-few': ['property-crime'], 'violent-few': ['crime'], cars: ['vehicle-theft'], burglary: ['burglary'], owe: ['debt'], plan: ['budget'], spend: ['spending'], build: ['building'], water: ['water'], votes: ['results'], vote: ['voted'], turnout: ['voted'], bodies: ['governments'] };
/** Every number is told as of its time. These sentences say how something is counted, or what an office's list says, and may stand in the present. */
const NOW = /\b(?:is|are|has|have|gets?|pays?|charges?|owes?|spends|runs|goes|sets?|decides?|it’s|that’s|comes to)\b/i, COUNTED = /Some [^.]* also run [^.]*\.|The Census Bureau stops counting [^.]*\.|The EPA(?:’s list)? (?:lists|doesn’t say) [^.]*\.|Too much lead or copper isn’t counted as a broken rule, so look for it in the water system’s yearly report\.|A crime that nobody reported isn’t in it\.|Construction isn’t in it\./g;
/** For when a number is, as it stands under the sentence. */
const WHEN = (k, y, from) => ({ bill: `${Number(y) - 4} to ${y}`, homerate: `${Number(y) - 4} to ${y}`, water: `September ${y}`, bodies: `June ${y}`, staff: `March ${y}`, jobs: `March ${y}`, police: from === 'Census Bureau' ? `March ${y}` : y, vote: `November ${y}`, turnout: `November ${y}`, polls: `November ${y}`, early: `November ${y}`, mail: `November ${y}` })[k] ?? y;
/** What a group is called. */
const GROUP = { city: ['cities', 'cities and villages'], town: ['towns', 'townships'], county: ['counties', 'parishes', 'boroughs'], schools: ['districts'] };
/** The words of a phone's first screen, as calm-page.js counts them: the frame of the page, the headline, the line without what the picture shows, who decides, and the caption. */
const count = (t) => t.replaceAll('**', '').trim().split(/\s+/).filter(Boolean).length, MOST = 80, USUAL = 67, screens = [], sentences = (t) => t.split(/(?<!\b(?:[A-Z]|St|Ste|Mt|Ft|Dr|No)\.)(?<=\.) (?=[A-Z{*$\d])/);
const VILLAGES = new Set(['oh', 'mo', 'il', 'ny', 'ne', 'wi', 'mi', 'vt', 'la', 'ms', 'nm']);
function screen(c, base, id, name, county, partly) {
  const group = { city: VILLAGES.has(id.slice(0, 2)) ? 'cities and villages' : 'cities', town: 'towns', county: 'counties', schools: 'school districts' }[c.set[1].split('.')[1]] ?? 'votes on borrowing for schools', shown = sentences(c.line).filter((t, i) => !i || !inPicture(t));
  return { words: 14 + count(name) + (county ? 1 + count(county) : 0) + count(c.head) + count(shown.join(' ')) + (c.kind.startsWith('water') ? 0 : count(`${c.who?.say ?? ''} ${c.who?.next ?? ''}`)) + count(`Each light is one of 1 ${group}${partly ? ' counted' : ''} in ${base.state}.  ${c.from}, ${c.when}. Send this${c.more?.includes('/') ? ' Explore' : ''}`), shown: shown.length };
}
/** How many of a place's violations the EPA lists as resolved, read again from its records. */
const records = us.prepare("SELECT e.text FROM entries e JOIN sources s ON s.pk = e.source JOIN places p ON p.pk = e.place WHERE s.id = 'us/results-drinking-water' AND p.id = ?");
const resolved = (id) => records.all(id).reduce((n_, { text }) => n_ + (/EPA marks (?:it|all of them) resolved/.test(text) ? (/^(?:One|1)\b/.test(text) ? 1 : parseInt(text, 10)) : Number(/(\d+) (?:is|are) resolved/.exec(text)?.[1] ?? 0)), 0);
const THEN = /\b(?:was|were|wasn’t|weren’t|had|got|spent|paid|charged|took|went|rose|grew|fell|voted|came|counted|worked|owed|said|finished|planned|ran|didn’t)\b/i;
/** What an office could call wrong: how it was said before, or a word that is too large for the number. */
const TOO_MUCH = /\b(?:this|last) year\b|\ba year ago\b|\bserve you\b|\bmore voters\b|\bas in most\b|\bmore money\b|\bless money\b|\byearly meeting\b|\btax rate\b|\bcan each set\b|\bbroken rules?\b/i;
/** The house’s own numbers in words. */
const RATIO = { twice: 2, half: 1 / 2, 'a third': 1 / 3, 'a quarter': 1 / 4, 'a fifth': 1 / 5, 'a tenth': 1 / 10, ...Object.fromEntries(['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].map((w, i) => [`${w} times`, i + 2])) }, RATIOS = new RegExp(`\\b(?:(nearly|about|more than|less than) )?(${Object.keys(RATIO).join('|')}|\\d+ times)\\b`, 'i');
const holds = (how, x, r) => ({ nearly: r < x && r > x - 0.35, about: Math.abs(r - x) <= 0.16, 'more than': r > x && r < (x >= 10 ? x + 10 : x + 1), 'less than': r < x && r > x * 0.5 }[how?.toLowerCase()] ?? Math.abs(r - x) <= 0.065 * Math.max(x, 1) * (x < 1 ? x : 1) + 1e-9);
/** "Eight", or "12 or 13". */
const taught = (say, v) => { const all = say.split(' or ').map(word); return all.length === 2 ? v > all[0] + 0.34 && v < all[1] - 0.34 : Math.round(v) === all[0]; };
const QUARTERS = { 'At the start of': 'Q1', 'In spring': 'Q2', 'In summer': 'Q3', 'At the end of': 'Q4' };
/** What the EPA still lists, and the places that lie in no county. */
const open_ = us.prepare("SELECT f.value FROM figures f JOIN measures m ON m.pk = f.measure JOIN places p ON p.pk = f.place WHERE p.id = ? AND m.id = 'us/results-drinking-water/still_open' ORDER BY f.period DESC LIMIT 1"), alone = new Set(us.prepare("SELECT id FROM places WHERE active = 1 AND kind IN ('city','town') AND coalesce(county, '') = ''").all().map((p) => p.id));
/** Without what the Census Bureau filled in itself: that says nothing about a place, nor about who stands beside it. */
const GUESS = { part: ['services-government-jobs/part_time', ''], student: ['spending-schools/current', '', 'spending-schools/estimated_share', 'Day-to-day spending per student'], police: ['services-government-jobs/employees', 'Police'], jobs: ['services-government-jobs/full_time', '', 'services-government-jobs/estimated_share', 'Employees'], spend: ['spending-governments/spending', '', 'spending-governments/estimated_share', 'Spending'] }, guesses = new Map();
/** What the federal files say about each place: the districts that have land in it, who runs a system, which systems two bodies pay for, whose teachers nobody can count, and
    where a sales tax changes in one part only. Read again here, by the federal numbers. */
const evidence = (name) => readFileSync(join(import.meta.dirname, '../../registry/evidence', name), 'utf8').trimEnd().split('\n').slice(1).map((l) => l.split('\t')), countyOf = new Map(us.prepare('SELECT id, county FROM places WHERE active = 1').all().map((p) => [p.id, p.county]));
const RUNS = new Map(evidence('school-systems.tsv').map((l) => [l[1], l])), nces = new Map([...us.prepare("SELECT id, nces_id FROM places WHERE kind = 'school'").all().map((p) => [p.id, p.nces_id]), ...evidence('school-systems.tsv').map(([n_, id]) => [id, n_])]), LAND = new Map(evidence('school-areas.tsv').map(([id, all]) => [id, all.split(' ')])), DOUBTED = new Set(evidence('teachers-doubted.tsv').map((l) => l[0])), PARTLY = new Set(evidence('sales-parts.tsv').map((l) => l[0])), LOW = evidence('bills-below-200.tsv').map((l) => l[0]), SHORT = new Set(evidence('crime-months.tsv').map((l) => `${l[0]}|${l[1]}`)), INSIDE = new Map(evidence('places-inside-towns.tsv').map(([id, all]) => [id, all.split(' ').length]));
/** Indiana's law gives each county a council. */
const DECIDERS = JSON.parse(readFileSync(join(import.meta.dirname, '../../registry/deciders.json'), 'utf8'));
const JOINT = new Set(['va/greensville-county', 'va/williamsburg', 'va/james-city-county', 'va/alleghany-county']), REGION = new Map(Object.entries(JSON.parse(readFileSync(join(import.meta.dirname, '../../places/us/results-drinking-water/proof.json'), 'utf8')).replay.places).map(([number, id]) => [id, /^\d/.test(number)]));
const marks = us.prepare('SELECT p.id, f.period, f.value, f.status FROM figures f JOIN measures m ON m.pk = f.measure JOIN places p ON p.pk = f.place WHERE m.id = ? AND f.category = ?');
const guessed = (k) => guesses.get(k) ?? guesses.set(k, (() => { const [m, c, s, of] = GUESS[k], all = new Set(); for (const f of marks.iterate(`us/${m}`, c)) if (f.status === 'estimated') all.add(`${f.id}|${/\d{4}(?:-\d\d)?/.exec(f.period)[0].replace(/-03$/, '')}`); if (s) for (const f of marks.iterate(`us/${s}`, of)) if (f.value > 50) all.add(`${f.id}|${/\d{4}(?:-\d\d)?/.exec(f.period)[0].replace(/-03$/, '')}`); return all; })()).get(k);
function counted(state, base, key, rows) {
  const [k, pool] = key.split('.');
  if (k === 'staff') { for (const [i, r] of Object.entries(rows.r)) r.forEach((v, n) => { if (v !== null && guessed('jobs').has(`${state}/${base.places[pool][i][0]}|${rows.y[n]}`)) wrong('an estimate among the counts', `${state}/${base.places[pool][i][0]} ${rows.y[n]}`); }); return rows; }
  /* A district with far more teachers than all of its schools together says nothing about the others, either. */
  if (k === 'class') return { ...rows, r: Object.fromEntries(Object.entries(rows.r).filter(([i]) => !DOUBTED.has(nces.get(`${state}/${base.places[pool][i][0]}`)))) };
  if (!GUESS[k] || !/Census/.test(rows.by)) return rows;
  const r = Object.fromEntries(Object.entries(rows.r).map(([i, r]) => [i, r.map((v, n) => (guessed(k).has(`${state}/${base.places[pool][i][0]}|${rows.y[n]}`) ? null : v))]).filter(([i, r]) => r[rows.r[i].findLastIndex((v) => v !== null)] !== null && (k !== 'student' || r.at(-1) !== null)));
  return { ...rows, r };
}
const LEANS = /\b(?:only|just|still|even|anyway|ordinary|merely|actually|off the chart|as much as)\b(?! \d)/i, silent = new Map(), largestOf = new Map(), apartBy = [];
const states = readdirSync(join(homes, 'scenes')).filter((s) => /^\w\w$/.test(s) && (!only || only.includes(s))), opens = new Map(); let places = 0, scenes = 0, towns = 0, largest = 0, heavy = 0;
for (const state of states) {
  const files = new Map(), open = (name) => files.get(name) ?? files.set(name, read(`${name}.json`)).get(name), base = open(`explore/${state}`), nameOf = new Map(Object.entries(base.places).flatMap(([pool, list]) => (pool === 'schools' ? [] : list.map((p) => [`${state}/${p[0]}`, p[1]])))), answers = new Map(), sorted = new Map();
  /* A bill below $200 has no number. Its place counts all the same, at the low end, when somebody says what is usual. */
  const kinds_ = new Map(['city', 'town', 'county'].flatMap((p) => base.places[p].map((q) => [`${state}/${q[0]}`, p]))), low = (key) => (key.startsWith('bill.') ? LOW.filter((id) => kinds_.get(id) === key.slice(5)).length : 0);
  /* Three, and three of a hundred, have to be near the middle one, or nobody can call it the usual: within a fifth of it, six points of a share, two of a change, or one of what is counted whole. */
  const alone_ = (all, mid, least, only_) => { const near = only_ ?? Math.max(least, 0.2 * Math.abs(mid)), many = all.filter((x) => Math.abs(x - mid) <= near).length; return many < 3 || many < 0.03 * all.length; };
  /* Every name that a district goes by, whole and without "School District", and how many go by it. */
  const goesBy = (name) => new Set([name, name.replace(/ (?:Community |Consolidated |Unified |Independent |Public |City |Local |Township High )*School (?:District|System)\b.*$/, '').replace(/ Public Schools$/, '')]), byName = new Map(), call = calls(base); for (const [, name] of base.places.schools) for (const x of goesBy(name)) byName.set(x, (byName.get(x) ?? 0) + 1);
  const line = (set) => { const key = set.join('|'); if (sorted.has(key)) return sorted.get(key); const rows = counted(state, base, set[1], open(set[0]).rows[set[1]]), k = rows.y.indexOf(set[2]), all = Object.entries(rows.r).filter(([, r]) => r[k] !== null && r[k] !== undefined).map(([i, r]) => [Number(i), r[k]]).sort((a, b) => a[1] - b[1]); const below = k === rows.y.length - 1 ? low(set[1]) : 0; return sorted.set(key, { rows, k, all, below, count: all.length + below, mid: all.length && median([...Array(below).fill(0), ...all.map(([, v]) => v)]) }).get(key); };
  const litOf = (c) => { const sky = `lights|${c.set.join('|')}|${c.since}`; return sorted.get(sky) ?? sorted.set(sky, new Set(lightsOf(c.set, base, open(c.set[0]), c.since).map((x) => x.i))).get(sky); };
  for (const f of readdirSync(join(homes, state))) { const file = read(`${state}/${f}`); for (const id of Object.keys(file.places)) answers.set(id, homeIn(file, id)); }
  for (const f of readdirSync(join(homes, 'scenes', state))) { const file = read(`scenes/${state}/${f}`); for (const id of Object.keys(file.places)) {
    /* A whole dollar and a tax that changes on a day are held by check-dollars.mjs. */
    const led = scenesIn(file, id), list = led.filter((c) => !/^dollar\.|^sales\.(?:up|down)$/.test(c.kind)), lead = led[0] === list[0] ? list[0] : undefined, size = Buffer.byteLength(JSON.stringify(file.places[id])); places++; largest = Math.max(largest, size); /* A tax that changes comes with its lights and the words of the day after. */ if (size > 2560) heavy++; if (!list.length) { if (!id.includes('/schools/')) towns++; continue; }
    const first = lead && KINDS[lead.kind], school = id.includes('/schools/'), town = !school && !base.places.county.some((p) => `${state}/${p[0]}` === id);
    if (first?.later || first?.hard) wrong('something bad opens a page', `${id}: ${list[0].head}`);
    if (list.filter((c) => KINDS[c.kind].hard).length > 1) wrong('two bad things', id);
    if (new Set(list.map((c) => KINDS[c.kind].topic)).size < list.length) wrong('one subject twice', id);
    if (!school) towns++; if (!school && lead) { const k = form(lead.head); opens.set(k, (opens.get(k) ?? 0) + 1); }
    for (const c of list) {
      scenes++;
      const gone = answers.get(id)?.none?.filter((x) => MISSING[c.kind.split('.')[0]]?.includes(x)) ?? [];
      if (gone.length && !gone.every((x) => c.fills?.includes(x))) wrong('shown here, and listed as missing', `${id} [${c.kind}]: ${gone}`);
      if (!c.who) silent.set(c.kind, (silent.get(c.kind) ?? 0) + 1); else if (!/^[A-Z].*\.$/.test(c.who.say) || /undefined|  /.test(c.who.say) || /\b(?:can each set|yearly)\b/.test(c.who.say)) wrong('who decides', `${id}: ${JSON.stringify(c.who)}`);
      if (c.who?.next) { met('meetings'); if (/ meets next on /.test(c.who.next) === !!councilOf(id)?.facts.agendas) wrong('a next meeting, and we read only agendas', `${id}: ${c.who.next}`); const [, day, h, min = '00', half] = /, (\w+ \d+, \d{4})(?:, at (\d+)(?::(\d\d))? (am|pm))?\.$/.exec(c.who.next) ?? [], clock = h ? `${String((Number(h) % 12) + (half === 'pm' ? 12 : 0)).padStart(2, '0')}:${min}` : '00:00', from = day && `${new Date(`${day} 12:00 UTC`).toISOString().slice(0, 10)}T${clock}:00`; if (!from || !new RegExp(`^${from}(?:[+-]\\d\\d:\\d\\d|Z)$`).test(c.who.until) || !(Date.parse(c.who.until) > Date.parse(`${TODAY}T00:00:00Z`))) wrong('a meeting', `${id}: ${JSON.stringify(c.who)}`); }
      if (LEANS.test(`${c.head} ${c.line} ${c.then ?? ''} ${c.who?.say}`)) wrong('a sentence that leans', `${id}: ${c.head} | ${c.line}`);
      if (c.guess) wrong('a guess', id);
      if (!answers.get(id)) wrong('no answers to hold it against', id);
      if (/[{}`\\]|\$(?!\d)/.test(`${c.head} ${c.line} ${c.then?.join(' ') ?? ''} ${c.who?.say ?? ''} ${c.who?.next ?? ''}`.replace(/\{[WV]\}/g, ''))) wrong('a sign that is no word', `${id}: ${c.head} | ${c.line}`);
      /* Every number is told as of its time, in the past, and with its year. A sentence without a verb has its year itself. */
      const vote_ = c.set[1] === 'yes', from_ = vote_ ? c.when : c.set[2], plainly = `${c.head} ${c.line}`.replaceAll('**', '').replace(COUNTED, ''), coming = !!c.day, bodies_ = c.kind.startsWith('bodies'); met('told as of then');
      if (!coming && !bodies_ && NOW.test(plainly)) wrong('told as if it were so today', `${id} [${c.kind}] ${plainly}`);
      if (!vote_ && c.when !== WHEN(c.set[1].split('.')[0], from_, c.from)) wrong('the time under a sentence', `${id} [${c.kind}] ${c.from}, ${c.when}: ${from_}`);
      /* The year stands in the words, too, but for a survey, a list of five years and a change, which say how many years. */
      const [m_, side_] = c.kind.split('.'); if (!vote_ && !/^(?:bill|homerate|water|bodies)$/.test(m_) && !(/^(?:up|down)$/.test(side_) && /^(?:tax|student|owe)$/.test(m_)) && !plainly.includes(from_.replace(/-Q\d$/, ''))) wrong('no year', `${id} [${c.kind}] ${plainly}`);
      if (/\bcame by mail\b|\bby mail\b/.test(plainly) || (m_ === 'mail' && !/ (?:were on mail ballots|was on a mail ballot)\.$/.test(c.head.replace(/,.*/, '')) && !/ mail ballot/.test(c.head))) wrong('a mail ballot can be brought to a drop box', `${id} [${c.kind}] ${plainly}`);
      /* What check-water.mjs asks of every page: who says how many rules were broken, or that none was, says that lead isn't among them, and nobody calls water safe. */
      if (m_ === 'water' || CLAIMS.test(plainly)) { met('lead'); if (!c.line.includes(LEAD)) wrong('broken rules without a word about lead', `${id} [${c.kind}] ${plainly}`); }
      if (/\bsafe\b/i.test(plainly)) wrong('safe', `${id} [${c.kind}] ${plainly}`);
      /* The residents' third round. */
      if (/for its size/.test(plainly)) wrong('for its size, and the others are of every size', `${id} [${c.kind}] ${plainly}`);
      if (/\bcouncil\b/.test(`${plainly} ${c.who?.say} ${c.who?.next ?? ''}`) && !councilOf(id)?.facts && !(DECIDERS.county[state] && c.who?.say.startsWith(`The ${DECIDERS.county[state].name.replace(/^the /, '')} `))) wrong('a council that we don’t know of', `${id}: ${c.who?.say}`);
      if (/^(?:theft|violent|cars|burglary)/.test(m_)) { met('all months of a police count'); if (SHORT.has(`${id}|${c.set[2]}`) || (/\.down$/.test(c.kind) && SHORT.has(`${id}|2022`)) || (/than in 2022/.test(plainly) && SHORT.has(`${id}|2022`))) wrong('a count of crimes that lacks months', `${id} [${c.kind}] ${plainly}`); }
      if (/[Ss]chools’ schools|system’s schools|system schools|\bfor The\b|\bat The\b/.test(plainly)) wrong('a name said twice', `${id} [${c.kind}] ${plainly}`);
      if (!vote_) { const partly_ = litOf(c).size + (c.since ? 0 : low(c.set[1])) < base.places[c.set[1].split('.')[1]].length, said_ = /of the other [\d,]+ ([a-z ]+?)( counted)? in [A-Z]/.exec(c.line), sales_ = /goes (?:up|down) in [\d,]+ of [\d,]+ ([a-z ]+?)( counted)?\./.exec(c.line); if (said_ && !/^small /.test(said_[1])) { met('how many there are, or were counted'); if (!!said_[2] !== partly_) wrong('all of them, and some weren’t counted', `${id} [${c.kind}] ${c.line}`); } if (sales_ && !!sales_[2] !== partly_) wrong('all of them, and some weren’t counted', `${id} [${c.kind}] ${c.line}`); }
      if (m_ === 'water' && !/five years/.test(`${c.head} ${c.line}`)) wrong('no years', `${id} [${c.kind}] ${plainly}`);
      if (vote_ && !/^(?:It needed 60\. )?In \w+ \d{4}, /.test(c.line)) wrong('no year', `${id} [${c.kind}] ${plainly}`);
      if (vote_ && (!/\*\* voted to borrow for /.test(c.head) || !/It needed 60\./.test(`${c.head} ${c.line}`))) wrong('a vote without what it was about', `${id} [${c.kind}] ${plainly}`);
      if (!THEN.test(c.head) && !/\b20\d\d\b/.test(c.head) && !coming && !bodies_ && !c.kind.startsWith('water')) wrong('a headline without a verb or a year', `${id} [${c.kind}] ${c.head}`);
      const front = /^(?:In|For) (\d{4}(?:-\d\d)?), /.exec(c.head)?.[1]; if (/^(?:cents|tax)\.(?:high|low|mid)$/.test(c.kind) ? /^In |\bin \d{4}(?!\.)/.test(plainly.replace(/due in \d{4}/, '')) : /^For \d/.test(c.head) && !c.kind.startsWith('plan')) wrong('a tax is for a year, and all else is in one', `${id} [${c.kind}] ${plainly}`); if (front && front !== from_) wrong('the year of the headline', `${id} [${c.kind}] ${c.head}: ${from_}`);
      if (c === lead && !school) { const partly_ = !vote_ && litOf(c).size < base.places[c.set[1].split('.')[1]].length, at_ = ['city', 'town', 'county'].flatMap((p) => base.places[p].filter((q) => `${state}/${q[0]}` === id))[0], s_ = screen(c, base, id, nameOf.get(id) ?? '', at_?.[3] >= 0 ? base.places.county[at_[3]][1] : '', partly_); screens.push(s_.words); if (c.then) s_.words = Math.max(s_.words, screen({ ...c, head: c.then[0], line: c.then[1] }, base, id, nameOf.get(id) ?? '', at_?.[3] >= 0 ? base.places.county[at_[3]][1] : '', partly_).words); if (s_.words > MOST) wrong('too many words for the first screen', `${s_.words} ${id} [${c.kind}] ${c.head} | ${c.line}`); if (s_.shown > 3) wrong('more than two sentences and a comparison', `${id} [${c.kind}] ${c.line}`); }
      /* The nine findings of the second review. */
      if (/^vote\./.test(c.kind)) { const v_ = open(c.set[0]).rows[c.set[1]], n_ = v_.r[c.me][v_.y.indexOf(c.set[2])], by_ = table(`${state}/${base.places[c.set[1].split('.')[1]][c.me][0]}`, v_.active ? 'elections-run/registered_active' : 'elections-run/registered', c.set[2]), voted_ = table(`${state}/${base.places[c.set[1].split('.')[1]][c.me][0]}`, 'elections-run/voted', c.set[2]); met('who the voters are'); if (Math.abs((100 * voted_) / by_ - n_) > 0.06 || !c.head.includes(v_.active ? '** active voters' : '** registered voters') || !!v_.active !== /listed as inactive aren’t counted/.test(c.line)) wrong('which voters are counted', `${id} [${c.kind}] ${c.head} | ${c.line}: ${voted_} of ${by_}`); }
      if (/decides how much of its own money the schools get/.test(c.who?.say)) { const s_ = base.places.schools[c.me][0], of_ = `${state}/${s_}`; met('who pays for the schools'); if (JOINT.has(of_) || RUNS.get(of_)?.[2] || state === 'nj' || (state === 'tn' && countyOf.get(of_))) wrong('schools that two bodies pay for', `${id}: ${c.who.say}`); }
      if (/local money/.test(c.who?.say)) wrong('who pays for the schools', `${id}: ${c.who.say}`);
      if (c.kind.startsWith('water') && c.who) { met('who enforces the water rules'); if ((REGION.get(id) || state === 'wy' || state === 'dc') !== /^The EPA sets and enforces these rules\.$/.test(c.who.say)) wrong('who enforces the water rules', `${id}: ${c.who.say}`); }
      if (/^sales\.(?:up|down)$/.test(c.kind) && PARTLY.has(id)) wrong('a sales tax that changes in one part of the city', `${id}: ${c.head}`);
      if (state === 'mn' && c.set[1] === 'cents.county' && /city halls/.test(c.line)) wrong('towns counted as city halls', `${id}: ${c.line}`);
      if (/\bhalf of\b/i.test(`${c.head} ${c.line}`) && !/^More than half of /.test(c.line.split('. ').at(-1))) wrong('a half that nobody counted', `${id} [${c.kind}] ${c.line}`);
      if (TOO_MUCH.test(`${plainly.replace(LEAD, '')} ${c.who?.say ?? ''}`)) wrong('a word that an office could call wrong', `${id} [${c.kind}] ${plainly}`);
      /* A city in no county has no county's number beside it, and shares its tax with none. */
      if (alone.has(id)) { met('in no county'); if (c.set[1].endsWith('.county') || (/^(?:bill|homerate)/.test(c.kind) && /\bcounty\b/i.test(c.who?.say))) wrong('a county for a place that lies in none', `${id} [${c.kind}] ${c.head} | ${c.who?.say}`); }
      /* Where several districts serve a place, the sentence says which one. A county's page opens on none of them. */
      if (c.set[1].endsWith('.schools') || c.set[1] === 'yes') {
        const ours = c.set[1] === 'yes' ? open(c.set[0]).places[c.me][0] : `${state}/${base.places.schools[c.me][0]}`, land = LAND.get(id), many_ = land?.length !== 1 || land[0] !== nces.get(ours.startsWith(`${state}/`) ? ours : `${state}/${ours}`), its = c.set[1] === 'yes' ? open(c.set[0]).places[c.me][1] : base.places.schools[c.me][1];
        if (!school && many_) { met('names its district'); if (land && c.set[1] !== 'yes' && !land.includes(nces.get(ours))) wrong('a district that has no land here', `${id} [${c.kind}] ${c.head} (${its})`); if (!c.head.includes(plainName(its).split(' ')[0])) wrong('one of several districts, without its name', `${id} [${c.kind}] ${c.head} (${its})`); if (!town) wrong('a county’s page with one of its districts', `${id}: ${c.head}`); }
        if (c.kind.startsWith('class') && DOUBTED.has(nces.get(ours))) wrong('a doubted count of teachers', id);
      }
      if (c === lead && from_ < '2020' && list.some((o) => !KINDS[o.kind].later && (/\d{4}/.exec(o.when)?.[0] ?? '2026') >= '2020')) wrong('a count from before 2020 opens the page', `${id}: ${c.head}`);
      if (/\b0%|\b0 (?:more|fewer)\b/.test(c.head.replaceAll('**', ''))) wrong('nothing changed, told as a change', `${id}: ${c.head}`);
      const [m, side] = c.kind.split('.'), tell = `${id} [${c.kind}] ${c.head} | ${c.line}`, text = `${c.head} ${c.line}`.replaceAll('**', '');
      if (/undefined|NaN|null|Infinity|\[object| {2}|\.\.| ,| \.|\*\*\*/.test(`${c.head} ${text.replace('{V}', 'x')}`) || !/^[A-Z\d$].*[.]$/.test(c.head.replaceAll('**', '')) || (c.head.match(/\*\*/g) ?? []).length !== 2) wrong('a sentence', tell);
      if (lines(c.head) > 3 && lines(c.head, 34) > 3) wrong('too long for three lines', tell);
      if (/—|\bprices\b|\bgovernment\b(?! )/.test(text)) wrong('a word', tell);
      if (c.set[1] === 'yes') { const v = open(c.set[0]).rows.yes.r[c.me][0]; if (`${fixed(v)} of 100` !== c.own || !(v > 50 && v < 60)) wrong('votes', tell); met('votes'); continue; }
      if ((line(c.set).rows.r[c.me]?.[line(c.set).k] ?? null) === null) { wrong('a number that isn’t there, or that was filled in', tell); continue; }
      const l = line(c.set), v = l.rows.r[c.me]?.[l.k], pool = c.set[1].split('.')[1], key = c.set[1].split('.')[0], print = PRINT[key], who = `${state}/${base.places[pool][c.me][0]}`;
      const own = key === 'cents' && /%$|^0 cents$/.test(c.own) ? `${v}${c.own.endsWith('%') ? '%' : ' cents'}` : key === 'bill' && v >= 10000 ? '$10,000 or more' : key === 'levy' && v < 0 ? `${fixed(-v)}%` : print(v).replace(/^\$0\.00$/, '$0');
      if (own !== c.own) wrong('the light and the words', `${tell}: ${own}, not ${c.own}`);
      /* Our own number is said, in one of the two sentences. Nothing, one teacher for so many, and a change say it in other words. */
      const digits_ = own.replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
      if (digits_ && v && !/\.(?:none|one|some|top|topmid|clean|open|broken)$|^sales\.(?:up|down)$|^cars|^burglary|^build/.test(c.kind) && !text.replace(/,/g, '').includes(digits_.replace(/,/g, '')) && !(key === 'bodies' && WORD[Object.keys(WORD)[v]] === v && new RegExp(`\\b${Object.keys(WORD)[v]}\\b`, 'i').test(c.head)) && !(key === 'levy') && !/early every vote|very student/.test(c.head)) wrong('our own number isn’t said', tell);
      /* A number that the headline turns into words: how many people for one job, how many students for a teacher, how many times the usual. */
      const every = /for every \*\*([\d,]+) people/.exec(c.head)?.[1]; if (every) { met('one for so many'); if (n(every) !== Math.round(1000 / v)) wrong('one for so many', `${tell}: ${1000 / v}`); }
      const students_ = /\*\*([\w,]+(?: or [\w,]+)?) students\*\* for each teacher\.$/.exec(c.head); if (students_) { met('students for a teacher'); if (!taught(students_[1], v)) wrong('students for a teacher', `${tell}: ${v}, ${line(c.set).mid}`); }
      /* Half of the readers asked "usual for whom?", and all six in Dayton heard in "316% higher" that crime had just gone up by that. */
      met('nothing is usual'); if (/\busual\b|\d+%\*{0,2} (?:higher|lower)\b|\bthe record doesn’t say\b/i.test(`${c.head} ${c.line}`)) wrong('usual, or so many percent higher, or a record that doesn’t say', tell);
      /* The door: the explorer has to open on the same number, of the same body and the same year. */
      if (c.more?.includes('/')) {
        const h = answers.get(id), to = view(base, { id, name: nameOf.get(id) ?? '', pool: school ? 'schools' : ['city', 'town', 'county'].find((p) => base.places[p].some((q) => `${state}/${q[0]}` === id)), s: h?.s, c: h?.c }, wanted(c.more), TODAY); met('the explorer opens on it');
        if (!to || to.m.id !== key || `${state}/${to.places[to.me][0]}` !== who || to.rows.y[to.k] !== c.set[2] || value(to, to.me, to.k) !== v) wrong('the explorer opens on something else', `${id} [${c.kind}] ${c.more}: ${to && `${to.m.id} of ${to.places[to.me][0]} in ${to.rows.y[to.k]}, ${value(to, to.me, to.k)}`}`);
        else if (/since-/.test(c.more) && !/^(?:theft|violent)/.test(c.kind) && !c.line.includes(` than in ${to.rows.y[to.from]}`) && word(/ than ([\w,]+) years? before/.exec(c.line)?.[1]) !== Number(c.set[2].slice(0, 4)) - Number(to.rows.y[to.from].slice(0, 4))) wrong('the explorer opens on another change', `${id} [${c.kind}] ${c.more}: ${to.rows.y[to.from]}`);
      }
      /* The answer of /ask, for the place whose number it is. */
      const h = answers.get(who), [ask, says] = SAYS[key] ?? [], a = ask && h?.a.find((x) => x[0] === ask), theirs = a && says(a[1], a);
      if (theirs !== undefined && theirs !== null) {
        const t = String(theirs), digits = /\.(\d+)/.exec(t)?.[1].length ?? 0; met(key);
        if (t.includes('or more') ? own !== t : Math.abs(v - n(t)) > 0.5 * 10 ** -digits + 1e-6 && fixed(v, digits) !== fixed(n(t), digits)) wrong(`/ask says another ${key}`, `${id}: ${own} (${c.set[2]}), and /ask ${ask}: ${a[1].slice(0, 110)}`);
      } else if (key === 'homerate') { const bill = n(bold(h?.a.find((x) => x[0] === 'tax-bill')?.[1] ?? '')), home = n(bold(h?.a.find((x) => x[0] === 'home-value')?.[1] ?? '')); if (bill && home) { met(key); if (Math.abs((1e5 * bill) / home - v) > 1) wrong('/ask says another homerate', `${id}: ${v}, and ${bill} on ${home}`); } }
      else if (key === 'fed') { const [f1, s1, l1] = ['federal', 'state', 'local'].map((k) => table(who, `spending-schools/${k}`, c.set[2])); met(key); if (Math.abs((100 * f1) / (f1 + s1 + l1) - v) > 0.01) wrong('the table says another share', tell); }
      else if (key === 'sales') { const say = h?.a.find((x) => x[0] === 'sales-tax')?.[1] ?? '', now = /, is \*\*([\d.]+)%/.exec(say)?.[1], then = /goes to ([\d.]+)%/.exec(say)?.[1], is = /up|down/.test(side) ? then ?? now : now; if (is) { met(key); if (Math.abs(n(is) - v) > 1e-6) wrong('/ask says another sales tax', `${tell}: ${say}`); } }
      if (key === 'cars' || key === 'burglary') { const say = h?.a.find((x) => x[0] === (key === 'cars' ? 'vehicle-theft' : 'burglary'))?.[1], told = /Police counted [\d,]+ in 2022 and \*\*([\d,]+)\*\* in 2025/.exec(c.line)?.[1]; if (say) { met(key); if (n(bold(say)) !== n(told)) wrong(`/ask says another ${key}`, `${tell}: ${say}`); } }
      if (key === 'levy') { const say = h?.a.find((x) => x[0] === 'property-tax')?.[1], told = /It was \*\*(\$[^*]+)\*\*/.exec(c.line)?.[1], is = /\*\*(\$[^*]+)\*\*/.exec(say)?.[1]; if (is) { met('levy'); const [a, b] = [is, told ?? ''].map((t) => n(t.replace(/ .*/, ''))), step = 10 ** -(/\.(\d+)/.exec(is)?.[1].length ?? 0); if (is !== told && !(a <= 1e5 && !/ million$/.test(is + told) && Math.abs(a - b) <= 500) && !(/ million$/.test(is) && / million$/.test(told) && Math.abs(a - b) <= 0.5 * step + 0.0051)) wrong('/ask says another property tax', `${tell}: ${say}`); } }
      if (key === 'levy') { const [, now_, was_] = /It was \*\*\$([\d,.]+(?: million)?)\*\*(?: for \d{4})?, after \$([\d,.]+(?: million)?) for \d{4}\./.exec(c.line) ?? [], amount = (t) => n(t.replace(' million', '')) * (/million/.test(t) ? 1e6 : 1), step = (t) => (/million/.test(t) ? (amount(t) >= 1e8 ? 5e4 : 5e3) : amount(t) >= 1e5 ? 500 : 0.5); if (!now_ || 100 * ((amount(now_) - step(now_)) / (amount(was_) + step(was_)) - 1) > v + 0.02 || 100 * ((amount(now_) + step(now_)) / (amount(was_) - step(was_)) - 1) < v - 0.02) wrong('a percent that the two amounts don’t give', tell); }
      if (key === 'levy') {
        const says_ = /More than half of .+? (?:went up by (\d+)% to (\d+)%|went up by (\d+)% or less, or stayed the same|went down by (\d+)% to (\d+)%|moved between (\d+)% less and (\d+)% more)\.$/.exec(c.line), [a, b] = !says_ ? [] : says_[1] ? [+says_[1], +says_[2]] : says_[3] ? [0, +says_[3]] : says_[4] ? [-says_[5], -says_[4]] : [-says_[6], +says_[7]], in_ = l.all.filter(([, x]) => x >= a && x <= b).length; met('counted, more than half');
        if (!says_ || 2 * in_ <= l.all.length) wrong('more than half, and it isn’t', `${tell}: ${in_} of ${l.all.length}`);
      }
      if (key === 'staff') { const p = table(who, 'services-government-jobs/part_time', `${c.set[2]}-03`), told = /r[au]ns? on \*\*(\w+) part/.exec(c.head)?.[1] ?? /^(\w[\w,]*) (?:more worked|people worked|person worked) part time/.exec(c.line)?.[1] ?? (/^Nobody worked part time/.test(c.line) ? '0' : undefined); if (told && word(told) !== (p ?? 0)) wrong('part time', `${tell}: ${p}`); if (told && guessed('part').has(`${who}|${c.set[2]}`)) wrong('an estimate of part-time workers', tell); }
      if (/^(?:theft|violent|cars|burglary)\.down$/.test(c.kind)) {
        const [, a, what_, b] = /^Police counted ([\d,]+)( thefts and break-ins| violent crimes)? in 2022 and \*\*([\d,]+)\*\* in 2025\. That was /.exec(c.line) ?? [], fell = /\*\*(\d+)%/.exec(c.head)?.[1], ids_ = { theft: ['police_property', 'county_police_property', 'sheriff_property'], violent: ['police_violent', 'county_police_violent', 'sheriff_violent'] }[key], in_ = (y) => ids_?.map((q) => table(who, `results-crime/${q}`, y)) ?? []; met('how far crime fell');
        if (!a || (fell && Math.abs(Number(fell) - 100 * (1 - n(b) / n(a))) > 0.5 + 1e-9) || !c.line.includes(`That was ${own} for every 1,000 people.`) || (ids_ && (!in_('2022').includes(n(a)) || !in_('2025').includes(n(b)))) || (what_ ?? '') !== ({ theft: ' thefts and break-ins', violent: ' violent crimes' }[key] ?? '')) wrong('how far crime fell', tell);
      }
      if (/^theft\.(?:low|high)$/.test(c.kind)) { met('how many crimes'); if (n(/Police counted \*\*([\d,]+)\*\*/.exec(c.line)?.[1]) !== table(who, 'results-crime/police_property', '2025')) wrong('how many crimes', tell); const four = ['2022', '2023', '2024', '2025'].map((y) => table(who, 'results-crime/police_property', y)); if (/lowest/.test(c.head) && (four.some((x) => x === undefined) || four.slice(0, 3).some((x) => x <= four[3]))) wrong('not the lowest', `${tell}: ${four}`); const than = /, (\d+)% (fewer|more) than in 2022\./.exec(c.line); if (than ? Math.round(100 * Math.abs(four[3] / four[0] - 1)) !== Number(than[1]) || (than[2] === 'fewer') !== four[3] < four[0] : side === 'high' && !/, about as many as in 2022\./.test(c.line)) wrong('how crime moved', `${tell}: ${four}`); if (!text.includes(own)) wrong('crimes without the number for 1,000 people', tell); }
      /* The middle one and how many there are, counted again. */
      const moves = (/\.(?:up|down)$/.test(c.kind) && !['cars', 'burglary', 'theft', 'violent', 'sales'].includes(m)) || m === 'pupils', group = /In the middle of (?:([\d,]+) (.+?) counted in ([A-Z][\w ]+?)|([A-Z][\w ]+?)’s? (.+?)) it (?:was|is) /.exec(c.line), usual = /In the middle of .+? it (?:was|is) (under 1(?: cent|%)|\$?[\d.,]*\d%?(?: cents?)?)(?=\.| a person| of )/.exec(c.line), mid = !moves && usual ? ['', '', usual[1]] : moves ? /In the middle of .+? it was (?:(\d+)% (more|less)|about the same)\./.exec(c.line) : null;
      if (moves && !mid) wrong('a change without the usual one', tell);
      if (group) { met('who stands beside'); if (!GROUP[pool].includes(group[2] ?? group[5]) || (group[3] ?? group[4]) !== base.state || !!group[1] !== l.count < 0.6 * base.places[pool].length) wrong('who stands beside', `${tell}: ${l.count} of ${base.places[pool].length}`); } else if (!/^(?:levy|bill\.top|bill\.topmid|sales\.(?:up|down)|owe\.none|build|water|violent-few|theft-few|staff\.none)/.test(c.kind)) wrong('nobody to stand beside', tell);
      if (mid && !moves && m !== 'levy') { met('the middle one'); const is = key === 'bill' && l.mid >= 10000 ? '$10,000' : print(l.mid); if (is.replace(/ cents?| times/, '') !== mid[2].replace(/ cents?/, '').replace(key === 'cents' && own.endsWith('%') ? '%' : / $/, '')) wrong('the middle one', `${tell}: ${is}`); }
      if (['tax', 'owe', 'plan', 'spend'].includes(m) && (v > 10 * l.mid || (v < l.mid / 10 && m !== 'owe'))) wrong('ten times the usual, or a tenth of it', tell);
      if (m === 'fed' && v > 0 && c.head.includes('$0 of every')) wrong('nothing, where there is a little', tell);
      if (m === 'fed' && l.mid < 1) wrong('a middle district without federal money', tell);
      if (/\*\* [A-Z]\S* .*(?:County|Parish|Borough) in November/.test(c.line)) wrong('a sentence', tell);
      const w_ = (k) => l.rows.worth?.[k] ?? 1;
      if (/close to the middle/.test(text) && !moves) { met('somebody near the usual'); if (l.near === undefined) l.near = alone_(l.all.map(([, x]) => x), l.mid, ['bodies', 'staff'].includes(key) ? 1 : 0, ['polls', 'early', 'mail', 'turnout', 'vote', 'grad', 'levy'].includes(key) ? 6 : undefined) || (l.below && l.mid <= l.all[0][1]); if (l.near) wrong('the usual, and hardly anybody is near it', `${tell}: ${l.mid}`); }
      if ((key === 'homerate' && LOW.filter((id_) => kinds_.get(id_) === pool).length > 0.02 * l.all.length) || (key === 'bill' && moves && l.below > 0.1 * l.all.length)) wrong('a middle without those who have no number', tell);
      if (mid && moves) {
        const r = l.rows.r[c.me], a_ = r.findIndex((x) => x !== null && x !== undefined), both = Object.values(l.rows.r).filter((q) => q[a_] > 0 && q[l.k] !== null && q[l.k] !== undefined && !(key === 'bill' && (q[l.k] >= 10000 || q[a_] >= 10000))).map((q) => 100 * ((q[l.k] * w_(l.k)) / (q[a_] * w_(a_)) - 1)).sort((x, y) => x - y), is = Math.round(median(both)), known_ = `near|${c.set.join('|')}|${a_}`, says_ = mid[1] ? (mid[2] === 'less' ? -1 : 1) * Number(mid[1]) : 0; met('the middle change');
        if (is !== says_) wrong('the middle change', `${tell}: ${is}`);
        if (sorted.get(known_) ?? sorted.set(known_, alone_(both, median(both), 2)).get(known_)) wrong('the usual change, and hardly anybody is near it', `${tell}: ${is}`);
      }
      const size_ = /(?:for|middle of) ([\d,]+) [a-z ]+ counted in /.exec(c.line.replace(/of the other [\d,]+ .*$/, ''));
      const both_ = moves ? Object.values(l.rows.r).filter((q) => q[l.rows.r[c.me].findIndex((x) => x !== null && x !== undefined)] > 0 && q[l.k] !== null && q[l.k] !== undefined && !(key === 'bill' && (q[l.k] >= 10000 || q[l.rows.r[c.me].findIndex((x) => x !== null && x !== undefined)] >= 10000))).length : l.count;
      if (size_ && n(size_[1]) !== both_) wrong('how many', `${tell}: ${both_}`);
      /* The lights over the street count the same places, and ours and the other one are among them. */
      const lit = litOf(c); met('the lights');
      if (!lit.has(c.me) || (c.w !== undefined && !lit.has(c.w)) || (size_ && n(size_[1]) !== lit.size + (moves ? 0 : l.below))) wrong('the lights and the sentence', `${tell}: ${lit.size} lights${lit.has(c.me) ? '' : ', without ours'}${c.w === undefined || lit.has(c.w) ? '' : ', without the other one'}`);
      const rest_ = /([\w,]+) of the other ([\d,]+) /.exec(c.line), rest = rest_ && ['', rest_[1] === 'None' ? '0' : String(word(rest_[1])), rest_[2]];
      if (rest) { const others = l.all.filter(([i]) => i !== c.me), k = { 'water.clean': others.filter(([, x]) => x > 0).length, 'water.broken': others.filter(([, x]) => x === 0).length, 'water.open': others.filter(([, x]) => x === 0).length, 'owe.none': others.filter(([, x]) => x === 0).length, 'bill.top': others.filter(([, x]) => x >= 10000).length, 'bill.topmid': others.filter(([, x]) => x >= 10000).length }[c.kind] ?? others.filter(([, x]) => print(x) === print(v)).length; met('of the others'); if (n(rest[2]) !== others.length + l.below || n(rest[1]) !== k) wrong('of the others', `${tell}: ${k} of ${others.length + l.below}`); }
      const off = l.rows.m, less = () => l.all.filter(([i, x]) => i !== c.me && x < v && Math.abs(x - v) > (off ? Math.hypot(off[i]?.[l.k] ?? 0, off[c.me]?.[l.k] ?? 0) : 0) && print(x) !== print(v)).length, more = () => l.all.filter(([i, x]) => i !== c.me && x > v && Math.abs(x - v) > (off ? Math.hypot(off[i]?.[l.k] ?? 0, off[c.me]?.[l.k] ?? 0) : 0) && print(x) !== print(v)).length, ten = /than (?:in )?\*\*(\d) of 10\*\*/.exec(c.head);
      if (ten) { met('of 10'); const all = l.count - 1, k = side === 'high' ? less() + l.below : more(); if (Number(ten[1]) !== Math.min(9, Math.floor((10 * k) / all))) wrong('more than was counted', `${tell}: ${k} of ${all}`); }
      if (moves && m !== 'pupils') {
        const r = l.rows.r[c.me], a_ = r.findIndex((x) => x !== null && x !== undefined), real = Math.round(100 * ((r[l.k] * w_(l.k)) / (r[a_] * w_(a_)) - 1)), told = /\*\*(\d+)% (more|less)\*\*/.exec(c.line), ys_ = key === 'bill' ? word(/ than ([\w,]+) years? before/.exec(c.line)?.[1]) : Number(c.set[2].slice(0, 4)) - Number(/ than in (\d{4})/.exec(c.line)?.[1]), slow = /less than inflation|inflation did/.test(c.head), amounts = c.head.match(/\$[\d,.]*\d/g) ?? []; met('changes');
        if (!told || !/after inflation/i.test(c.line) || (told[2] === 'less' ? -1 : 1) * Number(told[1]) !== real || ys_ !== Number(c.set[2].slice(0, 4)) - Number(l.rows.y[a_].slice(0, 4)) || (slow && !c.line.includes(` from ${print(r[a_])} to **${own}**.`))) wrong('a change', `${tell}: ${r[a_]} to ${r[l.k]}, ${real}%`);
        if (amounts.some((x) => ![print(r[a_]), own].includes(x)) || (amounts.length < 2 && !slow) || (/(?:went|rose) from/.test(c.head) && (amounts[0] !== print(r[a_]) || amounts[1] !== own))) wrong('a change without the dollars of both years', tell);
        if (/up from|down from|rose from/.test(c.head) && /up from|rose from/.test(c.head) !== r[l.k] > r[a_]) wrong('up or down', tell);
        if (Math.abs(real) > 100) wrong('a change from a first number that is hardly one', tell);
      }
      if (m === 'pupils') { const r = l.rows.r[c.me], [a_, b_] = [r[0] ?? r[1], r[l.k]]; if (!c.line.includes(`** in fall ${c.set[2]}, and ${fixed(a_)} in ${l.rows.y[r.findIndex((x) => x !== null && x !== undefined)]}.`)) wrong('students of the first year', tell); }
      if (m === 'pupils') { const r = l.rows.r[c.me], [a_, b_] = [r[0] ?? r[1], r[l.k]], pct_ = /\*\*(\d+)% (?:more|fewer) students/.exec(c.head)?.[1]; met('changes'); if (pct_ && Number(pct_) !== Math.abs(Math.round(100 * (b_ / a_ - 1)))) wrong('a change', tell); if (/about as many/.test(c.head) && r.some((x) => x && Math.abs(x / b_ - 1) > 0.12)) wrong('as many as before, and something else between', `${tell}: ${r}`); }
      /* What nobody can say of a number that a survey isn't sure of, or of two numbers with "or more" between them. */
      const margin = l.rows.m?.[c.me]?.[l.k] ?? 0; met('margins');
      if (l.rows.m && /close to the middle/.test(c.head) && Math.abs(v - l.mid) + margin > 0.25 * l.mid) wrong('it could be further away than that', `${tell}: ${v} ± ${margin}, ${l.mid}`);
      if (/\bmost\b/i.test(c.head) || / most (?!things|commonly)/.test(c.line)) wrong('a "most" that nobody counted', tell);
      if (/close to the middle/.test(c.head) && (margin > 0.25 * v || (Math.abs(v - l.mid) > 6 && Math.abs(v / l.mid - 1) > 0.151))) wrong('nobody can say that it’s the usual', `${tell}: ${margin}`);
      if (c.plain && key !== 'pupils' && !(Math.abs(v - l.mid) <= 6 || Math.abs(v / l.mid - 1) <= 0.151)) wrong('marked as close to the middle, and it isn’t', `${tell}: ${l.mid}`);
      if (c.plain && Math.abs(v / l.mid - 1) > 0.151 && !['levy', 'polls', 'early', 'mail', 'turnout', 'vote', 'grad'].includes(key)) wrong('marked as close to the middle, and it isn’t', `${tell}: ${l.mid}`);
      if (m === 'pupils' && !/mid$/.test(c.kind)) { const r = l.rows.r[c.me].filter(Boolean); if (r.slice(1).some((x, k) => x / r[k] > 1.25 + 1e-9 || x / r[k] < 0.75 - 1e-9)) wrong('a sudden jump in students', `${tell}: ${r}`); }
      if (key === 'bill' && l.all.length > 1 && l.all[l.all.length >> 1][1] >= 10000 && l.all[(l.all.length - 1) >> 1][1] < 10000) wrong('a middle that nobody has', tell);
      /* A rate that holds today, unless the sentence gives the day it begins. */
      if (key === 'sales') { met('rates of today'); if ((pool === 'county') !== /^Outside the cities, /.test(c.head) || (c.then && (pool === 'county') !== /^Outside the cities, /.test(c.then[0]))) wrong('a county’s sales tax, which holds outside its cities', tell); const later = c.set[2] > QUARTER; const day_ = `${{ Q1: 'January', Q2: 'April', Q3: 'July', Q4: 'October' }[c.set[2].slice(5)]} 1, ${c.set[2].slice(0, 4)}`;
        if (later ? !/sales\.(?:up|down)/.test(c.kind) || !c.day : /\bgoes (?:up|down)|will be/.test(text) || c.day || c.then) wrong('a rate of another day', `${tell}: ${c.set[2]}`);
        if (/up|down/.test(side)) {
          const r = l.rows.r[c.me], was_ = r[l.k - 1], moved_ = Object.values(l.rows.r).filter((q) => q[l.k] != null && q[l.k - 1] != null && (side === 'up' ? q[l.k] > q[l.k - 1] : q[l.k] < q[l.k - 1])).length, all_ = `${c.head} ${c.line} ${c.then?.join(' ') ?? ''}`;
          if (!c.line.includes(`from ${PRINT.sales(was_)} to **${own}** in all.`) || (side === 'up') !== v > was_ || (l.all.length < 20 ? /(?:goes|went) (?:up|down) in/.test(c.line) : !new RegExp(`(?:goes|went) ${side} in ${moved_.toLocaleString('en-US')} of ${l.all.length.toLocaleString('en-US')} `).test(c.line))) wrong('a sales tax that changes', `${tell}: ${was_} to ${v}, ${moved_}`);
          if (!`${c.head} ${c.line}`.includes(day_) || (c.day && (c.day !== new Date(`${day_} 12:00 UTC`).toISOString().slice(0, 10) || !c.then.join(' ').includes(day_) || !/went/.test(c.then[0]) || !/went/.test(c.then[1]))) || (all_.match(/\w+ 1, \d{4}/g) ?? []).some((d) => d !== day_)) wrong('the day of a sales tax', tell);
        } else { const [, said_, y_] = /^(At the start of|In spring|In summer|At the end of) (\d{4}), /.exec(pool === 'county' ? c.line : c.head) ?? []; if (`${y_}-${QUARTERS[said_]}` !== c.set[2]) wrong('the time of a sales tax', `${tell}: ${c.set[2]}`); if (!c.line.includes(`**$${(Math.round(v * 100 + 1e-6) / 100).toFixed(2)}** on $100`)) wrong('the tax on $100', tell); } if (c.w !== undefined && !later && l.rows.r[c.w].slice(l.k).some((x) => x !== null && x !== l.rows.r[c.w][l.k])) wrong('the other place’s rate changes soon', tell); }
      /* The number is of another body with the same name: the City of Groton and the Town of Groton. */
      if (`${state}/${base.places[pool][c.me][0]}` !== id && called(base.places[pool][c.me][1]) === called(nameOf.get(id)) && !/The (?:City|Town) of |school district/i.test(`${c.head} ${c.line}`)) wrong('two bodies with one name', tell);
      if (c.w !== undefined && base.places[pool][c.w][1] === base.places[pool][c.me][1]) wrong('a neighbor with our own name', tell);
      if (m === 'water' && v) {
        const done = resolved(who), left = open_.get(who)?.value ?? 0, [, says, kept] = /The EPA lists (\w+) as resolved(?:, (\w+) as archived)?\./.exec(c.line) ?? [], mute = /The EPA’s list doesn’t say if (?:it was|they were) fixed\./.test(c.line); met('how the EPA lists them');
        if ((says && (/^(?:it|all)$/.test(says) ? v : word(says)) !== done) || (says && !/^(?:it|all)$/.test(says) && word(says) + word(kept) !== v) || (mute && done) || (side === 'broken' && left)) wrong('how the EPA lists them', `${tell}: ${done} resolved, ${left} not, of ${v}`);
        if (side === 'open' && (word(/\*\*([\w,]+) violations?\*\*/.exec(c.head)?.[1]) !== left || (/^(?:Those were all|It was the one)/.test(c.line) ? left !== v : n(/^The EPA lists \*\*([\w,]+) health/.exec(c.line)?.[1]) !== v && word(/^The EPA lists \*\*([\w,]+) health/.exec(c.line)?.[1]) !== v))) wrong('how many aren’t resolved', `${tell}: ${left} of ${v}`);
        if (side === 'broken' && word(/\*\*([\w,]+) health violations?\.?\*\*/.exec(c.head)?.[1]) !== v) wrong('how many violations', `${tell}: ${v}`);
      }
      if (m === 'cents') {
        const slip = answers.get(who)?.money?.find((f) => f.id === 'receipt')?.receipt, parts = [...c.line.matchAll(/ got (\d+)(?: cents of each dollar|%)?(?=[,.])/g)].map((x) => Number(x[1])), how = slip?.how ?? '';
        /* A state that prints rates has them for homes. In Arizona, Michigan, South Dakota and Vermont they hold only where the owner lives in the home, and South Dakota's tax is due in the next year. */
        const home_ = slip?.of === 'town' && (/rates charged/.test(how) || ['az', 'il', 'in', 'md', 'mi', 'mo', 'nc', 'nm', 'sd', 'tn', 'vt'].includes(state)), owned_ = home_ && ['az', 'mi', 'sd', 'vt'].includes(state), zero_ = /The table itself has a zero for/.test(how);
        if (slip) {
          met('the parts of a tax dollar');
          if (parts.some((x) => !slip.lines.some((q) => q.cents === x)) || v + parts.reduce((a, x) => a + x, 0) > 100 || !new RegExp(`\\b[Ff]or ${slip.year}\\b`).test(text)) wrong('the parts of a tax dollar', tell);
          if (home_ !== /\b[Hh]ome(?:owner)?\b/.test(c.head + (zero_ ? c.line : '')) || owned_ !== /homeowner|if the owner lived there/.test(text) || !/property tax/.test(text)) wrong('whose tax dollar it is', tell);
          /* The rate of a town holds outside the cities and villages in it, where the same home pays them, too. */
          const out_ = /[Oo]utside its (?:cit(?:y|ies)|towns?|villages?)(?: and (?:towns?|villages?))?, /.test(c.line); met('outside its villages'); if (out_ !== (home_ && pool === 'town' && INSIDE.has(who))) wrong('a town’s share inside its village', tell);
          if ((state === 'sd') !== new RegExp(`due in ${Number(slip.year) + 1}[.,]`).test(text)) wrong('when a tax is due', tell);
          if ((state === 'vt') !== / By income, many paid the schools less\./.test(c.line)) wrong('Vermont’s school tax by income', tell);
          if (zero_ !== /no property tax/.test(c.head) || (zero_ && v !== 0) || (own === '0 cents') !== zero_ || (!zero_ && v === 0) !== /less than (?:a cent|1%)/.test(c.head)) wrong('no tax, or less than a cent', tell);
          if (own.endsWith('%') !== / of a homeowner’s property tax\b/.test(c.head) || (own.endsWith('%') && / cents?\b/.test(text))) wrong('cents and percent in one sentence', tell);
        }
      }
      const moved = /\*\*([\d,]+) (?:more|fewer) students\*\*/.exec(c.head);
      if (moved) { const r = l.rows.r[c.me]; met('students lost or gained'); if (Math.abs(r[l.k] - r.find((x) => x !== null && x !== undefined)) !== n(moved[1])) wrong('students lost or gained', tell); }
      if (c.w !== undefined && (l.rows.r[c.w]?.[l.k] ?? null) === null) wrong('the other place has no number', tell);
      if (c.line.includes('{W}') !== (c.w !== undefined)) wrong('the other place', tell);
      /* A neighbor is of about our size and near. Never the state's largest, unless this place has at least half as many people. */
      for (const j of new Set([c.w, ...(c.near ?? [])])) if (j !== undefined) { const all_ = base.places[pool], top_ = largestOf.get(`${state}|${pool}`) ?? largestOf.set(`${state}|${pool}`, all_.reduce((m__, p, i) => (p[2] > all_[m__][2] ? i : m__), 0)).get(`${state}|${pool}`); met('neighbors'); if (j === c.me || (j === top_ && 2 * all_[c.me][2] < all_[j][2])) wrong('the largest beside a small one', `${tell}: ${all_[j][1]}, ${all_[j][2]} beside ${all_[c.me][2]}`); if ((l.rows.r[j]?.[l.k] ?? null) === null) wrong('a name without a number', `${tell}: ${all_[j][1]}`); apartBy.push(Math.abs(Math.log2((all_[j][2] + 20) / (all_[c.me][2] + 20)))); }
      if (pool === 'schools') for (const j of new Set([c.w, ...(c.near ?? [])])) if (j !== undefined) { const p = base.places.schools[j], said_ = call({ i: j, name: p[1] }, 'schools'); met('names of districts'); if (byName.get(said_) > 1 && (p[3] >= 0 || said_ !== p[1])) wrong('one name for two districts', `${id} [${c.kind}] ${said_}`); }
      if (c === lead && !school && !c.near) wrong('a picture without neighbors', tell);
      if (pool === 'county' && town && c === lead && !c.head.includes(base.places.county[c.me][1]) && !/ in the (?:county|parish|borough) /.test(c.head)) wrong('a county’s number that looks like the town’s', tell);
    }
  } }
}
const [top, times] = [...opens].sort((a, b) => b[1] - a[1])[0];
if (states.length > 40 && times > towns / 10) wrong('one form too often', `${((100 * times) / towns).toFixed(1)}%: ${top}`);
screens.sort((a, b) => a - b); if (states.length > 40 && screens[screens.length >> 1] > USUAL) wrong('too many words on the usual first screen', String(screens[screens.length >> 1]));
if (heavy) wrong('too large', `${heavy} places take more than 2,560 bytes, one of them ${largest}`);
for (const [what, list] of bad) { console.error(`${what}: ${list.length.toLocaleString('en-US')}`); for (const x of list.slice(0, Number(process.env.SHOW ?? 4))) console.error(`   ${x}`); }
const total = [...bad.values()].reduce((a, x) => a + x.length, 0);
apartBy.sort((a, b) => a - b);
console.log(`${scenes.toLocaleString('en-US')} scenes of ${places.toLocaleString('en-US')} places in ${Math.round((performance.now() - started) / 1000)} seconds. Held against /ask, the tables and the files: ${[...held].map(([k, v]) => `${k} ${v.toLocaleString('en-US')}`).join(', ')}. The form that opens the most pages opens ${((100 * times) / towns).toFixed(1)}%: ${top} ${silent.size ? `Nobody is named as who decides in ${[...silent.values()].reduce((a, x) => a + x, 0).toLocaleString('en-US')} (${[...silent].map(([k, v]) => `${k} ${v}`).join(', ')}).` : 'Each says who decides.'} The usual neighbor is ${(2 ** apartBy[apartBy.length >> 1]).toFixed(1)} times as large or as small, and nine of ten at most ${(2 ** apartBy[Math.floor(apartBy.length * 0.9)]).toFixed(1)} times. A phone’s first screen has ${screens[screens.length >> 1]} words where it is usual, and at most ${screens.at(-1)}. The largest place takes ${largest.toLocaleString('en-US')} bytes. ${total ? `${total.toLocaleString('en-US')} are wrong.` : 'None is wrong.'}`);
process.exit(total ? 1 : 0);
