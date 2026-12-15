/* The radio. Three stations, all made up on the spot from oscillators and noise: no recordings, no real songs, no real words.
   A station is a pure function from a bar number to a list of notes (compose), and a small synth that plays them (player).
   Bar numbers come from the wall clock, so a station carries on whether or not anyone is listening, and the shop radio and
   the one in the dash are on the same song. window.ShadetreeRadio in the browser; the composer also loads in Node for tests. */
(function (root) {
  'use strict';
  var STATIONS = [
    { id: 'talk', name: 'Talk', dial: 'AM 740', bar: 4, cycle: 30, am: true },
    { id: 'rock', name: 'Classic rock', dial: 'FM 97.5', bar: 2, cycle: 36 },
    { id: 'grass', name: 'Bluegrass', dial: 'FM 90.1', bar: 1.2, cycle: 40 },
    { id: 'country', name: 'Outlaw country', dial: 'FM 102.9', bar: 2.5, cycle: 28 },
    { id: 'surf', name: 'Surf rock', dial: 'FM 94.3', bar: 1.5, cycle: 32 },
    { id: 'mariachi', name: 'Mariachi', dial: 'FM 88.5', bar: 1.1, cycle: 40 },
    { id: 'ball', name: 'Ball game', dial: 'AM 1260', bar: 4, cycle: 30, am: true },
    { id: 'far', name: 'Far-off station', dial: 'AM 1530', bar: 2.5, cycle: 28, am: true }   // how much of it gets through depends on the signal
  ];
  function station(id) { return STATIONS.filter(function (s) { return s.id === id; })[0] || null; }
  function rng(seed) {
    var a = (seed >>> 0) + 0x9e3779b9;
    return function () { a |= 0; a = a + 0x6d2b79f5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function pick(r, list) { return list[Math.floor(r() * list.length)]; }
  var VOWELS = ['a', 'e', 'i', 'o', 'u', 'uh', 'ae'];

  // ---------- talk: people saying nothing, with feeling ----------
  // A run of made-up syllables for one voice between t0 and t1. Pitch falls through a phrase; one in five ends as a question.
  function mumble(r, out, voice, t0, t1, f0, speed) {
    var t = t0;
    while (t < t1 - 0.5) {
      var n = 3 + Math.floor(r() * 8), ask = r() < 0.2, i;
      for (i = 0; i < n && t < t1 - 0.2; i++) {
        var stress = r() < 0.3, d = (0.1 + r() * 0.07 + (stress ? 0.06 : 0) + (i === n - 1 ? 0.07 : 0)) / speed, k = i / n;
        var f = f0 * (1.14 - 0.24 * k + (stress ? 0.1 : 0) + (r() - 0.5) * 0.06), end = i === n - 1 ? (ask ? 1.28 : 0.82) : 0.97;
        out.push({ t: t, k: 'syl', voice: voice, d: d, f: f, f2: f * end, vowel: pick(r, VOWELS), cons: pick(r, ['', '', 's', 'm', 't', 't', 'm']), v: stress ? 1 : 0.8 });
        t += d + 0.012;
      }
      t += (0.22 + r() * 0.5) / speed;
    }
  }
  function talkBar(n) {
    var k = ((n % 30) + 30) % 30, r = rng(1000003 + n), ev = [], show = rng(77 + Math.floor(n / 30));
    var hostF = 104 + show() * 18, callA = 175 + show() * 40, callB = 88 + show() * 14;
    if (k === 0) {                                             // the station ident: four chimes and a quick word
      [0, 4, 7, 12].forEach(function (s, i) { ev.push({ t: 0.1 + i * 0.22, k: 'chime', m: 72 + s, d: 0.9, v: 0.7 }); });
      mumble(r, ev, 'host', 1.5, 3.9, hostF * 1.08, 1.25);
    } else if (k >= 8 && k <= 11 || k >= 16 && k <= 20) {      // a caller on a bad line, the host agreeing now and then
      var who = k <= 11 ? callA : callB;
      mumble(r, ev, 'caller', 0.1, 4, who, k <= 11 ? 1.1 : 0.9);
      if (r() < 0.6) { var at = 1 + r() * 2; ev.push({ t: at, k: 'syl', voice: 'host', d: 0.16, f: hostF, f2: hostF * 0.9, vowel: 'uh', cons: 'm', v: 0.6 }, { t: at + 0.2, k: 'syl', voice: 'host', d: 0.22, f: hostF * 1.1, f2: hostF * 0.85, vowel: 'uh', cons: 'm', v: 0.6 }); }
      if (k === 20) for (var h = 0; h < 4; h++) ev.push({ t: 3.1 + h * 0.17, k: 'syl', voice: 'host', d: 0.11, f: hostF * (1.5 - h * 0.1), f2: hostF * (1.35 - h * 0.1), vowel: 'a', cons: '', v: 0.9 });
    } else if (k >= 27) {                                      // the adverts: faster, brighter, a chime to finish
      mumble(r, ev, 'host', 0.1, k === 29 ? 3.1 : 4, hostF * 1.22, 1.45);
      if (k === 29) [7, 4, 12].forEach(function (s, i) { ev.push({ t: 3.2 + i * 0.18, k: 'chime', m: 72 + s, d: 0.6, v: 0.6 }); });
    } else mumble(r, ev, 'host', 0.1, 4, hostF, 1);
    return ev;
  }
  // The few bars of patter between songs on the music stations.
  function djBar(n, len, f0) { var ev = []; mumble(rng(31337 + n), ev, 'host', 0.05, len, f0, 1.15); return ev; }

  // ---------- classic rock: 120 beats a minute, two guitars' worth of fifths, a singer with no words ----------
  var ROCK_VERSE = [[0, 0, 10, 5], [0, 5, 0, 7], [0, 3, 5, 0], [0, 0, 5, 5]], ROCK_CHORUS = [[5, 0, 7, 0], [10, 5, 0, 0], [0, 7, 10, 5]];
  var ROCK_RIFF = ['x.xmx.xm', 'xmmxmmx.', 'x.x.xmxx', 'xxm.xxm.'], PENT_MINOR = [0, 3, 5, 7, 10, 12, 15, 17];
  function rockBar(n) {
    var k = ((n % 36) + 36) % 36, s = Math.floor(n / 36), sr = rng(5003 + s), r = rng(2000003 + n), ev = [], e = 0.25, i;
    var root = pick(sr, [40, 45, 43, 38]), verse = pick(sr, ROCK_VERSE), chorus = pick(sr, ROCK_CHORUS), riff = pick(sr, ROCK_RIFF), tune = rng(9001 + s * 7);
    if (k >= 32) return djBar(n, 2, 118);
    var part = k < 4 ? 'intro' : k < 12 ? 'verse' : k < 20 ? 'chorus' : k < 28 ? 'solo' : 'chorus';
    var ch = root + (part === 'chorus' ? chorus : verse)[k % 4], last = k === 3 || k === 11 || k === 19 || k === 27, end = k === 31;
    if (end) {                                                 // the big finish: one chord left to ring
      ev.push({ t: 0, k: 'gtr', m: ch, d: 1.8, v: 1 }, { t: 0, k: 'bass', m: ch < 46 ? ch : ch - 12, d: 1.6, v: 1 }, { t: 0, k: 'kick', v: 1 }, { t: 0, k: 'crash', v: 1 });
      for (i = 0; i < 6; i++) ev.push({ t: 0.9 + i * 0.09, k: 'snare', v: 0.5 + i * 0.08 });
      return ev;
    }
    // drums
    if (part !== 'intro' || k >= 2) {
      for (i = 0; i < 8; i++) ev.push({ t: i * e, k: 'hat', v: i % 2 ? 0.5 : 0.8, open: part === 'chorus' && i % 4 === 2 });
      ev.push({ t: 0, k: 'kick', v: 1 }, { t: 1, k: 'kick', v: 0.9 }, { t: 0.5, k: 'snare', v: 1 }, { t: 1.5, k: 'snare', v: 1 });
      if (r() < 0.6) ev.push({ t: 1.25, k: 'kick', v: 0.7 });
      if (last) for (i = 0; i < 4; i++) ev.push({ t: 1.5 + i * 0.125, k: 'snare', v: 0.6 + i * 0.12 });
      if ((part === 'chorus' || part === 'solo') && k % 4 === 0) ev.push({ t: 0, k: 'crash', v: 0.8 });
    }
    // rhythm guitar and bass
    if (part === 'chorus') ev.push({ t: 0, k: 'gtr', m: ch, d: 0.7, v: 1 }, { t: 0.75, k: 'gtr', m: ch, d: 0.45, v: 0.85 }, { t: 1.25, k: 'gtr', m: ch, d: 0.7, v: 0.95 });
    else for (i = 0; i < 8; i++) { var c = riff.charAt(i); if (c !== '.') ev.push({ t: i * e, k: 'gtr', m: ch, d: c === 'm' ? 0.08 : 0.2, v: c === 'm' ? 0.6 : 1 }); }
    if (part !== 'intro') for (i = 0; i < 8; i++) ev.push({ t: i * e, k: 'bass', m: (ch < 46 ? ch : ch - 12) + (i === 7 && r() < 0.5 ? 7 : 0), d: 0.2, v: i % 2 ? 0.75 : 1 });
    // the tune: the same four bars each time round, sung in the verse and chorus, played on the guitar in the solo
    var tr = rng(700 + s * 13 + (part === 'chorus' ? 50 : 0) + k % 4), at = 0, deg = 2 + Math.floor(tune() * 3);
    if (part === 'solo') {
      var lr = rng(4242 + n), d2 = 3 + Math.floor(lr() * 3);
      for (i = 0; i < 8; i++) {
        if (lr() < 0.18) continue;
        d2 = Math.max(0, Math.min(7, d2 + Math.floor(lr() * 5) - 2));
        var long = lr() < 0.25 && i < 7;
        ev.push({ t: i * e, k: 'lead', m: root + 24 + PENT_MINOR[d2], d: long ? 0.46 : 0.22, v: 0.9, bend: long && lr() < 0.6 });
        if (long) i++;
      }
    } else if (part !== 'intro') {
      while (at < 1.75) {
        var len = pick(tr, [0.25, 0.25, 0.5, 0.5, 0.75]);
        deg = Math.max(0, Math.min(4, deg + Math.floor(tr() * 3) - 1));
        if (tr() < 0.82) {
          ev.push({ t: at, k: 'sing', voice: 'singer', m: root + 24 + PENT_MINOR[deg] - (root > 42 ? 12 : 0), d: Math.min(len, 2 - at) - 0.03, vowel: pick(tr, ['a', 'o', 'e', 'ae', 'u']), v: part === 'chorus' ? 1 : 0.85 });
        }
        at += len;
      }
    }
    return ev.sort(function (a, b) { return a.t - b.t; });
  }

  // ---------- bluegrass: banjo rolls, a bass on one and three, a mandolin chopping two and four, a fiddle, two singers ----------
  var GRASS_PROG = [[0, 0, 5, 0, 0, 7, 0, 0], [0, 5, 0, 7, 0, 5, 7, 0], [0, 0, 7, 7, 7, 7, 0, 0], [0, 5, 0, 0, 0, 5, 7, 0]];
  var ROLLS = [[1, 2, 3, 1, 3, 2, 1, 3], [0, 2, 1, 3, 0, 2, 1, 3], [1, 2, 3, 1, 2, 3, 1, 2]], PENT_MAJOR = [0, 2, 4, 7, 9, 12, 14, 16];
  function grassBar(n) {
    var k = ((n % 40) + 40) % 40, s = Math.floor(n / 40), sr = rng(8009 + s), r = rng(3000017 + n), ev = [], e = 0.15, i;
    var key = pick(sr, [55, 57, 50, 48]), prog = pick(sr, GRASS_PROG);
    if (k >= 36) return djBar(n, 1.2, 126);
    var part = k < 8 ? 'banjo' : k < 16 ? 'verse' : k < 24 ? 'chorus' : k < 32 ? 'fiddle' : 'chorus';
    var step = k < 32 ? prog[k % 8] : prog[4 + k % 4], ch = key + step, low = ch - 12, sung = part === 'verse' || part === 'chorus';
    if (k === 35) {                                            // the tag: a run up the scale and a last chord
      [0, 2, 3, 4, 7, 9].forEach(function (d, j) { ev.push({ t: j * 0.1, k: 'pick', m: key - 12 + d, d: 0.2, v: 0.9 }); });
      ev.push({ t: 0.6, k: 'pick', m: key, d: 0.5, v: 1 }, { t: 0.6, k: 'ubass', m: key - 12, d: 0.5, v: 1 }, { t: 0.6, k: 'chop', m: key + 12, d: 0.4, v: 1 }, { t: 0.6, k: 'banjo', m: key + 12, d: 0.4, v: 1 });
      return ev;
    }
    ev.push({ t: 0, k: 'ubass', m: low, d: 0.26, v: 1 }, { t: 0.6, k: 'ubass', m: low + (low + 7 > 50 ? -5 : 7), d: 0.26, v: 0.9 });
    ev.push({ t: 0.3, k: 'chop', m: ch + 12, d: 0.05, v: 1 }, { t: 0.9, k: 'chop', m: ch + 12, d: 0.05, v: 1 });
    // the banjo never stops; in its own break it carries the tune on the strong beats
    var tones = [ch, ch + 4, ch + 7, key + 19 > 79 ? key + 7 : key + 19], roll = ROLLS[(s + Math.floor(k / 2)) % 3], tr = rng(600 + s * 17 + k % 8), deg = 2 + Math.floor(tr() * 3);
    for (i = 0; i < 8; i++) {
      var note = tones[roll[i]];
      if (part === 'banjo' && i % 4 === 0) { deg = Math.max(0, Math.min(7, deg + Math.floor(tr() * 5) - 2)); note = key + PENT_MAJOR[deg]; }
      ev.push({ t: i * e, k: 'banjo', m: note, d: 0.2, v: (part === 'banjo' ? 1 : 0.5) * (i % 4 === 0 ? 1 : 0.8) });
    }
    if (k % 8 === 7 && k < 32) [0, 2, 3, 4, 7, 9, 12].forEach(function (d, j) { ev.push({ t: 0.15 + j * 0.15, k: 'pick', m: key - 12 + d, d: 0.18, v: 0.8 }); });
    if (part === 'fiddle') {
      var fr = rng(5150 + s * 3 + k % 8), fd = 3 + Math.floor(fr() * 3), at = 0;
      while (at < 1.19) {
        var len = pick(fr, [0.3, 0.15, 0.15, 0.3, 0.6]);
        len = Math.min(len, 1.2 - at);
        fd = Math.max(0, Math.min(7, fd + Math.floor(fr() * 5) - 2));
        ev.push({ t: at, k: 'fiddle', m: key + 12 + PENT_MAJOR[fd], d: len, v: 0.9, slide: len >= 0.3 && fr() < 0.5, drone: len >= 0.6 ? ch + 7 : 0 });
        at += len;
      }
    } else if (sung) {
      var vr = rng(910 + s * 29 + (part === 'chorus' ? 40 : 0) + k % 8), vd = 2 + Math.floor(vr() * 3), vt = 0;
      while (vt < 1.19) {
        var vl = Math.min(pick(vr, [0.3, 0.3, 0.6, 0.15, 0.6]), 1.2 - vt);
        vd = Math.max(0, Math.min(6, vd + Math.floor(vr() * 3) - 1));
        if (vr() < 0.85 && k % 8 !== 7) {
          var vow = pick(vr, ['a', 'e', 'o', 'ae', 'i']), m = key + PENT_MAJOR[vd] + (key > 52 ? 0 : 12);
          ev.push({ t: vt, k: 'sing', voice: 'singer', m: m, d: vl - 0.02, vowel: vow, v: 0.9 });
          if (part === 'chorus') ev.push({ t: vt, k: 'sing', voice: 'tenor', m: key + PENT_MAJOR[Math.min(7, vd + 2)] + (key > 52 ? 0 : 12), d: vl - 0.02, vowel: vow, v: 0.6 });
        }
        vt += vl;
      }
    }
    return ev.sort(function (a, b) { return a.t - b.t; });
  }
  // ---------- outlaw country: a slow shuffle, a twangy guitar, a steel guitar sliding about, a low voice ----------
  var COUNTRY_PROG = [[0, 0, 5, 5, 7, 7, 0, 0], [0, 5, 0, 0, 7, 7, 0, 0], [0, 0, 5, 0, 0, 7, 0, 0]];
  function countryBar(n) {
    var k = ((n % 28) + 28) % 28, s = Math.floor(n / 28), sr = rng(12007 + s), r = rng(4000037 + n), ev = [], b = 0.625, sw = b * 2 / 3, i;
    var key = pick(sr, [40, 45, 43, 38]), prog = pick(sr, COUNTRY_PROG);
    if (k >= 26) return djBar(n, 2.5, 96);
    var part = k < 4 ? 'intro' : k < 12 ? 'verse' : k < 20 ? 'chorus' : k < 24 ? 'steel' : 'tag';
    var ch = key + (part === 'tag' ? [7, 0][k - 24] : prog[(k + 4) % 8]), hi = key > 42 ? key + 12 : key + 24;
    if (k === 25) {                                            // the last chord, left to ring
      ev.push({ t: 0, k: 'ubass', m: ch, d: 1.6, v: 1 }, { t: 0, k: 'twang', m: ch + 12, d: 1.2, v: 1 }, { t: 0.05, k: 'twang', m: ch + 19, d: 1.2, v: 0.8 }, { t: 0.1, k: 'twang', m: ch + 24, d: 1.2, v: 0.8 });
      ev.push({ t: 0, k: 'steel', m: hi + 4, d: 2, v: 0.8, slide: true }, { t: 0, k: 'kick', v: 0.6 }, { t: 0, k: 'brush', v: 0.8 });
      return ev;
    }
    for (i = 0; i < 4; i++) {
      ev.push({ t: i * b + sw, k: 'brush', v: 0.35 });
      if (i % 2) ev.push({ t: i * b, k: 'brush', v: 0.85 }, { t: i * b, k: 'stab', ms: [ch + 12, ch + 16, ch + 19], d: 0.09, v: 0.6 }, { t: i * b + sw, k: 'stab', ms: [ch + 12, ch + 16, ch + 19], d: 0.07, v: 0.4 });
      else ev.push({ t: i * b, k: 'kick', v: 0.6 }, { t: i * b, k: 'ubass', m: i ? (ch + 7 > 52 ? ch - 5 : ch + 7) : ch, d: 0.4, v: 1 }, { t: i * b, k: 'twang', m: ch + 12 + (i ? 7 : 0), d: 0.3, v: 0.7 });
    }
    if (k % 4 === 3) [0, 2, 4, 7].forEach(function (d, j) { ev.push({ t: 2 * b + (j >> 1) * b + (j % 2 ? sw : 0), k: 'twang', m: key + 24 + d - (key > 42 ? 12 : 0), d: 0.25, v: 0.9, slide: j === 2 }); });
    var tr = rng(1500 + s * 23 + (part === 'chorus' ? 60 : part === 'verse' ? 0 : 120) + k % 8), deg = 1 + Math.floor(tr() * 4);
    if (part === 'intro' || part === 'steel') {
      for (i = 0; i < 2; i++) { deg = Math.max(0, Math.min(7, deg + Math.floor(tr() * 5) - 2)); ev.push({ t: i * 2 * b, k: 'steel', m: hi + PENT_MAJOR[deg], d: 2 * b - 0.05, v: 0.9, slide: true }); }
    } else {
      if (k % 2 === 0) ev.push({ t: 0, k: 'steel', m: hi + (ch - key) % 12 + 4, d: 2.3, v: 0.35, slide: true });
      for (i = 0; i < 8; i++) {
        var at = (i >> 1) * b + (i % 2 ? sw : 0), longer = tr() < 0.35 && i < 7;
        if (tr() < 0.3 || (k % 4 === 3 && i > 3)) continue;
        deg = Math.max(0, Math.min(5, deg + Math.floor(tr() * 3) - 1));
        var len = (longer ? b : i % 2 ? b - sw : sw) - 0.03, low = key + 12 + PENT_MAJOR[deg] - (key > 42 ? 12 : 0), vow = pick(tr, ['o', 'a', 'uh', 'u', 'ae']);
        ev.push({ t: at, k: 'sing', voice: 'singer', m: low, d: len, vowel: vow, v: 0.95 });
        if (part === 'chorus') ev.push({ t: at, k: 'sing', voice: 'tenor', m: key + 12 + PENT_MAJOR[deg + 2] - (key > 42 ? 12 : 0), d: len, vowel: vow, v: 0.5 });
        if (longer) i++;
      }
    }
    return ev;
  }

  // ---------- surf rock: one guitar picked as fast as it will go, soaked in echo, over a drummer who loves his tom-toms ----------
  var SURF_SCALE = [0, 1, 4, 5, 7, 8, 10, 12, 13, 16], SURF_PROG = [[0, 0, -2, 0], [0, -2, -4, -5], [0, 0, 5, 7]];
  function surfBar(n) {
    var k = ((n % 32) + 32) % 32, s = Math.floor(n / 32), sr = rng(15013 + s), ev = [], b = 0.375, e = b / 2, x = b / 4, i, j;
    var key = pick(sr, [52, 57, 50, 55]), prog = pick(sr, SURF_PROG);
    if (k >= 30) return djBar(n, 1.5, 128);
    var part = k < 4 ? 'drums' : k < 12 ? 'a' : k < 20 ? 'b' : k < 28 ? 'a' : 'end', root = part === 'b' ? key + 5 : key, ch = root + prog[k % 4];
    if (part === 'end') {
      if (k === 28) for (i = 0; i < 16; i++) ev.push({ t: i * x, k: 'surf', m: key + 26 - i * 2, d: 0.09, v: 0.9 }, { t: i * x, k: 'tom', f: 210 - i * 7, v: i % 4 ? 0.6 : 1 });
      else ev.push({ t: 0, k: 'surf', m: key, d: 1.3, v: 1 }, { t: 0, k: 'surf', m: key + 7, d: 1.3, v: 0.8 }, { t: 0, k: 'crash', v: 1 }, { t: 0, k: 'kick', v: 1 }, { t: 0, k: 'bass', m: key - 12, d: 1.2, v: 1 });
      return ev;
    }
    var fill = part === 'drums' || k === 11 || k === 19 || k === 27;
    ev.push({ t: 0, k: 'kick', v: 1 }, { t: 2 * b, k: 'kick', v: 0.9 }, { t: 2 * b + e, k: 'kick', v: 0.7 });
    if (fill) for (i = part === 'drums' ? 0 : 8; i < 16; i++) ev.push({ t: i * x, k: 'tom', f: [200, 165, 135, 105][i >> 2], v: i % 4 ? 0.6 : 1 });
    if (part !== 'drums') {
      ev.push({ t: b, k: 'snare', v: 1 }, { t: b + e, k: 'snare', v: 0.8 });
      if (!fill) ev.push({ t: 3 * b, k: 'snare', v: 1 });
      for (i = 0; i < 8; i++) {
        ev.push({ t: i * e, k: 'hat', v: i % 2 ? 0.35 : 0.55 }, { t: i * e, k: 'bass', m: ch - 12, d: 0.14, v: i % 2 ? 0.7 : 1 });
        if (i % 2) ev.push({ t: i * e, k: 'stab', ms: [ch, ch + 3, ch + 7], d: 0.07, v: 0.5 });
      }
      var tr = rng(801 + s * 11 + (part === 'b' ? 30 : 0) + k % 4), deg = 2 + Math.floor(tr() * 5);
      for (j = 0; j < 4; j++) {
        if (tr() > 0.35) deg = Math.max(0, Math.min(9, deg + Math.floor(tr() * 5) - 2));
        if (tr() < 0.12) continue;
        for (i = 0; i < 4; i++) ev.push({ t: j * b + i * x, k: 'surf', m: root + 12 + SURF_SCALE[deg], d: 0.085, v: i ? 0.7 : 1 });
      }
    }
    return ev;
  }

  // ---------- mariachi: oom-pah bass, an accordion, two trumpets a third apart, and somebody who cannot help shouting ----------
  var MAJOR = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19], MARI_PROG = [[0, 0, 7, 7, 7, 7, 0, 0], [0, 0, 0, 7, 7, 7, 7, 0], [0, 5, 7, 0, 0, 5, 7, 0]];
  function mariBar(n) {
    var k = ((n % 40) + 40) % 40, s = Math.floor(n / 40), sr = rng(17011 + s), ev = [], b = 0.275, i;
    var key = pick(sr, [55, 57, 53, 60]), prog = pick(sr, MARI_PROG);
    if (k >= 36) return djBar(n, 1.1, 138);
    var part = k < 8 ? 'horns' : k < 16 ? 'verse' : k < 24 ? 'squeeze' : k < 32 ? 'chorus' : 'out';
    var ch = key + (k < 32 ? prog[k % 8] : [0, 7, 7, 0][k - 32]), low = ch - 12 > 53 ? ch - 24 : ch - 12, triad = [ch, ch + 4, ch + 7];
    if (k === 35) {                                            // two stamps to finish
      [[0, key + 7], [2 * b, key]].forEach(function (c) {
        ev.push({ t: c[0], k: 'accord', ms: [c[1], c[1] + 4, c[1] + 7], d: 0.16, v: 1 }, { t: c[0], k: 'ubass', m: c[1] - 12, d: 0.2, v: 1 }, { t: c[0], k: 'trumpet', m: c[1] + 16, d: 0.16, v: 1 }, { t: c[0], k: 'trumpet', m: c[1] + 12, d: 0.16, v: 0.8 });
      });
      return ev;
    }
    ev.push({ t: 0, k: 'ubass', m: low, d: 0.2, v: 1 }, { t: 2 * b, k: 'ubass', m: low + 7 > 55 ? low - 5 : low + 7, d: 0.2, v: 0.9 });
    [b, 3 * b].forEach(function (t) { ev.push({ t: t, k: 'accord', ms: triad, d: 0.1, v: 0.6 }, { t: t, k: 'chop', m: ch + 12, d: 0.04, v: 0.6 }, { t: t + b / 2, k: 'chop', m: ch + 12, d: 0.03, v: 0.35 }); });
    var tr = rng(1201 + s * 19 + ({ horns: 0, verse: 40, squeeze: 80, chorus: 120, out: 0 })[part] + k % 8), deg = 4 + Math.floor(tr() * 4), at = 0, sung = part === 'verse' || part === 'chorus';
    while (at < 4 * b - 0.01) {
      var len = Math.min(part === 'squeeze' ? pick(tr, [b / 2, b / 2, b / 2, b]) : pick(tr, [b, b, 2 * b, b / 2, b / 2]), 4 * b - at);
      deg = Math.max(2, Math.min(9, deg + Math.floor(tr() * 5) - 2));
      var play = tr() < 0.88, m = key + MAJOR[deg], m3 = key + MAJOR[deg - 2];
      if (play && part === 'squeeze') ev.push({ t: at, k: 'accord', ms: [m + 12], d: len - 0.02, v: 1 });
      else if (play && sung) {
        var vow = pick(tr, ['a', 'o', 'e', 'i', 'a']), up = key < 56 ? 12 : 0;
        ev.push({ t: at, k: 'sing', voice: 'singer', m: m3 + up, d: len - 0.02, vowel: vow, v: 0.9 }, { t: at, k: 'sing', voice: 'tenor', m: m + up, d: len - 0.02, vowel: vow, v: 0.6 });
      } else if (play) ev.push({ t: at, k: 'trumpet', m: m + 12, d: len - 0.02, v: 1 }, { t: at, k: 'trumpet', m: m3 + 12, d: len - 0.02, v: 0.7 });
      at += len;
    }
    if (part === 'chorus' && k % 2) ev.push({ t: 2 * b, k: 'trumpet', m: ch + 16, d: b - 0.02, v: 0.7 }, { t: 3 * b, k: 'trumpet', m: ch + 19, d: b - 0.02, v: 0.7 });
    if (k === 16 || k === 31) {                                // the shout
      ev.push({ t: 0.05, k: 'syl', voice: 'caller', d: 0.1, f: 520, f2: 560, vowel: 'a', cons: '', v: 0.8 }, { t: 0.2, k: 'syl', voice: 'caller', d: 0.1, f: 560, f2: 600, vowel: 'a', cons: '', v: 0.8 }, { t: 0.36, k: 'syl', voice: 'caller', d: 0.7, f: 640, f2: 330, vowel: 'a', cons: '', v: 1 });
    }
    return ev;
  }

  // ---------- the ball game: a crowd, two men in a booth, and now and then somebody hits one ----------
  function hitAt(n) { var r = rng(6000011 + n), k = ((n % 30) + 30) % 30; return k < 28 && k > 0 && r() < 0.28 ? 1.2 + r() * 1.6 : 0; }   // when in bar n the bat connects; 0 for not at all
  function ballBar(n) {
    var k = ((n % 30) + 30) % 30, r = rng(7000003 + n), ev = [], game = rng(303 + Math.floor(n / 30)), booth = 110 + game() * 14, colour = 92 + game() * 10, hit = hitAt(n), prev = hitAt(n - 1), i;
    if (hit) ev.push({ t: 0, k: 'crowd', d: hit + 0.15, v: 0.45, v2: 0.5 }, { t: hit, k: 'crack', v: 1 }, { t: hit + 0.05, k: 'crowd', d: 4.1 - hit, v: 0.5, v2: 1.4 });
    else if (prev) ev.push({ t: 0, k: 'crowd', d: 4.15, v: 1.4, v2: 0.5 });
    else ev.push({ t: 0, k: 'crowd', d: 4.15, v: k >= 28 ? 0.3 : 0.45, v2: k >= 28 ? 0.3 : 0.45 });
    if (k >= 28) {                                             // between innings: the organist noodles
      var deg = 3 + Math.floor(r() * 3);
      for (i = 0; i < 12; i++) { deg = Math.max(0, Math.min(9, deg + Math.floor(r() * 5) - 2)); if (r() < 0.8) ev.push({ t: 0.2 + i * 0.3, k: 'organ', m: 67 + MAJOR[deg], d: 0.26, v: 0.7 }); }
    } else if (k === 0) {                                      // back from the break: a run up the organ and the crowd answers
      [0, 2, 4, 5, 7, 9, 11, 12].forEach(function (d, j) { ev.push({ t: 0.1 + j * 0.11, k: 'organ', m: 67 + d, d: j === 7 ? 0.6 : 0.1, v: 0.9 }); });
      ev.push({ t: 1.1, k: 'crowd', d: 1.4, v: 1.1, v2: 0.2 });
      mumble(r, ev, 'host', 2, 4, booth, 1);
    } else if (hit) { mumble(r, ev, 'host', 0.1, hit - 0.1, booth, 1); mumble(r, ev, 'host', hit + 0.15, 4, booth * 1.45, 1.5); }
    else if (prev) { mumble(r, ev, 'host', 0.05, 2, booth * 1.3, 1.35); mumble(r, ev, 'singer', 2.2, 4, colour, 0.95); }
    else if (r() < 0.3) mumble(r, ev, 'singer', 0.2, 4, colour, 0.9);
    else mumble(r, ev, 'host', 0.2, 4, booth, 0.9);
    return ev;
  }

  // ---------- a station from a long way off: a song under the static, and somebody else's broadcast leaking in ----------
  function farBar(n) {
    var ev = countryBar(n + 9000), r = rng(8000009 + n), i;
    for (i = 0; i < 3; i++) if (r() < 0.5) ev.push({ t: r() * 2.4, k: 'pop', v: 0.4 + r() * 0.6 });
    if (r() < 0.3) { var t0 = r() * 1.2; mumble(r, ev, 'caller', t0, t0 + 1.3, 205, 1.5); }
    return ev;
  }
  var COMPOSE = { talk: talkBar, rock: rockBar, grass: grassBar, country: countryBar, surf: surfBar, mariachi: mariBar, ball: ballBar, far: farBar };
  // The notes of bar n of a station: [{ t (seconds into the bar), k (what plays it), ... }], in time order. Always the same for the same n.
  function compose(id, n) { return COMPOSE[id](n).sort(function (a, b) { return a.t - b.t; }); }

  // ---------- the synth ----------
  var FORMANT = { a: [730, 1090, 2440], e: [530, 1840, 2480], i: [270, 2290, 3010], o: [570, 840, 2410], u: [300, 870, 2240], uh: [500, 1500, 2500], ae: [660, 1720, 2410] };
  function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function noiseBuffer(ac) {
    var b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0), r = rng(99);
    for (var i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    return b;
  }
  function clipCurve(k) { var c = new Float32Array(1024); for (var i = 0; i < 1024; i++) { var x = i / 511.5 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } return c; }
  // Everything one station needs, wired into `dest`. play(ev, T) sounds one note at audio time T. Works on a live or an offline context.
  function player(ac, dest, id) {
    var noise = noiseBuffer(ac), voices = {};
    function gain(v, to) { var g = ac.createGain(); g.gain.value = v; g.connect(to); return g; }
    function filt(type, f, q, to) { var b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }
    var level = ({ talk: 1.4, rock: 0.55, grass: 0.75, country: 0.7, surf: 0.6, mariachi: 0.75, ball: 1.25, far: 0.9 })[id] || 0.8, lines = [], echoIn = null;
    // The far-off station: the programme goes through a narrow, fading path, and static fills in whatever the signal leaves.
    var far = id === 'far' ? (function () {
      var fade = gain(0.3, dest), input = filt('bandpass', 1150, 0.7, fade), stat = gain(0.15, dest), whine = gain(0.008, dest);
      var hiss = ac.createBufferSource(); hiss.buffer = noise; hiss.loop = true; hiss.connect(filt('highpass', 500, 0.5, stat)); hiss.start();
      var lfo = ac.createOscillator(), depth = gain(0.2, fade.gain); lfo.frequency.value = 0.11; lfo.connect(depth); lfo.start();
      var tone = ac.createOscillator(), drift = ac.createOscillator(), dg = gain(700, tone.frequency); tone.frequency.value = 2900; drift.frequency.value = 0.07; drift.connect(dg); tone.connect(whine); tone.start(); drift.start();
      lines.push(hiss, lfo, tone, drift);
      return { input: input, set: function (r, T) { var w = 1 - r; fade.gain.setTargetAtTime(0.22 + 0.78 * r, T, 0.4); depth.gain.setTargetAtTime(0.2 * w, T, 0.4); stat.gain.setTargetAtTime(0.012 + 0.14 * w * Math.sqrt(w), T, 0.4); whine.gain.setTargetAtTime(0.011 * w, T, 0.4); } };
    })() : null;
    var mix = gain(level, far ? far.input : dest);
    // a tape echo, for the one guitar that needs it
    function echo() {
      if (echoIn) return echoIn;
      var d = ac.createDelay(1), fb = gain(0.36, d), wet = gain(0.5, mix); d.delayTime.value = 0.15; d.connect(filt('lowpass', 2800, 0.7, fb)); d.connect(wet);
      echoIn = gain(1, mix); echoIn.connect(d);
      return echoIn;
    }
    var amp = ac.createWaveShaper(); amp.curve = clipCurve(7); amp.connect(filt('lowpass', 2700, 0.8, gain(0.2, mix)));
    var ampIn = gain(0.55, amp);
    function osc(type, f, T, dur, to, slideFrom) {
      var o = ac.createOscillator(); o.type = type;
      if (slideFrom) { o.frequency.setValueAtTime(slideFrom, T); o.frequency.exponentialRampToValueAtTime(f, T + Math.min(0.09, dur / 2)); } else o.frequency.setValueAtTime(f, T);
      o.connect(to); o.start(T); o.stop(T + dur + 0.05);
      return o;
    }
    // a note that starts at once and dies away
    function pluck(type, f, T, dur, vol, to) {
      var g = gain(0, to); g.gain.setValueAtTime(vol, T); g.gain.exponentialRampToValueAtTime(vol * 0.001, T + dur);
      return osc(type, f, T, dur, g);
    }
    // a note that is held
    function hold(type, f, T, dur, vol, to, slideFrom) {
      var g = gain(0, to); g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(vol, T + 0.02); g.gain.setValueAtTime(vol, T + Math.max(0.03, dur - 0.04)); g.gain.linearRampToValueAtTime(0, T + dur);
      return osc(type, f, T, dur, g, slideFrom);
    }
    function burst(T, dur, vol, type, f, q, to) {
      var s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
      var g = gain(0, to || mix); g.gain.setValueAtTime(vol, T); g.gain.exponentialRampToValueAtTime(vol * 0.001, T + dur);
      s.connect(filt(type, f, q, g)); s.start(T, (T * 7.3) % 0.9); s.stop(T + dur + 0.02);
    }
    function vibrato(o, T, dur, depth) {
      var l = ac.createOscillator(), g = ac.createGain(); l.frequency.value = 5.6; g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(depth, T + Math.min(0.2, dur));
      l.connect(g); g.connect(o.frequency); l.start(T); l.stop(T + dur + 0.05);
    }
    // a voice: one buzzing source through three resonances that move from vowel to vowel. Made once, then driven note by note.
    function voice(name) {
      if (voices[name]) return voices[name];
      var phone = name === 'caller', out = phone ? filt('bandpass', 1300, 0.9, gain(1.5, mix)) : gain(name === 'tenor' ? 0.7 : 1, mix);
      var env = gain(0, out), src = ac.createOscillator(); src.type = 'sawtooth'; src.frequency.value = 110;
      var bands = [1, 0.55, 0.22].map(function (lvl, i) { var f = filt('bandpass', FORMANT.uh[i], 7, gain(lvl, env)); src.connect(f); return f; });
      var lfo = ac.createOscillator(), depth = ac.createGain(); lfo.frequency.value = name === 'host' || phone ? 4.1 : 5.4; depth.gain.value = 0; lfo.connect(depth); depth.connect(src.frequency);
      src.start(); lfo.start();
      return (voices[name] = { src: src, lfo: lfo, env: env, bands: bands, depth: depth, hiss: out });
    }
    function say(ev, T) {
      var v = voice(ev.voice), sung = ev.k === 'sing', f = sung ? hz(ev.m) : ev.f, f2 = sung ? f : ev.f2, F = FORMANT[ev.vowel] || FORMANT.uh, peak = 0.5 * ev.v, a = sung ? 0.04 : 0.022;
      if (ev.cons === 's') burst(T, 0.06, 0.05, 'highpass', 4200, 0.7, v.hiss);
      if (ev.cons === 't') burst(T, 0.02, 0.07, 'bandpass', 2600, 1, v.hiss);
      var on = T + (ev.cons === 's' ? 0.05 : ev.cons === 't' ? 0.02 : 0);
      v.src.frequency.setValueAtTime(sung ? f * 0.96 : f, on); v.src.frequency.linearRampToValueAtTime(f2, on + (sung ? 0.06 : ev.d));
      v.depth.gain.setValueAtTime(sung && ev.d > 0.25 ? f * 0.012 : f * 0.004, on);
      v.bands.forEach(function (b, i) { b.frequency.setTargetAtTime(ev.cons === 'm' ? [280, 1100, 2300][i] : F[i], T, 0.006); if (ev.cons === 'm') b.frequency.setTargetAtTime(F[i], on + 0.045, 0.012); });
      v.env.gain.setValueAtTime(0, on); v.env.gain.linearRampToValueAtTime(peak, on + a);
      v.env.gain.setValueAtTime(peak, T + Math.max(a + 0.03, ev.d - 0.045)); v.env.gain.linearRampToValueAtTime(0, T + ev.d);
    }
    var PLAY = {
      syl: say, sing: say,
      chime: function (ev, T) { pluck('sine', hz(ev.m), T, ev.d, 0.16 * ev.v, mix); pluck('sine', hz(ev.m) * 2.01, T, ev.d * 0.6, 0.05 * ev.v, mix); },
      kick: function (ev, T) { var o = pluck('sine', 60, T, 0.2, 0.9 * ev.v, mix); o.frequency.setValueAtTime(210, T); o.frequency.exponentialRampToValueAtTime(60, T + 0.09); },
      snare: function (ev, T) { burst(T, 0.15, 0.4 * ev.v, 'bandpass', 2100, 0.7); pluck('triangle', 190, T, 0.09, 0.3 * ev.v, mix); },
      hat: function (ev, T) { burst(T, ev.open ? 0.22 : 0.045, 0.13 * ev.v, 'highpass', 7200, 0.8); },
      crash: function (ev, T) { burst(T, 1.1, 0.22 * ev.v, 'highpass', 4800, 0.5); },
      gtr: function (ev, T) { var f = hz(ev.m); [1, 1.498, 2.003].forEach(function (x, i) { hold('sawtooth', f * x, T, ev.d, (i ? 0.2 : 0.28) * ev.v, ampIn); }); },
      lead: function (ev, T) {
        var f = hz(ev.m), o = hold('sawtooth', f, T, ev.d, 0.3 * ev.v, ampIn, ev.bend ? f * 0.89 : 0);
        if (ev.d > 0.3) vibrato(o, T + 0.12, ev.d - 0.12, f * 0.012);
      },
      bass: function (ev, T) { var f = hz(ev.m), lp = filt('lowpass', 520, 1, mix); pluck('sawtooth', f, T, ev.d + 0.12, 0.32 * ev.v, lp); pluck('sine', f, T, ev.d + 0.12, 0.3 * ev.v, mix); },
      ubass: function (ev, T) { var f = hz(ev.m); pluck('triangle', f, T, ev.d + 0.2, 0.5 * ev.v, mix); pluck('sine', f * 2, T, 0.08, 0.12 * ev.v, mix); },
      banjo: function (ev, T) { var f = hz(ev.m), bp = filt('bandpass', 2300, 0.9, mix); pluck('sawtooth', f, T, ev.d + 0.12, 0.42 * ev.v, bp); pluck('square', f * 2, T, 0.07, 0.05 * ev.v, mix); },
      pick: function (ev, T) { var f = hz(ev.m), lp = filt('lowpass', 1900, 1.2, mix); pluck('sawtooth', f, T, ev.d + 0.25, 0.3 * ev.v, lp); },
      chop: function (ev, T) {
        [0, 4, 7, 12].forEach(function (s, i) { pluck('sawtooth', hz(ev.m + s), T + i * 0.004, ev.d + 0.05, 0.1 * ev.v, mix); });
        burst(T, 0.03, 0.09 * ev.v, 'bandpass', 3000, 1);
      },
      twang: function (ev, T) { var f = hz(ev.m), bp = filt('bandpass', 1900, 1.1, mix), o = pluck('sawtooth', f, T, ev.d + 0.3, 0.5 * ev.v, bp); if (ev.slide) { o.frequency.setValueAtTime(f * 0.944, T); o.frequency.exponentialRampToValueAtTime(f, T + 0.07); } },
      steel: function (ev, T) {
        var f = hz(ev.m), lp = filt('lowpass', 1700, 2, mix), g = gain(0, lp), o = osc('sawtooth', f, T, ev.d, g), o2 = osc('sine', f, T, ev.d, gain(0.6, g));
        g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(0.13 * ev.v, T + 0.12); g.gain.setValueAtTime(0.13 * ev.v, T + ev.d * 0.6); g.gain.linearRampToValueAtTime(0, T + ev.d);
        [o, o2].forEach(function (q) { if (ev.slide) { q.frequency.setValueAtTime(f * 0.891, T); q.frequency.exponentialRampToValueAtTime(f, T + 0.22); } });
        vibrato(o, T + 0.3, ev.d - 0.3, f * 0.009);
      },
      brush: function (ev, T) { burst(T, 0.09, 0.14 * ev.v, 'bandpass', 3400, 0.6); },
      stab: function (ev, T) { var lp = filt('lowpass', 2600, 0.8, mix); ev.ms.forEach(function (m, i) { pluck('sawtooth', hz(m), T + i * 0.006, ev.d + 0.08, 0.12 * ev.v, lp); }); },
      tom: function (ev, T) { var o = pluck('sine', ev.f * 0.6, T, 0.2, 0.6 * ev.v, mix); o.frequency.setValueAtTime(ev.f, T); o.frequency.exponentialRampToValueAtTime(ev.f * 0.6, T + 0.12); burst(T, 0.02, 0.08 * ev.v, 'lowpass', 900, 0.7); },
      surf: function (ev, T) { var bp = filt('bandpass', 1700, 0.7, echo()); pluck('sawtooth', hz(ev.m), T, ev.d + 0.1, 0.55 * ev.v, bp); },
      accord: function (ev, T) {
        var lp = filt('lowpass', 2900, 0.8, mix);
        ev.ms.forEach(function (m) { var f = hz(m); hold('sawtooth', f * 1.004, T, ev.d, 0.07 * ev.v, lp); hold('sawtooth', f * 0.996, T, ev.d, 0.07 * ev.v, lp); hold('square', f * 2, T, ev.d, 0.02 * ev.v, lp); });
      },
      trumpet: function (ev, T) {
        var f = hz(ev.m), lp = filt('lowpass', 700, 2, mix), o = hold('sawtooth', f, T, ev.d, 0.2 * ev.v, lp, f * 0.97);
        lp.frequency.setValueAtTime(700, T); lp.frequency.linearRampToValueAtTime(3400, T + 0.05); lp.frequency.setTargetAtTime(2200, T + 0.06, 0.1);
        if (ev.d > 0.3) vibrato(o, T + 0.12, ev.d - 0.12, f * 0.011);
      },
      organ: function (ev, T) { var f = hz(ev.m), lp = filt('lowpass', 2400, 0.7, mix); hold('square', f, T, ev.d, 0.07 * ev.v, lp); hold('sine', f * 2, T, ev.d, 0.06 * ev.v, lp); hold('sine', f / 2, T, ev.d, 0.06 * ev.v, lp); },
      // a crowd is noise that swells: from loudness v to v2 over the note
      crowd: function (ev, T) {
        var s = ac.createBufferSource(), g = gain(0, mix), a = 0.11 * ev.v, z = 0.11 * ev.v2; s.buffer = noise; s.loop = true;
        g.gain.setValueAtTime(0, T); g.gain.linearRampToValueAtTime(a, T + 0.08); g.gain.linearRampToValueAtTime(z, T + ev.d - 0.08); g.gain.linearRampToValueAtTime(0, T + ev.d);
        s.connect(filt('bandpass', 850, 0.45, g)); s.connect(filt('bandpass', 2300, 0.8, gain(0.35, g))); s.start(T, (T * 3.1) % 0.9); s.stop(T + ev.d + 0.02);
      },
      crack: function (ev, T) { burst(T, 0.05, 0.5 * ev.v, 'highpass', 1400, 0.7); pluck('triangle', 950, T, 0.035, 0.3 * ev.v, mix); },
      pop: function (ev, T) { burst(T, 0.012, 0.3 * ev.v, 'highpass', 900, 0.5, dest); },
      fiddle: function (ev, T) {
        var f = hz(ev.m), lp = filt('lowpass', 3200, 1.5, mix), o = hold('sawtooth', f, T, ev.d, 0.15 * ev.v, lp, ev.slide ? f * 0.944 : 0);
        if (ev.d >= 0.3) vibrato(o, T + 0.08, ev.d - 0.08, f * 0.01);
        if (ev.drone) hold('sawtooth', hz(ev.drone), T, ev.d, 0.06 * ev.v, lp);
      }
    };
    return { play: function (ev, T) { if (PLAY[ev.k]) PLAY[ev.k](ev, T); }, mix: mix, level: level, signal: far ? far.set : null,
      stop: function () {
        Object.keys(voices).forEach(function (n) { lines.push(voices[n].src, voices[n].lfo); });
        lines.forEach(function (o) { try { o.stop(); } catch (err) { /* stopped already */ } });
      } };
  }
  // What a radio does to the sound: a small speaker in the shop, a pair of tired ones in the dash, and medium wave for the talk.
  function speaker(ac, dest, place, id) {
    var out = ac.createGain(); out.connect(dest);
    var shape = ac.createWaveShaper(); shape.curve = clipCurve(1.6); shape.connect(out);
    var lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = station(id).am ? 2700 : place === 'car' ? 5200 : 3600; lp.connect(shape);
    var hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = place === 'car' ? 110 : 200; hp.connect(lp);
    var mid = ac.createBiquadFilter(); mid.type = 'peaking'; mid.frequency.value = 1400; mid.Q.value = 0.8; mid.gain.value = place === 'car' ? 2 : 6; mid.connect(hp);
    var hiss = ac.createBufferSource(), hg = ac.createGain(); hiss.buffer = noiseBuffer(ac); hiss.loop = true; hg.gain.value = station(id).am ? 0.012 : 0.005; hiss.connect(hg); hg.connect(mid); hiss.start();
    return { input: mid, out: out, hiss: hiss };
  }
  // Schedule every note of a station that falls between two moments. `at(n)` gives the audio time bar n starts.
  function scheduleBar(p, id, n, barStart, from) {
    compose(id, n).forEach(function (ev) { if (barStart + ev.t >= from) p.play(ev, barStart + ev.t); });
  }

  // ---------- the set itself: one thing playing at a time, in the shop or in the dash ----------
  var speech = null, KEY = 'shadetree.radio', ac = null, master = null, cur = null, timer = null, power = true, signal = 0.2;   // signal: 0 to 1, how well the far-off station comes in
  var state = { place: 'shop', volume: 0.5, shop: null, car: null }, last = { shop: 'rock', car: 'rock' };   // last: what each set was on before it was switched off
  try { var saved = JSON.parse(root.localStorage.getItem(KEY)); if (saved && typeof saved.volume === 'number') { state.volume = saved.volume; state.shop = station(saved.shop) ? saved.shop : null; state.car = station(saved.car) ? saved.car : null; } } catch (err) { /* defaults */ }
  function save() { try { root.localStorage.setItem(KEY, JSON.stringify({ volume: state.volume, shop: state.shop, car: state.car })); } catch (err) { /* storage may be off */ } }
  function context() {
    if (ac) return ac;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    try { ac = new AC(); master = ac.createGain(); master.gain.value = state.volume; master.connect(ac.destination); } catch (err) { ac = null; }
    return ac;
  }
  function silence() {
    if (timer) { clearInterval(timer); timer = null; }
    if (!cur) return;
    var old = cur; cur = null;
    try { old.sp.out.gain.setTargetAtTime(0, ac.currentTime, 0.03); } catch (err) { /* gone already */ }
    setTimeout(function () { try { old.sp.out.disconnect(); old.sp.hiss.stop(); old.p.stop(); } catch (err) { /* gone already */ } }, 300);
  }
  // Make the sound match the state: the station set for where we are, if that set has power.
  function sync() {
    var id = power || state.place === 'shop' ? state[state.place] : null;
    if (cur && cur.id === id && cur.place === state.place) return;
    silence();
    if (!id || !context()) return;
    if (ac.state === 'suspended') { try { ac.resume(); } catch (err) { /* needs a click first */ } }
    var st = station(id), sp = speaker(ac, master, state.place, id), p = player(ac, sp.input, id), t0 = ac.currentTime + 0.3;
    // the crackle of a station coming in
    var crackle = ac.createBufferSource(), cg = ac.createGain(); crackle.buffer = noiseBuffer(ac);
    cg.gain.setValueAtTime(0.16, ac.currentTime); cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.1); crackle.connect(cg); cg.connect(sp.input); crackle.start(); crackle.stop(t0 + 0.15);
    var wall = Date.now() / 1000, next = Math.floor(wall / st.bar), first = true;
    cur = { id: id, place: state.place, sp: sp, p: p };
    if (p.signal) p.signal(signal, ac.currentTime);
    function pump() {
      if (!cur || cur.sp !== sp) return;
      // audio time that bar `next` starts = now + (its wall-clock start - the wall clock now)
      for (;;) {
        var start = ac.currentTime + (next * st.bar - Date.now() / 1000);
        if (start > ac.currentTime + 0.6) break;
        scheduleBar(p, id, next, start, first ? t0 : 0);
        first = false; next++;
      }
    }
    p.mix.gain.setValueAtTime(0, ac.currentTime); p.mix.gain.linearRampToValueAtTime(p.level, t0);
    pump(); timer = setInterval(pump, 120);
  }
  function describe(id) { var s = station(id); return s ? s.dial + ' ' + s.name : 'off'; }
  var Radio = {
    stations: STATIONS, compose: compose, describe: describe,
    state: function () { return { place: state.place, volume: state.volume, station: state[state.place], shop: state.shop, car: state.car, power: power, signal: signal }; },
    // how well the far-off station comes in, 0 to 1: poor down in the yard, clear from the top of the hill
    reception: function (r) { r = Math.max(0, Math.min(1, Number(r) || 0)); if (Math.abs(r - signal) < 0.01) return; signal = r; if (cur && cur.p.signal) cur.p.signal(signal, ac.currentTime); },
    // tune the set where we are; null switches it off
    tune: function (id) { state[state.place] = station(id) ? id : null; if (state[state.place]) last[state.place] = state[state.place]; save(); sync(); return state[state.place]; },
    // the next station round the dial, then off
    // on and off, coming back on the station it was left on
    toggle: function () { return Radio.tune(state[state.place] ? null : last[state.place]); },
    // one station up or down the dial, round and round; switches the set on if it was off
    step: function (dir) {
      var ids = STATIONS.map(function (s) { return s.id; }), i = ids.indexOf(state[state.place] || last[state.place]);
      return Radio.tune(state[state.place] ? ids[(i + (dir < 0 ? ids.length - 1 : 1)) % ids.length] : ids[i]);
    },
    next: function () { var i = STATIONS.map(function (s) { return s.id; }).indexOf(state[state.place]) + 1; return Radio.tune(i < STATIONS.length ? STATIONS[i].id : null); },
    volume: function (v) { state.volume = Math.max(0, Math.min(1, Number(v) || 0)); if (master) master.gain.setTargetAtTime(state.volume, ac.currentTime, 0.03); save(); },
    // walk to the other radio: 'shop' or 'car'. The car's only plays while it has power.
    place: function (where, hasPower) { state.place = where === 'car' ? 'car' : 'shop'; if (state.place === 'shop') Radio.reception(0.2); power = where === 'car' ? hasPower !== false : true; sync(); },
    power: function (on) { on = !!on; if (on !== power) { power = on; sync(); } },
    // Somebody in the room says something, wordlessly: 'walt' or 'dusty', for about that many seconds. A new line cuts off the last.
    // the click and hiss of a CB keying up
    squelch: function () {
      if (!context() || state.volume <= 0 || ac.state !== 'running') return;
      var s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), T = ac.currentTime;
      s.buffer = noiseBuffer(ac); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 0.6; g.gain.setValueAtTime(0.22, T); g.gain.exponentialRampToValueAtTime(0.001, T + 0.16);
      s.connect(f); f.connect(g); g.connect(master); s.start(T); s.stop(T + 0.2);
    },
    speak: function (who, seconds, pitch) {
      if (!context() || state.volume <= 0) return;
      if (ac.state !== 'running') { try { ac.resume(); } catch (err) { /* needs a click first */ } return; }
      if (speech) { try { speech.g.gain.setTargetAtTime(0, ac.currentTime, 0.02); } catch (err) { /* gone */ } }
      var g = ac.createGain(), tone = ac.createBiquadFilter(), ev = [], T = ac.currentTime + 0.05, old = who === 'dusty';
      if (who === 'cb') { tone.type = 'bandpass'; tone.frequency.value = 1500; tone.Q.value = 0.8; } else { tone.type = 'lowpass'; tone.frequency.value = 3400; }
      tone.connect(g); g.gain.value = 0.8; g.connect(master);
      var p = player(ac, tone, 'talk'), me = speech = { g: g, p: p };
      mumble(rng(Math.floor(Date.now() % 1e9)), ev, old ? 'singer' : 'host', 0, seconds, pitch || (old ? 158 : 98), old ? 1.3 : who === 'cb' ? 1.15 : 1.02);
      ev.forEach(function (e) { p.play(e, T + e.t); });
      setTimeout(function () { try { p.stop(); g.disconnect(); } catch (err) { /* gone */ } if (speech === me) speech = null; }, (seconds + 0.7) * 1000);
    },
    // browsers keep sound off until the first click or key; call this from one
    wake: function () { if (ac && ac.state === 'suspended') { try { ac.resume(); } catch (err) { /* not yet */ } } else if (!cur) sync(); },
    // for tests: render a few seconds of a station without a speaker and return the samples
    _render: function (id, seconds, place) {
      var OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext, st = station(id);
      var off = new OAC(1, Math.ceil(seconds * 22050), 22050), sp = speaker(off, off.destination, place || 'shop', id), p = player(off, sp.input, id);
      if (p.signal) p.signal(root.__radioSignal === undefined ? 0.2 : root.__radioSignal, 0);
      for (var n = 0; n * st.bar < seconds; n++) scheduleBar(p, id, n + (root.__radioBar || 0), n * st.bar, 0);
      return off.startRendering().then(function (buf) { return buf.getChannelData(0); });
    }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Radio;
  else {
    root.ShadetreeRadio = Radio;
    if (root.addEventListener) ['pointerdown', 'keydown'].forEach(function (name) { root.addEventListener(name, function once() { root.removeEventListener(name, once); if (state[state.place]) Radio.wake(); }); });
  }
})(typeof window !== 'undefined' ? window : globalThis);
