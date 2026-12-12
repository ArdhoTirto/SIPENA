# Deploy Gratis: Render (aplikasi) + Neon (database)

| Layanan | Fungsi | Batas paket gratis |
|---|---|---|
| **Neon** | Database PostgreSQL (data permanen) | 1 GB per project, tidur setelah 5 menit tidak dipakai |
| **Render** | Menjalankan aplikasi (Docker) | 512 MB RAM, 0,1 CPU, tidur setelah 15 menit tanpa akses (bangun ±1 menit), 750 jam/bulan |
| **GitHub** | Tempat kode, sumber deploy Render | — |

Seed awal (impor 178 rb transaksi + latih model) butuh sekitar 540 MB RAM, melebihi batas Render. Karena itu seed **dijalankan dari laptop**, langsung ke database Neon.

## 1. Buat database di Neon
1. Daftar di https://neon.tech, lalu buat project baru dengan region **AWS Asia Pacific (Singapore)**.
2. Salin *connection string*, misalnya:
   `postgresql://user:pass@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
3. Ubah awalan `postgresql://` menjadi **`postgresql+psycopg://`**.

## 2. Isi database dari laptop (Anaconda Prompt)
```bat
conda activate sipena
cd /d D:\SIPENA\sipena\backend
pip install "psycopg[binary]"
set DATABASE_URL=postgresql+psycopg://user:pass@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
python -m scripts.seed
```
Langkah ini juga menghasilkan `backend/ml/artifacts/model.joblib` yang cocok dengan database Neon.

## 3. Unggah kode ke GitHub
Buat repository baru (boleh *private*), lalu jalankan dari folder `sipena`:
```bat
git init
git add .
git commit -m "SIPENA"
git branch -M main
git remote add origin https://github.com/USERNAME/sipena.git
git push -u origin main
```
Pastikan `backend/ml/artifacts/model.joblib` ikut ter-commit (sudah diatur di `.gitignore`).

## 4. Deploy di Render
1. Daftar di https://render.com dengan akun GitHub.
2. Pilih **New → Web Service**, lalu pilih repo `sipena`.
3. Isi pengaturannya: **Language: Docker**, **Region: Singapore**, **Instance Type: Free**.
4. Di bagian **Environment Variables**, isi:
   - `DATABASE_URL` = connection string Neon dari langkah 1
   - `SECRET_KEY` = teks acak panjang
   - `ALLOW_WEB_RETRAIN` = `false` (latih ulang lewat web dimatikan karena RAM 512 MB tidak cukup)
   - `MAX_UPLOAD_MB` = `5` (batas file impor CSV; file lebih besar diimpor dari laptop, lalu hasilnya otomatis ada di Neon)
5. Klik **Deploy**. Build pertama memakan waktu ±5–10 menit. Setelah selesai, aplikasi bisa dibuka di `https://sipena-xxxx.onrender.com`.

Alternatif: menu **New → Blueprint** akan membaca `render.yaml` secara otomatis.

## 5. Setelah online
- **Segera ganti kata sandi akun demo** lewat menu Pengguna (login sebagai admin), karena aplikasi kini bisa diakses publik.
- **Buka aplikasi beberapa menit sebelum presentasi.** Setelah 15 menit tanpa akses, server tidur dan butuh ±1 menit untuk bangun.
- **Hindari latih ulang model di Render.** Dengan CPU 0,1, prosesnya bisa memakan beberapa menit, dan hasilnya hilang saat server restart karena disk Render tidak permanen. Lakukan latih ulang di laptop dengan `DATABASE_URL` Neon (`python -m ml.train`), commit `model.joblib`, lalu push. Render akan deploy ulang otomatis.
- **Data transaksi aman** karena tersimpan di Neon, bukan di server Render.
