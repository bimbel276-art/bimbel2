# PrivatKu v1.1.1 — LMS Bimbel Privat & Analitik Perkembangan Siswa (instalasi: bimbel2)

Aplikasi web untuk bimbel privat: video berseri, dokumen, bank soal & tes (CBT mini), analisa perkembangan per sub-bab, jadwal & kuota pertemuan, serta tagihan bulanan dengan verifikasi bukti transfer dan kwitansi ber-QR. Empat peran: **Operator**, **Admin (guru/tentor)**, **Murid**, **Orang tua/wali**. Masuk dengan nomor HP/ID + PIN, atau (sejak v1.1.0) **Masuk dengan Google** bila Operator mengaktifkannya.

- **Backend**: Google Apps Script sebagai REST API JSON murni + Google Sheets (database) + Google Drive (berkas).
- **Frontend**: HTML/CSS/JS statis tanpa framework dan tanpa CDN, di-host di **Vercel** lewat repository GitHub (atau GitHub Pages), bisa dipasang sebagai **PWA**.
- **Tampilan**: mengikuti referensi dashboard “Online Education Web App Design” + layar Google Stitch (palet pastel mint/pink/kuning/lilac, Poppins, kartu 24 px).

Panduan pemasangan langkah demi langkah ada di **[PANDUAN-INSTALASI.md](PANDUAN-INSTALASI.md)**.

## Coba tanpa memasang apa pun (mode demo)

Biarkan `frontend/js/config.js` kosong (`GAS_API_URL: ''`). Aplikasi berjalan dalam **mode demo**: logika server yang sama dijalankan di browser dengan data contoh (tersimpan di browser itu saja). Akun demo tampil di layar masuk:

| Peran | Login | PIN |
|---|---|---|
| Murid | `PK-0001` | `123456` |
| Orang tua | `081855443322` | `123456` |
| Admin | `081100000002` | `123456` |
| Operator | `OP-01` | `12345678` |

Tombol **Masuk dengan Google** di mode demo adalah simulasi (tidak terhubung ke Google): pilih `rizky@contoh.id`, `dewi@contoh.id`, `rina@contoh.id`, `budi@contoh.id`, atau `tamu@contoh.id` (belum terdaftar, untuk melihat pesan penolakan).

Untuk mencoba lokal: `cd frontend && python3 -m http.server 8080`, lalu buka `http://localhost:8080`.

## Struktur

```
privatku/
├── backend/                 ← tempel semua berkas ini ke proyek Apps Script
│   ├── appsscript.json      zona waktu Asia/Jakarta, Web App "Siapa saja", izin
│   ├── Inti.gs              doPost/doGet, mesin DB (cache L1/L2), lock, adaptor CC.env
│   ├── Logika_*.gs          logika bisnis (DIBUAT OTOMATIS dari shared/)
│   ├── Notifikasi.gs        antrean WA (Fonnte) + email + PDF kwitansi
│   ├── Pemicu.gs            trigger: terbit bulanan, H-0 harian, antrean tiap menit
│   ├── Setup.gs             setupAppEnvironment (idempoten), cadangan, reset PIN operator, rotasi HMAC
│   └── Migrasi.gs           impor dari spreadsheet PrivatKu lama (pindai → jalankan)
├── frontend/                ← isi folder ini dikirim ke GitHub (repository bimbel2), diterbitkan Vercel
│   ├── index.html · manifest.json · sw.js
│   ├── css/app.css · fonts/ (Poppins lokal) · icons/
│   └── js/ config.js · inti.js · hal-*.js · grafik.js · xlsx.js · bersama/ · logika/ (demo) · demo.js
├── shared/                  sumber logika bersama (server = demo = uji)
├── tools/                   build.js · sim-gas.js (simulator GAS) · server-uji.js
└── uji/uji-backend.js       125 pemeriksaan alur + anggaran kinerja
```

**Satu sumber logika.** Semua aturan bisnis (RBAC, tagihan, penilaian, analitik) ada di `shared/*.js` dan disalin ke `backend/Logika_*.gs` serta `frontend/js/{bersama,logika}` oleh `node tools/build.js`. Jangan mengedit salinannya.

## Arsitektur kinerja (gas-scale-turbo2)

| Momen | Hasil uji (latensi buatan 1 dtk/panggilan) |
|---|---|
| Login → beranda | 1 panggilan (login + boot + data beranda via `_sesudah`) |
| Buka menu baru | 0 panggilan menunggu (diambil lebih dulu saat idle / kursor mendekat) |
| Kembali ke menu yang pernah dibuka | 0 panggilan, < 20 ms |
| Simpan → layar terbarui | 1 panggilan (`_sesudah`), tandai selesai & catatan tampil seketika (optimistis) |
| F5 dengan sesi aktif | ±90 ms, 0 menunggu (boot + cache dari sessionStorage) |
| Preflight CORS (OPTIONS) | 0 (POST `text/plain`) |
| Server: baca ulang tanpa tulis | 0 `getValues` (cache respons L2) |
| Server: tulis 1 baris (L1 hangat) | 0 `getValues`, 1 `setValues` |

Server: tabel dimuat ke memori sekali dan di-cache berversi (CacheService, dipecah 90 KB), tulis dikumpulkan lalu 1 `setValues` per blok di dalam lock pendek, notifikasi lewat antrean (tidak ada UrlFetch/email/PDF di jalur respons atau di dalam lock). Klien: SWR 30 dtk, dedupe, penggabung batch per tik (maks. 10 aksi baca), epoch tulis, prefetch, skeleton hanya bila > 90 ms.

## Keamanan

- Rahasia hanya di **Script Properties**: `SESSION_SECRET`, `QR_SECRET` (dibangkitkan otomatis), `FONNTE_TOKEN` (diisi Operator lewat aplikasi, tampil tersamar). `config.js` hanya berisi URL `/exec`.
- **Masuk dengan Google**: tombol Google Identity Services mengirim ID token; server memeriksanya ke Google (`tokeninfo`), lalu mencocokkan `aud` = `GOOGLE_CLIENT_ID`, penerbit, email terverifikasi, dan masa berlaku. Email dicocokkan dengan kolom email akun (unik per akun, tanpa beda huruf besar/kecil). Skrip Google hanya dimuat bila Client ID terisi. PIN tetap berlaku.
- PIN disimpan sebagai hash HMAC-SHA256 iteratif + salt; PIN 6 digit (Operator 8 digit); 5× salah → terkunci 15 menit.
- Token sesi HMAC tanpa penyimpanan, berlaku 30 hari, diperbarui otomatis; dicabut saat reset PIN/nonaktif. Rotasi kunci: `rotasiKunciHMAC()` (kunci lama tetap diterima 30 hari).
- RBAC di server untuk setiap aksi + akses per baris (murid hanya datanya, orang tua hanya anaknya). Aksi tanpa daftar peran ditolak.
- Log audit untuk setiap perubahan akun, pengaturan, nilai, tagihan, dan pembayaran (detail rahasia disamarkan).
- Anti formula-injection saat menulis ke Sheets; semua kolom berformat teks (nol di depan nomor HP aman).

## Pengembangan

```bash
node tools/build.js          # salin shared/ → backend/ + frontend/
node uji/uji-backend.js      # uji alur + anggaran kinerja di simulator GAS
node tools/server-uji.js 1000   # frontend :8080 (demo) + simulator GAS :8099 dengan latensi 1 dtk
API=1 node tools/server-uji.js 1000   # frontend memakai simulator GAS, bukan demo
```
