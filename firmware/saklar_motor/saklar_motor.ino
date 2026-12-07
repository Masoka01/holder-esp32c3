// ============================================================
//  saklar_motor — lampu + starter motor, ESP32-C3
//
//  Menggantikan logika saklar lama:
//    - Tombol Fuel   : tap = ganti mode lampu, hold = starter
//    - Saklar High   : latching (ON = lampu jauh konstan)
//    - Tombol Beam   : kedip jauh (saat mode 2 & High OFF)
//                      atau buka jok (saat lampu dekat mati)
//
//  Kendali jarak jauh lewat MQTT (TLS ke broker EMQX):
//    - state / config / status (retained)
//    - config/set untuk mengubah 5 field setelan
//    - cmd: mode lampu 0..2, atau jendela WiFi 0..60 menit
//  Starter, relay, dan pin TIDAK bisa diubah lewat MQTT.
//
//  ------------------------------------------------------------------
//  PENTING — ini board 3,3 V, BUKAN 12 V:
//    Semua OUTPUT lewat modul relay 5 V (opto-isolated). Jangan pernah
//    menyambung kabel 12 V langsung ke pin GPIO.
//    Semua INPUT di bawah diasumsikan saklar yang memutus ke GND
//    (INPUT_PULLUP). Kalau saklar asli motor membawa +12 V, wajib
//    pakai pembagi tegangan / optocoupler dulu.
//  ------------------------------------------------------------------
//
//  Pemetaan pin — lihat src/Pins.h
//    INPUT        : Fuel 0 | High 1 | Beam 3
//    OUTPUT relay : Kota 4 | Dekat 5 | Jauh 6 | Jok 7 | Starter 10
//
//  GPIO2/8/9 dilewati (8/9 strapping; GPIO8 juga LED onboard).
//  GPIO18/19 dipakai USB, GPIO20/21 UART.
//
//  Board: esp32:esp32:esp32c3  (CDCOnBoot=cdc)
// ============================================================

#include <Arduino.h>
#include <WiFi.h>

#include <string.h>

#include "src/Config.h"
#include "src/Pins.h"
#include "src/Settings.h"
#include "src/Protocol.h"
#include "src/Net.h"

// ------------------------------------------------------------
//  Konfigurasi modul relay
//  1 = ACTIVE-LOW (IN=LOW -> coil nyala), 0 = ACTIVE-HIGH.
//  Modul yang dipakai di proyek ini ACTIVE-HIGH, jadi 0.
// ------------------------------------------------------------
#define RELAY_ACTIVE_LOW 0

// Setelan live; dimuat dari NVS di setup() dan diperbarui lewat MQTT.
Settings S;

// ------------------------------------------------------------
//  State lampu: 0 = off, 1 = kota, 2 = kota + dekat
// ------------------------------------------------------------
int modeLampu = 0;

// ------------------------------------------------------------
//  Struktur tombol + debounce
// ------------------------------------------------------------
struct Tombol {
  int pin;
  int raw;
  int stable;
  unsigned long lastChange;
  bool pressedEdge;
  bool releasedEdge;
};

Tombol tbFuel = { pinBtnFuel, HIGH, HIGH, 0, false, false };
Tombol tbBeam = { pinBtnBeam, HIGH, HIGH, 0, false, false };

// ------------------------------------------------------------
//  State starter
// ------------------------------------------------------------
bool          starterOn        = false;  // relay starter sedang aktif
bool          starterThisPress = false;  // starter sudah dipakai di tekanan ini
unsigned long pressStart       = 0;
unsigned long starterCooldown  = 0;      // millis() terkecil untuk starter lagi

// ------------------------------------------------------------
//  State kedip
// ------------------------------------------------------------
bool          beamBlink = false;
unsigned long lastBlink = 0;

// ------------------------------------------------------------
//  Publish-on-change
// ------------------------------------------------------------
unsigned long lastStatePublishMs   = 0;
uint32_t      lastStateFingerprint = 0xFFFFFFFFUL;

// ------------------------------------------------------------
//  Jendela WiFi (radio) — bisa diperpanjang lewat cmd "wifi".
// ------------------------------------------------------------
uint32_t wifiUntil = 0;    // millis() saat jendela WiFi berakhir
bool     wifiOn    = true; // radio WiFi sedang menyala

// ============================================================
//  Prototipe
// ============================================================
void setOut(int pin, bool on);
void initOutput(int pin);
void initTombol(Tombol &t);
void bacaTombol(Tombol &t);
bool outState(int pin);
bool siapStarter();
void matikanStarter(const char *alasan);
void updateLampu();
void handleFuel();
void handleHighAndBeam();

void buildStateSnapshot(StateSnapshot &s);
uint32_t stateFingerprint(const StateSnapshot &s);
bool publishStateFrom(const StateSnapshot &s);
void publishStateNow();
bool publishConfig();
void publishStateIfNeeded();

void handleConfigSet(const uint8_t *payload, unsigned int length);
void handleCmd(const uint8_t *payload, unsigned int length);
void onNetMessage(const char *topic, const uint8_t *payload,
                  unsigned int length);

// ============================================================
//  Helper relay
// ============================================================
void setOut(int pin, bool on) {
#if RELAY_ACTIVE_LOW
  digitalWrite(pin, on ? LOW : HIGH);
#else
  digitalWrite(pin, on ? HIGH : LOW);
#endif
}

// Baca kembali level logika output (read-only, untuk payload state).
bool outState(int pin) {
#if RELAY_ACTIVE_LOW
  return digitalRead(pin) == LOW;
#else
  return digitalRead(pin) == HIGH;
#endif
}

// Tulis level "mati" SEBELUM pin jadi OUTPUT supaya relay tidak
// menyentak saat boot.
void initOutput(int pin) {
#if RELAY_ACTIVE_LOW
  digitalWrite(pin, HIGH);
#else
  digitalWrite(pin, LOW);
#endif
  pinMode(pin, OUTPUT);
  setOut(pin, false);
}

void initTombol(Tombol &t) {
  pinMode(t.pin, INPUT_PULLUP);
  int v = digitalRead(t.pin);
  t.raw = v;
  t.stable = v;
  t.lastChange = 0;
  t.pressedEdge = false;
  t.releasedEdge = false;
}

// Debounce non-blocking. Set pressedEdge/releasedEdge sekali per transisi.
void bacaTombol(Tombol &t) {
  int r = digitalRead(t.pin);
  t.pressedEdge = false;
  t.releasedEdge = false;

  if (r != t.raw) {
    t.raw = r;
    t.lastChange = millis();
  }

  if ((millis() - t.lastChange) > DEBOUNCE_MS && r != t.stable) {
    t.stable = r;
    if (t.stable == LOW) t.pressedEdge = true;
    else                 t.releasedEdge = true;
  }
}

bool siapStarter() {
  return (long)(millis() - starterCooldown) >= 0;
}

void matikanStarter(const char *alasan) {
  if (!starterOn) return;
  starterOn = false;
  setOut(pinStarter, false);
  starterCooldown = millis() + S.starterCooldownMs;
  Serial.printf("[MOTOR] starter OFF (%s)\n", alasan);
}

// ============================================================
//  Snapshot state untuk payload MQTT (tanpa mengubah state internal)
// ============================================================
void buildStateSnapshot(StateSnapshot &s) {
  s.up   = millis() / 1000;
  s.rssi = (WiFi.status() == WL_CONNECTED) ? WiFi.RSSI() : 0;

  s.wifiSec = 0;
  if (wifiOn) {
    const int32_t sisa = (int32_t)(wifiUntil - millis());
    s.wifiSec = (sisa > 0) ? (uint32_t)sisa / 1000UL : 0;
  }

  s.mode = (uint8_t)modeLampu;
  s.start = starterOn;

  s.inFuel = (tbFuel.stable == LOW);
  s.inHigh = (digitalRead(pinSwHigh) == LOW);
  s.inBeam = (tbBeam.stable == LOW);

  s.outKota    = outState(pinKota);
  s.outDekat   = outState(pinDekat);
  s.outJauh    = outState(pinJauh);
  s.outJok     = outState(pinJok);
  s.outStarter = outState(pinStarter);
}

// Fingerprint field state (tanpa uptime/RSSI) untuk deteksi perubahan.
uint32_t stateFingerprint(const StateSnapshot &s) {
  uint32_t fp = 0;
  fp |= (uint32_t)(s.mode & 0x03);
  fp |= (uint32_t)s.start << 2;
  fp |= (uint32_t)s.inFuel << 3;
  fp |= (uint32_t)s.inHigh << 4;
  fp |= (uint32_t)s.inBeam << 5;
  fp |= (uint32_t)s.outKota << 6;
  fp |= (uint32_t)s.outDekat << 7;
  fp |= (uint32_t)s.outJauh << 8;
  fp |= (uint32_t)s.outJok << 9;
  fp |= (uint32_t)s.outStarter << 10;
  return fp;
}

bool publishStateFrom(const StateSnapshot &s) {
  char buf[512];
  const size_t len = protocolBuildState(buf, sizeof(buf), s);
  if (len == 0) {
    Serial.println(F("[MQTT] state terlalu besar"));
    return false;
  }
  if (!netPublish(TOPIC_STATE, buf, true)) {
    return false;
  }
  lastStateFingerprint = stateFingerprint(s);
  lastStatePublishMs = millis();
  return true;
}

void publishStateNow() {
  StateSnapshot s;
  buildStateSnapshot(s);
  publishStateFrom(s);
}

bool publishConfig() {
  char buf[384];
  const size_t len = protocolBuildConfig(buf, sizeof(buf), S);
  if (len == 0) {
    Serial.println(F("[MQTT] config terlalu besar"));
    return false;
  }
  return netPublish(TOPIC_CONFIG, buf, true);
}

void publishStateIfNeeded() {
  if (!netMqttConnected()) return;

  StateSnapshot s;
  buildStateSnapshot(s);

  const uint32_t now = millis();
  const uint32_t fp  = stateFingerprint(s);
  if (fp != lastStateFingerprint ||
      (now - lastStatePublishMs) >= PUBLISH_HEARTBEAT_MS) {
    publishStateFrom(s);
  }
}

// ============================================================
//  Handler MQTT
// ============================================================
void handleConfigSet(const uint8_t *payload, unsigned int length) {
  char rid[40];
  char error[64];

  Settings next = S;
  if (!protocolParseConfigPatch((const char *)payload, length, next, rid,
                                sizeof(rid), error, sizeof(error))) {
    char ack[256];
    if (protocolBuildAckError(ack, sizeof(ack), rid, error) > 0) {
      netPublish(TOPIC_ACK, ack, false);
    }
    Serial.printf("[MQTT] config ditolak: %s\n", error);
    return;
  }

  S = next;
  settingsSave(S);
  publishConfig();

  char ack[512];
  if (protocolBuildAckOk(ack, sizeof(ack), rid, S) > 0) {
    netPublish(TOPIC_ACK, ack, false);
  }

  Serial.printf(
      "[MQTT] config rid=\"%s\" hold=%u cooldown=%u blink=%u "
      "highOvr=%d jokBlock=%d\n",
      rid, (unsigned)S.holdStarterMs,
      (unsigned)S.starterCooldownMs, (unsigned)S.blinkMs,
      (int)S.highOverrideBeam, (int)S.jokBlockDuringStarter);
}

void handleCmd(const uint8_t *payload, unsigned int length) {
  char cmd[8];
  int value = 0;
  if (!protocolParseCmd((const char *)payload, length, cmd, sizeof(cmd),
                        value)) {
    Serial.println(F("[MQTT] cmd ditolak"));
    return;
  }

  if (strcmp(cmd, "mode") == 0) {
    modeLampu = value;
    updateLampu();
    publishStateNow();
    Serial.printf("[MQTT] cmd mode=%d\n", value);
    return;
  }

  if (strcmp(cmd, "wifi") == 0) {
    if (value == 0) {
      netStop();
      wifiOn = false;
      Serial.println(F("[MQTT] cmd wifi=0 -> radio dimatikan"));
    } else {
      wifiUntil = millis() + (uint32_t)value * 60000UL;
      if (!wifiOn) {
        netStart();
        wifiOn = true;
      }
      publishStateNow();
      Serial.printf("[MQTT] cmd wifi=%d menit\n", value);
    }
    return;
  }
}

void onNetMessage(const char *topic, const uint8_t *payload,
                  unsigned int length) {
  if (strcmp(topic, TOPIC_CONFIG_SET) == 0) {
    handleConfigSet(payload, length);
  } else if (strcmp(topic, TOPIC_CMD) == 0) {
    handleCmd(payload, length);
  }
}

// ============================================================
void setup() {
  Serial.begin(SERIAL_BAUD);
  delay(200);

  // Urutan penting: matikan relay dulu, baru aktifkan output
  initOutput(pinKota);
  initOutput(pinDekat);
  initOutput(pinJauh);
  initOutput(pinJok);
  initOutput(pinStarter);

  initTombol(tbFuel);
  initTombol(tbBeam);
  pinMode(pinSwHigh, INPUT_PULLUP);

  // Muat setelan dari NVS (magic + versi menjaga data rusak).
  S = settingsLoad();

  // Pastikan state awal benar-benar konsisten
  modeLampu = 0;
  updateLampu();
  setOut(pinJauh, false);
  setOut(pinJok, false);
  setOut(pinStarter, false);
  starterOn = false;
  starterThisPress = false;
  beamBlink = false;

  Serial.println(F("=============================="));
  Serial.println(F("  SAKLAR MOTOR MQTT - ESP32-C3"));
  Serial.printf("  dev=%s broker=%s:%d tls=%s\n", DEVICE_ID, MQTT_HOST,
                MQTT_PORT, MQTT_TLS_INSECURE ? "insecure" : "ca");
  Serial.println(F("  Fuel 0 | High 1 | Beam 3"));
  Serial.println(F("  Relay 4/5/6/7/10 (Kota/Dekat/Jauh/Jok/Starter)"));
  Serial.printf("  Relay mode: %s\n",
                RELAY_ACTIVE_LOW ? "ACTIVE-LOW" : "ACTIVE-HIGH");
  Serial.println(F("  WiFi window 10 menit (bisa diperpanjang 1..60)"));
  Serial.println(F("=============================="));

  netSetMessageHandler(onNetMessage);
  netBegin();
  wifiUntil = millis() + WIFI_WINDOW_MS;
}

// ============================================================
void loop() {
  // Baca tombol lebih dulu supaya keputusan koneksi memakai state terbaru.
  handleFuel();
  handleHighAndBeam();

  const uint32_t now = millis();

  // Jendela WiFi habis: putuskan MQTT, matikan radio. Logika lokal tetap.
  if (wifiOn && (int32_t)(now - wifiUntil) >= 0) {
    netStop();
    wifiOn = false;
    Serial.println(F("[NET] wifi dimatikan (jendela 10 menit habis)"));
  }

  // Saat radio off jangan sentuh WiFi/MQTT sama sekali.
  if (wifiOn) {
    const bool allowConnect =
        !(tbFuel.stable == LOW || tbBeam.stable == LOW || starterOn);
    netLoop(now, allowConnect);

    if (netTakeConnectedFlag()) {
      publishConfig();
      publishStateNow();
    }

    publishStateIfNeeded();
  }
}

// ------------------------------------------------------------
//  Fuel: tap = ganti mode lampu, hold >= S.holdStarterMs = starter
// ------------------------------------------------------------
void handleFuel() {
  bacaTombol(tbFuel);

  if (tbFuel.pressedEdge) {
    pressStart       = millis();
    starterThisPress = false;
  }

  // Mulai starter hanya sekali per tekanan tombol
  if (tbFuel.stable == LOW && !starterThisPress && !starterOn &&
      (millis() - pressStart) >= S.holdStarterMs && siapStarter()) {
    starterThisPress = true;
    starterOn        = true;
    setOut(pinStarter, true);
    Serial.println(F("[MOTOR] starter ON"));
  }

  // Starter nyala selama tombol ditahan; mati saat dilepas (tanpa batas 3 detik)
  if (starterOn && tbFuel.stable == HIGH) {
    matikanStarter("tombol dilepas");
  }

  // Lepas tombol: kalau tidak dipakai untuk starter -> hitung sebagai tap
  if (tbFuel.releasedEdge) {
    if (!starterThisPress) {
      modeLampu = (modeLampu + 1) % 3;
      updateLampu();
      Serial.printf("[MOTOR] mode lampu = %d\n", modeLampu);
    }
    starterThisPress = false;
  }
}

// ------------------------------------------------------------
//  Saklar High + tombol Beam
// ------------------------------------------------------------
void handleHighAndBeam() {
  const bool isHighOn = (digitalRead(pinSwHigh) == LOW);
  bacaTombol(tbBeam);

  if (modeLampu == 2) {
    // Lampu dekat menyala: Jok terkunci
    setOut(pinJok, false);

    if (isHighOn && S.highOverrideBeam) {
      // High ON: lampu jauh konstan, tombol Beam diabaikan
      beamBlink = false;
      setOut(pinJauh, true);
    } else if (tbBeam.stable == LOW) {
      // High OFF (atau override nonaktif): tahan Beam = kedip lampu jauh
      if ((millis() - lastBlink) >= S.blinkMs) {
        lastBlink = millis();
        beamBlink = !beamBlink;
      }
      setOut(pinJauh, beamBlink);
    } else {
      beamBlink = false;
      setOut(pinJauh, isHighOn);
    }
    return;
  }

  // Lampu dekat mati (mode 0 maupun 1): jauh mati, Beam = buka jok
  beamBlink = false;
  setOut(pinJauh, false);

  // Jangan buka jok bersamaan dengan starter (beban solenoid bertumpuk)
  const bool jokAktif =
      (tbBeam.stable == LOW) && (!S.jokBlockDuringStarter || !starterOn);
  setOut(pinJok, jokAktif);
}

// ------------------------------------------------------------
//  Mode lampu utama
// ------------------------------------------------------------
void updateLampu() {
  switch (modeLampu) {
    case 1:                       // Kota
      setOut(pinKota, true);
      setOut(pinDekat, false);
      break;
    case 2:                       // Kota + Dekat
      setOut(pinKota, true);
      setOut(pinDekat, true);
      break;
    default:                      // 0 = semua mati
      setOut(pinKota, false);
      setOut(pinDekat, false);
      break;
  }
}
