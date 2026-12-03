/* v4.5.3–v4.5.6 (02/12/2026) — atalho da tela inicial para horas e reposição */
(function(){
'use strict';
if(!(window.dash&&window.PA))return;
if(/[?&]pasub=1(&|$)/.test(location.search))return;
PA.abrirRepo=function(){
  try{if(window.PA_abrir)PA_abrir('carga','situacao')}catch(e){}
  const ir=()=>{
    const el=document.getElementById('meu-mes')||document.querySelector('.repo-pessoal');
    if(el){try{el.scrollIntoView({block:'start',behavior:'smooth'})}catch(e){try{el.scrollIntoView(true)}catch(x){}}}
    const s=document.getElementById('sel-mil');if(s)try{s.focus()}catch(e){}
  };
  setTimeout(ir,80);setTimeout(ir,400);
};

document.addEventListener('click',function(ev){
  const b=ev.target.closest&&ev.target.closest('.mcard[data-ir="situacao"]');
  if(!b)return;
  ev.preventDefault();
  ev.stopPropagation();
  PA.abrirRepo();
},true);

})();
