/* ==========================================================================
   PrivatKu · Pemicu waktu (trigger) — tidak pernah berjalan saat halaman dibuka
   - pemicuTerbitBulanan : tanggal 1 pukul 06.00 WIB, terbit tagihan (batch 50, berlanjut otomatis)
   - pemicuHarian        : pukul 08.00 WIB, tandai Terlambat + pengingat WA H-0 + pengingat sesi + cadangan mingguan
   - pemicuMenit         : tiap 1 menit, kirim antrean notifikasi + hangatkan cache
   Kuota pemicu akun Gmail gratis ±90 menit/hari; pemicuMenit selesai < 1 dtk bila antrean kosong.
   ========================================================================== */
var BATCH_TERBIT = 50;

function pemicuMenit() {
  try { prosesAntrean_(10); } catch (e) { console.warn('antrean: ' + e.message); }
  try { if (prop_('KEEP_WARM', 'on') !== 'off') hangatkan_('tick'); } catch (e) { }
  setProp_('PEMICU_MENIT_TERAKHIR', CC.fmt(Date.now())); flushProp_();
}

function pemicuHarian() {
  pasangEnv_();
  var h = kunci_(function () {
    var a = CC.prosesHarianTagihan();
    a.pengingat_sesi = CC.pengingatJadwalHariIni();
    if (a.terlambat || a.pengingat_h0) CC.audit({ u: null }, 'pemicu.harian', CC.hariIni(), a);
    return a;
  });
  setProp_('PEMICU_HARIAN_TERAKHIR', CC.sekarang()); setProp_('PEMICU_HARIAN_HASIL', JSON.stringify(h)); flushProp_();
  if (new Date().getDay() === 0) { try { cadangkan_('otomatis mingguan'); } catch (e) { console.warn('cadangan: ' + e.message); } }
  try { prosesAntrean_(10); } catch (e) { }
}

function pemicuTerbitBulanan() { pasangEnv_(); terbitBertahap_(CC.periodeIni(), true); }
function pemicuTerbitLanjutan() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'pemicuTerbitLanjutan') ScriptApp.deleteTrigger(t); });
  pasangEnv_(); terbitBertahap_(prop_('TERBIT_PERIODE') || CC.periodeIni(), false);
}
// Proses massal dipecah per 50 siswa; posisi terakhir disimpan; lanjut otomatis bila mendekati batas 6 menit.
function terbitBertahap_(periode, baru) {
  var t0 = Date.now();
  if (baru || prop_('TERBIT_PERIODE') !== periode) { setProp_('TERBIT_PERIODE', periode); setProp_('TERBIT_POS', 0); setProp_('TERBIT_DIBUAT', 0); flushProp_(); }
  var ids = DB.all('Siswa').filter(function (s) { return s.status_aktif !== 'nonaktif'; }).map(function (s) { return s.id; }).sort();
  var pos = Number(prop_('TERBIT_POS', 0)), dibuat = Number(prop_('TERBIT_DIBUAT', 0));
  while (pos < ids.length) {
    if (Date.now() - t0 > 4.5 * 60000) {
      setProp_('TERBIT_POS', pos); setProp_('TERBIT_DIBUAT', dibuat); flushProp_();
      ScriptApp.newTrigger('pemicuTerbitLanjutan').timeBased().after(60 * 1000).create();
      console.log('Terbit ' + periode + ' berlanjut dari posisi ' + pos);
      return;
    }
    var batch = ids.slice(pos, pos + BATCH_TERBIT);
    var h = kunci_(function () { return CC.terbitkanTagihan({ u: null }, [periode], batch); });
    dibuat += h.dibuat; pos += batch.length;
    setProp_('TERBIT_POS', pos); setProp_('TERBIT_DIBUAT', dibuat); flushProp_();
  }
  kunci_(function () { CC.audit({ u: null }, 'pemicu.terbit', periode, { dibuat: dibuat, siswa: ids.length }); });
  setProp_('PEMICU_TERBIT_TERAKHIR', CC.sekarang()); setProp_('PEMICU_TERBIT_HASIL', JSON.stringify({ periode: periode, dibuat: dibuat, siswa: ids.length })); flushProp_();
}

/** Pasang ulang semua pemicu (aman diulang). Dipanggil otomatis oleh setupAppEnvironment. */
function pasangPemicu() {
  var nama = ['pemicuMenit', 'pemicuHarian', 'pemicuTerbitBulanan', 'pemicuTerbitLanjutan'];
  ScriptApp.getProjectTriggers().forEach(function (t) { if (nama.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('pemicuMenit').timeBased().everyMinutes(1).create();
  ScriptApp.newTrigger('pemicuHarian').timeBased().everyDays(1).atHour(8).create();
  ScriptApp.newTrigger('pemicuTerbitBulanan').timeBased().onMonthDay(1).atHour(6).create();
  setProp_('PEMICU_TERPASANG', CC.fmt(Date.now())); flushProp_();
  Logger.log('⏰ Pemicu terpasang: tiap menit (antrean), harian 08.00 (H-0), bulanan tgl 1 pukul 06.00 (tagihan).');
}
function hapusPemicu() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  setProp_('PEMICU_TERPASANG', ''); flushProp_();
  Logger.log('Semua pemicu dihapus.');
}
function statusPemicu_() {
  return ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
}
