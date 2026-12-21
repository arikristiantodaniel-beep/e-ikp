# E-IKP

Portal pelaporan Insiden Keselamatan Pasien dengan Next.js, Supabase Auth, Postgres, dan private Storage. Pengguna akun unit dapat membuat laporan, memverifikasi laporan dengan tanda tangan Karu, serta mengajukan koreksi yang ditinjau PMKP. Akun PMKP mengelola laporan lintas unit dan tindak lanjutnya.

Lembar investigasi memiliki tampilan cetak mengikuti formulir Word yang diberikan (kertas F4/Folio 215 × 330 mm); dari dialog cetak browser, hasilnya juga dapat disimpan sebagai PDF.

Asisten AI Groq memberikan saran investigasi yang harus ditinjau manusia. AI hanya menerima konteks anonim yang dimasukkan pengguna dan band risiko; rincian laporan/pasien tidak dikirim.

## Menjalankan lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`.

## Menyiapkan Supabase

1. Pastikan project Supabase sudah dibuat dan `.env.local` memiliki `NEXT_PUBLIC_SUPABASE_URL` serta `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Jangan commit file tersebut.
2. Di **SQL Editor**, jalankan `supabase/migrations/202611170001_initial_schema.sql` jika skema awal belum diterapkan.
3. Periksa di **Table Editor** bahwa `incident_reports` dan `ikp_investigations` sudah ada.
4. Jalankan `supabase/migrations/202611170002_reporter_auth_policies.sql` di SQL Editor. Migration ini membuat profil akun, policy akses Pelapor, dan private Storage bucket `ikp-attachments`.
5. Jalankan `supabase/migrations/202611210001_reporter_report_corrections.sql` sebagai migration dasar. Kebijakan koreksi laporan diubah oleh migration alur permohonan PMKP yang dijalankan paling akhir.
6. Jalankan `supabase/migrations/202611210002_simple_investigation_access.sql` untuk menambahkan kolom lembar investigasi dan akses terbatas pada unit.
7. Jalankan `supabase/migrations/202611210003_unit_account_investigations.sql` agar akun Pelapor unit yang sudah ada dapat melihat laporan Biru/Hijau unitnya dan mengisi investigasi. RLS tetap aktif; investigasi dibatasi satu per laporan.
8. Jalankan `supabase/migrations/202611210004_report_signatures.sql` untuk menyimpan tanda tangan pelapor/penerima di bucket privat.
9. Jalankan `supabase/migrations/202611210005_historical_ikp_archive.sql` jika perlu menyimpan data lama dari Excel. Arsip ini terpisah dari laporan aktif; akses baris arsip tetap dibatasi RLS, dan baris tanpa unit hanya dapat dibaca PMKP. Importer mencocokkan nama unit persis dari kolom `Ruangan` terlebih dahulu, lalu memakai kecocokan persis `Departemen Penyebab` sebagai fallback. Beranda menampilkan agregat lintas unit dengan kategori di bawah 5 disamarkan. Ringkasan riwayat akun unit mengembalikan jumlah dan maksimal lima kolom `Insiden` untuk Ruangan yang cocok atau arsip yang owner unit-nya telah dipetakan, tanpa nama pasien, nomor rekam medis, atau kronologi lengkap.
10. Importer melewati baris yang identik persis. Jika ID laporan sama tetapi isi baris berbeda, impor dihentikan untuk pemeriksaan; laporan berbeda yang hanya mirip tidak dihapus. Untuk menjalankan arsip lokal, pastikan `SUPABASE_SERVICE_ROLE_KEY` sudah disimpan lokal di `.env.local`, lalu lakukan dry-run terlebih dahulu:

   ```powershell
   python scripts/import_ikp_history.py --file "C:\path\to\workbook.xlsx"
   ```

   Setelah migration arsip dijalankan dan ringkasan dry-run sesuai, gunakan `--apply` untuk upsert yang aman diulang:

   ```powershell
   python scripts/import_ikp_history.py --file "C:\path\to\workbook.xlsx" --apply
   ```

   Importer menyimpan nilai sumber apa adanya, termasuk tanggal historis yang belum dapat dinormalisasi. Tanda tangan berupa teks placeholder tetap menjadi data sumber, bukan gambar tanda tangan. Referensi lampiran dicatat tetapi file tidak diunduh otomatis.
11. Variabel berikut disimpan secara lokal di `.env.local` bila diperlukan:

   ```dotenv
   SUPABASE_SERVICE_ROLE_KEY=isi_secret_key_dari_supabase
   EIKP_TEST_SHARED_PASSWORD=password_uji_coba_minimal_12_karakter
   GROQ_API_KEY=isi_kunci_baru_yang_dibuat_setelah_kunci_lama_dicabut
   GROQ_MODEL=openai/gpt-oss-20b
   ```

   Ambil `service_role`/secret key dari pengaturan API Supabase. `SUPABASE_SERVICE_ROLE_KEY` hanya untuk importer/provisioning lokal; `GROQ_API_KEY` dipakai oleh endpoint server. Keduanya **tidak boleh** memakai awalan `NEXT_PUBLIC_`, masuk ke GitHub, atau chat.
12. Jalankan `npm run provision:test-users` hanya bila perlu membuat akun uji Pelapor untuk setiap unit. Username akun adalah nama unit; password sama untuk semua akun uji.
13. Setelah migration lain yang dipakai project diterapkan, jalankan `supabase/migrations/202612170001_reporter_edit_requests.sql`. Migration ini membuat permohonan koreksi, persetujuan PMKP, audit perubahan, dan aturan RLS verifikasi/koreksi.
14. Jalankan `supabase/migrations/202612190001_pmkp_report_transfers.sql` setelah migration permohonan koreksi. Migration ini menambahkan pemilik laporan saat ini, alih akun/unit oleh PMKP, audit transfer, akses akun tujuan, dan kewajiban verifikasi Karu tujuan.
15. Jalankan `supabase/migrations/202612190002_incident_report_department_options.sql` agar opsi departemen tambahan dapat disimpan permanen dan digunakan bersama. Pilihan awal mencakup Farmasi; departemen yang ditambahkan dari formulir disimpan di Supabase. RLS membatasi pembacaan/penambahan untuk akun yang sudah memiliki profil.
16. Jika policy permohonan perubahan mengalami rekursi RLS, jalankan `supabase/migrations/202612190003_fix_incident_edit_request_rls_recursion.sql`. Index unik tetap mencegah lebih dari satu permohonan terbuka per laporan.
17. Jika koreksi yang disetujui PMKP gagal disimpan karena policy RLS, jalankan `supabase/migrations/202612190004_fix_incident_report_correction_rls.sql`. Policy menerima status permohonan `approved` maupun `completed` saat validasi; trigger tetap mensyaratkan persetujuan PMKP.
18. Jalankan `supabase/migrations/202612210001_incident_report_frequency_similarity.sql` untuk memperluas pencarian riwayat probabilitas. Pencocokan memakai frasa dan kemiripan teks pada ringkasan/kronologi laporan aktif serta kolom Insiden/Kronologi dari arsip Excel, dan tetap hanya mengembalikan hitungan per unit akun dan seluruh rumah sakit. Fitur ini tidak mengirim isi laporan ke Groq; kemiripan teks bukan pemahaman semantik dan saran probabilitas tetap perlu dinilai petugas.
19. Jalankan `supabase/migrations/202612210002_unit_historical_home_summary.sql` setelah migration arsip historis. Beranda akun unit menampilkan jumlah laporan yang kolom Ruangan-nya cocok dengan akun tersebut atau arsip yang owner unit-nya telah dipetakan, dan maksimal lima deskripsi Insiden terbaru dari Excel; nama pasien, nomor rekam medis, serta kronologi lengkap tidak ditampilkan.
20. Jalankan `supabase/migrations/202612210003_historical_archive_room_unit_mapping.sql` untuk memperbarui pemetaan owner unit pada arsip lama berdasarkan kecocokan persis kolom Ruangan, dengan Departemen Penyebab sebagai fallback importer. Baris ambigu tidak ditebak dan tetap tanpa unit.
21. Jalankan `supabase/migrations/202612210004_rawat_jalan_unit_alias.sql` untuk mencocokkan Departemen Penyebab `Rawat Jalan` ke akun internal `POLIKLINIK` tanpa mengubah email login atau ruangan pada laporan aktif; label yang ditampilkan di aplikasi menjadi `RAWAT JALAN`.
22. Jalankan `supabase/migrations/202612210005_radiologi_unit_archive_mapping.sql` untuk memetakan baris arsip dengan Departemen Penyebab `Radiologi` ke unit `RADIOLOGI`. Ini tidak membuat akun Auth; akun Production harus dibuat admin dengan kredensial unik melalui proses yang aman.
23. Login dengan akun unit yang dipilih. Buat hanya laporan sintetis saat menguji penyimpanan, pembacaan, investigasi, transfer, dan lampiran.

Jalankan ulang `npm run dev` setelah mengubah environment. Di Vercel, atur `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, dan `GROQ_API_KEY` (server-only); `GROQ_MODEL` opsional. Setelah menambahkan atau mengganti environment, redeploy.

## Keamanan dan batas penggunaan

- Project saat ini ditandai Production. Jangan provision akun ber-password bersama untuk penggunaan operasional. Password bersama menghilangkan akuntabilitas per orang; script provisioning akun hanya untuk uji coba dengan data sintetis.
- Sebelum mengimpor data pasien nyata, pastikan persetujuan pemilik project dan backup tersedia. Arsip historis adalah tabel terpisah dengan RLS; jangan mengimpor data lama yang belum dipetakan ke `incident_reports` aktif.
- Sebelum migration atau provisioning di project Production, pastikan persetujuan pemilik project dan backup tersedia. Semua orang yang menggunakan kredensial akun unit dapat membuka investigasi Biru/Hijau unit tersebut; nama penanggung jawab di formulir dicatat manual, bukan diverifikasi dari identitas login.
- Tanda tangan penerima juga diisi melalui akun unit bersama dan nama penerima berupa teks bebas. Karena itu aplikasi tidak dapat membuktikan siapa yang menggambar tanda tangan; pastikan hanya petugas berwenang yang menggunakan fitur ini.
- Segera cabut dan ganti kunci Groq yang pernah dibagikan di chat. Jangan gunakan lagi kunci yang sudah terekspos. Jangan memasukkan identitas atau data pasien ke konteks AI; pengguna wajib menganonimkan dan menyetujui pengiriman konteks ke Groq. Saran AI bukan keputusan klinis atau investigasi final dan harus diverifikasi petugas.
- Publishable key memang dipakai browser; perlindungan data bergantung pada RLS. Jangan menonaktifkan RLS atau membuat policy terbuka seperti `using (true)`.
- Jangan pernah menaruh `service_role`/secret key dalam browser, variabel `NEXT_PUBLIC_*`, GitHub, atau deployment frontend.
- Lampiran disimpan pada bucket privat dan aksesnya dibatasi ke folder UID pengguna. Tabel menyimpan object path, bukan URL publik.
- Kebijakan membatasi Pelapor untuk membuat dan membaca laporan yang saat ini ditugaskan kepadanya. PMKP dapat mengalihkan laporan tanpa mengganti pembuat awal atau nomor laporan; transfer dicatat dalam audit, akses akun tujuan dibatasi oleh unitnya, dan verifikasi Karu harus dilakukan ulang. Setelah dikirim, Pelapor hanya dapat mengisi verifikasi Karu atau mengajukan permohonan perubahan; koreksi isi laporan hanya terbuka setelah disetujui PMKP dan perubahan dicatat dalam audit. Akun unit juga dapat membaca laporan Biru/Hijau dalam unitnya untuk investigasi.
- Arsip historis Excel tetap berisi data pasien sensitif. Baris dengan unit yang tidak cocok persis tidak terlihat oleh akun unit; siapkan akun PMKP berwenang sebelum memberikan akses arsip tersebut melalui aplikasi.

## Skrip

- `npm run lint` menjalankan pemeriksaan TypeScript.
- `npm run build` membuat build Next.js untuk deployment.
- `npm run provision:test-users` membuat akun Pelapor uji dan memerlukan secret lokal.
- `python scripts/import_ikp_history.py --file <workbook.xlsx>` memvalidasi dan merangkum workbook tanpa mengirim data.
