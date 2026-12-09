import sys
base=open('oficial.html',encoding='utf-8').read()
s=base
p1_old='G.meses=()=>{const f=G.cur();return f?[K(f,-1),f,K(f,-2)]:[]}'
p1_new='G.meses=()=>{const f=G.cur();if(!f)return[];const o=[];for(let z=-36;z<=0;z++)o.push(K(f,z));return o}'
assert s.count(p1_old)==1
s=s.replace(p1_old,p1_new)
a='const j=w("div","cg-lab","Mês");j.id="cg-lab-mes-"+(E?"p":"g"),_.appendChild(j);'
fim='_.appendChild(H),f.appendChild(_)}'
i=s.find(a); j=s.find(fim,i)+len(fim)
old2=s[i:j]; assert s.count(old2)==1 and 'cg-chips' in old2
s=s.replace(old2,'if(PA.cgGrade)PA.cgGrade(_,E);f.appendChild(_)}')
old3='"O painel abre sempre no mês anterior, que já está fechado. O mês atual é parcial e usa a previsão da escala."'
assert s.count(old3)==1
s=s.replace(old3,'"O painel abre sempre no mês anterior, que já está fechado. O mês atual é parcial e usa a previsão da escala.","Grade do ano: toque em um mês para ver o detalhe. Mês apagado é futuro ou não tem escala lançada. O total do ano soma só os meses fechados com dados; o mês em andamento não entra."')
assert s.count('Painel v4.6.1<')==1
s=s.replace('Painel v4.6.1<','Painel v4.6.2<')
addon=open('parts/addon_v462.js',encoding='utf-8').read()
css=open('parts/addon_v462.css',encoding='utf-8').read()
k=s.rfind('</body>')
s=s[:k]+'<script>\n'+addon+'\n</script>\n'+s[k:]
k=s.find('</head>')
s=s[:k]+'<style>\n'+css+'</style>\n'+s[k:]
open('oficial_v462.html','w',encoding='utf-8').write(s)
# teste
t=s.replace("<title>Painel de Controle — Destacamento de Água Boa — PMMG</title>","<title>Painel Água Boa — versão de teste v4.6.2 (09/12/2026)</title>",1)
t=t.replace('Painel v4.6.2<','Painel v4.6.2-teste<',1)
anc="<div id='inicio' class='home-padrao'>\n"
assert t.count(anc)==1
banner=("<div class='banner-teste' role='status'>\n<p><strong>Versão de teste v4.6.2</strong> — 09/12/2026 (horário de Brasília). Carga horária: grade do ano com total anual no lugar dos três botões de mês. "
 "Seletor de ano (só anos com dados), grade de janeiro a dezembro em ordem de calendário com o saldo do militar (verde = a mais, vermelho = faltando), mês anterior selecionado e mês atual marcado. "
 "O total do ano soma só os meses fechados com dados. Os cálculos e os demais quadros não mudam.</p>\n</div>\n")
t=t.replace(anc,anc+banner,1)
open('teste_v462.html','w',encoding='utf-8').write(t)
print('ok',len(s),len(t))
