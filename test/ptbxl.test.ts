import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { answerEcg } from '../app/server.ts';
import { readItem } from '../format/store.ts';
import { PtbXl, readIndex, rowsOf, search } from '../from/ptbxl.ts';

// Three made-up ECGs in the set's own format, so nothing is fetched.
const HEAD = 'ecg_id,age,sex,report,scp_codes,baseline_drift,static_noise,burst_noise,electrodes_problems,validated_by_human,filename_hr';
const INDEX = `${HEAD}\n1,63.0,1,"sinus, ""normal""","{'NORM': 100.0, 'SR': 0.0}",,,,,True,records500/a\n2,300.0,0,af,"{'AFIB': 0.0}",,,,,False,records500/b\n3,50.0,0,af and more,"{'AFIB': 0.0, 'LBBB': 35.0}", V1,,,,True,records500/a\n`;
const SAYS = ',description,diagnostic,rhythm\nNORM,normal ECG,1.0,\nSR,sinus rhythm,,1.0\nAFIB,atrial fibrillation,,1.0\nLBBB,left bundle branch block,1.0,\nNONE,never seen,1.0,\n';
const at = fs.mkdtempSync(path.join(os.tmpdir(), 'casebook-media-')), data = path.join(at, 'ptb'), names = ['I', 'II', 'III', 'AVR', 'AVL', 'AVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6']; after(() => fs.rmSync(at, { recursive: true }));
fs.mkdirSync(path.join(data, 'records500'), { recursive: true }); fs.mkdirSync(path.join(at, 'items'));
fs.writeFileSync(path.join(data, 'ptbxl_database.csv'), INDEX); fs.writeFileSync(path.join(data, 'scp_statements.csv'), SAYS); fs.writeFileSync(path.join(data, 'measures.json'), JSON.stringify({ 1: { rate: 72, pr: 160, qrs: 90, qt: 400, qtc: 430 }, 2: { rate: 131, pr: null, qrs: 88, qt: 300, qtc: 440 } }));
fs.writeFileSync(path.join(data, 'records500/a.hea'), `a 12 500 5000\n${names.map((n) => `a.dat 16 1000.0(0)/mV 16 0 0 0 0 ${n}`).join('\n')}\n`);
fs.writeFileSync(path.join(data, 'records500/a.dat'), Buffer.from(Int16Array.from({ length: 60000 }, (_, i) => Math.floor(i / 12) % 1000 - 500 + (i % 12)).buffer));

test('CSV: quotes, commas and quotes inside them', () => assert.deepEqual(rowsOf('a,b\n"x, ""y""",2\n'), [{ a: 'x, "y"', b: '2' }]));
test('PTB-XL: who, what, and how sure', () => {
  const [a, b, c] = readIndex(INDEX); assert.deepEqual([a!.sex, a!.age, a!.human, a!.noisy], ['F', 63, true, false]); assert.deepEqual(a!.says, { NORM: 100, SR: 0 }); assert.equal(b!.sex, 'M'); assert.equal(c!.noisy, true);
});
test('a search: by what it shows, how sure, and what was measured', () => {
  const all = readIndex(INDEX), m = new Map([[1, { rate: 72, pr: 160, qrs: 90, qt: 400, qtc: 430 }], [2, { rate: 131, pr: null, qrs: 88, qt: 300, qtc: 440 }]]), any = { code: '', human: false, certain: false, clean: false, ranges: {} }, ids = (w: object) => search(all, new Set(['SR', 'AFIB']), { ...any, ...w }, m).map((e) => e.id);
  // The plainest example first. A rhythm carries no likelihood, so it counts as certain; a diagnosis at 35% doesn't.
  assert.deepEqual(ids({ code: 'AFIB', certain: true }), [2, 3]); assert.deepEqual(ids({ code: 'LBBB', certain: true }), []); assert.deepEqual(ids({ code: 'LBBB' }), [3]);
  assert.deepEqual(ids({ human: true, clean: true }), [1]); assert.deepEqual(ids({ ranges: { rate: [100, null] } }), [2]); assert.deepEqual(ids({ ranges: { pr: [null, 200] } }), [1]);
});
test('an ECG to keep: half the samples, the usual names in the usual order, and nothing given away', async () => {
  const { item } = await new PtbXl(data).item(1, '2026-01-01'), s = await new PtbXl(data).signal(1);
  assert.deepEqual(Object.keys(s.leads), ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6']); assert.equal(s.rate, 250); assert.equal(s.leads['aVR']!.length, 2500); assert.deepEqual(s.leads['aVR']!.slice(0, 3), [-497, -495, -493]);
  assert.equal(item.title, 'An ECG, rate about 70'); assert.match(item.source.says!, /^Normal ECG, sinus rhythm\. Report: sinus, "normal"$/); assert.doesNotMatch(item.title + item.alt, /normal|sinus/);
});
test('the page can look and add, once; nobody else can', async () => {
  const ptb = new PtbXl(data), server = http.createServer((q, r) => void answerEcg(at, ptb, q, r)); await new Promise<void>((d) => server.listen(0, '127.0.0.1', d));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, add = (headers: Record<string, string>) => fetch(`${base}/__ecg/add/1`, { method: 'POST', headers });
  try {
    assert.deepEqual((await (await fetch(`${base}/__ecg/statements`)).json()).map((s: any) => [s.code, s.kind, s.count]), [['NORM', 'diagnosis', 1], ['SR', 'rhythm', 1], ['AFIB', 'rhythm', 2], ['LBBB', 'diagnosis', 1]]);
    assert.equal((await add({ origin: 'https://example.com', 'x-casebook-media': '1' })).status, 403); assert.equal((await add({ origin: base })).status, 403); assert.deepEqual(fs.readdirSync(path.join(at, 'items')), []);
    const one = await (await add({ origin: base, 'x-casebook-media': '1' })).json(), again = await (await add({ origin: base, 'x-casebook-media': '1' })).json(); assert.equal(one.id, 'an-ecg-rate-about-70'); assert.equal(again.id, one.id); assert.deepEqual(fs.readdirSync(path.join(at, 'items')), [one.id]); assert.deepEqual(readItem(path.join(at, 'items', one.id)).problems, []);
    const found = await (await fetch(`${base}/__ecg/search?rate=60-80`)).json(); assert.equal(found.total, 1); assert.equal(found.ecgs[0].here, one.id); assert.equal(found.ecgs[0].file, undefined);
    assert.equal((await fetch(`${base}/__ecg/record/99`)).status, 502);
  } finally { server.close(); }
});
