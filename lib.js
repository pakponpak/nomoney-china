// Pure helpers — no DOM, so they can be tested with `node app/lib.test.mjs`.

export const byTime = (a, b) => (a.time || '99:99').localeCompare(b.time || '99:99');

export const sumCost = (stops) => stops.reduce((n, s) => n + (Number(s.cost) || 0), 0);

export const sumActual = (stops) => stops.reduce((n, s) => n + (Number(s.actual) || 0), 0);

export const toThb = (cny, rate = 4.8) => Math.round((Number(cny) || 0) * (Number(rate) || 0));

// With coordinates (WGS-84) the links pin the exact spot; without them they search by name.
const hasLL = (s) => Number.isFinite(s?.lat) && Number.isFinite(s?.lng);
export const amapUrl = (s, city = '上海') => hasLL(s)
  ? `https://uri.amap.com/marker?position=${s.lng},${s.lat}&name=${encodeURIComponent(s.zh || s.title)}&coordinate=wgs84&callnative=1`
  : 'https://uri.amap.com/search?keyword=' + encodeURIComponent(s.zh || s.title) +
    '&city=' + encodeURIComponent(city || '上海') + '&callnative=1';

// Apple Maps searches around the phone's location unless told otherwise, so a trip planned in
// Thailand would match Thai places. sll pins the search to the trip city's centre.
const CITY_LL = {
  shanghai: '31.2304,121.4737', '上海': '31.2304,121.4737', beijing: '39.9042,116.4074', '北京': '39.9042,116.4074',
  guangzhou: '23.1291,113.2644', '广州': '23.1291,113.2644', shenzhen: '22.5431,114.0579', '深圳': '22.5431,114.0579',
  hangzhou: '30.2741,120.1551', '杭州': '30.2741,120.1551', chengdu: '30.5728,104.0668', '成都': '30.5728,104.0668',
  chongqing: '29.5630,106.5516', '重庆': '29.5630,106.5516', "xi'an": '34.3416,108.9398', '西安': '34.3416,108.9398'
};
export const cityLatLng = (...names) => names.map((n) => CITY_LL[String(n || '').trim().toLowerCase()]).find(Boolean) || '';
export const appleMapsUrl = (s, city = 'Shanghai', ll = cityLatLng(city)) => {
  if (hasLL(s)) return `https://maps.apple.com/?ll=${s.lat},${s.lng}&q=${encodeURIComponent(s.zh || s.en || s.title)}`;
  const q = [s.zh || s.en || s.title, city].filter(Boolean).join(', ');
  return 'https://maps.apple.com/?q=' + encodeURIComponent(q) + (ll ? `&sll=${ll}&z=13` : '');
};

// Only http(s) or local images/ links are shown; anything else (javascript:, data:, junk) is dropped.
export const safeImageUrl = (u) => {
  const v = String(u || '').trim();
  if (v.startsWith('images/')) return v;
  try { const x = new URL(v); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; }
  catch { return ''; }
};

// Last-write-wins helper; sync.save() also checks loadedRemoteAt before blind overwrite.
export const pickNewer = (local, remote) =>
  remote && (!local || (remote.updatedAt || 0) > (local.updatedAt || 0)) ? remote : local;

export const yuan = (n) => '¥' + Number(n || 0).toLocaleString('en-US');

export const thb = (n) => '฿' + Number(n || 0).toLocaleString('en-US');

export const moneyPair = (cny, rate) => {
  const v = Number(cny) || 0;
  return rate > 0 ? `${yuan(v)} (${thb(toThb(v, rate))})` : yuan(v);
};

// Parse HH:MM to minutes from midnight; returns null when missing/invalid.
export const parseMinutes = (hhmm) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h >= 0 && h < 24 && min >= 0 && min < 60 ? h * 60 + min : null;
};

export const timeGapMinutes = (prevTime, nextTime) => {
  const a = parseMinutes(prevTime), b = parseMinutes(nextTime);
  if (a === null || b === null) return null;
  return b - a;
};

export const formatGap = (mins) => {
  if (mins === null) return '';
  if (mins < 0) return 'เวลาทับซ้อน';
  if (mins === 0) return 'เวลาเดียวกัน';
  const h = Math.floor(mins / 60), m = mins % 60;
  return h && m ? `ห่าง ${h} ชม. ${m} น.` : h ? `ห่าง ${h} ชม.` : `ห่าง ${m} นาที`;
};

export const CATEGORIES = ['spot', 'food', 'transit', 'hotel', 'shop'];

export function inferCategory(s) {
  if (s?.cat && CATEGORIES.includes(s.cat)) return s.cat;
  const txt = `${s?.title || ''} ${s?.en || ''} ${s?.note || ''}`.toLowerCase();
  if (/บิน|flight|maglev|metro|รถไฟ|didi|แท็กซี่|สนามบิน/.test(txt)) return 'transit';
  if (/โรงแรม|hotel|เช็คอิน|check-in|ฝากกระเป๋า/.test(txt)) return 'hotel';
  if (/ติ่มซำ|บะหมี่|เชฟ|เนื้อแกะ|coffee|brunch|starbucks|sukiyaki|คาเฟ่|กิน|อาหาร|dim sum|cuisine|noodles|lamb/.test(txt)) return 'food';
  if (/miniso|store|ช็อป|shop|ห้าง|plaza/.test(txt)) return 'shop';
  return 'spot';
}

// Display order = array order. Dragging moves a stop to position `to` among its day's stops.
export function moveInDay(stops, day, id, to) {
  const ids = stops.filter((s) => s.day === day).map((s) => s.id);
  const from = ids.indexOf(id);
  if (from < 0 || to < 0 || to >= ids.length || from === to) return stops;
  ids.splice(to, 0, ids.splice(from, 1)[0]);
  const byId = new Map(stops.map((s) => [s.id, s]));
  // the day keeps its time slots; they're handed out again top to bottom in the new order
  const slots = ids.map((x) => byId.get(x).time).filter(Boolean).sort();
  let k = 0;
  const moved = ids.map((x) => { const s = byId.get(x); return s.time ? { ...s, time: slots[k++] } : s; });
  return stops.filter((s) => s.day !== day).concat(moved);
}

// New stops, or stops whose day/time changed, slot in before the first later stop of that day.
export function placeByTime(stops, stop) {
  const rest = stops.filter((s) => s.id !== stop.id);
  const i = rest.findIndex((s) => s.day === stop.day && stop.time && byTime(stop, s) < 0);
  if (i < 0) return rest.concat(stop);
  return rest.slice(0, i).concat(stop, rest.slice(i));
}

export const checklistProgress = (items) => ({ done: items.filter((i) => i.done).length, total: items.length });

/**
 * Compute equal-split group settlement across members, factoring in recorded settlements.
 * items: [{ amount, paidBy, splitBetween?: string[] }]
 * settlements: [{ from, to, amount }]
 * Returns { total, perPerson, paid, owed, balances, transfers }
 */
export function calcSplit(items, members, settlements = []) {
  const list = (members || []).map((m) => String(m).trim()).filter(Boolean);
  const paid = Object.fromEntries(list.map((m) => [m, 0]));
  const owed = Object.fromEntries(list.map((m) => [m, 0]));
  let total = 0;

  for (const it of items || []) {
    const amt = Number(it.amount) || 0;
    if (amt <= 0 || !it.paidBy || !list.includes(it.paidBy)) continue;
    const targets = (it.splitBetween?.length ? it.splitBetween : list).filter((m) => list.includes(m));
    if (!targets.length) continue;
    total += amt;
    paid[it.paidBy] += amt;
    const share = amt / targets.length;
    for (const m of targets) owed[m] += share;
  }

  const settledOut = Object.fromEntries(list.map((m) => [m, 0]));
  const settledIn = Object.fromEntries(list.map((m) => [m, 0]));
  for (const st of settlements || []) {
    const amt = Number(st.amount) || 0;
    if (amt <= 0 || !list.includes(st.from) || !list.includes(st.to) || st.from === st.to) continue;
    settledOut[st.from] += amt;
    settledIn[st.to] += amt;
  }

  const balances = Object.fromEntries(
    list.map((m) => [m, Math.round(((paid[m] + settledOut[m]) - (owed[m] + settledIn[m])) * 100) / 100])
  );
  const debtors = [];
  const creditors = [];
  for (const m of list) {
    if (balances[m] < -0.5) debtors.push({ name: m, amt: -balances[m] });
    else if (balances[m] > 0.5) creditors.push({ name: m, amt: balances[m] });
  }
  debtors.sort((a, b) => b.amt - a.amt);
  creditors.sort((a, b) => b.amt - a.amt);

  const transfers = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i], c = creditors[j];
    const x = Math.min(d.amt, c.amt);
    const rounded = Math.round(x);
    if (rounded > 0) transfers.push({ from: d.name, to: c.name, amount: rounded });
    d.amt -= x;
    c.amt -= x;
    if (d.amt <= 0.5) i++;
    if (c.amt <= 0.5) j++;
  }

  return {
    total: Math.round(total),
    perPerson: list.length ? Math.round(total / list.length) : 0,
    paid: Object.fromEntries(list.map((m) => [m, Math.round(paid[m])])),
    owed: Object.fromEntries(list.map((m) => [m, Math.round(owed[m])])),
    balances,
    transfers
  };
}

export function renameMemberRefs({ members, stops, expenses, settlements }, oldName, rawNewName) {
  const newName = String(rawNewName || '').trim();
  if (!oldName || !newName || oldName === newName || members.includes(newName)) return null;
  const swap = (n) => (n === oldName ? newName : n);
  return {
    members: members.map(swap),
    stops: (stops || []).map((s) => (s.paidBy === oldName ? { ...s, paidBy: newName } : s)),
    expenses: (expenses || []).map((e) => ({
      ...e,
      paidBy: swap(e.paidBy),
      splitBetween: (e.splitBetween || []).map(swap)
    })),
    settlements: (settlements || []).map((st) => ({
      ...st,
      from: swap(st.from),
      to: swap(st.to)
    }))
  };
}

export const gmapsUrl = (s, city = '上海') =>
  safeImageUrl(s.gmaps) || (hasLL(s) ? `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}` : '') || 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${s.zh || s.en || s.title} ${city || ''}`.trim());

// "31.2353, 121.4876", or a full Google Maps link (…/@31.23,121.48,17z or …!3d31.23!4d121.48).
export function parseLatLng(text) {
  const t = String(text || '');
  const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/.exec(t)
    || /(?:^|[=\s(])(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/.exec(t);
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

// What changed in the itinerary between two versions (used for notifications about friends' edits).
// add / remove: by id. move: day or time changed. reorder: same day and time but a different place in
// the day's order; only the stops outside the longest unchanged run are reported, so moving one stop
// doesn't flag every neighbour it shifted.
export function diffStops(before, after) {
  const was = new Map(before.map((s) => [s.id, s])), now = new Map(after.map((s) => [s.id, s]));
  const out = [];
  for (const s of after) if (!was.has(s.id)) out.push({ kind: 'add', stop: s });
  for (const s of before) if (!now.has(s.id)) out.push({ kind: 'remove', stop: s });
  // a day whose set of times is unchanged was reordered (times handed out again), not re-timed
  const slots = (list, day) => list.filter((s) => s.day === day && was.has(s.id) && now.has(s.id)).map((s) => s.time || '').sort().join();
  const moved = new Set();
  for (const s of after) {
    const o = was.get(s.id);
    if (!o) continue;
    const retimed = (o.time || '') !== (s.time || '') && !(o.day === s.day && slots(before, s.day) === slots(after, s.day));
    if (o.day !== s.day || retimed) { out.push({ kind: 'move', stop: s, from: o }); moved.add(s.id); }
    const had = new Set((o.files || []).map((f) => f.id)), has = new Set((s.files || []).map((f) => f.id));
    for (const f of s.files || []) if (!had.has(f.id)) out.push({ kind: 'file-add', stop: s, file: f.name });
    for (const f of o.files || []) if (!has.has(f.id)) out.push({ kind: 'file-remove', stop: s, file: f.name });
  }
  for (const day of new Set(after.map((s) => s.day))) {
    const keep = (list) => list.filter((s) => s.day === day && was.has(s.id) && now.has(s.id) && !moved.has(s.id) && was.get(s.id).day === day).map((s) => s.id);
    const a = keep(before), b = keep(after);
    if (a.join() === b.join()) continue;
    const pos = new Map(a.map((id, i) => [id, i])), seq = b.map((id) => pos.get(id));
    const stay = new Set(longestIncreasing(seq).map((i) => b[i]));
    for (const id of b) if (!stay.has(id)) out.push({ kind: 'reorder', stop: now.get(id), from: was.get(id) });
  }
  return out;
}
// indexes (into seq) of one longest strictly increasing subsequence
function longestIncreasing(seq) {
  const len = seq.map(() => 1), prev = seq.map(() => -1);
  let best = -1;
  seq.forEach((v, i) => {
    for (let j = 0; j < i; j++) if (seq[j] < v && len[j] + 1 > len[i]) { len[i] = len[j] + 1; prev[i] = j; }
    if (best < 0 || len[i] > len[best]) best = i;
  });
  const out = [];
  for (let i = best; i >= 0; i = prev[i]) out.unshift(i);
  return out;
}
