# SuaraTeks — Web Transkripsi & Pelacak Isi Audio

Aplikasi web transkripsi audio ke teks + pelacak isi rekaman pintar dengan ekspor tabel Microsoft Word (`.docx`) dan dukungan server eksternal publik.

## Cara Menjalankan

### 1. Pakai Sendiri di Komputer Ini
Klik dua kali **`jalankan.bat`** → browser terbuka ke `http://127.0.0.1:8080/`.

### 2. Buka Akses Server Eksternal (Agar Bisa Diakses Orang Lain)
- **Cara Instan (Tanpa Daftar Akun)**: Klik dua kali **`bagikan-online.bat`**. Aplikasi otomatis membuat link publik resmi `https://....trycloudflare.com` (sudah HTTPS sehingga mikrofon HP/laptop orang lain berfungsi) dan menyalin linknya ke clipboard untuk dikirim ke WhatsApp.
- **Cara Online 24 Jam Permanen Gratis (Tetap Hidup Walau Laptop Mati)**: Buka `https://app.netlify.com/drop` atau Cloudflare Pages, lalu seret & lepas file **`suarateks-siap-upload.zip`** yang sudah ada di folder ini.

## Fitur Utama

- **Google Gemini AI (Kelas Flagship Pro/Helium & Flash)** + **Pelacak Isi Audio (`Lacak Isi`)** (Ringkasan, Peta Bab Waktu, Poin Penting, Daftar Tugas, Pelacak Pembicara, Kata Kunci, dan Tanya-Jawab Isi Audio).
- **Whisper AI Lokal (Tanpa API Key)** & **Dikte Langsung (Web Speech API)**.
- **Ekspor Tabel Microsoft Word (`.DOCX`)**: dokumen Word asli berisi tabel info rekaman, ringkasan, tabel peta bab, poin penting/tugas, dan **Tabel Transkripsi Lengkap (`No | Waktu | Pembicara | Isi Transkripsi`)**, selain ekspor `.MD`, `.TXT`, `.SRT`, `.VTT`, dan `.JSON`.
