# I.R.I.S — Melhorias planejadas

> Status: **Fase 1 concluída** · Etapas 1 a 4 implementadas e testadas (`npm run teste:acesso`,
> `teste:grupos`, `teste:vigilancia`, `teste:interface`). Próximo: Supabase como banco principal,
> com cópia no PC. A Fase 2 continua planejada.

Este documento descreve as próximas melhorias da I.R.I.S, em duas fases:

- **Fase 1:** login, permissões por usuário e grupos de câmeras (seções 1 a 8).
- **Fase 2:** funcionar com câmeras de qualquer marca, aplicativo para celular e a I.R.I.S vendida como software (seções 9 a 12).
 O objetivo é fechar uma lacuna de segurança do próprio sistema de segurança e deixar o painel pronto para uma casa com várias pessoas.

---

## Por que essas melhorias

Hoje o painel fica exposto (na parede, numa mesa, no celular pelo "Íris no celular"). Qualquer pessoa que chegue até a tela consegue desativar a proteção de uma área, ligar o modo privacidade ou aprovar uma ação do assistente.

Para um sistema de segurança, isso é um problema: **a própria central precisa ser protegida.**

Com login e papéis por usuário:

- só quem tem permissão desativa a proteção ou mexe nas configurações;
- cada morador tem seu acesso, e um convidado (babá, diarista) vê só o necessário;
- as ações de risco do assistente passam a exigir aprovação de **quem tem autoridade para isso**, não de qualquer pessoa na frente da tela.

Com grupos de câmeras:

- as câmeras ficam organizadas por ambiente (externas, internas, garagem);
- a proteção e a privacidade podem ser ligadas **por grupo**, não só tudo ou nada.

---

## 1. Autenticação

### Login

- Tela de login ao abrir o painel e o "Íris no celular".
- Usuário + senha para o primeiro acesso de cada dispositivo.
- Primeiro uso do sistema: assistente de configuração cria a conta **Admin**.

### PIN do painel

Digitar senha longa num painel de parede é ruim. Por isso:

- cada usuário define um **PIN de 4 a 6 dígitos** para desbloquear o painel no dia a dia;
- o painel **bloqueia sozinho** após um tempo sem uso (configurável, padrão 2 minutos);
- a tela bloqueada continua mostrando as câmeras ao vivo e os alertas, mas **nenhuma ação** pode ser feita sem desbloquear.

### Sessões

- Sessão no celular expira (padrão 7 dias) e pode ser encerrada pelo Admin.
- Admin pode ver os dispositivos conectados e desconectar qualquer um.

---

## 2. Papéis e permissões

Três papéis cobrem o uso de uma casa. Não há permissão câmera por câmera por usuário (ver "Fora do escopo").

| Ação | Admin | Morador | Convidado |
|---|:---:|:---:|:---:|
| Ver câmeras ao vivo | Todas | Todas | Só grupos liberados |
| Receber alertas no celular | ✅ | ✅ | Opcional |
| Ativar / desativar modo "Fora de casa" | ✅ | ✅ | ❌ |
| Desenhar ou editar áreas protegidas | ✅ | ❌ | ❌ |
| Ligar / desligar privacidade | ✅ | ✅ | ❌ |
| Ver histórico de eventos | ✅ | ✅ | ❌ |
| Cadastrar rostos (reconhecimento facial) | ✅ | ❌ | ❌ |
| Adicionar / remover câmeras | ✅ | ❌ | ❌ |
| Criar / editar grupos de câmeras | ✅ | ❌ | ❌ |
| Gerenciar usuários e papéis | ✅ | ❌ | ❌ |
| Usar o assistente | ✅ | ✅ | ❌ |
| Aprovar ações de risco do assistente (nível 3) | ✅ | ❌ | ❌ |

### Integração com o assistente

O assistente já classifica as ferramentas por nível de risco e pede aprovação antes das ações perigosas. A melhoria é ligar isso aos papéis:

- **Ações de nível 3** (ex.: desativar proteção, movimentar estoque) só podem ser aprovadas por um **Admin**.
- Se um Morador pedir uma ação de nível 3, o assistente **envia o pedido de aprovação para o celular do Admin** em vez de executar.
- Toda aprovação ou recusa fica registrada com **quem aprovou e quando**.

---

## 3. Grupos de câmeras

O Admin agrupa as câmeras por ambiente. Exemplo:

| Grupo | Câmeras |
|---|---|
| Externas | Porta da frente, Portão, Calçada |
| Garagem | Garagem, Rampa |
| Internas | Sala, Corredor |

O que os grupos permitem:

- **Filtrar a central** por grupo (ver só as externas, por exemplo).
- **Ligar o modo "Fora de casa" por grupo**: proteger só as externas à noite, ou tudo quando a casa está vazia.
- **Privacidade por grupo**: com gente em casa, desligar só as **internas** e manter as externas vigiando.
- **Liberar grupos para convidados**: a babá vê só as internas, o porteiro só as externas.

Regras:

- Uma câmera pode estar em mais de um grupo.
- Câmera sem grupo aparece em "Sem grupo" e continua funcionando normalmente.

---

## 4. Segurança da implementação

Login mal feito deixa o sistema pior do que sem login. Requisitos mínimos:

- **Senhas e PINs com hash** (argon2 ou bcrypt). Nunca armazenar em texto puro.
- **Bloqueio após tentativas erradas**: 5 PINs errados bloqueiam o painel por alguns minutos e geram um alerta para o Admin.
- **Sessão com expiração** e possibilidade de revogação.
- **Tudo continua local**: usuários, senhas e permissões ficam no próprio painel, como as imagens. Nada vai para a nuvem.
- **Checagem de permissão no back-end**, não só esconder o botão na interface.

---

## 5. Modelo de dados (sugestão)

```
Usuario
  id, nome, login, senha_hash, pin_hash, papel (admin | morador | convidado),
  ativo, criado_em

Sessao
  id, usuario_id, dispositivo, criada_em, expira_em, revogada

GrupoCamera
  id, nome, cor

CameraGrupo                  (uma câmera em vários grupos)
  camera_id, grupo_id

AcessoConvidado              (quais grupos o convidado pode ver)
  usuario_id, grupo_id

AprovacaoAssistente
  id, acao, nivel, solicitado_por, aprovado_por, status, criado_em
```

---

## 6. Fora do escopo (por enquanto)

Ficam para depois, para não comprometer o prazo do TCC:

- Login com Google ou outras contas externas
- Recuperação de senha por e-mail
- Permissão individual câmera por câmera para cada usuário
- Log de auditoria completo de todas as ações
- Autenticação em dois fatores

---

## 7. Ordem de implementação

- [x] **Etapa 1 — Login**
  - [x] Criação da conta Admin no primeiro uso
  - [x] Login com usuário e senha
  - [x] PIN e bloqueio automático do painel
  - [x] Sessões com expiração no "Íris no celular" (7 dias, uma por aparelho, revogação individual)
- [x] **Etapa 2 — Papéis e permissões**
  - [x] Cadastro e remoção de usuários pelo Admin
  - [x] Papéis Admin / Morador / Convidado
  - [x] Checagem de permissão em cada ação (no main, `src/main/acesso.ts`)
  - [x] Aprovação de ações de nível 3 restrita ao Admin

### Como ficou (diferenças em relação ao plano)

- **Hash com scrypt**, do próprio Node, no lugar de argon2/bcrypt: mesmo papel (função de derivação
  cara de calcular), sem dependência nativa nova para compilar no Electron.
- **Nível 3 pedido por um Morador:** um Admin aprova **no próprio painel**, com usuário e PIN, no
  modal de aprovação. O envio do pedido para o **celular do Admin** fica para a Fase 2, junto com o
  app: hoje o painel do celular só consulta. Toda resposta (aprovada, recusada ou expirada) fica em
  `aprovacoes_assistente`, com quem pediu e quem aprovou, visível em Configurações.
- **5 erros de PIN ou senha** seguram novas tentativas por 5 minutos e viram um evento de sistema:
  entram no histórico, no relatório CSV e na fila de alertas dos celulares.
- **Convidado:** só vê as câmeras dos grupos liberados (nenhum grupo liberado, nenhuma câmera), sem histórico e sem ações. O filtro vale na central e no celular, e é aplicado no main.
- **Celular:** cada aparelho troca o link de pareamento por um token próprio, ligado a quem gerou o
  QR. Pareamentos de antes das contas não voltam sozinhos: é preciso gerar um QR novo.
- **Supabase como banco principal, com cópia no PC.** Contas (com hash, nunca a senha), grupos,
  acesso de convidado, aprovações e eventos (só texto) vão para o Supabase. O PC grava local primeiro
  e põe cada mudança numa fila (`fila_nuvem`), enviada em ordem a cada 15 s. Sem internet a fila
  espera e o painel segue funcionando. Um PC novo, sem contas, restaura tudo do Supabase ao abrir.
  **Rostos e imagens nunca sobem:** o reconhecimento é do painel. Esquema em `supabase/001_iris.sql`
  (RLS ligado, só a chave secreta da central acessa). Teste: `npm run teste:nuvem`.
- [x] **Etapa 3 — Grupos de câmeras**
  - [x] Criar, editar e remover grupos
  - [x] Filtro por grupo na central
  - [x] Acesso de convidado por grupo (também no celular dele)
- [x] **Etapa 4 — Proteção e privacidade por grupo**
  - [x] Modo "Fora de casa" por grupo
  - [x] Privacidade por grupo (pausa as câmeras e tira da análise sem desarmar os outros grupos)

---

## 8. Critérios de aceite

Cada item abaixo deve virar pelo menos um teste automatizado:

- [x] Login com senha correta entra; senha errada é recusada com mensagem genérica.
- [x] 5 PINs errados bloqueiam o painel e geram alerta para o Admin.
- [x] Painel bloqueado mostra as câmeras, mas não permite nenhuma ação.
- [x] Morador **não** consegue editar áreas protegidas, nem chamando a função diretamente.
- [x] Convidado só vê as câmeras dos grupos liberados para ele.
- [x] Pedido de ação de nível 3 feito por Morador gera aprovação para o Admin e **não** executa sozinho.
- [x] Privacidade no grupo "Internas" desliga só as internas; as externas continuam analisando.
- [x] Senhas e PINs não aparecem em texto puro em nenhum arquivo ou banco.

---

# Fase 2 — I.R.I.S em qualquer câmera, no celular e à venda

Ideia sugerida pelo professor: em vez de funcionar só com as câmeras que a loja vende, a I.R.I.S
se adapta à câmera que o cliente **já tem**. Assim o produto principal passa a ser o **software**.

## 9. Funcionar com câmeras de qualquer marca

Hoje a I.R.I.S já aceita webcam, celular (via QR), câmera de rede MJPEG e ESP32-CAM. A proposta é
cobrir as câmeras de segurança comuns no mercado (Intelbras, Hikvision, Dahua, TP-Link Tapo e
genéricas), que quase sempre falam um destes padrões:

| Padrão | O que resolve |
|---|---|
| **RTSP** | Vídeo ao vivo da maioria das câmeras IP e DVR/NVR. É o "cabo universal" das câmeras de segurança. |
| **ONVIF** | Padrão aberto que permite **achar a câmera na rede sozinho**, descobrir o endereço RTSP e mover câmeras com giro (PTZ). |
| **MJPEG / HTTP** | Câmeras mais simples e ESP32-CAM (já suportado). |

Como funciona para o usuário:

1. **Busca automática:** o painel procura câmeras na rede (ONVIF) e mostra a lista com marca e modelo.
2. **Conectar:** a pessoa escolhe a câmera e digita o usuário e a senha **da câmera**. A senha fica só no painel, guardada com criptografia.
3. **Câmera não encontrada:** opção "Adicionar manualmente" com o endereço RTSP. Uma lista de modelos prontos por marca preenche o caminho do RTSP, que muda de fabricante para fabricante.
4. **Teste antes de salvar:** o painel mostra uma prévia ao vivo e avisa se a imagem está lenta ou com resolução baixa demais para o reconhecimento.

Por dentro, cada tipo de câmera vira um **adaptador** com a mesma interface (`conectar`, `ler_quadro`,
`desconectar`). O resto do sistema (reconhecimento, áreas protegidas, alertas) não precisa saber de que marca é a câmera.

O que fica igual: a análise continua **dentro do painel**, sem mandar vídeo para a nuvem.

## 10. Aplicativo para celular

Evolução do "Íris no celular" (hoje um PWA com notificações). O app passa a ser o controle remoto da casa:

**Feito (primeiro passo):** o Íris móvel deixou de ser só consulta. Pela conta da sessão do aparelho, ele
liga e desliga o "Fora de casa" (na casa toda ou por grupo), pausa e retoma grupos em privacidade e
mostra os pedidos de nível 3 para o Admin, que aprova **digitando o PIN** (o celular pareado não basta).
O pedido gera um aviso no celular dos Admins, sem o comando no texto. Responder pelo celular fecha o
modal no painel. A permissão é conferida no main pelo papel da conta do aparelho: Convidado não manda
comando. Teste: `npm run teste:vigilancia` (seção Íris móvel).

**Ainda falta:** vídeo ao vivo (WebRTC), cadastro de rosto pelo celular, relay sem VPN e o APK nativo. O
APK em WebView (Capacitor) perde o push do navegador; ele só vale a pena junto com o Firebase Cloud
Messaging, que precisa de um projeto Firebase da casa.

| Função | Como |
|---|---|
| **Ver câmeras ao vivo** | Vídeo direto do painel para o celular (WebRTC), com troca rápida entre câmeras e grupos. |
| **Receber notificações** | Pessoa detectada, rosto desconhecido, área protegida invadida, com a foto do momento. Toque abre o vídeo ao vivo da câmera. |
| **Cadastrar um rosto** | O app guia a captura dos 3 ângulos pela câmera do celular, com o consentimento da pessoa. As fotos vão para o painel e **não ficam salvas no celular**. |
| **Dar comandos de longe** | Ligar/desligar o modo "Fora de casa", ativar a privacidade, falar com a assistente. Ações de risco continuam pedindo aprovação (seção 2). |
| **Histórico** | Últimos eventos com foto, filtráveis por câmera e por tipo. |

**Acesso fora de casa sem VPN.** Hoje é preciso VPN para usar fora da rede de casa. A proposta é um
**servidor de conexão** (relay) que só faz a ponte entre o celular e o painel:

- o vídeo vai **criptografado de ponta a ponta** (o relay não consegue ver as imagens);
- nada é gravado no meio do caminho;
- o celular precisa ser **pareado** com o painel uma vez (QR code na tela do painel) e entrar com o login da seção 1.

**Tecnologia sugerida:** React Native (Expo) ou Capacitor reaproveitando o React que a I.R.I.S já usa,
publicando para **Android** primeiro (mais barato e rápido de distribuir) e iOS depois.

## 11. I.R.I.S como produto: venda do software

O sistema de estoque (estoque-iris) já tem o tipo de produto **"Software I.R.I.S"** para registrar a venda de licenças, ao lado de câmeras, sensores e fechaduras.

Modelo de venda sugerido:

| Plano | Para quem | Inclui |
|---|---|---|
| **Casa** | Residência pequena | Até 4 câmeras, 1 painel, app para 3 pessoas |
| **Casa Plus** | Residência maior | Até 12 câmeras, grupos de câmeras, app para 8 pessoas |
| **Comércio** | Loja, escritório | Câmeras ilimitadas, vários painéis, relatórios, suporte |

- **Licença** ativada no painel com uma chave. O painel funciona mesmo sem internet; a licença só é revalidada de tempos em tempos.
- **Kit opcional:** quem não tem câmera compra o kit da loja (câmera + sensor + licença), e o estoque registra cada item.
- **Instalação** pode ser vendida como serviço à parte.

## 12. Ordem da Fase 2

- [ ] **Etapa 5 — Adaptadores de câmera:** RTSP, depois ONVIF com busca automática, depois lista de modelos por marca.
- [ ] **Etapa 6 — Relay e pareamento:** acesso fora de casa sem VPN, com criptografia de ponta a ponta.
- [ ] **Etapa 7 — App Android:** ver ao vivo, notificações com foto, comandos.
- [ ] **Etapa 8 — Cadastro de rosto pelo app.**
- [ ] **Etapa 9 — Licenças e planos:** chave de ativação no painel e limites de cada plano.

Critérios de aceite da Fase 2:

- Uma câmera Intelbras ou Hikvision comum aparece na busca automática e mostra imagem em menos de 1 minuto.
- Câmera sem ONVIF funciona pelo cadastro manual de RTSP.
- O app recebe a notificação com foto em até 5 segundos depois da detecção.
- O vídeo ao vivo abre no celular fora da rede de casa, sem VPN, e o relay não consegue ler o conteúdo.
- Cadastro de rosto pelo app não deixa as fotos salvas no celular.
- Plano "Casa" bloqueia a 5ª câmera com uma mensagem clara de como fazer upgrade.
