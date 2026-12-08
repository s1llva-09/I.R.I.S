export const workerCelular = `self.addEventListener('push',e=>{let d={title:'I.R.I.S',body:'Novo evento de segurança'};try{d=e.data.json()}catch{}e.waitUntil(self.registration.showNotification(d.title,{body:d.body,tag:d.id,icon:'/icone.png',data:{url:'/?evento='+encodeURIComponent(d.id||'')}}))});self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.openWindow(e.notification.data.url))});self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>new Response('<html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><title>I.R.I.S · Sem conexão</title><body style="color-scheme:dark;background:#061019;color:#eaf2f7;font:15px/1.6 system-ui;margin:0;padding:28px 20px"><main style="max-width:480px;margin:auto"><p style="color:#8ea4b5">Íris</p><h1 style="font-size:26px;font-weight:600">Sem conexão</h1><p style="color:#b6c7d4">Confira a internet, a VPN e se o computador está ligado. Reabra quando a conexão voltar.</p></main></body></html>',{headers:{'Content-Type':'text/html; charset=utf-8'}})))})`

export const paginaCelular = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#061019"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icone.png"><title>I.R.I.S · Segurança</title><style>
:root { color-scheme: dark; font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; background: #061019; color: #eaf2f7; }
* { box-sizing: border-box; }
body { margin: 0 auto; padding: 28px 24px 40px; max-width: 1100px; }
h1 { margin: 4px 0 0; font-size: 28px; font-weight: 600; letter-spacing: -.025em; }
h2 { margin: 0 0 6px; font-size: 17px; font-weight: 600; }
p { margin: 10px 0; }
small, .muted { color: #8ea4b5; }
header { display: flex; justify-content: space-between; gap: 16px; align-items: center; margin-bottom: 24px; }
header small { color: #b6c7d4; font-size: 13px; }
button { font: inherit; font-size: 14px; padding: 11px 14px; background: #142838; color: #eaf2f7; border: 1px solid #22405a; border-radius: 8px; cursor: pointer; }
button:hover:not(:disabled) { background: #183247; }
button.primary { background: #35e0f2; color: #04121a; border-color: #35e0f2; }
button.primary:hover:not(:disabled) { background: #6ae8f6; }
button:disabled { opacity: .5; cursor: not-allowed; }
button:focus-visible, input:focus-visible, summary:focus-visible, a:focus-visible { outline: 2px solid #35e0f2; outline-offset: 3px; }
.panel, article { border: 1px solid #ffffff0e; border-radius: 14px; padding: 20px; margin: 16px 0; background: linear-gradient(180deg, rgb(234 242 247 / 0.028), transparent 68%), #0c1a26; }
nav { display: flex; gap: 6px; margin: 24px 0 18px; padding-bottom: 12px; border-bottom: 1px solid #1a3042; }
nav button { border-color: transparent; background: transparent; }
nav button[aria-pressed=true] { background: #123044; border-color: #1d4a62; color: #eaf2f7; }
main { display: grid; grid-template-columns: repeat(auto-fit,minmax(260px,1fr)); gap: 16px; }
main article { margin: 0; min-width: 0; }
main article p { font-size: 13px; color: #8ea4b5; }
img { width: 100%; aspect-ratio: 4/3; object-fit: contain; background: #06121d; border: 1px solid #16293b; border-radius: 8px; margin-top: 8px; }
.quebrada { display: none !important; }
#status { font-size: 18px; font-weight: 600; }
#erro { color: #ff8b98; white-space: pre-line; }
#erro:empty { display: none; }
.acoes { display: flex; gap: 8px; flex-wrap: wrap; margin: 18px 0; }
details { border-top: 1px solid #1a3042; padding-top: 14px; }
summary { cursor: pointer; font-size: 14px; color: #b6c7d4; }
details p { font-size: 13px; color: #8ea4b5; }
.evento time { font-size: 12px; color: #8ea4b5; }
.evento h2 { margin-top: 8px; }
.evento p { margin: 6px 0; color: #b6c7d4; }
#conexao { font-size: 12px; color: #b6c7d4; padding: 6px 9px; border: 1px solid #22405a; border-radius: 6px; white-space: nowrap; }
a { color: #35e0f2; }
input { font: inherit; color: #eaf2f7; border: 1px solid #22405a; border-radius: 8px; background: #081521; }
label { font-size: 14px; }
[hidden] { display: none !important; }
@media (max-width: 600px) { body { padding: 24px 18px 32px; } header { align-items: flex-start; } h1 { font-size: 26px; } .panel, article { padding: 16px; } main { grid-template-columns: minmax(0,1fr); } }

.mobile-caption { margin: 0 0 8px; font-size: 12px; color: #8ea4b5; }
.mobile-protection #resumo { font-size: 13px; line-height: 1.7; }
.mobile-protection .acoes { margin-bottom: 0; }
.mobile-help details { border: 0; padding: 0; }
.mobile-scope { font-size: 12px; line-height: 1.7; }
nav { position: sticky; top: 12px; z-index: 10; background: #0c1a26; padding: 5px; border: 1px solid #ffffff0e; border-radius: 10px; gap: 5px; }
nav button { flex: 1; text-align: center; border-radius: 5px; }
nav button[aria-pressed=true] { background: #35e0f2; color: #04121a; border-color: transparent; font-weight: 600; }
main article { padding: 16px 0 0; overflow: hidden; }
main article h2, main article p { margin-left: 16px; margin-right: 16px; overflow-wrap: anywhere; }
main article img { display: block; border-radius: 0; margin-top: 14px; }
#sair { background: transparent; font-size: 12px; margin-top: 8px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 0; }
.chip { display: inline-flex; align-items: center; gap: 7px; padding: 8px 12px; border-radius: 999px; font-size: 13px; }
.chip[aria-pressed=true] { background: #123044; border-color: #35e0f2; }
.chip i { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.linha { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid #1a3042; }
.linha:first-child { border-top: 0; }
.linha span { font-size: 14px; }
#aprovacoes { border-color: #f2b84b; }
#aprovacoes h2 { margin-top: 4px; }
#aprovacoes p { font-size: 13px; color: #b6c7d4; overflow-wrap: anywhere; }
#aprovacoes input { width: 100%; padding: 12px; margin: 6px 0 0; letter-spacing: .3em; }
#aprovacoes .acoes { margin: 12px 0 0; }
.vazio { grid-column: 1/-1; text-align: center; padding: 34px 18px; border: 1px dashed #22405a; border-radius: 12px; font-size: 13px; line-height: 1.7; }
.metricas { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 14px 0; }
.metrica { border: 1px solid #ffffff0d; border-radius: 10px; padding: 13px 15px; background: #08151f; }
.metrica small { display: block; font-size: 11.5px; color: #8ea4b5; letter-spacing: .01em; }
.metrica strong { display: block; font-size: 23px; font-weight: 600; letter-spacing: -.02em; margin-top: 3px; }
#analise { font-size: 17px; font-weight: 600; margin: 4px 0; letter-spacing: -.01em; }
#autorizados { font-size: 13px; color: #b6c7d4; }
button.perigo { background: transparent; border-color: #ff8b98; color: #ff8b98; }
.panel, article { overflow-wrap: anywhere; }

/* Camada HUD (a mesma do app do PC): grade, vidro, rótulos de console, orbe */
body { background: radial-gradient(700px 360px at 50% -8%, rgb(53 224 242 / .09), transparent 70%), linear-gradient(rgb(53 224 242 / .035) 1px, transparent 1px) 0 0 / 28px 28px, linear-gradient(90deg, rgb(53 224 242 / .035) 1px, transparent 1px) 0 0 / 28px 28px, #061019; background-attachment: fixed; min-height: 100vh; }
header { justify-content: flex-start; gap: 14px; }
header .orbe { width: 58px; height: 58px; flex-shrink: 0; filter: drop-shadow(0 0 14px rgb(53 224 242 / .35)); }
header .orbe .giro { transform-origin: 50px 50px; animation: girar 22s linear infinite; }
header .orbe .giro2 { transform-origin: 50px 50px; animation: girar 34s linear infinite reverse; }
@keyframes girar { to { transform: rotate(360deg); } }
header > div { flex: 1; }
header small { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 10.5px; letter-spacing: .32em; color: #35e0f2; }
#conexao { border-radius: 999px; font-family: ui-monospace, Consolas, monospace; font-size: 10.5px; letter-spacing: .08em; }
.panel, article { border-color: rgb(53 224 242 / .16); background: linear-gradient(180deg, rgb(53 224 242 / .05), transparent 45%), rgb(10 24 36 / .82); box-shadow: inset 0 1px 0 rgb(234 242 247 / .06), 0 20px 40px -30px rgb(0 0 0 / .9); border-radius: 16px; }
.mobile-caption, .metrica small { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 10px; letter-spacing: .16em; text-transform: uppercase; color: #7fd6e6; }
.metrica { border-color: rgb(53 224 242 / .12); background: rgb(6 16 25 / .6); }
.metrica strong { font-variant-numeric: tabular-nums; }
nav { border-radius: 999px; padding: 4px; background: rgb(10 24 36 / .92); border-color: rgb(53 224 242 / .18); backdrop-filter: blur(10px); }
nav button { border-radius: 999px; }
button { border-radius: 10px; }
button.primary { box-shadow: 0 8px 22px -12px rgb(53 224 242 / .85); }
#iris { display: flex; flex-direction: column; gap: 12px; }
#conversa { display: flex; flex-direction: column; gap: 10px; min-height: 120px; }
.msg { max-width: 88%; padding: 11px 14px; border-radius: 16px; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 14.5px; line-height: 1.55; }
.msg.voce { align-self: flex-end; background: rgb(53 224 242 / .12); border: 1px solid rgb(53 224 242 / .35); border-bottom-right-radius: 5px; }
.msg.iris { align-self: flex-start; background: rgb(10 24 36 / .9); border: 1px solid rgb(53 224 242 / .16); border-bottom-left-radius: 5px; }
.msg.pensando { color: #8ea4b5; font-style: italic; }
.msg.falha { color: #ff8b98; border-color: rgb(255 139 152 / .4); }
.sugestoes { display: flex; flex-wrap: wrap; gap: 6px; }
.sugestoes button { border-radius: 999px; font-size: 13px; padding: 8px 12px; border-color: rgb(53 224 242 / .3); background: transparent; color: #7fd6e6; }
#pergunta { display: flex; gap: 8px; align-items: flex-end; padding: 6px 6px 6px 16px; border: 1px solid rgb(53 224 242 / .25); border-radius: 26px; background: rgb(10 24 36 / .92); position: sticky; bottom: 12px; }
#pergunta textarea { flex: 1; min-height: 40px; max-height: 140px; resize: none; padding: 9px 0; border: 0; background: transparent; color: #eaf2f7; font: inherit; font-size: 16px; outline: none; }
#pergunta button { width: 42px; height: 42px; padding: 0; border-radius: 50%; display: grid; place-items: center; }
.aviso-iris { font-size: 12px; color: #8ea4b5; margin: 0; }
#aprovacoes .mobile-caption { font-size: 10px; }
@media (prefers-reduced-motion: reduce) { header .orbe .giro, header .orbe .giro2 { animation: none; } }

/* Tela única: sem abas; câmeras em carrossel, campo da Íris fixo embaixo, cards brotando em sequência */
body { padding-bottom: 120px; max-width: 640px; }
header h1 { font-size: 24px; }
#subtitulo { margin: 2px 0 0; font-size: 13px; }
.bloco { margin: 22px 0; }
.bloco > .mobile-caption { margin: 0 4px 10px; }
main#cameras { display: flex; gap: 12px; overflow-x: auto; scroll-snap-type: x mandatory; padding-bottom: 6px; scrollbar-width: none; }
main#cameras::-webkit-scrollbar { display: none; }
main#cameras > article { flex: 0 0 min(86%, 420px); scroll-snap-align: start; }
main#cameras > article:only-child { flex-basis: 100%; }
main#cameras > .vazio { flex: 1; }
#eventos .evento { margin: 0 0 10px; }
#eventos:empty::before { content: "Nenhum evento registrado."; display: block; color: #8ea4b5; font-size: 13px; padding: 4px; }
#clima { margin: 2px 0 12px; font-size: 15px; }
#clima strong { font-size: 30px; font-weight: 600; letter-spacing: -.02em; margin-right: 8px; font-variant-numeric: tabular-nums; }
#manchetes details { border-top: 1px solid #1a3042; padding: 11px 0; }
#manchetes details:first-child { border-top: 0; }
#manchetes summary { list-style: none; color: #eaf2f7; font-size: 14px; line-height: 1.45; }
#manchetes summary::-webkit-details-marker { display: none; }
#manchetes summary small { display: block; font-family: ui-monospace, Consolas, monospace; font-size: 10px; letter-spacing: .06em; color: #7fd6e6; margin-bottom: 3px; }
#manchetes details[open] summary { color: #35e0f2; }
#manchetes details p { margin: 8px 0; font-size: 13px; line-height: 1.6; color: #b6c7d4; }
#manchetes details a { font-size: 13px; }
#iris { margin-bottom: 8px; }
#iris .sugestoes { margin-top: 12px; }
#pergunta { position: fixed; left: 12px; right: 12px; bottom: max(12px, env(safe-area-inset-bottom)); max-width: 616px; margin: 0 auto; z-index: 20; backdrop-filter: blur(12px); box-shadow: 0 18px 40px -16px rgb(0 0 0 / .9), 0 0 0 1px rgb(53 224 242 / .08); }
.aviso-iris { margin: 4px 4px 0; }
body > header, body > .panel, body > .bloco { animation: brotar .5s cubic-bezier(.2,.8,.2,1) backwards; }
body > :nth-child(2) { animation-delay: 60ms; } body > :nth-child(3) { animation-delay: 120ms; } body > :nth-child(4) { animation-delay: 180ms; } body > :nth-child(5) { animation-delay: 240ms; } body > :nth-child(6) { animation-delay: 300ms; } body > :nth-child(7) { animation-delay: 360ms; } body > :nth-child(n+8) { animation-delay: 420ms; }
#formCam { display: grid; gap: 6px; margin-top: 14px; }
#formCam label { font-size: 13px; color: #b6c7d4; margin-top: 6px; }
#formCam input { padding: 12px; font-size: 16px; width: 100%; }
#formCam button { margin-top: 10px; }
#achadosCam .linha span { font-size: 13px; overflow-wrap: anywhere; }
#achadosCam:not(:empty) { margin-top: 10px; font-size: 13px; color: #8ea4b5; }
#statusCam:empty { display: none; }
@keyframes brotar { from { opacity: 0; translate: 0 14px; scale: .98; filter: blur(3px); } }
@media (prefers-reduced-motion: reduce) { body > header, body > .panel, body > .bloco { animation: none; } }
</style></head><body><header><svg class="orbe" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" fill="none" stroke="#35e0f2" stroke-opacity=".35" stroke-dasharray="1 4"/><circle class="giro" cx="50" cy="50" r="38" fill="none" stroke="#35e0f2" stroke-opacity=".75" stroke-width="2" stroke-linecap="round" pathLength="100" stroke-dasharray="22 6 8 14 30 20"/><circle class="giro2" cx="50" cy="50" r="31" fill="none" stroke="#35e0f2" stroke-opacity=".3" pathLength="100" stroke-dasharray="10 4"/><path d="M50 34 L30 51 Q40 63 50 63 Q60 63 70 51 Z" fill="none" stroke="#eaf2f7" stroke-width="3" stroke-linejoin="round"/><circle cx="50" cy="51" r="7" fill="none" stroke="#35e0f2" stroke-width="2.4"/><circle cx="50" cy="51" r="2.8" fill="#35e0f2"/></svg><div><small>I.R.I.S</small><h1 id="saudacao">Olá</h1><p id="subtitulo" class="muted">Sua casa, sempre sob os seus olhos.</p></div><span id="conexao">Conectando</span></header>
<section id="aprovacoes" class="panel" hidden aria-live="polite"><p class="mobile-caption">Aprovação pedida à Íris</p><div id="listaAprovacoes"></div></section>
<section class="panel mobile-protection" aria-labelledby="status"><p class="mobile-caption">Proteção do ambiente</p><strong id="status">Verificando o computador…</strong><p id="resumo" class="muted"></p><div id="chips" class="chips" hidden></div><div class="acoes"><button id="armar" class="primary" hidden>Ativar Fora de casa</button><button id="notificar">Ativar notificações</button><button id="atualizar">Atualizar</button></div><p id="erro" role="status"></p></section>
<section id="parear" class="panel" hidden><label for="link">Cole o link privado de pareamento mostrado no PC</label><input id="link" type="password" autocomplete="off" style="width:100%;padding:12px;margin:10px 0"><button id="confirmar">Conectar à Íris</button></section>
<section class="bloco" aria-labelledby="tCameras"><p class="mobile-caption" id="tCameras">Câmeras</p><main id="cameras"></main></section><section id="novaCamera" class="panel" hidden aria-labelledby="tNova"><p class="mobile-caption" id="tNova">Adicionar câmera</p><p class="muted">Ligue a câmera no mesmo Wi-Fi do PC e toque em procurar. O PC precisa estar ligado: é ele que vigia.</p><button id="procurarCam" type="button">Procurar câmeras na rede</button><div id="achadosCam" aria-live="polite"></div><form id="formCam"><label for="camEndereco">Endereço</label><input id="camEndereco" placeholder="http://192.168.0.50:81/stream" autocomplete="off" autocapitalize="off" inputmode="url"><label for="camNome">Nome</label><input id="camNome" placeholder="Porta" maxlength="60"><label for="camAmbiente">Ambiente</label><input id="camAmbiente" placeholder="Entrada" maxlength="60"><button class="primary" type="submit">Salvar câmera</button></form><p id="statusCam" class="muted" role="status"></p></section><section id="hoje" class="panel" hidden aria-labelledby="tHoje"><p class="mobile-caption" id="tHoje">Hoje</p><p id="clima"></p><div id="manchetes"></div></section><section class="bloco" id="blocoEventos" aria-labelledby="tEventos"><p class="mobile-caption" id="tEventos">Últimos eventos</p><section id="eventos"></section></section><section id="reconhecimento" class="panel" hidden aria-labelledby="analise"><p class="mobile-caption">Reconhecimento no PC</p><p id="analise">Verificando o sensor…</p><p id="analiseDetalhe" class="muted"></p><div class="metricas"><div class="metrica"><small>Rostos detectados</small><strong id="mRostos">—</strong></div><div class="metrica"><small>Pessoas autorizadas</small><strong id="mAutorizados">—</strong></div><div class="metrica"><small>Sem correspondência</small><strong id="mDesconhecidos">—</strong></div><div class="metrica"><small>Alarmes recentes</small><strong id="mAlarmes">—</strong></div></div><p id="autorizados"></p></section><section id="privacidade" class="panel" hidden><p class="mobile-caption">Privacidade por grupo</p><p class="muted">Pausar desliga as câmeras do grupo e tira o grupo da análise. Os outros continuam vigiando.</p><div id="listaPrivacidade"></div></section><section id="iris" class="panel" aria-label="Conversar com a Íris"><p class="mobile-caption">Íris</p><div id="conversa" aria-live="polite"><div class="msg iris">Oi! Pergunte sobre a casa, as câmeras, os alertas ou o computador. Daqui eu só consulto: para agir, use o PC.</div></div><div class="sugestoes"><button type="button">Como está a casa agora?</button><button type="button">O que aconteceu hoje?</button><button type="button">O computador está pesado?</button></div></section><form id="pergunta"><textarea id="textoPergunta" rows="1" placeholder="Pergunte à Íris" aria-label="Pergunta para a Íris"></textarea><button class="primary" type="submit" aria-label="Enviar">➤</button></form><p class="aviso-iris">Cada pergunta usa a cota diária de IA do computador.</p><section class="panel mobile-help"><details><summary>Instalar a Íris no celular</summary><p>iPhone: Safari → Compartilhar → Adicionar à Tela de Início. Abra a Íris pelo ícone e toque em Ativar notificações. Requer iOS 16.4 ou mais recente.</p><p>Android: no menu do Chrome, use Instalar aplicativo ou Adicionar à tela inicial. Depois autorize as notificações.</p><p>Fora de casa, conecte a VPN privada para ver as câmeras e o histórico. Alertas push precisam de internet no computador e no celular. Não é necessário deixar a tela aberta para receber notificações após instalar e autorizar.</p></details></section><p class="muted mobile-scope">Áreas protegidas, horários, câmeras e contas são ajustados no computador.</p><button id="sair">Desconectar este navegador</button>
<script>
addEventListener('load',e=>{if(e.target&&e.target.tagName==='IMG')e.target.classList.remove('quebrada')},true);addEventListener('error',e=>{if(e.target&&e.target.tagName==='IMG')e.target.classList.add('quebrada')},true);
const erro=document.getElementById('erro'),status=document.getElementById('status'),resumo=document.getElementById('resumo');let versao=0,assinaturaEventos='',ativo=true,irParaEventos=/^(?!aprovacao-)./.test(new URLSearchParams(location.search).get('evento')||''),timer=null,ocupado=false;
{const h=new Date().getHours();document.getElementById('saudacao').textContent=h<5?'Boa noite':h<12?'Bom dia':h<18?'Boa tarde':'Boa noite'}
let diaEm=0;async function hoje(){if(Date.now()-diaEm<600000)return;diaEm=Date.now();try{const d=await json('/dia');const sec=document.getElementById('hoje'),cl=document.getElementById('clima'),lista=document.getElementById('manchetes');cl.replaceChildren();if(d.clima){const t=document.createElement('strong');t.textContent=Math.round(d.clima.temperatura)+'°';cl.append(t,document.createTextNode(d.clima.descricao+' · '+d.clima.cidade+' · mín '+Math.round(d.clima.minima)+'° máx '+Math.round(d.clima.maxima)+'°'+(d.clima.chuva?' · chuva '+d.clima.chuva+'%':'')))}cl.hidden=!d.clima;lista.replaceChildren();for(const n of d.noticias.slice(0,5)){if(!/^https?:/i.test(n.url))continue;const det=document.createElement('details'),sum=document.createElement('summary'),f=document.createElement('small');f.textContent=n.fonte;sum.append(f,document.createTextNode(n.titulo));const p=document.createElement('p');p.textContent=n.resumo||'A fonte não trouxe um resumo.';const a=document.createElement('a');a.href=n.url;a.target='_blank';a.rel='noreferrer';a.textContent='Ler a matéria completa';det.append(sum,p,a);lista.append(det)}sec.hidden=!d.clima&&!lista.children.length}catch(e){diaEm=0}}
async function json(url){const controle=new AbortController(),tempo=setTimeout(()=>controle.abort(),8000);try{const r=await fetch(url,{signal:controle.signal});if(!r.ok)throw Error(r.status===403?'Pareamento expirado. Abra o QR no computador novamente.':'Não foi possível consultar o computador.');return await r.json()}catch(e){if(controle.signal.aborted)throw Error('O computador não respondeu. Confira a conexão e a VPN.');throw e}finally{clearTimeout(tempo)}}
let ultimo=null,escolhidos=new Set(),assinaturaGrupos='',assinaturaAprov='',assinaturaPriv='';
const armado=v=>!!v&&(v.modo==='armado'||v.modo==='preparando');
async function acao(d){const controle=new AbortController(),tempo=setTimeout(()=>controle.abort(),10000);try{const r=await fetch('/acao',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(d),signal:controle.signal});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.erro||'O computador recusou o comando.')}catch(e){if(controle.signal.aborted)throw Error('O computador não respondeu.');throw e}finally{clearTimeout(tempo)}assinaturaGrupos=assinaturaPriv='';setTimeout(atualizar,300)}
function rotuloArmar(){const b=document.getElementById('armar');b.textContent=armado(ultimo)?'Desativar Fora de casa':escolhidos.size?'Ativar nos grupos escolhidos':'Ativar Fora de casa na casa toda';b.className=armado(ultimo)?'perigo':'primary'}
function reconhecimento(r){const sec=document.getElementById('reconhecimento');sec.hidden=!r;if(!r)return;const t=id=>document.getElementById(id);t('mRostos').textContent=r.sensor?r.rostos:'—';t('mAutorizados').textContent=r.autorizados.length;t('mDesconhecidos').textContent=r.sensor?r.desconhecidos:'—';t('mAlarmes').textContent=r.alarmes.length;
t('analise').textContent=!r.sensor?'Sensor desligado ou sem leitura':r.desconhecidos?r.desconhecidos+(r.desconhecidos===1?' rosto sem correspondência':' rostos sem correspondência'):r.rostos?(r.conhecidos.length?'Reconhecido: '+r.conhecidos.join(', '):r.rostos+(r.rostos===1?' rosto no enquadramento':' rostos no enquadramento')):'Nenhum rosto no enquadramento.';
t('analiseDetalhe').textContent=r.sensor?'Última análise às '+new Date(r.momento).toLocaleTimeString('pt-BR')+'. Comparação facial feita no computador.':'Ligue a câmera ou carregue uma foto na Segurança do PC.';
t('autorizados').textContent=r.autorizados.length?'Cadastrados: '+r.autorizados.join(', '):'Nenhuma pessoa cadastrada.'}
function comandos(v){document.getElementById('novaCamera').hidden=!v.pode.cameras;reconhecimento(v.reconhecimento);const nomes=(v.grupoArmado||[]).map(id=>(v.grupos.find(g=>g.id===id)||{}).nome).filter(Boolean);if(v.modo==='armado'&&nomes.length)status.textContent='Fora de casa · ativo em '+nomes.join(', ');
const b=document.getElementById('armar'),box=document.getElementById('chips');b.hidden=!v.pode.armar;box.hidden=!v.pode.armar||armado(v)||!v.grupos.length;
const sig=JSON.stringify(v.grupos);if(sig!==assinaturaGrupos){assinaturaGrupos=sig;for(const id of [...escolhidos])if(!v.grupos.some(g=>g.id===id&&!g.privacidade))escolhidos.delete(id);box.replaceChildren();for(const g of v.grupos){const c=document.createElement('button');c.type='button';c.className='chip';const i=document.createElement('i');i.style.background=g.cor;c.append(i,document.createTextNode(g.nome+(g.privacidade?' · pausado':'')));c.disabled=g.privacidade;c.setAttribute('aria-pressed',escolhidos.has(g.id));c.onclick=()=>{escolhidos.has(g.id)?escolhidos.delete(g.id):escolhidos.add(g.id);c.setAttribute('aria-pressed',escolhidos.has(g.id));rotuloArmar()};box.append(c)}}rotuloArmar();
const priv=document.getElementById('privacidade');priv.hidden=!v.pode.privacidade||!v.grupos.length;if(sig!==assinaturaPriv){assinaturaPriv=sig;const lista=document.getElementById('listaPrivacidade');lista.replaceChildren();for(const g of v.grupos){const l=document.createElement('div');l.className='linha';const s=document.createElement('span');s.textContent=g.nome+(g.privacidade?' · pausado':'');const t=document.createElement('button');t.textContent=g.privacidade?'Retomar':'Pausar';t.setAttribute('aria-label',(g.privacidade?'Retomar ':'Pausar ')+g.nome);t.onclick=async()=>{t.disabled=true;try{await acao({tipo:'privacidade',id:g.id,ligar:!g.privacidade});erro.textContent=g.privacidade?g.nome+' voltou a vigiar.':g.nome+' em privacidade.'}catch(e){erro.textContent=e.message}finally{t.disabled=false}};l.append(s,t);lista.append(l)}}
const sec=document.getElementById('aprovacoes'),ids=v.aprovacoes.map(a=>a.id).join(',');sec.hidden=!v.aprovacoes.length;if(ids!==assinaturaAprov){if(v.aprovacoes.some(a=>!assinaturaAprov.includes(a.id))&&navigator.vibrate)navigator.vibrate([200,100,200]);assinaturaAprov=ids;const lista=document.getElementById('listaAprovacoes');lista.replaceChildren();for(const a of v.aprovacoes){const d=document.createElement('div');const h=document.createElement('h2');h.textContent=a.solicitante+' pediu uma ação de nível '+a.nivel;const p=document.createElement('p');p.textContent=a.acao.slice(0,500);const pin=document.createElement('input');pin.type='password';pin.inputMode='numeric';pin.autocomplete='off';pin.placeholder='Seu PIN';pin.setAttribute('aria-label','Seu PIN para aprovar');const ok=document.createElement('button');ok.className='primary';ok.textContent='Aprovar';const nao=document.createElement('button');nao.textContent='Recusar';const responder=async sim=>{if(sim&&!pin.value){erro.textContent='Digite o seu PIN para aprovar.';pin.focus();return}ok.disabled=nao.disabled=true;try{await acao({tipo:'aprovar',id:a.id,ok:sim,pin:pin.value});erro.textContent=sim?'Pedido aprovado.':'Pedido recusado.'}catch(e){erro.textContent=e.message}finally{pin.value='';ok.disabled=nao.disabled=false}};ok.onclick=()=>responder(true);nao.onclick=()=>responder(false);const ac=document.createElement('div');ac.className='acoes';ac.append(ok,nao);d.append(h,p,pin,ac);lista.append(d)}}}
async function atualizar(){if(!ativo||ocupado)return;ocupado=true;const ciclo=versao;try{const [cs,v]=await Promise.all([json('/estado'),json('/seguranca')]);if(ciclo!==versao)return;document.getElementById('parear').hidden=true;document.getElementById('conexao').textContent='PC conectado';status.textContent={armado:'Fora de casa · ativo',preparando:'Preparando o monitoramento',desarmado:'Monitoramento desarmado',erro:'Monitoramento indisponível'}[v.modo];ultimo=v;comandos(v);resumo.textContent=v.erro||v.cameras.map(c=>c.nome+': '+(c.erro||'analisando')).join(' · ')||(v.modo==='armado'?'Aguardando dados das câmeras.':'Ative o monitoramento no computador.');const main=document.getElementById('cameras');for(const el of [...main.children])if(el.dataset.id&&!cs.some(c=>c.id===el.dataset.id))el.remove();let vazio=main.querySelector('.vazio');if(!cs.length){if(!vazio){vazio=document.createElement('p');vazio.className='vazio muted';main.append(vazio)}vazio.textContent='Nenhuma câmera conectada ainda. Conecte uma câmera no computador para vê-la aqui.'}else if(vazio){vazio.remove()}for(const c of cs){let el=[...main.children].find(e=>e.dataset.id===c.id);if(!el){el=document.createElement('article');el.dataset.id=c.id;el.append(document.createElement('h2'),document.createElement('p'),document.createElement('img'));main.append(el)}el.querySelector('h2').textContent=c.nome;el.querySelector('p').textContent=c.ambiente+(c.sinal?' · ao vivo':' · sem vídeo recente');const img=el.querySelector('img');img.alt=c.nome;img.hidden=!c.sinal;if(c.sinal){img.onerror=()=>{img.hidden=true};img.src='/frame/'+encodeURIComponent(c.id)+'?v='+Date.now()}else img.removeAttribute('src')}
hoje();if(assinaturaEventos!==JSON.stringify(v.eventos)){assinaturaEventos=JSON.stringify(v.eventos);const eventos=document.getElementById('eventos');eventos.replaceChildren();if(v.eventos.length&&irParaEventos){irParaEventos=false;setTimeout(()=>document.getElementById('blocoEventos').scrollIntoView({behavior:'smooth'}),300)}for(const e of v.eventos.slice(0,8)){const el=document.createElement('article');el.className='evento';const time=document.createElement('time');time.textContent=new Date(e.momento).toLocaleString();const h=document.createElement('h2');h.textContent=e.camera;const p=document.createElement('p');p.textContent=e.texto;el.append(time,h,p);if(e.temImagem){const img=document.createElement('img');img.loading='lazy';img.alt='Imagem do evento';img.src='/evento/'+encodeURIComponent(e.id);el.append(img)}eventos.append(el)}}
}catch(e){if(ciclo!==versao)return;document.getElementById('conexao').textContent='PC sem conexão';status.textContent='Não foi possível verificar a proteção';resumo.textContent=e.message;if(e.message.includes('Pareamento'))document.getElementById('parear').hidden=false;document.querySelectorAll('main img').forEach(i=>{i.hidden=true;i.removeAttribute('src')})}finally{ocupado=false;clearTimeout(timer);if(ativo)timer=setTimeout(atualizar,2000)}}
document.getElementById('atualizar').onclick=atualizar;document.getElementById('armar').onclick=async()=>{const b=document.getElementById('armar'),desligar=armado(ultimo);if(desligar&&!confirm('Desativar o Fora de casa?'))return;b.disabled=true;erro.textContent='';try{await acao(desligar?{tipo:'desarmar'}:{tipo:'armar',grupos:[...escolhidos]});erro.textContent=desligar?'Fora de casa desativado.':'Fora de casa ativado.'}catch(e){erro.textContent=e.message}finally{b.disabled=false}};document.getElementById('confirmar').onclick=async()=>{try{const link=document.getElementById('link');let token=link.value.trim();if(token.includes('#'))token=token.slice(token.indexOf('#')+1);const r=await fetch('/sessao',{method:'POST',headers:{'content-type':'text/plain'},body:token});link.value='';if(!r.ok)throw Error('Link inválido. Copie o link privado no computador.');ativo=true;document.getElementById('notificar').disabled=false;atualizar()}catch(e){erro.textContent=e.message}};
document.getElementById('notificar').onclick=async()=>{const b=document.getElementById('notificar');b.disabled=true;try{if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('Instale a Íris na tela inicial e abra pelo ícone para ativar os alertas.');const permissao=await Notification.requestPermission();if(permissao!=='granted')throw Error('Permita as notificações nas configurações do celular.');await navigator.serviceWorker.register('/sw.js');const reg=await navigator.serviceWorker.ready;const {key}=await json('/push/chave');const raw=atob(key.replace(/-/g,'+').replace(/_/g,'/'));const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));const sub=await reg.pushManager.getSubscription()||await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});const r=await fetch('/push/inscrever',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({subscription:sub.toJSON(),nome:/iPhone|iPad/.test(navigator.userAgent)?'Minha Íris · iPhone':'Minha Íris · celular'})});const resposta=await r.json();if(!r.ok)throw Error(resposta.erro||'Falha ao ativar alertas.');erro.textContent='Alertas ativados neste celular.'}catch(e){erro.textContent=e.message}finally{b.disabled=false}};
(async()=>{try{const token=location.hash.slice(1),busca=new URLSearchParams(location.search);history.replaceState(null,'',location.pathname+(busca.size?'?'+busca:''));if(token){const r=await fetch('/sessao',{method:'POST',headers:{'content-type':'text/plain'},body:token});if(!r.ok)throw Error('Pareamento inválido. Gere outro QR.')}if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});atualizar()}catch(e){erro.textContent=e.message}})();document.getElementById('sair').onclick=async()=>{ativo=false;versao++;clearTimeout(timer);document.querySelector('main').replaceChildren();document.getElementById('eventos').replaceChildren();assinaturaEventos='';diaEm=0;document.getElementById('hoje').hidden=true;try{if('serviceWorker' in navigator){const reg=await navigator.serviceWorker.getRegistration();const sub=await reg?.pushManager?.getSubscription();await sub?.unsubscribe()}}catch{}try{const controle=new AbortController(),tempo=setTimeout(()=>controle.abort(),8000);try{await fetch('/sair',{method:'POST',signal:controle.signal})}finally{clearTimeout(tempo)}}catch(e){erro.textContent='Reconecte para encerrar a sessão, ou revogue o acesso no computador.'}status.textContent='Painel desconectado.';document.getElementById('conexao').textContent='Desconectado';resumo.textContent='';document.getElementById('parear').hidden=false;document.getElementById('notificar').disabled=true;['aprovacoes','privacidade','armar','chips','reconhecimento'].forEach(id=>document.getElementById(id).hidden=true);assinaturaGrupos=assinaturaAprov=assinaturaPriv='';ultimo=null};

{const botao=document.getElementById('procurarCam'),achados=document.getElementById('achadosCam'),form=document.getElementById('formCam'),aviso=document.getElementById('statusCam'),campo=id=>document.getElementById(id);
botao.onclick=async()=>{botao.disabled=true;botao.textContent='Procurando… pode levar até 1 minuto';achados.replaceChildren();aviso.textContent='';const controle=new AbortController(),tempo=setTimeout(()=>controle.abort(),90000);try{const r=await fetch('/cameras/procurar',{signal:controle.signal});if(!r.ok)throw Error(r.status===403?'Sua conta não cadastra câmeras.':'O PC não conseguiu procurar.');const lista=await r.json();if(!lista.length)achados.textContent='Nenhuma câmera nova achada. Confira se ela está ligada e no mesmo Wi-Fi do PC, ou digite o endereço.';for(const a of lista){const l=document.createElement('div');l.className='linha';const s=document.createElement('span');s.textContent=a.url;const b=document.createElement('button');b.type='button';b.textContent='Usar';b.setAttribute('aria-label','Usar '+a.url);b.onclick=()=>{campo('camEndereco').value=a.url;if(!campo('camNome').value)campo('camNome').focus()};l.append(s,b);achados.append(l)}}catch(e){achados.textContent=controle.signal.aborted?'A busca demorou demais. Digite o endereço que aparece no Monitor serial.':e.message}finally{clearTimeout(tempo);botao.disabled=false;botao.textContent='Procurar câmeras na rede'}};
form.onsubmit=async e=>{e.preventDefault();const enviar=form.querySelector('button');enviar.disabled=true;aviso.textContent='';try{const r=await fetch('/cameras',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({endereco:campo('camEndereco').value.trim(),nome:campo('camNome').value.trim(),ambiente:campo('camAmbiente').value.trim()})});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.erro||'O PC recusou a câmera.');aviso.textContent='Câmera '+j.nome+' cadastrada. A imagem aparece em Câmeras em alguns segundos.';form.reset();achados.replaceChildren();setTimeout(atualizar,1500)}catch(err){aviso.textContent=err.message}finally{enviar.disabled=false}}}

{const log=document.getElementById('conversa'),form=document.getElementById('pergunta'),campo=document.getElementById('textoPergunta'),historico=[];let esperando=false;
const bolha=(quem,texto)=>{const d=document.createElement('div');d.className='msg '+quem;d.textContent=texto;log.append(d);d.scrollIntoView({block:'end',behavior:'smooth'});return d};
async function perguntar(texto){texto=texto.trim();if(!texto||esperando)return;esperando=true;campo.value='';bolha('voce',texto);historico.push({role:'user',content:texto});const p=bolha('iris pensando','Íris está pensando…');const controle=new AbortController(),tempo=setTimeout(()=>controle.abort(),90000);
try{const r=await fetch('/conversa',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(historico.slice(-10)),signal:controle.signal});const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(r.status===403?'Pareamento expirado. Abra o QR no computador novamente.':j.erro||'A Íris não respondeu.');const resposta=String(j.texto||'').replace(/[*]{2}(.+?)[*]{2}/g,'$1').trim()||'Sem resposta.';p.className='msg iris';p.textContent=resposta;historico.push({role:'assistant',content:resposta})}
catch(e){historico.pop();p.className='msg iris falha';p.textContent=controle.signal.aborted?'O computador demorou demais para responder.':e.message}finally{clearTimeout(tempo);esperando=false}}
form.onsubmit=e=>{e.preventDefault();perguntar(campo.value)};campo.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();perguntar(campo.value)}};campo.oninput=()=>{campo.style.height='auto';campo.style.height=Math.min(140,campo.scrollHeight)+'px'};
document.querySelectorAll('.sugestoes button').forEach(b=>b.onclick=()=>perguntar(b.textContent))}
</script></body></html>`
