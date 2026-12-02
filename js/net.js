// Link to the local server: receives phone controller input, sends haptics/state back to phones.
export class Net {
  constructor() {
    this.pads = [];           // [{id, slot, transport}]
    this.padState = new Map(); // id -> latest input message
    this.info = null;
    this.onPads = null; this.onInfo = null;
    this.connect();
    // no local server behind the page (the public web build): keyboard / gamepad only, and stop trying to reach it
    fetch('/info').then(r => r.json()).then(i => { this.info = i; this.onInfo?.(i); }).catch(() => { this.offline = true; this.onOffline?.(); });
  }
  connect() {
    if (/[?&]nopad/.test(location.search)) return; // test windows: never listen to (or steal) the player's phone
    const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', role: 'game' }));
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'pads') {
        this.pads = m.pads;
        for (const id of [...this.padState.keys()]) if (!m.pads.find(p => p.id === id)) this.padState.delete(id);
        this.onPads?.(this.pads);
      } else if (m.t === 'info') { this.info = m; this.onInfo?.(m); }
      else if (m.t === 'in') this.gotInput(m.id, m);
      else if (m.t === 'rtc') this.onRTC(m);
      else if (m.t === 'evt') { this.onPadEvent?.(m); }
    };
    ws.onclose = () => { if (!this.offline) setTimeout(() => this.connect(), 1000); };
    ws.onerror = () => {};
  }
  // latest input per phone; packets on the direct link can arrive out of order, so keep the newest by sequence
  gotInput(id, m) { const o = this.padState.get(id), now = performance.now(); if (o && m.s < o.s && now - o.at < 500) return; m.id = id; m.at = now; this.padState.set(id, m); }
  toPad(id, m) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'toPad', id, m })); }
  // direct Wi-Fi link (WebRTC data channel) offered by each phone; signalling goes through the server
  async onRTC(m) {
    this.rtc = this.rtc || new Map(); let r = this.rtc.get(m.id);
    try {
      if (m.sdp && m.sdp.type === 'offer') {
        try { r?.pc.close(); } catch {}
        const pc = new RTCPeerConnection({ iceServers: [] }); r = { pc, dc: null }; this.rtc.set(m.id, r);
        pc.ondatachannel = (e) => { r.dc = e.channel; r.dc.onmessage = (ev) => { let x; try { x = JSON.parse(ev.data); } catch { return; } if (x.t === 'in') this.gotInput(m.id, x); }; r.dc.onclose = () => { if (this.rtc.get(m.id) === r) this.rtc.delete(m.id); }; };
        pc.onicecandidate = (e) => { if (e.candidate) this.toPad(m.id, { t: 'rtc', cand: e.candidate.toJSON() }); };
        await pc.setRemoteDescription(m.sdp); await pc.setLocalDescription(await pc.createAnswer());
        this.toPad(m.id, { t: 'rtc', sdp: pc.localDescription.toJSON() });
      } else if (m.cand && r) await r.pc.addIceCandidate(m.cand);
    } catch {}
  }
  sendPads(m) {
    if (!this.pads.length) return; const s = JSON.stringify(m);
    for (const p of this.pads) { const r = this.rtc?.get(p.id); if (r?.dc?.readyState === 'open') { try { r.dc.send(s); continue; } catch {} } this.toPad(p.id, m); }
  }
  haptic(k, v = 1) { this.sendPads({ t: 'hap', k, v }); }
}
