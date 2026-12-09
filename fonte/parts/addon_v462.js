/* v4.6.2 (09/12/2026): Carga horária — grade do ano com total anual (pedido do Matheus, 09/12/2026 11h43).
   Seletor de ano (só anos com dados), grade 3 x 4 de jan a dez com o saldo do militar, TOTAL DO ANO só com meses fechados. */
(function () {
  "use strict";
  if (!(window.dash && window.PA) || /[?&]pasub=1(&|$)/.test(location.search)) return;
  const G = PA.carga;
  if (!G) return;
  const CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const ANO_INICIO = 2025; /* primeiro ano com escala no Drive (novembro/2025) */
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const ym = (a, m) => a + "-" + String(m).padStart(2, "0");
  const soma = (s, n) => { const a = +s.slice(0, 4), m = +s.slice(5, 7), t = a * 12 + (m - 1) + n; return Math.floor(t / 12) + "-" + String((t % 12) + 1).padStart(2, "0"); };
  const r1 = (v) => Math.round(v * 10) / 10;
  const num = (v) => { const x = r1(v); return Math.abs(x) < 0.05 ? "0" : Number.isInteger(x) ? String(x) : x.toFixed(1).replace(".", ","); };
  const horas = (v) => num(v) + " h";
  const saldoTxt = (v) => { const x = r1(v); return (x > 0.049 ? "+" : x < -0.049 ? "−" : "") + num(Math.abs(x)) + " h"; };
  const classe = (v) => (v > 0.049 ? "pos" : v < -0.049 ? "neg" : "zero");

  /* ---------- estado dos meses: verificando | carregando | ok | sem | erro ----------
     1) consulta leve ao servidor (?api=dados&mes=AAAA-MM) só para saber se existe escala no mês (em paralelo);
     2) só os meses com escala são lidos pelo quadro oculto já usado na reposição (PA.rep.ler), um de cada vez,
        começando pelo mês anterior e pelos meses mais recentes. */
  const M = {};
  const fila = [];
  let rodando = false;
  function redesenha() { try { G.redesenha ? G.redesenha() : (dash.draw("carga-simples"), dash.draw("carga-pessoal")); } catch {} }
  let pend = null;
  function redesenhaLogo() { if (pend) return; pend = setTimeout(() => { pend = null; redesenha(); }, 80); }
  function prioridade(s) {
    const ant = G.ant();
    if (s === ant) return 1e9;
    return +s.slice(0, 4) * 12 + +s.slice(5, 7);
  }
  function repoGuardado(s) {
    try { const e = PA.rep && PA.rep.estadoMes && PA.rep.estadoMes(); const v = e && e.meses && e.meses[s]; if (v && Array.isArray(v.rows)) return v; } catch {}
    return null;
  }
  function pedeLeitura(s) {
    if (fila.indexOf(s) < 0 && !(M[s] && M[s].naFila)) { fila.push(s); if (M[s]) M[s].naFila = true; }
    proximo();
  }
  function proximo() {
    if (rodando || !fila.length) return;
    fila.sort((a, b) => prioridade(b) - prioridade(a));
    rodando = true;
    const s = fila.shift();
    const g = repoGuardado(s);
    let p;
    if (g) p = Promise.resolve(g);
    else { try { p = Promise.resolve(PA.rep && PA.rep.ler ? PA.rep.ler(s) : null); } catch { p = Promise.resolve(null); } }
    p.then((v) => {
      M[s] = v ? { e: v.ok && v.rows && v.rows.length ? "ok" : "sem", v: v } : { e: "erro" };
    }).catch(() => { M[s] = { e: "erro" }; }).then(() => { rodando = false; redesenhaLogo(); proximo(); });
  }
  const sondas = [];
  let sondando = 0;
  function sonda(s) {
    sondas.push(s);
    proximaSonda();
  }
  function proximaSonda() {
    if (sondando >= 4 || !sondas.length) return;
    sondas.sort((a, b) => prioridade(b) - prioridade(a));
    sondando++;
    const s = sondas.shift();
    const fim = () => { sondando--; proximaSonda(); };
    let ex = window.PA_EXEC;
    if (!ex || typeof fetch !== "function") { M[s] = { e: "carregando" }; pedeLeitura(s); fim(); return; }
    fetch(ex + "?api=dados&mes=" + s + "&_=" + Date.now(), { credentials: "omit", cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error("http"); return r.json(); })
      .then((j) => {
        const tem = j && j._mes === s && Array.isArray(j.escala) && j.escala.length > 0;
        if (tem) { M[s] = { e: "carregando" }; pedeLeitura(s); }
        else M[s] = { e: "sem" };
      })
      .catch(() => { M[s] = { e: "carregando" }; pedeLeitura(s); })
      .then(() => { redesenhaLogo(); fim(); });
  }
  function pede(s) {
    if (M[s]) return;
    M[s] = { e: "verificando" };
    const g = repoGuardado(s);
    if (g) { M[s] = { e: g.ok && g.rows && g.rows.length ? "ok" : "sem", v: g }; return; }
    sonda(s);
  }
  function estado(s) {
    const cur = G.cur();
    if (s === cur) {
      const d = dash.data("resumo");
      if (!d || d.status !== "ok" || !Array.isArray(d.data)) return { e: "carregando" };
      return { e: d.data.length ? "ok" : "sem", v: { ok: d.data.length > 0, rows: d.data } };
    }
    if (s > cur) return { e: "futuro" };
    if (!M[s]) pede(s);
    return M[s] || { e: "verificando" };
  }
  /* mesma conta do detalhe (função U da v4.6.0): mês atual usa a previsão da escala */
  function linha(s, militar) {
    const st = estado(s);
    if (st.e !== "ok" || !militar) return null;
    const f = st.v.rows.find((r) => r.militar === militar);
    if (!f) return null;
    const corrente = s === G.cur();
    const dev = f.limite, cum = f.horas_reais, proj = f.projecao != null ? f.projecao : cum;
    return { cum: cum, dev: dev, saldo: r1(corrente ? proj - dev : cum - dev), corrente: corrente };
  }

  /* ---------- ano exibido ---------- */
  const anos = {}; /* ano -> 'sim' | 'nao' | 'verificando' */
  function anoPadrao() { const a = G.ant(); return a ? +a.slice(0, 4) : null; }
  function mesesDoAno(a) { const o = []; for (let m = 1; m <= 12; m++) o.push(ym(a, m)); return o; }
  function anoTemDados(a) {
    const cur = G.cur();
    let carregando = false;
    for (const s of mesesDoAno(a)) {
      if (s > cur) continue;
      const st = estado(s);
      if (st.e === "ok") return "sim";
      if (st.e === "carregando" || st.e === "verificando") carregando = true;
    }
    return carregando ? "verificando" : "nao";
  }
  function anosVisiveis() {
    const cur = G.cur(); if (!cur) return [];
    const fim = +cur.slice(0, 4), pad = anoPadrao();
    const o = [];
    for (let a = ANO_INICIO; a <= fim; a++) {
      const t = anoTemDados(a);
      anos[a] = t;
      if (t === "sim" || a === pad || a === G.ano) o.push(a);
    }
    return o;
  }

  /* ---------- montagem ---------- */
  function seleciona(s) {
    G.ym = s;
    redesenha();
    setTimeout(() => {
      const b = [...document.querySelectorAll('.cg-mes.on')].find((d) => d.offsetParent !== null);
      if (b) try { b.focus({ preventScroll: true }); } catch {}
    }, 60);
  }
  PA.cgGrade = function (caixa, pessoal) {
    const cur = G.cur();
    if (!cur) return;
    const ant = G.ant();
    const escolhido = G.escolhido();
    if (!G.ano) G.ano = anoPadrao();
    /* se o mês escolhido é de outro ano (ex.: escolhido em dezembro e ano trocado), mantém o ano escolhido pelo usuário */
    const ano = G.ano;
    const militar = PA.selMil || null;
    const lista = anosVisiveis();

    const topo = el("div", "cg-ano-topo");
    const lab = el("span", "cg-lab", "Ano");
    lab.id = "cg-lab-ano-" + (pessoal ? "p" : "g");
    const grupo = el("div", "cg-anos");
    grupo.setAttribute("role", "radiogroup");
    grupo.setAttribute("aria-labelledby", lab.id);
    lista.forEach((a) => {
      const b = el("button", "cg-ano" + (a === ano ? " on" : ""), String(a));
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", a === ano ? "true" : "false");
      b.addEventListener("click", () => {
        G.ano = a;
        const esc = G.escolhido();
        if (!esc || +esc.slice(0, 4) !== a) {
          /* o detalhe acompanha o ano: mês anterior, se for desse ano; senão o mês fechado mais recente com dados */
          let alvo = ant && +ant.slice(0, 4) === a ? ant : null;
          if (!alvo) {
            const ms = mesesDoAno(a);
            for (let k = ms.length - 1; k >= 0; k--) { const s2 = ms[k]; if (s2 < cur && estado(s2).e === "ok") { alvo = s2; break; } }
          }
          if (alvo) G.ym = alvo;
        }
        redesenha();
      });
      grupo.appendChild(b);
    });
    topo.append(lab, grupo);
    caixa.appendChild(topo);

    const grade = el("div", "cg-grade");
    grade.setAttribute("role", "radiogroup");
    grade.setAttribute("aria-label", "Mês de " + ano);
    let nCarregando = 0;
    mesesDoAno(ano).forEach((s, i) => {
      const st = estado(s);
      const futuro = s > cur;
      const semDados = st.e === "sem" || st.e === "erro";
      const carregando = st.e === "carregando" || st.e === "verificando";
      if (carregando) nCarregando++;
      const clicavel = !futuro && !semDados && !carregando;
      const sel = s === escolhido;
      const b = el("button", "cg-mes" + (sel ? " on" : "") + (clicavel ? "" : " off") + (s === cur ? " atual" : ""));
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", sel ? "true" : "false");
      b.dataset.ym = s;
      if (!clicavel) { b.disabled = true; b.setAttribute("aria-disabled", "true"); }
      b.appendChild(el("b", "cg-mes-n", CURTOS[i]));
      const l = linha(s, militar);
      let valor, cls = "";
      if (futuro) valor = "futuro";
      else if (carregando) valor = "…";
      else if (semDados) valor = "sem dados";
      else if (!militar) valor = "—";
      else if (!l) valor = "sem dados";
      else { valor = saldoTxt(l.saldo); cls = classe(l.saldo); }
      b.appendChild(el("span", "cg-mes-s " + cls, valor));
      if (s === ant) b.appendChild(el("small", "cg-mes-t", "mês anterior"));
      else if (s === cur) b.appendChild(el("small", "cg-mes-t", "mês atual"));
      const nome = LONGOS[i] + "/" + ano;
      b.setAttribute("aria-label", nome + (s === ant ? " (mês anterior)" : s === cur ? " (mês atual)" : "") +
        (futuro ? ": mês futuro" : carregando ? ": carregando" : semDados ? ": sem dados" : !militar ? "" : l ? ": saldo " + saldoTxt(l.saldo) : ": sem dados para este militar"));
      if (clicavel) b.addEventListener("click", () => seleciona(s));
      grade.appendChild(b);
    });
    caixa.appendChild(grade);
    if (!militar) caixa.appendChild(el("p", "cg-nota cg-grade-nota", "Escolha o militar para ver o saldo de cada mês."));
    else if (nCarregando) { const p = el("p", "cg-nota cg-grade-nota", "Carregando os outros meses do ano…"); p.setAttribute("role", "status"); caixa.appendChild(p); }

    /* TOTAL DO ANO: só meses fechados (antes do mês atual) com dados */
    const tot = el("div", "cg-total");
    tot.appendChild(el("h3", "cg-total-t", "Total do ano " + ano));
    if (!militar) {
      tot.appendChild(el("p", "cg-nota", "Escolha o militar para ver o total do ano."));
    } else {
      let cum = 0, dev = 0, n = 0, falta = false;
      const usados = [];
      mesesDoAno(ano).forEach((s) => {
        if (s >= cur) return; /* mês em andamento e futuros não entram */
        const st = estado(s);
        if (st.e === "carregando" || st.e === "verificando") { falta = true; return; }
        const l = linha(s, militar);
        if (!l) return;
        cum += l.cum; dev += l.dev; n++; usados.push(CURTOS[+s.slice(5, 7) - 1]);
      });
      if (falta && !n) {
        tot.appendChild(el("p", "cg-nota", "Somando os meses fechados…"));
      } else if (!n) {
        tot.appendChild(el("p", "cg-nota", "Nenhum mês fechado com dados em " + ano + " para " + militar + "."));
      } else {
        const saldo = r1(cum - dev);
        const g = el("div", "cg-total-g");
        const item = (t, v, c) => { const d = el("div", "cg-total-i" + (c ? " " + c : "")); d.append(el("span", "cg-total-r", t), el("b", null, v)); return d; };
        g.append(item("Cumpridas", horas(cum)), item("Devidas", horas(dev)), item("Saldo acumulado", saldoTxt(saldo), "saldo " + classe(saldo)));
        tot.appendChild(g);
        tot.appendChild(el("p", "cg-nota", "Soma de " + n + (n === 1 ? " mês fechado" : " meses fechados") + " com dados (" + usados.join(", ") + ")."));
      }
      const anoAtual = +cur.slice(0, 4);
      if (ano === anoAtual) tot.appendChild(el("p", "cg-nota", LONGOS[+cur.slice(5, 7) - 1].replace(/^./, (c) => c.toUpperCase()) + "/" + cur.slice(0, 4) + " está em andamento e não entra no total."));
    }
    caixa.appendChild(tot);
  };
})();
