/** The real record: every Codeforces submission, oldest first. */
export type Sub = [verdict: number, code: string, name: number, time: number, passed: number];
export interface Record_ { names: string[]; s: Sub[]; c: [name: string, rating: number, time: number][] }

export const VERDICT_SHORT = ['OK', 'WA', 'TLE', 'RE', 'CE', 'MLE', 'SKIP', 'ILE'];
export const VERDICT_LONG = ['accepted', 'wrong answer', 'time limit exceeded', 'runtime error',
  'compilation error', 'memory limit exceeded', 'skipped', 'idleness limit exceeded'];

let once: Promise<Record_> | undefined;
export const loadRecord = () => (once ??= fetchRecord());
async function fetchRecord(): Promise<Record_> {
  const r = await fetch(`${import.meta.env.BASE_URL}submissions.json`);
  if (!r.ok) throw new Error(`submissions.json: ${r.status}`);
  return r.json();
}

const when = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata',
});
export function describe(rec: Record_, i: number) {
  const [v, code, n, t, passed] = rec.s[i];
  const at = v === 0 || v === 4 || v === 6 ? '' : ` on test ${passed + 1}`;
  return { title: `${code} ${rec.names[n]}`, verdict: VERDICT_LONG[v] + at, ok: v === 0, when: when.format(t * 1000) };
}
