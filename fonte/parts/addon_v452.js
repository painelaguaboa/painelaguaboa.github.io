/* v4.5.2–v4.5.4 (02/12/2026) — Gestão de Reposição de Folga (Carga horária, Situação individual e destaque da tela inicial).
   Regras (pedido do Matheus, 02/12/2026):
   - saldo do mês anterior = horas registradas no mês − limite do mês (160 h menos a proporção de férias, licença e dispensa), pelo mesmo cálculo do resumo do painel;
   - reposição disponível quando o acúmulo passa de 10 h, no mesmo trimestre civil do acúmulo; atenção quando a projeção indica que pode passar;
   - a reposição acontece dentro do mesmo trimestre (jan–mar, abr–jun, jul–set, out–dez); na virada o saldo não passa adiante;
   - o painel mostra o saldo em número grande e as horas do mês (160 h) e do trimestre (480 h); não mostra quantidade de dias nem datas de reposição.
   O mês anterior vem do mesmo servidor (?mes=AAAA-MM), lido por um quadro oculto do próprio painel; nenhum dado fica no HTML. */
(function(){
'use strict';
if(!(window.dash&&window.PA))return;
const SUB=/[?&]pasub=1(&|$)/.test(location.search);
PA.rep=PA.rep||{};
if(SUB)return; /* o quadro oculto só calcula o resumo do mês; não monta o card nem abre outros quadros */
const MESES=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const DOW=['dom','seg','ter','qua','qui','sex','sáb'];
const GRAD={SGT:'Sargento',CB:'Cabo',SD:'Soldado',TEN:'Tenente',SUBTEN:'Subtenente',CAP:'Capitão',MAJ:'Major',CEL:'Coronel',ST:'Subtenente'};
const CFG=()=>({lim10:+window.PA_REP_LIMITE_ACUMULO||10,mes:+window.PA_REP_LIMITE_MES||160,tri:+window.PA_REP_LIMITE_TRI||480,
  minDia:window.PA_REP_MIN_EFETIVO_DIA!=null?+window.PA_REP_MIN_EFETIVO_DIA:4,minTurno:window.PA_REP_MIN_TURNO!=null?+window.PA_REP_MIN_TURNO:2,
  antec:window.PA_REP_ANTECEDENCIA_DIAS!=null?+window.PA_REP_ANTECEDENCIA_DIAS:2,hturno:+window.PA_REP_HORAS_TURNO||10.5});
const r1=v=>Math.round(v*10)/10;
const fmt=(v,p=1)=>PA.fmtN(Math.abs(v)<0.05?0:v,p);
const fl=v=>fmt(v,Number.isInteger(Math.round(v*10)/10)?0:1); /* horas devidas: inteiro quando exato (160), uma casa quando há dias abatidos */
const fmtS=(v,p=1)=>(v>0.049?'+':'')+fmt(v,p);
const ymAdd=(ym,k)=>{const a=+ym.slice(0,4),m=+ym.slice(5,7);const t=a*12+(m-1)+k;return Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0')};
const ymTxt=ym=>MESES[+ym.slice(5,7)-1]+'/'+ym.slice(0,4);
const hojeBR=()=>new Date(Date.now()-3*3600e3).toISOString().slice(0,10);
const E=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
const nomeLongo=m=>{const p=String(m||'').trim().split(/\s+/);const g=GRAD[(p[0]||'').toUpperCase()];return g?[g].concat(p.slice(1)).join(' '):String(m||'')};
const NUM=()=>String(window.WHATSAPP_SGT||'').replace(/\D/g,'');

const fmtBR=(v,p=1)=>{const n=r1(v),z=Math.abs(n)<0.05;const a=z?0:Math.abs(n);return (n>0.049?'+':n<-0.049?'\u2212':'')+a.toFixed(p).replace('.',',')};
const fmtAcum=v=>v==null?'—':fmtBR(v)+' h'+(v>0.049?' acumuladas':'');
const triQ=ym=>({y:+ym.slice(0,4),q:Math.floor((+ym.slice(5,7)-1)/3)});
const mesmoTri=(a,b)=>{const A=triQ(a),B=triQ(b);return A.y===B.y&&A.q===B.q};
const triRot=ym=>['jan–mar','abr–jun','jul–set','out–dez'][triQ(ym).q]+'/'+ym.slice(0,4);
const mesLim=c=>fmt(c.mes,0)+' h';
const triLim=c=>fmt(c.tri,0)+' h';


/* ---------- leitura do mês anterior e dos meses do trimestre (quadro oculto do próprio painel) ---------- */
const MEM={};
function lerMes(ym){
  if(MEM[ym])return MEM[ym];
  MEM[ym]=new Promise(res=>{
    try{const c=JSON.parse(sessionStorage.getItem('pa_rep2_'+ym)||'null');if(c&&c.v&&Date.now()-c.t<600000){res(c.v);return}}catch(e){}
    try{Object.keys(localStorage).filter(k=>new RegExp('^pa_v[0-9]+t?_dados_'+ym+'$').test(k)).forEach(k=>localStorage.removeItem(k))}catch(e){}
    const f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.tabIndex=-1;f.title='Leitura de '+ymTxt(ym);
    f.style.cssText='position:fixed;left:-9999px;top:0;width:1024px;height:700px;border:0;visibility:hidden';
    const t0=Date.now();let fim=false,iv=null;
    const acabar=(v,guardar)=>{if(fim)return;fim=true;clearInterval(iv);try{f.remove()}catch(e){}if(guardar){try{sessionStorage.setItem('pa_rep2_'+ym,JSON.stringify({t:Date.now(),v}))}catch(e){}}res(v)};
    iv=setInterval(()=>{
      try{const w=f.contentWindow;
        if(w&&w.dash&&w.dash.pronto&&w.dash.pronto()&&w.PA&&w.PA.M&&w.PA.M.ym===ym){
          const r=w.dash.data('resumo');const av=w.document.getElementById('aviso-mes');const aviso=av&&!av.hidden?String(av.textContent||''):'';
          const rows=r.status==='ok'&&Array.isArray(r.data)?r.data.map(x=>({ordem:x.ordem,militar:x.militar,horas_reais:x.horas_reais,horas_escala:x.horas_escala,limite:x.limite,projecao:x.projecao,saldo:x.saldo,saldo_completo:x.saldo_completo,sem_registro:x.sem_registro,horas_pendentes:x.horas_pendentes,dias_afastado:x.dias_afastado,dias_ferias:x.dias_ferias,dias_licenca:x.dias_licenca,dias_dispensa:x.dias_dispensa,dias_outros_afast:x.dias_outros_afast,dias_curso:x.dias_curso,horas_curso:x.horas_curso,dias_mes:x.dias_mes,fora_escala:x.fora_escala,rh:x.rh})):[];
          acabar({ym,ok:rows.length>0,rows,aviso},true);return}
      }catch(e){}
      if(Date.now()-t0>150000)acabar({ym,ok:false,rows:[],aviso:'Tempo esgotado na leitura do mês.'},false)},700);
    f.src=location.pathname+'?mes='+ym+'&pasub=1';document.body.appendChild(f);
  });
  return MEM[ym];
}
const ST={estado:'idle',meses:{},p:null};
PA.rep.ler=lerMes;PA.rep.estadoMes=()=>ST;
PA.rep.mesesNecessarios=function(){const cur=PA.M&&PA.M.ym;if(!cur)return [];const m=+cur.slice(5,7);const q0=Math.floor((m-1)/3)*3+1;const out=[ymAdd(cur,-1)];
  for(let k=q0;k<m;k++){const ym=cur.slice(0,4)+'-'+String(k).padStart(2,'0');if(out.indexOf(ym)<0)out.push(ym)}return out};
PA.rep.carregar=function(){
  if(ST.p)return ST.p;ST.estado='carregando';
  const L=PA.rep.mesesNecessarios();
  ST.p=Promise.all(L.map(lerMes)).then(v=>{L.forEach((ym,i)=>{ST.meses[ym]=v[i]});ST.estado='pronto';redesenhar()}).catch(()=>{ST.estado='erro';redesenhar()});
  return ST.p};

function redesenhar(){try{dash.draw('repo-geral');dash.draw('repo-pessoal');dash.draw('repo-destaque');dash.draw('m-repo')}catch(e){}}

/* ---------- cálculo ---------- */
PA.rep.calcular=function(){
  const R=dash.data('resumo'),G=dash.data('grade');if(R.status!=='ok'||!R.data||G.status!=='ok'||!G.data||!PA.M)return null;
  const c=CFG(),cur=PA.M.ym,ant=ymAdd(cur,-1),hoje=hojeBR(),hojeYm=hoje.slice(0,10).slice(0,7);
  const mAnt=ST.meses[ant];const q0=Math.floor((+cur.slice(5,7)-1)/3)*3+1;
  const mesTri=[];for(let k=q0;k<+cur.slice(5,7);k++)mesTri.push(cur.slice(0,4)+'-'+String(k).padStart(2,'0'));
  const antMesmo=mesmoTri(ant,cur);
  const REG=/^(CPR|DSP|CFS|TC|RH|DP|L|F|FÉRIAS|FERIAS)$/i;
  const porMil={};G.data.forEach(g=>{(porMil[g.chave+'|'+g.militar]=porMil[g.chave+'|'+g.militar]||{})[g.dia]=g});
  const diaMin=(cur<hojeYm)?99:(cur>hojeYm?0:(+hoje.slice(8,10)+c.antec));
  const linhas=R.data.map(r=>{
    const a=mAnt&&mAnt.ok?mAnt.rows.find(x=>x.ordem===r.ordem):null;
    const A=a?a.saldo:null,Ac=a?a.saldo_completo:null,P=r.saldo;
    const Ause=antMesmo&&A!=null?A:0;
    const fim=r1(Ause+P);
    let tri_h=r.projecao,tri_l=r.limite,tri_n=1;const faltam=[];
    mesTri.forEach(ym=>{const m=ST.meses[ym];const x=m&&m.ok?m.rows.find(y=>y.ordem===r.ordem):null;if(x){tri_h+=x.horas_reais;tri_l+=x.limite;tri_n++}else faltam.push(ym)});
    const tri_s=r1(tri_h-tri_l);
    let st='ok';
    if(antMesmo&&A!=null&&A>c.lim10&&fim>c.lim10)st='repor';
    else if(antMesmo&&fim>=c.lim10/2&&P>0)st='atencao';
    const cap=antMesmo?Math.max(0,Math.min(fim,tri_s)):0;
    const fut=Object.values(porMil[Object.keys(porMil).find(k=>k.split('|')[1]===r.militar)]||{}).filter(g=>g.situacao==='Previsto'&&g.horas_escala>0&&!REG.test(g.codigo));
    const ht=fut.length?r1(d3.median(fut,g=>g.horas_escala)):c.hturno;
    let n=0,h=0;
    if((st==='repor'||(st==='atencao'&&fim>c.lim10))&&cap>0){n=Math.floor(cap/ht);h=n>0?r1(n*ht):r1(cap)}
    return {ordem:r.ordem,militar:r.militar,ant:ant,A,Ac,pend:a?a.horas_pendentes:0,sem_reg_ant:a?a.sem_registro:0,limAnt:a?a.limite:null,hAnt:a?a.horas_reais:null,
      P,proj:r.projecao,lim:r.limite,hCur:r.horas_reais,fim,tri_h:r1(tri_h),tri_l:r1(tri_l),tri_s,tri_n,tri_faltam:faltam,st,cap:r1(cap),n,h,ht,datas:[],alt:[],semAnt:A==null,antMesmo}});
  return {cfg:c,cur,ant,mesesTri:mesTri,mAnt:mAnt||null,linhas,hoje,diaMin,antMesmo,triRot:triRot(cur)};
};
PA.rep.resultado=function(){const k=PA.rep.calcular();if(!k)return null;
  return {cur:k.cur,ant:k.ant,meses_tri:k.mesesTri,hoje:k.hoje,diaMin:k.diaMin,cfg:k.cfg,antOk:!!(k.mAnt&&k.mAnt.ok),antMesmo:k.antMesmo,triRot:k.triRot,
    linhas:k.linhas.map(l=>({ordem:l.ordem,A:l.A,Ac:l.Ac,hAnt:l.hAnt,limAnt:l.limAnt,sem_reg_ant:l.sem_reg_ant,pend:l.pend,P:l.P,hCur:l.hCur,lim:l.lim,fim:l.fim,tri_h:l.tri_h,tri_l:l.tri_l,tri_s:l.tri_s,tri_faltam:l.tri_faltam,st:l.st,cap:l.cap,n:l.n,h:l.h,ht:l.ht,datas:[],
      wpp:wppLink(l,k)}))}};
const STXT={ok:'Em dia',atencao:'Atenção',repor:'Reposição disponível'};
/* ---------- WhatsApp (sem quantidade de dias nem datas) ---------- */
function wppTexto(l,k){
  let x;
  if(l.A!=null&&l.antMesmo&&l.A>0){x=fmtAcum(l.A)+' (referência '+ymTxt(k.ant)+')'}else{x='previsão de '+fmtBR(l.fim)+' h até o fim do mês (referência '+ymTxt(k.cur)+')'}
  return 'Sargento Trindade, sou o '+nomeLongo(l.militar)+'. Pelo Painel do Destacamento, tenho '+x+'. Solicito avaliar reposição de folga até o fim do trimestre.';
}
function wppLink(l,k){const n=NUM();return n?'https://wa.me/'+n+'?text='+encodeURIComponent(wppTexto(l,k)):''}
function botao(l,k,peq){
  const n=NUM();
  if(!n){const b=E('button','rep-wpp rep-wpp-off'+(peq?' peq':''));b.type='button';b.disabled=true;b.setAttribute('aria-disabled','true');b.append(E('span',null,'Solicitar reposição pelo WhatsApp'),E('small',null,'número em configuração'));return b}
  const a=E('a','rep-wpp'+(peq?' peq':''));a.href=wppLink(l,k);a.target='_blank';a.rel='noopener noreferrer';
  a.setAttribute('aria-label','Solicitar reposição de folga pelo WhatsApp: abre a conversa com o Sargento Trindade com a mensagem pronta');
  a.append(E('span',null,peq?'Solicitar pelo WhatsApp':'Solicitar reposição pelo WhatsApp'));return a}
function estadoMsg(el){
  if(!PA.M)return true;
  if(ST.estado==='idle')PA.rep.carregar();
  if(ST.estado==='carregando'||ST.estado==='idle'){el.replaceChildren(E('p','sub','Calculando o saldo de '+ymTxt(ymAdd(PA.M.ym,-1))+' e do trimestre. A leitura do mês anterior leva alguns segundos.'));el.setAttribute('aria-busy','true');return true}
  el.removeAttribute('aria-busy');
  if(ST.estado==='erro'){el.replaceChildren(E('p','sub','Não foi possível ler o mês anterior neste momento. Atualize a página para tentar novamente.'));return true}
  return false}
function badge(st){return E('span','rep-st rep-'+st,STXT[st])}
function stMsg(l,k){
  if(l.st==='repor')return 'Reposição disponível — combine com o Sgt Trindade até o fim do trimestre';
  if(l.st==='atencao')return 'Atenção — a projeção do mês pode levar o acúmulo acima de 10 h. Se for o caso, combine com o Sgt Trindade até o fim do trimestre.';
  if(!l.antMesmo&&l.A!=null)return 'O saldo de '+ymTxt(k.ant)+' não passa para o trimestre '+k.triRot+'.';
  if(l.A!=null&&l.A>k.cfg.lim10)return 'O acúmulo de '+ymTxt(k.ant)+' já está compensado pela escala do mês.';
  return 'Sem acúmulo que exija reposição neste momento.';
}
function blocoHoras(l,k){
  const box=E('div','rep-horas');
  const grande=E('div','rep-hora-grande'+(l.A!=null&&l.A>k.cfg.lim10?' bad':l.A!=null&&l.A>0?' warn':''));
  grande.appendChild(E('span','rep-hora-num',l.A==null?'—':fmtAcum(l.A)));
  grande.appendChild(E('span','rep-hora-leg','Saldo de '+ymTxt(k.ant)));
  box.appendChild(grande);
  const pares=E('div','rep-hora-pares');
  const m=E('div','rep-hora-par');m.append(E('div','rep-hora-v',l.hCur==null?'—':fmt(l.hCur)+' h de '+fl(l.lim)+' h'),E('div','rep-hora-l','Horas trabalhadas no mês · devidas: '+fmt(k.cfg.mes,0)+' h menos os dias de férias, licença e dispensa'));pares.appendChild(m);
  const t=E('div','rep-hora-par'+(l.tri_s>0?' warn':''));t.append(E('div','rep-hora-v',fmt(l.tri_h)+' h de '+fl(l.tri_l)+' h'),E('div','rep-hora-l','Acumulado do trimestre '+k.triRot+' · devidas: '+fmt(k.cfg.tri,0)+' h menos os dias abatidos'));pares.appendChild(t);
  box.appendChild(pares);
  if(!l.antMesmo&&l.A!=null)box.appendChild(E('p','rep-aviso','O saldo de '+ymTxt(k.ant)+' pertence a outro trimestre e não passa para '+k.triRot+'.'));
  return box;
}
function comoLer(){const d=E('details','como-ler');d.appendChild(E('summary',null,'Como ler'));const ul=E('ul','rep-regras');COM_LER.forEach(x=>ul.appendChild(E('li',null,x)));d.appendChild(ul);return d}
const COM_LER=[
 'Saldo do mês anterior = horas registradas no mês (turnos, pré-turno de 30 min, compensação noturna e serviços fora da escala) menos o limite do mês: 160 h, reduzidas na proporção dos dias de férias, licença e dispensa. É o mesmo cálculo do Resumo por militar.',
 'Situação: “Reposição disponível” quando o acúmulo do mês anterior passa de 10 h, continua acima de 10 h na previsão de fim do mês e ainda estamos no mesmo trimestre civil do acúmulo. “Atenção” quando a projeção do mês corrente fica acima do limite e a previsão de fim do mês chega perto de 10 h ou passa. “Em dia” nos demais casos; se a escala do mês já tem RH (reposição) que cobre o acúmulo, o quadro informa que já foi compensado.',
 'O trimestre é civil: jan–mar, abr–jun, jul–set e out–dez, com limite de 480 h (quando não há afastamento). A reposição, quando há direito, acontece dentro do mesmo trimestre do acúmulo. Na virada, o saldo não passa de um trimestre para o outro. A data é combinada com o Sargento Trindade até o fim do trimestre.',
 'Horas do mês: horas já trabalhadas (lançadas) comparadas ao limite de 160 h. Trimestre: soma dos meses do trimestre (o mês corrente pela projeção) comparada a 480 h. Mês sem escala ou sem dados fica fora da soma, e o quadro avisa que o trimestre é parcial.',
 'A reposição nunca faz o militar ficar abaixo de 160 h no mês (além do saldo trazido do mesmo trimestre) nem abaixo de 480 h no trimestre.'];

function preencheSel(sel,k){
  if(!sel)return;
  const atual=PA.selMil||sel.value||'';
  if(!sel.options.length||sel.dataset.repYm!==k.cur){
    sel.innerHTML='';sel.appendChild(new Option('Escolha o militar',''));
    k.linhas.forEach(l=>sel.appendChild(new Option(l.militar,l.militar)));
    sel.dataset.repYm=k.cur;
  }
  if(atual&&[...sel.options].some(o=>o.value===atual))sel.value=atual;
}
function escolheuMil(nome){
  PA.selMil=nome||null;
  try{if(nome)localStorage.setItem('pa_mil',nome);else localStorage.removeItem('pa_mil')}catch(e){}
  const a=document.getElementById('sel-mil'),b=document.getElementById('sel-mil-home');
  if(a&&a.value!==(nome||''))a.value=nome||'';
  if(b&&b.value!==(nome||''))b.value=nome||'';
  redesenhar();
}

/* ---------- card geral (Carga horária) ---------- */
dash.draw('repo-geral',el=>{
  if(estadoMsg(el))return;const k=PA.rep.calcular();if(!k){el.replaceChildren(E('p','sub','—'));return}
  el.replaceChildren();
  el.appendChild(comoLer());
  const ant=ymTxt(k.ant);
  if(!k.mAnt||!k.mAnt.ok){el.appendChild(E('p','rep-aviso','Sem dados de '+ant+' neste painel'+(k.mAnt&&k.mAnt.aviso?' ('+k.mAnt.aviso+')':'')+'. A situação abaixo usa só a projeção do mês corrente.'))}
  const cont={ok:0,atencao:0,repor:0};k.linhas.forEach(l=>cont[l.st]++);
  const res=E('div','rep-res');[['repor','Reposição disponível'],['atencao','Atenção'],['ok','Em dia']].forEach(([s,t])=>{const b=E('div','rep-res-i rep-b-'+s);b.append(E('b',null,String(cont[s])),E('span',null,t));res.appendChild(b)});el.appendChild(res);
  el.appendChild(E('p','rep-nota','Trimestre '+k.triRot+' · limite de '+fmt(k.cfg.tri,0)+' h. A reposição, quando disponível, é combinada com o Sargento Trindade até o fim do trimestre. O saldo não passa para o trimestre seguinte.'));
  const parc=k.linhas.some(l=>l.tri_faltam.length);
  if(parc){const m=[...new Set(k.linhas.flatMap(l=>l.tri_faltam))].map(ymTxt).join(', ');el.appendChild(E('p','rep-aviso','Trimestre parcial: sem dados de '+m+' (escala não localizada). A soma considera só os meses lidos.'))}
  const tw=E('div','tw'),t=E('table','cards rep-tab');
  const H=['Militar','Saldo de '+ant,'Horas trabalhadas no mês / '+fmt(k.cfg.mes,0)+' h (menos afastamentos)','Acumulado do trimestre / '+fmt(k.cfg.tri,0)+' h (menos afastamentos)','Situação','WhatsApp'];
  const th=E('thead'),trh=E('tr');H.forEach(h=>trh.appendChild(E('th',null,h)));th.appendChild(trh);t.appendChild(th);
  const tb=E('tbody');
  k.linhas.forEach(l=>{const tr=E('tr','rep-l-'+l.st);const cel=(i,n)=>{const td=E('td',n?'n':null);td.setAttribute('data-label',H[i]);return td};
    let td=cel(0);td.textContent=l.militar+(l.sem_reg_ant?' – '+l.sem_reg_ant+(l.sem_reg_ant===1?' turno sem registro':' turnos sem registro')+' em '+ant:'');tr.appendChild(td);
    td=cel(1);const g=E('div','rep-hora-grande peq'+(l.A!=null&&l.A>k.cfg.lim10?' bad':l.A!=null&&l.A>0?' warn':''));g.appendChild(E('span','rep-hora-num',l.A==null?'—':fmtAcum(l.A)));td.appendChild(g);tr.appendChild(td);
    td=cel(2,1);td.textContent=l.hCur==null?'—':fmt(l.hCur)+' h de '+fl(l.lim)+' h';tr.appendChild(td);
    td=cel(3,1);td.textContent=fmt(l.tri_h)+' h de '+fl(l.tri_l)+' h'+(l.tri_faltam.length?' (parcial)':'');if(l.tri_s>0)td.classList.add('warn');tr.appendChild(td);
    td=cel(4);td.appendChild(badge(l.st));if(l.st!=='ok')td.appendChild(E('div','rep-st-msg',stMsg(l,k)));tr.appendChild(td);
    td=cel(5);if(l.st==='ok')td.textContent='—';else td.appendChild(botao(l,k,true));tr.appendChild(td);
    tb.appendChild(tr)});
  t.appendChild(tb);tw.appendChild(t);el.appendChild(tw);
});
/* ---------- card pessoal (Situação individual) ---------- */
dash.draw('repo-pessoal',el=>{
  el.replaceChildren();
  if(!PA.selMil){el.appendChild(E('h3','rep-h','Gestão de reposição de folga'));el.appendChild(E('p','rep-nota','Escolha o seu nome acima para ver o saldo de horas e se há direito à reposição de folga.'));return}
  if(estadoMsg(el))return;const k=PA.rep.calcular();if(!k){return}
  el.replaceChildren();
  const l=k.linhas.find(x=>x.militar===PA.selMil);if(!l){return}
  el.appendChild(E('h3','rep-h','Gestão de reposição de folga'));
  el.appendChild(comoLer());
  const topo=E('div','rep-topo rep-b-'+l.st);topo.appendChild(badge(l.st));topo.appendChild(E('span','rep-msg',stMsg(l,k)));el.appendChild(topo);
  el.appendChild(blocoHoras(l,k));
  if(l.sem_reg_ant)el.appendChild(E('p','rep-aviso',l.sem_reg_ant+(l.sem_reg_ant===1?' turno de ':' turnos de ')+ymTxt(k.ant)+' sem registro no CONTROLE ('+fmt(l.pend)+' h). Esse tempo só entra no saldo depois do lançamento.'));
  if(l.tri_faltam.length)el.appendChild(E('p','rep-aviso','Trimestre parcial: sem dados de '+l.tri_faltam.map(ymTxt).join(', ')+'.'));
  if(l.st!=='ok'){const w=E('div','rep-acao');w.appendChild(botao(l,k,false));w.appendChild(E('p','rep-nota','Abre o WhatsApp do Sargento Trindade com a mensagem pronta. A reposição depende da autorização dele, acontece até o fim do trimestre e respeita 160 h por mês e 480 h por trimestre.'));el.appendChild(w)}
});
/* ---------- destaque da tela inicial ---------- */
dash.draw('repo-destaque',el=>{
  el.replaceChildren();
  const sel=document.getElementById('sel-mil-home');
  if(!PA.M){el.appendChild(E('p','rep-nota','—'));return}
  if(ST.estado==='idle')PA.rep.carregar();
  if(ST.estado==='carregando'||ST.estado==='idle'){el.appendChild(E('p','sub','Calculando o saldo de horas…'));return}
  if(ST.estado==='erro'){el.appendChild(E('p','sub','Não foi possível ler o mês anterior neste momento.'));return}
  const k=PA.rep.calcular();if(!k){el.appendChild(E('p','sub','—'));return}
  preencheSel(sel,k);
  if(!PA.selMil){el.appendChild(E('p','rep-nota','Escolha o seu nome para ver o saldo de horas, o mês (160 h) e o trimestre (480 h).'));return}
  const l=k.linhas.find(x=>x.militar===PA.selMil);if(!l){el.appendChild(E('p','rep-nota','—'));return}
  const topo=E('div','rep-topo rep-b-'+l.st);topo.appendChild(badge(l.st));topo.appendChild(E('span','rep-msg',stMsg(l,k)));el.appendChild(topo);
  el.appendChild(blocoHoras(l,k));
});
/* ---------- quadro da seção Pessoal (tela inicial) ---------- */
dash.draw('m-repo',el=>{
  if(!PA.M){el.textContent='—';return}
  if(ST.estado==='idle')PA.rep.carregar();
  if(ST.estado!=='pronto'){el.textContent='—';return}
  const k=PA.rep.calcular();
  el.textContent=k?String(k.linhas.filter(l=>l.st==='repor').length):'—';
});
const selP=document.getElementById('sel-mil');if(selP)selP.addEventListener('change',()=>escolheuMil(selP.value));
const selH=document.getElementById('sel-mil-home');if(selH)selH.addEventListener('change',()=>escolheuMil(selH.value));
try{if(!PA.selMil){const g=localStorage.getItem('pa_mil');if(g)PA.selMil=g}}catch(e){}
})();
