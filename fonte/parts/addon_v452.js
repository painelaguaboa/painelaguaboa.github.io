/* v4.5.2 (02/12/2026) — Gestão de Reposição de Folga (Carga horária e Situação individual).
   Regras (pedido do Matheus, 02/12/2026):
   - saldo do mês anterior = horas registradas no mês − limite do mês (160 h menos a proporção de férias, licença e dispensa), pelo mesmo cálculo do resumo do painel;
   - reposição recomendada quando o acúmulo passa de 10 h; atenção quando a projeção indica que pode passar;
   - a reposição nunca passa do saldo acumulado (160 h/mês e 480 h/trimestre ficam preservadas) e nenhum turno cai abaixo do efetivo mínimo.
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
const fmtS=(v,p=1)=>(v>0.049?'+':'')+fmt(v,p);
const ymAdd=(ym,k)=>{const a=+ym.slice(0,4),m=+ym.slice(5,7);const t=a*12+(m-1)+k;return Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0')};
const ymTxt=ym=>MESES[+ym.slice(5,7)-1]+'/'+ym.slice(0,4);
const hojeBR=()=>new Date(Date.now()-3*3600e3).toISOString().slice(0,10);
const E=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e};
const nomeLongo=m=>{const p=String(m||'').trim().split(/\s+/);const g=GRAD[(p[0]||'').toUpperCase()];return g?[g].concat(p.slice(1)).join(' '):String(m||'')};
const NUM=()=>String(window.WHATSAPP_SGT||'').replace(/\D/g,'');

/* ---------- leitura do mês anterior e dos meses do trimestre (quadro oculto do próprio painel) ---------- */
const MEM={};
function lerMes(ym){
  if(MEM[ym])return MEM[ym];
  MEM[ym]=new Promise(res=>{
    try{const c=JSON.parse(sessionStorage.getItem('pa_rep_'+ym)||'null');if(c&&c.v&&Date.now()-c.t<600000){res(c.v);return}}catch(e){}
    try{Object.keys(localStorage).filter(k=>new RegExp('^pa_v[0-9]+t?_dados_'+ym+'$').test(k)).forEach(k=>localStorage.removeItem(k))}catch(e){}
    const f=document.createElement('iframe');f.setAttribute('aria-hidden','true');f.tabIndex=-1;f.title='Leitura de '+ymTxt(ym);
    f.style.cssText='position:fixed;left:-9999px;top:0;width:1024px;height:700px;border:0;visibility:hidden';
    const t0=Date.now();let fim=false,iv=null;
    const acabar=(v,guardar)=>{if(fim)return;fim=true;clearInterval(iv);try{f.remove()}catch(e){}if(guardar){try{sessionStorage.setItem('pa_rep_'+ym,JSON.stringify({t:Date.now(),v}))}catch(e){}}res(v)};
    iv=setInterval(()=>{
      try{const w=f.contentWindow;
        if(w&&w.dash&&w.dash.pronto&&w.dash.pronto()&&w.PA&&w.PA.M&&w.PA.M.ym===ym){
          const r=w.dash.data('resumo');const av=w.document.getElementById('aviso-mes');const aviso=av&&!av.hidden?String(av.textContent||''):'';
          const rows=r.status==='ok'&&Array.isArray(r.data)?r.data.map(x=>({ordem:x.ordem,horas_reais:x.horas_reais,limite:x.limite,saldo:x.saldo,saldo_completo:x.saldo_completo,sem_registro:x.sem_registro,horas_pendentes:x.horas_pendentes,dias_afastado:x.dias_afastado,rh:x.rh})):[];
          acabar({ym,ok:rows.length>0,rows,aviso},true);return}
      }catch(e){}
      if(Date.now()-t0>150000)acabar({ym,ok:false,rows:[],aviso:'Tempo esgotado na leitura do mês.'},false)},700);
    f.src=location.pathname+'?mes='+ym+'&pasub=1';document.body.appendChild(f);
  });
  return MEM[ym];
}
const ST={estado:'idle',meses:{},p:null};
PA.rep.mesesNecessarios=function(){const cur=PA.M&&PA.M.ym;if(!cur)return [];const m=+cur.slice(5,7);const q0=Math.floor((m-1)/3)*3+1;const out=[ymAdd(cur,-1)];
  for(let k=q0;k<m;k++){const ym=cur.slice(0,4)+'-'+String(k).padStart(2,'0');if(out.indexOf(ym)<0)out.push(ym)}return out};
PA.rep.carregar=function(){
  if(ST.p)return ST.p;ST.estado='carregando';
  const L=PA.rep.mesesNecessarios();
  ST.p=Promise.all(L.map(lerMes)).then(v=>{L.forEach((ym,i)=>{ST.meses[ym]=v[i]});ST.estado='pronto';redesenhar()}).catch(()=>{ST.estado='erro';redesenhar()});
  return ST.p};
function redesenhar(){try{dash.draw('repo-geral');dash.draw('repo-pessoal')}catch(e){}}

/* ---------- cálculo ---------- */
PA.rep.calcular=function(){
  const R=dash.data('resumo'),G=dash.data('grade');if(R.status!=='ok'||!R.data||G.status!=='ok'||!G.data||!PA.M)return null;
  const c=CFG(),cur=PA.M.ym,ant=ymAdd(cur,-1),hoje=hojeBR(),hojeYm=hoje.slice(0,7);
  const mAnt=ST.meses[ant];const q0=Math.floor((+cur.slice(5,7)-1)/3)*3+1;
  const mesTri=[];for(let k=q0;k<+cur.slice(5,7);k++)mesTri.push(cur.slice(0,4)+'-'+String(k).padStart(2,'0'));
  /* efetivo por dia e por turno, e turnos futuros de cada militar */
  const REG=/^(CPR|DSP|CFS|TC|RH|DP|L|F|FÉRIAS|FERIAS)$/i;
  const trab=G.data.filter(g=>g.horas_escala>0);
  const cnt={},cod={};trab.forEach(g=>{cnt[g.dia]=(cnt[g.dia]||0)+1;cod[g.dia]=cod[g.dia]||{};cod[g.dia][g.codigo]=(cod[g.dia][g.codigo]||0)+1});
  const porMil={};G.data.forEach(g=>{(porMil[g.chave+'|'+g.militar]=porMil[g.chave+'|'+g.militar]||{})[g.dia]=g});
  const diaMin=(cur<hojeYm)?99:(cur>hojeYm?0:(+hoje.slice(8,10)+c.antec));
  const linhas=R.data.map(r=>{
    const a=mAnt&&mAnt.ok?mAnt.rows.find(x=>x.ordem===r.ordem):null;
    const A=a?a.saldo:null,Ac=a?a.saldo_completo:null,P=r.saldo,fim=r1((A!=null?A:0)+P);
    let tri_h=r.projecao,tri_l=r.limite,tri_n=1;const faltam=[];
    mesTri.forEach(ym=>{const m=ST.meses[ym];const x=m&&m.ok?m.rows.find(y=>y.ordem===r.ordem):null;if(x){tri_h+=x.horas_reais;tri_l+=x.limite;tri_n++}else faltam.push(ym)});
    const tri_s=r1(tri_h-tri_l);
    let st='ok';
    if(A!=null&&A>c.lim10&&fim>c.lim10)st='repor';
    else if(fim>=c.lim10/2&&P>0)st='atencao';
    const cap=Math.max(0,Math.min(fim,tri_s)); /* nunca repõe mais do que o saldo acumulado no trimestre */
    const fut=Object.values(porMil[Object.keys(porMil).find(k=>k.split('|')[1]===r.militar)]||{}).filter(g=>g.situacao==='Previsto'&&g.horas_escala>0&&!REG.test(g.codigo));
    const ht=fut.length?r1(d3.median(fut,g=>g.horas_escala)):c.hturno;
    let n=0,h=0;
    if((st==='repor'||(st==='atencao'&&fim>c.lim10))&&cap>0){n=Math.floor(cap/ht);h=n>0?r1(n*ht):r1(cap)}
    return {ordem:r.ordem,militar:r.militar,ant:ant,A,Ac,pend:a?a.horas_pendentes:0,sem_reg_ant:a?a.sem_registro:0,limAnt:a?a.limite:null,hAnt:a?a.horas_reais:null,
      P,proj:r.projecao,lim:r.limite,fim,tri_h:r1(tri_h),tri_l:r1(tri_l),tri_s,tri_n,tri_faltam:faltam,st,cap:r1(cap),n,h,ht,datas:[],alt:[],semAnt:A==null}});
  /* sugestão de datas: turnos futuros, sem deixar o dia ou o turno abaixo do efetivo mínimo; as datas de um militar entram no efetivo dos demais */
  linhas.slice().sort((x,y)=>y.cap-x.cap).forEach(l=>{
    if(!(l.n>0))return;
    const mp=porMil[Object.keys(porMil).find(k=>k.split('|')[1]===l.militar)]||{};
    const cand=()=>Object.values(mp).filter(g=>g.situacao==='Previsto'&&g.horas_escala>0&&!REG.test(g.codigo)&&g.dia>=diaMin&&(cnt[g.dia]||0)-1>=c.minDia&&((cod[g.dia]||{})[g.codigo]||0)-1>=c.minTurno)
      .map(g=>{const livre=d=>!(mp[d]&&mp[d].horas_escala>0);const esc=(livre(g.dia-1)?1:0)+(livre(g.dia+1)?1:0);return {g,esc,folga:(cnt[g.dia]||0)-c.minDia}})
      .sort((x,y)=>(y.esc-x.esc)||(y.folga-x.folga)||(x.g.dia-y.g.dia));
    for(let i=0;i<l.n;i++){const k=cand();if(!k.length)break;const g=k[0].g;cnt[g.dia]--;cod[g.dia][g.codigo]--;
      l.datas.push({dia:g.dia,codigo:g.codigo,horas:g.horas_escala,emenda:k[0].esc})}
    l.datas.sort((x,y)=>x.dia-y.dia);
    l.alt=cand().slice(0,2).map(k=>({dia:k.g.dia,codigo:k.g.codigo,horas:k.g.horas_escala})).sort((x,y)=>x.dia-y.dia);
    if(l.datas.length<l.n)l.n_possivel=l.datas.length;
  });
  return {cfg:c,cur,ant,mesesTri:mesTri,mAnt:mAnt||null,linhas,hoje,diaMin};
};
const dataTxt=(d)=>String(d.dia).padStart(2,'0')+'/'+PA.M.ym.slice(5,7)+' ('+DOW[new Date(Date.UTC(PA.M.ano,PA.M.mes-1,d.dia,12)).getUTCDay()]+')';
const datasTxt=l=>l.datas.length?l.datas.map(dataTxt).join(', '):'';
PA.rep.resultado=function(){const k=PA.rep.calcular();if(!k)return null;
  return {cur:k.cur,ant:k.ant,meses_tri:k.mesesTri,hoje:k.hoje,diaMin:k.diaMin,cfg:k.cfg,antOk:!!(k.mAnt&&k.mAnt.ok),
    linhas:k.linhas.map(l=>({ordem:l.ordem,A:l.A,Ac:l.Ac,hAnt:l.hAnt,limAnt:l.limAnt,sem_reg_ant:l.sem_reg_ant,pend:l.pend,P:l.P,fim:l.fim,tri_h:l.tri_h,tri_l:l.tri_l,tri_s:l.tri_s,tri_faltam:l.tri_faltam,st:l.st,cap:l.cap,n:l.n,h:l.h,ht:l.ht,datas:l.datas.map(d=>({dia:d.dia,codigo:d.codigo,horas:d.horas})),
      wpp:wppLink(l,k)}))}};
const STXT={ok:'Em dia',atencao:'Atenção',repor:'Reposição recomendada'};
/* ---------- WhatsApp ---------- */
function wppTexto(l,k){
  const mes=k.cur.slice(5,7);let ref,x;
  if(l.A!=null&&l.A>0){x=fmt(l.A)+' h acumuladas (referência '+ymTxt(k.ant)+')'}else{x='previsão de '+fmt(l.fim)+' h acumuladas até o fim do mês (referência '+ymTxt(k.cur)+')'}
  const ds=l.datas.length?datasTxt(l):'datas a combinar';
  return 'Sargento Trindade, sou o '+nomeLongo(l.militar)+'. Pelo Painel do Destacamento, tenho '+x+'. Solicito avaliar reposição de folga em '+ds+'.'}
function wppLink(l,k){const n=NUM();return n?'https://wa.me/'+n+'?text='+encodeURIComponent(wppTexto(l,k)):''}
function botao(l,k,peq){
  const n=NUM();
  if(!n){const b=E('button','rep-wpp rep-wpp-off'+(peq?' peq':''));b.type='button';b.disabled=true;b.setAttribute('aria-disabled','true');b.append(E('span',null,'Solicitar reposição pelo WhatsApp'),E('small',null,'número em configuração'));return b}
  const a=E('a','rep-wpp'+(peq?' peq':''));a.href=wppLink(l,k);a.target='_blank';a.rel='noopener noreferrer';
  a.setAttribute('aria-label','Solicitar reposição de folga pelo WhatsApp: abre a conversa com o Sargento Trindade com a mensagem pronta');
  a.append(E('span',null,peq?'Solicitar pelo WhatsApp':'Solicitar reposição pelo WhatsApp'));return a}
/* ---------- card geral (Carga horária) ---------- */
function estadoMsg(el){
  if(!PA.M)return true;
  if(ST.estado==='idle')PA.rep.carregar();
  if(ST.estado==='carregando'||ST.estado==='idle'){el.replaceChildren(E('p','sub','Calculando o saldo de '+ymTxt(ymAdd(PA.M.ym,-1))+' e do trimestre. A leitura do mês anterior leva alguns segundos.'));el.setAttribute('aria-busy','true');return true}
  el.removeAttribute('aria-busy');
  if(ST.estado==='erro'){el.replaceChildren(E('p','sub','Não foi possível ler o mês anterior neste momento. Atualize a página para tentar novamente.'));return true}
  return false}
function badge(st){return E('span','rep-st rep-'+st,STXT[st])}
function sugTxt(l){
  if(l.st==='ok')return l.A!=null&&l.A>CFG().lim10?'Já compensado pela escala do mês':'Sem reposição necessária';
  if(l.n>0){const u=l.n+(l.n===1?' turno':' turnos')+' (≈ '+fmt(l.n*l.ht)+' h)';return u+(l.n_possivel!=null&&l.n_possivel<l.n?(l.n_possivel?' · só '+l.n_possivel+' com data possível':' · nenhuma data possível agora'):'')}
  if(l.cap>0)return 'Reposição parcial de até '+fmt(l.cap)+' h (menos de 1 turno)';
  return 'Acompanhar até o fim do mês'}
function comoLer(){const d=E('details','como-ler');d.appendChild(E('summary',null,'Como ler'));const ul=E('ul','rep-regras');COM_LER.forEach(x=>ul.appendChild(E('li',null,x)));d.appendChild(ul);return d}
const COM_LER=[
 'Saldo do mês anterior = horas registradas no mês (turnos, pré-turno de 30 min, compensação noturna e serviços fora da escala) menos o limite do mês: 160 h, reduzidas na proporção dos dias de férias, licença e dispensa. É o mesmo cálculo do Resumo por militar.',
 'Situação: “Reposição recomendada” quando o acúmulo do mês anterior passa de 10 h e continua acima de 10 h na previsão de fim do mês. “Atenção” quando a projeção do mês corrente fica acima do limite e a previsão de fim do mês chega perto de 10 h ou passa. “Em dia” nos demais casos; se a escala do mês já tem RH (reposição) que cobre o acúmulo, aparece “já compensado”.',
 'Previsão no fim do mês = saldo do mês anterior (positivo ou negativo) + saldo projetado do mês corrente (horas registradas até agora + escala dos dias restantes − limite do mês). Horas a menos num mês compensam horas a mais no outro.',
 'Trimestre: soma dos meses do trimestre civil (ex.: out–dez), com o mês corrente pela projeção, comparada à soma dos limites (480 h quando não há afastamento). Mês sem escala ou sem dados fica fora da soma, e o quadro avisa que o trimestre é parcial.',
 'Reposição sugerida: nunca passa do saldo acumulado, de modo que as 160 h mensais e as 480 h trimestrais ficam preservadas. É contada em turnos inteiros (≈ 10,5 h) e leva o acúmulo para 10 h ou menos.',
 'Datas possíveis: só turnos ainda previstos na escala (a partir de 2 dias), sem deixar o dia com menos de 4 militares nem o turno com menos de 2. Dão preferência a datas coladas na folga. As datas são sugestões e dependem da autorização do Sargento Trindade.',
 'Horas de turnos sem registro no CONTROLE não entram no saldo até serem lançadas; quando existem, o quadro mostra “turno(s) sem registro”.'];
dash.draw('repo-geral',el=>{
  if(estadoMsg(el))return;const k=PA.rep.calcular();if(!k){el.replaceChildren(E('p','sub','—'));return}
  el.replaceChildren();
  el.appendChild(comoLer());
  const ant=ymTxt(k.ant);
  if(!k.mAnt||!k.mAnt.ok){el.appendChild(E('p','rep-aviso','Sem dados de '+ant+' neste painel'+(k.mAnt&&k.mAnt.aviso?' ('+k.mAnt.aviso+')':'')+'. A situação abaixo usa só a projeção do mês corrente.'))}
  const cont={ok:0,atencao:0,repor:0};k.linhas.forEach(l=>cont[l.st]++);
  const res=E('div','rep-res');[['repor','Reposição recomendada'],['atencao','Atenção'],['ok','Em dia']].forEach(([s,t])=>{const b=E('div','rep-res-i rep-b-'+s);b.append(E('b',null,String(cont[s])),E('span',null,t));res.appendChild(b)});el.appendChild(res);
  const parc=k.linhas.some(l=>l.tri_faltam.length);
  if(parc){const m=[...new Set(k.linhas.flatMap(l=>l.tri_faltam))].map(ymTxt).join(', ');el.appendChild(E('p','rep-aviso','Trimestre parcial: sem dados de '+m+' (escala não localizada). A soma considera só os meses lidos.'))}
  const tw=E('div','tw'),t=E('table','cards');
  const H=['Militar','Saldo de '+ant+' (h)','Trimestre (h / limite)','Projeção de '+ymTxt(k.cur)+' (saldo, h)','Previsão no fim do mês (h)','Situação','Reposição sugerida','Datas possíveis','WhatsApp'];
  const th=E('thead'),trh=E('tr');H.forEach(h=>trh.appendChild(E('th',null,h)));th.appendChild(trh);t.appendChild(th);
  const tb=E('tbody');
  k.linhas.forEach(l=>{const tr=E('tr','rep-l-'+l.st);const cel=(i,n)=>{const td=E('td',n?'n':null);td.setAttribute('data-label',H[i]);return td};
    let td=cel(0);td.textContent=l.militar+(l.sem_reg_ant?' – '+l.sem_reg_ant+(l.sem_reg_ant===1?' turno sem registro':' turnos sem registro')+' em '+ant:'');tr.appendChild(td);
    td=cel(1,1);td.textContent=l.A==null?'—':fmtS(l.A);if(l.A!=null&&l.A>k.cfg.lim10)td.classList.add('bad');tr.appendChild(td);
    td=cel(2,1);td.textContent=fmt(l.tri_h)+' / '+fmt(l.tri_l)+(l.tri_faltam.length?' (parcial)':'');if(l.tri_s>0)td.classList.add('warn');tr.appendChild(td);
    td=cel(3,1);td.textContent=fmtS(l.P);if(l.P>0)td.classList.add('warn');tr.appendChild(td);
    td=cel(4,1);td.textContent=fmtS(l.fim);if(l.fim>k.cfg.lim10)td.classList.add('bad');tr.appendChild(td);
    td=cel(5);td.appendChild(badge(l.st));tr.appendChild(td);
    td=cel(6);td.textContent=sugTxt(l);tr.appendChild(td);
    td=cel(7);if(l.datas.length){l.datas.forEach(d=>td.appendChild(E('span','rep-dt',dataTxt(d))))}else td.textContent=l.n>0?'sem data possível dentro do efetivo mínimo':'—';tr.appendChild(td);
    td=cel(8);if(l.st==='ok')td.textContent='—';else td.appendChild(botao(l,k,true));tr.appendChild(td);
    tb.appendChild(tr)});
  t.appendChild(tb);tw.appendChild(t);el.appendChild(tw);
});
/* ---------- card pessoal (Situação individual) ---------- */
dash.draw('repo-pessoal',el=>{
  el.replaceChildren();
  if(!PA.selMil){return}
  if(estadoMsg(el))return;const k=PA.rep.calcular();if(!k){return}
  el.replaceChildren();
  const l=k.linhas.find(x=>x.militar===PA.selMil);if(!l){return}
  const ant=ymTxt(k.ant);
  el.appendChild(E('h3','rep-h','Gestão de reposição de folga'));
  el.appendChild(comoLer());
  const topo=E('div','rep-topo rep-b-'+l.st);topo.appendChild(badge(l.st));
  topo.appendChild(E('span','rep-msg',l.st==='repor'?'Você tem acúmulo acima de 10 h. Vale pedir reposição de folga.':l.st==='atencao'?'A projeção do mês pode levar o acúmulo acima de 10 h. Vale acompanhar e, se quiser, antecipar a reposição.':(l.A!=null&&l.A>k.cfg.lim10?'O acúmulo de '+ant+' já está compensado pela escala do mês.':'Sem acúmulo que exija reposição neste momento.')));
  el.appendChild(topo);
  const g=E('div','meu');
  [['Saldo de '+ant,l.A==null?'—':fmtS(l.A)+' h',l.A!=null&&l.A>k.cfg.lim10?'bad':''],['Horas em '+ant,l.hAnt==null?'—':fmt(l.hAnt)+' h de '+fmt(l.limAnt)+' h',''],
   ['Trimestre',fmt(l.tri_h)+' h de '+fmt(l.tri_l)+' h'+(l.tri_faltam.length?' (parcial)':''),l.tri_s>0?'warn':''],['Projeção de '+ymTxt(k.cur),fmtS(l.P)+' h',l.P>0?'warn':''],
   ['Previsão no fim do mês',fmtS(l.fim)+' h',l.fim>k.cfg.lim10?'bad':'']].forEach(([a,v,c])=>{const b=E('div','mi');b.append(E('div','kv sm'+(c?' '+c:''),v),E('div','kl',a));g.appendChild(b)});
  el.appendChild(g);
  if(l.sem_reg_ant)el.appendChild(E('p','rep-aviso',l.sem_reg_ant+(l.sem_reg_ant===1?' turno de ':' turnos de ')+ant+' sem registro no CONTROLE ('+fmt(l.pend)+' h). Esse tempo só entra no saldo depois do lançamento.'));
  if(l.tri_faltam.length)el.appendChild(E('p','rep-aviso','Trimestre parcial: sem dados de '+l.tri_faltam.map(ymTxt).join(', ')+'.'));
  const s=E('div','rep-sug');s.appendChild(E('div','rep-sug-t','Reposição sugerida'));s.appendChild(E('div','rep-sug-v',sugTxt(l)));
  if(l.datas.length){const ul=E('ul','rep-datas');l.datas.forEach(d=>ul.appendChild(E('li',null,dataTxt(d)+' · turno '+d.codigo+' · '+fmt(d.horas)+' h')));s.appendChild(ul);
    if(l.alt.length)s.appendChild(E('p','rep-nota','Alternativas: '+l.alt.map(dataTxt).join(', ')+'.'))}
  else if(l.n>0)s.appendChild(E('p','rep-nota','Não há data possível sem deixar o dia ou o turno abaixo do efetivo mínimo. O Sargento Trindade combina a data com você.'));
  el.appendChild(s);
  if(l.st!=='ok'){const w=E('div','rep-acao');w.appendChild(botao(l,k,false));w.appendChild(E('p','rep-nota','Abre o WhatsApp do Sargento Trindade com a mensagem pronta. A reposição depende da autorização dele e respeita 160 h por mês e 480 h por trimestre.'));el.appendChild(w)}
});
/* a seleção do militar também atualiza o card pessoal */
const sel=document.getElementById('sel-mil');if(sel)sel.addEventListener('change',()=>setTimeout(()=>dash.draw('repo-pessoal'),0));
})();
