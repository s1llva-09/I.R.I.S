// node --test testes/voz.cjs — quando uma frase é dirigida à Íris (escuta contínua).
/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type */
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')

const codigo = ts.transpileModule(
  fs.readFileSync(path.join(__dirname, '../src/renderer/src/voz.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
).outputText
const modulo = { exports: {} }
vm.runInNewContext(codigo, { module: modulo, exports: modulo.exports, window: {}, navigator: {} })
const { pedidoParaIris } = modulo.exports

test('chamar a Íris devolve o pedido, com acentos', () => {
  assert.equal(pedidoParaIris('Íris, mostra a câmera da sala.'), 'mostra a câmera da sala.')
  assert.equal(pedidoParaIris('iris como está a casa?'), 'como está a casa?')
  assert.equal(pedidoParaIris('Ei Íris, quais as notícias'), 'quais as notícias')
  assert.equal(pedidoParaIris('Irís.'), '')
})

test('frase comum não aciona', () => {
  assert.equal(pedidoParaIris('Eles foram ao mercado'), null)
  assert.equal(pedidoParaIris('Irisado é uma cor'), null)
  assert.equal(pedidoParaIris('Acho que a Íris sabe'), null)
  assert.equal(pedidoParaIris(''), null)
})

const falado = { exports: {} }
vm.runInNewContext(
  ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/main/textoFalado.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText,
  { module: falado, exports: falado.exports }
)
const { paraFala, paraSsml } = falado.exports

test('a voz não lê marcação, link nem emoji', () => {
  const L = (...linhas) => linhas.join(String.fromCharCode(10))
  assert.equal(paraFala('**Pronto!** A casa está *tranquila* 😊'), 'Pronto! A casa está tranquila')
  assert.equal(paraFala(L('- Sala: ok', '- Quarto: ok')), 'Sala: ok Quarto: ok')
  assert.equal(paraFala('Veja [a matéria](https://ex.com/a) ou https://ex.com/b agora.'), 'Veja a matéria ou agora.')
  assert.equal(paraFala(L('## Clima', 'Faz 29°C em Recife, vento 12 km/h.')), 'Clima Faz 29 graus em Recife, vento 12 quilômetros por hora.')
  assert.equal(paraFala(L('Rode `npm test`:', '```', 'npm test', '```', 'feito.')), 'Rode npm test: feito.')
  assert.equal(paraFala('o arquivo snake_case.ts'), 'o arquivo snake_case.ts')
})

test('o leitor não corta número nem horário no meio', () => {
  const ditas = []
  const ctx = { module: { exports: {} }, window: { api: { falar: (t) => ditas.push(t), mudo() {}, pararFala() {} } }, navigator: {} }
  ctx.exports = ctx.module.exports
  vm.runInNewContext(codigo, ctx)
  const leitor = ctx.module.exports.criarLeitor()
  leitor.alimentar('O dólar está em 5.')
  leitor.alimentar('40 agora. Às 10:30 eu te aviso')
  leitor.finalizar()
  assert.deepEqual(ditas, ['O dólar está em 5.40 agora.', 'Às 10:30 eu te aviso'])
})

test('o SSML tem pausas de frase, de vírgula e de parágrafo, e escapa o XML', () => {
  const L = (...linhas) => linhas.join(String.fromCharCode(10))
  const s = paraSsml(L('Tudo certo, Pablo. R$ 5,69 & subindo!', 'Outro parágrafo.'))
  assert.match(s, /^<speak /)
  assert.match(s, /certo,\s<break time="140ms"\/>\sPablo\./)
  assert.match(s, /Pablo\.\s<break time="320ms"\/>\sR\$ 5,69/)
  assert.match(s, /subindo!\s<break time="600ms"\/>\sOutro/)
  assert.ok(s.includes('5,69 &amp; subindo'), 'o & é escapado e não vira pausa')
  assert.equal(paraSsml('   '), '')
})
