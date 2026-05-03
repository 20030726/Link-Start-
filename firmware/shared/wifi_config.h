#pragma once

#if __has_include("wifi_config.local.h")
#include "wifi_config.local.h"
#endif

#ifndef IOT_WIFI_SSID
#define IOT_WIFI_SSID ""
#endif

#ifndef IOT_WIFI_PASSWORD
#define IOT_WIFI_PASSWORD ""
#endif

#ifndef IOT_HTTP_PORT
#define IOT_HTTP_PORT 80
#endif

#ifndef IOT_WS_PORT
#define IOT_WS_PORT 81
#endif
