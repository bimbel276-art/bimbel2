/* ==========================================================================
   PrivatKu · Pengirim antrean notifikasi (pola gas-notifikasi-wa-crm)
   - WhatsApp lewat Fonnte (token di Script Properties: FONNTE_TOKEN)
   - Email lewat MailApp (kwitansi PDF + pengingat manual)
   - Kwitansi PDF dibuat dari templat bersama (HTML → PDF) dan disimpan di Drive/Kwitansi
   Alur: logika hanya MENULIS baris 'antri' ke Notifikasi_Log. Fungsi di sini
   mengklaim baris (lock) → mengirim (tanpa lock) → mencatat hasil (lock).
   Nomor: disimpan 08…, dikirim 62… (hp62). Gagal dicoba ulang maks. 3x.
   ========================================================================== */
var FONNTE_URL = 'https://api.fonnte.com/send';

function prosesAntrean_(maks) {
  if (prop_('ANTRIAN_ADA') !== '1') return { lewati: true };
  pasangEnv_();
  maks = maks || 10;
  // 1) klaim di dalam lock (cegah kiriman ganda antara pemicu & klien)
  var klaim = kunci_(function () {
    var basi = CC.fmt(Date.now() - 10 * 60000);
    var rows = DB.all('Notifikasi_Log').filter(function (r) { return r.status_kirim === 'antri' || (r.status_kirim === 'kirim' && String(r.dikirim_pada) < basi); });
    if (!rows.length) { setProp_('ANTRIAN_ADA', '0'); return []; }
    var ambil = rows.slice(0, maks);
    ambil.forEach(function (r) { DB.update('Notifikasi_Log', r.id, { status_kirim: 'kirim', dikirim_pada: CC.sekarang(), percobaan: CC.num(r.percobaan) + 1 }); });
    if (rows.length <= maks) setProp_('ANTRIAN_ADA', '0');
    return ambil.map(function (r) { var o = {}; Object.keys(r).forEach(function (k) { o[k] = r[k]; }); return o; });
  });
  if (!klaim.length) return { dikirim: 0 };
  // 2) kirim tanpa lock
  var hasil = {}, pembayaranPdf = {};
  var wa = klaim.filter(function (r) { return r.kanal === 'WA'; });
  if (wa.length) kirimWA_(wa).forEach(function (h, i) { hasil[wa[i].id] = h; });
  klaim.filter(function (r) { return r.kanal === 'EMAIL'; }).forEach(function (r) { hasil[r.id] = kirimEmail_(r.tujuan, r.subjek, r.pesan, null); });
  klaim.filter(function (r) { return r.kanal === 'KWITANSI'; }).forEach(function (r) {
    try {
      var k = siapkanKwitansi_(r.lampiran);
      if (k.idDrive) pembayaranPdf[r.lampiran] = k.idDrive;
      hasil[r.id] = r.tujuan ? kirimEmail_(r.tujuan, r.subjek, r.pesan + '\n\nKwitansi juga bisa diunduh di aplikasi.', k.blob) : { ok: true, respon: 'PDF disimpan di Drive (tanpa email)' };
    } catch (e) { hasil[r.id] = { ok: false, respon: 'PDF gagal: ' + e.message }; }
  });
  // 3) catat hasil di dalam lock
  kunci_(function () {
    var adaUlang = false;
    klaim.forEach(function (r) {
      var h = hasil[r.id] || { ok: false, respon: 'Kanal tidak dikenal' }, ulang = !h.ok && !h.permanen && CC.num(r.percobaan) < 3;
      if (ulang) adaUlang = true;
      DB.update('Notifikasi_Log', r.id, { status_kirim: h.ok ? 'terkirim' : (ulang ? 'antri' : 'gagal'), respon: String(h.respon || '').slice(0, 300), dikirim_pada: CC.sekarang() });
    });
    Object.keys(pembayaranPdf).forEach(function (id) { if (DB.get('Pembayaran', id)) DB.update('Pembayaran', id, { id_kwitansi_drive: pembayaranPdf[id] }); });
    if (adaUlang) setProp_('ANTRIAN_ADA', '1');
  });
  return { dikirim: klaim.length };
}

function kirimWA_(rows) {
  var token = prop_('FONNTE_TOKEN');
  if (CC.set('NOTIF_WA_AKTIF') !== 'on') return rows.map(function () { return { ok: false, permanen: true, respon: 'WhatsApp dimatikan di pengaturan' }; });
  if (!token) return rows.map(function () { return { ok: false, permanen: true, respon: 'Token Fonnte belum diisi (Panel Operator → Sistem)' }; });
  var req = [], idx = [], out = rows.map(function () { return null; });
  rows.forEach(function (r, i) {
    var hp = CC.hp62(r.tujuan);
    if (!/^628\d{7,12}$/.test(hp)) { out[i] = { ok: false, permanen: true, respon: 'Nomor tidak valid: ' + r.tujuan }; return; }
    req.push({ url: FONNTE_URL, method: 'post', headers: { Authorization: token }, payload: { target: hp, message: r.pesan, countryCode: '62' }, muteHttpExceptions: true });
    idx.push(i);
  });
  if (req.length) {
    var res = [];
    try { res = UrlFetchApp.fetchAll(req); } catch (e) { idx.forEach(function (i) { out[i] = { ok: false, respon: 'Jaringan: ' + e.message }; }); return out; }
    res.forEach(function (rr, k) {
      var i = idx[k], body = rr.getContentText(), j = {};
      try { j = JSON.parse(body); } catch (e) { }
      out[i] = rr.getResponseCode() === 200 && j.status === true ? { ok: true, respon: 'Fonnte: ' + (j.detail || 'terkirim') } : { ok: false, respon: 'Fonnte ' + rr.getResponseCode() + ': ' + (j.reason || body).toString().slice(0, 200) };
    });
  }
  return out;
}

function kirimEmail_(tujuan, subjek, pesan, lampiran) {
  if (CC.set('NOTIF_EMAIL_AKTIF') !== 'on') return { ok: false, permanen: true, respon: 'Email dimatikan di pengaturan' };
  if (!CC.emailValid(tujuan)) return { ok: false, permanen: true, respon: 'Email tidak valid' };
  if (MailApp.getRemainingDailyQuota() < 1) return { ok: false, respon: 'Kuota email harian habis, dicoba lagi nanti' };
  var html = '<div style="font-family:Arial,sans-serif;font-size:14px;color:#1E1E1E;line-height:1.6">' + CC.esc(pesan).replace(/\n/g, '<br>') + '<br><br><span style="color:#888">— ' + CC.esc(CC.set('NAMA_BIMBEL')) + '</span></div>';
  try {
    var opsi = { to: tujuan, subject: subjek || CC.set('NAMA_BIMBEL'), htmlBody: html, name: CC.set('NAMA_BIMBEL') };
    if (lampiran) opsi.attachments = [lampiran];
    MailApp.sendEmail(opsi);
    return { ok: true, respon: 'Email terkirim' };
  } catch (e) { return { ok: false, respon: 'Email: ' + e.message }; }
}

// Buat (atau ambil) PDF kwitansi untuk satu pembayaran
function siapkanKwitansi_(idPembayaran) {
  var b = DB.get('Pembayaran', idPembayaran);
  if (!b || b.status !== 'disetujui') throw new Error('Pembayaran belum disetujui');
  if (b.id_kwitansi_drive) { try { return { idDrive: b.id_kwitansi_drive, blob: DriveApp.getFileById(b.id_kwitansi_drive).getBlob() }; } catch (e) { } }
  var d = CC.dataKwitansi(b);
  var html = '<html><head><meta charset="utf-8"><style>@page{size:A5;margin:14mm}body{margin:0}</style></head><body>' + CC.kwitansiHTML(d, { qr: 'tabel' }) + '</body></html>';
  var pdf = Utilities.newBlob(html, 'text/html', d.no + '.html').getAs('application/pdf').setName(d.no + '.pdf');
  var f = DriveApp.getFolderById(idFolder_('KWITANSI')).createFile(pdf);
  return { idDrive: f.getId(), blob: pdf };
}

/* ---------- aksi khusus server (didaftarkan saat env dipasang) ---------- */
function daftarAksiNotif_() {
  CC.daftar('notif.kuras', {
    roles: CC.SEMUA,
    fn: function () { try { return prosesAntrean_(10); } catch (e) { console.warn('kuras: ' + e.message); return { galat: e.message }; } }
  });
}
