# Project notes

Decisions, confirmed game facts and known traps. Plans and handoffs hold the detail. This repo is public: no personal data, home paths, device or account identifiers, secrets, or internal URLs and tool names.

Always say "product phase" or "stepped search phase". The two sets of numbers are different.

## How we work

- GitHub `main` is the only source of truth. Pull at the start of a session. At the end, list the unpushed commits and ask before each push.
- The planner writes plans, reviews handoffs and writes prompts. Implementers write the code in separate sessions.
- Plan each phase just before it is built.
- One machine edits the Lens project, because `Scene.scene` is hard to merge.
- Use one branch for each implementer when two work at the same time.
- The planner writes one plan for each task (`plans/tasks/`), each an investigation, a fix or a feature. Child sessions keep concerns apart: one area each, one task at a time. A session may be reused for a follow-up in its area (2027-01-01).
- Ask before each push to the glasses. The user must be wearing them.
- Plans go in `.claude/plans/`, handoffs in `.claude/handoffs/`, each with a row in `.claude/README.md`.

## Rules for code

- `packages/vgc-core/src` has no window, fetch, fs, process, timers, Date, performance or Math.random. `src/turn` also has no console. It never throws on game input and is deterministic.
- Ask before changing the `TURN_CONFIG`, `PREVIEW_CONFIG` or `TURN_PROFILES` defaults. Do not change `GAP_GATE` (0.005) or the coverage gate rules.
- Never write or edit a replay log by hand. Do not edit the frozen reference files in `tools/stepped/test`.
- Each behaviour change needs a test that fails on the old source.
- Gates: `npm test`, `npm run typecheck`, `npm run lint`, `npm run coverage:report`. Use Node 24.
- No external hosting. Ask before choosing any hosting for product phase 3.

## Confirmed game facts

Confirmed by the user.

- Consecutive Protect works at 100%, then 1/3, then 1/9. The chain resets when Protect fails for any reason. Protect fails if its user acts last in the turn. It does not fail only because nobody attacked.
- Wide Guard and Quick Guard can be used every turn with no failure chance, but fail if the user acts last. A guard that works advances the chain for the next Protect-class move.
- Teams with two Mega holders usually bring one. Charizard is rarely brought when the other Mega comes.
- The game shows opponent HP as a whole percent: 1 HP shows 1%, full shows 100%. The rounding between is unconfirmed, so the in-game default stays `hpRounding: 'unknown'`. Use `'floor'` for Showdown logs only.
- Aura Break has no legal holder.
- An ability shows when a Pokémon comes out, and it Mega Evolves after that. So a base forme's ability says nothing against the Mega (2027-01-01).
- The in-game ladder uses closed team sheets (2027-01-01). Showdown's Reg M-D format, and so every saved replay, uses open ones.

## Decisions

- Target format: VGC 2026 Regulation M-D, Champions mechanics.
- The calc tracks `smogon/damage-calc` master, not npm.
- `itemLoss`, `screen`/`screenHorizon` and `cure` weights were fitted and then held back. This is settled.
- The switch threat term is built and off. It missed its rule on fresh replays.
- Turn advice on SPECS has two answers: a fast provisional one, then the full one. The move timer is 45 s.
- While a search runs, the target is 30 frames per second, with 28 ms of search per frame.
- First-answer caps: `{maxMyJoints: 60, oppTopK: 2, maxPairs: 120}`, passed by the Lens. Not a default change.
- The first answer has a small "quick" mark until the full answer replaces it.
- The Lens saves the battle after every input and restores it when it opens again.
- The CLI is test driven through a Claude session, with live games, replays and made-up positions. It calls no AI itself. Plan: `plans/cli-chat.md`.
- Input on the glasses: voice is investigated first, because Pokémon and move names may be hard to transcribe. The first fallback is a tap picker. For typed text, try the phone keyboard first. Prefer built-in speech; an outside service only if necessary. One hand, either one, is free between inputs. Logs hold transcripts, never full audio (2027-01-01). Research: `plans/voice-input-research.md`.
- Nothing is published until the whole flow works, vision included. Only test features and probes may use things that could not be published (2027-01-01).
- Not needed now: `observe` reusing the search policy (plan step 2.1, point 3) and splitting `rank` (step 2.2, point 4). Each is one pause of 75 ms or less.

## Measured on SPECS

- Taking the glasses off closes the Lens in about 22 to 29 s (5 of 5 runs). `TurnOffEvent` fires. The battle state is lost.
- With nothing drawn, the Lens waits about 100 ms after each frame (about 9 frames per second). With a panel on screen it runs at about 45. Why it waits is not known.
- `allowSuspend: true` did not keep the Lens open with the glasses off (2 runs). It is not confirmed that the device got the setting. Data in the persistent store survived 3 of 3 times.
- Stepped search at 28 ms per frame (1 timing run, 3 repeats): first answer 2.1 to 2.4 s and full answer about 12 s on a slow turn; full answer about 7 s on a typical turn. See `handoffs/device-probe-handoff.md`.
- `observe`: 181 to 407 ms with cold calcs, 35 to 75 ms after a search. Team preview: about 2.6 s, longest unit 47 ms.
- `advise`, device profile, slow turn 1: 8.0 to 10.3 s when run in one block. Bundle load: about 0.8 s.

## Traps

- `MoveUsed` does not set Tailwind, screens, rooms, weather moves or hazards. The event producer must send `FieldChanged` too. Until `plans/cli-chat.md` step 1 is built, CLI advice after such a move is wrong.
- The gen 0 dex `abilities` field is cut short. Check `legal-abilities.json` and `legal-mD.json` in `packages/vgc-core/data/` before you say that a species, ability or move is absent.
- Never save the Lens project while `lens/Packages/` is missing. Saving then strips the package links from `Scene.scene`.
- `lens/.gitattributes` ends with an override that turns Git LFS off. Keep it if Lens Studio rewrites its block.
- The package ID `com.example.vgchelperlens` is a placeholder. Get the real one before any publish step.
- The device trace puts about 91% of `advise` in `turn/resolve.ts`, but its attribution is doubtful. Confirm it before speed work.
- Rebuild the bundles with `npm run build:bundle` after a core change. The header names the core commit.
- Older documents use paths that no longer exist. They are historical. Leave them.

## Open questions

1. How well speech input on SPECS hears species, move and item names with game sound on. Not measured.
2. How good the advice is with closed sheets. The replay evaluation, the test drive and the bug hunts all used open ones.
3. The real package ID, before any publish step.

## Dated work

- Early January 2027: check for Smogon `stats/2026-12` with Reg M-D. If it exists, plan a `data:build` and a new evaluation. Fetch fresh replays before any new weight fit; the user runs that command.
