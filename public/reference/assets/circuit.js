/* ==========================================================================
   circuit.js — interactive schematic of the whole power + signal chain.
   Pure SVG built from strings; one update() call per frame drives the
   current-flow animation and the live voltage/current labels.
   ========================================================================== */
(function () {
  'use strict';

  var W = 1080, H = 640;
  var flows = [];
  var els = {};
  var built = false;

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  function path(pts) {
    return 'M' + pts.map(function (p) { return p[0] + ' ' + p[1]; }).join(' L');
  }

  function wire(pts, cls) {
    return '<path class="' + cls + '" d="' + path(pts) + '" pathLength="100"/>';
  }

  function flow(pts, key, rate) {
    return '<path class="flow" data-flow="' + key + '" d="' + path(pts) + '"/>';
  }

  function box(id, x, y, w, h, extra) {
    return '<g class="part" data-part="' + id + '">'
      + '<rect class="box" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="9"'
      + (extra || '') + '/></g>';
  }

  function txt(x, y, s, cls, anchor, size) {
    return '<text x="' + x + '" y="' + y + '"'
      + (cls ? ' class="' + cls + '"' : '')
      + (anchor ? ' text-anchor="' + anchor + '"' : '')
      + (size ? ' font-size="' + size + '"' : '')
      + '>' + esc(s) + '</text>';
  }

  /* a clickable box that contains text lines */
  function part(id, x, y, w, h, lines, opts) {
    opts = opts || {};
    var s = '<g class="part" data-part="' + id + '">'
      + '<rect class="box" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="9"'
      + (opts.dash ? ' stroke-dasharray="5 5"' : '')
      + (opts.stroke ? ' stroke="' + opts.stroke + '"' : '') + '/>';
    lines.forEach(function (ln) {
      s += txt(x + w / 2, y + ln[1], ln[0], ln[2] || '', 'middle');
    });
    s += '</g>';
    return s;
  }

  function build(host) {
    if (built) return;
    built = true;
    flows = [];

    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="RC car wiring schematic">';

    /* ---------- title strip ---------- */
    s += txt(24, 28, 'POWER + CONTROL CHAIN', 'tag', 'start');

    /* ---------- ground bus ---------- */
    s += wire([[176, 360], [176, 604]], 'wire-g');
    s += wire([[176, 604], [1010, 604]], 'wire-g');
    [[500, 604], [560, 604], [748, 604], [800, 604], [860, 604]].forEach(function (p) {
      s += '<circle class="node" cx="' + p[0] + '" cy="' + p[1] + '" r="2.6"/>';
    });
    s += txt(1000, 596, 'COMMON GND', 'tag', 'end');

    /* ---------- battery -> fuse -> switch -> bus ---------- */
    s += wire([[176, 236], [212, 236]], 'wire-p');
    s += wire([[260, 236], [288, 236]], 'wire-p');
    s += wire([[342, 236], [390, 236]], 'wire-p');
    s += wire([[390, 236], [390, 160]], 'wire-p');
    s += wire([[390, 236], [390, 604]], 'wire-p');
    s += wire([[390, 160], [440, 160]], 'wire-p');
    s += wire([[390, 340], [440, 340]], 'wire-5');
    [[390, 236], [390, 160], [390, 340]].forEach(function (p) {
      s += '<circle class="node" cx="' + p[0] + '" cy="' + p[1] + '" r="3"/>';
    });
    s += '<circle cx="390" cy="604" r="3" fill="#46586b"/>';

    /* flow: pack main */
    s += flow([[176, 236], [212, 236]], 'pack', 1);
    s += flow([[260, 236], [288, 236]], 'pack', 1);
    s += flow([[342, 236], [390, 236], [390, 160]], 'pack', 1);

    /* ---------- motor rail ---------- */
    s += wire([[630, 160], [690, 160]], 'wire-p');
    s += flow([[630, 160], [690, 160]], 'rail', 1);
    s += flow([[390, 160], [440, 160]], 'rail', 1);

    s += wire([[690, 420], [676, 420], [676, 296], [790, 296], [790, 276]], 'wire-s');
    s += txt(700, 318, '5 control lines · 20 kHz PWM + DIR', 'tag', 'start', 9);

    /* ---------- L298N outputs ---------- */
    var ys = [100, 146, 192, 238];
    ys.forEach(function (y) {
      s += wire([[890, y], [946, y]], 'wire-p');
    });
    s += flow([[890, 100], [946, 100]], 'motors', 1);
    s += flow([[890, 146], [946, 146]], 'motors', 1);
    s += flow([[890, 192], [946, 192]], 'motors', 1);
    s += flow([[890, 238], [946, 238]], 'motors', 1);

    /* ---------- 5V rail ---------- */
    s += wire([[630, 340], [662, 340]], 'wire-5');
    s += wire([[662, 340], [662, 240], [690, 240]], 'wire-5');
    s += wire([[662, 340], [662, 388], [690, 388]], 'wire-5');
    s += '<circle class="node" cx="662" cy="340" r="3"/>';
    s += txt(656, 234, '5 V logic', 'tag', 'end');
    s += flow([[390, 340], [440, 340]], 'logic', 1);
    s += flow([[630, 340], [662, 340], [662, 388], [690, 388]], 'logic', 1);
    s += wire([[748, 448], [748, 486]], 'wire-5');

    /* ---------- ground drops ---------- */
    [[500, 220], [560, 400], [730, 276], [790, 448], [860, 582]].forEach(function (p) {
      s += wire([[p[0], p[1]], [p[0], 604]], 'wire-g');
    });

    /* ================= component bodies ================= */
    s += part('battery', 26, 170, 150, 190, [
      ['3S 18650', 34, 'big'],
      ['11.1 V · 2.6 Ah', 56, 't2'],
      ['via 3S BMS', 74, 't2']
    ]);
    /* cell glyphs inside battery */
    [0, 1, 2].forEach(function (i) {
      s += '<rect x="' + (54 + i * 32) + '" y="290" width="24" height="40" rx="4" fill="#1b2836" stroke="#3a4f64"/>'
        + '<rect x="' + (54 + i * 32) + '" y="290" width="24" height="12" rx="4" fill="#2a3b4d"/>';
    });
    s += txt(26 + 75, 152, 'BATTERY', 't2', 'middle');
    s += txt(184, 232, '+', 'tag', 'start');
    s += txt(184, 366, '−', 'tag', 'start');

    s += part('fuse', 212, 212, 48, 48, [['F1', 31, 'big'], ['5 A', 43, 't2']]);
    s += part('switch', 288, 212, 54, 48, [['SW', 30, 'big'], ['10 A', 43, 't2']]);

    s += part('buckMotor', 440, 100, 190, 120, [
      ['MOTOR BUCK', 26, 't2'],
      ['XL4015 · 5 A', 44, 't2'],
      ['7.4 V', 86, 'big'],
      ['set with a meter', 104, 't2']
    ]);
    s += part('buckLogic', 440, 280, 190, 120, [
      ['LOGIC BUCK', 26, 't2'],
      ['MP1584 · 3 A', 44, 't2'],
      ['5.0 V', 86, 'big'],
      ['feeds C6 + CAM', 104, 't2']
    ]);

    s += part('l298', 690, 86, 200, 190, [
      ['L298N', 34, 'big'],
      ['dual H-bridge', 52, 't2'],
      ['2 A / channel · 1.4–2.5 V drop', 68, 't2'],
      ['OUT1  OUT2  OUT3  OUT4', 160, 't2']
    ]);
    /* heatsink glyph */
    for (var i = 0; i < 6; i++) {
      s += '<rect x="' + (720 + i * 22) + '" y="90" width="10" height="16" rx="2" fill="#26363f"/>';
    }
    s += txt(712, 190, 'IN1..IN4 · ENA/ENB', 'tag', 'start');

    s += part('c6', 690, 330, 200, 118, [
      ['ESP32-C6', 34, 'big'],
      ['WiFi 6 · BLE 5.3', 52, 't2'],
      ['3.3 V logic · 5 V in', 68, 't2']
    ]);
    s += txt(712, 424, 'GPIO6 · 0/1 · 2/3 · 7', 'tag', 'start');

    s += part('cam', 690, 486, 200, 96, [
      ['ESP32-CAM', 34, 'big'],
      ['optional · 5 V / 300 mA', 52, 't2']
    ], { dash: true });

    ys.forEach(function (y, i) {
      s += part('motor', 946, y - 19, 110, 38, [
        ['M' + (i + 1), 18, 'big'],
        ['TT 6 V', 32, 't2']
      ]);
    });

    /* ---------- live labels ---------- */
    s += '<text id="lblPackV" class="volt" x="26" y="404">11.1 V</text>';
    s += '<text id="lblPackA" class="cur" x="26" y="420">0.0 A draw</text>';
    s += '<text id="lblRail" class="volt" x="440" y="248">7.4 V → L298N</text>';
    s += '<text id="lblMot" class="cur" x="946" y="276">0.0 A motors</text>';
    s += '<text id="lblTemp" class="cur" x="946" y="294">L298N 24 °C</text>';

    /* ---------- warnings printed on the schematic ---------- */
    s += '<g id="warnPair">'
      + '<text class="cur" x="212" y="288" font-size="9">DO NOT USE the 4S charger</text>'
      + '<text class="cur" x="212" y="300" font-size="9">on a 3-cell pack</text>'
      + '</g>';

    s += '</svg>';
    host.innerHTML = s;

    els = {
      packV: host.querySelector('#lblPackV'),
      packA: host.querySelector('#lblPackA'),
      rail: host.querySelector('#lblRail'),
      mot: host.querySelector('#lblMot'),
      temp: host.querySelector('#lblTemp'),
      warn: host.querySelector('#warnPair')
    };
    flows = [].slice.call(host.querySelectorAll('.flow')).map(function (el) {
      return { el: el, key: el.getAttribute('data-flow'), off: 0 };
    });
  }

  var offsets = { pack: 0, rail: 0, motors: 0, logic: 0 };

  function update(st, on, dt) {
    dt = Math.min(dt || 0.016, 0.05);
    if (!els.packV) return;

    var ip = st.iPack || 0;
    var im = (st.iMotorL || 0) + (st.iMotorR || 0);
    var iRail = st.vRail > 0.2 ? (st.pMotor + st.pLoss) / st.vRail : 0;

    els.packV.textContent = st.vPack.toFixed(2) + ' V';
    els.packA.textContent = ip.toFixed(2) + ' A draw';
    els.rail.textContent = st.vRail.toFixed(1) + ' V → L298N';
    els.mot.textContent = iRail.toFixed(2) + ' A motors';
    els.temp.textContent = 'L298N ' + Math.round(st.temp) + ' °C';
    els.temp.setAttribute('fill', st.temp > 70 ? '#ff7b7b' : st.temp > 55 ? '#f5b544' : '#8fe8d8');
    els.warn.style.opacity = on ? 1 : 0.25;

    var speed = { pack: 26 + ip * 55, rail: 26 + iRail * 45, motors: 26 + im * 20, logic: 8 };
    var opacity = {
      pack: on ? Math.min(1, 0.22 + ip * 0.5) : 0,
      rail: on ? Math.min(1, 0.22 + iRail * 0.4) : 0,
      motors: on ? Math.min(1, 0.18 + im * 0.25) : 0,
      logic: on ? 0.5 : 0
    };

    flows.forEach(function (f) {
      if (!on) { f.el.style.opacity = 0; return; }
      offsets[f.key] -= speed[f.key] * dt;
      f.el.style.strokeDashoffset = offsets[f.key].toFixed(1);
      f.el.style.opacity = opacity[f.key].toFixed(2);
    });
  }

  function select(partId) {
    var svg = document.querySelector('#svgHost svg');
    if (!svg) return;
    [].slice.call(svg.querySelectorAll('.part.sel')).forEach(function (n) { n.classList.remove('sel'); });
    if (partId) {
      [].slice.call(svg.querySelectorAll('.part[data-part="' + partId + '"]')).forEach(function (n) {
        n.classList.add('sel');
      });
    }
  }

  window.Circuit = { build: build, update: update, select: select };
})();
