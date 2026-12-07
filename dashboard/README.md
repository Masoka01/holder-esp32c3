# Vega Controller — Dashboard

Dashboard web untuk memantau aksesori motor dan mengubah mode lampu serta
setelan waktu pada perangkat **ESP32-C3** lewat broker MQTT. Starter, jok, dan
relay lain tetap dikendalikan lokal. Mobile-first, tema gelap, tanpa CDN atau
font eksternal.

## Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS 3 (palet gelap `bg / panel / line / ink / mute / ok / warn / bad`)
- [`mqtt`](https://www.npmjs.com/package/mqtt) v5 — WSS di browser, `mqtts` di server

## Menjalankan

```bash
cp .env.example .env.local
# isi seluruh nilai CHANGE_ME
npm install
npm run dev
```

Perintah lain:

```bash
npm run build      # produksi
npm run typecheck  # tsc --noEmit
npm start          # jalankan hasil build
```

> Atribut `Secure` pada cookie mengikuti skema request: otomatis aktif di HTTPS
> (Vercel) dan nonaktif di `http://localhost` supaya `npm run dev` tetap bisa
> login. Untuk uji lewat IP LAN dengan http, gunakan `npm run dev` (NODE_ENV
> development) atau tunnel HTTPS.

## Environment

| Variabel | Keterangan |
| --- | --- |
| `DEVICE_ID` | ID perangkat untuk topik `vega/<id>/...` (default `esp32`) |
| `MQTT_HOST`, `MQTT_PORT` | Broker TLS untuk koneksi server (`mqtts://`) |
| `MQTT_WSS_URL` | URL WSS yang dipakai browser |
| `MQTT_READ_USER/PASS` | Kredensial read-only, dikirim ke browser setelah login |
| `MQTT_WRITE_USER/PASS` | Kredensial read-write, **hanya** dipakai route server |
| `DASH_PASSWORD` | Kata sandi dashboard |
| `DASH_SECRET` | String acak panjang untuk menandatangani cookie HMAC |

Semua variabel bersifat server-only kecuali kredensial read yang memang
diserahkan ke browser lewat `GET /api/session` setelah login.

## Topik (kontrak firmware)

| Topik | Arah | Isi |
| --- | --- | --- |
| `vega/<id>/state` | retain → dashboard | `{v,up,rssi,mode,start,wifiS,in,out}` |
| `vega/<id>/config` | retain → dashboard | `{v,holdStarterMs,starterCooldownMs,blinkMs,highOverrideBeam,jokBlockDuringStarter}` |
| `vega/<id>/status` | retain → dashboard | `online` / `offline` (LWT) |
| `vega/<id>/config/set` | dashboard → perangkat | config parsial + `rid` |
| `vega/<id>/ack` | perangkat → dashboard | `{rid, ok, config?}` atau `{rid, ok:false, error}` |
| `vega/<id>/cmd` | dashboard → perangkat | `{cmd:"mode", value:0|1|2}` atau `{cmd:"wifi", value:0..60}` |

Perintah `mode`: `0` = MATI, `1` = KOTA, `2` = KOTA + DEKAT. Perintah `wifi`:
`value` adalah detik perpanjangan (`10` = +10 menit), `0` = matikan radio.
Tidak ada kendali starter/relay langsung dari dashboard.

`state.wifiS` berisi sisa detik jendela WiFi (`0` = radio mati). Firmware lama
yang belum mengirim field ini tetap didukung; kartu WiFi menampilkan
"Menunggu data".

## Arsitektur keamanan

- `POST /api/session` membandingkan kata sandi dengan waktu konstan, lalu
  menanam cookie `dash` (httpOnly, SameSite=Strict, Secure) berisi
  `exp.<epoch-ms>.<HMAC-SHA256>` dengan masa berlaku 7 hari.
- `GET /api/session` memverifikasi HMAC + kedaluwarsa, lalu mengembalikan hanya
  kredensial **read** dan tiga topik langganan.
- `POST /api/cmd` mewajibkan cookie valid. Route ini membuka koneksi
  `mqtts` sekali pakai dengan kredensial **write**, mempublikasikan perintah,
  menunggu ack (maks. 3 detik untuk konfigurasi), lalu memutus koneksi.
  Tidak ada client MQTT persisten di level modul.
- Browser memakai WSS dengan kredensial read-only; kredensial tulis tidak pernah
  dikirim ke klien dan tidak memakai `NEXT_PUBLIC_*`.

## Perilaku UI

- Login kata sandi dengan status error tanpa membocorkan detail server.
- Deteksi radio mati: dari `wifiS` + waktu pesan terakhir, dashboard
  menonaktifkan kendali dan menampilkan banner begitu jendela 10 menit habis,
  supaya perintah tidak dikirim ke board yang radionya sudah mati.
- Tab perangkat di bawah header: **Saklar Ninja** (mode lampu 0/1/2) dan
  **Vixion** (switch Kota/Dekat/Jauh + tombol Pass beam tekan-tahan untuk jok
  dan starter; high switch dan pass beam berbagi GPIO3 sehingga keduanya
  menyalakan lampu jauh konstan). Pilihan disimpan di `localStorage` (`vega.device`) dan dipulihkan
  tanpa hydration mismatch. Tab menentukan label panel, wiring, dan isi form
  setelan; topik MQTT tetap sama.
- Header: status broker vs perangkat, terakhir terlihat, uptime, bar RSSI, mode lampu.
- Kartu WiFi: hitung mundur `mm:ss` dari `state.wifiS`, tombol +10 menit dan
  Matikan (dinonaktifkan saat broker/perangkat offline).
- Panel langsung: 3 input (Fuel/High/Beam), 5 output (Kota/Dekat/Jauh/Jok/Starter).
- Pemilih mode optimistis, dinonaktifkan selagi perintah dikirim.
- Form konfigurasi dengan validasi rentang yang sama seperti firmware, ack, dan
  tombol kembalikan bawaan.
- Log 20 peristiwa terakhir (koneksi, perintah, ack/error) dengan tombol bersihkan.
- Kartu wiring di bawah log: peta pin final dari `src/Pins.h` — input
  Fuel/High/Beam (Ninja) atau Kota/Dekat/High+Pass beam (Vixion) di GPIO0/1/3, aktif LOW;
  output relay Kota/Dekat/Jauh/Jok/Starter di GPIO4/5/6/7/10, aktif HIGH.
- Banner membedakan **broker terputus** dari **perangkat offline**; kontrol
  dinonaktifkan namun tata letak tetap stabil.
- Target sentuh ≥44 px, fokus terlihat, `prefers-reduced-motion` dihormati.

## PWA

- `app/manifest.ts` + ikon di `public/icons/` (192, 512, maskable 512) dan
  `public/apple-touch-icon.png`.
- `public/sw.js` menyimpan shell (manifest + ikon) saat install, lalu memakai
  strategi network-first untuk `GET` same-origin. `/api/*` dan non-GET tidak
  pernah di-cache.
- Service worker hanya didaftarkan pada build produksi lewat
  `components/ServiceWorker.tsx`.
- Tombol "Pasang app" muncul hanya saat `beforeinstallprompt` tersedia dan
  disembunyikan di iOS.
