#!/usr/bin/env python3
"""Conferência da Carga horária (v4.6.0) — planilha da escala x painel.
Uso: conferir_carga_v460.py --planilhas DIR --site URL [--meses 2026-11,2026-12] [--saida DIR]
DIR contém escala_AAAA-MM.csv: aba ÁGUA BOA da planilha "ESCALA DE <MÊS>" lida com o conector Google Sheets (conteúdo CSV).
Independente do JavaScript: lê a grade e a LEGENDA da planilha, descobre quem é curso e quem é afastamento pela DESCRIÇÃO da legenda,
recalcula horas devidas (160 h × (dias do mês − dias abatidos) ÷ dias do mês) e horas de curso (8 h por dia, no máximo 40 h por semana, seg–dom)
e compara com o painel (resumo de cada mês e telas Carga horária e Situação individual, em 390 px e 1024 px).
Código de saída: 0 = OK 100%; 1 = divergência; 2 = erro. Sem dados pessoais no relatório (só nomes de guerra da escala, datas e contagens)."""
import argparse, csv, io, json, os, re, sys, datetime, calendar, unicodedata

def norm(s): return unicodedata.normalize('NFD', str(s or '')).encode('ascii','ignore').decode().upper().strip()
RE_CURSO = re.compile(r'^C\.\s|\bCURSO\b|\bEST[ÁA]GIO\b|CAPACITA[ÇC]', re.I)
RE_AFAST = re.compile(r'f[ée]rias|licen[çc]a|dispensa|afastamento|\bluto\b|n[úu]pcias|paternidade|maternidade|atestado|m[ée]dic|\bTCAF\b|\bTPB\b|\bTAF\b', re.I)

def ler_escala(path, ym):
    rows = list(csv.reader(io.StringIO(open(path, encoding='utf-8').read())))
    ano, mes = int(ym[:4]), int(ym[5:7]); dias = calendar.monthrange(ano, mes)[1]
    leg, mil, i_leg = {}, [], None
    for i, r in enumerate(rows):
        if r and r[0].strip().upper() == 'LEGENDA': i_leg = i; break
    for r in rows[i_leg + 1:]:
        if not r or not r[0].strip(): break
        leg[r[0].strip().upper()] = (r[1].strip() if len(r) > 1 else '')
    for r in rows[2:i_leg]:
        if len(r) > 2 and re.fullmatch(r'\d{5,}', r[0].strip()):
            cod = [(r[1 + d].strip() if len(r) > 1 + d else '') for d in range(1, dias + 1)]
            mil.append({'ordem': int(r[0]), 'nome': r[1].strip(), 'cod': cod})
    return {'ano': ano, 'mes': mes, 'dias': dias, 'leg': leg, 'mil': mil}

def esperado(E):
    ano, mes, dias, leg = E['ano'], E['mes'], E['dias'], E['leg']
    def curso(c):
        u = c.upper()
        return u not in ('', 'F', 'RH') and bool(RE_CURSO.search(leg.get(u, ''))) if u in leg else u in ('CPR',)
    def afast(c):
        u = c.upper()
        if u in ('', 'F', 'RH') or curso(c): return False
        if u in leg and RE_AFAST.search(leg[u]): return True
        return u in ('FÉRIAS', 'FERIAS', 'L', 'DP')
    hoje = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-3))).date()
    out = {}
    for m in E['mil']:
        af = sum(1 for c in m['cod'] if afast(c))
        sem = {}
        for d, c in enumerate(m['cod'], 1):
            if curso(c):
                dt = datetime.date(ano, mes, d)
                if dt < hoje:   # dia de curso já terminou (o painel só conta cumprido depois do dia)
                    seg = d - dt.weekday(); sem.setdefault(seg, []).append(d)
        hc = 0.0
        for seg, ds in sem.items():
            hc += min(8 * len(ds), 40)
        dc = sum(1 for c in m['cod'] if curso(c))
        out[m['ordem']] = {'nome': m['nome'], 'af': af, 'limite': round(160 * (dias - af) / dias * 10) / 10, 'dias_curso': dc, 'horas_curso': hc}
    return out

JS_RES = "()=>({mes:PA.M&&PA.M.ym,dias:PA.M&&PA.M.dias,res:(dash.data('resumo').data||[]).map(r=>({ordem:r.ordem,militar:r.militar,limite:r.limite,dias_afastado:r.dias_afastado,dias_curso:r.dias_curso,horas_curso:r.horas_curso,horas_reais:r.horas_reais,projecao:r.projecao,saldo:r.saldo}))})"

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--planilhas', required=True); ap.add_argument('--site', required=True)
    ap.add_argument('--meses', default=''); ap.add_argument('--saida', default='/workspace/painel/conferencia')
    a = ap.parse_args()
    from playwright.sync_api import sync_playwright
    itens = []
    def ok(area, item, esp, obt, obs=''): itens.append(dict(area=area, item=item, esperado=esp, obtido=obt, ok=(esp == obt), obs=obs))
    meses = [m for m in a.meses.split(',') if m] or sorted(f[7:14] for f in os.listdir(a.planilhas) if f.startswith('escala_'))
    base = a.site if a.site.endswith('/') else a.site + '/'
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        for ym in meses:
            E = ler_escala(os.path.join(a.planilhas, f'escala_{ym}.csv'), ym); X = esperado(E)
            ctx = b.new_context(viewport={'width': 390, 'height': 844}); pg = ctx.new_page(); erros = []
            pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
            pg.goto(base + '?mes=' + ym, wait_until='domcontentloaded')
            pg.wait_for_function("()=>{try{const c=dash.data('calendario');return c&&c.status==='ok'}catch(e){return false}}", timeout=170000)
            pg.wait_for_timeout(3000)
            S = pg.evaluate(JS_RES); ctx.close()
            ok(f'Resumo {ym}', 'mês lido pelo painel', ym, S['mes'])
            ok(f'Resumo {ym}', 'sem erro de JavaScript', '[]', json.dumps(erros))
            got = {r['ordem']: r for r in S['res']}
            ok(f'Resumo {ym}', 'militares da escala (planilha x painel)', sorted(X), sorted(got))
            for o, x in sorted(X.items()):
                g = got.get(o)
                if not g: continue
                n = x['nome']
                ok(f'Resumo {ym}', f'{n}: dias abatidos (férias, licença, dispensa, afastamentos)', x['af'], g['dias_afastado'])
                ok(f'Resumo {ym}', f'{n}: horas devidas = 160 h × (dias − abatidos) ÷ dias', x['limite'], g['limite'])
                ok(f'Resumo {ym}', f'{n}: dias de curso', x['dias_curso'], g['dias_curso'])
                ok(f'Resumo {ym}', f'{n}: horas de curso (8 h/dia, até 40 h/semana)', x['horas_curso'], g['horas_curso'])
                ok(f'Resumo {ym}', f'{n}: saldo = horas − devidas (mês fechado)' if ym < base_mes_atual() else f'{n}: saldo = projeção − devidas', round((g['projecao'] if ym >= base_mes_atual() else g['horas_reais']) - g['limite'], 1), g['saldo'])
                if x['horas_curso'] > 0:
                    ok(f'Resumo {ym}', f'{n}: horas cumpridas incluem o curso', True, g['horas_reais'] >= x['horas_curso'] - 0.05)
        # telas (mês corrente do painel = padrão mês anterior)
        for w in (390, 1024):
            ctx = b.new_context(viewport={'width': w, 'height': 844}); pg = ctx.new_page(); erros = []
            pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
            pg.goto(base, wait_until='domcontentloaded')
            pg.wait_for_function("()=>{try{const c=dash.data('calendario');return c&&c.status==='ok'}catch(e){return false}}", timeout=170000)
            pg.wait_for_timeout(2500)
            pg.evaluate("()=>PA_ir('carga')")
            pg.wait_for_function("()=>document.querySelector('#carga-simples .cg-geral, #carga-simples .cg-aviso')", timeout=170000)
            pg.wait_for_timeout(1500)
            T = pg.evaluate("""()=>{const q=s=>document.querySelector(s);const cur=PA.M.ym;const ant=(()=>{const a=+cur.slice(0,4),m=+cur.slice(5,7);const t=a*12+m-2;return Math.floor(t/12)+'-'+String(t%12+1).padStart(2,'0')})();
              const chips=[...document.querySelectorAll('#carga-simples .cg-chip')].map(c=>({t:c.textContent,on:c.classList.contains('on'),ar:c.getAttribute('aria-checked')}));
              const lin=[...document.querySelectorAll('#carga-simples .cg-lin')].map(l=>({n:l.querySelector('.cg-lin-n').textContent,s:l.querySelector('.cg-lin-s').textContent,h:l.querySelector('.cg-lin-h').textContent,w:l.querySelector('.cg-fill').style.width}));
              return {cur,ant,chips,lin,sel:!!q('#carga-simples select'),selh:q('#carga-simples select')?q('#carga-simples select').getBoundingClientRect().height:0,res:PA.carga.resultado(),
                esc:(document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),legenda:!!q('#carga-simples .cg-como'),tecnica:!!q('#carga-tecnica'),tab:(q('button.tab[data-tab=carga]')||{}).textContent,
                eh:document.body.innerText.includes('EFETIVO No Dia')||/EFETIVO No Dia/i.test((q('#carga')||{}).innerText||'')}}""")
            ok(f'Tela Carga horária {w}px', 'padrão = mês anterior ao corrente', T['ant'], (T['res'] or {}).get('ym'))
            ok(f'Tela Carga horária {w}px', 'primeiro botão de mês é o mês anterior e está marcado', True, bool(T['chips'] and T['chips'][0]['on'] and T['chips'][0]['ar'] == 'true'))
            ok(f'Tela Carga horária {w}px', 'três opções de mês', 3, len(T['chips']))
            ok(f'Tela Carga horária {w}px', 'seletor de militar visível e com altura de toque ≥ 44 px', True, bool(T['sel'] and T['selh'] >= 44))
            ok(f'Tela Carga horária {w}px', 'lista de todos os militares com barra e saldo', True, len(T['lin']) >= 1 and all(l['w'] and l['s'] for l in T['lin']))
            ok(f'Tela Carga horária {w}px', 'sem rolagem horizontal', True, T['esc'])
            ok(f'Tela Carga horária {w}px', 'legenda "Como ler" e detalhes técnicos presentes', True, bool(T['legenda'] and T['tecnica']))
            ok(f'Tela Carga horária {w}px', 'aba chamada "Carga horária"', 'Carga horária', T['tab'])
            ok(f'Tela Carga horária {w}px', '"EFETIVO No Dia" nunca aparece como militar', False, bool(T['eh']))
            ok(f'Tela Carga horária {w}px', 'sem erro de JavaScript', '[]', json.dumps(erros))
            # a lista confere com o resumo do mês anterior lido pelo painel
            if w == 390 and T['res']:
                ym = T['res']['ym']
                if os.path.exists(os.path.join(a.planilhas, f'escala_{ym}.csv')):
                    X = esperado(ler_escala(os.path.join(a.planilhas, f'escala_{ym}.csv'), ym))
                    por_nome = {x['nome']: x for x in X.values()}
                    for r in T['res']['rows']:
                        x = next((v for v in X.values() if norm(v['nome']).endswith(norm(r['militar'].split(' ', 1)[-1]))), None)
                        if x: ok(f'Tela Carga horária {w}px', f'{r["militar"]}: horas devidas na tela = planilha', x['limite'], r['dev'])
            ctx.close()
        b.close()
    falhas = [i for i in itens if i['ok'] is False]
    os.makedirs(a.saida, exist_ok=True)
    ts = datetime.datetime.now().strftime('%Y-%m-%d_%H%M%S')
    with open(os.path.join(a.saida, f'carga_{ts}.json'), 'w', encoding='utf-8') as f: json.dump(itens, f, ensure_ascii=False, indent=1)
    with open(os.path.join(a.saida, f'carga_{ts}.md'), 'w', encoding='utf-8') as f:
        f.write(f'# Conferência da Carga horária — {ts}\n\n{len(itens) - len(falhas)}/{len(itens)} verificações OK\n\n')
        for i in itens:
            if i['ok'] is False: f.write(f"- FALHA [{i['area']}] {i['item']}: esperado {i['esperado']} · obtido {i['obtido']}\n")
    print(f'{len(itens) - len(falhas)}/{len(itens)} verificações OK')
    for i in falhas: print('FALHA', i['area'], '|', i['item'], '| esperado', i['esperado'], '| obtido', i['obtido'])
    sys.exit(0 if not falhas else 1)

def base_mes_atual():
    d = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-3)))
    return f'{d.year}-{d.month:02d}'

if __name__ == '__main__':
    main()
