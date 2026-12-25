import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';

function seed(db, count) {
  db.prepare("INSERT INTO users (id, name, email, role, team) VALUES (1, 'Asha Rao', 'asha@leaddesk.example', 'admin', 'sales')").run();
  db.prepare("INSERT INTO users (id, name, email, role, team) VALUES (4, 'Kabir Singh', 'kabir@leaddesk.example', 'member', 'sales')").run();

  const insertLead = db.prepare(
    "INSERT INTO leads (name, email, message, team, owner_id, created_at) VALUES (?, ?, 'hi', 'sales', 4, ?)",
  );
  const insertNote = db.prepare(
    "INSERT INTO notes (lead_id, author_id, body, content, created_at) VALUES (?, 1, 'note', 'note', ?)",
  );
  const now = Date.now();
  for (let i = 0; i < count; i++) {
    const created = new Date(now - i * 60_000).toISOString();
    const id = Number(insertLead.run(`Lead ${i}`, `lead${i}@example.com`, created).lastInsertRowid);
    insertNote.run(id, created);
    insertNote.run(id, created);
  }
}

test('listing 300 leads runs a fixed number of queries, not one per lead', async (t) => {
  const db = openDb(':memory:');
  migrate(db);
  seed(db, 300);

  // Count every statement the server prepares while handling the request.
  const realPrepare = db.prepare.bind(db);
  let queries = 0;
  db.prepare = (sql) => {
    queries++;
    return realPrepare(sql);
  };

  const server = createApp({ db, mailer: { send: async () => {} } }).listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  queries = 0;
  const res = await fetch(`${base}/api/leads`, { headers: { 'x-user-id': '1' } });
  const rows = await res.json();

  assert.equal(res.status, 200);
  assert.equal(rows.length, 300);
  assert.equal(rows[0].notes_count, 2, 'notes_count should still be returned');
  assert.ok(queries <= 3, `expected at most 3 queries, ran ${queries}`);
});