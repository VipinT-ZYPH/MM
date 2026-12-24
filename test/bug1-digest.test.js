import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { runDigest } from '../server/lib/digest.js';

// Fixed "now": 2026-12-24 09:00 IST (03:30 UTC), the daily digest run time.
const NOW = new Date('2026-12-24T03:30:00Z');

function setup(createdAtValues) {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE leads (
    id INTEGER PRIMARY KEY,
    name TEXT, email TEXT, team TEXT, created_at TEXT
  )`);
  const insert = db.prepare('INSERT INTO leads (name, email, team, created_at) VALUES (?, ?, ?, ?)');
  createdAtValues.forEach((ts, i) => insert.run(`Lead ${i}`, `lead${i}@example.com`, 'sales', ts));
  return db;
}

function mailerStub() {
  const sent = [];
  return { sent, send: async (msg) => { sent.push(msg); } };
}

// Yesterday in IST is 2026-12-23. Its IST day runs from
// 2026-12-22T18:30:00Z up to 2026-12-23T18:29:59.999Z.

test('late-night lead (01:00 IST) on the previous day is included in the digest', async () => {
  // 01:00 IST on 23 Dec = 19:30 UTC on 22 Dec
  const db = setup(['2026-12-22T19:30:00.000Z']);
  const mailer = mailerStub();

  const result = await runDigest(db, mailer, NOW);

  assert.equal(result.date, '2026-12-23');
  assert.equal(result.count, 1, 'a 01:00 IST lead should appear in the 23 Dec summary');
});

test('leads just inside the IST day boundaries are included', async () => {
  const db = setup([
    '2026-12-22T18:30:00.000Z', // 00:00 IST on 23 Dec (first moment of the day)
    '2026-12-23T18:29:59.000Z', // 23:59:59 IST on 23 Dec (last moment of the day)
  ]);
  const mailer = mailerStub();

  const result = await runDigest(db, mailer, NOW);

  assert.equal(result.count, 2);
});

test('leads outside the IST day are excluded', async () => {
  const db = setup([
    '2026-12-22T18:29:59.000Z', // 23:59:59 IST on 22 Dec (before the window)
    '2026-12-23T18:30:00.000Z', // 00:00 IST on 24 Dec (after the window)
  ]);
  const mailer = mailerStub();

  const result = await runDigest(db, mailer, NOW);

  assert.equal(result.count, 0);
});