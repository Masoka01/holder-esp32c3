#include "Protocol.h"

#include <ArduinoJson.h>

#include <stdio.h>
#include <string.h>

#include "Config.h"

namespace {

void fillConfigObject(JsonObject obj, const Settings &s) {
  obj["v"] = 1;
  obj["holdStarterMs"]     = s.holdStarterMs;
  obj["starterCooldownMs"] = s.starterCooldownMs;
  obj["blinkMs"]           = s.blinkMs;
  obj["highOverrideBeam"]  = s.highOverrideBeam;
  obj["jokBlockDuringStarter"] = s.jokBlockDuringStarter;
}

size_t serializeChecked(JsonDocument &doc, char *out, size_t outSize) {
  const size_t needed = measureJson(doc);
  if (needed + 1 > outSize) {
    return 0;
  }
  return serializeJson(doc, out, outSize);
}

void setError(char *out, size_t outSize, const char *message) {
  if (out != nullptr && outSize > 0) {
    snprintf(out, outSize, "%s", message);
  }
}

void copyRid(JsonObjectConst root, char *rid, size_t ridSize) {
  if (rid == nullptr || ridSize == 0) return;
  rid[0] = '\0';
  const char *value = root["rid"].as<const char *>();
  if (value != nullptr) {
    snprintf(rid, ridSize, "%.*s", (int)(ridSize - 1), value);
  }
}

bool readU16(JsonObjectConst root, const char *key, uint16_t &target,
             char *error, size_t errorSize) {
  JsonVariantConst v = root[key];
  if (v.isNull()) return true;  // tidak ada di patch

  if (!v.is<int>()) {
    char msg[48];
    snprintf(msg, sizeof(msg), "%s harus angka", key);
    setError(error, errorSize, msg);
    return false;
  }

  const int value = v.as<int>();
  if (value < 0) {
    char msg[48];
    snprintf(msg, sizeof(msg), "%s tidak boleh negatif", key);
    setError(error, errorSize, msg);
    return false;
  }
  target = (uint16_t)(value > 65535 ? 65535 : value);
  return true;
}

bool readBool(JsonObjectConst root, const char *key, bool &target,
              char *error, size_t errorSize) {
  JsonVariantConst v = root[key];
  if (v.isNull()) return true;  // tidak ada di patch

  if (!v.is<bool>()) {
    char msg[48];
    snprintf(msg, sizeof(msg), "%s harus boolean", key);
    setError(error, errorSize, msg);
    return false;
  }
  target = v.as<bool>();
  return true;
}

}  // namespace

size_t protocolBuildState(char *out, size_t outSize, const StateSnapshot &s) {
  JsonDocument doc;
  doc["v"]     = 1;
  doc["up"]    = s.up;
  doc["rssi"]  = s.rssi;
  doc["wifiS"] = s.wifiSec;
  doc["mode"]  = s.mode;
  doc["start"] = s.start ? 1 : 0;
  doc["adc"]   = s.adcMv;

  JsonObject in = doc["in"].to<JsonObject>();
  in["fuel"] = s.inFuel ? 1 : 0;
  in["high"] = s.inHigh ? 1 : 0;
  in["beam"] = s.inBeam ? 1 : 0;
  in["far"]  = s.inFar ? 1 : 0;

  JsonObject sw = doc["sw"].to<JsonObject>();
  sw["kota"]  = s.swKota ? 1 : 0;
  sw["dekat"] = s.swDekat ? 1 : 0;
  sw["jauh"]  = s.swJauh ? 1 : 0;

  JsonObject outObj = doc["out"].to<JsonObject>();
  outObj["kota"]    = s.outKota ? 1 : 0;
  outObj["dekat"]   = s.outDekat ? 1 : 0;
  outObj["jauh"]    = s.outJauh ? 1 : 0;
  outObj["jok"]     = s.outJok ? 1 : 0;
  outObj["starter"] = s.outStarter ? 1 : 0;

  return serializeChecked(doc, out, outSize);
}

size_t protocolBuildConfig(char *out, size_t outSize, const Settings &s) {
  JsonDocument doc;
  fillConfigObject(doc.to<JsonObject>(), s);
  return serializeChecked(doc, out, outSize);
}

size_t protocolBuildAckOk(char *out, size_t outSize, const char *rid,
                          const Settings &s) {
  JsonDocument doc;
  doc["rid"] = (rid != nullptr) ? rid : "";
  doc["ok"]  = true;
  fillConfigObject(doc["config"].to<JsonObject>(), s);
  return serializeChecked(doc, out, outSize);
}

size_t protocolBuildAckError(char *out, size_t outSize, const char *rid,
                             const char *error) {
  JsonDocument doc;
  doc["rid"]   = (rid != nullptr) ? rid : "";
  doc["ok"]    = false;
  doc["error"] = (error != nullptr && error[0] != '\0') ? error : "unknown";
  return serializeChecked(doc, out, outSize);
}

bool protocolParseConfigPatch(const char *payload, size_t len, Settings &s,
                              char *rid, size_t ridSize,
                              char *error, size_t errorSize) {
  if (rid != nullptr && ridSize > 0) rid[0] = '\0';
  if (error != nullptr && errorSize > 0) error[0] = '\0';

  JsonDocument doc;
  const DeserializationError err = deserializeJson(doc, payload, len);
  if (err) {
    setError(error, errorSize, "json tidak valid");
    return false;
  }
  if (!doc.is<JsonObjectConst>()) {
    setError(error, errorSize, "root bukan objek");
    return false;
  }

  JsonObjectConst root = doc.as<JsonObjectConst>();
  copyRid(root, rid, ridSize);

  if (!readU16(root, "holdStarterMs", s.holdStarterMs, error, errorSize)) return false;
  if (!readU16(root, "starterCooldownMs", s.starterCooldownMs, error, errorSize)) return false;
  if (!readU16(root, "blinkMs", s.blinkMs, error, errorSize)) return false;
  if (!readBool(root, "highOverrideBeam", s.highOverrideBeam, error, errorSize)) return false;
  if (!readBool(root, "jokBlockDuringStarter", s.jokBlockDuringStarter, error, errorSize)) return false;

  s = sanitize(s);
  return true;
}

bool protocolParseCmd(const char *payload, size_t len, char *cmd, size_t cmdSize,
                      int &value) {
  JsonDocument doc;
  if (deserializeJson(doc, payload, len)) return false;
  if (!doc.is<JsonObjectConst>()) return false;

  JsonObjectConst root = doc.as<JsonObjectConst>();
  const char *name = root["cmd"].as<const char *>();
  if (name == nullptr) return false;

  JsonVariantConst v = root["value"];
  if (!v.is<int>()) return false;

  const int val = v.as<int>();

  if (strcmp(name, "mode") == 0) {
    if (val < 0 || val > 2) return false;
  } else if (strcmp(name, "kota") == 0 || strcmp(name, "dekat") == 0 ||
             strcmp(name, "jauh") == 0 || strcmp(name, "pass") == 0) {
    if (val < 0 || val > 1) return false;
  } else if (strcmp(name, "wifi") == 0) {
    if (val < 0 || val > WIFI_EXTEND_MAX_MIN) return false;
  } else {
    return false;  // perintah lain diabaikan
  }

  if (cmd != nullptr && cmdSize > 0) {
    snprintf(cmd, cmdSize, "%s", name);
  }
  value = val;
  return true;
}
