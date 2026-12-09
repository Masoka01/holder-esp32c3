# Vega Controller — saklar motor lewat MQTT

Dashboard web (juga bisa dipasang sebagai app PWA) di Vercel, broker MQTT di
EMQX Serverless, ESP32-C3 hanya mengerjakan logika relay + kirim status. Board
**tidak** menyalakan soft-AP atau HTTP server, dan radio WiFi hanya hidup
**10 menit** setelah boot (bisa diperpanjang dari dashboard) supaya tidak panas.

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
├── firmware/saklar_motor/   # Arduino sketch (ESP32-C3)
│   ├── saklar_motor.ino
│   └── src/                      # Config, secrets, Settings(NVS), Pins, Net, Protocol
├── dashboard/                    # Next.js 16 + Tailwind, deploy ke Vercel
├── broker/README.md              # langkah setup EMQX + ACL
└── README.md
```

## Topik MQTT

| Topik | Arah | Retained | Isi |
| --- | --- | --- | --- |
| `vega/<id>/state` | board → semua | ya | uptime, RSSI, sisa WiFi, mode, input, output |
| `vega/<id>/config` | board → semua | ya | 5 setelan aktif (debounce tetap 30 ms) |
| `vega/<id>/config/set` | dashboard → board | tidak | setelan parsial + `rid` |
| `vega/<id>/ack` | board → dashboard | tidak | hasil simpan setelan |
| `vega/<id>/cmd` | dashboard → board | tidak | `mode` 0..2 (Ninja), `kota`/`dekat`/`jauh` (switch) dan `pass` (trigger) 0..1 untuk Vixion, `wifi` 0..60 |
| `vega/<id>/status` | board → semua | ya | `online` / `offline` (LWT) |

`<id>` default `esp32` (`DEVICE_ID` di dashboard, `DEVICE_ID` di `Config.h`).

## 1. Broker

Ikuti [`broker/README.md`](broker/README.md). Yang dibutuhkan nanti:

- hostname deployment + port 8883 / 8084
- 3 user: `dev`, `webro`, `webrw`
- (opsional) CA certificate untuk verifikasi TLS penuh

## 2. Firmware

```bash
cd firmware/saklar_motor
cp src/secrets.example.h src/secrets.h
# isi WIFI_SSID, WIFI_PASS, MQTT_HOST, DEVICE_PASS
```

`src/secrets.h` sudah masuk `.gitignore` — jangan di-commit.

Compile:

```bash
arduino-cli compile --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc \
  /home/mayoni/Documents/Coding/motor-iot/firmware/saklar_motor
```

Upload (ganti port bila perlu):

```bash
arduino-cli upload -p /dev/ttyACM0 --fqbn esp32:esp32:esp32c3:CDCOnBoot=cdc \
  /home/mayoni/Documents/Coding/motor-iot/firmware/saklar_motor
```

Yang berubah dari `saklar_motor` versi web:

- tanpa soft-AP / HTTP server / WiFi scan
- `WiFi.setSleep(true)`, TX 8,5 dBm
- state dikirim saat berubah + heartbeat 10 s
- setelan tetap di NVS dan langsung dipakai
- starter **tidak** bisa dikendalikan dari MQTT
- radio WiFi otomatis mati 10 menit setelah boot (lihat bagian Jendela WiFi)
- pin map: Fuel 0, High 1, Beam 3, relay 4/5/6/7/10; GPIO2/8/9 dilewati

## Dua motor

Dashboard punya dua tab: **Saklar Ninja** dan **Vixion**. Keduanya memakai
board, topik, dan jendela WiFi yang sama — yang dipilih adalah firmware yang
sedang ter-flash.

| | Ninja (`firmware/saklar_motor`) | Vixion (`firmware/holder-vixion`) |
| --- | --- | --- |
| Tombol | mode lampu 0/1/2 | Kota, Dekat, Jauh (switch); Pass beam hanya fisik |
| Input fisik | Fuel 0, High 1, Beam 3 | Kota 0, Dekat 1, Jauh/Pass 3 (ADC) |
| Starter | tahan Fuel 500 ms | tahan Pass beam ≥ 500 ms (saat lampu Dekat mati) |
| Jok | tahan Beam saat dekat mati | tap Pass beam = relay jok 500 ms (saat lampu Dekat mati) |
| Kedip jauh | tahan Beam saat mode 2 | pass beam saat Dekat ON = lampu jauh berkedip |

Aturan Vixion: GPIO3 dibaca ADC dan dipakai dua tombol terpisah — **high switch
lewat resistor 10k (±0,8 V)** dan **pass beam lewat resistor (±1,5 V; jalur
langsung GND ±0 V tetap diterima)**, idle ±3 V. Saat lampu Dekat **mati**, tap
pass beam = pulsa jok 500 ms dan tahan ≥ 500 ms = starter (otomatis mati
setelah 4 detik bila tombol macet). Saat lampu Dekat **menyala**, pass beam
membuat lampu jauh berkedip tiap `blinkMs` (passing flash) tanpa memicu
jok/starter. High switch menyalakan lampu jauh tetap dan memadamkan lampu
Dekat supaya tidak menyala bersamaan. Relay lampu jauh memakai kontak **NO**
(diberi sinyal = lampu nyala); bila board memakai kontak NC, set
`RELAY_JAUH_INVERTED` ke 1. Semua timing dihitung di board; `sw.*` di state
melaporkan switch, `out.*` melaporkan relay, `adc` melaporkan tegangan GPIO3
untuk kalibrasi.

## Jalur data: USB vs WiFi

Saat boot, firmware menunggu **host USB** maksimal **10 detik** (`USB_WAIT_MS`):

- **Host USB terdeteksi** → mode USB: board mengirim baris `H,v1,holder-vixion`
  lalu `S,...` tiap 200 ms dan langsung saat state berubah (14 field, format
  kompatibel dengan app `esp32-test`). WiFi **tidak** dinyalakan, jadi board
  tidak muncul di dashboard web. Cocok untuk uji cepat di meja.
- **Tidak ada host USB dalam 10 detik** → mode WiFi/MQTT seperti biasa
  (jendela WiFi 10 menit).

Untuk uji lokal: colok USB, jalankan `esp32-test` (`npm run dev`), buka app.
Board tidak perlu di-reset bila app dibuka setelah board boot — handshake
dikirim ulang setiap port CDC dibuka. Setelah host USB dilepas, board tetap di
mode USB sampai di-reboot/siklus daya.

## Jendela WiFi

Board menyalakan WiFi selama **10 menit** sejak boot. Setelah itu firmware
mempublish `status=offline`, memutus MQTT, lalu mematikan radio — logika relay
tetap jalan. Tujuan: board di motor tidak terus memancar dan panas.

Selama masih tersambung, dashboard bisa memperpanjang lewat tombol **+10 mnt**
(`{"cmd":"wifi","value":N}`, N = 1–60 menit dihitung dari sekarang) atau
**Matikan** (`value:0`). Kalau radio sudah mati, satu-satunya cara menghidupkan
lagi adalah reboot board / siklus daya.

## 3. Dashboard

```bash
cd dashboard
cp .env.example .env.local
# isi semua variabel
npm install
npm run dev      # http://localhost:3000
```

Deploy ke Vercel: import folder `dashboard/` (Root Directory = `dashboard`),
lalu isi env yang sama di Project Settings. Dashboard bisa dipasang sebagai
aplikasi (PWA) dari menu browser: "Add to Home Screen" / "Install app". `DASH_PASSWORD` adalah gerbang login; `DASH_SECRET` string acak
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
Sekarang radio STA dengan modem-sleep, publish 10 s, TX 8,5 dBm, dan radio
**mati total** setelah jendela 10 menit. Board tetap hangat wajar (±35–45 °C); kalau masih sangat panas, cek LDO 5 V→3,3 V dan coil
relay (lihat catatan di `saklar_motor/README` lama / diskusi hardware).

## 6. Troubleshooting

| Gejala | Cek |
| --- | --- |
| Serial `[NET] wifi...` terus | SSID/password di `secrets.h`, sinyal 2,4 GHz |
| `[MQTT] connect gagal rc=-2` | host/port, TLS, user `dev` |
| `rc=4` / `rc=5` | username/password atau ACL |
| Dashboard "broker terputus" | `MQTT_WSS_URL` harus `wss://...:8084/mqtt` |
| Dashboard "device offline" | board mati, WiFi mati (jendela habis), atau `status` retained |
| WiFi mati sendiri setelah 10 menit | normal — tekan `+10 mnt` sebelum habis atau reboot board |
| Setelan tidak berubah | cek ack di event log; range di-clamp |
| Board reset saat starter | suplai 5 V/3,3 V drop — kapasitor + buck lebih besar |
