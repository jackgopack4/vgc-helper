/** Reads the `[VRT]` lines of the reading test. Format: .claude/handoffs/reading-test-lens.md. */

export interface SessionRecord {type: 'session'; sid: number; at: number; editor?: boolean; simulated?: boolean; list?: number; ownPrompts?: number}
export interface ResultEvent {ms: number; isFinal: boolean; text: string}
export interface ReadingRecord {
  type: 'reading'; sid: number; at: number; block: number; run: number; index: number; attempt: number; id: string; setting: string;
  end: 'auto' | 'next' | 'skip' | 'redo' | 'menu' | 'lost';
  kind?: string; text?: string; lostSid?: number; /** The list given as `textBefore`. */ hint?: string; results: ResultEvent[]; errors: {ms: number; code: string}[];
}

export interface Log {
  /** One for each prompt: its first attempt. */
  readings: ReadingRecord[];
  redos: ReadingRecord[];
  unparsed: number;
  duplicates: number;
  droppedSimulated: number;
  /** `LIST_VERSION` values of the sessions that are kept. */
  lists: number[];
}

export function readLog(text: string): Log {
  const sessions = new Map<number, SessionRecord>();
  const all = new Map<string, ReadingRecord>();
  let unparsed = 0, duplicates = 0;
  for (const line of text.split('\n')) {
    const i = line.indexOf('[VRT] ');
    if (i < 0) continue;
    let r: SessionRecord | ReadingRecord;
    try {
      r = JSON.parse(line.slice(i + 6).trim());
    } catch {
      unparsed++;
      continue;
    }
    if (r.type === 'session') sessions.set(r.sid, r);
    else if (r.type === 'reading') {
      // "Send log" prints every stored line again.
      const key = [r.sid, r.block, r.run, r.index, r.attempt].join('/');
      if (all.has(key)) duplicates++;
      else all.set(key, r);
    }
  }
  // Made-up results and the Mac's Preview are not speech on the glasses.
  const fake = (sid: number | undefined) => {
    const s = sid === undefined ? undefined : sessions.get(sid);
    return !!s && (!!s.simulated || !!s.editor);
  };
  const every = [...all.values()];
  const real = every.filter(r => !fake(r.sid) && !fake(r.lostSid)).sort((a, b) => a.at - b.at);
  const first = new Map<string, ReadingRecord>();
  for (const r of real) {
    // The wearer only left.
    if (r.end === 'menu' && !r.results.length && !r.errors.length) continue;
    const key = [r.block, r.run, r.index, r.setting, r.id].join('/');
    const old = first.get(key);
    if (!old || r.attempt < old.attempt) first.set(key, r);
  }
  return {
    readings: [...first.values()],
    redos: real.filter(r => r.end === 'redo'),
    unparsed, duplicates, droppedSimulated: every.length - real.length,
    lists: [...new Set([...sessions.values()].filter(s => !fake(s.sid) && s.list !== undefined).map(s => s.list!))],
  };
}
