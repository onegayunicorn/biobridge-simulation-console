export const esp32Sketch = String.raw`#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <math.h>
#include <string.h>

/*
 * BioBridge ESP32 MQTT node — SIMULATION-ONLY REFERENCE
 *
 * Board: ESP32 Arduino core 3.x
 * Libraries: PubSubClient 2.8+, ArduinoJson 7.x
 *
 * SIMULATED DATA — NOT A PHYSICAL MEASUREMENT. This sketch generates synthetic
 * I/Q and token events; it does not read EEG/EMG or authorize human testing.
 * CRC-16 detects accidental corruption; it is not authentication. Use TLS,
 * broker ACLs, unique credentials, and an independent hardware neutral path.
 * PubSubClient publishes/subscribes at QoS 0. The software gates below are not
 * a certified safety interlock. Review before changing any authorization flag.
 *
 * Required setup:
 *   1. Replace the Wi-Fi, broker, device, and credential placeholders below.
 *   2. Paste the broker's Root CA certificate into BROKER_ROOT_CA. TLS server
 *      verification stays enabled; do not use setInsecure() for deployment.
 *   3. Keep OUTPUT_PIN at -1 and both authorization flags false for simulation.
 *   4. Install the sketch with Arduino IDE or PlatformIO, then monitor serial.
 */

// ----- Local configuration: never commit real credentials -----
constexpr char WIFI_SSID[] = "REPLACE_WIFI_SSID";
constexpr char WIFI_PASSWORD[] = "REPLACE_WIFI_PASSWORD";
constexpr char MQTT_BROKER[] = "REPLACE_BROKER_HOSTNAME";
constexpr uint16_t MQTT_PORT = 8883;
constexpr char MQTT_USERNAME[] = "REPLACE_MQTT_USERNAME";
constexpr char MQTT_PASSWORD[] = "REPLACE_MQTT_PASSWORD";
constexpr char DEVICE_ID[] = "ESP32_BIOBRIDGE_NODE_A1";

// Paste the CA that signed the broker certificate, including BEGIN/END lines.
constexpr char BROKER_ROOT_CA[] PROGMEM = R"CA(
-----BEGIN CERTIFICATE-----
PASTE_THE_BROKER_ROOT_CA_HERE
-----END CERTIFICATE-----
)CA";

// ----- Fail-closed defaults: software gates only, not physical certification -----
constexpr bool HARDWARE_AUTHORIZED = false;  // SG2
constexpr bool COMMAND_AUTHORIZED = false;   // SG1
constexpr int OUTPUT_PIN = -1;               // Example only: 2; -1 disables output
constexpr bool OUTPUT_NEUTRAL_LEVEL = LOW;

constexpr char TOPIC_IQ[] = "biobridge/v1/telemetry/iq";
constexpr char TOPIC_TOKENS[] = "biobridge/v1/semantic/tokens";
constexpr char TOPIC_CMD[] = "biobridge/v1/control/cmd";
constexpr char TOPIC_STATUS[] = "biobridge/v1/control/status";
constexpr char SIMULATION_LABEL[] = "SIMULATED_DATA_NOT_PHYSICAL_MEASUREMENT";
constexpr char SAFETY_GATE[] = "SG1_SIMULATION_ONLY";
constexpr uint32_t TELEMETRY_INTERVAL_MS = 250;
constexpr uint32_t TOKEN_INTERVAL_MS = 5000;
constexpr uint32_t RECONNECT_INTERVAL_MS = 5000;
constexpr size_t MQTT_BUFFER_SIZE = 1024;
constexpr uint16_t SYNC_MARKER = 0xAA55;
constexpr float SOURCE_DIRECTION_DEGREES = 0.0f;  // Synthetic model input: -90 to +90.

WiFiClientSecure tlsClient;
PubSubClient mqtt(tlsClient);
uint32_t lastConnectAttempt = 0;
uint32_t lastTelemetry = 0;
uint32_t lastToken = 0;
uint8_t tokenSequence = 0;

uint16_t crc16CcittFalse(const uint8_t* data, size_t length) {
  uint16_t crc = 0xFFFF;
  for (size_t i = 0; i < length; ++i) {
    crc ^= static_cast<uint16_t>(data[i]) << 8;
    for (uint8_t bit = 0; bit < 8; ++bit) {
      crc = (crc & 0x8000) ? static_cast<uint16_t>((crc << 1) ^ 0x1021)
                           : static_cast<uint16_t>(crc << 1);
    }
  }
  return crc;
}

void writeU16BE(uint8_t* destination, uint16_t value) {
  destination[0] = static_cast<uint8_t>(value >> 8);
  destination[1] = static_cast<uint8_t>(value & 0xFF);
}

uint16_t readU16BE(const uint8_t* source) {
  return (static_cast<uint16_t>(source[0]) << 8) | source[1];
}

bool buildFrame(uint8_t packetType, uint8_t antennaCount,
                const uint8_t* payload, uint16_t payloadLength,
                uint8_t* output, size_t outputSize, size_t& outputLength) {
  const size_t required = 6 + payloadLength + 2;
  if (output == nullptr || required > outputSize || (payloadLength > 0 && payload == nullptr)) return false;
  writeU16BE(output, SYNC_MARKER);
  output[2] = packetType;
  output[3] = antennaCount;
  writeU16BE(output + 4, payloadLength);
  if (payloadLength > 0) memcpy(output + 6, payload, payloadLength);
  const uint16_t crc = crc16CcittFalse(output, 6 + payloadLength);
  writeU16BE(output + 6 + payloadLength, crc);
  outputLength = required;
  return true;
}

bool verifyFrame(const uint8_t* frame, size_t length, uint8_t expectedType) {
  if (frame == nullptr || length < 8 || readU16BE(frame) != SYNC_MARKER) return false;
  const size_t payloadLength = readU16BE(frame + 4);
  if (length != 6 + payloadLength + 2 || frame[2] != expectedType) return false;
  const uint16_t receivedCrc = readU16BE(frame + 6 + payloadLength);
  return receivedCrc == crc16CcittFalse(frame, 6 + payloadLength);
}

int hexNibble(char value) {
  if (value >= '0' && value <= '9') return value - '0';
  if (value >= 'A' && value <= 'F') return value - 'A' + 10;
  if (value >= 'a' && value <= 'f') return value - 'a' + 10;
  return -1;
}

bool hexToBytes(const char* hex, uint8_t* output, size_t outputSize, size_t& outputLength) {
  outputLength = 0;
  if (hex == nullptr) return false;
  const size_t hexLength = strlen(hex);
  if (hexLength == 0 || hexLength % 2 != 0 || hexLength / 2 > outputSize) return false;
  for (size_t i = 0; i < hexLength; i += 2) {
    const int high = hexNibble(hex[i]);
    const int low = hexNibble(hex[i + 1]);
    if (high < 0 || low < 0) return false;
    output[outputLength++] = static_cast<uint8_t>((high << 4) | low);
  }
  return true;
}

void bytesToHex(const uint8_t* data, size_t length, char* output, size_t outputSize) {
  constexpr char digits[] = "0123456789ABCDEF";
  if (outputSize < length * 2 + 1) { if (outputSize > 0) output[0] = '\0'; return; }
  for (size_t i = 0; i < length; ++i) {
    output[i * 2] = digits[data[i] >> 4];
    output[i * 2 + 1] = digits[data[i] & 0x0F];
  }
  output[length * 2] = '\0';
}

bool publishJson(const char* topic, JsonDocument& document, bool retained = false) {
  char payload[MQTT_BUFFER_SIZE];
  const size_t written = serializeJson(document, payload, sizeof(payload));
  if (written == 0 || written >= sizeof(payload) - 1 || !mqtt.connected()) return false;
  return mqtt.publish(topic, reinterpret_cast<const uint8_t*>(payload), written, retained);
}

void publishStatus(const char* requestId, const char* status, const char* reason) {
  JsonDocument doc;
  doc["schema"] = "biobridge.v1.control-status";
  doc["device_id"] = DEVICE_ID;
  doc["request_id"] = requestId == nullptr ? "" : requestId;
  doc["timestamp_ms"] = millis();
  doc["status"] = status;
  doc["reason"] = reason;
  doc["simulation"] = SIMULATION_LABEL;
  doc["safety_gate"] = SAFETY_GATE;
  publishJson(TOPIC_STATUS, doc);
}

void returnToNeutral() {
  // A separate reviewed circuit must guarantee neutral on reset/power loss.
  if (OUTPUT_PIN >= 0 && HARDWARE_AUTHORIZED) {
    digitalWrite(OUTPUT_PIN, OUTPUT_NEUTRAL_LEVEL);
  }
}

void publishSyntheticIq() {
  uint8_t payload[8];
  JsonDocument doc;
  JsonArray channels = doc["channels"].to<JsonArray>();
  const uint8_t tokenId = 0x0A;  // GESTURE_WAVE_HAND; synthetic reference only.
  const float wavelengthM = 0.299792458f / 2.45f;
  const float spacingM = wavelengthM / 2.0f;
  const float directionRadians = SOURCE_DIRECTION_DEGREES * PI / 180.0f;
  const float basePhase = (tokenId & 0x0F) * PI / 8.0f;
  for (uint8_t channel = 0; channel < 4; ++channel) {
    const float spatialPhase = (2.0f * PI / wavelengthM) * (channel * spacingM) * sin(directionRadians);
    const float phase = basePhase + spatialPhase;
    const float amplitude = 0.8f + 0.2f * cos(channel * PI / 2.0f);
    const float i = amplitude * cos(phase);
    const float q = amplitude * sin(phase);
    payload[channel * 2] = static_cast<uint8_t>(static_cast<int8_t>(lroundf(i * 127.0f)));
    payload[channel * 2 + 1] = static_cast<uint8_t>(static_cast<int8_t>(lroundf(q * 127.0f)));
    JsonObject item = channels.add<JsonObject>();
    item["channel"] = channel;
    item["i"] = i;
    item["q"] = q;
  }
  uint8_t frame[32];
  size_t frameLength = 0;
  char frameHex[65];
  if (!buildFrame(0x04, 4, payload, sizeof(payload), frame, sizeof(frame), frameLength)) return;
  bytesToHex(frame, frameLength, frameHex, sizeof(frameHex));
  doc["schema"] = "biobridge.v1.iq";
  doc["device_id"] = DEVICE_ID;
  doc["timestamp_ms"] = millis();  // Milliseconds since boot; add trusted NTP if epoch is required.
  doc["sample_rate_hz"] = 1000.0 / TELEMETRY_INTERVAL_MS;
  doc["frequency_ghz"] = 2.45;
  doc["antenna_spacing"] = "lambda/2";
  doc["source_direction_degrees"] = SOURCE_DIRECTION_DEGREES;
  doc["token_id"] = tokenId;
  doc["frame_hex"] = frameHex;
  doc["simulation"] = SIMULATION_LABEL;
  doc["safety_gate"] = SAFETY_GATE;
  publishJson(TOPIC_IQ, doc);
}

void publishSyntheticToken() {
  const bool waveHand = (tokenSequence++ % 2) == 0;
  const uint8_t tokenId = waveHand ? 0x0A : 0x03;
  const char* label = waveHand ? "GESTURE_WAVE_HAND" : "GESTURE_WAVE";
  const float confidence = waveHand ? 0.88f : 0.82f;
  const uint8_t payload[2] = {tokenId, static_cast<uint8_t>(lroundf(confidence * 255.0f))};
  uint8_t frame[16];
  size_t frameLength = 0;
  char frameHex[33];
  if (!buildFrame(0x02, 4, payload, sizeof(payload), frame, sizeof(frame), frameLength)) return;
  bytesToHex(frame, frameLength, frameHex, sizeof(frameHex));
  JsonDocument doc;
  doc["schema"] = "biobridge.v1.semantic-token";
  doc["device_id"] = DEVICE_ID;
  doc["timestamp_ms"] = millis();
  doc["token_id"] = tokenId;
  doc["label"] = label;
  doc["confidence"] = confidence;
  doc["frame_hex"] = frameHex;
  doc["simulation"] = SIMULATION_LABEL;
  doc["safety_gate"] = SAFETY_GATE;
  publishJson(TOPIC_TOKENS, doc);
}

void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  if (strcmp(topic, TOPIC_CMD) != 0) return;
  if (length == 0 || length > 512) { publishStatus("", "REJECTED", "INVALID_PAYLOAD"); return; }
  JsonDocument doc;
  if (deserializeJson(doc, payload, length) != DeserializationError::Ok || !doc.is<JsonObject>()) {
    publishStatus("", "REJECTED", "INVALID_JSON");
    return;
  }
  JsonObject root = doc.as<JsonObject>();
  const char* requestId = root["request_id"] | "";
  const char* schema = root["schema"] | "";
  const char* deviceId = root["device_id"] | "";
  const char* command = root["command"] | "";
  if (strlen(requestId) == 0 || strlen(requestId) > 64) {
    publishStatus(requestId, "REJECTED", "INVALID_REQUEST_ID");
    return;
  }
  if (strcmp(schema, "biobridge.v1.command") != 0) {
    publishStatus(requestId, "REJECTED", "INVALID_SCHEMA");
    return;
  }
  if (strcmp(deviceId, DEVICE_ID) != 0) return;  // Not addressed to this node.
  if (strcmp(command, "STOP") == 0) {
    returnToNeutral();
    publishStatus(requestId, "NEUTRAL_OK", "OUTPUT_NEUTRAL");
    return;
  }
  uint8_t frame[64];
  size_t frameLength = 0;
  const char* frameHex = root["frame_hex"] | "";
  if (!hexToBytes(frameHex, frame, sizeof(frame), frameLength) ||
      !verifyFrame(frame, frameLength, 0x02) || readU16BE(frame + 4) != 2) {
    publishStatus(requestId, "REJECTED", "INVALID_FRAME");
    return;
  }
  if (strcmp(command, "PING") == 0) {
    publishStatus(requestId, "OK", "PONG");
    return;
  }
  if (!HARDWARE_AUTHORIZED || !COMMAND_AUTHORIZED || OUTPUT_PIN < 0) {
    publishStatus(requestId, "REJECTED", "DISARMED_SAFETY_GATE");
    return;
  }
  if (strcmp(command, "SET_OUTPUT") == 0 && root["state"].is<int>()) {
    const int state = root["state"].as<int>();
    if (state != 0 && state != 1) { publishStatus(requestId, "REJECTED", "INVALID_STATE"); return; }
    digitalWrite(OUTPUT_PIN, state ? !OUTPUT_NEUTRAL_LEVEL : OUTPUT_NEUTRAL_LEVEL);
    publishStatus(requestId, "ACCEPTED", "LOCAL_REVIEW_REQUIRED");
  } else {
    publishStatus(requestId, "REJECTED", "UNKNOWN_COMMAND");
  }
}

bool connectMqtt() {
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(MQTT_BUFFER_SIZE);
  mqtt.setKeepAlive(30);
  mqtt.setSocketTimeout(5);
  tlsClient.setCACert(BROKER_ROOT_CA);
  bool connected = false;
  if (strlen(MQTT_USERNAME) > 0) {
    connected = mqtt.connect(DEVICE_ID, MQTT_USERNAME, MQTT_PASSWORD);
  } else {
    connected = mqtt.connect(DEVICE_ID);
  }
  if (connected) {
    if (!mqtt.subscribe(TOPIC_CMD, 0)) {
      Serial.println("Command subscription failed; outputs remain neutral");
      mqtt.disconnect();
      returnToNeutral();
      return false;
    }
    publishStatus("", "ONLINE", SIMULATION_LABEL);
    Serial.printf("MQTT connected; subscribed to %s\n", TOPIC_CMD);
  } else {
    Serial.printf("MQTT connection failed, state=%d. Check CA, DNS, port and credentials.\n", mqtt.state());
    returnToNeutral();
  }
  return connected;
}

void maintainConnections() {
  if (WiFi.status() != WL_CONNECTED) {
    returnToNeutral();
    if (millis() - lastConnectAttempt >= RECONNECT_INTERVAL_MS) {
      lastConnectAttempt = millis();
      Serial.println("Wi-Fi disconnected; reconnecting");
      WiFi.disconnect();
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    }
    return;
  }
  if (!mqtt.connected()) {
    returnToNeutral();
    if (millis() - lastConnectAttempt >= RECONNECT_INTERVAL_MS) {
      lastConnectAttempt = millis();
      connectMqtt();
    }
  }
}

void setup() {
  Serial.begin(115200);
  if (OUTPUT_PIN >= 0 && HARDWARE_AUTHORIZED) {
    pinMode(OUTPUT_PIN, OUTPUT);
    returnToNeutral();
  }
  WiFi.mode(WIFI_STA);
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setCallback(onMqttMessage);
  mqtt.setBufferSize(MQTT_BUFFER_SIZE);
  tlsClient.setCACert(BROKER_ROOT_CA);
  Serial.println("BioBridge simulation node starting; physical output disarmed");
}

void loop() {
  maintainConnections();
  if (mqtt.connected()) {
    mqtt.loop();
    const uint32_t now = millis();
    if (now - lastTelemetry >= TELEMETRY_INTERVAL_MS) {
      lastTelemetry = now;
      publishSyntheticIq();
    }
    if (now - lastToken >= TOKEN_INTERVAL_MS) {
      lastToken = now;
      publishSyntheticToken();
    }
  }
  delay(10);
}
`;
