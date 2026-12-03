# Case da ESP32-CAM

Duas versões para a câmera da porta da Íris. Os STL desta pasta estão prontos para fatiar;
`render-cases.png` mostra as duas.

| Versão | Externo (mm) | Energia | Autonomia |
|---|---|---|---|
| Fixa (`fixa-*.stl`) | 47,6 × 34,6 × 18,2 | USB 5 V / 2 A na tomada | 24 h |
| Bateria (`lipo-*.stl`) | 58,0 × 59,6 × 29,9 | LiPo 3,7 V 2000 mAh + TP4056 + boost 5 V | ~5 h transmitindo |

A bateria de fone Bluetooth não serve: tem ~50 mAh, e a ESP32-CAM transmitindo puxa 200–300 mA
(duraria ~10 min).

## Antes de imprimir

Meça a sua placa e a sua LiPo (`BATERIA`, padrão 103450: 10 × 34 × 50 mm). A posição da lente muda com a dobra do flat da OV2640: ajuste
`LENTE_DA_BORDA` (e, se a tampa travar, `FOLGA_TAMPA`) em `case.cjs` e gere de novo:

```
npm install @jscad/modeling@2.12.5 @jscad/stl-serializer@2.1.20   # numa pasta à parte
NODE_PATH=<essa pasta>/node_modules node case.cjs
```

## Impressão

PETG (a placa aquece; PLA amolece perto de 55 °C), camada 0,2 mm, 3 perímetros, 20% de
preenchimento, sem suporte: a base vai de pé e a tampa já sai virada. Só a lente tem furo; o LED
de flash fica coberto para não denunciar a câmera.

## Ligação (versão bateria)

A LiPo deita no fundo e a placa vai por cima, presa com fita dupla-face de espuma. Nunca fure,
dobre ou aperte a bolsa; se estufar, troque.

LiPo → B+/B− do TP4056 (com proteção DW01) → OUT+ pela chave SS12D00 → boost regulado em
**5,0 V** (meça antes de ligar a placa) → 5V/GND da ESP32-CAM, com um capacitor de 470–1000 µF
no 5V/GND contra o reinício no pico do Wi-Fi.

`visualizador/` é a página 3D (Three.js) publicada como artifact.
