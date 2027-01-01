# Voice input for the Lens: research

Research date: 2027-01-01. No product code, no Lens changes, nothing sent to the glasses. Web pages were read on that date and can change.

Marks: **[D]** documented (public page), **[C]** seen in code (the Lens project's type file `Support/StudioLib.d.ts`, or this repository), **[M]** counted from repository data, **[A]** assumed or inferred, **[?]** not known.

The Lens Studio knowledge base was not available (Lens Studio reported no logged-in account), so Snap facts come from the public docs and the type file.

## Recommendation

1. **Run the reading test (below) before building any voice UI.** Accuracy on Pokémon and move names is the deciding fact, and only the glasses can give it.
2. **Plan on `AsrModule` plus our own name matcher.** It is the only speech-to-text that Snap offers to SPECS Lenses. Match each transcript against the few names that are possible at that point of the sentence, not against the whole dex.
3. **Echo every entry and make it one tap to correct, whatever the test says.** A median turn holds about 5 spoken phrases, so even a high per-name accuracy leaves many turns with at least one error.
4. **Build a tap picker as the first fallback.** Snap's own page says ASR is not reliable for voice commands or keywords [D]. Typed text through the phone keyboard is the second fallback.
5. **Do not plan on a remote AI speech service yet.** Some take a word list, but it is not known whether Snap's gateway passes it through, and publishing rules may apply.

## Known, assumed, unknown

**Known**
- SPECS Lenses get speech-to-text from `AsrModule`; it needs the internet; VoiceML and the keyword detection template are not supported on SPECS.
- `AsrModule` takes no word list and returns no alternatives and no confidence score.
- A published Lens may use the microphone together with the internet, after a permission prompt, with the LED blinking.

**Assumed**
- Game sound from a TV or handheld will not be removed by the glasses' echo cancellation (it cancels the Lens's own output). Bystander rejection may or may not suppress it.
- ASR streams audio to a remote service, so a public release must declare microphone data as collected off device.
- The user can speak phrases while battle animations play, so entry does not all come out of the 45 s move timer.

**Unknown (only the glasses can settle these)**
- Accuracy on Champions names, with and without game sound.
- Delay from the end of speech to the final transcript. Snap says finals arrive late but gives no figure.
- Whether the context fields `textBefore` / `textSelected` change recognition.
- Whether ASR runs while the camera runs, and what it costs in frame rate while a search runs.
- Session length limits and quotas. None are documented.

## 1. Speech options for a SPECS Lens

| Option | Available? | Where it runs | Notes |
|---|---|---|---|
| `AsrModule` | Yes [D] | Network [D] | The option to use |
| VoiceML (`VoiceMLModule`) | No: not supported on SPECS, deprecated [D][C] | | Had `addSpeechContext(phrases, boost)` [C] |
| Keyword detection template | No: not supported on SPECS [D] | On device (mobile Snapchat) | Asset library package "Keyword Detection" is this one |
| Voice commands | No: removed with no equivalent [D] | | |
| Remote AI speech via Remote Service Gateway | OpenAI Realtime and Gemini Live are listed [D] | Network | No transcription example; see below |
| Third-party speech API over `InternetModule` WebSocket | Possible in principle: WebSockets to the open internet [D] | Network | An API key would ship inside the Lens [A] |
| Raw microphone (`MicrophoneAudioProvider`) | Yes [D][C] | On device | Audio frames only, no recognizer. Our own on-device model would be a research project [?] |

### `AsrModule`

Source: [ASR Module](https://docs.lensstudio.com/develop/foundation/audio-and-voice/asr-module?target=specs) and `StudioLib.d.ts`.

| Property | Finding |
|---|---|
| Network | Required; without it the session reports `NoInternet` [D] |
| Results | `text` and `isFinal` only: partial and final [D][C]. Partials keep changing [D] |
| Silence | `silenceUntilTerminationMs`, default 750. A new transcription then starts in the same session [D][C] |
| Modes | `HighAccuracy` (default), `Balanced`, `HighSpeed` [D][C] |
| Languages | 40+, default `"auto"`; `language` and `secondaryLanguages` hints [D]. Set `language = 'en'` for this use [A] |
| Content type | `Text`, `Search`, `Numeric` and others change formatting [D][C] |
| Versions | Lens Studio 5.9+, Snap OS 5.61+; language and content type need Lens Scripting Version 384+ [D] |
| Errors | `InternalError`, `Unauthenticated`, `NoInternet` [D][C] |
| Limits, quotas | None stated [?] |
| Permission | Counts as a Microphone sensitive sensor [D] |
| Audio filtering | Turns on the "Voice" profile: echo cancellation and bystander speech rejection [D] ([Audio on SPECS](https://docs.lensstudio.com/develop/foundation/audio-and-voice/audio?target=specs)). Raw microphone use gets echo cancellation only |
| With network use | Documented valid with a WebSocket [D] |
| With the camera | Not stated [?] |
| Reliability | Snap advises against it for commands and keyword spotting: late finals, short words often wrong, homophones such as "two" and "to" [D] |

The glasses have 6 microphones with echo cancellation and bystander rejection, and a "Hey SPECS" wake word [D] ([technical specifications](https://developers.specs.com/docs/hardware/technical-specifications)).

## 2. Word lists, hints, alternatives, confidence

**`AsrModule`: none. This confirms the earlier finding.** The options are silence time, mode, language, secondary languages, content type, three text context fields and two events. A result is `text` and `isFinal` [C][D].

The one thing to try: `textBefore`, `textSelected` and `textAfter` (Lens Scripting Version 390+) [C] are not on the ASR page. The type file says speech is transcribed as an edit of that text. Putting the candidate names in `textBefore` *might* bias the spelling [?]. The reading test checks it.

Remote services, if we ever need one:

| Service | Word list | Alternatives / confidence | Source |
|---|---|---|---|
| Gemini `gemini-transcribe-live-1` | `custom_vocabulary`, up to 1,000 terms; interim and final | Not seen on the page [?] | [Live transcription](https://ai.google.dev/gemini-api/docs/live-api/live-transcribe) |
| OpenAI `gpt-live-transcribe` | `keywords` and `prompt` | No confidence scores | [Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription) |

Through Snap, the [Remote Service Gateway](https://docs.lensstudio.com/develop/capabilities/cloud-networking-and-storage/networking/remoteservice-gateway) names OpenAI Realtime and Gemini Live (`gemini-live-2.5-flash`). It does not name either transcription model above or say that word lists pass through [?]. A speech-to-speech model could also be given the candidate names in its instructions [A]. The package (4.0.0) is not in the project, so its types were not read.

## 3. Privacy and publishing

- By default a Lens cannot combine internet or Bluetooth with camera, microphone or location. **Transparent Permission** allows it in published Lenses: SPECS show a prompt at launch and blink the LED during capture. If the user declines, the Lens does not start [D] ([Transparent Permission](https://docs.lensstudio.com/publish/permissions-and-privacy/transparent-permission?target=specs)).
- Listed valid combinations include WebSocket + ASR, Internet Module + SyncKit + ASR, and Remote Service Gateway + camera. A connectivity type (such as SyncKit) + ASR without `InternetModule` cannot be published [D].
- Experimental APIs (including Bluetooth GATT and plain `http`) block publishing [D] ([Experimental APIs](https://docs.lensstudio.com/publish/permissions-and-privacy/experimental-apis?target=specs)).
- A release declares microphone data that leaves the device, and Beta and Public releases need a Privacy Policy and Terms of Service [D] ([content rating and privacy](https://developers.specs.com/docs/publishing/content-rating-and-privacy)).
- Lenses using the **ChatGPT API** must not allow open or back-and-forth conversation, must not use an additional remote API, and must not ask about sensitive topics [D] ([Submission Guidelines](https://docs.lensstudio.com/publish/submit-and-review/submission-guidelines?target=specs)). Whether this covers OpenAI transcription is not stated [?]. If it does, it would clash with fetching a paste or any other remote call.
- Whether `AsrModule` on its own (no other network module) shows the prompt is not stated [?].
- Lenses must be 25 MB or less and target 45 FPS [D].

## 4. Matching misheard names

### The current resolver is not enough for voice

`resolveName` (`packages/vgc-core/src/commands/names.ts`) tries an exact match, then prefix and edit distance in the given pools, then **the whole dex** [C]. That suits typing. For speech it can pick a name that is not in the battle, and it has no notion of sound.

### Methods

All are deterministic and fit `vgc-core`.

| Method | For | Against |
|---|---|---|
| A. Spelling: edit distance on ids (exists) | No new code | Misses "sounds alike, spelled apart" |
| B. Sound key, then edit distance on keys | Handles vowel and spelling noise; about 10 replace rules | Coarse keys; many false near-pairs on short names |
| C. Double Metaphone | Better English coverage | Much larger; built for real words and surnames |
| D. Weighted edit distance with sound-class costs | One tunable score | Needs real mishearings to tune |
| E. Hand-written sounds per name | Most faithful | Hundreds of names to keep by hand |
| F. Learned aliases (transcript → name) from the reading test and from corrections | Fixes the user's own repeat errors exactly | Only covers what was seen |

**Proposal:** A + B combined (take the better of the two scores), plus F. Move to D only if the test logs show a need.

The matcher should:
1. Normalize: number words to digits, side words ("my", "their"), punctuation.
2. Take candidates **from the slot in the sentence**: actor = the four on the field (plus the bench for a switch); move = that actor's known moves, then its usage moves; target = the field.
3. Try the ways of splitting the words into actor, move and target, and keep the best total. ASR will split coined names into several words.
4. Accept only with a minimum score **and** a margin over the second; otherwise show both as chips. Fit both numbers on the test logs.
5. Use usage share only to break ties. Offer a name outside the candidate set only with a confirmation.

Invented examples (not recogniser output, so no evidence of accuracy) show the idea: "in sin a roar" → Incineroar, "bass cue legion" → Basculegion with the female forme second, while a badly garbled string ("a rain in a trash") finds nothing usable under either [M].

### How big the candidate sets are, and what they miss

From 132 unique saved replays (264 teams, Reg M-D) against Reg M-C usage lists [M]:

| Set | Stored per species | Sheet entries inside it |
|---|---|---|
| Moves | top 8 | 93.9% (5491 of 5848) |
| Items | top 4 | 77.5% (1133 of 1461) |
| Abilities | top 3 | 99.7% (1458 of 1462) |

122 of 1584 sheet Pokémon (7.7%) had no usage entry at all. So the matcher needs a second, wider pool (learnable moves, all items) that always asks for confirmation. Refreshing usage to Reg M-D should improve these numbers [A].

### Which names are alike

These are similarities of written names under a crude sound key, **not measured ASR confusions**. A pair is flagged when spelling or key similarity (1 − distance / longer length) is at least the threshold [M].

| Candidate set | Flagged at 0.6 | Flagged at 0.7 |
|---|---|---|
| All 257 base species with usage (32,896 pairs) | 466 pairs (41 by spelling) | 91 pairs (10 by spelling) |
| Species whose own 8 moves hold a pair (of 327 entries) | 124 | 16 |
| Species whose own 4 items hold a pair | 5 | 0 |
| Species whose own 3 abilities hold a pair | 9 | 1 |
| Replay teams of six with an alike species pair (of 264) | 64 | 1 |
| Replay teams with a pair among their ~20 moves | 211 | 92 |

Pairs worth putting in the test:
- **Formes, which speech cannot tell apart:** Basculegion / Basculegion-F, Indeedee / Indeedee-F, Meowstic / Meowstic-F, the Rotom formes, regional formes (Arcanine, Ninetales, Typhlosion, Zoroark). Resolve these from team preview, never from speech.
- **Species:** Mr. Mime / Mr. Rime, Tyranitar / Tyrantrum, Sirfetch'd / Farfetch'd; in real teams Incineroar / Sneasler (30 teams, weak match).
- **Moves, one Pokémon:** Protect / Detect, Protect / Parting Shot, Tailwind / Taunt, Dark Pulse / Terrain Pulse / Dragon Pulse, Earth Power / Earthquake, Fake Out / Feint / Fake Tears.
- **Items and abilities:** Chesto / Chople / Roseli Berry, Stalwart / Sturdy, Bulletproof / Soundproof.

## 5. Speaking style

### What a turn holds

943 turns from 132 replays; median game 7 turns [M]. Both sides are counted, since both must be entered.

| Per turn | Median | 90th percentile | Max |
|---|---|---|---|
| Actions (moves, switches, "could not move") | 4 | 5 | 7 |
| Pokémon whose HP changed | 2 | 4 | 5 |
| Facts (actions + HP + new item/ability + new status) | 7 | 10 | 14 |
| Phrases, when an action carries its target's HP | 5 | 7 | 11 |

New item or ability reveals average 0.59 per turn (90th percentile 2). The counts come from Showdown logs; the in-game screen may show more or less [A].

**Time, as an assumption:** if a phrase costs about 3 s (speech, silence wait, network), a median turn costs about 15 s and a 90th percentile turn about 21 s. The first advice then takes 2.1 to 2.4 s and the full answer about 7 to 12 s (project notes). That is tight inside 45 s unless phrases are spoken during animations.

### Grammar

Each line is one phrase, ended by a short pause. Names only; no "used" or "HP". The Lens turns each into the existing command line, so the CLI and voice share one parser.

```
<mon> <move> [on <target>] [<number>]     "Garchomp Rock Slide"
                                           "their Incineroar Fake Out Sneasler 62"
<mon> <move> failed | missed | blocked
<mon> <number>                             "Rillaboom 40"      (end-of-turn HP)
<mon> down
<mon> in [for <mon>]                       "Kingambit in for Raichu"
<mon> mega [x | y]
<mon> item <item>  |  <mon> ability <ability>
<mon> burned | paralyzed | asleep | ...
undo  |  done
```

Rules: a bare name means mine if my team has it, else the opponent's (as the CLI does); "their" forces the opponent. Spread moves take one HP phrase per Pokémon hit. Weather, screens, Tailwind and similar follow from the move and are not spoken (note the `MoveUsed` trap in the project notes: the producer must send `FieldChanged`).

A shorter variant: tap the actor on a four-button card, then speak only the move. It removes about half the names [A] and needs a free hand.

## 6. Fallbacks

| Route | Status | Notes |
|---|---|---|
| Tap picker | Normal Lens UI (UIKit) | Four actors, their ~8 moves, targets, HP stepper. Nothing to transcribe. Needs a hand |
| AR keyboard | Documented [D] | `global.textInputSystem.requestKeyboard` |
| Phone as keyboard (SPECS App) | Documented [D] | Takes over from the AR keyboard when the app is open; the system chooses, not the Lens ([Keyboard](https://docs.lensstudio.com/develop/capabilities/interaction/key-board)) |
| Relay through Snap Cloud Realtime | Documented for SPECS [D], not tried | A computer sends lines to a channel the Lens subscribes to; 250 KB per message. This is the route for "I type, Claude converts, the Lens receives". Needs a Snap Cloud project, which is a hosting choice ([Realtime](https://docs.lensstudio.com/develop/capabilities/cloud-networking-and-storage/snap-cloud/realtime?target=specs)) |
| Own phone app with Mobile Kit (Bluetooth LE) | Documented [D] | Needs our own iOS or Android app, Snap OS 7.0+. Counts as internet; Snap's page says combining it with sensitive data needs Extended Permissions, which blocks publishing ([Mobile Kit](https://docs.lensstudio.com/develop/frameworks/mobile-kit/getting-started?target=specs)) |
| Bluetooth GATT | Experimental [D] | Cannot be published |
| Local network to a computer | `http` is experimental; `wss` to a local address is not addressed [?] | |
| Self-hosted server | Ruled out | |

## The reading test (design only)

**Purpose:** measure how well `AsrModule` plus a matcher gets Champions names and turn phrases, with game sound on.

**Posture:** as in a real game. The controller stays in one hand and the other pinches; either hand must work.

**Lens.** One panel shows one prompt. It starts ASR once, records results for the current prompt, and moves on with a pinch or after a final result and 1.5 s of quiet. Buttons: redo, skip. Progress is saved after each prompt, because taking the glasses off closes the Lens.

**Word list**, fixed in a checked-in file and chosen by rule, so a run can be repeated:
- The 30 species with the highest usage: Sneasler, Rillaboom, Incineroar, Kingambit, Garchomp, Raichu, Indeedee, Charizard, Basculegion, Farigiraf, Whimsicott, Archaludon, Pelipper, Salamence, Gholdengo, Staraptor, Sinistcha, Milotic, Floette, Tyranitar, Golisopod, Volcarona, Sylveon, Gengar, Excadrill, Primarina, Froslass, Gardevoir, Torkoal, Venusaur.
- The 32 most used moves: Protect, Fake Out, Close Combat, Rock Slide, Tailwind, Trick Room, Heat Wave, Hyper Voice, Iron Head, Flare Blitz, Weather Ball, Shadow Ball, Moonblast, Grassy Glide, Parting Shot, Helping Hand, Sucker Punch, High Horsepower, Wood Hammer, Psychic, Dire Claw, Earth Power, Kowtow Cleave, Expanding Force, Dragon Pulse, Follow Me, Draco Meteor, Encore, Wide Guard, Calm Mind, U-turn, Rage Powder.
- 8 items (Focus Sash, Life Orb, Sitrus Berry, Leftovers, Choice Scarf, Miracle Seed, White Herb, Chople Berry) and 8 abilities (Intimidate, Grassy Surge, Unburden, Defiant, Prankster, Drought, Psychic Surge, Adaptability).
- Confusable extras: Detect, Taunt, Dark Pulse, Terrain Pulse, Stalwart, Sturdy.
- The user's own team names and moves not already listed.
- 30 phrases in the grammar, taken by a fixed rule from real replay turns (about 6 turns), with numbers.

**Readings and time** (estimates):

| Block | Readings | Time |
|---|---|---|
| 1. Game muted: ~84 names + 30 phrases | ~115 | 9 min |
| 2. Game sound at usual volume, same list | ~115 | 9 min |
| 3. Settings: the 30 phrases, three variants, game sound on | 90 | 7 min |
| Optional: someone else talking nearby, 20 names | 20 | 2 min |

About 30 minutes with setup. Block 3 variants: silence 500 ms; `HighSpeed`; candidate names in `textBefore`. Baseline is `HighAccuracy`, 750 ms, `language = 'en'`. Audio is not recorded, so each variant needs its own reading. If time is short, run block 2 first.

**Logged per reading:** prompt id and text, block and settings, every result (`text`, `isFinal`, ms since the prompt appeared), error codes, redo or skip. Printed as one JSON line each and collected from the device log. **No audio, no camera.** Transcripts may contain other words spoken in the room, so logs stay local and uncommitted unless the user agrees.

**Scoring** (a Node script, offline, rerunnable as the matcher changes):
- Raw: transcript equals the name.
- Matched, per name slot, against the candidates a real turn would have: correct and accepted; **wrong and accepted** (silent error); asked, with the truth among the top 3; missed.
- Phrase: every slot and number right.
- Delay: last change of the partial text to the final result, and first partial to final. The true end of speech is not known without audio.
- The same again against the whole dex, to show what the closed sets buy.
- If aliases or thresholds are fitted, fit on block 1 and score on block 2.
- **How bad each failure is.** List every silent error by what it changes: actor, move, target or number. For the phrases, which come from real turns, run the engine on the true and the misheard turn and report whether the top advice changes. Also note failures that would block entry (no result, repeated redo, a lost session).
- A later check in a real or replayed game is still needed: a reading test does not show time pressure or how easily an error is noticed.

**Proposed pass bars** (block 2, per name slot):

| Result | Correct first choice | Truth in top 3 | Silent errors | Delay to final, 90th pct | Whole phrase right |
|---|---|---|---|---|---|
| Good enough (echo and correct) | ≥ 95% | ≥ 99% | ≤ 1% | ≤ 2 s | ≥ 85% |
| Good enough with confirmation | ≥ 80% | ≥ 95% | ≤ 3% | ≤ 3 s | ≥ 65% |
| Not good enough | anything below | | | | |

Why the bar is high: with about 10 name slots in a median turn [A], 98% per slot gives 82% of turns fully right, 95% gives 60% and 90% gives 35%. The sample (about 140 slots per noise condition) measures a rate near 95% only to within about ±4 points, and covers one speaker.

## Decisions from the user (2027-01-01)

1. **Hands.** One hand, left or right, can be free between inputs; the other keeps holding the controller. So pinch and tap are usable between phrases, with either hand. Voice should still be able to do everything (recommendation, not asked).
2. **Test Lens.** Build it and push it to the glasses. At the push itself, confirm that the glasses are on.
3. **Logs.** Transcripts yes, full audio no.
4. **Pass bars.** The proposed bars are fine for now. Practice must also show how bad the failures are.
5. **Speech service.** Prefer on-device or built-in wherever possible. An outside service is acceptable if necessary.
6. **Typed input.** Try the phone keyboard first; no Snap Cloud relay yet.
7. **Publishing.** Nothing is published until the whole flow works end to end, including vision. Only test features and probes may be things that could not be published; build nothing else of that kind.

## Reproducing the counts

Inputs: `packages/vgc-core/data/usage-regmc.json` (Smogon 2026-11, Reg M-C, cutoff 1500), and the logs in `fixtures/replays` and `fixtures/replays-fresh` read with `tools/replay/parse.ts`. The counting scripts were temporary and are not committed. The sound key lower-cases and strips punctuation; maps ph→f, ck→k, c→s or k, z→s, v→f, d→t, b→p, g→k or j; keeps ch, sh and th as single sounds; drops w, and drops vowels, y and h after marking a leading vowel; and merges doubled letters. Similarity is 1 − optimal-string-alignment distance / longer length.
