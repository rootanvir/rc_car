/* A small DC circuit solver: union-find nets + modified nodal analysis.
   Deliberately simplified (motors are resistors, bucks are ideal sources),
   but it answers the questions that matter: how many volts land on each pin,
   how much current flows, and what is wired in a way that destroys parts. */

import { PARTS } from './parts';

export interface SimPart { id: string; type: string; props: Record<string, any> }
export interface SimWire { id: string; a: string; b: string }

export interface PartSim {
  v: number;
  i: number;
  status: 'ok' | 'warn' | 'bad' | 'off';
  text: string;
}

export interface Issue {
  id: string;
  sev: 'bad' | 'warn' | 'info';
  title: string;
  detail: string;
  nodes?: string[];
}

export interface SimResult {
  parts: Record<string, PartSim>;
  pinV: Record<string, number>;
  edgeV: Record<string, number>;
  edgeI: Record<string, number>;
  issues: Issue[];
  powered: boolean;
  solved: boolean;
}

type El =
  | { k: 'R'; a: string; b: string; r: number; part: string; role: string }
  | { k: 'V'; a: string; b: string; v: number; part: string; role: string };

const OPEN = 1e9;

/* ------------------------------------------------------------------ nets */
function buildNets(parts: SimPart[], wires: SimWire[]) {
  const key = (n: string, p: string) => n + '|' + p;
  const parent = new Map<string, string>();
  let uid = 0;

  for (const p of parts) {
    const def = PARTS[p.type];
    if (!def) continue;
    for (const pin of def.pins) parent.set(key(p.id, pin.id), key(p.id, pin.id));
  }

  const find = (k: string): string => {
    let r = k;
    while (parent.get(r) !== r) r = parent.get(r)!;
    while (parent.get(k) !== r) { const n = parent.get(k)!; parent.set(k, r); k = n; }
    return r;
  };
  const union = (a: string, b: string) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  for (const w of wires) union(w.a, w.b);
  for (const p of parts) {
    const def = PARTS[p.type];
    if (def?.shorts) {
      const all = def.pins.map((pin) => key(p.id, pin.id));
      all.forEach((k) => union(all[0], k));
    }
  }

  const pinsByNet = new Map<string, string[]>();
  for (const k of parent.keys()) {
    const n = find(k);
    if (!pinsByNet.has(n)) pinsByNet.set(n, []);
    pinsByNet.get(n)!.push(k);
  }

  /* ground = the net where most ground pins meet (a GND rail wins), else battery negative */
  let ground = '';
  let best = 0;
  for (const [netId, pins] of pinsByNet) {
    let score = 0;
    for (const k of pins) {
      const [pid, pinId] = k.split('|');
      const p = parts.find((x) => x.id === pid);
      if (!p) continue;
      if (p.type === 'rail') {
        if ((p.props?.label || 'GND') === 'GND') score += 3;
        continue;
      }
      const kind = PARTS[p.type]?.pins.find((x) => x.id === pinId)?.kind;
      if (kind === 'gnd' || kind === 'neg') score += 2;
    }
    if (score > best) { best = score; ground = netId; }
  }
  if (!ground) {
    const bat = parts.find((p) => p.type === 'battery' && parent.has(key(p.id, 'neg')));
    if (bat) ground = find(key(bat.id, 'neg'));
  }
  if (!ground) {
    const g = parts.find((p) => ['buck', 'esp32', 'l298n', 'cam'].includes(p.type));
    if (g) {
      const gp = g.type === 'buck' ? 'outn' : 'gnd';
      if (parent.has(key(g.id, gp))) ground = find(key(g.id, gp));
    }
  }
  if (!ground) ground = '__gnd';
  void uid;

  return { netOf: (id: string, pin: string) => find(key(id, pin)), ground, pinsByNet };
}

/* ---------------------------------------------------------------- matrix */
function gauss(A: number[][], z: number[]): number[] | null {
  const n = z.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-11) return null;
    if (p !== c) { const t = A[p]; A[p] = A[c]; A[c] = t; const tz = z[p]; z[p] = z[c]; z[c] = tz; }
    const piv = A[c][c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / piv;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      z[r] -= f * z[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = z[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

function solveNets(els: El[], ground: string): { V: Map<string, number>; ok: boolean } {
  const set = new Set<string>();
  for (const e of els) { set.add(e.a); set.add(e.b); }
  set.delete(ground);
  const list = [...set];
  const idx = new Map(list.map((k, i) => [k, i]));
  const vs = els.filter((e) => e.k === 'V') as Extract<El, { k: 'V' }>[];
  const N = list.length + vs.length;
  const V = new Map<string, number>();
  V.set(ground, 0);
  if (!N) return { V, ok: true };

  const A = Array.from({ length: N }, () => new Array(N).fill(0));
  const z = new Array(N).fill(0);
  const gi = (n: string) => (n === ground ? -1 : (idx.get(n) ?? -1));

  for (const e of els) {
    if (e.k !== 'R' || e.r < 1e-7) continue;
    const g = 1 / e.r;
    const i = gi(e.a), j = gi(e.b);
    if (i >= 0) A[i][i] += g;
    if (j >= 0) A[j][j] += g;
    if (i >= 0 && j >= 0) { A[i][j] -= g; A[j][i] -= g; }
  }
  vs.forEach((e, k) => {
    const row = list.length + k;
    const i = gi(e.a), j = gi(e.b);
    if (i >= 0) { A[i][row] += 1; A[row][i] += 1; }
    if (j >= 0) { A[j][row] -= 1; A[row][j] -= 1; }
    z[row] = e.v;
  });
  for (let i = 0; i < list.length; i++) A[i][i] += 1e-9;

  const x = gauss(A, z);
  if (!x) return { V, ok: false };
  list.forEach((k, i) => V.set(k, x[i]));
  return { V, ok: true };
}

/* ---------------------------------------------------------------- models */
function buildElements(
  parts: SimPart[],
  net: (id: string, pin: string) => string,
  V: Map<string, number>,
  on: boolean,
  prevPout: Record<string, number> = {},
  ground = '',
): { els: El[]; notes: Record<string, any> } {
  const els: El[] = [];
  const notes: Record<string, any> = {};
  let n = 0;

  const pv = (id: string, pin: string) => V.get(net(id, pin)) ?? 0;
  const R = (a: string, b: string, r: number, part: string, role = 'main') =>
    els.push({ k: 'R', a, b, r, part, role });
  const src = (a: string, b: string, v: number, part: string, r = 0.05) => {
    const mid = `__i${n++}`;
    els.push({ k: 'V', a, b: mid, v, part, role: 'src' });
    els.push({ k: 'R', a: mid, b, r, part, role: 'src' });
    return mid;
  };
  const gndOf = (id: string) => net(id, 'gnd');

  if (!on) return { els, notes };

  for (const p of parts) {
    const pr = p.props || {};
    const g = net(p.id, 'gnd');
    switch (p.type) {
      case 'battery': {
        const cells = Math.max(1, Math.min(4, pr.cells ?? 3));
        const v = 4.2 * cells;
        src(net(p.id, 'pos'), net(p.id, 'neg'), v, p.id, 0.06 * cells);
        notes[p.id] = { vout: v };
        break;
      }
      case 'bms': {
        R(net(p.id, 'bm'), net(p.id, 'pm'), 0.01, p.id);
        R(net(p.id, 'bp'), net(p.id, 'pp'), 0.01, p.id);
        break;
      }
      case 'fuse': {
        const amps = pr.amps ?? 5;
        const blew = (pr._blown ?? false) || false;
        R(net(p.id, 'a'), net(p.id, 'b'), blew ? OPEN : 0.02, p.id);
        notes[p.id] = { amps };
        break;
      }
      case 'switch': {
        R(net(p.id, 'a'), net(p.id, 'b'), pr.closed ? 0.005 : OPEN, p.id);
        break;
      }
      case 'buck': {
        const vout = Math.max(1, Math.min(24, pr.vout ?? 5));
        const vin = pv(p.id, 'inp') - pv(p.id, 'inn');
        /* input resistance that burns the same power the output delivers */
        const pout = prevPout[p.id] ?? 0;
        const rin = vin > 1 ? Math.max(7, (vin * vin) / Math.max(pout / 0.88, 0.35)) : 240;
        R(net(p.id, 'inp'), net(p.id, 'inn'), rin, p.id, 'in');
        R(net(p.id, 'inn'), net(p.id, 'outn'), 0.01, p.id, 'com'); // non-isolated: same ground
        const enabled = vin > 4.2 && vin > vout + 0.4 && net(p.id, 'outn') === ground;
        let mid = '';
        if (enabled) mid = src(net(p.id, 'outp'), net(p.id, 'outn'), vout, p.id, 0.05);
        else R(net(p.id, 'outp'), net(p.id, 'outn'), OPEN, p.id, 'out');
        notes[p.id] = { vin, vout, enabled, mids: mid ? [mid] : [], outR: 0.05 };
        break;
      }
      case 'l298n': {
        const vs = pv(p.id, 'vs') - pv(p.id, 'gnd');
        const ena = pv(p.id, 'ena') - pv(p.id, 'gnd');
        const enb = pv(p.id, 'enb') - pv(p.id, 'gnd');
        const pwm = Math.max(0, Math.min(100, pr.pwm ?? 100)) / 100;
        /* VS draws the same power the motors get, plus quiescent */
        const pout = prevPout[p.id] ?? 0;
        const rVs = Math.max(2, (Math.max(vs, 1) * Math.max(vs, 1)) / Math.max(pout / 0.85, 0.3));
        R(net(p.id, 'vs'), g, rVs, p.id, 'idle');
        R(net(p.id, 'v5'), g, 125, p.id, 'logic');
        const drive = Math.max(0, vs - 1.8) * pwm;
        const grounded = g === ground;
        const onL = grounded && ena > 2 && vs > 3 && drive > 0.1;
        const onR = grounded && enb > 2 && vs > 3 && drive > 0.1;
        const mids: string[] = [];
        if (onL) mids.push(src(net(p.id, 'out1'), g, drive, p.id, 0.15));
        else R(net(p.id, 'out1'), g, OPEN, p.id, 'out');
        R(net(p.id, 'out2'), g, 0.15, p.id, 'out');
        if (onR) mids.push(src(net(p.id, 'out3'), g, drive, p.id, 0.15));
        else R(net(p.id, 'out3'), g, OPEN, p.id, 'out');
        R(net(p.id, 'out4'), g, 0.15, p.id, 'out');
        notes[p.id] = { vout: drive, enabled: onL || onR, ena, enb, vs, mids, outR: 0.15 };
        break;
      }
      case 'esp32': {
        const v5 = pv(p.id, 'p5') - pv(p.id, 'gnd');
        const up = v5 > 4.4 && v5 < 6.0 && g === ground;
        R(net(p.id, 'p5'), g, 33, p.id, 'load');
        if (up) src(net(p.id, 'p3'), g, 3.3, p.id, 20);
        else R(net(p.id, 'p3'), ground, OPEN, p.id, 'out');
        for (const gp of ['g6', 'g0', 'g1', 'g2', 'g3', 'g7', 'a0']) {
          if (gp === 'a0') { R(net(p.id, gp), g, 1e6, p.id, 'adc'); continue; }
          if (up) src(net(p.id, gp), g, 3.3, p.id, 220);
          else R(net(p.id, gp), ground, 1e5, p.id, 'out');
        }
        notes[p.id] = { vout: v5, enabled: up };
        break;
      }
      case 'cam': {
        R(net(p.id, 'p5'), gndOf(p.id), 16, p.id, 'load');
        break;
      }
      case 'motor': {
        R(net(p.id, 'a'), net(p.id, 'b'), 7.5, p.id);
        break;
      }
      case 'cap': {
        const v = pv(p.id, 'p') - pv(p.id, 'n');
        R(net(p.id, 'p'), net(p.id, 'n'), 1e9, p.id, 'leak');
        notes[p.id] = { vout: v };
        break;
      }
      case 'diode': {
        const va = pv(p.id, 'a');
        const vk = pv(p.id, 'k');
        if (va - vk > 0.45) src(net(p.id, 'a'), net(p.id, 'k'), 0.7, p.id, 0.4);
        else R(net(p.id, 'a'), net(p.id, 'k'), OPEN, p.id);
        break;
      }
      default:
        break;
    }
  }
  return { els, notes };
}

/* ------------------------------------------------------------ diagnostics */
export function simulate(parts: SimPart[], wires: SimWire[], on = true): SimResult {
  const { netOf, ground } = buildNets(parts, wires);
  let V = new Map<string, number>();
  let els: El[] = [];
  let notes: Record<string, any> = {};
  let solved = true;
  let prevPout: Record<string, number> = {};

  for (let i = 0; i < 6; i++) {
    const built = buildElements(parts, netOf, V, on, prevPout, ground);
    els = built.els;
    notes = built.notes;
    const res = solveNets(els, ground);
    V = res.V;
    solved = res.ok;

    /* output power of every source-like part, used to size its input load */
    const next: Record<string, number> = {};
    for (const p of parts) {
      const nt = notes[p.id];
      if (!nt?.mids?.length) continue;
      const ref = p.type === 'l298n' ? (V.get(netOf(p.id, 'gnd')) ?? 0) : (V.get(netOf(p.id, 'outn')) ?? 0);
      let pw = 0;
      for (const mid of nt.mids) {
        const cur = Math.abs(((V.get(mid) ?? 0) - ref)) / (nt.outR || 0.1);
        pw += cur * Math.abs(nt.vout ?? 0);
      }
      next[p.id] = pw;
    }
    prevPout = next;
  }

  /* element currents */
  const currentByPart: Record<string, number> = {};
  for (const e of els) {
    if (e.k !== 'R' || e.r >= OPEN / 2) continue;
    const i = Math.abs(((V.get(e.a) ?? 0) - (V.get(e.b) ?? 0)) / e.r);
    if (!(e.part in currentByPart) || i > currentByPart[e.part]) currentByPart[e.part] = i;
  }

  const pinV: Record<string, number> = {};
  for (const p of parts) {
    const def = PARTS[p.type];
    if (!def) continue;
    for (const pin of def.pins) pinV[p.id + '|' + pin.id] = V.get(netOf(p.id, pin.id)) ?? 0;
  }

  const pv = (id: string, pin: string) => V.get(netOf(id, pin)) ?? 0;
  const pi = (id: string) => currentByPart[id] ?? 0;

  /* main voltage / current per part */
  const sim: Record<string, PartSim> = {};
  for (const p of parts) {
    const i = pi(p.id);
    let v = 0;
    let text = '';
    switch (p.type) {
      case 'battery': {
        v = pv(p.id, 'pos') - pv(p.id, 'neg');
        text = v.toFixed(1) + ' V · ' + i.toFixed(2) + ' A';
        break;
      }
      case 'bms':
      case 'fuse':
      case 'switch':
      case 'diode': {
        v = p.type === 'diode' ? pv(p.id, 'a') - pv(p.id, 'k') : pv(p.id, 'a') - pv(p.id, 'b');
        text = i > 0.005 ? i.toFixed(2) + ' A' : '';
        break;
      }
      case 'buck': {
        v = pv(p.id, 'outp') - pv(p.id, 'outn');
        text = v.toFixed(2) + ' V';
        break;
      }
      case 'l298n': {
        v = pv(p.id, 'vs') - pv(p.id, 'gnd');
        text = (notes[p.id]?.enabled ? (notes[p.id]?.vout ?? 0) : 0).toFixed(1) + ' V drive';
        break;
      }
      case 'esp32':
      case 'cam': {
        v = pv(p.id, 'p5') - pv(p.id, 'gnd');
        text = v.toFixed(2) + ' V';
        break;
      }
      case 'motor': {
        v = Math.abs(pv(p.id, 'a') - pv(p.id, 'b'));
        text = v.toFixed(2) + ' V · ' + i.toFixed(2) + ' A';
        break;
      }
      case 'cap': {
        v = Math.abs(pv(p.id, 'p') - pv(p.id, 'n'));
        text = v.toFixed(1) + ' V';
        break;
      }
      case 'rail': {
        v = pv(p.id, 'a1');
        text = v.toFixed(2) + ' V';
        break;
      }
    }
    sim[p.id] = { v, i, status: 'off', text };
  }

  /* -------------------------------------------------------------- issues */
  const issues: Issue[] = [];
  const add = (id: string, sev: Issue['sev'], title: string, detail: string, nodes: string[] = []) => {
    issues.push({ id, sev, title, detail, nodes });
  };

  if (!on) {
    add('power-off', 'info', 'Power is off', 'Turn the power switch back on to simulate and see live voltages.', []);
  }

  const battery = parts.find((p) => p.type === 'battery');
  const anyWires = wires.length > 0;
  const battI = battery ? pi(battery.id) : 0;
  const battV = battery ? pv(battery.id, 'pos') - pv(battery.id, 'neg') : 0;

  if (on && battery && anyWires && battI < 0.002) {
    add('open', 'warn', 'Open circuit — no current is flowing',
      'The pack is wired but nothing is drawing current. Usually the ground side is missing, a switch is open, or the positive never reaches the load.',
      [battery.id]);
  }

  /* wrong grounds */
  for (const p of parts) {
    const gpin = p.type === 'battery' ? 'neg' : p.type === 'buck' ? 'outn' : ['esp32', 'l298n', 'cam'].includes(p.type) ? 'gnd' : null;
    if (!gpin) continue;
    const hasWire = wires.some((w) => w.a.startsWith(p.id + '|') || w.b.startsWith(p.id + '|'));
    if (!hasWire) continue;
    const connected = wires.some((w) => w.a === p.id + '|' + gpin || w.b === p.id + '|' + gpin);
    const n = netOf(p.id, gpin);
    if (!connected || (n !== ground && p.type !== 'battery')) {
      add('gnd-' + p.id, 'warn', 'Not on the common ground: ' + PARTS[p.type].name,
        'Every ground must be one node. Without a shared return path, the current has nowhere to go and nothing works — even if the positive side looks correct.',
        [p.id]);
    }
  }

  /* short / over-current */
  if (battery) {
    if (battI > 15) {
      add('short', 'bad', 'Dead short — ' + battI.toFixed(0) + ' A from the pack',
        'Something connects the pack positive straight back to its negative with almost no load. One wire is bridging the rails, or a source output is wired to ground.',
        [battery.id]);
    } else if (battI > 8) {
      add('high-i', 'warn', 'Very high current: ' + battI.toFixed(1) + ' A', 'That is far above the motors\' stall current. Check for a partial short.', [battery.id]);
    }
    if (on && battI > 0.05 && battV < 8.4) {
      add('sag', 'warn', 'Pack sagging to ' + battV.toFixed(1) + ' V', 'Under this load the pack is being pulled below 2.8 V per cell. Check the cell count and the wiring resistance.', [battery.id]);
    }
  }

  /* fuse rating */
  const fuses = parts.filter((p) => p.type === 'fuse');
  for (const f of fuses) {
    const i = pi(f.id);
    if (i > (f.props.amps ?? 5) * 1.02) {
      add('fuse-' + f.id, 'bad', 'Fuse would blow: ' + i.toFixed(1) + ' A',
        'This ' + (f.props.amps ?? 5) + ' A fuse is carrying ' + i.toFixed(1) + ' A. In the real car it pops instantly and the build is dead until you replace it — usually a sign of a short downstream.', [f.id]);
    }
  }
  const bms = parts.find((p) => p.type === 'bms');
  if (bms && pi(bms.id) > (bms.props.amps ?? 20)) {
    add('bms-' + bms.id, 'bad', 'BMS will cut out: ' + pi(bms.id).toFixed(1) + ' A',
      'The protection board trips above its rating. The car just dies mid-drive.', [bms.id]);
  }
  if (on && battery && !fuses.length) {
    add('no-fuse', 'info', 'No fuse in the build', 'Add a 5 A fuse on the pack positive. It is the difference between a dead car and a fire.', [battery.id]);
  }

  /* two outputs on one net */
  const outPins: { net: string; label: string; node: string }[] = [];
  for (const p of parts) {
    if (p.type === 'battery') outPins.push({ net: netOf(p.id, 'pos'), label: 'battery +', node: p.id });
    if (p.type === 'buck') outPins.push({ net: netOf(p.id, 'outp'), label: 'buck OUT+', node: p.id });
    if (p.type === 'esp32') outPins.push({ net: netOf(p.id, 'p3'), label: 'ESP32 3V3', node: p.id });
    if (p.type === 'l298n') {
      outPins.push({ net: netOf(p.id, 'out1'), label: 'L298N OUT1', node: p.id });
      outPins.push({ net: netOf(p.id, 'out3'), label: 'L298N OUT3', node: p.id });
    }
  }
  const byNet = new Map<string, typeof outPins>();
  for (const o of outPins) {
    if (!byNet.has(o.net)) byNet.set(o.net, []);
    byNet.get(o.net)!.push(o);
  }
  for (const [, list] of byNet) {
    if (list.length > 1) {
      add('conflict-' + list[0].net, 'bad', 'Two outputs shorted together',
        list.map((x) => x.label).join(' and ') + ' are on the same wire. Both ends are trying to drive the node to a different voltage — that is a short through the regulators.',
        list.map((x) => x.node));
    }
  }

  /* ESP32 rails */
  const esp = parts.find((p) => p.type === 'esp32');
  const flaggedNets = new Set<string>();
  if (esp) {
    const v5 = pv(esp.id, 'p5') - pv(esp.id, 'gnd');
    const v3 = pv(esp.id, 'p3') - pv(esp.id, 'gnd');
    if (v5 > 6.0) {
      add('esp-ov', 'bad', 'ESP32 5V pin has ' + v5.toFixed(1) + ' V on it',
        'The onboard regulator is rated 5 V and dies somewhere above 6 V. Never wire the pack, a 7.4 V rail or a 12 V rail to this pin — it needs its own 5 V buck.',
        [esp.id]);
    } else if (v5 > 0.6 && v5 < 4.4) {
      add('esp-uv', 'warn', 'ESP32 brown-out at ' + v5.toFixed(2) + ' V',
        'Below about 4.4 V the regulator drops out, the chip resets in a loop and the WiFi link dies. Check the buck, the wire gauge and the ground.', [esp.id]);
    }
    if (v5 < -1) {
      add('esp-rev', 'bad', 'ESP32 supply is reversed',
        'The 5 V pin is negative relative to ground. Power off and swap the leads before the regulator dies.', [esp.id]);
    }
    if (v3 > 3.6) {
      add('esp-3v3', 'bad', 'ESP32 3V3 pin is being driven to ' + v3.toFixed(2) + ' V',
        'The 3V3 pin is an output from the onboard regulator. Feeding it 5 V destroys the regulator.', [esp.id]);
    }
    for (const gp of ['g6', 'g0', 'g1', 'g2', 'g3', 'g7', 'a0']) {
      const v = pv(esp.id, gp);
      if (v > 3.6 && netOf(esp.id, 'gnd') === ground) {
        flaggedNets.add(netOf(esp.id, gp));
        add('gpio-' + gp, 'bad', 'GPIO sees ' + v.toFixed(1) + ' V',
          'This pin is connected to a voltage above 3.3 V. The C6 has no 5 V-tolerant inputs — the pin dies instantly.', [esp.id]);
      }
    }
    if (esp && pv(esp.id, 'p5') < 0.5) {
      sim[esp.id].status = 'off';
    }
  }

  /* buck sanity */
  for (const b of parts.filter((p) => p.type === 'buck')) {
    const vin = pv(b.id, 'inp') - pv(b.id, 'inn');
    const vout = pv(b.id, 'outp') - pv(b.id, 'outn');
    const set = b.props.vout ?? 5;
    if (vin > 0.5 && set > vin - 0.3) {
      add('boost-' + b.id, 'warn', 'Buck cannot boost',
        'It is set to ' + set + ' V but only ' + vin.toFixed(1) + ' V goes in. A step-down converter can only go down — it will pass ~' + Math.max(0, vin - 0.3).toFixed(1) + ' V and misbehave.', [b.id]);
    }
    if (vin > 0.5 && vout < 0.3) {
      add('buck-dead-' + b.id, 'warn', 'Buck output is dead',
        'Check OUT+ and OUT− are actually wired, and that the input is above 4.2 V.', [b.id]);
    }
    if (pi(b.id) > (b.props.amps ?? 3) * 1.1) {
      add('buck-i-' + b.id, 'bad', 'Buck overloaded: ' + pi(b.id).toFixed(1) + ' A',
        'The module is rated ' + (b.props.amps ?? 3) + ' A. Above that it heats, folds back or fails.', [b.id]);
    }
  }

  /* L298N */
  for (const d of parts.filter((p) => p.type === 'l298n')) {
    const vs = pv(d.id, 'vs') - pv(d.id, 'gnd');
    const v5 = pv(d.id, 'v5') - pv(d.id, 'gnd');
    const ena = pv(d.id, 'ena') - pv(d.id, 'gnd');
    const enb = pv(d.id, 'enb') - pv(d.id, 'gnd');
    const outs = ['out1', 'out2', 'out3', 'out4'].some((o) =>
      wires.some((w) => w.a === d.id + '|' + o || w.b === d.id + '|' + o));
    if (vs > 40) add('l298-vs-' + d.id, 'bad', 'L298N VS is ' + vs.toFixed(0) + ' V', 'Absolute maximum is 46 V. Use a 7.4 V rail.', [d.id]);
    if (v5 > 6) add('l298-5v-' + d.id, 'bad', 'L298N 5V pin is ' + v5.toFixed(1) + ' V', 'That pin is a 5 V logic input (or a 5 V output when the jumper is fitted). More than 6 V kills it.', [d.id]);
    if (outs && vs < 3) add('l298-novs-' + d.id, 'warn', 'Driver has no motor supply', 'VS is at ' + vs.toFixed(1) + ' V. Wire it to the motor buck — the inputs alone will not move anything.', [d.id]);
    if (outs && vs > 3 && ena < 2 && enb < 2) {
      add('l298-en-' + d.id, 'warn', 'Motors will not spin: ENA and ENB are low',
        'The H-bridge outputs stay off until the enable pins are HIGH. Wire ENA to GPIO6 and ENB to GPIO7, or the car is silent with perfect code.', [d.id]);
    }
    for (const pin of ['in1', 'in2', 'in3', 'in4', 'ena', 'enb']) {
      const v = pv(d.id, pin) - pv(d.id, 'gnd');
      if (v > 5.6 && !flaggedNets.has(netOf(d.id, pin))) {
        add('l298-logic-' + pin, 'bad', 'L298N ' + pin.toUpperCase() + ' sees ' + v.toFixed(1) + ' V',
          'IN1–IN4 and ENA/ENB are 5 V logic inputs. Feeding them 12 V burns the input stage. Drive them from the ESP32 — 3.3 V is enough for a HIGH.', [d.id]);
        break;
      }
    }
  }

  /* motors */
  for (const m of parts.filter((p) => p.type === 'motor')) {
    const v = Math.abs(pv(m.id, 'a') - pv(m.id, 'b'));
    if (v > 7.5) {
      add('mot-ov-' + m.id, 'bad', 'Motor over-voltage: ' + v.toFixed(1) + ' V',
        'TT motors are 3–6 V. At ' + v.toFixed(1) + ' V the brushes and gearbox cook within minutes. Put a buck at 7.4 V in front of the L298N so the motors see ~5.6 V.', [m.id]);
    } else if (v > 6.4) {
      add('mot-hi-' + m.id, 'warn', 'Motor at ' + v.toFixed(1) + ' V', 'Above the 6 V rating. It will run fast and hot.', [m.id]);
    }
  }

  /* caps */
  for (const c of parts.filter((p) => p.type === 'cap')) {
    const v = Math.abs(pv(c.id, 'p') - pv(c.id, 'n'));
    if (v > 25) add('cap-' + c.id, 'bad', 'Capacitor over-voltage: ' + v.toFixed(0) + ' V', 'A 25 V electrolytic vents above its rating. Check the polarity too.', [c.id]);
  }

  /* status roll-up */
  const sevRank = { bad: 3, warn: 2, info: 1 } as const;
  const nodeSev: Record<string, number> = {};
  for (const it of issues) {
    for (const nid of it.nodes || []) {
      nodeSev[nid] = Math.max(nodeSev[nid] ?? 0, sevRank[it.sev]);
    }
  }
  for (const p of parts) {
    const s = sim[p.id];
    const rank = nodeSev[p.id] ?? 0;
    if (rank >= 3) s.status = 'bad';
    else if (rank === 2) s.status = 'warn';
    else if (!on || p.type === 'rail') s.status = p.type === 'rail' ? (s.v > 0.5 ? 'ok' : 'off') : 'off';
    else if (p.type === 'motor' || p.type === 'esp32' || p.type === 'buck' || p.type === 'l298n' || p.type === 'cam') {
      s.status = s.v > (p.type === 'esp32' || p.type === 'cam' ? 4.3 : 0.6) ? 'ok' : 'off';
    } else {
      s.status = s.v > 0.6 || s.i > 0.01 ? 'ok' : 'off';
    }
  }

  /* edges */
  const edgeV: Record<string, number> = {};
  const edgeI: Record<string, number> = {};
  for (const w of wires) {
    const [n1, p1] = w.a.split('|');
    const [n2, p2] = w.b.split('|');
    const v1 = V.get(netOf(n1, p1)) ?? 0;
    edgeV[w.id] = v1;
    const sig = (PARTS[parts.find((p) => p.id === n1)?.type]?.pins.find((x) => x.id === p1)?.kind === 'sig') ||
      (PARTS[parts.find((p) => p.id === n2)?.type]?.pins.find((x) => x.id === p2)?.kind === 'sig');
    edgeI[w.id] = sig ? Math.min(0.02, (pi(n1) + pi(n2)) / 2) : Math.max(pi(n1), pi(n2));
  }

  const order = { bad: 0, warn: 1, info: 2 } as const;
  issues.sort((a, b) => order[a.sev] - order[b.sev]);

  return {
    parts: sim,
    pinV,
    edgeV,
    edgeI,
    issues,
    powered: on && !!battery && battI > 0.0005,
    solved,
  };
}
