#!/usr/bin/env python3
"""Teste Playwright da v4.6.1: celular e computador, sem erro de JS, contraste M3 e selos da A3."""
import json, re, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8772/teste-v461/'
JS = r"""() => {
  const cards=[...document.querySelectorAll('#inicio.home-padrao .mcard')].map(c=>({
    titulo:(c.querySelector('.mt1')||{}).textContent||'',
    num:(c.querySelector('.mv')||c).innerText.replace(/\s+/g,' ').trim(),
    sit:c.getAttribute('data-sit')||'neutro',
    selo:(c.querySelector('.sit-selo')||{}).textContent||'',
    sub:(c.querySelector('.md')||{}).textContent||''
  }));
  const txt=document.body.innerText||'';
  const inst=[...document.querySelectorAll('.banner .inst, #topo .banner-txt .inst')].map(el=>{
    const cs=getComputedStyle(el);
    return {texto:(el.textContent||'').slice(0,80), cor:cs.color, tamanho:cs.fontSize, fundo:getComputedStyle(el.closest('.banner')||el).backgroundColor};
  });
  const apoios=['.callg','.sdia .d small','.pr-card .pk span','.cr-g-sub','#inicio.home-padrao .mcard .md','.pa-reds-tipo','.hturno .hor'];
  const tamanhos={};
  apoios.forEach(sel=>{
    const el=document.querySelector(sel);
    if(el) tamanhos[sel]=getComputedStyle(el).fontSize;
  });
  return {
    versao:(document.querySelector('.rodape')||{}).innerText||'',
    banner:!!document.querySelector('.banner-teste'),
    cards,
    inst,
    tamanhos,
    tem25651:[...document.querySelectorAll('#inicio .mcard, #logistica, [data-draw=odo_atual], [data-draw=carta], .carta, .mi, .kv-lista')].some(el=>/Palio\s*25651/.test(el.innerText||'')),
    erros: window.__pe||[]
  };
}"""

TOQUE = r"""()=>{const alvo=['#atualizar','#btn-atualizar','#notas>summary','#rodape-div a'];const o={};alvo.forEach(s=>{const e=document.querySelector(s);if(!e)return;const r=e.getBoundingClientRect();o[s]={h:Math.round(r.height*10)/10,w:Math.round(r.width),vis:e.getClientRects().length>0}});return o}"""
CARGA = r"""()=>{const c=document.querySelector('#carga-simples');return {existe:!!c,texto:c?c.innerText.replace(/\\s+/g,' ').slice(0,200):'',rolagemH:document.documentElement.scrollWidth>document.documentElement.clientWidth+1}}"""

def px(v):
    try:
        return float(str(v).replace('px', ''))
    except Exception:
        return 0

def rgb(c):
    m = re.search(r'rgba?\((\d+),\s*(\d+),\s*(\d+)', c or '')
    return tuple(int(m.group(i)) for i in (1, 2, 3)) if m else None

def tela_ok(d):
    inst = d.get('inst') or []
    inst_ok = bool(inst) and all(rgb(i.get('cor')) == (209, 201, 181) and px(i.get('tamanho')) >= 12.9 for i in inst)
    ap_ok = all(px(v) >= 12.9 for v in (d.get('tamanhos') or {}).values())
    js_ok = (d.get('pageerror') == [] and d.get('erros') == [])
    tq = d.get('toque') or {}
    tq_ok = all((v['h'] >= 43.9) for v in tq.values() if v.get('vis')) and ('#atualizar' in tq)
    car_ok = bool((d.get('carga') or {}).get('existe')) and not (d.get('carga') or {}).get('rolagemH')
    d['tq_ok'] = tq_ok; d['car_ok'] = car_ok
    return js_ok and not d.get('tem25651') and inst_ok and ap_ok and tq_ok and car_ok, inst_ok, ap_ok

def run(url, w, h, nome):
    erros = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = b.new_context(viewport={'width': w, 'height': h}).new_page()
        pg.add_init_script("window.__pe=[];window.addEventListener('error',e=>window.__pe.push(String(e.message||e.error||e).slice(0,200)))")
        pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
        pg.goto(url, wait_until='domcontentloaded')
        pg.wait_for_function("()=>{try{const c=dash.data('calendario');return c&&c.status==='ok'}catch(e){return false}}", timeout=150000)
        pg.wait_for_timeout(5000)
        d = pg.evaluate(JS)
        d['toque'] = pg.evaluate(TOQUE)
        pg.evaluate("()=>{const t=document.querySelector('[data-grupo=carga][data-tab=carga],[data-tab=carga]');if(t)t.click()}")
        pg.wait_for_timeout(2500)
        d['carga'] = pg.evaluate(CARGA)
        d['pageerror'] = erros
        d['viewport'] = {'w': w, 'h': h, 'nome': nome}
        out = '/workspace/painel/publicar-v461/shot_%s.png' % nome
        pg.screenshot(path=out, full_page=False)
        d['shot'] = out
        b.close()
    return d

outs = []
fails = 0
for nome, w, h in [('celular', 390, 844), ('computador', 1280, 800)]:
    d = run(URL, w, h, nome)
    outs.append(d)
    ok, inst_ok, ap_ok = tela_ok(d)
    print('====', nome, '====')
    print('versao', (d.get('versao') or '')[:160])
    print('banner', d['banner'], 'pageerror', d['pageerror'], 'erros js', d.get('erros'))
    print('tem Palio 25651 visível', d['tem25651'])
    print('inst', d.get('inst'))
    print('tamanhos', d.get('tamanhos'))
    print('contraste_inst', inst_ok, 'apoios_13px', ap_ok, 'toque44', d.get('tq_ok'), d.get('toque'), 'carga', d.get('car_ok'), d.get('carga'))
    for c in d['cards']:
        print(' -', c['titulo'], '|', c['num'], '| sit=', c['sit'], '| selo=', c['selo'])
    print('OK_TELA' if ok else 'FALHA_TELA')
    if not ok:
        fails += 1

open('/workspace/painel/publicar-v461/teste_pw.json', 'w').write(json.dumps(outs, ensure_ascii=False, indent=2))
sits = {c['sit'] for d in outs for c in d['cards']}
print('sits vistos', sits)
if fails:
    sys.exit(1)
print('PLAYWRIGHT_OK')
