# motor-iot — kontrol saklar motor lewat MQTT

Dashboard web di Vercel, broker MQTT di EMQX Serverless, ESP32-C3 hanya
mengerjakan logika relay + kirim status. Board **tidak** menyalakan soft-AP atau HTTP server,
jadi tidak panas seperti versi web-on-device.

```
HP / browser ──HTTPS──> Vercel (Next.js)
                          │  /api/cmd  (mqtts 8883, kredensial write)
                          │  /api/session (kredensial read, setelah login)
                          ▼
                    EMQX Serverless  ◄──mqtts 8883── ESP32-C3 (STA)
                          ▲
                          └──wss 8084 (read-only)── browser (live state)
```

## Struktur

```
motor-iot/
├── firmware/saklar_motor_mqtt/   # Arduino sketch (ESP32-C3)
│   ├── saklar_motor_mqtt.ino
│   └── src/                      # Config, secrets, Settings(NVS), Pins, Net, Protocol
├── dashboard/                    # Next.js 16 + Tailwind, deploy ke Vercel
├── broker/README.md              # langkah setup EMQX + ACL
└── README.md
```

## Topik MQTT

| Topik | Arah | Retained | Isi |
| --- | --- | --- | --- |
| `ninja/<id>/state` | board → semua | ya | uptime, RSSI, mode, input, output |
| `ninja/<id>/config` | board → semua | ya | 6 setelan aktif |
| `ninja/<id>/config/set` | dashboard → board | tidak | setelan parsial + `rid` |
| `ninja/<id>/ack` | board → dashboard | tidak | hasil simpan setelan |
| `ninja/<id>/cmd` | dashboard → board | tidak | hanya `{"cmd":"mode","value":0..2}` |
| `ninja/<id>/status` | board → semua | ya | `online` / `offline` (LWT) |

`<id>` default `esp32` (`DEVICE_ID` di dashboard, `DEVICE_ID` di `Config.h`).

## 1. Broker

Ikuti [`broker/README.md`](broker/README.md). Yang dibutuhkan nanti:

- hostname deployment + port 8883 / 8084
- 3 user: `dev`, `webro`, `webrw`
- (opsional) CA certificate untuk verifikasi TLS penuh

## 2. Firmware

```bash
cd firmware/saklar_motor_mqtt
cp src/secrets.example.h src/secrets.h
# isi WIFI_SSID, WIFI_PASS, MQTT_HOST, DEVICE_PASS
```

`src/secrets.h` sudah masuk `.gitignore` — jangan di-commit.

Compile:

```bash
arduino-cli compile --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc \
  /home/mayoni/Documents/Coding/motor-iot/firmware/saklar_motor_mqtt
```

Upload (ganti port bila perlu):

```bash
arduino-cli upload -p /dev/ttyACM0 --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc \
  /home/mayoni/Documents/Coding/motor-iot/firmware/saklar_motor_mqtt
```

Yang berubah dari `saklar_motor` versi web:

- tanpa soft-AP / HTTP server / WiFi scan
- `WiFi.setSleep(true)`, TX 8,5 dBm
- state dikirim saat berubah + heartbeat 10 s
- setelan tetap di NVS dan langsung dipakai
- starter **tidak** bisa dikendalikan dari MQTT
- pin map sama: Fuel 0, High 1, Beam 8, relay 3/4/5/6/7; GPIO2 dilewati

## 3. Dashboard

```bash
cd dashboard
cp .env.example .env.local
# isi semua variabel
npm install
npm run dev      # http://localhost:3000
```

Deploy ke Vercel: import repo/folder `dashboard/`, lalu isi env yang sama di
Project Settings. `DASH_PASSWORD` adalah gerbang login; `DASH_SECRET` string acak
panjang (mis. `openssl rand -hex 32`).

Kredensial:
- `MQTT_READ_*` dikirim ke browser **setelah** login (untuk subscribe live).
- `MQTT_WRITE_*` hanya dipakai di `/api/cmd` (server), tidak pernah ke client.
- Topik dipisah lewat ACL broker, jadi user read tidak bisa menulis.

## 4. Keamanan

- TLS wajib (EMQX Serverless hanya 8883/8084).
- Password dashboard + cookie HMAC; ganti `DASH_PASSWORD` sebelum deploy.
- Tidak ada kontrol starter/relay dari internet — hanya mode lampu & setelan.
- Perintah tidak di-retain; state/config/status di-retain agar dashboard langsung
  dapat nilai terakhir.

## 5. Panas & daya

Penyebab panas versi lama: soft-AP + HTTP server + TX 19,5 dBm terus-menerus.
Sekarang radio STA dengan modem-sleep, publish 10 s, TX 8,5 dBm. Board tetap
hangat wajar (±35–45 °C); kalau masih sangat panas, cek LDO 5 V→3,3 V dan coil
relay (lihat catatan di `saklar_motor/README` lama / diskusi hardware).

## 6. Troubleshooting

| Gejala | Cek |
| --- | --- |
| Serial `[NET] wifi...` terus | SSID/password di `secrets.h`, sinyal 2,4 GHz |
| `[MQTT] connect gagal rc=-2` | host/port, TLS, user `dev` |
| `rc=4` / `rc=5` | username/password atau ACL |
| Dashboard "broker terputus" | `MQTT_WSS_URL` harus `wss://...:8084/mqtt` |
| Dashboard "device offline" | board mati / WiFi / `status` retained |
| Setelan tidak berubah | cek ack di event log; range di-clamp |
| Board reset saat starter | suplai 5 V/3,3 V drop — kapasitor + buck lebih besar |
