# TapakMasjid

**Aplikasi Sistem Informasi Masjid Privacy-First Berbasis Prinsip Digital Amanah**

- **Mata Kuliah**: ICT dan Islam (Tugas Besar Rekayasa Perangkat Lunak dan Etika Islam)
- **Topik Proyek**: Topik D (Perancangan Aplikasi Privacy-First Berbasis Prinsip Digital Amanah, domain Sistem Informasi Masjid)
- **Penulis (Dikerjakan Mandiri)**: Muhammad Jalallullail (NIM `1237050025`)
- **Institusi**: Program Studi Teknik Informatika, UIN Sunan Gunung Djati Bandung
- **Target Deployment**: Vercel (Next.js App Router) + Supabase (PostgreSQL & Row Level Security)

---

## 1. Latar Belakang & Landasan Syariah

Platform digital layanan keumatan sering mengumpulkan data pribadi berlebih (NIK, alamat rumah, nomor telepon, koordinat GPS, hingga pelacak pihak ketiga) yang bertentangan dengan larangan memata-matai (*tajassus*) dan kewajiban menjaga amanah data. **TapakMasjid** dirancang dengan pendekatan *Privacy by Design* yang menerjemahkan prinsip etika Islam langsung ke arsitektur kode, skema basis data, dan kriptografi:

| Prinsip Digital Amanah | Landasan Nash & Kaidah Fikih | Maqashid Syariah | Implementasi Teknis di TapakMasjid |
| --- | --- | --- | --- |
| Amanah Pengelolaan Data | QS. An-Nisa [4]: 58 | Hifz al-Nafs & Hifz al-Irdh | RBAC *least privilege*, retensi terbatas, serta dasbor kedaulatan data (Hak Akses, Ekspor JSON ber-SHA-256, dan Hak Hapus Permanen). |
| Larangan *Tajassus* | QS. Al-Hujurat [49]: 12 | Hifz al-Irdh | Guard Anti-Tajassus menolak HTTP 422 pada bidang pelacakan (NIK, GPS, IMEI, MAC, *device fingerprint*, *fbclid*) dan header `Permissions-Policy: geolocation=()`. |
| Infaq Anonim | QS. Al-Baqarah [2]: 271; HR. Bukhari no. 660 & Muslim no. 1031 | Hifz al-Mal & Hifz al-Irdh | Buku kas masjid menampilkan pemasukan dan pengeluaran agregat anonim (*Hamba Allah*) dan menolak pola 16 digit NIK pada label donatur. |
| Kerahasiaan Pribadi | HR. Muslim no. 2564; Kaidah *La dharara wa la dhirara* (HR. Ibn Majah no. 2340) | Hifz al-Nafs & Hifz al-Irdh | Brankas E2EE sisi klien (`PBKDF2-SHA256` 210.000 iterasi + `AES-256-GCM`); server dan DBA hanya menyimpan *ciphertext* buram. |
| Akuntabilitas Audit | QS. At-Taubah [9]: 119; Prinsip *Al-Shidq* | Hifz al-Din & Hifz al-Mal | Log audit *append-only* berantai hash SHA-256/HMAC + *trigger* PostgreSQL anti-mutasi (`UPDATE`/`DELETE` diblokir). |

---

## 2. Arsitektur Sistem & Dependensi

```text
+-------------------------------------------------------------------+
|  Browser Pengguna (Next.js React 19 UI + Web Crypto API E2EE)     |
|  - Enkripsi & Dekripsi Lokal: PBKDF2-SHA256 (210k) + AES-256-GCM  |
|  - Jadwal Shalat Lokal (Kriteria Kemenag RI, tanpa izin GPS)      |
+---------------------------------+---------------------------------+
                                  | HTTPS + HttpOnly HMAC Cookie
                                  v
+-------------------------------------------------------------------+
|  Vercel Serverless Route Handlers (Next.js 15 App Router / TS)    |
|  - Anti-Tajassus Guard (src/lib/sharia/policyEngine.ts)           |
|  - RBAC Policy Engine (jamaah / takmir / bendahara / auditor)     |
|  - Password KDF (scrypt) & Hash-Chain Audit Engine (HMAC-SHA256)  |
|  - Dual Storage Adapter (Supabase PostgreSQL / Sandbox Lokal)     |
+---------------------------------+---------------------------------+
                                  | @supabase/supabase-js
                                  v
+-------------------------------------------------------------------+
|  Supabase PostgreSQL + Row Level Security (RLS)                   |
|  - amanah_accounts (pseudonym only, bebas kolom NIK/GPS/HP)       |
|  - mosque_events & treasury_entries (publik / agregat anonim)     |
|  - e2ee_vault_records (ciphertext, IV, salt, SHA-256 saja)        |
|  - sharia_audit_logs (append-only + trigger anti-UPDATE/DELETE)   |
+-------------------------------------------------------------------+
```

### Dependensi Utama (`package.json`)
- **Runtime**: `next` (`^15.3.0`), `react` (`^19.1.0`), `react-dom` (`^19.1.0`), `@supabase/supabase-js` (`^2.49.4`), `zod` (`^3.24.2`).
- **Kriptografi**: Tanpa dependensi kriptografi pihak ketiga; menggunakan standar bawaan **Web Crypto API** (`crypto.subtle`) di klien dan **`node:crypto`** (`scryptSync`, `createHmac`, `timingSafeEqual`) di server.
- **Pengujian & Benchmark**: `vitest`, `tsx`, `typescript`.

---

## 3. Instalasi & Menjalankan Secara Lokal

### Prasyarat
- Node.js `>= 20.x` (diuji pada Node.js `v24.18.0`)
- npm `>= 10.x`

### Langkah Cepat (Mode Sandbox Lokal, Tanpa Konfigurasi Eksternal)
```bash
npm install
npm run dev
```
Buka `http://localhost:3000`. Jika variabel lingkungan Supabase belum diisi, aplikasi otomatis berjalan pada **Mode Sandbox Lokal** dengan 4 akun uji bawaan (kata sandi `Amanah2026!`):
- `jamaah_demo` (peran `jamaah`)
- `takmir_amanah` (peran `takmir`)
- `bendahara_amanah` (peran `bendahara`)
- `auditor_amanah` (peran `auditor_syariah`)

---

## 4. Konfigurasi Supabase & Deployment ke Vercel

### A. Setup Supabase PostgreSQL + RLS
1. Buat proyek baru di [Supabase](https://supabase.com/).
2. Buka **SQL Editor** dan jalankan berkas migrasi penuh [001_tapakmasjid_schema.sql](supabase/migrations/001_tapakmasjid_schema.sql). Berkas ini membuat 5 tabel privacy-first, mengaktifkan **Row Level Security (RLS)** pada seluruh tabel, dan memasang *trigger* `prevent_audit_log_mutation()` pada `sharia_audit_logs`.
3. Jalankan salah satu inisialisasi awal:
   - [init_takmir_only.sql](supabase/init_takmir_only.sql) jika ingin agenda dan kas mulai kosong (`Rp 0`) dengan 1 akun Takmir awal (`takmir_masjid`).
   - [seed.sql](supabase/seed.sql) jika ingin langsung terisi akun contoh, 4 agenda, dan 5 mutasi kas awal.
4. Salin `Project URL`, `anon key`, dan `service_role key` dari **Project Settings -> API**.
5. Salin `.env.example` menjadi `.env.local` dan lengkapi nilainya:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
   AMANAH_SESSION_SECRET=<32+ karakter acak>
   AMANAH_AUDIT_HMAC_KEY=<32+ karakter acak>
   ```
   Setelah variabel Supabase terisi, aplikasi otomatis menyimpan data ke Supabase PostgreSQL.

### B. Deploy ke Vercel
1. Unggah repositori ke GitHub/GitLab.
2. Impor repositori di dashboard [Vercel](https://vercel.com/) (berkas [vercel.json](vercel.json) sudah mengatur framework Next.js dan region Singapura `sin1`).
3. Masukkan seluruh variabel dari `.env.example` ke **Vercel Project Settings -> Environment Variables**.
4. Klik **Deploy**.

---

## 5. Dokumentasi API

Seluruh endpoint mutasi (`POST`/`PATCH`) melewati `parseAndGuardJson()` yang memblokir atribut *tajassus* dengan HTTP `422 Unprocessable Entity` (`code: "TAJASSUS_BLOCKED"`).

| Metode & Endpoint | Otorisasi | Fungsi |
| --- | --- | --- |
| `GET /api/health` | Publik | Status layanan, mode penyimpanan aktif, dan jaminan privasi. |
| `GET /api/public/overview?city=bandung` | Publik | Jadwal shalat lokal deterministik, agenda masjid, ringkasan kas anonim, dalil syariat, dan matriks RBAC. |
| `POST /api/auth/register` | Publik | Registrasi akun pseudonim khusus `jamaah` (menolak eskalasi peran dengan HTTP `403`) + kuki sesi `HttpOnly`. |
| `POST /api/auth/login` | Publik | Autentikasi pseudonim + kata sandi (`scrypt`). |
| `POST /api/auth/logout` | Terautentikasi | Menghapus kuki sesi dan mencatat log audit. |
| `GET /api/auth/me` | Opsional | Memeriksa sesi aktif. |
| `GET /api/events` | Publik | Daftar agenda kegiatan masjid. |
| `POST /api/events` | `takmir` | Menambah agenda masjid baru (menolak peran lain dengan HTTP `403`). |
| `DELETE /api/events/[id]` | `takmir` | Menghapus agenda masjid. |
| `GET /api/stewards/roles` | `takmir` | Daftar akun pseudonim untuk pengelolaan peran pengurus. |
| `PATCH /api/stewards/roles` | `takmir` | Mengangkat atau mengubah peran pengurus masjid (dengan proteksi anti-turun-peran diri sendiri). |
| `GET /api/treasury` | Publik | Rekap saldo dan daftar transaksi kas anonim. |
| `POST /api/treasury` | `bendahara` | Mencatat pemasukan/pengeluaran kas anonim (menolak NIK 16 digit). |
| `GET /api/vault` | Pemilik Akun | Mengambil daftar amplop *ciphertext* E2EE milik akun aktif. |
| `POST /api/vault` | Pemilik Akun | Menyimpan amplop *ciphertext* `AES-256-GCM` (menolak bidang *plaintext*). |
| `DELETE /api/vault/[id]` | Pemilik Akun | Menghapus satu amplop *ciphertext* milik akun aktif. |
| `GET /api/sovereignty/access` | Pemilik Akun | Laporan Hak Akses: atribut tersimpan, atribut yang ditolak, metadata brankas, dan riwayat audit pribadi. |
| `PATCH /api/sovereignty/retention` | Pemilik Akun | Memperbarui durasi retensi data (30 hingga 1825 hari). |
| `GET /api/sovereignty/export` | Pemilik Akun | Mengunduh paket ekspor JSON portabel ber-checksum `SHA-256`. |
| `POST /api/sovereignty/erase` | Pemilik Akun | Hak Hapus Permanen & *Cryptographic Shredding* akun + seluruh brankas E2EE. |
| `GET /api/audit` | Publik / Peran | Riwayat audit sesuai cakupan peran (penuh untuk `auditor_syariah`). |
| `GET /api/audit/verify` | Publik / Peran | Verifikasi kriptografis seluruh rantai hash `sharia_audit_logs`. |
| `POST /api/privacy/tajassus-probe` | Publik / Peran | Endpoint uji langsung penolakan payload *tajassus* (HTTP `422`). |

---

## 6. Pengujian Otomatis & Benchmark Empiris

```bash
npm run typecheck           # Pemeriksaan tipe TypeScript strict
npm test                    # 13 unit & integration tests (Vitest)
npm run benchmark           # Benchmark empiris kriptografi & policy engine -> docs/benchmark-results.json
npm run build               # Production build Next.js untuk Vercel
```

Pengujian integrasi *end-to-end* terhadap server berjalan (`npm run start`):
```bash
npx tsx scripts/verify-live-e2e.ts
```

---

## 7. Daftar Dokumen Akademik Pendukung

- [docs/Proposal_Proyek_Milestone1.md](docs/Proposal_Proyek_Milestone1.md): Dokumen Proposal Proyek (Milestone 1).
- [docs/Laporan_Ilmiah_IEEE_TapakMasjid.pdf](docs/Laporan_Ilmiah_IEEE_TapakMasjid.pdf) & [docs/Laporan_Ilmiah_IEEE_TapakMasjid.tex](docs/Laporan_Ilmiah_IEEE_TapakMasjid.tex): Laporan Ilmiah format IEEE (2 kolom, 8-12 halaman).
- [docs/Naskah_Video_Demo_TapakMasjid.md](docs/Naskah_Video_Demo_TapakMasjid.md): Naskah video demo 7-10 menit (1080p) & persiapan Q&A sidang.
- [docs/Pernyataan_Transparansi_AI.md](docs/Pernyataan_Transparansi_AI.md): Lembar pernyataan kontribusi mandiri dan transparansi penggunaan AI generatif (Pasal 7.2).
- [docs/benchmark-results.json](docs/benchmark-results.json): Data mentah hasil pengukuran benchmark empiris.
