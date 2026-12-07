// ============================================================
//  holder-vixion — lampu + jok + starter, ESP32-C3 (Vixion)
//
//  Tiga input (sama seperti Ninja): Kota 0 | Dekat 1 | Jauh 3
//  Dashboard hanya punya 3 tombol: Kota, Dekat, Jauh.
//
//  Aturan tombol Pass beam (GPIO3, momentary tekan-tahan):
//    - Kota OFF & Dekat OFF : tahan < holdStarterMs = jok terbuka
//                             tahan >= holdStarterMs = starter
//    - Kota/Dekat menyala   : high switch atau pass beam = lampu jauh ON
//                             konstan (tidak berkedip)
//    - Senja saja           : high switch = lampu jauh ON konstan
//  GPIO3 dipakai bersama oleh high switch (latching) dan trigger pass beam
//  (momentary). Satu pin digital tidak bisa membedakan keduanya; keduanya
//  diperlakukan sama untuk lampu jauh. Indikator Pass beam di web berkedip
//  saat pin aktif. Saat semua lampu mati, pin yang sama memicu jok/starter.
//
//  Kota & Dekat bisa dari saklar fisik (level) atau perintah dashboard
//  (toggle). Dekat ON otomatis menyalakan Kota.
//
//  Kendali jarak jauh lewat MQTT (TLS ke broker EMQX):
//    - state / config / status (retained)
//    - config/set untuk mengubah setelan
//    - cmd: kota/dekat/jauh 0..1, mode 0..2 (kompat), wifi 0..60 menit
//  Relay dan pin TIDAK bisa diubah lewat MQTT.
//
//  ------------------------------------------------------------------
//  PENTING — ini board 3,3 V, BUKAN 12 V:
//    Semua OUTPUT lewat modul relay 5 V (opto-isolated). Jangan pernah
//    menyambung kabel 12 V langsung ke pin GPIO.
//    INPUT diasumsikan saklar yang memutus ke GND (INPUT_PULLUP).
//  ------------------------------------------------------------------
//
//  Pemetaan pin — lihat src/Pins.h
//    INPUT        : Kota 0 | Dekat 1 | Jauh 3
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
//  State lampu
//  v*  = perintah dashboard (toggle / tekan-tahan)
//  p*  = level saklar fisik di motor (aktif LOW)
// ------------------------------------------------------------
bool vKota  = false;
bool vDekat = false;
bool vJauhSwitch = false;  // switch lampu jauh (toggle dari web)
bool vPass  = false;       // trigger pass beam (tekan-tahan dari web)

bool gKota  = false;   // state gabungan terakhir (untuk snapshot)
bool gDekat = false;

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

Tombol tbKota  = { pinInKota, HIGH, HIGH, 0, false, false };
Tombol tbDekat = { pinInDekat, HIGH, HIGH, 0, false, false };
Tombol tbJauh  = { pinInJauh, HIGH, HIGH, 0, false, false };

// ------------------------------------------------------------
//  State starter
// ------------------------------------------------------------
bool          starterOn        = false;  // relay starter sedang aktif
bool          starterThisPress = false;  // starter sudah dipakai di tekanan ini
unsigned long starterCooldown  = 0;      // millis() terkecil untuk starter lagi

// ------------------------------------------------------------
//  State tekan-tahan jauh + kedip
// ------------------------------------------------------------
bool          jauhHeldLast = false;
unsigned long jauhStart    = 0;          // millis() saat jauh mulai ditekan
unsigned long jokPulseEnd  = 0;          // millis() akhir pulsa jok (1 detik)
bool          jauhBlink    = false;
unsigned long lastBlink    = 0;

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
void handleLights();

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

  s.mode = (uint8_t)(gDekat ? 2 : (gKota ? 1 : 0));
  s.start = starterOn;

  s.inFuel = (digitalRead(pinInKota) == LOW);
  s.inHigh = (digitalRead(pinInDekat) == LOW);
  s.inBeam = (digitalRead(pinInJauh) == LOW);

  s.swKota  = vKota;
  s.swDekat = vDekat;
  s.swJauh  = vJauhSwitch;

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
    // Kompatibilitas: mode 0/1/2 -> kota / dekat.
    vKota  = (value >= 1);
    vDekat = (value >= 2);
    handleLights();
    publishStateNow();
    Serial.printf("[MQTT] cmd mode=%d\n", value);
    return;
  }

  if (strcmp(cmd, "kota") == 0 || strcmp(cmd, "dekat") == 0 ||
      strcmp(cmd, "jauh") == 0) {
    const bool on = (value != 0);
    if (strcmp(cmd, "kota") == 0) {
      vKota = on;
    } else if (strcmp(cmd, "dekat") == 0) {
      vDekat = on;
      if (on) vKota = true;   // dekat tidak pernah tanpa kota
    } else {
      vJauhSwitch = on;       // switch lampu jauh (bukan trigger)
    }
    handleLights();
    publishStateNow();
    Serial.printf("[MQTT] cmd %s=%d\n", cmd, value);
    return;
  }

  if (strcmp(cmd, "pass") == 0) {
    vPass = (value != 0);
    if (!vPass) {
      jauhHeldLast = false;   // lepas: reset timing tekan-tahan
      matikanStarter("pass beam dilepas");
    }
    handleLights();
    publishStateNow();
    Serial.printf("[MQTT] cmd pass=%d\n", value);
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

  initTombol(tbKota);
  initTombol(tbDekat);
  initTombol(tbJauh);

  // Muat setelan dari NVS (magic + versi menjaga data rusak).
  S = settingsLoad();

  // Pastikan state awal benar-benar konsisten
  vKota  = false;
  vDekat = false;
  vJauhSwitch = false;
  vPass  = false;
  gKota  = false;
  gDekat = false;
  handleLights();
  setOut(pinJauh, false);
  setOut(pinJok, false);
  setOut(pinStarter, false);
  starterOn = false;
  starterThisPress = false;
  jauhBlink = false;
  jauhHeldLast = false;
  jokPulseEnd = 0;

  Serial.println(F("=============================="));
  Serial.println(F("  HOLDER-VIXION MQTT - ESP32-C3"));
  Serial.printf("  dev=%s broker=%s:%d tls=%s\n", DEVICE_ID, MQTT_HOST,
                MQTT_PORT, MQTT_TLS_INSECURE ? "insecure" : "ca");
  Serial.println(F("  Kota 0 | Dekat 1 | Jauh 3"));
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
  // Baca saklar lebih dulu supaya keputusan koneksi memakai state terbaru.
  handleLights();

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
        !(digitalRead(pinInJauh) == LOW || starterOn);
    netLoop(now, allowConnect);

    if (netTakeConnectedFlag()) {
      publishConfig();
      publishStateNow();
    }

    publishStateIfNeeded();
  }
}

// ------------------------------------------------------------
//  Logika lampu Vixion (3 tombol: Kota / Dekat / Jauh)
// ------------------------------------------------------------
void handleLights() {
  bacaTombol(tbKota);
  bacaTombol(tbDekat);
  bacaTombol(tbJauh);

  const bool pKota  = (digitalRead(pinInKota) == LOW);
  const bool pDekat = (digitalRead(pinInDekat) == LOW);
  const bool pJauh  = (digitalRead(pinInJauh) == LOW);

  // Dekat tidak pernah menyala tanpa Kota.
  gDekat = (pDekat || vDekat);
  gKota  = (pKota || vKota || gDekat);

  const bool jauhPressed = pJauh || vPass;
  const uint32_t now = millis();
  const bool jauhPressEdge = jauhPressed && !jauhHeldLast;

  // Transisi tekan / lepas GPIO3 (high switch / pass beam).
  if (jauhPressEdge) {
    jauhStart        = now;
    starterThisPress = false;
    jauhBlink        = false;
  }
  if (!jauhPressed && jauhHeldLast) {
    matikanStarter("tombol jauh dilepas");
    starterThisPress = false;
    jauhBlink        = false;
    Serial.println(F("[MOTOR] jauh dilepas"));
  }
  jauhHeldLast = jauhPressed;

  const uint32_t held = jauhPressed ? (now - jauhStart) : 0;

  // Starter hanya boleh di kondisi semua lampu mati.
  if (starterOn && (gKota || gDekat)) {
    matikanStarter("lampu dinyalakan");
  }

  bool jokOn    = false;
  bool dekatOut = gDekat;
  bool jauhOut  = false;

  if (!gKota && !gDekat) {
    // Semua lampu mati: sekali tekan = pulsa jok 1 detik,
    // tahan >= holdStarterMs = starter (pulsa jok dibatalkan).
    if (jauhPressed && !starterThisPress && !starterOn &&
        held >= S.holdStarterMs && siapStarter()) {
      starterThisPress = true;
      starterOn        = true;
      jokPulseEnd      = 0;
      setOut(pinStarter, true);
      Serial.println(F("[MOTOR] starter ON"));
    }
    if (jauhPressEdge && !starterThisPress && !starterOn) {
      jokPulseEnd = now + JOK_PULSE_MS;
      Serial.println(F("[MOTOR] jok pulsa 1 detik"));
    }
    jokOn = !starterOn && (int32_t)(jokPulseEnd - now) > 0;
  } else {
    // Lampu menyala (Kota dan/atau Dekat): lampu jauh menyala konstan.
    // GPIO3 dipakai bersama high switch dan pass beam, jadi keduanya
    // diperlakukan sama: menekan salah satunya = lampu jauh ON.
    jauhBlink = false;
    jauhOut  = vJauhSwitch || jauhPressed;
  }
  if (gKota || gDekat) jokPulseEnd = 0;

  setOut(pinKota, gKota);
  setOut(pinDekat, dekatOut);
  setOut(pinJauh, jauhOut);
  setOut(pinJok, jokOn);
}
