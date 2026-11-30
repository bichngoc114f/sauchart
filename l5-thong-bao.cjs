// =====================================================================
//  l5-thong-bao.cjs — GỬI THÔNG BÁO TELEGRAM CHO EA L5 + EA F3 (crypto, chạy trên GitHub Actions)
//  Chạy MỖI GIỜ:
//   1. Tải nến Binance + chạy L5 cho BTCUSDT, ETHUSDT, PAXGUSDT (dùng đúng ea-l5-data.js + ea-l5-engine.js như app).
//      Chạy thêm EA F3 cho BTCUSDT, ETHUSDT, PAXGUSDT (ea-f3-engine.js + ea-f3-data.js, luồng H2, H4, D, H1, M30, M15) — F1 04/11, F2 05/11, F3 09/11/2026.
//   2. Lệnh nào VÀO hoặc THOÁT kể từ lần chạy trước → gửi tin ngay.
//   3. Lần chạy đầu tiên sau 07:00 giờ VN mỗi ngày (nến D vừa đóng) → gửi tin TÓM TẮT.
//  Trạng thái (lần chạy trước, ngày đã tóm tắt) lưu ở thư mục .l5-state (GitHub cache giữ giữa các lần chạy).
//  Cần 2 secret: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID. (Tùy chọn, thông báo trên điện thoại: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SUB)
// =====================================================================
'use strict';
const fs = require('fs');
globalThis.L5 = require('./ea-l5-engine.js');
require('./ea-l5-data.js'); // gắn globalThis.L5Data (không có IndexedDB → tự chạy không cache)
globalThis.F3 = require('./ea-f3-engine.js');
require('./ea-f3-data.js'); // gắn globalThis.F3Data
const DS_F1 = [['BTCUSDT', 'BTC'], ['ETHUSDT', 'ETH'], ['PAXGUSDT', 'Vàng (PAXG)']]; // EA F3 (thay F2 từ 09/11/2026): 6 luồng H2, H4, D, H1, M30, M15 cho cả 3 mã
const NGAY_MIX = 180; // 3 luồng M15/M30/H1 của F3 chỉ tính từ 180 ngày gần nhất (đủ hội tụ trạng thái, tải nhanh)

const DS_MA = [['BTCUSDT', 'BTC'], ['ETHUSDT', 'ETH'], ['PAXGUSDT', 'Vàng (PAXG)']];
const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHAT = process.env.TELEGRAM_CHAT_ID || '';
const THU = process.env.THU === 'true'; // chạy tay: gửi tóm tắt + lệnh 24 giờ qua
const FILE_TT = '.l5-state/state.json';
const H = 3600e3, VN = 7 * H;

const gioVN = (t) => { const x = new Date(t + VN); return `${String(x.getUTCHours()).padStart(2, '0')}:${String(x.getUTCMinutes()).padStart(2, '0')} ${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
const ngayVN = (t) => { const x = new Date(t + VN); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}/${x.getUTCFullYear()}`; };
const gia = (v) => (v >= 100 ? (+v).toLocaleString('en-US', { maximumFractionDigits: 1 }) : (+v).toFixed(2));
const pct = (v) => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';

function docTT() { try { return JSON.parse(fs.readFileSync(FILE_TT, 'utf8')); } catch (e) { return {}; } }
function ghiTT(tt) { fs.mkdirSync('.l5-state', { recursive: true }); fs.writeFileSync(FILE_TT, JSON.stringify(tt)); }

async function gui(text, loai) {
  if (!TOKEN || !CHAT) { console.log('----- (không có token, chỉ in) -----\n' + text); return; }
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT, text: text.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true }),
  });
  if (!r.ok) throw new Error('Telegram lỗi ' + r.status + ': ' + (await r.text()));
  await guiPush(text, loai || 'khac');
}
// Thông báo đẩy lên điện thoại (Web Push, app Sâu Chart đã thêm vào Màn hình chính). Lỗi ở đây KHÔNG làm hỏng Telegram.
// Cần 3 secret: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SUB (đoạn mã đăng ký thiết bị lấy từ nút "Bật thông báo" trong app).
async function guiPush(html, loai) {
  const pub = process.env.VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY, sub = process.env.PUSH_SUB;
  if (!pub || !priv || !sub) return;
  try {
    const webpush = require('web-push');
    webpush.setVapidDetails('mailto:sauchart@example.com', pub, priv);
    const obj = JSON.parse(sub);
    const prefs = Object.assign({ vao: true, thoat: true, tomtat: true, loi: true }, obj.prefs || {}); // cài đặt "nội dung cần thông báo" lấy từ app (nằm trong PUSH_SUB)
    delete obj.prefs;
    const plain = html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    let dong = plain.split('\n').filter((x) => x.trim());
    let kieu = loai;
    if (loai === 'lenh') { // tin "Lệnh mới" gồm nhiều dòng MUA/THOÁT: lọc theo cài đặt rồi mới gửi
      const giu = [];
      let cho = null;
      for (const d of dong.slice(1)) {
        if (d.includes('MUA @')) cho = prefs.vao; else if (d.includes('THOÁT @')) cho = prefs.thoat;
        if (cho !== false) giu.push(d);
      }
      if (!giu.some((d) => d.includes('MUA @') || d.includes('THOÁT @'))) return; // không còn lệnh nào được phép báo
      dong = [dong[0], ...giu];
      kieu = giu.some((d) => d.includes('MUA @')) ? 'vao' : 'thoat';
    } else if (loai === 'tomtat' && prefs.tomtat === false) return;
    else if (loai === 'loi' && prefs.loi === false) return;
    const payload = JSON.stringify({ title: (dong[0] || 'Sâu Chart').slice(0, 80), body: dong.slice(1).join('\n').slice(0, 400) || ' ', loai: kieu, t: Date.now() });
    await webpush.sendNotification(obj, payload, { TTL: 6 * 3600 });
  } catch (e) { console.error('Web Push lỗi:', e.statusCode || '', e.message); }
}
async function giaHienTai(ma) {
  for (const h of ['https://data-api.binance.vision', 'https://api.binance.com']) {
    try { const r = await fetch(`${h}/api/v3/ticker/price?symbol=${ma}`); if (r.ok) return +(await r.json()).price; } catch (e) { /* thử host sau */ }
  }
  return null;
}

// Lệnh vào / thoát chưa báo. Lưu ý: giờ vào/thoát của EA = mốc đầu nến H1 kế tiếp, nhưng
// chỉ tính được khi nến H1 đó ĐÓNG (trễ tới 1 giờ) → không lọc theo "từ lần chạy trước"
// mà nhớ danh sách sự kiện ĐÃ BÁO (tt.daBao) và báo mọi sự kiện mới trong 48 giờ qua.
// ea = 'L5' | 'F3' (ghi trước tên luồng)
function suKien(ma, ten, kq, canBao, ea = 'L5') {
  const out = [];
  for (const t of kq.trades) {
    const kVao = `${ea}|${ma}|${t.leg}|${t.entryT}|vao`, kRa = `${ea}|${ma}|${t.leg}|${t.entryT}|${t.exitT}|ra`;
    if (canBao(kVao, t.entryT)) {
      const sl = t.slHist.length ? t.slHist[0].sl : null;
      out.push({ t: t.entryT, text: `🟢 <b>${ten}</b> ${ea} ${t.leg}: MUA @${gia(t.entry)} lúc ${gioVN(t.entryT)} · SL ${sl === null ? '–' : gia(sl)}\n   (${t.method})` });
    }
    if (t.exitT !== null && canBao(kRa, t.exitT)) {
      out.push({ t: t.exitT, text: `🔴 <b>${ten}</b> ${ea} ${t.leg}: THOÁT @${gia(t.exit)} lúc ${gioVN(t.exitT)} (${t.reason}) · ${pct(t.pnlPct)}\n   Vào ${gioVN(t.entryT)} @${gia(t.entry)}` });
    }
  }
  return out;
}

function tomTat(ds, dsF1 = []) {
  const hVN = new Date(Date.now() + VN).getUTCHours();
  const tre = hVN >= 9 ? ` · gửi trễ lúc ${gioVN(Date.now())} do GitHub chạy chậm` : '';
  const out = [`<b>📊 EA — Tóm tắt sáng ${ngayVN(Date.now())}</b> (nến D đã đóng 07:00)${tre}`, '', '<b>— L5 —</b>'];
  for (const x of ds) {
    const b = x.kq.status.bias;
    out.push('', `<b>${x.ten}</b> giá ${x.gia ? gia(x.gia) : '–'} · Bias W: ${b.valid ? 'hợp lệ (' + b.method + ')' : 'KHÔNG hợp lệ'}`);
    const mo = x.kq.trades.filter((t) => t.exitT === null);
    // v5.10: lệnh chờ Buy Limit đang treo
    const cho = Object.entries(x.kq.status.legs || {}).filter(([, v]) => v && v.cho);
    if (!mo.length && !cho.length) out.push('  Không giữ lệnh nào.');
    for (const [leg, v] of cho) out.push(`  ⏳ ${leg} lệnh chờ Buy Limit @${gia(v.cho.price)} · SL ${gia(v.cho.sl)}`);
    for (const t of mo) {
      const sl = t.slHist.length ? t.slHist[t.slHist.length - 1].sl : null;
      const lai = x.gia ? ' · ' + pct((x.gia / t.entry - 1) * 100) : '';
      out.push(`  ${t.leg} vào ${gioVN(t.entryT)} @${gia(t.entry)} · SL ${sl === null ? '–' : gia(sl)}${lai}`);
    }
  }
  if (dsF1.length) out.push('', '<b>— F3 —</b>');
  for (const x of dsF1) {
    const lg = x.kq.status.legs;
    out.push(`<b>${x.ten}</b> giá ${x.gia ? gia(x.gia) : '–'}`);
    for (const leg of ['H2', 'H4', 'D', 'H1', 'M30', 'M15']) {
      const p = lg[leg] && lg[leg].pos;
      const lenh = p ? `giữ lệnh @${gia(p.price)} · SL ${gia(p.sl)}${x.gia ? ' · ' + pct((x.gia / p.price - 1) * 100) : ''}` : 'không có lệnh';
      let vung;
      if (leg === 'D') {
        const n = lg.D && lg.D.ngay;
        const ten = !n ? 'Không co bó' : n.vungBB && n.vungSMA ? 'Co bó tím' : n.vungBB ? 'Co bó vàng (chỉ BB)' : n.vungSMA ? 'Co bó xám (chỉ SMA)' : 'Không co bó';
        vung = ten + (n ? ` - ${n.w3.toFixed(2)}%` : '');
        const ch = lg.D.cho;
        if (ch) vung += ` · ⏳ chờ rào ${ch.khung} (SL dự kiến ${gia(ch.sl)})`;
      } else {
        const w = lg[leg].w;
        vung = (lg[leg].coBo ? 'Trong vùng co bó' : 'Không trong vùng co bó') + (w == null ? '' : ` - ${w.toFixed(2)}%`);
        if (lg[leg].tim === false) vung += ' · ngoài vùng tím (chưa được vào)'; // H1/M30/M15 chỉ vào khi nến D đóng gần nhất là nến tím
      }
      out.push(`• ${leg}: ${lenh} / ${vung}`);
    }
  }
  return out.join('\n');
}

async function main() {
  const tt = docTT();
  const now = Date.now();
  // Lần đầu (chưa có trạng thái) hoặc chạy tay: xem lại 24 giờ qua
  // Chạy tay: xem lại 24 giờ qua. Tự động: sự kiện chưa báo trong 48 giờ qua.
  // Lần đầu sau khi đổi cách (chưa có daBao): coi như đã báo các sự kiện trước lanTruoc − 2 giờ.
  // F3 thay F2 (09/11/2026): khóa sự kiện cũ 'F2|…' coi như 'F3|…' để không báo trùng
  const daBao = new Set((tt.daBao || []).map((k) => (k.startsWith('F2|') ? 'F3|' + k.slice(3) : k)));
  const mocF3 = tt.f3 ? null : (tt.lanTruoc ? tt.lanTruoc - 2 * H : now - 24 * H); // lần đầu chạy F3: không báo lại lệnh cũ của 3 luồng mới
  const mocCu = tt.daBao ? null : (tt.lanTruoc ? tt.lanTruoc - 2 * H : now - 24 * H);
  const moi = [];
  const canBao = (k, t) => {
    if (THU) { if (t > now - 24 * H) { moi.push([k, t]); return true; } return false; }
    if (t <= now - 48 * H || daBao.has(k)) return false;
    moi.push([k, t]);
    if (mocF3 !== null && k.startsWith('F3|')) return t > mocF3;
    return mocCu === null || t > mocCu;
  };
  const ds = [], loi = [];
  for (const [ma, ten] of DS_MA) {
    try {
      const kq = await L5Data.chayL5(ma, (m) => console.log(ma, m));
      ds.push({ ma, ten, kq, gia: await giaHienTai(ma) });
    } catch (e) { loi.push(ten); console.error(ma, e.message); }
  }
  // EA F3 (BTC, ETH, vàng)
  const dsF1 = [];
  for (const [ma, ten] of DS_F1) {
    try {
      const kq = await F3Data.chayF3(ma, (m) => console.log('F3', ma, m), { tuMix: now - NGAY_MIX * 24 * H });
      const x = ds.find((y) => y.ma === ma);
      dsF1.push({ ma, ten, kq, gia: x ? x.gia : await giaHienTai(ma) });
    } catch (e) { loi.push('F3 ' + ten); console.error('F3', ma, e.message); }
  }
  if (!ds.length && !dsF1.length) {
    // Báo lỗi tối đa 6 giờ/lần để khỏi gửi liên tục
    if (!tt.baoLoi || now - tt.baoLoi > 6 * H) { await gui('❗ <b>EA L5/F3</b>: không tải được dữ liệu Binance. Có thể máy chủ đang chặn, sẽ tự thử lại mỗi giờ.', 'loi'); tt.baoLoi = now; }
    ghiTT(tt); process.exitCode = 1; return;
  }
  // 1. Lệnh vào/thoát mới
  const sk = [...ds.flatMap((x) => suKien(x.ma, x.ten, x.kq, canBao, 'L5')),
    ...dsF1.flatMap((x) => suKien(x.ma, x.ten, x.kq, canBao, 'F3'))].sort((a, b) => a.t - b.t);
  if (sk.length) await gui(`<b>⚡ EA — Lệnh mới</b>\n` + sk.map((s) => s.text).join('\n'), 'lenh');
  // 2. Tóm tắt mỗi ngày (lần chạy đầu tiên sau 07:00 VN)
  const homNay = ngayVN(now);
  const daQua7h = new Date(now + VN).getUTCHours() >= 7;
  if (THU || (daQua7h && tt.tomTat !== homNay)) {
    await gui(tomTat(ds, dsF1) + (loi.length ? `\n\n❗ Không tải được: ${loi.join(', ')}` : ''), 'tomtat');
    if (!THU) tt.tomTat = homNay;
  }
  // Chạy tay không dời mốc, để lần chạy tự động sau không bỏ sót lệnh
  if (!THU || !tt.lanTruoc) tt.lanTruoc = now;
  // Ghi nhớ sự kiện đã báo (giữ 3 ngày gần nhất cho gọn)
  const giu = [...(tt.daBaoT || []), ...moi].filter(([, t]) => t > now - 72 * H);
  const map = new Map(giu.map(([k, t]) => [k, t]));
  tt.daBaoT = [...map.entries()];
  tt.daBao = [...map.keys()];
  tt.f3 = true;
  ghiTT(tt);
}
main().catch(async (e) => {
  console.error(e);
  try { await gui('❗ EA (L5/F3) thông báo lỗi: ' + e.message, 'loi'); } catch (_) { /* bỏ qua */ }
  process.exitCode = 1;
});
