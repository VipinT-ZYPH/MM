import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';

const BASE_PAYLOAD = {
  name: 'Priya',
  email: 'priya@example.com',
  message: 'Interested in a demo',
  team: 'sales',
};

async function setup(t) {
  const db = openDb(':memory:');
  migrate(db);

  const sent = [];
  const mailer = { send: async (msg) => { sent.push(msg); } };
  const server = createApp({ db, mailer }).listen(0);
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/leads`;

  const post = (overrides = {}) => fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...BASE_PAYLOAD, ...overrides }),
  });

  return { db, sent, post };
}

const count = (db) => db.prepare('SELECT COUNT(*) AS c FROM leads').get().c;

test('same submission_id sent twice at once creates one lead', async (t) => {
  const { db, post } = await setup(t);
  await Promise.all([
    post({ submission_id: 'sub-123' }),
    post({ submission_id: 'sub-123' }),
  ]);
  assert.equal(count(db), 1);
});

test('same submission_id sent twice at once sends one thank-you email', async (t) => {
  const { post, sent } = await setup(t);
  await Promise.all([
    post({ submission_id: 'sub-123' }),
    post({ submission_id: 'sub-123' }),
  ]);
  assert.equal(sent.length, 1);
});

test('different submission_ids from the same email are both stored', async (t) => {
  const { db, post } = await setup(t);
  await post({ submission_id: 'sub-123' });
  await post({ submission_id: 'sub-456' });
  assert.equal(count(db), 2);
});

test('submissions without a submission_id are not deduplicated', async (t) => {
  const { db, post } = await setup(t);
  await post();
  await post();
  assert.equal(count(db), 2);
});