/* ===== CONFIGURAÇÃO ÚNICA DA VERSÃO DE TESTE v4.3.5 =====
   1) Código Y15099 — definição oficial (DIAO) e do Matheus em 18/11/2026:
      Y15099 = "Outros tipos de ações/operações de prevenção ativa" (código residual).
      No painel ele recebe o rótulo "Atividade rural" e NUNCA conta como Patrulha Rural.
      Patrulha Rural é somente o Y15010. Para mudar o rótulo, altere só PA_ROTULO_Y15099. */
window.PA_ROTULO_Y15099='Atividade rural';
/* 2) Tabela fixa nome → Nº PM (referência principal = NOME do militar, coluna C / Equipe do formulário).
      O Nº PM digitado no CONTROLE (coluna Q, "Responsável por Preencher") não é usado para identificar o militar. */
window.PA_MIL_NPM={}; /* v4.4.5: sem tabela fixa — o Nº PM vem do servidor (raw.mil_npm, lido da planilha) */
window.PA_MIL_EX=['ADAILTON','AMARAL'];
/* Normaliza os textos do raw: Y15099 nunca aparece como Patrulha Rural/PR. Só altera rótulos e textos de exibição. */
window.PA_NORM_Y99=function(raw){
  if(!raw||typeof raw!=='object'||raw._normY99)return raw;
  if(raw.mil_npm&&typeof raw.mil_npm==='object')window.PA_MIL_NPM=raw.mil_npm; /* Code.gs v4.3.5 envia a mesma tabela */
  var R=window.PA_ROTULO_Y15099||'Atividade rural',RC=R+' (Y15099)',RU=R.toUpperCase();
  var txt=function(s){if(typeof s!=='string'||s.indexOf('15099')<0)return s;
    return s.replace(/Patrulha Rural \(Y15099\)/gi,RC)
      .replace(/Y15099,? que não é Patrulha Rural/gi,RC)
      .replace(/Y15099 não é Patrulha Rural/gi,RC+' – Patrulha Rural é só o Y15010')
      .replace(/Y15099 \((\d+) RAT\)/g,RC.replace(')','')+', $1 RAT)')
      .replace(/prevê Y15099(?! \()/g,'prevê '+RC)
      .replace(/previa Y15099(?! \()/g,'previa '+RC)
      .replace(/registrado como Y15099(?! \()/g,'registrado como '+RC);};
  var NAT=/^OUTROS TIPOS DE A[CÇ][OÕ]ES ?\/ ?OPERA[CÇ][OÕ]ES DE PREVEN[CÇ][AÃ]O ATIVA$/i;
  var linha=function(r){if(!Array.isArray(r))return r;var y=r.some(function(x){return String(x).trim()==='Y15099'});
    return r.map(function(x){if(typeof x!=='string')return x;if(y&&NAT.test(x.trim()))return RU;return txt(x)})};
  if(Array.isArray(raw.ops))raw.ops=raw.ops.map(function(r){if(Array.isArray(r)&&String(r[3]||'').trim()==='Y15099'&&String(r[1]||'').trim().toUpperCase()==='Y15099'){r=r.slice();r[1]=R.toUpperCase()}return r});
  ['ops','reds_reg','reds_metas','reds_div','reds_base','reds_res','reds_apr'].forEach(function(k){if(Array.isArray(raw[k]))raw[k]=raw[k].map(linha)});
  if(Array.isArray(raw.reds_cp)&&raw.reds_cp.length){var h=raw.reds_cp[0].map(function(x){return String(x).trim()});
    var iO=h.indexOf('OPERAÇÃO PREVISTA'),iC=h.indexOf('CÓDIGO PREVISTO'),iE=h.indexOf('EQUIPE/TURNO PREVISTO');
    raw.reds_cp=[raw.reds_cp[0]].concat(raw.reds_cp.slice(1).map(function(r){if(!Array.isArray(r))return r;r=r.slice();
      var cod=String(r[iC]||'').split('/').map(function(x){return x.trim()}).filter(Boolean);
      if(cod.indexOf('Y15099')>=0){
        if(cod.indexOf('Y15010')>=0){r[iC]=cod.filter(function(x){return x!=='Y15099'}).join('/')} /* previsão de PR fica só Y15010 */
        else{r[iO]=R;if(iE>=0)r[iE]=String(r[iE]||'').replace(/^PR\d?\s+/,'Turno ')}}
      return linha(r)}))}
  ['prural','comparativo','eventos'].forEach(function(k){if(raw[k]!=null){try{raw[k]=JSON.parse(JSON.stringify(raw[k]),function(_,v){return txt(v)})}catch(e){}}});
  raw._normY99=1;return raw};
/* Ajusta textos montados pelo painel (divergências): sempre "Atividade rural (Y15099)". */
window.PA_FIX_Y99=function(t){if(typeof t!=='string'||t.indexOf('Y15099')<0)return t;var R=window.PA_ROTULO_Y15099||'Atividade rural',RC=R+' (Y15099)';
  return t.replace(new RegExp('Y15099 '+R.toUpperCase(),'g'),RC).replace(new RegExp('Y15099 \\('+R+'\\)','g'),RC).replace(/registrado Y15099\b(?! \()/g,'registrado '+RC).replace(/\(Y15099\) \(Y15099\)/g,'(Y15099)')};
/* 3) Compensação noturna — Res. 4.285/2013, art. 11, § 5º: 10 min por HORA COMPLETA cumprida entre 23h e 5h.
      Conta só as horas completas dentro da faixa, por turno, com a virada da meia-noite tratada.
      ini = hora de início em horas decimais (ex.: 15.5), dur = duração em horas. Retorna {min_faixa, horas_completas, comp_min}. */
window.PA_COMP_NOT=function(ini,dur){if(ini==null||!(dur>0))return {min_faixa:0,horas_completas:0,comp_min:0};var a=ini*60,b=(ini+dur)*60,m=0;
  for(var k=-1;k<=2;k++){var s=(k*24+23)*60,e=(k*24+29)*60;m+=Math.max(0,Math.min(b,e)-Math.max(a,s))}
  m=Math.round(m);var h=Math.floor(m/60);return {min_faixa:m,horas_completas:h,comp_min:h*10}};
window.PA_PRE_TURNO=0.5; /* Pré-turno (30 min) por turno escalado */
/* v4.4.3 — DSP (Diligência de Segurança Pública) é SERVIÇO: soma na carga horária e não reduz o limite.
   A legenda da escala não traz horário nem carga da DSP. Informe aqui as horas por dia de DSP (ex.: 8).
   null = carga diária ainda não definida: a DSP aparece como serviço, mas o previsto soma 0 h (contam só as horas registradas). */
window.PA_DSP_HORAS_DIA=null;
/* v4.5.2 — Gestão de Reposição de Folga. Constantes únicas (a regra e os limites ficam aqui, não espalhados no código).
   WHATSAPP_SGT: número do WhatsApp do Sargento Trindade, só dígitos com DDI 55 e DDD (informado por ele em 02/12/2026).
   Se ficar vazio, o botão fica desabilitado com a indicação “número em configuração”. */
window.WHATSAPP_SGT='5538998010515';
window.PA_REP_LIMITE_ACUMULO=10;   /* acima disso (h) a reposição é recomendada */
window.PA_REP_LIMITE_MES=160;      /* obrigação mensal (h) — art. 15, §5º, Lei 5.301/69 */
window.PA_REP_LIMITE_TRI=480;      /* obrigação trimestral (h) */
window.PA_REP_MIN_EFETIVO_DIA=4;   /* efetivo mínimo por dia depois da reposição (premissa; ajustar se a regra for outra) */
window.PA_REP_MIN_TURNO=2;         /* militares mínimos em cada turno/guarnição */
window.PA_REP_ANTECEDENCIA_DIAS=2; /* só sugere datas a partir de hoje + N dias */
window.PA_REP_HORAS_TURNO=10.5;    /* turno de 10 h + 30 min de pré-turno, usado quando não há turno futuro para medir */

/* ===== v4.6.0 (06/12/2026) — Carga horária: curso e afastamentos lidos da LEGENDA da escala (planilha) =====
   Regras do Matheus (06/12/2026): (1) curso (ex.: Curso de Patrulha Rural, legenda "C. PATRULHA RURAL") conta como serviço cumprido,
   40 h por semana de curso (8 h por dia de curso, no máximo 40 h na mesma semana, de segunda a domingo);
   (2) licença, férias, dispensa e afastamentos equivalentes são abatidos das horas devidas, na proporção dos dias.
   Quem é curso e quem é afastamento sai da LEGENDA da planilha (descrição do código); as listas abaixo só servem de reserva
   quando a legenda não estiver na escala do mês. Nenhum militar é citado no código. */
window.PA_CURSO_H_DIA=8;            /* horas por dia de curso (40 h ÷ 5 dias) */
window.PA_CURSO_H_SEMANA=40;        /* teto de horas de curso na mesma semana (seg–dom) */
window.PA_COD_CURSO=['CPR'];        /* reserva: códigos de curso quando a legenda não existir */
window.PA_COD_AFAST=['FÉRIAS','FERIAS','L','DP','LTS','LP','TC','CFS']; /* reserva: códigos de afastamento (TC = TCAF/TPB; CFS = TAF do curso de formação) */
window.paLegDesc=function(){try{
  var e=(window.PA&&PA.raw&&PA.raw.escala);var v=Array.isArray(e)?e:((e&&e.values)||[]);
  var sig=v.length+'|'+String((e&&e.ym)||'')+'|'+JSON.stringify(v.slice(-30));
  if(window.__paLdSig===sig&&window.__paLd)return window.__paLd;
  var out={},i0=-1,i;
  for(i=0;i<v.length;i++){if(/^LEGENDA$/i.test(String((v[i]||[])[0]||'').trim())){i0=i;break}}
  if(i0>=0)for(i=i0+1;i<v.length;i++){var r=v[i]||[];var c=String(r[0]||'').trim();if(!c)break;out[c.toUpperCase()]=String(r[1]||'').trim()}
  window.__paLdSig=sig;window.__paLd=out;return out}catch(x){return {}}};
window.paEhCurso=function(c){var u=String(c==null?'':c).trim().toUpperCase();if(!u||u==='F'||u==='RH')return false;
  var d=window.paLegDesc()[u];
  if(d)return /^C\.\s|\bCURSO\b|\bEST[ÁA]GIO\b|CAPACITA[ÇC]/i.test(d);
  return (window.PA_COD_CURSO||[]).indexOf(u)>=0};
window.paEhAfast=function(c){var u=String(c==null?'':c).trim().toUpperCase();if(!u||u==='F'||u==='RH'||window.paEhCurso(u))return false;
  var d=window.paLegDesc()[u];
  if(d&&/f[ée]rias|licen[çc]a|dispensa|afastamento|\bluto\b|n[úu]pcias|paternidade|maternidade|atestado|m[ée]dic|\bTCAF\b|\bTPB\b|\bTAF\b/i.test(d))return true;
  return (window.PA_COD_AFAST||[]).indexOf(u)>=0};
/* tipo do afastamento, para o texto "N dias de férias / licença / dispensa / outros" */
window.paTipoAfast=function(c){var u=String(c==null?'':c).trim().toUpperCase();var d=(window.paLegDesc()[u]||'');
  if(u==='FÉRIAS'||u==='FERIAS'||/f[ée]rias/i.test(d))return 'ferias';
  if(u==='L'||/licen[çc]a/i.test(d))return 'licenca';
  if(u==='DP'||/dispensa/i.test(d))return 'dispensa';
  return 'outros'};
/* teto semanal do curso: soma as horas de curso de cada militar por semana (segunda a domingo) e limita a PA_CURSO_H_SEMANA */
window.paCapCurso=function(rows){try{var cap=+window.PA_CURSO_H_SEMANA>0?+window.PA_CURSO_H_SEMANA:40,by={};
  rows.forEach(function(g){if(!(g.situacao==='Curso'||(g.situacao==='Previsto'&&window.paEhCurso(g.codigo))))return;
    var dow=(new Date(Date.UTC(PA.M.ano,PA.M.mes-1,g.dia)).getUTCDay()+6)%7;var k=g.chave+'|'+(g.dia-dow);(by[k]=by[k]||[]).push(g)});
  Object.keys(by).forEach(function(k){var tot=0;by[k].sort(function(a,b){return a.dia-b.dia}).forEach(function(g){var h=g.horas_turno,ok=Math.max(0,Math.min(h,cap-tot));tot+=ok;
    if(ok<h){g.horas_turno=ok;g.horas_escala=ok;if(g.situacao==='Curso')g.horas_reais=ok}})})}catch(e){}return rows};
