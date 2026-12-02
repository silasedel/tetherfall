// HUD + menus (DOM overlay)
import * as THREE from 'three';
import { SETTINGS, saveSettings } from './input.js';
import { DISTRICTS, CITY_R } from './city.js';

const $ = (s, r = document) => r.querySelector(s);
const fmt = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`; };
export { fmt };

export class HUD {
  constructor(root) {
    root.innerHTML = `
    <div id="hud" class="off">
      <div id="depth" class="mono glow">▲ 0 m</div>
      <div id="district">—</div>
      <div id="timer" class="mono glow">00:00.00<small>DELIVERY</small></div>
      <div id="objective"><div class="t">OBJECTIVE</div><div class="d"></div><div class="m"></div></div>
      <div id="xhair"><i></i><i></i><i></i><i></i><b></b><div class="rng mono"></div></div>
      <div id="marker"><div class="dia"></div><div class="dst mono"></div><div class="arr"></div></div>
      <div id="combo" class="glow">SWING <span>x0</span></div>
      <div id="cell"><div class="lbl">LIGHTCELL</div><div class="bar"><div class="fill" style="width:100%"></div></div></div>
      <div id="dash"><i></i></div>
      <div id="speed" class="mono glow">0<small>KM/H</small></div>
      <div id="radio"><b>WREN</b><span></span></div>
      <div id="banner"><div class="s"></div><div class="b"></div><div class="r"></div></div>
      <div id="toast"></div>
    </div>
    <div id="title" class="screen hidden">
      <div class="left">
        <h1>TETHERFALL</h1>
        <div class="sub">RELIGHT VESPERA</div>
        <div class="menu"><button data-a="play" class="sel">PLAY</button><button data-a="controls">CONTROLS</button><button data-a="phone">PHONE CONTROLLER</button></div>
        <div class="hint">CLICK, PRESS ENTER, OR TAP A BUTTON ON YOUR PHONE</div>
      </div>
      <div class="phonebox" id="phonebox">
        <h3>PHONE CONTROLLER</h3>
        <p>Scan with your iPhone camera. If Safari warns the connection isn't private, tap <b>Show Details → visit this website</b> (it's your own computer). Then hold it upright like the launcher's grip: point to aim, thumb on GRAB, swing your arm to pump.</p>
        <img id="qr" alt="QR code">
        <div class="url mono" id="padurl"></div>
        <div class="st" id="padst">No phone connected</div>
      </div>
    </div>
    <div id="pause" class="screen hidden">
      <div class="left">
        <h2>PAUSED</h2>
        <div class="menu"><button data-a="resume" class="sel">RESUME</button><button data-a="restart">RESTART DELIVERY</button><button data-a="title">QUIT TO TITLE</button></div>
        <div class="opts">
          <span>MOUSE</span><input type="range" min="0.2" max="3" step="0.05" data-k="mouseSens"><span class="mono" data-v="mouseSens"></span>
          <span>PHONE AIM</span><input type="range" min="0.2" max="3" step="0.05" data-k="gyroSens"><span class="mono" data-v="gyroSens"></span>
          <span>FIELD OF VIEW</span><input type="range" min="70" max="105" step="1" data-k="fov"><span class="mono" data-v="fov"></span>
          <span>VOLUME</span><input type="range" min="0" max="1" step="0.05" data-k="volume"><span class="mono" data-v="volume"></span>
          <span>MUSIC</span><input type="range" min="0" max="1" step="0.05" data-k="music"><span class="mono" data-v="music"></span>
        </div>
        <div class="keys" id="keys"></div>
      </div>
      <div class="phonebox"><h3>PHONE CONTROLLER</h3><p>Scan to connect a phone at any time.</p><img class="qr2" alt=""><div class="st padst2"></div></div>
    </div>
    <div id="map" class="screen hidden"><canvas width="1200" height="1200"></canvas><div class="cap">VESPERA — TACTICAL · M / TAB TO CLOSE</div></div>`;
    this.el = {
      hud: $('#hud'), depth: $('#depth'), district: $('#district'), timer: $('#timer'), obj: $('#objective'), xh: $('#xhair'), xr: $('#xhair .rng'),
      marker: $('#marker'), mdst: $('#marker .dst'), marr: $('#marker .arr'), combo: $('#combo'), comboN: $('#combo span'), cell: $('#cell'), cellFill: $('#cell .fill'),
      dash: $('#dash'), speed: $('#speed'), radio: $('#radio'), radioT: $('#radio span'), banner: $('#banner'), toast: $('#toast'),
      title: $('#title'), pause: $('#pause'), map: $('#map'), mapCv: $('#map canvas'),
    };
    this.radioQ = []; this.radioT = 0; this.bannerT = 0; this.toastT = 0; this.comboT = 0; this.lastCombo = 0;
    $('#keys').innerHTML = [['WASD', 'move'], ['MOUSE', 'look / aim'], ['LEFT CLICK (hold)', 'fire tether, hold to swing'], ['RIGHT CLICK (hold)', 'draw the line in, release to slingshot'], ['Q', 'yank (burst toward anchor)'], ['SPACE', 'jump / wall-jump / rope-jump'], ['SHIFT', 'dash'], ['M / TAB', 'tactical map'], ['ESC', 'pause']].map(([k, v]) => `<b>${k}</b>${v}`).join('<br>');
    // settings sliders
    for (const inp of root.querySelectorAll('.opts input')) {
      const k = inp.dataset.k; inp.value = SETTINGS[k];
      const show = () => root.querySelectorAll(`[data-v="${k}"]`).forEach(e => e.textContent = (+SETTINGS[k]).toFixed(k === 'fov' ? 0 : 2));
      show();
      inp.addEventListener('input', () => { SETTINGS[k] = +inp.value; saveSettings(); show(); this.onSetting?.(k); });
    }
    for (const b of root.querySelectorAll('.menu button')) b.addEventListener('click', (e) => { e.stopPropagation(); this.onMenu?.(b.dataset.a); });
  }
  show(name) {
    for (const k of ['title', 'pause', 'map']) this.el[k].classList.toggle('hidden', k !== name);
    this.el.hud.classList.toggle('off', name === 'title' || name === 'none');
  }
  menuNav(dir, which) {
    const btns = [...this.el[which].querySelectorAll('.menu button')]; let i = btns.findIndex(b => b.classList.contains('sel'));
    btns[i]?.classList.remove('sel'); i = (i + dir + btns.length) % btns.length; btns[i].classList.add('sel');
  }
  menuSelected(which) { return this.el[which].querySelector('.menu button.sel')?.dataset.a; }
  setPadInfo(info, pads) {
    if (info) { const src = `/qr.svg?u=${encodeURIComponent(info.padUrl)}`; $('#qr').src = src; document.querySelector('.qr2').src = src; $('#padurl').textContent = info.padUrl; }
    const st = pads?.length ? `${pads.length} phone${pads.length > 1 ? 's' : ''} connected` : 'No phone connected';
    for (const e of [$('#padst'), document.querySelector('.padst2')]) { e.textContent = st; e.classList.toggle('ok', !!pads?.length); }
  }
  radio(text, who = 'WREN', dur) { this.radioQ.push({ text, who, dur: dur || Math.max(3.2, text.length * 0.06) }); }
  banner(s, b, r = '', dur = 4, medal = null) {
    const e = this.el.banner;
    e.querySelector('.s').textContent = s; e.querySelector('.b').textContent = b;
    e.querySelector('.r').innerHTML = r + (medal ? `<br><span class="medal" style="color:${medal.color}">${medal.name}</span>` : '');
    e.classList.add('on'); this.bannerT = dur;
  }
  toast(t, dur = 2.5) { this.el.toast.textContent = t; this.el.toast.classList.add('on'); this.toastT = dur; }
  setObjective(title, desc, meta = '') { this.el.obj.querySelector('.t').textContent = title; this.el.obj.querySelector('.d').textContent = desc; this.el.obj.querySelector('.m').innerHTML = meta; }
  update(dt, s) {
    const e = this.el;
    e.depth.textContent = `▲ ${Math.max(0, Math.round(s.alt))} m`;
    if (s.districtName !== this._dn) { this._dn = s.districtName; e.district.textContent = s.districtName; }
    e.district.classList.toggle('lit', !!s.districtLit);
    e.timer.innerHTML = `${fmt(s.time)}<small>${s.timerLabel || 'DELIVERY'}</small>`;
    e.speed.innerHTML = `${Math.round(s.speed * 3.6)}<small>KM/H</small>`;
    // crosshair
    e.xh.className = s.aimDrone ? 'drone' : s.aimHit ? 'lock' : 'far';
    const dr = s.draw || 0; e.xh.style.width = e.xh.style.height = dr > 0.01 ? `${46 + dr * 40}px` : '';
    e.xh.style.filter = dr > 0.9 ? 'drop-shadow(0 0 8px #ff4fd0)' : '';
    e.xr.textContent = s.aimDist ? `${Math.round(s.aimDist)} m` : '';
    // dash pips
    if (e.dash.children.length !== s.maxDash) e.dash.innerHTML = '<i></i>'.repeat(s.maxDash);
    [...e.dash.children].forEach((c, i) => c.classList.toggle('used', i >= s.dash));
    // cell
    e.cell.classList.toggle('on', !!s.carrying);
    e.cell.classList.toggle('low', s.charge < 30);
    e.cellFill.style.width = `${Math.max(0, s.charge)}%`;
    // combo
    if (s.combo !== this.lastCombo) { if (s.combo > this.lastCombo) { e.combo.classList.remove('pop'); void e.combo.offsetWidth; e.combo.classList.add('pop'); } this.lastCombo = s.combo; e.comboN.textContent = `x${s.combo}`; }
    e.combo.classList.toggle('on', s.combo > 1);
    // objective marker
    if (s.marker) {
      const m = s.marker; e.marker.style.opacity = 1; e.marker.classList.toggle('cell', m.kind === 'cell');
      const W = innerWidth, H = innerHeight;
      let x = (m.ndc.x * 0.5 + 0.5) * W, y = (-m.ndc.y * 0.5 + 0.5) * H;
      const behind = m.ndc.z > 1;
      const pad = 60;
      let off = behind || x < pad || x > W - pad || y < pad || y > H - pad;
      if (behind) { x = W - x; y = H - y; }
      if (off) {
        const cx = W / 2, cy = H / 2; let dx = x - cx, dy = y - cy; if (behind && Math.abs(dx) < 1 && Math.abs(dy) < 1) dy = 1;
        const k = Math.min((W / 2 - pad) / Math.abs(dx || 1e-3), (H / 2 - pad) / Math.abs(dy || 1e-3));
        x = cx + dx * k; y = cy + dy * k;
        e.marr.style.display = 'block'; e.marr.style.transform = `translate(-50%,-50%) rotate(${Math.atan2(dy, dx) + Math.PI / 2}rad) translateY(-26px)`;
      } else e.marr.style.display = 'none';
      e.marker.style.left = `${x}px`; e.marker.style.top = `${y}px`;
      const up = m.dy > 8 ? ' ▲' : m.dy < -8 ? ' ▼' : '';
      e.mdst.textContent = `${Math.round(m.dist)} m${up}`;
    } else e.marker.style.opacity = 0;
    // radio queue
    if (this.radioT > 0) { this.radioT -= dt; if (this.radioT <= 0) e.radio.classList.remove('on'); }
    else if (this.radioQ.length && this.radioT <= 0) {
      const r = this.radioQ.shift(); e.radio.querySelector('b').textContent = r.who; e.radioT.textContent = ''; e.radio.classList.add('on');
      this.radioT = r.dur + 0.6; this._type = { full: r.text, i: 0 };
      this.onRadio?.(r);
    }
    if (this._type && this._type.i < this._type.full.length) { this._type.i = Math.min(this._type.full.length, this._type.i + dt * 70); e.radioT.textContent = this._type.full.slice(0, Math.floor(this._type.i)); }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) e.banner.classList.remove('on'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) e.toast.classList.remove('on'); }
  }
  drawMap(city, player, game, drones) {
    const cv = this.el.mapCv, g = cv.getContext('2d'); const S = cv.width; const sc = S / ((CITY_R + 60) * 2); const T = (x, z) => [S / 2 + x * sc, S / 2 + z * sc];
    g.clearRect(0, 0, S, S);
    g.fillStyle = 'rgba(14,102,112,0.12)'; g.beginPath(); g.arc(S / 2, S / 2, CITY_R * sc + 20, 0, 7); g.fill();
    // district wedges
    for (let d = 0; d < 5; d++) {
      const a0 = d * Math.PI * 2 / 5, a1 = a0 + Math.PI * 2 / 5; const lit = game.power[d] > 0.5;
      g.strokeStyle = lit ? 'rgba(95,246,255,0.35)' : 'rgba(255,255,255,0.06)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(S / 2, S / 2); g.arc(S / 2, S / 2, CITY_R * sc, a0, a1); g.closePath(); g.stroke();
      const am = (a0 + a1) / 2; const [lx, ly] = T(Math.cos(am) * CITY_R * 0.82, Math.sin(am) * CITY_R * 0.82);
      g.fillStyle = lit ? '#5ff6ff' : 'rgba(232,251,255,0.35)'; g.font = '600 22px Rajdhani'; g.textAlign = 'center'; g.fillText(DISTRICTS[d].name, lx, ly);
    }
    for (const b of city.buildings) {
      const [x, y] = T(b.x - b.w / 2, b.z - b.d / 2); const h = Math.min(1, b.h / 200);
      const lit = game.power[b.dist] > 0.5;
      g.fillStyle = lit ? `rgba(95,246,255,${0.15 + h * 0.5})` : `rgba(160,140,200,${0.08 + h * 0.35})`;
      g.fillRect(x, y, b.w * sc, b.d * sc);
    }
    for (const a of city.aqueducts) { g.strokeStyle = 'rgba(232,251,255,0.3)'; g.lineWidth = 9 * sc; g.beginPath(); if (a.axis === 'x') { g.moveTo(...T(-CITY_R, a.off)); g.lineTo(...T(CITY_R, a.off)); } else { g.moveTo(...T(a.off, -CITY_R)); g.lineTo(...T(a.off, CITY_R)); } g.stroke(); }
    // beacon
    g.fillStyle = '#fff'; g.beginPath(); g.arc(S / 2, S / 2, 8, 0, 7); g.fill();
    for (const d of drones.list) { if (!d.alive) continue; const [x, y] = T(d.pos.x, d.pos.z); g.fillStyle = d.state === 'hunt' ? '#ff2b5a' : 'rgba(255,80,100,0.6)'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
    const tgt = game.target(); if (tgt) { const [x, y] = T(tgt.x, tgt.z); g.strokeStyle = tgt.kind === 'cell' ? '#5ff6ff' : '#ffb02e'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x + 14, y); g.lineTo(x, y + 14); g.lineTo(x - 14, y); g.closePath(); g.stroke(); }
    const [px, py] = T(player.pos.x, player.pos.z); g.save(); g.translate(px, py); g.rotate(-player.yaw); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(-9, 10); g.closePath(); g.fill(); g.restore();
  }
}
