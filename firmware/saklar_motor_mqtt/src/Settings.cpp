#include "Settings.h"

#include <Preferences.h>

namespace {

constexpr const char *NVS_NAMESPACE   = "motor";
constexpr uint32_t     SETTINGS_MAGIC = 0x4D4F5452UL;  // "MOTR"
constexpr uint16_t     SETTINGS_VERSION = 1;

uint16_t clampU16(uint16_t value, uint16_t lo, uint16_t hi) {
  if (value < lo) return lo;
  if (value > hi) return hi;
  return value;
}

}  // namespace

Settings settingsDefaults() {
  return Settings{};
}

Settings settingsLoad() {
  const Settings defaults = settingsDefaults();

  Preferences prefs;
  if (!prefs.begin(NVS_NAMESPACE, true)) {
    return defaults;
  }

  const uint32_t magic   = prefs.getUInt("magic", 0);
  const uint16_t version = prefs.getUShort("ver", 0);
  if (magic != SETTINGS_MAGIC || version != SETTINGS_VERSION) {
    prefs.end();
    return defaults;
  }

  Settings s;
  s.debounceMs        = prefs.getUShort("debounce", defaults.debounceMs);
  s.holdStarterMs     = prefs.getUShort("holdStart", defaults.holdStarterMs);
  s.starterCooldownMs = prefs.getUShort("startCool", defaults.starterCooldownMs);
  s.blinkMs           = prefs.getUShort("blink", defaults.blinkMs);
  s.highOverrideBeam       = prefs.getBool("highOvr", defaults.highOverrideBeam);
  s.jokBlockDuringStarter  = prefs.getBool("jokBlock", defaults.jokBlockDuringStarter);
  prefs.end();

  return sanitize(s);
}

void settingsSave(const Settings &settings) {
  const Settings s = sanitize(settings);

  Preferences prefs;
  if (!prefs.begin(NVS_NAMESPACE, false)) {
    return;
  }

  prefs.putUInt("magic", SETTINGS_MAGIC);
  prefs.putUShort("ver", SETTINGS_VERSION);
  prefs.putUShort("debounce", s.debounceMs);
  prefs.putUShort("holdStart", s.holdStarterMs);
  prefs.putUShort("startCool", s.starterCooldownMs);
  prefs.putUShort("blink", s.blinkMs);
  prefs.putBool("highOvr", s.highOverrideBeam);
  prefs.putBool("jokBlock", s.jokBlockDuringStarter);
  prefs.end();
}

Settings sanitize(Settings s) {
  s.debounceMs        = clampU16(s.debounceMs, MIN_DEBOUNCE_MS, MAX_DEBOUNCE_MS);
  s.holdStarterMs     = clampU16(s.holdStarterMs, MIN_HOLD_STARTER_MS, MAX_HOLD_STARTER_MS);
  s.starterCooldownMs = clampU16(s.starterCooldownMs, MIN_STARTER_COOLDOWN_MS, MAX_STARTER_COOLDOWN_MS);
  s.blinkMs           = clampU16(s.blinkMs, MIN_BLINK_MS, MAX_BLINK_MS);
  return s;
}
