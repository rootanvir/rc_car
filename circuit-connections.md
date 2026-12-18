# RC Car — Circuit Connections

**Board:** ESP32-C6-DevKitC-1
**Motor driver:** 1 × TB6612FNG (dual H-bridge — 2 channels)
**Motors:** 4 × DC motors — 2 motors in parallel per channel

---

## 1. Components

| Qty | Part |
|-----|------|
| 1 | ESP32-C6-DevKitC-1 |
| 1 | TB6612FNG breakout board |
| 4 | DC motors (two pairs) |
| 1 | Motor power supply (2.5–13.5 V, use ≥ 5 V, sized for all 4 motors) |
| 1 | 470–1000 µF electrolytic capacitor across VM/GND (recommended) |
| — | Jumper wires, breadboard / soldering |

---

## 2. Motor pairing (4 motors → 2 channels)

Each TB6612FNG channel drives **two motors wired in parallel**.

| Channel | Outputs | Motors |
|---------|---------|--------|
| **A** | AO1 / AO2 | Motor 1 ∥ Motor 2 (e.g. LEFT side pair) |
| **B** | BO1 / BO2 | Motor 3 ∥ Motor 4 (e.g. RIGHT side pair) |

> For a 4WD car: put the two **left-side motors on Channel A** and the two **right-side motors on Channel B**, so "forward" drives both channels the same way.

---

## 3. Motor → TB6612FNG

| TB6612FNG output | Connect to |
|------------------|------------|
| **AO1** | Motor 1 **+** and Motor 2 **+** (joined) |
| **AO2** | Motor 1 **−** and Motor 2 **−** (joined) |
| **BO1** | Motor 3 **+** and Motor 4 **+** (joined) |
| **BO2** | Motor 3 **−** and Motor 4 **−** (joined) |

```
                 TB6612FNG
             ┌──────────────────────┐
 Motor 1 (+)─┤ AO1 ──┬─ Motor 2 (+) │   ← Channel A : Motor 1 ∥ Motor 2
 Motor 1 (−)─┤ AO2 ──┴─ Motor 2 (−) │
             │                      │
 Motor 3 (+)─┤ BO1 ──┬─ Motor 4 (+) │   ← Channel B : Motor 3 ∥ Motor 4
 Motor 3 (−)─┤ BO2 ──┴─ Motor 4 (−) │
             └──────────────────────┘
```

- If one motor spins opposite to its partner, **swap the + and − wires of that motor only** (do not swap the shared output).
- Swapping the two wires of a whole pair reverses that channel's direction.

### Current warning

Two motors in parallel draw **double the current** through one channel.
TB6612FNG channel rating: **1.0 A continuous** (1.2 A avg, 3.2 A short peak).
This works for small motors (e.g. TT yellow gear motors). If motors are bigger or stall above ~0.8 A each, use **2 × TB6612FNG** with one motor per channel instead.

---

## 4. TB6612FNG → ESP32-C6-DevKitC-1

| TB6612FNG pin | ESP32-C6 pin | Function |
|---------------|--------------|----------|
| **VCC** | **3V3** | Logic power (2.7–5.5 V) |
| **GND** | **GND** | Common ground |
| **STBY** | **GPIO18** (J3-10) | Master enable: HIGH = run, LOW = standby |
| **AIN1** | **GPIO0** | Channel A direction |
| **AIN2** | **GPIO1** | Channel A direction |
| **PWMA** | **GPIO2** | Channel A speed (PWM) |
| **BIN1** | **GPIO3** | Channel B direction |
| **BIN2** | **GPIO6** | Channel B direction |
| **PWMB** | **GPIO7** | Channel B speed (PWM) |
| **VM** | Motor supply **+** (≥ 5 V) | Motor power — **not** an ESP32 pin |

```
ESP32-C6-DevKitC-1                 TB6612FNG
 3V3  ──────────────────────────── VCC
 GPIO18 ────────────────────────── STBY
 GND  ──────────────────────────── GND ───── motor supply (−)
 GPIO0 ─────────────────────────── AIN1
 GPIO1 ─────────────────────────── AIN2
 GPIO2 ─────────────────────────── PWMA
 GPIO3 ─────────────────────────── BIN1
 GPIO6 ─────────────────────────── BIN2
 GPIO7 ─────────────────────────── PWMB
                                    VM  ◄──── motor supply (+) ≥ 5 V
```

Signal wire count: **7 GPIOs** (6 control + STBY).

### PWM note

Any GPIO can output PWM on the ESP32-C6 (LEDC is routed through the GPIO matrix — no special PWM pins).
Suggested PWM frequency: **1–20 kHz** (TB6612FNG max is 100 kHz).

---

## 5. Power wiring

```
   Motor power supply (+)
        │
        ▼
   TB6612FNG VM

   Motor supply (−) ──────────┐
                              ├──── TB6612FNG GND
   ESP32-C6 GND ──────────────┘        (all grounds joined)

   ESP32-C6 3V3 ────────────── TB6612FNG VCC
```

```
        ┌───────────────────┐
        │  470–1000 µF cap  │   (across VM and GND, near the driver)
        └───────┬───┬───────┘
               VM  GND
```

**Rules**
- **Common ground:** ESP32 GND, TB6612FNG GND and motor supply − must all be connected together.
- **Never** power motors from the ESP32 3V3 pin. VM is a separate motor supply.
- Keep **VCC on 3.3 V** so the driver's logic threshold matches the ESP32-C6's 3.3 V signals.
- Add a **470–1000 µF capacitor** across VM and GND near the driver to absorb motor spikes.
- Motor supply must handle the **combined stall current of all 4 motors** (typically 4–6 A for small motors).

---

## 6. ESP32-C6 pin notes

- **No level shifter needed:** with VCC = 3.3 V, HIGH threshold is 0.7 × 3.3 ≈ **2.31 V**; the C6 outputs 3.3 V. Logic inputs are **not 5 V tolerant** — never feed 5 V into a C6 GPIO.
- **Avoid these pins:**
  - GPIO4, GPIO5, GPIO8, GPIO9, GPIO15 — strapping pins
  - GPIO12, GPIO13 — native USB (USB-JTAG)
  - GPIO16, GPIO17 — UART0 (USB-serial)
  - GPIO24–GPIO30 — internal flash (not broken out)
- On the DevKitC-1: **GPIO8 = RGB LED**, **GPIO9 = BOOT button**, and **GPIO14 is not on the headers**.
- STBY is never left floating: the TB6612FNG has an internal 200 kΩ pulldown, so floating = standby = motors off.

---

## 7. Control truth table (per channel)

| IN1 | IN2 | PWM | Motor action |
|-----|-----|-----|--------------|
| HIGH | LOW | PWM signal | Forward — speed = duty cycle |
| LOW | HIGH | PWM signal | Reverse — speed = duty cycle |
| LOW | LOW | HIGH | Coast / stop (outputs high-impedance) |
| HIGH | HIGH | any | Short brake |
| HIGH/LOW | LOW/HIGH | LOW | Brake during PWM off-time |
| any | any | any | Standby if **STBY = LOW** (outputs off) |

---

## 8. Quick pin summary (for code)

```cpp
// Channel A — Motor 1 ∥ Motor 2
#define AIN1 0
#define AIN2 1
#define PWMA 2

// Channel B — Motor 3 ∥ Motor 4
#define BIN1 3
#define BIN2 6
#define PWMB 7

// Master enable
#define STBY 18
```

**Startup order:** set STBY LOW → configure direction + PWM pins → set direction pins LOW → write PWM → set STBY HIGH.

---

## 9. Wiring checklist

- [ ] Motor 1 + Motor 2 joined to AO1 (both +) and AO2 (both −)
- [ ] Motor 3 + Motor 4 joined to BO1 (both +) and BO2 (both −)
- [ ] Motor supply + → VM
- [ ] Motor supply − → TB6612FNG GND → ESP32 GND (all common)
- [ ] ESP32 3V3 → TB6612FNG VCC
- [ ] GPIO0 → AIN1, GPIO1 → AIN2, GPIO2 → PWMA
- [ ] GPIO3 → BIN1, GPIO6 → BIN2, GPIO7 → PWMB
- [ ] GPIO18 → STBY
- [ ] Capacitor across VM/GND
- [ ] Each motor spins the same way as its partner (swap wires if not)

---

## 10. Firmware — web control (`rc_car/rc_car.ino`)

1. Open `rc_car/rc_car.ino` in Arduino IDE, board **ESP32C6 Dev Module**, upload.
2. Default mode is a **hotspot created by the car**:
   - WiFi SSID: `ESP32-C6-RC-Car`
   - Password: `rc-car-1234`
   - Open **http://192.168.4.1** in your phone/laptop browser
3. Control: on-screen D-pad (hold to drive), keyboard `WASD` / arrow keys, `Space` = stop, speed slider.
4. To use your home router instead: set `USE_AP_MODE 0` and fill in `STA_SSID` / `STA_PASS` — the IP is printed on the Serial Monitor (115200 baud).
5. Failsafe: if no command arrives for 600 ms, the motors stop automatically.
6. If one side spins backwards: flip `INVERT_LEFT` / `INVERT_RIGHT` in the sketch (or swap that side's motor wires).
