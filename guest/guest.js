// The guest's side of a call with the GGC Live Mixer. ?o=<token> is an open link, ?c=<token> also needs the host's code.
// Picture and sound go straight between the two devices (link SDK, MPL-2.0, see LICENSE-link-sdk.txt).
/* global VDONinjaSDK */
(() => {
  const OPTS = { password: false, salt: 'vdo.ninja' }, $ = (id) => document.getElementById(id), q = new URLSearchParams(location.search);
  const clean = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), needs = q.has('c'), token = clean(q.get('c') || q.get('o'));
  const store = { get: () => { try { return localStorage.getItem('ggc.name') || ''; } catch { return ''; } }, set: (v) => { try { localStorage.setItem('ggc.name', v); } catch { /* private window */ } } };
  let mine = null, back = null, sender = null, viewer = null, timer = 0, facing = 'user', live = false, connected = false, run = 0, ear = null;
  const show = new MediaStream();
  $('name').value = store.get(); $('codeRow').hidden = !needs;
  if (!token) { $('title').textContent = 'This link is not complete'; $('sub').textContent = 'Ask the host to send it again.'; $('form').hidden = true; }

  const ids = async (code) => { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${token}:${code}`))); return [...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join(''); };
  const open = () => navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const state = (t) => { $('state').textContent = t; };
  const fail = (t) => { end(); $('error').textContent = t; $('error').hidden = false; };
  function end() {
    run++; clearInterval(timer); live = connected = false;
    for (const s of [sender, viewer]) Promise.resolve(s?.disconnect()).catch(() => {});
    sender = viewer = null; mine?.getTracks().forEach((t) => t.stop()); mine = null; for (const t of show.getTracks()) show.removeTrack(t); ear = null;
    $('call').hidden = true; $('join').hidden = false; $('answer').disabled = false; $('answer').textContent = 'Answer'; $('mic').textContent = 'Mute'; $('cam').textContent = 'Camera off'; for (const b of ['mic', 'cam']) $(b).classList.remove('off');
  }
  $('form').onsubmit = async (e) => {
    e.preventDefault();
    const code = needs ? clean($('code').value) : '', name = $('name').value.trim() || 'Guest';
    $('error').hidden = true;
    if (needs && !code) { $('error').textContent = 'Type the code the host gave you.'; $('error').hidden = false; return $('code').focus(); }
    store.set($('name').value.trim()); $('answer').disabled = true; $('answer').textContent = 'Connecting…';
    const now = ++run;
    try { mine = await open(); } catch { return fail('The camera and microphone are needed. Allow them in your browser, then press Answer again.'); }
    $('self').srcObject = mine; $('self').classList.toggle('back', facing !== 'user');
    const id = await ids(code);
    if (now !== run) return;
    viewer = new VDONinjaSDK(OPTS);
    viewer.addEventListener('track', (ev) => {
      const t = ev.detail?.track; if (!t || now !== run) return;
      for (const x of show.getTracks()) if (x.kind === t.kind && x !== t) show.removeTrack(x);
      if (!show.getTracks().includes(t)) show.addTrack(t);
      connected = true; state('On the call');
      if ($('show').srcObject !== show) $('show').srcObject = show;
      $('show').play().then(() => { $('tap').hidden = true; }, () => { $('tap').hidden = false; });
      if (!live) { live = true; $('join').hidden = true; $('call').hidden = false; send(id, name, now); }
    });
    for (const ev of ['peerDisconnected', 'connectionFailed', 'viewingStopped', 'disconnected']) viewer.addEventListener(ev, () => { if (now === run && live) { connected = false; state('Reconnecting…'); } });
    const ask = async () => { if (connected || now !== run) return; try { viewer.stopViewing('r' + id); } catch { /* not viewing */ } try { await viewer.view('r' + id, { audio: true, video: true }); } catch { /* not there yet */ } };
    try { await viewer.connect(); } catch { return now === run && fail('No connection. Check your internet, then press Answer again.'); }
    // Your camera is only sent once the host's studio has answered, so a wrong code never shows it to anyone.
    ask(); timer = setInterval(ask, 10000);
    setTimeout(() => { if (now === run && !live) fail(needs ? 'That code is not right, or the host’s studio is not open yet. Check the code and try again.' : 'The host’s studio is not open yet. Try again in a moment.'); }, 18000);
  };
  async function send(id, name, now) {
    try { sender = new VDONinjaSDK(OPTS); await sender.connect(); if (now === run) await sender.publish(mine, { streamID: 'g' + id, label: name }); } catch { if (now === run) fail('Your camera could not be sent. Press Answer to try again.'); }
    try { navigator.wakeLock?.request('screen').catch(() => {}); } catch { /* not supported */ }
  }
  const toggle = (b, kind, on, off) => { $(b).onclick = () => { const t = mine?.getTracks().find((x) => x.kind === kind); if (!t) return; t.enabled = !t.enabled; $(b).textContent = t.enabled ? on : off; $(b).classList.toggle('off', !t.enabled); }; };
  toggle('mic', 'audio', 'Mute', 'Muted'); toggle('cam', 'video', 'Camera off', 'Camera is off');
  $('flip').onclick = async () => {
    const was = facing; facing = facing === 'user' ? 'environment' : 'user';
    const old = mine?.getVideoTracks()[0]; if (!old) return;
    const take = () => navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } });
    try {
      let s; try { s = await take(); } catch { old.stop(); s = await take(); } // many phones open only one camera at a time
      const next = s.getVideoTracks()[0]; next.enabled = old.enabled; await sender?.replaceTrack(old, next); old.stop(); mine.removeTrack(old); mine.addTrack(next); $('self').srcObject = mine; $('self').classList.toggle('back', facing !== 'user');
    } catch { facing = was; }
  };
  $('hang').onclick = () => { end(); $('title').textContent = 'The call has ended'; $('sub').textContent = 'Press Answer to join again.'; };
  $('tap').onclick = () => { $('show').play(); $('tap').hidden = true; };
  addEventListener('pagehide', () => { if (live) end(); });
  /** How loud the show is here. Read by the automated test. */
  window.guest = { level() {
    if (!show.getAudioTracks().length) return 0;
    if (!ear) { const ac = new AudioContext(), an = ac.createAnalyser(); an.fftSize = 2048; ac.createMediaStreamSource(new MediaStream(show.getAudioTracks())).connect(an); ac.resume(); ear = { an, buf: new Float32Array(2048) }; }
    ear.an.getFloatTimeDomainData(ear.buf); return ear.buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  } };
})();
