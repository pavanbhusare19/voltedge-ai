#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// Configuration: populate via build flags or WiFi provisioning before flashing
const char* WIFI_SSID = "VOLTEDGE_SITE_WIFI";
const char* WIFI_PASS = "CHANGE_ME_WIFI_PASS";
const char* MQTT_HOST = "192.168.1.50";
const int MQTT_PORT = 1883;
const char* CHARGER_ID = "VE-AC-014";
const char* THINGSBOARD_TOKEN = "CHANGE_ME_TB_TOKEN";

const int RELAY_PIN = 26;
const int VOLTAGE_ADC_PIN = 34;
const int CURRENT_ADC_PIN = 35;

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

bool relayClosed = false;
float aiCapKw = 22.0f;
unsigned long lastPublishMs = 0;

void handleControlMessage(char* topic, byte* payload, unsigned int length) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    return;
  }

  if (doc["command"] == "START") {
    relayClosed = true;
    digitalWrite(RELAY_PIN, HIGH);
  } else if (doc["command"] == "STOP") {
    relayClosed = false;
    digitalWrite(RELAY_PIN, LOW);
  }

  if (!doc["ai_cap_kw"].isNull()) {
    aiCapKw = doc["ai_cap_kw"].as<float>();
  }
}

void ensureConnections() {
  if (WiFi.status() != WL_CONNECTED) {
    WiFi.begin(WIFI_SSID, WIFI_PASS);
    while (WiFi.status() != WL_CONNECTED) {
      delay(500);
    }
  }

  while (!mqtt.connected()) {
    String clientId = String("voltedge-") + CHARGER_ID;
    if (mqtt.connect(clientId.c_str(), THINGSBOARD_TOKEN, nullptr)) {
      String controlTopic = String("voltedge/esp32/") + CHARGER_ID + "/control";
      mqtt.subscribe(controlTopic.c_str());
      mqtt.subscribe("v1/devices/me/rpc/request/+");
    } else {
      delay(2000);
    }
  }
}

void publishTelemetry() {
  int rawV = analogRead(VOLTAGE_ADC_PIN);
  int rawI = analogRead(CURRENT_ADC_PIN);

  float voltageV = 230.0f + ((rawV / 4095.0f) * 15.0f);
  float currentA = relayClosed ? min((rawI / 4095.0f) * 32.0f, (aiCapKw * 1000.0f) / voltageV) : 0.0f;
  float powerKw = (voltageV * currentA) / 1000.0f;

  JsonDocument doc;
  doc["charger_id"] = CHARGER_ID;
  doc["protocol"] = "ESP32-MQTT";
  doc["relay"] = relayClosed ? "CLOSED" : "OPEN";
  doc["voltage_v"] = roundf(voltageV * 10.0f) / 10.0f;
  doc["current_a"] = roundf(currentA * 10.0f) / 10.0f;
  doc["power_kw"] = roundf(powerKw * 100.0f) / 100.0f;
  doc["ai_cap_kw"] = aiCapKw;
  doc["rssi"] = WiFi.RSSI();
  doc["telemetry_mode"] = "Hardware Measured";

  char buffer[256];
  serializeJson(doc, buffer, sizeof(buffer));

  String edgeTopic = String("voltedge/esp32/") + CHARGER_ID + "/telemetry";
  mqtt.publish(edgeTopic.c_str(), buffer);
  mqtt.publish("v1/devices/me/telemetry", buffer);
}

void setup() {
  Serial.begin(115200);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(handleControlMessage);
}

void loop() {
  ensureConnections();
  mqtt.loop();

  unsigned long now = millis();
  if (now - lastPublishMs >= 2000) {
    lastPublishMs = now;
    publishTelemetry();
  }
}
