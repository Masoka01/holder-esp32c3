#include "Net.h"

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>

#include <stdio.h>

#include "Config.h"

namespace {

WiFiClientSecure tlsClient;
PubSubClient     mqtt(tlsClient);

char clientId[32];

NetMessageHandler handler = nullptr;

bool     justConnected   = false;
bool     radioOn         = true;
bool     wifiWasUp       = false;
bool     mqttWasUp       = false;
uint32_t lastWifiAttempt = 0;
uint32_t lastMqttAttempt = 0;

void onPubSubMessage(char *topic, uint8_t *payload, unsigned int length) {
  if (handler != nullptr) {
    handler(topic, payload, length);
  }
}

void makeClientId() {
  const uint32_t chip = (uint32_t)ESP.getEfuseMac();
  snprintf(clientId, sizeof(clientId), "vega-%s-%08lx", DEVICE_ID,
           (unsigned long)chip);
}

bool tryConnectMqtt() {
  Serial.printf("[MQTT] connecting %s:%d ...\n", MQTT_HOST, MQTT_PORT);

  const bool ok = mqtt.connect(clientId, DEVICE_USER, DEVICE_PASS, TOPIC_STATUS,
                               1, true, "offline");
  if (!ok) {
    Serial.printf("[MQTT] gagal (state=%d)\n", mqtt.state());
    return false;
  }

  Serial.println(F("[MQTT] connected"));

  // LWT "offline" (retained) sudah didaftarkan saat connect.
  mqtt.publish(TOPIC_STATUS, "online", true);
  mqtt.subscribe(TOPIC_CONFIG_SET, 1);
  mqtt.subscribe(TOPIC_CMD, 1);

  justConnected = true;
  return true;
}

}  // namespace

void netBegin() {
  makeClientId();

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setBufferSize(MQTT_BUFFER_SIZE);
  mqtt.setSocketTimeout(MQTT_SOCKET_TIMEOUT_S);
  mqtt.setCallback(onPubSubMessage);

#if MQTT_TLS_INSECURE
  tlsClient.setInsecure();
#else
  tlsClient.setCACert(MQTT_CA_PEM);
#endif

  netStart();
}

void netStart() {
  radioOn = true;

  // Reset state reconnect internal supaya langsung mencoba.
  wifiWasUp       = false;
  mqttWasUp       = false;
  lastWifiAttempt = millis();
  lastMqttAttempt = millis();

  WiFi.mode(WIFI_STA);
  // Modem sleep membuat paket MQTT masuk bisa tertunda beberapa detik.
  // Radio hanya hidup 10 menit, jadi matikan sleep demi respons kendali.
  WiFi.setSleep(false);
  WiFi.setTxPower(WIFI_TX_POWER);
  WiFi.begin(WIFI_SSID, WIFI_PASS);

  Serial.printf("[NET] wifi mulai ssid=%s\n", WIFI_SSID);
}

void netStop() {
  if (mqtt.connected()) {
    mqtt.publish(TOPIC_STATUS, "offline", true);
    mqtt.disconnect();
  }

  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);

  radioOn = false;
  wifiWasUp = false;
  mqttWasUp = false;
  justConnected = false;
}

bool netRadioOn() {
  return radioOn;
}

void netLoop(uint32_t nowMs, bool allowConnect) {
  if (!radioOn) return;

  if (WiFi.status() != WL_CONNECTED) {
    if (wifiWasUp) {
      wifiWasUp = false;
      mqttWasUp = false;
      Serial.println(F("[NET] wifi terputus"));
    }

    // Jangan tunggu koneksi; cukup minta reconnect secara berkala.
    if (nowMs - lastWifiAttempt >= WIFI_RECONNECT_MS) {
      lastWifiAttempt = nowMs;
      Serial.println(F("[NET] wifi reconnect"));
      WiFi.reconnect();
    }
    return;
  }

  if (!wifiWasUp) {
    wifiWasUp = true;
    Serial.printf("[NET] wifi tersambung ip=%s rssi=%d\n",
                  WiFi.localIP().toString().c_str(), WiFi.RSSI());
  }

  if (!mqtt.connected()) {
    if (mqttWasUp) {
      mqttWasUp = false;
      Serial.println(F("[MQTT] terputus"));
    }

    if (nowMs - lastMqttAttempt >= MQTT_RECONNECT_MS) {
      // Jangan blokir loop saat tombol/starter sedang dipakai.
      if (!allowConnect) {
        return;
      }
      lastMqttAttempt = nowMs;
      if (!tryConnectMqtt()) {
        return;
      }
    } else {
      return;
    }
  }

  if (!mqttWasUp) {
    mqttWasUp = true;
  }
  mqtt.loop();
}

bool netMqttConnected() {
  return mqtt.connected();
}

bool netTakeConnectedFlag() {
  const bool value = justConnected;
  justConnected = false;
  return value;
}

void netSetMessageHandler(NetMessageHandler newHandler) {
  handler = newHandler;
}

bool netPublish(const char *topic, const char *payload, bool retained) {
  if (!mqtt.connected()) {
    return false;
  }
  return mqtt.publish(topic, payload, retained);
}
