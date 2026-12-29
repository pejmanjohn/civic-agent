/* Two new towns, without a build. Run from site with node scripts/check-contributions.mjs. */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const home = mkdtempSync(join(tmpdir(), 'civic-'));
process.env.SITE_DATA = home;
process.env.US_DB = join(home, 'us.db');
process.env.CIVIC_PLACES = join(home, 'places');
const write = (file, data) => writeFileSync(join(home, file), typeof data === 'string' ? data : JSON.stringify(data));
try {
  const db = new DatabaseSync(process.env.US_DB);
  db.exec('CREATE TABLE places(id); CREATE TABLE cards(id); CREATE TABLE facts(id); CREATE TABLE sources(pk, id); CREATE TABLE coverage(place, source)');
  const towns = ['wa/new-town', 'oh/another-town'];
  const sources = towns.map((place, n) => {
    const id = place + '/budget', folder = 'places/' + id;
    mkdirSync(join(home, folder), { recursive: true });
    db.prepare('INSERT INTO sources VALUES (?,?)').run(n, id);
    db.prepare('INSERT INTO coverage VALUES (?,?)').run(place, n);
    const meta = { title: 'New budget', url: 'https://town.gov/budget', publisher: 'Town', retrieved: '2026-12-01', covers: 'All funds <script>.', leaves_out: 'Later changes.', records: ['budget'],
      measures: { funds: { record: 'budget', label: 'All funds', basis: 'enacted_budget', definition: 'The total.', unit: 'usd' } } };
    write(folder + '/source.json', meta);
    write(folder + '/figures.csv', 'place,measure,category,period_type,period,value,status,through,doc\n' + place + ',funds,,calendar_year,2026,2000,final,,book\n');
    return { ...meta, id, data_through: '2026', retrieved_at: meta.retrieved, measures: [] };
  });
  const local = ['officials', 'taxes', 'audits', 'laws', 'meetings', 'elections'].map((record, index) => {
    const place = towns[0], id = place + '/' + record, folder = 'places/' + id;
    mkdirSync(join(home, folder), { recursive: true });
    db.prepare('INSERT INTO sources VALUES (?,?)').run(10 + index, id);
    db.prepare('INSERT INTO coverage VALUES (?,?)').run(place, 10 + index);
    const meta = { ...sources[0], id, title: 'New ' + record, records: [record], measures: {} };
    if (['taxes', 'audits', 'elections'].includes(record)) {
      meta.measures.total = { record, label: 'Total', definition: 'The total.', unit: 'count' };
      write(folder + '/figures.csv', 'place,measure,category,period_type,period,value,status,through,doc\n' + place + ',total,,calendar_year,2026,123,final,,book\n');
    } else {
      write(folder + '/entries.csv', 'id,place,record,date,until,title,text,status,url,doc,where\n1,' + place + ',' + record + ',2026-04-10,,Council,Local answer,done,https://town.gov/council,book,page 1\n');
    }
    write(folder + '/source.json', meta);
    return meta;
  });
  db.close();
  write('answers.json', []);
  const state = {};
  for (const [, section, key] of readFileSync('src/lib/state-data.ts', 'utf8').matchAll(/measure\('([^']+)', '([^']+)'\)/g)) (state[section] ??= {})[key] = { periods: {} };
  write('state.json', state);
  write('sources.json', [sources[0], ...local]);
  write('search.json', towns.map((id) => ({ name: id, path: '/' + id, kind: 'city' })));
  const { sources: washington } = await import('../src/data.ts');
  const { elsewhere, source } = await import('../src/country/sources.ts');
  const { GROUPS, about } = await import('../src/lib/source-words.ts');
  const { fromFolder, fromWashington } = await import('../src/lib/document.ts');
  const { rich } = await import('../src/lib/text.ts');
  const { numbered } = await import('../src/country/council.ts');
  const { ownSite, publisherSite } = await import('../src/country/slots.ts');
  const { GET } = await import('../src/pages/data/search.json.ts');
  await import('../src/lib/placeDistricts.ts');
  await import('../src/lib/state-data.ts');
  assert.equal((await GET().json()).length, 2);
  assert.deepEqual(elsewhere(), [sources[1].id]);
  assert.ok(GROUPS.some((g) => g.ids.includes(sources[0].id)));
  assert.match(rich(about(sources[0].id).what), /&lt;script&gt;/);
  for (const meta of local) {
    const doc = fromWashington(meta);
    assert.equal(doc.folder.id, meta.id);
    if (meta.measures.total) assert.equal(doc.folder.figures[0].value, '123');
    else assert.equal(doc.folder.entries[0].text, 'Local answer');
  }
  const { plannedFor } = await import('../../mcp/src/state-numbers.ts');
  for (const [n, id] of towns.entries()) {
    const doc = n ? fromFolder(source(sources[n].id)) : fromWashington(washington()[0]);
    assert.equal(doc.folder.figures[0].value, '2000');
    /* Its audit comes from the state's auditor and stands first by its name. That isn't the town's own website. */
    const card = { id, name: 'New Town', website: 'https://old.org', sources: [{ id: id + '/audits', title: 'Audit', publisher: 'State Auditor', url: 'https://auditor.gov/7' }, ...sources.map((s) => ({ ...s, publisher: 'City of New Town' }))] };
    assert.match(ownSite(card, 'Washington'), /href="https:\/\/town.gov\/"/);
    assert.equal(publisherSite(card), 'https://town.gov/budget');
    assert.equal(publisherSite({ ...card, sources: card.sources.slice(0, 1) }), 'https://old.org');
    const entries = [1, 2].map((i) => ({ place: id, date: '2024-01-01', until: '2027-12-31', record: 'officials', title: 'City Council, Position ' + i }));
    assert.ok(numbered({ place: id, entries }, new Date('2026-12-01')));
    assert.ok(!numbered({ place: id, entries }, new Date('2028-01-01')));
    const official = sources[n].id, db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE sources(id,publisher,url); CREATE TABLE measures(id,source_id,label,basis,unit,definition); CREATE TABLE figures(government_id,measure_id,category,period,period_type,value,status); CREATE TABLE notes(government_id,measure_id,category,period,kind)');
    db.prepare('INSERT INTO sources VALUES (?,?,?)').run(official, 'City', sources[n].url);
    for (const [key, label, amount] of [['costs', 'One fund', 300], ['funds', 'All funds', 2000]]) {
      db.prepare('INSERT INTO measures VALUES (?,?,?,?,?,?)').run(official + '/' + key, official, label, 'enacted_budget', 'usd', label);
      db.prepare('INSERT INTO figures VALUES (?,?,?,?,?,?,?)').run(id, official + '/' + key, '', '2026', 'calendar_year', amount, 'final');
    }
    const ASSETS = { fetch: async () => Response.json({ [id]: { id, squares: { budget: { say: { question: 'All funds, 2026', source: official } } } } }) };
    const env = { ASSETS, ['DB_' + id.slice(0, 2)]: { prepare: (sql) => ({ bind: (...args) => ({ all: () => ({ results: db.prepare(sql).all(...args) }) }) }) } };
    assert.equal((await plannedFor(env, { id }, 'budget')).value, 2000);
    assert.equal(await plannedFor(env, { id }, 'budget', { year: '2027', said: '2027' }), undefined);
    db.close();
  }
} finally {
  rmSync(home, { recursive: true, force: true });
}
