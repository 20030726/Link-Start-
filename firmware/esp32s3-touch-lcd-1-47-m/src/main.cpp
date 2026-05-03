#include <Arduino.h>
#include <WiFi.h>
#include <WebServer.h>
#include <WebSocketsServer.h>

#include "../../shared/wifi_config.h"

#define BOARD_PROFILE "esp32s3-touch-lcd-1-47-m"
#define BOARD_LABEL "ESP32-S3 Touch LCD 1.47-M"
#define FIRMWARE_VERSION "0.2.0"

#ifndef LED_PIN
#define LED_PIN -1
#endif

#ifndef LED_ACTIVE_LOW
#define LED_ACTIVE_LOW 0
#endif

#ifndef LCD_WIDTH
#define LCD_WIDTH 320
#endif

#ifndef LCD_HEIGHT
#define LCD_HEIGHT 172
#endif

static WebServer httpServer(IOT_HTTP_PORT);
static WebSocketsServer webSocketServer(IOT_WS_PORT);
static bool ledOn = false;
static bool lcdBacklightOn = true;
static String lcdText = "Terminal Ready";
static bool servicesStarted = false;
static unsigned long wifiRetryAtMs = 0;
static unsigned long bootAtMs = 0;
static String deviceId;

void writeLed(bool on) {
  ledOn = on;
  if (LED_PIN >= 0) {
    digitalWrite(LED_PIN, LED_ACTIVE_LOW ? !on : on);
  }
}

void lcdPrint(const String& text) {
  lcdText = text;
  lcdBacklightOn = true;
  Serial.print("LCD_TEXT ");
  Serial.println(lcdText);
}

void lcdClear() {
  lcdText = "";
  lcdBacklightOn = false;
  Serial.println("LCD_CLEAR");
}

String escapeJson(String value) {
  value.replace("\\", "\\\\");
  value.replace("\"", "\\\"");
  return value;
}

String buildStatusLine() {
  String line = "STATUS profile=";
  line += BOARD_PROFILE;
  line += " led=";
  line += ledOn ? "on" : "off";
  line += " ip=";
  line += WiFi.isConnected() ? WiFi.localIP().toString() : "offline";
  line += " rssi=";
  line += WiFi.isConnected() ? String(WiFi.RSSI()) : "0";
  line += " uptime=";
  line += String((millis() - bootAtMs) / 1000);
  line += " lcd=";
  line += String(LCD_WIDTH);
  line += "x";
  line += String(LCD_HEIGHT);
  line += " lcdText=";
  line += lcdText;
  return line;
}

String handleCommand(String command) {
  command.trim();
  String normalized = command;
  normalized.toLowerCase();

  if (normalized == "device.ping") return "OK pong";

  if (normalized == "led.toggle") {
    writeLed(!ledOn);
    return "OK led.toggle";
  }

  if (normalized == "led.set on") {
    writeLed(true);
    return "OK led.set on";
  }

  if (normalized == "led.set off") {
    writeLed(false);
    return "OK led.set off";
  }

  if (normalized == "esp32.lcd.clear") {
    lcdClear();
    return "OK esp32.lcd.clear";
  }

  if (normalized.startsWith("esp32.lcd.print")) {
    String text = command.substring(String("esp32.lcd.print").length());
    text.trim();
    lcdPrint(text.length() == 0 ? "Hello from Terminal" : text);
    return "OK esp32.lcd.print";
  }

  if (normalized == "telemetry.getsnapshot") return buildStatusLine();

  return "ERR unknown_command " + command;
}

String capabilitiesJson() {
  return R"(["device.ping","telemetry.getSnapshot","led.toggle","led.set","esp32.lcd.clear","esp32.lcd.print"])";
}

String buildInfoJson() {
  String json = "{";
  json += "\"id\":\"" + deviceId + "\",";
  json += "\"name\":\"" BOARD_LABEL "\",";
  json += "\"kind\":\"esp32\",";
  json += "\"boardProfileId\":\"" BOARD_PROFILE "\",";
  json += "\"firmwareVersion\":\"" FIRMWARE_VERSION "\",";
  json += "\"protocolVersion\":\"1.0\",";
  json += "\"websocketPort\":" + String(IOT_WS_PORT) + ",";
  json += "\"lcdText\":\"" + escapeJson(lcdText) + "\",";
  json += "\"capabilities\":" + capabilitiesJson();
  json += "}";
  return json;
}

void handleInfo() {
  httpServer.send(200, "application/json", buildInfoJson());
}

void handleNotFound() {
  httpServer.send(404, "text/plain", "not found");
}

void handleWebSocketEvent(uint8_t clientId, WStype_t type, uint8_t* payload, size_t length) {
  if (type == WStype_CONNECTED) {
    webSocketServer.sendTXT(clientId, "READY " BOARD_LABEL);
    return;
  }

  if (type != WStype_TEXT) return;

  String command;
  for (size_t index = 0; index < length; index += 1) {
    command += static_cast<char>(payload[index]);
  }

  String response = handleCommand(command);
  webSocketServer.sendTXT(clientId, response);
}

void ensureWiFiConnected() {
  if (strlen(IOT_WIFI_SSID) == 0) return;
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() < wifiRetryAtMs) return;

  wifiRetryAtMs = millis() + 10000;
  WiFi.disconnect(true);
  WiFi.mode(WIFI_STA);
  WiFi.begin(IOT_WIFI_SSID, IOT_WIFI_PASSWORD);
  Serial.printf("WIFI connecting to %s\n", IOT_WIFI_SSID);
}

void ensureServicesStarted() {
  if (servicesStarted || WiFi.status() != WL_CONNECTED) return;

  httpServer.on("/iot-terminal/info", HTTP_GET, handleInfo);
  httpServer.onNotFound(handleNotFound);
  httpServer.begin();
  webSocketServer.begin();
  webSocketServer.onEvent(handleWebSocketEvent);
  servicesStarted = true;
  Serial.printf("NETWORK ready http://%s:%d/iot-terminal/info ws://%s:%d\n",
                WiFi.localIP().toString().c_str(), IOT_HTTP_PORT, WiFi.localIP().toString().c_str(),
                IOT_WS_PORT);
}

String buildDeviceId() {
  uint64_t chipId = ESP.getEfuseMac();
  char buffer[40];
  snprintf(buffer, sizeof(buffer), "esp32s3-touch-lcd-1-47-m-%06llx", chipId & 0xFFFFFF);
  return String(buffer);
}

void setup() {
  Serial.begin(115200);
  if (LED_PIN >= 0) {
    pinMode(LED_PIN, OUTPUT);
  }
  writeLed(false);
  bootAtMs = millis();
  deviceId = buildDeviceId();
  delay(400);
  Serial.println("READY ESP32-S3 Touch LCD 1.47-M");
  Serial.println("Commands: device.ping, led.toggle, led.set on, led.set off, esp32.lcd.print text, esp32.lcd.clear, telemetry.getSnapshot");
  lcdPrint(lcdText);
  ensureWiFiConnected();
}

void loop() {
  ensureWiFiConnected();
  ensureServicesStarted();

  if (servicesStarted) {
    httpServer.handleClient();
    webSocketServer.loop();
  }

  if (Serial.available()) {
    Serial.println(handleCommand(Serial.readStringUntil('\n')));
  }
}
