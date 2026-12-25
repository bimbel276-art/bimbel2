/* Uji backend di simulator GAS: alur lengkap + hitung baca/tulis Sheets (turbo2 §6.1).
   Pakai: node uji/uji-backend.js */
const { buatGAS } = require('../tools/sim-gas');
const assert = require('assert');
const G = buatGAS();
let lulus = 0;
const ok = (kondisi, pesan) => { assert(kondisi, pesan); lulus++; };
const pos = (a, p, t) => { const r = G.post(a, p, t); if (!r.ok) throw new Error(a + ' gagal: ' + JSON.stringify(r.error)); return r; };
const gagal = (a, p, t, code) => { const r = G.post(a, p, t); ok(!r.ok && (!code || r.error.code === code), a + ' seharusnya gagal ' + (code || '') + ', dapat ' + JSON.stringify(r.error || r.data)); return r; };

console.log('▶ Setup');
G.jalankan('setupAppEnvironment');
const log = G.S.log.join('\n');
ok(/✅ Setup selesai/.test(log), 'setup selesai');
const pinOp = log.match(/PIN\s+: (\d{8})/)[1], idOp = log.match(/ID login : (OP-\d+)/)[1];
ok(G.S.props.SESSION_SECRET && G.S.props.SESSION_SECRET.length === 64, 'SESSION_SECRET dibuat');
ok(G.S.triggers.length === 3, 'tiga pemicu terpasang');
G.jalankan('setupAppEnvironment');                                          // idempoten
ok(G.S.log.join('\n').match(/Operator sudah ada/), 'setup kedua tidak membuat operator baru');
ok(G.S.triggers.length === 3, 'pemicu tidak dobel');
ok(G.get({ ping: '' }).data.siap === true, 'ping siap');

console.log('▶ Login & keamanan');
gagal('auth.login', { login: idOp, pin: '00000000' }, null, 'AUTH_FAILED');
const L = G.ukur('login operator + boot (_sesudah)', () => G.post('auth.login', { login: idOp, pin: pinOp, _sesudah: [['auth.boot', {}], ['dash.data', {}]] }));
ok(L.res.ok && L.res.sesudah[0].ok && L.res.sesudah[1].ok, 'login + boot + dash dalam 1 panggilan');
const tOp = L.res.data.token;
ok(L.res.sesudah[0].data.me.peran === 'operator', 'boot peran operator');
gagal('auth.boot', {}, tOp + 'x', 'AUTH_REQUIRED');
gagal('auth.boot', {}, 'abc.def', 'AUTH_REQUIRED');
G.ukur('boot (cache dingin per pengguna)', () => G.post('auth.boot', {}, tOp));
const b2 = G.ukur('boot diulang (L2)', () => G.post('auth.boot', {}, tOp));
ok(b2.u.baca === 0 && b2.res.cached, 'boot ulang 0 baca & cached');

console.log('▶ Akun');
const adm = pos('akun.simpan', { peran: 'admin', nama: 'Kak Rina', no_hp: '+62 811-2222-333', email: 'rina@contoh.id' }, tOp).data;
ok(adm.pin[0].pin.length === 6 && adm.pin[0].no_hp === '08112222333', 'admin dibuat, HP dinormalisasi 08…');
const tAd = pos('auth.login', { login: '628112222333', pin: adm.pin[0].pin }).data.token;
gagal('akun.simpan', { peran: 'admin', nama: 'X', no_hp: '0811999888' }, tAd);                         // admin tak boleh buat admin
gagal('akun.simpan', { peran: 'murid', nama: 'Y', no_hp: '08112222333' }, tAd, 'VALIDATION');           // HP bentrok
gagal('akun.simpan', { peran: 'murid', nama: 'Y', no_hp: '12345' }, tAd, 'VALIDATION');                 // HP tidak valid
const paket = pos('paket.simpan', { nama: 'Intensif 12x', jumlah_pertemuan_per_bulan: 12, harga_bulanan: 600000 }, tAd).data;
gagal('paket.simpan', { nama: 'Nol', jumlah_pertemuan_per_bulan: 4, harga_bulanan: -5 }, tAd, 'VALIDATION');
const m1 = pos('akun.simpan', { peran: 'murid', nama: 'Rizky Pratama', siswa: { kelas: 'XI IPA', id_paket: 'PKT-REG8', ortu_baru: { nama: 'Dewi Lestari', no_hp: '081855443322', email: 'dewi@contoh.id' } } }, tAd).data;
ok(m1.pin.length === 2, 'murid + orang tua dibuat sekaligus');
const m2 = pos('akun.simpan', { peran: 'murid', nama: 'Salsa Putri', siswa: { kelas: 'IX', id_paket: paket.id } }, tAd).data;
const akun = pos('akun.list', {}, tAd).data.akun;
const ortu = akun.find((a) => a.peran === 'orang_tua'), rizky = akun.find((a) => a.nama === 'Rizky Pratama'), salsa = akun.find((a) => a.nama === 'Salsa Putri');
ok(!akun.some((a) => a.peran === 'operator'), 'admin tidak melihat akun operator');
ok(!JSON.stringify(akun).includes('pin_hash'), 'akun.list tanpa hash');
pos('akun.simpan', { id: salsa.id, peran: 'murid', nama: 'Salsa Putri', siswa: { kelas: 'IX', id_paket: paket.id, id_orang_tua: ortu.id } }, tAd);
const tM1 = pos('auth.login', { login: rizky.id_login, pin: m1.pin[0].pin }).data.token;
const tM2 = pos('auth.login', { login: salsa.id_login, pin: m2.pin[0].pin }).data.token;
const tOt = pos('auth.login', { login: '081855443322', pin: m1.pin[1].pin }).data.token;
const bootOt = pos('auth.boot', {}, tOt).data;
ok(bootOt.anak.length === 2, 'orang tua melihat 2 anak');
const sisR = bootOt.anak.find((a) => a.nama === 'Rizky Pratama').id, sisS = bootOt.anak.find((a) => a.nama === 'Salsa Putri').id;
gagal('akun.list', {}, tM1, 'FORBIDDEN');
for (let i = 0; i < 5; i++) G.post('auth.login', { login: salsa.id_login, pin: '999999' });
gagal('auth.login', { login: salsa.id_login, pin: m2.pin[0].pin }, null, 'LOCKED');
G.majukanWaktu(16 * 60000);
pos('auth.login', { login: salsa.id_login, pin: m2.pin[0].pin });
const rp = pos('akun.resetPin', { id: salsa.id }, tAd).data;
gagal('auth.boot', {}, tM2, 'AUTH_REQUIRED');                                                           // sesi lama dicabut
const tM2b = pos('auth.login', { login: salsa.id_login, pin: rp.pin }).data.token;
gagal('akun.resetPin', { id: adm.id }, tAd, 'VALIDATION');                                              // admin tak bisa reset admin
let tM2c = pos('auth.gantiPin', { lama: rp.pin, baru: '482916' }, tM2b).data.token;
ok(G.post('auth.boot', {}, tM2c).ok, 'token baru setelah ganti PIN berlaku');
gagal('auth.gantiPin', { lama: '482916', baru: '111111' }, pos('auth.login', { login: salsa.id_login, pin: '482916' }).data.token, 'VALIDATION');

console.log('▶ Kelas & dokumen');
G.jalankan('isiDataContoh');
const st = G.ukur('kelas.struktur murid', () => G.post('kelas.struktur', {}, tM1));
ok(st.res.data.mapel.length === 2 && st.res.data.total === 16, 'struktur 2 mapel 16 episode');
const babInt = st.res.data.mapel[0].bab.find((b) => b.id === 'BAB-INT');
ok(babInt.episode[1].terkunci === true, 'episode berurutan terkunci');
gagal('kelas.episode', { id: 'EP-I2' }, tM1, 'FORBIDDEN');
pos('kelas.tandai', { id_episode: 'EP-I1' }, tM1);
ok(pos('kelas.episode', { id: 'EP-I2' }, tM1).data.episode.judul.includes('Integral'), 'episode terbuka setelah sebelumnya selesai');
pos('kelas.catatan', { id_episode: 'EP-I2', waktu_video: 272.4, catatan: 'Ingat + C' }, tM1);
ok(pos('kelas.episode', { id: 'EP-I2' }, tM1).data.catatan[0].waktu_video === 272, 'catatan tersimpan');
gagal('kelas.episode', { id: 'EP-I1' }, tOt, 'FORBIDDEN');                                              // orang tua tak menonton
const dok = pos('dok.list', {}, tOt).data;
ok(dok.dokumen.length === 4 && dok.tag.includes('Rangkuman'), 'dokumen terlihat orang tua');
const pdf = pos('dok.ambil', { id: 'DOK-1' }, tM1).data;
ok(pdf.mime === 'application/pdf' && pdf.base64.length > 10, 'dokumen diambil lewat GAS');
const up = pos('dok.simpan', { nama_berkas: 'Ringkasan.pdf', tag: 'Rangkuman', id_episode: 'EP-I3', berkas: { mime: 'application/pdf', base64: Buffer.from('%PDF-1.4 tes').toString('base64'), nama: 'r.pdf' } }, tAd).data;
ok(up.id && up.episode.includes('Linearitas'), 'unggah dokumen');
gagal('dok.simpan', { nama_berkas: 'x.exe', berkas: { mime: 'application/x-msdownload', base64: 'AAAA' } }, tAd, 'VALIDATION');

console.log('▶ Tes & analitik');
const sl = pos('tes.soal', { id: 'TES-TRY' }, tM1).data;
ok(sl.soal[0].kunci, 'latihan menyertakan kunci');
const uj = pos('tes.soal', { id: 'TES-INT' }, tM1).data;
ok(!uj.soal[0].kunci && !uj.soal[0].pembahasan, 'ujian TIDAK menyertakan kunci');
const jaw = {}; sl.soal.forEach((s) => { jaw[s.id] = s.kunci; });
const h1 = pos('tes.kirim', { id_tes: 'TES-TRY', jawaban: jaw }, tM1).data;
ok(h1.skor === 100 && !h1.menunggu, 'skor latihan 100');
const mu = pos('tes.mulai', { id: 'TES-INT' }, tM1).data;
ok(mu.id_hasil, 'ujian dimulai di server');
const h2 = pos('tes.kirim', { id_tes: 'TES-INT', jawaban: { 'SOL-13': 'B', 'SOL-14': 'C', 'SOL-15': 'C', 'SOL-16': 'u = x²+1 …' }, foto: { 'SOL-16': { mime: 'image/jpeg', base64: Buffer.from('jpg').toString('base64') } } }, tM1).data;
ok(h2.menunggu && h2.review.length === 0, 'ujian esai menunggu nilai, pembahasan disembunyikan');
gagal('tes.soal', { id: 'TES-INT' }, tM1, 'SUDAH');
const pn = pos('hasil.nilai', { id: h2.id_hasil, nilai: { 'SOL-16': 80 } }, tAd).data;
ok(pn.status === 'dinilai' && pn.skor === 70, 'nilai esai manual → skor 70 (' + pn.skor + ')');
ok(pos('hasil.foto', { id: h2.id_hasil, id_soal: 'SOL-16' }, tOt).data.base64, 'orang tua melihat foto jawaban anak');
gagal('hasil.detail', { id: h2.id_hasil }, tM2c, 'FORBIDDEN');
const an = G.ukur('analitik.siswa', () => G.post('analitik.siswa', { id_siswa: sisR }, tOt)).res.data;
ok(an.tags.length >= 3 && an.tren.length === 2, 'peta tag & tren');
ok(pos('tes.kirim', { id_tes: 'TES-INT', jawaban: {} }, tAd).data.uji_coba, 'admin uji coba tanpa simpan');

console.log('▶ Jadwal & rapor');
const bln = G.eval('CC.periodeIni()'), besok = G.eval('CC.fmt(CC.nowMs()+864e5,"yyyy-MM-dd")');
const jd = pos('jadwal.simpan', { id_siswa: sisR, waktu: besok + ' 16:00', mapel: 'Matematika', ulang_mingguan: 2 }, tAd).data;
ok(jd.dibuat === 2, 'jadwal mingguan 2 sesi');
pos('jadwal.reschedule', { id: jd.id, usul_waktu: besok + ' 19:00', alasan: 'Ada les lain' }, tOt);
ok(pos('auth.boot', {}, tAd).data.badge.reschedule === 1, 'badge reschedule');
pos('jadwal.reschedule.putus', { id: jd.id, setuju: true }, tAd);
pos('jadwal.status', { id: jd.id, status: 'selesai' }, tAd);
const jl = pos('jadwal.list', { bulan: besok.slice(0, 7) }, tM1).data;
ok(jl.kuota.terpakai === 1 && jl.kuota.total === 8, 'kuota berkurang otomatis');
pos('sesi.catatan.simpan', { id_siswa: sisR, id_jadwal: jd.id, tanggal: besok, topik: 'Integral', catatan_guru: 'Sudah paham substitusi. Perlu latihan parsial.', bintang: 4 }, tAd);
gagal('sesi.catatan.simpan', { id_siswa: sisR, tanggal: besok, catatan_guru: 'abc', bintang: 9 }, tAd, 'VALIDATION');

console.log('▶ Tagihan & pembayaran');
const cal = pos('tagihan.calon', { periode: [bln] }, tAd).data.calon;
ok(cal.length === 2 && cal.every((c) => !c.lewati), 'dua calon tagihan');
pos('potongan.simpan', { id_siswa: sisS, tipe: 'persen', nilai: 10, alasan: 'Diskon saudara kandung' }, tAd);
const blnDepan = G.eval('CC.tambahBulan(CC.periodeIni(),1)');
const tb = G.ukur('terbit 2 bulan × 2 siswa', () => G.post('tagihan.terbit', { periode: [bln, blnDepan] }, tAd)).res.data;
ok(tb.dibuat === 4, 'empat tagihan terbit');
ok(pos('tagihan.terbit', { periode: [bln] }, tAd).data.dibuat === 0, 'terbit ulang idempoten');
let ts = pos('tagihan.saya', { id_siswa: sisS }, tOt).data;
const tS = ts.tagihan.find((t) => t.periode === bln);
ok(tS.nominal === 540000 && tS.potongan === 60000, 'potongan 10% diterapkan (' + tS.nominal + ')');
const tr = pos('tagihan.saya', {}, tM1).data.tagihan;
const img = Buffer.alloc(2000, 7).toString('base64');
gagal('bayar.kirim', { id_tagihan: tr.map((t) => t.id), nominal: 100, tanggal_bayar: besok.slice(0, 8) + '01', bukti: { mime: 'image/jpeg', base64: img } }, tOt, 'VALIDATION');
gagal('bayar.kirim', { id_tagihan: [tS.id], nominal: 540000, tanggal_bayar: bln + '-01', bukti: { mime: 'image/jpeg', base64: img } }, tM1, 'FORBIDDEN');
const kirim = G.ukur('kirim 1 bukti untuk 2 tagihan', () => G.post('bayar.kirim', { id_tagihan: tr.map((t) => t.id), nominal: 860000, tanggal_bayar: G.eval('CC.hariIni()'), bukti: { mime: 'image/jpeg', base64: img } }, tOt)).res.data;
ok(kirim.total === 850000, 'satu bukti dua tagihan');
ok(pos('tagihan.saya', {}, tM1).data.tagihan.every((t) => t.status === 'Menunggu Verifikasi'), 'status menunggu verifikasi');
ok(pos('auth.boot', {}, tAd).data.badge.verifikasi === 1, 'badge verifikasi admin');
gagal('bayar.verifikasi', { id: kirim.id, setuju: false, catatan: '' }, tAd, 'VALIDATION');
const v = G.ukur('verifikasi setuju (kwitansi + antre)', () => G.post('bayar.verifikasi', { id: kirim.id, setuju: true }, tAd)).res;
ok(v.ok && /^KW-\d{4}-000001$/.test(v.data.no_kwitansi) && v.data.kelebihan === 10000, 'kwitansi KW-…-000001, kelebihan 10.000');
ok(v.nq > 0, 'respons membawa nq (antrean)');
ok(pos('tagihan.saya', {}, tM1).data.tagihan.every((t) => t.status === 'Lunas'), 'semua lunas');
gagal('bayar.verifikasi', { id: kirim.id, setuju: true }, tAd, 'VALIDATION');
const kd = pos('kwitansi.data', { id: kirim.id }, tOt).data;
ok(kd.total === 850000 && kd.item.length === 2, 'data kwitansi');
const cek = pos('kwitansi.cek', { kode: kd.kode }).data;
ok(cek.valid && cek.siswa === 'R*** P***', 'cek publik valid + nama disamarkan');
ok(!pos('kwitansi.cek', { kode: kd.kode.slice(0, -1) + 'x' }).data.valid, 'kode palsu ditolak');
G.post('notif.kuras', {}, tAd);
const kp = pos('kwitansi.pdf', { id: kirim.id }, tM1).data;
ok(kp.base64 && G.S.mail.length === 1 && G.S.mail[0].attachments, 'PDF kwitansi dibuat + email terkirim');
const kirim2 = pos('bayar.kirim', { id_tagihan: [tS.id], nominal: 540000, tanggal_bayar: G.eval('CC.hariIni()'), bukti: { mime: 'image/png', base64: img } }, tOt).data;
pos('bayar.verifikasi', { id: kirim2.id, setuju: false, catatan: 'Nominal di bukti tidak terbaca' }, tAd);
ok(pos('tagihan.saya', { id_siswa: sisS }, tOt).data.tagihan.find((t) => t.id === tS.id).status !== 'Menunggu Verifikasi', 'ditolak → kembali belum bayar');
gagal('tagihan.batal', { id: tS.id, alasan: 'x' }, tAd, 'VALIDATION');
pos('tagihan.batal', { id: tS.id, alasan: 'Salah terbit nominal' }, tAd);
ok(pos('tagihan.rekap', {}, tAd).data.total === 860000, 'rekap pemasukan');

console.log('▶ Pemicu');
pos('pengaturan.simpan', { nilai: { NOTIF_WA_AKTIF: 'on', JATUH_TEMPO_HARI: '10' }, alasan: 'Aktifkan WA' }, tOp);
pos('rahasia.simpan', { kunci: 'FONNTE_TOKEN', nilai: 'tokenRahasiaFonnte123' }, tOp);
gagal('rahasia.simpan', { kunci: 'SESSION_SECRET', nilai: 'x' }, tOp, 'VALIDATION');
const pa = pos('pengaturan.ambil', {}, tOp).data;
ok(pa.rahasia[0].samaran === 'toke••••••123' && !JSON.stringify(pa).includes('tokenRahasiaFonnte123'), 'token disamarkan');
gagal('pengaturan.simpan', { nilai: { NAMA_BIMBEL: 'X' }, alasan: 'coba' }, tAd, 'FORBIDDEN');
const jtDepan = blnDepan + '-10';
G.majukanWaktu(G.eval('CC.parse("' + jtDepan + ' 08:00")') - G.eval('CC.nowMs()'));
G.jalankan('pemicuHarian');
const nh0 = G.S.props.PEMICU_HARIAN_HASIL;
ok(JSON.parse(nh0).pengingat_h0 >= 1, 'pengingat H-0 diantre (' + nh0 + ')');
G.jalankan('pemicuHarian');
ok(JSON.parse(G.S.props.PEMICU_HARIAN_HASIL).pengingat_h0 === 0, 'H-0 tidak dobel');
G.jalankan('pemicuMenit');
ok(G.S.wa.length >= 1 && /^628/.test(G.S.wa[0].target), 'WA terkirim ke 62…');
const bulanDepan2 = G.eval('CC.tambahBulan(CC.periodeIni(),1)');
G.majukanWaktu(G.eval('CC.parse("' + bulanDepan2 + '-01 06:00")') - G.eval('CC.nowMs()'));
G.jalankan('pemicuTerbitBulanan');
ok(JSON.parse(G.S.props.PEMICU_TERBIT_HASIL).dibuat === 2, 'terbit bulanan otomatis');

console.log('▶ Operator');
ok(G.post('auth.boot', {}, tOp).error.code === 'AUTH_REQUIRED', 'token > 30 hari kedaluwarsa');
const tOp2 = pos('auth.login', { login: idOp, pin: pinOp }).data.token, tAd2 = pos('auth.login', { login: '08112222333', pin: adm.pin[0].pin }).data.token, tM1b = pos('auth.login', { login: rizky.id_login, pin: m1.pin[0].pin }).data.token;
const au = pos('audit.list', { cari: 'tagihan' }, tOp2).data;
ok(au.total >= 3, 'audit tercatat');
ok(!JSON.stringify(pos('audit.list', {}, tOp2).data).match(/tokenRahasia|pin_hash/), 'audit tanpa rahasia');
gagal('akun.status', { id: G.eval('DB.all("Pengguna").find(u=>u.peran==="operator").id'), status: 'nonaktif' }, tAd2, 'VALIDATION');
const cad = pos('sistem.cadangkan', { catatan: 'uji' }, tOp2).data;
ok(cad.id, 'cadangan dibuat');
ok(pos('sistem.cadangan', {}, tOp2).data.cadangan.length >= 1, 'daftar cadangan');
const rs = pos('sistem.ringkasan', {}, tOp2).data;
ok(rs.akun.murid === 5 || rs.akun.murid >= 2, 'ringkasan akun');

console.log('▶ Masuk dengan Google');
const CID = '123456789012-abc123def456.apps.googleusercontent.com';
ok(pos('publik.info', {}).data.GOOGLE_CLIENT_ID === '', 'publik.info: Client ID kosong sebelum diaktifkan');
gagal('auth.google', { credential: G.tokenGoogle({ email: 'dewi@contoh.id' }) }, null, 'VALIDATION');      // belum diaktifkan
gagal('google.atur', { client_id: CID }, tAd2, 'FORBIDDEN');                                              // admin tak boleh
gagal('google.atur', { client_id: 'bukan-client-id' }, tOp2, 'VALIDATION');
ok(pos('google.atur', { client_id: CID }, tOp2).data.berubah, 'operator mengaktifkan Client ID');
ok(G.S.props.GOOGLE_CLIENT_ID === CID, 'Client ID disimpan di Script Properties');
ok(Object.values(G.S.sheets).every((ss) => ss.tabs.every((t) => t.nama === 'Audit_Log' || !JSON.stringify(t.data).includes(CID.split('-')[1]))), 'Client ID hanya di Script Properties (+ jejak di log audit)');
ok(pos('publik.info', {}).data.GOOGLE_CLIENT_ID === CID, 'publik.info membawa Client ID');
ok(pos('pengaturan.ambil', {}, tOp2).data.google.client_id === CID, 'pengaturan.ambil menampilkan Client ID');
const gf0 = G.S.googleFetch;
const gl = G.ukur('auth.google + boot (_sesudah)', () => G.post('auth.google', { credential: G.tokenGoogle({ email: 'Dewi@Contoh.ID' }), _sesudah: [['auth.boot', {}]] }));
ok(gl.res.ok && gl.res.data.me.peran === 'orang_tua' && gl.res.sesudah[0].ok, 'login Google orang tua + boot dalam 1 panggilan (email tanpa beda huruf besar)');
ok(G.S.googleFetch - gf0 === 1, 'token diperiksa ke Google tepat sekali');
ok(pos('auth.boot', {}, gl.res.data.token).data.anak.length === 2, 'token dari login Google bekerja');
const rG = gagal('auth.google', { credential: G.tokenGoogle({ email: 'dewi@contoh.id', aud: '999-lain.apps.googleusercontent.com' }) }, null, 'AUTH_FAILED');
ok(/bukan untuk aplikasi/.test(rG.error.message), 'aud lain ditolak');
gagal('auth.google', { credential: G.tokenGoogle({ email: 'dewi@contoh.id', iss: 'https://evil.example' }) }, null, 'AUTH_FAILED');
gagal('auth.google', { credential: G.tokenGoogle({ email: 'dewi@contoh.id', email_verified: 'false' }) }, null, 'AUTH_FAILED');
gagal('auth.google', { credential: G.tokenGoogle({ email: 'dewi@contoh.id', exp: String(Math.floor(Date.now() / 1000) - 60) }) }, null, 'AUTH_FAILED');
gagal('auth.google', { credential: 'aaa.bbb.ccc' }, null, 'AUTH_FAILED');                                  // Google menolak token
gagal('auth.google', { credential: 'bukan-jwt' }, null, 'VALIDATION');
const rTd = gagal('auth.google', { credential: G.tokenGoogle({ email: 'tamu@contoh.id' }) }, null, 'AUTH_FAILED');
ok(/belum terdaftar/.test(rTd.error.message), 'email tak terdaftar: pesan jelas');
G.S.googleMati = true;
gagal('auth.google', { credential: G.tokenGoogle({ email: 'dewi@contoh.id' }) }, null, 'SERVER_BUSY');     // Google tak terjangkau → klien mengulang
G.S.googleMati = false;
// email unik
gagal('akun.simpan', { id: rizky.id, peran: 'murid', nama: 'Rizky Pratama', email: 'DEWI@contoh.id', siswa: { kelas: 'XI IPA', id_paket: 'PKT-REG8', id_orang_tua: ortu.id } }, tAd2, 'VALIDATION');
gagal('akun.simpan', { peran: 'murid', nama: 'Kembar', email: 'rina@contoh.id', siswa: { kelas: 'X' } }, tAd2, 'VALIDATION');
pos('akun.simpan', { id: salsa.id, peran: 'murid', nama: 'Salsa Putri', email: 'salsa@contoh.id', siswa: { kelas: 'IX', id_paket: paket.id, id_orang_tua: ortu.id } }, tAd2);
ok(pos('auth.google', { credential: G.tokenGoogle({ email: 'salsa@contoh.id' }) }).data.me.nama === 'Salsa Putri', 'email yang baru ditambahkan admin langsung bisa dipakai');
pos('akun.status', { id: salsa.id, status: 'nonaktif' }, tAd2);
ok(/tidak aktif/.test(gagal('auth.google', { credential: G.tokenGoogle({ email: 'salsa@contoh.id' }) }, null, 'AUTH_FAILED').error.message), 'akun nonaktif ditolak');
pos('akun.status', { id: salsa.id, status: 'aktif' }, tAd2);
G.eval('kunci_(function () { DB.update("Pengguna", "' + rizky.id + '", { email: "dewi@contoh.id" }); })');   // data lama dengan email ganda
ok(/lebih dari satu akun/.test(gagal('auth.google', { credential: G.tokenGoogle({ email: 'dewi@contoh.id' }) }, null, 'AUTH_FAILED').error.message), 'email ganda (data lama) ditolak');
G.eval('kunci_(function () { DB.update("Pengguna", "' + rizky.id + '", { email: "" }); })');
pos('auth.google', { credential: G.tokenGoogle({ email: 'rina@contoh.id' }) });
ok(pos('audit.list', { cari: 'login.google' }, tOp2).data.total >= 1, 'login Google staf tercatat di audit');
ok(!JSON.stringify(pos('audit.list', { cari: 'google' }, tOp2).data).includes('eyJhbGci'), 'audit tanpa ID token');
ok(pos('auth.login', { login: '081855443322', pin: m1.pin[1].pin }).ok, 'PIN tetap bisa dipakai');
pos('google.atur', { client_id: '' }, tOp2);
gagal('auth.google', { credential: G.tokenGoogle({ email: 'dewi@contoh.id' }) }, null, 'VALIDATION');      // dinonaktifkan lagi
pos('google.atur', { client_id: CID }, tOp2);

console.log('▶ Kinerja (anggaran turbo2)');
const dRead = G.ukur('dash.data murid (cache dingin)', () => G.post('dash.data', {}, tM1b));
const dRead2 = G.ukur('dash.data murid diulang', () => G.post('dash.data', {}, tM1b));
ok(dRead2.u.baca === 0, 'baca ulang 0 getValues');
G.post('kelas.catatan', { id_episode: 'EP-I1', waktu_video: 5, catatan: 'hangatkan' }, tM1b);
const t1 = G.ukur('tulis 1 catatan (L1 hangat)', () => G.post('kelas.catatan', { id_episode: 'EP-I1', waktu_video: 10, catatan: 'tes' }, tM1b));
ok(t1.u.baca === 0 && t1.u.tulis <= 2, 'tulis: 0 baca, ≤2 setValues');
const bt = G.ukur('batch 4 baca', () => G.post('batch', { calls: [{ action: 'kelas.struktur', payload: {} }, { action: 'tes.list', payload: {} }, { action: 'jadwal.list', payload: {} }, { action: 'dok.list', payload: {} }] }, tM1b));
ok(bt.u.eksekusi === 1 && bt.res.data.every((r) => r.ok), 'batch 1 eksekusi');
ok(!G.post('batch', { calls: [{ action: 'kelas.tandai', payload: {} }] }, tM1b).data[0].ok, 'batch menolak aksi tulis');
const ss = G.ukur('simpan + _sesudah daftar', () => G.post('kelas.catatan', { id_episode: 'EP-I1', waktu_video: 20, catatan: 'dua', _sesudah: [['kelas.episode', { id: 'EP-I1' }]] }, tM1b));
ok(ss.res.sesudah[0].data.catatan.length === 3, 'data baru langsung terlihat setelah tulis');

console.log('\n✅ ' + lulus + ' pemeriksaan lulus. Eksekusi: ' + G.S.eksekusi + ' · getValues total: ' + G.S.baca + ' · setValues total: ' + G.S.tulis);
