// Cases da ESP32-CAM (AI-Thinker) para a câmera da porta da Íris.
// Gera STL prontos para fatiar: node case.cjs  (precisa de @jscad/modeling e @jscad/stl-serializer)
// Tudo em milímetros. MEÇA A SUA PLACA e ajuste os parâmetros abaixo antes de imprimir.
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs')
const path = require('node:path')
const {
  primitives: { cuboid, cylinder, roundedRectangle },
  booleans: { subtract, union },
  transforms: { translate, rotateX, rotateY },
  extrusions: { extrudeLinear }
} = require('@jscad/modeling')
const { serialize } = require('@jscad/stl-serializer')

// ---- Placa ----------------------------------------------------------------
const PLACA = { comprimento: 40.5, largura: 27 }
// Centro da lente medido da borda curta SEM antena (o lado do conector da câmera).
// Varia conforme você dobra o flat da OV2640: confira com a câmera montada.
const LENTE_DA_BORDA = 12
const LENTE_FURO = 8 // a lente da OV2640 tem ~6,5–7 mm; 8 dá folga de ajuste
const FOLGA_TAMPA = 0.25 // encaixe por pressão; aumente para 0,3 se a tampa travar

// LiPo de bolsa 3,7 V / 2000 mAh: o tamanho comum é 103450 (10 × 34 × 50 mm). MEÇA a sua.
const BATERIA = { comprimento: 50, largura: 34, espessura: 10 }

const SEG = 64 // segmentos dos círculos

// Bloco com cantos arredondados só na vertical: topo e fundo planos imprimem melhor.
const bloco = (x, y, alto, raio, z0 = 0) =>
  translate(
    [0, 0, z0],
    extrudeLinear({ height: alto }, roundedRectangle({ size: [x, y], roundRadius: raio, segments: 32 }))
  )

// Caixa aberta em cima: piso + paredes.
function base({ L, W, H, parede, piso, raio = 3 }) {
  const fora = bloco(L + 2 * parede, W + 2 * parede, piso + H, raio)
  const dentro = cuboid({ size: [L, W, H + 1], center: [0, 0, piso + (H + 1) / 2] })
  return subtract(fora, dentro)
}

// Tampa: placa por cima + aba que entra nas paredes (impressa de cabeça para baixo).
function tampa({ L, W, parede, espessura = 1.6, aba = 2.5, abaParede = 1.2 }) {
  const placa = bloco(L + 2 * parede, W + 2 * parede, espessura, 3)
  const ext = [L - 2 * FOLGA_TAMPA, W - 2 * FOLGA_TAMPA]
  const abaFora = cuboid({ size: [ext[0], ext[1], aba], center: [0, 0, -aba / 2] })
  const abaDentro = cuboid({
    size: [ext[0] - 2 * abaParede, ext[1] - 2 * abaParede, aba + 1],
    center: [0, 0, -aba / 2]
  })
  return union(placa, subtract(abaFora, abaDentro))
}

const furoVertical = (x, y, d, alto = 20) =>
  cylinder({ radius: d / 2, height: alto, center: [x, y, 0], segments: SEG })
// Furo atravessando uma parede no eixo X (paredes curtas) ou Y (paredes longas).
const furoX = (x, y, z, d, comp = 10) =>
  translate([x, y, z], rotateY(Math.PI / 2, cylinder({ radius: d / 2, height: comp, segments: SEG })))
const rasgoX = (x, y, z, w, h, comp = 10) => cuboid({ size: [comp, w, h], center: [x, y, z] })
const rasgoY = (x, y, z, w, h, comp = 10) => cuboid({ size: [w, comp, h], center: [x, y, z] })

// Trilhos no piso: a placa apoia neles e o slot do SD (embaixo) não encosta no fundo.
function trilhos(x0, y0, piso, comprimento = 36, alto = 2.5) {
  const afast = PLACA.largura / 2 - 1.5
  return [-afast, afast].map((dy) =>
    cuboid({ size: [comprimento, 1.6, alto], center: [x0, y0 + dy, piso + alto / 2] })
  )
}

// Fendas de ventilação numa parede longa (y = ±lado), centradas na altura z.
function ventilacao(xCentro, yParede, z, n = 4) {
  return Array.from({ length: n }, (_, i) =>
    rasgoY(xCentro + (i - (n - 1) / 2) * 5, yParede, z, 1.4, 8, 6)
  )
}

// ---- A) Fixa na tomada: pequena e discreta ---------------------------------
function caseFixa() {
  const L = 44,
    W = 31,
    H = 15,
    parede = 1.8,
    piso = 1.6
  const lenteX = -L / 2 + 1.75 + LENTE_DA_BORDA // placa encostada na parede sem antena
  let b = base({ L, W, H, parede, piso })
  b = union(b, ...trilhos(-L / 2 + 1.75 + PLACA.comprimento / 2, 0, piso))
  b = subtract(
    b,
    furoX(L / 2 + parede / 2, 0, piso + 4, 5), // cabo USB/5 V sai pelo fundo
    ...ventilacao(0, W / 2 + parede / 2, piso + 7),
    ...ventilacao(0, -W / 2 - parede / 2, piso + 7)
  )
  const t = subtract(tampa({ L, W, parede }), furoVertical(lenteX, 0, LENTE_FURO))
  return { base: b, tampa: t, externo: [L + 2 * parede, W + 2 * parede, piso + H + 1.6] }
}

// ---- B) Bateria LiPo recarregável ----------------------------------------
// A bateria deita no fundo; a placa vai por cima dela, presa com fita dupla-face de espuma
// (isola e amortece). TP4056 e conversor 5 V ficam ao lado, com o USB-C virado para fora.
function caseLipo() {
  const folga = 1 // em volta da bolsa: LiPo incha um pouco com o uso e não pode ser apertada
  const L = BATERIA.comprimento + 2 * folga + 2,
    W = BATERIA.largura + folga * 2 + 1.6 + 18,
    H = BATERIA.espessura + 1.5 + 15,
    parede = 2,
    piso = 1.8
  const xBat = -L / 2 + folga + BATERIA.comprimento / 2
  const yBat = -W / 2 + folga + BATERIA.largura / 2
  const yDivisoria = -W / 2 + BATERIA.largura + 2 * folga + 0.8
  const yModulos = (yDivisoria + W / 2) / 2 // TP4056 (26 × 17) e boost lado a lado
  const zPlaca = piso + BATERIA.espessura + 1.5 // placa apoiada na bateria
  const lenteX = xBat - PLACA.comprimento / 2 + LENTE_DA_BORDA
  let b = base({ L, W, H, parede, piso })
  b = union(b, cuboid({ size: [L - 2, 1.6, 6], center: [0, yDivisoria, piso + 3] }))
  b = subtract(
    b,
    rasgoX(L / 2 + parede / 2, yModulos, piso + 3.5, 10, 4.5), // USB-C do TP4056 (carregar)
    rasgoX(L / 2 + parede / 2, yBat, zPlaca + 4, 9, 4.2), // chave liga/desliga SS12D00
    ...ventilacao(xBat, -W / 2 - parede / 2, zPlaca + 7), // na altura da placa, que é o que esquenta
    ...ventilacao(-L / 2 + 16, W / 2 + parede / 2, piso + 6, 3)
  )
  const t = subtract(tampa({ L, W, parede }), furoVertical(lenteX, yBat, LENTE_FURO))
  return { base: b, tampa: t, externo: [L + 2 * parede, W + 2 * parede, piso + H + 1.6], alturaBase: piso + H }
}

// ---- C) Com a ESP32-CAM-MB embaixo: carregador no micro-USB, sem solda -----
// Medidas típicas (MEÇA o conjunto montado e ajuste):
const MB = {
  // do fundo da MB (solda dos pinos) até o topo da lente, com a ESP encaixada
  alturaConjunto: 20.5,
  // altura do centro do micro-USB acima do fundo da MB
  usbAltura: 3.4,
  // abertura para a capa do plugue (não só o conector): 12 × 8 cabe a maioria
  usbRasgo: [12, 8],
  // capacitor 470–1000 µF / 10 V em pé no nicho da ponta (diâmetro × altura)
  capacitor: [10, 14]
}
// usbLado: 'camera' (micro-USB na mesma ponta do conector da câmera) ou 'antena' (na outra).
// Olhe a sua placa: a ponta da antena é a do módulo metálico com a trilha em zigue-zague.
function caseMB(usbLado) {
  const nicho = MB.capacitor[0] + 1 // na ponta oposta ao USB
  const Lplaca = PLACA.comprimento + 2 // 1 mm de folga em cada ponta
  const L = Lplaca + nicho,
    W = PLACA.largura + 2,
    trilho = 2.5, // a MB apoia nos trilhos: a solda dos pinos não encosta no piso
    H = trilho + MB.alturaConjunto + 0.8,
    parede = 1.8,
    piso = 1.6
  // x cresce da ponta da câmera para a da antena. A placa fica encostada no lado do USB.
  const sinal = usbLado === 'camera' ? -1 : 1 // de que lado está a parede do USB
  const xPlaca = sinal * (L / 2 - Lplaca / 2) // centro da placa
  const xCamera = xPlaca - PLACA.comprimento / 2 // borda da ponta da câmera
  const lenteX = xCamera + LENTE_DA_BORDA
  const xNicho = -sinal * (L / 2 - nicho / 2)
  let b = base({ L, W, H, parede, piso })
  b = union(b, ...trilhos(xPlaca, 0, piso, PLACA.comprimento - 4, trilho))
  // Divisória baixa: segura o capacitor no nicho e a placa no lugar.
  b = union(b, cuboid({ size: [1.2, W, 4], center: [xNicho + sinal * (nicho / 2), 0, piso + 2] }))
  b = subtract(
    b,
    rasgoX(
      sinal * (L / 2 + parede / 2),
      0,
      piso + trilho + MB.usbAltura,
      MB.usbRasgo[0],
      MB.usbRasgo[1]
    ),
    // ventilação na altura da ESP (o que esquenta), nas duas paredes longas
    ...ventilacao(xPlaca, W / 2 + parede / 2, piso + trilho + 13),
    ...ventilacao(xPlaca, -W / 2 - parede / 2, piso + trilho + 13)
  )
  const t = subtract(tampa({ L, W, parede }), furoVertical(lenteX, 0, LENTE_FURO))
  return { base: b, tampa: t, externo: [L + 2 * parede, W + 2 * parede, piso + H + 1.6], alturaBase: piso + H }
}

// ---- Saída ----------------------------------------------------------------
const saida = process.argv[2] || __dirname
fs.mkdirSync(saida, { recursive: true })
for (const [nome, c] of [
  ['fixa', caseFixa()],
  ['lipo', caseLipo()],
  ['mb-usb-camera', caseMB('camera')],
  ['mb-usb-antena', caseMB('antena')]
]) {
  // A tampa vai de cabeça para baixo na mesa (face lisa no bed, aba para cima).
  const tampaImpressao = rotateX(Math.PI, c.tampa)
  for (const [parte, geo] of [
    ['base', c.base],
    ['tampa', tampaImpressao]
  ])
    fs.writeFileSync(path.join(saida, `${nome}-${parte}.stl`), serialize({ binary: false }, geo).join(''))
  console.log(
    `${nome}: externo ${c.externo.map((n) => n.toFixed(1)).join(' × ')} mm` +
      (c.alturaBase ? ` · base ${c.alturaBase.toFixed(1)} mm` : '')
  )
}
