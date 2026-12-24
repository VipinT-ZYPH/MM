1.
## 1. Late night lead updates on previous day 
Command: $env:TZ = "UTC"; node --test test/bug1-digest.test.js
## Fail
late-night lead (01:00 IST) on the previous day is included in the digest
  AssertionError: a 01:00 IST lead should appear in the 23 Dec summary
  expected: 1, actual: 0
leads just inside the IST day boundaries are included
  expected: 2, actual: 1
## Pass
leads outside the IST day are excluded

2. 
## 4. Sales manager can see Accounts-team leads

**How I found it:** A user reported that a sales manager could see leads belonging to the Accounts team. I read `server/lib/access.js` and found that `leadScope` returned `1 = 1` for both `admin` and `manager`. The README's role table lists Ravi Menon as a sales manager and Meera Shah as an accounts manager, so a manager should be limited to their own team. I wrote a test for this before changing the code:

```
Command: $env:TZ = "UTC"; node --test test/bug4-access.test.js

✖ sales manager does not see accounts-team leads
  AssertionError: manager saw accounts leads: Sales owned by Kabir, Sales unowned,
  Sales owned by Ravi, Accounts owned by Neha, Accounts unowned
✔ member sees only sales leads they own or that are unowned
✔ member on accounts team cannot see sales leads
✔ admin sees every lead
```

**Cause:** `leadScope` used the same branch for `admin` and `manager`. Returning `1 = 1` removes the team filter entirely, so a manager's query matched every lead in the database.

**Fix:** I split the branches so each role gets its own rule:

- `admin` keeps `1 = 1` and sees both teams.
- `manager` gets `leads.team = ?`, so they see every lead in their own team, including leads owned by others.
- `member` keeps the existing rule: their team's leads that they own, plus unowned leads in their team.

The query still uses `?` placeholders with a `params` array, so user input is not concatenated into SQL.

**Test:** After the fix, the same command shows all four tests passing. The manager test is the one that failed before. The member and admin tests passed both before and after, which confirms the change didn't alter their access.

**Open items:**
- Confirm that the list, single-lead (`/leads/:id`), count, and digest endpoints all call `leadScope`. Any endpoint that builds its own WHERE clause needs the same fix.
- Add a test for the accounts manager (Meera), so a mistake that only affects the accounts team is caught.
- The README doesn't say whether members should see unowned leads. I kept the existing behavior and noted it as an assumption.