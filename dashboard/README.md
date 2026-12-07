# Ninja Controller — Dashboard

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
| `DEVICE_ID` | ID perangkat untuk topik `ninja/<id>/...` (default `esp32`) |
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
| `ninja/<id>/state` | retain → dashboard | `{v,up,rssi,mode,start,in,out}` |
| `ninja/<id>/config` | retain → dashboard | `{v,debounceMs,holdStarterMs,starterCooldownMs,blinkMs,highOverrideBeam,jokBlockDuringStarter}` |
| `ninja/<id>/status` | retain → dashboard | `online` / `offline` (LWT) |
| `ninja/<id>/config/set` | dashboard → perangkat | config parsial + `rid` |
| `ninja/<id>/ack` | perangkat → dashboard | `{rid, ok, config?}` atau `{rid, ok:false, error}` |
| `ninja/<id>/cmd` | dashboard → perangkat | `{cmd:"mode", value:0|1|2}` |

Perintah `mode`: `0` = MATI, `1` = KOTA, `2` = KOTA + DEKAT. Tidak ada kendali
starter/relay langsung dari dashboard.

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
- Header: status broker vs perangkat, terakhir terlihat, uptime, bar RSSI, mode lampu.
- Panel langsung: 3 input (Fuel/High/Beam), 5 output (Kota/Dekat/Jauh/Jok/Starter).
- Pemilih mode optimistis, dinonaktifkan selagi perintah dikirim.
- Form konfigurasi dengan validasi rentang yang sama seperti firmware, ack, dan
  tombol kembalikan bawaan.
- Log 20 peristiwa terakhir (koneksi, perintah, ack/error) dengan tombol bersihkan.
- Banner membedakan **broker terputus** dari **perangkat offline**; kontrol
  dinonaktifkan namun tata letak tetap stabil.
- Target sentuh ≥44 px, fokus terlihat, `prefers-reduced-motion` dihormati.
