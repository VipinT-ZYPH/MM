1.
Command: $env:TZ = "UTC"; node --test test/bug1-digest.test.js
## Fail
late-night lead (01:00 IST) on the previous day is included in the digest
  AssertionError: a 01:00 IST lead should appear in the 23 Dec summary
  expected: 1, actual: 0
leads just inside the IST day boundaries are included
  expected: 2, actual: 1
## Pass
leads outside the IST day are excluded

