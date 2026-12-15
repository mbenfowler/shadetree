/* Playing together. One player hosts a room and gets a five-letter code; the others type it in.
   A public broker (the PeerJS cloud) introduces the browsers to each other. After that everything goes straight
   from browser to browser: where each Jeep is, what is said on the CB, and voices. Nothing is stored anywhere:
   each player's project stays in their own browser, exactly as when playing alone.

   Room is the part with the rules in it and knows nothing about the network, so it can be tested with a pretend one.
   window.ShadetreeNet in the browser; { Room, makeCode } in Node. */
(function (root) {
  'use strict';
  var PREFIX = 'st5-', LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ', MAX = 6;
  function makeCode(rand) { var s = ''; for (var i = 0; i < 5; i++) s += LETTERS.charAt(Math.floor((rand || Math.random)() * LETTERS.length)); return s; }
  function cleanCode(text) { return String(text || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5); }

  // make(id) gives an endpoint on the network: { onOpen(fn(id)), onConn(fn(link)), onError(fn(kind)), connect(id) -> link, close() }
  // a link is { peer, send(obj), onData(fn(obj)), onOpen(fn), onClose(fn), close() }
  function Room(make, rand) {
    var ep = null, me = { name: '', cb: false }, peers = {}, handlers = {}, st = { status: 'off', code: '', role: '', error: '' };
    function emit(type, a, b, c) { (handlers[type] || []).forEach(function (fn) { fn(a, b, c); }); }
    function set(status, error) { st.status = status; st.error = error || ''; emit('status'); }
    function hello(link) { link.send({ t: 'hello', d: { name: me.name, cb: me.cb } }); }
    function adopt(link) {
      if (peers[link.peer] || Object.keys(peers).length >= MAX - 1) { if (!peers[link.peer]) link.close(); return; }
      var p = peers[link.peer] = { id: link.peer, link: link, name: '', cb: false, open: false };
      link.onOpen(function () {
        if (peers[p.id] !== p) return;
        p.open = true;
        hello(link);
        // the host tells a newcomer who else is here, and the newcomer calls each of them
        if (st.role === 'host') link.send({ t: 'roster', d: Object.keys(peers).filter(function (id) { return id !== p.id && peers[id].open; }) });
        if (st.role === 'guest' && st.status !== 'open') set('open');
        emit('peers');
      });
      link.onData(function (m) {
        if (!m || typeof m.t !== 'string' || peers[p.id] !== p) return;
        if (m.t === 'hello') { p.name = String((m.d || {}).name || '').slice(0, 20); p.cb = !!(m.d || {}).cb; emit('peers'); }
        else if (m.t === 'roster') { if (st.role === 'guest') (m.d || []).forEach(function (id) { if (!peers[id] && id !== st.id) adopt(ep.connect(id)); }); }
        else emit(m.t, m.d, p.id, p.name || 'Somebody');
      });
      link.onClose(function () {
        if (peers[p.id] !== p) return;
        delete peers[p.id];
        emit('gone', p.id);
        emit('peers');
        if (st.role === 'guest' && p.id === PREFIX + st.code && !Object.keys(peers).length) set('error', 'The host has gone.');
      });
    }
    function open(id, role, code, tries) {
      st.role = role; st.code = code; set('opening');
      ep = make(id);
      var mine = ep;
      ep.onOpen(function (got) {
        if (ep !== mine) return;
        st.id = got || id;
        if (role === 'host') set('open'); else adopt(ep.connect(PREFIX + code));
      });
      ep.onConn(function (link) { if (ep === mine) adopt(link); });
      ep.onError(function (kind) {
        if (ep !== mine) return;
        if (kind === 'unavailable-id' && role === 'host' && (tries || 0) < 4) { ep.close(); open(PREFIX + (code = makeCode(rand)), role, code, (tries || 0) + 1); return; }
        if (kind === 'peer-unavailable') { if (st.status !== 'open') set('error', 'No room with that code.'); return; }
        if (st.status !== 'open') set('error', kind === 'network' || kind === 'server-error' || kind === 'socket-error' ? 'Could not reach the service that connects players.' : 'Could not connect (' + kind + ').');
      });
    }
    var room = {
      host: function (name) { room.leave(); me.name = String(name || 'Driver').slice(0, 20); var code = makeCode(rand); open(PREFIX + code, 'host', code); return code; },
      join: function (code, name) {
        room.leave(); me.name = String(name || 'Driver').slice(0, 20); code = cleanCode(code);
        if (code.length !== 5) { st.role = 'guest'; st.code = code; set('error', 'A room code is five letters.'); return; }
        open(null, 'guest', code);
      },
      leave: function () {
        if (ep) { var old = ep; ep = null; Object.keys(peers).forEach(function (id) { try { peers[id].link.close(); } catch (err) { /* gone */ } }); try { old.close(); } catch (err) { /* gone */ } }
        peers = {}; st.role = ''; st.code = ''; st.id = '';
        if (st.status !== 'off') { set('off'); emit('peers'); }
      },
      send: function (type, data) { Object.keys(peers).forEach(function (id) { if (peers[id].open) { try { peers[id].link.send({ t: type, d: data }); } catch (err) { /* it will close itself */ } } }); },
      on: function (type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
      setCb: function (has) { has = !!has; if (has === me.cb) return; me.cb = has; Object.keys(peers).forEach(function (id) { if (peers[id].open) hello(peers[id].link); }); },
      state: function () {
        return { status: st.status, code: st.code, role: st.role, error: st.error, id: st.id, name: me.name, cb: me.cb,
          peers: Object.keys(peers).filter(function (id) { return peers[id].open; }).map(function (id) { return { id: id, name: peers[id].name || 'Somebody', cb: peers[id].cb }; }) };
      },
      _endpoint: function () { return ep; }
    };
    return room;
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { Room: Room, makeCode: makeCode, cleanCode: cleanCode, PREFIX: PREFIX }; return; }

  // ---------- the real network: PeerJS ----------
  function wrap(c) {
    return { peer: c.peer, send: function (o) { c.send(o); }, onData: function (fn) { c.on('data', fn); },
      onOpen: function (fn) { if (c.open) fn(); else c.on('open', fn); }, onClose: function (fn) { c.on('close', fn); c.on('error', fn); }, close: function () { c.close(); } };
  }
  function endpoint(id) {
    var p = id ? new root.Peer(id) : new root.Peer();
    p.on('call', function (call) { call.answer(); call.on('stream', function (s) { hear(call.peer, s); }); });
    return { raw: p, onOpen: function (fn) { p.on('open', fn); }, onConn: function (fn) { p.on('connection', function (c) { fn(wrap(c)); }); },
      onError: function (fn) { p.on('error', function (e) { fn((e && e.type) || 'error'); }); }, connect: function (to) { return wrap(p.connect(to, { reliable: true })); }, close: function () { p.destroy(); } };
  }
  var Net = Room(endpoint), KEY = 'shadetree.net', saved = {};
  try { saved = JSON.parse(root.localStorage.getItem(KEY)) || {}; } catch (err) { saved = {}; }
  Net.available = !!root.Peer;
  Net.saved = function () { return { name: saved.name || '', code: saved.code || '' }; };
  Net.remember = function (name, code) { saved = { name: name || saved.name || '', code: code === undefined ? saved.code || '' : code }; try { root.localStorage.setItem(KEY, JSON.stringify(saved)); } catch (err) { /* storage may be off */ } };

  // ---------- voice over the CB: hold to talk ----------
  // Your microphone is only asked for the first time you hold the key, and only sent while you hold it.
  var mic = null, asking = false, calls = {}, ears = {}, onAir = {}, ac = null, talking = false;
  function shape() { var c = new Float32Array(512); for (var i = 0; i < 512; i++) { var x = i / 255.5 - 1; c[i] = Math.tanh(4 * x) / Math.tanh(4); } return c; }
  function hear(id, stream) {
    try {
      var AC = root.AudioContext || root.webkitAudioContext;
      ac = ac || new AC();
      if (ac.state === 'suspended') ac.resume();
      var el = new root.Audio(); el.muted = true; el.srcObject = stream; el.play().catch(function () {});     // some browsers only run a remote stream that is attached to something
      var src = ac.createMediaStreamSource(stream), hp = ac.createBiquadFilter(), lp = ac.createBiquadFilter(), ws = ac.createWaveShaper(), g = ac.createGain();
      hp.type = 'highpass'; hp.frequency.value = 420; lp.type = 'lowpass'; lp.frequency.value = 2600; ws.curve = shape(); g.gain.value = 0;
      src.connect(hp); hp.connect(lp); lp.connect(ws); ws.connect(g); g.connect(ac.destination);
      ears[id] = { gain: g, el: el };
      level(id);
    } catch (err) { /* no sound from this one */ }
  }
  function level(id) { if (ears[id] && ac) ears[id].gain.gain.setTargetAtTime(onAir[id] && Net.state().cb ? 0.9 : 0, ac.currentTime, 0.02); }
  function ring() { if (!mic) return; var raw = (Net._endpoint() || {}).raw; if (!raw) return; Net.state().peers.forEach(function (p) { if (!calls[p.id]) { try { calls[p.id] = raw.call(p.id, mic); } catch (err) { /* later */ } } }); }
  Net.on('ptt', function (d, id) { onAir[id] = !!(d && d.on); level(id); });
  Net.on('gone', function (id) { delete calls[id]; delete onAir[id]; if (ears[id]) { try { ears[id].gain.disconnect(); } catch (err) { /* gone */ } delete ears[id]; } });
  Net.on('peers', ring);
  Net.on('status', function () { if (Net.state().status === 'off') { calls = {}; onAir = {}; ears = {}; } });
  // Key down or up. Returns 'ok', 'asking' (the browser is asking for the microphone) or 'denied'.
  Net.talk = function (on) {
    talking = !!on;
    if (mic) { mic.getAudioTracks().forEach(function (t) { t.enabled = talking; }); Net.send('ptt', { on: talking }); return 'ok'; }
    if (!on) return 'ok';
    if (Net.micDenied || !root.navigator.mediaDevices) return 'denied';
    if (asking) return 'asking';
    asking = true;
    root.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (s) {
      mic = s; asking = false; s.getAudioTracks().forEach(function (t) { t.enabled = talking; }); ring(); if (talking) Net.send('ptt', { on: true });
    }, function () { asking = false; Net.micDenied = true; });
    return 'asking';
  };
  Net._voice = function () { return { mic: !!mic, calls: Object.keys(calls).length, ears: Object.keys(ears).length, onAir: Object.keys(onAir).filter(function (k) { return onAir[k]; }).length }; };
  root.ShadetreeNet = Net;
})(typeof window !== 'undefined' ? window : globalThis);
