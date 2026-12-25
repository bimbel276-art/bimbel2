/* ==========================================================================
   PrivatKu · Migrasi data antar-spreadsheet (pola gas-migrasi-database)
   Untuk upgrade versi: data dari spreadsheet PrivatKu LAMA disalin ke database
   yang aktif sekarang TANPA menyentuh spreadsheet lama.
   - Pencocokan berdasarkan NAMA KOLOM (bukan posisi)
   - Upsert idempoten berdasarkan kunci utama (kolom pertama) → aman diulang
   - Pindai dulu (dry-run), baru jalankan; ulangi sesaat sebelum pindah (delta-sync)
   - Data yang sudah ada di database baru TIDAK ditimpa (keputusan baru menang)
   Cara pakai dari editor: isi MIGRASI_SUMBER lalu jalankan migrasiPindai, kemudian migrasiJalankan.
   ========================================================================== */
var MIGRASI_SUMBER = '';   // ID atau URL spreadsheet PrivatKu lama (akun Google yang sama)

function migrasiPindai() { Logger.log(JSON.stringify(migrasi_(MIGRASI_SUMBER, true), null, 2)); }
function migrasiJalankan() { Logger.log(JSON.stringify(migrasi_(MIGRASI_SUMBER, false), null, 2)); }

function bukaSumber_(idAtauUrl) {
  var m = String(idAtauUrl || '').match(/\/d\/([A-Za-z0-9_-]{20,})/), id = m ? m[1] : String(idAtauUrl || '').trim();
  if (!id) throw CC.galat('VALIDATION', 'Isi ID atau URL spreadsheet lama.');
  if (id === prop_('SPREADSHEET_ID')) throw CC.galat('VALIDATION', 'Itu spreadsheet aplikasi yang sedang aktif. Masukkan spreadsheet LAMA.');
  try { return SpreadsheetApp.openById(id); }
  catch (e) { throw CC.galat('VALIDATION', 'Spreadsheet lama tidak bisa dibuka. Pastikan ID benar dan pemiliknya akun Google yang sama.'); }
}
function bacaSumber_(ss, nama) {
  var sh = ss.getSheetByName(nama); if (!sh) return null;
  var v = sh.getDataRange().getValues(); if (v.length <= 1) return [];
  var h = v[0].map(String);
  return v.slice(1).filter(function (r) { return r.join('') !== ''; }).map(function (r) { var o = {}; h.forEach(function (k, i) { if (k) o[k] = keString_(r[i]); }); return o; });
}
function normalisasi_(tabel, r) {
  if (tabel === 'Pengguna' && r.no_hp) r.no_hp = CC.hp08(r.no_hp);
  if (tabel === 'Pengguna' && r.email) r.email = String(r.email).toLowerCase().trim();
  return r;
}

function migrasi_(sumber, dryRun) {
  var src = bukaSumber_(sumber), tgt = ss_(), lap = { mode: dryRun ? 'PINDAI (tidak menulis apa pun)' : 'JALANKAN', tabel: {} };
  Object.keys(CC.SKEMA).forEach(function (t) {
    var rows = bacaSumber_(src, t);
    if (rows === null) { lap.tabel[t] = 'tidak ada di sumber'; return; }
    var sh = tgt.getSheetByName(t), vals = sh.getDataRange().getValues(), head = vals[0].map(String), pk = head[0], ada = {};
    for (var i = 1; i < vals.length; i++) if (vals[i][0] !== '') ada[String(vals[i][0])] = 1;
    var baru = [], lewat = 0, lihat = {};
    rows.forEach(function (r) {
      var k = String(r[pk] == null ? '' : r[pk]);
      if (!k || ada[k] || lihat[k]) { lewat++; return; }
      lihat[k] = 1; r = normalisasi_(t, r);
      baru.push(head.map(function (h) { return r[h] !== undefined ? sel_(r[h]) : ''; }));
    });
    if (!dryRun && baru.length) {
      var mulai = sh.getLastRow() + 1, perlu = mulai + baru.length - 1;
      if (perlu > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), perlu - sh.getMaxRows() + 100);
      sh.getRange(mulai, 1, baru.length, head.length).setNumberFormat('@').setValues(baru);
    }
    lap.tabel[t] = { sumber: rows.length, ditambah: baru.length, dilewati: lewat };
  });
  if (!dryRun) {
    // sinkronkan penghitung nomor kwitansi & ID login agar tidak bentrok dengan data lama
    var maxSeq = {};
    (bacaSumber_(src, 'Pembayaran') || []).forEach(function (b) { var m = String(b.no_kwitansi || '').match(/^KW-(\d{4})-(\d{6})$/); if (m) maxSeq['SEQ_KWITANSI_' + m[1]] = Math.max(maxSeq['SEQ_KWITANSI_' + m[1]] || 0, +m[2]); });
    Object.keys(maxSeq).forEach(function (k) { if (Number(prop_(k, 0)) < maxSeq[k]) setProp_(k, maxSeq[k]); });
    flushProp_(); bersihkanCache();
    pasangEnv_(); kunci_(function () { CC.audit({ u: null }, 'migrasi', sumber, lap.tabel, 'Impor dari spreadsheet lama'); });
  }
  return lap;
}

function daftarAksiMigrasi_() {
  CC.daftar('migrasi.pindai', { roles: ['operator'], fn: function (ctx, p) { return migrasi_(p.sumber, true); } });
  CC.daftar('migrasi.jalankan', {
    roles: ['operator'],
    fn: function (ctx, p) {
      CC.wajib(p.konfirmasi === 'IMPOR', 'Ketik IMPOR untuk konfirmasi.', 'konfirmasi');
      try { cadangkan_('sebelum migrasi'); } catch (e) { }
      return migrasi_(p.sumber, false);
    }
  });
}
