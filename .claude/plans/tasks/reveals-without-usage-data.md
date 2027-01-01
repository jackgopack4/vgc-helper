# Fix: a first reveal is not a contradiction for a species without usage data

Fault F4 of `handoffs/closed-sheets-warnings.md`: 24 rebuilds in 120 logs on closed sheets.

**Problem.** A species without usage data gets `default` candidates with no item, because the item is unknown. The first revealed item, or its Mega, then conflicts with all of them, and the candidates are rebuilt. That throws away what the spreads had learned.

**Change.** In `infer/evidence/reveal.ts`, for a `default` set, write the revealed item, ability or forme into the candidates and keep their weights. A second reveal that disagrees with the first stays a contradiction.

**Tests.** Regieleki's first item gives no rebuild and keeps the spread weights. Tatsugiri's Mega does the same. A species with usage data behaves as before.

**Done:** the 24 are gone, and the 25 for items outside the usual list stay.
