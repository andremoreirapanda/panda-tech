// ============================================================================
// views/pandoo.js — Pandoo (25/09/2026): lista de jogos da clínica e editor.
//
// Só para gestor e profissional com o módulo "pandoo" liberado (plano ou
// extra da clínica). Jogar um jogo numa missão NÃO depende do módulo.
// O editor monta o conteúdo no formato único v1 (pandoo_core.js); quem valida
// de verdade é o backend (pandoo_service.py).
// ============================================================================

function _basePandoo() {
    return Sessao.usuario && Sessao.usuario.papel === "gestor" ? "gestor" : "profissional";
}

function _pandooLiberado() {
    const org = (Sessao.usuario && Sessao.usuario.organizacao) || {};
    return (org.modulos_habilitados || []).includes("pandoo");
}

function _marcaPandoo() {
    return `<span class="pd-marca-ed">${PANDA_SVG_PANDOO}<span><span class="o1">Pan</span><span class="o2">doo</span></span></span>`;
}

async function viewPandoo(app) {
    const base = _basePandoo();
    const rota = `#/${base}/pandoo`;
    if (!_pandooLiberado()) {
        app.innerHTML = renderShellSidebar(rota, "Pandoo", `
          <div class="cartao" style="max-width:640px; text-align:center;">
            ${_marcaPandoo()}
            <p style="margin-top:12px;">O Pandoo ainda não está liberado para a sua clínica. Fale com a PandaUp para ativar.</p>
          </div>`);
        anexarEventosShell();
        return;
    }
    const jogos = await Api.get("/pandoo/jogos");
    const icone = (modelo) => (jogoRegistrado(modelo) || {}).icone || "🎮";
    // Texto dentro de cartão: legível com qualquer fundo da clínica (26/09/2026).
    const conteudo = jogos.length ? `
      <div class="cartao-flat pd-intro">Jogos criados pela equipe. Eles também aparecem na Biblioteca e podem ser colocados nas missões.</div>
      <div class="pd-lista-jogos">
        ${jogos.map(j => `
          <a class="pd-cartao-jogo" href="#/${base}/pandoo/${Number(j.id)}">
            <span class="pd-cartao-jogo-ico">${icone(j.modelo)}</span>
            <span class="pd-cartao-jogo-titulo">${escapeHtml(j.titulo)}</span>
            <span class="texto-xs texto-suave">${Number(j.total_itens) || 0} figuras${j.atualizado_em ? ` · atualizado em ${escapeHtml(formatarData(j.atualizado_em))}` : ""}</span>
          </a>`).join("")}
      </div>` : `
      <div class="cartao estado-vazio" style="max-width:640px; margin:0 auto;">
        <div class="emoji">${PANDA_SVG_PANDOO}</div>
        <h3>Crie o primeiro jogo da clínica</h3>
        <p class="texto-suave">Monte uma roleta com as figuras e a voz de vocês e coloque nas missões das crianças.</p>
      </div>`;
    app.innerHTML = renderShellSidebar(rota, "Pandoo", conteudo,
        `<a class="botao botao-primario botao-sm" href="#/${base}/pandoo/novo">+ Novo jogo</a>`);
    anexarEventosShell();
}

// ---------------------------------------------------------------- Editor

const MODELOS_PANDOO_EDITOR = [
    { codigo: "roleta", nome: "Roleta", icone: "🎡", pronto: true },
    { codigo: "quiz", nome: "Quiz", icone: "❓", pronto: true },
    { codigo: "memoria", nome: "Memória", icone: "🧠", pronto: true },
    { codigo: "cruzadinha", nome: "Cruzadinha", icone: "🧩", pronto: true },
    { codigo: "alvo", nome: "Toque só no alvo", icone: "🎯", pronto: true },
    { codigo: "sequencia", nome: "Sequência de memória", icone: "🔢", pronto: true },
    { codigo: "associacao", nome: "Associação", icone: "🔗", pronto: false },
    { codigo: "flashcards", nome: "Flashcards", icone: "🃏", pronto: false },
];
const CENARIOS_PANDOO_EDITOR = [
    { codigo: "bambu", nome: "🎋 Bambuzal" },
    { codigo: "mar", nome: "🐠 Fundo do mar" },
    { codigo: "espaco", nome: "🚀 Espaço" },
    { codigo: "clinica", nome: "🖼️ Imagem da clínica" },
];

async function viewPandooEditor(app, params) {
    const base = _basePandoo();
    const rotaLista = `#/${base}/pandoo`;
    if (!_pandooLiberado()) { location.hash = rotaLista; return; }
    const id = params && params.id ? Number(params.id) : null;

    let est;
    let categorias = [];
    let org = {};
    try {
        const [jogo, cats, organizacao] = await Promise.all([
            id ? Api.get(`/pandoo/jogos/${id}`) : Promise.resolve(null),
            Api.get("/biblioteca/categorias").catch(() => []),
            Api.get("/pessoas/organizacao").catch(() => ({})),
        ]);
        categorias = cats || [];
        org = organizacao || {};
        if (jogo && jogo.pode_editar === false) {
            Toast.erro("Só quem criou o jogo (ou o gestor) pode editá-lo.");
            location.hash = rotaLista;
            return;
        }
        est = jogo ? {
            id: jogo.id, titulo: jogo.titulo || "", descricao: jogo.descricao || "", categoria_id: jogo.categoria_id || null,
            modelo: jogo.modelo || "roleta", conteudo: jogo.conteudo,
            regras: { ...(REGRAS_PADRAO_PANDOO[jogo.modelo] || REGRAS_PADRAO_PANDOO.roleta), ...(jogo.regras || {}) },
            cenario: jogo.cenario || null,
        } : {
            id: null, titulo: "", descricao: "", categoria_id: null, modelo: "roleta",
            conteudo: conteudoVazioPandoo(), regras: { ...REGRAS_PADRAO_PANDOO.roleta }, cenario: null,
        };
    } catch (err) {
        Toast.erro(err.message);
        location.hash = rotaLista;
        return;
    }
    const nomePadrao = (CENARIOS_PANDOO_EDITOR.find(c => c.codigo === (org.pandoo_cenario_padrao || "bambu")) || CENARIOS_PANDOO_EDITOR[0]).nome;
    const pastas = categorias.filter(c => !c.pasta_pai_id);
    const opcoesPasta = pastas.map(p => [
        `<option value="${Number(p.id)}" ${Number(est.categoria_id) === Number(p.id) ? "selected" : ""}>${escapeHtml(p.nome)}</option>`,
        ...categorias.filter(s => Number(s.pasta_pai_id) === Number(p.id)).map(s =>
            `<option value="${Number(s.id)}" ${Number(est.categoria_id) === Number(s.id) ? "selected" : ""}>&nbsp;&nbsp;↳ ${escapeHtml(s.nome)}</option>`),
    ].join("")).join("");

    const conteudoHtml = `
    <div class="pd-ed">
      <div class="pd-ed-topo">
        ${_marcaPandoo()}
        <input type="text" id="pd-titulo" maxlength="120" placeholder="Nome do jogo (ex.: Roleta do /R/)" value="${escapeHtml(est.titulo)}" />
        <button type="button" class="botao botao-secundario" id="pd-previa">▶ Pré-visualizar</button>
        <button type="button" class="botao botao-primario" id="pd-salvar">Salvar jogo</button>
      </div>
      <div class="pd-ed-grade">
        <div class="cartao">
          <h3>1. Escolha o modelo</h3>
          <div class="pd-modelos">
            ${MODELOS_PANDOO_EDITOR.map(m => `<button type="button" class="pd-modelo ${m.codigo === est.modelo ? "ativo" : ""} ${m.pronto ? "" : "breve"}" data-modelo="${m.codigo}" ${m.pronto ? "" : "disabled"}><span class="ico">${m.icone}</span>${m.nome}</button>`).join("")}
          </div>
          <div class="pd-itens-cab"><h3 id="pd-titulo-itens"></h3><span class="pd-contador" id="pd-contador-itens" hidden></span></div>
          <p class="texto-xs texto-suave" style="margin-bottom:10px;" id="pd-dica-itens"></p>
          <div id="pd-itens" class="pd-itens"></div>
          <button type="button" class="botao botao-secundario" id="pd-add" style="width:100%; margin-top:10px;">+ Adicionar figura</button>
          ${renderOrientacaoEnvio("figura")}
          ${renderOrientacaoEnvio("voz")}
          <input type="file" id="pd-arq-img" accept="image/*" style="display:none;" />
          <input type="file" id="pd-arq-audio" accept="audio/*,.webm" style="display:none;" />
        </div>
        <div class="coluna gap-3">
          <div class="cartao" id="pd-regras"></div>
          <div class="cartao">
            <h3>Cenário</h3>
            <select id="pd-cenario" style="width:100%; margin-top:8px;">
              <option value="">Padrão da clínica (${escapeHtml(nomePadrao)})</option>
              ${CENARIOS_PANDOO_EDITOR.map(c => `<option value="${c.codigo}" ${est.cenario === c.codigo ? "selected" : ""}>${c.nome}</option>`).join("")}
            </select>
            <p class="texto-xs texto-suave" style="margin-top:6px;">A imagem da clínica e o cenário padrão ficam em Configurações.</p>
          </div>
          <div class="cartao">
            <h3>Pasta da Biblioteca</h3>
            <select id="pd-pasta" style="width:100%; margin-top:8px;">
              <option value="">Sem pasta</option>${opcoesPasta}
            </select>
            <div class="campo" style="margin-top:12px;"><label>Descrição (opcional)</label>
              <textarea id="pd-descricao" rows="2" maxlength="500">${escapeHtml(est.descricao)}</textarea></div>
          </div>
        </div>
      </div>
    </div>`;
    app.innerHTML = renderShellSidebar(rotaLista, id ? "Editar jogo" : "Novo jogo", conteudoHtml,
        `<a class="botao botao-secundario botao-sm" href="${rotaLista}">← Jogos</a>`);
    anexarEventosShell();

    const lista = document.getElementById("pd-itens");
    let esperaGrade = null;   // Cruzadinha: remonta a grade 300 ms depois de parar de digitar
    let alvoArquivo = null;   // id do item que vai receber a imagem/áudio escolhido
    let gravacao = null;      // {itemId, recorder, stream, inicio, relogio, limite}

    // "Toque só no alvo" (07/11/2026): a voz gravada da frase do comando é
    // tratada como uma figura a mais (id próprio) para gravar/enviar/ouvir;
    // vai para as regras como `frase_audio`.
    const ID_FRASE = "__frase__";
    const fraseVoz = { id: ID_FRASE, pergunta: { audio: est.regras.frase_audio || null } };
    function itemPorId(itemId) { return itemId === ID_FRASE ? fraseVoz : est.conteudo.itens.find(i => i.id === itemId); }

    // Pandoo fase 2 (30/09/2026): cada modelo tem o seu painel de regras.
    const abertosDistratores = new Set();   // figuras com "opções erradas próprias" abertas
    const quizVer = () => est.modelo === "quiz" && est.regras.modo === "ver";

    function renderRegras() {
        const r = est.regras;
        const painel = document.getElementById("pd-regras");
        if (est.modelo === "alvo") {
            const chips = (nome, valores, atual) => valores.map(([v, rotulo]) =>
                `<label class="pd-chip ${String(atual) === String(v) ? "ativo" : ""}"><input type="radio" name="${nome}" value="${v}" ${String(atual) === String(v) ? "checked" : ""} />${rotulo}</label>`).join("");
            const fases = [1, 2, 3].map(n => [n, `${n} · ${NOMES_FASES_ALVO[n]}`]);
            painel.innerHTML = `
              <h3>3. Regras</h3>
              <p class="texto-sm" style="font-weight:600; margin:8px 0 4px;">Qual figura é o alvo</p>
              <div class="pd-alvo-escolha" id="pd-alvo-escolha"></div>
              <p class="texto-xs texto-suave">As outras figuras viram as pegadinhas: a criança deve segurar o toque nelas.</p>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Frase do comando</p>
              <input type="text" id="pd-frase-alvo" maxlength="40" placeholder="Toque só no" value="${escapeHtml(r.frase_inicio || "")}" />
              <div class="pd-item-voz pd-frase-voz" id="pd-frase-voz" data-id="${ID_FRASE}">${renderVoz(fraseVoz)}</div>
              <p class="texto-xs texto-suave">Dita no começo e a cada fase, antes da palavra do alvo (ex.: "Toque só na" + "bola"). Com a sua voz gravada, ela entra no lugar da voz do aparelho: grave só o começo ("Toque só na"), a palavra do alvo vem logo depois.</p>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Começar na fase</p>
              <div class="pd-chips">${chips("pd-fase-inicio", fases, r.fase_inicio)}</div>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Ir até a fase</p>
              <div class="pd-chips">${chips("pd-fase-fim", fases, r.fase_fim)}</div>
              <label class="pd-check"><input type="checkbox" id="pd-subir-alvo" ${r.subir_sozinho ? "checked" : ""} /> Subir de fase sozinho quando a criança for bem</label>
              <p class="texto-xs texto-suave">Ligado: só passa de fase quem toca em pelo menos 70% dos alvos com no máximo 3 toques errados; senão, a partida termina ali. Desligado: joga todas as fases escolhidas.</p>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Figuras em cada fase</p>
              <input type="number" id="pd-figuras-fase" min="10" max="60" value="${Number(r.figuras_por_fase) || 20}" />
              <p class="texto-xs texto-suave">De 10 a 60. Cerca de 1 em cada 3 é o alvo.</p>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Velocidade</p>
              <div class="pd-chips">${chips("pd-velocidade", [["lenta", "🐢 Lenta"], ["media", "Média"], ["rapida", "🐇 Rápida"]], r.velocidade)}</div>
              <label class="pd-check"><input type="checkbox" id="pd-som-regra" ${r.som ? "checked" : ""} /> Som de acerto e de "quase"</label>`;
            renderEscolhaAlvo();
        } else if (est.modelo === "sequencia") {
            const nFiguras = est.conteudo.itens.length;
            const chips = (nome, valores, atual, desligado) => valores.map(([v, rotulo]) => {
                const off = desligado && desligado(v);
                return `<label class="pd-chip ${String(atual) === String(v) ? "ativo" : ""}" ${off ? 'style="opacity:.4;"' : ""}><input type="radio" name="${nome}" value="${v}" ${String(atual) === String(v) ? "checked" : ""} ${off ? "disabled" : ""} />${rotulo}</label>`;
            }).join("");
            painel.innerHTML = `
              <h3>3. Regras</h3>
              <p class="texto-sm" style="font-weight:600; margin:8px 0 4px;">Como a criança responde</p>
              <div class="pd-modos">
                <label class="pd-modo ${r.forma !== "escolher" ? "ativo" : ""}"><input type="radio" name="pd-seq-forma" value="mesa" ${r.forma !== "escolher" ? "checked" : ""} />
                  <strong>👆 Figuras paradas na mesa</strong><span>As figuras ficam fixas na tela e acendem uma por vez; depois a criança toca na mesma ordem.</span></label>
                <label class="pd-modo ${r.forma === "escolher" ? "ativo" : ""}"><input type="radio" name="pd-seq-forma" value="escolher" ${r.forma === "escolher" ? "checked" : ""} />
                  <strong>🔍 Mostrar e depois escolher</strong><span>As figuras aparecem uma por vez, no meio da tela; depois voltam misturadas e a criança toca na ordem em que apareceram.</span></label>
              </div>
              <label class="pd-check"><input type="checkbox" id="pd-seq-inversa" ${r.ordem === "inversa" ? "checked" : ""} /> Repetir de trás para frente</label>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Começar com</p>
              <div class="pd-chips">${chips("pd-seq-inicio", [2, 3, 4].map(n => [n, `${n} figuras`]), r.inicio, (v) => Number(v) > Number(r.mesa))}</div>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Figuras na mesa</p>
              <div class="pd-chips">${chips("pd-seq-mesa", [3, 4, 5, 6, 7, 8].map(n => [n, String(n)]), r.mesa, (v) => Number(v) > nFiguras)}</div>
              <p class="texto-xs texto-suave">A mesa não pode ter mais figuras do que o jogo (agora: ${nFiguras}). Cada partida sorteia quais entram.</p>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Como termina</p>
              <label class="pd-radio"><input type="radio" name="pd-seq-fim" value="erros" ${r.fim !== "rodadas" ? "checked" : ""} /> Depois de errar duas vezes o mesmo tamanho</label>
              <label class="pd-radio"><input type="radio" name="pd-seq-fim" value="rodadas" ${r.fim === "rodadas" ? "checked" : ""} /> Depois de <input type="number" id="pd-seq-rodadas" min="5" max="20" value="${Number(r.rodadas) || 10}" /> rodadas</label>
              <p class="texto-xs texto-suave">…ou antes, no botão "Finalizar jogo". De 5 a 20 rodadas.</p>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Velocidade</p>
              <div class="pd-chips">${chips("pd-velocidade", [["lenta", "🐢 Lenta"], ["media", "Média"], ["rapida", "🐇 Rápida"]], r.velocidade)}</div>
              <label class="pd-check"><input type="checkbox" id="pd-som-regra" ${r.som ? "checked" : ""} /> Som de acerto e comemoração</label>
              <label class="pd-check"><input type="checkbox" id="pd-voz-regra" ${r.voz ? "checked" : ""} /> Falar a palavra quando a figura aparecer</label>`;
        } else if (est.modelo === "cruzadinha") {
            const formas = r.formas || [];
            const forma = (codigo, nome) => `<label class="pd-chip ${formas.includes(codigo) ? "ativo" : ""}"><input type="checkbox" name="pd-forma" value="${codigo}" ${formas.includes(codigo) ? "checked" : ""} />${nome}</label>`;
            painel.innerHTML = `
              <h3>3. Regras</h3>
              <p class="texto-sm" style="font-weight:600; margin:8px 0 4px;">Formas de preencher</p>
              <div class="pd-chips">${forma("teclado", "⌨️ Teclado")}${forma("letras", "🔤 Letras")}${forma("figuras", "🖼️ Figuras")}</div>
              <p class="texto-xs texto-suave">Com mais de uma, a criança escolhe no jogo. Figuras: para quem ainda não lê (escolhe a figura e a palavra se escreve sozinha).</p>
              <label class="pd-check"><input type="checkbox" id="pd-primeira-letra" ${r.primeira_letra ? "checked" : ""} /> Mostrar a 1ª letra de cada palavra</label>
              <label class="pd-check"><input type="checkbox" id="pd-voz-regra" ${r.voz ? "checked" : ""} /> Falar a palavra ao tocar na figura</label>
              <label class="pd-check"><input type="checkbox" id="pd-voz-acertar-regra" ${r.voz_acertar ? "checked" : ""} /> Falar a palavra ao acertar</label>
              <label class="pd-check"><input type="checkbox" id="pd-som-regra" ${r.som ? "checked" : ""} /> Som de acerto e comemoração</label>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Arrumação da cruzadinha</p>
              <div id="pd-grade-mini" class="pd-grade-mini"></div>
              <p class="texto-xs" id="pd-grade-aviso"></p>
              <button type="button" class="botao botao-secundario botao-sm" id="pd-sortear">🔀 Sortear outra</button>`;
            renderGradeMini();
        } else if (est.modelo === "memoria") {
            painel.innerHTML = `
              <h3>3. Regras</h3>
              <p class="texto-sm" style="font-weight:600; margin:8px 0 4px;">Como são os pares</p>
              <div class="pd-modos">
                <label class="pd-modo ${r.pares !== "palavra" ? "ativo" : ""}"><input type="radio" name="pd-pares" value="figura" ${r.pares !== "palavra" ? "checked" : ""} />
                  <strong>🖼️🖼️ Figura + figura igual</strong><span>Memória clássica: as duas cartas têm a mesma imagem.</span></label>
                <label class="pd-modo ${r.pares === "palavra" ? "ativo" : ""}"><input type="radio" name="pd-pares" value="palavra" ${r.pares === "palavra" ? "checked" : ""} />
                  <strong>🖼️🔤 Figura + palavra</strong><span>Uma carta com a imagem e a outra com a palavra escrita.</span></label>
              </div>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Quantos pares em cada partida</p>
              <div class="pd-chips">${[3, 4, 6, 8, 10].map(n => `<label class="pd-chip ${Number(r.quantidade) === n ? "ativo" : ""}"><input type="radio" name="pd-quantidade" value="${n}" ${Number(r.quantidade) === n ? "checked" : ""} />${n}</label>`).join("")}</div>
              <p class="texto-xs texto-suave">Se o jogo tiver mais figuras, cada partida sorteia quais entram. ⭐ quando a criança lembra onde estava a carta.</p>
              <label class="pd-check"><input type="checkbox" id="pd-som-regra" ${r.som ? "checked" : ""} /> Som de acerto e comemoração</label>
              <label class="pd-check"><input type="checkbox" id="pd-voz-regra" ${r.voz ? "checked" : ""} /> Falar a palavra quando achar o par</label>
              <label class="pd-check"><input type="checkbox" id="pd-voz-virar-regra" ${r.voz_virar ? "checked" : ""} /> Falar a palavra quando virar o cartão</label>`;
        } else if (est.modelo === "quiz") {
            painel.innerHTML = `
              <h3>3. Regras</h3>
              <p class="texto-sm" style="font-weight:600; margin:8px 0 4px;">Como a criança responde</p>
              <div class="pd-modos">
                <label class="pd-modo ${r.modo !== "ver" ? "ativo" : ""}"><input type="radio" name="pd-modo" value="ouvir" ${r.modo !== "ver" ? "checked" : ""} />
                  <strong>👂 Ouvir e achar a figura</strong><span>A voz diz a palavra e a criança toca na figura certa.</span></label>
                <label class="pd-modo ${r.modo === "ver" ? "ativo" : ""}"><input type="radio" name="pd-modo" value="ver" ${r.modo === "ver" ? "checked" : ""} />
                  <strong>👀 Ver a figura e achar a palavra</strong><span>Aparece a figura e a criança toca na palavra certa.</span></label>
              </div>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Quantas opções em cada pergunta</p>
              <div class="pd-chips">${[2, 3, 4].map(n => `<label class="pd-chip ${Number(r.opcoes) === n ? "ativo" : ""}"><input type="radio" name="pd-opcoes" value="${n}" ${Number(r.opcoes) === n ? "checked" : ""} />${n}</label>`).join("")}</div>
              <p class="texto-sm" style="font-weight:600; margin:12px 0 4px;">Quando o jogo termina</p>
              <label class="pd-radio"><input type="radio" name="pd-fim" value="todas" ${r.fim !== "perguntas" ? "checked" : ""} /> Quando todas as figuras forem perguntadas</label>
              <label class="pd-radio"><input type="radio" name="pd-fim" value="perguntas" ${r.fim === "perguntas" ? "checked" : ""} /> Depois de <input type="number" id="pd-perguntas" min="1" max="100" value="${Number(r.perguntas) || 10}" /> perguntas</label>
              <p class="texto-xs texto-suave">…ou antes, no botão "Finalizar jogo". Errou? A criança tenta outra opção; só conta ⭐ quem acerta de primeira.</p>
              <label class="pd-check"><input type="checkbox" id="pd-som-regra" ${r.som ? "checked" : ""} /> Som de acerto e comemoração</label>
              <label class="pd-check"><input type="checkbox" id="pd-voz-regra" ${r.voz ? "checked" : ""} /> Ler a pergunta em voz alta</label>`;
        } else {
            painel.innerHTML = `
              <h3>3. Regras</h3>
              <p class="texto-sm" style="font-weight:600; margin:8px 0 4px;">Quando o jogo termina</p>
              <label class="pd-radio"><input type="radio" name="pd-fim" value="todas" ${r.fim !== "giros" ? "checked" : ""} /> Quando sair todas as figuras (sem repetir)</label>
              <label class="pd-radio"><input type="radio" name="pd-fim" value="giros" ${r.fim === "giros" ? "checked" : ""} /> Depois de <input type="number" id="pd-giros" min="1" max="100" value="${Number(r.giros) || 10}" /> giros</label>
              <p class="texto-xs texto-suave">…ou antes, no botão "Finalizar jogo".</p>
              <label class="pd-check"><input type="checkbox" id="pd-palavra" ${r.mostrar_palavra ? "checked" : ""} /> Mostrar a palavra embaixo da figura</label>
              <label class="pd-check"><input type="checkbox" id="pd-som-regra" ${r.som ? "checked" : ""} /> Som de roleta e comemoração</label>
              <label class="pd-check"><input type="checkbox" id="pd-voz-regra" ${r.voz ? "checked" : ""} /> Ler a palavra em voz alta quando a figura aparecer</label>`;
        }
        const textos = {
            roleta: ["2. Figuras da roleta", "De 2 a 24 figuras. Para cada uma: a imagem, a palavra (opcional) e, se quiser, a sua voz dizendo a palavra."],
            quiz: ["2. Perguntas do quiz", "De 2 a 24 figuras. Para cada uma: a imagem e a palavra certa (e, se quiser, a sua voz). As opções erradas saem das outras figuras."],
            cruzadinha: ["2. Palavras da cruzadinha", "De 2 a 10 palavras, cada uma com até 12 letras (hífen e espaço não contam). Para cada uma: a imagem, a palavra (só letras, hífen ou espaço) e, se quiser, a sua voz."],
            alvo: ["2. Figuras do jogo", "De 2 a 24 figuras, todas com imagem. Escolha nas regras qual é o alvo; as outras viram as pegadinhas. O alvo precisa da palavra ou da sua voz."],
            sequencia: ["2. Figuras da sequência", "De 3 a 24 figuras, todas com imagem. A palavra ou a sua voz é dita quando a figura aparece (opcional)."],
            memoria: ["2. Figuras da memória", "De 2 a 24 figuras. Para cada uma: a imagem e, se quiser, a palavra e a sua voz (ditas quando a criança acha o par)."],
        };
        const [titulo, dicaItens] = textos[est.modelo] || textos.roleta;
        document.getElementById("pd-titulo-itens").textContent = titulo;
        document.getElementById("pd-dica-itens").textContent = dicaItens;
    }

    function lerRegras() {
        const marcado = (nome) => { const el = document.querySelector(`#pd-regras input[name="${nome}"]:checked`); return el ? el.value : null; };
        const som = document.getElementById("pd-som-regra").checked;
        // O "Toque só no alvo" não tem a chave de voz (o comando é sempre falado).
        const caixaVoz = document.getElementById("pd-voz-regra");
        const voz = caixaVoz ? caixaVoz.checked : est.regras.voz !== false;
        if (est.modelo === "alvo") {
            const inicio = Number(marcado("pd-fase-inicio")) || 1;
            est.regras = {
                alvo_item_id: est.conteudo.itens.some(it => it.id === est.regras.alvo_item_id) ? est.regras.alvo_item_id : null,
                frase_inicio: document.getElementById("pd-frase-alvo").value.trim() || "Toque só no",
                fase_inicio: inicio,
                fase_fim: Math.max(inicio, Number(marcado("pd-fase-fim")) || 3),
                subir_sozinho: document.getElementById("pd-subir-alvo").checked,
                figuras_por_fase: Math.max(10, Math.min(60, Number(document.getElementById("pd-figuras-fase").value) || 20)),
                velocidade: marcado("pd-velocidade") || "media",
                som,
                frase_audio: fraseVoz.pergunta.audio || null,
            };
        } else if (est.modelo === "sequencia") {
            const mesa = Number(marcado("pd-seq-mesa")) || 6;
            const rod = Number(document.getElementById("pd-seq-rodadas").value);
            est.regras = {
                forma: marcado("pd-seq-forma") === "escolher" ? "escolher" : "mesa",
                ordem: document.getElementById("pd-seq-inversa").checked ? "inversa" : "direta",
                inicio: Math.min(Number(marcado("pd-seq-inicio")) || 2, mesa),
                mesa,
                fim: marcado("pd-seq-fim") === "rodadas" ? "rodadas" : "erros",
                rodadas: Math.max(5, Math.min(20, rod || 10)),
                velocidade: marcado("pd-velocidade") || "media",
                som, voz,
            };
        } else if (est.modelo === "cruzadinha") {
            est.regras = {
                formas: [...document.querySelectorAll('#pd-regras input[name="pd-forma"]:checked')].map(el => el.value),
                primeira_letra: document.getElementById("pd-primeira-letra").checked,
                som, voz,
                voz_acertar: document.getElementById("pd-voz-acertar-regra").checked,
                grade: est.regras.grade || null,
            };
        } else if (est.modelo === "memoria") {
            est.regras = {
                pares: marcado("pd-pares") === "palavra" ? "palavra" : "figura",
                quantidade: Number(marcado("pd-quantidade")) || 6,
                som, voz,
                voz_virar: !!(document.getElementById("pd-voz-virar-regra") || {}).checked,
            };
        } else if (est.modelo === "quiz") {
            est.regras = {
                modo: marcado("pd-modo") === "ver" ? "ver" : "ouvir",
                opcoes: Number(marcado("pd-opcoes")) || 3,
                fim: marcado("pd-fim") === "perguntas" ? "perguntas" : "todas",
                perguntas: Math.max(1, Math.min(100, Number(document.getElementById("pd-perguntas").value) || 10)),
                som, voz,
            };
        } else {
            est.regras = {
                fim: marcado("pd-fim") === "giros" ? "giros" : "todas",
                giros: Math.max(1, Math.min(100, Number(document.getElementById("pd-giros").value) || 10)),
                mostrar_palavra: document.getElementById("pd-palavra").checked,
                som, voz,
            };
        }
    }

    function renderDistratores(item) {
        if (!quizVer()) return "";
        const dist = (item.distratores || []).filter(d => String(d).trim());
        if (!abertosDistratores.has(item.id)) {
            return `<button type="button" class="botao botao-texto botao-sm pd-item-dist-btn" data-acao="distratores">
                ${dist.length ? `Opções erradas: ${dist.map(escapeHtml).join(" · ")} ✏️` : "+ opções erradas próprias (opcional)"}</button>`;
        }
        return `<div class="pd-item-dist">
            ${[0, 1, 2].map(n => `<input type="text" class="pd-item-distrator" data-n="${n}" maxlength="80" placeholder="Opção errada ${n + 1} (ex.: Pato)" value="${escapeHtml((item.distratores || [])[n] || "")}" />`).join("")}
            <button type="button" class="botao botao-texto botao-sm" data-acao="distratores">✓ Pronto</button>
          </div>`;
    }

    function renderVoz(item) {
        if (gravacao && gravacao.itemId === item.id && gravacao.iniciando) {
            return `<button type="button" class="botao botao-secundario botao-sm" disabled>⏳ Abrindo o microfone…</button>`;
        }
        if (gravacao && gravacao.itemId === item.id) {
            return `<button type="button" class="botao botao-perigo botao-sm" data-acao="parar">⏹ Parar (<span class="pd-relogio">0:00</span>)</button>`;
        }
        if (item.pergunta.audio) {
            return `<button type="button" class="botao botao-secundario botao-sm" data-acao="ouvir">▶ Ouvir</button>
                    <button type="button" class="botao botao-texto botao-sm" data-acao="apagar-voz">🗑 Apagar voz</button>`;
        }
        return `<button type="button" class="botao botao-secundario botao-sm" data-acao="gravar" ${gravacao ? "disabled" : ""}>🎙️ Gravar</button>
                <button type="button" class="botao botao-texto botao-sm" data-acao="enviar-audio">📎 Enviar áudio</button>`;
    }

    function renderItens() {
        const itens = est.conteudo.itens;
        lista.innerHTML = itens.map((item, i) => `
          <div class="pd-item" data-id="${escapeHtml(item.id)}">
            <span class="pd-item-n">${i + 1}</span>
            <button type="button" class="pd-item-img" data-acao="imagem" title="Escolher imagem">${_imgItemPandoo(item) || "🖼️<small>Escolher imagem</small>"}</button>
            <div class="pd-item-meio">
              <input type="text" class="pd-item-palavra" maxlength="80" placeholder="Palavra (ex.: Rato)" value="${escapeHtml(item.pergunta.texto || "")}" />
              ${est.modelo === "cruzadinha" ? `<span class="pd-item-letras"></span>` : ""}
              <div class="pd-item-voz">${renderVoz(item)}</div>
              ${renderDistratores(item)}
            </div>
            <div class="pd-item-ordem">
              <button type="button" data-acao="subir" title="Subir" ${i === 0 ? "disabled" : ""}>↑</button>
              <button type="button" data-acao="descer" title="Descer" ${i === itens.length - 1 ? "disabled" : ""}>↓</button>
              <button type="button" data-acao="remover" title="Remover" ${itens.length <= limitesDoModelo(est.modelo).minItens ? "disabled" : ""}>✕</button>
            </div>
          </div>`).join("");
        atualizarLimites();
        garantirGrade();
        renderEscolhaAlvo();
        ajustarSequencia();
        // A voz da frase do comando usa os mesmos botões (e a mesma gravação).
        const vozFrase = document.getElementById("pd-frase-voz");
        if (vozFrase) vozFrase.innerHTML = renderVoz(fraseVoz);
    }

    // Sequência de memória (29/12/2026): a mesa nunca passa do número de
    // figuras (mínimo 3) e o início nunca passa da mesa; as opções de mesa
    // acima do número de figuras ficam desligadas. Redesenha o painel só
    // quando o número de figuras (ou a regra) mudou.
    let figurasNoPainelSeq = null;
    function ajustarSequencia() {
        if (est.modelo !== "sequencia" || !document.getElementById("pd-seq-rodadas")) { figurasNoPainelSeq = null; return; }
        const n = est.conteudo.itens.length;
        lerRegras();
        // Guarda o que o profissional escolheu (ou o que veio salvo/padrão),
        // para a mesa voltar a subir quando entrarem mais figuras.
        if (est.mesaDesejada == null) est.mesaDesejada = est.regras.mesa;
        if (est.inicioDesejado == null) est.inicioDesejado = est.regras.inicio;
        const mesa = Math.min(est.mesaDesejada, Math.max(3, n));
        const inicio = Math.min(est.inicioDesejado, mesa);
        const mudou = mesa !== est.regras.mesa || inicio !== est.regras.inicio || n !== figurasNoPainelSeq;
        est.regras.mesa = mesa;
        est.regras.inicio = inicio;
        figurasNoPainelSeq = n;
        if (mudou) renderRegras();
    }

    // "Toque só no alvo" (05/11/2026): as figuras do jogo viram opções de alvo;
    // a escolha acompanha as figuras (apagou a figura escolhida → sem alvo).
    function renderEscolhaAlvo() {
        const caixa = document.getElementById("pd-alvo-escolha");
        if (!caixa || est.modelo !== "alvo") return;
        const itens = est.conteudo.itens;
        if (!itens.some(it => it.id === est.regras.alvo_item_id)) est.regras.alvo_item_id = null;
        caixa.innerHTML = itens.map((it, i) => {
            const ativo = it.id === est.regras.alvo_item_id;
            return `<label class="pd-alvo-op ${ativo ? "ativo" : ""}" title="${escapeHtml(it.pergunta.texto || `Figura ${i + 1}`)}">
                <input type="radio" name="pd-alvo" value="${escapeHtml(it.id)}" ${ativo ? "checked" : ""} />
                ${_imgItemPandoo(it) || `<span>${i + 1}</span>`}</label>`;
        }).join("");
    }

    // Cruzadinha (29/10/2026, pedido do usuário): os limites ficam sempre à vista
    // — "N de 10 palavras" e "N de 12 letras" em cada palavra.
    function atualizarLimites() {
        const itens = est.conteudo.itens;
        const { maxItens } = limitesDoModelo(est.modelo);
        const cruz = est.modelo === "cruzadinha";
        const add = document.getElementById("pd-add");
        add.disabled = itens.length >= maxItens;
        add.textContent = cruz && itens.length >= maxItens ? `Máximo de ${maxItens} palavras` : "+ Adicionar figura";
        const contador = document.getElementById("pd-contador-itens");
        contador.hidden = !cruz;
        const sobra = itens.length - maxItens;
        contador.textContent = sobra > 0 ? `${itens.length} de ${maxItens} palavras — tire ${sobra} para salvar` : `${itens.length} de ${maxItens} palavras`;
        contador.classList.toggle("erro", sobra > 0);
        if (cruz) lista.querySelectorAll(".pd-item").forEach(linha => atualizarLetras(linha));
    }

    function atualizarLetras(linha) {
        const alvo = linha && linha.querySelector(".pd-item-letras");
        const item = linha && itemPorId(linha.dataset.id);
        if (!alvo || !item) return;
        const problema = problemaDaPalavraCruzadinha(item.pergunta.texto);
        const contagem = `${contarLetras(item.pergunta.texto)} de ${LIMITES_CRUZADINHA.maxLetras} letras`;
        alvo.textContent = problema ? `${contagem} · ${problema}` : contagem;
        alvo.classList.toggle("erro", !!problema);
    }

    const palavrasProntas = () => est.conteudo.itens.length <= LIMITES_CRUZADINHA.maxItens
        && est.conteudo.itens.every(it => String(it.pergunta.texto || "").trim() && !problemaDaPalavraCruzadinha(it.pergunta.texto));

    // A grade guardada só é refeita quando deixa de valer (palavra mudou,
    // figura entrou ou saiu) ou no "Sortear outra"; imagem e voz não mexem nela.
    function garantirGrade({ sortear = false } = {}) {
        if (est.modelo !== "cruzadinha") return;
        const itens = est.conteudo.itens;
        if (!palavrasProntas()) est.regras.grade = null;
        else if (sortear || !conferirGrade(est.regras.grade, itens)) {
            const r = montarGradeCruzadinha(itens);
            est.regras.grade = r ? r.grade : null;
        }
        renderGradeMini();
    }

    function renderGradeMini() {
        const caixa = document.getElementById("pd-grade-mini");
        const aviso = document.getElementById("pd-grade-aviso");
        if (!caixa || est.modelo !== "cruzadinha") return;
        const itens = est.conteudo.itens, grade = est.regras.grade;
        document.getElementById("pd-sortear").disabled = !grade;
        aviso.classList.remove("erro");
        if (!grade) {
            caixa.innerHTML = "";
            const prontas = palavrasProntas();
            aviso.textContent = prontas
                ? "Não deu para montar a cruzadinha com essas palavras. Use palavras menores ou tire alguma figura."
                : "A cruzadinha aparece aqui quando todas as figuras tiverem uma palavra válida.";
            aviso.classList.toggle("erro", prontas);
            return;
        }
        const palavras = palavrasDaGrade(grade, itens);
        const numeros = numerarGrade(grade, itens);
        const usos = {}, comecos = {};
        palavras.forEach(p => {
            p.casas.forEach(cs => { usos[cs.chave] = (usos[cs.chave] || 0) + 1; });
            comecos[p.casas[0].chave] = numeros[p.item_id];
        });
        let html = "";
        for (let l = 0; l < grade.linhas; l++) for (let c = 0; c < grade.colunas; c++) {
            const ch = `${l},${c}`;
            html += usos[ch] ? `<span class="pd-mini-casa">${comecos[ch] || ""}</span>` : `<span></span>`;
        }
        caixa.style.setProperty("--pd-mini-col", grade.colunas);
        caixa.innerHTML = html;
        const soltas = palavras.length > 1 ? palavras.filter(p => p.casas.every(cs => usos[cs.chave] === 1)) : [];
        aviso.innerHTML = soltas.map(p => `A palavra ${escapeHtml(p.item.pergunta.texto)} não cruza com nenhuma outra; ela vai aparecer separada.`).join("<br>");
    }
    renderRegras();
    renderItens();

    lista.addEventListener("input", (e) => {
        const item = e.target.closest(".pd-item") && itemPorId(e.target.closest(".pd-item").dataset.id);
        if (!item) return;
        if (e.target.classList.contains("pd-item-palavra")) {
            item.pergunta.texto = e.target.value;
            if (est.modelo === "cruzadinha") {
                atualizarLetras(e.target.closest(".pd-item"));
                clearTimeout(esperaGrade);
                esperaGrade = setTimeout(() => garantirGrade(), 300);
            }
        }
        if (e.target.classList.contains("pd-item-distrator")) {
            const dist = [0, 1, 2].map(n => (item.distratores || [])[n] || "");
            dist[Number(e.target.dataset.n)] = e.target.value;
            item.distratores = dist;
        }
    });

    document.querySelector(".pd-modelos").addEventListener("click", (e) => {
        const botao = e.target.closest("[data-modelo]");
        if (!botao || botao.disabled || botao.dataset.modelo === est.modelo) return;
        lerRegras();
        // Troca de modelo: as figuras ficam; as regras voltam ao padrão do
        // modelo novo, mantendo só som e voz.
        const { som, voz } = est.regras;
        est.modelo = botao.dataset.modelo;
        est.regras = { ...REGRAS_PADRAO_PANDOO[est.modelo], som };
        est.mesaDesejada = est.inicioDesejado = null;
        // O alvo não tem voz; ao voltar dele, a voz fica como estava (ou ligada).
        if ("voz" in REGRAS_PADRAO_PANDOO[est.modelo]) est.regras.voz = voz !== false;
        document.querySelectorAll(".pd-modelo").forEach(b => b.classList.toggle("ativo", b.dataset.modelo === est.modelo));
        renderRegras();
        renderItens();
    });

    document.getElementById("pd-regras").addEventListener("click", async (e) => {
        if (e.target.id === "pd-sortear") garantirGrade({ sortear: true });
        // Voz da frase do comando (07/11/2026): mesmos botões das figuras.
        const botao = e.target.closest("#pd-frase-voz [data-acao]");
        if (!botao) return;
        switch (botao.dataset.acao) {
            case "enviar-audio": alvoArquivo = ID_FRASE; document.getElementById("pd-arq-audio").click(); break;
            case "ouvir": new Audio(`data:${mimeDoAudio(fraseVoz.pergunta.audio)};base64,${fraseVoz.pergunta.audio}`).play().catch(() => Toast.erro("Não foi possível tocar esse áudio.")); break;
            case "apagar-voz": fraseVoz.pergunta.audio = null; renderItens(); break;
            case "gravar": await iniciarGravacao(fraseVoz); break;
            case "parar": pararGravacao(); break;
        }
    });

    document.getElementById("pd-regras").addEventListener("change", (e) => {
        if (e.target.name === "pd-alvo") {
            est.regras.alvo_item_id = e.target.value;
            renderEscolhaAlvo();
            return;
        }
        if (["pd-fase-inicio", "pd-fase-fim", "pd-velocidade"].includes(e.target.name)) {
            lerRegras();
            renderRegras();
            return;
        }
        if (e.target.name === "pd-forma") {
            // Pelo menos uma forma de preencher fica marcada.
            if (!document.querySelector('#pd-regras input[name="pd-forma"]:checked')) {
                e.target.checked = true;
                Toast.info("Deixe pelo menos uma forma de preencher.");
            }
            e.target.closest(".pd-chip").classList.toggle("ativo", e.target.checked);
            return;
        }
        if (!["pd-modo", "pd-opcoes", "pd-pares", "pd-quantidade", "pd-seq-forma", "pd-seq-inicio", "pd-seq-mesa"].includes(e.target.name)) return;
        const nome = e.target.name;
        if (nome === "pd-seq-mesa") est.mesaDesejada = Number(e.target.value);
        if (nome === "pd-seq-inicio") est.inicioDesejado = Number(e.target.value);
        lerRegras();
        renderRegras();
        renderItens();
        // O painel foi redesenhado: devolve o foco para quem usa o teclado.
        const marcado = document.querySelector(`#pd-regras input[name="${nome}"]:checked`);
        if (marcado) marcado.focus();
    });

    lista.addEventListener("click", async (e) => {
        const botao = e.target.closest("[data-acao]");
        if (!botao) return;
        const linha = botao.closest(".pd-item");
        const item = itemPorId(linha.dataset.id);
        const itens = est.conteudo.itens;
        const idx = itens.indexOf(item);
        switch (botao.dataset.acao) {
            case "imagem": alvoArquivo = item.id; document.getElementById("pd-arq-img").click(); break;
            case "enviar-audio": alvoArquivo = item.id; document.getElementById("pd-arq-audio").click(); break;
            case "subir": if (idx > 0) { [itens[idx - 1], itens[idx]] = [itens[idx], itens[idx - 1]]; renderItens(); } break;
            case "descer": if (idx < itens.length - 1) { [itens[idx + 1], itens[idx]] = [itens[idx], itens[idx + 1]]; renderItens(); } break;
            case "remover": if (itens.length > limitesDoModelo(est.modelo).minItens) { itens.splice(idx, 1); renderItens(); } break;
            case "ouvir": new Audio(`data:${mimeDoAudio(item.pergunta.audio)};base64,${item.pergunta.audio}`).play().catch(() => Toast.erro("Não foi possível tocar esse áudio.")); break;
            case "apagar-voz": item.pergunta.audio = null; renderItens(); break;
            case "gravar": await iniciarGravacao(item); break;
            case "parar": pararGravacao(); break;
            case "distratores":
                if (abertosDistratores.has(item.id)) abertosDistratores.delete(item.id); else abertosDistratores.add(item.id);
                renderItens();
                break;
        }
    });

    document.getElementById("pd-add").addEventListener("click", () => {
        if (est.conteudo.itens.length >= limitesDoModelo(est.modelo).maxItens) return;
        est.conteudo.itens.push(novoItemPandoo());
        renderItens();
    });

    document.getElementById("pd-arq-img").addEventListener("change", async (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        const item = itemPorId(alvoArquivo);
        if (!file || !item) return;
        try {
            const r = await prepararImagemParaEnvio(file, "figura");
            if (r.aviso) Toast.info(r.aviso);
            item.pergunta.imagem = r.base64;
            renderItens();
        } catch (err) { Toast.erro(err.message); }
    });

    document.getElementById("pd-arq-audio").addEventListener("change", async (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        const item = itemPorId(alvoArquivo);
        if (!file || !item) return;
        try {
            const r = await prepararArquivoParaEnvio(file, "voz");
            item.pergunta.audio = r.base64;
            renderItens();
        } catch (err) { Toast.erro(err.message); }
    });

    async function iniciarGravacao(item) {
        if (gravacao) return;
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
            Toast.erro("Seu navegador não permite gravar aqui — envie um arquivo de áudio.");
            return;
        }
        // Marca na hora: um segundo clique enquanto o navegador pede permissão
        // não abre outro microfone (revisão, 26/09/2026).
        gravacao = { itemId: item.id, iniciando: true };
        renderItens();
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (err) {
            gravacao = null;
            renderItens();
            Toast.erro(err && err.name === "NotAllowedError"
                ? "Sem permissão para usar o microfone. Libere o microfone no navegador ou envie um arquivo."
                : "Não foi possível usar o microfone — envie um arquivo de áudio.");
            return;
        }
        if (!gravacao || gravacao.cancelado) {   // saiu do editor enquanto pedia permissão
            stream.getTracks().forEach(t => t.stop());
            gravacao = null;
            return;
        }
        const tipo = MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
        const recorder = tipo ? new MediaRecorder(stream, { mimeType: tipo }) : new MediaRecorder(stream);
        const partes = [];
        recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size) partes.push(ev.data); };
        recorder.onstop = async () => {
            stream.getTracks().forEach(t => t.stop());
            clearInterval(gravacao.relogio);
            clearTimeout(gravacao.limite);
            const avisar = gravacao.terminou;
            gravacao = null;
            const blob = new Blob(partes, { type: recorder.mimeType || "audio/webm" });
            if (blob.size > 600 * 1024) {
                Toast.erro("A gravação passou de 600 KB — grave uma frase mais curta.");
            } else if (blob.size) {
                item.pergunta.audio = await lerArquivoBase64(blob);
            }
            renderItens();
            avisar();
        };
        let terminou;
        gravacao = { itemId: item.id, recorder, stream, inicio: Date.now(), fim: new Promise(r => { terminou = r; }) };
        gravacao.terminou = terminou;
        recorder.start();
        renderItens();
        gravacao.relogio = setInterval(() => {
            const s = Math.floor((Date.now() - gravacao.inicio) / 1000);
            const el = document.querySelector("#pd-itens .pd-relogio, #pd-frase-voz .pd-relogio");
            if (el) el.textContent = `0:${String(s).padStart(2, "0")}`;
        }, 250);
        // Máximo de 30 segundos (orientação do campo de voz).
        gravacao.limite = setTimeout(pararGravacao, 30000);
    }

    // Devolve uma Promise que só resolve quando o áudio já está no item —
    // "Salvar"/"Pré-visualizar" durante a gravação esperam por ela.
    function pararGravacao() {
        if (!gravacao || gravacao.iniciando) return Promise.resolve();
        const fim = gravacao.fim;
        if (gravacao.recorder.state !== "inactive") gravacao.recorder.stop();
        return fim;
    }

    // Saiu do editor gravando: fecha o microfone na hora.
    function aoSairDoEditor() {
        window.removeEventListener("hashchange", aoSairDoEditor);
        if (gravacao && gravacao.iniciando) { gravacao.cancelado = true; return; }
        if (gravacao) {
            gravacao.stream.getTracks().forEach(t => t.stop());
            pararGravacao();
        }
    }
    window.addEventListener("hashchange", aoSairDoEditor);

    function lerFormulario() {
        est.titulo = document.getElementById("pd-titulo").value.trim();
        est.descricao = document.getElementById("pd-descricao").value.trim();
        est.categoria_id = document.getElementById("pd-pasta").value ? Number(document.getElementById("pd-pasta").value) : null;
        est.cenario = document.getElementById("pd-cenario").value || null;
        lerRegras();
        clearTimeout(esperaGrade);
        garantirGrade();
        est.conteudo.itens.forEach(it => {
            it.distratores = (it.distratores || []).map(d => String(d).trim()).filter(Boolean).slice(0, 3);
        });
    }

    document.getElementById("pd-previa").addEventListener("click", async () => {
        await pararGravacao();
        lerFormulario();
        const problemas = problemasDoConteudo(est.modelo, est.conteudo, est.regras);
        if (problemas.length) { Toast.erro(problemas[0]); return; }
        abrirPalcoPandoo({
            jogo: { ...est, id: est.id || 0, cenario_efetivo: cenarioEfetivoPandoo(est.cenario, org) },
            modo: "previa",
        });
    });

    document.getElementById("pd-salvar").addEventListener("click", async (e) => {
        const botaoSalvar = e.currentTarget;
        await pararGravacao();
        lerFormulario();
        if (!est.titulo) { Toast.erro("Dê um nome ao jogo."); return; }
        const problemas = problemasDoConteudo(est.modelo, est.conteudo, est.regras);
        if (problemas.length) { Toast.erro(problemas[0]); return; }
        const botao = botaoSalvar;
        botao.disabled = true;
        botao.textContent = "Salvando…";
        const corpo = {
            titulo: est.titulo, descricao: est.descricao, categoria_id: est.categoria_id, modelo: est.modelo,
            conteudo: est.conteudo, regras: est.regras, cenario: est.cenario,
        };
        try {
            if (est.id) await Api.put(`/pandoo/jogos/${est.id}`, corpo);
            else await Api.post("/pandoo/jogos", corpo);
            Toast.sucesso("Jogo salvo! Ele já aparece na Biblioteca.");
            location.hash = rotaLista;
        } catch (err) {
            Toast.erro(err.message);
            botao.disabled = false;
            botao.textContent = "Salvar jogo";
        }
    });
}

// ---------------------------------------------------------------- Configurações: cenário do Pandoo
// Só aparece com o módulo. A imagem da clínica é a mesma do fundo do Mundo da
// Criança e do fundo da clínica (White Label) — uma foto serve para tudo.
function renderCartaoCenarioPandoo(org) {
    if (!_pandooLiberado()) return "";
    const atual = org.pandoo_cenario_padrao || "bambu";
    const amostras = { bambu: "linear-gradient(180deg,#BDF0D2,#4FB07E)", mar: "linear-gradient(180deg,#5FD0F0,#1D5FA8)",
        espaco: "radial-gradient(circle at 30% 20%,#4B3D8F,#1E1745 70%)", clinica: "repeating-linear-gradient(45deg,#F6E7D0 0 14px,#F1DDBF 14px 28px)" };
    const imagem = base64Seguro(org.pandoo_cenario_imagem);
    return `
    <div class="cartao" id="cartao-cenario-pandoo" style="max-width:900px; margin-top:20px;">
      <h3 style="margin-bottom:4px;">🎮 Cenário do Pandoo</h3>
      <p class="texto-xs texto-suave" style="margin-bottom:12px;">O fundo animado dos jogos. Cada jogo pode trocar, mas este é o padrão da clínica.</p>
      <div class="wl-cenas" id="pd-cfg-cenas">
        ${CENARIOS_PANDOO_EDITOR.map(c => `<button type="button" class="wl-cena ${c.codigo === atual ? "ativo" : ""}" data-cenario="${c.codigo}"><span class="wl-amostra" style="background:${amostras[c.codigo]}"></span><span>${c.nome}</span></button>`).join("")}
      </div>
      ${org.white_label_ativo ? `
      <div class="campo" style="margin-top:12px;"><label>Imagem da clínica</label>
        <div class="linha gap-3" style="align-items:center;">
          <div class="wl-miniatura">${imagem ? `<img src="data:${mimeDaImagem(imagem)};base64,${imagem}" alt="" style="width:100%; height:100%; object-fit:cover;" />` : "🖼️"}</div>
          <p class="texto-xs texto-suave">A imagem é enviada no cartão <strong>Identidade Visual Própria</strong> (grupo Mundo da Criança) — é a mesma foto para o jogo, o Mundo e o fundo da clínica.</p>
        </div>
      </div>` : `
      <div class="campo" style="margin-top:12px;"><label>Imagem da clínica</label>
        <div class="linha gap-3" style="align-items:center;">
          <div class="wl-miniatura" id="pd-cfg-preview">${imagem ? `<img src="data:${mimeDaImagem(imagem)};base64,${imagem}" alt="" style="width:100%; height:100%; object-fit:cover;" />` : "🖼️"}</div>
          <button type="button" class="botao botao-secundario botao-sm" id="pd-cfg-enviar">Enviar imagem</button>
          <input type="file" id="pd-cfg-arquivo" accept="image/*" style="display:none;" />
        </div>
        ${renderOrientacaoEnvio("cenario")}
        <p class="texto-xs texto-suave" id="pd-cfg-tom"></p>
        <p class="texto-xs texto-suave">É a mesma imagem usada no fundo do Mundo da Criança e no fundo da clínica.</p>
      </div>`}
      <button type="button" class="botao botao-primario" id="pd-cfg-salvar">Salvar cenário</button>
    </div>`;
}

function anexarEventosCenarioPandoo(org) {
    const cartao = document.getElementById("cartao-cenario-pandoo");
    if (!cartao) return;
    let escolhido = org.pandoo_cenario_padrao || "bambu";
    let novaImagem = null, novoTom = null;
    cartao.querySelectorAll("[data-cenario]").forEach(b => b.addEventListener("click", () => {
        cartao.querySelectorAll("[data-cenario]").forEach(x => x.classList.toggle("ativo", x === b));
        escolhido = b.dataset.cenario;
    }));
    const arquivo = document.getElementById("pd-cfg-arquivo");
    if (arquivo) document.getElementById("pd-cfg-enviar").addEventListener("click", () => arquivo.click());
    if (arquivo) arquivo.addEventListener("change", async (e) => {
        const file = e.target.files[0];
        e.target.value = "";
        if (!file) return;
        try {
            const r = await prepararImagemParaEnvio(file, "cenario");
            if (r.aviso) Toast.info(r.aviso);
            novaImagem = r.base64;
            novoTom = await tomDaImagemBase64(novaImagem);
            document.getElementById("pd-cfg-preview").innerHTML = `<img src="data:${mimeDaImagem(novaImagem)};base64,${novaImagem}" alt="" style="width:100%; height:100%; object-fit:cover;" />`;
            document.getElementById("pd-cfg-tom").textContent = novoTom === "claro"
                ? "Fundo claro detectado — os textos do jogo ficam escuros"
                : "Fundo escuro detectado — os textos do jogo ficam brancos";
        } catch (err) { Toast.erro(err.message); }
    });
    document.getElementById("pd-cfg-salvar").addEventListener("click", async (e) => {
        if (escolhido === "clinica" && !novaImagem && !org.pandoo_cenario_imagem) {
            Toast.erro("Envie a imagem da clínica primeiro.");
            return;
        }
        const corpo = { pandoo_cenario_padrao: escolhido };
        if (novaImagem) { corpo.pandoo_cenario_imagem = novaImagem; corpo.pandoo_cenario_tom = novoTom || "claro"; }
        const botao = e.currentTarget;
        botao.disabled = true;
        try {
            await Api.put("/pessoas/organizacao", corpo);
            const me = await Api.get("/auth/me");
            const u = Sessao.usuario;
            u.organizacao = me.organizacao;
            Sessao.usuario = u;
            aplicarTemaClinica(me.organizacao);
            Toast.sucesso("Cenário salvo!");
            despachar();
        } catch (err) {
            Toast.erro(err.message);
            botao.disabled = false;
        }
    });
}
