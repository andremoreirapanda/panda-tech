"""Pandoo (29/12/2026): "Sequência de memória" — regras e validação."""
import base64

import pytest

import pandoo_service as ps

PNG = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 64).decode()


def _c(itens):
    return {"versao": 1, "itens": itens}


def _it(i, texto=None, imagem=PNG, audio=None):
    texto = f"Palavra {i}" if texto is None else texto
    return {"id": f"i{i}", "pergunta": {"texto": texto, "imagem": imagem, "audio": audio}}


def _itens(n):
    return [_it(i) for i in range(1, n + 1)]


def test_regras_padrao():
    _, r = ps.validar_jogo("sequencia", _c(_itens(3)), {"mesa": 3}, None)
    esperado = dict(ps.REGRAS_PADRAO["sequencia"])
    esperado["mesa"] = 3
    assert r == esperado
    assert ps.REGRAS_PADRAO["sequencia"] == {
        "forma": "mesa", "ordem": "direta", "inicio": 2, "mesa": 6, "fim": "erros",
        "rodadas": 10, "velocidade": "media", "som": True, "voz": True}


def test_normalizacao():
    _, r = ps.validar_jogo("sequencia", _c(_itens(8)),
                           {"forma": "x", "ordem": "inversa", "inicio": 9, "mesa": 99, "fim": "rodadas",
                            "rodadas": 99, "velocidade": "turbo", "som": 0, "voz": 0}, None)
    assert r["forma"] == "mesa" and r["ordem"] == "inversa" and r["inicio"] == 4 and r["mesa"] == 8
    assert r["fim"] == "rodadas" and r["rodadas"] == 20 and r["velocidade"] == "media"
    assert r["som"] is False and r["voz"] is False
    _, r = ps.validar_jogo("sequencia", _c(_itens(8)), {"rodadas": 1}, None)
    assert r["rodadas"] == 5


def test_inicio_maior_que_mesa():
    with pytest.raises(ps.ErroPandoo, match="A sequência não pode começar maior que a mesa."):
        ps.validar_jogo("sequencia", _c(_itens(8)), {"inicio": 4, "mesa": 3}, None)


def test_mesa_maior_que_figuras():
    with pytest.raises(ps.ErroPandoo, match="A mesa usa 6 figuras, mas o jogo tem só 4. "
                                           "Acrescente figuras ou diminua a mesa."):
        ps.validar_jogo("sequencia", _c(_itens(4)), {}, None)


def test_minimo_tres_figuras():
    with pytest.raises(ps.ErroPandoo, match="de 3 a 24"):
        ps.validar_jogo("sequencia", _c(_itens(2)), {"mesa": 3}, None)


def test_imagem_obrigatoria():
    itens = _itens(5) + [_it(6, imagem=None)]
    with pytest.raises(ps.ErroPandoo, match="a sequência de memória precisa de uma imagem"):
        ps.validar_jogo("sequencia", _c(itens), {}, None)


def test_palavra_opcional():
    itens = [_it(i, texto="") for i in range(1, 7)]
    ps.validar_jogo("sequencia", _c(itens), {}, None)


# --- conferência do resultado, medidas e listagem (Task 2) ------------------

IDS = [f"i{i}" for i in range(1, 9)]
R = {"ordem": "direta"}


def Dq(resultado, sequencia, tocados, ordem="direta", tamanho=None):
    return {"item_id": "", "texto": "", "resultado": resultado,
            "tamanho": len(sequencia) if tamanho is None else tamanho,
            "sequencia": sequencia, "tocados": tocados, "ordem": ordem}


def test_rodada_certa_direta():
    s = ["i1", "i2", "i3"]
    r = ps.calcular_resultado([Dq("conseguiu", s, list(s))], "sequencia", R, IDS)
    assert r["total_rodadas"] == 1 and r["acertos"] == 1
    assert r["detalhes"][0] == Dq("conseguiu", s, s)


def test_rodada_certa_inversa_tamanho_8():
    s = list(IDS)
    r = ps.calcular_resultado([Dq("conseguiu", s, s[::-1], "inversa")], "sequencia", {"ordem": "inversa"}, IDS)
    assert r["total_rodadas"] == 1 and r["acertos"] == 1


def test_rodada_errada():
    s = ["i1", "i2", "i3"]
    r = ps.calcular_resultado([Dq("treinar", s, ["i1", "i5"])], "sequencia", R, IDS)
    assert r["total_rodadas"] == 1 and r["acertos"] == 0 and r["a_treinar"] == 1


@pytest.mark.parametrize("d", [
    Dq("conseguiu", ["i1", "i2", "i3"], ["i1", "i2"]),
    Dq("treinar", ["i1", "i2", "i3"], ["i1", "i2", "i3"]),
    Dq("treinar", ["i1", "i2", "i3"], ["i2", "i1", "i3"]),
    Dq("conseguiu", ["i1", "i2", "i99"], ["i1", "i2", "i99"]),
    Dq("conseguiu", ["i1", "i1", "i2"], ["i1", "i1", "i2"]),
    Dq("conseguiu", ["i1"], ["i1"]),
    Dq("conseguiu", IDS + ["i9"], IDS + ["i9"]),
    Dq("conseguiu", ["i1", "i2", "i3"], ["i3", "i2", "i1"], "inversa"),
    Dq("treinar", ["i1", "i2", "i3"], ["i1", "i2", "i3", "i4"]),
    Dq("treinar", ["i1", "i2", "i3"], []),
    Dq("conseguiu", ["i1", "i2", "i3"], ["i1", "i2", "i3"], tamanho=4),
    Dq("treinar", ["i1", "i2", "i3"], ["i1", "i99"]),
])
def test_incoerentes_dao_400(d):
    with pytest.raises(ps.ErroPandoo, match="Resultado inválido."):
        ps.calcular_resultado([d], "sequencia", R, IDS)


def test_erro_no_primeiro_toque_e_inversa_treinar():
    s = ["i1", "i2", "i3"]
    r = ps.calcular_resultado([Dq("treinar", s, ["i5"])], "sequencia", R, IDS)
    assert r["a_treinar"] == 1
    r = ps.calcular_resultado([Dq("treinar", s, ["i3", "i5"], "inversa")], "sequencia", {"ordem": "inversa"}, IDS)
    assert r["a_treinar"] == 1
    r = ps.calcular_resultado([Dq("treinar", s, ["i1"], "inversa")], "sequencia", {"ordem": "inversa"}, IDS)
    assert r["a_treinar"] == 1


def test_tamanho_guardado_como_inteiro():
    s = ["i1", "i2", "i3"]
    r = ps.calcular_resultado([Dq("conseguiu", s, s, tamanho=3.0)], "sequencia", R, IDS)
    assert type(r["detalhes"][0]["tamanho"]) is int


def test_sem_ids_nada_vale():
    s = ["i1", "i2", "i3"]
    with pytest.raises(ps.ErroPandoo, match="Resultado inválido."):
        ps.calcular_resultado([Dq("conseguiu", s, s)], "sequencia", R)


def test_medidas():
    s2, s3, s4 = ["i1", "i2"], ["i1", "i2", "i3"], ["i1", "i2", "i3", "i4"]
    det = [Dq("conseguiu", s2, s2), Dq("conseguiu", s3, s3), Dq("treinar", s4, ["i1"]), Dq("treinar", s4, ["i2"])]
    assert ps.medidas_sequencia(det) == {"maior_sequencia": 3, "certas": 2, "erradas": 2, "ordem": "direta"}
    assert ps.medidas_sequencia(det[2:])["maior_sequencia"] == 0
    assert ps.medidas_sequencia([])["ordem"] == "direta"
    assert ps.medidas_sequencia([Dq("treinar", s2, ["i2"], "inversa")])["ordem"] == "inversa"


# --- rota ---

import db  # noqa: E402,F401
from conftest import autenticado  # noqa: E402
from factories import DuasClinicas  # noqa: E402
from modulos_service import definir_liberacao_admin  # noqa: E402


def test_rota_resultados(client, db_ctx):
    cen = DuasClinicas()
    definir_liberacao_admin(cen.org_a, "pandoo", True)
    c = autenticado(client, cen.prof_a1)
    r = c.post("/api/pandoo/jogos", json={"titulo": "Sequência", "modelo": "sequencia",
                                         "regras": {"mesa": 8}, "conteudo": _c(_itens(8))})
    assert r.status_code == 201, r.get_data(as_text=True)
    jogo = r.get_json()["id"]
    s = ["i1", "i2", "i3"]
    corpo = {"paciente_id": cen.paciente_a1, "exercicio_id": jogo}
    r = c.post("/api/pandoo/resultados", json={**corpo, "detalhes": [Dq("conseguiu", s, s), Dq("treinar", s, ["i2"])]})
    assert r.status_code == 201, r.get_data(as_text=True)
    assert r.get_json()["total_rodadas"] == 2
    r = c.post("/api/pandoo/resultados", json={**corpo, "detalhes": [Dq("conseguiu", s, ["i3"])]})
    assert r.status_code == 400
    dados = c.get(f"/api/pandoo/resultados?paciente_id={cen.paciente_a1}").get_json()
    assert dados["partidas"][0]["medidas"] == {"maior_sequencia": 3, "certas": 1, "erradas": 1, "ordem": "direta"}
    assert dados["por_jogo"] == []
