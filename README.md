# RC Car Build Lab

An offline, single-page build checker + behavioural circuit simulator for a 4WD
ESP32-C6 RC car driven from Android.

Open `index.html` in any modern browser. No install, no build step, no network.
Everything is saved in `localStorage`.

---

## What is inside

| Tab | What it does |
|---|---|
| **Build check** | Audits your actual cart part by part and lists the missing parts, sorted by priority, with BDT estimates |
| **Circuit** | Interactive schematic — click any block for its wiring, watch current flow change with the load |
| **Power budget** | Change the pack / rail / PWM cap and see voltage at the motors, current, heat and runtime |
| **Driving simulator** | Live skid-steer model: battery sag, L298N drop and heat, per-channel truth table, PWM duties |
| **Pin map** | The exact GPIOs used, plus the battery-sense divider |
| **Control code** | Arduino (core 3.x), MicroPython, Kotlin, and a PC test script — all matching this wiring |
| **Build plan** | Ordered, testable build steps and a pre-drive checklist |

Deep links work too: `index.html#circuit`, `#sim`, `#power`, `#pins`, `#code`, `#plan`.

---

## Why this stack (the "which framework" answer)

**This site: plain HTML + CSS + vanilla JS, no framework, no bundler.**

Reasons, in order:

1. **Zero friction.** You double-click the file and it runs. For a tool you will
   open ten times while soldering, an `npm install` + dev server is pure cost.
2. **The hard part is not the UI.** It is the model (battery sag, L298N voltage
   drop, motor current, skid-steer kinematics) and the SVG schematic. React does
   not help with either — it would just add a render layer between you and the
   canvas.
3. **No dependency rot.** A three-year-old React app needs a toolchain upgrade
   before it runs. This file still runs.
4. **Everything is one `assets/app.js` away from being reusable.** The simulator
   is `window.CarSim`, the schematic is `window.Circuit`. Both are framework
   agnostic; you can drop them into React later without a rewrite.

**When to switch, and to what:**

| If your next step is… | Use |
|---|---|
| More screens, accounts, saved builds, sharing | **Vite + React + TypeScript** (keep `sim.js` as-is) |
| 3D car / physics playground | **Three.js** (+ `cannon-es` or `rapier` for physics) |
| Real circuit + real firmware simulation | **Wokwi** (ESP32 + L298N + motors, runs your Arduino sketch) |
| Analog detail — ripple, dropout, thermal | **Falstad** for intuition, **ngspice / LTspice** for real numbers |
| A phone app | **Kotlin + Jetpack Compose**, or **Flutter** if you also want iOS |

Honest limit of this page: it is a *behavioural* model, not SPICE. It gets the
voltage drops, current draw, sag and heat in the right ballpark so you can make
design decisions. It will not tell you the exact ripple on the 5 V rail — a
multimeter and a scope will.

---

## What the audit found (short version)

Your cart cannot power on as ordered. Three hard blockers:

1. **4S holder + 3 cells = open circuit.** Nothing works, 0 V.
2. **The 4S charger would push a 3-cell pack to 5.6 V per cell.** Do not connect it.
   These boards also do not balance.
3. **No 5 V regulator.** The ESP32-C6 needs 5 V in; there is nothing to make it
   from an 11–12 V pack.

Plus one design problem:

4. **12.6 V into 6 V TT motors.** The L298N drops 1.4–2.5 V, so a buck set to
   **7.4 V** puts ~5.6 V at the motors. That is the whole trick.

### Recommended power tree

```
3S 18650 pack (3 cells, 11.1 V nom / 12.6 V full)
  └─ 3S 20 A BMS
      └─ 5 A fuse
          └─ main switch
              ├─ 5 A adjustable buck → 7.4 V → L298N VS
              │                            └─ L298N 5V pin (jumper OFF)
              └─ 5 V 3 A buck → ESP32-C6 5V (+ ESP32-CAM if used)
```

### Extra parts to buy (~BDT 1,870)

5 V buck, 5 A adjustable buck, 3S holder, 3S BMS, 12.6 V charger, 5 A fuse +
holder, 10 A switch, 18 AWG wire + dupont + XT30, 2.54 mm headers, USB-TTL (only
for the ESP32-CAM), 100k/33k for battery sensing, standoffs.

---

## Pin map

| Function | Pin |
|---|---|
| ENA (left PWM) | GPIO6 |
| IN1 / IN2 (left dir) | GPIO0 / GPIO1 |
| IN3 / IN4 (right dir) | GPIO2 / GPIO3 |
| ENB (right PWM) | GPIO7 |
| Battery sense | GPIO4 (100k / 33k divider) |

20 kHz PWM, 8-bit. Avoid GPIO4/5/8/9/15 for anything that must be a known level
at boot, and never touch GPIO12/13 (USB).

---

## Model assumptions (so you can argue with them)

* TT motor: 200 RPM @ 6 V no-load, 1.4 A stall, 0.13 A free-running.
* L298N: dropout `1.35 + 0.42 × I_channel` V, clamped 1.35–3.4 V.
* Buck converters: 88 % efficient (motor), 85 % (logic).
* Cell: 3.7 V nominal, 4.2 V full, 3.15 V empty, 45 mΩ internal resistance.
* Runtime assumes a fresh, matched pack at 25 °C. Real cells lose capacity with
  current, age and cold.

If your parts differ, change the numbers in `assets/sim.js` (`DEFAULTS`, the
`MOTOR_*` constants) and everything on the site follows.

---

## Files

```
index.html            layout and copy
assets/styles.css     theme
assets/data.js        cart audit, missing parts, pin map, roadmap, per-part notes
assets/sim.js         car + electrical model (window.CarSim)
assets/circuit.js     SVG schematic builder + flow animation (window.Circuit)
assets/app.js         UI wiring, canvas renderer, persistence
```

Placeholder prices are BD-market estimates. Verify the 4S/3S charger and BMS
wiring against the silkscreen before you plug anything in.
