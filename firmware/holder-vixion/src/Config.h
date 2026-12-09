#pragma once

#include <stdint.h>
#include <WiFi.h>

#include "Pins.h"
#include "secrets.h"

// ------------------------------------------------------------
//  Identitas perangkat + topik MQTT
// ------------------------------------------------------------
#define DEVICE_ID "esp32"
#define TOPIC_PREFIX "vega/" DEVICE_ID

#define TOPIC_STATE      TOPIC_PREFIX "/state"
#define TOPIC_CONFIG     TOPIC_PREFIX "/config"
#define TOPIC_CONFIG_SET TOPIC_PREFIX "/config/set"
#define TOPIC_ACK        TOPIC_PREFIX "/ack"
#define TOPIC_CMD        TOPIC_PREFIX "/cmd"
#define TOPIC_STATUS     TOPIC_PREFIX "/status"

// ------------------------------------------------------------
//  Broker MQTT
//  secrets.h boleh menimpa host/user/pass lewat *_OVERRIDE.
// ------------------------------------------------------------
#define MQTT_HOST "CHANGE_ME.emqx.cloud"
#define MQTT_PORT 8883
#define DEVICE_USER "dev"
#define DEVICE_PASS "CHANGE_ME"

#ifdef MQTT_HOST_OVERRIDE
#undef MQTT_HOST
#define MQTT_HOST MQTT_HOST_OVERRIDE
#endif

#ifdef MQTT_USER_OVERRIDE
#undef DEVICE_USER
#define DEVICE_USER MQTT_USER_OVERRIDE
#endif

#ifdef MQTT_PASS_OVERRIDE
#undef DEVICE_PASS
#define DEVICE_PASS MQTT_PASS_OVERRIDE
#endif

// 1 = lewati verifikasi sertifikat (default, praktis untuk uji).
// 0 = verifikasi CA; uncomment MQTT_CA_PEM di bawah dan tempel
//     sertifikat CA broker EMQX Anda.
#define MQTT_TLS_INSECURE 1

#if !MQTT_TLS_INSECURE
// static const char MQTT_CA_PEM[] PROGMEM = R"PEM(
// -----BEGIN CERTIFICATE-----
// ...tempel sertifikat CA EMQX di sini...
// -----END CERTIFICATE-----
// )PEM";
#endif

// ------------------------------------------------------------
//  Waktu jaringan / MQTT
// ------------------------------------------------------------
#define PUBLISH_HEARTBEAT_MS  10000
#define MQTT_RECONNECT_MS     10000
#define WIFI_RECONNECT_MS     10000
#define MQTT_SOCKET_TIMEOUT_S 2
#define MQTT_BUFFER_SIZE      768
#define WIFI_TX_POWER         WIFI_POWER_8_5dBm

// ------------------------------------------------------------
//  Jendela WiFi: radio menyala N menit sejak boot, bisa
//  diperpanjang dari dashboard selama radio masih menyala.
// ------------------------------------------------------------
constexpr uint32_t WIFI_WINDOW_MS       = 10UL * 60UL * 1000UL;
constexpr int      WIFI_EXTEND_MAX_MIN  = 60;

// ------------------------------------------------------------
//  Serial
// ------------------------------------------------------------
#define SERIAL_BAUD 115200

// ------------------------------------------------------------
//  Jalur data saat boot.
//  Tunggu host USB (monitor lokal) maksimal USB_WAIT_MS; kalau ada,
//  pakai serial USB (cepat) tanpa WiFi. Kalau tidak, nyalakan WiFi.
// ------------------------------------------------------------
constexpr uint32_t USB_WAIT_MS   = 10000;
constexpr uint32_t USB_STREAM_MS = 200;
constexpr uint32_t USB_HANDSHAKE_MS = 2000;

// ------------------------------------------------------------
//  Batas dan nilai bawaan setelan.
//  Semua angka dalam milidetik.
// ------------------------------------------------------------
// Debounce tetap; saklar mekanis motor tidak perlu diubah dari dashboard.
constexpr uint16_t DEBOUNCE_MS = 30;

// Vixion: tahan tombol pass beam 500 ms = starter.
constexpr uint16_t DEFAULT_HOLD_STARTER_MS     = 500;
// Jok Vixion: sekali tekan = relay nyala 500 ms lalu lepas sendiri.
constexpr uint16_t JOK_PULSE_MS                = 500;
constexpr uint16_t DEFAULT_STARTER_COOLDOWN_MS = 1500;
constexpr uint16_t DEFAULT_BLINK_MS            = 1000;

constexpr uint16_t MIN_HOLD_STARTER_MS     = 200;
constexpr uint16_t MAX_HOLD_STARTER_MS     = 2000;
constexpr uint16_t MIN_STARTER_COOLDOWN_MS = 0;
constexpr uint16_t MAX_STARTER_COOLDOWN_MS = 5000;
constexpr uint16_t MIN_BLINK_MS            = 40;
constexpr uint16_t MAX_BLINK_MS            = 1000;

constexpr bool DEFAULT_HIGH_OVERRIDE_BEAM       = true;
constexpr bool DEFAULT_JOK_BLOCK_DURING_STARTER = true;

struct Settings {
  uint16_t holdStarterMs     = DEFAULT_HOLD_STARTER_MS;
  uint16_t starterCooldownMs = DEFAULT_STARTER_COOLDOWN_MS;
  uint16_t blinkMs           = DEFAULT_BLINK_MS;
  bool     highOverrideBeam       = DEFAULT_HIGH_OVERRIDE_BEAM;
  bool     jokBlockDuringStarter  = DEFAULT_JOK_BLOCK_DURING_STARTER;
};

// Batasi semua field numerik ke rentang yang diizinkan.
Settings sanitize(Settings s);
