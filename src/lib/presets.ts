import type { Node, Edge } from '@xyflow/react';
import { PARTS } from './parts';

export type Circuit = { nodes: Node[]; edges: Edge[] };

type Conn = [string, string];

const SPEC: Record<string, { type: string; pos: [number, number]; props?: Record<string, any> }> = {
  bat: { type: 'battery', pos: [20, 120] },
  bms: { type: 'bms', pos: [236, 130] },
  fuse: { type: 'fuse', pos: [414, 145] },
  sw: { type: 'switch', pos: [562, 145] },
  buckM: { type: 'buck', pos: [720, 30], props: { vout: 7.4, amps: 5 } },
  buckL: { type: 'buck', pos: [720, 290], props: { vout: 5, amps: 3 } },
  drv: { type: 'l298n', pos: [920, 0] },
  mcu: { type: 'esp32', pos: [920, 400] },
  m1: { type: 'motor', pos: [1160, 10] },
  m2: { type: 'motor', pos: [1160, 130] },
  m3: { type: 'motor', pos: [1160, 250] },
  m4: { type: 'motor', pos: [1160, 370] },
  cam: { type: 'cam', pos: [1160, 500] },
  gnd: { type: 'rail', pos: [460, 700], props: { label: 'GND' } },
};

const BASE_WIRES: Conn[] = [
  /* pack -> protection -> fuse -> switch */
  ['bat.pos', 'bms.bp'],
  ['bat.neg', 'bms.bm'],
  ['bms.pp', 'fuse.a'],
  ['fuse.b', 'sw.a'],

  /* the two rails */
  ['sw.b', 'buckM.inp'],
  ['sw.b', 'buckL.inp'],

  /* motor rail -> driver */
  ['buckM.outp', 'drv.vs'],
  ['buckM.outn', 'gnd.a1'],
  ['buckM.inn', 'gnd.a6'],

  /* logic rail -> ESP32, camera, driver logic */
  ['buckL.outp', 'mcu.p5'],
  ['buckL.outp', 'cam.p5'],
  ['buckL.outp', 'drv.v5'],
  ['buckL.outn', 'gnd.a2'],
  ['buckL.inn', 'gnd.b2'],

  /* grounds */
  ['bms.pm', 'gnd.a5'],
  ['mcu.gnd', 'gnd.a3'],
  ['drv.gnd', 'gnd.a4'],
  ['cam.gnd', 'gnd.b1'],

  /* motors: two per channel, in parallel */
  ['drv.out1', 'm1.a'], ['m1.b', 'drv.out2'],
  ['drv.out1', 'm2.a'], ['m2.b', 'drv.out2'],
  ['drv.out3', 'm3.a'], ['m3.b', 'drv.out4'],
  ['drv.out3', 'm4.a'], ['m4.b', 'drv.out4'],

  /* firmware signals */
  ['mcu.g6', 'drv.ena'],
  ['mcu.g7', 'drv.enb'],
  ['mcu.g0', 'drv.in1'],
  ['mcu.g1', 'drv.in2'],
  ['mcu.g2', 'drv.in3'],
  ['mcu.g3', 'drv.in4'],
];

function make(wires: Conn[]): Circuit {
  const nodes: Node[] = Object.entries(SPEC).map(([id, s]) => ({
    id,
    type: 'part',
    position: { x: s.pos[0], y: s.pos[1] },
    data: { type: s.type, props: { ...PARTS[s.type].defaults, ...(s.props || {}) } },
  }));
  const edges: Edge[] = wires.map((w, i) => {
    const [a, b] = w;
    const [sn, sp] = a.split('.');
    const [tn, tp] = b.split('.');
    return {
      id: 'w' + i,
      type: 'wire',
      source: sn,
      sourceHandle: sp,
      target: tn,
      targetHandle: tp,
    };
  });
  return { nodes, edges };
}

export interface Preset {
  id: string;
  name: string;
  blurb: string;
  level: 'good' | 'warn' | 'bad';
  circuit: Circuit;
}

export const PRESETS: Preset[] = [
  {
    id: 'reference',
    name: 'Reference build',
    blurb: 'Everything wired the way it should be. This is the diagram to copy.',
    level: 'good',
    circuit: make(BASE_WIRES),
  },
  {
    id: 'esp12v',
    name: '12 V into the ESP32',
    blurb: 'The pack goes straight to the 5 V pin. Watch the regulator die.',
    level: 'bad',
    circuit: make(BASE_WIRES.map((w) => (w[0] === 'buckL.outp' && w[1] === 'mcu.p5' ? ['sw.b', 'mcu.p5'] : w)) as Conn[]),
  },
  {
    id: 'nognd',
    name: 'Missing ground',
    blurb: 'One wire missing. Every voltage looks right, nothing works.',
    level: 'warn',
    circuit: make(BASE_WIRES.filter((w) => !(w[0] === 'mcu.gnd' && w[1] === 'gnd.a3'))),
  },
  {
    id: 'rawmotors',
    name: 'Motors on the raw pack',
    blurb: 'No buck on the motor rail. 6 V motors get 10+ volts.',
    level: 'bad',
    circuit: make(BASE_WIRES.map((w) => (w[0] === 'buckM.outp' && w[1] === 'drv.vs' ? ['sw.b', 'drv.vs'] : w)) as Conn[]),
  },
  {
    id: 'enfloat',
    name: 'Enable pins floating',
    blurb: 'Perfect power wiring, silent car. ENA and ENB are never driven.',
    level: 'warn',
    circuit: make(BASE_WIRES.filter((w) => !(w[0] === 'mcu.g6' || w[0] === 'mcu.g7'))),
  },
  {
    id: 'blank',
    name: 'Blank bench',
    blurb: 'Start from nothing and build it yourself.',
    level: 'good',
    circuit: { nodes: [], edges: [] },
  },
];

export function emptyCircuit(): Circuit {
  return { nodes: [], edges: [] };
}
