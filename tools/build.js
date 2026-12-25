/* Salin logika bersama (shared/*.js) ke backend (.gs) dan frontend (js/).
   Pakai: node tools/build.js
   - backend/Logika_XX_Nama.gs  : semua berkas shared
   - frontend/js/bersama/       : 00-inti, 80-qr, 85-kwitansi (dipakai aplikasi produksi)
   - frontend/js/logika/        : sisanya (hanya dimuat di mode demo) */
const fs = require('fs'), path = require('path');
const akar = path.resolve(__dirname, '..'), src = path.join(akar, 'shared');
const BERSAMA = ['00-inti.js', '80-qr.js', '85-kwitansi.js'];
const kap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
fs.readdirSync(path.join(akar, 'backend')).filter((f) => /^Logika_.*\.gs$/.test(f)).forEach((f) => fs.unlinkSync(path.join(akar, 'backend', f)));
['bersama', 'logika'].forEach((d) => { const p = path.join(akar, 'frontend/js', d); fs.mkdirSync(p, { recursive: true }); fs.readdirSync(p).forEach((f) => fs.unlinkSync(path.join(p, f))); });
const daftar = fs.readdirSync(src).filter((f) => /^\d\d-.*\.js$/.test(f)).sort();
daftar.forEach((f) => {
  const isi = fs.readFileSync(path.join(src, f), 'utf8');
  const m = f.match(/^(\d\d)-(.*)\.js$/), nama = 'Logika_' + m[1] + '_' + kap(m[2]) + '.gs';
  fs.writeFileSync(path.join(akar, 'backend', nama), '// DIBUAT OTOMATIS dari shared/' + f + ' — edit sumbernya lalu jalankan: node tools/build.js\n' + isi);
  fs.writeFileSync(path.join(akar, 'frontend/js', BERSAMA.includes(f) ? 'bersama' : 'logika', f), isi);
});
console.log('build: ' + daftar.length + ' berkas logika → backend/*.gs + frontend/js/{bersama,logika}');
