/* Server uji: frontend statis (port 8080) + simulator GAS sebagai /exec (port 8099) dengan latensi buatan.
   Pakai: node tools/server-uji.js [latensi_ms]   → mencatat setiap aksi, jumlah baca Sheets, dan OPTIONS (preflight) */
const http = require('http'), fs = require('fs'), path = require('path');
const { buatGAS } = require('./sim-gas');
const LAT = +(process.argv[2] || 0), akarFE = path.resolve(__dirname, '../frontend');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff': 'font/woff', '.svg': 'image/svg+xml' };
const G = buatGAS(); G.jalankan('setupAppEnvironment'); G.jalankan('isiDataContoh');
const log = G.S.log.join('\n'), pin = (log.match(/PIN\s+: (\d{8})/) || [])[1], idOp = (log.match(/ID login : (OP-\d+)/) || [])[1];
const catatan = [];
http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split('?')[0]); let f = path.join(akarFE, p === '/' ? 'index.html' : p);
  if (!f.startsWith(akarFE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('404'); }
  let isi = fs.readFileSync(f);
  if (p === '/js/config.js' && process.env.API) isi = Buffer.from("window.CONFIG = { GAS_API_URL: 'http://localhost:8099/macros/s/UJI/exec' };");
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(isi);
}).listen(8080);
http.createServer((req, res) => {
  const hdr = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };
  if (req.method === 'OPTIONS') { catatan.push({ aksi: 'OPTIONS (preflight!)' }); res.writeHead(204, hdr); return res.end(); }
  let body = ''; req.on('data', (c) => body += c); req.on('end', () => {
    const r0 = G.S.baca, t0 = Date.now();
    let out;
    const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
    if (req.url.indexOf('__google') >= 0) out = { token: G.tokenGoogle(Object.assign({ email: q.email || '' }, q.aud ? { aud: q.aud } : {})) };   // ID token tiruan (GIS palsu di uji browser)
    else if (req.method === 'GET') out = G.get(q);
    else { out = G.postMentah(body); let a = ''; try { a = JSON.parse(body).action; } catch (e) { } catatan.push({ aksi: a, baca: G.S.baca - r0, ms: Date.now() - t0, cached: !!out.cached }); }
    if (req.url.indexOf('__log') >= 0) out = { catatan: catatan.splice(0), operator: { id: idOp, pin } };
    setTimeout(() => { res.writeHead(200, hdr); res.end(JSON.stringify(out)); }, /__log|__google/.test(req.url) ? 0 : LAT);
  });
}).listen(8099);
console.log('frontend http://localhost:8080  ·  GAS sim http://localhost:8099/macros/s/UJI/exec  ·  latensi ' + LAT + ' ms  ·  operator ' + idOp + ' / ' + pin);
