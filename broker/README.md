# Broker MQTT — EMQX Serverless

Broker tidak bisa di-host di Vercel (function serverless, koneksi diputus
±300 s). Pakai **EMQX Serverless** free:

- 1.000.000 session-minute/bulan (1 device online 24/7 ≈ 43.200)
- 1 GB trafik/bulan
- sampai 1.000 koneksi
- hanya TLS: MQTT `8883`, WebSocket `8084`
- username/password + ACL topik

> HiveMQ Cloud free **ditutup 31 Des 2026** — jangan dipakai untuk proyek baru.

## 1. Buat deployment

1. Daftar di <https://cloud.emqx.com> → **Create Deployment** → **Serverless**.
2. Tunggu status **Running**, buka **Overview**.
3. Catat:
   - Hostname (mis. `abcd1234.ala.dedicated.aws.emqxcloud.com`)
   - Port MQTT TLS `8883`
   - Port WebSocket TLS `8084`, path `/mqtt`

## 2. Buat 3 user (menu Authentication)

| Username | Password | Dipakai oleh | Hak topik (`ninja/esp32/...`) |
| --- | --- | --- | --- |
| `dev` | acak, kuat | firmware ESP32 | publish `state`, `config`, `status`, `ack`; subscribe `config/set`, `cmd` |
| `webro` | acak, kuat | dashboard (browser) | subscribe `state`, `config`, `status` saja |
| `webrw` | acak, kuat | `/api/cmd` di Vercel | publish `config/set`, `cmd` saja |

Di menu **Authorization / ACL**, tambahkan rule per user (topic filter
`ninja/esp32/#` dengan action publish/subscribe sesuai tabel). Kalau deployment
Serverless tidak menampilkan editor ACL, tetap pakai 3 user terpisah — kredensial
read-only tidak bisa menulis, dan kredensial write tidak pernah dikirim ke
browser.

## 3. CA untuk ESP32 (opsional)

Firmware default memakai `MQTT_TLS_INSECURE 1` (tetap terenkripsi, sertifikat
server tidak diverifikasi). Untuk verifikasi penuh:

1. Di **Overview**, unduh **CA certificate**.
2. Tempel isi PEM ke `MQTT_CA_PEM` di
   `firmware/saklar_motor_mqtt/src/Config.h`.
3. Set `#define MQTT_TLS_INSECURE 0`, compile ulang.

## 4. Tes broker dari PC

```bash
mosquitto_sub -h <host> -p 8883 --cafile <ca.pem> \
  -u webro -P '<pass>' -t 'ninja/esp32/#' -v
```

Atau pakai **MQTTX** (GUI) dengan MQTT 3.1.1, TLS aktif, port 8883.

Setelah firmware menyala, `state`, `config`, dan `status=online` harus muncul
(retained), dan `status` berubah `offline` saat board mati (LWT).

## 5. Catatan kuota

Heartbeat state tiap 10 s ≈ 50–60 MB/bulan, jauh di bawah 1 GB. Jangan turunkan
heartbeat ke 1 s kecuali perlu — trafik dan panas naik.
