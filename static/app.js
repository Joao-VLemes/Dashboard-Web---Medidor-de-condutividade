(() => {
  const $ = (id) => document.getElementById(id);
  const PADRAO = { leitura: 230, cond: 1413 };
  const MAX = 5000;
  let dados = [];            // leituras brutas do Arduino
  let ultimoStatus = {};

  // ---------- Tema ----------
  const raiz = document.documentElement;
  raiz.dataset.tema = localStorage.getItem("tema") ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "escuro" : "claro");
  $("btnTema").onclick = () => {
    raiz.dataset.tema = raiz.dataset.tema === "escuro" ? "claro" : "escuro";
    localStorage.setItem("tema", raiz.dataset.tema);
    atualizarCoresGrafico(); grafico.update("none");
  };

  // ---------- Calibração ----------
  const cal = Object.assign({ usar: false, leitura: PADRAO.leitura, cond: PADRAO.cond },
    JSON.parse(localStorage.getItem("calibracao") || "{}"));
  let calArduino = null;

  function salvarCal() { localStorage.setItem("calibracao", JSON.stringify(cal)); }
  function carregarCalNaTela() {
    $("chkRecalc").checked = cal.usar;
    $("inLeitura").value = cal.leitura;
    $("inCondPadrao").value = cal.cond;
  }
  function renderCalStatus(msg) {
    if (msg) { $("calStatus").textContent = msg; return; }
    if (calArduino) {
      $("calStatus").textContent = `Ativo no Arduino: ADC ${calArduino.leitura} = ${calArduino.cond} µS/cm`;
    } else {
      $("calStatus").textContent = "";
    }
  }
  async function enviarCalibracaoArduino(opcoes = {}) {
    if (!ultimoStatus.conectado) {
      renderCalStatus("Arduino desconectado — usando recálculo só no navegador.");
      return false;
    }
    const corpo = opcoes.reset ? { reset: true } : { leitura: cal.leitura, cond: cal.cond };
    renderCalStatus("Enviando calibração para o Arduino…");
    try {
      const r = await fetch("/api/calibrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(corpo),
      });
      const j = await r.json();
      if (!r.ok) { renderCalStatus(j.erro || "Erro ao enviar calibração."); return false; }
      renderCalStatus(j.modo === "simulacao"
        ? `Simulação calibrada: ADC ${cal.leitura} = ${cal.cond} µS/cm`
        : "Enviado ao Arduino — aguardando confirmação…");
      return true;
    } catch {
      renderCalStatus("Falha de comunicação com o servidor.");
      return false;
    }
  }
  function lerCalDaTela() {
    const l = parseFloat($("inLeitura").value), c = parseFloat($("inCondPadrao").value);
    cal.usar = $("chkRecalc").checked;
    if (l > 0) cal.leitura = l;
    if (c > 0) cal.cond = c;
    salvarCal(); renderTudo();
  }
  ["chkRecalc", "inLeitura", "inCondPadrao"].forEach((id) => $(id).addEventListener("input", lerCalDaTela));
  $("btnUsarAtual").onclick = async () => {
    const u = dados[dados.length - 1];
    if (!u) return alert("Ainda não há leituras. Conecte e coloque a sonda na solução padrão.");
    if (u.adc <= 2) return alert("Leitura ADC muito baixa (sonda fora da solução). Mergulhe a sonda na solução padrão.");
    cal.leitura = u.adc;
    if (ultimoStatus.conectado) {
      cal.usar = false;
      salvarCal(); carregarCalNaTela(); renderTudo();
      await enviarCalibracaoArduino();
    } else {
      cal.usar = true;
      salvarCal(); carregarCalNaTela(); renderTudo();
      renderCalStatus("Calibrado só no navegador (Arduino desconectado).");
    }
  };
  $("btnEnviarArduino").onclick = async () => {
    lerCalDaTela();
    if (!(cal.leitura > 0 && cal.cond > 0)) return alert("Informe valores maiores que zero.");
    if (await enviarCalibracaoArduino()) {
      cal.usar = false; salvarCal(); carregarCalNaTela(); renderTudo();
    }
  };
  $("btnRestaurar").onclick = async () => {
    cal.usar = false; cal.leitura = PADRAO.leitura; cal.cond = PADRAO.cond;
    salvarCal(); carregarCalNaTela(); renderTudo();
    if (ultimoStatus.conectado) await enviarCalibracaoArduino({ reset: true });
    else renderCalStatus("");
  };

  function classificar(c) {
    if (c < 50) return { texto: "SEM MEDIDA", cor: "cinza" };
    if (c < 300) return { texto: "Não-eletrólito / Baixa", cor: "verde" };
    if (c < 1900) return { texto: "Eletrólito fraco / Média", cor: "amarelo" };
    return { texto: "Eletrólito forte / Alta", cor: "vermelho" };
  }
  function corDaClasseArduino(txt) {
    if (txt.startsWith("SEM")) return "cinza";
    if (txt.startsWith("Nao")) return "verde";
    if (txt.includes("fraco")) return "amarelo";
    return "vermelho";
  }
  // Valor exibido de uma leitura (Arduino ou recalculado)
  function exibir(s) {
    if (!cal.usar) {
      const k = classificar(s.condutividade);
      return { cond: s.condutividade, texto: k.texto, cor: corDaClasseArduino(s.classe) };
    }
    const cond = s.adc > 2 ? (s.adc / cal.leitura) * cal.cond : 0;
    const k = classificar(cond);
    return { cond, texto: k.texto, cor: k.cor };
  }
  function valorGrandeza(s) {
    const g = $("selGrandeza").value;
    return g === "cond" ? exibir(s).cond : g === "tensao" ? s.tensao : s.adc;
  }

  // ---------- Gráfico ----------
  const grafico = new Chart($("grafico").getContext("2d"), {
    type: "line",
    data: { labels: [], datasets: [{ data: [], borderColor: "#2b58c9", backgroundColor: "rgba(43,88,201,.12)",
      fill: true, tension: .25, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2.5 }] },
    options: {
      animation: false, responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { x: { ticks: { maxTicksLimit: 8 }, grid: {} }, y: { beginAtZero: true, grid: {}, title: { display: true, text: "" } } },
    },
  });
  function atualizarCoresGrafico() {
    const cs = getComputedStyle(raiz);
    const grade = cs.getPropertyValue("--grade").trim(), txt = cs.getPropertyValue("--suave").trim();
    ["x", "y"].forEach((e) => {
      grafico.options.scales[e].grid.color = grade;
      grafico.options.scales[e].ticks.color = txt;
    });
    grafico.options.scales.y.title.color = txt;
    const escuro = raiz.dataset.tema === "escuro";
    const ds = grafico.data.datasets[0];
    ds.borderColor = escuro ? "#7fb2ff" : "#2b58c9";
    ds.backgroundColor = escuro ? "rgba(127,178,255,.16)" : "rgba(43,88,201,.12)";
  }
  const UNID = { cond: "Condutividade (µS/cm)", tensao: "Tensão (V)", adc: "ADC" };
  const hora = (t) => new Date(t * 1000).toLocaleTimeString("pt-BR");

  function janela() {
    const n = parseInt($("selJanela").value, 10);
    return n ? dados.slice(-n) : dados;
  }

  function renderGrafico() {
    const j = janela();
    grafico.data.labels = j.map((s) => hora(s.t));
    grafico.data.datasets[0].data = j.map(valorGrandeza);
    grafico.options.scales.y.title.text = UNID[$("selGrandeza").value];
    grafico.update("none");
  }

  function renderStats() {
    const v = janela().map(valorGrandeza);
    const f = (x) => (x === null ? "--" : x.toFixed(2));
    if (!v.length) { ["sMin", "sMax", "sMed", "sDp"].forEach((i) => ($(i).textContent = "--")); return; }
    const med = v.reduce((a, b) => a + b, 0) / v.length;
    const dp = Math.sqrt(v.reduce((a, b) => a + (b - med) ** 2, 0) / v.length);
    $("sMin").textContent = f(Math.min(...v));
    $("sMax").textContent = f(Math.max(...v));
    $("sMed").textContent = f(med);
    $("sDp").textContent = f(dp);
  }

  function renderCartoes() {
    const u = dados[dados.length - 1];
    $("vN").textContent = dados.length;
    $("vFonte").textContent = cal.usar
      ? `Recalculado no navegador (ADC ${cal.leitura} = ${cal.cond} µS/cm)`
      : (calArduino ? `Arduino calibrado (ADC ${calArduino.leitura} = ${calArduino.cond} µS/cm)` : "Valor enviado pelo Arduino");
    if (!u) return;
    const e = exibir(u);
    $("vCond").textContent = e.cond.toFixed(1);
    $("vTensao").textContent = u.tensao.toFixed(2);
    $("vAdc").textContent = u.adc;
    $("vClasse").textContent = e.texto;
    $("cardClasse").dataset.estado = e.cor;
    const pos = e.cond > 0 ? Math.min(100, Math.max(0, ((Math.log10(e.cond) - 1) / 3) * 100)) : 0;
    $("agulha").style.left = pos + "%";
  }

  function renderTabela() {
    const ult = dados.slice(-30).reverse();
    $("vazioTabela").hidden = ult.length > 0;
    $("tbody").innerHTML = ult.map((s) => {
      const e = exibir(s);
      return `<tr><td>${hora(s.t)}</td><td>${s.adc}</td><td>${s.tensao.toFixed(2)}</td>` +
             `<td>${e.cond.toFixed(1)}</td><td><span class="pt ${e.cor}">${e.texto}</span></td></tr>`;
    }).join("");
  }

  function renderTudo() { renderCartoes(); renderGrafico(); renderStats(); renderTabela(); }
  $("selGrandeza").onchange = $("selJanela").onchange = () => { renderGrafico(); renderStats(); };

  // ---------- Conexão ----------
  function renderStatus(s) {
    ultimoStatus = s;
    const b = $("badge");
    if (s.conectado) { b.className = "estado-conexao on"; b.textContent = "Conectado · " + s.porta; }
    else if (s.porta) { b.className = "estado-conexao wait"; b.textContent = "Conectando · " + s.porta; }
    else { b.className = "estado-conexao off"; b.textContent = "Desconectado"; }
    $("msgErro").textContent = s.erro || "";
    if (s.cal_arduino) {
      calArduino = s.cal_arduino;
      renderCalStatus();
      renderCartoes();
    } else if (!s.conectado) {
      calArduino = null;
      renderCalStatus();
    }
  }

  async function carregarPortas() {
    const r = await (await fetch("/api/ports")).json();
    const sel = $("selPorta"), atual = sel.value;
    sel.innerHTML = "";
    r.portas.forEach((p) => sel.add(new Option(`${p.device} – ${p.descricao}`, p.device)));
    sel.add(new Option("Modo simulação (sem Arduino)", "SIMULACAO"));
    if ([...sel.options].some((o) => o.value === atual)) sel.value = atual;
    else if (r.portas.length) sel.value = r.portas[0].device;
    if (!r.pyserial) $("msgErro").textContent = "pyserial não instalado: rode pip install -r requirements.txt";
  }
  $("btnAtualizar").onclick = carregarPortas;
  $("btnConectar").onclick = async () => {
    const r = await fetch("/api/connect", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ porta: $("selPorta").value }) });
    if (!r.ok) $("msgErro").textContent = (await r.json()).erro || "Erro ao conectar";
  };
  $("btnDesconectar").onclick = () => fetch("/api/disconnect", { method: "POST" });

  // ---------- Exportar / limpar ----------
  function baixar(nome, blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $("btnCsv").onclick = () => {
    const linhas = ["data_hora;adc;tensao_V;condutividade_arduino_uScm;condutividade_exibida_uScm;classificacao"];
    const n = (x) => String(x).replace(".", ",");
    dados.forEach((s) => {
      const e = exibir(s);
      linhas.push([new Date(s.t * 1000).toLocaleString("pt-BR"), s.adc, n(s.tensao), n(s.condutividade),
        n(e.cond.toFixed(1)), e.texto].join(";"));
    });
    baixar("medidas_condutividade.csv", new Blob(["\ufeff" + linhas.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  };
  $("btnPng").onclick = () => {
    const c = document.createElement("canvas");
    c.width = $("grafico").width; c.height = $("grafico").height;
    const x = c.getContext("2d");
    x.fillStyle = raiz.dataset.tema === "escuro" ? "#1b2236" : "#ffffff";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage($("grafico"), 0, 0);
    c.toBlob((b) => baixar("grafico_condutividade.png", b));
  };
  $("btnLimpar").onclick = async () => {
    if (confirm("Limpar todas as leituras da sessão?")) await fetch("/api/reset", { method: "POST" });
  };

  // ---------- Tempo real (SSE) ----------
  function iniciarStream() {
    const es = new EventSource("/stream");
    es.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.tipo === "leitura") {
        dados.push(m);
        if (dados.length > MAX) dados.shift();
        renderTudo();
      } else if (m.tipo === "status") renderStatus(m);
      else if (m.tipo === "cal_arduino") {
        calArduino = { leitura: m.leitura, cond: m.cond };
        if (!cal.usar) {
          cal.leitura = m.leitura; cal.cond = m.cond;
          salvarCal(); carregarCalNaTela();
        }
        renderCalStatus(`Confirmado no Arduino: ADC ${m.leitura} = ${m.cond} µS/cm (LEDs atualizados)`);
        renderCartoes();
      }
      else if (m.tipo === "reset") { dados = []; renderTudo(); }
    };
  }

  // ---------- Início ----------
  (async () => {
    carregarCalNaTela(); atualizarCoresGrafico();
    await carregarPortas();
    const h = await (await fetch("/api/history")).json();
    dados = h.leituras || [];
    renderStatus(h); renderTudo(); iniciarStream();
  })();
})();
