import type {PreviewConfig} from './config';
import {controlCredit, speedEdge, synergyParts} from './terms';
import type {PreviewMatrix, PreviewOption, TermName} from './types';

const MAX_LEN = 160;
interface Clause {text: string; opps: number[]}
const pct = (x: number) => String(Math.min(100, Math.round(x)));
/** 'Garchomp-Mega' -> 'Garchomp', 'Charizard-Mega-Y' -> 'Charizard-Y'. */
const plain = (name: string) => name.replace(/-Mega(?:-([XYZ]))?$/, (_, x?: string) => (x ? `-${x}` : ''));

function coverageClause(o: PreviewOption, m: PreviewMatrix): Clause | undefined {
  let best: {i: number; j: number; v: number} | undefined;
  for (const i of o.lead2) for (let j = 0; j < m.n.opp; j++) {
    const v = m.oppWeight[j] * m.dealt[i][j].pressure;
    if (v > 0 && (!best || v > best.v)) best = {i, j, v};
  }
  if (!best) return undefined;
  const c = m.dealt[best.i][best.j];
  const who = `${m.names.me[best.i]}'s ${c.best ?? 'attack'}`;
  const opp = m.names.opp[best.j];
  return {text: c.koProb >= 0.5 ? `${who} KOs ${opp} ${pct(c.koProb * 100)}%` : `${who} hits ${opp} for ${pct(c.meanPct)}%`, opps: [best.j]};
}

function speedClause(o: PreviewOption, m: PreviewMatrix, cfg: PreviewConfig): Clause {
  const tw = controlCredit(m, o.bring4, o.lead2, cfg, 'tailwind');
  const tr = controlCredit(m, o.bring4, o.lead2, cfg, 'trickRoom');
  if (tw.setter !== undefined && tw.credit > 0 && tw.credit >= tr.credit) {
    const s = tw.setter;
    const n = o.bring4.filter(i => i !== s && m.oppWeight.reduce((a, w, j) => a + w * m.speed[i][j].firstTW, 0) > 0.5).length;
    return {text: `Tailwind from ${m.names.me[s]} lets ${n} of ${o.bring4.length - 1} outspeed their threats`, opps: []};
  }
  if (tr.setter !== undefined && tr.credit > 0) return {text: `Trick Room from ${m.names.me[tr.setter]}`, opps: []};
  return {text: `outspeeds ${pct(speedEdge(m, o.lead2) * 100)}% of their threats`, opps: []};
}

function synergyClause(o: PreviewOption, m: PreviewMatrix, cfg: PreviewConfig): Clause | undefined {
  const p = synergyParts(m, o.lead2, cfg);
  const n = m.names.me;
  const parts: {v: number; text: string}[] = [];
  if (p.fakeOutBy && p.fakeOut > 0) parts.push({v: p.fakeOut, text: `Fake Out + ${n[p.fakeOutBy[1]]}`});
  if (p.redirectBy && p.redirect > 0) parts.push({v: p.redirect, text: `${n[p.redirectBy[0]]} redirects for ${n[p.redirectBy[1]]}`});
  if (p.spreadBy && p.spread > 0) parts.push({v: p.spread, text: `${n[p.spreadBy.mon]}'s ${p.spreadBy.move} is safe with ${n[p.spreadBy.partner]}`});
  if (!parts.length) return undefined;
  parts.sort((a, b) => b.v - a.v || (a.text < b.text ? -1 : 1));
  return {text: parts[0].text, opps: []};
}

function riskClause(o: PreviewOption, m: PreviewMatrix): Clause | undefined {
  let best: {i: number; j: number; v: number} | undefined;
  for (const i of o.bring4) for (let j = 0; j < m.n.opp; j++) {
    const v = m.oppWeight[j] * m.taken[i][j].pressure;
    if (!best || v > best.v) best = {i, j, v};
  }
  if (!best) return undefined;
  return {text: `risk: ${m.names.opp[best.j]} hits ${m.names.me[best.i]} for ${pct(m.taken[best.i][best.j].meanPct)}%`, opps: [best.j]};
}

/**
 * One line (at most 160 chars) from the largest positive score terms, plus a risk clause when exposure
 * is large. Built from the stored matrix only. Pure.
 */
export function explain(o: PreviewOption, m: PreviewMatrix, cfg: PreviewConfig): string {
  const holders = o.bring4.filter(i => m.roles[i].megaHolder);
  const megaNote = o.mega !== undefined && holders.length >= 2
    ? ` (Mega ${plain(m.names.me[o.mega])}, ${holders.filter(i => i !== o.mega).map(i => plain(m.names.me[i])).join(' and ')} stays base)` : '';
  const head = `Lead ${m.names.me[o.lead2[0]]} + ${m.names.me[o.lead2[1]]}${megaNote}: `;
  const positive = (['coverage', 'speed', 'synergy'] as TermName[])
    .filter(k => o.contributions[k] >= cfg.reasonMin)
    .sort((a, b) => o.contributions[b] - o.contributions[a] || (a < b ? -1 : 1))
    .slice(0, 2);
  const clauses: Clause[] = [];
  for (const k of positive) {
    const c = k === 'coverage' ? coverageClause(o, m) : k === 'speed' ? speedClause(o, m, cfg) : synergyClause(o, m, cfg);
    if (c) clauses.push(c);
  }
  if (o.contributions.exposure <= -cfg.riskMin) {
    const r = riskClause(o, m);
    if (r) clauses.push(r);
  }
  if (!clauses.length) return `${head}best overall score`;
  const build = (cs: Clause[]) => {
    const low = cs.some(c => c.opps.some(j => m.oppShrink[j] > 0));
    return head + cs.map(c => c.text).join('; ') + (low ? ' (low confidence)' : '');
  };
  let kept = clauses;
  while (kept.length > 1 && build(kept).length > MAX_LEN) kept = kept.slice(0, -1);
  let line = build(kept);
  if (line.length > MAX_LEN) {
    const cut = line.slice(0, MAX_LEN + 1);
    const sp = cut.lastIndexOf(' ');
    line = (sp > head.length ? cut.slice(0, sp) : line.slice(0, MAX_LEN)).replace(/[;:,\s]+$/, '');
  }
  return line;
}
