1. Late-night leads missing from the morning summary

Status: Fixed

How I found it: The README says the server runs in the Mumbai region and the digest runs at 9:00 AM IST. In server/lib/digest.js, the start of the window was built as new Date(\${ymd}T00:00:00`)with no timezone suffix, so it used the process's local timezone. The end of the window had an explicit+05:30`, so the two ends disagreed whenever the process was not running in IST.

Cause: digestWindow interpreted the start of the day in the process timezone. On a server set to UTC, the window began at 05:30 IST, so leads from 00:00 to 05:29 IST were left out of the summary.

Test: test/bug1-digest.test.js (three cases: a 01:00 IST lead, both edges of the IST day, and leads outside the day)

Before (TZ=UTC):
✖ late-night lead (01:00 IST) on the previous day is included in the digest
  expected: 1, actual: 0
✖ leads just inside the IST day boundaries are included
  expected: 2, actual: 1
✔ leads outside the IST day are excluded

After:
TZ=UTC           → 3 of 3 pass
TZ=Asia/Kolkata  → 3 of 3 pass
TZ not set       → 3 of 3 pass

Fix: Added the explicit +05:30 offset to the start of the window, so the result no longer depends on the process timezone.

Open question: Confirm the production Lambda TZ setting. If production already runs in IST, this bug is not the cause of the report.

2. Counter drops to zero on the live site

Status: Fixed

How I found it: The dashboard reads /api/stats, which returned an in-memory variable (leadsToday) inside createApp. The README says Lambda runs several copies of the API, and copies don't share memory.

Cause: leadsToday was stored per app instance, so a second copy reported 0 even after the first copy saved a lead. The day rollover also used toDateString(), which follows the server's timezone, so it reset at the wrong hour.

Test: test/bug2-stats.test.js (two cases: two app copies sharing one database, and the IST day boundary)

Before:
✖ two app copies sharing one database report the same count
  0 !== 1
✖ counts leads from the IST day, including ones after 00:00 IST
  0 !== 1

After:
✔ two app copies sharing one database report the same count
✔ counts leads from the IST day, including ones after 00:00 IST

Fix: /api/stats counts leads from the database for the IST day window. I removed the in-memory counter and its rollover logic. The response shape ({ leadsToday }) is unchanged, so the frontend needs no change.

3. Leads list slow with a few hundred leads

Status: Fixed

How I found it: Reading GET /api/leads, each lead triggered two extra queries: one to get the owner's name and one to count notes.

Cause: An N+1 query pattern. For 300 leads the handler ran about 600 queries. At roughly 10 ms per round trip over the network, that adds up to several seconds, which matches the report.

Test: test/bug3-list-performance.test.js counts the SQL statements one request runs against 300 leads.

Before:
✖ listing 300 leads runs a fixed number of queries, not one per lead
  expected at most 3 queries, ran 602

After:
✔ listing 300 leads runs a fixed number of queries, not one per lead

Fix: Replaced the per-row lookups with one query using LEFT JOIN users and LEFT JOIN notes, with COUNT and GROUP BY. The response fields (owner_name, notes_count) are unchanged.

4. Sales manager can see Accounts-team leads

Status: Fixed

How I found it: A sales manager could see leads from the Accounts team. leadScope in server/lib/access.js returned 1 = 1 for both admin and manager. The README's role table lists Ravi Menon as a sales manager and Meera Shah as an accounts manager, so a manager should only see their own team.

Cause: The manager branch shared the admin rule, which removed the team filter.

Test: test/bug4-access.test.js (the access rule itself)

Before:
✖ sales manager does not see accounts-team leads
  manager saw accounts leads: Sales owned by Kabir, Sales unowned, Sales owned by Ravi,
  Accounts owned by Neha, Accounts unowned
✔ member sees only sales leads they own or that are unowned
✔ member on accounts team cannot see sales leads
✔ admin sees every lead

After:
✔ sales manager does not see accounts-team leads
✔ member sees only sales leads they own or that are unowned
✔ member on accounts team cannot see sales leads
✔ admin sees every lead

Fix: Split the branches. admin sees everything. manager sees their own team's leads. member keeps the team and owner rule.

Related gap: GET /api/leads/:id and POST /api/leads/:id/notes did not apply leadScope. An accounts member could read a sales lead by id or add a note to it. Both routes now check scope and return 404 for leads outside it.

Endpoint test: test/bug4-endpoints.test.js (the routes apply the rule)

After:
✔ accounts member gets 404 for a sales lead requested by id
✔ sales manager gets 404 for an accounts lead requested by id
✔ sales member can still read a sales lead they own
✔ accounts member cannot add a note to a sales lead
✔ manager can read every lead in their own team by id
5. Notes empty after the database migration

Status: Fixed

How I found it: The app reads notes.content, but notes written before the migration had only body. Migration 002 added the content column, and migration 003 was meant to copy body into it.

Cause: 003_notes_content.sql used UPDATE notes SET content = body WHERE content IS NOT NULL;. After ALTER TABLE ... ADD COLUMN, every existing row has content = NULL, so the condition matched nothing and the backfill never ran. Migration 003 had already been applied in production, so it could not be edited.

Test: test/bug5-notes.test.js

Before:
✖ notes written before migration 004 are readable after it
  null !== 'Legacy note text'
✔ a note added through the API after all migrations is returned with its text

After:
✔ notes written before migration 004 are readable after it
✔ a note added through the API after all migrations is returned with its text

Fix: New migration 004_backfill_notes_content.sql:

sql
UPDATE notes SET content = body WHERE content IS NULL;
6. Duplicate thank-you emails and duplicate leads

Status: Fixed

How I found it: The enquiry form is embedded on client websites, and mobile users often tap Send more than once. POST /api/leads sent the thank-you email before the insert, and it stored submission_id without checking it.

Cause: No uniqueness check on submission_id, and the email was sent before any lead was saved, so every repeated submission produced another lead and another email.

Test: test/bug6-duplicate-submit.test.js

Before:
[Not captured in my run. Add the output from running this file on the original app.js if you have it.]

After:
✔ same submission_id sent twice at once creates one lead
✔ same submission_id sent twice at once sends one thank-you email
✔ different submission_ids from the same email are both stored
✔ submissions without a submission_id are not deduplicated

Fix:

Migration 005_unique_submission_id.sql adds a unique index on submission_id.
POST /api/leads inserts with ON CONFLICT(submission_id) DO NOTHING and sends the thank-you email only when result.changes === 1.