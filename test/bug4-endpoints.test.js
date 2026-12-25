import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';

const USERS = [
  [1, 'Asha Rao', 'asha@leaddesk.example', 'admin', 'sales'],
  [2, 'Ravi Menon', 'ravi@leaddesk.example', 'manager', 'sales'],
  [3, 'Meera Shah', 'meera@leaddesk.example', 'manager', 'accounts'],
  [4, 'Kabir Singh', 'kabir@leaddesk.example', 'member', 'sales'],
  [5, 'Neha Iyer', 'neha@leaddesk.example', 'member', 'accounts'],
];

async function setup(t) {
  const db = openDb(':memory:');
  migrate(db);
  for (const u of USERS) {
    db.prepare('INSERT INTO users (id, name, email, role, team) VALUES (?, ?, ?, ?, ?)').run(...u);
  }

  const now = new Date().toISOString();
  const insertLead = db.prepare(
    "INSERT INTO leads (name, email, message, team, owner_id, created_at) VALUES (?, 'x@example.com', 'hi', ?, ?, ?)",
  );
  const salesLead = Number(insertLead.run('Sales lead', 'sales', 4, now).lastInsertRowid);
  const accountsLead = Number(insertLead.run('Accounts lead', 'accounts', 5, now).lastInsertRowid);

  const server = createApp({ db, mailer: { send: async () => {} } }).listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const get = (path, userId) =>
    fetch(`${base}${path}`, { headers: { 'x-user-id': String(userId) } });

  const postNote = (leadId, userId) =>
    fetch(`${base}/api/leads/${leadId}/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-user-id': String(userId) },
      body: JSON.stringify({ text: 'Probe note' }),
    });

  return { db, salesLead, accountsLead, get, postNote };
}

test('accounts member gets 404 for a sales lead requested by id', async (t) => {
  const { salesLead, get } = await setup(t);
  const res = await get(`/api/leads/${salesLead}`, 5);
  assert.equal(res.status, 404);
});

test('sales manager gets 404 for an accounts lead requested by id', async (t) => {
  const { accountsLead, get } = await setup(t);
  const res = await get(`/api/leads/${accountsLead}`, 2);
  assert.equal(res.status, 404);
});

test('sales member can still read a sales lead they own', async (t) => {
  const { salesLead, get } = await setup(t);
  const res = await get(`/api/leads/${salesLead}`, 4);
  assert.equal(res.status, 200);
});

test('accounts member cannot add a note to a sales lead', async (t) => {
  const { db, salesLead, postNote } = await setup(t);
  const res = await postNote(salesLead, 5);
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM notes WHERE lead_id = ?').get(salesLead);
  assert.equal(res.status, 404);
  assert.equal(c, 0);
});

test('manager can read every lead in their own team by id', async (t) => {
  const { salesLead, get } = await setup(t);
  const res = await get(`/api/leads/${salesLead}`, 2);
  assert.equal(res.status, 200);
});