/** The text of `help` and `help <topic>`. Pure, so voice and the CLI can share it. */
export const HELP_TOPICS: Readonly<Record<string, readonly string[]>> = {
  setup: [
    'team <paste>, then /end        your six (stat points on the EVs lines)',
    'opp A, B, C, D, E, F           the opponent\'s six',
    'oppsheet <paste>, then /end    the opponent\'s open team sheet',
    'preview                        which four to bring',
    'brought A, B, C, D             the four you brought',
    'lead A, B                      your two leads',
    'opp lead A, B                  the opponent\'s two leads',
  ],
  turn: [
    'A used Move on B               also: "failed", "mega", "on all", "on ally"',
    'A hp 45                        a percentage; "my A hp 80/135" for exact HP of yours',
    'A hp 45 crit                   also: "from sandstorm"',
    'A fainted                      switch B in for A                 A mega (x|y)',
    'A revived 50                   a fainted one is back on the bench (Revival Blessing)',
    'end turn                       advise                            state',
    'Several events in one line: separate them with ";". "my" or "opp" before a name picks the side.',
  ],
  status: [
    'A burned | paralyzed | poisoned | badly poisoned | asleep | frozen | cured',
    'A atk -1        A +2 spe        (atk, def, spa, spd, spe)',
    'A item Sitrus Berry [used]      A ability Rough Skin',
    'A taunted | encored Move | disabled Move | confused | seeded | yawned | substitute | perish 3   (add "off" to end one)',
  ],
  battle: [
    'undo    undo 3                 take back the last entry or entries (one line is one entry)',
    'log                            the entries with their numbers and turns',
    'fix 4 <new line>    drop 4     change or remove an entry; the later ones are read again',
    'team <name>    team save <name>   load or save your team',
    'Start the CLI with --battle <name> to keep the battle. --from <name> copies one, --list shows them.',
  ],
  advice: [
    'advise                         the top three, and what the opponent is most likely to do',
    'why     why 2                  what that choice does against their plays',
    'what if A Move Target, B Move  your own play: its value, rank and difference from the best',
    '        also: "B switch to C", and "mega" after the move',
  ],
  review: [
    'flag <comment>                 keep a comment with the turn, the board and the top three',
    'note <comment>                 keep a comment alone',
    'flag turn 2 <comment>          about a turn already played (also "note turn 2 ...")',
    'report                         Markdown: each turn, what was played and its rank, then flags and notes',
  ],
  replay: [
    'Start with --battle <name> --replay <id or file> --side p1|p2.',
    'advise, why, what if           as in any battle',
    'next                           what you really did and its rank, their real play, then the new turn',
    'goto 4                         move forward to turn 4; "undo" goes back one turn',
    'Typed lines make a what-if: "next" is refused until they are undone. Copy it first with --from.',
  ],
  set: [
    'set turn 4                     set tailwind opp 2              set trick room 3      (turns left; off ends it)',
    'set weather sun 4              set terrain electric 3          set reflect me 2',
    'set my A hp 60 (or 80/135)     set A atk +2                    set A burned | cured',
    'set A item none | <item>       set A fresh (just in)           set A settled (has been out a turn)',
    'set field A, B vs C, D         yours first; no entry effects happen',
    'An edit tells the engine nothing about the opponent\'s sets. What you saw them do or hold, say with the normal commands.',
  ],
  field: [
    'weather sun|rain|sand|snow|none          terrain electric|grassy|misty|psychic|none',
    'trickroom on|off    gravity on|off    magic room on|off    wonder room on|off',
    'tailwind me|opp [off]    reflect me|opp [off]    light screen me|opp [off]    aurora veil me|opp [off]',
    'stealth rock me|opp [off]    sticky web me|opp [off]    spikes me|opp [1-3|off]    toxic spikes me|opp [1-2|off]',
    'The side of a hazard is the side whose Pokémon it hurts.',
  ],
};

const OVERVIEW: readonly string[] = ['Topics: help setup, help turn, help status, help field, help advice, help replay, help review, help set, help battle', ...HELP_TOPICS.turn];

export function helpText(topic?: string): string[] {
  if (!topic) return [...OVERVIEW];
  const t = HELP_TOPICS[topic.toLowerCase()];
  return t ? [...t] : [`no help topic "${topic}". Topics: ${Object.keys(HELP_TOPICS).join(', ')}`];
}
