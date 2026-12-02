# Berdua — Aplikasi Android Khusus Pasangan

Aplikasi Android untuk pasangan berbasis **React Native (Expo + TypeScript)**, **Supabase** (100% gratis tanpa kartu kredit: Auth, PostgreSQL Realtime, dan Storage), dan **Google Maps**.

## Fitur Utama

- **Autentikasi & Pairing Pasangan:** Daftar/masuk menggunakan email, dapatkan kode undangan unik 6 karakter, lalu hubungkan akun kalian berdua secara privat.
- **Live Location Tracking (Google Maps):** Pantau posisi pasangan secara real-time di peta Google Maps, lengkap dengan jarak garis lurus, waktu pembaruan terakhir, status baterai HP pasangan, tombol jeda berbagi lokasi (*privacy toggle*), serta dukungan tracking background (untuk Development Build / APK).
- **Chat Privat Real-Time:** Kirim pesan teks dan foto (kamera/galeri ke Supabase Storage), indikator pesan dibaca (*read receipt*), serta preview foto layar penuh.
- **Beranda & Momen Harian:**
  - Penghitung hari kebersamaan (*anniversary counter*) dan countdown anniversary berikutnya.
  - Tombol cepat **Kirim Kangen** (push notification ke HP pasangan).
  - **Daily Mood Check-in** dengan catatan singkat.
  - **Pertanyaan Harian Pasangan** (jawaban pasangan terbuka setelah kamu ikut menjawab).
- **Ruang Bareng:**
  - **Catatan Bareng** dengan kartu warna-warni.
  - **Bucket List** berdua lengkap dengan kategori dan progres tercapai.
  - **Kalender & Tanggal Penting** dengan hitung mundur otomatis dan opsi berulang tiap tahun.

---

## 1. Persiapan Supabase (100% Gratis Tanpa Kartu Kredit)

1. Buka [Supabase Dashboard](https://supabase.com/dashboard) dan buat proyek baru (**New Project**).
2. Buka menu **SQL Editor → New Query**, salin seluruh isi file [`supabase/schema.sql`](./supabase/schema.sql), lalu klik **Run**.
   Script ini otomatis membuat:
   - Semua tabel (`couples`, `profiles`, `locations`, `messages`, `moods`, `daily_answers`, `notes`, `bucket_items`, `events`).
   - Trigger otomatis pembuat kode undangan saat mendaftar.
   - Aturan keamanan **Row Level Security (RLS)** agar data pasangan hanya bisa diakses oleh berdua.
   - Fungsi RPC atomik untuk pairing, unpairing, dan status pesan dibaca.
   - Publikasi **Realtime** untuk seluruh tabel.
   - Bucket **Storage** `chat-photos` (maks 10 MB per foto) beserta policy-nya.
3. *(Opsional untuk uji coba cepat)* Buka **Authentication → Providers → Email** dan matikan **Confirm email**, supaya akun baru bisa langsung masuk tanpa klik link verifikasi di email.
4. Buka **Project Settings → API** (atau **Connect**), lalu salin:
   - **Project URL** → `EXPO_PUBLIC_SUPABASE_URL`
   - **anon public key** → `EXPO_PUBLIC_SUPABASE_ANON_KEY`

---

## 2. Persiapan Google Maps Android API Key

1. Buka [Google Cloud Console](https://console.cloud.google.com/).
2. Aktifkan **Maps SDK for Android** di menu *APIs & Services → Library*.
3. Masuk ke *APIs & Services → Credentials → Create Credentials → API Key*.
4. *(Disarankan)* Batasi API Key untuk aplikasi Android dengan package name `com.berdua.coupleapp` dan SHA-1 keystore milikmu.
5. Tempel API Key tersebut ke `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY` di file `.env`.

---

## 3. Konfigurasi `.env`

Salin `.env.example` menjadi `.env` (file `.env` sudah dibuat secara lokal, tinggal diisi):

```env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_API_KEY=YOUR_GOOGLE_MAPS_ANDROID_API_KEY
EXPO_PUBLIC_EAS_PROJECT_ID=
```

---

## 4. Cara Menjalankan & Build APK Android

### A. Uji Cepat dengan Expo Go (Pengembangan Awal)
Cocok untuk mencoba UI, autentikasi, pairing, chat & kirim foto, catatan, bucket list, dan lokasi saat aplikasi dibuka (*foreground*):

```bash
npx expo start
```

Scan QR code menggunakan aplikasi **Expo Go** di HP Android.

> **Catatan Expo Go:**
> - Google Maps custom API key (`app.config.ts`) dan **Background Location Tracking** saat aplikasi ditutup penuh membutuhkan **Development Build / APK**, bukan Expo Go.
> - Push notification remote juga memerlukan `EXPO_PUBLIC_EAS_PROJECT_ID` dan Development Build / APK.

### B. Build APK / Development Build via EAS (Direkomendasikan, Tanpa Perlu Android Studio Lokal)

```bash
npm install -g eas-cli
eas login
eas build:configure
eas build -p android --profile preview
```

Atau jika sudah memasang Android SDK & JDK secara lokal:

```bash
npx expo run:android
```

---

## 5. Persiapan Push Notification Android (FCM v1 — 100% Gratis)

Supaya notifikasi tetap masuk dan berbunyi walau aplikasi **Berdua** ditutup total (*killed*) atau layar HP mati:

1. Buka [Firebase Console](https://console.firebase.google.com/) (paket **Spark / Gratis**, **tidak** butuh kartu kredit/Blaze Plan).
2. Buat atau pilih proyek Firebase, lalu klik **Add app → Android** dengan package name **`com.berdua.coupleapp`**.
3. Unduh file **`google-services.json`** dan simpan di folder root proyek ini (`android/google-services.json` sejajar dengan `app.config.ts`).
   - `app.config.ts` otomatis mendeteksi `./google-services.json` jika file tersebut tersedia.
4. Untuk mengunggah kunci server FCM v1 ke EAS:
   - Di Firebase Console → **Project Settings → Service accounts → Generate new private key** (simpan file JSON tersebut — sudah otomatis diabaikan oleh `.gitignore`).
   - Jalankan di terminal:
     ```bash
     npx eas-cli@latest credentials -p android
     ```
   - Pilih profile **preview** (atau **production**) → **Push Notifications (FCM V1): Manage your FCM V1 service account key** → unggah file Service Account JSON tadi.
5. Build ulang APK:
   ```bash
   npm run build:apk
   ```

> **Catatan:** Selama aplikasi aktif atau berada di background, notifikasi lokal dari **Supabase Realtime** tetap aktif secara otomatis walaupun FCM belum dipasang.

---

## 6. Verifikasi Pengembangan

```bash
npx tsc --noEmit
npx expo config --type public
```
