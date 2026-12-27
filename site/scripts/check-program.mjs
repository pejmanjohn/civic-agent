/* Which program /start and /keep-going hand out, tried in a small repository of its own, and then read from the finished pages. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { apart, program } from './program.mjs';

const wrong = [], same = (what, is, want) => { if (JSON.stringify(is) !== JSON.stringify(want)) wrong.push(`${what}: ${JSON.stringify(is)}, and it should be ${JSON.stringify(want)}`); };
const home = mkdtempSync(join(tmpdir(), 'civic-program-'));
try {
  const git = (...args) => execFileSync('git', ['-C', home, '-c', 'user.name=x', '-c', 'user.email=x@localhost', ...args], { encoding: 'utf8', env: { ...process.env, GIT_COMMITTER_DATE: '2026-12-25T12:00:00Z' } }).trim();
  const write = (file, text) => { mkdirSync(dirname(join(home, file)), { recursive: true }); writeFileSync(join(home, file), text); };
  const commit = (say) => { git('add', '-A'); git('commit', '-q', '--allow-empty', '-m', say); return git('rev-parse', 'HEAD'); };
  same('without a repository', program(join(home, 'nowhere')), {});
  git('init', '-q', '-b', 'main');
  same('before the first commit', program(home), {});
  commit('before the page');
  same('a commit without the page', program(home), {});
  write('docs/start.md', 'Start.'); write('engine/check.py', 'today');
  const open = commit('with the page');
  git('update-ref', 'refs/remotes/origin/main', open);
  write('README.md', 'only here'); write('engine/tests/test_check.py', 'a test'); commit('only here');
  same('what everybody can get', program(home), { commit: open, date: '2026-12-25' });
  same('nothing that decides is another', apart(open, home), []);
  write('engine/check.py', 'stricter'); write('docs/table.md', 'new');
  git('add', '-A');
  same('a stricter check and a guide', apart(open, home), ['docs/table.md', 'engine/check.py']);
} finally { rmSync(home, { recursive: true, force: true }); }

const dist = resolve(import.meta.dirname, '..', process.env.DIST ?? 'dist'), { commit } = program();
for (const page of ['start.md', 'keep-going.md']) if (existsSync(join(dist, page))) {
  const named = [...readFileSync(join(dist, page), 'utf8').matchAll(/\b[0-9a-f]{40}\b/g)].map(([m]) => m);
  if (!named.length || named.some((n) => n !== commit)) wrong.push(`/${page.replace('.md', '')} names ${[...new Set(named)].join(', ') || 'no commit'}, and the newest public one here is ${commit ?? 'none'}`);
}
if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
const files = commit ? apart(commit) : [];
console.log(`The guides hand out ${commit?.slice(0, 8) ?? 'main'}${files.length ? `. Newer here, so publishing waits until it is on main: ${files.join(', ')}` : ', and it checks records as this code does'}.`);
