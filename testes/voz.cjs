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
