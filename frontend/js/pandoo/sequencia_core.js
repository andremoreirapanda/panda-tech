// ============================================================================
// Pandoo (29/12/2026) — "Sequência de memória": regras puras, sem DOM.
// A criança vê figuras acenderem em ordem e depois toca nelas na mesma ordem
// (ou de trás para frente). Este arquivo sorteia a mesa e a sequência, confere
// cada toque, decide o tamanho da próxima sequência e calcula as medidas da
// ficha (espelho de pandoo_service.medidas_sequencia).
// Testes: frontend/tests/pandoo_sequencia.test.js
// ============================================================================

const TEMPOS_SEQUENCIA = { lenta: 1500, media: 1000, rapida: 700 };
const INTERVALO_SEQUENCIA_MS = 300;
const ESPERA_FALA_MAX_MS = 3000;
const AVISO_SEM_RODADA_SEQUENCIA = "Para valer, a criança precisa responder pelo menos uma sequência.";

function _embaralharSeq(lista, aleatorio) {
    const l = lista.slice();
    for (let i = l.length - 1; i > 0; i--) {
        const j = Math.floor(aleatorio() * (i + 1));
        [l[i], l[j]] = [l[j], l[i]];
    }
    return l;
}

function estadoInicialSequencia(itens, regras, aleatorio = Math.random) {
    const mesaFixa = regras.forma === "escolher"
        ? null
        : _embaralharSeq(itens, aleatorio).slice(0, Math.min(regras.mesa, itens.length));
    return { tamanho: regras.inicio, errosNoTamanho: 0, rodadas: 0, mesaFixa, terminou: false, todas: false };
}

function rodadaSequencia(estado, itens, regras, aleatorio = Math.random) {
    if (estado.mesaFixa) {
        const sequencia = _embaralharSeq(estado.mesaFixa, aleatorio).slice(0, estado.tamanho).map(i => i.id);
        return { sequencia, mesa: estado.mesaFixa };
    }
    const sorteadas = _embaralharSeq(itens, aleatorio);
    const escolhidas = sorteadas.slice(0, estado.tamanho);
    const outras = sorteadas.slice(estado.tamanho);
    const total = Math.min(Math.max(regras.mesa, estado.tamanho), itens.length);
    const mesa = _embaralharSeq(escolhidas.concat(outras.slice(0, total - escolhidas.length)), aleatorio);
    return { sequencia: escolhidas.map(i => i.id), mesa };
}

function esperadoSequencia(sequencia, ordem) {
    return ordem === "inversa" ? sequencia.slice().reverse() : sequencia.slice();
}

// `tocados` = o que já foi tocado ANTES deste toque. null = a rodada já acabou
// (completa ou com erro), então toques extras são ignorados.
function tocarSequencia(esperado, tocados, id) {
    if (tocados.length >= esperado.length) return null;
    if (tocados.some((t, i) => t !== esperado[i])) return null;
    if (esperado[tocados.length] !== id) return "errado";
    return tocados.length + 1 === esperado.length ? "completo" : "certo";
}

function detalheSequencia(sequencia, tocados, ordem) {
    const esperado = esperadoSequencia(sequencia, ordem);
    const certo = tocados.length === esperado.length && tocados.every((t, i) => t === esperado[i]);
    return {
        resultado: certo ? "conseguiu" : "treinar",
        tamanho: sequencia.length,
        sequencia: sequencia.slice(),
        tocados: tocados.slice(),
        ordem,
    };
}

function proximoEstadoSequencia(estado, acertou, regras) {
    const novo = { ...estado, rodadas: estado.rodadas + 1 };
    if (regras.fim === "rodadas") {
        novo.tamanho = acertou ? Math.min(estado.tamanho + 1, regras.mesa) : Math.max(estado.tamanho - 1, regras.inicio);
        novo.terminou = novo.rodadas >= regras.rodadas;
        return novo;
    }
    if (acertou) {
        novo.errosNoTamanho = 0;
        if (estado.tamanho >= regras.mesa) { novo.terminou = true; novo.todas = true; }
        else novo.tamanho = estado.tamanho + 1;
    } else {
        novo.errosNoTamanho = estado.errosNoTamanho + 1;
        if (novo.errosNoTamanho >= 2) novo.terminou = true;
    }
    return novo;
}

function houveJogadaSequencia(detalhes) {
    return detalhes.length > 0;
}

function medidasSequencia(detalhes) {
    const certas = detalhes.filter(d => d.resultado === "conseguiu");
    return {
        maior_sequencia: certas.reduce((m, d) => Math.max(m, d.tamanho || 0), 0),
        certas: certas.length,
        erradas: detalhes.length - certas.length,
        ordem: (detalhes[0] && detalhes[0].ordem) || "direta",
    };
}

function tituloResumoSequencia(medidas, todas) {
    if (todas) return "Você lembrou todas!";
    if (medidas.maior_sequencia > 0) return `Você lembrou uma sequência de ${medidas.maior_sequencia} figuras!`;
    return "Você treinou sequências hoje!";
}

function textoMedidasSequencia(m) {
    return `🔢 Maior sequência: ${m.maior_sequencia} · certas ${m.certas} · erradas ${m.erradas}`
        + (m.ordem === "inversa" ? " · de trás para frente" : "");
}

function colunasMesaSequencia(n) {
    return { 3: 3, 4: 2, 5: 3, 6: 3, 7: 4, 8: 4 }[n] || Math.min(4, Math.max(1, n));
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        TEMPOS_SEQUENCIA, INTERVALO_SEQUENCIA_MS, ESPERA_FALA_MAX_MS, AVISO_SEM_RODADA_SEQUENCIA,
        estadoInicialSequencia, rodadaSequencia, esperadoSequencia, tocarSequencia, detalheSequencia,
        proximoEstadoSequencia, houveJogadaSequencia, medidasSequencia, tituloResumoSequencia,
        textoMedidasSequencia, colunasMesaSequencia,
    };
}
