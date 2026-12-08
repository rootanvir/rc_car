/* Part catalogue: geometry, pins, editable props, copy and icons. */
import React from 'react';

export type PinKind = 'pos' | 'neg' | 'gnd' | 'p5' | 'p3' | 'sig' | 'out';

export interface PinDef {
  id: string;
  label: string;
  kind: PinKind;
  side: 'l' | 'r' | 't' | 'b';
  hint?: string;
}

export interface PropDef {
  key: string;
  label: string;
  kind: 'num' | 'sel' | 'bool';
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  presets?: number[];
  options?: { v: string; l: string }[];
}

export interface PartDef {
  type: string;
  name: string;
  cat: 'Power' | 'Control' | 'Driver' | 'Load' | 'Passive';
  w: number;
  h: number;
  pins: PinDef[];
  props?: PropDef[];
  defaults: Record<string, any>;
  desc: string;
  tip: string;
  shorts?: boolean; // all pins internally joined (bus / rail)
}

export const PIN_COLOR: Record<PinKind, string> = {
  pos: '#ff6b6b',
  neg: '#8fb0c9',
  gnd: '#5b7188',
  p5: '#f5b544',
  p3: '#6ee7a8',
  sig: '#4fd67e',
  out: '#5aa9ff',
};

function P(id: string, label: string, kind: PinKind, side: 'l' | 'r' | 't' | 'b', hint?: string): PinDef {
  return { id, label, kind, side, hint };
}

let _defs: PartDef[] = [
  {
    type: 'battery',
    name: 'Li-ion pack',
    cat: 'Power',
    w: 196,
    h: 138,
    pins: [
      P('pos', '+', 'pos', 'r', 'pack positive'),
      P('neg', '−', 'neg', 'r', 'pack negative / ground reference'),
    ],
    props: [
      { key: 'cells', label: 'Cells in series', kind: 'num', min: 1, max: 4, step: 1, presets: [1, 2, 3, 4] },
      { key: 'ah', label: 'Capacity', kind: 'num', min: 0.5, max: 5, step: 0.1, unit: 'Ah' },
    ],
    defaults: { cells: 3, ah: 2.6 },
    desc: 'The only energy source. 3S Li-ion: 11.1 V nominal, 12.6 V full, 9.0 V empty.',
    tip: 'Put a fuse on the + lead, then the main switch. Everything else hangs off that.',
  },
  {
    type: 'bms',
    name: '3S BMS',
    cat: 'Power',
    w: 158,
    h: 126,
    pins: [
      P('bm', 'B−', 'neg', 'l', 'battery negative'),
      P('bp', 'B+', 'pos', 'l', 'battery positive'),
      P('pm', 'P−', 'neg', 'r', 'protected negative'),
      P('pp', 'P+', 'pos', 'r', 'protected positive'),
    ],
    props: [{ key: 'amps', label: 'Cut-off current', kind: 'num', min: 5, max: 60, step: 5, unit: 'A' }],
    defaults: { amps: 20 },
    desc: 'Protection board: over-charge, over-discharge, short circuit and cell balancing.',
    tip: 'B−/B+ go to the cells, P−/P+ go to the car. Balance leads are a separate connector.',
  },
  {
    type: 'fuse',
    name: 'Fuse',
    cat: 'Power',
    w: 128,
    h: 118,
    pins: [P('a', 'IN', 'pos', 'l'), P('b', 'OUT', 'pos', 'r')],
    props: [{ key: 'amps', label: 'Rating', kind: 'num', min: 1, max: 30, step: 1, unit: 'A' }],
    defaults: { amps: 5 },
    desc: 'The last line of defence. If a motor wire shorts, this is what stops the pack from venting.',
    tip: 'Put it on the positive lead, as close to the battery as the wires allow.',
  },
  {
    type: 'switch',
    name: 'Main switch',
    cat: 'Power',
    w: 138,
    h: 118,
    pins: [P('a', 'IN', 'pos', 'l'), P('b', 'OUT', 'pos', 'r')],
    props: [{ key: 'closed', label: 'Closed', kind: 'bool' }],
    defaults: { closed: true },
    desc: 'Cuts everything, including the ESP32. Click it on the canvas to flip it.',
    tip: 'Rate it for the full current. A tiny signal switch welds itself closed.',
  },
  {
    type: 'buck',
    name: 'Buck converter',
    cat: 'Power',
    w: 178,
    h: 128,
    pins: [
      P('inp', 'IN+', 'pos', 'l'),
      P('inn', 'IN−', 'neg', 'l'),
      P('outp', 'OUT+', 'p5', 'r'),
      P('outn', 'OUT−', 'gnd', 'r'),
    ],
    props: [
      { key: 'vout', label: 'Output', kind: 'num', min: 1, max: 24, step: 0.1, unit: 'V', presets: [5, 7.4, 9, 12] },
      { key: 'amps', label: 'Rated current', kind: 'num', min: 0.5, max: 8, step: 0.5, unit: 'A' },
    ],
    defaults: { vout: 5, amps: 3 },
    desc: 'Step-down regulator. Turn 12.6 V into exactly what a part needs — 5 V for logic, 7.4 V for the motor driver.',
    tip: 'Set the output with a multimeter BEFORE connecting anything to it. These ship at random voltages.',
  },
  {
    type: 'l298n',
    name: 'L298N driver',
    cat: 'Driver',
    w: 216,
    h: 300,
    pins: [
      P('vs', 'VS', 'pos', 'l', 'motor supply'),
      P('gnd', 'GND', 'gnd', 'l', 'common ground'),
      P('v5', '5V', 'p5', 'l', 'logic supply (jumper off)'),
      P('in1', 'IN1', 'sig', 'l'),
      P('in2', 'IN2', 'sig', 'l'),
      P('in3', 'IN3', 'sig', 'l'),
      P('in4', 'IN4', 'sig', 'l'),
      P('ena', 'ENA', 'sig', 'l', 'PWM left — must be HIGH'),
      P('enb', 'ENB', 'sig', 'l', 'PWM right — must be HIGH'),
      P('out1', 'OUT1', 'out', 'r'),
      P('out2', 'OUT2', 'out', 'r'),
      P('out3', 'OUT3', 'out', 'r'),
      P('out4', 'OUT4', 'out', 'r'),
    ],
    props: [
      { key: 'pwm', label: 'PWM duty', kind: 'num', min: 0, max: 100, step: 5, unit: '%' },
      { key: 'jumper', label: '5V jumper fitted', kind: 'bool' },
    ],
    defaults: { pwm: 100, jumper: false },
    desc: 'Two H-bridges, two motors each. Direction from IN1/IN2, speed from PWM on ENA.',
    tip: 'It wastes 1.4–2.5 V as heat. That is why a 7.4 V rail gives ~5.6 V at the motors.',
  },
  {
    type: 'esp32',
    name: 'ESP32-C6',
    cat: 'Control',
    w: 196,
    h: 250,
    pins: [
      P('p5', '5V', 'p5', 'l', '5 V in — never the pack'),
      P('p3', '3V3', 'p3', 'l', '3.3 V out'),
      P('gnd', 'GND', 'gnd', 'l'),
      P('a0', 'GPIO4', 'sig', 'l', 'ADC — battery sense'),
      P('g6', 'GPIO6', 'sig', 'r', 'ENA / left PWM'),
      P('g0', 'GPIO0', 'sig', 'r'),
      P('g1', 'GPIO1', 'sig', 'r'),
      P('g2', 'GPIO2', 'sig', 'r'),
      P('g3', 'GPIO3', 'sig', 'r'),
      P('g7', 'GPIO7', 'sig', 'r', 'ENB / right PWM'),
    ],
    props: [],
    defaults: {},
    desc: 'The brain: WiFi 6, 3.3 V logic, 5 V input through an onboard regulator.',
    tip: '5 V pin over ~6 V kills the regulator. GPIOs must never see more than 3.6 V.',
  },
  {
    type: 'cam',
    name: 'ESP32-CAM',
    cat: 'Control',
    w: 166,
    h: 124,
    pins: [P('p5', '5V', 'p5', 'l'), P('gnd', 'GND', 'gnd', 'l')],
    props: [],
    defaults: {},
    desc: 'Optional camera node. Needs a solid 5 V at 300 mA peaks and has no USB port.',
    tip: 'An old Android phone on the car streams better video for free. Add this only later.',
  },
  {
    type: 'motor',
    name: 'TT motor',
    cat: 'Load',
    w: 140,
    h: 124,
    pins: [P('a', 'M+', 'out', 'l'), P('b', 'M−', 'out', 'l')],
    props: [],
    defaults: {},
    desc: '6 V gear motor, ~200 RPM, 1.4 A stall. Four of them, one pair per driver channel.',
    tip: 'Rated 3–6 V. Two on one channel must be wired in parallel.',
  },
  {
    type: 'cap',
    name: 'Capacitor',
    cat: 'Passive',
    w: 118,
    h: 118,
    pins: [P('p', '+', 'pos', 'l'), P('n', '−', 'neg', 'r')],
    props: [{ key: 'uf', label: 'Value', kind: 'num', min: 0.1, max: 2200, step: 0.1, unit: 'µF' }],
    defaults: { uf: 1000 },
    desc: 'Bulk capacitance. Absorbs the current spike every time a motor starts or reverses.',
    tip: 'Electrolytics are polarised — the stripe is negative. 1000 µF across VS/GND is enough.',
  },
  {
    type: 'diode',
    name: 'Diode',
    cat: 'Passive',
    w: 128,
    h: 118,
    pins: [P('a', 'A', 'pos', 'l', 'anode'), P('k', 'K', 'neg', 'r', 'cathode / stripe')],
    props: [],
    defaults: {},
    desc: 'One-way valve. 0.7 V drop forward, blocks reverse. Reverse-polarity protection.',
    tip: 'A 1N5408 is only 3 A — too small for the motor path, fine for the logic rail.',
  },
  {
    type: 'rail',
    name: 'Power rail',
    cat: 'Power',
    w: 520,
    h: 46,
    pins: [
      P('a1', '1', 'pos', 't'),
      P('a2', '2', 'pos', 't'),
      P('a3', '3', 'pos', 't'),
      P('a4', '4', 'pos', 't'),
      P('a5', '5', 'pos', 't'),
      P('a6', '6', 'pos', 't'),
      P('b1', '1', 'pos', 'b'),
      P('b2', '2', 'pos', 'b'),
      P('b3', '3', 'pos', 'b'),
      P('b4', '4', 'pos', 'b'),
      P('b5', '5', 'pos', 'b'),
      P('b6', '6', 'pos', 'b'),
    ],
    props: [
      { key: 'label', label: 'Label', kind: 'sel', options: [
        { v: 'GND', l: 'GND' }, { v: '12V', l: '12 V' }, { v: '5V', l: '5 V' }, { v: '7V', l: '7.4 V' },
      ] },
    ],
    defaults: { label: 'GND' },
    desc: 'A bus. Every pin on this bar is the same electrical node — use it to keep ground wires tidy.',
    tip: 'One rail for ground, one per supply. This is what a breadboard rail does.',
    shorts: true,
  },
];

export const PARTS: Record<string, PartDef> = Object.fromEntries(_defs.map((d) => [d.type, d]));

export const PART_LIST = _defs;

/* Real product photos (from roboticsbd) live in public/parts. */
export const PHOTOS = new Set(['battery', 'bms', 'fuse', 'switch', 'buck', 'l298n', 'esp32', 'cam', 'motor', 'cap', 'diode']);
export const partPhoto = (type: string) => `${import.meta.env.BASE_URL}parts/${type}.jpg`;

export function pinPoint(def: PartDef, pin: PinDef): { x: number; y: number } {
  if (pin.side === 't' || pin.side === 'b') {
    const same = def.pins.filter((p) => p.side === pin.side);
    const i = same.indexOf(pin);
    return {
      x: (def.w * (i + 1)) / (same.length + 1),
      y: pin.side === 't' ? 0 : def.h,
    };
  }
  const same = def.pins.filter((p) => p.side === pin.side);
  const i = same.indexOf(pin);
  if (same.length === 1) return { x: pin.side === 'l' ? 0 : def.w, y: def.h / 2 + 6 };
  const top = 42;
  const bottom = def.h - 28;
  const step = (bottom - top) / same.length;
  return { x: pin.side === 'l' ? 0 : def.w, y: top + step * (i + 0.5) };
}

export function pinLabelStyle(def: PartDef, pin: PinDef): React.CSSProperties {
  const p = pinPoint(def, pin);
  if (pin.side === 'l') return { left: 14, top: p.y - 7, textAlign: 'left' };
  if (pin.side === 'r') return { right: 14, top: p.y - 7, textAlign: 'right' };
  if (pin.side === 't') return { left: p.x - 14, top: 6, width: 28, textAlign: 'center' };
  return { left: p.x - 14, bottom: 3, width: 28, textAlign: 'center' };
}

export function PartIcon({ type, size = 18 }: { type: string; size?: number }) {
  const s = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  switch (type) {
    case 'battery':
      return <svg {...s}><rect x="2" y="7" width="15" height="10" rx="2" /><path d="M20 10v4M17 9v6M5 10v4M8 10v4M11 10v4" /></svg>;
    case 'bms':
      return <svg {...s}><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z" /><path d="M8.5 12h2l1.5-3 2 6 1.5-3h2" /></svg>;
    case 'fuse':
      return <svg {...s}><rect x="3" y="9" width="18" height="6" rx="3" /><path d="M7 12h10" /></svg>;
    case 'switch':
      return <svg {...s}><path d="M3 12h4M17 12h4" /><circle cx="9" cy="12" r="2" /><circle cx="15" cy="12" r="2" /><path d="M10.5 10.5L14 8" /></svg>;
    case 'buck':
      return <svg {...s}><rect x="5" y="4" width="14" height="16" rx="2" /><path d="M8 9h8M8 12h3M8 15h3M14 12v3h2" /></svg>;
    case 'l298n':
      return <svg {...s}><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M8 5V3M12 5V3M16 5V3M8 19v2M12 19v2M16 19v2" /><path d="M8 9h8v6H8z" /></svg>;
    case 'esp32':
      return <svg {...s}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M9 7h6v5H9zM20 7h2M20 12h2M20 17h2" /></svg>;
    case 'cam':
      return <svg {...s}><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="3.2" /><circle cx="18" cy="9" r=".9" fill="currentColor" /></svg>;
    case 'motor':
      return <svg {...s}><circle cx="12" cy="12" r="7" /><path d="M9.5 9v6l5-3-5-3z" /><path d="M19 12h2" /></svg>;
    case 'cap':
      return <svg {...s}><path d="M3 12h6M15 12h6" /><path d="M9 6v12M15 6v12" /><path d="M18 8l1.5-2" /></svg>;
    case 'diode':
      return <svg {...s}><path d="M3 12h4M17 12h4" /><path d="M7 7l7 5-7 5V7z" /><path d="M14 7v10" /></svg>;
    case 'rail':
      return <svg {...s}><path d="M2 12h20" /><circle cx="6" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="18" cy="12" r="1.4" fill="currentColor" /></svg>;
    default:
      return <svg {...s}><rect x="4" y="4" width="16" height="16" rx="2" /></svg>;
  }
}
