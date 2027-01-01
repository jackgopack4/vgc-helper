# Fix: Detect counts as the listed Protect

Fault F2 of `handoffs/closed-sheets-warnings.md`: 4 cases in 120 logs.

**Change.** In `obsMatches` (`turn/levels.ts`), treat Protect and Detect as the same action when an observed play is compared with the list. Do not merge moves with an effect of their own, such as Spiky Shield.

**Test.** A Detect where Protect is listed is not "outside the modelled list", and the reverse.

**Done:** the 4 are gone. Small: do it together with another engine task, as its own commit.
