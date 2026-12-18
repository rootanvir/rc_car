/*
  ESP32-C6 Web-Controlled RC Car
  ===========================================================================
  Hardware : ESP32-C6-DevKitC-1  +  1x TB6612FNG  +  4 DC motors
             (2 motors in parallel per channel: Channel A = left side, B = right)

  Wiring (see circuit-connections.md):
    TB6612FNG  ->  ESP32-C6
      VCC   -> 3V3          GND  -> GND          VM -> motor battery + (>= 5V)
      STBY  -> GPIO18       AIN1 -> GPIO0        AIN2 -> GPIO1      PWMA -> GPIO2
      BIN1  -> GPIO3        BIN2 -> GPIO6        PWMB -> GPIO7
    Motors:
      Motor 1 + Motor 2 (left)  -> AO1 (+) / AO2 (-)
      Motor 3 + Motor 4 (right) -> BO1 (+) / BO2 (-)

  How to use:
    1. Upload this sketch (Arduino IDE: board "ESP32C6 Dev Module").
    2. Connect your phone / laptop to WiFi:  ESP32-C6-RC-Car
       Password:  rc-car-1234
    3. Open the browser at:  http://192.168.4.1
    4. Drive with the on-screen buttons (hold to move), keyboard WASD/arrows,
       Space = stop. Use the slider to set the speed.
    (To use your home router instead, set USE_AP_MODE to 0 and fill in the
     STA_SSID / STA_PASS below. The Serial Monitor prints the car's IP.)

  Safety:
    - Failsafe: if no command arrives for FAILSAFE_MS, motors stop by themselves.
    - Motors stay OFF during boot until the driver is initialised.
    - If a side spins the wrong way, flip INVERT_LEFT / INVERT_RIGHT.
  ===========================================================================
*/

#include <WiFi.h>
#include <WebServer.h>
#include <ESPmDNS.h>

// ============================== CONFIG =====================================

// 1 = the car creates its own WiFi hotspot (works anywhere, no router needed)
// 0 = the car joins your home WiFi router (set STA_SSID / STA_PASS)
#define USE_AP_MODE 1

// --- Hotspot (AP) settings, used when USE_AP_MODE = 1 ---
const char *AP_SSID = "wifi";
const char *AP_PASS = "test1234";      // minimum 8 characters

// --- Router (STA) settings, used when USE_AP_MODE = 0 ---
const char *STA_SSID = "YOUR_WIFI_NAME";
const char *STA_PASS = "YOUR_WIFI_PASSWORD";

// --- TB6612FNG pins ---------------------------------------------------------
const uint8_t PIN_AIN1 = 0;     // Channel A (left pair) direction
const uint8_t PIN_AIN2 = 1;
const uint8_t PIN_PWMA = 2;     // Channel A (left pair) speed
const uint8_t PIN_BIN1 = 3;     // Channel B (right pair) direction
const uint8_t PIN_BIN2 = 6;
const uint8_t PIN_PWMB = 7;     // Channel B (right pair) speed
const uint8_t PIN_STBY = 18;    // master enable (HIGH = run)

// If one side spins the wrong way, set its flag to true
const bool INVERT_LEFT  = false;
const bool INVERT_RIGHT = false;

// --- PWM --------------------------------------------------------------------
const uint32_t PWM_FREQ = 20000;   // 20 kHz (TB6612FNG max 100 kHz)
const uint8_t  PWM_RES  = 8;       // 8-bit duty: 0..255

// --- Safety -----------------------------------------------------------------
const uint32_t FAILSAFE_MS = 600;  // stop motors if no command for this long

// ============================== GLOBALS ====================================

WebServer server(80);

int outLeft  = 0;          // last PWM sent (signed, -255..255)
int outRight = 0;
bool driveActive = false;
uint32_t lastCmdMs = 0;

// Forward declaration (the full page is defined at the bottom of this file)
extern const char INDEX_HTML[] PROGMEM;

// ============================== MOTOR CODE =================================

// Drive one TB6612FNG channel with signed speed (-255..255)
//   > 0 : forward (IN1 = H, IN2 = L)
//   < 0 : reverse (IN1 = L, IN2 = H)
//   = 0 : coast   (IN1 = L, IN2 = L)
void setChannel(uint8_t in1, uint8_t in2, uint8_t pwmPin, int speed) {
  if (speed > 0) {
    digitalWrite(in1, HIGH);
    digitalWrite(in2, LOW);
    ledcWrite(pwmPin, speed);
  } else if (speed < 0) {
    digitalWrite(in1, LOW);
    digitalWrite(in2, HIGH);
    ledcWrite(pwmPin, -speed);
  } else {
    digitalWrite(in1, LOW);
    digitalWrite(in2, LOW);
    ledcWrite(pwmPin, 0);
  }
}

void stopMotors() {
  setChannel(PIN_AIN1, PIN_AIN2, PIN_PWMA, 0);
  setChannel(PIN_BIN1, PIN_BIN2, PIN_PWMB, 0);
  outLeft  = 0;
  outRight = 0;
}

// Mix throttle (-100..100) and steering (-100..100, + = right) into
// left / right wheel speeds, then apply them to the driver.
void drive(int throttle, int steer) {
  int left  = throttle + steer;   // turning right -> left wheels faster
  int right = throttle - steer;   // turning right -> right wheels slower
  left  = constrain(left,  -100, 100);
  right = constrain(right, -100, 100);

  if (INVERT_LEFT)  left  = -left;
  if (INVERT_RIGHT) right = -right;

  outLeft  = left  * 255 / 100;
  outRight = right * 255 / 100;

  setChannel(PIN_AIN1, PIN_AIN2, PIN_PWMA, outLeft);
  setChannel(PIN_BIN1, PIN_BIN2, PIN_PWMB, outRight);
}

// ============================== WEB HANDLERS ===============================

void handleRoot() {
  server.send_P(200, "text/html", INDEX_HTML);
}

void handleDrive() {
  if (!server.hasArg("throttle") || !server.hasArg("steer")) {
    server.send(400, "application/json", "{\"ok\":false,\"error\":\"missing throttle/steer\"}");
    return;
  }
  int throttle = constrain((int)server.arg("throttle").toInt(), -100, 100);
  int steer    = constrain((int)server.arg("steer").toInt(),    -100, 100);

  drive(throttle, steer);
  lastCmdMs   = millis();
  driveActive = (throttle != 0 || steer != 0);

  String json = "{\"ok\":true,\"throttle\":" + String(throttle) +
                ",\"steer\":" + String(steer) +
                ",\"left\":" + String(outLeft) +
                ",\"right\":" + String(outRight) + "}";
  server.send(200, "application/json", json);
}

void handleStop() {
  stopMotors();
  driveActive = false;
  server.send(200, "application/json", "{\"ok\":true,\"left\":0,\"right\":0}");
}

void handleStatus() {
  String json = "{\"ok\":true,\"active\":" + String(driveActive ? 1 : 0) +
                ",\"left\":" + String(outLeft) +
                ",\"right\":" + String(outRight) +
                ",\"uptime\":" + String(millis() / 1000) + "}";
  server.send(200, "application/json", json);
}

void handleNotFound() {
  server.send(404, "text/plain", "Not found");
}

// ============================== SETUP ======================================

void setup() {
  Serial.begin(115200);
  delay(300);

  // Keep the driver disabled while we configure everything
  pinMode(PIN_STBY, OUTPUT);
  digitalWrite(PIN_STBY, LOW);

  pinMode(PIN_AIN1, OUTPUT);
  pinMode(PIN_AIN2, OUTPUT);
  pinMode(PIN_BIN1, OUTPUT);
  pinMode(PIN_BIN2, OUTPUT);
  digitalWrite(PIN_AIN1, LOW);
  digitalWrite(PIN_AIN2, LOW);
  digitalWrite(PIN_BIN1, LOW);
  digitalWrite(PIN_BIN2, LOW);

  // PWM channels (LEDC can be routed to any GPIO on the ESP32-C6)
  if (!ledcAttach(PIN_PWMA, PWM_FREQ, PWM_RES)) {
    Serial.println("ERROR: ledcAttach(PWMA) failed");
  }
  if (!ledcAttach(PIN_PWMB, PWM_FREQ, PWM_RES)) {
    Serial.println("ERROR: ledcAttach(PWMB) failed");
  }
  stopMotors();

  // ---------------------------- WiFi --------------------------------------
#if USE_AP_MODE
  WiFi.mode(WIFI_AP);
  if (!WiFi.softAP(AP_SSID, AP_PASS)) {
    Serial.println("ERROR: softAP failed - restarting");
    delay(1500);
    ESP.restart();
  }
  Serial.println();
  Serial.println("=== ESP32-C6 RC Car ===");
  Serial.print("Hotspot : ");
  Serial.println(AP_SSID);
  Serial.print("Password: ");
  Serial.println(AP_PASS);
  Serial.print("Open    : http://");
  Serial.println(WiFi.softAPIP());       // 192.168.4.1
#else
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);                  // lower latency
  WiFi.setAutoReconnect(true);
  WiFi.begin(STA_SSID, STA_PASS);
  Serial.print("Connecting to WiFi");
  uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 20000) {
    delay(400);
    Serial.print(".");
  }
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println();
    Serial.println("ERROR: WiFi connect failed - check STA_SSID / STA_PASS, restarting");
    delay(1500);
    ESP.restart();
  }
  Serial.println();
  Serial.println("=== ESP32-C6 RC Car ===");
  Serial.print("Open    : http://");
  Serial.println(WiFi.localIP());
  if (MDNS.begin("rccar")) {
    MDNS.addService("http", "tcp", 80);
    Serial.println("mDNS    : http://rccar.local");
  }
#endif

  // ---------------------------- Web server --------------------------------
  server.on("/", HTTP_GET, handleRoot);
  server.on("/api/drive", HTTP_GET, handleDrive);
  server.on("/api/stop", HTTP_GET, handleStop);
  server.on("/api/stop", HTTP_POST, handleStop);
  server.on("/api/status", HTTP_GET, handleStatus);
  server.onNotFound(handleNotFound);
  server.begin();

  // Driver is ready - enable it (STBY HIGH)
  stopMotors();
  digitalWrite(PIN_STBY, HIGH);
  driveActive = false;

  Serial.println("Server started. Waiting for commands...");
}

// ============================== LOOP =======================================

void loop() {
  server.handleClient();

  // Failsafe: stop if the controller goes silent (WiFi drop, closed tab, etc.)
  if (driveActive && (uint32_t)(millis() - lastCmdMs) > FAILSAFE_MS) {
    stopMotors();
    driveActive = false;
    Serial.println("Failsafe: no command -> motors stopped");
  }
}

// ============================== WEB PAGE ===================================

const char INDEX_HTML[] PROGMEM = R"rawliteral(<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="theme-color" content="#070b16">
<title>ESP32-C6 RC Car</title>
<style>
:root{
  --bg:#070b16; --card:#101a30; --card2:#16213c; --line:#22304f;
  --text:#e8edf7; --muted:#8d9bb5;
  --cyan:#22d3ee; --green:#34d399; --red:#f43f5e; --amber:#fbbf24;
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;min-height:100%}
body{
  font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;
  color:var(--text);
  background:
    radial-gradient(900px 500px at 50% -15%,#14304d 0%,transparent 60%),
    radial-gradient(700px 400px at 110% 110%,#0f2b2a 0%,transparent 55%),
    var(--bg);
  display:flex;justify-content:center;
  padding:20px 14px 28px;
  -webkit-user-select:none;user-select:none;
}
.wrap{width:100%;max-width:420px}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
h1{margin:0;font-size:22px;letter-spacing:.3px}
h1 span{color:var(--cyan)}
.sub{font-size:11px;color:var(--muted);letter-spacing:.14em;text-transform:uppercase;margin-top:3px}
.pill{display:flex;align-items:center;gap:7px;font-size:12px;font-weight:600;padding:7px 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--muted);transition:.2s}
.pill i{width:8px;height:8px;border-radius:50%;background:var(--amber);box-shadow:0 0 0 4px rgba(251,191,36,.15)}
.pill.on{color:#a7f3d0;border-color:rgba(52,211,153,.35);background:rgba(52,211,153,.08)}
.pill.on i{background:var(--green);box-shadow:0 0 0 4px rgba(52,211,153,.18)}
.pill.off{color:#fecdd3;border-color:rgba(244,63,94,.4);background:rgba(244,63,94,.08)}
.pill.off i{background:var(--red);box-shadow:0 0 0 4px rgba(244,63,94,.18)}
.card{background:linear-gradient(180deg,var(--card2),var(--card));border:1px solid var(--line);border-radius:20px;padding:16px;margin-bottom:14px;box-shadow:0 18px 40px -24px rgba(0,0,0,.9)}
.row{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
.label{font-size:12px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.val{font-size:18px;font-weight:700;color:var(--cyan)}
input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:10px;border-radius:99px;background:#0a1222;border:1px solid var(--line);outline:none;display:block}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:26px;height:26px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#7de8fa,var(--cyan) 60%,#0891b2);border:2px solid #0b1324;box-shadow:0 0 16px rgba(34,211,238,.55);cursor:pointer}
input[type=range]::-moz-range-thumb{width:22px;height:22px;border-radius:50%;background:var(--cyan);border:2px solid #0b1324;box-shadow:0 0 16px rgba(34,211,238,.55);cursor:pointer}
.pad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.pad button{
  aspect-ratio:1/0.84;
  border-radius:18px;
  border:1px solid #2a3a5e;
  background:linear-gradient(180deg,#1d2c4e,#152039);
  color:#dbe6fb;
  font-size:clamp(20px,6.5vw,28px);line-height:1;
  display:flex;align-items:center;justify-content:center;
  cursor:pointer;touch-action:none;
  transition:transform .06s ease,box-shadow .12s ease,border-color .12s ease,background .12s ease;
  box-shadow:0 6px 0 #0a1122,0 12px 20px -12px rgba(0,0,0,.8);
  padding:0;
}
.pad button:hover{border-color:#3b5a94}
.pad button:focus{outline:none}
.pad button.active{
  transform:translateY(2px);
  border-color:var(--cyan);
  background:linear-gradient(180deg,#0e4d5e,#0a3948);
  color:#e6fbff;
  box-shadow:0 0 0 1px rgba(34,211,238,.5),0 0 22px rgba(34,211,238,.45),0 3px 0 #08222c;
}
.pad button.diag{font-size:clamp(17px,5.5vw,23px);color:#a9b9d6}
.pad .stop{
  background:linear-gradient(180deg,#3a1522,#2a0f18);
  border-color:#5b2131;color:#ffb3c1;
  font-size:clamp(16px,5vw,21px);
  box-shadow:0 6px 0 #15060b,0 12px 20px -12px rgba(0,0,0,.8);
}
.pad .stop:active,.pad .stop.active{
  transform:translateY(2px);
  background:linear-gradient(180deg,#7f1d33,#5d1626);
  border-color:var(--red);
  box-shadow:0 0 24px rgba(244,63,94,.5),0 3px 0 #2b0a13;
}
.telemetry{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:8px;margin-top:14px}
.telemetry div{background:#0b1324;border:1px solid var(--line);border-radius:12px;padding:8px 10px;min-width:0}
.telemetry span{display:block;font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-bottom:3px}
.telemetry b{font-size:13px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.hint{margin:4px 2px 0;text-align:center;font-size:11.5px;color:var(--muted);line-height:2}
kbd{font-family:inherit;font-size:10.5px;font-weight:700;padding:2px 6px;margin:0 1px;border-radius:5px;background:#152039;border:1px solid var(--line);border-bottom-width:2px;color:#c8d4ea}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>RC <span>Car</span></h1>
      <div class="sub">ESP32-C6 &middot; TB6612FNG</div>
    </div>
    <div id="pill" class="pill"><i></i><span id="pillText">Connecting&hellip;</span></div>
  </header>

  <section class="card">
    <div class="row">
      <span class="label">Speed</span>
      <span id="speedVal" class="val">70%</span>
    </div>
    <input id="speed" type="range" min="10" max="100" step="5" value="70" aria-label="Speed">
  </section>

  <section class="card">
    <div class="pad">
      <button class="diag" data-thr="1" data-steer="-0.5" aria-label="Forward left">&#8598;</button>
      <button data-thr="1" data-steer="0" aria-label="Forward">&#9650;</button>
      <button class="diag" data-thr="1" data-steer="0.5" aria-label="Forward right">&#8599;</button>
      <button data-thr="0" data-steer="-1" aria-label="Left">&#9664;</button>
      <button class="stop" data-stop aria-label="Stop">&#9632;</button>
      <button data-thr="0" data-steer="1" aria-label="Right">&#9654;</button>
      <button class="diag" data-thr="-1" data-steer="-0.5" aria-label="Backward left">&#8601;</button>
      <button data-thr="-1" data-steer="0" aria-label="Backward">&#9660;</button>
      <button class="diag" data-thr="-1" data-steer="0.5" aria-label="Backward right">&#8600;</button>
    </div>
    <div class="telemetry">
      <div><span>Direction</span><b id="dir">Stopped</b></div>
      <div><span>Left PWM</span><b id="outL">0</b></div>
      <div><span>Right PWM</span><b id="outR">0</b></div>
    </div>
  </section>

  <p class="hint">Hold a button to drive &middot; <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows &middot; <kbd>Space</kbd> = stop</p>
</div>

<script>
(function () {
  'use strict';

  var pill = document.getElementById('pill');
  var pillText = document.getElementById('pillText');
  var speedEl = document.getElementById('speed');
  var speedVal = document.getElementById('speedVal');
  var dirEl = document.getElementById('dir');
  var outL = document.getElementById('outL');
  var outR = document.getElementById('outR');

  var speed = +speedEl.value;          // percent, 10..100
  var cmd = { throttle: 0, steer: 0 }; // -100..100
  var wantStop = false;
  var stopDirty = false;
  var inflight = false;
  var held = null;
  var keys = {};

  function dirText(t, s) {
    if (!t && !s) return 'Stopped';
    var d = t > 0 ? 'Forward' : (t < 0 ? 'Reverse' : '');
    if (s > 0) d = d ? d + ' + Right' : 'Spin Right';
    else if (s < 0) d = d ? d + ' + Left' : 'Spin Left';
    return d;
  }

  function fmt(v) { return (v > 0 ? '+' : '') + v; }

  function showOut(j) {
    if (typeof j.left === 'number') outL.textContent = fmt(j.left);
    if (typeof j.right === 'number') outR.textContent = fmt(j.right);
  }

  function setOnline(ok) {
    pill.classList.toggle('on', ok);
    pill.classList.toggle('off', !ok);
    pillText.textContent = ok ? 'Online' : 'Offline';
  }

  function setStop() {
    cmd.throttle = 0;
    cmd.steer = 0;
    wantStop = true;
    stopDirty = true;
    dirEl.textContent = 'Stopped';
  }

  function stopAll() {
    if (held) held.classList.remove('active');
    held = null;
    keys = {};
    setStop();
  }

  function applyBtn(btn) {
    var thr = parseFloat(btn.dataset.thr || '0');
    var st = parseFloat(btn.dataset.steer || '0');
    cmd.throttle = thr * speed;
    cmd.steer = st * speed;
    wantStop = false;
    dirEl.textContent = dirText(cmd.throttle, cmd.steer);
  }

  function applyKeys() {
    var t = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    var s = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (!t && !s) { stopAll(); return; }
    if (t && s) s *= 0.5;               // diagonal: gentler steering
    cmd.throttle = t * speed;
    cmd.steer = s * speed;
    wantStop = false;
    dirEl.textContent = dirText(cmd.throttle, cmd.steer);
  }

  /* ---------- D-pad (touch / mouse) ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('.pad button'), function (btn) {
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (btn.hasAttribute('data-stop')) { stopAll(); return; }
      try { btn.setPointerCapture(e.pointerId); } catch (err) {}
      held = btn;
      btn.classList.add('active');
      applyBtn(btn);
    });
    function release() {
      if (held === btn) stopAll();
    }
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  });

  /* ---------- Keyboard ---------- */
  var KEYMAP = {
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right'
  };

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space') { e.preventDefault(); stopAll(); return; }
    var k = KEYMAP[e.code];
    if (!k) return;
    e.preventDefault();
    if (held) return;
    keys[k] = true;
    applyKeys();
  });

  window.addEventListener('keyup', function (e) {
    var k = KEYMAP[e.code];
    if (!k) return;
    delete keys[k];
    if (held) return;
    if (Object.keys(keys).length === 0) stopAll();
    else applyKeys();
  });

  window.addEventListener('blur', stopAll);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) stopAll();
  });
  window.addEventListener('pagehide', function () {
    try { navigator.sendBeacon('/api/stop'); } catch (err) {}
  });

  /* ---------- Speed slider ---------- */
  speedEl.addEventListener('input', function () {
    speed = +speedEl.value;
    speedVal.textContent = speed + '%';
    if (held) applyBtn(held);
    else if (Object.keys(keys).length) applyKeys();
  });

  /* ---------- Network ---------- */
  function req(url, opts) {
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, 900);
    var o = opts || {};
    o.signal = ctl.signal;
    o.cache = 'no-store';
    return fetch(url, o).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).finally(function () { clearTimeout(timer); });
  }

  // Main command loop: resend while driving, send one stop when needed
  setInterval(function () {
    if (inflight) return;
    if (wantStop) {
      if (!stopDirty) return;
      inflight = true;
      req('/api/stop', { method: 'POST' }).then(function (j) {
        stopDirty = false;
        showOut(j);
        setOnline(true);
      }).catch(function () {
        setOnline(false);
      }).finally(function () { inflight = false; });
      return;
    }
    inflight = true;
    var url = '/api/drive?throttle=' + Math.round(cmd.throttle) +
              '&steer=' + Math.round(cmd.steer);
    req(url).then(function (j) {
      showOut(j);
      setOnline(true);
    }).catch(function () {
      setOnline(false);
    }).finally(function () { inflight = false; });
  }, 80);

  // Link status poll while idle
  function poll() {
    if (inflight) return;
    req('/api/status').then(function () {
      setOnline(true);
    }).catch(function () {
      setOnline(false);
    });
  }
  poll();
  setInterval(poll, 1500);
})();
</script>
</body>
</html>
)rawliteral";
