// เงินที่คืนลูกค้าตอนยกเลิก / ชำระเกิน — เก็บในประวัติการจอง: hist[].out (ไม่ต้องเพิ่มคอลัมน์)
// out = { cancel: 'done'|'wait'|'void', amount, room, kd, method, at, slip? } · ยกเลิกแล้วคืนเงินทั้งหมด
//   done = คืนแล้ว · wait = ยังไม่ได้คืน · void = ไม่มีเงินเข้าจริง (บันทึกผิด)
// out = { over: true, … } คืนส่วนที่ชำระเกิน / เงินประกันของห้องที่เอาออก (การจองยังอยู่)
// การจองที่ยกเลิกก่อนมีระบบนี้ไม่มี out → ไม่นับทั้งรับและคืน (ถือว่าคืนทั้งหมด) จนกว่าจะบันทึก
import { today, isDate, money, th } from '../lib/dates.js';
import { PM } from '../lib/constants.js';
import { bad } from '../lib/http.js';
import { payRec, paidSum, onlineKd, histAdd } from './bookings.js';

const own = (b) => (b.pays || []).filter((p) => p.kind !== 'ota').reduce((a, p) => a + p.amount, 0); // OTA คืนเงินส่วนที่จ่ายผ่าน OTA เอง
const kdIn = (kd) => (kd?.collect && kd.amount > 0 && kd.status !== 'waived' ? Math.max(0, kd.amount - (kd.refund?.amount || 0)) : 0);
// เงินที่ต้องคืนถ้ายกเลิกแบบคืนเงิน · claim = ลูกค้าแนบสลิปไว้แต่ยังไม่ได้ยืนยัน (ยังไม่แน่ว่าเงินเข้าจริง)
export function backable(b) {
  const claim = b.source === 'web' && !!b.slip && !(b.pays || []).some((p) => p.kind === 'online');
  const room = own(b) + (claim ? b.deposit : 0), kd = kdIn(b.keyDep) + (claim && b.keyDep?.status === 'none' ? onlineKd(b) : 0);
  return { room, kd, amount: room + kd, claim };
}
export function cancelBack(b) {
  if (b.status !== 'cancelled' || b.noRefund) return null;
  const h = (b.hist || []).find((x) => x.out?.cancel), o = h?.out;
  if (o?.cancel === 'done') return { state: 'done', ...o };
  const x = backable(b);
  return x.amount > 0 || o?.cancel === 'void' ? { ...x, state: o?.cancel || 'old', at: h?.at || '' } : null;
}
export const overPaid = (b) => (b.status === 'cancelled' ? 0 : Math.min(own(b), Math.max(0, paidSum(b) - b.total)));

const lastIn = (b) => [...(b.pays || []).map((p) => p.at), b.keyDep?.collect?.at].filter(Boolean).sort().pop() || b.createdAt;
function outInput(b, amount, d) {
  const method = PM[d.how] ? d.how : null;
  if (!method) throw bad('เลือกว่าคืนเงินลูกค้าอย่างไร');
  const at = d.at ? String(d.at) : today();
  if (!isDate(at) || at > today() || at < lastIn(b)) throw bad('วันที่คืนเงินต้องไม่ก่อนวันที่รับเงิน และไม่เกินวันนี้');
  if (method === 'transfer' && !d.slip) throw bad('แนบสลิปการโอนคืนก่อนบันทึก');
  return { amount, method, at, ...(method === 'transfer' ? { slip: d.slip } : {}) };
}
const byOf = (user) => user?.name || '';

// ยกเลิกแบบคืนเงิน: d = { how: 'cash'|'transfer'|'card'|…|'wait'|'void', slip, at } · ไม่ระบุ = ยังไม่ได้คืน
// คืน { out, text, pays?, keyDep? } — out ใส่ในรายการประวัติของการยกเลิก
export function cancelOut(b, user, d = {}) {
  const x = backable(b), how = d.how || 'wait';
  if (!x.amount) return {};
  if (how === 'void') return { out: { cancel: 'void' }, text: ' · ไม่มีเงินเข้าจริง' };
  if (how === 'wait') return { out: { cancel: 'wait' }, text: x.claim ? ' · ยังไม่ได้บันทึกการคืนเงิน' : ` · ยังไม่ได้คืนเงิน ${money(x.amount)}` };
  const o = outInput(b, x.amount, d), res = { out: { cancel: 'done', room: x.room, kd: x.kd, ...o }, text: ` · คืนเงิน ${money(x.amount)} (${PM[o.method]})${o.at === today() ? '' : ' เมื่อ ' + th(o.at)}` };
  // สลิปที่ยังไม่ได้ยืนยันแต่คืนเงินแล้ว = เงินเข้าจริง → บันทึกรับด้วย ยอดของวันจึงหักกันพอดี
  if (x.claim) {
    if (b.deposit > 0) res.pays = [...(b.pays || []), { ...payRec(b.deposit, 'transfer', 'online', b.slip), at: o.at, by: byOf(user) }];
    if (b.keyDep?.status === 'none' && onlineKd(b)) res.keyDep = { ...b.keyDep, status: 'held', collect: { method: 'transfer', at: o.at, by: byOf(user), online: true } };
  }
  return res;
}
// คืนส่วนที่ชำระเกิน: ลดจากรายการรับล่าสุดก่อน แล้วจดไว้ใน back (ยอดที่รับวันนั้นจริง = amount + back)
export function overOut(b, d) {
  const max = overPaid(b), n = Math.round(Number(d.amount) || max);
  if (!max) throw bad('การจองนี้ไม่มียอดชำระเกิน');
  if (n < 1 || n > max) throw bad(`คืนได้ไม่เกิน ${money(max)}`);
  const o = outInput(b, n, d);
  let left = n;
  const pays = [...b.pays].reverse().map((p) => { const x = p.kind === 'ota' ? 0 : Math.min(left, p.amount); left -= x; return x ? { ...p, amount: p.amount - x, back: (p.back || 0) + x } : p; }).reverse();
  return { pays, out: { over: true, room: n, kd: 0, ...o }, text: `คืนเงินที่ชำระเกิน ${money(n)} (${PM[o.method]})${o.at === today() ? '' : ' เมื่อ ' + th(o.at)}` };
}
export const histOut = (b, user, text, out) => { const h = histAdd(b, user, text); return out ? [{ ...h[0], out }, ...h.slice(1)] : h; };
