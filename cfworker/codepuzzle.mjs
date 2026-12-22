// Code Puzzle universal edge — error-free-by-construction rules (Ajju 2026-12-22)
// Block lopala error bayataki leak avvakudadhu. Prathi block okke plug shape.
export const PLUG = 'codepuzzle-edge-v1';
export const WALL = 'Konchem aagu, ee pani ippudu complete avvaledu. Malli try chesthunna.';

// Bad input ni block lopala ki vellakunda aapadam: empty/wrong/huge anni safe.
export function cleanInput(v, max = 4000) {
  if (v == null) return '';
  if (typeof v !== 'string') { try { v = String(v); } catch { return ''; } }
  return v.slice(0, max);
}

// Contract check: block registry entry correct shape lo undha.
export function validateBlock(b) {
  const bad = [];
  if (!b || typeof b !== 'object') return ['block ledhu'];
  if (!b.name || typeof b.name !== 'string') bad.push('name ledhu');
  if (!Array.isArray(b.in) || !b.in.length) bad.push('input edge ledhu');
  if (!Array.isArray(b.out) || !b.out.length) bad.push('output edge ledhu');
  if (b.status === 'ready' && !b.test) bad.push('ready block ki test ledhu');
  if (!b.edge || b.edge.plug !== PLUG) bad.push('plug match kaaledhu');
  if (!b.edge || !b.edge.error) bad.push('error wall ledhu');
  if (!Number.isInteger(b.version) || b.version < 1) bad.push('version ledhu');
  return bad;
}

// Error boundary: block fail ayina app motham padakudadhu.
// Bayataki vachedhi okkate: {ok, result} leda {ok:false, wall} simple Telugu.
export async function runBlock(fn, input) {
  try {
    const result = await fn(cleanInput(input));
    if (result == null || result === '') return { ok: false, wall: WALL };
    return { ok: true, result };
  } catch {
    return { ok: false, wall: WALL }; // lopala error leak ledhu, stack ledhu
  }
}

// Self-check on start: anni ready blocks contract pass avvali, lekapothe ready claim ledhu.
export function selfCheck(registry) {
  const ready = (registry?.blocks || []).filter(b => b.status === 'ready');
  const fails = ready.flatMap(b => validateBlock(b).map(e => `${b.name}: ${e}`));
  return { ok: fails.length === 0, readyCount: ready.length, fails };
}

// GREEN GATE assembler (Ajju 2026-12-22 22:44): parts okkokkati connect
// chesthu velleppude check. Green aithe next, red aithe akkade stop —
// ready claim ledhu, exact red part simple ga. Anni green ayyaka maatrame ready.
export async function assembleGreen(parts) {
  const steps = [];
  for (const part of parts || []) {
    let ok = false;
    try {
      const plugOk = !part.block || validateBlock(part.block).length === 0;
      const testOk = plugOk && (typeof part.check !== 'function' || !!(await part.check()));
      ok = plugOk && testOk;
    } catch { ok = false; }
    steps.push({ name: part.name || 'part', ok });
    if (!ok) return { ok: false, ready: false, red: part.name || 'part', steps };
  }
  return { ok: steps.length > 0, ready: steps.length > 0, red: null, steps };
}
export function greenListText(steps) {
  return (steps || []).map(g => (g.ok ? '🟢 ' : '🔴 ') + g.name).join('\n');
}
