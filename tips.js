// Mascot coach marks: a speech bubble per screen, shown the first time that screen is used.
// Seen/off flags stay on this device only (not synced): each friend gets their own tour.
const KEY = 'sh-trip-tips';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

// target: CSS selector to highlight (first match that is visible); text: what to say.
const TIPS = {
  plan: [
    { target: '#hero', text: 'สวัสดีจ้า น้องตั๊กเองนะ จะพาดูวิธีใช้แอป! การ์ดนี้บอกว่าต่อไปไปไหน กด Amap เพื่อนำทาง หรือกด “คนขับ” โชว์ชื่อจีนให้คนขับแท็กซี่ดูได้เลย' },
    { target: '#timeline .leg-badge', text: 'ป้ายเล็ก ๆ นี้บอกว่าควรเดิน นั่ง Metro หรือเรียกรถ ใช้กี่นาทีกี่หยวน แตะสถานที่เพื่อดูว่าต้องนั่งสายไหน ลงสถานีไหน' },
    { target: '#timeline .check', text: 'ไปถึงแล้วแตะวงกลมเช็คอิน เพื่อนในกลุ่มจะเห็นภายในไม่กี่วินาที อยากสลับลำดับก็ลากที่ขีดสองเส้นด้านขวา' },
    { target: '#bellBtn', text: 'กระดิ่งนี้จะมีจุดเหลืองเมื่อเพื่อนเพิ่ม ลบ หรือย้ายสถานที่ แตะแล้วพาไปดูจุดนั้นได้เลย ถ้าเพื่อนลบไปก็กดกู้คืนได้' },
    { target: '[data-action="share"]', text: 'กดแชร์เพื่อส่งลิงก์ทริปให้เพื่อน ทุกคนจะแก้แผนเดียวกันได้ อย่าลืมเปิดแอปครั้งแรกตอนอยู่ไทยนะ ไปจีนแล้วจะได้ใช้ออฟไลน์ได้' }
  ],
  detail: [
    { target: '#detail .detail-actions', text: 'นำทางด้วย Amap ดีที่สุดในจีน ส่วน “ให้คนขับดู” จะขึ้นชื่อจีนตัวใหญ่เต็มจอ' },
    { target: '#detail .travel', text: 'ตรงนี้เทียบให้ว่ามาจากจุดก่อนหน้าด้วยการเดิน รถ หรือ Metro อันไหนคุ้มสุด พร้อมบอกสถานีที่ต้องต่อรถ' },
    { target: '#detail .files', text: 'แนบตั๋ว ใบจอง หรือ PDF ไว้ตรงนี้ เปิดดูเต็มจอได้แม้ไม่มีเน็ต แตะรูปด้านบนก็ดูเต็มจอได้เหมือนกัน' }
  ],
  money: [
    { target: '#moneyConverter', text: 'แปลงหยวนเป็นบาทได้ตรงนี้ ใช้ได้แม้ไม่มีเน็ต เปลี่ยนเรตได้เอง' },
    { target: '[data-action="add-expense"]', text: 'จ่ายอะไรไปก็จดบิลไว้ แอปจะคิดให้ว่าใครต้องโอนให้ใครเท่าไหร่ ไม่ต้องมานั่งหารเอง' }
  ],
  prep: [
    { target: '#checklist', text: 'รายการเตรียมตัวเป็นของใครของมันนะ ไม่แชร์กับเพื่อน ติ๊กของที่เตรียมแล้ว แตะข้อความเพื่อแก้ หรือพิมพ์ในช่อง “เพิ่มรายการ” ของแต่ละหมวด' }
  ],
  docs: [
    { target: '#report', text: 'นี่คือแผนเที่ยว 3 ภาษา ไทย อังกฤษ จีน ยื่นให้ ตม. หรือโรงแรมดูได้ กด “ดาวน์โหลด PDF” เก็บไว้ในเครื่องด้วยนะ' }
  ]
};

let el = null, queue = [], group = '', lit = null, starting = false;

// A modal <dialog>: shown on top of any open sheet, so its buttons can always be tapped
// (a plain overlay or popover ends up behind / inert under a sheet that opens later).
function build() {
  el = document.createElement('dialog');
  el.className = 'coach';
  el.setAttribute('aria-label', 'น้องตั๊กแนะนำการใช้งาน');
  el.innerHTML = `
    <img class="coach-face" src="images/mascot.svg" alt="" width="112" height="120">
    <div class="coach-bubble">
      <p class="coach-name">น้องตั๊ก</p>
      <p class="coach-text" aria-live="polite"></p>
      <div class="coach-btns">
        <button type="button" class="coach-never">ไม่ต้องแสดงอีก</button>
        <span class="coach-step"></span>
        <button type="button" class="coach-skip">ข้าม</button>
        <button type="button" class="coach-next">ถัดไป</button>
      </div>
    </div>`;
  document.body.append(el);
  el.querySelector('.coach-next').onclick = () => step();
  el.querySelector('.coach-skip').onclick = () => close();
  el.querySelector('.coach-never').onclick = () => { save({ ...load(), off: true }); close(); };
  el.addEventListener('cancel', (e) => { e.preventDefault(); close(); }); // Esc / Android back
  el.addEventListener('click', (e) => { if (e.target === el) close(); }); // tap outside the bubble
}

const isOpen = () => !!el?.open;
function unlight() { lit?.classList.remove('coach-lit'); lit = null; }
function close() {
  unlight(); queue = [];
  const v = load(); save({ ...v, seen: [...new Set([...(v.seen || []), group])] });
  if (isOpen()) el.close();
}

function step() {
  unlight();
  const tip = queue.shift();
  if (!tip) { close(); return; }
  lit = tip.target ? [...document.querySelectorAll(tip.target)].find((t) => t.offsetParent !== null) : null;
  if (tip.target && !lit) { step(); return; } // that part isn't on screen right now (e.g. first stop has no travel box)
  lit?.classList.add('coach-lit');
  lit?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.querySelector('.coach-text').textContent = tip.text;
  el.querySelector('.coach-step').textContent = `${tip.n}/${tip.of}`;
  el.querySelector('.coach-next').textContent = queue.length ? 'ถัดไป' : 'เข้าใจแล้ว';
  el.querySelector('.coach-skip').hidden = !queue.length;
  if (!isOpen()) el.showModal();
  el.querySelector('.coach-next').focus({ preventScroll: true });
}

export function showTips(name) {
  const v = load();
  if (v.off || (v.seen || []).includes(name) || !TIPS[name] || isOpen() || starting) return; // one tour at a time
  if (!el) build();
  group = name; starting = true;
  const list = TIPS[name];
  queue = list.map((t, i) => ({ ...t, n: i + 1, of: list.length }));
  setTimeout(() => { starting = false; step(); }, 500); // let the screen finish rendering first
}

export function resetTips() { save({}); }
