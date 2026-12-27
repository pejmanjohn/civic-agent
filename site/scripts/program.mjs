/* The commit that /start and /keep-going hand out. It is worked out while the site is built and not with the data, because the site is
   published more often: for a day and a half the guides handed out a program that called a record good, and GitHub refused it. */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');
const git = (root, ...args) => { try { return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
/** What decides if a record is good, and what an agent is told to do. */
const DECIDES = ['civic', 'engine', 'records', 'skills', 'docs/table.md', 'docs/format.md', ':!engine/tests'];

/** The newest commit in this build that everybody can get from GitHub, and its day. Nothing without Git, and when that commit is from before the page itself. */
export function program(root = ROOT) {
  const commit = git(root, 'merge-base', 'origin/main', 'HEAD') || git(root, 'rev-parse', '--verify', 'HEAD');
  return commit && git(root, 'ls-tree', '--name-only', commit, '--', 'docs/start.md') ? { commit, date: git(root, 'show', '--no-patch', '--format=%cs', commit) } : {};
}
/** The files of that program which aren't the ones in this folder. */
export const apart = (commit, root = ROOT) => git(root, 'diff', '--name-only', commit, '--', ...DECIDES).split('\n').filter(Boolean);
