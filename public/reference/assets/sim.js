/* ==========================================================================
   sim.js — behavioural model of the car: battery, bucks, L298N, TT motors
   and skid-steer kinematics. Not SPICE: it is tuned to teach the right
   intuitions (voltage drop, current spikes, runtime, heat) at 60 fps.
   ========================================================================== */
(function () {
  'use strict';

  var DEFAULTS = {
    cellsS: 3,
    cellsP: 1,
    cellAh: 2.6,
    cellIR: 0.045,      // ohm per cell
    rail: 'buck',       // 'buck' -> L298N fed from a DC-DC; 'direct' -> fed from the pack
    motorVset: 7.4,     // buck output voltage
    pwmCap: 100,        // % of max duty you allow (protection / tuning)
    logicMa: 120,       // ESP32-C6 average
    camMa: 250,
    hasCam: true,
    wheelD: 0.065,      // 65 mm TT wheel
    track: 0.135,       // distance between left and right wheels
    pwmHz: 20000
  };

  var MOTOR_RPM_AT_6V = 200;
  var MOTOR_STALL_6V = 1.4;   // A per motor
  var MOTOR_FREE_6V = 0.13;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function CarSim(cfg) {
    this.cfg = Object.assign({}, DEFAULTS, cfg || {});
    this.reset();
  }

  CarSim.prototype.reset = function () {
    this.x = 0; this.y = 0; this.h = -Math.PI / 2;
    this.v = 0; this.soc = 1; this.temp = 24; this.time = 0;
    this.dist = 0; this.trail = []; this.trailT = 0;
    this.iPack = 0; this.sideAvg = 0; this.vPack = 11.1; this.vMot = 5.6;
    this.stallT = 0;
    this.input = { throttle: 0, steer: 0 };
    this.state = {
      throttle: 0, steer: 0, speed: 0, yaw: 0,
      dutyL: 0, dutyR: 0, rpmL: 0, rpmR: 0,
      vPack: 11.1, vRail: 7.4, vMot: 5.6, drop: 1.8,
      iMotorL: 0, iMotorR: 0, iPack: 0, pMotor: 0, pLoss: 0,
      soc: 1, runtimeMin: Infinity, temp: 24,
      vMax: 0.6, stalled: false, cutoff: false,
      ch: { L: { in1: 0, in2: 0, duty: 0 }, R: { in1: 0, in2: 0, duty: 0 } }
    };
  };

  CarSim.prototype.setConfig = function (patch) {
    Object.assign(this.cfg, patch);
    this.iPack = 0; // let the electrical model settle from a clean state
  };

  CarSim.prototype.step = function (dt, input) {
    dt = clamp(dt || 0, 0, 0.05);
    var c = this.cfg;
    var t = clamp((input && input.throttle) || 0, -1, 1);
    var s = clamp((input && input.steer) || 0, -1, 1);
    if (Math.abs(t) < 0.04) t = 0;
    if (Math.abs(s) < 0.04) s = 0;

    /* ---- pack ---- */
    var vFull = 4.2 * c.cellsS;
    var vEmpty = 3.15 * c.cellsS;
    var capAh = c.cellAh * c.cellsP;
    var rInt = c.cellIR * c.cellsS / c.cellsP;
    var vPack = vFull - (vFull - vEmpty) * (1 - this.soc) - this.iPack * rInt;
    vPack = Math.max(vPack, 0.5);
    this.vPack = vPack;

    /* ---- motor rail & drive voltage ---- */
    var vRail = (c.rail === 'buck') ? c.motorVset : vPack;
    var drop = clamp(1.35 + 0.42 * this.sideAvg, 1.35, 3.4);
    var vMot = Math.max(0, vRail - drop);

    var dutyMax = clamp(c.pwmCap, 5, 100) / 100;
    var vMax = MOTOR_RPM_AT_6V * (vMot / 6) / 60 * Math.PI * c.wheelD * dutyMax;
    vMax = Math.max(vMax, 0.02);
    if (this.soc <= 0.001) vMax = 0; // BMS cut-off

    /* ---- target + longitudinal motion ---- */
    var target = t * vMax;
    var err = target - this.v;
    var sameDir = (this.v === 0) || (Math.sign(err) === Math.sign(this.v));
    var tau = sameDir ? 0.22 : 0.13;
    this.v += err * Math.min(1, dt / tau);

    /* ---- yaw (skid steer) ---- */
    var spdRatio = Math.min(Math.abs(this.v) / vMax, 1);
    if (this.soc <= 0.001) spdRatio = 0;
    var yawGain = 1.15 + 1.55 * spdRatio;
    var yaw = s * yawGain * (this.v < -0.02 ? -1 : 1);
    yaw = clamp(yaw, -3.2, 3.2);
    if (Math.abs(this.v) < 0.005 && t === 0) yaw = s * 1.05; // pivot in place
    this.h += yaw * dt;

    /* ---- per-wheel speeds ---- */
    var vL = this.v - yaw * c.track / 2;
    var vR = this.v + yaw * c.track / 2;

    /* ---- what the firmware actually commands (same maths as drive()) ---- */
    var cmdL = clamp(t - s * 0.8, -1, 1);
    var cmdR = clamp(t + s * 0.8, -1, 1);
    var tL = cmdL * vMax, tR = cmdR * vMax;

    /* ---- motor currents: I = I_free + load * (I_stall - I_free) ---- */
    var iStall = MOTOR_STALL_6V * (vMot / 6);
    var iFree = MOTOR_FREE_6V * Math.max(vMot / 6, 0.2);
    function motorI(vWheel, vTarget) {
      var load = 0.07
        + 0.62 * Math.abs(vTarget - vWheel) / Math.max(vMax, 0.05)
        + 0.28 * Math.abs(vWheel) / Math.max(vMax, 0.05);
      load = clamp(load, 0, 1);
      return iFree + load * (iStall - iFree);
    }
    var iM_L = motorI(vL, tL), iM_R = motorI(vR, tR);
    var iL = iM_L * 2, iR = iM_R * 2;          // two motors per channel
    this.sideAvg = (iL + iR) / 2;

    /* ---- power + pack current ---- */
    var dutyL = Math.abs(cmdL);
    var dutyR = Math.abs(cmdR);
    var pMotor = vMot * dutyMax * ((dutyL * iL) + (dutyR * iR));
    var pLoss = (iL + iR) * drop;
    var pRail = pMotor + pLoss;
    var iRail = pRail / Math.max(vRail, 0.2);

    var iBattMotor = (c.rail === 'buck')
      ? pRail / (vPack * 0.88)
      : iRail;
    var logicW = (c.logicMa + (c.hasCam ? c.camMa : 0)) / 1000 * 5;
    var iBattLogic = logicW / (vPack * 0.85);
    this.iPack = Math.max(0, iBattMotor + iBattLogic);

    /* ---- battery state ---- */
    if (this.iPack > 0.001) {
      this.soc = clamp(this.soc - this.iPack * dt / (3600 * capAh), 0, 1);
    }

    /* ---- L298N temperature (first order, rough) ---- */
    var tTarget = 24 + pLoss * 5.2;
    this.temp += (tTarget - this.temp) * Math.min(1, dt / 22);

    /* ---- pose ---- */
    this.x += Math.cos(this.h) * this.v * dt;
    this.y += Math.sin(this.h) * this.v * dt;
    this.dist += Math.abs(this.v) * dt;
    this.time += dt;

    this.trailT += dt;
    if (this.trailT > 0.07) {
      this.trailT = 0;
      this.trail.push({ x: this.x, y: this.y, h: this.h });
      if (this.trail.length > 90) this.trail.shift();
    }

    /* ---- publish ---- */
    var st = this.state;
    st.throttle = t; st.steer = s;
    st.speed = this.v; st.yaw = yaw;
    st.dutyL = dutyL; st.dutyR = dutyR;
    st.rpmL = Math.abs(vL) / (Math.PI * c.wheelD) * 60;
    st.rpmR = Math.abs(vR) / (Math.PI * c.wheelD) * 60;
    st.vPack = vPack; st.vRail = vRail; st.vMot = vMot; st.drop = drop;
    st.iMotorL = iL; st.iMotorR = iR; st.iPack = this.iPack;
    st.pMotor = pMotor; st.pLoss = pLoss;
    st.soc = this.soc;
    st.runtimeMin = this.iPack > 0.05 ? (this.soc * capAh / this.iPack) * 60 : Infinity;
    st.temp = this.temp;
    st.vMax = vMax;
    st.cutoff = this.soc <= 0.001;
    var blocked = Math.abs(this.v) < 0.03 && Math.abs(t) > 0.45 && this.iPack > 2.0 && vMax > 0.05;
    this.stallT = blocked ? this.stallT + dt : 0;

    st.stalled = this.stallT > 0.7;
    st.ch.L = {
      in1: tL > 0.001 ? 1 : 0,
      in2: tL < -0.001 ? 1 : 0,
      duty: Math.round(dutyL * dutyMax * 255)
    };
    st.ch.R = {
      in1: tR > 0.001 ? 1 : 0,
      in2: tR < -0.001 ? 1 : 0,
      duty: Math.round(dutyR * dutyMax * 255)
    };
    return st;
  };

  CarSim.prototype.verdict = function () {
    var c = this.cfg;
    var vRail = (c.rail === 'buck') ? c.motorVset : 4.2 * c.cellsS;
    var vMot = vRail - 1.8;
    if (c.cellsS === 4 && c.rail === 'direct') {
      return { level: 'bad', text: '4S straight into 6 V motors: about 14 V per motor. They will overheat within minutes. Use a buck set to ~7.4 V.' };
    }
    if (c.rail === 'direct' && c.cellsS >= 3) {
      return { level: 'warn', text: 'Running the motors straight off a ' + c.cellsS + 'S pack means they see about ' + vMot.toFixed(1) + ' V. Safe only if you cap PWM at about ' + Math.round(6 / vMot * 100) + '%.' };
    }
    if (vMot > 6.6) {
      return { level: 'warn', text: 'Motor rail gives about ' + vMot.toFixed(1) + ' V at the motors — a bit above the 6 V rating. Cap the PWM or lower the buck.' };
    }
    if (vMot < 3.4) {
      return { level: 'warn', text: 'Only about ' + vMot.toFixed(1) + ' V reaches the motors (L298N drop). Expect a slow car. Set the buck to ~7.4 V.' };
    }
    return { level: 'good', text: 'About ' + vMot.toFixed(1) + ' V at the motors — right in the TT motor sweet spot.' };
  };

  window.CarSim = CarSim;
  window.SIM_DEFAULTS = DEFAULTS;
})();
