/* ==========================================================================
   app.js — UI wiring, canvas renderer, controls, persistence.
   ========================================================================== */
(function () {
  'use strict';

  var LS_KEY = 'rcCarLab.v1';
  var store = { bought: {}, checks: {}, roadmap: {}, cfg: null };
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (raw) store = Object.assign(store, JSON.parse(raw));
  } catch (e) { /* private mode */ }

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch (e) {}
  }

  var sim = new CarSim(store.cfg || {});
  var powerOn = true;
  var filter = 'all';
  var keys = { up: false, down: false, left: false, right: false };
  var smooth = { throttle: 0, steer: 0 };

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }

  /* ======================================================================
     VIEW NAVIGATION
     ====================================================================== */
  function go(view) {
    if (!document.getElementById('view-' + view)) view = 'build';
    $$('.rail button').forEach(function (b) { b.classList.toggle('active', b.dataset.view === view); });
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + view); });
    if (view === 'circuit') Circuit.build($('#svgHost'));
    if (view === 'sim') sizeCanvas();
    if (window.history && history.replaceState) {
      try { history.replaceState(null, '', '#' + view); } catch (e) { /* file:// in some browsers */ }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ======================================================================
     BUILD CHECK
     ====================================================================== */
  function money(n) { return 'BDT ' + n.toLocaleString('en-US'); }

  function renderSummary() {
    var cart = DATA.cart;
    var spend = cart.reduce(function (a, p) { return a + p.unit * p.qty; }, 0);
    var extras = DATA.missing.reduce(function (a, p) { return a + p.price * p.qty; }, 0);
    var blockers = DATA.missing.filter(function (m) { return m.pri === 'blocker'; }).length;
    var issues = cart.filter(function (p) { return p.tag === 'bad' || p.tag === 'warn'; }).length;

    $('#summaryCards').innerHTML = ''
      + card('acc', 'Parts in cart', cart.length, money(spend))
      + card('bad', 'Must-buy fixes', blockers, 'nothing works without these')
      + card('warn', 'Cart issues', issues, 'wrong or marginal parts')
      + card('good', 'To finish the build', money(extras), 'estimated extra spend');
  }

  function card(cls, k, v, s) {
    return '<div class="card ' + cls + '"><div class="k">' + k + '</div><div class="v">' + v
      + '</div><div class="s">' + s + '</div></div>';
  }

  function renderCart() {
    var rows = DATA.cart.filter(function (p) {
      return filter === 'all' || p.tag === 'bad' || p.tag === 'warn';
    }).map(function (p) {
      var bought = !!store.bought[p.id];
      var cls = (p.tag === 'bad' ? 'rowbad ' : '') + (bought ? 'done' : '');
      return '<tr class="' + cls + '">'
        + '<td style="width:28px"><input class="chk" type="checkbox" data-buy="' + p.id + '"' + (bought ? ' checked' : '') + '></td>'
        + '<td><span class="name">' + p.name + '</span>'
        + '<span class="sub">' + p.note + '</span></td>'
        + '<td class="num qn">' + p.qty + '</td>'
        + '<td class="num">' + money(p.unit) + (p.est ? ' <span class="qn">est</span>' : '') + '</td>'
        + '<td><span class="badge b-' + p.tag + '">' + p.verdict + '</span></td>'
        + '</tr>';
    }).join('');

    $('#cartTable').innerHTML = '<table class="tbl"><thead><tr>'
      + '<th></th><th>Part</th><th class="num">Qty</th><th class="num">Unit</th><th>Verdict</th>'
      + '</tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function renderMissing() {
    var order = { blocker: 0, safety: 1, needed: 2, conditional: 3, upgrade: 4 };
    var list = DATA.missing.slice().sort(function (a, b) { return order[a.pri] - order[b.pri]; });
    var total = list.reduce(function (a, p) { return a + p.price * p.qty; }, 0);

    $('#missingTable').innerHTML = '<table class="tbl"><thead><tr>'
      + '<th></th><th>Part</th><th class="num">Est.</th><th>Why</th>'
      + '</tr></thead><tbody>'
      + list.map(function (p) {
        var bought = !!store.bought[p.id];
        return '<tr class="' + (bought ? 'done' : '') + (p.pri === 'blocker' ? ' rowbad' : '') + '">'
          + '<td style="width:28px"><input class="chk" type="checkbox" data-buy="' + p.id + '"' + (bought ? ' checked' : '') + '></td>'
          + '<td><span class="name">' + p.name + '</span>'
          + '<span class="sub"><span class="badge b-' + p.pri + '">' + p.pri + '</span></span></td>'
          + '<td class="num">' + money(p.price) + '</td>'
          + '<td class="sub" style="display:table-cell">' + p.why + '</td>'
          + '</tr>';
      }).join('')
      + '<tr><td></td><td style="text-align:right"><b>Estimated total</b></td><td class="tot">' + money(total) + '</td><td></td></tr>'
      + '</tbody></table>';
  }

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.dataset && t.dataset.buy) {
      store.bought[t.dataset.buy] = t.checked;
      save();
      renderCart(); renderMissing();
    }
    if (t.dataset && t.dataset.check) {
      store.checks[t.dataset.check] = t.checked;
      save();
      t.closest('li').classList.toggle('on', t.checked);
    }
    if (t.dataset && t.dataset.step) {
      store.roadmap[t.dataset.step] = t.checked;
      save();
      t.closest('li').classList.toggle('done', t.checked);
    }
  });

  /* ======================================================================
     CIRCUIT
     ====================================================================== */
  function showPart(id) {
    var p = DATA.parts[id];
    var host = $('#partInfo');
    if (!p) {
      host.innerHTML = '<div class="empty">Click any block in the schematic to see what it does, how it is wired and what usually goes wrong.</div>';
      return;
    }
    host.innerHTML = '<h4>' + p.title + '</h4>'
      + '<p class="role">' + p.role + '</p>'
      + '<div class="lab">Connections</div><ul>'
      + p.wires.map(function (w) { return '<li>' + w + '</li>'; }).join('')
      + '</ul><div class="warnbox"><b>Watch out:</b> ' + p.gotcha + '</div>';
    Circuit.select(id);
  }

  /* ======================================================================
     SIMULATOR
     ====================================================================== */
  var canvas, ctx, cw = 0, chh = 0, lastW = 0;

  function sizeCanvas() {
    if (!canvas) return;
    var wrap = $('#stageWrap');
    var w = wrap.clientWidth;
    if (!w) return;
    if (Math.abs(w - lastW) < 2 && canvas.width) return;
    lastW = w;
    var h = Math.max(300, Math.min(460, Math.round(w * 0.56)));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cw = w; chh = h;
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  var wheelPhase = 0;

  function draw(st, dt) {
    if (!ctx) return;
    var c = ctx;
    c.clearRect(0, 0, cw, chh);

    c.fillStyle = '#070b10';
    c.fillRect(0, 0, cw, chh);

    var scale = Math.min(cw / 1.1, 380);   // px per metre
    var cx = cw * 0.5, cy = chh * 0.52;

    /* grid */
    var step = 0.25 * scale;
    var ox = (-sim.x * scale) % step;
    var oy = (-sim.y * scale) % step;
    c.lineWidth = 1;
    c.strokeStyle = '#101b25';
    for (var gx = (ox + step) % step; gx < cw; gx += step) {
      c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, chh); c.stroke();
    }
    for (var gy = (oy + step) % step; gy < chh; gy += step) {
      c.beginPath(); c.moveTo(0, gy); c.lineTo(cw, gy); c.stroke();
    }
    /* brighter 1 m guide */
    var big = scale;
    var bx = (-sim.x * scale) % big, by = (-sim.y * scale) % big;
    c.strokeStyle = '#16252f';
    for (var gx2 = (bx + big) % big; gx2 < cw; gx2 += big) {
      c.beginPath(); c.moveTo(gx2, 0); c.lineTo(gx2, chh); c.stroke();
    }
    for (var gy2 = (by + big) % big; gy2 < chh; gy2 += big) {
      c.beginPath(); c.moveTo(0, gy2); c.lineTo(cw, gy2); c.stroke();
    }

    /* trail */
    if (sim.trail.length > 1) {
      c.beginPath();
      sim.trail.forEach(function (p, i) {
        var X = cx + (p.x - sim.x) * scale;
        var Y = cy + (p.y - sim.y) * scale;
        if (i === 0) c.moveTo(X, Y); else c.lineTo(X, Y);
      });
      c.strokeStyle = 'rgba(56,217,192,.16)';
      c.lineWidth = 2;
      c.stroke();
    }

    /* car */
    c.save();
    c.translate(cx, cy);
    c.rotate(sim.h);

    var L = 0.115 * scale;   // half length
    var Wd = 0.075 * scale;  // half width
    var spin = wheelPhase;

    /* wheels */
    function wheel(x, y) {
      c.save();
      c.translate(x, y);
      c.fillStyle = '#1c2733';
      roundRect(c, -0.026 * scale, -0.014 * scale, 0.052 * scale, 0.028 * scale, 2);
      c.fill();
      c.strokeStyle = '#2f4a5c';
      c.lineWidth = 1;
      c.stroke();
      c.strokeStyle = 'rgba(56,217,192,.55)';
      c.strokeStyle = 'rgba(56,217,192,.5)';
      c.beginPath();
      var r = 0.009 * scale;
      c.moveTo(0, 0);
      c.lineTo(Math.cos(spin) * r, Math.sin(spin) * r);
      c.stroke();
      c.restore();
    }
    wheel(-0.07 * scale, -Wd);
    wheel(-0.07 * scale, Wd);
    wheel(0.07 * scale, -Wd);
    wheel(0.07 * scale, Wd);

    /* body */
    var grad = c.createLinearGradient(-L, 0, L, 0);
    grad.addColorStop(0, '#1a3a3a');
    grad.addColorStop(1, '#1d2b36');
    c.fillStyle = grad;
    roundRect(c, -L, -Wd * 0.82, L * 2, Wd * 1.64, 7);
    c.fill();
    c.strokeStyle = '#38d9c0';
    c.globalAlpha = 0.5;
    c.lineWidth = 1.4;
    c.stroke();
    c.globalAlpha = 1;

    /* front marker */
    c.fillStyle = '#38d9c0';
    c.beginPath();
    c.moveTo(L * 0.72, 0);
    c.lineTo(L * 0.42, -Wd * 0.4);
    c.lineTo(L * 0.42, Wd * 0.4);
    c.closePath();
    c.fill();

    c.fillStyle = '#6f8499';
    c.font = '9px ui-monospace, monospace';
    c.textAlign = 'center';
    c.fillText('C6', -L * 0.25, 3);

    c.restore();

    /* speed arc */
    var sp = Math.min(Math.abs(st.speed) / Math.max(st.vMax, 0.02), 1);
    c.beginPath();
    c.arc(cx, cy, Math.min(70, chh * 0.22), -Math.PI / 2, -Math.PI / 2 + sp * Math.PI * 2);
    c.strokeStyle = st.speed < -0.01 ? 'rgba(245,181,68,.35)' : 'rgba(56,217,192,.28)';
    c.lineWidth = 2;
    c.stroke();

    /* labels */
    c.fillStyle = '#33475b';
    c.font = '10px ui-monospace, monospace';
    c.textAlign = 'left';
    c.fillText('1 m grid · ' + sim.dist.toFixed(1) + ' m driven', 10, chh - 12);
    c.textAlign = 'right';
    c.fillText('WASD / arrows · hold to drive', cw - 10, chh - 12);
  }

  function updateTelemetry(st) {
    function pct(v) { return Math.max(0, Math.min(100, v * 100)); }
    $('#mSpeed').textContent = (st.speed >= 0 ? '' : '−') + Math.abs(st.speed).toFixed(2) + ' m/s';
    $('#mSpeedSub').textContent = (Math.abs(st.speed) * 3.6).toFixed(1) + ' km/h';
    $('#bSoc').style.width = pct(st.soc) + '%';
    $('#bSoc').style.background = st.soc < 0.12 ? 'var(--red)' : st.soc < 0.3 ? 'var(--amber)' : 'var(--cyan)';
    $('#mSoc').textContent = Math.round(st.soc * 100) + '%';
    $('#bDutyL').style.width = pct(st.dutyL) + '%';
    $('#bDutyR').style.width = pct(st.dutyR) + '%';
    $('#mDuty').textContent = Math.round(st.dutyL * 100) + '% / ' + Math.round(st.dutyR * 100) + '%';
    $('#bCur').style.width = pct(st.iPack / 8) + '%';
    $('#mCur').textContent = st.iPack.toFixed(2) + ' A';
    $('#mVolt').textContent = st.vPack.toFixed(2) + ' V';
    $('#bHeat').style.width = pct((st.temp - 24) / 80) + '%';
    $('#mTemp').textContent = Math.round(st.temp) + ' °C';
    $('#mRun').textContent = isFinite(st.runtimeMin) ? Math.round(st.runtimeMin) + ' min' : '—';
    $('#mMot').textContent = (st.iMotorL + st.iMotorR).toFixed(2) + ' A';

    /* top bar chips */
    $('#chipSpeed b').textContent = (Math.abs(st.speed) * 3.6).toFixed(1);
    $('#chipVolt b').textContent = st.vPack.toFixed(1);
    $('#chipCur b').textContent = st.iPack.toFixed(1);
    var run = $('#chipRun');
    run.querySelector('b').textContent = isFinite(st.runtimeMin) ? Math.round(st.runtimeMin) : '—';
    run.className = 'chip ' + (st.soc < 0.15 ? 'cold' : st.soc < 0.3 ? 'hot' : 'ok');

    /* truth table highlight */
    var ch = st.ch;
    $('#ttL').innerHTML = '<td>left</td>' + cell(ch.L.in1) + cell(ch.L.in2) + '<td>' + ch.L.duty + '</td>';
    $('#ttR').innerHTML = '<td>right</td>' + cell(ch.R.in1) + cell(ch.R.in2) + '<td>' + ch.R.duty + '</td>';
    function cell(v) { return '<td class="' + (v ? 'on1' : 'on0') + '">' + v + '</td>'; }
    $('#ttWrap').classList.toggle('hot', st.temp > 70);

    /* stage badges */
    var badges = '<span class="pill">' + (st.cutoff ? 'BMS CUT-OFF' : 'LIVE') + '</span>';
    if (st.stalled) badges += '<span class="pill red">STALL — ' + st.iPack.toFixed(1) + ' A</span>';
    if (st.temp > 70) badges += '<span class="pill red">L298N HOT ' + Math.round(st.temp) + '°C</span>';
    if (!powerOn) badges += '<span class="pill amber">POWER OFF</span>';
    $('#stageBadges').innerHTML = badges;
  }

  /* input */
  function readInput(dt) {
    var t = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    var s = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    var k = Math.min(1, dt / 0.09);
    smooth.throttle += (t - smooth.throttle) * k;
    smooth.steer += (s - smooth.steer) * k;
    if (Math.abs(smooth.throttle) < 0.02) smooth.throttle = 0;
    if (Math.abs(smooth.steer) < 0.02) smooth.steer = 0;
    return { throttle: smooth.throttle, steer: smooth.steer };
  }

  var last = 0;
  function loop(ts) {
    var dt = last ? Math.min((ts - last) / 1000, 0.05) : 0.016;
    last = ts;
    if (!dt) dt = 0.016;

    var st = sim.step(dt, readInput(dt));
    wheelPhase -= (sim.v / 0.0325) * dt;
    draw(st, dt);
    updateTelemetry(st);
    Circuit.update(st, powerOn, dt);
    requestAnimationFrame(loop);
  }

  /* keyboard */
  var keyMap = {
    ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right'
  };
  document.addEventListener('keydown', function (e) {
    var k = keyMap[e.code];
    if (k) {
      if ($('#view-sim').classList.contains('active')) {
        keys[k] = true;
        e.preventDefault();
      }
    }
    if (e.code === 'Space' && $('#view-sim').classList.contains('active')) {
      keys.up = keys.down = keys.left = keys.right = false;
      sim.v = 0;
      e.preventDefault();
    }
  });
  document.addEventListener('keyup', function (e) {
    var k = keyMap[e.code];
    if (k) keys[k] = false;
  });
  window.addEventListener('blur', function () { keys = { up: false, down: false, left: false, right: false }; });

  function bindPad() {
    $$('[data-key]').forEach(function (btn) {
      var k = btn.dataset.key;
      function on(e) {
        e.preventDefault();
        if (k === 'stop') {
          keys.up = keys.down = keys.left = keys.right = false;
          smooth.throttle = smooth.steer = 0;
          sim.v = 0;
          return;
        }
        keys[k] = true;
        btn.classList.add('on');
      }
      function off() { if (k !== 'stop') keys[k] = false; btn.classList.remove('on'); }
      btn.addEventListener('pointerdown', on);
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointerleave', off);
      btn.addEventListener('pointercancel', off);
    });
    $$('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = btn.dataset.preset;
        if (p === 'safe') Object.assign(store.cfg || (store.cfg = {}), { cellsS: 3, rail: 'buck', motorVset: 7.4, pwmCap: 100 });
        if (p === 'risky') Object.assign(store.cfg || (store.cfg = {}), { cellsS: 3, rail: 'direct', motorVset: 7.4, pwmCap: 46 });
        if (p === 'bad') Object.assign(store.cfg || (store.cfg = {}), { cellsS: 4, rail: 'direct', motorVset: 7.4, pwmCap: 100 });
        sim.setConfig(store.cfg);
        save();
        syncPowerForm();
        renderPower();
      });
    });
  }

  /* ======================================================================
     POWER / BUDGET VIEW
     ====================================================================== */
  function syncPowerForm() {
    var c = sim.cfg;
    $('#fCellsS').value = c.cellsS;
    $('#fCellsP').value = c.cellsP;
    $('#fAh').value = c.cellAh;
    $('#fRail').value = c.rail;
    $('#fVset').value = c.motorVset;
    $('#fPwm').value = c.pwmCap;
    $('#fCam').checked = c.hasCam;
    $('#vPwm').textContent = c.pwmCap + '%';
  }

  function renderPower() {
    var c = sim.cfg;
    var verdict = sim.verdict();

    $('#verdict').className = 'verdict ' + verdict.level;
    $('#verdict').innerHTML = '<b>' + (verdict.level === 'good' ? 'This works.' : verdict.level === 'warn' ? 'Workable, but watch it.' : 'This will break something.') + '</b>' + verdict.text;

    /* run a throwaway 10 s full-throttle test so these numbers match the simulator */
    var probe = new CarSim(c);
    for (var i = 0; i < 600; i++) probe.step(1 / 60, { throttle: 1, steer: 0 });
    var ps = probe.state;

    var wh = c.cellsS * c.cellsP * c.cellAh * 3.7;
    var iMot = ps.iMotorL + ps.iMotorR;
    var iStall = 4 * 1.4 * (ps.vMot / 6);

    $('#powerOut').innerHTML = ''
      + out('', 'Pack', (c.cellsS * 3.7).toFixed(1) + ' V', c.cellsS + 'S' + c.cellsP + 'P · ' + (c.cellAh * c.cellsP).toFixed(1) + ' Ah')
      + out('', 'Energy', wh.toFixed(1) + ' Wh', 'at ' + (c.cellAh * c.cellsP).toFixed(1) + ' Ah')
      + out(ps.vMot > 6.6 ? 'bad' : ps.vMot < 3.4 ? 'warn' : 'good', 'At the motors', ps.vMot.toFixed(1) + ' V', 'rated 3–6 V')
      + out('', 'Top speed', (ps.speed * 3.6).toFixed(1) + ' km/h', ps.speed.toFixed(2) + ' m/s')
      + out(iMot > 6 ? 'warn' : '', 'Motor current', iMot.toFixed(1) + ' A', 'stall ≈ ' + iStall.toFixed(1) + ' A')
      + out(ps.pLoss > 8 ? 'bad' : '', 'L298N loss', ps.pLoss.toFixed(1) + ' W', 'heatsink required')
      + out('', 'Pack draw', ps.iPack.toFixed(1) + ' A', c.rail === 'buck' ? 'through the bucks' : 'direct from pack')
      + out('', 'Runtime', Math.round(ps.runtimeMin) + ' min', 'full throttle');

    $('#powerNotes').innerHTML = notesFor(c, verdict);
  }

  function out(cls, k, v, s) {
    return '<div class="out ' + cls + '"><div class="k">' + k + '</div><div class="v">' + v + '</div>'
      + '<div class="k" style="margin-top:2px;text-transform:none;letter-spacing:0">' + s + '</div></div>';
  }

  function notesFor(c, v) {
    var n = [];
    if (c.rail === 'buck') {
      n.push('<b>Why a buck and not the pack?</b> A 3S pack sits at 12.6 V when full. The L298N eats 1.4–2.5 V, so if you set the buck to 7.4 V the motors see ≈ 5.6 V — inside their 3–6 V rating, with all the torque you would expect at that voltage.');
    } else {
      n.push('<b>Direct drive:</b> no buck means the motors see whatever the pack gives minus the L298N drop. With 3S that is ~10.8 V — nearly double the rating — so PWM must stay near ' + Math.round(6 / 10.8 * 100) + '%. The pack will also sag hard under load.');
    }
    if (c.cellsS === 4) {
      n.push('<b>Cell count:</b> 4S is 16.8 V full. You only have 3 cells, and the 4S holder leaves the string open. Stay 3S for now (or buy a fourth matched cell and a 4S BMS).');
    }
    n.push('<b>Runtime is not linear.</b> Capacity falls with current, cold cells and age. Treat the number above as "order of magnitude", not a promise.');
    n.push('<b>Power budget:</b> ESP32-C6 ≈ 0.4 W average (peaks near 0.8 W on WiFi TX), ESP32-CAM ≈ 1.3 W while streaming. That is why the camera needs its own 5 V regulator or at least a 470 µF cap right at its 5 V pin.');
    return n.map(function (x) { return '<p class="note">' + x + '</p>'; }).join('');
  }

  function bindPower() {
    function read() {
      sim.setConfig({
        cellsS: +$('#fCellsS').value,
        cellsP: +$('#fCellsP').value,
        cellAh: +$('#fAh').value,
        rail: $('#fRail').value,
        motorVset: +$('#fVset').value,
        pwmCap: +$('#fPwm').value,
        hasCam: $('#fCam').checked
      });
      store.cfg = Object.assign({}, sim.cfg);
      save();
      $('#vPwm').textContent = sim.cfg.pwmCap + '%';
      renderPower();
    }
    ['#fCellsS', '#fCellsP', '#fAh', '#fRail', '#fVset', '#fPwm', '#fCam'].forEach(function (s) {
      $(s).addEventListener('input', read);
      $(s).addEventListener('change', read);
    });
  }

  /* ======================================================================
     STATIC RENDERS: pins, roadmap, checklist
     ====================================================================== */
  function renderPins() {
    $('#pinTable').innerHTML = '<table class="tbl"><thead><tr><th>Function</th><th>Pin</th><th>I/O</th><th>Notes</th></tr></thead><tbody>'
      + DATA.pins.map(function (p) {
        var cls = p.dir === 'out' ? 'b-needed' : p.dir === 'adc' ? 'b-info' : 'b-upgrade';
        return '<tr><td class="name">' + p.fn + '</td><td class="mono">' + p.gpio + '</td>'
          + '<td><span class="badge ' + cls + '">' + p.dir + '</span></td>'
          + '<td class="sub" style="display:table-cell">' + p.note + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderRoadmap() {
    $('#roadmap').innerHTML = DATA.roadmap.map(function (s) {
      var done = !!store.roadmap[s.id];
      return '<li class="' + (done ? 'done' : '') + '">'
        + '<div style="display:flex;gap:9px;align-items:flex-start">'
        + '<input class="chk" type="checkbox" data-step="' + s.id + '"' + (done ? ' checked' : '') + '>'
        + '<div><h4>' + s.title + '</h4><p>' + s.detail + '</p></div></div></li>';
    }).join('');
  }

  function renderChecklist() {
    $('#checklist').innerHTML = DATA.checks.map(function (c, i) {
      var done = !!store.checks['c' + i];
      return '<li class="' + (done ? 'on' : '') + '">'
        + '<input class="chk" type="checkbox" data-check="c' + i + '"' + (done ? ' checked' : '') + '>'
        + '<span>' + c + '</span></li>';
    }).join('');
  }

  /* ======================================================================
     CODE TABS
     ====================================================================== */
  var CODE = {};

  CODE.arduino = String.raw`/* RC car — ESP32-C6 + L298N
 * Arduino core 3.x  (ledcAttach / ledcWrite, NOT the old ledcSetup API)
 * Packet from the phone: "throttle,steer\n"   each -100..100
 */
#include <WiFi.h>
#include <WiFiUdp.h>

const char* SSID = "RC-CAR";
const char* PASS = "rc12345678";
const uint16_t PORT = 4210;

// --- L298N ---
const int ENA = 6, IN1 = 0, IN2 = 1;   // left side
const int ENB = 7, IN3 = 2, IN4 = 3;   // right side
const int PWM_HZ = 20000, PWM_BITS = 8;
const int DUTY_CAP = 200;              // 78% of 255 -> protects 6 V motors

int16_t thr = 0, str = 0;
WiFiUDP udp;
uint32_t lastPacket = 0;

void setSide(int in1, int in2, int en, int pct) {
  pct = constrain(pct, -100, 100);
  digitalWrite(in1, pct > 0);
  digitalWrite(in2, pct < 0);
  ledcWrite(en, (uint32_t)abs(pct) * DUTY_CAP / 100);
}

void drive(int t, int s) {
  setSide(IN1, IN2, ENA, t - (int)(s * 0.8));   // skid steer
  setSide(IN3, IN4, ENB, t + (int)(s * 0.8));
}

void failSafe() {
  thr = 0; str = 0;
  drive(0, 0);
}

void setup() {
  pinMode(IN1, OUTPUT); pinMode(IN2, OUTPUT);
  pinMode(IN3, OUTPUT); pinMode(IN4, OUTPUT);
  ledcAttach(ENA, PWM_HZ, PWM_BITS);
  ledcAttach(ENB, PWM_HZ, PWM_BITS);
  failSafe();

  Serial.begin(115200);
  WiFi.mode(WIFI_AP);
  WiFi.softAP(SSID, PASS);
  Serial.print("AP ready: ");
  Serial.println(WiFi.softAPIP());   // 192.168.4.1
  udp.begin(PORT);
}

void loop() {
  if (udp.parsePacket()) {
    char buf[32] = {0};
    int n = udp.read(buf, sizeof(buf) - 1);
    int a, b;
    if (n > 0 && sscanf(buf, "%d,%d", &a, &b) == 2) {
      thr = constrain(a, -100, 100);
      str = constrain(b, -100, 100);
      lastPacket = millis();
      drive(thr, str);
    }
  }
  if (millis() - lastPacket > 500) failSafe();   // radio loss -> stop
  delay(5);
}`;

  CODE.micropython = String.raw`# RC car — ESP32-C6 + L298N  (MicroPython)
# Flash this as main.py, then join WiFi "RC-CAR" and send UDP to 192.168.4.1:4210

import socket, time
import network
from machine import Pin, PWM

IN1, IN2, IN3, IN4 = Pin(0, Pin.OUT), Pin(1, Pin.OUT), Pin(2, Pin.OUT), Pin(3, Pin.OUT)
ENA = PWM(Pin(6), freq=20000, duty_u16=0)
ENB = PWM(Pin(7), freq=20000, duty_u16=0)
CAP = 0.78          # fraction of full duty

ap = network.WLAN(network.AP_IF)
ap.active(True)
ap.config(ssid="RC-CAR", password="rc12345678")
print(ap.ifconfig())

sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
sock.bind(("0.0.0.0", 4210))
sock.settimeout(0.5)

def side(i1, i2, pwm, pct):
    pct = max(-100, min(100, pct))
    i1.value(1 if pct > 0 else 0)
    i2.value(1 if pct < 0 else 0)
    pwm.duty_u16(int(abs(pct) * CAP / 100 * 65535))

def drive(t, s):
    side(IN1, IN2, ENA, t - int(s * 0.8))
    side(IN3, IN4, ENB, t + int(s * 0.8))

last = time.ticks_ms()

while True:
    try:
        data, addr = sock.recvfrom(32)
        t, s = [int(v) for v in data.decode().strip().split(",")]
        last = time.ticks_ms()
        drive(t, s)
    except OSError:
        pass                                  # timeout
    if time.ticks_diff(time.ticks_ms(), last) > 500:
        drive(0, 0)                           # failsafe`;

  CODE.android = String.raw`// Android — minimal link test (Kotlin, no libraries)
// imports: java.net.DatagramSocket / DatagramPacket / InetAddress,
//          androidx.compose.runtime.*, kotlinx.coroutines.delay / isActive
// Sends 20 packets per second while a stick is held.

class CarLink(
    private val ip: String = "192.168.4.1",
    private val port: Int = 4210
) {
    private val socket = DatagramSocket()
    private val addr = InetAddress.getByName(ip)

    fun send(throttle: Int, steer: Int) {
        val msg = "$throttle,$steer".toByteArray()
        socket.send(DatagramPacket(msg, msg.size, addr, port))
    }

    fun close() = socket.close()
}

// In Compose: keep throttle/steer in mutableStateOf, then
@Composable
fun DriveTick(throttle: Int, steer: Int, link: CarLink) {
    LaunchedEffect(Unit) {
        while (isActive) {
            link.send(throttle, steer)   // 20 Hz
            delay(50)
        }
    }
}

// Dead-man switch: when the finger lifts, send 0,0 immediately.
// The car also stops by itself after 500 ms of silence.`;

  CODE.pc = String.raw`# PC link test — run this before touching Android.
# Join the car's WiFi "RC-CAR" first.

import socket, time, sys

IP, PORT = "192.168.4.1", 4210
sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)

def send(t, s):
    sock.sendto(f"{t},{s}".encode(), (IP, PORT))

try:
    while True:
        cmd = input("throttle,steer  (q to quit): ").strip()
        if cmd == "q":
            break
        t, s = (int(x) for x in cmd.split(","))
        for _ in range(20):          # keep the failsafe fed for 1 s
            send(t, s)
            time.sleep(0.05)
finally:
    send(0, 0)
    sock.close()`;

  function hl(src) {
    var esc = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    var re = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|#(?!include|define|pragma|ifndef|ifdef|endif)[^\n]*|"[^"\n]*"|'[^'\n]*'|\b(?:const|let|var|function|return|if|else|for|while|class|new|int|void|bool|true|false|import|from|async|await|def|self|True|False|None|private|val|fun|suspend|when|object|override|inline|struct|String|char|unsigned|long|uint8_t|uint32_t|uint16_t|int16_t|pinMode|digitalWrite|delay|millis|constrain|abs|input|print)\b|\b\d+(?:\.\d+)?\b)/g;
    return esc.replace(re, function (m) {
      if (m.slice(0, 2) === '/*' || m.slice(0, 2) === '//' || m[0] === '#') return '<span class="cm">' + m + '</span>';
      if (m[0] === '"' || m[0] === "'") return '<span class="str">' + m + '</span>';
      if (/^\d/.test(m)) return '<span class="num">' + m + '</span>';
      return '<span class="kw">' + m + '</span>';
    });
  }

  function renderCode(key) {
    $$('.tabs button') .forEach(function (b) { b.classList.toggle('active', b.dataset.code === key); });
    $('#codeBox').innerHTML = '<button class="copy" id="copyBtn">copy</button>'
      + '<pre><code>' + hl(CODE[key]) + '</code></pre>';
    $('#copyBtn').addEventListener('click', function () {
      navigator.clipboard.writeText(CODE[key]).then(function () {
        $('#copyBtn').textContent = 'copied';
        setTimeout(function () { $('#copyBtn').textContent = 'copy'; }, 1400);
      });
    });
  }

  /* ======================================================================
     INIT
     ====================================================================== */
  function init() {
    $$('.rail button').forEach(function (b) {
      b.addEventListener('click', function () { go(b.dataset.view); });
    });
    $$('[data-goto]').forEach(function (b) {
      b.addEventListener('click', function () { go(b.dataset.goto); });
    });
    $$('.filters button').forEach(function (b) {
      b.addEventListener('click', function () {
        filter = b.dataset.filter;
        $$('.filters button').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderCart();
      });
    });

    renderSummary();
    renderCart();
    renderMissing();
    renderPins();
    renderRoadmap();
    renderChecklist();
    syncPowerForm();
    bindPower();
    renderPower();
    bindPad();
    renderCode('arduino');
    $$('.tabs button').forEach(function (b) {
      b.addEventListener('click', function () { renderCode(b.dataset.code); });
    });

    Circuit.build($('#svgHost'));
    showPart(null);
    $('#svgHost').addEventListener('click', function (e) {
      var g = e.target.closest('[data-part]');
      if (g) showPart(g.dataset.part);
    });
    $('#powerToggle').addEventListener('click', function () {
      powerOn = !powerOn;
      this.classList.toggle('active', powerOn);
      this.textContent = powerOn ? 'Power: ON' : 'Power: OFF';
      $$('#svgHost svg').forEach(function (s) { s.style.opacity = powerOn ? 1 : 0.55; });
    });
    $('#resetSim').addEventListener('click', function () { sim.reset(); });

    canvas = $('#stage');
    ctx = canvas.getContext('2d');
    sizeCanvas();
    window.addEventListener('resize', sizeCanvas);
    if (window.ResizeObserver) new ResizeObserver(sizeCanvas).observe($('#stageWrap'));

    requestAnimationFrame(loop);
    var hash = (location.hash || '').replace('#', '');
    if (hash) go(hash);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
