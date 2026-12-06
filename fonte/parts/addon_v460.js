/* v4.6.0 (06/12/2026) — Carga horária redesenhada (pedido do Matheus, 06/12/2026).
   - escolha do militar e do mês no topo; o mês abre sempre no mês ANTERIOR ao corrente (referência fechada);
   - horas cumpridas × horas devidas, saldo em número grande, barra de progresso e legenda curta, sem tabela;
   - horas devidas = 160 h reduzidas na proporção dos dias de férias, licença, dispensa e afastamentos equivalentes;
   - curso (legenda da escala) conta como serviço cumprido: 40 h por semana de curso.
   Os números vêm do mesmo cálculo do "Resumo por militar" (dash 'resumo'); o mês anterior é lido pelo quadro oculto do painel. Nenhum dado fica no HTML. */
(function(){
'use strict';
if(!(window.dash&&window.PA))return;
if(/[?&]pasub=1(&|$)/.test(location.search))return;
const MES=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const M3=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const ymAdd=(ym,k)=>{const a=+ym.slice(0,4),m=+ym.slice(5,7);const t=a*12+(m-1)+k;return Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0')};
const ymTxt=ym=>MES[+ym.slice(5,7)-1]+'/'+ym.slice(0,4);
const ymCurto=ym=>M3[+ym.slice(5,7)-1]+'/'+ym.slice(0,4);
const r1=v=>Math.round(v*10)/10;
const num=v=>{const r=r1(v);return Math.abs(r)<0.05?'0':(Number.isInteger(r)?String(r):r.toFixed(1).replace('.',','))};
const hh=v=>num(v)+' h';
const sh=v=>{const r=r1(v);return (r>0.049?'+':r<-0.049?'\u2212':'')+num(Math.abs(r))+' h'};
const E=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
const plural=(n,u,p)=>n+' '+(n===1?u:p);
PA.carga=PA.carga||{};
const S=PA.carga;S.ym=S.ym||null;

/* ---------- meses: o padrão é sempre o mês anterior ao corrente ---------- */
S.cur=()=>PA.M&&PA.M.ym;
S.ant=()=>S.cur()?ymAdd(S.cur(),-1):null;
S.meses=()=>{const c=S.cur();return c?[ymAdd(c,-1),c,ymAdd(c,-2)]:[]};
S.escolhido=()=>{const c=S.cur();if(!c)return null;if(!S.ym||S.meses().indexOf(S.ym)<0)S.ym=ymAdd(c,-1);return S.ym};

/* ---------- linhas de um mês (corrente = resumo ao vivo; anteriores = leitura do quadro oculto) ---------- */
const cacheMes={};
function linhasCorrente(){
  const R=dash.data('resumo');if(R.status!=='ok'||!Array.isArray(R.data))return null;
  return {ok:R.data.length>0,rows:R.data,aviso:''}}
function dadosMes(ym){
  if(ym===S.cur())return linhasCorrente()||{pend:true};
  const hit=cacheMes[ym];
  if(hit&&hit.estado==='ok')return hit.v;
  if(hit&&hit.estado==='erro')return {erro:true};
  if(!hit){cacheMes[ym]={estado:'carregando'};
    Promise.resolve(PA.rep&&PA.rep.ler?PA.rep.ler(ym):null).then(v=>{cacheMes[ym]={estado:v?'ok':'erro',v};redesenha()}).catch(()=>{cacheMes[ym]={estado:'erro'};redesenha()})}
  return {pend:true}}
function redesenha(){try{dash.draw('carga-simples');dash.draw('carga-pessoal')}catch(e){}}
S.redesenha=redesenha;

/* ---------- cálculo de um militar ---------- */
function calc(r,ym){
  const corrente=ym===S.cur();
  const dev=r.limite, cum=r.horas_reais;
  const proj=r.projecao!=null?r.projecao:cum;
  const saldo=corrente?r1(proj-dev):r1(cum-dev);
  const af=r.dias_afastado||0, dm=r.dias_mes||0;
  return {militar:r.militar,ym,corrente,dev,cum,proj,saldo,af,dm,abat:r1(160-dev),
    ferias:r.dias_ferias||0,licenca:r.dias_licenca||0,dispensa:r.dias_dispensa||0,outros:r.dias_outros_afast||0,
    curso:r.dias_curso||0,hCurso:r.horas_curso||0,semReg:r.sem_registro||0,hPend:r.horas_pendentes||0,rh:r.rh||0,
    pct:dev>0?Math.max(0,Math.min(100,cum/dev*100)):100}}
function situ(c){const s=c.saldo;if(s>0.049)return {k:'mais',t:'Acima das horas devidas',n:sh(s)+' a mais'};if(s<-0.049)return {k:'menos',t:'Abaixo das horas devidas',n:sh(s).replace('\u2212','\u2212')+' faltando'};return {k:'ok',t:'Em dia',n:'Em dia'}}

/* ---------- peças de tela ---------- */
function barra(c,peq){
  const b=E('div','cg-bar'+(peq?' peq':'')+' cg-'+situ(c).k);b.setAttribute('role','img');
  b.setAttribute('aria-label',hh(c.cum)+' cumpridas de '+hh(c.dev)+' devidas ('+Math.round(c.pct)+'%)');
  if(c.corrente&&c.dev>0&&c.proj>c.cum){const pp=E('div','cg-projb');pp.style.width=Math.round(Math.min(100,c.proj/c.dev*100)*10)/10+'%';b.appendChild(pp)}
  const f=E('div','cg-fill');f.style.width=Math.round(c.pct*10)/10+'%';b.appendChild(f);return b}
function seletor(el,fixo){
  const k=E('div','cg-sel');
  if(!fixo){
    const lab=E('label','cg-lab','Militar');const id='cg-mil-'+Math.random().toString(36).slice(2,7);lab.htmlFor=id;
    const sel=E('select','cg-select');sel.id=id;sel.setAttribute('aria-label','Militar');
    sel.appendChild(new Option('Escolha o militar',''));
    const g=dash.data('grade');
    const nomes=g.status==='ok'&&g.data?[...new Map(g.data.map(r=>[r.militar,+String(r.matricula||'').replace(/[^0-9]/g,'')||9e9])).entries()].sort((a,b)=>a[1]-b[1]).map(x=>x[0]):[];
    nomes.forEach(n=>sel.appendChild(new Option(n,n)));sel.value=PA.selMil&&nomes.indexOf(PA.selMil)>=0?PA.selMil:'';
    sel.addEventListener('change',()=>escolheMil(sel.value));
    k.append(lab,sel)}
  const lab2=E('div','cg-lab','Mês');lab2.id='cg-lab-mes-'+(fixo?'p':'g');k.appendChild(lab2);
  const g2=E('div','cg-chips');g2.setAttribute('role','radiogroup');g2.setAttribute('aria-labelledby',lab2.id);
  const ym0=S.escolhido(),ms=S.meses(),leg={};leg[ms[0]]='mês anterior';leg[ms[1]]='mês atual';leg[ms[2]]='dois meses atrás';
  ms.forEach(ym=>{const b=E('button','cg-chip'+(ym===ym0?' on':''));b.type='button';b.setAttribute('role','radio');b.setAttribute('aria-checked',ym===ym0?'true':'false');
    b.append(E('b',null,ymCurto(ym)),E('small',null,leg[ym]));
    b.addEventListener('click',()=>{S.ym=ym;redesenha();setTimeout(()=>{const c=[...document.querySelectorAll('.cg-chip.on')].find(x=>x.offsetParent!==null);if(c)try{c.focus({preventScroll:true})}catch(e){}},60)});g2.appendChild(b)});
  k.appendChild(g2);el.appendChild(k)}
function escolheMil(nome){
  PA.selMil=nome||null;
  try{if(nome)localStorage.setItem('pa_mil',nome);else localStorage.removeItem('pa_mil')}catch(e){}
  ['sel-mil','sel-mil-home'].forEach(id=>{const s=document.getElementById(id);if(s&&(!nome||[...s.options].some(o=>o.value===nome)))s.value=nome||''});
  ['meu','ext-sel','ext-horas','grade','t-resumo','t-fora-res','t-fora','t-conf','t-kmt','t-kmmil','repo-pessoal','repo-destaque'].forEach(n=>{try{dash.draw(n)}catch(e){}});
  redesenha()}
function blocoMilitar(c){
  const sit=situ(c),box=E('div','cg-res cg-'+sit.k);
  box.appendChild(E('h3','cg-nome',c.militar+' · '+ymTxt(c.ym)+(c.corrente?' (em andamento)':'')));
  const par=E('div','cg-par');
  const a=E('div','cg-n');a.append(E('span','cg-big',num(c.cum)),E('span','cg-un',' h'),E('span','cg-leg','cumpridas'+(c.corrente?' até agora':'')));
  const b=E('div','cg-n dev');b.append(E('span','cg-big',num(c.dev)),E('span','cg-un',' h'),E('span','cg-leg','devidas'));
  par.append(a,b);box.appendChild(par);
  box.appendChild(barra(c));
  const s=E('div','cg-saldo cg-'+sit.k);s.append(E('span','cg-saldo-t','Saldo'),E('b',null,sit.k==='ok'?'Em dia':sh(c.saldo)),E('span','cg-saldo-d',sit.k==='mais'?'a mais que o devido':sit.k==='menos'?'faltando para o devido':'cumpridas = devidas'));
  box.appendChild(s);
  if(c.corrente)box.appendChild(E('p','cg-nota','Mês em andamento: previsão de '+hh(c.proj)+' no fim do mês com a escala dos próximos dias. O saldo acima já usa essa previsão.'));
  /* de onde vêm os números */
  const ul=E('ul','cg-lista');
  const li=(t,v,cl)=>{const l=E('li',cl||null);l.append(E('span',null,t),E('b',null,v));ul.appendChild(l)};
  li('Mês cheio','160 h');
  if(c.abat>0.049){const partes=[];if(c.ferias)partes.push(plural(c.ferias,'dia de férias','dias de férias'));if(c.licenca)partes.push(plural(c.licenca,'dia de licença','dias de licença'));if(c.dispensa)partes.push(plural(c.dispensa,'dia de dispensa','dias de dispensa'));if(c.outros)partes.push(plural(c.outros,'dia de outro afastamento','dias de outro afastamento'));
    li('Abatido ('+(partes.join(', ')||plural(c.af,'dia','dias'))+')','\u2212 '+hh(c.abat),'abat')}
  li('Horas devidas',hh(c.dev),'tot');
  const turnos=r1(c.cum-c.hCurso);
  li('Cumpridas em turnos e atividades',hh(turnos));
  if(c.curso>0&&c.hCurso>0)li('Curso ('+plural(c.curso,'dia','dias')+', 40 h por semana)',hh(c.hCurso),'curso');
  li('Total cumprido',hh(c.cum),'tot');
  box.appendChild(ul);
  if(c.semReg>0)box.appendChild(E('p','cg-aviso',plural(c.semReg,'turno sem lançamento','turnos sem lançamento')+' no CONTROLE ('+hh(c.hPend)+'). Quando for lançado, o saldo muda.'));
  if(c.rh>0)box.appendChild(E('p','cg-nota',plural(c.rh,'dia de reposição de folga (RH)','dias de reposição de folga (RH)')+' na escala do mês.'));
  return box}
function listaGeral(rows,ym){
  const w=E('div','cg-geral');
  w.appendChild(E('h3','cg-sub','Todos os militares · '+ymTxt(ym)));
  const l=E('div','cg-linhas');
  rows.slice().sort((a,b)=>a.ordem-b.ordem).forEach(r=>{const c=calc(r,ym),sit=situ(c);
    const b=E('button','cg-lin cg-'+sit.k+(PA.selMil===r.militar?' on':''));b.type='button';
    b.setAttribute('aria-label',r.militar+': '+hh(c.cum)+' cumpridas de '+hh(c.dev)+' devidas, saldo '+(sit.k==='ok'?'em dia':sh(c.saldo))+'. Toque para ver o detalhe.');
    const t=E('div','cg-lin-t');t.append(E('span','cg-lin-n',r.militar),E('span','cg-lin-s',(sit.k==='ok'?'Em dia':sh(c.saldo))+(c.corrente?' previsto':'')));
    const u=E('div','cg-lin-h',(c.corrente?hh(c.cum)+' até agora · previsão de '+hh(c.proj)+' (devidas: '+hh(c.dev)+')':hh(c.cum)+' de '+hh(c.dev))+(c.af>0?' · '+plural(c.af,'dia abatido','dias abatidos'):'')+(c.curso>0&&c.hCurso>0?' · curso '+hh(c.hCurso):''));
    b.append(t,barra(c,true),u);
    b.addEventListener('click',()=>{escolheMil(r.militar);const d=document.querySelector('[data-draw=carga-simples] .cg-res');if(d&&d.scrollIntoView)d.scrollIntoView({block:'start',behavior:'smooth'})});l.appendChild(b)});
  w.appendChild(l);
  w.appendChild(E('p','cg-nota','Toque em um militar para ver o detalhe.'));return w}
function legenda(){
  const d=E('details','cg-como');d.appendChild(E('summary',null,'Como ler'));
  const ul=E('ul','cg-regras');
  ['Horas devidas: 160 h por mês, reduzidas na proporção dos dias de férias, licença, dispensa e afastamentos equivalentes (por exemplo, 12 dias de 30 abatem 40%).',
   'Horas cumpridas: turnos lançados no CONTROLE, com pré-turno de 30 min, compensação noturna (23h às 5h) e serviços fora da escala.',
   'Curso (por exemplo, o Curso de Patrulha Rural): cada dia conta 8 h, até 40 h por semana, como serviço cumprido. Quem está em curso e quem está afastado vem da legenda da escala.',
   'Saldo = cumpridas − devidas. Positivo é “a mais” (pode gerar reposição de folga, veja o quadro abaixo); negativo é “faltando”.',
   'O painel abre sempre no mês anterior, que já está fechado. O mês atual é parcial e usa a previsão da escala.'].forEach(x=>ul.appendChild(E('li',null,x)));
  d.appendChild(ul);return d}
function msg(el,txt,cls){el.appendChild(E('p',cls||'sub',txt))}

/* ---------- Carga horária (tela geral) ---------- */
dash.draw('carga-simples',el=>{
  el.replaceChildren();
  if(!PA.M){msg(el,'—');return}
  if(PA.rep&&PA.rep.carregar&&!/[?&]pasub=1/.test(location.search)){try{PA.rep.carregar()}catch(e){}}
  seletor(el,false);
  const ym=S.escolhido(),d=dadosMes(ym);
  if(d.pend){const p=E('p','cg-carregando','Calculando as horas de '+ymTxt(ym)+'… a leitura leva alguns segundos.');p.setAttribute('role','status');el.appendChild(p);el.setAttribute('aria-busy','true');return}
  el.removeAttribute('aria-busy');
  if(d.erro||!d.ok||!d.rows||!d.rows.length){msg(el,'Sem escala lançada para '+ymTxt(ym)+' neste painel'+(d.aviso?' ('+d.aviso+')':'')+'. Escolha outro mês.','cg-aviso');el.appendChild(legenda());return}
  const mil=PA.selMil&&d.rows.find(r=>r.militar===PA.selMil);
  if(mil)el.appendChild(blocoMilitar(calc(mil,ym)));
  else if(PA.selMil)msg(el,PA.selMil+' não consta na escala de '+ymTxt(ym)+'.','cg-aviso');
  else msg(el,'Escolha o militar acima para ver o detalhe. A lista abaixo mostra todos.','cg-nota');
  el.appendChild(listaGeral(d.rows,ym));
  el.appendChild(legenda());
});

/* ---------- Carga horária na Situação individual (militar já escolhido no topo da aba) ---------- */
dash.draw('carga-pessoal',el=>{
  el.replaceChildren();
  if(!PA.M)return;
  if(!PA.selMil){return}
  if(PA.rep&&PA.rep.carregar){try{PA.rep.carregar()}catch(e){}}
  el.appendChild(E('h3','rep-h','Carga horária'));
  seletor(el,true);
  const ym=S.escolhido(),d=dadosMes(ym);
  if(d.pend){const p=E('p','cg-carregando','Calculando as horas de '+ymTxt(ym)+'…');p.setAttribute('role','status');el.appendChild(p);return}
  if(d.erro||!d.ok||!d.rows||!d.rows.length){msg(el,'Sem escala lançada para '+ymTxt(ym)+' neste painel. Escolha outro mês.','cg-aviso');return}
  const mil=d.rows.find(r=>r.militar===PA.selMil);
  if(!mil){msg(el,PA.selMil+' não consta na escala de '+ymTxt(ym)+'.','cg-aviso');return}
  el.appendChild(blocoMilitar(calc(mil,ym)));
  el.appendChild(legenda());
});
const selP=document.getElementById('sel-mil');if(selP)selP.addEventListener('change',()=>{try{dash.draw('carga-simples');dash.draw('carga-pessoal')}catch(e){}});
const selH=document.getElementById('sel-mil-home');if(selH)selH.addEventListener('change',()=>{try{dash.draw('carga-simples');dash.draw('carga-pessoal')}catch(e){}});
try{if(!PA.selMil){const g=localStorage.getItem('pa_mil');if(g)PA.selMil=g}}catch(e){}
PA.carga.resultado=function(){const ym=S.escolhido(),d=dadosMes(ym);if(!d||d.pend||!d.rows)return null;return {ym,cur:S.cur(),rows:d.rows.map(r=>{const c=calc(r,ym);return {militar:r.militar,cum:c.cum,dev:c.dev,saldo:c.saldo,af:c.af,curso:c.curso,hCurso:c.hCurso,pct:c.pct}})}};
})();
/* o gráfico e a tabela ficam dentro de "Detalhes técnicos": ao abrir, redesenha para medir a largura certa */
(function(){const d=document.getElementById('carga-tecnica');if(d)d.addEventListener('toggle',()=>{if(d.open){try{dash.draw('g-proj');dash.draw('t-resumo')}catch(e){}}})})();
