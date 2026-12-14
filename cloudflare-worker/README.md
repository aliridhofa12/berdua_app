# Cloudflare R2 Worker untuk Aplikasi Berdua

Worker ringan ini menjadi jembatan aman untuk menyimpan **foto chat, avatar, voice note, dan foto Album Kenangan** ke **Cloudflare R2** (10 GB/bulan gratis, bebas biaya egress) dengan validasi token login Supabase.

## Langkah Deploy (Sekitar 3 Menit)

1. Login ke Cloudflare (sekali saja):
   ```bash
   cd cloudflare-worker
   npx wrangler login
   ```
2. Buat bucket R2 (10 GB gratis):
   ```bash
   npx wrangler r2 bucket create berdua-media
   ```
3. Simpan secret Supabase agar Worker bisa memverifikasi user yang login:
   ```bash
   npx wrangler secret put SUPABASE_URL
   # Masukkan URL Supabase kamu, misal: https://xxxx.supabase.co

   npx wrangler secret put SUPABASE_ANON_KEY
   # Masukkan Anon / Publishable key Supabase kamu
   ```
4. Deploy Worker:
   ```bash
   npx wrangler deploy
   ```
5. Salin URL Worker yang muncul di terminal (contoh: `https://berdua-media-worker.username.workers.dev`), lalu masukkan ke:
   - File `.env` lokal: `EXPO_PUBLIC_R2_WORKER_URL=https://...`
   - Environment EAS `preview`:
     ```bash
     npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_R2_WORKER_URL --value https://...
     ```
