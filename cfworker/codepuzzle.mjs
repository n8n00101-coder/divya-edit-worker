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

// GREEN GATE assembler — NO FALSE GREEN (Ajju 2026-12-22 22:44 + 22:49):
// Plan prakaram anni correct unte maatrame green. Compulsory workflow.
// 1. No cached green: kottha block add chesinappudu mundhu blocks anni
//    malli check (regression). Mundhu green ippudu red aithe ventane stop.
// 2. Evidence lekunda green ledhu: check {ok:true, evidence} ivvali,
//    leda part.evidence undali. Bare true = fake green risk = red.
// 3. Workflow order plan tho match avvakapothe red, checks start kaavu.
// 4. Final full recheck: anni blocks + connections + workflow
//    end-to-end (open -> main action -> result) green ayyaka maatrame ready.
async function runPartCheck(part) {
  try {
    if (part.block && validateBlock(part.block).length) return { ok: false, evidence: null };
    if (typeof part.check !== 'function') return { ok: false, evidence: null };
    const r = await part.check();
    const ok = r === true || !!(r && r.ok);
    const evidence = (r && typeof r === 'object' && r.evidence) || part.evidence || null;
    const hasEvidence = evidence != null && String(evidence).trim().length > 0;
    return { ok: ok && hasEvidence, evidence: hasEvidence ? String(evidence) : null };
  } catch { return { ok: false, evidence: null }; }
}
export async function assembleGreen(parts, opts = {}) {
  const list = parts || [];
  if (!list.length) return { ok: false, ready: false, red: null, steps: [] };
  // Compulsory workflow: plan order tappithe red.
  if (Array.isArray(opts.plan) && opts.plan.length) {
    const names = list.map(p => p.name || 'part');
    if (names.length !== opts.plan.length || names.some((n, i) => n !== opts.plan[i]))
      return { ok: false, ready: false, red: 'Workflow part', steps: [{ name: 'Workflow part', ok: false, evidence: null }] };
  }
  const steps = [];
  // SEALED-BOX ISOLATION (Ajju 2026-12-22 23:25): green box sealed.
  // Kottha box paatha box ni marchaledhu; marchithe adhi design bug, red.
  const seals = [];
  for (let i = 0; i < list.length; i++) {
    // Regression: 0..i anni malli check, cached green nammakudadhu.
    for (let j = 0; j <= i; j++) {
      if (seals[j] && !verifySeal(list[j].block || { name: list[j].name }, seals[j]))
        return { ok: false, ready: false, red: list[j].name || 'part', designBug: true, steps: steps.slice(0, i + 1) };
      const r = await runPartCheck(list[j]);
      steps[j] = { name: list[j].name || 'part', ok: r.ok, evidence: r.evidence };
      if (!r.ok) return { ok: false, ready: false, red: steps[j].name, steps: steps.slice(0, i + 1) };
      if (!seals[j]) { seals[j] = sealOf(list[j].block || { name: list[j].name }); steps[j].seal = seals[j].hash; }
    }
  }
  // Final full recheck + workflow end-to-end.
  for (let j = 0; j < list.length; j++) {
    if (seals[j] && !verifySeal(list[j].block || { name: list[j].name }, seals[j]))
      return { ok: false, ready: false, red: list[j].name || 'part', designBug: true, steps };
    const r = await runPartCheck(list[j]);
    steps[j] = { name: list[j].name || 'part', ok: r.ok, evidence: r.evidence, seal: seals[j]?.hash };
    if (!r.ok) return { ok: false, ready: false, red: steps[j].name, steps };
  }
  if (typeof opts.workflowCheck === 'function') {
    let wf = { ok: false, evidence: null };
    try { const r = await opts.workflowCheck(); wf = { ok: !!(r && r.ok && r.evidence), evidence: r?.evidence ? String(r.evidence) : null }; } catch {}
    steps.push({ name: opts.workflowName || 'Workflow part', ok: wf.ok, evidence: wf.evidence });
    if (!wf.ok) return { ok: false, ready: false, red: opts.workflowName || 'Workflow part', steps };
  }
  return { ok: true, ready: true, red: null, steps };
}
export function greenListText(steps) {
  return (steps || []).map(g => (g.ok ? '🟢 ' : '🔴 ') + g.name).join('\n');
}

// SEALED-BOX ISOLATION (Ajju 2026-12-22 23:25):
// 5 boxes green ayyaka 6th box connect chesinappudu past 1-5 boxes ki
// red asalu raakudadhu. Green chupisthe malli red avvakudadhu.
// Universal fix: green box sealed/locked (version+hash), separate
// space per box, kottha box adjust avvali (adapter kottha side
// maatrame), paatha box marchalsi vasthe red stop. Regression recheck
// still untundhi, kaani design valla red raakudadhu — vasthe design bug.
export function hashBlock(b) {
  const s = JSON.stringify(b ?? null);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return 'cp' + h.toString(16);
}
export function sealOf(block) {
  return { version: block?.version ?? 1, hash: hashBlock(block) };
}
export function sealBlock(block) {
  const copy = JSON.parse(JSON.stringify(block ?? {}));
  copy.seal = sealOf(copy);
  const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
  return freeze(copy);
}
export function verifySeal(block, seal) {
  if (!seal || !seal.hash) return false;
  const bare = { ...(block || {}) }; delete bare.seal;
  return hashBlock(bare) === seal.hash && (bare.version ?? 1) === seal.version;
}
// Separate space per box: own box maatrame write cheyyali, vere box
// space touch chesthe wall, paatha box data safe.
export function createBoxSpace() {
  const spaces = new Map();
  const own = (box) => { if (!spaces.has(box)) spaces.set(box, new Map()); return spaces.get(box); };
  return {
    write(box, key, value) { own(box).set(String(key), value); return { ok: true }; },
    read(box, key) { return own(box).get(String(key)); },
    writeAs(actor, target, key, value) {
      if (actor !== target) return { ok: false, wall: WALL };
      return this.write(target, key, value);
    },
    snapshot(box) { return Object.fromEntries(own(box)); },
  };
}
// Kottha box add: adapter kottha box side maatrame. Paatha sealed
// boxes marchali/touch cheyyali ante red stop, sealed alage untayi.
export async function addSealedBox(sealedParts, newPart, space) {
  const sealed = sealedParts || [];
  const before = sealed.map(p => verifySeal(p.block, p.seal));
  if (before.some(ok => !ok)) return { ok: false, red: 'Sealed part', designBug: true };
  if (!newPart || (Array.isArray(newPart.modifies) && newPart.modifies.length) || newPart.touchesSealed)
    return { ok: false, red: newPart?.name || 'New part', reason: 'paatha box marchakudadhu' };
  let input = newPart.input;
  try {
    if (typeof newPart.adapter === 'function') input = await newPart.adapter(cleanInput(input));
    if (space && typeof newPart.run === 'function') {
      const r = await runBlock(() => newPart.run(input, {
        write: (k, v) => space.writeAs(newPart.name, newPart.name, k, v),
        writeOther: (t, k, v) => space.writeAs(newPart.name, t, k, v),
      }), input);
      if (!r.ok) return { ok: false, red: newPart.name, wall: r.wall };
    }
  } catch { return { ok: false, red: newPart.name, wall: WALL }; }
  const after = sealed.map(p => verifySeal(p.block, p.seal));
  if (after.some(ok => !ok)) return { ok: false, red: 'Sealed part', designBug: true };
  const check = await runPartCheck(newPart);
  if (!check.ok) return { ok: false, red: newPart.name };
  return { ok: true, green: newPart.name, seal: sealOf(newPart.block || { name: newPart.name }), sealedUnchanged: true };
}

// CONTROL WIRE (Ajju 2026-12-22 23:41):
// Boxes lo main engine pipeline/workflow parts untayi. Anni boxes ki
// okela unde UI dress option — anni boxes ki connect ga okka wire.
// Aa wire dwara: (1) boxes situation (green/red/working/wall)
// telusukovachu, (2) dress settings (colour/font/size) anni boxes ki
// okkasari leda individual box ki marchukovachu.
// Wire dress/settings maatrame — engine code touch kaadhu, seal
// break avvakudadhu. Dress wire side store, sealed block lopala
// kaadhu. Tappu setting vasthe wall, box padakudadhu, paatha dress
// alage untundhi.
export const WIRE_DRESS_FIELDS = ['colour', 'font', 'size'];
const WIRE_FONTS = ['Anton', 'Oswald', 'Inter', 'Roboto', 'system'];
const WIRE_STATUSES = ['green', 'red', 'working', 'wall'];
export function validateDress(setting) {
  if (!setting || typeof setting !== 'object' || Array.isArray(setting)) return { ok: false, wall: WALL };
  const clean = {};
  for (const [k, v] of Object.entries(setting)) {
    if (!WIRE_DRESS_FIELDS.includes(k)) return { ok: false, wall: WALL }; // engine field wire dwara marchakudadhu
    if (k === 'colour') {
      if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) return { ok: false, wall: WALL };
      clean.colour = v.toLowerCase();
    } else if (k === 'font') {
      if (!WIRE_FONTS.includes(v)) return { ok: false, wall: WALL };
      clean.font = v;
    } else if (k === 'size') {
      if (!Number.isFinite(v) || v < 10 || v > 32) return { ok: false, wall: WALL };
      clean.size = Math.round(v);
    }
  }
  if (!Object.keys(clean).length) return { ok: false, wall: WALL };
  return { ok: true, clean };
}
export function createControlWire(boxes) {
  const list = (boxes || []).map(b => ({ name: b.name, block: b.block || null, seal: b.seal || b.block?.seal || null, check: b.check }));
  const names = new Set(list.map(b => b.name));
  let globalDress = { colour: '#111111', font: 'system', size: 16 };
  const boxDress = new Map(); // individual override, wire side maatrame
  const status = new Map(list.map(b => [b.name, 'working']));
  const sealsOk = () => list.every(b => !b.seal || verifySeal(b.block, b.seal));
  const dressOf = (name) => ({ ...globalDress, ...(boxDress.get(name) || {}) });
  return {
    // Anni boxes ki okkasari dress change wire dwara.
    setAll(setting) {
      const v = validateDress(setting);
      if (!v.ok) return { ok: false, wall: v.wall };
      const before = { ...globalDress };
      globalDress = { ...globalDress, ...v.clean };
      if (!sealsOk()) { globalDress = before; return { ok: false, wall: WALL, designBug: true }; }
      return { ok: true, dress: Object.fromEntries(list.map(b => [b.name, dressOf(b.name)])) };
    },
    // Individual box ki maatrame dress change, vere boxes maaravu.
    setBox(name, setting) {
      if (!names.has(name)) return { ok: false, wall: WALL };
      const v = validateDress(setting);
      if (!v.ok) return { ok: false, wall: v.wall };
      const before = boxDress.get(name);
      boxDress.set(name, { ...(before || {}), ...v.clean });
      if (!sealsOk()) { if (before) boxDress.set(name, before); else boxDress.delete(name); return { ok: false, wall: WALL, designBug: true }; }
      return { ok: true, dress: dressOf(name) };
    },
    dress(name) { return names.has(name) ? dressOf(name) : null; },
    setStatus(name, s) {
      if (!names.has(name) || !WIRE_STATUSES.includes(s)) return { ok: false, wall: WALL };
      status.set(name, s);
      return { ok: true, status: s };
    },
    // Boxes situation wire dwara check chesi update: check pass green,
    // fail red. Evidence lekunda green ledhu.
    async refreshStatus() {
      for (const b of list) {
        if (typeof b.check !== 'function') continue;
        const r = await runPartCheck(b);
        status.set(b.name, r.ok ? 'green' : 'red');
      }
      return this.situation();
    },
    situation() {
      const icon = { green: '🟢', red: '🔴', working: '🟡', wall: '⛔' };
      const word = { green: 'ready', red: 'aagindhi', working: 'pani jaruguthundhi', wall: 'wall vachindhi' };
      return list.map(b => ({ name: b.name, status: status.get(b.name), dress: dressOf(b.name) }))
        .map(b => `${icon[b.status]} ${b.name} — ${word[b.status]}`).join('\n');
    },
    sealsOk,
  };
}
