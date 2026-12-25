/* Simulator Google Apps Script untuk uji di Node (gas-scale-turbo2 §6.1).
   - Menjalankan backend/*.gs apa adanya; SETIAP eksekusi memakai konteks VM baru (seperti GAS).
   - Layanan (Sheets, Drive, Cache, Properties, Mail, UrlFetch, Trigger) disimpan di luar konteks.
   - Menghitung getValues / setValues per eksekusi. CacheService membatasi 100 KB per nilai. */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function buatGAS(opsi) {
  opsi = opsi || {};
  const dirBackend = opsi.backend || path.resolve(__dirname, '../backend');
  const urut = fs.readdirSync(dirBackend).filter((f) => f.endsWith('.gs')).sort((a, b) => (a === 'Inti.gs' ? -1 : b === 'Inti.gs' ? 1 : a.localeCompare(b)));
  const kode = urut.map((f) => new vm.Script(fs.readFileSync(path.join(dirBackend, f), 'utf8'), { filename: f }));
  const S = { sheets: {}, files: {}, folders: {}, props: {}, cache: {}, triggers: [], mail: [], wa: [], log: [], baca: 0, tulis: 0, eksekusi: 0, nowOffset: 0, google: {}, googleFetch: 0, googleMati: false };
  let idN = 0; const idBaru = (p) => p + '_' + (++idN).toString(36) + crypto.randomBytes(4).toString('hex');

  /* ---------- Utilities ---------- */
  const bytes = (v, cs) => (Array.isArray(v) ? Buffer.from(v.map((b) => b & 255)) : Buffer.isBuffer(v) ? v : Buffer.from(String(v), 'utf8'));
  const signed = (buf) => Array.from(buf).map((b) => (b > 127 ? b - 256 : b));
  class Blob {
    constructor(data, mime, name) { this._b = bytes(data == null ? '' : data); this._m = mime || 'application/octet-stream'; this._n = name || ''; }
    getBytes() { return signed(this._b); } getDataAsString() { return this._b.toString('utf8'); } getContentType() { return this._m; }
    getName() { return this._n; } setName(n) { this._n = n; return this; } setContentType(m) { this._m = m; return this; }
    getAs(m) { return new Blob(this._b, m, this._n); } copyBlob() { return new Blob(this._b, this._m, this._n); }
  }
  const Utilities = {
    getUuid: () => crypto.randomUUID(),
    DigestAlgorithm: { SHA_256: 'sha256', MD5: 'md5' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (alg, v) => signed(crypto.createHash(alg).update(bytes(v)).digest()),
    computeHmacSha256Signature: (v, k) => signed(crypto.createHmac('sha256', bytes(k)).update(bytes(v)).digest()),
    base64Encode: (v) => bytes(v).toString('base64'),
    base64EncodeWebSafe: (v) => bytes(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64Decode: (s) => signed(Buffer.from(String(s), 'base64')),
    base64DecodeWebSafe: (s) => signed(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    newBlob: (d, m, n) => new Blob(d, m, n),
    formatDate: (d, tz, pola) => { const t = new Date(d.getTime() + 7 * 3600e3), p = (x) => String(x).padStart(2, '0'); return pola.replace('yyyy', t.getUTCFullYear()).replace('MM', p(t.getUTCMonth() + 1)).replace('dd', p(t.getUTCDate())).replace('HH', p(t.getUTCHours())).replace('mm', p(t.getUTCMinutes())).replace('ss', p(t.getUTCSeconds())); },
    sleep: () => { }
  };

  /* ---------- Sheets ---------- */
  function Sheet(ss, nama) { this.ss = ss; this.nama = nama; this.data = []; this.maxRows = 1000; this.maxCols = 26; }
  Sheet.prototype = {
    getName() { return this.nama; },
    getLastRow() { for (let r = this.data.length - 1; r >= 0; r--) if ((this.data[r] || []).some((v) => v !== '' && v != null)) return r + 1; return 0; },
    getLastColumn() { let m = 0; this.data.forEach((row) => { for (let c = row.length - 1; c >= 0; c--) if (row[c] !== '' && row[c] != null) { m = Math.max(m, c + 1); break; } }); return m; },
    getMaxRows() { return Math.max(this.maxRows, this.data.length); }, getMaxColumns() { return this.maxCols; },
    insertRowsAfter(after, n) { this.maxRows = this.getMaxRows() + n; },
    setFrozenRows() { }, getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); },
    getRange(r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); }, deleteRows() { }
  };
  function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype = {
    getValues() { S.baca++; const out = []; for (let i = 0; i < this.nr; i++) { const row = this.sh.data[this.r - 1 + i] || [], o = []; for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; o.push(v === undefined || v === null ? '' : v); } out.push(o); } return out; },
    setValues(vals) {
      S.tulis++;
      if (vals.length !== this.nr || vals.some((r) => r.length !== this.nc)) throw new Error('setValues: ukuran tidak cocok ' + vals.length + 'x' + (vals[0] || []).length + ' vs ' + this.nr + 'x' + this.nc);
      if (this.r - 1 + this.nr > this.sh.getMaxRows()) throw new Error('setValues melewati baris maksimum (' + this.sh.getMaxRows() + ')');
      vals.forEach((row, i) => { const rr = this.r - 1 + i; this.sh.data[rr] = this.sh.data[rr] || []; row.forEach((v, j) => { if (typeof v === 'string' && v.charAt(0) === "'") v = v.slice(1); if (v instanceof Date) throw new Error('Date tidak boleh ditulis (gunakan teks)'); this.sh.data[rr][this.c - 1 + j] = v; }); });
      return this;
    },
    setValue(v) { return this.setValues([[v]]); }, getValue() { return this.getValues()[0][0]; },
    setNumberFormat() { return this; }, setFontWeight() { return this; }, setBackground() { return this; }
  };
  function Spreadsheet(id, nama) { this.id = id; this.nama = nama; this.tabs = []; }
  Spreadsheet.prototype = {
    getId() { return this.id; }, getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }, getName() { return this.nama; },
    getSheetByName(n) { return this.tabs.find((t) => t.nama === n) || null; }, getSheets() { return this.tabs.slice(); },
    insertSheet(n) { const s = new Sheet(this, n); this.tabs.push(s); return s; }, getActiveSheet() { return this.tabs[0]; },
    deleteSheet(s) { this.tabs = this.tabs.filter((t) => t !== s); }, setSpreadsheetTimeZone() { }
  };
  const SpreadsheetApp = {
    create(nama) { const id = idBaru('SS'), ss = new Spreadsheet(id, nama); ss.insertSheet('Sheet1'); S.sheets[id] = ss; S.files[id] = { id, nama, folder: null, ss: true, dibuat: Date.now() }; return ss; },
    openById(id) { const ss = S.sheets[id]; if (!ss) throw new Error('Spreadsheet tidak ditemukan: ' + id); return ss; }
  };

  /* ---------- Drive ---------- */
  const iter = (arr) => { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] }; };
  function Folder(id) { this.id = id; }
  Folder.prototype = {
    getId() { return this.id; }, getName() { return S.folders[this.id].nama; }, isTrashed() { return !!S.folders[this.id].trash; },
    createFolder(n) { const id = idBaru('FD'); S.folders[id] = { nama: n, induk: this.id }; return new Folder(id); },
    getFoldersByName(n) { return iter(Object.keys(S.folders).filter((k) => S.folders[k].induk === this.id && S.folders[k].nama === n).map((k) => new Folder(k))); },
    createFile(blob) { const id = idBaru('FL'); S.files[id] = { id, nama: blob.getName(), folder: this.id, blob: blob.copyBlob(), dibuat: Date.now() }; return new File(id); },
    getFiles() { return iter(Object.keys(S.files).filter((k) => S.files[k].folder === this.id && !S.files[k].trash).map((k) => new File(k))); }
  };
  function File(id) { this.id = id; }
  File.prototype = {
    getId() { return this.id; }, getName() { return S.files[this.id].nama; }, getUrl() { return 'https://drive.google.com/file/d/' + this.id; },
    getBlob() { return S.files[this.id].blob.copyBlob(); }, setTrashed(v) { S.files[this.id].trash = v; return this; }, isTrashed() { return !!S.files[this.id].trash; },
    moveTo(f) { S.files[this.id].folder = f.getId(); return this; }, getDateCreated() { return new Date(S.files[this.id].dibuat); },
    makeCopy(nama, folder) {
      const src = S.files[this.id], id = idBaru(src.ss ? 'SS' : 'FL');
      S.files[id] = Object.assign({}, src, { id, nama, folder: folder ? folder.getId() : src.folder, dibuat: Date.now() });
      if (src.ss) { const lama = S.sheets[this.id], baru = new Spreadsheet(id, nama); lama.tabs.forEach((t) => { const s = baru.insertSheet(t.nama); s.data = JSON.parse(JSON.stringify(t.data)); s.maxRows = t.maxRows; }); S.sheets[id] = baru; }
      return new File(id);
    }
  };
  const DriveApp = {
    createFolder(n) { const id = idBaru('FD'); S.folders[id] = { nama: n, induk: null }; return new Folder(id); },
    getFolderById(id) { if (!S.folders[id]) throw new Error('Folder tidak ada'); return new Folder(id); },
    getFileById(id) { if (!S.files[id]) throw new Error('Berkas tidak ada: ' + id); return new File(id); }
  };

  /* ---------- Cache / Properties / Lock ---------- */
  const now = () => Date.now() + S.nowOffset;
  const ScriptCache = {
    get(k) { const e = S.cache[k]; if (!e || e.x < now()) return null; return e.v; },
    getAll(ks) { const o = {}; ks.forEach((k) => { const v = ScriptCache.get(k); if (v != null) o[k] = v; }); return o; },
    put(k, v, ttl) { if (String(v).length > 100 * 1024) throw new Error('Argumen terlalu besar: nilai cache > 100 KB'); S.cache[k] = { v: String(v), x: now() + (ttl || 600) * 1000 }; },
    putAll(m, ttl) { Object.keys(m).forEach((k) => ScriptCache.put(k, m[k], ttl)); }, remove(k) { delete S.cache[k]; }
  };
  const CacheService = { getScriptCache: () => ScriptCache };
  const Props = {
    getProperties: () => Object.assign({}, S.props), getProperty: (k) => (k in S.props ? S.props[k] : null),
    setProperty: (k, v) => { S.props[k] = String(v); return Props; }, setProperties: (o) => { Object.keys(o).forEach((k) => { S.props[k] = String(o[k]); }); return Props; },
    deleteProperty: (k) => { delete S.props[k]; return Props; }
  };
  const PropertiesService = { getScriptProperties: () => Props };
  const LockService = { getScriptLock: () => ({ tryLock: () => true, waitLock: () => { }, releaseLock: () => { }, hasLock: () => true }) };

  /* ---------- lain-lain ---------- */
  const ContentService = { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ _s: s, setMimeType() { return this; }, getContent() { return this._s; } }) };
  const MailApp = { sendEmail: (o) => { S.mail.push(o); }, getRemainingDailyQuota: () => 100 };
  // Tiruan tokeninfo Google: token yang didaftarkan lewat tokenGoogle() dibalas 200 + klaimnya, selain itu 400
  const jawab = (kode, o) => ({ getResponseCode: () => kode, getContentText: () => JSON.stringify(o) });
  const UrlFetchApp = {
    fetchAll: (reqs) => reqs.map((r) => { S.wa.push(r.payload); return jawab(200, { status: true, detail: 'success! message in queue' }); }),
    fetch: (u, r) => {
      if (String(u).indexOf('https://oauth2.googleapis.com/tokeninfo') === 0) {
        S.googleFetch++;
        if (S.googleMati) throw new Error('Address unavailable: oauth2.googleapis.com');
        const t = decodeURIComponent(String(u).split('id_token=')[1] || '');
        return S.google[t] ? jawab(200, S.google[t]) : jawab(400, { error: 'invalid_token', error_description: 'Invalid Value' });
      }
      return UrlFetchApp.fetchAll([r])[0];
    }
  };
  const trig = (fn) => { const t = { fn, getHandlerFunction: () => fn, getUniqueId: () => fn + S.triggers.length }; const ch = { timeBased: () => ch, everyMinutes: () => ch, everyDays: () => ch, atHour: () => ch, onMonthDay: () => ch, after: () => ch, everyHours: () => ch, create: () => { S.triggers.push(t); return t; } }; return ch; };
  const ScriptApp = { getProjectTriggers: () => S.triggers.slice(), newTrigger: trig, deleteTrigger: (t) => { S.triggers = S.triggers.filter((x) => x !== t); } };
  const Logger = { log: (s) => { S.log.push(String(s)); } };
  const konsol = { log: (s) => S.log.push(String(s)), warn: (s) => S.log.push('WARN ' + s), error: (s) => S.log.push('ERR ' + s) };
  const Session = { getScriptTimeZone: () => 'Asia/Jakarta' };

  function konteks() {
    const DateSim = class extends Date { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
    const ctx = { SpreadsheetApp, DriveApp, CacheService, PropertiesService, LockService, Utilities, ContentService, MailApp, UrlFetchApp, ScriptApp, Logger, Session, console: konsol, Date: DateSim, JSON, Math, Object, Array, String, Number, Error, RegExp, isNaN, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent, escape, unescape };
    vm.createContext(ctx);
    kode.forEach((s) => s.runInContext(ctx));
    return ctx;
  }
  function eks(fn) { S.eksekusi++; const ctx = konteks(); return fn(ctx); }

  return {
    S,
    post(action, payload, token) { return eks((ctx) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ action, payload: payload || {}, token }) } }).getContent())); },
    postMentah(body) { return eks((ctx) => JSON.parse(ctx.doPost({ postData: { contents: body } }).getContent())); },
    get(param) { return eks((ctx) => JSON.parse(ctx.doGet({ parameter: param || {} }).getContent())); },
    jalankan(nama) { return eks((ctx) => ctx[nama]()); },
    eval(js) { return eks((ctx) => vm.runInContext('pasangEnv_();' + js, ctx)); },
    ukur(label, fn, cetak) { const r0 = S.baca, w0 = S.tulis, e0 = S.eksekusi; const res = fn(); const u = { eksekusi: S.eksekusi - e0, baca: S.baca - r0, tulis: S.tulis - w0, cached: !!(res && res.cached) }; if (cetak !== false) console.log(('  ' + label).padEnd(52), JSON.stringify(u)); return { res, u }; },
    majukanWaktu(ms) { S.nowOffset += ms; },
    // ID token tiruan (3 bagian bertitik seperti JWT); klaim bawaan = token sah untuk client id di Script Properties
    tokenGoogle(klaim) {
      const t = 'eyJhbGciOiJSUzI1NiJ9.' + Buffer.from(JSON.stringify(klaim) + Math.random()).toString('base64url') + '.sig';
      S.google[t] = Object.assign({ iss: 'https://accounts.google.com', aud: S.props.GOOGLE_CLIENT_ID || '', email_verified: 'true', exp: String(Math.floor(now() / 1000) + 3600), sub: '1' + Math.floor(Math.random() * 1e12) }, klaim);
      return t;
    }
  };
}
module.exports = { buatGAS };
