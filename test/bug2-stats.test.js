import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';

const mailer = { send: async () => {} };

function start(t, app) {
  const server = app.listen(0);
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

async function stats(base) {
  return (await fetch(`${base}/api/stats`)).json();
}

test('two app copies sharing one database report the same count', async (t) => {
  const db = openDb(':memory:');
  migrate(db);

  // Real clock, so the lead's default created_at falls inside "today".
  const copyA = start(t, createApp({ db, mailer }));
  const copyB = start(t, createApp({ db, mailer }));

  await fetch(`${copyA}/api/leads`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Priya', email: 'p@example.com', message: 'Hi', team: 'sales' }),
  });

  assert.equal((await stats(copyB)).leadsToday, 1);
});

test('counts leads from the IST day, including ones after 00:00 IST', async (t) => {
  const db = openDb(':memory:');
  migrate(db);

  // Fixed clock: 2026-12-24 01:00 IST (2026-12-23 19:30 UTC).
  const clock = () => new Date('2026-12-23T19:30:00Z');
  const insert = db.prepare(
    "INSERT INTO leads (name, email, message, created_at) VALUES ('x', 'x@example.com', 'hi', ?)",
  );
  insert.run('2026-12-23T18:00:00.000Z'); // 23:30 IST on 23 Dec, not today
  insert.run('2026-12-23T19:45:00.000Z'); // 00:45 IST on 24 Dec, today

  const base = start(t, createApp({ db, mailer, clock }));

  assert.equal((await stats(base)).leadsToday, 1);
});