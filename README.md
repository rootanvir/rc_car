# RC Bench

A Tinkercad-style circuit bench for the 4WD ESP32-C6 car: **drag parts, drag wires
pin-to-pin, and see exactly what a wrong connection does** — before you solder
anything.

![bench](https://img.shields.io/badge/parts-12-blue) ![solver](https://img.shields.io/badge/solver-MNA-black) ![stack](https://img.shields.io/badge/React%20%2B%20Vite%20%2B%20React%20Flow-61dafb)

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

Or build once and just open the file:

```bash
npm run build      # then double-click dist/index.html
```

`dist/` is fully static and works offline from `file://`.

## Why this stack

| Choice | Why |
|---|---|
| **React + Vite + TypeScript** | The bench is a stateful editor: nodes, edges, selection, a solver running on every change. React's data flow makes that manageable; Vite keeps the dev loop instant. |
| **@xyflow/react (React Flow) v13** | Pan, zoom, drag, custom nodes, pin handles, edge routing and hit-testing are all hard to hand-roll. Flow gives them, plus a minimap. The parts and wires are just custom components. |
| **Custom MNA solver** (no library) | The circuit is small (~15 parts). A union-find netlist + modified nodal analysis with a 6-iteration fixed point is ~200 lines, fast enough to run on every keystroke, and explainable. SPICE would be overkill and impossible to turn into "why did this break" copy. |
| **Plain CSS** | One file, no build-time theming, full control of the part cards. |

The old single-page "lab" (build audit, power budget, pin map, code) still ships
in `public/reference/` and is linked from the **Guide** button.

## How it works

1. **Drag a part** from the left palette onto the bench (or click to drop it).
   Every part is shown with its **real product photo** (pulled from the
   roboticsbd listing, stored in `public/parts/` so it works offline).
2. **Drag from a pin to another pin** to create a wire. Any pin to any pin —
   that is how you make mistakes on purpose.
3. The solver runs immediately. Wires are coloured by their real voltage:
   dead · 3.3 V · 5 V · 7.4 V · 12 V. White dots animate along wires that carry
   current, faster with more amps.
4. The **Problems** panel lists what is wrong, with the number that proves it.
   Click *Show me* to jump to the offending part.
5. Select any part and open the **Inspector** to change its values and read the
   voltage on every one of its pins.

### Battery: 1S → 4S

Select the pack and use the **1S / 2S / 3S / 4S** chips. Everything follows:
the source voltage, the pack current, the buck headroom and the warnings. The
card badge, the nominal/full/empty note in the inspector and the solver all
update together — 4S is 16.8 V full, which is fine for the L298N and the bucks
but still not for the 6 V motors.

### Built-in examples

| Preset | What it teaches |
|---|---|
| Reference build | The correct wiring. Copy this one. |
| 12 V into the ESP32 | The regulator dies at 12 V on the 5 V pin. |
| Missing ground | Every voltage looks fine; nothing works. |
| Motors on the raw pack | 6 V motors get 10+ volts and cook. |
| Enable pins floating | Perfect power, silent car. |
| Blank bench | Build it yourself. |

Deep links: `?p=esp12v`, `?p=nognd`, `?p=rawmotors`, `?p=enfloat`, and
`?p=reference&sel=drv` to open a specific part.

## What the solver models

* **Nets** — union-find over wires; a *Power rail* part shorts all of its pins.
* **MNA** — resistors + ideal voltage sources, Gaussian elimination with partial
  pivoting. 6 fixed-point iterations settle diodes, bucks and the driver.
* **Battery** 4.2 V/cell with 60 mΩ/cell internal resistance.
* **Buck** — output is an ideal source; input resistance is sized from the output
  power, so power is conserved and the battery current is realistic.
* **L298N** — 1.8 V saturation drop, 0.15 Ω per output, output power reflected
  into VS, plus quiescent logic draw.
* **ESP32** — 5 V pin is a 33 Ω load; 3V3 and the GPIOs are 3.3 V sources that
  only exist when the chip is powered *and* grounded.
* **Motor** — 7.5 Ω (a loaded motor, not a free-running one).

### Checks it makes

Over/under-voltage on the ESP32 5 V and 3V3 pins · GPIO above 3.6 V · motor above
6.4/7.5 V · L298N VS, 5 V and logic inputs · buck set above its input (cannot
boost) · buck overload · two outputs shorted on one net · dead short across the
pack · fuse would blow · BMS cut-off · pack sag · ground pins not on the common
ground · open circuit · driver with no motor supply · enable pins floating · no
fuse fitted · capacitor over-voltage.

Deliberately **not** modelled: switching ripple, motor back-EMF and mechanics,
inductance, thermal runaway over time. It is a wiring tutor, not a simulator for
sign-off.

## Adding a part

Edit `src/lib/parts.tsx`:

```ts
{
  type: 'relay',
  name: 'Relay module',
  cat: 'Control',
  w: 160, h: 120,
  pins: [P('in', 'IN', 'sig', 'l'), P('vcc', '5V', 'p5', 'l'), P('gnd', 'GND', 'gnd', 'l')],
  props: [{ key: 'nc', label: 'Normally closed', kind: 'bool' }],
  defaults: { nc: true },
  desc: '…', tip: '…',
}
```

Then add its electrical behaviour in `src/lib/solver.ts` (`buildElements`) and any
rule you want in the diagnostics block. The UI picks the part up automatically —
palette, cards, inspector and pin table are all generated from the definition.

## Layout

```
src/
  App.tsx                 state, wiring, presets, persistence
  styles.css              the whole look
  components/
    PartNode.tsx          the part card + pin handles
    WireEdge.tsx          voltage-coloured, current-animated wires
    Palette.tsx           searchable parts list
    Inspector.tsx         live pin voltages, editable props
    Issues.tsx            the problems panel
  lib/
    parts.tsx             geometry, pins, props, icons
    solver.ts             netlist + MNA + diagnostics
    presets.ts            reference and broken examples
```
