// ============================================================================
// Pandoo (25/09/2026) — núcleo: catálogo de jogos plugáveis + regras puras.
// Um jogo novo = um arquivo em js/pandoo/jogos/ que chama registrarJogo().
// Funções puras testadas em frontend/tests/pandoo_core.test.js.
// ============================================================================

const PANDOO_JOGOS = {};
const PANDOO_LIMITES = { minItens: 2, maxItens: 24, maxTexto: 80 };
const REGRAS_PADRAO_PANDOO = {
    roleta: { fim: "todas", giros: 10, mostrar_palavra: true, som: true, voz: true },
    quiz: { modo: "ouvir", opcoes: 3, fim: "todas", perguntas: 10, som: true, voz: true },
    memoria: { pares: "figura", quantidade: 6, som: true, voz: true, voz_virar: false },
    // Cruzadinha (29/10/2026): `grade` é montada no editor (cruzadinha_core.js).
    cruzadinha: { formas: ["teclado", "letras"], primeira_letra: false, som: true, voz: true, voz_acertar: true, grade: null },
    // "Toque só no alvo" (05/11/2026): sem `voz` — o comando é sempre falado.
    alvo: { alvo_item_id: null, frase_inicio: "Toque só no", fase_inicio: 1, fase_fim: 3, subir_sozinho: true,
            figuras_por_fase: 20, velocidade: "media", som: true, frase_audio: null },
    // Sequência de memória (29/12/2026)
    sequencia: { forma: "mesa", ordem: "direta", inicio: 2, mesa: 6, fim: "erros", rodadas: 10, velocidade: "media", som: true, voz: true },
};

// A Cruzadinha vai de 2 a 10 figuras; os outros modelos, de 2 a 24.
function limitesDoModelo(modelo) {
    if (modelo === "sequencia") return { ...PANDOO_LIMITES, minItens: 3 };   // 3 a 24 (29/12/2026)
    return modelo === "cruzadinha" ? { ...PANDOO_LIMITES, minItens: 2, maxItens: 10 } : PANDOO_LIMITES;
}

function registrarJogo(codigo, def) {
    PANDOO_JOGOS[codigo] = { codigo, ...def };
}

function jogoRegistrado(codigo) {
    return PANDOO_JOGOS[codigo] || null;
}

function novoItemPandoo() {
    const id = "i" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    return { id, pergunta: { texto: "", imagem: null, audio: null }, resposta: { texto: "", imagem: null, audio: null }, distratores: [], grupo: null };
}

function conteudoVazioPandoo() {
    return { versao: 1, itens: [novoItemPandoo(), novoItemPandoo()] };
}

// Espelho amigável das regras do backend (pandoo_service.py), para avisar no
// editor antes de salvar. O backend continua sendo quem decide.
function problemasDoConteudo(modelo, conteudo, regras = {}) {
    const itens = (conteudo && conteudo.itens) || [];
    const problemas = [];
    const limites = limitesDoModelo(modelo);
    if (itens.length < limites.minItens || itens.length > limites.maxItens) {
        problemas.push(`O jogo precisa ter de ${limites.minItens} a ${limites.maxItens} figuras.`);
    }
    if (["roleta", "quiz", "memoria", "cruzadinha", "alvo", "sequencia"].includes(modelo)) {
        itens.forEach((it, i) => {
            if (!it.pergunta || !it.pergunta.imagem) problemas.push(`Figura ${i + 1}: falta a imagem.`);
        });
    }
    if (modelo === "quiz") {
        const ver = (regras && regras.modo) === "ver";
        itens.forEach((it, i) => {
            const pg = it.pergunta || {};
            if (String(pg.texto || "").trim()) return;
            if (ver || (regras && regras.voz === false)) problemas.push(`Figura ${i + 1}: falta a palavra.`);
            else if (!pg.audio) problemas.push(`Figura ${i + 1}: falta a palavra ou a voz.`);
        });
        // Toda pergunta precisa de uma opção errada com palavra diferente da certa.
        itens.forEach((it, i) => {
            const propria = normalizarPalavra(it.pergunta && it.pergunta.texto);
            const outros = itens.filter(o => o !== it);
            const palavra = (o) => normalizarPalavra(o.pergunta && o.pergunta.texto);
            const temErrada = ver
                ? [...(it.distratores || []), ...outros.map(o => o.pergunta && o.pergunta.texto)]
                    .some(t => normalizarPalavra(t) && normalizarPalavra(t) !== propria)
                : outros.some(o => !propria || !palavra(o) || palavra(o) !== propria);
            if (!temErrada) problemas.push(`Figura ${i + 1}: o quiz precisa de pelo menos 2 palavras diferentes para ter opções erradas.`);
        });
    }
    if (modelo === "alvo") {
        const posicao = itens.findIndex(it => it.id && it.id === (regras && regras.alvo_item_id));
        if (posicao < 0) problemas.push("Escolha qual figura é o alvo.");
        else {
            const pg = itens[posicao].pergunta || {};
            if (!String(pg.texto || "").trim() && !pg.audio) problemas.push(`Figura ${posicao + 1}: o alvo precisa da palavra ou da voz.`);
        }
    }
    if (modelo === "sequencia" && regras) {
        if (regras.mesa > itens.length) {
            problemas.push(`A mesa usa ${regras.mesa} figuras, mas o jogo tem só ${itens.length}. Acrescente figuras ou diminua a mesa.`);
        }
        if (regras.inicio > regras.mesa) problemas.push("A sequência não pode começar maior que a mesa.");
    }
    if (modelo === "memoria" && regras && regras.pares === "palavra") {
        const vistas = new Set();
        itens.forEach((it, i) => {
            const palavra = normalizarPalavra(it.pergunta && it.pergunta.texto);
            if (!palavra) problemas.push(`Figura ${i + 1}: falta a palavra.`);
            else if (vistas.has(palavra)) problemas.push(`Figura ${i + 1}: a palavra repete a de outra figura.`);
            vistas.add(palavra);
        });
    }
    if (modelo === "cruzadinha") {
        // No navegador vem de cruzadinha_core.js (carregado depois deste arquivo); no Node, do require.
        const doCore = typeof problemasCruzadinha === "function" ? problemasCruzadinha
            : (typeof require === "function" ? require("./cruzadinha_core.js").problemasCruzadinha : null);
        if (doCore) problemas.push(...doCore(conteudo, regras));
    }
    // Mesmo limite do backend (MAX_CONTEUDO): avisa antes de enviar tudo.
    if (conteudo && JSON.stringify(conteudo).length > 10 * 1024 * 1024) {
        problemas.push("O jogo ficou pesado demais (limite de 10 MB). Use imagens e áudios menores ou menos figuras.");
    }
    return problemas;
}

function estadoInicialRoleta(conteudo) {
    return { pool: conteudo.itens.map(i => i.id), sorteados: [], rodadas: 0, detalhes: [] };
}

// Sorteia entre as figuras que ainda não saíram; quando todas já saíram (modo
// "N giros" com N maior que o total), o sorteio recomeça com todas.
function sortearItemRoleta(estado, conteudo, aleatorio = Math.random) {
    const pool = estado.pool.length ? estado.pool : conteudo.itens.map(i => i.id);
    const id = pool[Math.min(pool.length - 1, Math.floor(aleatorio() * pool.length))];
    return conteudo.itens.find(i => i.id === id);
}

function registrarRodada(estado, item, resultado, conteudo) {
    const atual = estado.pool.length ? estado.pool : conteudo.itens.map(i => i.id);
    return {
        pool: atual.filter(id => id !== item.id),
        sorteados: estado.sorteados.includes(item.id) ? estado.sorteados : [...estado.sorteados, item.id],
        rodadas: estado.rodadas + 1,
        detalhes: [...estado.detalhes, { item_id: item.id, texto: (item.pergunta && item.pergunta.texto) || "", resultado }],
    };
}

function partidaTerminou(estado, regras, conteudo) {
    if (regras.fim === "giros") return estado.rodadas >= regras.giros;
    return estado.sorteados.length >= conteudo.itens.length;
}

function resumoPartida(detalhes) {
    const conseguiu = detalhes.filter(d => d.resultado === "conseguiu").length;
    return { conseguiu, treinar: detalhes.length - conseguiu };
}

// ---------------------------------------------------------------------------
// Quiz (Pandoo fase 2, 30/09/2026)
// ---------------------------------------------------------------------------

function normalizarPalavra(t) {
    return String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

function _embaralhar(lista, aleatorio) {
    const a = [...lista];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.min(i, Math.floor(aleatorio() * (i + 1)));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// Opções de uma pergunta: a certa + (opcoes - 1) erradas, embaralhadas.
// "ouvir": figuras de outras perguntas. "ver": palavras — primeiro as opções
// erradas próprias da figura, depois palavras de outras figuras — sem repetir
// palavra (ignorando acento e caixa). Com poucas figuras, usa o que houver.
function opcoesDaPergunta(item, conteudo, regras, aleatorio = Math.random) {
    const total = [2, 3, 4].includes(Number(regras && regras.opcoes)) ? Number(regras.opcoes) : 3;
    const outros = _embaralhar(((conteudo && conteudo.itens) || []).filter(i => i.id !== item.id), aleatorio);
    const pg = item.pergunta || {};
    const certa = { item_id: item.id, texto: pg.texto || "", imagem: pg.imagem || null, certa: true };
    const erradas = [];
    if ((regras && regras.modo) === "ver") {
        certa.imagem = null;
        const usadas = new Set([normalizarPalavra(pg.texto)]);
        const candidatos = [
            ...(item.distratores || []).map(t => ({ item_id: null, texto: t })),
            ...outros.map(o => ({ item_id: o.id, texto: (o.pergunta && o.pergunta.texto) || "" })),
        ];
        for (const c of candidatos) {
            if (erradas.length >= total - 1) break;
            const chave = normalizarPalavra(c.texto);
            if (!chave || usadas.has(chave)) continue;
            usadas.add(chave);
            erradas.push({ item_id: c.item_id, texto: String(c.texto).trim(), imagem: null, certa: false });
        }
    } else {
        const propria = normalizarPalavra(pg.texto);
        for (const o of outros) {
            if (erradas.length >= total - 1) break;
            if (!o.pergunta || !o.pergunta.imagem) continue;
            // Outra figura com a mesma palavra ("Gato" e "gato") também seria certa.
            if (propria && normalizarPalavra(o.pergunta.texto) === propria) continue;
            erradas.push({ item_id: o.id, texto: o.pergunta.texto || "", imagem: o.pergunta.imagem, certa: false });
        }
    }
    return _embaralhar([certa, ...erradas], aleatorio);
}

function estadoInicialQuiz(conteudo) {
    return { ...estadoInicialRoleta(conteudo), ultimo: null };
}

// Pergunta as figuras sem repetir; quando todas já saíram (modo "N perguntas"),
// recomeça — sem repetir logo em seguida a última perguntada.
function proximaPerguntaQuiz(estado, conteudo, aleatorio = Math.random) {
    let pool = estado.pool.length ? estado.pool : conteudo.itens.map(i => i.id);
    if (!estado.pool.length && pool.length > 1) pool = pool.filter(id => id !== estado.ultimo);
    const id = pool[Math.min(pool.length - 1, Math.floor(aleatorio() * pool.length))];
    return conteudo.itens.find(i => i.id === id);
}

// "conseguiu" só quando acertou de primeira.
function registrarRespostaQuiz(estado, item, tentativas, conteudo) {
    const base = estado.pool.length ? estado : { ...estado, pool: conteudo.itens.map(i => i.id) };
    return { ...registrarRodada(base, item, tentativas === 0 ? "conseguiu" : "treinar", conteudo), ultimo: item.id };
}

function quizTerminou(estado, regras, conteudo) {
    if (regras.fim === "perguntas") return estado.rodadas >= regras.perguntas;
    return estado.sorteados.length >= conteudo.itens.length;
}

// ---------------------------------------------------------------------------
// Memória (Pandoo fase 2, 01/10/2026)
// ---------------------------------------------------------------------------

// Sorteia min(quantidade, figuras) figuras e devolve as cartas embaralhadas.
// Tipo "figura": as duas cartas do par mostram a imagem; "palavra": uma mostra
// a imagem e a outra a palavra escrita.
function montarCartasMemoria(conteudo, regras, aleatorio = Math.random) {
    const quantidade = Number(regras && regras.quantidade) || 6;
    const itens = _embaralhar((conteudo && conteudo.itens) || [], aleatorio).slice(0, quantidade);
    const palavra = (regras && regras.pares) === "palavra";
    const cartas = [];
    itens.forEach(it => {
        cartas.push({ item_id: it.id, face: "figura" });
        cartas.push({ item_id: it.id, face: palavra ? "palavra" : "figura" });
    });
    return _embaralhar(cartas, aleatorio).map((c, i) => ({ id: `c${i}`, ...c }));
}

// "Falar a palavra quando virar o cartão" (16/10/2026): o que a Memória fala
// nesta carta — "virar" (a palavra da carta, já), "par" (uma vez, depois do
// som de acerto, sem repetir a da 2ª carta) ou null.
function falaDaJogadaMemoria(regras, { segunda = false, acertou = false } = {}) {
    const r = regras || {};
    if (segunda && acertou) return (r.voz || r.voz_virar) ? "par" : null;
    return r.voz_virar ? "virar" : null;
}

function estadoInicialMemoria() {
    return { vistas: [], achados: [], treinar: [], rodadas: 0, detalhes: [] };
}

// Uma jogada = duas cartas viradas. Jogada inválida (mesma carta, carta
// desconhecida ou de par já achado) devolve o MESMO estado, sem efeito.
// "treinar" (lembrou onde estava?): a 1ª carta da jogada era de um par cuja
// outra carta já tinha aparecido antes, e a 2ª carta foi errada.
function jogadaMemoria(estado, cartas, primeiraId, segundaId, conteudo) {
    const primeira = cartas.find(c => c.id === primeiraId);
    const segunda = cartas.find(c => c.id === segundaId);
    if (!primeira || !segunda || primeiraId === segundaId
        || estado.achados.includes(primeira.item_id) || estado.achados.includes(segunda.item_id)) {
        return { estado, acertou: false, item_id: null, resultado: null };
    }
    const vistas = [...new Set([...estado.vistas, primeiraId, segundaId])];
    if (primeira.item_id === segunda.item_id) {
        const item = ((conteudo && conteudo.itens) || []).find(i => i.id === primeira.item_id);
        const resultado = estado.treinar.includes(primeira.item_id) ? "treinar" : "conseguiu";
        return {
            estado: {
                ...estado, vistas, achados: [...estado.achados, primeira.item_id], rodadas: estado.rodadas + 1,
                detalhes: [...estado.detalhes, { item_id: primeira.item_id, texto: (item && item.pergunta && item.pergunta.texto) || "", resultado }],
            },
            acertou: true, item_id: primeira.item_id, resultado,
        };
    }
    const parceira = cartas.find(c => c.item_id === primeira.item_id && c.id !== primeira.id);
    const lembrava = parceira && estado.vistas.includes(parceira.id);
    const treinar = lembrava && !estado.treinar.includes(primeira.item_id) ? [...estado.treinar, primeira.item_id] : estado.treinar;
    return { estado: { ...estado, vistas, treinar }, acertou: false, item_id: null, resultado: null };
}

function memoriaTerminou(estado, cartas) {
    return estado.achados.length >= new Set(cartas.map(c => c.item_id)).size;
}

// Maior carta (proporção 3:4) em que todas cabem na área, sem rolar; largura
// entre 56 e 150 px (abaixo de 56, aceita rolar — telas muito pequenas).
function layoutMesaMemoria(nCartas, largura, altura, gap = 10) {
    let melhor = { colunas: Math.min(4, Math.max(1, nCartas)), tamanho: 0 };
    for (let colunas = 2; colunas <= 8; colunas++) {
        const linhas = Math.ceil(nCartas / colunas);
        const porLargura = (largura - (colunas - 1) * gap) / colunas;
        const porAltura = ((altura - (linhas - 1) * gap) / linhas) * 3 / 4;
        const tamanho = Math.floor(Math.min(porLargura, porAltura));
        if (tamanho > melhor.tamanho) melhor = { colunas, tamanho };
    }
    return { colunas: melhor.colunas, tamanho: Math.max(56, Math.min(150, melhor.tamanho)) };
}

function mimeDaImagem(b64) {
    const s = String(b64 || "");
    if (s.startsWith("/9j/")) return "image/jpeg";
    if (s.startsWith("iVBOR")) return "image/png";
    if (s.startsWith("UklGR")) return "image/webp";
    if (s.startsWith("R0lGOD")) return "image/gif";
    return "image/jpeg";
}

function _primeirosBytes(b64, n) {
    try {
        const bin = typeof atob === "function" ? atob(String(b64).slice(0, 24)) : Buffer.from(String(b64).slice(0, 24), "base64").toString("binary");
        return Array.from(bin.slice(0, n), c => c.charCodeAt(0));
    } catch (e) { return []; }
}

function mimeDoAudio(b64) {
    const b = _primeirosBytes(b64, 12);
    const txt = (i, j) => String.fromCharCode(...b.slice(i, j));
    if (txt(0, 3) === "ID3" || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio/mpeg";
    if (txt(0, 4) === "OggS") return "audio/ogg";
    if (txt(0, 4) === "RIFF") return "audio/wav";
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "audio/webm";
    if (txt(4, 8) === "ftyp") return "audio/mp4";
    return "audio/mpeg";
}

// Mesma regra de pandoo_bp._cenario_efetivo (backend).
function cenarioEfetivoPandoo(cenarioJogo, org) {
    org = org || {};
    let tipo = cenarioJogo || org.pandoo_cenario_padrao || "bambu";
    if (tipo === "clinica" && org.pandoo_cenario_imagem) {
        return { tipo: "clinica", imagem: org.pandoo_cenario_imagem, tom: org.pandoo_cenario_tom || "claro" };
    }
    if (tipo === "clinica") tipo = "bambu";
    return { tipo, imagem: null, tom: "escuro" };
}

// Adapta o cenario_efetivo (API) ao montarCenarioAnimado compartilhado
// (cenarios_animados.js, White Label 25/09/2026). data: porque a CSP bloqueia blob:.
function cenarioParaPalco(efetivo) {
    const e = efetivo || {};
    // Só base64 de verdade vai para o url(...) do cenário.
    if (e.tipo === "clinica" && e.imagem && /^[A-Za-z0-9+/]+={0,2}$/.test(e.imagem)) {
        return { tipo: "clinica", imagemUrl: `data:${mimeDaImagem(e.imagem)};base64,${e.imagem}`, tom: e.tom === "escuro" ? "escuro" : "claro" };
    }
    const tipo = ["bambu", "mar", "espaco"].includes(e.tipo) ? e.tipo : "bambu";
    return { tipo, imagemUrl: null, tom: "escuro" };
}

// Memória (08/10/2026): tamanho da fonte da palavra na carta, em fração da
// largura da carta (--pdm-tam). A palavra mais longa precisa caber inteira na
// área útil (a carta tem margem e borda proporcionais — ver pandoo.css); o texto
// só quebra entre palavras, nunca no meio ("NUBLAD / O").
const FONTE_MAX_CARTA = 0.2;       // palavra curta: 20% da carta, como antes
const LARGURA_LETRA_EM = 0.68;     // largura média de uma letra da Fredoka em negrito, com folga (em)
const AREA_UTIL_CARTA = 0.76;      // largura útil dentro da margem e da borda, com folga

function fatorFontePalavraCarta(texto) {
    const maior = String(texto || "").split(/\s+/).reduce((m, p) => Math.max(m, [...p].length), 0);
    if (!maior) return FONTE_MAX_CARTA;
    return Math.min(FONTE_MAX_CARTA, AREA_UTIL_CARTA / (maior * LARGURA_LETRA_EM));
}

// Roleta (21/10/2026): frase longa embaixo da figura empurrava os botões para
// fora da tela do celular. Classe extra de .pd-palavra conforme o tamanho.
function tamanhoPalavraRoleta(texto) {
    const n = [...String(texto || "").trim()].length;
    if (n > 45) return "muito-longa";
    if (n > 20) return "longa";
    return "";
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        fatorFontePalavraCarta, LARGURA_LETRA_EM, AREA_UTIL_CARTA, tamanhoPalavraRoleta,
        PANDOO_JOGOS, PANDOO_LIMITES, REGRAS_PADRAO_PANDOO, limitesDoModelo, registrarJogo, jogoRegistrado,
        novoItemPandoo, conteudoVazioPandoo, problemasDoConteudo, estadoInicialRoleta, sortearItemRoleta,
        registrarRodada, partidaTerminou, resumoPartida,
        montarCartasMemoria, estadoInicialMemoria, jogadaMemoria, falaDaJogadaMemoria, memoriaTerminou, layoutMesaMemoria,
        normalizarPalavra, opcoesDaPergunta, estadoInicialQuiz, proximaPerguntaQuiz, registrarRespostaQuiz, quizTerminou, mimeDaImagem, mimeDoAudio, cenarioEfetivoPandoo, cenarioParaPalco,
    };
}
