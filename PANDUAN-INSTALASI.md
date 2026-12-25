# Panduan Instalasi PrivatKu v1.1.1 — instalasi bimbel2

Panduan ini untuk orang awam. Kerjakan di laptop/komputer, berurutan dari atas. Perkiraan waktu: 45–60 menit.

**Yang dibutuhkan:** akun Google (pemilik aplikasi), akun GitHub, akun Vercel (masuk dengan GitHub), Git terpasang, berkas `bimbel2.zip`.

**Nama instalasi ini: `bimbel2`.** Dipakai untuk proyek Apps Script (`bimbel2 Backend`), folder Drive dan spreadsheet (`bimbel2`, `bimbel2 — Database`), repository GitHub, dan proyek Vercel. Nama yang tampil di aplikasi tetap diatur di **Panel Operator → Pengaturan → Nama bimbel**. Bila di akun Google yang sama sudah ada instalasi lain (misalnya `PrivatKu Backend`), keduanya terpisah penuh: setiap proyek Apps Script menyimpan ID folder dan spreadsheet-nya sendiri.

> Ingin melihat dulu? Lewati ke Bagian C langkah 1–6 tanpa mengisi `config.js`: situs akan berjalan dalam **mode demo** dengan data contoh.

---

## A. Backend — Google Apps Script

### A1. Buat proyek
1. Masuk ke Google dengan akun yang akan menjadi pemilik aplikasi (spreadsheet, folder Drive, dan email kwitansi memakai akun ini).
2. Buka https://script.google.com/home/projects/create
3. Ganti judul **Proyek tanpa judul** menjadi **bimbel2 Backend**. Pastikan semua langkah berikutnya dikerjakan di proyek ini, bukan di proyek lama.

### A2. Tampilkan `appsscript.json`
**⚙ Setelan proyek** → centang **Tampilkan file manifes "appsscript.json" di editor** → kembali ke **< > Editor**.

### A3. Tempel 18 berkas dari folder `backend/`
| No | Berkas | Cara |
|---|---|---|
| 1 | `appsscript.json` | sudah ada — klik, Ctrl+A, tempel isi baru, Ctrl+S |
| 2 | `Inti.gs` | **ganti nama** `Kode.gs` bawaan menjadi `Inti` (⋮ → Ganti nama), lalu tempel isinya |
| 3–18 | `Logika_00_Inti` … `Logika_90_Contoh`, `Notifikasi`, `Pemicu`, `Setup`, `Migrasi` | **+** → **Skrip** → ketik nama (tanpa `.gs`) → tempel isi → Ctrl+S |

Urutan berkas di editor tidak berpengaruh. Pastikan tidak ada titik oranye (belum disimpan) di nama berkas.

### A4. (Opsional) Nomor HP Operator
Di `Setup.gs` baris atas, isi `OPERATOR_AWAL = { nama: 'Nama Anda', no_hp: '08…' }` bila ingin masuk dengan nomor HP. Bila dikosongkan, masuk dengan ID `OP-01`.

### A5. Jalankan `setupAppEnvironment` sekali
1. Buka `Setup.gs`, pilih fungsi **setupAppEnvironment**, klik **▷ Jalankan**.
2. **Tinjau izin** → pilih akun → **Lanjutan** → **Buka PrivatKu Backend (tidak aman)** → **Izinkan**. (Peringatan ini wajar untuk skrip buatan sendiri.)
3. Tunggu sampai **Log eksekusi** menulis `✅ Setup selesai`.

Setup membuat otomatis: folder Drive `PrivatKu/` (Dokumen, Bukti_Transfer, Jawaban_Tulisan, Kwitansi, Cadangan), spreadsheet **PrivatKu — Database** dengan 19 tab, pengaturan bawaan, `SESSION_SECRET` & `QR_SECRET` di Script Properties, paket contoh, **Operator pertama**, dan 3 pemicu waktu. Aman dijalankan ulang (tidak menimpa data/rahasia).

### A6. Catat PIN Operator
Log menampilkan sekali:
```
🔐 OPERATOR PERTAMA (catat sekarang — hanya tampil sekali di log ini)
   ID login : OP-01
   PIN      : ********
```
Simpan PIN ini. Bila hilang: jalankan fungsi **resetPinOperator** (PIN baru muncul di log).

### A7. Terbitkan sebagai Aplikasi Web
**Deploy** → **Deployment baru** → ⚙ **Aplikasi web** → Deskripsi `v1.1.0`, **Jalankan sebagai: Saya**, **Yang memiliki akses: Siapa saja** → **Deploy** → salin **URL Aplikasi web** (berakhiran `/exec`).

> Harus **Siapa saja** (bukan “Siapa saja yang memiliki Akun Google”). Data tetap aman: setiap permintaan diperiksa token login dan peran.

### A8. Uji koneksi
Buka `URL/exec?ping` di browser. Berhasil bila tampil `{"ok":true,"data":{"app":"PrivatKu",…,"siap":true}}`.

### A9. (Opsional) Isi materi contoh
Jalankan fungsi **isiDataContoh** untuk mengisi kurikulum, 16 episode, 16 soal, 3 tes, dan 4 PDF contoh (hanya pada database kosong; tanpa akun demo).

---

## B. Frontend — GitHub + Vercel

### B1. Isi alamat server
Ekstrak zip. Buka `bimbel2/frontend/js/config.js` dengan Notepad, ganti isinya:
```js
window.CONFIG = { GAS_API_URL: 'https://script.google.com/macros/s/XXXXXXXX/exec' };
```
Simpan. Hanya berkas ini yang berisi URL; tidak ada rahasia di frontend.

### B2. Siapkan Git (sekali per komputer)
Pasang Git (https://git-scm.com/download/win, klik Next sampai selesai). Buka PowerShell atau Git Bash:
```bash
git config --global user.name "Nama Anda"
git config --global user.email "email-github@contoh.com"
```

### B3. Buat repository
https://github.com/new → nama `bimbel2` → **Public** → **jangan** centang README → **Create repository**.

### B4. Kirim folder `frontend`
Buka folder `bimbel2/frontend` di File Explorer → ketik `powershell` di kolom alamat → Enter (atau klik kanan → **Open Git Bash here**). Jalankan satu per satu:
```bash
git init
git add .
git commit -m "PrivatKu v1.1.1"
git branch -M main
git remote add origin https://github.com/USERNAME/bimbel2.git
git push -u origin main
```
Saat diminta password: buat **Personal Access Token** di https://github.com/settings/tokens (centang **repo**), tempel token itu (layar memang kosong saat ditempel) → Enter.

> Jangan pakai “Upload files” atau mengedit berkas langsung di web GitHub. Struktur folder bisa rusak, dan perubahan di web membuat `git push` berikutnya ditolak (lihat B6).

### B5. Terbitkan di Vercel
1. https://vercel.com/new → **Continue with GitHub**.
2. Pada repository **bimbel2** klik **Import** (bila belum terlihat: **Adjust GitHub App Permissions** → izinkan repository itu).
3. **Framework Preset: Other**. Kolom lain biarkan kosong → **Deploy**.
4. Setelah selesai: **Continue to Dashboard** → salin alamat di **Domains**, misalnya `https://bimbel2.vercel.app` (bila nama itu sudah dipakai orang lain, Vercel menambah akhiran seperti `bimbel2-xyz.vercel.app`).

Setiap `git push` ke repository ini membuat Vercel memperbarui situs sendiri dalam ±30 detik.

> Alternatif tanpa Vercel: repository → **Settings → Pages** → **Deploy from a branch** → **main / (root)** → **Save**. Alamatnya `https://USERNAME.github.io/bimbel2/`.

### B6. Memperbarui situs kelak
```bash
git add .
git commit -m "Perubahan"
git push
```
Bila `git push` ditolak dengan pesan **Updates were rejected … (fetch first)**: ada perubahan di GitHub yang belum ada di laptop. Gabungkan dulu, lalu push lagi (jangan pakai `--force`):
```bash
git pull --rebase origin main
git push
```
Bila muncul `CONFLICT` di `js/config.js`: buka berkas itu, sisakan satu baris dengan URL `/exec` yang benar, hapus baris penanda `<<<<<<<`, `=======`, `>>>>>>>`, simpan, lalu `git add js/config.js` → `GIT_EDITOR=true git rebase --continue` → `git push`. Untuk membatalkan: `git rebase --abort`.

Bila tampilan belum berubah: Ctrl+Shift+R (laptop) atau tutup-buka aplikasi (HP).

---

## C. Masuk pertama & setelan awal (Operator)

1. Buka alamat Vercel Anda + `/#/masuk` (misalnya `https://bimbel2.vercel.app/#/masuk`), pilih **Operator**, masuk dengan `OP-01` + PIN 8 digit.
2. **Pengaturan → Ganti PIN** (wajib, PIN dari log adalah PIN sementara).
3. **Panel Operator → Pengaturan**: isi **Nama bimbel**, **Alamat**, **Nomor WA admin**, **Rekening tujuan transfer**, dan **Alamat situs (APP_URL)** = alamat GitHub Pages Anda (dipakai QR kwitansi & tautan WA). Tulis alasan → **Simpan**.
4. **Panel Operator → Akun → Akun baru** → peran **Admin** (guru/tentor). PIN admin tampil sekali; kirim lewat tombol **Kirim via WhatsApp**.
5. Masuk sebagai admin (atau tetap Operator): **Pengaturan → Kelola akun → Paket les** → sesuaikan harga & jumlah pertemuan.
6. **Kelola akun → Akun baru → Murid**: isi kelas, paket, dan centang **+ Buat akun orang tua baru** untuk membuat akun orang tua sekaligus.
7. **Kelas → Bab baru / + Episode**: tempel link YouTube **Tidak publik (Unlisted)**. **Dokumen → Unggah dokumen**. **Tes → Bank soal / Paket tes** (setiap soal wajib punya tag sub-bab).
8. **Jadwal → Jadwalkan sesi** (bisa diulang tiap minggu). Kuota berkurang otomatis saat sesi ditandai **Selesai**.
9. **Tagihan → Terbitkan tagihan** untuk bulan berjalan (bulan berikutnya terbit otomatis tanggal 1 pukul 06.00 WIB).

---

## D. WhatsApp (Fonnte) & email

1. Daftar di https://fonnte.com, hubungkan nomor WA khusus bimbel, salin **token** perangkat.
2. **Panel Operator → Pengaturan → Saklar notifikasi**: tempel token di kotak **Token API Fonnte** → **Simpan** (tersimpan di Script Properties, tampil tersamar).
3. Nyalakan **Saklar utama WhatsApp** dan pengingat yang diinginkan → isi alasan → **Simpan pengaturan**.
4. **Kirim pesan uji** ke nomor Anda; pesan masuk dalam ±1 menit (antrean diproses tiap menit).

Yang terkirim: pengingat tagihan **hanya di hari jatuh tempo (H-0)**, sekali per tagihan; opsional pengingat sesi, hasil tes, dan status pembayaran. Kwitansi PDF dikirim lewat **email** (MailApp) ke email orang tua/murid bila ada. Kuota MailApp akun Gmail gratis ±100 email/hari.

---

## D2. (Opsional) Masuk dengan Google

Pengguna yang emailnya tercatat di akunnya bisa masuk dengan akun Google, tanpa PIN. PIN tetap berlaku untuk semua orang.

1. Buka https://console.cloud.google.com/projectcreate (akun yang sama), buat proyek **bimbel2**.
2. **Google Auth Platform → Branding → Get started**: App name `PrivatKu`, email dukungan, **Audience: External**, email kontak → **Create**. Lalu **Audience → Publish app**. Aplikasi hanya meminta email dasar, jadi tidak perlu verifikasi Google.
3. **Clients → Create client** → **Web application**. Pada **Authorized JavaScript origins** tambahkan alamat Vercel Anda, misalnya `https://bimbel2.vercel.app` (tanpa garis miring di akhir; untuk GitHub Pages: `https://USERNAME.github.io`, tanpa nama repository). **Authorized redirect URIs** biarkan kosong → **Create**. Salin **Client ID** (berakhiran `.apps.googleusercontent.com`).
4. **Panel Operator → Pengaturan → kartu Masuk dengan Google**: tempel Client ID → **Simpan Client ID**. Kartu ini juga menampilkan alamat origin yang harus didaftarkan.
5. Isi **Email** (alamat akun Google orang itu) di setiap akun yang ingin memakai Google: **Kelola akun → Ubah → Email → Simpan**. Satu email hanya untuk satu akun.
6. Keluar, lalu tekan **Masuk dengan Google** di layar masuk.

Menonaktifkan: kartu yang sama → **Nonaktifkan**. Tombol Google hilang dari layar masuk; semua orang tetap bisa masuk dengan PIN.

---

## E. Cara kerja otomatis (pemicu)

| Pemicu | Waktu | Tugas |
|---|---|---|
| `pemicuTerbitBulanan` | tgl 1, 06.00 WIB | terbit tagihan semua siswa aktif, per 50 siswa, lanjut otomatis bila mendekati batas 6 menit |
| `pemicuHarian` | 08.00 WIB | tandai **Terlambat**, pengingat WA H-0, pengingat sesi hari ini, cadangan mingguan (Minggu) |
| `pemicuMenit` | tiap menit | kirim antrean WA/email/kwitansi, hangatkan cache (selesai < 1 dtk bila kosong) |

Status pemicu terlihat di **Panel Operator → Sistem** (bisa dipasang ulang, dijalankan manual). Kuota pemicu akun gratis ±90 menit/hari.

---

## F. Pemeliharaan

- **Mengubah kode backend**: Deploy → **Kelola deployment** → ✏ → Versi: **Versi baru** → Deploy. URL `/exec` tetap. Menyimpan kode (Ctrl+S) saja tidak cukup: URL `/exec` hanya menjalankan versi yang di-deploy.
- **Update ke versi baru** (zip baru): lihat `CATATAN-RILIS.md` untuk daftar berkas yang berubah. (1) Tempel ulang berkas backend yang berubah → Ctrl+S → **Versi baru** seperti di atas. (2) Salin isi `frontend` baru ke folder frontend lama **kecuali `js/config.js`** → `git add .` → `git commit` → `git push`. (3) Buka **Pengaturan**: baris **Versi aplikasi** harus menulis versi yang sama untuk aplikasi dan server. Sejak v1.1.1 aplikasi menampilkan peringatan **Server belum diperbarui** bila keduanya berbeda.
- **Mengedit langsung di Google Sheets**: perubahan terbaca setelah ≤ 1 jam, atau jalankan **bersihkanCache** agar segera terbaca.
- **Cadangan**: otomatis tiap Minggu (12 terakhir disimpan) + tombol **Cadangkan sekarang**. **Pulihkan…** menjadikan salinan cadangan sebagai database aktif (database lama tidak dihapus dan dicadangkan dulu).
- **Rotasi kunci sesi** (PRD: tiap 6 bulan): jalankan **rotasiKunciHMAC** — pengguna tidak perlu login ulang selama 30 hari transisi.
- **Log audit**: Panel Operator → Log audit (cari & ekspor Excel).

## G. Migrasi dari versi lama (tanpa menyentuh spreadsheet lama)

Panel Operator → Sistem → **Buka migrasi** → tempel ID/URL spreadsheet PrivatKu lama (akun Google yang sama) → **Pindai** (hanya menghitung) → ketik `IMPOR` → **Impor sekarang**. Pencocokan berdasarkan nama kolom, data yang sudah ada tidak ditimpa, aman diulang sesaat sebelum pindah (delta-sync). Dari editor: isi `MIGRASI_SUMBER` di `Migrasi.gs`, jalankan `migrasiPindai` lalu `migrasiJalankan`.

## H. Daftar Script Properties

| Kunci | Isi | Diisi oleh |
|---|---|---|
| `SPREADSHEET_ID`, `FOLDER_*` | ID database & folder Drive | setup |
| `SESSION_SECRET`, `QR_SECRET` | kunci HMAC sesi & QR kwitansi | setup (acak, tidak pernah ditampilkan) |
| `SESSION_SECRET_LAMA(_SAMPAI)` | kunci lama selama transisi rotasi | rotasiKunciHMAC |
| `FONNTE_TOKEN` | token WhatsApp | Operator (Panel Operator) |
| `GOOGLE_CLIENT_ID` | Client ID untuk Masuk dengan Google (bukan rahasia, tampil di halaman masuk) | Operator (Panel Operator) |
| `SEQ_*` | penghitung ID login & nomor kwitansi per tahun | otomatis |
| `REV_<id>` | waktu pencabutan sesi (reset PIN/nonaktif) | otomatis |
| `PEMICU_*`, `ANTRIAN_ADA`, `TERBIT_*`, `CADANGAN_TERAKHIR` | status operasional | otomatis |
| `KEEP_WARM` | isi `off` untuk mematikan penghangat cache | opsional |

## I. Jika ada masalah

| Gejala | Solusi |
|---|---|
| Aplikasi masih mode demo | `js/config.js` belum berisi URL `/exec` yang benar → B1, lalu `git push`. |
| “Tidak dapat terhubung ke server” / respons bukan JSON | URL harus berakhiran `/exec`, akses **Siapa saja**; uji `URL/exec?ping`. |
| “Aplikasi belum di-setup” | Jalankan `setupAppEnvironment`. |
| Error “… is not defined” saat Jalankan | Ada berkas yang belum ditempel/disimpan (A3). |
| Perubahan kode backend tidak berlaku | Deploy versi baru (F). |
| Pengaturan menulis “… · server 1.x.x” berbeda / “Server belum diperbarui” / “Aksi tidak dikenal” | Kode baru belum di-deploy: Deploy → Kelola deployment → ✏ → **Versi baru** → Deploy. Pastikan juga deployment yang diubah adalah yang URL-nya ada di `js/config.js`, dan berkas `Inti` menulis `APP_VERSION` yang sama dengan versi aplikasi. |
| `git push` ditolak “Updates were rejected … fetch first” | Ada perubahan di GitHub yang belum ada di laptop: `git pull --rebase origin main` lalu `git push` (B6). Jangan `--force`. |
| PIN Operator hilang | Jalankan `resetPinOperator`. |
| “PIN salah 5 kali” | Tunggu 15 menit atau minta reset PIN ke admin/operator. |
| WA tidak terkirim | Panel Operator → Sistem → Antrean notifikasi (lihat kolom respon); cek token, saklar WA, dan perangkat Fonnte terhubung. |
| Kwitansi PDF belum ada | PDF dibuat oleh antrean (±1 menit). Sementara pakai **Cetak → Simpan sebagai PDF**. |
| PDF tidak tampil di HP | Android membuka PDF di tab baru (keterbatasan browser HP). |
| `git push` ditolak “Password authentication is not supported” | Pakai Personal Access Token (B4). |
| Masuk dengan Google: “Email … belum terdaftar di akun mana pun” | Isi email akun Google itu di akunnya (**Kelola akun → Ubah → Email**), atau pilih akun Google yang benar. |
| Jendela Google menulis `origin_mismatch` / Error 400 | Origin di Google Cloud harus persis alamat situs, misalnya `https://bimbel2.vercel.app` (D2 langkah 3). Tunggu ±5 menit setelah mengubah. |
| “Email ini terpasang di lebih dari satu akun” | Biasanya data hasil impor. Kosongkan email itu di akun yang bukan miliknya. |

## J. Catatan & batasan versi ini

- Pembayaran manual (transfer + verifikasi). Tidak ada payment gateway.
- Video disimpan di YouTube (unlisted); data contoh tidak menyertakan link video.
- Backend diuji di simulator Google Apps Script (125 pemeriksaan alur + uji browser). Masuk dengan Google diuji dengan tiruan layanan Google; tombol Google asli dan pemeriksaan token oleh Google baru teruji setelah dipasang dengan Client ID sungguhan. Konversi HTML → PDF kwitansi (QR berbentuk tabel) bergantung pada konverter Google; bila QR pada PDF kurang rapi, kwitansi di aplikasi (Cetak → PDF) tetap memuat QR SVG yang valid.
- Batas kuota Apps Script/Gmail dapat berubah sewaktu-waktu oleh Google.
