/* The cars in the garage. Each one is a full set of data in the same shape; whichever is in the bay becomes window.SwapData,
   which is what the rest of the game reads. The other one is kept whole in ShadetreeCars.data so it can be drawn parked out front.
   Switching cars saves which one is in the bay and reloads the page. */
(function (root) {
  var jeep = root.SwapData, amx = root.ShadetreeAmx || null;
  jeep.car = { id: 'jeep', name: '1998 Wrangler TJ Sport', short: 'Jeep', noun: 'Jeep' };
  // The second car brings its own job, model and rules. Walt, the world, and whatever its rules do not mention are shared.
  function withShared(base, own) {
    var d = Object.assign({}, own), bd = base.drive || {}, od = own.drive || {};
    d.mentor = base.mentor;
    d.drive = Object.assign({}, bd, od);
    ['kinds', 'effects', 'lines'].forEach(function (k) { d.drive[k] = Object.assign({}, bd[k], od[k]); });
    d.verified = own.verified || [];
    // no engine position to set on a car whose own engine goes back
    d.mockup = own.mockup || { range: { dx: [0, 0], dy: [0, 0], tilt: [0, 0] }, step: { dx: 0, dy: 0, tilt: 0 }, pivot: [0, 0, 0], moves: [], shows: [], checks: [] };
    return d;
  }
  var sets = { jeep: jeep };
  if (amx) sets.amx = withShared(jeep, amx);
  var active = 'jeep';
  try {
    var saved = JSON.parse(root.localStorage.getItem('shadetree.v3'));
    if (saved && saved.car && sets[saved.car]) active = saved.car;
  } catch (e) { /* no storage, or nothing saved */ }
  // Sockets are the engine's list, changed in place so everything that already holds it sees the new set.
  function useSockets(E, id) {
    var list = sets[id].sockets;
    if (E && list) { E.SOCKETS.length = 0; list.forEach(function (s) { E.SOCKETS.push(s); }); }
  }
  root.SwapData = sets[active];
  useSockets(root.Shadetree, active);
  var cars = { active: active, order: Object.keys(sets), data: sets, useSockets: useSockets, withShared: withShared };
  root.ShadetreeCars = cars;
  if (typeof module !== 'undefined' && module.exports) module.exports = cars;
})(typeof window !== 'undefined' ? window : globalThis);
