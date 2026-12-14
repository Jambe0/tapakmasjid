# TapakMasjid

Aplikasi web sistem informasi masjid berbasis *privacy-first* untuk Vercel (Next.js App Router) dan Supabase (PostgreSQL dengan Row Level Security). Dibuat sebagai proyek mandiri Tugas Besar mata kuliah ICT dan Islam oleh Muhammad Jalallullail (NIM `1237050025`, Teknik Informatika UIN Sunan Gunung Djati Bandung).

## Fitur Utama

- **Jadwal shalat tanpa GPS**: Waktu shalat harian untuk 6 kota preset dihitung lokal di kode memakai kriteria Kementerian Agama RI, tanpa izin lokasi dan tanpa panggilan API luar.
- **Agenda masjid & kas anonim**: Pengurus Takmir mengelola jadwal kegiatan, sedangkan Bendahara mencatat pemasukan dan pengeluaran kas publik dengan label bawaan *Hamba Allah* (pola 16 digit NIK pada label donatur ditolak otomatis).
- **Catatan pribadi terenkripsi E2EE**: Catatan ibadah atau konsultasi dienkripsi langsung di browser memakai `PBKDF2-SHA256` (210.000 iterasi) dan `AES-256-GCM` sebelum dikirim ke server, sehingga database hanya menyimpan ciphertext.
- **Kontrol peran RBAC & pendaftaran terkunci**: Pendaftaran akun publik hanya menerima peran `jamaah` (permintaan peran pengurus ditolak dengan HTTP `403`). Pengangkatan atau perubahan peran pengurus (`takmir`, `bendahara`, `auditor_syariah`) dilakukan langsung oleh Takmir dari tab **Pengurus**.
- **Kendali data & proteksi pelacakan**: Pemilik akun bisa memeriksa data yang disimpan, mengatur lama simpan (30 sampai 1825 hari), mengunduh salinan JSON ber-checksum `SHA-256`, dan menghapus akun secara permanen. Endpoint mutasi memblokir 44 kunci pelacakan (seperti NIK, GPS, IMEI, MAC, sidik jari perangkat) dengan HTTP `422`, dan seluruh aktivitas keamanan dicatat pada log audit *append-only* berantai HMAC-SHA256 yang dilindungi trigger anti-`UPDATE`/`DELETE` di PostgreSQL.

## Stack & Struktur Folder

- **Frontend & API**: Next.js 15 (App Router), React 19, TypeScript (`strict`), Zod
- **Database**: Supabase PostgreSQL + Row Level Security (`@supabase/supabase-js`), dengan fallback penyimpanan JSON lokal saat pengembangan tanpa kredensial Supabase
- **Kriptografi**: Web Crypto API (`crypto.subtle`) di browser dan `node:crypto` (`scrypt`, HMAC-SHA256, `timingSafeEqual`) di server
- **Pengujian**: Vitest, `tsx`

```text
src/
  app/api/          # 19 route handler REST Next.js
  components/       # Antarmuka 5 tab (Beranda, Catatan Pribadi, Data Saya, Pengurus, Keamanan)
  lib/
    crypto/         # Enkripsi E2EE browser, hashing scrypt, HMAC sesi & rantai audit
    db/             # Adapter Supabase PostgreSQL dan fallback JSON lokal
    mosque/         # Kalkulator waktu shalat lokal Kemenag RI & helper format
    sharia/         # Guard Anti-Tajassus (44 kunci + NIK) & matriks RBAC 4 peran
supabase/
  migrations/       # Skema 5 tabel, kebijakan RLS, dan trigger immutabilitas audit
  init_takmir_only.sql
  seed.sql
tests/              # 13 pengujian unit & integrasi (Vitest)
scripts/            # Skrip verifikasi HTTP E2E dan benchmark lokal
```

## Menjalankan di Lokal

Prasyarat: Node.js 20+ dan npm 10+.

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`. Jika variabel Supabase belum diisi, aplikasi otomatis memakai penyimpanan JSON lokal dengan 4 akun contoh (kata sandi `Amanah2026!`):

- `jamaah_demo` (`jamaah`)
- `takmir_amanah` (`takmir`)
- `bendahara_amanah` (`bendahara`)
- `auditor_amanah` (`auditor_syariah`)

Tombol **Mode Penguji** di footer membuka panel bantu pengujian seperti perpindahan akun uji dan tampilan cuplikan ciphertext mentah.

## Setup Supabase & Deploy ke Vercel

### 1. Siapkan database Supabase

1. Buat proyek baru di [Supabase](https://supabase.com/).
2. Buka **SQL Editor**, lalu jalankan isi berkas [supabase/migrations/001_tapakmasjid_schema.sql](supabase/migrations/001_tapakmasjid_schema.sql) untuk membuat 5 tabel, mengaktifkan RLS, dan memasang trigger anti-mutasi pada log audit.
3. Pilih salah satu skrip awal:
   - Jalankan [supabase/init_takmir_only.sql](supabase/init_takmir_only.sql) jika ingin masjid mulai dengan agenda dan kas kosong (`Rp 0`) serta satu akun Takmir awal (`takmir_masjid` / `Amanah2026!`).
   - Jalankan [supabase/seed.sql](supabase/seed.sql) jika ingin mengisi 4 akun contoh, 4 agenda, dan 5 transaksi kas awal.

### 2. Ambil kunci API dan buat secret lokal

1. Di Dashboard Supabase, buka **Project Settings -> Data API** lalu salin **Project URL** untuk `NEXT_PUBLIC_SUPABASE_URL`.
2. Buka **Project Settings -> API Keys**, lalu salin:
   - **Publishable key** (atau `anon` di tab Legacy) untuk `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
   - **Secret key** (atau `service_role` di tab Legacy) untuk `SUPABASE_SERVICE_ROLE_KEY`.
3. Buat dua kunci rahasia acak untuk sesi dan rantai audit:
   ```bash
   node -e "console.log('AMANAH_SESSION_SECRET=' + require('crypto').randomBytes(32).toString('hex')); console.log('AMANAH_AUDIT_HMAC_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
   ```
4. Salin [.env.example](.env.example) menjadi `.env.local` dan lengkapi nilainya:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable-atau-anon-key>
   SUPABASE_SERVICE_ROLE_KEY=<secret-atau-service-role-key>
   AMANAH_SESSION_SECRET=<hasil-random-hex-1>
   AMANAH_AUDIT_HMAC_KEY=<hasil-random-hex-2>
   NEXT_PUBLIC_MOSQUE_NAME=Masjid Darussalam Bandung
   NEXT_PUBLIC_MOSQUE_CITY=Bandung
   ```

### 3. Deploy ke Vercel

1. Push repositori ke GitHub.
2. Impor repositori di [Vercel](https://vercel.com/) (berkas [vercel.json](vercel.json) sudah mengatur region fungsi ke Singapura `sin1`).
3. Tambahkan seluruh variabel environment di atas ke **Project Settings -> Environment Variables**, lalu klik **Deploy**.

## Ringkasan Endpoint API

Seluruh endpoint mutasi melewati `parseAndGuardJson()` yang mengembalikan HTTP `422` (`TAJASSUS_BLOCKED`) jika menemukan atribut pelacakan atau pola NIK 16 digit.

| Endpoint | Akses | Fungsi |
| --- | --- | --- |
| `GET /api/health`, `GET /api/public/overview` | Publik | Status layanan, jadwal shalat lokal, agenda, rekap kas, dalil, dan matriks RBAC |
| `POST /api/auth/register\|login\|logout`, `GET /api/auth/me` | Publik / Sesi | Registrasi khusus `jamaah`, login `scrypt`, kuki sesi `HttpOnly` HMAC |
| `GET/POST /api/events`, `DELETE /api/events/[id]` | Publik / `takmir` | Lihat, tambah, dan hapus agenda masjid |
| `GET/PATCH /api/stewards/roles` | `takmir` | Lihat akun terdaftar dan ubah peran pengurus (mencegah penurunan peran sendiri) |
| `GET/POST /api/treasury` | Publik / `bendahara` | Lihat saldo dan catat mutasi kas anonim |
| `GET/POST /api/vault`, `DELETE /api/vault/[id]` | Pemilik akun | Simpan, baca, dan hapus amplop ciphertext E2EE (menolak teks biasa) |
| `GET/PATCH/POST /api/sovereignty/*` | Pemilik akun | Lihat data tersimpan, ubah retensi, ekspor JSON SHA-256, dan hapus permanen |
| `GET /api/audit`, `GET /api/audit/verify`, `POST /api/privacy/tajassus-probe` | Publik / Peran | Riwayat audit sesuai peran, cek keutuhan rantai hash, dan uji penolakan HTTP `422` |

## Pengujian

```bash
npm run typecheck           # Cek tipe TypeScript (tsc --noEmit)
npm test                    # 13 uji unit & integrasi (Vitest)
npm run build               # Build produksi Next.js
```

Untuk menguji alur HTTP *end-to-end* secara langsung terhadap server yang sedang berjalan (`npm run start`):

```bash
npx tsx scripts/verify-live-e2e.ts
```

Untuk mengukur ulang waktu eksekusi kriptografi dan guard kebijakan secara lokal:

```bash
npm run benchmark
```
