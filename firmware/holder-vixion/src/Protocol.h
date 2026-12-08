#pragma once

#include <stddef.h>
#include <stdint.h>

#include "Settings.h"

// Snapshot state untuk payload "state". Tidak mengubah state internal.
struct StateSnapshot {
  uint32_t up   = 0;   // uptime detik
  int      rssi = 0;   // WiFi.RSSI()
  uint32_t wifiSec = 0; // sisa detik jendela WiFi (0 = radio off)
  uint8_t  mode = 0;   // 0..2
  bool     start = false;

  bool inFuel = false;
  bool inHigh = false;
  bool inBeam = false;   // pass beam (GPIO3, level 0 V)
  bool inFar  = false;   // high switch (GPIO3, level lewat resistor)
  uint16_t adcMv = 0;    // tegangan GPIO3 (mV) untuk kalibrasi

  // Saklar yang diperintahkan dashboard (switch), terpisah dari relay.
  bool swKota  = false;
  bool swDekat = false;
  bool swJauh  = false;

  bool outKota    = false;
  bool outDekat   = false;
  bool outJauh    = false;
  bool outJok     = false;
  bool outStarter = false;
};

// ------------------------------------------------------------
//  Builder JSON (retained payload).
//  Mengembalikan 0 jika buffer terlalu kecil.
// ------------------------------------------------------------
size_t protocolBuildState(char *out, size_t outSize, const StateSnapshot &s);
size_t protocolBuildConfig(char *out, size_t outSize, const Settings &s);

// Ack config: {"rid":"...","ok":true,"config":{...}}
size_t protocolBuildAckOk(char *out, size_t outSize, const char *rid,
                          const Settings &s);

// Ack gagal: {"rid":"...","ok":false,"error":"..."}
size_t protocolBuildAckError(char *out, size_t outSize, const char *rid,
                             const char *error);

// ------------------------------------------------------------
//  Parser
// ------------------------------------------------------------
// Terapkan subset field dari TOPIC_CONFIG_SET ke s (lalu sanitize).
// rid selalu diisi ("" jika tidak ada). error diisi saat gagal.
bool protocolParseConfigPatch(const char *payload, size_t len, Settings &s,
                              char *rid, size_t ridSize,
                              char *error, size_t errorSize);

// Menerima {"cmd":"mode","value":0..2}, {"cmd":"kota"|"dekat"|"jauh","value":0..1},
// atau {"cmd":"wifi","value":0..60}.
// cmd diisi nama perintah; false untuk perintah/t nilai yang tidak dikenal.
bool protocolParseCmd(const char *payload, size_t len, char *cmd, size_t cmdSize,
                      int &value);
