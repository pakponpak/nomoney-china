import {
  sumCost, sumActual, toThb, amapUrl, appleMapsUrl, cityLatLng, parseLatLng, safeImageUrl, pickNewer,
  yuan, thb, moneyPair, moveInDay, placeByTime, timeGapMinutes, formatGap,
  CATEGORIES, inferCategory, calcSplit, renameMemberRefs, gmapsUrl, diffStops
} from './lib.js';
import { prepare, putBlob, getBlob, delBlob, upload, srcFor, toWebp, supabaseHeaders } from './files.js';
import { estimateLeg } from './travel.js';
import { showTips, resetTips } from './tips.js';
import { buildPdf } from './report-pdf.js';

const DEFAULT_TRIP = () => ({
  title: 'เงินไม่มีแต่จะเที่ยว',
  city: '上海',
  cityEn: 'Shanghai',
  datesText: '20–23 ม.ค. 2570',
  datesEn: '20–23 Jan 2027',
  datesZh: '2027年1月20日–23日',
  flight: 'TG662 BKK → PVG',
  pnr: '',
  hotelTitle: 'โรงแรมเทียนฮวา (Tianhua Hotel)',
  hotelZh: '天华酒店',
  hotelAddr: '天华酒店 (ใกล้ถนนหนานจิง เขตหวงผู่ เซี่ยงไฮ้)',
  rate: 4.8,
  members: ['ฉัน', 'เพื่อน 1', 'เพื่อน 2'],
  days: [1, 2, 3, 4].map((n) => ({
    label: 'วันที่ ' + n,
    date: (19 + n) + ' ม.ค.',
    en: `Day ${n}, ${19 + n} Jan 2027`,
    zh: `第${n}天 2027年1月${19 + n}日`
  }))
});

const P = (day, time, title, en, zh, hours, travel, cost, note = '', photo = undefined, cat = '') => ({
  id: crypto.randomUUID(),
  day,
  cat: cat || inferCategory({ title, en, note }),
  time,
  title,
  en,
  zh,
  hours,
  travel,
  cost,
  actual: 0,
  paidBy: '',
  note,
  photo,
  files: [],
  done: false
});

const SEED = () => [
  P(0, '01:10', 'บิน BKK → PVG (TG662)', 'Flight BKK → PVG (TG662)', '上海浦东国际机场', '24 ชม.', 'นัดสนามบิน 21:00 (19 ม.ค.)', 0, 'ถึงผู่ตง 06:25'),
  P(0, '07:20', 'รถไฟ Maglev → Longyang Road', 'Maglev train to Longyang Road', '磁悬浮龙阳路站', '06:45–21:40', '8 นาที', 50, 'ออกทุก 15–20 นาที (~260 บาท)'),
  P(0, '07:35', 'Metro สาย 2 → East Nanjing Rd', 'Metro Line 2 to East Nanjing Road', '南京东路站', '05:30–23:00', '25–30 นาที', 6),
  P(0, '09:00', 'โรงแรมเทียนฮวา (ฝากกระเป๋า)', 'Tianhua Hotel (luggage drop)', '天华酒店', '24 ชม.', 'เดิน 15 นาทีจากถนนหนานจิง', 0),
  P(0, '09:30', 'ติ่มซำ Lai Lai Xiao Long', 'Lai Lai Xiao Long (dim sum)', '莱莱小笼 天津路504号', '07:00–20:00', "ใกล้ People's Square ทางออก 19", 80, 'ติ่มซำ + บะหมี่มันปู'),
  P(0, '10:30', 'เดอะบันด์ (The Bund)', 'The Bund', '外滩', '24 ชม.', 'เดิน 15–20 นาที', 0, 'ถ่ายตึกทรงอังกฤษ จับไข่กระทิง ถ่ายกับตึกไข่มุก'),
  P(0, '13:00', 'เชฟเฟย Fei Da Chu', 'Fei Da Chu (Hunan cuisine)', '费大厨 南京东路店', '10:30–21:30', 'East Nanjing Rd ประตู 2', 150, "Mosaic Plaza ชั้น 5 ตรงข้าม Apple Store\nสำรอง: Raffles City ชั้น 7 (People's Square)"),
  P(0, '14:00', 'เข้าโรงแรม พักผ่อน', 'Hotel check-in and rest', '天华酒店', '24 ชม.', '—', 0),
  P(0, '16:00', 'เดอะบันด์ ดูเปิดไฟ', 'The Bund at night', '外滩', '24 ชม.', 'เดิน 15–20 นาที', 0),
  P(0, '19:00', 'Long Time Ago เนื้อแกะย่าง', 'Long Time Ago (lamb skewers)', '很久以前羊肉串', '17:00–02:00', 'ถนนหนานจิง', 150, 'ค้นใน WeChat: 很久以前羊肉串'),
  P(0, '21:00', 'MINISO LAND', 'MINISO LAND', '南京东路479号 U479', '10:00–22:00', 'เดินบนถนนหนานจิง', 0, '479 Nanjing East Rd ชั้น 4'),
  P(1, '08:00', 'Shanghai Disneyland', 'Shanghai Disneyland', '上海迪士尼乐园', '08:30–20:30', 'Metro สาย 11 ~60 นาที', 599, 'Disney Day'),
  P(2, '06:30', 'North Bund (เรียก DiDi)', 'North Bund', '北外滩', '24 ชม.', 'DiDi ~15 นาที', 20, 'ถ่ายรูป เดินเที่ยว'),
  P(2, '08:00', 'Dugout Coffee & Brunch', 'Dugout Coffee & Brunch', 'Dugout Coffee', '08:00–18:00', '—', 50),
  P(2, '09:00', 'Starbucks Reserve Roastery', 'Starbucks Reserve Roastery', '星巴克臻选上海烘焙工坊', '07:00–22:30', 'DiDi ~15 นาที', 60),
  P(2, '10:00', 'Disney Store', 'Disney Store Lujiazui', '迪士尼旗舰店 陆家嘴', '10:00–22:00', 'Metro ~20 นาที', 0),
  P(2, '12:00', 'New Sukiyaki (Huaihai 755)', 'New Sukiyaki (Huaihai 755)', '淮海755', '10:00–22:00', 'Metro ~20 นาที', 150, 'สาขานี้คนน้อย'),
  P(2, '13:00', 'อู่คังแมนชั่น', 'Wukang Mansion', '武康大楼', '24 ชม.', 'เดิน ~15 นาที', 0),
  P(2, '14:00', 'ถนนอันฟู่ + คาเฟ่หมี', 'Anfu Road and bear café', '安福路', '24 ชม.', 'เดิน ~10 นาที', 50),
  P(2, '15:00', 'Rockbund เดินชิว', 'Rockbund', '洛克·外滩源', '24 ชม.', 'Metro ~25 นาที', 0, 'หาร้านนั่งชิว'),
  P(2, '17:00', 'สวนอวี้หยวน', 'Yu Garden', '豫园', '09:00–21:00', 'เดิน ~15 นาที', 40),
  P(3, '08:00', 'บะหมี่ตับ Huxilao Longtang', 'Huxilao Longtang Noodles', '沪西老弄堂面馆(广东路店)', '06:30–20:00', 'เดินจากถนนหนานจิง ~10 นาที', 40, '上海市黄浦区广东路500号世界贸易大厦')
];

const PHRASES = [
  { zh: '不要辣', th: 'ไม่เผ็ด / ไม่ใส่พริก', ask: 'บอกร้านอาหาร' },
  { zh: '请给我看有图片的菜单', th: 'ขอเมนูที่มีรูปภาพหน่อยครับ/ค่ะ', ask: 'สั่งอาหาร' },
  { zh: '可以用支付宝或微信吗？', th: 'จ่ายด้วย Alipay หรือ WeChat ได้ไหม', ask: 'ชำระเงิน' },
  { zh: '请问洗手间在哪里？', th: 'ห้องน้ำอยู่ที่ไหนครับ/ค่ะ', ask: 'ถามทาง' },
  { zh: '买单，谢谢', th: 'คิดเงินด้วย ขอบคุณครับ/ค่ะ', ask: 'ชำระเงิน' },
  { zh: '我不吃牛肉 / 我对海鲜过敏', th: 'ไม่กินเนื้อวัว / แพ้อาหารทะเล', ask: 'ข้อจำกัดอาหาร' }
];

const CAT_META = {
  all: { label: 'ทั้งหมด' },
  spot: { label: 'ที่เที่ยว' },
  food: { label: 'อาหาร' },
  transit: { label: 'เดินทาง' },
  hotel: { label: 'ที่พัก' },
  shop: { label: 'ช็อปปิ้ง' }
};

// Row icons: iOS-style coloured tiles per category (paths from Lucide, ISC licence).
const g = (inner) => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const CAT_ICON = {
  spot: ['#0B7A6E', g('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>')],
  food: ['#F28C00', g('<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>')],
  cafe: ['#9A7B55', g('<path d="M10 2v2M14 2v2M6 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>')],
  flight: ['#0A84FF', g('<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>')],
  transit: ['#5E5CE6', g('<path d="M8 3.1V7a4 4 0 0 0 8 0V3.1M9 15l-1-1M15 15l1-1M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5ZM8 19l-2 3M16 19l2 3"/>')],
  hotel: ['#AF52DE', g('<path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M12 4v6M2 18h20"/>')],
  shop: ['#E5266C', g('<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4ZM3 6h18M16 10a4 4 0 0 1-8 0"/>')]
};
// Flights and cafés get their own picture inside the transit / food categories.
const catIcon = (s) => {
  const cat = inferCategory(s), txt = `${s.title} ${s.en || ''} ${s.zh || ''}`;
  const key = cat === 'transit' && /บิน|flight|机场/i.test(txt) ? 'flight'
    : cat === 'food' && /coffee|café|cafe|คาเฟ่|กาแฟ|starbucks|咖啡/i.test(txt) ? 'cafe' : cat;
  const [color, markup] = CAT_ICON[key] || CAT_ICON.spot;
  return `<span class="kind" style="--k:${color}">${markup}</span>`;
};

const KEY = 'sh-trip-v2';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const svg = (d, cls = '') => `<svg ${cls ? `class="${cls}" ` : ''}viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const icon = {
  check: svg('M5 12.5l4.5 4.5L19 7.5'),
  nav: svg('M3 11l18-8-8 18-2-8-8-2z'),
  map: svg('M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14'),
  car: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17h14M6 17v2M18 17v2M4 13l2-6h12l2 6v4H4z"/><circle cx="8" cy="14" r=".6"/><circle cx="16" cy="14" r=".6"/></svg>',
  edit: svg('M4 20h4L19 9l-4-4L4 16v4z'),
  copy: svg('M9 9h10v10H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'),
  close: svg('M6 6l12 12M18 6L6 18'),
  chev: '<svg class="chev" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6"/></svg>',
  grip: svg('M5 9h14M5 15h14'),
  trash: svg('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3'),
  plus: svg('M12 5v14M5 12h14'),
  clip: svg('M20 11l-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7'),
  doc: svg('M7 3h7l5 5v13H7zM14 3v5h5', 'doc'),
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>'
};

const CATS = ['เอกสารและการเงิน', 'แอปและอินเทอร์เน็ต', 'เสื้อผ้า (ม.ค. เซี่ยงไฮ้หนาว 1–8°C)', 'ของใช้และยา'];
const C = (cat, text) => ({ id: crypto.randomUUID(), cat, text, done: false });
const SEED_CHECKLIST = () => [
  ...['พาสปอร์ต (อายุเหลือมากกว่า 6 เดือน)', 'ตั๋วเครื่องบิน TG662 ไป–กลับ', 'ใบจองโรงแรมเทียนฮวา', 'ตั๋ว Shanghai Disneyland', 'ประกันการเดินทาง', 'เงินสดหยวนสำรอง', 'บัตรเครดิตที่ใช้ต่างประเทศได้'].map((t) => C(0, t)),
  ...['ผูกบัตรกับ Alipay', 'ผูกบัตรกับ WeChat Pay', 'ซิมหรือ eSIM โรมมิ่ง', 'โหลด Amap (高德地图)', 'โหลด DiDi', 'แอปแปลภาษาจีน'].map((t) => C(1, t)),
  ...['เสื้อโค้ทหรือเสื้อกันหนาว', 'ฮีทเทค', 'ผ้าพันคอ ถุงมือ', 'รองเท้าเดินสบาย'].map((t) => C(2, t)),
  ...['พาวเวอร์แบงก์ (ถือขึ้นเครื่อง ห้ามโหลด)', 'สายชาร์จและปลั๊กแปลง', 'ยาประจำตัว', 'ลิปมันและโลชั่น (อากาศแห้ง)', 'ทิชชู่พกพา'].map((t) => C(3, t))
];

const SEED_EN = Object.fromEntries(SEED().map((s) => [s.title, s.en]));
// Sample photos bundled with the app (Wikimedia Commons, WebP). Credits: images/CREDITS.md
const SEED_PHOTO = {
  'บิน BKK → PVG (TG662)': 'airport', 'รถไฟ Maglev → Longyang Road': 'maglev', 'Metro สาย 2 → East Nanjing Rd': 'metro',
  'โรงแรมเทียนฮวา (ฝากกระเป๋า)': 'hotel', 'ติ่มซำ Lai Lai Xiao Long': 'xlb', 'เดอะบันด์ (The Bund)': 'bund',
  'เชฟเฟย Fei Da Chu': 'hunan', 'เข้าโรงแรม พักผ่อน': 'hotel', 'เดอะบันด์ ดูเปิดไฟ': 'bundnight',
  'Long Time Ago เนื้อแกะย่าง': 'lamb', 'MINISO LAND': 'miniso', 'Shanghai Disneyland': 'disney',
  'North Bund (เรียก DiDi)': 'northbund', 'Dugout Coffee & Brunch': 'coffee', 'Starbucks Reserve Roastery': 'roastery',
  'Disney Store': 'lujiazui', 'New Sukiyaki (Huaihai 755)': 'suki', 'อู่คังแมนชั่น': 'wukang',
  'ถนนอันฟู่ + คาเฟ่หมี': 'anfu', 'Rockbund เดินชิว': 'rockbund', 'สวนอวี้หยวน': 'yuyuan', 'บะหมี่ตับ Huxilao Longtang': 'noodles'
};
const seedPhoto = (title) => (SEED_PHOTO[title] ? `images/${SEED_PHOTO[title]}.webp` : '');
// Coordinates (WGS-84) from OpenStreetMap; entries ending in true are the area, not the exact door.
const SEED_LL = {
  'บิน BKK → PVG (TG662)': [31.14274, 121.80411], 'รถไฟ Maglev → Longyang Road': [31.20305, 121.55246],
  'Metro สาย 2 → East Nanjing Rd': [31.23912, 121.47923], 'โรงแรมเทียนฮวา (ฝากกระเป๋า)': [31.2365, 121.477, true],
  'ติ่มซำ Lai Lai Xiao Long': [31.23813, 121.47278], 'เดอะบันด์ (The Bund)': [31.23534, 121.48763],
  'เชฟเฟย Fei Da Chu': [31.2385, 121.4795, true], 'เข้าโรงแรม พักผ่อน': [31.2365, 121.477, true],
  'เดอะบันด์ ดูเปิดไฟ': [31.23534, 121.48763], 'Long Time Ago เนื้อแกะย่าง': [31.237, 121.476, true],
  'MINISO LAND': [31.24004, 121.48183], 'Shanghai Disneyland': [31.14625, 121.65628],
  'North Bund (เรียก DiDi)': [31.249, 121.496, true], 'Starbucks Reserve Roastery': [31.2297, 121.4555, true],
  'Disney Store': [31.2382, 121.49795, true], 'New Sukiyaki (Huaihai 755)': [31.22059, 121.45981],
  'อู่คังแมนชั่น': [31.20626, 121.43373], 'ถนนอันฟู่ + คาเฟ่หมี': [31.21562, 121.43804],
  'Rockbund เดินชิว': [31.24318, 121.48302], 'สวนอวี้หยวน': [31.22893, 121.48798], 'บะหมี่ตับ Huxilao Longtang': [31.23461, 121.47732]
};
const seedLL = (s) => {
  if (Number.isFinite(s.lat) || !SEED_LL[s.title]) return {};
  const [lat, lng, approx] = SEED_LL[s.title];
  return { lat, lng, llApprox: !!approx };
};

// ---------- state ----------
const params = new URLSearchParams(location.search);
let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}

function normalizeTrip(t) {
  const def = DEFAULT_TRIP();
  if (!t || typeof t !== 'object') return def;
  const days = Array.isArray(t.days) && t.days.length ? t.days : def.days;
  const members = Array.isArray(t.members) && t.members.length ? t.members : def.members;
  return { ...def, ...t, rate: Number(t.rate) > 0 ? Number(t.rate) : def.rate, days, members };
}

const state = {
  tripId: params.get('trip') || window.TRIP_CONFIG?.tripId || saved?.tripId || crypto.randomUUID(),
  trip: normalizeTrip(saved?.trip),
  stops: (saved?.stops || SEED()).map((s) => ({
    files: [],
    actual: 0,
    paidBy: '',
    ...s,
    cat: inferCategory(s),
    en: s.en ?? SEED_EN[s.title] ?? '',
    photo: s.photo ?? seedPhoto(s.title), // '' means the user removed the photo on purpose
    ...seedLL(s)
  })),
  checklist: saved?.checklist || SEED_CHECKLIST(),
  expenses: Array.isArray(saved?.expenses) ? saved.expenses : [],
  settlements: Array.isArray(saved?.settlements) ? saved.settlements : [],
  tripFiles: Array.isArray(saved?.tripFiles) ? saved.tripFiles : [],
  updatedAt: saved?.updatedAt || 0,
  loadedRemoteAt: saved?.loadedRemoteAt || 0,
  day: Number(saved?.day) || 0,
  tab: ['plan', 'money', 'prep', 'docs'].includes(saved?.tab) ? saved.tab : 'plan',
  planSearch: '',
  catFilter: 'all',
  prepSearch: '',
  convCny: 100,
  editing: null,
  editingExpense: null,
  openId: null,
  viewer: null,
  drag: null
};
if (state.tripId !== saved?.tripId) { // joined a different (shared) trip: take its data from the server
  state.updatedAt = 0;
  state.loadedRemoteAt = 0;
}
if (state.day >= state.trip.days.length) state.day = 0;

function persistLocal() {
  const { tripId, trip, stops, checklist, expenses, settlements, tripFiles, updatedAt, loadedRemoteAt, day, tab } = state;
  try {
    localStorage.setItem(KEY, JSON.stringify({ tripId, trip, stops, checklist, expenses, settlements, tripFiles, updatedAt, loadedRemoteAt, day, tab }));
  } catch {}
}
// The prep checklist is personal: it stays on this device and is never sent to the shared trip.
const PERSONAL = new Set(['checklist']);
function commit(patch, opts = {}) {
  if (patch.stops && patch.stops !== state.stops) addNotes(diffStops(state.stops, patch.stops), Date.now(), true); // own changes: logged, already read
  Object.assign(state, patch);
  const shared = Object.keys(patch).some((k) => !PERSONAL.has(k));
  if (shared) state.updatedAt = Date.now();
  persistLocal();
  render(opts);
  if (shared) sync.push();
}
const stopById = (id) => state.stops.find((s) => s.id === id);
// 'cover:<stopId>' lets the full-screen viewer show a stop's cover photo like an attachment.
const coverFile = (s) => { const c = s && coverOf(s); return c ? [{ id: c.id, url: c.url, name: s.title, type: 'image/webp' }] : []; };
const filesOf = (id) => (id === '__trip__' ? state.tripFiles : id?.startsWith('cover:') ? coverFile(stopById(id.slice(6))) : stopById(id)?.files || []);
const updateStop = (id, fn) => commit({ stops: state.stops.map((s) => (s.id === id ? fn(s) : s)) });
const addFileTo = (id, meta) => id === '__trip__'
  ? commit({ tripFiles: [...state.tripFiles, meta] })
  : updateStop(id, (s) => ({ ...s, files: [...(s.files || []), meta] }));
const patchFileUrl = (id, fileId, url) => id === '__trip__'
  ? commit({ tripFiles: state.tripFiles.map((f) => (f.id === fileId ? { ...f, url } : f)) })
  : updateStop(id, (s) => ({ ...s, files: s.files.map((f) => (f.id === fileId ? { ...f, url } : f)) }));
const removeFileFrom = (id, fileId) => id === '__trip__'
  ? commit({ tripFiles: state.tripFiles.filter((f) => f.id !== fileId) })
  : updateStop(id, (s) => ({ ...s, files: s.files.filter((x) => x.id !== fileId) }));

// ---------- sync (Supabase RPC) ----------
const cfg = window.TRIP_CONFIG || {};
const sync = {
  on: !!(cfg.supabaseUrl && cfg.supabaseAnonKey),
  timer: 0,
  async rpc(fn, body) {
    const r = await fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { ...supabaseHeaders(cfg.supabaseAnonKey), 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error(fn + ' ' + r.status);
    const text = await r.text();
    return text ? JSON.parse(text) : null;
  },
  status(text, s) { const el = $('sync'); el.textContent = text; el.dataset.state = s; },
  async pull() {
    if (!this.on) return;
    try {
      const remote = await this.rpc('get_trip', { p_id: state.tripId });
      const local = { updatedAt: state.updatedAt };
      if (remote && state.loadedRemoteAt && remote.updatedAt > state.loadedRemoteAt && state.updatedAt > state.loadedRemoteAt) {
        // Both local and remote changed since last sync — pull latest remote if newer, else notify.
        if (pickNewer(local, remote) !== local) {
          this.applyRemote(remote);
          toast('อัปเดตแผนล่าสุดจากเพื่อนแล้ว');
        } else {
          await this.save();
          state.loadedRemoteAt = state.updatedAt; persistLocal();
        }
      } else if (pickNewer(local, remote) !== local || (remote && !joined && remote.updatedAt === state.updatedAt)) {
        // newer on the server, or first contact with an untouched trip: take the server's copy (same stop ids for everyone)
        this.applyRemote(remote);
      } else if (!remote || remote.updatedAt < state.updatedAt) {
        await this.save();
        state.loadedRemoteAt = state.updatedAt; persistLocal();
      } else if (remote) {
        state.loadedRemoteAt = remote.updatedAt;
        persistLocal();
      }
      this.status('ซิงก์แล้ว', 'ok');
      if (remote || state.loadedRemoteAt) markJoined(); // nothing on the server yet = nothing shared to compare against
      retryUploads();
    } catch { this.status('ออฟไลน์ บันทึกในเครื่องไว้ก่อน', 'err'); }
  },
  applyRemote(remote) {
    // a friend's edit (not our first download of this trip): note what changed in the itinerary
    if (joined && remote.stops) addNotes(diffStops(state.stops, remote.stops), remote.updatedAt);
    markJoined();
    if (remote.trip) state.trip = normalizeTrip(remote.trip);
    state.stops = (remote.stops || []).map((s) => ({ files: [], en: '', actual: 0, paidBy: '', ...s, ...seedLL(s), cat: inferCategory(s) }));
    state.expenses = remote.expenses || state.expenses;
    state.settlements = remote.settlements || state.settlements;
    state.tripFiles = remote.tripFiles || state.tripFiles;
    state.updatedAt = remote.updatedAt;
    state.loadedRemoteAt = remote.updatedAt;
    if (state.day >= state.trip.days.length) state.day = 0;
    persistLocal();
    render();
  },
  push() {
    if (!this.on) return;
    clearTimeout(this.timer);
    this.status('กำลังบันทึก…', '');
    this.timer = setTimeout(() => this.save().then(() => {
      live.ping();
      state.loadedRemoteAt = state.updatedAt;
      persistLocal();
      this.status('ซิงก์แล้ว', 'ok');
    }, () => this.status('ออฟไลน์ บันทึกในเครื่องไว้ก่อน', 'err')), 600);
  },
  save() {
    return this.rpc('save_trip', {
      p_id: state.tripId,
      p_data: {
        trip: state.trip,
        stops: state.stops,
        expenses: state.expenses,
        settlements: state.settlements,
        tripFiles: state.tripFiles,
        updatedAt: state.updatedAt
      }
    });
  }
};

// ---------- notifications: friends' adds / moves / deletes (kept on this device) ----------
const NOTES_KEY = 'sh-trip-notes';
const storedNotes = (() => { try { return JSON.parse(localStorage.getItem(NOTES_KEY)); } catch { return null; } })();
let notes = storedNotes?.tripId === state.tripId ? storedNotes.list : [];
// true once this device holds a synced copy of this trip; before that, a download isn't "a friend's change"
let joined = storedNotes?.tripId === state.tripId;
const markJoined = () => { if (!joined) { joined = true; saveNotes(); } };
const saveNotes = () => { try { localStorage.setItem(NOTES_KEY, JSON.stringify({ tripId: state.tripId, list: notes })); } catch {} renderBell(); };
function addNotes(changes, at, mine = false) {
  if (!changes.length) return;
  if (changes.length > 6) { // a reset / import / big rework: one summary note instead of a flood
    const n = (k) => changes.filter((c) => c.kind === k).length;
    notes = [{ id: crypto.randomUUID(), kind: 'bulk', at: at || Date.now(), read: mine, mine, title: '',
      counts: { add: n('add'), remove: n('remove'), move: n('move') + n('reorder') } }, ...notes].slice(0, 60);
    saveNotes();
    return;
  }
  const fresh = changes.map((c) => ({
    id: crypto.randomUUID(), kind: c.kind, at: at || Date.now(), read: mine, mine, file: c.file,
    stopId: c.stop.id, title: c.stop.title, day: c.stop.day, time: c.stop.time || '',
    fromDay: c.from?.day, fromTime: c.from?.time || '',
    snapshot: c.kind === 'remove' ? c.stop : undefined // lets the reader put a deleted stop back
  }));
  notes = [...fresh, ...notes].slice(0, 60);
  saveNotes();
  if (mine && $('notes').open) renderNotes();
}
const dayName = (d) => d === -1 ? 'รายการสำรอง' : `${state.trip.days[d]?.label || `วันที่ ${d + 1}`}${state.trip.days[d]?.date ? ` (${state.trip.days[d].date})` : ''}`;
const when = (d, t) => `${dayName(d)}${t ? ` เวลา ${t}` : ''}`;
const noteText = (n) => `${n.mine ? 'คุณ' : 'เพื่อน'}${what(n)}`;
function what(n) {
  const t = `“${n.title}”`;
  if (n.kind === 'file-add') return `แนบไฟล์ “${n.file}” ใน ${t}`;
  if (n.kind === 'file-remove') return `ลบไฟล์ “${n.file}” จาก ${t}`;
  if (n.kind === 'add') return `เพิ่ม ${t} ใน${when(n.day, n.time)}`;
  if (n.kind === 'remove') return `ลบ ${t} ออกจาก${when(n.day, n.time)}`;
  if (n.kind === 'move') return n.fromDay === n.day ? `เปลี่ยนเวลา ${t} ใน${dayName(n.day)} จาก ${n.fromTime || '–'} เป็น ${n.time || '–'}`
    : `ย้าย ${t} จาก${when(n.fromDay, n.fromTime)} ไป${when(n.day, n.time)}`;
  if (n.kind === 'bulk') return `แก้กำหนดการหลายรายการ: ${[n.counts.add && `เพิ่ม ${n.counts.add}`, n.counts.remove && `ลบ ${n.counts.remove}`, n.counts.move && `ย้าย ${n.counts.move}`].filter(Boolean).join(', ')} รายการ`;
  return `เปลี่ยนลำดับ ${t} ใน${dayName(n.day)}${n.fromTime && n.time && n.fromTime !== n.time ? ` เวลาเปลี่ยนจาก ${n.fromTime} เป็น ${n.time}` : ''}`;
}
const NOTE_ICON = { add: '+', remove: '−', move: '↻', reorder: '↕', bulk: '≡', 'file-add': '+', 'file-remove': '−' };
const stamp = (ms) => new Date(ms).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
function renderBell() {
  const unread = notes.filter((n) => !n.read).length;
  $('bellDot').hidden = !unread;
  $('bellBtn').setAttribute('aria-label', unread ? `การแจ้งเตือน ยังไม่ได้อ่าน ${unread} รายการ` : 'การแจ้งเตือน');
}
function renderNotes() {
  $('readAllBtn').hidden = !notes.some((n) => !n.read);
  $('notesBody').innerHTML = notes.length ? `<ul class="note-list card">${notes.map((n) => `
    <li><button class="note-item${n.read ? '' : ' unread'}" data-action="open-note" data-id="${n.id}">
      <span class="note-ico k-${n.kind}" aria-hidden="true">${NOTE_ICON[n.kind]}</span>
      <span class="note-main"><span class="note-text">${esc(noteText(n))}</span><span class="note-time">${esc(stamp(n.at))}${n.read ? '' : ' · ยังไม่อ่าน'}</span></span>
      ${n.read ? '' : '<span class="note-dot" aria-hidden="true"></span>'}
    </button></li>`).join('')}</ul>`
    : '<p class="empty-note">ยังไม่มีการแจ้งเตือน เมื่อคุณหรือเพื่อนเพิ่ม ลบ ย้ายสถานที่ หรือแนบ/ลบไฟล์ จะขึ้นที่นี่ (จุดเหลืองขึ้นเฉพาะที่เพื่อนเปลี่ยน)</p>';
}

// ---------- live updates: Supabase Realtime broadcast (Phoenix websocket, no library) ----------
// After a save we broadcast "changed" on this trip's channel; everyone else pulls at once.
// The 20 s poll below stays as the fallback when the socket is down.
const live = {
  ws: null, ref: 0, beat: 0, retry: 1000,
  get topic() { return 'realtime:trip-' + state.tripId; },
  send(topic, event, payload) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ topic, event, payload, ref: String(++this.ref) }));
  },
  connect() {
    if (!sync.on || this.ws) return;
    const url = cfg.supabaseUrl.replace(/^http/, 'ws').replace(/\/$/, '') + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + encodeURIComponent(cfg.supabaseAnonKey);
    const ws = this.ws = new WebSocket(url);
    ws.onopen = () => {
      this.retry = 1000;
      this.send(this.topic, 'phx_join', { config: { broadcast: { self: false }, presence: { key: '' }, private: false } });
      this.beat = setInterval(() => this.send('phoenix', 'heartbeat', {}), 25000);
    };
    ws.onmessage = (m) => {
      const d = JSON.parse(m.data);
      if (d.event === 'broadcast' && d.payload?.event === 'changed') sync.pull();
    };
    ws.onclose = () => {
      clearInterval(this.beat); this.ws = null;
      setTimeout(() => this.connect(), this.retry = Math.min(this.retry * 2, 30000));
    };
  },
  ping() { this.send(this.topic, 'broadcast', { type: 'broadcast', event: 'changed', payload: { at: state.updatedAt } }); }
};

// ---------- images & clipboard ----------
// Cover = photo picked from the device, else a pasted image link. Attached files (tickets) are never the cover.
const creditOf = (c) => c.url?.startsWith('images/') ? 'รูปตัวอย่าง: Wikimedia Commons'
  : c.id ? 'รูปที่เพิ่มไว้' : 'รูปจากลิงก์ที่ใส่ไว้';
const coverOf = (s) => (s.cover?.id || s.cover?.url) ? s.cover : safeImageUrl(s.photo) ? { url: safeImageUrl(s.photo) } : null;
const imgTag = (src, alt, cls = '') => {
  const c = typeof src === 'string' ? { url: safeImageUrl(src) } : src;
  if (!c) return '';
  const where = c.id ? `data-file-id="${esc(c.id)}"` : c.url ? `src="${esc(c.url)}"` : '';
  return where ? `<img class="${cls}" ${where} alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" data-fallback>` : '';
};
function hydrate(root = document) {
  const all = state.tripFiles.concat(state.stops.flatMap((s) => [...(s.files || []), s.cover])).concat(state.editing?.cover).filter(Boolean);
  for (const img of root.querySelectorAll('img[data-file-id]:not([src])')) {
    const meta = all.find((f) => f.id === img.dataset.fileId);
    if (!meta) { img.remove(); continue; }
    srcFor(meta).then((u) => (u ? (img.src = u) : img.remove()));
  }
}
async function copyText(text, label = 'คัดลอกแล้ว') {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    toast(label);
  } catch {
    toast('กดค้างที่ข้อความเพื่อคัดลอก');
  }
}

// ---------- render ----------
function renderHeader() {
  const t = state.trip;
  document.title = t.title;
  $('navTitle').textContent = t.title;
  $('tripHeading').textContent = t.title;
  $('tripBadge').innerHTML = `<span class="trip-dot" aria-hidden="true"></span>${esc(t.cityEn || t.city)} ${esc(t.datesText)} <span class="zh" lang="zh">${esc(t.city)}</span>`;
  $('tripSubtitle').textContent = [t.flight, t.pnr && `PNR: ${t.pnr}`].filter(Boolean).join(' • ');
}

function render(opts = {}) {
  renderHeader();
  for (const t of ['plan', 'money', 'prep', 'docs']) $(t + 'View').hidden = state.tab !== t;
  for (const b of document.querySelectorAll('.tab')) b.dataset.tab === state.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  $('addBtn').hidden = state.tab !== 'plan';
  if (state.tab === 'plan') renderPlan();
  if (state.tab === 'money') renderMoney(opts);
  if (state.tab === 'prep') renderPrep();
  if (state.tab === 'docs') renderReport();
  if (state.openId && !opts.keepDetail) renderDetail();
  if ($('wallet').open) renderWallet();
  hydrate();
}

// ---------- travel between stops (distance-based estimates + bundled metro map) ----------
let METRO = null;
fetch('metro-shanghai.json').then((r) => r.json()).then((d) => { METRO = d; render(); }).catch(() => {});
const prevStopOf = (s) => {
  const day = state.stops.filter((x) => x.day === s.day);
  return day[day.indexOf(s) - 1] || null;
};
const legTo = (s) => { const p = s.day >= 0 && prevStopOf(s); return p ? estimateLeg(p, s, METRO) : null; };
const MODE = { walk: 'เดิน', car: 'เรียกรถ', metro: 'รถไฟใต้ดิน' };
const legBest = (leg) => leg[leg.best];
const legChip = (s, gap) => {
  const leg = legTo(s);
  if (!leg) return '';
  const b = legBest(leg), late = gap !== null && gap > 0 && b.min > gap;
  const money = leg.best === 'walk' ? '' : ` ${yuan(b.yuan)}`;
  const short = { walk: 'เดิน', car: 'DiDi', metro: 'Metro' }[leg.best];
  return `<span class="leg-badge${late ? ' warn' : ''}" title="${MODE[leg.best]} ${late ? 'นานกว่าเวลาว่างตามแผน' : 'เวลาเดินทางโดยประมาณ'}">${short} ${b.min} นาที${money}${late ? ' ไม่ทัน?' : ''}</span>`;
};
function travelSection(s) {
  const p = s.day >= 0 && prevStopOf(s);
  if (!p) return '';
  const leg = estimateLeg(p, s, METRO), rate = state.trip.rate;
  if (!leg) return `<section class="travel card"><h3>เดินทางมาจาก ${esc(p.title)}</h3><p class="travel-note">ยังคำนวณไม่ได้ เพราะ${Number.isFinite(p.lat) ? 'ที่นี่' : 'จุดก่อนหน้า'}ยังไม่มีพิกัด ใส่พิกัดได้ในหน้าแก้ไข</p></section>`;
  const opt = (key, title, body, extra = '') => `
    <div class="travel-opt${leg.best === key ? ' best' : ''}">
      <div class="travel-head"><b>${title}</b>${leg.best === key ? '<span class="best-tag">แนะนำ</span>' : ''}<span class="travel-min">~${leg[key].min} นาที</span></div>
      ${body ? `<div class="travel-body">${body}</div>` : ''}${extra}
    </div>`;
  const m = leg.metro;
  const steps = m ? `<ol class="metro-steps">${m.steps.map((x) =>
    x.type === 'walk' ? (x.min ? `<li class="st-walk">เดิน ${x.min} นาที${x.to ? ` ไปสถานี <b lang="zh">${esc(x.to.zh)}</b> ${esc(x.to.en)}` : ' ถึงที่หมาย'}</li>` : '')
    : x.type === 'transfer' ? `<li class="st-transfer">ต่อรถที่ <b lang="zh">${esc(x.at.zh)}</b> ${esc(x.at.en)} ไปสาย ${esc(x.line)}</li>`
    : `<li class="st-ride"><span class="line-dot" style="--lc:${esc(x.color)}">${esc(x.line)}</span>นั่งสาย ${esc(x.line)}${x.toward ? ` ทิศ <span lang="zh">${esc(x.toward.zh)}</span>` : ''} จาก <b lang="zh">${esc(x.from.zh)}</b> ถึง <b lang="zh">${esc(x.to.zh)}</b> ${esc(x.to.en)} (${x.stops} สถานี, ~${x.min} นาที)</li>`).join('')}</ol>` : '';
  const approx = p.llApprox || s.llApprox ? ' บางจุดใช้พิกัดโดยประมาณ' : '';
  return `
    <section class="travel card">
      <h3>เดินทางมาจาก ${esc(p.title)}</h3>
      <p class="travel-note">ระยะทางประมาณ ${leg.km} กม.${approx} ตัวเลขทั้งหมดเป็นค่าประมาณจากระยะทาง</p>
      ${opt('walk', 'เดิน', '')}
      ${opt('car', 'เรียกรถ DiDi / แท็กซี่', `ค่าโดยสารประมาณ ${moneyPair(leg.car.yuan, rate)} รวมเวลารอรถ 5 นาที`)}
      ${m ? opt('metro', 'รถไฟใต้ดิน Metro', `ค่าตั๋วประมาณ ${moneyPair(m.yuan, rate)}${m.transfers ? `, ต่อรถ ${m.transfers} ครั้ง` : ', ไม่ต้องต่อรถ'}`, steps)
        : '<p class="travel-note">รถไฟใต้ดิน: ไม่คุ้ม หรือไม่มีสถานีในระยะเดิน 2 กม.</p>'}
    </section>`;
}

function renderPlan() {
  const days = state.trip.days;
  if (state.day >= days.length) state.day = 0;
  const dayStops = state.stops.filter((s) => s.day === state.day);
  const next = dayStops.find((s) => !s.done);
  const done = dayStops.filter((s) => s.done).length;
  const rate = state.trip.rate;

  $('days').innerHTML = days.map((d, i) =>
    `<button class="seg" role="tab" aria-selected="${i === state.day}" data-action="day" data-day="${i}">${esc(d.label)}<small>${esc(d.date)}</small></button>`).join('');

  const cover = next && coverOf(next);
  $('hero').innerHTML = !dayStops.length ? '' : next ? `
    <article class="hero">
      ${cover ? `<button class="hero-media" data-action="view-cover" data-id="${next.id}" aria-label="ดูรูป ${esc(next.title)} แบบเต็มจอ">${imgTag(cover, next.title, 'hero-img')}</button>` : `<div class="hero-glyph" aria-hidden="true">${esc(next.zh || next.title)}</div>`}
      <div class="hero-body">
        <span class="hero-when">ถัดไป ${esc(next.time || 'ยังไม่ระบุเวลา')}${next.travel && next.travel !== '—' ? ` • ${esc(next.travel)}` : ''}</span>
        <h2>${esc(next.title)}</h2>
        ${next.zh ? `<span class="zh" lang="zh">${esc(next.zh)}</span>` : ''}
        <div class="hero-actions">
          <a class="pill primary" href="${esc(amapUrl(next, state.trip.city))}" target="_blank" rel="noopener">${icon.nav}Amap</a>
          <a class="pill glass" href="${esc(appleMapsUrl(next, state.trip.cityEn || state.trip.city, cityLatLng(state.trip.cityEn, state.trip.city)))}" target="_blank" rel="noopener">${icon.map}Apple Maps</a>
          <button class="pill glass" data-action="driver" data-id="${next.id}">${icon.car}คนขับ</button>
          ${next.zh ? `<button class="pill glass" data-action="copy-zh" data-id="${next.id}" aria-label="คัดลอกชื่อจีน">${icon.copy}ชื่อจีน</button>` : ''}
          <button class="pill glass round" data-action="toggle" data-id="${next.id}" aria-label="ถึงแล้ว เช็คอิน ${esc(next.title)}" title="ถึงแล้ว">${icon.check}</button>
        </div>
      </div>
    </article>` : `
    <article class="hero hero-done"><div class="hero-body">
      <span class="hero-when">${esc(days[state.day].label)}</span><h2>ไปครบทุกที่แล้ว</h2>
    </div></article>`;

  const scheduled = state.stops.filter((s) => s.day >= 0);
  const dayPlan = sumCost(dayStops), dayActual = sumActual(dayStops);
  const allPlan = sumCost(scheduled), allActual = sumActual(scheduled) + state.expenses.reduce((n, x) => n + (Number(x.amount) || 0), 0);
  $('summary').innerHTML = `
    <div class="summary-row"><span>งบ${esc(days[state.day].label)}</span><b>${esc(moneyPair(dayPlan, rate))}</b></div>
    ${dayActual ? `<div class="summary-row"><span>จ่ายจริงวันนี้</span><b>${esc(moneyPair(dayActual, rate))}</b></div>` : ''}
    <div class="summary-row"><span>งบรวมทั้งทริป</span><b>${esc(moneyPair(allPlan, rate))}</b></div>
    ${allActual ? `<div class="summary-row"><span>จ่ายจริงทั้งทริป (รวมบิลกลุ่ม)</span><b>${esc(moneyPair(allActual, rate))}</b></div>` : ''}
    <div class="bar" role="progressbar" aria-label="ไปแล้ว" aria-valuemin="0" aria-valuemax="${dayStops.length}" aria-valuenow="${done}"><i style="width:${dayStops.length ? (done / dayStops.length) * 100 : 0}%"></i></div>
    <div class="summary-row"><span>ไปแล้ว ${done} จาก ${dayStops.length} ที่</span></div>`;

  $('catFilters').innerHTML = ['all', ...CATEGORIES].map((k) =>
    `<button type="button" class="cat-chip" data-action="cat-filter" data-cat="${k}" aria-pressed="${state.catFilter === k}">${esc(CAT_META[k].label)}</button>`
  ).join('');

  const q = state.planSearch.trim().toLowerCase();
  const isFiltered = !!(q || state.catFilter !== 'all');
  const shownStops = dayStops.filter((s) => {
    if (state.catFilter !== 'all' && inferCategory(s) !== state.catFilter) return false;
    if (!q) return true;
    return `${s.title} ${s.en} ${s.zh} ${s.note}`.toLowerCase().includes(q);
  });

  const before = rowRects();
  $('timeline').innerHTML = shownStops.length ? shownStops.map((s, i) => {
    const c = coverOf(s), n = (s.files || []).length;
    const prev = i > 0 ? shownStops[i - 1] : null;
    const gap = prev ? timeGapMinutes(prev.time, s.time) : null;
    const gapText = formatGap(gap);
    const cat = inferCategory(s);
    const showAmt = Number(s.actual) || Number(s.cost) || 0;
    return `
    <li class="row${s.done ? ' done' : ''}${s === next ? ' next' : ''}" data-idx="${i}" data-id="${s.id}">
      <button class="check" data-action="toggle" data-id="${s.id}" aria-pressed="${s.done}" aria-label="${s.done ? 'ยกเลิกเช็คอิน' : 'เช็คอิน'} ${esc(s.title)}"><span>${icon.check}</span></button>
      <button class="row-main" data-action="open" data-id="${s.id}">
        <span class="thumb" aria-hidden="true">${catIcon(s)}${c ? imgTag(c, '') : ''}</span>
        <span class="row-text">
          <span class="row-time">
            <span>${esc(s.time || 'ยังไม่กำหนดเวลา')}</span>
            <span class="cat-pill">${esc(CAT_META[cat].label)}</span>
            ${gapText ? `<span class="gap-badge${gap <= 0 ? ' warn' : ''}">${esc(gapText)}</span>` : ''}
            ${isFiltered ? '' : legChip(s, gap)}
            ${n ? `<span class="clip" aria-label="ไฟล์แนบ ${n} ไฟล์">${icon.clip}${n}</span>` : ''}
          </span>
          <span class="row-title">${esc(s.title)}</span>
          <span class="row-sub zh">${esc(s.zh || s.travel || '')}</span>
        </span>
        ${showAmt ? `<span class="row-cost-col"><span class="row-cost">${yuan(showAmt)}</span><span class="row-cost-sub">${thb(toThb(showAmt, rate))}</span></span>` : ''}
      </button>
      ${isFiltered ? '' : `<button class="grip" data-id="${s.id}" aria-label="ย้ายลำดับ ${esc(s.title)} (ลาก หรือกดลูกศรขึ้นลง)">${icon.grip}</button>`}
    </li>`;
  }).join('') : `<li class="empty">${isFiltered ? 'ไม่พบสถานที่ตามเงื่อนไขที่ค้นหา' : 'ยังไม่มีแผนสำหรับวันนี้'}<br><button class="pill filled" data-action="${isFiltered ? 'clear-filter' : 'add'}">${isFiltered ? 'ล้างตัวกรอง' : 'เพิ่มสถานที่'}</button></li>`;

  glide(before);
  const wishlist = state.stops.filter((s) => s.day === -1);
  $('wishlistSection').innerHTML = wishlist.length ? `
    <div class="section-head"><h2 class="section-title">สถานที่สำรอง / Wishlist (${wishlist.length})</h2></div>
    <div class="card">
      ${wishlist.map((s) => `
      <div class="wish-row">
        <button type="button" class="wish-main" data-action="open" data-id="${s.id}">
          <div class="wish-title">${esc(s.title)}</div>
          <div class="wish-sub">${esc([s.zh, CAT_META[inferCategory(s)].label].filter(Boolean).join(' • '))}</div>
        </button>
        <button type="button" class="pill tinted compact" data-action="move-to-day" data-id="${s.id}">+ ลง${esc(days[state.day].label)}</button>
      </div>`).join('')}
    </div>` : '';
}

function renderMoney(opts = {}) {
  const rate = state.trip.rate;
  const cnyVal = state.convCny;
  if (!opts.keepConverter) {
    $('moneyConverter').innerHTML = `
      <h3>แปลงสกุลเงินแบบออฟไลน์ (หยวน ↔ บาท)</h3>
      <div class="conv-grid">
        <label class="conv-box"><span>หยวนจีน (CNY ¥)</span><input type="number" id="convCny" inputmode="decimal" value="${cnyVal}"></label>
        <span class="conv-eq" aria-hidden="true">⇄</span>
        <label class="conv-box"><span>เงินบาท (THB ฿)</span><input type="number" id="convThb" inputmode="decimal" value="${toThb(cnyVal, rate)}"></label>
      </div>
      <label class="rate-row">
        <span>เรตที่ใช้คำนวณ (1 ¥ = ? ฿)</span>
        <input type="number" step="0.05" min="0.1" id="rateInput" value="${rate}">
      </label>`;
  }

  const scheduled = state.stops.filter((s) => s.day >= 0);
  const stopPlan = sumCost(scheduled);
  const stopActual = sumActual(scheduled);
  const extraExp = state.expenses.reduce((n, e) => n + (Number(e.amount) || 0), 0);
  const totalActual = stopActual + extraExp;
  const pct = stopPlan ? Math.min(100, Math.round((totalActual / stopPlan) * 100)) : 0;

  $('moneySummary').innerHTML = `
    <div class="summary-row"><span>งบประมาณที่ตั้งไว้ (จากกำหนดการ)</span><b>${esc(moneyPair(stopPlan, rate))}</b></div>
    <div class="summary-row"><span>จ่ายจริงแล้วทั้งหมด</span><b>${esc(moneyPair(totalActual, rate))}</b></div>
    <div class="summary-row"><span>คงเหลือเทียบงบ</span><b>${esc(moneyPair(stopPlan - totalActual, rate))}</b></div>
    <div class="bar" role="progressbar" aria-label="สัดส่วนการใช้จ่ายจริง" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>`;

  const stopSplitItems = state.stops
    .filter((s) => Number(s.actual) > 0 && s.paidBy)
    .map((s) => ({ id: s.id, isStop: true, title: s.title, amount: Number(s.actual), paidBy: s.paidBy, splitBetween: state.trip.members }));
  const allSplitItems = [
    ...stopSplitItems,
    ...state.expenses.map((e) => ({ ...e, isStop: false }))
  ];
  const res = calcSplit(allSplitItems, state.trip.members, state.settlements);

  if (!opts.keepMembers) {
    $('memberManager').innerHTML = `
      <h3>สมาชิกในทริป (${state.trip.members.length} คน — แตะชื่อเพื่อแก้ไข)</h3>
      <div class="member-list">
        ${state.trip.members.map((m) => `
          <div class="member-row">
            <input type="text" class="member-name-input" data-member-old="${esc(m)}" value="${esc(m)}" aria-label="แก้ไขชื่อเพื่อน ${esc(m)}" enterkeyhint="done">
            <button type="button" class="ci-del" data-action="del-member" data-name="${esc(m)}" aria-label="ลบเพื่อน ${esc(m)}" ${state.trip.members.length <= 1 ? 'disabled' : ''}>${icon.trash}</button>
          </div>`).join('')}
      </div>
      <div class="member-add">
        <input type="text" id="newMemberInput" placeholder="เพิ่มชื่อเพื่อน เช่น แบงค์" aria-label="เพิ่มชื่อเพื่อนใหม่" enterkeyhint="done" autocomplete="off">
        <button type="button" class="pill filled compact" data-action="add-member">+ เพิ่มเพื่อน</button>
      </div>`;
  }

  $('splitSummary').innerHTML = `
    <h3>สรุปยอดหารกลุ่ม (รวมจ่ายจริง ${esc(moneyPair(res.total, rate))} • เฉลี่ย ${esc(moneyPair(res.perPerson, rate))}/คน)</h3>
    <div class="split-person-grid">
      ${state.trip.members.map((m) => {
        const b = res.balances[m] || 0;
        const paid = res.paid[m] || 0;
        const owed = res.owed[m] || 0;
        const cls = b > 0.5 ? 'pos' : b < -0.5 ? 'neg' : '';
        const txt = b > 0.5
          ? `รอรับคืน ${moneyPair(Math.round(b), rate)}`
          : b < -0.5
          ? `ต้องจ่ายเพิ่ม ${moneyPair(Math.round(-b), rate)}`
          : 'เคลียร์แล้ว ✓';
        return `
          <div class="split-person-row">
            <div class="split-person-info">
              <b>${esc(m)}</b>
              <small>จ่ายไป ${yuan(paid)} • ส่วนแบ่ง ${yuan(owed)}</small>
            </div>
            <span class="bal-pill ${cls}">${esc(txt)}</span>
          </div>`;
      }).join('')}
    </div>
    <div class="split-subhead">สรุปว่าใครต้องจ่ายให้ใคร</div>
    ${res.transfers.length ? `
      <ul class="transfer-list">
        ${res.transfers.map((tr) => `
          <li class="transfer-row">
            <div class="transfer-info">
              <span class="transfer-who"><b>${esc(tr.from)}</b> ต้องจ่ายให้ <b>${esc(tr.to)}</b></span>
              <span class="transfer-amt">${esc(moneyPair(tr.amount, rate))}</span>
            </div>
            <div class="transfer-actions">
              <button type="button" class="pill filled compact" data-action="settle-transfer" data-from="${esc(tr.from)}" data-to="${esc(tr.to)}" data-amount="${tr.amount}">${icon.check}จ่ายแล้ว</button>
            </div>
          </li>`).join('')}
      </ul>` : `<p class="hint" style="margin:0">${allSplitItems.length ? 'ทุกคนเคลียร์ยอดกันครบแล้ว ✓' : 'ยังไม่มีรายการโอนคืน — กด “เพิ่มบิล” หรือใส่ยอดจ่ายจริง + คนจ่ายในสถานที่'}</p>`}
    ${state.settlements.length ? `
      <div class="split-subhead">จ่ายคืนแล้ว (${state.settlements.length} รายการ)</div>
      <div class="settled-list">
        ${state.settlements.map((st) => `
          <div class="settled-row">
            <div>
              <span class="settled-badge">${icon.check}จ่ายแล้ว</span>
              <span><b>${esc(st.from)}</b> จ่ายให้ <b>${esc(st.to)}</b> ${esc(moneyPair(st.amount, rate))}</span>
            </div>
            <button type="button" class="text-btn small-btn" data-action="unsettle" data-id="${st.id}">ยกเลิก</button>
          </div>`).join('')}
      </div>` : ''}`;

  $('expenseList').innerHTML = allSplitItems.length ? `
    <div class="card">
      ${allSplitItems.map((it) => `
        <button type="button" class="exp-row" data-action="${it.isStop ? 'edit' : 'edit-expense'}" data-id="${it.id}">
          <div>
            <div class="wish-title">${esc(it.title)}</div>
            <div class="wish-sub">จ่ายโดย ${esc(it.paidBy)}${state.trip.members.includes(it.paidBy) ? '' : ' (ไม่ได้อยู่ในกลุ่มหาร)'}${it.isStop ? ' (จากกำหนดการ)' : ''}</div>
          </div>
          <div class="row-cost-col">
            <span class="row-cost">${yuan(it.amount)}</span>
            <span class="row-cost-sub">${thb(toThb(it.amount, rate))}</span>
          </div>
        </button>`).join('')}
    </div>` : '';

  if (!opts.keepPlannedList) {
    $('plannedList').innerHTML = scheduled.length ? `
      <div class="card">
        ${scheduled.map((s) => `
          <div class="planned-row">
            <button type="button" class="planned-main" data-action="open" data-id="${s.id}">
              <div class="wish-title">${esc(s.title)}</div>
              <div class="wish-sub">${esc(state.trip.days[s.day]?.label || '')} • แตะเพื่อดูรายละเอียด</div>
            </button>
            <label class="budget-input-wrap" aria-label="งบตั้งไว้ของ ${esc(s.title)}">
              <span>¥</span>
              <input type="number" min="0" inputmode="decimal" data-stop-cost="${s.id}" value="${Number(s.cost) || 0}">
            </label>
          </div>`).join('')}
      </div>` : '<p class="hint" style="margin:4px">ยังไม่มีสถานที่ในกำหนดการ</p>';
  }
}

function renderPrep() {
  const done = state.checklist.filter((c) => c.done).length, total = state.checklist.length;
  $('prepSummary').innerHTML = `
    <div class="summary-row"><span>เตรียมแล้ว</span><b>${done} จาก ${total}</b></div>
    <p class="prep-private">รายการนี้เป็นของคุณคนเดียว เก็บไว้ในเครื่องนี้ ไม่แชร์กับเพื่อน</p>
    <div class="bar" role="progressbar" aria-label="เตรียมแล้ว" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>`;

  const q = state.prepSearch.trim().toLowerCase();
  $('checklist').innerHTML = CATS.map((cat, ci) => {
    const items = state.checklist.filter((c) => c.cat === ci && (!q || c.text.toLowerCase().includes(q)));
    return `
    <section class="check-group">
      <h3>${esc(cat)}</h3>
      <ul class="check-list card">
        ${items.map((c) => `
        <li class="ci${c.done ? ' done' : ''}">
          <button class="check" data-action="check-item" data-id="${c.id}" aria-pressed="${c.done}" aria-label="${c.done ? 'ยังไม่ได้เตรียม' : 'เตรียมแล้ว'} ${esc(c.text)}"><span>${icon.check}</span></button>
          <input class="ci-text" value="${esc(c.text)}" data-item="${c.id}" aria-label="แก้ไขรายการ" enterkeyhint="done">
          <button class="ci-del" data-action="del-item" data-id="${c.id}" aria-label="ลบ ${esc(c.text)}">${icon.trash}</button>
        </li>`).join('')}
        ${q ? '' : `
        <li class="ci ci-add">
          <span class="plus" aria-hidden="true">${icon.plus}</span>
          <input class="ci-text" data-add-cat="${ci}" placeholder="เพิ่มรายการ" aria-label="เพิ่มรายการใน${esc(cat)}" enterkeyhint="done">
        </li>`}
      </ul>
    </section>`;
  }).join('');
}

const fileTiles = (s) => (s.files || []).map((f, i) => `
  <div class="tile-wrap">
    <button class="file-tile" data-action="view-file" data-id="${s.id}" data-index="${i}" aria-label="เปิด ${esc(f.name)} แบบเต็มจอ">
      ${f.type.startsWith('image/') ? imgTag(f, f.name) : `${icon.doc}<span class="fname">${esc(f.name)}</span>`}
    </button>
    <button type="button" class="tile-del no-print" data-action="remove-file" data-id="${s.id}" data-file="${f.id}" aria-label="ลบ ${esc(f.name)}">${icon.close}</button>
  </div>`).join('');

function renderDetail() {
  const s = stopById(state.openId);
  if (!s) { $('detail').close(); return; }
  const days = state.trip.days;
  const dayLabel = s.day === -1 ? 'สำรอง (Wishlist)' : `${days[s.day]?.label || ''}, ${days[s.day]?.date || ''}`;
  const rate = state.trip.rate;
  const rows = [
    ['วัน', dayLabel],
    ['หมวดหมู่', CAT_META[inferCategory(s)].label],
    ['เวลา', s.time],
    ['เปิด–ปิด', s.hours],
    ['การเดินทาง', s.travel],
    ['คนจ่าย', s.paidBy]
  ].filter(([, v]) => v && v !== '—');
  const cover = coverOf(s);
  $('detail').innerHTML = `
    <div class="detail-media">
      ${cover ? `<button class="media-open" data-action="view-cover" data-id="${s.id}" aria-label="ดูรูป ${esc(s.title)} แบบเต็มจอ">${imgTag(cover, s.title)}</button>` + `<span class="credit">${creditOf(cover)}</span>` : `<span class="glyph${[...(s.zh || s.title)].length > 6 ? ' long' : ''}" lang="zh">${esc(s.zh || s.title)}</span>`}
      <button class="detail-close" data-action="close" aria-label="ปิด">${icon.close}</button>
    </div>
    <div class="sheet-body detail-body">
      <div class="detail-head"><h2 id="detailTitle">${esc(s.title)}</h2>${s.en && s.en !== s.title ? `<div class="sub" lang="en">${esc(s.en)}</div>` : ''}${s.zh ? `<div class="zh" lang="zh">${esc(s.zh)}</div>` : ''}</div>
      <div class="detail-actions">
        <a class="pill filled" href="${esc(amapUrl(s, state.trip.city))}" target="_blank" rel="noopener">${icon.nav}นำทาง Amap</a>
        <button class="pill tinted" data-action="driver" data-id="${s.id}">${icon.car}ให้คนขับดู</button>
        <button class="pill tinted" data-action="toggle" data-id="${s.id}" aria-pressed="${s.done}">${icon.check}${s.done ? 'เช็คอินแล้ว' : 'เช็คอิน'}</button>
        <button class="pill tinted" data-action="edit" data-id="${s.id}">${icon.edit}แก้ไข</button>
      </div>
      <details class="more-actions">
        <summary>แผนที่อื่นและคัดลอกชื่อ</summary>
        <div class="detail-actions">
          <a class="pill tinted" href="${esc(gmapsUrl(s, state.trip.city))}" target="_blank" rel="noopener">${icon.pin}Google Maps</a>
          <a class="pill tinted" href="${esc(appleMapsUrl(s, state.trip.cityEn || state.trip.city, cityLatLng(state.trip.cityEn, state.trip.city)))}" target="_blank" rel="noopener">${icon.map}Apple Maps</a>
          ${s.zh ? `<button class="pill tinted" data-action="copy-zh" data-id="${s.id}">${icon.copy}คัดลอกชื่อจีน</button>` : ''}
        </div>
      </details>
      <div class="card detail-budget">
        <label class="budget-field">
          <div class="budget-label">
            <span>งบตั้งไว้</span>
            <small id="detailCostThb">≈ ${thb(toThb(s.cost, rate))}</small>
          </div>
          <div class="budget-input-wrap">
            <span>¥</span>
            <input type="number" min="0" inputmode="decimal" data-stop-cost="${s.id}" value="${Number(s.cost) || 0}">
          </div>
        </label>
        <label class="budget-field">
          <div class="budget-label">
            <span>จ่ายจริง</span>
            <small id="detailActualThb">≈ ${thb(toThb(s.actual, rate))}</small>
          </div>
          <div class="budget-input-wrap">
            <span>¥</span>
            <input type="number" min="0" inputmode="decimal" data-stop-actual="${s.id}" value="${Number(s.actual) || 0}">
          </div>
        </label>
      </div>
      <dl class="info card">${rows.map(([k, v]) => `<div class="info-row"><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${s.note ? `<div class="note card">${esc(s.note)}</div>` : ''}
      ${travelSection(s)}
      <section class="files">
        <div class="files-head"><h3>รูปและเอกสารการจอง</h3></div>
        <div class="file-grid">
          ${fileTiles(s)}
          <button class="file-tile adding" data-action="pick-files" data-id="${s.id}">${icon.plus}เพิ่มรูปหรือ PDF</button>
        </div>
      </section>
    </div>`;
  hydrate($('detail'));
}

function renderWallet() {
  const t = state.trip;
  const allFiles = [
    ...state.tripFiles.map((f, i) => ({ s: { id: '__trip__', title: 'เอกสารทั่วไปของทริป' }, f, i })),
    ...state.stops.flatMap((s) => (s.files || []).map((f, i) => ({ s, f, i })))
  ];
  const photoCount = state.stops.filter((s) => safeImageUrl(s.photo)).length;
  $('walletBody').innerHTML = `
    <section class="wallet-section">
      <h3>ที่พัก &amp; เที่ยวบิน (สำหรับ ตม. และแท็กซี่)</h3>
      <div class="card wallet-box">
        <div class="wallet-kv"><div><small>โรงแรม</small><b>${esc(t.hotelTitle || 'ยังไม่ได้ระบุ')}</b></div></div>
        <div class="wallet-kv"><div><small>ที่อยู่ภาษาจีน</small><b class="zh" lang="zh">${esc(t.hotelAddr || t.hotelZh || '—')}</b></div></div>
        <div class="wallet-kv"><div><small>เที่ยวบิน / Booking Ref (PNR)</small><b>${esc(t.flight || '—')}${t.pnr ? ` • ${esc(t.pnr)}` : ''}</b></div></div>
        <div class="wallet-btns">
          <button type="button" class="pill filled compact" data-action="driver-custom" data-zh="${esc(t.hotelAddr || t.hotelZh)}" data-th="${esc(t.hotelTitle)}" data-ask="请带我去酒店">${icon.car}ให้คนขับดูโรงแรม</button>
          <button type="button" class="pill tinted compact" data-action="copy-raw" data-text="${esc(t.hotelAddr || t.hotelZh)}">${icon.copy}คัดลอกที่อยู่</button>
        </div>
      </div>
    </section>

    <section class="wallet-section">
      <h3>ประโยคภาษาจีนด่วน (แตะเพื่อขยายเต็มจอ)</h3>
      <div class="phrase-grid">
        ${PHRASES.map((p) => `
          <button type="button" class="phrase-card" data-action="driver-custom" data-zh="${esc(p.zh)}" data-th="${esc(p.th)}" data-ask="${esc(p.ask)}">
            <span class="phrase-zh" lang="zh">${esc(p.zh)}</span>
            <span class="phrase-th">${esc(p.th)}</span>
          </button>`).join('')}
      </div>
    </section>

    <section class="wallet-section">
      <h3>ตั๋วและเอกสารที่แนบไว้ (${allFiles.length})</h3>
      ${allFiles.length ? `
        <div class="file-grid">
          ${allFiles.map(({ s, f, i }) => `
            <button type="button" class="file-tile" data-action="view-file" data-id="${s.id}" data-index="${i}">
              ${f.type.startsWith('image/') ? imgTag(f, f.name) : `${icon.doc}<span class="fname">${esc(f.name)}</span>`}
            </button>`).join('')}
        </div>` : '<p class="hint" style="margin:0 4px">ยังไม่มีเอกสาร แนบได้ในหน้ารายละเอียดของสถานที่</p>'}
    </section>

    <section class="wallet-section">
      <h3>เบอร์ฉุกเฉินในจีน</h3>
      <div class="emergency-grid">
        <a class="em-btn" href="tel:110"><b>110</b><span>ตำรวจจีน</span></a>
        <a class="em-btn" href="tel:120"><b>120</b><span>รถพยาบาลฉุกเฉิน</span></a>
        <a class="em-btn" href="tel:119"><b>119</b><span>ดับเพลิง</span></a>
        <a class="em-btn" href="tel:+862152609899"><b>+86 21 5260 9899</b><span>สถานกงสุลไทย เซี่ยงไฮ้</span></a>
      </div>
    </section>

    <section class="wallet-section">
      <h3>เตรียมข้อมูลออฟไลน์ก่อนบิน</h3>
      <div class="card wallet-box">
        <p class="hint" style="margin:0 0 10px">รูปจากลิงก์เว็บ (${photoCount} รูป) อาจโหลดไม่ได้ในจีน กดปุ่มด้านล่างขณะมีเน็ตเพื่อเก็บไว้ในเครื่องล่วงหน้า</p>
        <button type="button" class="pill tinted compact" data-action="precache-photos">โหลดรูปทั้งหมดเก็บออฟไลน์</button>
      </div>
    </section>`;
  hydrate($('wallet'));
}

function renderReport() {
  const t = state.trip;
  const allFiles = [
    ...state.tripFiles.map((f, i) => ({ s: { id: '__trip__', title: 'เอกสารทั่วไปของทริป', en: 'Trip document' }, f, i })),
    ...state.stops.flatMap((s) => (s.files || []).map((f, i) => ({ s, f, i })))
  ];
  $('report').innerHTML = `
    <header class="report-head">
      <h2>${esc(t.title)}</h2>
      <p lang="en">${esc(t.cityEn || 'Shanghai')} Travel Itinerary</p>
      <p lang="zh">${esc(t.city)}旅行行程</p>
      <dl class="report-meta">
        <div><dt>วันที่ / Dates / 日期</dt><dd>${esc(t.datesText)} / ${esc(t.datesEn)} / ${esc(t.datesZh)}</dd></div>
        <div><dt>เที่ยวบิน / Flight / 航班</dt><dd>${esc(t.flight)}${t.pnr ? ` (${esc(t.pnr)})` : ''}</dd></div>
        <div><dt>ที่พัก / Hotel / 酒店</dt><dd>${esc(t.hotelTitle)} — ${esc(t.hotelAddr || t.hotelZh)}</dd></div>
      </dl>
    </header>
    ${t.days.map((d, di) => {
      const stops = state.stops.filter((s) => s.day === di);
      return `
      <section class="report-day">
        <div class="report-day-head">
          <h3>${esc(d.label)}, ${esc(d.date)}<span lang="en">${esc(d.en || '')}</span><span lang="zh">${esc(d.zh || '')}</span></h3>
          <button class="text-btn no-print" data-action="goto-day" data-day="${di}">เปิดกำหนดการวันนี้</button>
        </div>
        ${stops.length ? `<ol class="report-stops">${stops.map((s) => `
          <li class="report-stop">
            <span class="report-time">${esc(s.time || '—')}</span>
            <div class="report-body">
              <button class="report-name" data-action="goto-stop" data-id="${s.id}">${esc(s.title)}</button>
              ${s.en ? `<div class="report-en" lang="en">${esc(s.en)}</div>` : ''}
              ${s.zh ? `<div class="report-zh" lang="zh">${esc(s.zh)}</div>` : ''}
              <div class="report-meta-line">${[s.hours && `เปิด / Open / 营业 ${esc(s.hours)}`, s.travel && s.travel !== '—' && esc(s.travel)].filter(Boolean).join('<br>')}</div>
              <a class="report-map" href="${esc(gmapsUrl(s, state.trip.city))}" target="_blank" rel="noopener">Google Maps</a>
              ${(s.files || []).length ? `<div class="report-files">${s.files.map((f, i) => `<button class="chip" data-action="view-file" data-id="${s.id}" data-index="${i}">${icon.clip}${esc(f.name)}</button>`).join('')}</div>` : ''}
            </div>
          </li>`).join('')}</ol>` : '<p class="report-empty">ยังไม่มีแผน / No plans yet / 暂无安排</p>'}
      </section>`;
    }).join('')}
    <section class="report-day report-proof">
      <h3>หลักฐานการจอง<span lang="en">Booking documents</span><span lang="zh">预订凭证</span></h3>
      <div class="proof-grid">${allFiles.map(({ s, f, i }) => `
        <div class="tile-wrap">
          <button class="proof" data-action="view-file" data-id="${s.id}" data-index="${i}">
            <span class="proof-media">${f.type.startsWith('image/') ? imgTag(f, f.name) : icon.doc}</span>
            <span class="proof-name">${esc(f.name)}</span>
            <span class="proof-stop">${esc(s.title)}${s.en ? ` / ${esc(s.en)}` : ''}</span>
          </button>
          <button type="button" class="tile-del no-print" data-action="remove-file" data-id="${s.id}" data-file="${f.id}" aria-label="ลบ ${esc(f.name)}">${icon.close}</button>
        </div>`).join('')}
        <button type="button" class="proof proof-add no-print" data-action="open-upload">
          <span class="proof-media">${icon.plus}<span>เพิ่มรูป / PDF</span></span>
          <span class="proof-name">อัปโหลดเอกสาร</span>
          <span class="proof-stop">ตั๋วเครื่องบิน ใบจองโรงแรม</span>
        </button>
      </div>
      ${allFiles.length ? '<p class="report-note">ไฟล์ PDF แสดงเป็นชื่อไฟล์ในรายงาน ให้กดเปิดเพื่อดูฉบับเต็ม / PDF files are listed by name; open them for the full document.</p>' : ''}
    </section>`;
}

// ---------- editor ----------
const form = $('editorForm');

function populateEditorSelects() {
  $('daySelect').innerHTML =
    state.trip.days.map((d, i) => `<option value="${i}">${esc(d.label)}, ${esc(d.date)}</option>`).join('') +
    '<option value="-1">สำรอง / Wishlist (ยังไม่ลงวัน)</option>';
  $('paidBySelect').innerHTML =
    '<option value="">ยังไม่ระบุ / ยังไม่จ่าย</option>' +
    state.trip.members.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
}

function openEditor(stop) {
  populateEditorSelects();
  const isNew = !stop;
  state.editing = stop ? { ...stop } : P(state.day, '', '', '', '', '', '', '');
  $('editorTitle').textContent = isNew ? 'เพิ่มสถานที่' : 'แก้ไขสถานที่';
  $('deleteBtn').hidden = isNew;
  $('formError').textContent = '';
  form.elements.title.removeAttribute('aria-invalid');
  form.elements.photo.removeAttribute('aria-invalid');
  for (const el of form.elements) if (el.name) el.value = state.editing[el.name] ?? '';
  form.elements.gmaps.value = state.editing.gmaps || '';
  form.elements.ll.value = Number.isFinite(state.editing.lat) ? `${state.editing.lat}, ${state.editing.lng}` : '';
  if (!stop) form.elements.cat.value = 'spot';
  updatePreview();
  $('detail').open && $('detail').close();
  $('editor').showModal();
}
function updatePreview() {
  const raw = form.elements.photo.value.trim();
  const u = safeImageUrl(raw), c = state.editing?.cover;
  $('clearCover').hidden = !(c?.id || c?.url || u);
  $('preview').innerHTML = (c?.id || c?.url) ? imgTag(c, 'รูปปก')
    : u ? imgTag(u, 'รูปตัวอย่าง')
    : `<span>${raw ? 'ลิงก์นี้ไม่ใช่ลิงก์รูปภาพ' : 'ยังไม่มีรูป กด “เลือกรูปจากเครื่อง” หรือวางลิงก์รูปด้านล่าง'}</span>`;
  hydrate($('preview'));
}
form.elements.title.addEventListener('input', () => {
  if (form.elements.title.value.trim()) {
    form.elements.title.removeAttribute('aria-invalid');
    if ($('formError').textContent.includes('ชื่อสถานที่')) $('formError').textContent = '';
  }
});
form.elements.photo.addEventListener('input', () => {
  updatePreview();
  const raw = form.elements.photo.value.trim();
  if (!raw || safeImageUrl(raw)) {
    form.elements.photo.removeAttribute('aria-invalid');
    if ($('formError').textContent.includes('ลิงก์รูป')) $('formError').textContent = '';
  }
});

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(form));
  const title = f.title.trim();
  if (!title) { $('formError').textContent = 'ใส่ชื่อสถานที่ก่อนบันทึก'; form.elements.title.setAttribute('aria-invalid', 'true'); form.elements.title.focus(); return; }
  if (f.gmaps.trim() && !safeImageUrl(f.gmaps)) { $('formError').textContent = 'ลิงก์ Google Maps ต้องขึ้นต้นด้วย https://'; (form.elements.gmaps.closest('details').open = true, form.elements.gmaps.focus()); return; }
  if (f.photo.trim() && !safeImageUrl(f.photo)) { $('formError').textContent = 'ลิงก์รูปต้องขึ้นต้นด้วย https://'; form.elements.photo.setAttribute('aria-invalid', 'true'); (form.elements.photo.closest('details').open = true, form.elements.photo.focus()); return; }
  const cost = Number(String(f.cost).replace(/[^\d.]/g, '')) || 0;
  const actual = Number(String(f.actual).replace(/[^\d.]/g, '')) || 0;
  const day = Number(f.day);
  if (f.ll.trim() && !parseLatLng(f.ll)) { $('formError').textContent = 'พิกัดต้องเป็นตัวเลขแบบ 31.2353, 121.4876'; (form.elements.ll.closest('details').open = true, form.elements.ll.focus()); return; }
  const ll = parseLatLng(f.ll) || parseLatLng(f.gmaps);
  delete f.ll;
  const stop = { ...state.editing, ...f, title, day, cost, actual, photo: safeImageUrl(f.photo), gmaps: safeImageUrl(f.gmaps),
    ...(ll ? { lat: ll.lat, lng: ll.lng, llApprox: false } : { lat: undefined, lng: undefined }) };
  if (!ll) findCoords(stop);
  const old = stopById(stop.id);
  const stops = old && old.day === stop.day && old.time === stop.time
    ? state.stops.map((s) => (s.id === stop.id ? stop : s))
    : placeByTime(state.stops, stop);
  if (day >= 0) state.day = day;
  commit({ stops });
  $('editor').close();
  toast(old ? 'บันทึกแล้ว' : 'เพิ่มแล้ว');
});

// ---------- Trip Settings & Backup ----------
let draftDays = [];
function renderSettingsDays() {
  const box = $('settingsDays');
  if (!box) return;
  box.innerHTML = draftDays.map((d, i) => `
    <div class="day-edit-row" data-day-idx="${i}">
      <input type="text" value="${esc(d.label)}" data-day-field="label" aria-label="ชื่อวันที่ ${i + 1}" placeholder="วันที่ ${i + 1}">
      <input type="text" value="${esc(d.date)}" data-day-field="date" aria-label="วันที่ของวันที่ ${i + 1}" placeholder="20 ม.ค.">
      <button type="button" class="ci-del" data-action="remove-setting-day" data-idx="${i}" aria-label="ลบ${esc(d.label)}" ${draftDays.length <= 1 ? 'disabled' : ''}>${icon.trash}</button>
    </div>`).join('');
}

function openSettings() {
  const t = state.trip;
  draftDays = t.days.map((d) => ({ ...d }));
  $('settingsBody').innerHTML = `
    <fieldset class="group">
      <label class="field"><span>ชื่อทริป</span><input name="title" value="${esc(t.title)}" required></label>
      <label class="field"><span>เมือง (ภาษาจีน)</span><input name="city" value="${esc(t.city)}" lang="zh"></label>
      <label class="field"><span>เมือง (อังกฤษ)</span><input name="cityEn" value="${esc(t.cityEn)}" lang="en"></label>
      <label class="field"><span>ช่วงวันที่</span><input name="datesText" value="${esc(t.datesText)}"></label>
      <label class="field"><span>เที่ยวบิน</span><input name="flight" value="${esc(t.flight)}"></label>
      <label class="field"><span>Booking / PNR</span><input name="pnr" value="${esc(t.pnr)}" placeholder="เช่น ABC123"></label>
    </fieldset>
    <fieldset class="group">
      <label class="field"><span>โรงแรม</span><input name="hotelTitle" value="${esc(t.hotelTitle)}"></label>
      <label class="field"><span>ชื่อ/ที่อยู่โรงแรม (จีน)</span><input name="hotelAddr" value="${esc(t.hotelAddr)}" lang="zh"></label>
    </fieldset>
    <fieldset class="group">
      <label class="field"><span>เรตเงิน (1 ¥ = ? ฿)</span><input name="rate" type="number" step="0.05" value="${t.rate}"></label>
      <label class="field stack"><span>สมาชิกทริป (คั่นด้วยลูกน้ำ ,)</span><input name="members" value="${esc(t.members.join(', '))}"></label>
    </fieldset>
    <div class="section-head" style="margin-top:16px">
      <h3 style="margin:0 0 0 4px;font-size:16px">จัดการจำนวนวัน (${draftDays.length} วัน)</h3>
      <button type="button" class="pill tinted compact" data-action="add-setting-day">+ เพิ่มวัน</button>
    </div>
    <div class="group" id="settingsDays"></div>
    <div class="section-head" style="margin-top:18px">
      <h3 style="margin:0 0 0 4px;font-size:16px">สำรองและกู้คืนข้อมูล (JSON)</h3>
    </div>
    <div class="backup-actions">
      <button type="button" class="pill tinted" data-action="export-json">ส่งออก JSON</button>
      <button type="button" class="pill tinted" data-action="import-json">นำเข้า JSON</button>
    </div>
    <button type="button" class="pill tinted" style="width:100%;margin-top:12px" data-action="replay-tips">ให้น้องตั๊กแนะนำการใช้งานอีกครั้ง</button>
    <button type="button" class="danger-btn" data-action="reset-trip">ล้างข้อมูลกลับค่าเริ่มต้น</button>`;
  renderSettingsDays();
  $('settings').showModal();
}

$('settingsForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData($('settingsForm')));
  const members = String(f.members || '').split(',').map((s) => s.trim()).filter(Boolean);
  const days = draftDays.map((d, i) => ({
    ...d,
    label: d.label.trim() || `วันที่ ${i + 1}`,
    date: d.date.trim() || ''
  }));
  // Any stop whose day index no longer exists moves safely to Wishlist (-1).
  const stops = state.stops.map((s) => (s.day >= days.length ? { ...s, day: -1 } : s));
  if (state.day >= days.length) state.day = 0;
  commit({
    stops,
    trip: {
      ...state.trip,
      title: f.title.trim() || state.trip.title,
      city: f.city.trim() || '上海',
      cityEn: f.cityEn.trim() || 'Shanghai',
      datesText: f.datesText.trim(),
      flight: f.flight.trim(),
      pnr: f.pnr.trim(),
      hotelTitle: f.hotelTitle.trim(),
      hotelAddr: f.hotelAddr.trim(),
      rate: Number(f.rate) > 0 ? Number(f.rate) : 4.8,
      members: members.length ? members : ['ฉัน'],
      days
    }
  });
  $('settings').close();
  toast('บันทึกการตั้งค่าแล้ว');
});

$('settingsBody').addEventListener('input', (e) => {
  const row = e.target.closest('.day-edit-row');
  if (!row) return;
  const idx = Number(row.dataset.dayIdx);
  const field = e.target.dataset.dayField;
  if (draftDays[idx] && field) draftDays[idx][field] = e.target.value;
});

$('importPicker').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.stops)) throw new Error('รูปแบบไฟล์ไม่ถูกต้อง');
    commit({
      trip: normalizeTrip(data.trip),
      stops: data.stops.map((s) => ({ files: [], actual: 0, paidBy: '', ...s, cat: inferCategory(s) })),
      checklist: Array.isArray(data.checklist) ? data.checklist : state.checklist,
      expenses: Array.isArray(data.expenses) ? data.expenses : [],
      settlements: Array.isArray(data.settlements) ? data.settlements : [],
      tripFiles: Array.isArray(data.tripFiles) ? data.tripFiles : []
    });
    $('settings').open && $('settings').close();
    toast('นำเข้าข้อมูลทริปสำเร็จ');
  } catch (err) {
    toast(err.message || 'นำเข้าไฟล์ไม่สำเร็จ');
  }
});

// ---------- Expense modal ----------
function openExpenseModal(exp) {
  const members = state.trip.members;
  state.editingExpense = exp ? { ...exp } : { id: crypto.randomUUID(), title: '', amount: '', paidBy: members[0] || '', splitBetween: [...members], note: '' };
  $('expenseTitle').textContent = exp ? 'แก้ไขค่าใช้จ่ายกลุ่ม' : 'เพิ่มค่าใช้จ่ายกลุ่ม';
  $('deleteExpBtn').hidden = !exp;
  $('expError').textContent = '';
  const ef = $('expenseForm');
  ef.elements.title.value = state.editingExpense.title;
  ef.elements.amount.value = state.editingExpense.amount;
  ef.elements.note.value = state.editingExpense.note || '';
  $('expPaidBy').innerHTML = members.map((m) => `<option value="${esc(m)}" ${m === state.editingExpense.paidBy ? 'selected' : ''}>${esc(m)}</option>`).join('');
  const checkedSet = new Set(state.editingExpense.splitBetween?.length ? state.editingExpense.splitBetween : members);
  $('expSplitMembers').innerHTML = members.map((m) => `
    <label class="split-check-row"><input type="checkbox" name="splitMember" value="${esc(m)}" ${checkedSet.has(m) ? 'checked' : ''}><span>${esc(m)}</span></label>`).join('');
  $('expenseModal').showModal();
}

$('expenseForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const ef = $('expenseForm');
  const title = ef.elements.title.value.trim();
  const amount = Number(String(ef.elements.amount.value).replace(/[^\d.]/g, '')) || 0;
  const paidBy = ef.elements.paidBy.value;
  const splitBetween = [...ef.querySelectorAll('input[name="splitMember"]:checked')].map((x) => x.value);
  if (!title) { $('expError').textContent = 'กรุณาใส่ชื่อรายการ'; return; }
  if (amount <= 0) { $('expError').textContent = 'กรุณาใส่จำนวนเงินมากกว่า 0'; return; }
  if (!splitBetween.length) { $('expError').textContent = 'เลือกสมาชิกที่หารอย่างน้อย 1 คน'; return; }
  const item = { id: state.editingExpense.id, title, amount, paidBy, splitBetween, note: ef.elements.note.value.trim(), createdAt: Date.now() };
  const exists = state.expenses.some((x) => x.id === item.id);
  commit({ expenses: exists ? state.expenses.map((x) => (x.id === item.id ? item : x)) : [item, ...state.expenses] });
  $('expenseModal').close();
  toast(exists ? 'บันทึกบิลแล้ว' : 'เพิ่มบิลแล้ว');
});

// ---------- Money view interactive inputs ----------
$('moneyView').addEventListener('input', (e) => {
  const rate = state.trip.rate;
  if (e.target.id === 'convCny') {
    const v = Math.max(0, Number(e.target.value) || 0);
    state.convCny = v;
    $('convThb').value = toThb(v, rate);
  } else if (e.target.id === 'convThb') {
    const v = Math.max(0, Number(e.target.value) || 0);
    const cny = rate > 0 ? Math.round((v / rate) * 100) / 100 : 0;
    state.convCny = cny;
    $('convCny').value = cny;
  }
});
$('moneyView').addEventListener('change', (e) => {
  if (e.target.id === 'rateInput') {
    const nextRate = Number(e.target.value);
    if (nextRate > 0) commit({ trip: { ...state.trip, rate: nextRate } });
  } else if (e.target.classList?.contains('member-name-input')) {
    const oldName = e.target.dataset.memberOld;
    const newName = e.target.value.trim();
    if (!newName || newName === oldName) { e.target.value = oldName; return; }
    if (state.trip.members.includes(newName)) {
      e.target.value = oldName;
      toast(`มีชื่อ “${newName}” อยู่แล้ว`);
      return;
    }
    const updated = renameMemberRefs(
      { members: state.trip.members, stops: state.stops, expenses: state.expenses, settlements: state.settlements },
      oldName,
      newName
    );
    if (updated) {
      e.target.dataset.memberOld = newName;
      const delBtn = e.target.parentElement?.querySelector('[data-action="del-member"]');
      if (delBtn) delBtn.dataset.name = newName;
      commit({
        trip: { ...state.trip, members: updated.members },
        stops: updated.stops,
        expenses: updated.expenses,
        settlements: updated.settlements
      }, { keepMembers: true });
      toast(`เปลี่ยนชื่อ “${oldName}” → “${newName}” แล้ว`);
    }
  }
});
$('moneyView').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.target.id === 'newMemberInput') {
    e.preventDefault();
    actions['add-member']();
  } else if (e.target.classList?.contains('member-name-input')) {
    e.preventDefault();
    e.target.blur();
  }
});

// ---------- Quick inline budget edits (inside Detail & Money views) ----------
document.addEventListener('input', (e) => {
  if (e.target.dataset?.stopCost && $('detailCostThb')) {
    $('detailCostThb').textContent = `≈ ${thb(toThb(Number(e.target.value) || 0, state.trip.rate))}`;
  } else if (e.target.dataset?.stopActual && $('detailActualThb')) {
    $('detailActualThb').textContent = `≈ ${thb(toThb(Number(e.target.value) || 0, state.trip.rate))}`;
  }
});
document.addEventListener('change', (e) => {
  const costId = e.target.dataset?.stopCost;
  const actualId = e.target.dataset?.stopActual;
  if (!costId && !actualId) return;
  const val = Math.max(0, Number(e.target.value) || 0);
  const id = costId || actualId;
  const field = costId ? 'cost' : 'actual';
  commit(
    { stops: state.stops.map((s) => (s.id === id ? { ...s, [field]: val } : s)) },
    { keepDetail: true, keepPlannedList: !e.target.closest('#detail') }
  );
  toast('อัปเดตงบประมาณแล้ว');
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.target.dataset?.stopCost || e.target.dataset?.stopActual)) {
    e.preventDefault();
    e.target.blur();
  }
});

// ---------- Search filters ----------
$('planSearch').addEventListener('input', (e) => { state.planSearch = e.target.value; renderPlan(); hydrate(); });
$('prepSearch').addEventListener('input', (e) => { state.prepSearch = e.target.value; renderPrep(); });

// ---------- cover photo picked from this device (saved as WebP, uploaded when sync is on) ----------
$('coverPicker').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file || !state.editing) return;
  try {
    const { meta, blob } = await prepare(file);
    if (!meta.type.startsWith('image/')) throw new Error('รูปปกต้องเป็นไฟล์รูปภาพ');
    await putBlob(meta.id, blob);
    if (sync.on) meta.url = await upload(cfg, state.tripId, meta, blob).catch(() => '');
    state.editing.cover = meta;
    form.elements.photo.value = '';
    $('formError').textContent = '';
    updatePreview();
  } catch (err) { $('formError').textContent = err.message; }
});

// ---------- coordinates for places added by hand (OpenStreetMap search, no key needed) ----------
async function findCoords(stop) {
  for (const q of [stop.zh, stop.en, stop.title].filter(Boolean)) {
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({
        q: `${q} ${state.trip.city || ''}`.trim(), format: 'json', limit: '1', 'accept-language': 'zh,en'
      }));
      const hit = (await r.json())[0];
      if (hit) {
        updateStop(stop.id, (s) => ({ ...s, lat: Number(hit.lat), lng: Number(hit.lon), llApprox: true }));
        toast(`พบพิกัดของ “${stop.title}” แล้ว ตรวจสอบได้ในหน้าแก้ไข`);
        return;
      }
    } catch { return; } // offline: the stop just stays without travel estimates
  }
  toast(`หาพิกัดของ “${stop.title}” ไม่เจอ ใส่พิกัดเองในหน้าแก้ไขได้`);
}

// ---------- attachments ----------
let pickFor = null;
$('filePicker').addEventListener('change', async (e) => {
  const picked = [...e.target.files];
  e.target.value = '';
  const id = pickFor;
  if (!picked.length || !id) return;
  toast(`กำลังเตรียม ${picked.length} ไฟล์…`);
  for (const file of picked) {
    try {
      const { meta, blob } = await prepare(file);
      await putBlob(meta.id, blob);
      addFileTo(id, meta);
      if (sync.on) {
        upload(cfg, state.tripId, meta, blob)
          .then((url) => patchFileUrl(id, meta.id, url))
          .catch(() => toast(`อัปโหลด “${meta.name}” ไม่สำเร็จ ไฟล์ยังอยู่ในเครื่องนี้`));
      }
    } catch (err) { toast(err.message || `เพิ่ม “${file.name}” ไม่สำเร็จ`); }
  }
  toast('เพิ่มไฟล์แล้ว');
});

// Files added offline (or whose upload failed) live only on this device until uploaded:
// after every successful sync, upload any we still hold so the whole group can open them.
let uploading = false;
async function retryUploads() {
  if (!sync.on || uploading) return;
  uploading = true;
  try {
    const files = [...state.tripFiles.map((f) => ['__trip__', f]), ...state.stops.flatMap((s) => (s.files || []).map((f) => [s.id, f]))];
    for (const [id, f] of files) {
      if (f.url) continue;
      const blob = await getBlob(f.id);
      if (blob) patchFileUrl(id, f.id, await upload(cfg, state.tripId, f, blob));
    }
    for (const s of state.stops) {
      if (!s.cover?.id || s.cover.url) continue;
      const blob = await getBlob(s.cover.id);
      if (blob) { const url = await upload(cfg, state.tripId, s.cover, blob); updateStop(s.id, (x) => ({ ...x, cover: { ...x.cover, url } })); }
    }
  } catch { /* still offline; next sync tries again */ } finally { uploading = false; }
}

// Removes an uploaded file for everyone; the copy on this device is kept until the undo window closes.
function removeFile(stopId, f) {
  if (!confirm(`ลบไฟล์ “${f.name}” ? เพื่อนในกลุ่มจะไม่เห็นไฟล์นี้แล้ว`)) return false;
  const pos = filesOf(stopId).findIndex((x) => x.id === f.id);
  removeFileFrom(stopId, f.id);
  toast(`ลบ “${f.name}” แล้ว`, () => {
    if (stopId === '__trip__') commit({ tripFiles: state.tripFiles.toSpliced(pos, 0, f) });
    else updateStop(stopId, (s) => ({ ...s, files: (s.files || []).toSpliced(pos, 0, f) }));
  }, () => delBlob(f.id));
  return true;
}

async function renderViewer() {
  const { stopId, index } = state.viewer;
  const files = filesOf(stopId);
  const f = files[index];
  if (!f) { $('viewer').close(); return; }
  const isCover = stopId.startsWith('cover:');
  $('viewerName').textContent = isCover ? f.name : `${f.name} (${index + 1}/${files.length})`;
  $('viewer').querySelector('[data-action="delete-file"]').hidden = isCover;
  $('prevFile').disabled = index === 0;
  $('nextFile').disabled = index === files.length - 1;
  const src = await srcFor(f);
  const open = $('viewerOpen');
  open.hidden = !src; if (src) { open.href = src; open.download = f.name; }
  $('viewerStage').innerHTML = !src
    ? '<p class="viewer-msg">ไฟล์นี้ยังอยู่ในเครื่องของคนที่แนบไว้ ให้เขาเปิดแอปตอนมีเน็ตเพื่ออัปโหลดก่อน</p>'
    : f.type.startsWith('image/') ? `<img src="${esc(src)}" alt="${esc(f.name)}">`
    : `<iframe src="${esc(src)}" title="${esc(f.name)}"></iframe>`;
}

// ---------- reorder animation: lift, then rows glide to their new places (FLIP) ----------
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function rowRects() {
  const m = new Map();
  document.querySelectorAll('#timeline .row[data-id]').forEach((r) => m.set(r.dataset.id, r.getBoundingClientRect().top));
  return m;
}
function glide(before) {
  if (calm() || !before.size) return;
  document.querySelectorAll('#timeline .row[data-id]').forEach((r) => {
    const was = before.get(r.dataset.id);
    const dy = was === undefined ? 0 : was - r.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) r.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });
}

// ---------- drag to reorder (pointer) + arrow keys ----------
// The lifted row follows the finger; the others slide aside with CSS transitions (no re-render while
// dragging, so nothing flickers). On drop the plan is saved once and glide() lands the row in its slot.
let drag = null;
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest('.grip');
  if (!g || drag) return;
  e.preventDefault();
  const row = g.closest('.row'), rows = [...document.querySelectorAll('#timeline .row[data-id]')];
  drag = { row, rows, from: rows.indexOf(row), to: rows.indexOf(row), y0: e.clientY, s0: scrollY,
    tops: rows.map((r) => r.offsetTop), hs: rows.map((r) => r.offsetHeight) };
  g.setPointerCapture?.(e.pointerId);
  document.body.classList.add('is-dragging');
  row.classList.add('dragging');
  navigator.vibrate?.(8);
});
function dragTo(clientY) {
  const d = drag, dy = clientY - d.y0 + scrollY - d.s0, h = d.hs[d.from];
  d.row.style.transform = `translateY(${dy}px) scale(1.03)`;
  const mid = d.tops[d.from] + h / 2 + dy;
  let to = d.from;
  for (let i = d.from + 1; i < d.rows.length; i++) if (mid > d.tops[i] + d.hs[i] / 2) to = i;
  for (let i = d.from - 1; i >= 0; i--) if (mid < d.tops[i] + d.hs[i] / 2) to = i;
  if (to === d.to) return;
  d.to = to;
  d.rows.forEach((r, i) => {
    if (i === d.from) return;
    const shift = d.from < i && i <= to ? -h : to <= i && i < d.from ? h : 0;
    r.style.transform = shift ? `translateY(${shift}px)` : '';
  });
  navigator.vibrate?.(4);
}
addEventListener('pointermove', (e) => {
  if (!drag) return;
  drag.lastY = e.clientY;
  dragTo(e.clientY);
  // near the top/bottom edge: keep scrolling while the finger rests there
  const edge = e.clientY < 110 ? -1 : e.clientY > innerHeight - 140 ? 1 : 0;
  cancelAnimationFrame(drag.raf);
  if (edge) { const tick = () => { if (!drag) return; scrollBy(0, edge * 10); dragTo(drag.lastY); drag.raf = requestAnimationFrame(tick); }; drag.raf = requestAnimationFrame(tick); }
});
const endDrag = () => {
  if (!drag) return;
  const { row, rows, from, to, raf } = drag;
  drag = null;
  cancelAnimationFrame(raf);
  document.body.classList.remove('is-dragging');
  row.classList.remove('dragging');
  if (to === from) { rows.forEach((r) => (r.style.transform = '')); return; } // CSS transition eases it back
  // the transforms stay on until the re-render, so glide() starts each row from where it is on screen
  commit({ stops: moveInDay(state.stops, state.day, row.dataset.id, Number(rows[to].dataset.idx)) });
};
addEventListener('pointerup', endDrag);
addEventListener('pointercancel', endDrag);
document.addEventListener('keydown', (e) => {
  const g = e.target.closest?.('.grip');
  if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
  e.preventDefault();
  const ids = state.stops.filter((s) => s.day === state.day).map((s) => s.id);
  commit({ stops: moveInDay(state.stops, state.day, g.dataset.id, ids.indexOf(g.dataset.id) + (e.key === 'ArrowUp' ? -1 : 1)) });
  document.querySelector(`.grip[data-id="${g.dataset.id}"]`)?.focus();
});

// ---------- checklist editing ----------
document.addEventListener('change', (e) => {
  const id = e.target.dataset?.item;
  if (!id) return;
  const text = e.target.value.trim();
  commit({ checklist: text ? state.checklist.map((c) => (c.id === id ? { ...c, text } : c)) : state.checklist.filter((c) => c.id !== id) });
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.classList?.contains('ci-text')) return;
  e.preventDefault();
  const cat = e.target.dataset.addCat;
  if (cat === undefined) { e.target.blur(); return; }
  const text = e.target.value.trim();
  if (!text) return;
  e.target.value = '';
  commit({ checklist: state.checklist.concat(C(Number(cat), text)) });
  document.querySelector(`[data-add-cat="${cat}"]`)?.focus();
});
document.addEventListener('focusout', (e) => {
  const cat = e.target.dataset?.addCat;
  if (cat === undefined) return;
  const text = e.target.value.trim();
  if (!text) return;
  e.target.value = '';
  commit({ checklist: state.checklist.concat(C(Number(cat), text)) });
});

// ---------- toast with Undo ----------
let pendingCleanup = null;
function toast(msg, onUndo = null, onExpire = null) {
  if (pendingCleanup) { pendingCleanup(); pendingCleanup = null; }
  const t = $('toast');
  const u = $('toastUndo');
  $('toastMsg').textContent = msg;
  u.hidden = !onUndo; u.textContent = 'เลิกทำ';
  u.onclick = onUndo ? () => {
    clearTimeout(toast.t);
    pendingCleanup = null;
    t.classList.remove('show');
    onUndo();
  } : null;
  pendingCleanup = onExpire;
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => {
    t.classList.remove('show');
    if (pendingCleanup) { pendingCleanup(); pendingCleanup = null; }
  }, onUndo ? 5000 : 2400);
}
// ---------- itinerary PDF (made on the device; window.print() does nothing in iPhone home-screen apps) ----------
const loadImg = (src) => new Promise((ok) => {
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src;
});
let pdfBusy = false;
async function savePdf() {
  if (pdfBusy) return;
  pdfBusy = true;
  toast('กำลังสร้าง PDF…');
  try {
    const t = state.trip, B = [];
    B.push({ text: t.title, size: 48, bold: true, gap: 6 }, { text: `${t.cityEn || 'Shanghai'} Travel Itinerary · ${t.city}旅行行程`, size: 28, color: '#555', gap: 20 });
    B.push({ text: `วันที่ / Dates / 日期: ${t.datesText} / ${t.datesEn} / ${t.datesZh}` },
      { text: `เที่ยวบิน / Flight / 航班: ${t.flight}${t.pnr ? ` (${t.pnr})` : ''}` },
      { text: `ที่พัก / Hotel / 酒店: ${t.hotelTitle} — ${t.hotelAddr || t.hotelZh}`, gap: 10 });
    t.days.forEach((d, di) => {
      B.push({ rule: true }, { text: [`${d.label}, ${d.date}`, d.en, d.zh].filter(Boolean).join('  ·  '), size: 32, bold: true, color: '#9E0B22', gap: 14 });
      const stops = state.stops.filter((s) => s.day === di);
      if (!stops.length) B.push({ text: 'ยังไม่มีแผน / No plans yet / 暂无安排', color: '#888' });
      for (const s of stops) {
        B.push({ text: `${s.time || '—'}   ${s.title}`, size: 28, bold: true, gap: 2 });
        for (const x of [s.en, s.zh, s.hours && `เปิด / Open / 营业 ${s.hours}`]) if (x) B.push({ text: x, indent: 92, size: 24, color: '#444', gap: 0 });
        B.push({ text: '', size: 10, gap: 6 });
      }
    });
    const files = [...state.tripFiles.map((f) => ({ f, s: { title: 'เอกสารทั่วไปของทริป' } })), ...state.stops.flatMap((s) => (s.files || []).map((f) => ({ f, s })))];
    if (files.length) {
      B.push({ page: true }, { text: 'หลักฐานการจอง / Booking documents / 预订凭证', size: 34, bold: true, gap: 20 });
      for (const { f, s } of files) {
        const caption = `${f.name} — ${s.title}`;
        const im = f.type.startsWith('image/') ? await loadImg(await srcFor(f)) : null;
        B.push(im ? { image: im, caption } : { text: `📄 ${caption} (ไฟล์ PDF แยก / separate PDF file)`, gap: 16 });
      }
    }
    const name = `${t.title || 'trip'}-itinerary.pdf`.replace(/[\\/:*?"<>|]/g, '');
    const file = new File([await buildPdf(B)], name, { type: 'application/pdf' });
    const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove(); };
    const share = () => navigator.share({ files: [file], title: name });
    if (navigator.canShare?.({ files: [file] })) {
      // iPhone: the share sheet has "Save to Files"; it needs a fresh tap if building took too long
      try { await share(); toast('สร้าง PDF แล้ว'); }
      catch (e) { if (e.name === 'AbortError') toast('สร้าง PDF แล้ว'); else { toast('PDF พร้อมแล้ว', () => share().catch(() => {})); $('toastUndo').textContent = 'บันทึก'; } }
    } else { download(); toast('ดาวน์โหลด PDF แล้ว'); }
  } catch (e) {
    console.error(e); toast('สร้าง PDF ไม่สำเร็จ ลองใหม่อีกครั้ง');
  } finally { pdfBusy = false; }
}

function openStop(id) { state.openId = id; renderDetail(); if (!$('detail').open) $('detail').showModal(); showTips('detail'); }

const actions = {
  tab: (el) => {
    clearTimeout(toast.t); $('toast').classList.remove('show');
    if (pendingCleanup) { pendingCleanup(); pendingCleanup = null; } // undo window ends with the old screen
    state.tab = el.dataset.tab; persistLocal(); render(); scrollTo(0, 0); showTips(state.tab);
  },
  day: (el) => { state.day = Number(el.dataset.day); persistLocal(); render(); },
  'cat-filter': (el) => { state.catFilter = el.dataset.cat; renderPlan(); hydrate(); },
  'clear-filter': () => { state.planSearch = ''; state.catFilter = 'all'; $('planSearch').value = ''; renderPlan(); hydrate(); },
  toggle: (el) => updateStop(el.dataset.id, (s) => ({ ...s, done: !s.done })),
  open: (el) => openStop(el.dataset.id),
  edit: (el) => openEditor(stopById(el.dataset.id)),
  add: () => openEditor(null),
  'move-to-day': (el) => {
    const s = stopById(el.dataset.id);
    if (!s) return;
    commit({ stops: placeByTime(state.stops, { ...s, day: state.day }) });
    toast(`ย้าย “${s.title}” ลง${state.trip.days[state.day].label}แล้ว`);
  },
  driver: (el) => {
    const s = stopById(el.dataset.id);
    $('driverAsk').textContent = '请带我去';
    $('driverZh').textContent = s.zh || s.title;
    $('driverTh').textContent = s.title;
    $('driver').showModal();
  },
  'driver-custom': (el) => {
    $('driverAsk').textContent = el.dataset.ask || '请看这里';
    $('driverZh').textContent = el.dataset.zh || '';
    $('driverTh').textContent = el.dataset.th || '';
    $('driver').showModal();
  },
  'copy-driver': () => copyText($('driverZh').textContent, 'คัดลอกภาษาจีนแล้ว'),
  'copy-zh': (el) => { const s = stopById(el.dataset.id); if (s) copyText(s.zh || s.title, `คัดลอก “${s.zh || s.title}” แล้ว`); },
  'copy-raw': (el) => copyText(el.dataset.text, 'คัดลอกแล้ว'),
  'open-notes': () => { renderNotes(); $('notes').showModal(); },
  'read-all-notes': () => { notes = notes.map((n) => ({ ...n, read: true })); saveNotes(); renderNotes(); },
  'open-note': (el) => {
    const n = notes.find((x) => x.id === el.dataset.id);
    if (!n) return;
    notes = notes.map((x) => (x === n ? { ...x, read: true } : x)); saveNotes();
    $('notes').close();
    const s = n.stopId && stopById(n.stopId);
    state.tab = 'plan';
    if (n.kind === 'bulk') { persistLocal(); render(); scrollTo(0, 0); return; }
    state.day = (s ? s.day : n.day) >= 0 ? (s ? s.day : n.day) : state.day;
    persistLocal(); render(); scrollTo(0, 0);
    if (s) { openStop(s.id); return; }
    // deleted: show where it was and offer to put it back
    toast(`“${n.title}” ถูกลบไปแล้ว`, n.snapshot ? () => {
      if (!stopById(n.snapshot.id)) commit({ stops: [...state.stops, n.snapshot] });
      toast(`กู้คืน “${n.title}” แล้ว`);
    } : null);
    if (n.snapshot) $('toastUndo').textContent = 'กู้คืน';
  },
  'open-wallet': () => { renderWallet(); $('wallet').showModal(); },
  'open-settings': () => openSettings(),
  'add-setting-day': () => {
    const n = draftDays.length + 1;
    draftDays.push({ label: `วันที่ ${n}`, date: '', en: `Day ${n}`, zh: `第${n}天` });
    renderSettingsDays();
  },
  'remove-setting-day': (el) => {
    if (draftDays.length <= 1) return;
    draftDays.splice(Number(el.dataset.idx), 1);
    renderSettingsDays();
  },
  'export-json': () => {
    const payload = JSON.stringify({ trip: state.trip, stops: state.stops, checklist: state.checklist, expenses: state.expenses, settlements: state.settlements, tripFiles: state.tripFiles, exportedAt: new Date().toISOString() }, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    a.download = `trip-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    toast('ดาวน์โหลดไฟล์สำรองแล้ว');
  },
  'import-json': () => $('importPicker').click(),
  'replay-tips': () => { resetTips(); $('settings').close(); showTips(state.tab); },
  'reset-trip': () => {
    if (!confirm('ล้างข้อมูลทริปนี้กลับเป็นแผนเซี่ยงไฮ้เริ่มต้น?')) return;
    commit({ trip: DEFAULT_TRIP(), stops: SEED(), checklist: SEED_CHECKLIST(), expenses: [], settlements: [], tripFiles: [], day: 0 });
    $('settings').close();
    toast('รีเซ็ตแผนเริ่มต้นแล้ว');
  },
  'precache-photos': async () => {
    const urls = [...new Set(state.stops.flatMap((s) => [safeImageUrl(s.photo), safeImageUrl(s.cover?.url)]).filter(Boolean))];
    if (!urls.length) { toast('ยังไม่มีรูปจากลิงก์เว็บในแผน'); return; }
    toast(`กำลังแคชรูป ${urls.length} รูป…`);
    let ok = 0;
    await Promise.all(urls.map((u) => fetch(u, { mode: 'no-cors' }).then(() => { ok++; }, () => {})));
    toast(`แคชรูปเสร็จ ${ok}/${urls.length} รูป`);
  },
  'add-member': () => {
    const inp = $('newMemberInput');
    const name = inp?.value.trim();
    if (!name) { toast('กรุณาใส่ชื่อเพื่อน'); inp?.focus(); return; }
    if (state.trip.members.includes(name)) { toast(`มีชื่อ “${name}” อยู่แล้ว`); inp?.focus(); return; }
    inp.value = '';
    commit({ trip: { ...state.trip, members: [...state.trip.members, name] } });
    toast(`เพิ่มเพื่อน “${name}” แล้ว`);
  },
  'del-member': (el) => {
    if (state.trip.members.length <= 1) { toast('ต้องมีสมาชิกอย่างน้อย 1 คน'); return; }
    const name = el.dataset.name;
    const prev = [...state.trip.members];
    commit({ trip: { ...state.trip, members: state.trip.members.filter((m) => m !== name) } });
    toast(`ลบ “${name}” แล้ว`, () => commit({ trip: { ...state.trip, members: prev } }));
  },
  'settle-transfer': (el) => {
    const from = el.dataset.from, to = el.dataset.to, amount = Number(el.dataset.amount) || 0;
    if (!from || !to || amount <= 0) return;
    const item = { id: crypto.randomUUID(), from, to, amount, createdAt: Date.now() };
    const prev = [...state.settlements];
    commit({ settlements: [item, ...state.settlements] });
    toast(`บันทึก ${from} จ่ายให้ ${to} แล้ว`, () => commit({ settlements: prev }));
  },
  'unsettle': (el) => {
    const id = el.dataset.id;
    const prev = [...state.settlements];
    commit({ settlements: state.settlements.filter((s) => s.id !== id) });
    toast('ยกเลิกรายการจ่ายคืนแล้ว', () => commit({ settlements: prev }));
  },
  'add-expense': () => openExpenseModal(null),
  'edit-expense': (el) => openExpenseModal(state.expenses.find((x) => x.id === el.dataset.id)),
  'delete-expense': () => {
    const removed = state.editingExpense;
    const prev = [...state.expenses];
    commit({ expenses: state.expenses.filter((x) => x.id !== removed.id) });
    $('expenseModal').close();
    toast(`ลบบิล “${removed.title}” แล้ว`, () => commit({ expenses: prev }));
  },
  close: (el) => el.closest('dialog').close(),
  delete: () => {
    const removed = state.editing;
    const prevStops = [...state.stops];
    commit({ stops: state.stops.filter((s) => s.id !== removed.id) });
    $('editor').close();
    toast(
      `ลบ “${removed.title}” แล้ว`,
      () => commit({ stops: prevStops }),
      () => (removed.files || []).forEach((f) => delBlob(f.id))
    );
  },
  'check-item': (el) => commit({ checklist: state.checklist.map((c) => (c.id === el.dataset.id ? { ...c, done: !c.done } : c)) }),
  'del-item': (el) => {
    const prevList = [...state.checklist];
    const item = prevList.find((c) => c.id === el.dataset.id);
    commit({ checklist: state.checklist.filter((c) => c.id !== el.dataset.id) });
    if (item) toast(`ลบ “${item.text}” แล้ว`, () => commit({ checklist: prevList }));
  },
  'open-upload': () => {
    $('uploadTarget').innerHTML =
      '<option value="__trip__">เอกสารทั่วไปของทริป (ตั๋วเครื่องบิน / ประกัน / พาสปอร์ต)</option>' +
      state.stops.map((s) => {
        const dayName = s.day === -1 ? 'สำรอง' : (state.trip.days[s.day]?.label || '');
        return `<option value="${esc(s.id)}">${esc(dayName)} — ${esc(s.title)}</option>`;
      }).join('');
    $('uploadModal').showModal();
  },
  'pick-upload': () => {
    pickFor = $('uploadTarget').value || '__trip__';
    $('uploadModal').close();
    $('filePicker').click();
  },
  'pick-files': (el) => { pickFor = el.dataset.id; $('filePicker').click(); },
  'view-file': (el) => { state.viewer = { stopId: el.dataset.id, index: Number(el.dataset.index) }; renderViewer(); $('viewer').showModal(); },
  'view-cover': (el) => { state.viewer = { stopId: 'cover:' + el.dataset.id, index: 0 }; renderViewer(); $('viewer').showModal(); },
  'file-step': (el) => { state.viewer.index += Number(el.dataset.step); renderViewer(); },
  'delete-file': () => {
    if (!state.viewer) return;
    const { stopId, index } = state.viewer;
    const f = filesOf(stopId)[index];
    if (!f || !removeFile(stopId, f)) return;
    state.viewer.index = Math.max(0, index - 1);
    renderViewer();
  },
  'remove-file': (el) => {
    const f = filesOf(el.dataset.id).find((x) => x.id === el.dataset.file);
    if (f) removeFile(el.dataset.id, f);
  },
  'goto-day': (el) => { state.tab = 'plan'; state.day = Number(el.dataset.day); persistLocal(); render(); scrollTo(0, 0); },
  'goto-stop': (el) => { const s = stopById(el.dataset.id); if (!s) return; state.tab = 'plan'; if (s.day >= 0) state.day = s.day; persistLocal(); render(); openStop(s.id); },
  print: () => savePdf(),
  'pick-cover': () => $('coverPicker').click(),
  'clear-cover': () => { state.editing.cover = null; form.elements.photo.value = ''; updatePreview(); },
  share: async () => {
    const url = location.origin + location.pathname + '?trip=' + state.tripId;
    if (!sync.on) toast('ยังไม่ได้ตั้งค่าฐานข้อมูล เพื่อนจะเห็นแผนเริ่มต้นเท่านั้น');
    try {
      if (navigator.share) await navigator.share({ title: state.trip.title, url });
      else { await navigator.clipboard.writeText(url); toast('คัดลอกลิงก์แล้ว'); }
    } catch {}
  }
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) actions[el.dataset.action](el);
});
$('detail').addEventListener('close', () => { state.openId = null; });
$('viewer').addEventListener('close', () => { state.viewer = null; $('viewerStage').innerHTML = ''; });
$('viewer').addEventListener('keydown', (e) => {
  const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
  const n = filesOf(state.viewer?.stopId).length;
  if (step && state.viewer.index + step >= 0 && state.viewer.index + step < n) { state.viewer.index += step; renderViewer(); }
});
for (const d of document.querySelectorAll('.sheet')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img.tagName !== 'IMG' || !img.hasAttribute('data-fallback')) return;
  if (img.parentElement.id === 'preview') img.parentElement.innerHTML = '<span>โหลดรูปจากลิงก์นี้ไม่ได้ ลองคัดลอกที่อยู่รูปภาพใหม่</span>';
  else img.remove();
}, true);

new IntersectionObserver(([en]) => $('nav').classList.toggle('scrolled', !en.isIntersecting), { rootMargin: '-52px 0px 0px 0px' })
  .observe($('titleBlock'));

render();
persistLocal();
renderBell();
sync.pull();
live.connect();
addEventListener('online', () => sync.pull());
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync.pull());
// Friends' check-ins and edits show up within ~20 s while the app stays open.
setInterval(() => document.visibilityState === 'visible' && navigator.onLine && sync.pull(), 20000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
showTips(state.tab);
