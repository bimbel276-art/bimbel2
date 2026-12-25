/* ==========================================================================
   PrivatKu · Inti server (REST API JSON murni untuk frontend GitHub Pages)
   Pola gas-scale-turbo2: tabel di memori + cache tabel berversi (L1) +
   cache respons per pengguna (L2) + tulis 1 setValues per blok + lock pendek.
   Kontrak: POST text/plain { action, token, payload } → { ok, data, error, ms, v, cached?, tokenBaru?, nq?, sesudah? }
   ========================================================================== */
var APP_VERSION = '1.1.1';

/* ---------- pintu masuk ---------- */
function doPost(e) {
  var t0 = Date.now(), req;
  try { req = JSON.parse(e.postData.contents); }
  catch (x) { return json_({ ok: false, error: { code: 'VALIDATION', message: 'Format permintaan tidak valid.' } }); }
  var res;
  try {
    if (req.action === 'batch') {                                         // maks. 10 aksi BACA dalam 1 eksekusi
      var calls = (req.payload && req.payload.calls) || [];
      res = { ok: true, data: calls.slice(0, 10).map(function (c) {
        var a = aksi_(c.action);
        if (!a || a.tulis) return { ok: false, error: { code: 'VALIDATION', message: 'Batch hanya untuk aksi baca.' } };
        return jalankan_({ action: c.action, token: req.token, payload: c.payload || {} });
      }) };
    } else {
      var sesudah = req.payload && req.payload._sesudah;
      if (sesudah) delete req.payload._sesudah;
      res = jalankan_(req);
      if (res.ok && sesudah) res.sesudah = bacaSesudah_(sesudah, res, req.token);
    }
  } catch (err) {
    console.error('doPost ' + (req && req.action) + ': ' + (err.stack || err.message));
    res = { ok: false, error: { code: 'SERVER', message: 'Terjadi kesalahan server. Coba lagi.' } };
  }
  res.ms = Date.now() - t0; res.v = APP_VERSION;
  if (_NQ > 0) res.nq = _NQ;
  if (res.ms > 5000) console.warn('LAMBAT ' + (req && req.action) + ' ' + res.ms + ' ms');
  return json_(res);
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.w) return json_({ ok: true, data: hangatkan_(String(p.w)) });     // ping ringan saat app dibuka
  if (p.ping !== undefined) return json_({ ok: true, data: { app: 'PrivatKu', versi: APP_VERSION, siap: !!prop_('SPREADSHEET_ID') } });
  return json_({ ok: true, data: { app: 'PrivatKu', versi: APP_VERSION } });
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function aksi_(nama) { pasangEnv_(); return CC.A[nama]; }

/* ---------- Script Properties: baca sekali, tulis sekali (gas-rahasia-script-properties) ---------- */
var PROPS = PropertiesService.getScriptProperties();
var _PROP = null, _PROP_UBAH = {};
function prop_(k, def) {
  if (!_PROP) _PROP = PROPS.getProperties();
  var v = _PROP[k];
  return v === undefined || v === null || v === '' ? (def === undefined ? '' : def) : v;
}
function setProp_(k, v) { if (!_PROP) _PROP = PROPS.getProperties(); _PROP[k] = String(v); _PROP_UBAH[k] = String(v); }
function flushProp_() { if (Object.keys(_PROP_UBAH).length) { PROPS.setProperties(_PROP_UBAH); _PROP_UBAH = {}; } }

/* ---------- CacheX: nilai besar dipecah 90 KB, kepala ditulis terakhir ---------- */
var CacheX = {
  SZ: 90000,
  c: function () { return CacheService.getScriptCache(); },
  get: function (key) {
    try {
      var c = this.c(), head = c.get(key); if (head == null) return null;
      if (head.indexOf('__chunks:') !== 0) return JSON.parse(head);
      var n = +head.slice(9), keys = []; for (var i = 0; i < n; i++) keys.push(key + '#' + i);
      var parts = c.getAll(keys), s = '';
      for (var j = 0; j < n; j++) { if (parts[keys[j]] == null) return null; s += parts[keys[j]]; }
      return JSON.parse(s);
    } catch (e) { return null; }
  },
  put: function (key, val, ttl) {
    try {
      var s = JSON.stringify(val), c = this.c();
      if (s.length <= this.SZ) { c.put(key, s, ttl); return true; }
      var n = Math.ceil(s.length / this.SZ); if (n > 30) return false;   // > ±2,7 MB: jangan di-cache
      var m = {}; for (var i = 0; i < n; i++) m[key + '#' + i] = s.substr(i * this.SZ, this.SZ);
      c.putAll(m, ttl); c.put(key, '__chunks:' + n, ttl); return true;
    } catch (e) { return false; }
  }
};
var _VERS = null;                                                         // versi per lingkup: 'tab_<nama>' dan 'data'
function versi_(lingkup) {
  if (!_VERS) { var raw = CacheService.getScriptCache().get('vers'); _VERS = raw ? JSON.parse(raw) : {}; }
  if (!_VERS[lingkup]) { _VERS[lingkup] = Utilities.getUuid().slice(0, 8); CacheService.getScriptCache().put('vers', JSON.stringify(_VERS), 21600); }
  return _VERS[lingkup];
}
function naikkanVersi_(lingkup) {
  var c = CacheService.getScriptCache(), raw = c.get('vers'); _VERS = raw ? JSON.parse(raw) : {};
  lingkup.forEach(function (s) { _VERS[s] = Utilities.getUuid().slice(0, 8); });
  c.put('vers', JSON.stringify(_VERS), 21600);
}
/** Jalankan manual setelah mengedit langsung di Google Sheets agar aplikasi membaca data terbaru. */
function bersihkanCache() { CacheService.getScriptCache().remove('vers'); _VERS = null; _DB = {}; Logger.log('✅ Cache dibersihkan.'); }

/* ---------- Mesin DB: tabel di memori + unit-of-work + cache tabel write-through (L1) ---------- */
var _SS = null, _DB = {}, _PEND = {}, _NQ = 0, _SEQ_N = 0;
function ss_() { if (!_SS) { var id = prop_('SPREADSHEET_ID'); if (!id) throw galat_('SERVER', 'Aplikasi belum di-setup. Jalankan setupAppEnvironment di editor Apps Script.'); _SS = SpreadsheetApp.openById(id); } return _SS; }
function sheet_(t) { var sh = ss_().getSheetByName(t); if (!sh) throw new Error('Tab "' + t + '" tidak ada. Jalankan setupAppEnvironment (aman diulang).'); return sh; }
function keString_(v) {
  if (v instanceof Date) {
    var tz = 'Asia/Jakarta', jam = Utilities.formatDate(v, tz, 'HH:mm:ss');
    return v.getFullYear() < 1901 ? jam.slice(0, 5) : Utilities.formatDate(v, tz, jam === '00:00:00' ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm:ss');
  }
  return v;
}
function muatTabel_(t) {
  if (_DB[t]) return _DB[t];
  var key = 't_' + t + '_' + versi_('tab_' + t), hit = CacheX.get(key);
  if (hit) { _DB[t] = tabelBaru_(hit.head, hit.rows); return _DB[t]; }
  var sh = sheet_(t), last = sh.getLastRow(), lastCol = Math.max(1, sh.getLastColumn());
  var head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  var vals = last > 1 ? sh.getRange(2, 1, last - 1, head.length).getValues() : [];
  var rows = vals.map(function (r) {
    var o = {}, kosong = true;
    head.forEach(function (h, j) { if (h) { o[h] = keString_(r[j]); if (o[h] !== '' && o[h] !== null) kosong = false; } });
    if (kosong) o.__kosong = true; return o;                               // baris kosong tetap disimpan agar indeks = nomor baris
  });
  _DB[t] = tabelBaru_(head, rows);
  CacheX.put(key, { head: head, rows: rows }, 3600);
  return _DB[t];
}
function tabelBaru_(head, rows) { return { head: head, pk: head[0], rows: rows, n0: rows.length, idx: null, ver: Utilities.getUuid().slice(0, 6), ubah: 0, hidup: null }; }
function indeks_(t) {
  var d = muatTabel_(t);
  if (!d.idx || d.idxN !== d.rows.length) { d.idx = {}; d.rows.forEach(function (r, i) { if (!r.__kosong && r[d.pk] !== '' && r[d.pk] != null) d.idx[r[d.pk]] = i; }); d.idxN = d.rows.length; }
  return d.idx;
}
function sel_(v) {                                                        // anti formula injection
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') v = JSON.stringify(v);
  if (typeof v === 'string' && /^[=+\-@]/.test(v) && !/^-?\d/.test(v)) v = "'" + v;
  return v;
}
var DB = {
  all: function (t) { var d = muatTabel_(t); if (!d.hidup || d.hidupV !== d.ubah) { d.hidup = d.rows.filter(function (r) { return !r.__kosong; }); d.hidupV = d.ubah; } return d.hidup; },
  get: function (t, id) { var i = indeks_(t)[id]; return i === undefined ? null : muatTabel_(t).rows[i]; },
  versi: function (t) { var d = muatTabel_(t); return d.ver + ':' + d.ubah; },
  insert: function (t, rows) {
    var d = muatTabel_(t), p = _PEND[t] = _PEND[t] || { tambah: [], ubah: {} };
    rows.forEach(function (r) { d.rows.push(r); p.tambah.push(r); if (d.idx) d.idx[r[d.pk]] = d.rows.length - 1; });
    d.idxN = d.rows.length; d.ubah++;
  },
  update: function (t, id, patch) {
    var d = muatTabel_(t), i = indeks_(t)[id];
    if (i === undefined) throw new Error('Baris ' + id + ' tidak ada di ' + t + '.');
    Object.keys(patch).forEach(function (k) { d.rows[i][k] = patch[k]; });
    var p = _PEND[t] = _PEND[t] || { tambah: [], ubah: {} };
    if (i < d.n0) p.ubah[i] = 1;
    d.ubah++;
  },
  hapus: function (t, id) {                                                // kosongkan baris (indeks tetap = nomor baris)
    var d = muatTabel_(t), i = indeks_(t)[id];
    if (i === undefined) return;
    var r = d.rows[i]; d.head.forEach(function (h) { if (h) r[h] = ''; }); r.__kosong = true;
    delete d.idx[id];
    var p = _PEND[t] = _PEND[t] || { tambah: [], ubah: {} };
    if (i < d.n0) p.ubah[i] = 1;
    d.ubah++;
  }
};
function flush_() {
  var ubahTab = [];
  Object.keys(_PEND).forEach(function (t) {
    var p = _PEND[t], d = _DB[t], sh = sheet_(t), head = d.head;
    var baris = function (r) { return head.map(function (c) { return c ? sel_(r[c]) : ''; }); };
    var idx = Object.keys(p.ubah).map(Number).sort(function (a, b) { return a - b; }), i = 0;
    while (i < idx.length) {                                               // baris bersebelahan → 1 setValues per blok
      var a = idx[i], b = a;
      while (i + 1 < idx.length && idx[i + 1] - b <= 1) { i++; b = idx[i]; }
      sh.getRange(a + 2, 1, b - a + 1, head.length).setValues(d.rows.slice(a, b + 1).map(baris));
      i++;
    }
    if (p.tambah.length) {                                                 // semua baris baru: 1 setValues
      var mulai = d.n0 + 2, perlu = mulai + p.tambah.length - 1, maks = sh.getMaxRows();
      if (perlu > maks) sh.insertRowsAfter(maks, perlu - maks + 200);
      sh.getRange(mulai, 1, p.tambah.length, head.length).setValues(p.tambah.map(baris));
      d.n0 = d.rows.length;
    }
    ubahTab.push(t);
  });
  if (ubahTab.length) {
    naikkanVersi_(ubahTab.map(function (t) { return 'tab_' + t; }).concat(['data']));
    ubahTab.forEach(function (t) { var d = _DB[t]; CacheX.put('t_' + t + '_' + versi_('tab_' + t), { head: d.head, rows: d.rows }, 3600); });
  }
  _PEND = {};
  flushProp_();
}

/* ---------- lock pendek: hanya untuk aksi TULIS ---------- */
function kunci_(fn) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw galat_('SERVER_BUSY', 'Server sedang sibuk. Mencoba ulang otomatis…');
  try { flushProp_(); _DB = {}; _VERS = null; _PROP = null; var r = fn(); flush_(); return r; }   // baca versi TERBARU di dalam kunci
  catch (e) { _PEND = {}; _DB = {}; _PROP_UBAH = {}; throw e; }                     // gagal = tidak ada yang tertulis
  finally { l.releaseLock(); }
}
function galat_(code, message) { var e = new Error(message); e.code = code; return e; }

/* ---------- cache respons per pengguna (L2), kunci memuat versi 'data' ---------- */
var CACHE_AKSI = { 'auth.boot': 1, 'dash.data': 1, 'kelas.struktur': 1, 'kelas.episode': 1, 'dok.list': 1, 'tes.list': 1, 'tes.soal': 1, 'soal.list': 1, 'hasil.detail': 1, 'hasil.list': 1, 'analitik.siswa': 1, 'analitik.kelas': 1, 'jadwal.list': 1, 'tagihan.saya': 1, 'tagihan.admin': 1, 'bayar.antrean': 1, 'potongan.list': 1, 'tagihan.rekap': 1, 'akun.list': 1, 'kwitansi.data': 1, 'sistem.ringkasan': 1, 'pengaturan.ambil': 1, 'audit.list': 1, 'notif.daftar': 1 };
function jalankan_(req) {
  pasangEnv_();
  var a = CC.A[req.action], p = req.payload || {}, kunci = null, sesi = {};
  if (a && !a.tulis && CACHE_AKSI[req.action] && !p._fresh) {
    var uid = 'publik';
    if (!a.publik) { var u = CC.verifikasiToken(req.token, sesi); if (!u) return CC.handle(req); uid = u.id; }
    kunci = 'r_' + versi_('data') + '_' + uid + '_' + req.action + '_' + hashPendek_(JSON.stringify(p));
    var hit = CacheX.get(kunci);
    if (hit) { hit.cached = true; if (sesi.tokenBaru) hit.tokenBaru = sesi.tokenBaru; return hit; }
  }
  delete p._fresh;
  var res = CC.handle(req);
  if (kunci && res.ok) { var s = {}; Object.keys(res).forEach(function (k) { if (k !== 'tokenBaru') s[k] = res[k]; }); CacheX.put(kunci, s, 300); }
  if (Object.keys(_PEND).length || Object.keys(_PROP_UBAH).length) kunciDanFlush_();
  return res;
}
function kunciDanFlush_() { var l = LockService.getScriptLock(); if (!l.tryLock(15000)) return; try { flush_(); } finally { l.releaseLock(); } }
function hashPendek_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8)).slice(0, 16); }

/* ---------- tulis + baca dalam satu eksekusi (_sesudah) ---------- */
function bacaSesudah_(daftar, res, tokenAwal) {
  var token = res.tokenBaru || (res.data && res.data.token) || tokenAwal;
  return (daftar || []).slice(0, 6).map(function (c) {
    var a = aksi_(c[0]);
    if (!a || a.tulis) return { ok: false, error: { code: 'VALIDATION', message: '_sesudah hanya untuk aksi baca.' } };
    return jalankan_({ action: c[0], token: token, payload: isiPlaceholder_(c[1] || {}, res.data) });
  });
}
// '$data.id_hasil' → nilai dari respons tulis (mis. buka hasil tes yang baru dikirim dalam eksekusi yang sama)
function isiPlaceholder_(p, data) {
  var o = {}; Object.keys(p).forEach(function (k) { var v = p[k]; o[k] = typeof v === 'string' && v.indexOf('$data.') === 0 && data ? data[v.slice(6)] : v; }); return o;
}

/* ---------- adaptor CC.env untuk server ---------- */
var _ENV_SIAP = false;
function pasangEnv_() {
  if (_ENV_SIAP) return;
  _ENV_SIAP = true;
  CC.env = {
    db: DB,
    now: function () { return new Date(); },
    uuid: function () { return Utilities.getUuid(); },
    log: function (s) { console.log(s); },
    lock: kunci_,
    prop: function (k) { return prop_(k); },
    setProp: function (k, v) { setProp_(k, v); },
    seq: function (nama) { var k = 'SEQ_' + nama, n = Number(prop_(k, 0)) + 1; setProp_(k, n); return n; },
    antre: function () { _NQ++; setProp_('ANTRIAN_ADA', '1'); },
    b64enc: function (s) { return Utilities.base64EncodeWebSafe(s, Utilities.Charset.UTF_8).replace(/=+$/, ''); },
    b64dec: function (s) { while (s.length % 4) s += '='; return Utilities.newBlob(Utilities.base64DecodeWebSafe(s)).getDataAsString('UTF-8'); },
    hmac: function (data, kunci) {
      var key;
      if (kunci === 'sesi') key = rahasiaWajib_('SESSION_SECRET');
      else if (kunci === 'sesi_lama') { key = prop_('SESSION_SECRET_LAMA'); if (!key || Number(prop_('SESSION_SECRET_LAMA_SAMPAI', 0)) < Date.now()) return null; }
      else if (kunci === 'qr') key = rahasiaWajib_('QR_SECRET');
      else throw new Error('Kunci HMAC tidak dikenal.');
      return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(data, key, Utilities.Charset.UTF_8)).replace(/=+$/, '');
    },
    hashPin: function (pin, salt) {                                        // SHA-256 HMAC iteratif + salt
      var h = String(pin);
      for (var i = 0; i < 200; i++) h = Utilities.base64Encode(Utilities.computeHmacSha256Signature(h + salt, String(salt), Utilities.Charset.UTF_8));
      return h;
    },
    simpanBerkas: function (o) {
      var folder = DriveApp.getFolderById(idFolder_(o.folder));
      var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(String(o.base64).replace(/^data:[^,]+,/, '')), o.mime, o.nama));
      return f.getId();
    },
    ambilBerkas: function (id) {
      if (!id) throw galat_('VALIDATION', 'Berkas tidak tersedia.');
      var f; try { f = DriveApp.getFileById(id); } catch (e) { throw galat_('VALIDATION', 'Berkas tidak ditemukan di Drive (mungkin sudah dihapus).'); }
      var b = f.getBlob(); return { nama: f.getName(), mime: b.getContentType(), base64: Utilities.base64Encode(b.getBytes()) };
    },
    hapusBerkas: function (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { } },
    // ID token Google diperiksa oleh Google sendiri (tanda tangan + masa berlaku); aud/iss/email dicek di logika
    verifikasiGoogle: function (idToken) {
      var r;
      try { r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true }); }
      catch (e) { throw galat_('SERVER_BUSY', 'Tidak bisa menghubungi Google. Mencoba ulang…'); }
      if (r.getResponseCode() !== 200) return null;
      try { return JSON.parse(r.getContentText()); } catch (e) { return null; }
    },
    berkasContoh: function (nama, judul, baris) {
      var html = '<div style="font-family:Arial;padding:24px"><h2>' + CC.esc(judul) + '</h2>' + baris.map(function (b) { return '<p style="font-size:14px">' + CC.esc(b) + '</p>'; }).join('') + '<p style="color:#888;font-size:11px">Contoh dokumen PrivatKu</p></div>';
      var pdf = Utilities.newBlob(html, 'text/html', 'x.html').getAs('application/pdf').setName(nama);
      var f = DriveApp.getFolderById(idFolder_('DOKUMEN')).createFile(pdf);
      return { id: f.getId(), ukuran: pdf.getBytes().length };
    }
  };
  daftarAksiNotif_();      // Notifikasi.gs
  daftarAksiSistem_();     // Setup.gs
  daftarAksiMigrasi_();    // Migrasi.gs
}
function rahasiaWajib_(k) { var v = prop_(k); if (!v) throw galat_('SERVER', 'Rahasia ' + k + ' belum dibuat. Jalankan setupAppEnvironment.'); return v; }
function idFolder_(nama) { var id = prop_('FOLDER_' + nama); if (!id) throw galat_('SERVER', 'Folder ' + nama + ' belum ada. Jalankan setupAppEnvironment.'); return id; }

/* ---------- hangatkan: isi L1 tabel yang dipakai boot & beranda ---------- */
function hangatkan_(lingkup) {
  var c = CacheService.getScriptCache(), flag = 'warm_' + lingkup;
  if (c.get(flag)) return 'lewati';
  c.put(flag, '1', lingkup === 'tick' ? 50 : 60);
  if (!prop_('SPREADSHEET_ID')) return 'belum-setup';
  pasangEnv_();
  ['Pengguna', 'Siswa', 'Paket_Les', 'Pengaturan', 'Mapel_Bab', 'Episode', 'Progres_Episode', 'Tagihan', 'Jadwal', 'Hasil_Tes', 'Tes', 'Soal', 'Dokumen'].forEach(function (t) { try { muatTabel_(t); } catch (e) { } });
  return 'ok';
}
