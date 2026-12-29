// ============================================================================
// views/jornada.js — Home do Paciente (Documento 13, UX Pattern 06)
// A tela mais importante do ecossistema, vista pelo Profissional/Gestor.
// ============================================================================

async function viewJornadaPaciente(app, params) {
    const pacienteId = params.id;
    const u = Sessao.usuario;
    const base = u.papel === "gestor" ? "gestor" : "profissional";
    const dados = await Api.get(`/jornada/paciente/${pacienteId}`);
    const paciente = dados.paciente;
    // Vem do backend (paciente_editavel): gestor e todo profissional da clínica
    // (sem vínculo, desde 01/10/2026). Quem não pode editar só visualiza.
    const podeEditar = !!paciente.pode_editar;

    const modulosHabilitados = (u.organizacao && u.organizacao.modulos_habilitados) || [];
    if (dados.jornada && modulosHabilitados.includes("analytics_avancado")) {
        try { dados.ict = await Api.get(`/indicadores/paciente/${pacienteId}/ict`); } catch (e) { dados.ict = null; }
    }

    const conteudoPrincipal = dados.jornada
        ? renderJornadaConteudoPrincipal(dados, podeEditar)
        : `${renderCartaoDiario(dados, podeEditar)}
           <div class="cartao estado-vazio">
             <div class="emoji">${escapeHtml(emojiMascote(paciente.avatar_mascote, Sessao.usuario?.organizacao))}</div>
             <h3>Ainda não tem uma jornada terapêutica</h3>
             ${podeEditar ? `
             <p style="margin-bottom:18px;">Inicie a jornada para começar a planejar objetivos e missões.</p>
             <button class="botao botao-primario" id="btn-iniciar-jornada">Iniciar jornada terapêutica</button>` : `
             <p>Você pode visualizar este paciente, mas só quem faz parte da equipe que o atende pode iniciar a jornada.</p>`}
           </div>
           ${renderPlanosAnteriores(dados.planos_encerrados)}`;

    const conteudo = `
    <div class="cartao" id="card-identidade-paciente" style="margin-bottom:20px;">
      ${renderCabecalhoIdentidade(paciente, podeEditar)}
      ${!podeEditar ? `<p class="texto-xs texto-suave" style="margin-top:10px;">👁️ Você está vendo este paciente em modo somente-visualização — só a equipe da clínica pode editar.</p>` : ""}
    </div>
    <div class="grade grade-principal">
      <div class="coluna gap-5">${conteudoPrincipal}</div>
      <div class="coluna gap-5">${renderColunaLateral(dados, base, podeEditar)}</div>
    </div>`;

    app.innerHTML = renderShellSidebar(`#/${base}/pacientes`, "Ficha do Paciente", conteudo,
        `<a href="#/${base}/pacientes" class="botao botao-secundario botao-sm">← Voltar</a>`);
    anexarEventosShell();

    if (podeVerFinanceiroFicha()) renderCartaoFinanceiroFicha(pacienteId, document.getElementById("card-financeiro-ficha"));

    const btnIniciar = document.getElementById("btn-iniciar-jornada");
    if (btnIniciar) btnIniciar.addEventListener("click", () => abrirModalIniciarJornada(pacienteId, dados.especialidades_disponiveis));

    const btnEditarIdentidade = document.getElementById("btn-editar-identidade");
    if (btnEditarIdentidade) btnEditarIdentidade.addEventListener("click", () => abrirModalEditarIdentidade(paciente));

    const btnVincularResp = document.getElementById("btn-vincular-resp");
    // Antes usava 3 prompt() nativos em sequência — sem autocomplete, então um
    // e-mail digitado com erro criava sem querer uma conta nova em vez de
    // vincular ao responsável que já existe (insight do usuário, 02/09/2026:
    // problema real quando a família já tinha um filho cadastrado aqui). Agora
    // reaproveita o mesmo modal com sugestão de responsáveis já cadastrados.
    if (btnVincularResp) btnVincularResp.addEventListener("click", () => abrirModalVincularResponsavel(pacienteId));

    document.querySelectorAll(".btn-editar-resp").forEach(btn => btn.addEventListener("click", () => {
        const resp = (paciente.responsaveis || []).find(r => r.id === parseInt(btn.dataset.id));
        if (resp) abrirModalEditarResponsavel(pacienteId, resp);
    }));
    document.querySelectorAll(".btn-reenviar-convite-resp").forEach(btn => btn.addEventListener("click", async () => {
        try {
            const r = await Api.post(`/pessoas/pacientes/${pacienteId}/responsaveis/${btn.dataset.id}/reenviar-convite`);
            const resp = (paciente.responsaveis || []).find(x => x.id === parseInt(btn.dataset.id));
            mostrarModalConvite(r.link_convite, btn.dataset.nome, r.enviado_whatsapp, r.enviado_email && resp?.email);
        } catch (err) { Toast.erro(err.message); }
    }));
    document.querySelectorAll(".btn-excluir-resp").forEach(btn => btn.addEventListener("click", async () => {
        if (!confirm(`Remover o vínculo de ${btn.dataset.nome} com este paciente? A conta dele(a) continua existindo — isso só desfaz o vínculo com este paciente.`)) return;
        try {
            await Api.del(`/pessoas/pacientes/${pacienteId}/responsaveis/${btn.dataset.id}`);
            Toast.sucesso("Vínculo removido.");
            despachar();
        } catch (err) { Toast.erro(err.message); }
    }));

    const btnRelatorio = document.getElementById("btn-baixar-relatorio");
    if (btnRelatorio) btnRelatorio.addEventListener("click", async () => {
        btnRelatorio.disabled = true;
        const textoOriginal = btnRelatorio.textContent;
        btnRelatorio.textContent = "Gerando PDF...";
        try {
            await Api.baixarArquivo(
                `/jornada/paciente/${btnRelatorio.dataset.pacienteId}/relatorio-pdf`,
                `relatorio-${btnRelatorio.dataset.pacienteNome.toLowerCase().replace(/\s+/g, "-")}.pdf`
            );
        } catch (err) {
            Toast.erro(err.message || "Não foi possível gerar o relatório.");
        } finally {
            btnRelatorio.disabled = false;
            btnRelatorio.textContent = textoOriginal;
        }
    });

    anexarEventosDiario(dados, pacienteId);
    if (dados.jornada) anexarEventosJornada(dados, pacienteId, base, podeEditar);
    carregarFichaClinica(pacienteId, u.papel, podeEditar);
    carregarPandooFicha(pacienteId);
}

// Pandoo (25/09/2026): partidas da criança e desempenho por figura na ficha.
// Sem partidas (ou sem acesso), o cartão continua escondido.
async function carregarPandooFicha(pacienteId) {
    const card = document.getElementById("card-pandoo");
    if (!card) return;
    let dados;
    try {
        dados = await Api.get(`/pandoo/resultados?paciente_id=${Number(pacienteId)}`);
    } catch (err) { return; }
    if (!dados || !(dados.partidas || []).length) return;
    const partidas = dados.partidas.slice(0, 8);
    const porJogo = dados.por_jogo || [];
    card.innerHTML = `
      <h3>🎮 Pandoo — jogos da criança</h3>
      <p class="texto-sm" style="font-weight:700; margin:12px 0 6px;">Últimas partidas</p>
      <div class="coluna gap-1">
        ${partidas.map(p => `
          <div class="pd-ficha-linha">
            <span class="texto-xs texto-suave">${escapeHtml(formatarData(p.data_local))}</span>
            <span class="texto-sm" style="font-weight:600;">${escapeHtml(p.titulo || "Jogo")}</span>
            <span class="texto-sm">${p.medidas ? (p.modelo === "sequencia" ? textoMedidasSequencia(p.medidas) : textoMedidasAlvo(p.medidas)) :`⭐ ${Number(p.acertos) || 0} · 💪 ${Number(p.a_treinar) || 0}`}</span>
            ${p.encerrado_antes ? `<span class="badge badge-neutro">encerrado antes</span>` : ""}
          </div>`).join("")}
      </div>
      ${porJogo.map(j => {
          const itens = [...(j.itens || [])].sort((a, b) => (a.conseguiu / (a.total || 1)) - (b.conseguiu / (b.total || 1)));
          return `
          <p class="texto-sm" style="font-weight:700; margin:16px 0 6px;">Por figura — ${escapeHtml(j.titulo || "Jogo")}</p>
          <div class="coluna gap-1">
            ${itens.map(i => `
              <div class="pd-ficha-figura">
                <span class="texto-sm">${i.texto ? escapeHtml(i.texto) : "(sem palavra)"} — ${Number(i.conseguiu) || 0} de ${Number(i.total) || 0}</span>
                <div class="pd-ficha-barra"><div style="width:${Math.round(100 * (Number(i.conseguiu) || 0) / (Number(i.total) || 1))}%;"></div></div>
              </div>`).join("")}
          </div>`;
      }).join("")}`;
    card.style.display = "";
}

// "Toque só no alvo" (05/11/2026): uma linha por partida com as medidas.
function textoMedidasAlvo(m) {
    const reacao = m.tempo_medio_ms == null ? "—" : `${(Number(m.tempo_medio_ms) / 1000).toFixed(1).replace(".", ",")} s`;
    return `🎯 Fase ${Number(m.fase_alcancada) || 1} · alvos ${Number(m.alvos_tocados) || 0}/${Number(m.alvos_total) || 0}`
        + ` · perdidos ${Number(m.alvos_perdidos) || 0} · toques errados ${Number(m.toques_errados) || 0} · reação ${reacao}`;
}

function renderCabecalhoIdentidade(paciente, podeEditar) {
    const idade = calcularIdade(paciente.data_nascimento);
    const rotulosGenero = { menino: "Menino", menina: "Menina", outro: "Outro" };
    return `
    <div class="linha gap-4" style="align-items:center; flex-wrap:wrap;">
      <div style="width:64px; height:64px; border-radius:50%; overflow:hidden; display:flex; align-items:center; justify-content:center; background:var(--cor-marca-clara); font-size:38px; flex-shrink:0;">
        ${renderFotoPaciente(paciente, 64)}
      </div>
      <div style="flex:1; min-width:200px;">
        <h2 style="margin-bottom:4px;">${escapeHtml(paciente.nome)}</h2>
        <p class="texto-sm texto-suave">
          ${idade ? escapeHtml(idade) : "Data de nascimento não informada"}
          ${paciente.genero && rotulosGenero[paciente.genero] ? " · " + rotulosGenero[paciente.genero] : ""}
        </p>
      </div>
      ${podeEditar ? `<button type="button" class="botao-icone" id="btn-editar-identidade" title="Editar dados do paciente" style="flex-shrink:0;">✏️</button>` : ""}
    </div>`;
}

function abrirModalEditarIdentidade(paciente) {
    const modal = el(`
    <div class="modal-fundo">
      <div class="modal-caixa">
        <h3 style="margin-bottom:18px;">Editar dados do paciente</h3>
        <form id="form-editar-identidade">
          <div class="campo"><label>Nome completo ${ASTERISCO_OBRIGATORIO}</label><input type="text" id="ei-nome" value="${escapeHtml(paciente.nome)}" required /></div>
          <div class="campo"><label>Data de nascimento</label><input type="date" id="ei-nascimento" value="${paciente.data_nascimento || ""}" /></div>
          <div class="campo">
            <label>Gênero</label>
            <select id="ei-genero">
              <option value="">Não informado</option>
              <option value="menino" ${paciente.genero === "menino" ? "selected" : ""}>Menino</option>
              <option value="menina" ${paciente.genero === "menina" ? "selected" : ""}>Menina</option>
              <option value="outro" ${paciente.genero === "outro" ? "selected" : ""}>Outro</option>
            </select>
          </div>
          <div class="linha gap-3" style="margin-top:16px;">
            <button type="submit" class="botao botao-primario">Salvar</button>
            <button type="button" class="botao botao-secundario" id="btn-cancelar-modal">Cancelar</button>
          </div>
        </form>
      </div>
    </div>`);
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
    document.getElementById("btn-cancelar-modal").addEventListener("click", () => modal.remove());
    document.getElementById("form-editar-identidade").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
            await Api.put(`/pessoas/pacientes/${paciente.id}`, {
                nome: document.getElementById("ei-nome").value.trim(),
                data_nascimento: document.getElementById("ei-nascimento").value,
                genero: document.getElementById("ei-genero").value,
            });
            Toast.sucesso("Dados atualizados!");
            modal.remove();
            despachar();
        } catch (err) { Toast.erro(err.message); }
    });
}

// Achado de UAT (26/08/2026): não dava pra corrigir nome/e-mail/telefone/
// parentesco de um responsável já vinculado, só cadastrar um novo do zero.
function abrirModalEditarResponsavel(pacienteId, responsavel) {
    const modal = el(`
    <div class="modal-fundo">
      <div class="modal-caixa">
        <h3 style="margin-bottom:18px;">Editar responsável</h3>
        <form id="form-editar-responsavel">
          <div class="campo"><label>Nome ${ASTERISCO_OBRIGATORIO}</label><input type="text" id="er-nome" value="${escapeHtml(responsavel.nome)}" required /></div>
          <div class="campo"><label>E-mail ${ASTERISCO_OBRIGATORIO}</label><input type="email" id="er-email" value="${escapeHtml(responsavel.email || "")}" required /></div>
          <div class="campo"><label>Telefone</label><input type="tel" id="er-telefone" value="${escapeHtml(responsavel.telefone || "")}" /></div>
          <div class="campo"><label>Parentesco</label><input type="text" id="er-parentesco" value="${escapeHtml(responsavel.parentesco || "Responsável")}" placeholder="Ex: Mãe, Pai, Avó..." /></div>
          <div class="linha gap-3" style="margin-top:16px;">
            <button type="submit" class="botao botao-primario">Salvar</button>
            <button type="button" class="botao botao-secundario" id="btn-cancelar-modal">Cancelar</button>
          </div>
        </form>
      </div>
    </div>`);
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
    document.getElementById("btn-cancelar-modal").addEventListener("click", () => modal.remove());
    ativarMascaraCampo(document.getElementById("er-telefone"), "telefone");
    document.getElementById("form-editar-responsavel").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
            await Api.put(`/pessoas/pacientes/${pacienteId}/responsaveis/${responsavel.id}`, {
                nome: document.getElementById("er-nome").value.trim(),
                email: document.getElementById("er-email").value.trim(),
                telefone: document.getElementById("er-telefone").value.trim(),
                parentesco: document.getElementById("er-parentesco").value.trim(),
            });
            Toast.sucesso("Responsável atualizado!");
            modal.remove();
            despachar();
        } catch (err) { Toast.erro(err.message); }
    });
}

// Cartão do Diário Terapêutico — com ou sem jornada (o Diário é do paciente
// desde 08/10/2026). Marcos só existem quando há jornada.
function renderCartaoDiario(dados, podeEditar) {
    const diarios = dados.diarios_recentes || [];
    const marcos = dados.marcos || [];
    return `
        <div class="cartao">
          <div class="linha-entre" style="margin-bottom:4px; flex-wrap:wrap; gap:8px;">
            <h3>📔 Diário Terapêutico</h3>
            <div class="linha gap-2" style="flex-wrap:wrap;">
              ${diarios.length ? `<button class="botao botao-sm botao-secundario" id="btn-ver-historico-diario">Ver histórico completo</button>` : ""}
              ${podeEditar && ["profissional", "gestor"].includes(Sessao.usuario && Sessao.usuario.papel) ? `<button class="botao botao-sm botao-primario" id="btn-novo-diario">+ Novo Diário</button>` : ""}
            </div>
          </div>
          <p class="texto-xs texto-suave" style="margin-bottom:16px;">Evolução clínica em linguagem acessível, compartilhada com a família.</p>

          ${diarios.length || marcos.length ? `
          <div class="timeline">
            ${diarios.map(d => renderDiarioTimelineItem(d)).join("")}
            ${marcos.map(m => `
              <div class="timeline-item marco">
                <div class="timeline-data">${formatarData(m.criado_em)} · 🏆 Marco</div>
                <div class="timeline-texto"><strong>${escapeHtml(m.titulo)}</strong>${m.descricao ? " — " + escapeHtml(m.descricao) : ""}</div>
              </div>`).join("")}
          </div>` : `<p class="texto-sm texto-suave">Nenhum registro no diário ainda.</p>`}
        </div>`;
}

// Planos anteriores (09/10/2026): os encerrados ao criar um plano novo da mesma
// especialidade. Só leitura, recolhidos; a família não recebe esta lista.
function renderPlanosAnteriores(planos) {
    if (!planos || !planos.length) return "";
    const rotuloMissao = { concluida: "Concluída", rascunho: "Rascunho", iniciada: "Em andamento" };
    return `
        <details class="cartao planos-anteriores">
          <summary>
            <span><strong>🗂️ Planos anteriores</strong> <span class="texto-sm texto-suave">(${planos.length})</span></span>
            <span class="planos-anteriores-acao" aria-hidden="true"></span>
          </summary>
          <div class="coluna gap-3" style="margin-top:12px;">
            ${planos.map(p => `
            <div class="cartao-flat plano-anterior">
              <div class="linha-entre" style="flex-wrap:wrap; gap:8px;">
                <strong>📋 ${escapeHtml(p.titulo)}</strong>
                <div class="linha gap-2" style="flex-wrap:wrap;">
                  ${p.especialidade ? `<span class="badge badge-neutro">${escapeHtml(etiquetaEspecialidade(p.especialidade))}</span>` : ""}
                  <span class="badge badge-neutro">${p.progresso_pct}% concluído</span>
                </div>
              </div>
              <p class="texto-xs texto-suave" style="margin-top:4px;">${formatarData(p.data_inicio)}${p.data_fim ? ` a ${formatarData(p.data_fim)}` : ""} · ${p.missoes_concluidas}/${p.missoes_total} missões concluídas</p>
              ${(p.objetivos || []).length ? `
              <ul class="texto-sm" style="margin:8px 0 0; padding-left:18px;">
                ${p.objetivos.map(o => `<li>${escapeHtml(o.descricao)}</li>`).join("")}
              </ul>` : ""}
              ${(p.missoes || []).length ? `
              <ul class="texto-xs plano-anterior-missoes">
                ${p.missoes.map(m => `<li>${m.status === "concluida" ? "✓" : "·"} ${escapeHtml(m.titulo)} <span class="texto-suave">— ${escapeHtml(rotuloMissao[m.status] || "Não concluída")}</span></li>`).join("")}
              </ul>` : ""}
            </div>`).join("")}
          </div>
        </details>`;
}

function renderCartaoPlano(p, podeEditar) {
    return `
        <div class="cartao">
          <div class="linha-entre" style="margin-bottom:12px; flex-wrap:wrap; gap:8px;">
            <h3>📋 ${escapeHtml(p.titulo)}</h3>
            <div class="linha gap-2" style="flex-wrap:wrap;">
              ${p.especialidade ? `<span class="badge badge-neutro">${escapeHtml(etiquetaEspecialidade(p.especialidade))}</span>` : ""}
              <span class="badge badge-sucesso">${p.progresso_pct}% concluído</span>
            </div>
          </div>
          <div class="progresso-barra" style="margin-bottom:18px;"><div class="progresso-preenchimento" style="width:${p.progresso_pct}%"></div></div>

          <div class="linha-entre" style="margin-bottom:12px;">
            <p class="texto-sm" style="font-weight:700;">Missões do plano (${p.missoes_concluidas}/${p.missoes_total})</p>
            ${podeEditar ? `<button class="botao botao-sm botao-texto btn-nova-missao-plano" data-plano="${p.id}">+ Nova missão</button>` : ""}
          </div>
          ${p.missoes.length ? renderListaMissoesFicha(p.missoes, podeEditar, p.id) : `<p class="texto-sm texto-suave">Nenhuma missão criada ainda.</p>`}
        </div>`;
}

function renderJornadaConteudoPrincipal(dados, podeEditar) {
    const { jornada, planos_ativos = [], feedbacks } = dados;

    return `
        <div class="cartao">
          <div class="linha-entre" style="margin-bottom:6px;">
            <span class="badge badge-marca">🎯 Objetivo Principal</span>
            ${podeEditar ? `<button type="button" class="botao-icone" id="btn-editar-objetivo" title="Editar objetivo principal" aria-label="Editar objetivo principal" style="width:32px;height:32px;font-size:13px;">✏️</button>` : ""}
          </div>
          <p style="font-size:15.5px; line-height:1.5;">${escapeHtml(jornada.objetivo_principal)}</p>
        </div>

        <!-- Diário antes do plano (pedido do usuário, 26/09/2026) -->
        ${renderCartaoDiario(dados, podeEditar)}

        <!-- Um cartão por plano ativo, um por especialidade (spec 08/10/2026) -->
        ${planos_ativos.map(p => renderCartaoPlano(p, podeEditar)).join("")}
        ${planos_ativos.length ? (podeEditar ? `<button class="botao botao-primario botao-sm" id="btn-novo-plano" style="align-self:flex-start;">+ Novo plano</button>` : "") : (podeEditar ? `
        <div class="cartao estado-vazio">
          <p>Nenhum plano terapêutico ativo.</p>
          <button class="botao botao-primario botao-sm" id="btn-novo-plano" style="margin-top:10px;">+ Criar plano terapêutico</button>
        </div>` : `
        <div class="cartao estado-vazio">
          <p>Nenhum plano terapêutico ativo ainda.</p>
        </div>`)}
        ${renderPlanosAnteriores(dados.planos_encerrados)}

        ${["gestor", "profissional"].includes(Sessao.usuario && Sessao.usuario.papel) ? `<div class="cartao" id="card-pandoo" style="display:none;"></div>` : ""}

        ${feedbacks.length ? `
        <div class="cartao">
          <h3 style="margin-bottom:14px;">💬 Feedback da família</h3>
          <div class="coluna gap-3">
            ${feedbacks.map(f => `
              <div class="cartao-flat">
                <p class="texto-sm">${f.humor || "🙂"} "${escapeHtml(f.texto)}"</p>
                <p class="texto-xs texto-suave" style="margin-top:4px;">${escapeHtml(f.autor_nome)} sobre "${escapeHtml(f.missao_titulo)}" · ${tempoRelativo(f.criado_em)}</p>
              </div>`).join("")}
          </div>
        </div>` : ""}`;
}

function renderColunaLateral(dados, base, podeEditar) {
    const { jornada, gamificacao, paciente, ict } = dados;
    return `
        ${jornada ? `
        <div class="cartao" style="text-align:center;">
          ${svgMascote({ emoji: paciente.avatar_mascote, estagio: gamificacao?.mascote_estagio || 1, tamanho: 100, flutuar: true, imagemUrl: urlMascoteClinica(Sessao.usuario?.organizacao) })}
          <h3 style="margin-top:12px;">${nivelParaTexto(gamificacao?.nivel || 1)}</h3>
          <p class="texto-sm texto-suave">Nível ${gamificacao?.nivel || 1}</p>
          <div class="linha" style="justify-content:center; gap:20px; margin-top:16px;">
            <div><div style="font-weight:700; font-size:18px;">${gamificacao?.xp_total || 0}</div><div class="texto-xs texto-suave">${escapeHtml(nomeMoeda())}</div></div>
            <div><div style="font-weight:700; font-size:18px;">🔥 ${gamificacao?.sequencia_dias || 0}</div><div class="texto-xs texto-suave">dias seguidos</div></div>
          </div>
        </div>

        ${ict && ict.ict_pct !== null ? `
        <div class="cartao" style="text-align:center;">
          <h4 style="margin-bottom:14px;">🔗 Continuidade Terapêutica</h4>
          ${circuloProgresso({ pct: ict.ict_pct, tamanho: 100, espessura: 10, cor: "var(--cor-marca)" })}
          <div class="coluna gap-1" style="text-align:left; margin-top:14px;">
            <p class="texto-xs texto-suave">${ict.componentes.adesao_missoes_pct}% de adesão às missões (7 dias)</p>
            <p class="texto-xs texto-suave">${ict.componentes.familia_engajada ? "✅" : "⬜"} Família engajada esta semana</p>
            <p class="texto-xs texto-suave">${ict.componentes.profissional_acompanhou ? "✅" : "⬜"} Profissional registrou diário</p>
          </div>
        </div>` : ""}` : ""}

        <div class="cartao">
          <h4 style="margin-bottom:10px;">👨‍👩‍👧 Responsáveis</h4>
          <div class="lista-pessoas" id="lista-responsaveis-paciente">
            ${(paciente.responsaveis || []).map(r => `
              <div class="pessoa-linha">
                <div class="pessoa-avatar">👤</div>
                <div class="pessoa-info"><div class="pessoa-nome">${escapeHtml(r.nome)}</div><div class="pessoa-sub">${escapeHtml(r.parentesco || "Responsável")}${r.telefone ? " · " + escapeHtml(r.telefone) : ""}${r.email ? " · " + escapeHtml(r.email) : ""}</div></div>
                ${podeEditar ? `
                <div class="linha gap-1" style="flex-shrink:0;">
                  <button type="button" class="botao-icone btn-editar-resp" data-id="${r.id}" title="Editar" style="width:28px; height:28px; font-size:12px;">✏️</button>
                  <button type="button" class="botao-icone btn-reenviar-convite-resp" data-id="${r.id}" data-nome="${escapeHtml(r.nome)}" title="Reenviar link de acesso" style="width:28px; height:28px; font-size:12px;">🔗</button>
                  <button type="button" class="botao-icone btn-excluir-resp" data-id="${r.id}" data-nome="${escapeHtml(r.nome)}" title="Remover vínculo" style="width:28px; height:28px; font-size:12px;">🗑️</button>
                </div>` : ""}
              </div>`).join("") || `<p class="texto-sm texto-suave">Nenhum responsável vinculado.</p>`}
          </div>
          ${podeEditar ? `<button class="botao botao-sm botao-texto" id="btn-vincular-resp" style="margin-top:6px;">+ Vincular responsável</button>` : ""}
        </div>

        ${podeVerFinanceiroFicha() ? `<div id="card-financeiro-ficha" hidden></div>` : ""}

        <!-- Cartão "Equipe" removido (pedido do usuário, 01/10/2026): todo
             profissional da clínica edita qualquer paciente, sem vínculo. -->
        <div class="cartao" id="card-ficha-clinica">
          <h4 style="margin-bottom:6px;">📋 Ficha Clínica</h4>
          <p class="texto-xs texto-suave">Carregando...</p>
        </div>

        <button type="button" class="botao botao-secundario" id="btn-baixar-relatorio" data-paciente-id="${paciente.id}" data-paciente-nome="${escapeHtml(paciente.nome)}" style="width:100%;">📄 Baixar relatório em PDF</button>
        <a href="#/${base === "gestor" ? "gestor" : "profissional"}/mensagens?paciente=${paciente.id}" class="botao botao-secundario" style="width:100%;">💬 Ver conversa</a>`;
}

async function carregarFichaClinica(pacienteId, papel, podeEditar) {
    const card = document.getElementById("card-ficha-clinica");
    if (!card) return; // paciente ainda sem jornada — o card nem existe nessa tela
    try {
        const ficha = await Api.get(`/pessoas/pacientes/${pacienteId}/ficha-clinica`);
        if (!ficha.preenchida) {
            card.innerHTML = `
              <h4 style="margin-bottom:6px;">📋 Ficha Clínica</h4>
              <p class="texto-xs texto-suave" style="margin-bottom:10px;">Ainda não preenchida — é totalmente opcional, não bloqueia nada na jornada.</p>
              ${podeEditar ? `<button type="button" class="botao botao-secundario botao-sm" id="btn-preencher-ficha">+ Preencher (opcional)</button>` : ""}
            `;
        } else {
            card.innerHTML = `
              <div class="linha-entre" style="margin-bottom:8px;">
                <h4 style="margin-bottom:0;">📋 Ficha Clínica</h4>
                ${podeEditar ? `<button type="button" class="botao-icone" id="btn-editar-ficha" title="Editar" style="width:30px; height:30px; font-size:13px;">✏️</button>` : ""}
              </div>
              <div class="coluna gap-2">
                ${ficha.diagnostico ? `<div><p class="texto-xs texto-suave" style="font-weight:700;">DIAGNÓSTICO</p><p class="texto-sm">${escapeHtml(ficha.diagnostico)}</p></div>` : ""}
                ${ficha.alergias ? `<div><p class="texto-xs texto-suave" style="font-weight:700;">⚠️ ALERGIAS</p><p class="texto-sm">${escapeHtml(ficha.alergias)}</p></div>` : ""}
                ${ficha.medicamentos_em_uso ? `<div><p class="texto-xs texto-suave" style="font-weight:700;">MEDICAÇÕES EM USO</p><p class="texto-sm">${escapeHtml(ficha.medicamentos_em_uso)}</p></div>` : ""}
                ${ficha.profissionais_externos ? `<div><p class="texto-xs texto-suave" style="font-weight:700;">PROFISSIONAIS EXTERNOS</p><p class="texto-sm">${escapeHtml(ficha.profissionais_externos)}</p></div>` : ""}
                ${ficha.observacoes ? `<div><p class="texto-xs texto-suave" style="font-weight:700;">OBSERVAÇÕES</p><p class="texto-sm">${escapeHtml(ficha.observacoes)}</p></div>` : ""}
                ${ficha.observacoes_equipe ? `<div><p class="texto-xs texto-suave" style="font-weight:700;">🔒 OBSERVAÇÕES DA EQUIPE · só a equipe vê</p><p class="texto-sm">${escapeHtml(ficha.observacoes_equipe)}</p></div>` : ""}
              </div>
              <p class="texto-xs texto-suave" style="margin-top:10px;">Atualizada por ${escapeHtml(ficha.atualizado_por_nome || "—")} · ${formatarData(ficha.atualizado_em)}</p>
            `;
        }
        const btnAbrir = document.getElementById("btn-preencher-ficha") || document.getElementById("btn-editar-ficha");
        if (btnAbrir) btnAbrir.addEventListener("click", () => abrirModalFichaClinica(pacienteId, ficha.preenchida ? ficha : {}));
    } catch (err) {
        card.innerHTML = `<h4 style="margin-bottom:6px;">📋 Ficha Clínica</h4><p class="texto-xs texto-suave">Não foi possível carregar agora.</p>`;
    }
}

function abrirModalFichaClinica(pacienteId, fichaAtual) {
    const modal = el(`
    <div class="modal-fundo">
      <div class="modal-caixa">
        <h3 style="margin-bottom:4px;">📋 Ficha Clínica</h3>
        <p class="texto-sm texto-suave" style="margin-bottom:16px;">Totalmente opcional — preencha só o que fizer sentido, o resto pode ficar em branco.</p>
        <form id="form-ficha-clinica">
          <div class="campo"><label>Diagnóstico</label><textarea id="fc-diagnostico" rows="2" placeholder="Ex: TEA nível 1, TDAH...">${escapeHtml(fichaAtual.diagnostico || "")}</textarea></div>
          <div class="campo"><label>⚠️ Alergias</label><textarea id="fc-alergias" rows="2" placeholder="Ex: Alergia a dipirona, amendoim...">${escapeHtml(fichaAtual.alergias || "")}</textarea></div>
          <div class="campo"><label>Medicações em uso</label><textarea id="fc-medicamentos" rows="2" placeholder="Ex: Ritalina 10mg, 1x ao dia">${escapeHtml(fichaAtual.medicamentos_em_uso || "")}</textarea></div>
          <div class="campo"><label>Profissionais externos</label><textarea id="fc-externos" rows="2" placeholder="Ex: Dra. Ana Paula (neuropediatra)">${escapeHtml(fichaAtual.profissionais_externos || "")}</textarea></div>
          <div class="campo"><label>Observações gerais</label><textarea id="fc-observacoes" rows="2">${escapeHtml(fichaAtual.observacoes || "")}</textarea></div>
          <p class="texto-xs texto-suave" style="margin:-4px 0 10px;">👪 Os campos acima aparecem para a família.</p>
          <div class="campo"><label>🔒 Observações da equipe <span class="texto-xs texto-suave">(a família não vê)</span></label><textarea id="fc-observacoes-equipe" rows="3">${escapeHtml(fichaAtual.observacoes_equipe || "")}</textarea></div>
          <div class="linha gap-3" style="margin-top:16px;">
            <button type="submit" class="botao botao-primario">Salvar ficha</button>
            <button type="button" class="botao botao-texto" id="btn-cancelar-modal">Cancelar</button>
          </div>
        </form>
      </div>
    </div>`);
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
    document.getElementById("btn-cancelar-modal").addEventListener("click", () => modal.remove());
    if (window.Ditado) Ditado.ligar(modal, ["#fc-diagnostico", "#fc-alergias", "#fc-medicamentos", "#fc-externos", "#fc-observacoes", "#fc-observacoes-equipe"]);
    document.getElementById("form-ficha-clinica").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
            await Api.put(`/pessoas/pacientes/${pacienteId}/ficha-clinica`, {
                diagnostico: document.getElementById("fc-diagnostico").value.trim(),
                alergias: document.getElementById("fc-alergias").value.trim(),
                medicamentos_em_uso: document.getElementById("fc-medicamentos").value.trim(),
                profissionais_externos: document.getElementById("fc-externos").value.trim(),
                observacoes: document.getElementById("fc-observacoes").value.trim(),
                observacoes_equipe: document.getElementById("fc-observacoes-equipe").value.trim(),
            });
            Toast.sucesso("Ficha clínica salva!");
            modal.remove();
            carregarFichaClinica(pacienteId, Sessao.usuario.papel);
        } catch (err) { Toast.erro(err.message); }
    });
}



// Pedido do usuário (26/09/2026): o cartão do plano mostra só as 3 missões
// mais recentes (a lista vem por data de criação); as anteriores ficam atrás
// de um botão, para o cartão não ficar comprido.
const MISSOES_VISIVEIS_FICHA = 3;
function renderListaMissoesFicha(missoes, podeEditar, chave = "") {
    const anteriores = missoes.slice(0, Math.max(0, missoes.length - MISSOES_VISIVEIS_FICHA));
    const recentes = missoes.slice(anteriores.length);
    return `
      ${anteriores.length ? `
      <button type="button" class="botao botao-texto botao-sm btn-missoes-anteriores" data-alvo="missoes-anteriores-${chave}" style="margin-bottom:8px;">
        ▸ Mostrar ${anteriores.length} ${anteriores.length === 1 ? "missão anterior" : "missões anteriores"}
      </button>
      <div id="missoes-anteriores-${chave}" style="display:none;">${anteriores.map(m => renderMissaoCard(m, podeEditar)).join("")}</div>` : ""}
      ${recentes.map(m => renderMissaoCard(m, podeEditar)).join("")}`;
}

function renderMissaoCard(m, podeGerenciar) {
    const atrasada = ["pendente", "iniciada"].includes(m.status) && m.prazo && m.prazo < new Date().toISOString().slice(0, 10);
    const podeEditarExcluir = podeGerenciar && m.status !== "concluida";
    const rotuloStatus = { rascunho: "Rascunho", iniciada: "Em andamento" }[m.status];
    return `
    <div class="missao-card ${m.status === "concluida" ? "concluida" : ""} ${atrasada ? "atrasada" : ""} ${m.status === "rascunho" ? "rascunho" : ""}">
      <div class="missao-checkbox">${m.status === "concluida" ? "✓" : (m.status === "iniciada" ? "▶" : "")}</div>
      <div style="flex:1;">
        <div class="linha gap-2" style="flex-wrap:wrap;">
          <div class="missao-titulo">${escapeHtml(m.titulo)}</div>
          ${rotuloStatus ? `<span class="badge ${m.status === "rascunho" ? "badge-neutro" : "badge-marca"}">${rotuloStatus}</span>` : ""}
          ${m.tipo === "semanal" ? `<span class="badge badge-neutro" title="Precisa de 1 check por dia, ${m.frequencia_dias || 7} dias">📅 Frequência${m.status !== "concluida" ? ` · ${m.dias_concluidos_total || 0}/${m.frequencia_dias || 7} dias` : ""}</span>` : ""}
        </div>
        <div class="missao-meta">
          Prazo: ${formatarData(m.prazo)} · +${m.recompensa_xp} ${escapeHtml(nomeMoeda())}
          ${atrasada ? ` · <span style="color:var(--cor-alerta); font-weight:700;">Atrasada</span>` : ""}
          ${m.total_atividades ? ` · ${m.atividades_concluidas}/${m.total_atividades} atividades` : ""}
        </div>
      </div>
      <div class="linha gap-1" style="flex-shrink:0;">
        ${m.status === "rascunho" && podeGerenciar ? `<button type="button" class="botao botao-sm botao-primario btn-publicar-missao" data-id="${m.id}">Publicar</button>` : ""}
        ${podeEditarExcluir ? `
          <button type="button" class="botao-icone btn-editar-missao" data-id="${m.id}" title="Editar missão" style="width:34px; height:34px; font-size:14px;">✏️</button>
          <button type="button" class="botao-icone btn-excluir-missao" data-id="${m.id}" data-titulo="${escapeHtml(m.titulo)}" title="Excluir missão" style="width:34px; height:34px; font-size:14px;">🗑️</button>
        ` : ""}
      </div>
    </div>`;
}

function renderDiarioTimelineItem(d) {
    return `
    <div class="timeline-item">
      <div class="timeline-data">${formatarData(d.data_atendimento)} · ${escapeHtml(d.profissional_nome)} ${d.origem === "importacao" ? seloDiarioImportado() : ""}</div>
      <div class="timeline-texto">${escapeHtml(d.evolucao_clinica)}</div>
      ${d.objetivo_semana ? `<p class="texto-xs texto-suave" style="margin-top:4px;">🎯 Objetivo da semana: ${escapeHtml(d.objetivo_semana)}</p>` : ""}
      <button class="botao-texto botao-sm btn-ver-diario" data-id="${d.id}" style="padding:4px 0; margin-top:2px;">Ver registro completo →</button>
    </div>`;
}



// Diário (com ou sem jornada — 08/10/2026).
function anexarEventosDiario(dados, pacienteId) {
    const btnNovoDiario = document.getElementById("btn-novo-diario");
    if (btnNovoDiario) btnNovoDiario.addEventListener("click", () => abrirModalNovoDiario(dados.paciente));

    const btnHistoricoDiario = document.getElementById("btn-ver-historico-diario");
    if (btnHistoricoDiario) btnHistoricoDiario.addEventListener("click", () => abrirModalHistoricoDiario(pacienteId));

    document.querySelectorAll(".btn-ver-diario").forEach(btn => btn.addEventListener("click", () => abrirModalDetalheDiario(btn.dataset.id)));
}

function anexarEventosJornada(dados, pacienteId, base) {
    document.querySelectorAll(".btn-missoes-anteriores").forEach(btnAnteriores => btnAnteriores.addEventListener("click", () => {
        const lista = document.getElementById(btnAnteriores.dataset.alvo);
        const abrir = lista.style.display === "none";
        lista.style.display = abrir ? "" : "none";
        const n = lista.children.length;
        btnAnteriores.textContent = abrir
            ? `▾ Esconder ${n === 1 ? "missão anterior" : "missões anteriores"}`
            : `▸ Mostrar ${n} ${n === 1 ? "missão anterior" : "missões anteriores"}`;
    }));

    const btnEditarObjetivo = document.getElementById("btn-editar-objetivo");
    if (btnEditarObjetivo) btnEditarObjetivo.addEventListener("click", () => abrirModalEditarObjetivo(dados.jornada));

    const btnNovoPlano = document.getElementById("btn-novo-plano");
    if (btnNovoPlano) btnNovoPlano.addEventListener("click", () => abrirModalNovoPlano(dados));

    document.querySelectorAll(".btn-nova-missao-plano").forEach(btn => btn.addEventListener("click",
        () => abrirModalNovaMissao(parseInt(btn.dataset.plano, 10), dados.jornada.objetivo_principal)));

    document.querySelectorAll(".btn-publicar-missao").forEach(btn => btn.addEventListener("click", async () => {
        try {
            await Api.put(`/jornada/missao/${btn.dataset.id}/publicar`);
            Toast.sucesso("Missão publicada! A família já pode vê-la. 🎉");
            despachar();
        } catch (err) { Toast.erro(err.message); }
    }));

    document.querySelectorAll(".btn-editar-missao").forEach(btn => btn.addEventListener("click", async () => {
        try {
            const missao = await Api.get(`/jornada/missao/${btn.dataset.id}`);
            abrirModalNovaMissao(missao.plano_id, dados.jornada.objetivo_principal, missao);
        } catch (err) { Toast.erro(err.message); }
    }));

    document.querySelectorAll(".btn-excluir-missao").forEach(btn => btn.addEventListener("click", async () => {
        if (!confirm(`Excluir a missão "${btn.dataset.titulo}"? Essa ação não pode ser desfeita.`)) return;
        try {
            await Api.del(`/jornada/missao/${btn.dataset.id}`);
            Toast.sucesso("Missão excluída.");
            despachar();
        } catch (err) { Toast.erro(err.message); }
    }));
}

// Iniciar jornada (spec 08/10/2026): objetivo principal + primeiro plano num
// pop-up só — substitui o prompt() do navegador seguido do "Novo plano".
function abrirModalIniciarJornada(pacienteId, especialidades) {
    const modal = el(`
    <div class="modal-fundo">
      <div class="modal-caixa">
        <h3 style="margin-bottom:18px;">Iniciar jornada terapêutica</h3>
        <form id="form-iniciar-jornada">
          <div class="campo"><label for="ij-objetivo-principal">Objetivo principal ${ASTERISCO_OBRIGATORIO}</label>
            <textarea id="ij-objetivo-principal" rows="2" maxlength="300" required placeholder="Ex: Desenvolver a fala para se comunicar com autonomia"></textarea>
            <p class="texto-xs texto-suave" style="margin-top:4px;">O grande objetivo da jornada. Pode ser editado depois.</p></div>
          <div class="campo"><label for="ij-especialidade">Especialidade do primeiro plano ${ASTERISCO_OBRIGATORIO}</label>${renderSelectEspecialidade("ij-especialidade", especialidades)}</div>
          <div class="campo"><label for="ij-titulo">Título do plano ${ASTERISCO_OBRIGATORIO}</label><input type="text" id="ij-titulo" maxlength="120" required placeholder="Ex: Plano Outubro/2026" /></div>
          <div class="campo"><label for="ij-objetivos">Objetivos (um por linha) ${ASTERISCO_OBRIGATORIO}</label><textarea id="ij-objetivos" rows="4" required placeholder="Ex: Ampliar vocabulário funcional"></textarea></div>
          <div class="linha gap-3" style="margin-top:20px;">
            <button type="submit" class="botao botao-primario">Iniciar jornada</button>
            <button type="button" class="botao botao-secundario" id="btn-cancelar-modal">Cancelar</button>
          </div>
        </form>
      </div>
    </div>`);
    document.body.appendChild(modal);
    document.getElementById("btn-cancelar-modal").addEventListener("click", () => modal.remove());
    document.getElementById("form-iniciar-jornada").addEventListener("submit", async (e) => {
        e.preventDefault();
        const objetivos = document.getElementById("ij-objetivos").value.split("\n").map(s => s.trim()).filter(Boolean);
        try {
            await Api.post(`/jornada/paciente/${pacienteId}/iniciar`, {
                objetivo_principal: document.getElementById("ij-objetivo-principal").value.trim(),
                especialidade: document.getElementById("ij-especialidade").value,
                titulo: document.getElementById("ij-titulo").value.trim(),
                objetivos,
            });
            Toast.sucesso("Jornada iniciada!");
            modal.remove();
            despachar();
        } catch (err) { Toast.erro(err.message); }
    });
}

function abrirModalEditarObjetivo(jornada) {
    const modal = el(`
    <div class="modal-fundo">
      <div class="modal-caixa">
        <h3 style="margin-bottom:18px;">Editar objetivo principal</h3>
        <form id="form-editar-objetivo">
          <div class="campo"><label for="eo-objetivo">Objetivo principal ${ASTERISCO_OBRIGATORIO}</label>
            <textarea id="eo-objetivo" rows="3" maxlength="300" required>${escapeHtml(jornada.objetivo_principal || "")}</textarea></div>
          <div class="linha gap-3" style="margin-top:20px;">
            <button type="submit" class="botao botao-primario">Salvar</button>
            <button type="button" class="botao botao-secundario" id="btn-cancelar-modal">Cancelar</button>
          </div>
        </form>
      </div>
    </div>`);
    document.body.appendChild(modal);
    document.getElementById("btn-cancelar-modal").addEventListener("click", () => modal.remove());
    document.getElementById("form-editar-objetivo").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
            await Api.put(`/jornada/jornada/${jornada.id}`, { objetivo_principal: document.getElementById("eo-objetivo").value.trim() });
            Toast.sucesso("Objetivo principal atualizado!");
            modal.remove();
            despachar();
        } catch (err) { Toast.erro(err.message); }
    });
}

// Select de especialidade (spec 08/10/2026): opções = clínica + equipe.
function renderSelectEspecialidade(id, lista) {
    const { opcoes, selecionada } = opcoesEspecialidade(lista, Sessao.usuario && Sessao.usuario.especialidade);
    return `<select id="${id}" required>${opcoes.map(o =>
        `<option value="${escapeHtml(o)}" ${o === selecionada ? "selected" : ""}>${escapeHtml(etiquetaEspecialidade(o))}</option>`).join("")}</select>`;
}

function abrirModalNovoPlano(dados) {
    const jornadaId = dados.jornada.id;
    const ativos = dados.planos_ativos || [];
    const modal = el(`
    <div class="modal-fundo">
      <div class="modal-caixa">
        <h3 style="margin-bottom:18px;">Novo plano terapêutico</h3>
        <form id="form-novo-plano">
          <div class="campo"><label for="pl-especialidade">Especialidade ${ASTERISCO_OBRIGATORIO}</label>${renderSelectEspecialidade("pl-especialidade", dados.especialidades_disponiveis)}</div>
          <p class="texto-xs" id="pl-aviso" style="display:none; margin:-6px 0 12px; padding:8px 10px; border-radius:8px; background:#FFF3CD; color:#7A5C00;"></p>
          <div class="campo"><label for="pl-titulo">Título do plano ${ASTERISCO_OBRIGATORIO}</label><input type="text" id="pl-titulo" maxlength="120" placeholder="Ex: Plano Agosto/2026" required /></div>
          <div class="campo"><label for="pl-objetivos">Objetivos (um por linha) ${ASTERISCO_OBRIGATORIO}</label><textarea id="pl-objetivos" rows="4" required placeholder="Ex: Ampliar vocabulário funcional"></textarea></div>
          <div class="linha gap-3" style="margin-top:20px;">
            <button type="submit" class="botao botao-primario">Criar plano</button>
            <button type="button" class="botao botao-secundario" id="btn-cancelar-modal">Cancelar</button>
          </div>
        </form>
      </div>
    </div>`);
    document.body.appendChild(modal);
    document.getElementById("btn-cancelar-modal").addEventListener("click", () => modal.remove());
    const selectEsp = document.getElementById("pl-especialidade");
    const aviso = document.getElementById("pl-aviso");
    const atualizarAviso = () => {
        const atual = ativos.find(p => p.especialidade === selectEsp.value);
        aviso.style.display = atual ? "block" : "none";
        aviso.textContent = atual ? `⚠️ O plano atual de ${atual.especialidade} ("${atual.titulo}") será encerrado e guardado. Os planos das outras especialidades continuam.` : "";
    };
    selectEsp.addEventListener("change", atualizarAviso);
    atualizarAviso();
    document.getElementById("form-novo-plano").addEventListener("submit", async (e) => {
        e.preventDefault();
        const objetivos = document.getElementById("pl-objetivos").value.split("\n").map(s => s.trim()).filter(Boolean);
        try {
            await Api.post(`/jornada/jornada/${jornadaId}/criar-plano`, {
                especialidade: selectEsp.value, titulo: document.getElementById("pl-titulo").value.trim(), objetivos,
            });
            Toast.sucesso("Plano terapêutico criado!");
            modal.remove();
            despachar();
        } catch (err) { Toast.erro(err.message); }
    });
}

// Achado de UAT (26/08/2026): a frequência de check de uma missão (antes
// só "diária" ou "semanal/7 dias fixos") virou configurável — ver
// frequencia_dias em jornada_bp.py::criar_missao/concluir_dia_missao.
const OPCOES_FREQUENCIA_MISSAO = [2, 3, 5, 7, 10, 14, 21, 30];

async function abrirModalNovaMissao(planoId, objetivoTexto, missaoExistente) {
    const editando = !!missaoExistente;
    const m = missaoExistente || {};
    const idsVinculados = (m.atividades || []).map(a => a.exercicio_id);
    let [exercicios, categorias] = await Promise.all([
        Api.get("/biblioteca/exercicios"),
        Api.get("/biblioteca/categorias"),
    ]);
    // Fase 4 (09/09/2026): antes a vinculação de exercícios era uma lista de
    // checkboxes solta dentro deste modal — agora abre um modal próprio,
    // estilo Biblioteca, com pastas/busca/filtros (abrirModalEscolherExercicios,
    // em biblioteca.js). `selecionados` é a fonte da verdade (um Set de ids);
    // os chips abaixo e o corpo enviado em salvarMissao só refletem ele.
    const selecionados = new Set(idsVinculados);
    let mapaExercicios = new Map(exercicios.map(ex => [ex.id, ex]));
    const modal = el(`
    <div class="modal-fundo">
      <div class="modal-caixa modal-grande">
        <div class="linha-entre" style="margin-bottom:18px;">
          <h3>${editando ? "Editar missão" : "Nova missão"}</h3>
        </div>
        <form id="form-nova-missao">
          <div class="campo"><label>Título da missão ${ASTERISCO_OBRIGATORIO}</label><input type="text" id="ms-titulo" required placeholder="Ex: Praticar sopro com canudinho" value="${escapeHtml(m.titulo || "")}" /></div>
          <div class="campo">
            <label>Frequência de treino</label>
            <select id="ms-frequencia">
              <option value="1" ${(m.tipo || "diaria") === "diaria" ? "selected" : ""}>Uma vez — conclui de uma vez</option>
              ${OPCOES_FREQUENCIA_MISSAO.map(dias => `<option value="${dias}" ${m.tipo === "semanal" && (m.frequencia_dias || 7) === dias ? "selected" : ""}>Frequência de treino — 1 check por dia, ${dias} dias</option>`).join("")}
            </select>
            ${editando && m.tipo === "semanal" ? `<p class="texto-xs texto-suave" style="margin-top:4px;">Dá pra trocar mesmo com dias já marcados — só não dá pra baixar a frequência abaixo do que já foi cumprido, nem voltar para "Uma vez".</p>` : ""}
          </div>
          <div class="campo"><label>Descrição para a família</label><textarea id="ms-descricao" rows="2">${escapeHtml(m.descricao || "")}</textarea></div>
          <div class="linha gap-4">
            <div class="campo" style="flex:1;"><label>Prazo</label><input type="date" id="ms-prazo" value="${m.prazo || ""}" /></div>
            <div class="campo" style="flex:1;"><label>Recompensa</label><input type="number" id="ms-xp" value="${m.recompensa_xp || 15}" min="5" max="100" /></div>
          </div>
          <div class="campo">
            <div class="linha-entre" style="margin-bottom:4px;">
              <label style="margin-bottom:0;">Vincular exercícios da biblioteca (opcional)</label>
              <button type="button" class="botao-texto botao-sm" id="btn-criar-exercicio-inline" style="padding:2px 0;">+ Criar novo exercício</button>
            </div>
            <div id="chips-exercicios-vinculados" class="linha gap-2" style="flex-wrap:wrap; margin-bottom:8px;"></div>
            <button type="button" class="botao botao-secundario botao-sm" id="btn-escolher-exercicios">🔍 Escolher exercícios da biblioteca</button>
          </div>
          <div class="linha gap-3" style="margin-top:16px;">
            ${editando ? `
              <button type="submit" class="botao botao-primario">Salvar alterações</button>
            ` : `
              <button type="submit" class="botao botao-primario" data-publicar="true">Criar e publicar</button>
              <button type="button" class="botao botao-secundario" id="btn-salvar-rascunho">Salvar como rascunho</button>
            `}
            <button type="button" class="botao botao-texto" id="btn-cancelar-modal">Cancelar</button>
          </div>
        </form>
      </div>
    </div>`);
    document.body.appendChild(modal);
    modal.addEventListener("click", (e) => { if (e.target === modal) modal.remove(); });
    document.getElementById("btn-cancelar-modal").addEventListener("click", () => modal.remove());

    // Auto-preencher o Prazo ao definir uma frequência (insight do usuário,
    // 02/09/2026): a criança precisa de todos os N dias da frequência pra
    // fechar a missão, então o Prazo sai pronto como hoje + N dias + 1 dia de
    // folga (pra o último dia do período não cair bem em cima do prazo).
    // Só dispara ao trocar de verdade — abrir o modal com um valor já
    // selecionado não reprenche o Prazo que já estava salvo.
    document.getElementById("ms-frequencia").addEventListener("change", (e) => {
        const dias = parseInt(e.target.value) || 1;
        if (dias > 1) {
            const prazoAuto = new Date();
            prazoAuto.setDate(prazoAuto.getDate() + dias + 1);
            document.getElementById("ms-prazo").value = prazoAuto.toISOString().slice(0, 10);
        }
    });

    function renderChipExercicioVinculado(ex) {
        return `
        <span class="badge badge-neutro chip-exercicio-vinculado" style="display:inline-flex; align-items:center; gap:6px; padding:6px 10px;">
          ${ICONES_TIPO_EXERCICIO[ex.midia_capa_tipo] || "📝"} ${escapeHtml(ex.titulo)}
          <button type="button" class="botao-remover-chip" data-id="${ex.id}" style="border:none; background:none; cursor:pointer; padding:0; font-size:13px; line-height:1; color:inherit;" aria-label="Remover ${escapeHtml(ex.titulo)}">✕</button>
        </span>`;
    }

    function renderChipsVinculados() {
        const container = document.getElementById("chips-exercicios-vinculados");
        if (!container) return;
        if (!selecionados.size) {
            container.innerHTML = `<p class="texto-xs texto-suave" style="margin:0;">Nenhum exercício vinculado ainda.</p>`;
        } else {
            // Um exercício vinculado antes pode ter sido arquivado/excluído
            // desde então — não trava a edição da missão por causa disso,
            // só avisa que aquele item específico não está mais disponível.
            container.innerHTML = Array.from(selecionados).map(id => {
                const ex = mapaExercicios.get(id);
                return ex ? renderChipExercicioVinculado(ex) : `
                    <span class="badge badge-neutro chip-exercicio-vinculado" style="display:inline-flex; align-items:center; gap:6px; padding:6px 10px;">
                      Exercício #${id} (indisponível)
                      <button type="button" class="botao-remover-chip" data-id="${id}" style="border:none; background:none; cursor:pointer; padding:0; font-size:13px; line-height:1; color:inherit;" aria-label="Remover exercício ${id}">✕</button>
                    </span>`;
            }).join("");
        }
        container.querySelectorAll(".botao-remover-chip").forEach(btn => btn.addEventListener("click", () => {
            selecionados.delete(parseInt(btn.dataset.id, 10));
            renderChipsVinculados();
        }));
    }
    renderChipsVinculados();

    document.getElementById("btn-escolher-exercicios").addEventListener("click", () => {
        abrirModalEscolherExercicios(categorias, exercicios, Array.from(selecionados), (novaSelecao) => {
            selecionados.clear();
            novaSelecao.forEach(id => selecionados.add(id));
            renderChipsVinculados();
        });
    });

    document.getElementById("btn-criar-exercicio-inline").addEventListener("click", () => {
        abrirModalExercicio(categorias, null, async () => {
            // Recarrega a lista de exercícios — o recém-criado entra
            // automaticamente vinculado, mesma ideia de antes, agora sobre o
            // Set em vez de marcar um checkbox que não existe mais aqui.
            exercicios = await Api.get("/biblioteca/exercicios");
            mapaExercicios = new Map(exercicios.map(ex => [ex.id, ex]));
            const maisRecente = exercicios.reduce((a, b) => (a.id > b.id ? a : b));
            selecionados.add(maisRecente.id);
            renderChipsVinculados();
        });
    });

    async function salvarMissao(publicar) {
        const exercicios_ids = Array.from(selecionados);
        const titulo = document.getElementById("ms-titulo").value.trim();
        if (!titulo) { Toast.erro("Título da missão é obrigatório."); return; }
        const corpo = {
            titulo,
            descricao: document.getElementById("ms-descricao").value.trim(),
            prazo: document.getElementById("ms-prazo").value || null,
            recompensa_xp: parseInt(document.getElementById("ms-xp").value) || 15,
            exercicios_ids,
        };
        // Frequência agora pode ser trocada tanto na criação quanto na edição
        // (insight do usuário, 02/09/2026) — antes só ia no corpo ao criar.
        const frequencia = parseInt(document.getElementById("ms-frequencia").value) || 1;
        if (frequencia <= 1) {
            corpo.tipo = "diaria";
        } else {
            corpo.tipo = "semanal";
            corpo.frequencia_dias = frequencia;
        }
        try {
            if (editando) {
                await Api.put(`/jornada/missao/${m.id}`, corpo);
                Toast.sucesso("Missão atualizada!");
            } else {
                await Api.post(`/jornada/plano/${planoId}/criar-missao`, { ...corpo, publicar });
                Toast.sucesso(publicar ? "Missão criada e publicada! A família já pode vê-la." : "Rascunho salvo — publique quando estiver pronto.");
            }
            modal.remove();
            despachar();
        } catch (err) { Toast.erro(err.message); }
    }

    document.getElementById("form-nova-missao").addEventListener("submit", (e) => {
        e.preventDefault();
        salvarMissao(true);
    });
    const btnRascunho = document.getElementById("btn-salvar-rascunho");
    if (btnRascunho) btnRascunho.addEventListener("click", () => salvarMissao(false));
}
