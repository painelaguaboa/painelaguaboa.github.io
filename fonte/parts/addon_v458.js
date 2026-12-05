/* v4.5.8 (05/12/2026) — análise de UX A3 (26/11): selo de situação nos cards da home.
   Só apresentação. As regras de cálculo e os números dos cards não mudam. */
(function(){
'use strict';
if(!(window.dash&&window.PA))return;
const ROTULO={alerta:'Alerta',atencao:'Atenção',ok:'Em dia'};

PA.sitCard=function(el,sit){
  const btn=el&&el.closest&&el.closest('.mcard');
  if(!btn)return;
  btn.classList.remove('alerta');
  const mv=btn.querySelector('.mv')||btn;
  let selo=mv.querySelector(':scope > .sit-selo');
  if(!sit||sit==='neutro'){
    if(btn.getAttribute('data-sit')) btn.removeAttribute('data-sit');
    if(selo)selo.remove();
    return;
  }
  if(btn.getAttribute('data-sit')!==sit) btn.setAttribute('data-sit',sit);
  if(!selo){
    selo=document.createElement('span');
    selo.className='sit-selo';
    selo.setAttribute('aria-hidden','true');
    mv.appendChild(selo);
  }
  if(selo.textContent!==(ROTULO[sit]||'')) selo.textContent=ROTULO[sit]||'';
};

function nNum(v){const n=Number(v);return Number.isFinite(n)?n:null}
function q(n){return document.querySelector("[data-draw='"+n+"']")}

PA.aplicarSitHome=function(){
  const k=(dash.data('kpis').status==='ok'&&dash.data('kpis').data&&dash.data('kpis').data[0])||null;
  if(k){
    const n=nNum(k.acima160);
    if(n!=null) PA.sitCard(q('m-carga'), n>0?'alerta':'ok');
    const div=nNum(k.abast_div);
    if(div!=null) PA.sitCard(q('m-log'), div>0?'atencao':'neutro');
    PA.sitCard(q('m-ops'),'neutro');
  }
  const pend=dash.data('prural_pend'), pr=dash.data('prural_ok'), elP=q('m-prural');
  if(pend&&pend.status==='ok'&&pend.data) PA.sitCard(elP,'neutro');
  else if(pr&&pr.status==='ok'&&pr.data) PA.sitCard(elP,(pr.data.diasSemNovo>=14)?'atencao':'neutro');
  const im=(window.PA&&PA.raw&&PA.raw.info_militares)||null;
  if(im&&im.ok){
    const n60=(im.resumo&&im.resumo.coletes60)||0;
    PA.sitCard(q('m-im'), n60>0?'atencao':'ok');
  }
  const ci=dash.data('conf_int');
  if(ci&&ci.status==='ok'&&ci.data){
    const kind=ci.data.kind;
    PA.sitCard(q('m-int'), kind==='ok'?'ok':(kind==='vence'?'atencao':'alerta'));
  }
  const vis=dash.data('visitas');
  if(vis&&vis.status==='ok'&&vis.data){
    const n=vis.data.filter(v=>!v.feita&&!v.fora&&/A20028|A20001/.test(v.codigo)).length;
    PA.sitCard(q('m-cri'), n>0?'atencao':'ok');
  }
  const metas=dash.data('metas');
  if(metas&&metas.status==='ok'&&metas.data){
    const n=metas.data.filter(m=>m.abaixo&&!m.semDados).length;
    PA.sitCard(q('m-prod'), n>0?'atencao':'ok');
  }
  try{
    if(PA.rep&&typeof PA.rep.calcular==='function'){
      const r=PA.rep.calcular();
      if(r) PA.sitCard(q('m-repo'), r.linhas.filter(l=>l.st==='repor').length>0?'atencao':'neutro');
    }
  }catch(e){}
  try{
    const itens=((PA.raw&&PA.raw.carta&&PA.raw.carta.itens)||[]).filter(it=>!(PA.vtrFora&&PA.vtrFora((it.prefixo||it.nome||it.viatura)||'')));
    const venc=itens.some(it=>it.alertaOleo==='vencido'||it.alertaMp==='vencido');
    const prox=itens.some(it=>it.alertaOleo==='proximo'||it.alertaMp==='proximo');
    PA.sitCard(q('m-vtr'), venc?'alerta':(prox?'atencao':'neutro'));
  }catch(e){}
};

function ligar(){try{PA.aplicarSitHome()}catch(e){}}
const caixa=document.getElementById('inicio');
if(caixa&&window.MutationObserver){
  const mo=new MutationObserver(function(){if(PA._sitTO)clearTimeout(PA._sitTO);PA._sitTO=setTimeout(ligar,40)});
  mo.observe(caixa,{childList:true,subtree:true,characterData:true});
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',ligar);
else ligar();
setTimeout(ligar,800);
setTimeout(ligar,2500);
})();
