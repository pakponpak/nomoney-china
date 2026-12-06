// Travel estimates between two stops from straight-line distance, plus a metro route search
// over bundled OpenStreetMap data. Pure functions (no DOM) so `node travel.test.mjs` can check them.
// Every number here is an estimate; the UI labels it as such.

const ROAD = 1.3;            // straight line -> real street distance
const WALK_KMH = 4.5;
const CAR_KMH = 22;          // Shanghai city traffic average
const CAR_FAST_KMH = 45;     // part of a long ride beyond 15 km (expressways)
const CAR_WAIT = 5;          // minutes waiting for a DiDi / taxi
const METRO_KMH = 35;
const METRO_DWELL = 0.7;     // minutes stopped at each station
const METRO_WAIT = 4;        // minutes waiting on the platform
const TRANSFER = 6;          // minutes to change lines
const MAX_STATION_WALK = 2;  // km (straight line) we are willing to walk to/from a station

export const haversineKm = (a, b) => {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const walkMin = (km) => (km * ROAD / WALK_KMH) * 60;

// Shanghai taxi day tariff (DiDi Express is similar): ¥16 covers 3 km, ¥2.7/km to 15 km, ¥3.6/km after.
export const taxiFareYuan = (roadKm) =>
  Math.round(16 + 2.7 * Math.max(0, Math.min(roadKm, 15) - 3) + 3.6 * Math.max(0, roadKm - 15));
export const carMinutes = (roadKm) =>
  CAR_WAIT + (Math.min(roadKm, 15) / CAR_KMH + Math.max(0, roadKm - 15) / CAR_FAST_KMH) * 60;

// Shanghai Metro: ¥3 up to 6 km, +¥1 for every further 10 km (or part of it).
export const metroFareYuan = (rideKm) => 3 + Math.max(0, Math.ceil((rideKm - 6) / 10));

// ---------- metro graph ----------
const graphs = new WeakMap();
function graphOf(data) {
  if (graphs.has(data)) return graphs.get(data);
  const st = data.s.map(([zh, en, lat, lng]) => ({ zh, en, lat, lng }));
  const adj = new Map(); // "station|line" -> [{to, line, km}]
  const linesAt = st.map(() => new Set());
  const add = (k, e) => (adj.get(k) || adj.set(k, []).get(k)).push(e);
  for (const L of data.l) for (const seq of L.q) for (let i = 0; i + 1 < seq.length; i++) {
    const a = seq[i], b = seq[i + 1], km = haversineKm(st[a], st[b]);
    linesAt[a].add(L.r); linesAt[b].add(L.r);
    add(`${a}|${L.r}`, { to: b, km }); add(`${b}|${L.r}`, { to: a, km });
  }
  const g = { st, adj, linesAt, lines: new Map(data.l.map((L) => [L.r, L])) };
  graphs.set(data, g);
  return g;
}

// Toward which terminus a ride from station a to b on line r is heading.
function towardOf(g, r, a, b) {
  for (const seq of g.lines.get(r).q) {
    const i = seq.indexOf(a), j = seq.indexOf(b);
    if (i >= 0 && j > i) return g.st[seq[seq.length - 1]];
  }
  return null;
}

// Dijkstra over (station, line) states with walking access at both ends.
export function metroRoute(data, from, to) {
  const g = graphOf(data);
  const near = (p) => g.st.map((s, i) => ({ i, km: haversineKm(p, s) })).filter((x) => x.km <= MAX_STATION_WALK);
  const starts = near(from), ends = new Map(near(to).map((x) => [x.i, x.km]));
  if (!starts.length || !ends.size) return null;

  const dist = new Map(), prev = new Map(), done = new Set();
  const queue = [];
  const push = (k, d, p) => { if (d < (dist.get(k) ?? Infinity)) { dist.set(k, d); prev.set(k, p); queue.push([d, k]); } };
  for (const { i, km } of starts) for (const r of g.linesAt[i]) push(`${i}|${r}`, walkMin(km) + METRO_WAIT, { start: i, km });
  let best = null;
  while (queue.length) {
    queue.sort((x, y) => x[0] - y[0]);
    const [d, k] = queue.shift();
    if (done.has(k)) continue;
    done.add(k);
    const [si, r] = k.split('|'), s = Number(si);
    if (ends.has(s)) {
      const total = d + walkMin(ends.get(s));
      if (!best || total < best.total) best = { total, k, endKm: ends.get(s) };
    }
    for (const e of g.adj.get(k) || []) push(`${e.to}|${r}`, d + (e.km / METRO_KMH) * 60 + METRO_DWELL, { k, km: e.km });
    for (const r2 of g.linesAt[s]) if (r2 !== r) push(`${s}|${r2}`, d + TRANSFER, { k, transfer: true });
  }
  if (!best) return null;

  // Rebuild the path into rides.
  const chain = [];
  for (let k = best.k; k; ) { const p = prev.get(k); chain.unshift({ k, p }); k = p.k; }
  const startKm = prev.get(chain[0].k).km;
  const rides = [];
  let rideKm = 0;
  for (const { k, p } of chain) {
    const [s, r] = k.split('|'); const si = Number(s);
    if (!p.k || p.transfer) rides.push({ line: r, from: si, to: si, stops: 0, km: 0 });
    else { const cur = rides[rides.length - 1]; cur.to = si; cur.stops++; cur.km += p.km; rideKm += p.km; }
  }
  const used = rides.filter((x) => x.stops > 0);
  if (!used.length) return null;
  const steps = [{ type: 'walk', min: Math.round(walkMin(startKm)), to: g.st[used[0].from] }];
  used.forEach((x, i) => {
    if (i) steps.push({ type: 'transfer', at: g.st[x.from], line: x.line });
    steps.push({
      type: 'ride', line: x.line, color: g.lines.get(x.line).c, from: g.st[x.from], to: g.st[x.to],
      stops: x.stops, toward: towardOf(g, x.line, x.from, x.to), min: Math.round((x.km / METRO_KMH) * 60 + x.stops * METRO_DWELL)
    });
  });
  steps.push({ type: 'walk', min: Math.round(walkMin(best.endKm)), to: null });
  return { min: Math.round(best.total), yuan: metroFareYuan(rideKm * 1.1), rideKm, steps, transfers: used.length - 1 };
}

// All options for one leg, and which one to take.
export function estimateLeg(from, to, metroData) {
  if (!(from?.lat && to?.lat)) return null;
  const km = haversineKm(from, to), roadKm = km * ROAD;
  const walk = { min: Math.max(1, Math.round(walkMin(km))) };
  const car = { min: Math.round(carMinutes(roadKm)), yuan: taxiFareYuan(roadKm) };
  const metro = km > 1 && metroData ? metroRoute(metroData, from, to) : null;
  const useful = metro && metro.min < walk.min ? metro : null;
  const best = walk.min <= 20 ? 'walk' : useful && useful.min <= car.min + 15 ? 'metro' : 'car';
  return { km: Math.round(roadKm * 10) / 10, walk, car, metro: useful, best };
}
