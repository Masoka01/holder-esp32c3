// ============================================================
//  holder-vixion — lampu + jok + starter, ESP32-C3 (Vixion)
//
//  Tiga input (sama seperti Ninja): Kota 0 | Dekat 1 | Jauh 3
//  Dashboard hanya punya 3 tombol: Kota, Dekat, Jauh.
//
//  GPIO3 dipakai dua tombol yang dipisah lewat resistor (dibaca ADC):
//    - Pass beam  : langsung ke GND           -> ~0 mV
//    - High switch: lewat resistor 10k ke GND -> ~800 mV
//    - Idle       : pull-up internal          -> ~3000 mV
//
//  Aturan:
//    - Dekat mati : pass beam = tap -> jok 500 ms, tahan >= holdStarterMs
//      = starter.
//    - Dekat nyala: pass beam = lampu jauh berkedip tiap blinkMs.
//    - High switch: menyalakan lampu jauh tetap; lampu dekat padam.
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
#include <driver/gpio.h>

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

// ------------------------------------------------------------
//  GPIO3: dua tombol dibedakan lewat level tegangan (ADC).
//  Hasil ukur board:
//    - High switch : ~0,8 V (lewat resistor)
//    - Pass beam   : ~1,5 V (lewat resistor, nilai berbeda)
//    - Idle        : ~3,0 V (pull-up internal)
// ------------------------------------------------------------
constexpr uint16_t G3_PASS_LOW_MAX_MV = 300;   // pass yang langsung GND
constexpr uint16_t G3_FAR_MIN_MV      = 350;   // high switch (~0,8 V)
constexpr uint16_t G3_PASS_MIN_MV     = 1150;  // pass beam (~1,5 V)
constexpr uint16_t G3_IDLE_MIN_MV     = 2300;
constexpr uint8_t  G3_SAMPLES         = 8;
// Batas aman: starter tidak boleh menyala terus kalau tombol macet/latching.
constexpr uint32_t STARTER_MAX_MS = 4000;

enum Gpio3Level : uint8_t { G3_IDLE, G3_PASS, G3_FAR };

Gpio3Level g3Level    = G3_IDLE;  // level stabil setelah debounce
Gpio3Level g3RawLevel = G3_IDLE;  // level sampel terakhir
uint32_t   g3RawSince = 0;
uint16_t   g3Mv       = 0;
bool       pPass      = false;    // pass beam ditekan (level 0 V)
bool       pHigh      = false;    // high switch aktif (level ~0,6 V)
bool       g3SawIdle  = false;    // pengaman: jangan picu jok sebelum idle terbaca

// ------------------------------------------------------------
//  State starter
// ------------------------------------------------------------
bool          starterOn        = false;  // relay starter sedang aktif
bool          starterThisPress = false;  // starter sudah dipakai di tekanan ini
unsigned long starterCooldown  = 0;      // millis() terkecil untuk starter lagi

// ------------------------------------------------------------
//  State tekan-tahan jauh + kedip
// ------------------------------------------------------------
bool          passHeldLast = false;
unsigned long passStart    = 0;          // millis() saat pass beam mulai ditekan
unsigned long jokPulseEnd  = 0;          // millis() akhir pulsa jok (500 ms)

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

// ------------------------------------------------------------
//  Pemilihan jalur data: USB (monitor lokal, cepat) atau WiFi.
// ------------------------------------------------------------
bool     usbDecided = false;             // true setelah jalur ditentukan
bool     usbMode    = false;             // true = mode USB (tanpa WiFi)
bool     usbHostWas = false;             // host USB terdeteksi sebelumnya
uint32_t lastHandshakeMs = 0;            // millis() handshake H terakhir
uint32_t lastUsbMs  = 0;                 // millis() baris S terakhir
uint32_t lastUsbFp  = 0xFFFFFFFFUL;      // fingerprint baris S terakhir

// ============================================================
//  Prototipe
// ============================================================
void setOut(int pin, bool on);
void initOutput(int pin);
void initTombol(Tombol &t);
void bacaTombol(Tombol &t);
void updateGpio3();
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
void emitSerialState(const StateSnapshot &s);
void usbProtoLoop(uint32_t now);
void printBootBanner();

void handleConfigSet(const uint8_t *payload, unsigned int length);
void handleCmd(const uint8_t *payload, unsigned int length);
void onNetMessage(const char *topic, const uint8_t *payload,
                  unsigned int length);

// ============================================================
//  Helper relay
// ============================================================
// Kanal relay lampu jauh memakai kontak NO: relay diberi sinyal = lampu nyala.
// (Sebelumnya sempat dibalik karena pembacaan idle ADC salah; setelah pull-up
// diperbaiki, polaritas normal ini yang benar.)
#define RELAY_JAUH_INVERTED 0

void setOut(int pin, bool on) {
  bool logical = on;
#if RELAY_JAUH_INVERTED
  if (pin == pinJauh) logical = !logical;
#endif
#if RELAY_ACTIVE_LOW
  digitalWrite(pin, logical ? LOW : HIGH);
#else
  digitalWrite(pin, logical ? HIGH : LOW);
#endif
}

// Baca kembali level logika output (read-only, untuk payload state).
bool outState(int pin) {
#if RELAY_ACTIVE_LOW
  bool on = digitalRead(pin) == LOW;
#else
  bool on = digitalRead(pin) == HIGH;
#endif
#if RELAY_JAUH_INVERTED
  if (pin == pinJauh) on = !on;
#endif
  return on;
}

// Tulis level "mati" SEBELUM pin jadi OUTPUT supaya relay tidak
// menyentak saat boot.
void initOutput(int pin) {
  bool off = false;
#if RELAY_JAUH_INVERTED
  if (pin == pinJauh) off = !off;
#endif
#if RELAY_ACTIVE_LOW
  digitalWrite(pin, off ? LOW : HIGH);
#else
  digitalWrite(pin, off ? HIGH : LOW);
#endif
  pinMode(pin, OUTPUT);
  setOut(pin, false);
}

// Klasifikasi level GPIO3. Zona abu-abu mempertahankan level sebelumnya
// supaya pembacaan tidak berkedip di batas ambang.
Gpio3Level klasifikasiG3(uint16_t mv, Gpio3Level prev) {
  if (mv >= G3_IDLE_MIN_MV) return G3_IDLE;      // idle ~3,0 V
  if (mv >= G3_PASS_MIN_MV) return G3_PASS;      // pass beam ~1,5 V
  if (mv >= G3_FAR_MIN_MV) return G3_FAR;        // high switch ~0,8 V
  if (mv <= G3_PASS_LOW_MAX_MV) return G3_PASS;  // pass yang langsung GND
  return prev;                                   // zona abu-abu
}

uint16_t bacaG3Mv() {
  uint32_t sum = 0;
  for (uint8_t i = 0; i < G3_SAMPLES; i++) {
    sum += analogReadMilliVolts(pinInJauh);
  }
  return (uint16_t)(sum / G3_SAMPLES);
}

void updateGpio3() {
  // ADC oneshot mematikan pull-up internal saat inisialisasi channel.
  // Nyalakan ulang supaya idle benar-benar terangkat (~3,3 V), bukan
  // mengambang di ~0,3 V yang terbaca sebagai high switch.
  gpio_pullup_en((gpio_num_t)pinInJauh);
  g3Mv = bacaG3Mv();
  gpio_pullup_en((gpio_num_t)pinInJauh);
  const Gpio3Level level = klasifikasiG3(g3Mv, g3Level);
  const uint32_t now = millis();

  if (level != g3RawLevel) {
    g3RawLevel = level;
    g3RawSince = now;
  }

  if (g3RawLevel != g3Level && (now - g3RawSince) >= DEBOUNCE_MS) {
    g3Level = g3RawLevel;
    if (!usbMode) {
      Serial.printf("[BTN] gpio3 %s (%u mV)\n",
                    g3Level == G3_PASS ? "PASS BEAM"
                    : g3Level == G3_FAR ? "HIGH"
                                        : "idle",
                    (unsigned)g3Mv);
    }
  }

  if (g3Level == G3_IDLE) g3SawIdle = true;
  // Kalau pull-up tidak terbaca (mis. pin mengambang di 0 V), jangan pernah
  // menganggap pass beam ditekan sampai idle benar-benar terlihat sekali.
  pPass = g3SawIdle && (g3Level == G3_PASS);
  pHigh = (g3Level == G3_FAR);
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
  if (!usbMode) Serial.printf("[MOTOR] starter OFF (%s)\n", alasan);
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
  s.inBeam = pPass;   // pass beam (level 0 V)
  s.inFar  = pHigh;   // high switch (level lewat resistor)
  s.adcMv  = g3Mv;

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
  fp |= (uint32_t)s.inFar << 11;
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
// ------------------------------------------------------------
//  Mode USB: stream state ke monitor serial lokal (esp32-test).
//  Format 14 field, sama seperti parser esp32-test (profil Vixion):
//  S,<kota>,<pass>,<high>,<seinL>,<seinR>,<bel>,
//    <oKota>,<oDekat>,<oJauh>,<oStarter>,<oJok>,<oSeinR>,<oBel>
// ------------------------------------------------------------
void emitSerialState(const StateSnapshot &s) {
  char buf[96];
  snprintf(buf, sizeof(buf), "S,%d,%d,%d,0,0,0,%d,%d,%d,%d,%d,0,0",
           s.inFuel ? 1 : 0, s.inBeam ? 1 : 0, s.inFar ? 1 : 0,
           s.outKota ? 1 : 0, s.outDekat ? 1 : 0, s.outJauh ? 1 : 0,
           s.outStarter ? 1 : 0, s.outJok ? 1 : 0);
  Serial.println(buf);
}

void usbProtoLoop(uint32_t now) {
  const bool host = Serial.isPlugged() || Serial.isConnected();
  if (!host) {
    usbHostWas = false;
    return;
  }
  // Handshake periodik: app yang (re)connect kapan pun selalu dapat nama firmware.
  if (!usbHostWas || (now - lastHandshakeMs) >= USB_HANDSHAKE_MS) {
    Serial.println(F("H,v1,holder-vixion"));
    lastHandshakeMs = now;
    lastUsbFp = 0xFFFFFFFFUL;  // paksa baris S berikutnya terkirim
  }
  usbHostWas = true;

  StateSnapshot s;
  buildStateSnapshot(s);
  const uint32_t fp = stateFingerprint(s);
  if (fp != lastUsbFp || (now - lastUsbMs) >= USB_STREAM_MS) {
    lastUsbFp = fp;
    lastUsbMs = now;
    emitSerialState(s);
  }
}

void printBootBanner() {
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
}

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

  // GPIO3 dibaca sebagai ADC (pass beam vs high switch).
  analogReadResolution(12);
  analogSetAttenuation(ADC_11db);
  pinMode(pinInJauh, INPUT_PULLUP);
  updateGpio3();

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
  passHeldLast = false;
  jokPulseEnd = 0;

  // Jalur data (USB vs WiFi) ditentukan di loop() setelah menunggu host USB.
  wifiUntil = 0;
}

// ============================================================
void loop() {
  // Baca saklar lebih dulu supaya keputusan koneksi memakai state terbaru.
  handleLights();

  const uint32_t now = millis();

  // Tentukan jalur data sekali di awal:
  //   - Host USB terdeteksi -> mode USB (stream cepat, tanpa WiFi).
  //   - Lewat USB_WAIT_MS    -> mode WiFi/MQTT seperti biasa.
  if (!usbDecided) {
    if (Serial.isPlugged() || Serial.isConnected()) {
      usbDecided = true;
      usbMode    = true;
      // usbProtoLoop akan mengirim handshake pada iterasi ini juga.
    } else if ((int32_t)(now - USB_WAIT_MS) >= 0) {
      usbDecided = true;
      usbMode    = false;
      printBootBanner();
      netSetMessageHandler(onNetMessage);
      netBegin();
      wifiOn    = true;
      wifiUntil = now + WIFI_WINDOW_MS;
    }
  }

  // Masih menunggu host USB: motor tetap responsif, radio belum dinyalakan.
  if (!usbDecided) return;

  if (usbMode) {
    usbProtoLoop(now);
    return;
  }

  // ---- Mode WiFi/MQTT ----
  // Jendela WiFi habis: putuskan MQTT, matikan radio. Logika lokal tetap.
  if (wifiOn && (int32_t)(now - wifiUntil) >= 0) {
    netStop();
    wifiOn = false;
    Serial.println(F("[NET] wifi dimatikan (jendela 10 menit habis)"));
  }

  // Saat radio off jangan sentuh WiFi/MQTT sama sekali.
  if (wifiOn) {
    // Jangan kunci koneksi MQTT hanya karena pass beam terbaca; cukup saat
    // starter sedang aktif. Supaya board tetap bisa dipantau/dirawat.
    const bool allowConnect = !starterOn;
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
  updateGpio3();  // GPIO3: pass beam (0 V) vs high switch (~0,6 V)

  const bool pKota  = (digitalRead(pinInKota) == LOW);
  const bool pDekat = (digitalRead(pinInDekat) == LOW);

  // Dekat tidak pernah menyala tanpa Kota.
  gDekat = (pDekat || vDekat);
  gKota  = (pKota || vKota || gDekat);

  const bool passPressed = pPass || vPass;  // hanya pass beam
  const uint32_t now = millis();
  const bool passPressEdge = passPressed && !passHeldLast;

  // Transisi tekan / lepas pass beam.
  if (passPressEdge) {
    passStart        = now;
    starterThisPress = false;
  }
  if (!passPressed && passHeldLast) {
    matikanStarter("pass beam dilepas");
    starterThisPress = false;
    if (!usbMode) Serial.println(F("[MOTOR] pass dilepas"));
  }
  passHeldLast = passPressed;

  const uint32_t held = passPressed ? (now - passStart) : 0;

  // Pass beam punya dua fungsi tergantung lampu Dekat:
  //   - Dekat mati : tap = jok 500 ms, tahan >= holdStarterMs = starter.
  //   - Dekat nyala: pass beam biasa, lampu jauh berkedip tiap S.blinkMs.
  const bool modeJok = !gDekat;

  // Kalau lampu Dekat dinyalakan saat starter masih aktif, hentikan starter.
  if (starterOn && gDekat) {
    matikanStarter("lampu dekat dinyalakan");
  }

  bool jokOn    = false;
  bool dekatOut = gDekat;

  if (modeJok) {
    if (starterOn && held >= STARTER_MAX_MS) {
      starterThisPress = true;  // jangan ulang sampai tombol dilepas
      matikanStarter("batas waktu starter");
    }
    if (passPressed && !starterThisPress && !starterOn &&
        held >= S.holdStarterMs && siapStarter()) {
      starterThisPress = true;
      starterOn        = true;
      jokPulseEnd      = 0;
      setOut(pinStarter, true);
      if (!usbMode) Serial.println(F("[MOTOR] starter ON"));
    }
    if (passPressEdge && !starterThisPress && !starterOn) {
      jokPulseEnd = now + JOK_PULSE_MS;
      if (!usbMode) Serial.println(F("[MOTOR] jok pulsa 500 ms"));
    }
    jokOn = !starterOn && (int32_t)(jokPulseEnd - now) > 0;
  } else {
    jokPulseEnd = 0;
  }

  // Lampu jauh: high switch / switch web = nyala tetap. Saat Dekat nyala,
  // pass beam membuat lampu jauh berkedip (passing flash).
  const bool farSteady = pHigh || (vJauhSwitch && gDekat);
  bool passBlink = false;
  if (gDekat && passPressed && !farSteady) {
    const uint32_t interval = S.blinkMs > 0 ? S.blinkMs : DEFAULT_BLINK_MS;
    passBlink = (((now - passStart) / interval) % 2) == 0;
  }
  const bool jauhOut = farSteady || passBlink;

  // Saat jauh nyala tetap (high switch), dekat padam. Saat hanya kedip pass
  // beam, dekat tetap menyala.
  dekatOut = dekatOut && !farSteady;

  setOut(pinKota, gKota);
  setOut(pinDekat, dekatOut);
  setOut(pinJauh, jauhOut);
  setOut(pinJok, jokOn);
}
