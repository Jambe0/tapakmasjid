-- Optional sample seed (4 accounts, 4 events, 5 treasury entries)
-- Run after 001_tapakmasjid_schema.sql. Default password for demo accounts: Amanah2026!

insert into public.amanah_accounts (pseudonym, role, password_hash, consent_version, retention_days)
values
  (
    'takmir_amanah',
    'takmir',
    'scrypt$8a6916c1f8eb6bf239b6c24dae334a48$f8c2ed33ff9d83fa097451d0a5baafddb79ab1a560e069e6188e5012a738836ca3bcdae5a4f775caceb08880daf3c12b2c0cbe8daf9a135de989cc98d9a09e24',
    'amanah-v1.0',
    365
  ),
  (
    'bendahara_amanah',
    'bendahara',
    'scrypt$906183af668bdd7d869546a394b24913$6f1f558526d4524debac0385f1bc5a77cb2632259a603b2017dfccb79510852d32a5f74274af6218f01798ab527aad47516ca05c47405c1f1ce338b3d2ff65f4',
    'amanah-v1.0',
    365
  ),
  (
    'auditor_amanah',
    'auditor_syariah',
    'scrypt$2e3f116e3ae89ed86f12aea2f43ff6eb$3f90841a7cc3372e39799b4fa3e8a896d5973ac05c515b54016ce99a4e046e94434ff57f306578e3eed536bf1580be26e54843512656cb3c6dfb9ab64cba77ff',
    'amanah-v1.0',
    365
  ),
  (
    'jamaah_demo',
    'jamaah',
    'scrypt$4f9c5657e676dd34d370fb91bf43866f$14d8a2a7054c69c7b4882fd6b1c309a8b11ddf957379d4c3c91d0b2c2cd143a47fc8ff809db3e249f2cbaadae4d8720c37f046c2a5c6b6400e5994f37052cc12',
    'amanah-v1.0',
    365
  )
on conflict (pseudonym) do nothing;

-- 2. Agenda Masjid Contoh
insert into public.mosque_events (title, category, speaker, event_date, event_time, location, notes, created_by_pseudonym)
values
  (
    'Tadabbur Surah Luqman: Etika Komunikasi Keluarga',
    'kajian',
    'Ust. Deden Miftahudin, M.Pd.I.',
    current_date + interval '2 days',
    '18:20 WIB',
    'Ruang Shalat Utama Masjid Darussalam',
    'Terbuka untuk warga sekitar tanpa absensi data pribadi. Ringkasan cetak tersedia di rak serambi.',
    'takmir_amanah'
  ),
  (
    'Khutbah Jumat: Tanggung Jawab Menjaga Titipan di Era Gawai',
    'jumat',
    'K.H. Cecep Burhanudin',
    current_date + interval '4 days',
    '11:50 WIB',
    'Mimbar Utama Lantai 1',
    'Jadwal imam dan khatib tetap bidang ibadah DKM Darussalam.',
    'takmir_amanah'
  ),
  (
    'Kelas Tahsin & Baca Kitab Dasar Remaja Masjid',
    'remaja',
    'Kang Hilman Pratama',
    current_date + interval '5 days',
    '16:00 WIB',
    'Ruang Belajar Lantai 2',
    'Membawa mushaf masing-masing. Cukup menyebutkan nama panggilan saat hadir.',
    'takmir_amanah'
  ),
  (
    'Bakti Bersih Karpet & Perbaikan Keran Wudhu Serambi Utara',
    'sosial',
    'Bidang Sarana & Prasarana DKM',
    current_date + interval '7 days',
    '07:30 WIB',
    'Area Wudhu & Serambi Utara',
    'Kerja bakti rutin pengurus dan warga tanpa dokumentasi wajah peserta.',
    'takmir_amanah'
  )
on conflict do nothing;

-- 3. Mutasi Kas Masjid Contoh (Anonim)
insert into public.treasury_entries (entry_type, category, amount_idr, description, donor_label, entry_date, recorded_by_pseudonym)
values
  (
    'pemasukan',
    'infaq_jumat',
    3640000,
    'Hitung ulang tromol infaq Jumat pekan pertama',
    'Hamba Allah (Anonim)',
    current_date - interval '4 days',
    'bendahara_amanah'
  ),
  (
    'pemasukan',
    'wakaf_fasilitas',
    2250000,
    'Titipan wakaf perbaikan kipas angin & pengeras suara',
    'Jamaah Pengajian Subuh (Anonim)',
    current_date - interval '2 days',
    'bendahara_amanah'
  ),
  (
    'pengeluaran',
    'operasional_listrik_air',
    865000,
    'Token listrik bulanan dan perawatan pompa air wudhu',
    'Kas Masjid',
    current_date - interval '2 days',
    'bendahara_amanah'
  ),
  (
    'pengeluaran',
    'pendidikan_tpa',
    950000,
    'Pengadaan buku Iqra, spidol papan tulis, dan konsumsi santri TPA',
    'Kas Masjid',
    current_date - interval '1 days',
    'bendahara_amanah'
  ),
  (
    'pengeluaran',
    'santunan_yatim',
    1650000,
    'Bantuan perlengkapan sekolah 6 anak yatim RW 04 (tanpa publikasi nama)',
    'Kas Masjid',
    current_date,
    'bendahara_amanah'
  )
on conflict do nothing;
