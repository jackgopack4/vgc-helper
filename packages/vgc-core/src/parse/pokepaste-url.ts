export interface PokepasteData {
  author: string;
  title: string;
  notes: string;
  paste: string;
}

const ID = /^[0-9a-f]{16}$/i;

/** Extract the paste id from a pokepast.es URL, a bare id, or a /json URL. */
export function pokepasteId(input: string): string | undefined {
  const s = (input ?? '').trim();
  if (ID.test(s)) return s.toLowerCase();
  const m = /^(?:https?:\/\/)?(?:www\.)?pokepast\.es\/([0-9a-f]{16})(?:\/(?:json|raw))?\/?(?:[?#].*)?$/i.exec(s);
  return m ? m[1].toLowerCase() : undefined;
}

/** Pure URL builder. The caller (CLI or lens) does the fetch. */
export function pokepasteJsonUrl(input: string): string | undefined {
  const id = pokepasteId(input);
  return id ? `https://pokepast.es/${id}/json` : undefined;
}

export type PokepasteJsonResult = {ok: true; data: PokepasteData} | {ok: false; error: string};

/** Parse the `{author,title,notes,paste}` JSON body (text or already-parsed). */
export function parsePokepasteJson(body: string | unknown): PokepasteJsonResult {
  let j: unknown = body;
  if (typeof body === 'string') {
    try { j = JSON.parse(body); } catch { return {ok: false, error: 'response is not valid JSON'}; }
  }
  if (typeof j !== 'object' || j === null) return {ok: false, error: 'JSON body is not an object'};
  const o = j as Record<string, unknown>;
  if (typeof o.paste !== 'string' || !o.paste.trim()) return {ok: false, error: 'JSON has no paste text'};
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  return {ok: true, data: {author: str(o.author), title: str(o.title), notes: str(o.notes), paste: o.paste}};
}
