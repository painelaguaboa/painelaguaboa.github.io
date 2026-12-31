#!/usr/bin/env python3
"""Conferência automática do Painel Água Boa — planilhas x servidor (/exec ?api=dados) x site.

Portão de publicação (regra do Matheus, 27/11/2026): só publica se o resultado for 100% OK (código de saída 0).

Uso:
  python3 conferir_painel.py --planilhas DIR [--site URL] [--exec URL] [--atualizar] [--saida DIR]
DIR contém as exportações CSV que a rotina grava a partir das planilhas (conector Sheets, aba inteira, com cabeçalho):
  REGISTROS.csv      (REDS <MÊS> <ANO> - M0876 - ANÁLISE, aba REGISTROS)
  CONFERENCIA.csv    (mesma planilha, aba CONFERÊNCIA)
  CARTAO.csv         (mesma planilha, aba CARTÃO PROGRAMA x REDS)
  METAS.csv          (mesma planilha, aba METAS)
  D_NATUREZAS_CV.csv (mesma planilha, aba D_NATUREZAS_CV — rol taxativo de crimes violentos)
  OPERACOES.csv      (CONTROLE OPERAÇÕES POG <ANO>, aba do mês)
Sem DIR, confere só servidor x site (as linhas "planilha" ficam como NÃO CONFERIDO e o resultado não é 100%).
Saída: relatório .md e .json em --saida (padrão /workspace/painel/conferencia). Código 0 = 100% OK; 1 = divergência; 2 = erro.
Nenhum dado pessoal vai para o relatório (só nº de REDS, datas, códigos e contagens).
"""
import argparse, csv, json, os, re, sys, subprocess, urllib.request, datetime, collections, unicodedata

EXEC = 'https://script.google.com/macros/s/AKfycbzBssR5U-_pbV3mCg8w9UjuK_HhmtgQJ6svbqVzh_jQZ9hIKHwyha5ZDYb2RTQ4GdATBQ/exec'
SITE = 'https://painelaguaboa.github.io/'
BRT = datetime.timezone(datetime.timedelta(hours=-3))

def norm(s): return unicodedata.normalize('NFD', str(s or '')).encode('ascii', 'ignore').decode().upper().strip()
def dbr(s):
    m = re.match(r'^\s*(\d{1,2})/(\d{1,2})/(\d{4})', str(s or ''))
    if m: return f'{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}'
    # 17/12/2026: a DATA DE REFERÊNCIA de algumas linhas da aba METAS vem como número de série do Sheets
    # (dias desde 30/12/1899, ex.: 46372 = 16/12/2026). Sem isto, a conferência escolhia uma linha antiga.
    t = str(s or '').strip()
    if re.fullmatch(r'\d{5}', t) and 40000 <= int(t) <= 60000:
        return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(t))).isoformat()
    return ''
def tab(rows):
    if not rows: return []
    h = [str(x).strip() for x in rows[0]]
    return [dict(zip(h, [str(c).strip() for c in r] + [''] * (len(h) - len(r)))) for r in rows[1:] if any(str(c).strip() for c in r)]
def col(d, *pref):
    for k in d:
        if any(norm(k).startswith(norm(p)) for p in pref): return d[k]
    return ''
def lecsv(dirp, nome):
    p = os.path.join(dirp, nome)
    if not os.path.exists(p): return None
    with open(p, encoding='utf-8') as f: return tab(list(csv.reader(f)))

class Rel:
    def __init__(s): s.itens = []
    def ok(s, area, item, a, b, obs=''): s.itens.append(dict(area=area, item=item, esperado=a, obtido=b, ok=(a == b), obs=obs))
    def nc(s, area, item, obs): s.itens.append(dict(area=area, item=item, esperado='—', obtido='—', ok=None, obs=obs))

def baixar_exec(url, atualizar):
    u = url + ('?api=dados&atualizar=1' if atualizar else '?api=dados')
    with urllib.request.urlopen(u, timeout=240) as r: return json.loads(r.read().decode('utf-8'))

JS_SITE = r"""async()=>{const g=n=>{try{const d=dash.data(n);return d&&d.status==='ok'?d.data:null}catch(e){return null}};
 const cal=(g('calendario')||[]).map(r=>({data:r.data,sit:r.sit,np:r.np,nf:r.nf}));
 const reg=(g('reds_reg')||[]).map(r=>({reds:r.reds,data:r.data,mun:r.municipio,codigo:r.codigo}));
 const ops=(g('ops')||[]).map(o=>({data:o.data,verificar:!!o.verificar}));
 const metas=(g('metas')||[]).map(m=>({sigla:m.sigla,real:m.real,meta:m.meta,proj:m.proj}));
 const vis=(g('visitas')||[]).map(v=>({reds:v.reds,codigo:v.codigo,feita:!!v.feita,fora:!!v.fora}));
 const milesc=[...new Set((g('escala')||[]).map(r=>r.militar))];
 const fx=document.getElementById('aviso-reds-ate');
 return {versao:(document.querySelector('.rodape')||{}).innerText||'',cal,reg,ops,metas,vis,milesc,faixa:fx?{txt:fx.textContent,atrasado:fx.classList.contains('atrasado'),visivel:fx.getClientRects().length>0}:null,
   embutido:{opd:!!window.PA_OPD_TESTE,conf:!!window.PA_REDS_CONF_TESTE,npm_fixo:false}}}"""

def ler_site(url):
    from playwright.sync_api import sync_playwright
    erros = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        pg = b.new_context(viewport={'width': 390, 'height': 844}).new_page()
        pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
        pg.goto(url, wait_until='domcontentloaded')
        pg.wait_for_function("()=>{try{const c=dash.data('calendario');return c&&c.status==='ok'}catch(e){return false}}", timeout=150000)
        pg.wait_for_timeout(4000)
        d = pg.evaluate(JS_SITE); b.close()
    d['erros_js'] = erros
    return d


def ler_reposicao(url):
    """v4.5.2: lê o card de Gestão de Reposição de Folga e, em páginas novas e independentes, o resumo de cada mês usado no cálculo."""
    from playwright.sync_api import sync_playwright
    out = {'versao_ok': False}
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = b.new_context(viewport={'width': 390, 'height': 844})
        pg = ctx.new_page(); erros = []
        pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
        pg.goto(url, wait_until='domcontentloaded')
        pg.wait_for_function("()=>{try{const c=dash.data('calendario');return c&&c.status==='ok'}catch(e){return false}}", timeout=150000)
        pg.wait_for_timeout(3000)
        if not pg.evaluate("()=>!!(window.PA&&PA.rep&&PA.rep.carregar)"):
            b.close(); return out
        out['versao_ok'] = True
        # quadro Reposição de folga na seção Pessoal (v4.5.6: bloco do topo removido)
        try:
            pg.wait_for_function("()=>{const el=document.querySelector(\"[data-draw='m-repo']\");const t=el&&String(el.textContent||'').trim();return !!(t&&t!=='—'&&/^\\d+$/.test(t))}", timeout=170000)
        except Exception:
            pass
        try:
            out['home_repo'] = pg.evaluate("""()=>{
              const n=document.querySelector(\"[data-draw='m-repo']\");
              const b=n&&n.closest('.mcard');
              return {
                presente:!!b,
                txt:(b&&b.innerText)||'',
                n:(n&&String(n.textContent||'').trim())||'',
                ir:(b&&b.getAttribute('data-ir'))||''
              };
            }""")
            out['destaque_presente'] = pg.evaluate("()=>!!document.getElementById('destaque-repo')")
            out['destaque_txt'] = ''
        except Exception:
            out['home_repo'] = {}; out['destaque_presente'] = None; out['destaque_txt'] = ''
        # clique no quadro deve abrir Situação individual com seletor e card de saldo
        try:
            pg.evaluate("()=>{const n=document.querySelector(\"[data-draw='m-repo']\");const b=n&&n.closest('.mcard');if(b)b.click()}")
            pg.wait_for_timeout(1200)
            out['clique_abre_situacao'] = pg.evaluate("""()=>{
              const pane=document.querySelector(\"[data-pane='situacao']\")||document.getElementById('situacao');
              const vis=!!(pane&&!pane.hidden);
              const sel=document.getElementById('sel-mil');
              const card=document.querySelector('.repo-pessoal');
              return vis&&!!sel&&!!card;
            }""")
        except Exception:
            out['clique_abre_situacao'] = False
        pg.evaluate("()=>{const x=document.querySelector(\"[data-abrir='carga']\");if(x)x.click()}"); pg.wait_for_timeout(1200)
        pg.evaluate("()=>{const t=document.querySelector(\"button.tab[data-tab='carga']\");if(t)t.click()}")
        pg.wait_for_function("()=>document.querySelector('#repo-folga table')", timeout=170000)
        pg.wait_for_timeout(800)
        out['res'] = pg.evaluate("()=>PA.rep.resultado()")
        out['numero'] = pg.evaluate("()=>String(window.WHATSAPP_SGT||'')")
        out['cur_rows'] = pg.evaluate("()=>dash.data('resumo').data.map(x=>({ordem:x.ordem,saldo:x.saldo,projecao:x.projecao,limite:x.limite}))")
        out['tabela_hrefs'] = pg.evaluate("()=>[...document.querySelectorAll('#repo-folga table a.rep-wpp')].map(a=>a.href)")
        out['tabela_desab'] = pg.evaluate("()=>[...document.querySelectorAll('#repo-folga table button.rep-wpp')].map(a=>({off:a.disabled,txt:a.textContent}))")
        out['tabela_linhas'] = pg.evaluate("()=>document.querySelectorAll('#repo-folga table tbody tr').length")
        out['geral_txt'] = pg.evaluate("()=>((document.getElementById('repo-folga')||{}).innerText||'')")
        out['geral_headers'] = pg.evaluate("()=>[...document.querySelectorAll('#repo-folga table thead th')].map(x=>x.textContent)")
        out['geral_saldos'] = pg.evaluate("()=>[...document.querySelectorAll('#repo-folga .rep-hora-num')].map(x=>x.textContent)")
        out['erros_js'] = erros
        # card pessoal: primeiro militar que não está em dia
        res = out['res'] or {}
        alvo = next((l for l in res.get('linhas', []) if l['st'] != 'ok'), None)
        out['pessoal'] = None
        if alvo:
            nome = pg.evaluate("(o)=>{const r=dash.data('resumo').data.find(x=>x.ordem===o);return r?r.militar:null}", alvo['ordem'])
            pg.evaluate("()=>{const t=document.querySelector(\"button.tab[data-tab='situacao']\");if(t)t.click()}"); pg.wait_for_timeout(800)
            pg.select_option('#sel-mil', nome)
            pg.wait_for_function("()=>document.querySelector('[data-draw=repo-pessoal] .rep-topo')", timeout=60000)
            out['pessoal'] = {'ordem': alvo['ordem'], 'href': pg.evaluate("()=>{const a=document.querySelector('[data-draw=repo-pessoal] a.rep-wpp');return a?a.href:''}"),
                              'off': pg.evaluate("()=>{const a=document.querySelector('[data-draw=repo-pessoal] button.rep-wpp');return a?a.disabled:null}"),
                              'status': pg.evaluate("()=>(document.querySelector('[data-draw=repo-pessoal] .rep-st')||{}).textContent||''"),
                              'txt': pg.evaluate("()=>((document.querySelector('[data-draw=repo-pessoal]')||{}).innerText||'')"),
                              'saldo': pg.evaluate("()=>(document.querySelector('[data-draw=repo-pessoal] .rep-hora-num')||{}).textContent||''"),
                              'so_ele': pg.evaluate("(n)=>{const t=document.querySelector('[data-draw=repo-pessoal]').textContent;/* v4.6.0: 'Sgt Trindade' é quem autoriza a reposição e aparece nos textos de orientação; só vale o nome dos demais militares */const outros=dash.data('resumo').data.map(x=>x.militar).filter(m=>m!==n&&m!=='Sgt Trindade');return outros.every(m=>t.indexOf(m)<0)}", nome)}
        # meses anteriores em páginas novas (sem quadro oculto)
        out['meses'] = {}
        base = url.split('?')[0]
        for ym in sorted({res.get('ant')} | set(res.get('meses_tri', []))):
            if not ym: continue
            q = ctx.new_page(); q.goto(base + '?mes=' + ym, wait_until='domcontentloaded')
            try:
                q.wait_for_function("()=>{try{const c=dash.data('resumo');return c&&c.status==='ok'}catch(e){return false}}", timeout=150000)
                q.wait_for_timeout(1500)
                out['meses'][ym] = q.evaluate("()=>dash.data('resumo').data.map(x=>({ordem:x.ordem,saldo:x.saldo,horas:x.horas_reais,limite:x.limite}))")
            except Exception:
                out['meses'][ym] = []
            q.close()
        b.close()
    return out

def conferir_reposicao(R, rep, raw):
    A = 'Reposição de folga (v4.5.2)'
    if not rep.get('versao_ok'):
        R.ok(A, 'site com o card de reposição', 'n/a', 'n/a', 'versão do site anterior à v4.5.2: não se aplica'); return
    res = rep.get('res') or {}; L = res.get('linhas') or []; cfg = res.get('cfg') or {}
    R.ok(A, 'erros de JavaScript', '[]', json.dumps(rep.get('erros_js') or []))
    R.ok(A, 'militares no card = militares do resumo do mês', len(rep['cur_rows']), len(L))
    cur = {x['ordem']: x for x in rep['cur_rows']}
    ant = res.get('ant'); mant = {x['ordem']: x for x in rep['meses'].get(ant, [])}
    R.ok(A, 'mês anterior lido (' + str(ant) + ') em página independente', True, bool(mant) == bool(res.get('antOk')))
    idx = {l['ordem']: i + 1 for i, l in enumerate(L)}
    bad = lambda f: json.dumps(sorted(idx[l['ordem']] for l in L if not f(l)))
    # 1) saldo do mês anterior: card x página independente (horas registradas − limite)
    if mant:
        R.ok(A, 'saldo do mês anterior (card x resumo independente) — nº do militar divergente', '[]', bad(lambda l: l['A'] is not None and l['ordem'] in mant and abs(l['A'] - mant[l['ordem']]['saldo']) < 0.051))
        R.ok(A, 'saldo = horas registradas − limite do mês (aritmética)', '[]', bad(lambda l: l['ordem'] in mant and abs(round(mant[l['ordem']]['horas'] - mant[l['ordem']]['limite'], 1) - l['A']) < 0.11))
    # 2) projeção do mês corrente e previsão no fim do mês
    R.ok(A, 'saldo projetado do mês corrente (card x resumo)', '[]', bad(lambda l: abs(l['P'] - cur[l['ordem']]['saldo']) < 0.051))
    R.ok(A, 'previsão no fim do mês = saldo anterior + saldo projetado', '[]', bad(lambda l: abs(l['fim'] - round((l['A'] or 0) + l['P'], 1)) < 0.11))
    # 3) trimestre: soma dos meses lidos + projeção do mês corrente
    def tri(l):
        h = cur[l['ordem']]['projecao']; lim = cur[l['ordem']]['limite']
        for ym in res.get('meses_tri', []):
            x = next((r for r in rep['meses'].get(ym, []) if r['ordem'] == l['ordem']), None)
            if x: h += x['horas']; lim += x['limite']
        return h, lim
    R.ok(A, 'horas e limite do trimestre (card x soma independente)', '[]', bad(lambda l: abs(l['tri_h'] - tri(l)[0]) < 0.11 and abs(l['tri_l'] - tri(l)[1]) < 0.11))
    R.ok(A, 'referência do trimestre ≤ 3 × 160 h', True, all(l['tri_l'] <= cfg.get('tri', 480) + 0.05 for l in L))
    # 4) regra da situação
    def st(l):
        A_, P, fim = l['A'], l['P'], l['fim']
        if A_ is not None and A_ > cfg['lim10'] and fim > cfg['lim10']: return 'repor'
        if fim >= cfg['lim10'] / 2 and P > 0: return 'atencao'
        return 'ok'
    R.ok(A, 'situação (em dia / atenção / reposição recomendada) segue a regra', '[]', bad(lambda l: l['st'] == st(l)))
    # 5) a reposição nunca passa do saldo e preserva 160 h/mês e 480 h/trimestre
    R.ok(A, 'horas repostas ≤ saldo acumulado (trimestre e fim do mês)', '[]', bad(lambda l: l['h'] <= max(0, min(l['fim'], l['tri_s'])) + 0.051))
    R.ok(A, 'trimestre depois da reposição continua ≥ obrigação (480 h)', '[]', bad(lambda l: l['h'] == 0 or l['tri_s'] - l['h'] >= -0.051))
    R.ok(A, 'mês depois da reposição não cai abaixo de 160 h além do saldo trazido', '[]', bad(lambda l: l['h'] == 0 or l['P'] - l['h'] >= -max(l['A'] or 0, 0) - 0.051))
    R.ok(A, 'nenhuma reposição sugerida para militar em dia', '[]', bad(lambda l: l['st'] != 'ok' or (l['n'] == 0 and not l['datas'])))
    # 6) datas: turnos previstos, a partir de hoje + antecedência, sem deixar dia/turno abaixo do efetivo mínimo (matriz da escala do servidor)
    esc = raw.get('escala') or []
    if isinstance(esc, dict): esc = esc.get('values') or []
    legenda = {}
    for r in esc:
        if str((r or [''])[0]).strip().upper() == 'LEGENDA': legenda['_'] = 1; continue
        if legenda and len(r) > 1 and re.search(r'\d.*[àa]s\s*\d', str(r[1]), re.I): legenda[str(r[0]).strip().upper()] = 1
    mat = {}; dias = len(esc[0]) - 2 if esc else 0
    for r in esc[2:]:
        if str((r or [''])[0]).strip().upper() == 'LEGENDA': break
        m = re.sub(r'\D', '', str(r[0]))
        if len(m) >= 5: mat[int(m)] = [str(x).strip().upper() for x in (list(r) + [''] * 40)[2:2 + dias]]
    cnt = collections.Counter(); cod = collections.Counter()
    for m, row in mat.items():
        for d, c in enumerate(row, 1):
            if c in legenda: cnt[d] += 1; cod[(d, c)] += 1
    hoje = res.get('hoje') or ''; dmin = res.get('diaMin')
    rem = collections.Counter(); remc = collections.Counter(); prob = []
    for l in L:
        vistos = set()
        for dt in l['datas']:
            d, c = dt['dia'], str(dt['codigo']).strip().upper()
            row = mat.get(l['ordem'])
            if not row or d > len(row) or row[d - 1] != c or c not in legenda or d < dmin or d in vistos: prob.append(idx[l['ordem']]); continue
            vistos.add(d); rem[d] += 1; remc[(d, c)] += 1
    for d in rem:
        if cnt[d] - rem[d] < cfg['minDia']: prob.append('dia %d' % d)
    for (d, c) in remc:
        if cod[(d, c)] - remc[(d, c)] < cfg['minTurno']: prob.append('turno %s dia %d' % (c, d))
    # 6) o card não mostra quantidade de dias nem datas de reposição (em lugar nenhum)
    def tem_data_ou_dias(txt):
        t = str(txt or '')
        if re.search(r'(?i)datas? poss[ií]veis|reposição sugerida|datas a combinar|\d+\s*turnos?\s*\(|dias sugeridos', t):
            return True
        if re.search(r'(?i)\b\d{1,2}/\d{2}\s*\((dom|seg|ter|qua|qui|sex|s[áa]b)\)', t):
            return True
        return False
    vis = ' '.join([str(rep.get('geral_txt') or ''), str((rep.get('pessoal') or {}).get('txt') or ''), str((rep.get('home_repo') or {}).get('txt') or '')])
    R.ok(A, 'card geral, aba pessoal e quadro da inicial não exibem quantidade de dias nem datas de reposição', False, tem_data_ou_dias(vis))
    heads = ' | '.join(rep.get('geral_headers') or [])
    R.ok(A, 'tabela sem colunas de datas ou de quantidade de turnos sugeridos', False, bool(re.search(r'(?i)datas? poss[ií]veis|reposição sugerida', heads)))
    # 7) WhatsApp — pede reposição até o fim do trimestre, sem citar quantidade de dias
    num = rep.get('numero') or ''
    precisa = [l for l in L if l['st'] != 'ok']
    if num:
        pref = 'https://wa.me/' + num + '?text='
        from urllib.parse import unquote
        def wpp_ok(l):
            if l['st'] == 'ok':
                return True
            if not l.get('wpp', '').startswith(pref):
                return False
            txt = unquote(l['wpp'][len(pref):])
            if not txt.startswith('Sargento Trindade, sou o '):
                return False
            if 'Solicito avaliar reposição de folga até o fim do trimestre' not in txt:
                return False
            if re.search(r'(?i)\b(\d+\s*)?(dia|dias|turno|turnos)\b', txt) or re.search(r'\d{1,2}/\d{2}', txt):
                return False
            return True
        R.ok(A, 'link do WhatsApp (https://wa.me/<número>?text=) em todo militar que precisa, sem citar dias', '[]', bad(wpp_ok))
        R.ok(A, 'botões da tabela = links do cálculo', sorted(l['wpp'] for l in precisa), sorted(rep.get('tabela_hrefs') or []))
        pe = rep.get('pessoal')
        if pe:
            esp = next(l['wpp'] for l in L if l['ordem'] == pe['ordem'])
            R.ok(A, 'aba pessoal: botão do WhatsApp com o texto do próprio militar', esp, pe['href'])
            R.ok(A, 'aba pessoal: mostra só os dados do militar escolhido', True, bool(pe['so_ele']))
            R.ok(A, 'aba pessoal: saldo de horas visível em número grande (formato brasileiro)', True, bool(re.search(r'[+\u2212\-]?(?:\d{1,3},\d|\d+) h', pe.get('saldo') or '')))
            R.ok(A, 'aba pessoal: horas do mês (160 h) e trimestre (480 h) visíveis', True, ('160 h' in (pe.get('txt') or '') and '480 h' in (pe.get('txt') or '')))
        # saldo grande no card geral
        saldos = rep.get('geral_saldos') or []
        R.ok(A, 'card geral: um saldo visível para cada militar da tabela', len(L), len(saldos))
        R.ok(A, 'card geral: saldos no formato brasileiro (ex.: +30,6 h acumuladas)', True, all(re.search(r'[+\u2212\-]?(?:\d{1,3},\d|\d+) h', x or '') for x in saldos) if saldos else False)
        R.ok(A, 'card geral: horas do mês (160 h) e trimestre (480 h) visíveis', True, ('160 h' in (rep.get('geral_txt') or '') and '480 h' in (rep.get('geral_txt') or '')))
        hr = rep.get('home_repo') or {}
        hr_txt = (hr.get('txt') or '').lower()
        R.ok(A, 'quadro Reposição de folga na seção Pessoal da tela inicial', True, bool(hr.get('presente')) and 'reposição de folga' in hr_txt and 'com reposição disponível' in hr_txt and hr.get('ir')=='situacao')
        n_repor = sum(1 for l in L if l.get('st')=='repor')
        try:
            n_quadro = int(str(hr.get('n') or '').strip())
        except Exception:
            n_quadro = None
        R.ok(A, 'número do quadro = militares com reposição disponível', n_repor, n_quadro)
        R.ok(A, 'bloco grande do topo (destaque-repo) ausente', False, bool(rep.get('destaque_presente')))
        R.ok(A, 'toque no quadro abre Situação individual com seletor e card de saldo', True, bool(rep.get('clique_abre_situacao')))
        R.ok(A, 'trimestre civil informado no card (out–dez em dezembro)', True, 'out–dez' in (rep.get('geral_txt') or '') or 'out-dez' in (rep.get('geral_txt') or ''))
        R.ok(A, 'mês anterior no mesmo trimestre que o mês corrente (dezembro: novembro entra)', True, bool(rep.get('res', {}).get('antMesmo', True)))
    else:
        R.ok(A, 'sem número: botões desabilitados ("número em configuração")', len(precisa), sum(1 for x in rep.get('tabela_desab') or [] if x['off'] and 'número em configuração' in x['txt']))

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--planilhas'); ap.add_argument('--site', default=SITE); ap.add_argument('--exec', default=EXEC)
    ap.add_argument('--atualizar', action='store_true'); ap.add_argument('--saida', default='/workspace/painel/conferencia'); ap.add_argument('--sem-site', action='store_true')
    a = ap.parse_args(); R = Rel(); agora = datetime.datetime.now(BRT)
    raw = baixar_exec(a.exec, a.atualizar)
    R.ok('Servidor', 'sem _erros no /exec', 'nenhum', 'nenhum' if not raw.get('_erros') else json.dumps(raw.get('_erros'))[:200])
    reg = tab(raw.get('reds_reg') or []); cp = tab(raw.get('reds_cp') or []); conf = tab(raw.get('reds_conf') or [])
    ops = tab(raw.get('ops') or []); metas = tab(raw.get('reds_metas') or []); opd = (raw.get('opdiarias') or {}).get('dias') or []
    P = {k: (lecsv(a.planilhas, k + '.csv') if a.planilhas else None) for k in ['REGISTROS', 'CONFERENCIA', 'CARTAO', 'METAS', 'OPERACOES', 'D_NATUREZAS_CV']}
    # 1) REGISTROS planilha x servidor
    sreg = {r['Nº REDS'] for r in reg}
    if P['REGISTROS'] is None: R.nc('REDS', 'REGISTROS planilha x servidor', 'exportação REGISTROS.csv ausente')
    else:
        preg = {r['Nº REDS'] for r in P['REGISTROS']}
        R.ok('REDS', 'total de REDS (planilha x servidor)', len(preg), len(sreg),
               ('' if len(preg) == len(sreg) else 'Se o servidor traz 0 e a planilha tem registros, a planilha REDS do mês não está legível para a conta que executa o Apps Script (matheus.igreen.energy): compartilhar como leitor e/ou cadastrar o ID na aba CONFIG, coluna ID REDS.'))
        R.ok('REDS', 'REDS na planilha e fora do servidor', '[]', json.dumps(sorted(preg - sreg)))
        R.ok('REDS', 'REDS no servidor e fora da planilha', '[]', json.dumps(sorted(sreg - preg)))
        pd = collections.Counter(dbr(r['DATA']) for r in P['REGISTROS']); sd = collections.Counter(dbr(r['DATA']) for r in reg)
        for d in sorted(set(pd) | set(sd)): R.ok('REDS por dia', d, pd.get(d, 0), sd.get(d, 0))
    # 2) CONFERÊNCIA
    uc = max([dbr(col(r, 'DATA CONFERIDA')) for r in conf] or [''])
    if P['CONFERENCIA'] is not None:
        R.ok('Conferência', 'última data conferida (planilha x servidor)', max([dbr(col(r, 'DATA CONFERIDA')) for r in P['CONFERENCIA']] or ['']), uc)
    else: R.nc('Conferência', 'planilha x servidor', 'CONFERENCIA.csv ausente')
    ontem = (agora - datetime.timedelta(days=1)).date().isoformat()
    sem_reds = (not reg and not conf and not metas
                and P['REGISTROS'] is not None and not P['REGISTROS']
                and P['CONFERENCIA'] is not None and not P['CONFERENCIA'])
    if sem_reds:
        R.ok('Conferência', 'planilha REDS do mês atual', 'ainda não disponível', 'ainda não disponível',
             'A planilha REDS do mês ainda não existe; nenhum número foi forçado.')
    else:
        R.ok('Conferência', 'REDS conferido até ontem (rotina R1 das 8h)', ontem if agora.hour >= 9 else '≥ anteontem', uc if agora.hour >= 9 else ('≥ anteontem' if uc >= (agora - datetime.timedelta(days=2)).date().isoformat() else uc))
    # 3) CARTÃO PROGRAMA x REDS: cobertura até a data conferida (R2)
    cpd = collections.defaultdict(lambda: [0, 0])
    for r in cp:
        if r.get('OPERAÇÃO PREVISTA'): d = dbr(r['DATA']); cpd[d][0] += 1; cpd[d][1] += 1 if r.get('Nº REDS REGISTRADO') else 0
    for dd in opd:
        d = dd.get('data', '')
        if d and uc and d <= uc and dd.get('itens'):
            R.ok('R2 cartão programa', f'{d}: previsões do Controle de Operações Diárias lançadas na aba CARTÃO PROGRAMA x REDS', 'sim', 'sim' if cpd.get(d, [0])[0] > 0 else 'não (R2 pendente)')
    if P['CARTAO'] is not None:
        pc = collections.defaultdict(lambda: [0, 0])
        for r in P['CARTAO']:
            if r.get('OPERAÇÃO PREVISTA'): d = dbr(r['DATA']); pc[d][0] += 1; pc[d][1] += 1 if r.get('Nº REDS REGISTRADO') else 0
        for d in sorted(set(pc) | set(cpd)): R.ok('Cartão por dia (planilha x servidor)', d, '%d/%d' % (pc[d][1], pc[d][0]), '%d/%d' % (cpd[d][1], cpd[d][0]))
    # 4) Operações
    if P['OPERACOES'] is not None:
        R.ok('Operações', 'linhas da aba do mês (planilha x servidor)', len(P['OPERACOES']), len(ops))
    else: R.nc('Operações', 'planilha x servidor', 'OPERACOES.csv ausente')
    # 5) METAS
    if P['METAS'] is not None:
        pm = {r.get('SIGLA', ''): (col(r, 'META'), col(r, 'REALIZADO')) for r in P['METAS']}
        sm = {r.get('SIGLA', ''): (col(r, 'META'), col(r, 'REALIZADO')) for r in metas}
        for k in sorted(set(pm) | set(sm)):
            if k: R.ok('METAS (planilha x servidor)', k, json.dumps(pm.get(k)), json.dumps(sm.get(k)))
    # 5b) CRIMES VIOLENTOS (rol taxativo DIAO/GDO) pela dimensão D_NATUREZAS_CV — regra do Matheus de 27/11/2026
    if P['D_NATUREZAS_CV'] is None: R.nc('CV (rol taxativo)', 'dimensão D_NATUREZAS_CV', 'exportação D_NATUREZAS_CV.csv ausente')
    else:
        dim = {norm(r.get('COD_NATUREZA')): norm(r.get('E_CV')).startswith('SIM') for r in P['D_NATUREZAS_CV'] if r.get('COD_NATUREZA')}
        ROL = re.compile(r'^(HOMICIDIO|ROUBO|ESTUPRO|EXTORSAO|SEQUESTRO E CARCERE)')
        def e_cv(cod, nat):
            c = norm(cod); n = norm(nat)
            if c in dim: return dim[c]
            return bool(ROL.match(n)) and 'CULPOSO' not in n
        for r in reg:
            c = norm(r.get('CÓDIGO')); n = norm(r.get('NATUREZA'))
            if c not in dim and ROL.match(n) and 'CULPOSO' not in n:
                R.ok('CV (rol taxativo)', f"{r['Nº REDS']}: código {r.get('CÓDIGO')} ({r.get('NATUREZA')}) cadastrado na dimensão", 'sim', 'não', 'incluir o código na aba D_NATUREZAS_CV')
        cvs = sorted(r['Nº REDS'] for r in reg if norm(r.get('MUNICÍPIO')) == 'AGUA BOA' and e_cv(r.get('CÓDIGO'), r.get('NATUREZA')))
        for r in reg:
            lab = norm(r.get('CATEGORIA')) == 'CRIME VIOLENTO'; dimv = e_cv(r.get('CÓDIGO'), r.get('NATUREZA'))
            if lab != dimv:
                R.ok('CV (rol taxativo)', f"{r['Nº REDS']} {r.get('CÓDIGO')} {r.get('NATUREZA')}: CATEGORIA da aba REGISTROS", 'crime violento' if dimv else 'não CV', r.get('CATEGORIA'), 'corrigir a linha com aprovação do Matheus')
        # visita A20001 devida (regra do Matheus de 27/11/2026): D_NATUREZAS_CV.GERA_VISITA, CV do rol ou violência doméstica
        gv = {norm(r.get('COD_NATUREZA')): norm(r.get('GERA_VISITA')).startswith('SIM') for r in P['D_NATUREZAS_CV'] if r.get('COD_NATUREZA')}
        nomes = [norm(r.get('NATUREZA')) for r in P['D_NATUREZAS_CV'] if not r.get('COD_NATUREZA') and norm(r.get('GERA_VISITA')).startswith('SIM') and r.get('NATUREZA')]
        def gera(r):
            c = norm(r.get('CÓDIGO')); n = norm(r.get('NATUREZA'))
            if re.match(r'^[AYQ]', c): return False
            return gv.get(c, False) or e_cv(c, n) or norm(r.get('VIOLÊNCIA DOMÉSTICA (S/N)')) == 'S' or norm(r.get('CATEGORIA')) == norm('violência doméstica/Maria da Penha') or any(x in n for x in nomes)
        # o servidor não envia a coluna VIOLÊNCIA DOMÉSTICA (S/N): vem da planilha (REGISTROS_VD.csv = REGISTROS!Z, mesma ordem de linhas de REGISTROS.csv)
        vdp = {}
        if a.planilhas and os.path.exists(os.path.join(a.planilhas, 'REGISTROS_VD.csv')):
            ra = list(csv.reader(open(os.path.join(a.planilhas, 'REGISTROS.csv'), encoding='utf-8')))
            rz = list(csv.reader(open(os.path.join(a.planilhas, 'REGISTROS_VD.csv'), encoding='utf-8')))
            for x, z in zip(ra[1:], rz[1:]):
                if x and x[0].strip(): vdp[x[0].strip()] = (z[0] if z else '').strip()
        else: R.nc('Visita A20001 (regra 27/11)', 'coluna VIOLÊNCIA DOMÉSTICA da planilha', 'REGISTROS_VD.csv ausente')
        for r in reg:
            if not r.get('VIOLÊNCIA DOMÉSTICA (S/N)'): r['VIOLÊNCIA DOMÉSTICA (S/N)'] = vdp.get(r['Nº REDS'], '')
        devidas = sorted(r['Nº REDS'] for r in reg if norm(r.get('MUNICÍPIO')) == 'AGUA BOA' and gera(r))
        cr = tab(raw.get('reds_crimes') or [])
        # 15/12/2026: a visita indicada segue a natureza. Violência doméstica gera A20002 (ex.: REDS 2026-057810403-001,
        # 12/12, ameaça com violência doméstica); furto gera A20028. A conferência aceita o código próprio da natureza,
        # além do A20001, e continua exigindo que todo REDS com visita devida tenha a visita indicada na aba CRIMES E VISITAS.
        reg_por_num = {r['Nº REDS']: r for r in reg}
        def e_vd(r):
            return (norm(r.get('VIOLÊNCIA DOMÉSTICA (S/N)')) == 'S' or norm(r.get('CÓDIGO')) == 'U33004'
                    or norm(r.get('CATEGORIA')) == norm('violência doméstica/Maria da Penha') or 'VIOLENCIA DOMESTICA' in norm(r.get('NATUREZA')))
        def e_furto(r):
            return norm(r.get('CÓDIGO')) == 'C01155' or norm(r.get('NATUREZA')).startswith('FURTO')
        def codigos_aceitos(num):
            r = reg_por_num.get(num, {})
            acc = {'A20001'}
            if e_vd(r): acc.add('A20002')
            if e_furto(r): acc.add('A20028')
            return acc
        indic_cod = {}
        for r in cr:
            if norm(r.get('MUNICÍPIO')) != 'AGUA BOA': continue
            cs = {('A20002' if x == 'U33004' else x) for x in re.findall(r'A20028|A20001|A20002|U33004', str(r.get('VISITA INDICADA (CÓDIGO)', '')).upper())}
            if cs: indic_cod.setdefault(r.get('Nº REDS'), set()).update(cs)
        indic = sorted(n for n in devidas if indic_cod.get(n, set()) & codigos_aceitos(n))
        faltam = sorted(n for n in devidas if n not in indic)
        sobram = sorted(n for n, cs in indic_cod.items() if 'A20001' in cs and n not in devidas)
        R.ok('Visita A20001 (regra 27/11)', 'REDS com visita devida (A20001; A20002 se violência doméstica; A20028 se furto): dimensão x aba CRIMES E VISITAS (indicação)', json.dumps(devidas), json.dumps(sorted(set(indic) | set(sobram))), ('sem indicação: %s; ' % json.dumps(faltam) if faltam else '') + ('A20001 indicado sem visita devida: %s' % json.dumps(sobram) if sobram else ''))
        a20001 = sorted(r['Nº REDS'] for r in reg if norm(r.get('MUNICÍPIO')) == 'AGUA BOA' and norm(r.get('CÓDIGO')) == 'A20001')
        if P['METAS'] is not None:
            # A aba METAS guarda várias linhas da sigla CV (histórica, operacional 27/11 e oficial P3/VTCV),
            # e as linhas antigas são preservadas. A conferência lê pelo nome do indicador e pela
            # DATA DE REFERÊNCIA mais recente — nunca pela posição (última linha). O painel exibe a
            # última linha (oficial P3); a regra operacional de 27/11 fica na linha cujo indicador
            # cita "regra de 27/11".
            def _linhas_cv(pred):
                xs = [r for r in P['METAS'] if r.get('SIGLA', '').strip().upper() == 'CV' and pred(r)]
                if not xs: return None
                datas = [(dbr(col(r, 'DATA DE REFERÊNCIA', 'DATA DE REFERENCIA')) or '', r) for r in xs]
                melhor = max(d for d, _ in datas)
                cand = [r for d, r in datas if d == melhor]
                return cand[0] if len(cand) == 1 else cand
            def _pred_2711(r):
                ind = norm(r.get('INDICADOR', ''))
                return 'REGRA DE 27/11' in ind or 'REGRA DE 27 11' in ind or '27/11/2026' in ind
            def _pred_p3(r):
                ind = norm(r.get('INDICADOR', ''))
                return 'OFICIAL P3' in ind or 'VTCV' in ind
            op = _linhas_cv(_pred_2711)
            if op is None:
                R.ok('Visita A20001 (regra 27/11)', 'linha METAS CV da regra de 27/11 (pelo nome do indicador)', 'presente', 'ausente')
            else:
                if isinstance(op, list):
                    metas_v = {str(col(r, 'META')).strip() for r in op}
                    reais_v = {str(col(r, 'REALIZADO')).strip() for r in op}
                    if len(metas_v) != 1 or len(reais_v) != 1:
                        R.ok('Visita A20001 (regra 27/11)', 'linhas METAS CV da regra de 27/11 na mesma data de referência com os mesmos META e REALIZADO', 'iguais', 'META %s REALIZADO %s' % (sorted(metas_v), sorted(reais_v)))
                        op = op[0]
                    else:
                        op = op[0]
                dt = dbr(col(op, 'DATA DE REFERÊNCIA', 'DATA DE REFERENCIA')) or '?'
                R.ok('Visita A20001 (regra 27/11)', f'METAS CV (linha "regra de 27/11", referência {dt}): META = visitas devidas', str(len(devidas)), str(col(op, 'META')).strip())
                R.ok('Visita A20001 (regra 27/11)', f'METAS CV (linha "regra de 27/11", referência {dt}): REALIZADO = qualquer A20001 do mês', str(len(a20001)), str(col(op, 'REALIZADO')).strip())
            p3 = _linhas_cv(_pred_p3)
            if p3 is not None:
                if isinstance(p3, list): p3 = p3[0]
                dt3 = dbr(col(p3, 'DATA DE REFERÊNCIA', 'DATA DE REFERENCIA')) or '?'
                R.ok('Visita A20001 (oficial P3/VTCV)', f'METAS CV (linha oficial P3, referência {dt3}): REALIZADO = qualquer A20001 do mês', str(len(a20001)), str(col(p3, 'REALIZADO')).strip())
        if P['METAS'] is not None:
            if sem_reds or P['METAS'] is None:
                if sem_reds:
                    R.ok('CV (rol taxativo)', 'linha CV_CRIMES na aba METAS', 'não aplicável (planilha do mês ainda não existe)', 'não aplicável (planilha do mês ainda não existe)')
                lm = None
            else:
                lm = next((r for r in P['METAS'] if r.get('SIGLA', '').strip().upper() == 'CV_CRIMES'), None)
            if lm is None and not sem_reds and P['METAS'] is not None:
                R.ok('CV (rol taxativo)', 'linha CV_CRIMES na aba METAS', 'presente', 'ausente')
            elif lm is not None:
                R.ok('CV (rol taxativo)', 'CV de Água Boa: aba METAS (CV_CRIMES) x cálculo pela dimensão', str(len(cvs)), str(col(lm, 'REALIZADO')).strip())
                ref = sorted(x.strip() for x in str(col(lm, 'REDS CONSIDERADOS') or '').split(',') if x.strip())
                R.ok('CV (rol taxativo)', 'REDS CV de Água Boa: aba METAS x dimensão', json.dumps(cvs), json.dumps(ref))
    # 6) Site
    if not a.sem_site:
        try: S = ler_site(a.site)
        except Exception as e: S = None; R.ok('Site', 'abrir o site e ler os dados', 'ok', 'erro: ' + str(e)[:150])
        if S:
            R.ok('Site', 'erros de JavaScript', '[]', json.dumps(S['erros_js']))
            R.ok('Site', 'sem dado embutido (cópia de teste)', 'nenhum', 'nenhum' if not (S['embutido']['opd'] or S['embutido']['conf']) else json.dumps(S['embutido']))
            R.ok('Site', 'total de REDS lidos (servidor x site)', len(sreg), len({x['reds'] for x in S['reg']}))
            ab_srv = sum(1 for r in reg if norm(r.get('MUNICÍPIO')) == 'AGUA BOA'); ab_site = sum(1 for x in S['reg'] if norm(x['mun']) == 'AGUA BOA')
            R.ok('Site', 'REDS de Água Boa (card Registros)', ab_srv, ab_site)
            R.ok('Site', 'operações lidas (servidor x site)', len(ops), len(S['ops']))
            # v4.5.1 (02/12/2026): linhas de efetivo, totais e legenda da escala nunca viram militar em nenhuma tela
            esc = raw.get('escala') or []
            if isinstance(esc, dict): esc = esc.get('values') or []
            esperados = []
            for r in esc[2:]:
                if str((r or [''])[0]).strip().upper() == 'LEGENDA': break
                nome = str((r + ['', ''])[1]).strip()
                if nome and len(re.sub(r'\D', '', str(r[0]))) >= 5: esperados.append(nome)
            nomes_site = S.get('milesc') or []
            R.ok('Escala', 'militares na grade da escala (servidor x site)', len(esperados), len(nomes_site))
            R.ok('Escala', 'nenhuma linha de efetivo/total/legenda tratada como militar', '[]',
                 json.dumps([n for n in nomes_site if re.match(r'(?i)^(EFETIVO|TOTAL|SUBTOTAL|LEGENDA|HOR[ÁA]RIO|OBSERVA|RESUMO)', n)], ensure_ascii=False))
            try: conferir_reposicao(R, ler_reposicao(a.site), raw)
            except Exception as e: R.ok('Reposição de folga (v4.5.2)', 'ler o card de reposição', 'ok', 'erro: ' + str(e)[:150])
            f = S['faixa'] or {}
            R.ok('Site', 'faixa REDS visível', True, bool(f.get('visivel')))
            if uc: R.ok('Site', 'faixa REDS mostra a data conferida', uc[8:10] + '/' + uc[5:7], (re.search(r'conferido até (\d\d/\d\d)', f.get('txt', '')) or [None, '—'])[1])
            elif sem_reds:
                t = f.get('txt', '') or ''
                R.ok('Site', 'faixa REDS mostra indisponibilidade do mês', 'ainda não disponível', 'ainda não disponível' if 'ainda não disponível' in t else (t or '—'))
            for c in S['cal']:
                d = c['data']
                if d in cpd: R.ok('Calendário (servidor x site)', d, '%d/%d' % (cpd[d][1], cpd[d][0]), '%d/%d' % (c['nf'], c['np']))
            # v4.4.6 (27/11/2026): cada visita indicada (A20028, A20001, A20002/U33004) tem a sua linha no site, com a situação
            # da coluna STATUS DA VISITA da aba CRIMES E VISITAS ("A20002 registrada; A20001 PENDENTE"), lida pelo nome da coluna.
            esp = {}
            for c in tab(raw.get('reds_crimes') or []):
                vis = norm(col(c, 'VISITA INDICADA (COD'))
                cods = sorted({('A20002' if x == 'U33004' else x) for x in re.findall(r'A20028|A20001|A20002|U33004', vis)})
                st = col(c, 'STATUS DA VISITA'); vr = str(col(c, 'VISITA JA REGISTRADA', 'VISITA JÁ REGISTRADA') or '').strip()
                # 31/12/2026: mesma regra da v4.7.12 do site. "visita já registrada" igual a "Não" ou vazia conta como não feita;
                # status com "Pendente" conta como pendente, mesmo sem o código da visita no texto.
                nao_reg = (not vr) or bool(re.match(r'n[aã]o\b', vr, re.I))
                for cod in cods:
                    if re.search(r'pendente', st, re.I): f = False
                    elif re.search(cod + r'[^;|]*registrad', st, re.I): f = True
                    elif len(cods) == 1: f = not nao_reg
                    else: f = (not nao_reg) and cod in vr
                    esp[(c.get('Nº REDS', ''), cod)] = f
            obt = {(v['reds'], 'A20002' if 'A20002' in str(v['codigo']) else str(v['codigo'])): v['feita'] for v in S.get('vis') or []}
            R.ok('Visitas (servidor x site)', 'linhas de visita (1 por código indicado)', len(esp), len(obt))
            R.ok('Visitas (servidor x site)', 'visitas com situação diferente da coluna STATUS DA VISITA', '[]', json.dumps(sorted('%s %s' % k for k in esp if obt.get(k) != esp[k])))
            sm2 = {r.get('SIGLA', ''): col(r, 'REALIZADO') for r in metas}
            for m in S['metas']:
                v = sm2.get(m['sigla'])
                if v not in (None, ''): R.ok('METAS (servidor x site)', m['sigla'], str(v).replace(',', '.').rstrip('0').rstrip('.') if '.' in str(v).replace(',', '.') else str(v), str(m['real']))
    # relatório
    div = [i for i in R.itens if i['ok'] is False]; nc = [i for i in R.itens if i['ok'] is None]
    os.makedirs(a.saida, exist_ok=True); base = os.path.join(a.saida, agora.strftime('%Y-%m-%d_%H%M%S'))
    st = 'OK 100%' if not div and not nc else ('DIVERGÊNCIA' if div else 'INCOMPLETO')
    L = [f'# Conferência do painel — {agora.strftime("%d/%m/%Y %H:%M")} (horário de Brasília)', '', f'Resultado: **{st}** — {len(R.itens)} verificações, {len(div)} divergência(s), {len(nc)} não conferida(s).',
         f'Servidor: _v {raw.get("_v")}, dados de {raw.get("_atualizado")}. Site: {a.site}', '']
    if div or nc:
        L += ['| Área | Item | Esperado | Obtido | Observação |', '|---|---|---|---|---|']
        L += [f'| {i["area"]} | {i["item"]} | {i["esperado"]} | {i["obtido"]} | {i["obs"] or ("não conferido" if i["ok"] is None else "")} |' for i in div + nc]
    open(base + '.md', 'w', encoding='utf-8').write('\n'.join(L) + '\n')
    json.dump(dict(resultado=st, itens=R.itens), open(base + '.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1, default=str)
    print('\n'.join(L)); print('Relatório:', base + '.md')
    sys.exit(0 if st == 'OK 100%' else 1)

if __name__ == '__main__':
    try: main()
    except SystemExit: raise
    except Exception as e: print('ERRO NA CONFERÊNCIA:', e); sys.exit(2)
