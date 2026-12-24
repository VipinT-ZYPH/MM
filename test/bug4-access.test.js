import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { leadScope } from '../server/lib/access.js';

// User ids follow the README table.
const ASHA = { id: 1, role: 'admin', team: 'sales' };
const RAVI = { id: 2, role: 'manager', team: 'sales' };       // sales manager
const KABIR = { id: 4, role: 'member', team: 'sales' };
const NEHA = { id: 5, role: 'member', team: 'accounts' };

function setup() {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE leads (
    id INTEGER PRIMARY KEY, name TEXT, team TEXT, owner_id INTEGER
  )`);
  const ins = db.prepare('INSERT INTO leads (name, team, owner_id) VALUES (?, ?, ?)');
  ins.run('Sales owned by Kabir', 'sales', 4);
  ins.run('Sales unowned', 'sales', null);
  ins.run('Sales owned by Ravi', 'sales', 2);
  ins.run('Accounts owned by Neha', 'accounts', 5);
  ins.run('Accounts unowned', 'accounts', null);
  return db;
}

function visibleTo(db, user) {
  const { where, params } = leadScope(user);
  return db.prepare(`SELECT name FROM leads WHERE ${where} ORDER BY id`)
    .all(...params)
    .map((r) => r.name);
}

test('sales manager does not see accounts-team leads', () => {
  const names = visibleTo(setup(), RAVI);
  assert.ok(names.includes('Sales owned by Kabir'), 'manager should see sales leads');
  assert.ok(!names.some((n) => n.startsWith('Accounts')), `manager saw accounts leads: ${names}`);
});

test('member sees only sales leads they own or that are unowned', () => {
  const names = visibleTo(setup(), KABIR);
  assert.deepEqual(names, ['Sales owned by Kabir', 'Sales unowned']);
});

test('member on accounts team cannot see sales leads', () => {
  const names = visibleTo(setup(), NEHA);
  assert.ok(!names.some((n) => n.startsWith('Sales')), `accounts member saw sales leads: ${names}`);
});

test('admin sees every lead', () => {
  assert.equal(visibleTo(setup(), ASHA).length, 5);
});