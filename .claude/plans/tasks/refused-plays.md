# Investigation: real plays that the engine refuses

**Question.** Why does the engine say "does not allow it here" for plays that were made in real games?

**Cases** (`my-play-not-listed` from `bughunt` on batches 2 and 3; run it to get the turns):
- `Tsareena: Power Whip → Dondozo | Charizard: Protect`
- `Venusaur: switch to Sinistcha-Masterpiece | Archaludon: Snarl`, perhaps a forme's name
- `Archaludon: Protect | Pelipper: Tailwind`, expected to be bug N1 (`charge-and-fire`); confirm it

Also, `why` after the last turn says "nobody is on the field" in 2 replays, although that message was fixed once. Which state does the fix miss?

**Known limits, not to look into:** moves aimed at a partner, such as Throat Chop or Screech.

**Find, for each:** the check that refuses it (file and line), whether the state was wrong before that turn or the rule is wrong, and whether the engine also never recommends that play, which would matter more than the message.

**Done:** cause, evidence and smallest fix for each. No fix.
