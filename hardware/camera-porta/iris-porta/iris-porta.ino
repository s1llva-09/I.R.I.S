// I.R.I.S · câmera da porta
// ESP32-CAM AI-Thinker (OV2640), gravada pela ESP32-CAM-MB.
//
// Entrega o vídeo em MJPEG no endereço que a Íris já procura:
//   http://IP:81/stream        (vídeo)
//   http://IP/capture          (uma foto)
//   http://iris-porta.local    (página para ver no celular, mesmo com o PC desligado)
// Na Arduino IDE: placa "AI Thinker ESP32-CAM", pacote esp32 da Espressif.
//
// Sem o painel de controle do exemplo CameraWebServer: lá qualquer um na rede
// muda resolução, flash e configurações. Aqui só sai imagem.

#include <WiFi.h>
#include <ESPmDNS.h>
#include "esp_camera.h"
#include "esp_http_server.h"

// ---- Ajuste aqui ------------------------------------------------------------
const char *WIFI_NOME = "NOME_DO_WIFI";   // rede de 2,4 GHz (a ESP32 não conecta em 5 GHz)
const char *WIFI_SENHA = "SENHA_DO_WIFI";

// Nome na rede: também abre em http://iris-porta.local:81/stream
const char *NOME_NA_REDE = "iris-porta";

// Chave opcional. Vazia = sem chave (a "Buscar na rede" da Íris acha sozinha).
// Com chave, cadastre na Íris colando http://IP:81/stream?chave=SUA_CHAVE
const char *CHAVE = "";

// VGA (640x480) é o bom equilíbrio para o detector do PC. Opções:
// FRAMESIZE_QVGA (320x240), FRAMESIZE_VGA, FRAMESIZE_SVGA (800x600), FRAMESIZE_XGA (1024x768)
const framesize_t RESOLUCAO = FRAMESIZE_VGA;
const int QUALIDADE_JPEG = 12;   // 10 = melhor imagem, 20 = mais leve
const bool VIRAR_VERTICAL = false;   // imagem de cabeça para baixo? true
const bool ESPELHAR = false;         // imagem espelhada? true
// -----------------------------------------------------------------------------

// Pinos da ESP32-CAM AI-Thinker
#define PWDN_GPIO_NUM 32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM 0
#define SIOD_GPIO_NUM 26
#define SIOC_GPIO_NUM 27
#define Y9_GPIO_NUM 35
#define Y8_GPIO_NUM 34
#define Y7_GPIO_NUM 39
#define Y6_GPIO_NUM 36
#define Y5_GPIO_NUM 21
#define Y4_GPIO_NUM 19
#define Y3_GPIO_NUM 18
#define Y2_GPIO_NUM 5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM 23
#define PCLK_GPIO_NUM 22
#define LED_FLASH_GPIO 4

#define PART_BOUNDARY "123456789000000000000987654321"
static const char *TIPO_STREAM = "multipart/x-mixed-replace;boundary=" PART_BOUNDARY;
static const char *SEPARADOR = "\r\n--" PART_BOUNDARY "\r\n";
static const char *CABECALHO_QUADRO = "Content-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n";

httpd_handle_t servidorFoto = NULL;
httpd_handle_t servidorVideo = NULL;
volatile int falhasSeguidas = 0;

bool autorizado(httpd_req_t *req) {
  if (CHAVE[0] == '\0') return true;
  char consulta[128];
  char valor[64];
  if (httpd_req_get_url_query_str(req, consulta, sizeof(consulta)) != ESP_OK) return false;
  if (httpd_query_key_value(consulta, "chave", valor, sizeof(valor)) != ESP_OK) return false;
  return strcmp(valor, CHAVE) == 0;
}

// Página para ver a câmera direto no celular, no Wi-Fi de casa, mesmo com o PC
// desligado: http://iris-porta.local (ou http://IP). Sem a Íris não há detecção
// nem alerta — é só a imagem ao vivo.
static const char PAGINA[] = R"HTML(<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Câmera da porta</title>
<style>body{margin:0;background:#061019;color:#eaf2f7;font:15px system-ui,sans-serif;display:grid;min-height:100vh;place-items:center}
main{width:min(100%,720px);padding:16px}img{width:100%;border-radius:14px;border:1px solid #1a3042;background:#0c1a26;aspect-ratio:4/3;object-fit:contain}
p{color:#8ea4b5;font-size:13px}</style></head><body><main><h1 style="font-size:20px">Câmera da porta</h1>
<img id="v" alt="Vídeo ao vivo"><p>Ao vivo, direto da placa. A detecção e os alertas ficam com a Íris no PC.
A placa manda vídeo para um aparelho por vez: feche esta página para a Íris voltar a ver.</p></main>
<script>document.getElementById('v').src='http://'+location.hostname+':81/stream'+location.search</script></body></html>)HTML";

static esp_err_t paginaInicial(httpd_req_t *req) {
  if (!autorizado(req)) return httpd_resp_send_err(req, HTTPD_403_FORBIDDEN, "chave invalida");
  httpd_resp_set_type(req, "text/html; charset=utf-8");
  return httpd_resp_sendstr(req, PAGINA);
}

static esp_err_t foto(httpd_req_t *req) {
  if (!autorizado(req)) return httpd_resp_send_err(req, HTTPD_403_FORBIDDEN, "chave invalida");
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) {
    falhasSeguidas++;
    return httpd_resp_send_500(req);
  }
  falhasSeguidas = 0;
  httpd_resp_set_type(req, "image/jpeg");
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  esp_err_t res = httpd_resp_send(req, (const char *)fb->buf, fb->len);
  esp_camera_fb_return(fb);
  return res;
}

// Um cliente por vez: o servidor fica preso neste laço enquanto a conexão durar.
static esp_err_t video(httpd_req_t *req) {
  if (!autorizado(req)) return httpd_resp_send_err(req, HTTPD_403_FORBIDDEN, "chave invalida");
  esp_err_t res = httpd_resp_set_type(req, TIPO_STREAM);
  if (res != ESP_OK) return res;
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  char cabecalho[80];
  while (true) {
    camera_fb_t *fb = esp_camera_fb_get();
    if (!fb) {
      falhasSeguidas++;
      res = ESP_FAIL;
      break;
    }
    falhasSeguidas = 0;
    size_t n = snprintf(cabecalho, sizeof(cabecalho), CABECALHO_QUADRO, (unsigned)fb->len);
    res = httpd_resp_send_chunk(req, SEPARADOR, strlen(SEPARADOR));
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, cabecalho, n);
    if (res == ESP_OK) res = httpd_resp_send_chunk(req, (const char *)fb->buf, fb->len);
    esp_camera_fb_return(fb);
    if (res != ESP_OK) break;  // a Íris (ou o navegador) desconectou
  }
  return res;
}

bool iniciarCamera() {
  camera_config_t config = {};
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_JPEG;
  config.grab_mode = CAMERA_GRAB_LATEST;  // sempre o quadro mais novo, sem atraso acumulado
  if (psramFound()) {
    config.frame_size = RESOLUCAO;
    config.jpeg_quality = QUALIDADE_JPEG;
    config.fb_count = 2;
    config.fb_location = CAMERA_FB_IN_PSRAM;
  } else {
    // Sem PSRAM não cabe VGA com folga.
    config.frame_size = FRAMESIZE_QVGA;
    config.jpeg_quality = 15;
    config.fb_count = 1;
    config.fb_location = CAMERA_FB_IN_DRAM;
  }
  esp_err_t erro = esp_camera_init(&config);
  if (erro != ESP_OK) {
    Serial.printf("Camera init failed with error 0x%x (confira o flat da camera)\n", erro);
    return false;
  }
  sensor_t *s = esp_camera_sensor_get();
  s->set_vflip(s, VIRAR_VERTICAL ? 1 : 0);
  s->set_hmirror(s, ESPELHAR ? 1 : 0);
  return true;
}

void iniciarServidores() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  config.server_port = 80;
  httpd_uri_t raiz = { .uri = "/", .method = HTTP_GET, .handler = paginaInicial, .user_ctx = NULL };
  httpd_uri_t captura = { .uri = "/capture", .method = HTTP_GET, .handler = foto, .user_ctx = NULL };
  if (httpd_start(&servidorFoto, &config) == ESP_OK) {
    httpd_register_uri_handler(servidorFoto, &raiz);
    httpd_register_uri_handler(servidorFoto, &captura);
  }
  // O vídeo em outra porta (81), como no exemplo oficial: uma foto não espera o vídeo.
  config.server_port = 81;
  config.ctrl_port += 1;
  httpd_uri_t stream = { .uri = "/stream", .method = HTTP_GET, .handler = video, .user_ctx = NULL };
  if (httpd_start(&servidorVideo, &config) == ESP_OK) {
    httpd_register_uri_handler(servidorVideo, &stream);
  }
}

void setup() {
  Serial.begin(115200);
  Serial.println();
  Serial.println("I.R.I.S - camera da porta");

  // LED de flash apagado: aceso, denuncia a câmera e esquenta a placa.
  pinMode(LED_FLASH_GPIO, OUTPUT);
  digitalWrite(LED_FLASH_GPIO, LOW);

  if (!iniciarCamera()) {
    delay(5000);
    ESP.restart();
  }

  WiFi.mode(WIFI_STA);
  WiFi.setHostname(NOME_NA_REDE);
  WiFi.setSleep(false);  // economia de energia do Wi-Fi trava o vídeo
  WiFi.setAutoReconnect(true);
  WiFi.begin(WIFI_NOME, WIFI_SENHA);
  Serial.print("Conectando ao Wi-Fi");
  unsigned long inicio = millis();
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
    if (millis() - inicio > 30000) {
      Serial.println("\nNao conectou: confira nome, senha e se a rede e 2,4 GHz. Reiniciando.");
      ESP.restart();
    }
  }
  Serial.println("\nWiFi connected");

  if (MDNS.begin(NOME_NA_REDE)) MDNS.addService("http", "tcp", 80);
  iniciarServidores();

  String ip = WiFi.localIP().toString();
  Serial.println("Camera Ready! Use 'http://" + ip + "' to connect");
  String endereco = "http://" + ip + ":81/stream";
  if (CHAVE[0] != '\0') endereco += String("?chave=") + CHAVE;
  Serial.println("Na Iris, cadastre: " + endereco);
  Serial.println("Ou pelo nome: http://" + String(NOME_NA_REDE) + ".local:81/stream");
}

void loop() {
  // Sem Wi-Fi por 2 minutos, ou a câmera falhando seguido: reinicia sozinha.
  static unsigned long semWifiDesde = 0;
  if (WiFi.status() != WL_CONNECTED) {
    if (semWifiDesde == 0) semWifiDesde = millis();
    if (millis() - semWifiDesde > 120000) ESP.restart();
  } else {
    semWifiDesde = 0;
  }
  if (falhasSeguidas > 20) {
    Serial.println("Camera falhando seguido. Reiniciando.");
    ESP.restart();
  }
  delay(1000);
}
