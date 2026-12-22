// Turns the raw Codeforces export into the compact file the film is built from.
// Usage: node scripts/build-data.mjs [path/to/raw/cp]
import { readFileSync, writeFileSync } from 'node:fs';
const RAW = process.argv[2] ?? '../../portfolio-research/raw/cp';
const read = (f) => JSON.parse(readFileSync(`${RAW}/${f}`, 'utf8')).result;

const CODES = ['OK', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'RUNTIME_ERROR', 'COMPILATION_ERROR',
  'MEMORY_LIMIT_EXCEEDED', 'SKIPPED', 'IDLENESS_LIMIT_EXCEEDED'];
const subs = read('cf_status.json').sort((a, b) => a.creationTimeSeconds - b.creationTimeSeconds || a.id - b.id);
const contests = read('cf_rating.json').sort((a, b) => a.ratingUpdateTimeSeconds - b.ratingUpdateTimeSeconds);

const names = [], nameAt = new Map();
const s = subs.map((x) => {
  const v = CODES.indexOf(x.verdict);
  if (v < 0) throw new Error(`Unknown verdict ${x.verdict}`);
  const n = x.problem.name;
  if (!nameAt.has(n)) { nameAt.set(n, names.length); names.push(n); }
  return [v, `${x.problem.contestId ?? ''}${x.problem.index}`, nameAt.get(n), x.creationTimeSeconds, x.passedTestCount ?? 0];
});
const c = contests.map((x) => [x.contestName.replace(/\s*\(.*$/, '').trim(), x.newRating, x.ratingUpdateTimeSeconds]);
const ok = s.filter((x) => x[0] === 0).length;
writeFileSync('public/submissions.json', JSON.stringify({ names, s, c }));
console.log({ total: s.length, ok, not: s.length - ok, contests: c.length, maxCode: Math.max(...s.map((x) => x[1].length)),
  afterLast: s.filter((x) => x[3] > c.at(-1)[2]).length });
