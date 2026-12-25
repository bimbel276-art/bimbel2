/* ==========================================================================
   PrivatKu · Setup, migrasi skema, cadangan & pemulihan, akses darurat Operator
   Jalankan setupAppEnvironment() SEKALI dari editor (aman diulang / idempoten):
   folder Drive, spreadsheet, tab + kolom, pengaturan bawaan, rahasia, Operator
   pertama (PIN 8 digit tampil SEKALI di log), paket contoh, dan pemicu.
   ========================================================================== */

// (Opsional) isi sebelum setup agar Operator pertama bisa masuk dengan nomor HP.
var OPERATOR_AWAL = { nama: 'Operator', no_hp: '' };

// Nama instalasi: dipakai untuk folder Drive, spreadsheet, dan berkas cadangan.
// Bedakan bila ada lebih dari satu instalasi di akun Google yang sama.
var NAMA_INSTALASI = 'bimbel2';
var FOLDER_NAMA = { DOKUMEN: 'Dokumen', BUKTI: 'Bukti_Transfer', JAWABAN: 'Jawaban_Tulisan', KWITANSI: 'Kwitansi', CADANGAN: 'Cadangan' };

function setupAppEnvironment() {
  Logger.log('🚀 Memulai setup PrivatKu v' + APP_VERSION + ' (' + NAMA_INSTALASI + ') …');
  // 1) folder Drive
  var root = folderAda_(prop_('FOLDER_ROOT'));
  if (!root) { root = DriveApp.createFolder(NAMA_INSTALASI); setProp_('FOLDER_ROOT', root.getId()); Logger.log('📁 Folder dibuat: ' + NAMA_INSTALASI); }
  Object.keys(FOLDER_NAMA).forEach(function (k) {
    if (folderAda_(prop_('FOLDER_' + k))) return;
    var it = root.getFoldersByName(FOLDER_NAMA[k]), f = it.hasNext() ? it.next() : root.createFolder(FOLDER_NAMA[k]);
    setProp_('FOLDER_' + k, f.getId());
  });
  flushProp_();
  // 2) spreadsheet database
  var ss = null;
  if (prop_('SPREADSHEET_ID')) { try { ss = SpreadsheetApp.openById(prop_('SPREADSHEET_ID')); } catch (e) { ss = null; } }
  if (!ss) {
    ss = SpreadsheetApp.create(NAMA_INSTALASI + ' — Database');
    DriveApp.getFileById(ss.getId()).moveTo(root);
    ss.setSpreadsheetTimeZone('Asia/Jakarta');
    setProp_('SPREADSHEET_ID', ss.getId()); flushProp_();
    Logger.log('🗃️ Spreadsheet dibuat: ' + ss.getUrl());
  }
  _SS = ss;
  // 3) tab & kolom (migrasi skema non-destruktif)
  var lap = pastikanSkema_(ss);
  Logger.log('🧱 Skema: ' + lap.join(' · '));
  // 4) rahasia (dibangkitkan sekali, tidak pernah ditimpa)
  if (!prop_('SESSION_SECRET')) setProp_('SESSION_SECRET', acak_(64));
  if (!prop_('QR_SECRET')) setProp_('QR_SECRET', acak_(48));
  flushProp_();
  bersihkanCache();
  pasangEnv_();
  // 5) pengaturan bawaan, paket contoh, Operator pertama
  var info = kunci_(function () {
    var ada = CC.peta('Pengaturan', 'kunci'), baru = [];
    Object.keys(CC.DEFAULT_SET).forEach(function (k) { if (!ada[k]) baru.push({ kunci: k, nilai: CC.DEFAULT_SET[k][0], keterangan: CC.DEFAULT_SET[k][1] }); });
    if (baru.length) DB.insert('Pengaturan', baru);
    if (!DB.all('Paket_Les').length) DB.insert('Paket_Les', [{ id: 'PKT-REG8', nama: 'Reguler 8x', jumlah_pertemuan_per_bulan: 8, harga_bulanan: 425000, aktif: 'ya', keterangan: '2x seminggu · 90 menit' }]);
    var op = DB.all('Pengguna').filter(function (u) { return u.peran === 'operator' && u.status === 'aktif'; })[0], out = { pengaturan_baru: baru.length };
    if (!op) {
      var b = CC.buatPengguna({ u: null }, { nama: OPERATOR_AWAL.nama || 'Operator', no_hp: OPERATOR_AWAL.no_hp || '', peran: 'operator' });
      out.operator = { id_login: b.row.id_login, no_hp: b.row.no_hp, pin: b.pin };
      CC.audit({ u: null }, 'setup', 'operator', { id_login: b.row.id_login }, 'Operator pertama dibuat oleh skrip setup');
    }
    return out;
  });
  // 6) pemicu
  try { pasangPemicu(); } catch (e) { Logger.log('⚠️ Pemicu gagal dipasang: ' + e.message + ' (jalankan pasangPemicu manual)'); }
  if (info.operator) {
    Logger.log('🔐 OPERATOR PERTAMA (catat sekarang — hanya tampil sekali di log ini)');
    Logger.log('   ID login : ' + info.operator.id_login + (info.operator.no_hp ? '  (atau nomor HP ' + info.operator.no_hp + ')' : ''));
    Logger.log('   PIN      : ' + info.operator.pin);
    Logger.log('   Lupa? Jalankan resetPinOperator untuk membuat PIN baru.');
  } else Logger.log('👤 Operator sudah ada — tidak dibuat ulang.');
  Logger.log('🌐 Spreadsheet: ' + ss.getUrl());
  Logger.log('✅ Setup selesai');
}

function folderAda_(id) { if (!id) return null; try { var f = DriveApp.getFolderById(id); return f.isTrashed() ? null : f; } catch (e) { return null; } }

// Buat tab yang belum ada dan tambah kolom baru di AKHIR. Tidak pernah menghapus kolom/data.
function pastikanSkema_(ss) {
  var lap = [];
  Object.keys(CC.SKEMA).forEach(function (t) {
    var kolom = CC.SKEMA[t], sh = ss.getSheetByName(t);
    if (!sh) {
      sh = ss.insertSheet(t);
      sh.getRange(1, 1, 1, kolom.length).setValues([kolom]);
      lap.push('+' + t);
    } else {
      var head = sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String).filter(String);
      var kurang = kolom.filter(function (k) { return head.indexOf(k) < 0; });
      if (kurang.length) { sh.getRange(1, head.length + 1, 1, kurang.length).setValues([kurang]); lap.push(t + '+' + kurang.length + ' kolom'); }
    }
    var n = sh.getLastColumn();
    sh.getRange(1, 1, 1, n).setFontWeight('bold').setBackground('#CFE8DF');
    sh.setFrozenRows(1);
    sh.getRange(2, 1, Math.max(1, sh.getMaxRows() - 1), n).setNumberFormat('@');   // teks murni: nol di depan HP & periode tetap utuh
  });
  ['Sheet1', 'Lembar1', 'Sheet 1'].forEach(function (nm) { var s = ss.getSheetByName(nm); if (s && ss.getSheets().length > 1 && s.getLastRow() === 0) ss.deleteSheet(s); });
  return lap.length ? lap : ['sudah lengkap'];
}

function acak_(n) {
  var huruf = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', s = '';
  while (s.length < n) Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Date.now()).forEach(function (b) { if (s.length < n) s += huruf[(b & 0xff) % huruf.length]; });
  return s;
}

/** Buat PIN baru untuk Operator (akses darurat bila PIN hilang). PIN tampil sekali di log. */
function resetPinOperator() {
  pasangEnv_();
  var h = kunci_(function () {
    var op = DB.all('Pengguna').filter(function (u) { return u.peran === 'operator'; })[0];
    if (!op) throw new Error('Belum ada Operator. Jalankan setupAppEnvironment.');
    var pin = CC.pinAcak(8), salt = CC.saltBaru();
    DB.update('Pengguna', op.id, { salt: salt, pin_hash: CC.env.hashPin(pin, salt), status: 'aktif', gagal_login: 0, kunci_sampai: '', diubah_pada: CC.sekarang() });
    CC.cabutSesi(op.id);
    CC.audit({ u: null }, 'akun.reset_pin', op.id, { nama: op.nama }, 'Reset darurat dari editor Apps Script');
    return { id_login: op.id_login, pin: pin };
  });
  Logger.log('🔐 PIN Operator baru — ID: ' + h.id_login + ' · PIN: ' + h.pin + ' (catat sekarang)');
}

/** Rotasi kunci HMAC sesi (PRD 8.4: tiap 6 bulan). Kunci lama tetap diterima 30 hari. */
function rotasiKunciHMAC() {
  setProp_('SESSION_SECRET_LAMA', prop_('SESSION_SECRET'));
  setProp_('SESSION_SECRET_LAMA_SAMPAI', String(Date.now() + 30 * 864e5));
  setProp_('SESSION_SECRET', acak_(64));
  setProp_('ROTASI_TERAKHIR', CC.fmt(Date.now())); flushProp_();
  Logger.log('✅ Kunci HMAC dirotasi. Sesi lama tetap berlaku 30 hari lalu diperbarui otomatis.');
}

/** Isi materi contoh (paket, kurikulum, bank soal, tes, 4 PDF contoh). Tanpa akun demo. */
function isiDataContoh() {
  pasangEnv_();
  var h = kunci_(function () {
    if (DB.all('Mapel_Bab').length) throw new Error('Kurikulum sudah berisi data. Data contoh hanya untuk database kosong.');
    return CC.isiContoh({ akunDemo: false });
  });
  Logger.log('✅ Data contoh dimasukkan: ' + JSON.stringify(h));
}

/* ---------- cadangan & pemulihan (salinan Spreadsheet) ---------- */
function cadangkan_(catatan) {
  var f = DriveApp.getFileById(prop_('SPREADSHEET_ID'));
  var salinan = f.makeCopy('Cadangan ' + NAMA_INSTALASI + ' ' + CC.fmt(Date.now(), 'yyyy-MM-dd HH.mm') + (catatan ? ' (' + catatan + ')' : ''), DriveApp.getFolderById(idFolder_('CADANGAN')));
  setProp_('CADANGAN_TERAKHIR', CC.sekarang()); flushProp_();
  // simpan 12 cadangan otomatis terakhir
  var it = DriveApp.getFolderById(idFolder_('CADANGAN')).getFiles(), daftar = [];
  while (it.hasNext()) { var x = it.next(); if (x.getName().indexOf('otomatis') >= 0) daftar.push(x); }
  daftar.sort(function (a, b) { return b.getDateCreated() - a.getDateCreated(); }).slice(12).forEach(function (x) { x.setTrashed(true); });
  return { id: salinan.getId(), nama: salinan.getName() };
}
function cadangkanSekarang() { Logger.log('✅ Cadangan: ' + JSON.stringify(cadangkan_('manual'))); }

function daftarAksiSistem_() {
  CC.daftar('sistem.cadangan', {
    roles: ['operator'],
    fn: function () {
      var it = DriveApp.getFolderById(idFolder_('CADANGAN')).getFiles(), out = [];
      while (it.hasNext()) { var f = it.next(); out.push({ id: f.getId(), nama: f.getName(), dibuat: CC.fmt(f.getDateCreated().getTime()), url: f.getUrl() }); }
      return { cadangan: CC.urut(out, function (x) { return x.dibuat; }, true).slice(0, 30), aktif: prop_('SPREADSHEET_ID'), url_aktif: 'https://docs.google.com/spreadsheets/d/' + prop_('SPREADSHEET_ID') };
    }
  });
  CC.daftar('sistem.cadangkan', {
    roles: ['operator'],
    fn: function (ctx, p) { var h = cadangkan_(CC.teks(p.catatan, 40) || 'manual'); kunci_(function () { CC.audit(ctx, 'sistem.cadangkan', h.id, { nama: h.nama }, p.catatan); }); return h; }
  });
  CC.daftar('sistem.pulihkan', {
    roles: ['operator'],
    fn: function (ctx, p) {
      CC.wajib(CC.teks(p.alasan).length >= 5, 'Tulis alasan pemulihan (dicatat di log audit).', 'alasan');
      CC.wajib(p.konfirmasi === 'PULIHKAN', 'Ketik PULIHKAN untuk konfirmasi.', 'konfirmasi');
      var sumber; try { sumber = DriveApp.getFileById(p.id); } catch (e) { throw CC.galat('VALIDATION', 'Berkas cadangan tidak ditemukan.'); }
      var lama = prop_('SPREADSHEET_ID'), pengaman = cadangkan_('sebelum pemulihan');
      var baru = sumber.makeCopy(NAMA_INSTALASI + ' — Database (dipulihkan ' + CC.fmt(Date.now(), 'yyyy-MM-dd HH.mm') + ')', DriveApp.getFolderById(prop_('FOLDER_ROOT')));
      setProp_('SPREADSHEET_ID', baru.getId()); setProp_('SPREADSHEET_SEBELUMNYA', lama); flushProp_();
      _SS = null; bersihkanCache(); pastikanSkema_(SpreadsheetApp.openById(baru.getId()));
      kunci_(function () { CC.audit(ctx, 'sistem.pulihkan', baru.getId(), { dari_cadangan: sumber.getName(), db_lama: lama, pengaman: pengaman.nama }, p.alasan); });
      return { id: baru.getId(), dari: sumber.getName(), pengaman: pengaman.nama };
    }
  });
  CC.daftar('sistem.pemicu', {
    roles: ['operator'],
    fn: function (ctx, p) {
      if (p.pasang) { pasangPemicu(); kunci_(function () { CC.audit(ctx, 'sistem.pemicu.pasang', '', null, p.alasan); }); }
      if (p.terbit) {
        CC.wajib(CC.periodeValid(p.terbit), 'Periode tidak valid.');
        terbitBertahap_(p.terbit, true);
      }
      if (p.harian) pemicuHarian();
      return { pemicu: statusPemicu_(), ringkas: CC.ringkasanSistem().pemicu };
    }
  });
}
