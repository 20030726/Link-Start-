#include <Arduino.h>
#include <ESP8266WebServer.h>
#include <ESP8266WiFi.h>
#include <WebSocketsServer.h>

#include "../../shared/wifi_config.h"

#define BOARD_PROFILE "esp8266mod-nodemcu-v3"
#define BOARD_LABEL "ESP8266MOD NodeMCU V3"
#define FIRMWARE_VERSION "0.2.0"

#ifndef LED_PIN
#define LED_PIN 2
#endif

#ifndef LED_ACTIVE_LOW
#define LED_ACTIVE_LOW 1
#endif

static ESP8266WebServer httpServer(IOT_HTTP_PORT);
static WebSocketsServer webSocketServer(IOT_WS_PORT);
static bool ledOn = false;
static bool servicesStarted = false;
static unsigned long wifiRetryAtMs = 0;
static unsigned long bootAtMs = 0;
static String deviceId;

void writeLed(bool on) {
  ledOn = on;
  digitalWrite(LED_PIN, LED_ACTIVE_LOW ? !on : on);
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
  return line;
}

String handleCommand(String command) {
  command.trim();
  command.toLowerCase();

  if (command == "device.ping") return "OK pong";

  if (command == "led.toggle") {
    writeLed(!ledOn);
    return "OK led.toggle";
  }

  if (command == "led.set on") {
    writeLed(true);
    return "OK led.set on";
  }

  if (command == "led.set off") {
    writeLed(false);
    return "OK led.set off";
  }

  if (command == "telemetry.getsnapshot") return buildStatusLine();

  return "ERR unknown_command " + command;
}

String capabilitiesJson() {
  return R"(["device.ping","telemetry.getSnapshot","led.toggle","led.set"])";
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
  WiFi.disconnect();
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
  char buffer[32];
  snprintf(buffer, sizeof(buffer), "esp8266mod-nodemcu-v3-%06lx", ESP.getChipId());
  return String(buffer);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  writeLed(false);
  bootAtMs = millis();
  deviceId = buildDeviceId();
  delay(200);
  Serial.println("READY ESP8266MOD NodeMCU V3");
  Serial.println("Commands: device.ping, led.toggle, led.set on, led.set off, telemetry.getSnapshot");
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
