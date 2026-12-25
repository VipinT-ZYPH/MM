import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';

const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', 'server', 'migrations');

// Applies only the migrations numbered up to lastNumber, like a database created before them.
function migrateUpTo(db, lastNumber) {
  const dir = mkdtempSync(join(tmpdir(), 'migrations-'));
  for (const f of readdirSync(MIGRATIONS)) {
    if (f.endsWith('.sql') && Number(f.slice(0, 3)) <= lastNumber) {
      copyFileSync(join(MIGRATIONS, f), join(dir, f));
    }
  }
  migrate(db, dir);
}

async function startApp(t, db) {
  const server = createApp({ db, mailer: { send: async () => {} } }).listen(0);
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}

test('notes written before migration 004 are readable after it', async (t) => {
  const db = openDb(':memory:');
  migrateUpTo(db, 3);

  db.prepare("INSERT INTO users (id, name, email, role, team) VALUES (1, 'Asha Rao', 'asha@leaddesk.example', 'admin', 'sales')").run();
  const now = new Date().toISOString();
  const lead = db
    .prepare("INSERT INTO leads (name, email, message, team, owner_id, created_at) VALUES ('Test', 't@example.com', 'hi', 'sales', 1, ?)")
    .run(now);
  const leadId = Number(lead.lastInsertRowid);
  db.prepare('INSERT INTO notes (lead_id, author_id, body, created_at) VALUES (?, 1, ?, ?)')
    .run(leadId, 'Legacy note text', now);

  migrate(db); // applies 004 and anything after it

  const base = await startApp(t, db);
  const res = await fetch(`${base}/api/leads/${leadId}`, { headers: { 'x-user-id': '1' } });
  const body = await res.json();

  assert.equal(body.notes.length, 1);
  assert.equal(body.notes[0].text, 'Legacy note text');
});

test('a note added through the API after all migrations is returned with its text', async (t) => {
  const db = openDb(':memory:');
  migrate(db);

  db.prepare("INSERT INTO users (id, name, email, role, team) VALUES (1, 'Asha Rao', 'asha@leaddesk.example', 'admin', 'sales')").run();
  const lead = db
    .prepare("INSERT INTO leads (name, email, message, team, owner_id, created_at) VALUES ('Test', 't@example.com', 'hi', 'sales', 1, ?)")
    .run(new Date().toISOString());
  const leadId = Number(lead.lastInsertRowid);

  const base = await startApp(t, db);
  await fetch(`${base}/api/leads/${leadId}/notes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-user-id': '1' },
    body: JSON.stringify({ text: 'Called, waiting for reply' }),
  });

  const body = await (await fetch(`${base}/api/leads/${leadId}`, { headers: { 'x-user-id': '1' } })).json();
  assert.equal(body.notes[0].text, 'Called, waiting for reply');
});