/** Several events in one line, split on `;`. A pasted team keeps its line: a paste has no separators. */
export function splitLine(text: string): string[] {
  if (/^\s*(team|oppsheet)\b/i.test(text)) return [text];
  const parts = text.split(';').map(p => p.trim()).filter(Boolean);
  return parts.length ? parts : [text];
}
