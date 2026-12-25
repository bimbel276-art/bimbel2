# Catatan rilis PrivatKu

Saat memperbarui, tempel ulang hanya berkas backend yang tercantum, lalu **Deploy → Kelola deployment → ✏ → Versi: Versi baru → Deploy**. Untuk frontend, salin isi folder `frontend` baru ke folder frontend lama **kecuali `js/config.js`**, lalu `git add .` → `git commit` → `git push`.

## 1.1.1 — 25 Desember 2026
- **Nama instalasi** (`NAMA_INSTALASI = 'bimbel2'` di `Setup.gs`): dipakai untuk nama folder Drive, spreadsheet, dan berkas cadangan, supaya tidak tertukar dengan instalasi lain di akun Google yang sama.
- **Peringatan "Server belum diperbarui"**: bila versi server (Apps Script) berbeda dengan versi aplikasi, operator/admin melihat peringatan berisi langkah **Versi baru**; baris *Versi aplikasi* di Pengaturan menandainya; pesan "Aksi tidak dikenal" dari server lama diganti petunjuk yang jelas.
- Panduan: frontend lewat **GitHub + Vercel**; cara menangani `git push` yang ditolak (*fetch first*).
- Berkas backend yang berubah dari 1.1.0: `Inti.gs`, `Setup.gs`, `Logika_00_Inti.gs`.
- Berkas frontend yang berubah: `index.html`, `sw.js`, `js/inti.js`, `js/hal-akun.js`, `js/mulai.js`, `js/bersama/00-inti.js`.

## 1.1.0 — 24 Desember 2026
- **Masuk dengan Google** (Google Identity Services) di samping PIN. Operator mengisi Client ID di Panel Operator → Pengaturan. Email akun dibuat unik.
- Berkas backend yang berubah dari 1.0.0: `Inti.gs`, `Logika_00_Inti.gs`, `Logika_10_Akun.gs`, `Logika_70_Sistem.gs`, `Logika_90_Contoh.gs`.

## 1.0.0 — 24 Desember 2026
- Rilis pertama: kelas video berseri, dokumen, bank soal & tes, analitik, jadwal & kuota, tagihan & kwitansi ber-QR, notifikasi WA/email, panel operator, PWA.
