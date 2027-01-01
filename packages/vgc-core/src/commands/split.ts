/**
 * Several events in one line, split on `;`. A pasted team keeps its line, and so do the commands that take the rest of the line as
 * their text (`fix`, `note`, `flag`).
 */
export function splitLine(text: string): string[] {
  if (/^\s*(team|oppsheet|fix|note|flag|what)\b/i.test(text)) return [text];
  const parts = text.split(';').map(p => p.trim()).filter(Boolean);
  return parts.length ? parts : [text];
}
