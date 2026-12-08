/* ==========================================================================
   data.js — all the project content in one place.
   Prices are in BDT and are estimates for the BD market.
   ========================================================================== */
window.DATA = {

  cart: [
    {
      id: 'chassis', name: '4WD Smart Robot Chassis Kit', qty: 1, unit: 1149, was: 1290,
      tag: 'ok', verdict: 'Keep',
      note: 'Includes 4x TT gear motors, wheels, 2 acrylic decks and hardware. The TT motors are rated 3-6 V — that single number drives almost every decision below.'
    },
    {
      id: 'c6', name: 'nanoESP32-C6 Development Board', qty: 1, unit: 920,
      tag: 'ok', verdict: 'Keep',
      note: '3.3 V logic, WiFi 6 + BLE 5.3 + 802.15.4, USB-C. The 5 V pin feeds an onboard LDO — never wire the battery straight to it.'
    },
    {
      id: 'l298', name: 'L298N Dual H-Bridge Motor Driver', qty: 1, unit: 195,
      tag: 'warn', verdict: 'Workable',
      note: '2 A per channel (3 A peak) with a heatsink. Four TT motors in parallel per side can pull ~2.8 A at stall, and the module burns 1.4-2.5 V as heat. Use PWM limiting, and put the heatsink on. Power its 5 V logic pin from the logic buck with the jumper removed - see the Circuit tab.'
    },
    {
      id: 'cell', name: '18650 Li-ion 3.7 V cell', qty: 3, unit: 110,
      tag: 'warn', verdict: 'Need 1 more or go 3S',
      note: 'Three cells = a 3S pack (11.1 V nominal, 12.6 V full). The holder and charger you bought are 4S, so nothing lines up yet. Unmatched cells in series is also a real fire risk — keep them from the same batch.'
    },
    {
      id: 'holder4s', name: '18650 Battery Holder 4S', qty: 1, unit: 100,
      tag: 'bad', verdict: 'Wrong part',
      note: 'Four slots in series. With only 3 cells the string is open circuit and the car reads 0 V. Swap for a 3S holder (or buy a 4th cell and stay 4S).'
    },
    {
      id: 'charger4s', name: '4S 16.8 V Type-C Charging Board 2 A', qty: 1, unit: 150,
      tag: 'bad', verdict: 'Dangerous here',
      note: 'It pushes the pack to 16.8 V. On a 3-cell pack that is 5.6 V per cell. Do not connect it. Also, these boards normally have no cell balancing.'
    },
    {
      id: 'diode', name: 'Diode 1N5408', qty: 1, unit: 9,
      tag: 'info', verdict: 'Optional',
      note: '3 A / 1000 V. Too small for the motor path (stall current is higher). Use it in series with the 5 V buck input for reverse-polarity protection, or leave it out.'
    },
    {
      id: 'caps104', name: '104 Ceramic Capacitors (5 pcs)', qty: 1, unit: 6,
      tag: 'ok', verdict: 'Keep',
      note: 'Solder one 100 nF directly across each motor\'s two terminals. It suppresses brush noise that otherwise resets the ESP32 and corrupts the WiFi link.'
    },
    {
      id: 'cap1000', name: '1000 uF 25 V Electrolytic', qty: 1, unit: 11,
      tag: 'ok', verdict: 'Keep',
      note: 'Mount it across L298N VS/GND as close to the module as possible. It absorbs the current spike every time the motors start or reverse.'
    },
    {
      id: 'cam', name: 'ESP32-CAM', qty: 1, unit: 750, est: true,
      tag: 'warn', verdict: 'Optional / later',
      note: 'Needs a solid 5 V at 300 mA peaks and has no USB — you need a USB-TTL adapter to flash it. For a first RC car, an old Android phone on the car streaming over WiFi is free and much better.'
    }
  ],

  missing: [
    {
      id: 'buck5', name: '5 V 3 A buck converter (MP1584EN)', qty: 1, price: 120, pri: 'blocker',
      why: 'The ESP32-C6 needs 5 V in (it makes its own 3.3 V). With no regulator, the first thing you would do is feed 11-12 V into it and kill it.'
    },
    {
      id: 'buckm', name: 'Adjustable 5 A buck (XL4015) for the motor rail', qty: 1, price: 280, pri: 'blocker',
      why: 'Set it to 7.4 V. The L298N eats 1.4-2.5 V, so the motors then see ~5.5-6 V — exactly their rating. This is what makes 3S safe for 6 V motors.'
    },
    {
      id: 'holder3s', name: '18650 holder, 3S with wire', qty: 1, price: 100, pri: 'blocker',
      why: 'Replaces the 4S holder so your 3 cells actually form a circuit.'
    },
    {
      id: 'bms3s', name: '3S 20 A BMS protection board', qty: 1, price: 180, pri: 'blocker',
      why: 'Over-charge, over-discharge and short protection, and it keeps the three cells balanced. Non-negotiable with loose 18650s.'
    },
    {
      id: 'charger3s', name: '3S 12.6 V charger (or 3S Type-C board with balancing)', qty: 1, price: 350, pri: 'blocker',
      why: 'Replaces the 4S charging board. Charge at 1 A, never unattended.'
    },
    {
      id: 'fuse', name: '5 A blade fuse + inline holder', qty: 1, price: 80, pri: 'safety',
      why: 'Put it on the pack positive, first thing after the BMS. If a motor wire shorts, a fuse is the difference between a dead car and a fire.'
    },
    {
      id: 'switch', name: '10 A rocker switch', qty: 1, price: 45, pri: 'needed',
      why: 'A real power switch, so you stop yanking the battery connector every time.'
    },
    {
      id: 'wires', name: '18 AWG silicone wire + dupont jumpers + XT30 plug', qty: 1, price: 200, pri: 'needed',
      why: 'Motor current does not belong on breadboard jumpers. 18 AWG for battery/motors, dupont for signals.'
    },
    {
      id: 'headers', name: '2.54 mm male headers (to solder to the nano board)', qty: 1, price: 30, pri: 'needed',
      why: 'Most nano boards ship without headers. Solder them before anything else.'
    },
    {
      id: 'usbttl', name: 'USB-TTL adapter (CP2102) — only if you use the ESP32-CAM', qty: 1, price: 180, pri: 'conditional',
      why: 'The ESP32-CAM has no USB port. You need this plus a jumper between GPIO0 and GND to flash it.'
    },
    {
      id: 'divider', name: 'Resistors 100k + 33k (battery voltage sense)', qty: 1, price: 10, pri: 'upgrade',
      why: 'Lets the ESP32 read pack voltage on an ADC pin, so the app can show the battery level and warn before the BMS cuts out.'
    },
    {
      id: 'standoffs', name: 'M3 standoffs, screws, double-sided foam tape', qty: 1, price: 90, pri: 'needed',
      why: 'Nothing should be floating around inside a moving car. The battery and the L298N especially.'
    },
    {
      id: 'tb6612', name: 'TB6612FNG driver (spare / upgrade)', qty: 1, price: 200, pri: 'upgrade',
      why: 'Runs cooler and drops almost no voltage, but only 1.2 A continuous. Keep it for the next version, or use one L298N per side.'
    }
  ],

  parts: {
    battery: {
      title: '3S 18650 pack',
      role: 'The only energy source: 11.1 V nominal, 12.6 V when full, 9.0 V when empty.',
      wires: ['Pack + -> BMS B+ -> fuse -> main switch -> power bus', 'Pack - -> BMS B- -> common ground', 'Balance leads -> BMS (order matters, check the silkscreen)'],
      gotcha: 'Never charge through the discharge port. And never run 4S into 6 V TT motors — they will overheat and die within minutes.'
    },
    switch: {
      title: 'Main switch',
      role: 'Cuts everything, including the ESP32. Put it where you can reach it with the body shell on.',
      wires: ['Fuse output -> switch IN', 'Switch OUT -> power bus +'],
      gotcha: 'Rate it for the full current (10 A is plenty). A tiny signal switch will weld itself closed.'
    },
    fuse: {
      title: '5 A fuse',
      role: 'Last line of defence against a shorted motor wire or a reversed connector.',
      wires: ['BMS P+ -> fuse -> switch'],
      gotcha: 'Put it on the positive lead, as close to the battery as the wiring allows.'
    },
    buckMotor: {
      title: 'Motor buck (5 A adjustable, set ~7.4 V)',
      role: 'Feeds the L298N VS pin. Its whole job is to let you use a 12.6 V pack with 6 V motors.',
      wires: ['IN+ <- power bus', 'IN- -> ground', 'OUT+ -> L298N VS', 'OUT- -> L298N GND'],
      gotcha: 'Set the output with a multimeter BEFORE connecting the L298N. These modules ship at random voltages.'
    },
    buckLogic: {
      title: '5 V buck (3 A)',
      role: 'Feeds the ESP32-C6 5 V pin and, if used, the ESP32-CAM.',
      wires: ['IN+ <- power bus', 'IN- -> ground', 'OUT+ -> C6 5V and CAM 5V', 'OUT- -> ground'],
      gotcha: 'The camera browns out at ~250 mA bursts. Give it its own 470 uF cap at the CAM, or power it from a second 5 V buck.'
    },
    l298: {
      title: 'L298N dual H-bridge',
      role: 'Two channels, each driving two motors in parallel. Direction comes from IN1/IN2, speed from PWM on ENA.',
      wires: ['VS <- motor buck OUT+ (7.4 V)', 'GND -> common ground', 'OUT1/OUT2 -> left pair', 'OUT3/OUT4 -> right pair', 'IN1..IN4 <- ESP32 GPIO', 'ENA/ENB <- ESP32 PWM', '5V pin <- logic buck OUT+ (jumper OFF)'],
      gotcha: 'The 5 V-EN jumper connects the onboard 7805 regulator, which needs at least ~7.5 V on VS to make clean 5 V. At a 7.4 V motor rail it is marginal, so the better wiring is: remove the jumper and feed the module\'s 5 V pin from the logic buck (it only draws ~30 mA). Never leave the jumper in AND feed 5 V into that pin.'
    },
    c6: {
      title: 'ESP32-C6',
      role: 'Reads the control packets, decides direction + PWM, and (optionally) reports battery voltage back to the phone.',
      wires: ['5V pin <- logic buck OUT+', 'GND -> common ground', 'GPIO6 -> ENA', 'GPIO0/1 -> IN1/IN2', 'GPIO2/3 -> IN3/IN4', 'GPIO7 -> ENB', 'GPIO4 <- divider from pack +'],
      gotcha: 'All grounds must be one node: battery, both bucks, L298N, ESP32. A missing ground wire is the #1 reason "the code does nothing".'
    },
    cam: {
      title: 'ESP32-CAM (optional)',
      role: 'Streams MJPEG to the phone over WiFi. Separate chip from the C6, so it only needs 5 V, GND and its own firmware.',
      wires: ['5V -> logic buck OUT+', 'GND -> common ground', 'No signal wires needed — it talks over WiFi'],
      gotcha: 'Do not power it from the C6 3.3 V pin. It needs 5 V and ~300 mA peaks. Also unplug the camera ribbon before flashing if you get boot loops.'
    },
    motor: {
      title: 'TT gear motors (x4)',
      role: 'Each one is a DC motor + gearbox: ~200 RPM at 6 V, stall ~1.4 A.',
      wires: ['M+ / M- -> L298N OUTx', '100 nF across the terminals'],
      gotcha: 'Two motors on one channel must be wired in parallel and mechanically matched. If the car pulls to one side, swap that motor\'s two wires.'
    },
    caps: {
      title: '1000 uF + 4x 100 nF',
      role: 'Decoupling. Electrolytic for the big inrush, ceramics for brush noise.',
      wires: ['1000 uF across L298N VS / GND', '100 nF across each motor'],
      gotcha: 'Electrolytics are polarised — the stripe is negative. Reversed, they vent.'
    }
  },

  pins: [
    { fn: 'ENA (left PWM)', gpio: 'GPIO6', dir: 'out', note: '20 kHz, 8-bit. Above hearing range, so no motor whine.' },
    { fn: 'IN1 / IN2 (left dir)', gpio: 'GPIO0 / GPIO1', dir: 'out', note: 'Also ADC1_CH0/CH1 — free to use as PWM-only outputs.' },
    { fn: 'IN3 / IN4 (right dir)', gpio: 'GPIO2 / GPIO3', dir: 'out', note: '' },
    { fn: 'ENB (right PWM)', gpio: 'GPIO7', dir: 'out', note: '' },
    { fn: 'Battery sense', gpio: 'GPIO4', dir: 'adc', note: '100k / 33k divider -> 3.13 V max at 12.6 V. GPIO4 is a C6 strapping pin; if the board will not boot, move the divider to GPIO5 or skip sensing.' },
    { fn: 'BOOT button', gpio: 'GPIO9', dir: 'in', note: 'Leave alone. Hold it while resetting to enter download mode.' },
    { fn: 'USB D- / D+', gpio: 'GPIO12 / GPIO13', dir: '—', note: 'Wired to the USB-C connector. Do not repurpose.' },
    { fn: 'Avoid at boot', gpio: 'GPIO4, 5, 8, 9, 15', dir: '—', note: 'Strapping pins. Anything holding them high or low at reset can stop the board from booting.' }
  ],

  roadmap: [
    { id: 'p0', title: 'Bench test the electronics (no wheels)', detail: 'Battery -> BMS -> fuse -> switch -> both bucks. Measure 7.4 V and 5.0 V with a multimeter before anything is connected to the ESP32. Then flash a blink sketch.' },
    { id: 'p1', title: 'Spin one motor from a potentiometer', detail: 'Wire ENA to PWM, IN1/IN2 to two GPIOs, one motor on OUT1/OUT2. Confirm forward, reverse and speed control. This is the whole project in miniature.' },
    { id: 'p2', title: 'All four motors, wheels off the ground', detail: 'Both channels, check that left/right turn the correct way. Add the 100 nF caps and the 1000 uF. Watch the L298N temperature.' },
    { id: 'p3', title: 'WiFi control from a laptop first', detail: 'ESP32 as access point, a Python script sending "throttle,steer" over UDP at 20 Hz. Add the 500 ms failsafe so the car stops when packets stop. Test on the bench.' },
    { id: 'p4', title: 'Android app', detail: 'Start with any free UDP sender app to prove the link, then build the Compose D-pad. Same packet format, nothing to change on the car.' },
    { id: 'p5', title: 'First drive + tuning', detail: 'PWM cap, steering gain, deadband. Then add battery telemetry, then a camera. Do not add features until it drives straight.' }
  ],

  checks: [
    'Multimeter reads 7.4 V on the motor rail and 5.0 V on the logic rail',
    'All grounds (battery, bucks, L298N, ESP32, camera) are one node',
    'L298N 5 V jumper left in place, its 5 V pin NOT wired to the ESP32',
    '1000 uF across VS/GND, 100 nF across every motor',
    'Fuse installed on the pack positive',
    'Wheels off the ground: forward / reverse / left / right all correct',
    'Failsafe: kill the app -> car stops within 0.5 s',
    'Battery never below 9.6 V under load (3.2 V per cell)',
    'Nothing can short against the acrylic deck'
  ]
};
