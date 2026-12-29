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
