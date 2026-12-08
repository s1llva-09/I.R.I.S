# I.R.I.S

**Sua casa, sempre sob os seus olhos.**

A Íris é uma assistente de desktop para Windows que também é a central de segurança da casa.
Ela conversa por texto e voz, age no computador com uma camada de risco que pede confirmação
quando precisa, e vigia as câmeras da casa com detecção e reconhecimento facial feitos
**no próprio PC**: rostos e imagens nunca saem da máquina.

![Assistente com as janelas de câmera ao vivo, eventos e gráfico (dados simulados)](docs/imagens/assistente.png)

## O que ela faz

**Assistente**
- Conversa por texto ou **voz**: o botão de microfone grava e o Whisper transcreve no próprio PC.
  Ela responde falando (voz do Windows); enquanto fala, o orbe pulsa e a frase vira legenda.
- **"Íris, …" sem clicar** (opcional, em Configurações → Voz e dia): o microfone fica aberto, com
  aviso fixo na barra, e pausa com o painel bloqueado e enquanto ela fala.
- **"Bom dia, Íris"**: resumo da casa nas últimas 12 h, clima, tarefas e manchetes, narrado,
  com as janelas abrindo na tela. "Íris, abre o modo porta" troca de tela e confirma em voz.
- Sabe em que janela você está e usa isso como contexto ("resume isso", "o que estou fazendo?").
- Age no computador: abre programas, analisa pastas, roda PowerShell, consulta o estoque da loja.
  Cada ação passa pela **avaliação de risco**: o que é sensível pede sua aprovação.
- Abre **janelas flutuantes** que brotam do orbe no meio da conversa: câmera ao vivo ("mostra a sala"), eventos com
  foto ("o que aconteceu hoje?") e gráficos. Dá para arrastar e fechar.
- Ao abrir, as janelas entram uma a uma com um pulso de brilho: o ambiente agora (com a atividade
  das últimas 24 h), o seu dia (uso do PC, tarefas na fila e o clima da sua cidade pelo Open-Meteo) e as **principais notícias**
  (Tavily, modo notícias; o link abre no navegador). Peça "notícias de tecnologia" para outro tema.

**Segurança**
- Central com até 12 câmeras: webcam, câmera de rede (ESP32-CAM, MJPEG) e celular.
- **Fora de casa**: você marca áreas no chão e a Íris avisa quando algo fica nelas. O detector
  local (D-FINE small) separa **pessoas, veículos e animais**. Ela também sinaliza
  **movimentação para revisar**: uma pessoa parada 1 minuto na área ou 3 voltas em 10 minutos.
- **Reconhecimento facial** com cadastro guiado: pessoas autorizadas são reconhecidas pelo nome.
- Detecta **imagem congelada** (lente tampada ou o Camo sem o celular) em vez de mostrar uma
  câmera parada como "ao vivo".
- Grupos de câmeras com **privacidade por grupo**, agenda automática e histórico com retenção.

**Íris no celular**
- PWA instalável no iPhone (Safari) e no Android, sem loja de aplicativos: estado da proteção,
  câmeras ao vivo, eventos, aprovações com PIN, notificações push e uma **aba para conversar com
  a Íris**. Pelo celular ela só consulta; para agir, use o PC.

| Segurança | Regras do Fora de casa | Celular |
|---|---|---|
| ![Central de segurança](docs/imagens/seguranca.png) | ![Regras de proteção](docs/imagens/regras.png) | ![Íris no celular](docs/imagens/celular.png) |

## Começar

Requer Windows 10/11 e Node.js 22+.

```bash
npm install
npm run dev
```

Na primeira abertura, a Íris pede para criar a conta de administrador (senha e PIN).
Em **Configurações → Conexão e modelos**, informe a chave do provedor de IA (OpenRouter).

Para gerar o instalador:

```bash
npm run build:win   # dist/iris-<versão>-setup.exe (~145 MB)
```

Os modelos locais (detector, voz e memória) não vão no instalador: cada um é baixado na
primeira vez que é usado e fica em `%APPDATA%\iris`. Depois disso, funcionam sem internet.

## Como funciona

```
Câmeras (webcam · ESP32-CAM · celular)
        │ quadros
        ▼
┌───────────────────── PC (Electron) ─────────────────────┐
│ Central de câmeras ─► Detector D-FINE (thread própria)  │
│        │                   │ pessoas/veículos/animais   │
│        │                   ▼                            │
│        │            Motor do Fora de casa ─► eventos ─┐ │
│        ▼                                              │ │
│ Reconhecimento facial (face-api, no renderer)         │ │
│ Assistente (LLM) ─► ferramentas ─► avaliação de risco │ │
│ Whisper (voz) · memória vetorial (SQLite + sqlite-vec)│ │
└───────────────────────────────────────────────────────┼─┘
        │ HTTPS na rede local / VPN                     │ Web Push
        ▼                                               ▼
   Íris no celular (PWA)                           notificações
```

| Pasta | O que tem |
|---|---|
| `src/main` | Processo principal: LLM e ferramentas, risco, câmeras, vigilância, voz, banco, servidor do celular |
| `src/renderer` | Interface React (Tailwind v4), janelas, reconhecimento facial |
| `src/shared` | Tipos e regras usados pelos dois lados (zonas, câmeras) |
| `testes` | Bancada e testes automatizados (veja abaixo) |
| `hardware/case-esp32cam` | Cases 3D da câmera da porta (STL + gerador) |
| `docs` | Marca, melhorias, imagens |

Stack: Electron, React 19, Tailwind v4, recharts, better-sqlite3 + sqlite-vec,
`@huggingface/transformers` (ONNX), face-api, web-push.

## Segurança e privacidade

- **Tudo local.** Detecção, reconhecimento, transcrição de voz e memória rodam no PC.
  A cópia na nuvem (Supabase, opcional) leva só contas, grupos, aprovações e eventos em texto.
- **Avaliação de risco.** Cada ferramenta tem um nível (1 a 3). O escore sobe com conteúdo externo
  no contexto (defesa contra injeção de prompt), pedido remoto, verbo destrutivo, ninguém na
  frente da câmera ou pessoa não cadastrada; desce com histórico limpo. Nível 3 sempre confirma.
- **Contas e papéis.** Administrador, morador e convidado. O painel bloqueia por inatividade e
  destrava com PIN; aprovações de nível 3 pelo celular também pedem o PIN.
- **Celular.** HTTPS com certificado local, cookie seguro, verificação de origem e sessões
  revogáveis. A conversa remota usa só ferramentas de leitura e recusa o que pedir confirmação.
- Uma pessoa sem correspondência no cadastro é uma **detecção para revisar**, não uma conclusão.

## Câmera da porta (ESP32-CAM)

A placa grava o [`iris-porta.ino`](hardware/camera-porta/iris-porta/iris-porta.ino) (um arquivo, só vídeo, reconecta
sozinho, chave opcional) ou o exemplo oficial **CameraWebServer**; os dois entregam MJPEG em
`http://IP:81/stream`.

1. Placa ESP32-CAM AI-Thinker (OV2640) com a base ESP32-CAM-MB ou um gravador USB-serial 3,3 V.
   Alimente com 5 V e pelo menos 2 A; fonte fraca causa `Brownout detector was triggered`.
2. Arduino IDE → pacote **esp32** (Espressif) → *Exemplos → ESP32 → Camera → CameraWebServer*.
   Deixe só `CAMERA_MODEL_AI_THINKER` ativo e preencha `ssid` e `password`.
3. Grave (com gravador avulso: IO0 no GND, reset, gravar, soltar IO0, reset) e anote o IP no
   Monitor Serial (115200). Reserve esse IP no roteador.
4. Na Íris: **Buscar na rede** ou cole `http://IP:81/stream` → **Testar endereço** → cadastre
   como fonte **Rede**. O CameraWebServer atende um cliente de vídeo por vez.

O passo a passo completo (montagem, gravação, problemas comuns) está em
[`hardware/camera-porta/index.html`](hardware/camera-porta/index.html).

Em [`hardware/case-esp32cam`](hardware/case-esp32cam) há duas cases prontas para imprimir:
uma **fixa** (47,6 × 34,6 × 18,2 mm, na tomada) e uma com **bateria LiPo** 2000 mAh
(58 × 59,6 × 29,9 mm, ~5 h transmitindo).

![Cases da ESP32-CAM](docs/imagens/case-esp32cam.png)

## Testes e medições

Os testes não chamam APIs externas nem executam comandos reais no PC; usam banco isolado e
pontes simuladas.

| Comando | O que verifica |
|---|---|
| `npm run teste:interface` | 30 telas em 3 tamanhos, layout, navegação, janelas e regras (capturas em `out/ui-checks`) |
| `npm run teste:vigilancia` | Zonas, categorias, movimentação para revisar, fila de push, servidor do celular e conversa remota |
| `npm run teste:detector` | O detector real (D-FINE) numa imagem pública: 4 pessoas e o ônibus |
| `npm run teste:voz` | Quando uma frase é dirigida à Íris ("Íris, …") e quando não é |
| `npm run teste:gatilhos` | Avisos automáticos e a defesa contra injeção nos gatilhos |
| `npm run teste:acesso` · `teste:grupos` · `teste:nuvem` | Contas e papéis, grupos e privacidade, sincronização |
| `npm run teste:cameras` · `teste:servidor` · `teste:presenca` | Central de câmeras, servidor local, sensor de presença |
| `npm run teste:estoque` · `teste:migracao` · `teste:melhorias` · `teste:seguranca` | Estoque, migração izze → iris, melhorias e fila de tarefas |
| `npm run teste` | Bancada do assistente (usa a cota de IA) |

**Medição dos detectores** (`node testes/comparar-detectores.cjs`): roda cada modelo nas mesmas
imagens públicas, com gabarito contado à mão, e grava o JSON em `testes/resultados/`.

| Modelo | Acertos (limiar 0,65) | Falsos positivos | Tempo por quadro |
|---|---|---|---|
| YOLOS tiny (anterior) | 9/9 | 0 | 2.188 ms |
| D-FINE nano | 2/9 | 0 | 117 ms |
| **D-FINE small (em uso)** | **9/9** | **0** | **245 ms** |

É uma amostra pequena e reproduzível, não o mAP do COCO. O YOLOv10n não roda no pipeline do
transformers.js 4.2, e o D-FINE em q8 perde precisão (os scores achatam em ~0,53).

## Guias

<details>
<summary>Fora de casa: proteção por áreas</summary>

Em **Segurança → Fora de casa**, escolha uma câmera, conecte a prévia e marque de 3 a 12 pontos
sobre o chão que quer proteger (até 5 áreas por câmera, ou a imagem inteira). Em **O que
observar**, escolha pessoas, veículos e/ou animais; em **Regras**, o tempo de confirmação, o
intervalo entre avisos, a sensibilidade e a retenção. Salve e ative.

- O ponto que conta é o pé (base da caixa) e precisa aparecer em pelo menos duas imagens pelo
  tempo configurado: isso reduz avisos de passagem rápida.
- A Íris não grava vídeo. Com **Foto nos eventos** ligada, guarda uma imagem de cada detecção.
- Câmera sem vídeo por 15 s gera um evento; a recuperação gera outro.
- A agenda pode atravessar a meia-noite (vale o dia de início). Desarmar à mão desliga a agenda.
- O PC precisa ficar ligado com a Íris aberta. Se o próprio PC ou a internet cair, ele não
  consegue avisar a própria queda. Teste as áreas no ambiente real antes de depender dos alertas.
</details>

<details>
<summary>Íris no celular (PWA)</summary>

Em **Fora de casa → Íris no celular**, escolha um endereço privado do PC e clique em **Parear**.

1. Pelo primeiro QR, instale e confie no certificado local (confira a impressão SHA-256 mostrada
   no PC). No iPhone: Geral → VPN e Gerenciamento de Dispositivo, depois Geral → Sobre →
   Certificados Confiáveis.
2. Abra o segundo QR. iPhone: Safari → Compartilhar → **Adicionar à Tela de Início**. Android:
   Chrome → **Instalar aplicativo**. Abra a Íris pelo ícone.
3. Toque em **Ativar notificações** (iPhone com iOS 16.4+, abrindo pelo ícone).
4. Fora de casa, use uma **VPN privada** entre PC e celular e pareie pelo endereço da VPN.

Portas TCP: **8798** (painel HTTPS) e **8799** (certificado público). Cada pergunta na aba Íris
usa a cota diária de IA do computador.
</details>

<details>
<summary>Celular como câmera, fotos e Camo</summary>

- **Vídeo ao vivo:** Camo no celular e Camo Studio no PC; escolha "Camo" como webcam. Sem o
  celular conectado, o Camo manda uma imagem parada, e a Íris avisa que a imagem está parada.
- **Android no Windows 11:** Bluetooth e dispositivos → Dispositivos móveis → câmera conectada.
- **Celular ao vivo · HTTPS:** pelo navegador, sem aplicativo (portas 8790 e 8791).
- **Uma foto:** **Enviar foto pelo celular** gera um QR para mandar uma foto, por exemplo para
  cadastrar um rosto. No PC, arraste uma imagem para o visor (JPG, PNG, WebP, BMP, GIF, AVIF).
</details>

<details>
<summary>Cadastro de rostos e privacidade</summary>

- **Cadastro guiado:** com consentimento, três ângulos leves; avisos de luz e enquadramento
  impedem capturas ruins. Não comprova identidade nem presença física.
- **Presença no risco:** só a webcam do PC pesa na avaliação de risco. A câmera da porta dispara
  alarme e vigilância, mas não muda o que pede aprovação no PC.
- **Ativar privacidade:** desliga sensor e câmeras e cancela alertas pendentes. A remoção de
  registros é lógica, sem garantia de apagamento forense do SQLite ou de backups.
</details>

<details>
<summary>Estoque da loja (estoque-iris)</summary>

Site separado (Flask). No site, defina `IRIS_API_TOKEN`; na Íris, em **Configurações**, preencha
o endereço e o token. `estoque_consultar` só lê; `estoque_movimentar` sempre pede aprovação.
</details>

## Documentos

- [`PRODUCT.md`](PRODUCT.md): o que a Íris é e para quem.
- [`DESIGN.md`](DESIGN.md): sistema visual, camada HUD e regras de estados honestos.
- [`docs/MELHORIAS.md`](docs/MELHORIAS.md): histórico de melhorias e próximos passos.
