// Pandoo (29/12/2026) — "Sequência de memória": regras puras da partida.
const test = require("node:test");
const assert = require("node:assert/strict");
const s = require("../js/pandoo/sequencia_core.js");
const p = require("../js/pandoo/pandoo_core.js");

const PNG = "iVBORw0KGgo=";
const item = (id, texto = id) => ({ id, pergunta: { texto, imagem: PNG, audio: null } });
const itens = (n) => Array.from({ length: n }, (_, i) => item("i" + i));
const semente = (x0) => { let x = x0 * 9301 + 49297; return () => { x = (x * 9301 + 49297) % 233280; return x / 233280; }; };
const REGRAS = { forma: "mesa", ordem: "direta", inicio: 2, mesa: 5, fim: "erros", rodadas: 10, velocidade: "media", som: true, voz: true };
const sem = (r) => new Set(r).size === r.length;

test("constantes", () => {
    assert.deepEqual(s.TEMPOS_SEQUENCIA, { lenta: 1500, media: 1000, rapida: 700 });
    assert.equal(s.INTERVALO_SEQUENCIA_MS, 300);
    assert.equal(s.ESPERA_FALA_MAX_MS, 3000);
    assert.equal(s.AVISO_SEM_RODADA_SEQUENCIA, "Para valer, a criança precisa responder pelo menos uma sequência.");
});

test("forma mesa: mesa fixa e sequências do tamanho do estado", () => {
    const its = itens(8);
    const est = s.estadoInicialSequencia(its, REGRAS, semente(3));
    assert.equal(est.mesaFixa.length, 5);
    assert.ok(sem(est.mesaFixa.map(i => i.id)));
    assert.equal(est.tamanho, 2);
    const aleat = semente(7);
    for (let k = 0; k < 20; k++) {
        const r = s.rodadaSequencia(est, its, REGRAS, aleat);
        assert.equal(r.mesa, est.mesaFixa);
        assert.equal(r.sequencia.length, 2);
        assert.ok(sem(r.sequencia));
        assert.ok(r.sequencia.every(id => est.mesaFixa.some(i => i.id === id)));
    }
});

test("forma escolher: mesa contém a sequência, sem repetir", () => {
    const its = itens(8);
    const regras = { ...REGRAS, forma: "escolher", mesa: 6 };
    const est = s.estadoInicialSequencia(its, regras, semente(1));
    assert.equal(est.mesaFixa, null);
    est.tamanho = 4;
    for (let k = 1; k <= 20; k++) {
        const r = s.rodadaSequencia(est, its, regras, semente(k));
        assert.equal(r.sequencia.length, 4);
        assert.equal(r.mesa.length, 6);
        const ids = r.mesa.map(i => i.id);
        assert.ok(sem(ids));
        assert.ok(r.sequencia.every(id => ids.includes(id)));
    }
});

test("escolher com 6 itens, mesa 6 e tamanho 6: a mesa são as 6 da sequência", () => {
    const its = itens(6);
    const regras = { ...REGRAS, forma: "escolher", mesa: 6, ordem: "inversa" };
    const est = { ...s.estadoInicialSequencia(its, regras), tamanho: 6 };
    const r = s.rodadaSequencia(est, its, regras, semente(5));
    assert.deepEqual([...r.mesa.map(i => i.id)].sort(), [...r.sequencia].sort());
    assert.equal(r.mesa.length, 6);
});

test("esperadoSequencia", () => {
    assert.deepEqual(s.esperadoSequencia(["a", "b", "c"], "inversa"), ["c", "b", "a"]);
    assert.deepEqual(s.esperadoSequencia(["a", "b", "c"], "direta"), ["a", "b", "c"]);
});

test("tocarSequencia", () => {
    const esp = ["a", "b", "c"];
    assert.equal(s.tocarSequencia(esp, [], "a"), "certo");
    assert.equal(s.tocarSequencia(esp, ["a"], "b"), "certo");
    assert.equal(s.tocarSequencia(esp, ["a", "b"], "c"), "completo");
    assert.equal(s.tocarSequencia(esp, ["a"], "c"), "errado");
    assert.equal(s.tocarSequencia(esp, [], "b"), "errado");
    assert.equal(s.tocarSequencia(esp, ["a", "b", "c"], "a"), null);
    assert.equal(s.tocarSequencia(esp, ["a", "c"], "b"), null);
    assert.equal(s.tocarSequencia(esp, ["b"], "a"), null);
});

test("detalheSequencia", () => {
    assert.deepEqual(s.detalheSequencia(["a", "b"], ["b", "a"], "inversa"),
        { resultado: "conseguiu", tamanho: 2, sequencia: ["a", "b"], tocados: ["b", "a"], ordem: "inversa" });
    assert.equal(s.detalheSequencia(["a", "b", "c"], ["a", "c"], "direta").resultado, "treinar");
});

test("progressão por erros", () => {
    const regras = { ...REGRAS, mesa: 4 };
    let e = { tamanho: 2, errosNoTamanho: 0, rodadas: 0, terminou: false, todas: false };
    e = s.proximoEstadoSequencia(e, true, regras);
    assert.equal(e.tamanho, 3); assert.equal(e.rodadas, 1); assert.equal(e.terminou, false);
    e = s.proximoEstadoSequencia(e, false, regras);
    assert.equal(e.tamanho, 3); assert.equal(e.errosNoTamanho, 1); assert.equal(e.terminou, false);
    const ok = s.proximoEstadoSequencia(e, true, regras);
    assert.equal(ok.tamanho, 4); assert.equal(ok.errosNoTamanho, 0);
    const fim = s.proximoEstadoSequencia(e, false, regras);
    assert.equal(fim.terminou, true); assert.equal(fim.todas, false);
    const todas = s.proximoEstadoSequencia(ok, true, regras);
    assert.equal(todas.terminou, true); assert.equal(todas.todas, true);
    assert.equal(e.tamanho, 3); // não muta
});

test("progressão por rodadas", () => {
    const regras = { ...REGRAS, fim: "rodadas", rodadas: 5, inicio: 2, mesa: 3 };
    let e = { tamanho: 2, errosNoTamanho: 0, rodadas: 0, terminou: false, todas: false };
    e = s.proximoEstadoSequencia(e, true, regras);
    assert.equal(e.tamanho, 3);
    e = s.proximoEstadoSequencia(e, true, regras);
    assert.equal(e.tamanho, 3); assert.equal(e.terminou, false); assert.equal(e.todas, false);
    e = s.proximoEstadoSequencia(e, false, regras);
    assert.equal(e.tamanho, 2);
    e = s.proximoEstadoSequencia(e, false, regras);
    assert.equal(e.tamanho, 2); assert.equal(e.terminou, false);
    assert.equal(e.rodadas, 4);
    e = s.proximoEstadoSequencia(e, true, regras);
    assert.equal(e.rodadas, 5); assert.equal(e.terminou, true); assert.equal(e.todas, false);
});

test("medidas, texto e título", () => {
    const d = [
        { resultado: "conseguiu", tamanho: 2, ordem: "direta" },
        { resultado: "conseguiu", tamanho: 3, ordem: "direta" },
        { resultado: "treinar", tamanho: 4, ordem: "direta" },
    ];
    const m = s.medidasSequencia(d);
    assert.deepEqual(m, { maior_sequencia: 3, certas: 2, erradas: 1, ordem: "direta" });
    assert.equal(s.textoMedidasSequencia(m), "🔢 Maior sequência: 3 · certas 2 · erradas 1");
    const mi = s.medidasSequencia([{ resultado: "treinar", tamanho: 2, ordem: "inversa" }]);
    assert.equal(mi.maior_sequencia, 0);
    assert.equal(s.textoMedidasSequencia(mi), "🔢 Maior sequência: 0 · certas 0 · erradas 1 · de trás para frente");
    assert.deepEqual(s.medidasSequencia([]), { maior_sequencia: 0, certas: 0, erradas: 0, ordem: "direta" });
    assert.equal(s.tituloResumoSequencia(m, false), "Você lembrou uma sequência de 3 figuras!");
    assert.equal(s.tituloResumoSequencia(m, true), "Você lembrou todas!");
    assert.equal(s.tituloResumoSequencia(mi, false), "Você treinou sequências hoje!");
});

test("houveJogadaSequencia e colunasMesaSequencia", () => {
    assert.equal(s.houveJogadaSequencia([]), false);
    assert.equal(s.houveJogadaSequencia([{ resultado: "treinar" }]), true);
    const cols = [3, 4, 5, 6, 7, 8].map(s.colunasMesaSequencia);
    assert.deepEqual(cols, [3, 2, 3, 3, 4, 4]);
});

test("problemasDoConteudo da sequência", () => {
    const r = { mesa: 6, inicio: 2 };
    const m4 = p.problemasDoConteudo("sequencia", { itens: itens(4) }, r);
    assert.ok(m4.includes("A mesa usa 6 figuras, mas o jogo tem só 4. Acrescente figuras ou diminua a mesa."));
    const m2 = p.problemasDoConteudo("sequencia", { itens: itens(2) }, { mesa: 3, inicio: 2 });
    assert.ok(m2.some(x => x.includes("de 3 a 24")));
    assert.ok(p.problemasDoConteudo("sequencia", { itens: itens(5) }, { mesa: 3, inicio: 4 })
        .includes("A sequência não pode começar maior que a mesa."));
    assert.deepEqual(p.problemasDoConteudo("sequencia", { itens: itens(6) }, r), []);
    const semImg = itens(6); semImg[2].pergunta.imagem = null;
    assert.ok(p.problemasDoConteudo("sequencia", { itens: semImg }, r).includes("Figura 3: falta a imagem."));
    assert.equal(p.limitesDoModelo("sequencia").minItens, 3);
});
