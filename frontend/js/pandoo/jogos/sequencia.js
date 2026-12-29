// ============================================================================
// Pandoo (29/12/2026) — "Sequência de memória".
// A criança vê figuras acenderem (forma "mesa") ou aparecerem sozinhas no meio
// ("escolher") e depois toca nelas na mesma ordem, ou de trás para frente.
// Cada rodada vira UM detalhe (palco.registrar com `extra`); o primeiro toque
// errado encerra a rodada. Regras puras em ../sequencia_core.js.
// ============================================================================

registrarJogo("sequencia", {
    nome: "Sequência de memória",
    icone: "🔢",
    rotuloRodada: ["sequência", "sequências"],
    avisoSemRodada: AVISO_SEM_RODADA_SEQUENCIA,
    requisitos: (c, regras) => problemasDoConteudo("sequencia", c, regras),
    houveJogada: houveJogadaSequencia,
    resumo(detalhes, conteudo, regras) {
        const m = medidasSequencia(detalhes);
        const ultima = detalhes[detalhes.length - 1];
        const todas = regras.fim !== "rodadas" && !!ultima && ultima.resultado === "conseguiu"
            && ultima.tamanho >= regras.mesa;
        return `
          <p class="pds-resumo">${escapeHtml(tituloResumoSequencia(m, todas))}</p>
          <p>⭐ ${m.certas} ${m.certas === 1 ? "certa" : "certas"} · 💪 ${m.erradas} para treinar</p>`;
    },
    iniciar(palco, conteudo, regras) {
        const itens = conteudo.itens;
        const porId = Object.fromEntries(itens.map(i => [i.id, i]));
        const tempo = TEMPOS_SEQUENCIA[regras.velocidade] || TEMPOS_SEQUENCIA.media;
        const porRodadas = regras.fim === "rodadas";
        const inversa = regras.ordem === "inversa";
        const timers = new Set();
        let estado = estadoInicialSequencia(itens, regras);
        let estrelas = 0;
        let vez = 0; // rodada atual: toques e falas de rodadas antigas não valem

        const esperar = (fn, ms) => {
            const t = setTimeout(() => { timers.delete(t); if (!palco.encerrado) fn(); }, ms);
            timers.add(t);
        };
        palco.aoEncerrar(() => {
            vez += 1;
            timers.forEach(clearTimeout);
            timers.clear();
            PandooSom.pararVoz();
        });

        palco.area.innerHTML = `
          <div class="pds-raiz">
            <div class="pds-aviso" role="status" aria-live="polite"></div>
            <div class="pds-cena"></div>
          </div>`;
        const aviso = palco.area.querySelector(".pds-aviso");
        const cena = palco.area.querySelector(".pds-cena");

        const placar = () => {
            const rodada = porRodadas ? ` · rodada ${Math.min(estado.rodadas + 1, regras.rodadas)}/${regras.rodadas}` : "";
            palco.atualizarPlacar({ progresso: `Sequência de ${estado.tamanho}${rodada}`, estrelas });
        };
        const nomeDa = (item, i) => (item.pergunta && item.pergunta.texto) || `Figura ${i + 1}`;

        function desenharMesa(mesa) {
            const n = mesa.length;
            cena.innerHTML = `
              <div class="pds-mesa" style="--pds-cols:${colunasMesaSequencia(n)}; --pds-cols-celular:${Math.min(colunasMesaSequencia(n), 3)}">
                ${mesa.map((item, i) => `
                  <button type="button" class="pds-fig" data-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(nomeDa(item, i))}" disabled>
                    ${_imgItemPandoo(item)}
                  </button>`).join("")}
              </div>`;
            return cena.querySelector(".pds-mesa");
        }

        // Mostra uma figura por `tempo`; se a fala for mais longa, a próxima
        // espera até ESPERA_FALA_MAX_MS contados do começo da figura.
        function segurarFigura(item, minhaVez, aoFim) {
            let tempoOk = false;
            let falaOk = true;
            let fechado = false;
            const tentar = () => {
                if (fechado || !tempoOk || !falaOk) return;
                fechado = true;
                aoFim();
            };
            if (regras.voz) {
                let falaTerminou = false;
                const falando = PandooSom.falarItemAteOFim(item, () => {
                    falaTerminou = true;
                    if (minhaVez !== vez) return;
                    falaOk = true;
                    tentar();
                });
                falaOk = !falando || falaTerminou;
            }
            esperar(() => { tempoOk = true; tentar(); }, tempo);
            esperar(() => { falaOk = true; tentar(); }, ESPERA_FALA_MAX_MS);
        }

        function rodada() {
            const minhaVez = ++vez;
            placar();
            const { sequencia, mesa } = rodadaSequencia(estado, itens, regras);
            const esperado = esperadoSequencia(sequencia, regras.ordem);
            aviso.textContent = "Olhe com atenção!";
            palco.efeito("olhe");

            // Passa a vez para a criança (a mesa já está na tela).
            const suaVez = (mesaEl) => {
                aviso.textContent = inversa ? "Agora de trás para frente!" : "Agora é a sua vez!";
                mesaEl.classList.remove("apagada");
                const botoes = [...mesaEl.querySelectorAll(".pds-fig")];
                const tocados = [];
                let aberta = true;
                botoes.forEach(b => {
                    b.disabled = false;
                    b.addEventListener("click", () => {
                        if (!aberta || minhaVez !== vez || palco.encerrado) return;
                        const id = b.dataset.id;
                        const r = tocarSequencia(esperado, tocados, id);
                        if (r === null) return;
                        tocados.push(id);
                        if (r === "certo") {
                            palco.efeito("toque");
                            b.classList.remove("certa");
                            void b.offsetWidth;
                            b.classList.add("certa");
                            return;
                        }
                        aberta = false;
                        botoes.forEach(x => { x.disabled = true; });
                        b.classList.add(r === "errado" ? "errada" : "certa");
                        if (r === "errado") {
                            const certa = botoes.find(x => x.dataset.id === esperado[tocados.length - 1]);
                            if (certa) esperar(() => certa.classList.add("dica"), 350);
                        }
                        fimDaRodada(sequencia, tocados);
                    });
                });
            };

            if (regras.forma === "escolher") {
                cena.innerHTML = `
                  <div class="pds-solo-caixa">
                    <div class="pds-solo vazio"></div>
                    <div class="pds-pontos">${sequencia.map(() => "<i></i>").join("")}</div>
                  </div>`;
                const solo = cena.querySelector(".pds-solo");
                const pontos = [...cena.querySelectorAll(".pds-pontos i")];
                const mostrar = (i) => {
                    if (i >= sequencia.length) { suaVez(desenharMesa(mesa)); return; }
                    const item = porId[sequencia[i]];
                    solo.className = "pds-solo";
                    solo.innerHTML = _imgItemPandoo(item);
                    pontos[i].classList.add("feito");
                    segurarFigura(item, minhaVez, () => {
                        solo.className = "pds-solo vazio";
                        solo.innerHTML = "";
                        esperar(() => mostrar(i + 1), INTERVALO_SEQUENCIA_MS);
                    });
                };
                esperar(() => mostrar(0), 700);
                return;
            }

            const mesaEl = desenharMesa(mesa);
            mesaEl.classList.add("apagada");
            const acender = (i) => {
                if (i >= sequencia.length) { suaVez(mesaEl); return; }
                const item = porId[sequencia[i]];
                const b = mesaEl.querySelector(`[data-id="${CSS.escape(item.id)}"]`);
                b.classList.add("acesa");
                segurarFigura(item, minhaVez, () => {
                    b.classList.remove("acesa");
                    esperar(() => acender(i + 1), INTERVALO_SEQUENCIA_MS);
                });
            };
            esperar(() => acender(0), 800);
        }

        // Um registro por rodada: o toque certo final ou o primeiro erro.
        function fimDaRodada(sequencia, tocados) {
            const d = detalheSequencia(sequencia, tocados, regras.ordem);
            const acertou = d.resultado === "conseguiu";
            if (acertou) estrelas += 1;
            palco.registrar({ id: "", pergunta: { texto: "" } }, d.resultado, { comemorar: acertou, extra: d });
            aviso.textContent = acertou ? "Isso! Você lembrou!" : "Quase! Vamos tentar outra";
            estado = proximoEstadoSequencia(estado, acertou, regras);
            placar();
            esperar(() => (estado.terminou ? palco.finalizar({ encerradoAntes: false }) : rodada()), 1200);
        }

        rodada();
    },
});
