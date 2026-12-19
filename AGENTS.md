# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v57.0.0/ before writing any code.

# Borang Ahli — 6 Tab + Statistik Kelengkapan Data — rekod keputusan (2026-09-29)

Rujukan penuh: `supabase/migrations/20260929000073_member_rombak_backup.sql`,
`20260929000074_member_form_rombak.sql`, `20260929000075_member_data_completeness_v2.sql`,
`components/member-form.tsx`, `lib/member-businesses.ts`, `lib/member-completeness.ts`,
`lib/member-completeness-report.ts`, `app/(app)/admin/statistik-kelengkapan-data.tsx`.

Rombak besar sama hari — struktur borang ahli tukar daripada 5 tab kepada 6
tab (Peribadi/Pendidikan/Pekerjaan/Perniagaan/Keluarga/Komitmen), dan Dashboard
Statistik Kelengkapan Data (dibina sejam sebelumnya, versi 5-kategori) tukar
serentak kepada 6 kategori. **Versi 5-kategori (`...072`) sudah digantikan —
jangan rujuk ia untuk logik semasa**, kekal dalam sejarah migration sahaja.

## Struktur 6 tab borang (`member-form.tsx`)

1. **Peribadi** — tidak berubah (medan sama, cuma nama tab ditukar daripada
   "Maklumat Diri").
2. **Pendidikan** — tidak berubah.
3. **Pekerjaan** — suis "Sudah Bekerja" diderivasi daripada
   `status_pekerjaan === 'bekerja'` (BUKAN kolum berasingan). ON: `sektor_pekerjaan`
   (chip 3-pilihan: `kerajaan`/`swasta`/`separuh_kerajaan_glc`), `jawatan_pekerjaan`,
   `nama_majikan`, `negeri_tempat_kerja` (dropdown 16 negeri, GANTI
   `alamat_tempat_kerja` yang dibuang), `anggaran_pendapatan_range` (letak
   akhir, nota "Untuk rekod dalaman persatuan sahaja"). OFF: dropdown 3
   pilihan (`suri_rumah`/`tidak_bekerja`/`pesara`).
4. **Perniagaan** (BAHARU) — table berasingan `member_businesses` (bukan
   kolum flat), satu ahli boleh ada BANYAK baris. Toggle "Ada Perniagaan"
   DIDERIVASI daripada `businesses.length > 0` (bukan kolum). Setiap baris:
   `mode` (online/offline/kedua_dua), `sub_kategori` (`text[]`, multi-select,
   disempitkan ikut mode), `nama_perniagaan`, `negeri_operasi`,
   `anggaran_pendapatan_range` (berasingan daripada Pekerjaan). RLS mirror
   `yuran_ledger`/`pipis_contributions`: pemilik sendiri (`my_member_id()`)
   ATAU `can_view_members()`/`can_edit_members()` sedia ada — tiada fungsi
   kebenaran baharu. Disimpan melalui `lib/member-businesses.ts`
   (`saveMemberBusinesses` mendiff draf terhadap baris asal — insert/update/
   delete terus, TIADA RPC pembalut).
5. **Keluarga** — SEMUA medan ibu bapa/isi rumah lama DIBUANG kekal
   (`pekerjaan_ibu`, `pekerjaan_bapa`, `bil_tanggungan_ibu_bapa`,
   `anggaran_pendapatan_isi_rumah_range`, `bil_tanggungan_selain_keluarga`).
   `status_perkahwinan` kini 3 nilai (`bujang`/`berkahwin`/`pernah_berkahwin`,
   GANTI `berkahwin_mbm`/`berkahwin_bukan_mbm` lama). Pasangan MBM vs Bukan
   MBM BUKAN lagi encoded dalam enum — ia UI-only, ditentukan medan mana
   (`spouse_member_id` atau `nama_pasangan`) yang terisi. `pernah_berkahwin`
   tambah medan baharu `sebab_bercerai_kematian`
   (`bercerai`/`kematian_pasangan`). `bil_anak = 0` kekal dikira TERISI.
6. **Komitmen** (GANTI nama "Jawatan") — DUA suis berasingan tersimpan
   sebagai kolum (`jawatan_ikhwan_aktif`, `jawatan_pas_aktif`, boolean, lalai
   `false`), GANTI `jawatan_disahkan_tiada` tunggal. Kedua-dua OFF = maksud
   sama dengan "tiada jawatan" dulu. `jawatan_ikhwan_3`/`jawatan_pas_3`
   DIBUANG kekal (tiada data pun, tidak masalah).

**Migration 074 reset data produksi (324 ahli) semasa rombak**: (a)
`status_perkahwinan`/`spouse_member_id`/`nama_pasangan` di-NULL untuk SEMUA
ahli (arahan eksplisit — model baharu, isi semula dari kosong); (b)
`status_pekerjaan` di-NULL untuk nilai retired (`berniaga_usahawan`,
`belajar_sepenuh_masa`, `bekerja_dan_belajar` — Perniagaan kini table
berasingan, TIADA baris `member_businesses` direka-reka daripada data lama
sebab mode/sub-kategori tiada dalam data asal); (c) `sektor_pekerjaan`
di-NULL (teks bebas lama tidak padan chip 3-pilihan baharu). Suis Komitmen
DIBACKFILL (bukan lalai `false` retroaktif seperti dulu) — `jawatan_ikhwan_aktif`/
`jawatan_pas_aktif` ditanda `true` untuk ahli yang SUDAH ADA data dalam
`jawatan_ikhwan_1/2`/`jawatan_pas_1/2`/`no_keahlian_pas`, supaya data sedia
ada tidak tersembunyi di sebalik suis yang nampak OFF. Snapshot rollback:
`backup_20260929.members_pre_rombak` (dicipta oleh migration `073`, di dalam
pangkalan data yang sama — bukan pg_dump luaran, Docker tidak tersedia semasa
rombak ini dijalankan).

## Formula 6 kategori Dashboard (`member_completeness_rows()`)

Peratus keseluruhan = (kategori siap ÷ 6) × 100%, dibundarkan ke integer
terdekat → 0/17/33/50/67/83/100%.

1. **Data Peribadi**, **2. Pendidikan** — tidak berubah daripada versi lama.
3. **Pekerjaan** — `status_pekerjaan` wajib + (jika `= 'bekerja'`) sektor,
   jawatan, majikan, negeri, pendapatan semua wajib.
4. **Perniagaan** (BAHARU) — Siap jika ahli TIADA baris `member_businesses`
   (automatik siap), ATAU SEMUA barisnya lengkap (mode + ≥1 sub-kategori +
   nama + negeri + pendapatan).
5. **Keluarga** — Siap jika `bujang` (automatik siap), ATAU
   (`berkahwin`/`pernah_berkahwin` DAN pasangan (MBM/nama) DAN `bil_anak`
   terisi DAN, jika `pernah_berkahwin`, `sebab_bercerai_kematian` terisi).
6. **Komitmen** — Siap jika kedua-dua suis OFF, ATAU (mana-mana suis ON dan
   medan berkaitannya semua terisi).

**Dikecualikan terus** (sama seperti dulu): `full_name`, `generasi`, `email`,
`nombor_ahli`, `pembiayaan_lain`, `nama_anak`.

**Ahli yang dikira**: hanya `not disekat`. **Kebenaran**: sama seperti dulu —
kedua-dua RPC guna `can_view_members()`, logik dikongsi melalui
`member_completeness_rows()` (fungsi dalaman, tidak di-grant kepada
`authenticated`).

## Muat naik Excel (`ahli-upload` / `lib/ahli-import.ts`)

9 lajur Excel (`AlamatTempatBekerja`, `JenisPerniagaan`,
`AnggaranPendapatanIsiRumah`, `BilTanggunganSelainKeluarga`, `PekerjaanIbu`,
`PekerjaanBapa`, `BilTanggunganIbuBapa`, `JawatanIkhwan3`, `JawatanPas3`)
KEKAL dalam `AHLI_COLUMNS`/fail eksport (bentuk fail tidak berubah bilangan
lajur — sama corak dengan `NoTel2`/`Pekerjaan`/`Role`/`BilTanggungan` sedia
ada) tetapi SENTIASA kosong — field DB-nya sudah tiada. `negeri_tempat_kerja`
dan `sebab_bercerai_kematian` (baharu) TIDAK boleh diisi melalui Excel
(diisi kemudian dalam borang).

Berbeza daripada `jawatan_disahkan_tiada` lama (yang muat naik semula
menetapkannya semula ke `false`): `jawatan_ikhwan_aktif`/`jawatan_pas_aktif`
DIDERIVASI semasa import daripada kehadiran `JawatanIkhwan1/2`/
`JawatanPas1/2`/`NoKeahlianPas` dalam baris itu — sebab kedua-dua medan ini
berkait TERUS dengan data yang datang dari Excel; lalai `false` akan
menyembunyikan jawatan yang baru diimport pada setiap muat naik semula, bukan
sekali sahaja seperti kes `jawatan_disahkan_tiada`.

`toStatusPekerjaan()`: `berniaga_usahawan`/`belajar_sepenuh_masa`/
`bekerja_dan_belajar` DIBUANG (retired). 'BERNIAGA'/'USAHAWAN' sengaja pulang
`null` (amaran sedia ada menangkapnya) — TIADA percubaan reka baris
`member_businesses` daripada teks bebas. 'BELAJAR' bersendirian (tiada
'BEKERJA') pulang `tidak_bekerja` (benar, bukan rekaan — `status_pengajian`
menjejaki fakta belajar secara berasingan).

# Rombak Tab Pendidikan (borang ahli) — rekod keputusan (2026-09-29)

Rujukan penuh: `supabase/migrations/20260929000076_pendidikan_rombak_backup.sql`,
`20260929000077_pendidikan_rombak.sql`, `20260929000078_member_data_completeness_v3.sql`,
`components/member-form.tsx` (tab Pendidikan), `lib/schools.ts`,
`lib/member-education.ts`, `app/(app)/admin/senarai-sekolah.tsx`.

Susulan sama hari kepada rombak 6-tab di atas — hanya tab Pendidikan berubah,
5 tab lain KEKAL. Dua perubahan struktur:

1. **`sekolah` (teks bebas) → `sekolah_id` (FK kepada `schools`, BAHARU)** —
   senarai sekolah kini diurus admin (skrin `admin/senarai-sekolah.tsx`),
   bukan senarai tetap dalam kod. RLS sama corak PERSIS `generations`: baca
   terbuka, tulis Super Admin sahaja (`is_super_admin()`) — dipilih kerana
   ia sepadan bentuk/tujuan yang sama (senarai rujukan kecil untuk dropdown),
   BUKAN `can_edit_members()`. `members.sekolah_id` guna `on delete
   restrict` (sama seperti `members.generasi`) — padam sekolah yang masih
   dirujuk ahli DITOLAK oleh DB, admin mesti nyahaktifkan (`aktif = false`)
   dahulu; skrin admin ada butang sunting nama (generasi tidak, kerana kod
   generasi ialah kunci rujukan stabil, nama sekolah bukan).
2. **8 medan pendidikan flat pada `members` → table `member_education`
   (BAHARU, satu-ke-banyak, sama corak `member_businesses`)** — `tahap_pendidikan`,
   `status_pengajian`, `nama_institusi`, `alamat_institusi`, `tahun_pengajian`,
   `jurusan_pengajian`, `sumber_pembiayaan`, `pembiayaan_lain` DIBUANG kekal.
   Seorang ahli boleh merekod BEBERAPA peringkat pendidikan selepas SPM
   (`peringkat`: stpm/diploma/matrikulasi/asasi/sijil_tvet/program_perguruan/
   sarjana_muda/sarjana/phd/lain_lain; `jurusan`; `institusi`;
   `status_pengajian`: tamat/sedang_menjalani; `sumber_pembiayaan` — HANYA
   bermakna bila `status_pengajian = 'sedang_menjalani'`, ptptn/jpa/
   biasiswa_lain/sendiri/lain_lain). TIADA toggle "Ada Pendidikan" (tidak
   seperti Perniagaan) — senarai terus dipapar dengan butang "+ Tambah
   Tahap", mula kosong; senarai kosong tetap dikira SIAP dalam Dashboard
   (ahli yang tidak pernah lanjut pengajian selepas SPM bukan "tak lengkap").

**Data lama TIDAK dipadan automatik** — `sekolah` (teks) di-NULL-kan terus
untuk SEMUA ahli (tidak cuba dipadan kepada `schools` baharu), dan 8 medan
flat lama TIDAK dipindah ke `member_education` (mod baharu — peringkat
selepas SPM berstruktur — tidak wujud dalam data lama). Sama falsafah dengan
rombak 6-tab: biar diisi semula dari kosong. Snapshot rollback:
`backup_20260929.members_pre_pendidikan_rombak`.

**Formula Dashboard (v3, `member_completeness_rows()`)** — kategori
Pendidikan (nama KEKAL, formula berubah): Siap jika `sekolah_id` diisi, DAN
(senarai `member_education` kosong ATAU setiap baris lengkap: jurusan +
institusi terisi, dan `sumber_pembiayaan` terisi hanya bila
`status_pengajian = 'sedang_menjalani'`). Lima kategori lain (Data Peribadi,
Pekerjaan, Perniagaan, Keluarga, Komitmen) TIDAK berubah daripada v2.

**Konsequen wajib (bukan skop tambahan)**: `member_statistics()` (Rumusan
Ahli) mengira kategori "Sekolah" daripada `m.sekolah` teks lama dipadan
senarai tetap — dengan `sekolah_id` (FK dinamik), block itu ditulis semula
sebagai JOIN kepada `schools` (kiraan ikut `sekolah_id`, label = nama
sekolah, `null` → "Tiada Rekod"). `members_full_export()` juga ditulis
semula — 8 medan flat dibuang, `sekolah` (nama) diselesai melalui JOIN
kepada `schools` (bukan lagi kolum terus); `member_education` (1-ke-banyak)
TIDAK disertakan, sama keputusan seperti `member_businesses`.

**Perkaderan Usrah Sekolah (naqib/mad'u) TIDAK tersentuh** — table
`sekolah_usrah_groups.sekolah` (teks bebas, konsep BERBEZA sepenuhnya
daripada `members.sekolah_id`) sebelum ini secara kebetulan berkongsi
senarai `SEKOLAH_OPTIONS` yang sama daripada `types/database.ts`. Selepas
`SEKOLAH_OPTIONS` dibuang (khusus untuk `members.sekolah` lama), senarai
tetap 8 nama sekolah itu DIPINDAH menjadi konstanta tempatan dalam
`app/(app)/admin/usrah-group-create.tsx` sendiri (satu-satunya pengguna) —
bukan dipulihkan ke `types/database.ts`.

**Muat naik Excel**: `sekolah` (teks bebas) TIDAK dipetakan kepada
`sekolah_id` — nama lama tidak boleh dipadan selamat kepada FK baharu, ahli
isi semula pilih dari dropdown. 7 lajur pendidikan flat (`NamaInstitusi`,
`AlamatInstitusi`, `TahunPengajian`, `JurusanPengajian`,
`PembiayaanPengajian`, `NyatakanPembiayaan`, `TahapPendidikan`) KEKAL dalam
`AHLI_COLUMNS`/fail eksport (bentuk fail tidak berubah) tetapi SENTIASA
kosong. Lajur bacaan sahaja `StatusPengajian` (di hujung fail, luar
`AHLI_COLUMNS`) DIBUANG kekal — bukan dikekalkan kosong seperti 7 di atas,
kerana ia konsep "satu status" yang sudah tidak wujud (per-entry kini,
1-ke-banyak) dan mengekalkannya kosong akan mengelirukan, bukan konsisten.

**Nota infra**: sejarah migration CLI (`supabase_migrations.schema_migrations`)
sebelum ini hanya merekodkan `20260906000001`–`20260906000008` — migration
`20260907000009` hingga `20260929000071` telah live di production tetapi
tidak direkod (dulu ditampal manual ke SQL Editor sebelum CLI berfungsi
penuh). Dibaiki 2026-09-29 dengan `supabase migration repair --status
applied <63 versi> --linked` (bookkeeping sahaja, tiada SQL lama dijalankan
semula) supaya `supabase db push --linked` betul-betul selektif sejak itu.

# Rombak Tab Pekerjaan (borang ahli) — rekod keputusan (2026-09-30)

Rujukan penuh: `supabase/migrations/20260929000079_pekerjaan_rombak_backup.sql`,
`20260929000080_pekerjaan_rombak.sql`, `20260929000081_member_data_completeness_v4.sql`,
`components/member-form.tsx` (tab Pekerjaan), `types/database.ts`.
Bahagian "Pekerjaan" dalam rekod rombak 6-tab di atas (chip 3-pilihan sektor,
`10000+`) sudah digantikan oleh yang berikut.

**Kekal**: `status_pekerjaan`, `jawatan_pekerjaan`, `nama_majikan`,
`negeri_tempat_kerja` (struktur DB tidak berubah). **Tiada kolum Pekerjaan
dibuang** — selain lima itu dan `anggaran_pendapatan_range`, tiada lagi medan
Pekerjaan pada `members` (`alamat_tempat_kerja` sudah dibuang oleh 074).

**`sektor_pekerjaan`** — dropdown (bukan chip/segmented lagi), 4 nilai:
`kerajaan`/`swasta`/`glc`/`sendiri`. `separuh_kerajaan_glc` lama dipetakan ke
`glc` oleh migration 080.

**7 kolum baharu (dropdown cascade dari sektor)**, semua nullable, diskop
oleh UI (sektor bertukar → medan sektor lain dikosongkan; swasta↔glc kongsi
dropdown yang sama jadi kekal):
- `kerajaan`: `bidang_kerajaan` (16 pilihan) + `bidang_kerajaan_lain_teks`
- `swasta`/`glc`: `kumpulan_bidang_swasta` (5) → `bidang_khusus_swasta`
  (bergantung kumpulan; nilai unik merentas kumpulan kecuali `lain_lain`,
  jadi satu CHECK gabungan; padanan kumpulan↔bidang dikawal UI sahaja) +
  `bidang_khusus_swasta_lain_teks`
- `sendiri`: "Anda berniaga?" ialah suis `businesses.length > 0` yang SAMA
  dengan "Ada Perniagaan" di tab Perniagaan (kongsi state, bukan kolum
  baharu). Ya → mesej arah ke tab Perniagaan sahaja (`jenis_kerja_sendiri`
  dikosongkan). Tidak → `jenis_kerja_sendiri` (`pekerja_gig`/`freelance`/
  `lain_lain`) + `bidang_kerja_sendiri_lain_teks`.

**Pendapatan**: bracket bawah kekal (`<1000`, `1000-2999`, `3000-4999`,
`5000-9999`); `10000+` diganti `10000-14999`, `15000-19999`, `20000+`.
Ia berkongsi satu senarai (`PENDAPATAN_RANGE_OPTIONS`) dengan
`member_businesses`, jadi CHECK kedua-dua table ditukar. `10000+` lama
di-NULL-kan (tak boleh dipetakan selamat ke satu bracket). Snapshot rollback:
`backup_20260929.members_pre_pekerjaan_rombak` dan
`backup_20260929.member_businesses_pre_pekerjaan_rombak`.

**Dashboard (v4)** — kategori Pekerjaan: `status_pekerjaan` wajib; bila
`bekerja`, sektor/jawatan/majikan/negeri/pendapatan wajib (jawatan + majikan TIDAK wajib bila sektor `sendiri`) DAN bidang ikut
sektor (kerajaan: bidang; swasta/glc: kumpulan + bidang khusus; sendiri:
siap jika ada baris `member_businesses`, jika tidak `jenis_kerja_sendiri`;
`lain_lain` menuntut teks). Bentuk output `member_completeness_rows()` tidak
berubah → `create or replace`, tiada drop.

**`member_statistics()` TIDAK diubah** — ia tidak pernah ada kategori
"Sektor Pekerjaan" (hanya jantina/generasi/sekolah/kawasan/status pekerjaan/
status perkahwinan/negeri). `members_full_export()` ditambah 7 kolum baharu
(drop+create); fail Excel tidak memaparkannya.

**Muat naik Excel**: bentuk fail tidak berubah. `ParsedMember` kini
mengecualikan `sektor_pekerjaan` + 7 medan Bidang supaya upsert TIDAK
menimpa pilihan borang dengan `null` (sebelum ini `sektor_pekerjaan: null`
dihantar setiap kali). `toPendapatanRange()` dikemas kini ke bracket baharu
(<15000 → `10000-14999`, <20000 → `15000-19999`, selebihnya `20000+`).

## Susulan Pekerjaan (2026-09-30, migration 082–083, sudah live di produksi)

Rujukan: `20260929000082_pekerjaan_pesara_backup.sql`,
`20260929000083_pekerjaan_pesara_dan_completeness_v5.sql`. Mengatasi butiran
"Anda berniaga?"/sendiri dan formula Pekerjaan dalam bahagian di atas.

- **Status Pekerjaan**: suis ditulis "Bekerja" / "Tidak Bekerja" (lalai
  Tidak Bekerja). OFF -> dropdown sub-status (Suri Rumah/Pesara/Tidak
  Bekerja); `status_pekerjaan` kekal 4 nilai. Pesara -> teks bebas baharu
  `members.bidang_pekerjaan_lama` (dikosongkan bila bukan pesara). **TIDAK
  wajib** dalam kelengkapan (data lama/opsyenal).
- Label medan `jawatan_pekerjaan` kini "Jawatan" sahaja.
- **Sendiri**: suis "Berniaga"/"Tidak Berniaga" = state `businesses.length > 0`
  yang sama dengan tab Perniagaan (tiada kolum baharu). Berniaga -> mesej ke
  tab Perniagaan SAHAJA (jenis/bidang dikosongkan; medan lain disembunyikan).
  Tidak Berniaga -> Jenis Pekerjaan, "Bidang" (teks bebas, SENTIASA
  dipaparkan; guna kolum sedia ada `bidang_kerja_sendiri_lain_teks` — nama
  kekal walau tidak lagi khusus `lain_lain`), Jawatan, "Syarikat/Jenama yang
  Berkaitan (jika ada)" (`nama_majikan`, label sendiri sahaja), Negeri,
  Pendapatan.
- **Kelengkapan v5**: sendiri + ada perniagaan -> Pekerjaan siap; sendiri
  tanpa perniagaan -> jenis + bidang + negeri + pendapatan wajib (jawatan &
  majikan tidak). Kerajaan/swasta/glc tidak berubah. `ParsedMember` juga
  mengecualikan `bidang_pekerjaan_lama`; `members_full_export()` +1 kolum.

## Susulan 2 Pekerjaan (2026-09-30, migration 084, sudah live di produksi)

- "Bekerja/Tidak Bekerja" dan "Berniaga/Tidak Berniaga" kini `Segmented`
  (sama komponen Status Perkahwinan), bukan suis; logik/lalai tidak berubah.
- Selagi Sektor Pekerjaan "Sila pilih", tiada medan lain dipaparkan.
- Sendiri (Tidak Berniaga): `jenis_kerja_sendiri` +`pencipta_kandungan`
  (migration 084 melonggarkan CHECK sahaja); medan Jawatan DIBUANG dari UI
  untuk sendiri; `bidang_kerja_sendiri_lain_teks` berlabel "Nama Pekerjaan".
- `member_completeness_rows()` TIDAK berubah — cabang sendiri (v5) memang
  tidak merujuk jawatan/majikan.

# Tab Kesihatan (borang ahli) — rekod keputusan (2026-09-30, migration 085)

Rujukan: `supabase/migrations/20260929000085_member_health_issues.sql`,
`components/member-health-tab.tsx`, `lib/member-health.ts`, `types/database.ts`.
Tab ke-7 (Kesihatan) selepas Komitmen. Tiada snapshot dijana (hanya table +
fungsi baharu, tiada data sedia ada disentuh).

- **Table `member_health_issues`** (1-ke-banyak, sama corak `member_businesses`):
  `jenis_masalah` (CHECK 14 nilai), `nama_penyakit`, `ada_temujanji_hospital`
  (boolean nullable: true=Ya), `keterangan_lain` (hanya `lain_lain`). `tiada`
  dan `tidak_mahu_nyatakan` tiada medan tambahan; 11 kategori lain + `lain_lain`
  ada nama penyakit + temujanji.
- **RLS LEBIH KETAT** — `can_view_health(member_id)` / `can_edit_health(member_id)`:
  pemilik sendiri, Super Admin, admin department `KESIHATAN AHLI` (KHUSUS sejak migration 149, 2026-10-13; sebelum itu `LAJNAH KEBAJIKAN` — admin Kebajikan umum KINI TIDAK lagi ada akses; eksport `members_export_kesihatan()` pun sama)
  (`admin_assignments` via `has_department_access`, view=`can_view`,
  edit=`can_edit`). Admin JABATAN DATA & SUMBER MANUSIA TIDAK mendapat akses.
  Sengaja TIDAK bergantung pada padanan teks carta organisasi.
- **Komponen berdikari** — `MemberHealthTab` memuat/menyimpan sendiri dengan
  butang Simpan sendiri, BUKAN melalui `MemberForm.onSave` (akses berbeza
  daripada tab lain). Pengguna tanpa `can_view_health` nampak notis sahaja.
- **`get_rais_lajnah_kebajikan()`** — RPC `security definer` (nama + `no_tel`),
  terbuka kepada ahli log masuk, untuk mesej "Tidak mahu nyatakan" (+ pautan
  `wa.me`). Padanan pada `org_positions` (ejaan sebenar DB): `bahagian ilike
  '%Lajnah Kebajikan%'` (meliputi "Lajnah Kebajikan (LK)") dan `jawatan` tepat
  `Rais` (abaikan huruf besar/kecil). Untuk PAPARAN kenalan sahaja, bukan
  kebenaran. Jawatan kosong / tiada `no_tel` -> mesej tanpa pautan.
- **Dikecualikan dengan sengaja** (data sensitif): Dashboard Kelengkapan Data,
  `lib/ahli-import.ts`, `lib/member-sheet.ts`/eksport, `members_full_export()`.

# Keluarga + Jawatan Rasmi + Kemaskini Terakhir (2026-09-30, migration 086–087, sudah live di produksi)

Rujukan: `20260929000086_keluarga_jawatan_backup.sql` (snapshot
`backup_20260929.members_pre_keluarga_jawatan`), `20260929000087_keluarga_jawatan_rasmi.sql`,
`lib/nric.ts`, `components/member-form.tsx`, `components/self-update-status.tsx`.

- **`nama_anak` DIBUANG** (kolum + medan borang). `list_mbm_couples()` ditulis
  semula tanpanya (drop+create), skrin `ahli-mbm.tsx` tidak lagi memaparkannya.
  `bil_anak` kekal.
- **"Kemaskini terakhir"**: `formatSelfUpdated()` kini tarikh + masa sebenar
  ("30 Sep 2026, 11:14 AM", waktu peranti) — bukan "X hari lalu". Digunakan
  `SelfUpdateStatus`, `SelfUpdateAdminNote`, `admin/ahli-list.tsx`. Tiada DB.
  (Laporan kelengkapan/tarikh lain memang sudah tarikh mutlak.)
- **`members.jawatan_rasmi`** (teks nullable). Hanya `can_edit_jawatan_rasmi()`
  = `has_department_access('SETIAUSAHA', true)` (+ Super Admin, dirangkumi).
  Department SETIAUSAHA = pemilik carta organisasi, BUKAN JABATAN SETIAUSAHA /
  TIMBALAN SETIAUSAHA. Dikuatkuasakan dua lapis: RPC `set_jawatan_rasmi()`
  (laluan tulis biasa — admin SETIAUSAHA belum tentu ada UPDATE pada `members`)
  + trigger `members_guard_jawatan_rasmi` (tolak perubahan langsung oleh
  sesiapa lain, TERMASUK ahli sendiri dan admin JABATAN DATA). Borang: medan
  + butang "Simpan Jawatan" sendiri dalam Maklumat Keahlian (panel Admin
  sahaja), berasingan daripada Simpan utama; tidak melalui `updateMember`.
  Halaman `ahli-detail` masih memerlukan kebenaran LIHAT ahli (JABATAN DATA)
  untuk dibuka — admin SETIAUSAHA tanpa itu belum ada skrin untuk menyuntingnya.
- **Data Utama profil** kini satu baris setiap item ("Generasi: …", "Emel: …",
  "Kawasan Usrah: …"); baris "Jawatan: …" HANYA bila `jawatan_rasmi` ada.
  Direktori: `list_members_directory()` +`jawatan_rasmi` (drop+create),
  dipaparkan di kad `ahli-view` (mobile + panel desktop), tiada baris jika kosong.
- **Baitul Muslim**: `members.cenderung_baitul_muslim` (boolean nullable,
  true=Ya). Soalan dipaparkan bila `status_perkahwinan = 'bujang'` DAN umur > 22.
  TIADA kolum tarikh lahir — umur diterbit daripada 6 digit NRIC (`lib/nric.ts`,
  peraturan abad sama `birthday_today()`); NRIC tak sah/kosong = soalan tidak
  dipaparkan. Status bertukar keluar daripada bujang mengosongkan jawapan.
- **Keputusan**: `member_completeness_rows()` TIDAK diubah — kedua-dua medan
  baharu tidak wajib (jawatan_rasmi ditetapkan admin, bukan diisi ahli; Baitul
  Muslim ialah soalan pilihan bersyarat, bujang kekal "automatik siap").
  `members_full_export()`/Excel TIDAK diubah; `ParsedMember` mengecualikan
  kedua-dua medan supaya upsert import tidak menimpanya.

## Pembetulan: Jawatan dari carta organisasi (2026-09-30, migration 088–089, sudah live di produksi)

Menggantikan butiran `jawatan_rasmi` dalam bahagian "Keluarga + Jawatan Rasmi"
di atas — reka bentuk medan manual itu SALAH FAHAM. Jawatan kini automatik
daripada `org_positions` (carta organisasi).

- **Dibuang** (089; snapshot `backup_20260929.members_pre_jawatan_revert` oleh
  088): kolum `members.jawatan_rasmi`, RPC `set_jawatan_rasmi()`, fungsi
  `can_edit_jawatan_rasmi()`, trigger `members_guard_jawatan_rasmi`, UI "Simpan
  Jawatan" dalam `ahli-detail`.
- **Paparan**: "{jawatan} - {bahagian}" (dash berjarak; migration 090), bahagian tanpa akhiran kurungan (cth "Rais" + "Lajnah Kebajikan (LK)" -> "Rais - Lajnah Kebajikan"; tidak digandakan jika jawatan sudah menyebut bahagian),
  satu baris tanpa label, di Data Utama profil dan kad Direktori (`ahli-view`
  mobile + desktop). Ahli tiada rekod carta -> tiada baris.
- **Pilihan bila >1 rekod**: yang PERTAMA ikut urutan carta sedia ada
  (`display_order`, kemudian `created_at`).
- **Sumber data**: `list_members_directory()` (drop+create) memulangkan
  `jawatan` melalui `left join lateral` pada `org_positions` (ikut `member_id`).
  Profil & `ahli-detail` guna `list_org_chart()` sedia ada
  (`jawatanForMember()` dalam `lib/org-chart.ts`) — tiada RPC baharu.
- `cenderung_baitul_muslim`, pembuangan `nama_anak` dan format "Kemaskini
  terakhir" dalam bahagian yang sama KEKAL.

## Penarafan Ahli dan Generasi — pembetulan `jawatan_pas_3` (2026-09-30, migration 091, sudah live di produksi)

`activity_scores_internal()` (versi semasa = `20260916000045_yuran_toyyibpay.sql`,
BUKAN 039) masih merujuk `members.jawatan_pas_3` yang dipadam 074 -> fungsi
plpgsql hanya gagal ketika dipanggil, menjatuhkan `member_activity_score()`,
`generasi_terbaik()`, `my_activity_rank()`. 091 = salinan tepat versi 045 tanpa
baris itu. Logik komponen 5 (Jawatan PAS) TIDAK diubah. PELAJARAN: `drop column`
pada `members` mesti disusuli imbasan grep semua fungsi plpgsql untuk nama kolum.

**Susulan (migration 092, sudah live di produksi)**: komponen 5 (Jawatan PAS) dalam
`activity_scores_internal()` kini guna `members.jawatan_pas_aktif` SAHAJA
(true = 1 markah, false/null = 0) — bukan lagi teks `jawatan_pas_1/2`.
Komponen lain tidak berubah (salinan tepat versi 091). Kesan: ahli dengan
`no_keahlian_pas` sahaja (suis dibackfill ON oleh 074) kini dapat 1 markah;
suis dimatikan = 0 walaupun teks jawatan masih ada.

## Segerak `bil_anak` + `tahun_berkahwin` antara pasangan MBM (2026-09-30, migration 098)

Rujukan: `20260929000098_sync_bil_anak_pasangan.sql` (snapshot
`backup_20260929.members_pasangan_pre_sync`). Kedua-dua medan per-ahli tidak
pernah disegerakkan, jadi pasangan dipautkan boleh berbeza dan `list_mbm_couples()`
(`coalesce(a, b)`) memaparkan nilai salah seorang sahaja.

- **Peraturan: kemas kini TERAKHIR menang** (setiap medan berasingan). Ubah medan
  pada ahli berpasangan (pautan DUA HALA) -> pasangan diikutkan (trigger
  `members_sync_spouse_shared_fields`, hanya medan yang berubah). Pautan baharu
  (`sync_spouse_link()` dilanjutkan): diubah dalam simpanan yang sama menang;
  satu kosong -> yang terisi; kedua-dua terisi & berbeza -> `self_updated_at`
  lebih baru, sama/kosong -> nilai lebih besar. Logik dalam `pick_bil_anak()` /
  `pick_tahun_berkahwin()`, dikongsi dengan pembaikan data.
- Pembaikan data 2026-09-30: 1 pasangan (0145/0133) diselaraskan. Selepas itu
  `ahli-mbm.tsx` tidak perlu diubah — dua nilai sentiasa sama.
- **Known minor issue (belum disentuh, semak lain hari):** ahli 0145 dipautkan
  MBM tetapi `status_perkahwinan` NULL. Senarai Ahli MBM tidak bergantung padanya.

# Permohonan Zakat / Bantuan (one-off) — TABUNG ZAKAT (2026-10-13, migration 148, sudah live di produksi)

Rujukan: `supabase/migrations/20261013000148_permohonan_bantuan.sql`, `lib/bantuan.ts`,
`app/(app)/bantuan*.tsx` (ahli), `app/(app)/admin/bantuan*.tsx` (admin), `lib/department-access.ts`
(`useZakatAccess`). Migration HANYA menambah (department/table/fungsi/polisi) dan menulis semula
`admin_notifications()` (+ blok ke-3), tiada snapshot. Diuji pada Postgres 16 tempatan dengan skema tiruan
(bukan Supabase sebenar): ~80 semakan aliran + keselamatan lulus. Migration 148 ditulis semula (belum pernah
dijalankan di produksi) apabila borang manual Google Form diberikan — tiada migration 149.

- **Dua borang satu halaman** (`bantuan-borang.tsx`, param `kategori`): `belajar` dan `bekerja` (Bekerja/Berkahwin),
  ikut Google Form manual LK. Pilihan/dropdown/chip: status (bujang/berkahwin/lain-lain), tahap pendidikan, tinggal di,
  pembiayaan (multi), sebab keperluan (multi), Ya/Tidak, bank (senarai bank + Lain-lain), bilangan (dropdown 0–20).
  Medan disembunyikan mengikut kategori/status (bujang: ibu bapa + adik beradik; berkahwin: bil. anak). Pendapatan
  keluarga/pemohon NULL = belum diisi, RM0 sah. Nama/telefon/generasi diprafill dan disalin sahaja (profil tidak berubah).
- **Boleh dimohon berulang** (bulan-bulan berikutnya): TIADA had dikuatkuasakan. Admin nampak penanda "kemungkinan
  pertindihan" jika pemohon sama ada permohonan lain pada bulan kalendar yang sama (hanya penanda).
- **Skrin selepas hantar**: mesej 7–14 hari bekerja + kenalan LK (pautan WhatsApp) — kenalan di `KENALAN_LK` dalam
  `lib/bantuan.ts` (belajar: Syamsul Irham i17; bekerja: Zulkifli Che Noh i07; Muslimat sama: Izzah Atirah i16, Ili
  Syafaf Amani i15). Tukar kenalan = sunting konstanta itu (perlu build baharu).
- **AKSES ADMIN = department KHUSUS `TABUNG ZAKAT`** (dicipta oleh migration 148), BUKAN `LAJNAH KEBAJIKAN` (yang
  mengurus data ahli/kesihatan). Admin Kebajikan sedia ada TIDAK nampak permohonan — diuji (RLS, RPC, notifikasi).
  Super Admin dirangkumi. Lihat=can_view, tindakan=can_edit. Hub Admin: seksyen "Tabung Zakat" berasingan
  (`useZakatAccess`). **Selepas migration dijalankan, tugaskan admin zakat ke TABUNG ZAKAT (Hub Admin → Admin).**
- **Dokumen sokongan DIBUANG** (borang manual tidak memintanya): tiada table `bantuan_documents`, tiada bucket
  `bantuan-docs`, tiada muat naik — jadi tiada objek yatim dan tiada fail dalam Storage.
- **TIADA akaun bank pada borang.** Selepas permohonan `approved`, ahli menghantar gambar kod QR (DuitNow) dari
  skrin `bantuan-info` (`uploadBantuanQr` → bucket PERSENDIRIAN `bantuan-qr`, JPG/PNG maks 2 MB, mampat JPEG di klien,
  didaftar oleh RPC `bantuan_set_qr`; QR baharu menggantikan lama, objek lama dipadam klien cuba-terbaik). Muat naik
  storage hanya dibenarkan pemilik bila status `approved`; baca = pemilik + admin TABUNG ZAKAT (URL bertandatangan 5 min).
  Admin Kebajikan lain tiada akses. Objek yatim (muat naik tanpa daftar) tidak dibersihkan automatik.
- **Tulisan hanya melalui RPC `bantuan_*`** (`security definer`); `authenticated` hanya ada SELECT. Status,
  `jumlah_diluluskan`, pelulus ditetapkan pelayan. Peralihan: draft→submitted (ahli), submitted→under_review,
  under_review→needs_information/approved/rejected (admin), needs_information→submitted (ahli). approved/rejected
  muktamad. `bantuan_submit` idempoten; `id` draf dijana klien. Jumlah dimohon TIADA (borang tidak memintanya) —
  admin menetapkan `jumlah_diluluskan` (1–1,000,000) semasa meluluskan.
- **Data sulit admin dalam table berasingan** (`bantuan_admin_notes`, baris `bantuan_history` dengan `terlihat_ahli=false`).
  Permohonan SENDIRI dikecualikan daripada senarai/notifikasi/tindakan admin (RLS + RPC); pentadbir lain mesti menyemaknya.
- **Persaingan**: lajur `versi`; tindakan admin menghantar `versi` → 40001 jika sudah berubah. Nombor rujukan
  `BNT-<tahun>-<6 digit>` melalui `bantuan_counters`, diberi sekali pada hantar pertama.
- **Notifikasi (dalam-app sahaja, BUKAN push ke peranti — tiada expo-notifications/FCM dalam projek)**:
  admin — blok dalam `admin_notifications()` (bilangan permohonan `submitted`, termasuk yang dihantar semula; tiada nama/jumlah),
  muncul pada loceng Hub Admin. Ahli — `bantuan_notifikasi_ahli()` (diterbitkan): permohonan `needs_information` ATAU
  `approved`/`rejected` yang `keputusan_dilihat_at` masih NULL; dipapar sebagai banner `BantuanNotice` di Utama + subtitle
  menu Arkib; keputusan ditanda dilihat (`bantuan_tandakan_dilihat`) bila ahli membuka `bantuan-info`. Kelulusan BUKAN
  bayaran — UI tidak pernah memaparkan "Dibayar".
- **Dikecualikan dengan sengaja** (data sensitif): Dashboard Kelengkapan Data,
  `lib/ahli-import.ts`, `lib/member-sheet.ts`/eksport, `members_full_export()`.


# Maklum Balas gaya chat — ahli <-> department (2026-10-13, migration 151, sudah live di produksi)

Rujukan: `supabase/migrations/20261013000151_feedback_chat.sql`, `lib/feedback-chat.ts`,
`app/(app)/maklum-balas.tsx` (ahli: senarai + chat baharu), `app/(app)/maklum-balas-chat.tsx` (skrin
perbualan dikongsi), `app/(app)/admin/maklum-balas-chat.tsx` (peti masuk admin), `components/feedback-notice.tsx`.

- **Ahli pilih department** (dropdown daripada `feedback_departments()` = semua department aktif; label paparan
  dalam `DEPARTMENT_LABELS`, lib/feedback-chat.ts) lalu mulakan chat. Admin department itu (can_view = lihat,
  can_edit = balas) dan Super Admin melihat/membalas. Sejarah penuh kekal untuk kedua-dua pihak.
- Table `feedback_threads` + `feedback_messages`; SELECT sahaja untuk `authenticated`, tulis melalui RPC
  (`feedback_start/send/mark_read`). Status baca dikongsi: `admin_read_at` (mana-mana admin department),
  `member_read_at`. Had 30 mesej ahli sejam. Perbualan SENDIRI dikecualikan daripada peti masuk/notifikasi admin.
- **Notifikasi dalam-app sahaja**: admin — blok ke-4 `admin_notifications()` (bilangan perbualan belum dibaca,
  hilang bila dibuka); peti masuk di Hub Admin (seksyen "Maklum Balas Ahli", dipaparkan bila `feedback_admin_inbox()`).
  Ahli — `FeedbackNotice` di Utama + lencana jubin Maklum Balas di Direktori (`feedback_member_unread()`).
  Skrin chat memuat semula setiap 10 saat (tiada realtime/push).
- **Maklum balas lama** (`app_feedback`) kekal arkib baca-sahaja Super Admin ("Arkib Maklum Balas Lama"),
  TIDAK dimigrasikan. Skrin tab tersembunyi kekal terpasang: skrin chat/borang guna `key` + param `n` (cap masa).
- Diuji pada Postgres 16 tempatan dengan skema tiruan (akses, balas, tanda baca, RLS); blok `admin_notifications()`
  TIDAK diuji (bergantung pada migration 148).

## Maklum Balas ikut department (2026-10-13, migration 152, sudah live di produksi)

Menggantikan peti masuk tunggal (151): TIAP seksyen department di Hub Admin ada butang "Maklum Balas" sendiri
(`feedbackRow()` dalam `admin/index.tsx`, lencana belum dibaca) yang membuka `admin/maklum-balas-chat?dept=<id>`.
`feedback_admin_threads(p_department)` menapis; `feedback_admin_unread_by_dept()` membekal peta nama->{id,unread}
(`useFeedbackDepartments()`); `admin_notifications()` blok ke-4 = SATU baris setiap department (kind
`maklum_balas_chat:<id>`, tajuk guna `feedback_department_label()`). Seksyen Hub baharu (hanya butang Maklum Balas):
TSUA, LHESA, LPN, LK (LAJNAH KEBAJIKAN), LM, I-GEM — nama department sedia ada dalam seed. Susunan Hub: SUA, TSUA,
JSU, BK, LT, LP, LHESA, LPG, LPN, LK, LM, LEA, JDSM, I-GEM, Organisasi. Perbualan sendiri tetap dikecualikan.

# Bantuan Kaunseling (2026-10-13, migration 153, sudah live di produksi)

Rujukan: `supabase/migrations/20261013000153_bantuan_kaunseling.sql`, `lib/counseling.ts`,
`app/(app)/kaunseling.tsx` + `kaunseling-chat.tsx` (ahli/kaunselor), `app/(app)/admin/kaunselor.tsx` (LK),
`admin/kaunseling-peti.tsx` (kaunselor), tile "Bantuan Kaunseling" di `arkib-hub.tsx`. Diuji pada Postgres 16 tempatan.

- **Kaunselor** = ahli yang dilantik admin LAJNAH KEBAJIKAN (can_edit) — table `counselors` (`aktif`, soft-remove; lantik semula
  mengaktifkan baris sama). Senarai ahli: nama + generasi + `members.no_tel`; ketik -> WhatsApp / Telefon / "Mesej dalam app".
- **PRIVASI (syarat utama)**: 4 table (`counselors`, `counseling_contacts/threads/messages`) TERKUNCI — RLS hidup tanpa polisi,
  tiada GRANT; semua akses melalui RPC `security definer`. LK/Super Admin dalam app hanya dapat `counseling_admin_list()` =
  BILANGAN ahli berbeza (`count(distinct member_id)`), tidak pernah identiti. Perbualan hanya boleh dibaca ahli pemilik dan
  kaunselor AKTIF perbualan itu (`my_counselor_id()`). Hati-hati `null = x` dalam semakan akses (guna `coalesce(..., false)`).
- **"Menghubungi"** = ketikan WhatsApp/Telefon (dicatat `counseling_log_contact`, dedupe 1 minit — app TIDAK dapat mengesahkan
  panggilan benar-benar berlaku) + mesej dalam app (`counseling_start`). Kaunselor dibuang: hilang akses perbualan, ahli masih
  nampak sejarah (tidak boleh balas); bilangan + sejarah kekal untuk LK.
- **Hub Admin**: seksyen LK (Kaunselor + Maklum Balas), seksyen "Sesi Kaunseling" untuk kaunselor aktif (`isCounselor()` dalam
  `lib/permissions.tsx`, RPC `is_active_counselor`; kaunselor dibenarkan melepasi guard `admin/_layout.tsx`, sidebar, header,
  dan notifikasi). `admin_notifications()` blok ke-5 (`kaunseling`, tanpa nama ahli). Ahli: lencana tile + banner Utama.
- **Belum dibuat**: kemas kini Data Safety Play Console / `app/dasar-privasi.tsx` (mesej kaunseling, nombor telefon kaunselor).

# Infaq Tabung Zakat (2026-10-13, migration 154, sudah live di produksi)

Rujukan: `supabase/migrations/20261013000154_infaq_tabung_zakat.sql`, `supabase/functions/create-zakat-bill/`,
`supabase/functions/_shared/toyyibpay.ts` (`GATEWAY_KINDS.zakat`), `lib/zakat-infaq.ts`, `lib/toyyibpay.ts` (kind `zakat`),
`app/(app)/infaq-zakat.tsx` (ahli), `app/(app)/admin/infaq-zakat.tsx` (admin). Diuji pada Postgres 16 tempatan (RLS, pembatalan, RPC admin).

- Infaq sukarela, TIADA sasaran. Corak sama PIPIS: baris `zakat_infaq` 'pending' (amount 0, `requested_amount`) dicipta Edge Function
  sebelum ToyyibPay; HANYA `toyyibpay-callback` (selepas bertanya ToyyibPay) menukar 'success' + amaun. Kekangan: belum/gagal wajib amount 0.
- Ahli: kad "Infaq Tabung Zakat" di tab Bayar/Infaq (`pembayaran.tsx`) -> skrin `infaq-zakat` (bayar + jumlah berjaya + sejarah sendiri).
  RLS: pemilik ATAU `can_view_bantuan_admin()` (TABUNG ZAKAT). Tiada INSERT/UPDATE/DELETE untuk authenticated.
- Admin: Hub -> LK — Tabung Zakat -> "Infaq Zakat": semua rekod (RPC `zakat_infaq_admin_list/summary`, nama + nombor ahli), tapis/cari,
  muat turun Excel (`downloadZakatInfaqExport`, semua status). Admin Kebajikan umum / JDSM TIDAK nampak (diuji).
- `cancel_pending_gateway_payment()` dilanjutkan dengan cabang `zakat_infaq`.
- **DEPLOY**: selepas migration 154 dijalankan, WAJIB deploy Edge Function: `supabase functions deploy create-zakat-bill` DAN
  `supabase functions deploy toyyibpay-callback` (kod `_shared` berubah; callback mesti tahu table `zakat_infaq`). Tanpa deploy callback,
  bayaran infaq kekal 'pending'. Deep link kembali: `mysafoff://infaq-zakat` / `/infaq-zakat` (web). Pastikan `APP_WEB_ORIGINS` memuatkan domain web.

# Features MySAFF + "Apa yang baharu" (2026-10-13, tiada migration)

Rujukan: `lib/app-changelog.ts`, `app/(app)/features.tsx`, `components/whats-new-notice.tsx`, tile di `arkib-hub.tsx`.
- Jubin "Ciri-ciri MySAFF" (dulu "Features MySAFF") di Direktori -> skrin `features` (catatan versi terbaru di atas + senarai ciri BM).
- **AMALAN WAJIB setiap kali versi dinaikkan**: tambah entri di HUJUNG `CHANGELOG` (versi = `version` app.json) dan kemas kini `FEATURE_GROUPS`.
- **2026-11-09: `WhatsNewNotice` DIBUANG daripada Utama** (komponen + logik versi kekal, tidak dipaparkan; skrin Ciri-ciri MySAFF kekal). Notis biometrik kekal. Rujukan lama: `WhatsNewNotice` (Utama) muncul sekali bagi setiap versi terpasang yang ada entri; versi dilihat disimpan tempatan
  (`lib/secure-storage`, kunci `mysaff.whatsnew.seen`) — per peranti, bukan DB. Tiada entri untuk versi semasa = tiada notifikasi.
- Versi dinaikkan ke 1.3.31 (37) untuk build seterusnya (1.3.30 = 36).

# Kehadiran manual ikut acara (2026-10-13, migration 155, sudah live di produksi)

Rujukan: `supabase/migrations/20261013000155_admin_event_attendance.sql`, `lib/usrah.ts`
(`fetchAttendanceEvents`, `adminSetEventAttendance`), `app/(app)/admin/ahli-usrah-history.tsx`.
- "Betulkan kehadiran usrah" bulanan (`admin_set_usrah_attendance`) hanya menulis grid
  `usrah_monthly_attendance`; Excel kehadiran acara membaca `usrah_attendance_scans`. Bahagian baharu
  "Kehadiran Ikut Program" pada skrin yang sama: dropdown acara (belum diarkib, yang boleh disunting admin
  itu) + mod Bersemuka/Online -> `admin_set_event_attendance()` menulis scan (`method = 'manual'`, Badge
  "Admin" di Kehadiran Live) DAN grid bulanan (logik `attendance_core`, `recorded_by = 'admin'`, butiran sedia
  ada tidak ditimpa). Kebenaran `can_edit_event_at()`; dilog dalam Log Aktiviti.
- "Buang" memadam scan acara itu SAHAJA; grid bulanan tidak disentuh (guna editor bulanan untuk itu).
- Diuji pada Postgres 16 tempatan (skema tiruan). Migration 155 belum dijalankan di produksi.

# Had masa permulaan app (2026-10-14, tiada migration)

Rujukan: `lib/with-timeout.ts` (`withTimeout`, `TimeoutError`), `lib/suspension.ts`, `lib/temp-password.ts`,
`lib/auth-context.tsx`, `lib/permissions.tsx`. Punca: APK tersangkut "loading" bila satu bacaan rangkaian permulaan
tidak pernah dijawab (Promise tidak ditolak, tiada ralat).
- `my_account_suspended`: 8s setiap percubaan (3 percubaan) -> 'unknown' -> skrin cuba semula sedia ada (kekal fail-closed).
- `my_password_status`: 8s -> 'unknown' (fail-open, seperti dulu).
- `getSession`: pengaman 15s melepaskan `initialising`; jika selesai kemudian sesi tetap dipulihkan.
- `permissions.load()`: RPC pilihan (naqib/kawasan/kaunselor) 8s -> dianggap tiada keupayaan; bacaan asas (profil, tugasan admin) 15s -> ralat + cuba semula.
- `withTimeout` TIDAK membatalkan permintaan asal — hanya berhenti menunggu. Dihantar dengan build APK seterusnya.

# Pengerasan keselamatan (2026-10-14, tiada migration)

Rujukan: `vercel.json`, `.github/dependabot.yml`. Hasil semakan 10 item keselamatan.
- **Header keselamatan web** (`vercel.json`): HSTS (1 tahun), nosniff, `X-Frame-Options: DENY`, Referrer-Policy,
  Permissions-Policy (kamera + geolokasi `self` sahaja), CSP TERHAD (`frame-ancestors/base-uri/object-src/form-action`
  sahaja). CSP penuh (`script-src`) SENGAJA belum — eksport statik Expo + Google Maps + Supabase perlu diuji dahulu
  (mulakan dengan `Content-Security-Policy-Report-Only`). Header baru berkesan selepas Vercel deploy `master`.
- **Dependabot** mingguan (Isnin 08:00 MYT), patch+minor sahaja, major diabaikan. JANGAN `npm audit fix --force`
  (mencadangkan `expo@44`). 1 kritikal `shell-quote` + banyak "tinggi" ialah rantaian alat bina, bukan kod yang dihantar.
- **CORS Edge Function kekal `*` dengan sengaja**: semua fungsi memerlukan JWT Bearer (bukan cookie), CORS bukan kawalan
  akses, dan app native tidak menghantar Origin. Menyekatnya tiada nilai keselamatan tetapi berisiko memutuskan web/pratonton.
- **Belum / di dashboard**: kata laluan minimum 6 -> 8 + huruf & nombor (Authentication > Providers > Email), semak had kadar
  log masuk, hadkan kunci Google Maps (nama pakej + SHA-1, domain web), CAPTCHA & kunci akaun ditangguh.

# Hari Jadi Bulan: serlah hari ini + ketik ke profil; label kaunselor (2026-10-14, migration 156, sudah live di produksi)

Rujukan: `supabase/migrations/20261014000156_birthday_this_month_profil.sql`, `app/(app)/hari-jadi-bulan.tsx`,
`lib/open-member.ts` (`useMemberOpener`), `lib/birthdays.ts`, `app/(app)/admin/kaunselor.tsx`.
- `birthday_this_month()` (drop+create) +`nombor_ahli` +`hari_ini` (dikira waktu Malaysia di DB). Logik tapisan/susunan sama 038.
  Diuji pada Postgres 16 tempatan (hari_ini betul, jalan semula idempotent). Klien lama mengabaikan dua kolum baharu.
- Skrin: bahagian "Hari Jadi Hari Ini (n)" di ATAS (tiada skrol), baris hari ini diserlahkan (emas) dalam kalendar bulan juga.
  Ketik nama -> profil: admin yang boleh lihat ahli -> `admin/ahli-detail`, ahli biasa -> `ahli-view` (corak sama tab Ahli).
  Sebelum migration 156 dijalankan: tiada `hari_ini`/`nombor_ahli` -> skrin kekal berfungsi tetapi tiada serlahan & nama tak boleh diketik.
- Kaunselor: label "Dibuang" -> "Tidak lagi bertugas" (lencana, tarikh, tajuk seksyen, notis). Butang tindakan "Buang" -> "Nyahtugas" (juga tajuk + sahkan dialog).

# NGO Rasmi (tile Direktori) — LAJNAH PEMBANGUNAN NGO (2026-10-14, migration 157, sudah live di produksi)

Rujukan: `supabase/migrations/20261014000157_ngo_rasmi.sql`, `lib/ngo.ts`, `lib/department-access.ts` (`useNgoAccess`),
`app/(app)/ngo.tsx` (senarai), `app/(app)/ngo-detail.tsx` (butiran + jawatankuasa), `components/ngo-form-modal.tsx`,
tile "NGO Rasmi" di `arkib-hub.tsx`, seksyen "Lajnah Pembangunan NGO (LPN)" di `admin/index.tsx`. Migration diuji pada
Postgres 16 tempatan (skema tiruan): 7 NGO, 96 ahli jawatankuasa, jalan semula tidak menggandakan data.
- Table `ngos` (nama, nama_penuh, perihal, tahun_penubuhan) + `ngo_committee` (jawatan, nama, `generasi` pilihan, `kumpulan` pilihan;
  `on delete cascade`). BACA: semua ahli (`can_read_shared()`). TULIS terus ke table: hanya `can_edit_ngo()` =
  `has_department_access('LAJNAH PEMBANGUNAN NGO', true)` (+ Super Admin) — corak `org_positions`. Department itu sudah wujud (migration 001).
- Ahli jawatankuasa = NAMA TEKS (bukan FK `members`): kebanyakan pemegang jawatan ialah alumni/luar. Susunan = `display_order`
  (tambah di hujung; belum ada ubah susunan). Tiada audit trigger Log Aktiviti (fungsi `audit_admin_activity()` perlu kes per table).
- Admin: Hub -> Lajnah Pembangunan NGO (LPN) -> "NGO Rasmi" membuka skrin SAMA dengan ahli; butang Tambah/Sunting/Padam hanya
  muncul bila can_edit. **Selepas migration dijalankan, tugaskan admin ke department LAJNAH PEMBANGUNAN NGO.**
- DATA AWAL daripada PDF laporan LPAN 2024 (aktiviti/program TIDAK diambil): IMAN, IMPAK, INTAN, Minda Segak, KPK (Kelab Patriotisme
  Kelantan), iNaim (Alumni SMKA Naim — jawatankuasa TIADA dalam PDF, kosong), Al-Falah (Alumni SMKA Falahiah).
  PERIHAL dan TAHUN PENUBUHAN ialah DATA CONTOH (perihal bermula "[Contoh]"; tahun 2012–2018 rekaan) — WAJIB diganti admin.
  Pengelompokan: IMPAK ("Jabatan Setiausaha", "Pengerusi IMPAK Negeri"), INTAN (4 Exco), KPK ("Team Media", "Team Program").
  Ejaan nama disalin seperti dalam PDF (cth "Syuawari Bin Mohamed" pada Al-Falah mungkin sama orang dengan "Syuwari Mohamad" IMAN).

# Ciri-ciri MySAFF, carian kaunselor, susunan tile Direktori (2026-10-14, tiada migration)

- "Features MySAFF" dinamakan semula **"Ciri-ciri MySAFF"** (tile, tajuk skrin, senarai ciri + catatan versi). Laluan `features` kekal.
- Lantik kaunselor (`admin/kaunselor.tsx`): carian semasa menaip (tangguh 300ms, min 2 aksara, jawapan lapuk dibuang melalui `searchSeq`),
  tiada butang "Cari" lagi; RPC `counseling_member_search` tidak berubah.
- Susunan tile Direktori (3 lajur): Zakat · Kaunseling · Baitul Muslim / Bisnes Ahli · NGO Rasmi · Maklum Balas / Ciri-ciri MySAFF · Album · Dokumen.

# Tema Header Utama — perayaan / hari jadi (2026-10-14, migration 158, sudah live di produksi)

Rujukan: `supabase/migrations/20261014000158_header_themes.sql`, `lib/header-theme.ts`, `components/screen-header.tsx`
(prop `backgroundUrl`), `app/(app)/dashboard.tsx`, `app/(app)/admin/tema-header.tsx` (Hub Admin → Organisasi → Tema Header).
- Table `header_themes` (jenis `perayaan` dengan `mula`/`tamat` WAJIB, atau `hari_jadi` tanpa tarikh dan SATU sahaja); bucket awam
  `header-themes` (PNG/WebP, 2 MB). Baca = semua ahli; tulis (table + Storage) = Super Admin sahaja.
- `my_header_theme()` memilih: tema hari jadi jika hari ini hari jadi PEMANGGIL (NRIC, waktu Malaysia) > perayaan aktif dalam julat
  (mula terkini menang) > tiada (klien kekal hijau). Perayaan dimasukkan satu per satu — tiada tarikh berulang/seed.
- Saiz templat: mobile 1440×600, desktop 2400×300 (pilihan; tiada = desktop kekal hijau, imej mobile TIDAK dipakai di desktop). Dipapar HANYA pada header Utama, dengan
  lapisan gelap 18% supaya teks putih terbaca. Muat naik mentah (kekal alfa) — BUKAN melalui `readJpegBytes`; tandatangan PNG/WebP disemak.
- Cache sesi 5 minit di klien. Diuji pada Postgres 16 tempatan (pilihan tema, kekangan, idempotent).

# Build APK: arm64-v8a sahaja (2026-10-14)

- SEMUA APK Android dibina untuk **arm64-v8a sahaja** (~51 MB; empat senibina = ~134 MB). `expo prebuild` menjana semula
  `android/gradle.properties` dengan 4 senibina, jadi config plugin `plugins/with-arm64-only.js` (didaftar dalam `app.json`)
  menetapkan `reactNativeArchitectures=arm64-v8a` pada setiap prebuild. Folder `android/` tidak dijejaki git.
- Selepas prebuild, `versionCode`/`versionName` dalam `android/app/build.gradle` mungkin perlu ditetapkan semula ikut `app.json`.

# Persediaan iOS (2026-10-14, akaun Apple Developer Individual, Team ID 6SD8VQ7XW4)

- Keputusan: teruskan dengan akaun **Individual** (nama penerbit = nama peribadi). Risiko semakan Apple: Guideline 5.1.1(ix)
  (kewangan/kesihatan oleh individu) dan pungutan infaq/zakat — jika ditolak, pertimbangkan akaun Organization.
- `app.json` ios: `buildNumber "1"` (naikkan setiap upload), `supportsTablet false`, `ITSAppUsesNonExemptEncryption false`;
  `expo-camera` `microphonePermission false`; `expo-location` rentetan Bahasa Malaysia untuk When-In-Use/Always.
- `eas.json`: profil `ios` (extends production) + `submit.production.ios.appleTeamId`. Bina dengan `eas build -p ios --profile ios`.
  EAS cloud memerlukan pembolehubah env persekitaran `production` (EXPO_PUBLIC_SUPABASE_URL/ANON_KEY, kunci Google Maps) ditetapkan di EAS.
- Carian tempat iOS guna `EXPO_PUBLIC_GOOGLE_MAPS_IOS_API_KEY` + header `X-Ios-Bundle-Identifier`; tanpa kunci jatuh ke kunci web
  (disekat referrer → ditolak pada app native). Peta `react-native-maps` pada iOS = Apple Maps (tiada kunci).
- Belum: aset skrin App Store, ikon 1024 tanpa alfa, akaun demo untuk penyemak, label privasi, URL dasar privasi awam, navigasi iOS (`navigationUrl` TODO).


# Pemadaman akaun & ciri baharu (2026-10-15, migration 159, sudah live di produksi)

Rujukan: `supabase/migrations/20261014000159_pemadaman_akaun_data_baharu.sql`, `supabase/functions/admin-delete-member/index.ts`,
`app/dasar-privasi.tsx` (dikemas kini 15 Okt 2026), `docs/play-store.md` (senarai Data Safety). Diuji pada Postgres 16 tempatan (skema tiruan).
- `counselors.member_id` dan `zakat_infaq.member_id` kini nullable + `on delete set null` (dulu `restrict` -> `admin-delete-member` gagal untuk
  kaunselor/penderma). Infaq kekal tanpa identiti ("Ahli dipadam" dalam senarai admin). Kaunselor menjadi cangkerang tak aktif (trigger
  `members_deactivate_counselor_on_delete`) supaya sejarah perbualan ahli lain kekal; "Kaunselor (akaun dipadam)" dipapar.
- Perbualan kaunseling/maklum balas, permohonan bantuan dan sejarah ikut `cascade`. Fail QR `bantuan-qr` dibuang oleh Edge Function
  (laluan dibaca sebelum padam, dibuang selepas padam berjaya). Gambar iklan bisnes dan bucket lain TIDAK disentuh.
- **DEPLOY**: `supabase db push --linked` DAN `supabase functions deploy admin-delete-member`. Dasar privasi baharu hanya hidup selepas web di-deploy dari `master`.

# Versi Android (2026-10-15)
- `android.versionCode` dinaikkan ke **38** (versionName kekal 1.3.31): Play menolak 37 ("already been used"). Setiap muat naik AAB/APK baharu ke Play
  MESTI versionCode yang belum pernah digunakan (semak Play Console > App bundle explorer). Ingat `android/app/build.gradle` (tidak dijejak git) mesti ditetapkan sama.

# Skrin edit program/usrah + lokasi poster (2026-10-16, tiada migration)

Rujukan: `app/(app)/admin/usrah-event-detail.tsx`, `app/(app)/event-info.tsx`, `components/ui/screen.tsx` (prop `scrollTarget`).
- **Pepijat lokasi poster**: `event-info` ialah skrin tab tersembunyi (`href: null`) yang kekal terpasang, jadi `useEffect([id])` tidak
  memuat semula bila poster yang sama dibuka kali kedua — lokasi yang baru disunting kekal "Belum ditetapkan". Kini guna `useFocusEffect`
  (muat semula senyap setiap kali difokus). Lokasi tanpa nama tetapi ada pin dipapar "Ditandakan pada peta". PELAJARAN: skrin di
  `Tabs.Screen ... href: null` TIDAK boleh bergantung pada `useEffect([id])` untuk data yang boleh berubah.
- **Skrin edit**: pratonton peta gambar (`StaticMap`) dibuang (hanya `LocationPicker` yang boleh disunting kekal; pelihat tanpa kebenaran
  edit nampak ringkasan teks lokasi). Suis "Program aktif" dan "Kod QR Aktif" DIBUANG daripada UI (`is_active`/`qr_enabled` kekal di DB;
  lencana "Kod QR dimatikan" masih dipapar tetapi tiada cara menghidupkannya semula dari app). RSVP disorok — dibuka dalam helaian
  melalui "Lihat RSVP". Satu butang "Maklumat Tambahan" melompat (skrol) ke editor di bahagian paling bawah halaman.
- **Susunan akhir**: medan sunting → Bermalam → Jenis kehadiran → butang padat (Kehadiran Live, Album Gambar, Lihat RSVP, Maklumat
  Tambahan) → "Simpan Perubahan" penuh lebar → editor Maklumat Tambahan (simpan sendiri).

# Status produksi (2026-10-17)

Migration 001–159 disahkan sudah live (`supabase migration list --linked` sepadan; `db push` tiada apa tertunggak).
Edge Function `create-zakat-bill`, `toyyibpay-callback`, `admin-delete-member` sudah di-deploy. Penanda "BELUM di-push"
dalam rekod di atas sebelum tarikh ini sudah dibuang. Tinggal: tugaskan admin (TABUNG ZAKAT, KESIHATAN AHLI, LAJNAH
PEMBANGUNAN NGO), ganti data contoh NGO, dan uji bayaran infaq ToyyibPay (RM1).

# Statistik Tarbiah: tidak hadir automatik (2026-10-19, migration 160, sudah live di produksi)

Rujukan: `supabase/migrations/20261018000160_stat_tarbiah_auto_absent.sql`. `stat_tarbiah()` kini mengira ahli tanpa rekod
bagi bulan yang sudah tamat (waktu Malaysia) sebagai TIDAK HADIR; ahli lama (`created_at` < 2026-10-17 MY) semua bulan, ahli
baharu dari bulan menyertai, ahli `disekat` dikecualikan HANYA daripada baris automatik. Rekod sedia ada sentiasa dikira
(termasuk bulan semasa). Kesan produksi: Ogos 7/100% -> 323/2.2%, September 0/null -> 323/0%. Bentuk jsonb tidak berubah.
`DonutStat`: kategori ke-4+ digabung menjadi "Lain-lain" (kelabu) — palet 3 warna tidak lagi dikitar.

# Statistik Log Masuk (2026-10-19, migration 161, sudah live di produksi 2026-10-21)

Rujukan: `supabase/migrations/20261019000161_login_events.sql`, `lib/login-stats.ts`,
`app/(app)/admin/statistik-login.tsx`, `components/stat-charts.tsx` (`Columns` +`activeIndex`/`onSelect`, `StatShell` +`hideYear`).
Diuji pada Postgres 16 tempatan (skema tiruan): pencetus, idempotent, kunci akses, ahli disekat dikecualikan.

- **Sebelum ini** hanya `auth.users.last_sign_in_at` (log masuk TERAKHIR) wujud. Table baharu `login_events` (member_id, logged_in_at)
  diisi oleh pencetus `on_auth_user_login_event` pada `auth.users` (bila `last_sign_in_at` berubah) — merangkumi semua klien, tiada kod klien.
  Pencetus menelan ralat supaya merekod statistik tidak pernah menggagalkan log masuk.
- **"Log masuk" = sesi baharu** (kata laluan/OTP). Membuka app dengan sesi tersimpan/biometrik (token disegar semula) TIDAK dikira.
  Jika perlu "ahli aktif" (buka app), perlu rekod berasingan dari klien — belum dibuat.
- **Isi semula best-effort** (hanya jika jadual kosong): `auth.audit_log_entries` (action = login), kemudian satu baris `last_sign_in_at`
  bagi ahli yang belum diwakili. Sejarah sebelum migration hanya sebaik data audit Supabase yang masih ada.
- **Akses**: table terkunci (RLS tanpa polisi, tiada GRANT). Empat RPC `security definer` dikawal `can_view_members()` (JABATAN DATA & SUMBER
  MANUSIA): `login_stats_summary`, `login_stats_series(period, year, month)`, `login_period_members(from, to)`, `login_last_seen(search, tapis, limit, offset)`.
  Hari/minggu (Isnin)/bulan/tahun dikira waktu Malaysia; bucket kosong dikembalikan 0, bucket selepas hari ini tidak. Ahli `disekat` dikecualikan.
- **Skrin**: Hub Admin -> JDSM -> "Statistik Log Masuk". Tab Harian/Mingguan/Bulanan/Tahunan, toggle Ahli unik / Jumlah log masuk, ketik lajur
  -> senarai siapa log masuk dalam tempoh itu (ketik nama -> `ahli-detail`), dan senarai log masuk terakhir setiap ahli (cari + tapis + muat lagi).
- **Privasi**: tarikh/masa log masuk setiap ahli kini disimpan sejarahnya (bukan sekadar yang terakhir). Semak `app/dasar-privasi.tsx` jika perlu dinyatakan.
- **DEPLOY**: `supabase db push --linked`. Tiada Edge Function berubah.

# Pemegang PhD (tile Direktori) — JDSM (2026-10-20, migration 162, sudah live di produksi 2026-10-21)

Rujukan: `supabase/migrations/20261020000162_phd_graduates.sql`, `lib/phd.ts`, `app/(app)/phd.tsx`,
`components/phd-form-modal.tsx`, tile "Pemegang PhD" di `arkib-hub.tsx`, baris di Hub Admin -> JDSM. Diuji pada Postgres 16
tempatan (skema tiruan): baca terbuka, tulis ditolak bagi bukan admin, kekangan laluan gambar, idempotent.

- Table `phd_graduates` (nama, generasi pilihan, bidang, universiti, tahun_tamat, tajuk_tesis, gambar_path). Nama = TEKS, bukan FK `members`
  (alumni tanpa rekod ahli boleh disenaraikan; tidak bergantung pada data pendidikan ahli yang peribadi). Tiada data awal — admin masukkan sendiri.
- BACA: semua ahli (`can_read_shared()`). TULIS terus ke table + Storage: `can_edit_phd()` = `has_department_access('JABATAN DATA & SUMBER MANUSIA', true)`
  (+ Super Admin). Skrin yang sama untuk ahli dan admin; butang Tambah/Sunting/Padam hanya bila `useMemberAccess().canEdit`.
- Bucket awam `phd-gallery` (JPEG, 2 MB; nama objek `phd-<ms>.jpg`). Gambar dikecilkan ke lebar 1000 dan dimampatkan JPEG di klien (`readJpegBytes`).
  Gambar baharu dimuat naik DAHULU, baris disimpan kemudian, objek lama dibuang selepas berjaya (cuba-terbaik); padam rekod membuang objek.
- Skrin tab tersembunyi (`href: null`) -> muat semula dengan `useFocusEffect`. Galeri 2 lajur (telefon) / 4 lajur (desktop); ketik kad -> helaian butiran.
- Tiada audit trigger Log Aktiviti. **DEPLOY**: `supabase db push --linked`. Tiada Edge Function.

## Pencapaian Akademik Tertinggi — dinding kehormatan (2026-10-21, migration 163, sudah live di produksi)

Rujukan: `supabase/migrations/20261021000163_academic_honors_peringkat.sql`, `lib/phd.ts`, `app/(app)/phd.tsx`, `components/phd-form-modal.tsx`.
Menggantikan "Pemegang PhD" (tile/tajuk kini "Pencapaian Akademik"; laluan `/phd`, table `phd_graduates`, bucket `phd-gallery` dan
`can_edit_phd()` KEKAL tidak dinamakan semula).
- Lajur baharu `peringkat` (`phd`/`sarjana`, lalai `phd`, CHECK). Skrin dua bahagian: PhD di atas (bingkai emas), Sarjana di bawah (bingkai perak),
  dalam panel hijau gelap "DINDING KEHORMATAN" (palet tetap, tidak ikut tema cerah/gelap). Borang ada `Segmented` Peringkat.
- `tajuk_tesis` dipaparkan sebagai "Tajuk penyelidikan" (nama lajur tidak berubah). Gambar, nama, generasi, bidang, universiti, tahun: seperti sebelum ini.
- Akses tidak berubah: baca semua ahli, tulis admin JDSM (can_edit) + Super Admin. Belum diuji secara visual pada peranti — semak reka bentuk selepas build.
- 2026-10-21 (tiada migration): Nama + Generasi dalam borang kini dipilih melalui `MemberPickerField` (dropdown carian ahli, `list_members_picker()`),
  bukan taip bebas. Memilih ahli mengisi `nama` = `full_name` dan `generasi` = kod generasi ahli. Table masih menyimpan teks (tiada `member_id`);
  rekod sedia ada dipadankan semula ikut nama (+ generasi) semasa borang dibuka. Rekod lama yang tiada dalam senarai ahli dikekalkan dan
  dipaparkan sebagai "Rekod semasa" sehingga admin memilih ahli lain.

# Suis bayaran online — matikan tanpa kemas kini APK (2026-10-23, migration 164, sudah live di produksi)

Rujukan: `supabase/migrations/20261023000164_payment_switches.sql`, `supabase/functions/_shared/toyyibpay.ts` (pemetaan `PAYMENT_DISABLED:`).
- Table `payment_switches` (`kind` pipis/yuran/zakat, `enabled`, `message`) — TERKUNCI (tiada GRANT), ubah melalui SQL sahaja. Pencetus BEFORE INSERT pada
  `yuran_payments`/`pipis_contributions`/`zakat_infaq` menolak baris `method = 'gateway'` bila `enabled = false`. Rekod manual admin dan bil yang sudah pending/dibayar
  TIDAK terjejas (`toyyibpay-callback` hanya UPDATE). Berkesan serta-merta pada SEMUA versi APK/web.
- **STATUS SEMASA: `yuran` DAN `pipis` = DIMATIKAN (2026-10-23)**, zakat hidup. Hidupkan semula: `update payment_switches set enabled = true where kind = 'yuran';` (atau `'pipis'`).
  Tukar mesej: `update payment_switches set message = '...' where kind = 'yuran';`
- Sebelum Edge Function `create-yuran-bill`/`create-pipis-bill`/`create-zakat-bill` di-deploy semula, ahli nampak "Gagal merekod bil bayaran." (mesej generik);
  selepas deploy, mesej ramah daripada `message` dipapar (APK lama pun, kerana klien memaparkan `error` pelayan). Butang "Bayar" tetap kelihatan pada app.
- Belum ada skrin admin untuk suis ini (SQL sahaja).

# Profil Kaunselor (2026-11-09, migration 165 — BELUM dijalankan di produksi)

Rujukan: `supabase/migrations/20261109000165_counselor_profiles.sql`, `lib/counseling.ts` (`saveCounselorProfile`, `counselorImageUrl`, `educationLines`),
`components/counselor-profile-modal.tsx`, `app/(app)/kaunseling.tsx` (senarai + helaian butiran), `app/(app)/admin/kaunselor.tsx` ("Sunting Profil").
- `counselors` +`nama_penuh`, `pendidikan` (satu kelayakan setiap baris), `pekerjaan`, `gambar_path`. `counseling_counselors()` dan `counseling_admin_list()` (drop+create)
  memulangkan medan baharu; `full_name` = `nama_penuh` jika diisi, jika tidak nama ahli. RPC `counseling_update_profile()` — hanya LK can_edit / Super Admin.
- Bucket awam `counselor-photos` (JPEG, 1 MB, `kaunselor-<ms>.jpg`, dimampatkan lebar 800 di klien); tulis hanya admin LK. Gambar baharu dimuat naik dahulu, lama dibuang selepas berjaya.
- Ahli: kad (gambar, nama, generasi, pekerjaan) -> ketik -> helaian butiran penuh + WhatsApp/Telefon/Mesej dalam app. Privasi kaunseling (bilangan sahaja kepada LK) tidak berubah.
- Klien serasi sebelum migration dijalankan (medan baharu optional), tetapi Sunting Profil gagal sehingga migration live.

## Kaunselor: "Tidak aktif" + padam (2026-11-09, migration 166)
- Label "Tidak lagi bertugas"/"Nyahtugas" -> **"Tidak aktif"/"Nyahaktif"** (admin LK dan ahli). Butang **"Padam"** pada SETIAP kaunselor (aktif atau tidak aktif),
  RPC `counseling_delete()` (LK can_edit): padam KEKAL kaunselor + perbualan/mesej/catatan hubungan (cascade) + objek gambar. Dialog pengesahan memberi amaran.
- 2026-11-09 (tiada migration): `FeedbackNotice` (Utama) kini juga memaparkan banner **kaunselor aktif** "Mesej baharu daripada ahli" (`counseling_counselor_unread()`, 0 untuk bukan kaunselor) -> `admin/kaunseling-peti`.
  Sisi ahli (balasan kaunselor) sudah ada sebelum ini: banner Utama + lencana tile. Notifikasi dalam-app sahaja, bukan push.
- 2026-11-09 (migration 167): **WhatsApp/Telefon DIBUANG** daripada Bantuan Kaunseling — ahli hanya boleh "Mesej dalam app". `counseling_counselors()` memulangkan `no_tel = null`
  (nombor kaunselor tidak didedahkan). Bilangan "ahli menghubungi" kini hanya daripada mesej dalam app (`counseling_log_contact` kekal di DB untuk APK lama, tidak dipanggil lagi).
- 2026-11-09 (tiada migration): senarai kaunselor DIRINGKASKAN. Ahli: gambar + "Nama · Generasi" satu baris; butiran penuh dalam helaian bila diketik.
  Admin LK: gambar + nama · generasi + "N ahli menghubungi" + butang Sunting Profil sahaja; status, tarikh lantik, Nyahaktif dan Padam kini DI DALAM helaian Sunting Profil
  (helaian ditutup dahulu sebelum dialog pengesahan dibuka).
- 2026-11-09: skrin Bantuan Kaunseling (ahli) bermula dengan kad pengenalan "Program Sahabat Prihatin IKHWAN — Khidmat Kaunseling dan Bimbingan" (ringkasan teks LK:
  Kesihatan Mental / Pengajian / Kerjaya + nota privasi). Teks tetap dalam `kaunseling.tsx`; tukar dengan menyunting kad itu (perlu build baharu).

# Panel MBM + Notifikasi Push (2026-11-24/25, migration 171–173, sudah live di produksi)

Rujukan: `20261125000171_mbm_permohonan.sql`, `...172_push_notifications.sql`, `...173_mbm_panel.sql`,
`lib/mbm-borang.ts`, `lib/push.ts`, `supabase/functions/send-push/`, `app/(app)/baitul-muslim*.tsx`, `app/(app)/admin/mbm*.tsx`.
- **MBM dalam app**: tiga halaman (utama, Big Rock, Daftar) menggantikan pautan Canva; teks disalin 100% daripada PDF. Borang
  `mbm_submit` -> `mbm_applications` (table terkunci). **Sejak migration 174 admin MBM / Super Admin HANYA nampak bilangan** (`mbm_panel_list`); `mbm_admin_list`/`mbm_admin_set_status` dan skrin `admin/mbm` DIBUANG. Panel mengeksport Excel permohonan sendiri.
- **Panel (173)**: `mbm_panels` = ahli yang dilantik admin MBM (`mbm_panel_add/remove`, soft `aktif`). Borang ahli memilih panel daripada
  `mbm_panel_options()`; permohonan menyimpan `panel_id` + nama snapshot. Panel hanya nampak permohonan yang memilihnya
  (`mbm_panel_inbox`, `my_mbm_panel_id()`); panel lain TIDAK nampak. Seksyen Hub "Majlis Baitul Muslim (MBM) - Panel" untuk panel aktif
  (`isMbmPanel()` dalam permissions, dibenarkan melepasi guard `admin/_layout` seperti kaunselor). Notifikasi `mbm_panel` + push hanya kepada panel dipilih.
  Tiada seed panel — admin MBM melantik (Hub -> MBM -> Lantik Panel). APK/web lama masih memanggil `mbm_submit` bertanda tangan lama -> gagal sehingga dikemas kini.
- **Push (172)**: `push_tokens`, `push_outbox` (terkunci). Pencetus pada `feedback_messages`, `counseling_messages` (teks umum, tanpa nama/isi),
  `bantuan_applications.status`, `mbm_applications` -> `push_enqueue` -> `pg_net` memanggil Edge Function `send-push` (rahsia dalam Vault `push_webhook_secret`,
  disemak melalui `push_check_secret`) -> Expo Push -> FCM. App mendaftar token selepas log masuk (`usePushNotifications` dalam `app/(app)/_layout.tsx`),
  membuang token semasa log keluar. Firebase projek `mysaff-official` (`google-services.json` dalam repo); kunci FCM V1 dimuat naik ke EAS oleh pemilik.
  Belum: loceng admin lain (yuran/PIPIS/usrah dsb.), iOS (perlu kunci APNs). Function di-deploy melalui Management API (token perlu `edge_functions_write`).
- Sementara: penarafan Yuran Lunas termasuk ahli tanpa ledger (migration 170) — gantikan bila ledger sebenar siap.

# Notifikasi Program / Usrah / Pengumuman (2026-11-25, migration 175, sudah live di produksi)

Rujukan: `supabase/migrations/20261125000175_event_notifikasi.sql`, `components/event-notification-toggles.tsx`,
`lib/notifications.ts`, `app/(app)/notifikasi.tsx`, loceng dalam `components/screen-header.tsx`.
- Suis per item (admin): `usrah_events.noti_baharu/noti_peringatan/noti_perubahan`, `announcements.noti_baharu/noti_perubahan`
  (lalai ON). Borang cipta ada semua suis; borang sunting menyorok "bila dicipta". Pengumuman tiada peringatan (tiada masa mula).
- Penerima: semua ahli aktif (`not disekat`, ada `user_id`); usrah dengan `kawasan_usrah` -> ahli kawasan itu sahaja. Pencipta dikecualikan.
- Pencetus: baru (after insert), kemas kini (masa/lokasi/nama) dan batal (`archived_at` atau `is_active` -> false) HANYA jika belum bermula;
  menukar masa mula menetapkan semula tanda peringatan (`peringatan_1_at/2_at`). Semua menelan ralat — tidak boleh menggagalkan simpan.
- Peringatan: `pg_cron` setiap 10 minit -> `event_send_reminders()` (2 jam dan 24 jam; 24 jam dilangkau jika dicipta <24 jam sebelum mula).
- Peti masuk: `push_outbox.read_at`; RPC `my_notifications`, `my_notifications_unread`, `my_notifications_mark_read`. Loceng (lencana angka) pada setiap
  `ScreenHeader`, stor kongsi + tinjauan 60 saat dalam `lib/notifications.ts`. Peti masuk memaparkan SEMUA push (termasuk maklum balas/kaunseling) 60 hari.
- Diuji pada produksi dalam transaksi yang di-rollback: baharu/kemas kini/2 jam/batal masing-masing 323 penerima.
- Versi 1.3.35 (versionCode 43). Pengumuman dengan `start_date` masa depan tetap memberi noti semasa dicipta (belum dipaparkan sehingga tarikh mula).

# Perkaderan Usrah Sekolah — privasi mad'u (2026-11-25, migration 176, sudah live di produksi)

Rujukan: `supabase/migrations/20261125000176_perkaderan_mad_u_privasi.sql`, `lib/perkaderan.ts` (`padamMadUKekal`), `app/(app)/admin/perkaderan-group-detail.tsx`.
Konteks: mad'u ialah PELAJAR (Tingkatan 3-5, kebanyakannya bawah 18 tahun) dalam saringan pra-keahlian — TIADA akaun, hanya direkod oleh naqib. Keputusan
2026-11-25: JANGAN bina app berasingan; guna modul sedia ada. Tiada chat sesama pelajar. Jangan simpan catatan subjektif tentang kelayakan.
- `sekolah_usrah_mad_u` +`kelas`, `no_tel` (pilihan; naqib kumpulan + admin Lajnah Perkaderan melihat melalui RLS baris sedia ada), `nyahaktif_at` (pencetus).
- Simpanan: nyahaktif -> dipadam KEKAL 6 bulan kemudian oleh `perkaderan_purge_expired()` (pg_cron `perkaderan-purge`, 03:15 MYT); mad'u dalam kumpulan diarkibkan >6 bulan turut dipadam.
  Kehadiran ikut padam (FK cascade). Admin Lajnah Perkaderan/Super Admin boleh padam kekal serta-merta (`perkaderan_padam_mad_u`); naqib hanya nyahaktif. Bahagian "Tidak aktif" hanya kelihatan kepada admin.
- Hak TRUNCATE/REFERENCES/TRIGGER ditarik daripada `authenticated` pada 5 table perkaderan. Eksport Excel tidak diubah (tidak membawa no_tel).
- BELUM (Fasa 2-3): aktiviti pra-keahlian (tamrin), ujian + markah, carta prestasi, status kemajuan, skrin utama naqib, carian admin untuk ratusan pelajar.

# Perkaderan: program, tamrin, prestasi (2026-11-25, migration 177, sudah live di produksi)

Rujukan: `supabase/migrations/20261125000177_perkaderan_program_tamrin_prestasi.sql`, `lib/perkaderan-program.ts`,
`app/(app)/admin/perkaderan-program.tsx` (program + jadual tamrin), `perkaderan-tamrin.tsx` (kehadiran), `perkaderan-prestasi.tsx` + `perkaderan-prestasi-madu.tsx` (carta).
- Table `perkaderan_program` (nama, sasaran_usrah, aktif), `perkaderan_tamrin` (tarikh tetap untuk SEMUA mad'u program), `perkaderan_tamrin_attendance` (baris wujud = hadir);
  `sekolah_usrah_groups.program_id` (trigger: lalai program aktif terkini). Struktur: admin LAJNAH PERKADERAN can_edit / Super Admin; naqib baca sahaja.
- Kehadiran tamrin: naqib untuk mad'u kumpulan SENDIRI, admin untuk semua (`perkaderan_tamrin_roster/set`). Naqib masuk melalui seksyen "Kumpulan Usrah Saya" -> Tamrin.
- PRESTASI = RPC `perkaderan_prestasi_ringkasan/madu/detail`: HANYA Super Admin / can_view_perkaderan (42501 untuk orang lain, diuji). Naqib TIDAK nampak peratus/carta.
  Peratus = hadir / sesi atau tamrin yang telah berlangsung SELEPAS mad'u ditambah (bukan pemeringkatan antara pelajar).
- UJIAN (migration 178, live): `perkaderan_ujian` (banyak ujian bagi satu program; `markah_penuh`, `markah_lulus` ditetapkan ADMIN per ujian) + `perkaderan_ujian_markah`
  (table terkunci, akses melalui RPC `perkaderan_ujian_roster/set`). Naqib memasukkan markah mad'u kumpulan SENDIRI (angka, kosong = belum ada); admin boleh semua. Markah > markah_penuh ditolak.
  Prestasi ujian (`perkaderan_prestasi_ujian`, `..._ujian_madu`) admin Lajnah/Super Admin sahaja. Skrin: `admin/perkaderan-ujian.tsx`, bahagian Ujian dalam `perkaderan-program.tsx`.
  Naqib nampak markah yang dia masukkan sendiri (perlu untuk sunting) tetapi bukan purata/carta/lulus-gagal. Simpan fakta sahaja, tiada catatan subjektif tentang pelajar.

# Laporan usrah: silibus, jenis sesi, naqib setaraf (2026-11-25, migration 179, sudah live di produksi)

Rujukan: `supabase/migrations/20261125000179_laporan_usrah_silibus.sql`, `app/(app)/admin/usrah-session-form.tsx`, `perkaderan-silibus.tsx`, `lib/perkaderan-program.ts`.
- `perkaderan_silibus` (tingkatan, urutan, tajuk) diurus admin Lajnah/Super Admin; TIADA data awal — admin isi senarai Fikrah rasmi. Naqib membaca.
- `sekolah_usrah_sessions` +`jenis` (fikrah/bonding), `silibus_ids uuid[]` (lebih satu bila dua silibus digabung), `refleksi`. `perkaderan_tamrin` +`jenis` (taq/tampenor/qtc/kuiz_3k/tamrin_3k/lain), `tingkatan`.
- NAQIB SETARAF: `is_own_naqib_group` + polisi SELECT kumpulan menerima `default_partner_naqib_member_id`. Polisi UPDATE/DELETE kumpulan TIDAK diubah (naqib utama + admin sahaja). `fetchMyGroups` guna `.or(...)`.
- Borang sesi: togol "Semua hadir" (tanda semua, nyahtanda yang tidak hadir).
- BELUM: skrin analisa usrah, kelayakan 3K (ambang "cukup penyertaan" belum ditetapkan pengguna), import kumpulan/mad'u daripada sheet.

## Analisa Usrah (2026-11-25, migration 180, sudah live di produksi)
`perkaderan_analisa_usrah(p_dari, p_hingga)` — admin Lajnah/Super Admin sahaja (42501 selainnya). Liputan = bulan ada sesi / bulan sepatutnya (sebulan sekali; dikira dari bulan kumpulan dicipta); kehadiran = hadir / peluang (mad'u AKTIF yang sudah ditambah pada tarikh sesi); `unit_silibus` = Fikrah diliputi (sesi dengan 2 silibus = 2). Skrin `admin/perkaderan-analisa.tsx`. Diuji dengan data tiruan dalam transaksi (3/4 hadir, 2 bulan daripada 10). Kelayakan 3K masih BELUM (ambang belum ditetapkan).

## Import data usrah 2026 (2026-11-25, migration 181 + import sekali jalan)
- Migration 181: `sekolah_usrah_sessions` +`hadir_rekod`/`jumlah_rekod`/`sumber` (bilangan ringkas laporan Google Form lama; tiada nama mad'u hadir). Analisa guna bilangan rekod jika ada, jika tidak baris kehadiran; sesi tanpa kedua-duanya TIDAK dikira dalam peratus (bukan 0).
- Diimport daripada KEHADIRAN_USRAH_2026.xlsx (sheet F5 2026 & F4 2026) + LAPORAN_USRAH_2026_RAW_DATA.xlsx: 20 kumpulan, 161 mad'u (nama + tingkatan sahaja), 32 naqib dilantik (`perkaderan_naqib_assignments`), 110 sesi (`sumber = 'import_google_form'`). Kumpulan dicipta 2026-02-01 (laporan pertama Feb), mad'u `added_at` sama.
- Padanan naqib: nama pertama + generasi dalam `members`, padanan unik sahaja (+ alias ejaan: Aliff→Alif Fahmi, Shaafy→Shafy, Iman→Imanul, Hakimah→Nurhakimah, Wadhihah→Wadihah).
- DILANGKAU/ditandakan: kumpulan 3 naqib (hanya 2 pertama disimpan), kumpulan Hidayah I26 (tiada mad'u), Tingkatan 3 (tiada senarai), 7 laporan berganda (kekal yang pertama), tahun salah dibetulkan ke 2026, 'penuh/semua hadir' tanpa bilangan = semua mad'u kumpulan. Sheet 2025 dan TL (tamat) TIDAK diimport.
- Skrin Analisa Usrah ada butang muat turun Excel (`downloadAnalisaUsrah`).

## Struktur kumpulan: sekolah > tingkatan > kumpulan > naqib (2026-11-25, migration 182, sudah live di produksi)
- `perkaderan_sekolah` (senarai sekolah diurus admin Lajnah/Super Admin; disemai 7 nama lama, tanpa "Lain-lain"). `sekolah_usrah_groups` +`tingkatan`, `no_kumpulan` (1-10); satu kumpulan aktif sahaja bagi (sekolah, tingkatan, no). Kumpulan import diisi semula (tingkatan daripada mad'u, nombor ikut fail kehadiran). `group_name` kini "Usrah {sekolah} T{x} K{n} - {naqib}".
- RPC admin: `perkaderan_slot_assign` (cipta/tukar naqib + naqib kedua setaraf; melantik naqib serentak jika belum), `perkaderan_slots(sekolah)`, `perkaderan_sekolah_padam` (ditolak jika masih ada kumpulan aktif). Skrin `admin/naqib-assignments.tsx` diubah: sekolah -> tingkatan -> kumpulan -> naqib, lompat ke kumpulan kosong seterusnya; senarai naqib rata kekal di bawah.
- Skrin naqib sendiri (`usrah-group-create`) masih guna senarai sekolah tetap dan tidak mengisi tingkatan/no — belum diselaraskan.

- 2026-11-25 (migration 183): `perkaderan_analisa_usrah` +`tingkatan`, `no_kumpulan`, `naqib`, `naqib2`; skrin Analisa Usrah = satu jadual setiap sekolah, dikumpul ikut tingkatan > kumpulan (skrol mendatar di telefon). Eksport Excel ada lajur Tingkatan/Kumpulan/Naqib.

# Hub Admin: fokus seksyen selepas back (2026-11-25, tiada migration)
Rujukan: `lib/hub-focus.tsx`, `components/ui/collapsible-section.tsx`, `app/(app)/admin/index.tsx`. `Screen` menatal ke atas setiap kali difokus
(`useResetScrollOnFocus`), jadi back dari fungsi dalam lajnah melompat ke atas Hub. Kini `CollapsibleSection` melaporkan buka/tutup + kedudukan Y kepada
`HubFocusProvider`; Hub menatal ke seksyen dibuka (`scrollTarget`) dan menatal semula ke situ selepas fokus (`useFocusEffect`, 60ms). Tutup seksyen = lepas fokus.

# Kuota naqib 4 setiap kumpulan + semakan padanan naqib (2026-11-25, migration 184, sudah live di produksi)
Rujukan: `supabase/migrations/20261125000184_naqib_hingga_4.sql`, `app/(app)/admin/naqib-assignments.tsx`, `lib/perkaderan.ts`.
- `sekolah_usrah_groups.naqib_tambahan uuid[]` (maks 2, CHECK) = naqib ke-3 dan ke-4; naqib utama + `default_partner_naqib_member_id` kekal. Naqib tambahan setaraf (nampak kumpulan,
  `is_own_naqib_group`, boleh isi laporan sesi; UPDATE/DELETE kumpulan tetap naqib utama + admin). `perkaderan_slot_assign(..., p_tambahan uuid[])`, `perkaderan_slots` +`tambahan_ids/nama`.
  Analisa: `naqib2` kini = naqib kedua + tambahan dipisah " & ".
- Data: Ahmad Nuruddin (F4 Falahiah K3) dan Siti Nurhakimah (K4) dimasukkan sebagai naqib ke-3; kumpulan T5 K6 Falahiah (Nurul Hidayah i26, tiada mad'u — naqibah isi sendiri) dicipta.
- Semakan padanan 33 naqib terhadap `members` (nama + generasi): semua padan. Perhatian: "Aqwa" = MUHAMAD AMIR AQWA i27 (sheet hanya tulis AQWA); "Wadhihah" = FARAH WADIHAH i16 (ejaan DB);
  `MUHAMMADIMANUL SYAHID` dalam `members` tiada ruang (ralat data asal). Migration 184 belum direkod dalam sejarah CLI (dijalankan melalui Management API).

## Skrin Naqib/Naqibah dirombak ringkas (2026-11-25, tiada migration)
`admin/naqib-assignments.tsx`: senarai kumpulan (dikumpul ikut sekolah; "T4 · K1 · 9 mad'u" + nama naqib) dengan butang edit pada setiap kumpulan. Butang "+ Tambah Kumpulan" di atas
membuka borang (sekolah, tingkatan, kumpulan, 4 naqib) — hanya dipaparkan bila ditekan; mod edit mengunci sekolah/tingkatan/no. Senarai naqib rata, "Lantik tanpa kumpulan" dan
buang naqib DIBUANG daripada skrin ini (fungsi `assignNaqib`/`removeNaqib` dalam `lib/perkaderan.ts` kekal tetapi tidak lagi dipanggil dari sini).

## Pantauan Usrah Sekolah jadi jadual (2026-11-25, tiada migration)
`admin/perkaderan-groups.tsx`: senarai naqib rata diganti satu jadual setiap sekolah (`DataTable fill`), disusun tingkatan > kumpulan, SATU BARIS SETIAP NAQIB
(Ting./Kump./Mad'u pada baris pertama kumpulan sahaja, lajur Sesi = jumlah sesi naqib itu). Data: `fetchSlots` setiap sekolah + `fetchNaqibOverview` (nama/sesi).
Ketuk baris -> `naqib-session-history` seperti dulu; bahagian muat turun laporan tidak berubah. Naqib dalam >1 kumpulan muncul di setiap kumpulannya.

- 2026-11-25 (susulan): jadual Pantauan kini SATU jadual untuk semua sekolah (Falahiah/Naim dll, T4+T5) yang boleh diskrol ke bawah DAN ke kanan (ScrollView mendatar + menegak, kepala tetap),
  teks `text-xs` padat. Lajur: Sekolah, Ting., Kump., Naqib, Gen., Sesi Naqib, Mad'u, Sesi Kump., Liputan Bulan, Kehadiran, Fikrah, Sesi Terakhir. Statistik kumpulan dari
  `fetchAnalisaUsrah` (tahun semasa; jika gagal, lajur itu kosong sahaja). Sekolah hanya pada baris pertama sekolah, butiran kumpulan hanya pada baris pertama kumpulan.

- 2026-11-25 (susulan 2): Pantauan Usrah Sekolah ditukar kepada jadual BULANAN (`admin/perkaderan-groups.tsx`, `lib/perkaderan-pantauan.ts`): baris = kumpulan (sekolah > tingkatan > kumpulan, TANPA nama naqib),
  lajur Jan–Dis; sel = kod Fikrah yang dibuat (F1, F2; "Bonding") atau "Tiada" (bulan akan datang kosong). Ketuk "T4 K1" -> helaian nama naqib + generasi (ketuk nama -> `naqib-session-history`).
  Data: `sekolah_usrah_sessions` dibaca terus (RLS `can_view_perkaderan`), silibus daripada `perkaderan_silibus` (`silibus_ids`); sesi import guna teks `topik` ("Fikrah 1 : ...") -> kod F#.
  Excel "Muat Turun Ringkasan (.xlsx)" = susun atur SAMA dokumen Google Doc "LAPORAN USRAH 2026 (General)": satu jadual setiap tingkatan (CALON I28 = T5, I29 = T4, I30 = T3), baris Sek (Falahiah dulu, kemudian Naim),
  baris "Nama/Bulan" + "Group N: nama pendek gen" (N berjalan merentas sekolah dalam satu tingkatan), baris Jan–Dis; sel = FF1 / NB1 (awalan F/N + F=Fikrah/B=Bonding + nombor; bonding dinomborkan ikut tarikh) atau X; bulan akan datang kosong.
  Nama pendek = nama sebelum BIN/BINTI (BUKAN nama panggilan seperti dalam doc). Format T3 doc asal (Tarikh/Tajuk/Naqib) TIDAK ditiru — T3 guna jadual yang sama. KUIZ 3K tiada dalam eksport (bukan sesi usrah).

# Naqib tidak lagi urus kumpulan/partner/mad'u (2026-11-25, migration 185, sudah live di produksi)
Rujukan: `20261125000185_perkaderan_naqib_tak_urus_kumpulan.sql`. Lajnah Perkaderan/Super Admin SAHAJA menetapkan kumpulan, naqib/partner dan mad'u
(RLS INSERT/UPDATE/DELETE `sekolah_usrah_groups` dan INSERT/UPDATE `sekolah_usrah_mad_u` tidak lagi merangkumi naqib). Naqib kekal: laporan sesi + kehadiran,
tamrin, markah ujian. UI: skrin `usrah-group-create` DIBUANG; Hub naqib tiada butang Cipta/Kumpulan Baru (ketik kumpulan terus ke `perkaderan-group-detail`);
partner + tambah/nyahaktif mad'u dalam `perkaderan-group-detail` hanya untuk admin (`canPurge`); borang sesi tiada pilihan Partner Naqib dan tiada "+ Tambah Mad'u".
Lajur `partner_naqib_*` pada sesi lama kekal di DB (tidak dipaparkan lagi untuk sesi baharu).

## Naqib: hanya tambah sesi + tengok sejarah (2026-11-25, migration 186, sudah live di produksi)
Rujukan: `20261125000186_perkaderan_tamrin_ujian_lp_sahaja.sql`. Panel naqib (`components/naqib-hub-section.tsx`) kini HANYA: senarai kumpulan sendiri dengan butang "+ Sesi Baharu"
(terus ke `usrah-session-form`) dan "Sesi Lampau" (helaian view-only + senarai mad'u hadir; tiada padam/sunting). Tiada lagi pautan Urus Kumpulan atau Tamrin.
DB: `perkaderan_tamrin_roster/set` dan `perkaderan_ujian_roster/set` kini admin Lajnah/Super Admin sahaja (naqib 42501) — kehadiran tamrin dan markah ujian diurus LP.

## Panel naqib: dua pilihan sahaja (2026-11-25, tiada migration)
`components/naqib-hub-section.tsx` kini cuma dua `ActionRow`: **Sejarah Sesi Usrah** (`admin/naqib-sejarah-sesi.tsx`, view-only: tarikh, tempat, jenis Fikrah/Bonding, silibus F#, tajuk, ulasan,
"Kehadiran: hadir/jumlah" -> helaian hadir/tidak hadir; dropdown kumpulan bila >1; sesi import lama guna `hadir_rekod/jumlah_rekod` tanpa senarai nama) dan **Rekod Sesi Baharu**
(`admin/usrah-session-form` tanpa param `groupId` -> kumpulan sendiri, dropdown bila >1, sekolah/tingkatan/kumpulan dipapar, silibus ikut tingkatan kumpulan).
Naqib tiada akses ke `perkaderan-group-detail`/tamrin. `UsrahGroup` +`tingkatan`/`no_kumpulan`; `fetchAttendanceCounts()` dalam `lib/perkaderan.ts`.

## Ujian hujung-ke-hujung naqib -> Lajnah + pembetulan prestasi (2026-11-25, migration 187, sudah live di produksi)
Diuji pada produksi dalam transaksi yang di-rollback (impersonasi JWT naqib kemudian Super Admin): sesi + kehadiran naqib muncul serta-merta dalam `perkaderan_analisa_usrah`,
`perkaderan_prestasi_madu`, `perkaderan_naqib_sessions`, `perkaderan_export` dan bacaan terus Pantauan; naqib ditolak (RLS/42501) menambah mad'u, ubah kumpulan, atau memanggil analisa.
- **PEPIJAT dibetulkan (187)**: `perkaderan_prestasi_madu/detail/ringkasan` mengira 110 sesi import Google Form (hanya bilangan, tiada nama) sebagai peluang hadir setiap mad'u -> peratus terlalu rendah.
  Kini sesi `sumber = 'import_google_form'` tanpa baris kehadiran dikecualikan daripada prestasi PER MAD'U; ringkasan bulanan guna `hadir_rekod/jumlah_rekod` untuk sesi import.
- **Perhatian**: `my_member_id(uid)` memulangkan NULL bagi akaun `must_change_password` atau `disekat` -> RLS menolak naqib itu merekod sesi sehingga kata laluan sementara ditukar
  (2026-11-25: 18 daripada 34 naqib aktif belum tukar). Ini by design.

# Ranking Tamrin 3K + nama mad'u dalam borang kumpulan (2026-11-26, migration 188, sudah live di produksi)
Rujukan: `20261126000188_ranking_3k.sql`, `app/(app)/admin/perkaderan-ranking.tsx`, `lib/perkaderan-program.ts` (`fetchRanking3K`), `naqib-assignments.tsx`.
- `perkaderan_ranking_3k(p_tingkatan)` (admin Lajnah/Super Admin): 1 item = 1 mata = setiap usrah dihadiri + TAQ + TAMPENOR + QTC; susun mata tertinggi. Dropdown tingkatan di skrin; Hub -> Lajnah Perkaderan -> "Ranking Tamrin 3K".
- Usrah = `sekolah_usrah_mad_u.usrah_import_hadir/jumlah` (baseline daripada grid KEHADIRAN_USRAH_2026.xlsx, 161/161 mad'u dipadan ikut nama) + baris kehadiran sebenar sesi naqib bukan import. `usrah_import_jumlah` = max(bilangan sesi import kumpulan, hadir tertinggi dalam kumpulan) — anggaran, sebab satu bulan boleh ada 2 Fikrah dalam satu sel.
- Tamrin: program "Pra-Keahlian 2026" dicipta (belum ada sebelum ini; semua kumpulan aktif dipautkan). 6 rekod tamrin import (TAQ/TAMPENOR/QTC x T4/T5, nama ada "import", tarikh 2026-01-01 PLACEHOLDER — admin betulkan di Program & Tamrin) + 77 tanda hadir daripada kotak semak sheet 2026. Tamrin baharu (jenis taq/tampenor/qtc) + kehadiran masuk ranking sendiri.
- Borang Tambah/Edit Kumpulan: medan "Nama Mad'u" (satu setiap baris, nama sedia ada dilangkau).

# Betulkan kehadiran usrah menyegerakkan scan acara (2026-11-28, migration 189, sudah live di produksi)
Rujukan: `20261128000189_betulkan_kehadiran_segerak_scan.sql`. PUNCA aduan "berjaya tapi rekod tidak berubah": `admin_set_usrah_attendance` hanya menulis grid bulanan; Kehadiran Live/Excel acara membaca `usrah_attendance_scans`.
Kini `usrah_sync_scan()` (dalaman) dipanggil oleh `admin_set_usrah_attendance` dan `admin_clear_usrah_attendance`: hadir + kawasan -> scan `manual` pada acara usrah kawasan+bulan itu (tarikh sama, jika tidak terawal), scan acara usrah bulan itu yang lain dibuang; tidak hadir/kosongkan -> semua scan acara usrah bulan itu dibuang. 5 pembetulan 28 Nov 2026 (UTS) diisi semula. Diuji (rollback): hadir=1, tidak hadir=0, kosongkan=0.

# Poster + QR dua lajur, zoom, RLS maklumat tambahan (2026-11-28, migration 190, sudah live di produksi)
Rujukan: `components/zoomable-poster.tsx`, `components/event-qr-card.tsx` (+prop `stacked`), `admin/usrah-event-detail.tsx`, `event-info.tsx`, `20261128000190_extra_info_kawasan_admin.sql`.
- Skrin admin dan skrin ahli: poster di KIRI (3:4, `contain`, tidak dipotong; ketik -> modal penuh), kod QR di KANAN (mobile: QR menegak `stacked`; desktop: poster 300px). Poster tambahan ahli pun `ZoomablePoster`.
- Semua muat naik poster (utama + tambahan) melalui `uploadImage` -> lebar 1080, JPEG 0.7 (fail produksi maks ~345 KB). Tiada perubahan pemampatan diperlukan.
- PEPIJAT dibetulkan (190): RLS `event_extra_info` hanya `can_edit_usrah()/can_edit_program()`, tetapi storage + `usrah_events` juga benarkan admin kawasan usrah -> poster tambahan terupload tetapi simpan baris gagal. Kini `can_edit_event_id(event_id)`.

# Pakej Android baharu — app baharu di akaun Play organisasi (2026-12-06, tiada migration)
- App lama `com.sakuradigital.mysafoff` (dipindah ke akaun Play i-MAN) kekal dikenakan syarat ujian tertutup 12 penguji / 14 hari kerana asalnya dicipta di akaun peribadi (dahsyat: sokongan tidak boleh mengetepikan). App BAHARU yang dicipta terus di akaun organisasi TIDAK dikenakan syarat itu (disahkan pada dashboard + tab Production app ujian).
- Keputusan: `android.package` ditukar kepada **`com.iraudhah.iman.mysaff`** (kekal selama-lamanya selepas diterbitkan). `ios.bundleIdentifier` SENGAJA belum ditukar (akaun Apple organisasi GFNFSNVURT belum lulus; putuskan kemudian, cadangan guna ID yang sama).
- `lib/google-maps.ts` `ANDROID_PACKAGE` ditukar sama. Header REST Places menghantar package + SHA-1 debug (`5E8F...`) — kunci Maps Android MESTI ada baris `com.iraudhah.iman.mysaff` + SHA-1 debug (untuk REST) DAN + SHA-1 app signing Play baharu (untuk Maps SDK asli). Baris lama dikekalkan.
- `google-services.json` MASIH untuk pakej lama — WAJIB diganti dengan fail Firebase app Android baharu SEBELUM build, jika tidak Gradle gagal ("No matching client found").
- Folder `android/` (tidak dijejak git) perlu dijana semula; tetapan tandatangan keystore muat naik (SHA-1 `1D:BF:4A:12...`) mesti disambung semula selepas prebuild. Versi 1.3.35, versionCode 43.

# Play Store MySAFF-i + peta kelabu (2026-12-08, tiada migration)
- App Play baharu `com.iraudhah.iman.mysaff` (nama kedai "MySAFF-i", akaun organisasi) dihantar untuk semakan Google 2026-12-07: keluaran Production versionCode 43 / 1.3.35, negara Malaysia SAHAJA (tambah negara luar selepas lulus),
  piawai keselamatan kanak-kanak = https://mysaff.iraudhah.com/piawai-keselamatan-kanak (`app/piawai-keselamatan-kanak.tsx`). Teks kedai sengaja generik (tiada perkataan PIPIS/usrah/yuran/MBM dll).
- Akaun semak Google: reviewer@iraudhah.com (blok/padam selepas lulus). FCM V1 untuk pakej baharu sudah dimuat naik ke EAS; kunci Firebase disimpan di `C:\Users\Hafiz\keystore\firebase-keys\` (di luar repo; `.gitignore` menyekat `*-firebase-adminsdk-*.json`).
- **PEPIJAT peta kelabu (logo Google sahaja) pada APK daripada Play**: kunci "MySAFF Android Key" (projek Google Cloud `mysaff-media`) hanya ada SHA-1 kunci muat naik/debug, bukan SHA-1 kunci TANDATANGAN PLAY (Play menandatangani semula app). Dibetulkan 2026-12-08 dengan menambah
  `58:BA:32:73:B0:ED:05:54:5F:B9:8E:A0:32:A8:2D:E2:B8:6E:25:E6` (deployment cert) dan `EE:D7:C8:8A:BA:25:0A:BE:9D:20:3C:CF:34:45:63:11:EA:92:E8:C6` (PQC) untuk `com.iraudhah.iman.mysaff`; `B8:7F:C5:27:â€¦:76:EE` (classical) sudah ada. Disahkan peta berfungsi.
  PELAJARAN: setiap kali pakej/kunci tandatangan Play bertukar, semak halaman Play Console > App signing (Download certificates -> kira SHA-1) dan tambah pada kunci Maps (Android restrictions). Carian tempat (REST) tidak terjejas kerana ia guna header pakej + SHA-1 debug.



# Aliran Perkaderan hujung-ke-hujung + Result Jawatankuasa Merit (2026-12-08, migration 191-193, sudah live di produksi)

Rujukan: `20261208000191_perkaderan_aliran_result.sql`, `...192_result_data_sesi_hadir.sql`, `...193_fikrah_dikenal.sql`,
`lib/perkaderan-result.ts`, `app/(app)/admin/perkaderan-result.tsx`, `lib/perkaderan.ts`, `lib/perkaderan-program.ts`,
`app/(app)/admin/usrah-session-form.tsx`, `perkaderan-silibus.tsx`, `naqib-assignments.tsx`, `perkaderan-group-detail.tsx`.
Keputusan pemilik: TIADA syarat TAQ/QTC/TAMPENOR (budi bicara naqib); kelayakan tamrin 3K diputuskan Jawatankuasa Merit —
sistem hanya memantau usrah + kehadiran mad'u (usrah, tamrin) dan menyediakan result. Maka TIADA lajur "layak/tidak layak".
"Jabatan/department" dalam permintaan ditafsir = sekolah + tingkatan (andaian, belum disahkan pemilik).

- **Satu sumber metrik** (`perkaderan_metrik_madu/kumpulan`, `perkaderan_result_data`): Prestasi, Ranking 3K, Analisa Usrah dan Result semua guna fungsi yang sama.
  Usrah mad'u = garis asas import (`usrah_import_hadir/jumlah`) + sesi aplikasi SELEPAS `perkaderan_program.data_import_hingga` (2026-11-30, ANDAIAN saya — semak).
  Penyebut = sesi sejak mad'u ditambah/pernah hadir; bulan semasa tidak dikira sebagai jangkaan. Tetamu = `usrah_ganti` (TIDAK masuk kehadiran kumpulan).
  Mata penyertaan = usrah hadir + TAQ + TAMPENOR + QTC (rujukan sahaja). Jalur: >=85 / 70-84 / 50-69 / <50, minimum 4 sesi, jika tidak "Sampel kecil".
- **Dua sumber kehadiran berbeza** (sengaja dipapar berasingan, jangan digabung): laporan sesi Google Form (hadir/jumlah ringkas, 80.8%) vs data nama mad'u
  daripada grid (68.1%). Dijelaskan dalam sheet "Nota & Takrif".
- **Silibus ikut sekolah + tingkatan**: `perkaderan_silibus.sekolah` (null = senarai lalai), `perkaderan_silibus_kumpulan()`; skrin silibus ada skop sekolah + "Salin senarai lalai".
- **Sesi usrah**: masa mula/tamat, lokasi, tarikh, silibus dan hadir wajib (trigger `perkaderan_sesi_semak`); sesi aplikasi pada/sebelum garis import DITOLAK
  (pembetulan guna `perkaderan_set_asas`, UI di sunting mad'u, admin sahaja); duplikat (kumpulan, tarikh, jenis) ditolak. Tetamu: `sekolah_usrah_tetamu`
  (`mad_u_id` ATAU nama bebas) + carian `perkaderan_cari_madu_lain`. Naqib sehingga 4 (utama + partner + 2 tambahan); tambah mad'u secara pukal (`addMadUBulk`).
- **Liputan Fikrah** = bilangan Fikrah BERBEZA yang dikenal pasti (`perkaderan_fikrah_dikenal`: silibus dipilih, atau kod 'Fikrah 2'/FF4/NF7/F5 dalam topik import).
  Tajuk bertulis tanpa kod TIDAK ditekaan -> dilaporkan sebagai "Sesi Fikrah tanpa silibus dikenal pasti" (34 daripada 101 sesi Fikrah pada 2026-12-08), jadi liputan Fikrah import
  mungkin lebih rendah daripada hakikat.
- **Result Jawatankuasa Merit**: Hub Admin -> Lajnah Perkaderan -> "Result untuk Jawatankuasa Merit" (skrin ringkasan + Muat Turun Excel, 9 helaian:
  Ringkasan, Kumpulan, Naqib, Mad'u, Sesi, Tamrin, Kualiti Data, Nota & Takrif). Akses: admin Lajnah Perkaderan can_view / Super Admin (42501 selainnya).
  Diuji pada produksi dalam transaksi di-rollback + 26 semakan bebas (jumlah mad'u 165, kumpulan 22, naqib 35, sesi 110, hadir<=jumlah, kedudukan sah).
- **Isu data diketahui (2026-12-08)**: 6 tamrin import bertarikh sementara 2026-01-01 (betulkan di Program & Tamrin); QTC tiada kehadiran direkod; 4 mad'u tiada data usrah;
  17 naqib belum tukar kata laluan sementara (tidak boleh rekod sesi); 17 daripada 22 kumpulan tiada sesi >45 hari; 21 sesi tanpa data kehadiran.
- **Perlu build Android baharu** untuk borang sesi, silibus, naqib 4, garis asas dan skrin Result (DB sudah live; APK/web lama tidak nampak ciri baharu).
- Fungsi yang di-drop+create (`perkaderan_ranking_3k`, `perkaderan_metrik_kumpulan`) kehilangan REVOKE — sentiasa `revoke ... from public, anon` + `grant ... to authenticated` semula.


## Susulan: naqib dipaparkan dalam kumpulan masing-masing (2026-12-08, migration 194, sudah live di produksi)

Rujukan: `20261208000194_naqib_dalam_kumpulan.sql`, `app/(app)/admin/statistik-perkaderan.tsx`, `lib/statistik.ts`, `lib/perkaderan-result.ts`.
- **PEPIJAT**: `stat_perkaderan()`, `perkaderan_naqib_overview()` dan `perkaderan_naqib_sessions()` hanya memadankan `naqib_member_id` (naqib UTAMA). Naqib kedua
  (`default_partner_naqib_member_id`) dan ketiga/keempat (`naqib_tambahan`) tersenarai "Belum ada kumpulan" / 0 kumpulan / 0 sesi walhal semua 35 naqib aktif ada kumpulan
  (13 naqib kedua/tambahan dilaporkan salah di Statistik Perkaderan). Kini ketiga-tiganya merangkumi SEMUA peranan. PELAJARAN: apabila kuota naqib dinaikkan (184), semak semua
  fungsi lama yang padan `naqib_member_id =` sahaja (`grep -n "naqib_member_id *="` merentas migration).
- Statistik Perkaderan: kunci lama `sekolah[].naqib[]` kekal (klien lama selamat); kunci baharu `sekolah[].kumpulan[]` (tingkatan, no, mad'u, naqib[{nama, generasi, peranan}]).
  Skrin kini "Naqib/naqibah dalam kumpulan masing-masing" (sekolah > kumpulan > naqib).
- Result Jawatankuasa Merit: TIADA senarai/helaian naqib berasingan lagi (8 -> 7 helaian). Helaian Kumpulan ada lajur Naqib utama / kedua / tambahan 1 / tambahan 2
  (nama + generasi, "- belum tukar kata laluan" jika berkenaan); helaian Mad'u memaparkan semua naqib kumpulan itu. Prestasi naqib = prestasi kumpulannya. Kualiti Data
  menyenaraikan naqib belum tukar kata laluan ikut kumpulan. Susunan antara dua naqib "tambahan" tidak dijamin (RPC tidak membawa nombor urutan).
- Klien perlu build/deploy baharu untuk skrin Statistik Perkaderan dan Excel Result yang baharu; pembetulan DB sudah berkesan untuk APK lama.


# Urus Kumpulan — Hub Admin > LP (2026-12-08, tiada migration)

Rujukan: `app/(app)/admin/urus-kumpulan.tsx` (dulu `naqib-assignments.tsx`, DINAMAKAN SEMULA — rujukan lama dalam rekod di atas kepada `naqib-assignments`
= skrin ini), `components/perkaderan-group-form.tsx`, `app/(app)/admin/perkaderan-group-detail.tsx`, `lib/perkaderan.ts` (`assignSlot` kini memulangkan id kumpulan).
- Menu "Naqib/Naqibah" -> **"Urus Kumpulan"** (hanya admin LP can_edit). Satu skrin: **+ Tambah Kumpulan** (sekolah, tingkatan, nombor, sehingga 4 naqib, nama mad'u satu setiap baris),
  kumpulan dipaparkan sebagai **tile** (T4 · K1, bilangan mad'u, nama pendek naqib; warna ikut tingkatan; 2 lajur telefon, lebar tetap di desktop), dikumpul ikut sekolah.
  Ketik tile -> `perkaderan-group-detail` (butiran). Ikon pensel pada tile -> borang edit (modal). "Urus Senarai Sekolah" kekal di bahagian bawah skrin.
- **Borang dikongsi** `GroupFormModal` (mod `new`/`edit`) digunakan oleh skrin Urus Kumpulan DAN butiran kumpulan. Mod edit mengunci sekolah/tingkatan/nombor (kunci kumpulan);
  nama mad'u yang ditaip ditambah kepada senarai sedia ada (nama sama dilangkau). Mod baharu pada nombor yang sudah diambil DIHALANG (dulu senyap menimpa naqib kumpulan itu).
  Naqib yang sama dipilih dua kali ditolak. Jika kumpulan berjaya disimpan tetapi nama mad'u gagal, mesej menyatakan jelas bahawa kumpulan sudah tersimpan.
- **Butiran kumpulan**: seksyen "Maklumat Kumpulan" (sekolah, tingkatan, kumpulan, bilangan mad'u, semua naqib dengan peranan) + butang **Edit Kumpulan** (admin LP; hanya untuk kumpulan
  aktif yang ada tingkatan + nombor). Pemilih "Partner Naqib (cadangan)" yang berasingan DIBUANG — diganti borang edit. Eyebrow = "Urus Kumpulan" untuk admin, "Panel Naqib" untuk naqib.
- Diuji pada produksi dalam transaksi di-rollback (cipta kumpulan 3 naqib + 2 mad'u, edit tukar naqib kedua/buang tambahan: id kumpulan kekal sama). Perlu build/deploy klien baharu.

## Susulan: Urus Kumpulan dipadatkan (2026-12-08, tiada migration)

Rujukan: `app/(app)/admin/urus-kumpulan.tsx`, `components/perkaderan-group-form.tsx`, `app/(app)/admin/perkaderan-group-detail.tsx`, `components/ui/icon-action.tsx` (BAHARU).
- Singkatan: Tingkatan 4 -> **T4**, Kumpulan 1 -> **K1** (paparan sahaja; nilai pangkalan data kekal "Tingkatan 4"/nombor). Perkataan "Sekolah" dibuang — nama sekolah terus.
- Skrin senarai: tajuk sekolah + bilangan, baris "T4"/"T5" dengan tile kecil (3 sebaris telefon, lebar 150 di desktop): K1 + ikon mad'u + bilangan + pensel, nama naqib (dua perkataan pertama) di bawah.
  Nota kaki dibuang; "Urus senarai sekolah" jadi pautan kecil.
- Borang: Sekolah + Tingkatan (T3-T5) + Kumpulan (K1-K10) SATU baris; pemilih naqib dan mad'u guna prop baharu `compact` (`MemberPickerField`, `TextField`: h-10, teks kecil, tanpa label di atas);
  "+ Naqib" ialah pautan teks; butang simpan saiz kecil.
- Butiran kumpulan: tajuk "SMKA FALAHIAH T4 K1"; kad maklumat satu baris + pensel edit + senarai naqib dengan peranan; mad'u dalam SATU bekas bergaris (nombor, nama satu baris, T/kelas/telefon kecil di bawah,
  ikon sunting/buang tanpa bingkai); "+ Tambah" ialah pautan teks; senarai tidak aktif serupa. Logik simpan/buang/padam tidak berubah.
- `IconAction` = ikon tindakan tanpa bingkai dengan `hitSlop` 10 (kawasan sentuh tetap selesa walaupun ikon 16-18px). Perlu build/deploy klien baharu.

# Program & Tamrin ikut TAHUN + kehadiran cari-nama (2026-12-09, migration 195–196, sudah live di produksi)

Rujukan: `20261209000195_tamrin_ikut_tahun.sql`, `20261209000196_program_resolve_ikut_tahun.sql`, `app/(app)/admin/perkaderan-program.tsx`,
`app/(app)/admin/perkaderan-tamrin.tsx`, `lib/perkaderan-program.ts`. Snapshot: `backup_20260929.perkaderan_{program,tamrin,tamrin_attendance}_pre_tahun`.
- **Satu TAQ, satu Tampenor, satu QTC bagi setiap TAHUN** — TIADA lagi "TAQ T4"/"TAQ T5". Tab = program (satu program setiap tahun, `perkaderan_program.tahun`, unik).
  Skrin: tab tahun (+ butang tambah tahun), tiga kad tetap TAQ/Tampenor/QTC (Jadualkan -> tarikh + lokasi sahaja; nama automatik), "+ Tamrin lain" untuk Kuiz 3K/Tamrin 3K/lain-lain
  (boleh berganda), kemudian Ujian program itu. Unik `(program_id, jenis)` bagi tiga jenis utama (indeks separa).
- **Data digabung (195)**: 6 rekod import T4/T5 -> 3 (TAQ 41 hadir, Tampenor 36, QTC 0; jumlah kehadiran 77 tidak berubah). `tingkatan` tamrin dikosongkan (kolum KEKAL, tidak lagi digunakan
  UI; fungsi result/ranking sudah null-safe: tamrin tanpa tingkatan = untuk semua mad'u). `tarikh_dianggar` KEKAL true — tarikh 1 Jan 2026 masih sementara; kad memaparkan
  "Tarikh belum ditetapkan" sehingga admin menyunting tarikh (pencetus 191 menjadikannya sebenar).
- Tahun 2025 TIDAK dicipta (tiada data); admin tambah melalui butang + (program aktif/tidak). Program "semasa" (lalai kumpulan baharu, `perkaderan_program_resolve`, prestasi/result) =
  program AKTIF dengan TAHUN tertinggi (bukan lagi yang terakhir dicipta) supaya menambah tahun lama tidak merampas "semasa".
- **Kehadiran** (`perkaderan-tamrin`): cari nama dalam SEMUA mad'u aktif (semua kumpulan/program; min 2 huruf, tangguh 300ms), tick = DISIMPAN TERUS (tiada butang Simpan, dipulihkan jika gagal),
  senarai "Telah direkod (N)" di bawah (termasuk mad'u yang kemudian dinyahaktifkan; yang baru ditanda di atas; butang buang). RPC baharu `perkaderan_tamrin_cari/hadir` (admin Lajnah can_view / Super Admin)
  dan `perkaderan_tamrin_tanda` (can_edit / Super Admin). RPC lama `perkaderan_tamrin_roster/set` kekal di DB tetapi TIDAK digunakan lagi klien.
- Kehadiran satu mad'u pada TAQ tahun 2025 TIDAK mempengaruhi peratus tamrin program 2026 (penyebut ikut program), tetapi Ranking Tamrin 3K (`perkaderan_ada_tamrin` ikut jenis, semua tahun) mengira ia.
- Diuji pada produksi dalam transaksi di-rollback (gabung, kehadiran, tanda idempoten, bukan-admin 42501, unik) sebelum dijalankan. Klien perlu build/deploy baharu; APK lama masih berfungsi (skrin lama
  memaparkan tiga tamrin tanpa T4/T5).
- Caption bahagian Ujian dibetulkan ("dimasukkan oleh Lajnah Perkaderan" — naqib tidak lagi memasukkan markah sejak 186).

# Pantauan Usrah Sekolah: butiran sesi, pilih tahun, jadual desktop (2026-12-09, tiada migration)

Rujukan: `app/(app)/admin/perkaderan-groups.tsx`, `components/perkaderan-sesi-sheet.tsx` (BAHARU), `lib/perkaderan-pantauan.ts`, `components/ui/screen.tsx` (prop `fluid`).
- **Ketik sesi**: setiap kod dalam jadual (F1, B1, "F1+F2" bagi satu sesi dua Fikrah) ialah butang -> helaian view-only `SesiSheet`: tarikh, naqib kumpulan, tempat, masa, silibus, tajuk, ulasan,
  tarikh direkod, kehadiran (hadir / tidak hadir ikut nama) dan tetamu. `SelBulan` kini membawa `sesiId`. Sesi import Google Form (89 daripada 110 sesi) hanya ada BILANGAN hadir/jumlah —
  helaian memaparkan bilangan dan nota "tiada senarai nama", bukan senarai kosong. Tiada RPC baharu (RLS `can_view_perkaderan` sedia ada meliputi sesi, kehadiran, tetamu).
- **Pilih tahun**: `fetchTahunSesi()` (tahun sesi terawal hingga terkini + tahun semasa). `TabBar` tahun hanya dipapar bila lebih satu tahun (kini hanya 2026, jadi belum kelihatan). Tukar tahun memuat
  semula sesi sahaja; muat turun Excel ringkasan mengikut tahun dipilih. Bulan yang belum tiba dikosongkan (bukan "Tiada") untuk tahun semasa dan akan datang. Kumpulan yang dicipta pertengahan tahun
  masih memaparkan "Tiada" bagi bulan sebelum ia wujud (tiada tarikh cipta kumpulan dalam `PerkaderanSlot`).
- **Desktop** (`useIsDesktop`): `Screen fluid` (lebar maks 1680 berbanding 1200 `wide`); satu kad setiap sekolah, lajur Kumpulan / Naqib (nama + generasi, ketuk -> sejarah sesi) / Jan–Dis (fleksibel,
  min 58px) / Sesi (jumlah); baris dikumpul bawah pengepala "Tingkatan N" berwarna; skrol mendatar hanya bila lebar kurang ~1000px; tiada skrol menegak dalaman. Telefon: jadual sedia ada tetapi sel kini kod boleh diketik.

## Pantauan Usrah: kod sahaja + jadual fluid (2026-12-09, tiada migration)

Rujukan: `lib/perkaderan-fikrah-kod.ts` (BAHARU), `lib/perkaderan-pantauan.ts`, `app/(app)/admin/perkaderan-groups.tsx`, `components/perkaderan-sesi-sheet.tsx`.
Menggantikan butiran desktop (skrol mendatar <1000px, "F1+F2" digabung) dalam bahagian di atas.
- **Sel = kod sahaja** (F1, F2, B3, TA = Taaruf, KZ = Kuiz, ? = bukan Fikrah / tiada kod). Sesi tanpa `silibus_ids` (semua sesi import + sesi lama) melalui `kesanKodSesi(topik, jenis, tingkatan)`:
  (0) KOD BERAWALAN SEKOLAH MENANG (keputusan pemilik 2026-12-09, kemudian): FF1/NF1 = Falahiah/Naim Fikrah 1, FB1/NB1 = Bonding 1. Jika naqib menulis FF#/NF# dan tajuk tiada atau tidak merangkumi kod itu, KOD diambil dan tajuk
  dipadankan ikut silibus (helaian sesi: baris "Silibus: F4 · ... (padanan kod)" + catatan "kod yang naqib tulis (FF4) diutamakan; tajuk yang ditulis sepadan F10"). Jika tajuk sudah merangkumi kod (NF1 + "Dakwah dan Amar Ma'ruf" = F1 + F2) tajuk dikekalkan.
  Kod F BIASA ('F1', 'Fikrah 2') tidak berubah daripada peraturan (1):
  (1) TAJUK MENANG (keputusan pemilik 2026-12-09): kata kunci tajuk ikut tingkatan (penomboran = `urutan` silibus app) mengatasi kod yang ditulis naqib — kod yang tidak sepadan dianggap tersalah tulis dan diganti
  (cth T4 "Konsep Kepimpinan" -> F4, "Tuntutan Berorganisasi" -> F7, "Tadhiyyah" -> F11; "Dakwah & Amar Ma'ruf" -> F1 + F2, dua tajuk dalam satu sesi; "Dakwah Fardiyyah" = F6, bukan F1); (2) jika tajuk tiada padanan, kod yang ditulis
  naqib digunakan ('Fikrah 2', 'FF4', 'NF7', 'F5', "fikrah 1&2" -> F1 F2); (3) NB#/FB# bernombor dalam laporan Fikrah -> B#; (4) Taaruf/Pengenalan usrah -> TA, Kuiz -> KZ, selebihnya '?'. Jihad pada T4 -> `T5F5` (jenis 'lain', petak muted; BUKAN Fikrah T4 jadi tidak menandakan silibus T4 selesai) — lihat keputusan di bawah.
  Satu sesi dua kod = dua petak, kedua-duanya membuka sesi yang sama. Petak dalam satu sel disusun MENEGAK (F1 / F2 / B1), bukan melintang (arahan pemilik). Helaian sesi memaparkan baris "Kod" (+ "diambil daripada tajuk (naqib tulis F2)" bila kod tulisan diganti) bersebelahan tajuk asal.
- **Keputusan pemilik (2026-12-09) untuk laporan manual lama**: kod-sahaja T4 (FF2, FF3, FF4, NF3, NF4, NF7 ...) TIDAK ditukar ke penomboran lain (cadangan jadual 7->11 ditolak); hanya yang bercanggah mengikut peraturan (0)/(1) diubah.
  Anggapan: ralat taip manual, tidak berulang selepas laporan guna dropdown silibus. **Jihad** kekal dalam silibus T5 SAHAJA; T4 yang mengajarnya = pilihan naqib mengajar awal -> `T5F5`.
  Kesan diketahui (sengaja tidak dibetulkan): (a) Falahiah T4 K5 8 Mei "FF 4 Amal Jamaie..." kini F4 (Kepimpinan) walaupun tajuk menyebut Amal Jama'ie (F10), kerana kod berawalan menang; (b) Naim T4 K2 dan K4 menulis 'NF7' sahaja
  pada 3 Okt (hari kumpulan Naim T4 lain mengajar Jihad) -> dipapar F7 (Tuntutan Berorganisasi); (c) Naim T4 K3 mengulang Amar Ma'ruf (F2 dua kali) dan Kepimpinan tidak direkod; Falahiah T5 K1 F1 dua kali; Naim T5 K1 'Naim Bonding'
  direkod sebagai Fikrah. Diuji pada 110 sesi tanpa `silibus_ids`: 103 tidak berubah, 7 berubah (1 FF4 di atas, 3 Jihad -> T5F5, 3 hanya membuang catatan "naqib tulis F1" yang sebenarnya tiada percanggahan).
- **Paparan sahaja**: `perkaderan_fikrah_dikenal` (Analisa/Result, migration 193) TIDAK diubah — masih hanya mengira kod yang ditulis naqib, jadi liputan Fikrah di sana kekal lebih rendah daripada
  yang ditunjukkan jadual untuk sesi yang kodnya dikesan daripada tajuk. 
- **Tanpa skrol mendatar**: satu kad setiap sekolah, lajur bulan `flex:1; minWidth:0`. Tiga mod (`Mod`): `luas` (desktop >=1180px: Kumpulan, Naqib, Jan–Dis, Sesi), `sempit` (desktop kecil: K# + bulan),
  `mudah-alih` (K# + bulan huruf J F M A..., petak kecil, "–" bagi bulan tiada). Dalam mod sempit/mudah-alih ketik K# -> naqib. Diuji dengan lakaran HTML pada 1560/1100/900/720/350/320px: tiada limpahan.
  `fetchPantauanBulanan` kini turut membaca `tingkatan` kumpulan (embed). Excel ringkasan guna kod yang sama (TA/KZ/? dicetak sebagaimana adanya).
- **Helaian sesi**: sesi import (hanya bilangan hadir) kini juga menyenaraikan mad'u AKTIF kumpulan sekarang dengan nota bahawa nama yang hadir pada sesi itu tidak disimpan.

## Borang Rekod Sesi Baharu (Kumpulan Usrah Saya) — tarikh sahaja, naqib, silibus dilaksanakan (2026-12-09, tiada migration)

Rujukan: `app/(app)/admin/usrah-session-form.tsx`, `lib/perkaderan-fikrah-kod.ts` (`silibusDilaksanakan`, `barisSilibusDaripadaKod`), `lib/perkaderan.ts` (`fetchSesiFikrahKumpulan`).
- **Masa mula/tamat DIBUANG daripada borang** (tarikh sahaja). `SessionInput.masa_mula/masa_tamat` kini pilihan dan tidak dihantar, jadi menyunting sesi lama TIDAK memadam masa yang sedia ada; lajur DB kekal. Lajur Excel
  "Sesi aplikasi tanpa masa" (Result > Kumpulan) dibuang kerana semua sesi baharu kini tanpa masa (RPC `sesi_asal_tanpa_masa` kekal di DB, tidak dipaparkan). Lajur Masa mula/tamat dalam Excel sesi kekal (kosong untuk sesi baharu).
- **Maklumat kumpulan** (Sekolah / Tingkatan / Kumpulan) + baris "Naqib/Naqibah": naqib utama, kedua dan tambahan, nama pendek + generasi, daripada `list_members_picker()` (terbuka kepada semua ahli;
  `perkaderan_slots` hanya untuk admin). Jika carian nama gagal, baris tidak dipaparkan.
- **Silibus Fikrah yang sudah dilaksanakan dikelabukan** (`SelectRow` disabled, nota "Telah dilaksanakan"): `silibus_ids` sesi LAIN kumpulan itu, ditambah kod (ditulis atau dikesan daripada tajuk) bagi sesi lama tanpa
  `silibus_ids`. Sesi yang sedang disunting dikecualikan, dan baris yang sedang dipilih pada sesi itu tidak dikunci. Nombor Fikrah = `urutan` silibus (semua tingkatan; tajuk menang atas kod tulisan naqib, lihat atas).
  Diuji dengan data tajuk sebenar. Ini UI sahaja, bukan sekatan DB (sesi boleh diulang melalui sunting).

# Urus Sesi Usrah — satu halaman untuk naqib (2026-12-09, tiada migration)

Rujukan: `app/(app)/admin/naqib-urus-sesi.tsx` (dulu `naqib-sejarah-sesi.tsx`, dinamakan semula), `components/naqib-hub-section.tsx`,
`app/(app)/admin/usrah-session-form.tsx`, `lib/sesi-flash.ts`. Menggantikan dua pilihan berasingan ("Sejarah Sesi Usrah" dan "Rekod Sesi Baharu") dalam bahagian
"Panel naqib: dua pilihan sahaja" di atas.
- Hub Admin -> Kumpulan Usrah Saya kini SATU butang **Urus Sesi Usrah**. Halaman itu: butang "Rekod Sesi Baharu" di atas, kemudian "Sejarah Sesi" (view-only, tidak berubah:
  tarikh, tempat, silibus, kehadiran hadir/jumlah, ketik untuk senarai hadir/tidak hadir). Dropdown kumpulan kekal bila naqib ada lebih satu kumpulan; kumpulan yang dipilih dihantar ke borang.
- Borang dibuka dengan param `kembali=urus-sesi`. Selepas SESI BAHARU berjaya disimpan (sesi + kehadiran + tetamu), borang terus `router.dismissTo('/(app)/admin/naqib-urus-sesi')`
  (bukan kekal pada borang dalam mod sunting seperti aliran admin). Notis hijau "Sesi berjaya direkod." dibawa melalui `sesiFlash` (memori, dibaca SEKALI) dan senarai dimuat semula
  melalui `useFocusEffect`. Jika simpan gagal separuh jalan, borang kekal dengan banner ralat dan `id` sesi sudah ditetapkan supaya Simpan semula mengemas kini sesi SAMA (tiada pendua).
- Aliran admin (Lajnah Perkaderan dari `perkaderan-group-detail` / `naqib-session-history`, tanpa `kembali`) TIDAK berubah: kekal pada borang selepas simpan.
- Typed routes: `.expo/types` dalam checkout ini lapuk, jadi `tsc` melaporkan laluan `naqib-urus-sesi` "tidak boleh ditetapkan" (sama seperti ~70 ralat laluan sedia ada); hilang selepas `expo start` menjana semula jenis.

# Lajnah Perkaderan siap untuk tahun-tahun akan datang + Ranking/Statistik bertab (2026-12-09, migration 197, sudah live di produksi)

Rujukan: `supabase/migrations/20261209000197_perkaderan_ikut_tahun.sql`, `lib/perkaderan-tahun.ts` (`usePerkaderanProgram`, `programUntukTahun`), `components/perkaderan-tahun-bar.tsx`,
`components/perkaderan-analisa-panels.tsx`, `components/perkaderan-prestasi-panels.tsx`, `app/(app)/admin/{statistik-perkaderan,perkaderan-ranking,perkaderan-tamrin,perkaderan-groups}.tsx`.
Migration 197 diuji dalam transaksi yang di-rollback (hash keluaran SEBELUM/SESUDAH sama untuk 2026; simulasi program 2027: 2026 utuh, 2027 kosong). Ia dijalankan terus (runsql) dan TIDAK direkod dalam sejarah CLI (sejarah CLI berhenti pada 167).

- **Model tahun**: satu program setiap tahun (`perkaderan_program.tahun` unik). "Semasa" = program aktif dengan tahun tertinggi (`perkaderan_program_resolve(null)`); pembantu baharu `perkaderan_program_semasa(uuid)`.
  Metrik program SEMASA hanya mengira kumpulan aktif; program LAIN mengira kumpulan terarkib juga (`g.is_active or not semasa`) supaya tahun lepas kekal boleh dilihat selepas kumpulan diarkibkan.
- RPC kini menerima `p_program` (lalai null = semasa): `perkaderan_analisa_usrah(p_dari, p_hingga, p_program)` (tahun = tahun program; tahun akan datang = hasil kosong), `perkaderan_ranking_3k(p_tingkatan, p_program)`,
  `perkaderan_slots(p_sekolah, p_program)`; `perkaderan_metrik_madu/kumpulan`, `perkaderan_result_data`, `perkaderan_prestasi_ringkasan/ujian`, `perkaderan_ujian_roster` ikut program; `perkaderan_tamrin_cari` terhad kepada program tamrin itu.
  Lama (tanpa `p_program`) dibuang melalui drop+create; klien lama tanpa argumen masih berfungsi (lalai).
- **CARA TAMBAH TAHUN BAHARU** (contoh 2027): (1) Program & Tamrin -> tambah program tahun 2027 (aktif); ia menjadi "semasa" dan menerima kumpulan baharu melalui pencetus `program_id`. (2) Arkibkan kumpulan lama (`is_active = false`) dan cipta kumpulan/mad'u baharu
  (Naqib/Naqibah -> Tambah Kumpulan). (3) Semua skrin menunjukkan bar "Tahun YYYY" bila ada >=2 program; tahun lama kekal boleh dipilih. **HAD**: mad'u dalam kumpulan terarkib DIPADAM KEKAL 6 bulan kemudian (migration 176, privasi pelajar bawah umur), jadi paparan per-mad'u tahun lalu hanya
  ada dalam tempoh itu; ringkasan kumpulan/sekolah/bulan (tanpa nama) tidak bergantung pada mad'u.
- **Statistik Perkaderan** kini 3 tab: Ringkasan (sedia ada), **Analisa Usrah** (liputan bulanan %, liputan + kehadiran per sekolah, "Kumpulan yang perlu disemak", jadual per sekolah, Excel) dan **Prestasi Pra-Keahlian** (kehadiran usrah bulanan, taburan kehadiran,
  tamrin per acara, ujian, per sekolah, "Mad'u yang perlu disemak" -> `perkaderan-prestasi-madu`, senarai penuh boleh dicari). Skrin berasingan `perkaderan-analisa` dan `perkaderan-prestasi` DIBUANG, begitu juga baris Hub Admin untuknya.
- **Ranking Tamrin 3K**: tingkatan = tab (T5/T4/T3 + bilangan), chip sekolah (lalai "Semua Sekolah"), carian; butang muat turun mengikut senarai yang DIPAPAR (sekolah dipilih, atau satu sekolah yang dipadankan carian, jika tidak semua). Meja desktop satu baris setiap nama, lencana emas/perak/gangsa; mobile skrol mendatar.
  Kedudukan dikira setiap tingkatan SEBELUM ditapis (seri berkongsi kedudukan 1,2,2,4).
- **Pantauan Usrah Sekolah**: dua bahagian muat turun bersebelahan pada desktop (lebar >= 760), bertindan pada telefon; tahun dipilih memuat program tahun itu (`fetchSlots` ikut program). Tahun tanpa program jatuh balik ke kumpulan aktif semasa; senarai sekolah ikut `perkaderan_sekolah`
  (sekolah yang dipadam menyembunyikan data lamanya).
- **Program & Tamrin -> Kehadiran**: hasil carian ada lencana sekolah berwarna; "Telah direkod" dikumpul ikut sekolah (kiraan, susun tingkatan/kumpulan/nama) + butang **Muat Turun Senarai Hadir (.xlsx)** (helaian "Senarai Hadir" + "Ikut Sekolah").
- Diketahui: tarikh rekod tamrin import masih PLACEHOLDER 2026-01-01 (betulkan di Program & Tamrin). Corak `react-hooks/set-state-in-effect` pada hook baharu sama seperti `lib/statistik.ts` sedia ada (tidak diubah). Reka bentuk web belum disemak secara visual (pratonton dev memerlukan log masuk) — semak selepas deploy.

## Susulan: ujian muat turun Excel Perkaderan (2026-12-09, migration 198, sudah live di produksi)

Rujukan: `supabase/migrations/20261209000198_perkaderan_export_sesi_import.sql`, `lib/perkaderan-report.ts`, `lib/perkaderan-program.ts` (`downloadAnalisaUsrah`), `app/(app)/admin/perkaderan-ranking.tsx`.
Semua butang muat turun Excel Perkaderan diuji dengan membaca bait fail yang dijana (bukan sekadar mesej "berjaya") dan dibandingkan dengan data atas skrin. Dijalankan terus (runsql), tidak direkod dalam sejarah CLI.

- **PEPIJAT DIBETULKAN — Laporan Usrah Sekolah**: `perkaderan_export()` mengira kehadiran sesi import Google Form (`sumber = 'import_google_form'`, hanya bilangan `hadir_rekod`/`jumlah_rekod`, tiada nama mad'u) daripada baris `sekolah_usrah_attendance` yang tiada -> semua sesi import nampak "0 hadir" dan
  kehadiran terperinci menanda setiap mad'u "Tidak". Kini: `bilangan_hadir` = `hadir_rekod` jika ada; sesi import tanpa baris kehadiran TIDAK disenaraikan dalam kehadiran terperinci; ringkasan membawa `jumlah_rekod` + `jenis_rekod`
  ('Senarai nama' / 'Bilangan sahaja (sesi import, nama tidak disimpan)' / 'Tiada rekod kehadiran (sesi import)'). 21 sesi import tiada SEBARANG data hadir -> `bilangan_hadir = null` (kosong dalam Excel, bukan 0). Hasil produksi: 112 sesi, 607 hadir, 8 baris terperinci.
  Lajur Excel baharu: "Daripada Jumlah", "Jenis Rekod".
- **Analisa Usrah Excel** (helaian "Mengikut Bulan") kini TIDAK memasukkan bulan yang sedang berjalan (sama seperti carta) — sebelum ini Disember muncul 100% liputan palsu.
- **Ranking 3K**: carian satu perkataan >= 3 aksara yang padan awalan nama sekolah (cth "naim", "falahiah") menapis ikut SEKOLAH sahaja (bukan semua pelajar yang namanya mengandungi perkataan itu); nama pelajar masih dicari bagi perkataan lain ("ahmad"). Fail Excel ikut senarai yang dipapar.
- Disahkan betul: Ranking (semua / satu sekolah / carian), Analisa, Pantauan ringkasan + laporan, Senarai Hadir Tamrin (41 = Falahiah 28 + Naim 13).
- **Cara uji muat turun pada pane terbina dalam** (pane TIDAK menyimpan fail ke Downloads): tampal pembantu yang menampal `URL.createObjectURL` untuk menangkap `Blob`, klik butang, huraikan xlsx (unzip) dalam halaman. Pengesahan "fail benar-benar masuk folder Downloads" perlu dibuat pada pelayar biasa.
- **Kebersihan data ditemui (BELUM disentuh, admin semak)**: mad'u sampah (abu/Ahmad/Ali/Alan) dalam T5 Falahiah; dua sesi ujian "makan2" (2026-12-08) dan "test" (2026-12-09) dalam T5 K8 Falahiah oleh akaun pembangun dikira dalam statistik; sasaran program = 0; T5 K3/K6 Falahiah 0 sesi;
  nombor kedudukan Ranking ditapis ikut sekolah masih kedudukan peringkat tingkatan (1,1,3,3,3,8).

# Laluan ke Tamrin 3K ikut GENERASI (2026-12-13, migration 199, sudah live di produksi)

Rujukan: `supabase/migrations/20261213000199_perkaderan_laluan_3k.sql`, `lib/perkaderan-laluan.ts`, `components/perkaderan-laluan-panel.tsx` (suis generasi, kad ringkas,
ranking, tetapan), `perkaderan-laluan-path.tsx` (laluan: desktop melintang, telefon menegak, gelang SVG + landasan beranimasi), `perkaderan-laluan-detail.tsx`
(butiran tahap, jadual tamrin, gugur). Tab ke-4 "Laluan 3K" dalam `admin/statistik-perkaderan.tsx` (bar tahun disorokkan - laluan tidak bergantung pada tahun).

**Latar**: setiap tahun ada Tamrin 3K (saringan akhir untuk menjadi ahli, biasanya T5 selepas SPM); mad'u mesti lalui TAQ, Tampenor dan QTC dahulu. Satu generasi (kohort) melalui
laluan ini 2-3 tahun, jadi paksi = GENERASI, bukan tahun program. `generasi = i28 + (5 - tingkatan) + (tahun - 2026)` (2026: T5 = i28, T4 = i29, T3 = i30), dikira oleh
`perkaderan_gen_no()` daripada tingkatan mad'u + tahun program kumpulannya. Struktur kumpulan/mad'u/program TIDAK diubah - ini lapisan di atasnya.

- **`perkaderan_laluan`** (pendaftar, table terkunci): `aktif`, `tarikh_spm` (+`tarikh_spm_dianggar`), `catatan`, `prasyarat` (lalai taq/tampenor/qtc; kuiz_3k/tamrin_3k boleh dijadikan wajib). Disemai i28, i29, i30.
  Tarikh SPM i28 BELUM diputuskan (isu peperiksaan tahun ini) -> NULL, paparan "Tarikh belum diputuskan".
- **`perkaderan_tamrin_generasi`** (tag tamrin -> generasi): tamrin gabungan = satu tamrin, banyak tag; lalai ASING bagi setiap generasi. Indeks unik `(program_id, jenis)` DIBUANG, gantinya unik `(generasi, jenis)`
  (taq/tampenor/qtc/kuiz_3k/tamrin_3k). Tiga tamrin sedia ada ditanda i28 dan dinamakan semula ("TAQ i28"...). Tamrin yang dicipta melalui skrin Program & Tamrin LAMA tidak bertanda -> TIDAK muncul dalam laluan;
  guna butang "Jadualkan" pada Laluan 3K (RPC `perkaderan_laluan_jadual` mencipta/mengemas kini tamrin, tag dan - jika tahun tarikh belum ada - program tahun itu TIDAK aktif supaya tidak menjadi "semasa").
- **Layak / selesai**: mad'u selesai satu tahap bila ada baris `perkaderan_tamrin_attendance` pada tamrin jenis itu di MANA-MANA tahun (`perkaderan_ada_tamrin`) - kehadiran mad'u yang ditangguh (diletak ke kumpulan tingkatan lebih rendah)
  tetap dikira. Layak ke 3K = lengkap semua `prasyarat`. Lulus 3K = hadir `tamrin_3k`. SETIAP YANG HADIR DIKIRA LULUS.
- **Gugur**: admin boleh menggugurkan kehadiran dengan sebab (3-300 aksara): baris kehadiran DIPADAM + dicatat dalam `perkaderan_tamrin_gugur` (jadi semua kiraan sedia ada - ranking, prestasi, laluan - terus
  mengecualikannya tanpa perubahan). `perkaderan_tamrin_pulih` memulihkan. `perkaderan_tamrin_tanda` (tanda/nyahtanda biasa) turut membersihkan log gugur.
- **RPC baca** (can_view_perkaderan/Super Admin, 42501 selainnya): `perkaderan_laluan_senarai`, `perkaderan_laluan(generasi)` (jsonb: tahap + tamrin + kiraan), `perkaderan_laluan_hadir(generasi, jenis)` (siapa hadir/belum/digugur + sebab),
  `perkaderan_laluan_ranking(generasi)` (formula 188: 1 usrah dihadiri / TAQ / Tampenor / QTC = 1 mata; merentas tahun). **RPC tulis** (can_edit): `perkaderan_laluan_simpan`, `perkaderan_laluan_jadual`, `perkaderan_tamrin_gugur/pulih`.
- Diuji pada produksi dalam transaksi yang di-rollback: i28 = 80 mad'u (T5), i29 = 81 (T4), i30 = 0 (tiada mad'u T3 lagi); TAQ i28 41 hadir, Tampenor 36, QTC 0; gabungan i29+i30, konflik gabung ditolak, gugur/pulih, bukan admin 42501.
- **Belum / cadangan**: (1) mad'u TIDAK berterusan merentas tahun (tahun baharu = kumpulan + mad'u baharu; mad'u dalam kumpulan diarkib dipadam 6 bulan kemudian beserta kehadiran tamrin) - perlu "Pindah mad'u" (pindah, bukan cipta semula)
  sebelum laluan benar-benar boleh diikuti 2-3 tahun; (2) i28 mad'u sampah (abu/Ahmad/Ali/Alan) dalam T5 Falahiah menggelembungkan kiraan; (3) Falahiah: helaian PIC F5 = 47 / F4 = 50, app T5 = 46 / T4 = 51 (Naim sepadan);
  (4) T3/i30 dalam laporan PIC hanya direkod mengikut sekolah (tiada kumpulan/senarai mad'u); (5) "Usrah Umum" (satu sesi untuk banyak kumpulan) tidak disokong; (6) tarikh sebenar TAQ/Tampenor/QTC i28 masih placeholder 2026-01-01 (anggaran);
  (7) jadikan i28/i29/i30 ahli: tambah dalam `generations` + eksport "Senarai Ahli Baharu iNN" untuk JDSM (belum dibina); (8) data sejarah 2025 dan I27 (TL) tidak diimport.
# Result Jawatankuasa Merit disorok sementara (2026-12-13, tiada migration)
Butang 'Result untuk Jawatankuasa Merit' di Hub Admin (Lajnah Perkaderan) disorok melalui penanda `PAPAR_RESULT_MERIT = false` dalam `app/(app)/admin/index.tsx`; skrin `perkaderan-result` dan RPC tidak diubah. Punca kosong: `perkaderan_program_resolve(null)` memilih program aktif dengan tahun tertinggi - 'Pra-Keahlian 2027' (dicipta 2026-12-13, tiada kumpulan) menggantikan 2026. Pembaikan dicadangkan (BELUM dibuat): resolve ikut tahun semasa waktu Malaysia. Hidupkan semula: tukar penanda kepada true selepas pembaikan itu.


# Status naqib ikut kumpulan (2026-12-13, migration 200, sudah live di produksi)
Rujukan: `20261213000200_naqib_status_ikut_kumpulan.sql`. Naqib/naqibah AKTIF (`perkaderan_naqib_assignments.is_active`) hanya selagi ada dalam sekurang-kurangnya satu kumpulan usrah sekolah AKTIF (utama/kedua/tambahan). Pencetus `sekolah_usrah_groups_segerak_naqib` (insert/update/delete) memanggil `perkaderan_naqib_segerak()`: dibuang daripada kumpulan terakhir (ditukar, dikosongkan, kumpulan diarkib/dipadam) = lantikan ditamatkan (is_active=false, sejarah kekal); masuk kumpulan = diaktifkan (baris baharu jika tiada yang aktif). Tiada status 'naqib belum ada kumpulan'. Pembersihan sekali jalan menamatkan 2 lantikan tanpa kumpulan (MOHAMAD HAFIZ BIN MUSTAFA, MUHAMAD ZARIFF BIN ILIAS); aktif 35 -> 33. Diuji (rollback): buang partner -> tamat, pulih -> aktif semula, arkib kumpulan -> tamat. Tiada perubahan klien diperlukan; `assignNaqib`/`removeNaqib` dalam `lib/perkaderan.ts` kekal tetapi tidak dipanggil dari UI.


# Pantauan Usrah Sekolah: kumpulan baca-sahaja, tiada pautan naqib (2026-12-13, migration 201, sudah live di produksi)
Rujukan: `app/(app)/admin/perkaderan-kumpulan-info.tsx` (BAHARU), `perkaderan-groups.tsx`, `components/perkaderan-sesi-sheet.tsx`, `20261213000201_sesi_pencatat.sql`. Nama naqib dalam Pantauan kini teks biasa (tiada pautan ke sejarah naqib). Ketuk K# (semua mod) -> skrin baca-sahaja perjalanan usrah kumpulan: naqib (utama/kedua/tambahan, tanpa pautan), senarai mad'u, senarai sesi (terkini dahulu, jenis, tajuk, bilangan hadir). Ketuk sesi -> `SesiSheet`: naqib kumpulan, **naqib hadir**, tempat/masa/silibus/ulasan, kehadiran x/y dengan senarai hadir dan tidak hadir. Butang `Sunting sesi` (Super Admin / admin Lajnah Perkaderan can_edit sahaja; juga pada helaian sesi dari kod bulan) membuka `usrah-session-form` (info usrah + kehadiran mad'u). Tiada pilihan sunting lain pada skrin ini. KETERBATASAN: sistem TIDAK merekod kehadiran setiap naqib bagi sesi; 'naqib hadir' = naqib yang merekod sesi (RPC `perkaderan_sesi_pencatat`, migration 201) + rakan naqib ditanda hadir (sesi lama). Kesemua 110 sesi sedia ada ialah import (tiada pencatat) jadi dipapar 'Tidak direkod'; sesi yang direkod naqib dalam app dari sekarang akan ada nama.

# Laporan Kehadiran Usrah format PIC (2026-12-13, migration 202, sudah live di produksi)
Rujukan: `supabase/migrations/20261213000202_grid_kehadiran_usrah.sql`, `lib/perkaderan-grid-report.ts`, butang di `admin/perkaderan-groups.tsx`
("Muat Turun Kehadiran Usrah (Format PIC)"). Menggantikan Google Sheet manual "KEHADIRAN USRAH (2026)" milik PIC.
- **Data sejarah**: `sekolah_usrah_grid` (mad_u_id, tahun, bulan, `ff` = kod Fikrah dihadiri cth "F1, F2", `fb` = bilangan Bonding) + `sekolah_usrah_mad_u.urutan`
  (nombor dalam kumpulan). Diimport SEKALI daripada 4 helaian 2026 (Falahiah/Naim F5 dan F4): 161 mad'u, 509 sel. Table terkunci (SELECT sahaja untuk
  Super Admin/can_view_perkaderan; tiada tulis dari klien).
- **RPC `perkaderan_grid_export(tahun)`** (Super Admin/can_view_perkaderan): kumpulan aktif + naqib + mad'u + TAQ/Tampenor/QTC (daripada `perkaderan_tamrin_attendance`
  ikut `jenis`) + kehadiran bulanan. Sesi yang direkod dalam app (`sekolah_usrah_attendance` + `silibus_ids`, jenis fikrah/bonding) DITERBITKAN semula dan
  MENGATASI grid sejarah bagi bulan yang sama — jadi laporan terus hidup selepas naqib mula merekod dalam app. Kod Fikrah diterbit sebagai "F"+urutan silibus.
- **Excel**: `xlsx-js-style` (SheetJS biasa tiada warna/fon) + `fflate` untuk membekukan panel (I11) selepas tulis. Satu helaian "DATA KUMPULAN" (senarai
  nuqaba' + ringkasan ikut generasi/sekolah/jantina) dan satu helaian setiap sekolah+tingkatan (nama "FALAHIAH I28 (F5 2026)"). Formula kekal hidup (%, BIL, TOTAL).
  Pemformatan bersyarat Google Sheet diganti warna tetap (BIL/FB merah 0, hijau >=1). Kolum % pada sheet asal tidak pernah berwarna (peraturan bandingkan teks "10%"), jadi tidak ditiru.
- **Beza daripada sheet PIC (disengajakan)**: kumpulan tanpa mad'u (cth Hidayah) tidak dipaparkan/dikira; bilangan mad'u/nuqaba' dikira daripada data sebenar (teks
  "44 ORANG" dalam sheet asal lapuk); tajuk helaian dijana daripada generasi (sheet asal ada tajuk tersalah, cth "TINGKATAN 4 ... - 2025" pada helaian F5); tajuk Fikrah
  bulanan guna set Falahiah bagi setiap tingkatan (T3 tiada); jantina mad'u diteka daripada "bin/binti" (tiada dalam DB).
- Mad'u yang namanya mengandungi apostrof dalam data import: JANGAN gandakan `'` dalam literal `$j$...$j$` (dollar-quoted) — pernah menyebabkan satu baris tidak dipadan.
- Diuji: perbandingan sel demi sel dengan sheet asal (kod Fikrah, Bonding, TAQ/Tampenor/QTC) — semua sepadan; render LibreOffice.

- 2026-12-13 (susulan): skrin Pantauan Usrah Sekolah kini HANYA ada satu bahagian muat turun ('Muat Turun Kehadiran Usrah' format PIC). 'Ringkasan Bulanan' dan 'Laporan' (tapis bulan/tahun) dibuang daripada UI atas permintaan pemilik; fungsi lib (downloadPantauanBulanan, downloadPerkaderanReport) kekal tetapi tidak dipanggil.

# Format tarikh dd-mm-yyyy (2026-12-13, tiada migration)

Semua tarikh yang dipaparkan kepada pengguna kini **dd-mm-yyyy** (format Malaysia). Pembantu pusat: `lib/format-date.ts`
(`fmtDate`, `fmtDayMonth`, `fmtTime`, `fmtDateTime`, `fmtDateWeekday`, `parseDateInput`). **JANGAN guna `toLocale*String` untuk paparan** — guna pembantu ini.
`dateLabel`/`dateRangeLabel` (`types/database.ts`), `tarikhPendek` (`lib/perkaderan-laluan.ts`), changelog, label mingguan Statistik Log Masuk,
medan tarikh web (`DateTimeField` menerima dd-mm-yyyy, nilai dalaman kekal YYYY-MM-DD) dan eksport Excel (Tarikh sesi/usrah/perkaderan, `dateNF`) semuanya ikut.
Sengaja TIDAK diubah: hari jadi ("15 September", tanpa tahun) dan label bulan-tahun ("Januari 2026"). Perlu build APK baharu untuk native.

# Laporan usrah v2 — kumpulan lain, kehadiran naqib, sebab tidak hadir (2026-12-13, migration 203, sudah live di produksi)

Rujukan: `supabase/migrations/20261213000203_laporan_usrah_kumpulan_lain.sql`, `app/(app)/admin/usrah-session-form.tsx`, `lib/perkaderan.ts`.
- Naqib AKTIF boleh merekod sesi untuk kumpulan LAIN (dropdown "Kumpulan yang dilapor", kumpulan sendiri dahulu). RLS sesi/kehadiran dibuka hanya untuk
  sesi yang DIA rekod (`can_write_usrah_session`); data kumpulan lain hanya melalui RPC sempit `perkaderan_kumpulan_rekod`, `perkaderan_madu_rekod`, `perkaderan_sesi_ringkas` (nama sahaja).
- Anti-pendua: indeks unik (group, tarikh, jenis) kekal + borang memaparkan sesi sedia ada kumpulan itu dan menolak tarikh+jenis yang sama.
- `sekolah_usrah_sessions` +`naqib_hadir_ids uuid[]` (NULL = tidak direkod) +`naqib_jemputan`. Wajib tanda naqib hadir ATAU isi jemputan.
- `sekolah_usrah_tidak_hadir` (sebab per mad'u tidak hadir; pilihan). Tetamu/mad'u luar DIBUANG daripada borang (jadual lama kekal). Medan partner sesi tidak dipaparkan lagi.
- BELUM: usrah umum T3 (tiada kumpulan), paparan sejarah/Excel untuk naqib hadir + sebab.

## Urus Kumpulan Usrah: sendiri vs lain (2026-12-13, migration 204)
Seksyen Hub "Kumpulan Usrah Saya" -> **"Urus Kumpulan Usrah"** (tanpa keterangan) dengan dua pilihan: **Kumpulan Usrah Sendiri** (`admin/naqib-urus-sesi`, rekod + sejarah seperti biasa; kini ada butang "Info sesi" yang
memaparkan siapa yang menghantar, naqib hadir/jemputan, mad'u hadir/tidak hadir + sebab; lencana "Dilapor naqib lain") dan **Kumpulan Usrah Lain** (`admin/naqib-kumpulan-lain`, hantar laporan sahaja).
Hantar laporan kumpulan lain: pilih sekolah > tingkatan > kumpulan > nama naqib (pengesahan kumpulan betul) -> borang sesi (`kembali=kumpulan-lain`). Sejarah laporan sendiri (RPC `perkaderan_sesi_laporan_lain`)
boleh sunting/padam; naqib aktif boleh memadam sesi yang dia rekod (polisi delete `sekolah_usrah_sessions`). Dropdown kumpulan dalam borang kini kumpulan sendiri sahaja.

# Lajnah Perkaderan dipecahkan kepada 3 department (2026-12-13, migration 205, sudah live di produksi)

Rujukan: `supabase/migrations/20261213000205_perkaderan_tiga_department.sql`, `lib/department-access.ts`
(`usePerkaderanMTAccess/UsrahAccess/TamrinAccess`), `lib/department-labels.ts`, `app/(app)/admin/index.tsx`,
`app/(app)/admin/perkaderan-analisa.tsx` (BAHARU). Hook lama `usePerkaderanAccess` DIBUANG.

- **Tiga department** (pelantikan admin oleh Super Admin di Hub Admin -> Admin): `LAJNAH PERKADERAN` (nama DB KEKAL, dipaparkan "Lajnah Perkaderan - MT"),
  `LAJNAH PERKADERAN - JABATAN USRAH`, `LAJNAH PERKADERAN - JABATAN TAMRIN`. **Admin sedia ada LAJNAH PERKADERAN kini ialah MT.**
- **Menu**: MT = Ranking Tamrin 3K, Statistik Perkaderan (termasuk Analisa Usrah, Prestasi, Laluan 3K), Result Merit (masih disorok), Maklum Balas.
  Jabatan Usrah = Urus Kumpulan, Pantauan Usrah Sekolah, Silibus Fikrah, Analisa Usrah (skrin sendiri, `AnalisaPanels` yang sama dengan tab Statistik).
  Jabatan Tamrin = Program & Tamrin.
- **MT = SUPERSET**: admin MT boleh melihat/menyunting semua yang Usrah dan Tamrin boleh (keputusan saya; ubah jika mahu MT dipisahkan).
- **DB**: `can_view_perkaderan()` = mana-mana satu daripada tiga (baca meluas — Tamrin perlu nama mad'u). `can_edit_perkaderan()` kini = MT SAHAJA.
  `can_edit_perkaderan_usrah()` / `_tamrin()` (= MT atau jabatan itu). Tulis diskopkan secara dinamik (pg_get_functiondef / pg_policies):
  Usrah = padam mad'u, slot_assign, sekolah_padam, set_asas, cari_madu_lain, can_write_usrah_session + polisi naqib/kumpulan/mad'u/sesi/kehadiran/tetamu/tidak_hadir/silibus/sekolah;
  Tamrin = tamrin_set/tanda/gugur/pulih, ujian_set, laluan_jadual + polisi program/tamrin/kehadiran/ujian. `perkaderan_laluan_simpan` kekal MT sahaja.
- Maklum Balas ahli kekal satu saluran (MT): `feedback_departments()` tidak senaraikan dua department baharu.
- **Had diketahui**: RPC BACA (analisa, prestasi, ranking, statistik) boleh dipanggil oleh ketiga-tiga department walaupun menu disorok di klien (UI sahaja). Hanya TULIS dikuatkuasakan berasingan.
  Label MT juga muncul dalam dropdown Maklum Balas ahli.
- Diuji pada produksi dalam transaksi di-rollback (34 semakan: fungsi, definisi, RLS sebenar tiga peranan, feedback). Perlu build/deploy klien baharu untuk Hub 3 seksyen.

## Susulan: BACA diasingkan ikut jabatan (2026-12-13, migration 206, sudah live di produksi)

Rujukan: `20261213000206_perkaderan_baca_ikut_jabatan.sql`, ujian `supabase/tests/206_baca_jabatan_test.sql` (dirollback, 26 semakan lulus). Menggantikan nota "Had diketahui: RPC BACA boleh dipanggil oleh ketiga-tiga department" di atas.
- MT nampak semua. Jabatan Usrah dan Jabatan Tamrin melihat DAN menyunting data jabatan sendiri sahaja.
- Pembantu baharu `can_view_perkaderan_mt()`. RPC baca: Usrah (analisa usrah, eksport, grid, naqib, slots, sesi, kumpulan/mad'u rekod) -> `can_view_perkaderan_usrah`; Tamrin (`tamrin_cari/hadir/roster`, `ujian_roster`) -> `can_view_perkaderan_tamrin`; MT sahaja (stat, prestasi, ranking, metrik, result, laluan 3K).
- RLS SELECT: table usrah (kumpulan, mad'u, sesi, kehadiran, tetamu, tidak hadir, grid, naqib_assignments) = Usrah/MT; table tamrin (tamrin, kehadiran tamrin, ujian) = Tamrin/MT. `perkaderan_program`, `perkaderan_sekolah`, `perkaderan_silibus` kekal baca kongsi (data rujukan asas).
- Data asas lintas jabatan untuk Tamrin (nama mad'u, tingkatan, kumpulan) diberi melalui RPC `perkaderan_tamrin_cari/hadir` (security definer) -- Tamrin TIDAK boleh baca table mad'u terus (no_tel tidak terdedah).
- Naqib tidak terjejas (polisi naqib dalam klausa yang sama dikekalkan; hanya nama fungsi `can_view_perkaderan` diganti).

# Database Keseluruhan naqib (2026-12-13, migration 207, sudah live di produksi)

Rujukan: `20261213000207_perkaderan_database_naqib.sql`, `lib/perkaderan-database.ts`, `app/(app)/admin/perkaderan-database.tsx`, butang "Database keseluruhan" di atas tab `statistik-perkaderan`.
- Satu baris setiap naqib PER KUMPULAN aktif (naqib dalam 2 kumpulan = 2 baris). Papar: usrah (F+B), mad'u, F, B, butang WhatsApp (`members.no_tel`). Ketik mad'u -> senarai mad'u; ketik F/B -> senarai sesi -> `SesiSheet`.
- Tapisan: carian nama, sekolah, tingkatan, kumpulan (menyempit berantai); kosong = semua, disusun ikut ranking (jumlah F+B, kemudian F). Kedudukan dikira atas SEMUA naqib (tapisan tidak mengubahnya).
- 'Hadir' sesi (`perkaderan_db_hadir`): `naqib_hadir_ids` jika direkod; sesi import Google Form (tiada rekod naqib) dikira untuk SEMUA naqib kumpulan itu; selainnya pencatat sesi atau rakan naqib ditanda hadir. Jadi naqib yang tidak hadir tidak dikira, tetapi data import lama tidak boleh membezakan.
- Akses: MT atau Jabatan Usrah (`can_view_perkaderan_usrah`) — nombor telefon naqib terdedah kepada mereka. Kiraan semua sesi kumpulan aktif (tiada had tahun).

# Ijtima' Generasi (IG) — LAJNAH PEMBANGUNAN GENERASI (2026-12-13, migration 208 + Edge Function upload/delete-ijtima-photo, sudah live di produksi)

Rujukan: `supabase/migrations/20261213000208_ijtima_generasi.sql`, ujian `supabase/tests/208_ijtima_test.sql`, `lib/ijtima.ts`,
`app/(app)/ijtima-generasi.tsx` (rais: senarai), `ijtima-borang.tsx` (rais/admin: borang + gambar), `app/(app)/admin/rumusan-ig.tsx` (admin),
`components/ijtima-detail-modal.tsx`, Edge Function `upload-ijtima-photo` + `delete-ijtima-photo`, `requireIjtimaManager()` dalam `_shared/admin.ts`.
Diuji pada Postgres 16 tempatan (skema tiruan; ujian 208 lulus). TIDAK diuji pada produksi/peranti — bridge PC terputus semasa dibina.

- Setiap generasi wajib mengadakan IG sekali setiap 2 tahun; Rais/Raisah Generasi menghantar laporan selepas setiap IG (ganti Google Form).
  Medan borang = medan Google Form lama (Nama Penuh, Generasi, Bilangan ahli generasi, Bilangan hadir, Lokasi, Tarikh, Tempoh, Ringkasan) + gambar acara.
  Beza daripada Google Form: Tarikh WAJIB (di Form pilihan, tetapi tanpanya laporan tak boleh disusun); hadir tidak boleh melebihi bilangan ahli;
  satu laporan setiap (generasi, tarikh); Bilangan ahli diprafill daripada kiraan ahli aktif generasi itu (boleh ditukar).
- **Siapa**: hantar/sunting/muat naik gambar = Rais atau Raisah generasi itu (`rais_lantikan`, jenis 'generasi', diurus JABATAN SETIAUSAHA) untuk generasi
  MEREKA SAHAJA. Lihat semua ("Rumusan IG") = admin LAJNAH PEMBANGUNAN GENERASI can_view / Super Admin; sunting laporan orang lain + padam gambar = can_edit.
  Nama dalam `rais_lantikan` buat masa ini DUMMY (migration 133) — hanya orang dalam jadual itu nampak jubin dan boleh hantar; kemas kini lantikan dahulu.
- Table `ijtima_generasi` + `ijtima_generasi_photos` TERKUNCI (RLS tanpa polisi/GRANT); semua akses RPC `ijtima_my_context/list/photos/save/can_manage`.
- **Gambar** = Google Drive Shared Drive sama seperti Album (`_shared/google-drive.ts`, subfolder "IG <generasi> - <tarikh>"), maks 30/laporan, JPEG dimampat di klien
  (lebar 1600). Paparan guna `getPhotoAccessToken` + `driveImageSource` (`lib/event-photos.ts`). Gambar dimuat naik SELEPAS laporan disimpan; jika sesetengah gagal laporan kekal.
  Pemilik token Drive tetap boleh dikongsi mana-mana ahli (token `drive.file` Album), tetapi `drive_file_id` hanya diberi RPC yang disemak kebenaran.
- UI: jubin "Ijtima' Generasi" dalam Direktori (HANYA jika `ijtima_my_context()` ada baris); Hub Admin -> LPG -> "Rumusan IG" (cari, tapis generasi, susun Tarikh/Generasi/Hadir %/Gambar,
  ringkasan: generasi pernah melapor, IG lebih 2 tahun lalu, belum ada laporan). Belum: eksport Excel, notifikasi kepada admin LPG bila laporan dihantar, padam laporan (SQL sahaja).
- **DEPLOY** (urutan): `supabase db push --linked` (atau runsql migration 208) -> `supabase functions deploy upload-ijtima-photo` + `delete-ijtima-photo` -> merge ke master (web Vercel).

- 2026-12-13 (migration 209, live): Super Admin dianggap Rais semua generasi untuk IG (ijtima_is_rais + ijtima_my_context pulangkan semua generasi, peranan 'Super Admin') � untuk ujian/sokongan; laporan dicipta Super Admin tetap tersimpan dengan nama pelapor yang ditaip.

## IG: kehadiran senarai ahli (2026-12-13, migration 210)
Rujukan: `20261213000210_ijtima_senarai_hadir.sql`, `app/(app)/ijtima-borang.tsx`. Nama pelapor, generasi dan bilangan ahli TIDAK lagi diisi/diubah dalam borang — dipaparkan sebagai info (pelapor = nama ahli log masuk, ditetapkan pelayan).
Kehadiran = senarai ahli generasi (`ijtima_members`) + checkbox; disimpan dalam `ijtima_generasi_hadir` (table terkunci). `bil_hadir` = bilangan ditanda; `bil_ahli` = ahli aktif generasi semasa simpan (dikira semula setiap simpan). `ijtima_save` kini (id, generasi, lokasi, tarikh, tempoh, ringkasan, hadir uuid[]); sekurang-kurangnya seorang hadir dan semua mesti ahli generasi itu. Butiran laporan memaparkan nama yang hadir (`ijtima_hadir`).
- 2026-12-13 (migration 211): IG guna `tarikh` (mula) + `tarikh_akhir` (lalai mula + 1 hari, boleh diubah; maks 15 hari); medan `tempoh` DIBUANG daripada borang (lajur kekal nullable, tidak digunakan). `ijtima_list()` memulangkan `tarikh_akhir` (bukan `tempoh`); `ijtima_save(id, generasi, lokasi, tarikh, tarikh_akhir, ringkasan, hadir[])`. Unik laporan kekal (generasi, tarikh mula).
- 2026-12-13 (tiada migration): "Rumusan IG" dinamakan semula **"Laporan IG"** (Hub Admin -> LPG; fail `admin/rumusan-ig.tsx` kekal). Dirombak kompak: satu baris setiap generasi aktif — "Sudah melaksanakan" (generasi, hadir x/y + %, tarikh mula–akhir, tempat, butang **Info** (maklumat penuh + nama hadir) dan **Galeri** (gambar sahaja), tanda "lebih 2 tahun", bilangan IG jika >1; laporan TERKINI sahaja dipapar) dan "Belum melaksanakan" (chip). Tiada carian/tapis/susun. Butang bawah **Jana Laporan Penuh (Excel)** (`lib/ijtima-laporan.ts`): helaian Ringkasan (semua generasi, status), Senarai IG (semua laporan + ringkasan program), Kehadiran (nama hadir setiap laporan). `IjtimaDetailModal` prop `bahagian` ('semua'|'info'|'galeri').

- 2026-12-13 (tiada migration): **Laporan IG dikompakkan lagi** (`admin/rumusan-ig.tsx`) supaya muat satu skrin untuk tangkap layar kepada PIC generasi. Atas: chip generasi "Sudah melaksanakan (n)" dan "Belum melaksanakan (n)" (senarai Belum di bawah DIBUANG). Bawah: satu jadual, SATU BARIS setiap generasi sudah laksana — Gen. | Tarikh padat (`11-12/2/2026`, `30/1-1/2/2026`) | Hadir (`18/25`, peratus hanya desktop) | butang Info + Galeri. Tempat, tag "N IG" dibuang daripada baris (tempat kekal dalam Info); tarikh berwarna amaran jika IG terakhir lebih 2 tahun. Data dummy ujian ditanda `[DUMMY]` (padam: `delete from ijtima_generasi where ringkasan like '[DUMMY]%'`).

- 2026-12-13 (tiada migration): **IG ikut SESI dua tahun** (2026/2027, 2028/2029 ... bermula tahun genap; `sesiIG()`/`dalamSesi()` dalam `lib/ijtima-laporan.ts`). Laporan IG: "Sudah melaksanakan" = ada laporan dengan tarikh mula dalam sesi semasa, "Belum" = tiada dalam sesi itu (generasi yang IG-nya sesi lepas jadi Belum bila sesi baharu bermula). Tanda "lebih 2 tahun" DIBUANG. Tajuk skrin "Sesi 2026/2027". Excel Ringkasan ikut sesi (+lajur Sesi); Senarai IG dan Kehadiran kekal semua laporan.

- 2026-12-13 (tiada migration): **Padam gambar IG lebih mudah ditemui** — dulu hanya ikon tong sampah kecil dalam paparan gambar penuh. Kini: (1) ikon tong sampah pada setiap thumbnail dalam Info/Galeri (`ijtima-detail-modal`, bila `boleh_sunting` = Rais/Raisah generasi itu atau admin LPG can_edit), (2) borang Sunting Laporan memapar gambar sedia ada dengan ikon padam (`ijtima-borang`). Kedua-duanya guna Edge Function `delete-ijtima-photo` (padam fail Drive dahulu, kemudian rekod) dan dialog pengesahan.

- 2026-12-13 (tiada migration): **Database Keseluruhan dikompakkan** (`admin/perkaderan-database.tsx`): senarai = jadual SATU BARIS setiap naqib (kedudukan, nama (gen), kumpulan, Usrah, Mad'u, F, B, WhatsApp) dalam `ScrollView` mendatar (skrol ke kanan di telefon); tapisan Sekolah/Tingkatan/Kumpulan = tiga `PickerField compact` SATU baris (menyempit berantai) di bawah carian padat. Pintu masuk: "Database" kini tab dalam baris `TabBar` Statistik Perkaderan (Ringkasan, Analisa Usrah, Prestasi, Database, Laluan 3K); ia membuka skrin berasingan, bukan panel dalam tab. Butang hijau besar dibuang.
- 2026-12-13 (tiada migration): Database Keseluruhan — placeholder dropdown kini "Sekolah"/"Tingkatan"/"Kumpulan"; desktop: carian 240px + dropdown dalam satu baris rapat, jadual penuh lebar dengan lajur fleksibel (tiada skrol mendatar), nama/kumpulan tidak dipotong, baris lebih lega. Telefon kekal lajur tetap + skrol kanan.

# Rumusan Naqib/Naqibah + Rumusan Mad'u (2026-12-13, migration 212, sudah live di produksi)

Rujukan: `supabase/migrations/20261213000212_rumusan_madu.sql`, `components/perkaderan-rumusan-naqib.tsx`, `components/perkaderan-rumusan-madu.tsx`,
`lib/perkaderan-rumusan-madu.ts`, `components/ui/tab-bar.tsx` (label `\n` = dua baris), `app/(app)/admin/statistik-perkaderan.tsx`.
- Skrin berasingan `admin/perkaderan-database` DIBUANG. Ia kini tab **Rumusan Naqib/Naqibah** dalam Statistik Perkaderan (jadual naqib sama seperti dulu, dipaparkan dalam halaman yang sama,
  tab lain kekal kelihatan). Tab baharu **Rumusan Mad'u**. Label tab dua perkataan = dua baris (semua tab setinggi 48px). Kedua-dua tab keadaan semasa: bar tahun dan ringkasan atas disorokkan.
- Rumusan Mad'u: `perkaderan_rumusan_madu()` (MT/Super Admin sahaja) membungkus `perkaderan_metrik_madu(null)` + semua naqib kumpulan (utama, kedua, tambahan). Lajur: nama, sekolah, tingkatan, kumpulan, naqib,
  Usrah (hadir/jumlah), Tamrin (TAQ+Tampenor+QTC / 3), Mata = usrah dihadiri + TAQ + Tampenor + QTC (formula Ranking 3K). Kedudukan dikira atas SEMUA mad'u di klien (seri berkongsi), tapisan tidak mengubahnya.
  Tapisan: nama, sekolah, tingkatan, kumpulan (pilihan memaparkan nama naqib; menyempit mengikut sekolah + tingkatan).
- Akibat: admin Jabatan Usrah (bukan MT) tidak lagi ada pintu masuk ke jadual naqib, kerana Statistik Perkaderan MT sahaja (RPC `perkaderan_db_naqib` masih membenarkan mereka).

## Kemasan UI Rumusan + IG (2026-12-13, tiada migration)
- `lib/nama-format.ts` `namaTajuk()` (huruf besar awal; bin/binti/bt dsb kecil) — paparan sahaja, dipakai Rumusan Mad'u, borang IG dan butiran IG (senarai hadir 2 lajur bernombor).
- `TextField` prop `hideLabel` (carian sebaris dengan dropdown, sejajar). Sifar dalam pil Mad'u/F/B dilemahkan. Tab Statistik Perkaderan: Rumusan Naqib/Mad'u paling kiri; tajuk skrin "Statistik" (eyebrow Perkaderan) kerana tajuk panjang terpotong di mobile; `ScreenHeader` tajuk maks 2 baris.
- PELAJARAN: fail baharu yang diimport MESTI di-`git add` — `nama-format.ts` tertinggal dan deploy Vercel gagal (cek `git status` untuk `??` sebelum push).

# Versi 1.3.36 (versionCode 44) untuk Google Play (2026-12-19)
- `app.json` dinaikkan ke 1.3.36 / versionCode 44 (Play: MySAFF-i `com.iraudhah.iman.mysaff`, production terakhir 1.3.35 / 43). Entri CHANGELOG 1.3.36 + FEATURE_GROUPS (perkaderan, IG) dikemas kini.
- AAB dibina di PC pemilik (Gradle, keystore muat naik sama); selepas `expo prebuild`, pastikan `android/app/build.gradle` versionCode 44 / versionName 1.3.36. Nota keluaran Play mesti generik (tiada perkataan PIPIS/usrah/yuran/MBM/perkaderan/tamrin).

## Muat naik ke Google Play melalui API (2026-12-19)
- 1.3.36 (44) dimuat naik ke trek **production** melalui Google Play Developer API (bukan UI; UI Play Console tidak boleh menerima fail 42 MB daripada pelayar automasi).
- Akaun servis `play-publisher@mysaff-play.iam.gserviceaccount.com` (projek Google Cloud `mysaff-play`, MILIK akaun persatuan admin.iman@iraudhah.com sejak 2026-12-19; akaun peribadi hafiz.idb@gmail.com sudah dibuang), dijemput ke Play Console organisasi dengan kebenaran app MySAFF-i SAHAJA: Release to production + Release apps to testing tracks.
- Kunci JSON + skrip di `C:\Users\Hafiz\keystore\play-api\` (DI LUAR repo; JANGAN commit kunci). Keluaran seterusnya:
  `node publish.js check` (uji akses, tiada perubahan), kemudian `node publish.js publish <laluan.aab> <versionCode> <nota.txt>` (nota bahasa `ms`, status `completed` = 100% selepas lulus semakan).
- Managed publishing OFF: selepas commit, Play menjalankan semakan pantas (~15 min) kemudian terus menghantar untuk semakan Google; lulus = diterbitkan automatik.
