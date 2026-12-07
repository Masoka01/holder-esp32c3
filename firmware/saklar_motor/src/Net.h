#pragma once

#include <Arduino.h>

// Handler pesan MQTT. Payload TIDAK dijamin null-terminated; gunakan length.
using NetMessageHandler = void (*)(const char *topic, const uint8_t *payload,
                                   unsigned int length);

void netBegin();
void netLoop(uint32_t nowMs, bool allowConnect);

// Nyalakan STA lalu segera coba reconnect (reset state internal).
void netStart();

// Publish "offline" (retained), putuskan MQTT, lalu matikan radio.
void netStop();

// true selama radio WiFi menyala.
bool netRadioOn();

bool netMqttConnected();

// true sekali setiap kali koneksi MQTT baru berhasil (publish config/state).
bool netTakeConnectedFlag();

void netSetMessageHandler(NetMessageHandler handler);

bool netPublish(const char *topic, const char *payload, bool retained);
