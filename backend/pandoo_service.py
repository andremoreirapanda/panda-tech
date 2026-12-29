"""
Pandoo (25/09/2026) — regras puras dos jogos: valida e normaliza o conteúdo
no formato único (v1), as regras de cada modelo e o resultado de uma partida.
Sem acesso a banco — as rotas ficam em blueprints/pandoo_bp.py.
"""
import json
import re
import unicodedata

from validacao_arquivo import validar_arquivo_base64, _decodificar_binario

MODELOS = {"roleta", "quiz", "memoria", "cruzadinha", "alvo", "sequencia"}
CENARIOS = {"bambu", "mar", "espaco", "clinica"}
TONS = {"claro", "escuro"}

MIN_ITENS, MAX_ITENS = 2, 24
MAX_TEXTO = 80
MAX_IMAGEM = 300 * 1024
MAX_AUDIO = 600 * 1024
MAX_CONTEUDO = 10 * 1024 * 1024
MAX_IMAGEM_CENARIO = 800 * 1024
MAX_RODADAS = 500
# Cruzadinha (29/10/2026): 2 a 10 figuras, até 12 letras, grade até 15×15.
LIMITES_ITENS = {"cruzadinha": (2, 10), "sequencia": (3, 24)}
MAX_LETRAS_CRUZADINHA = 12
MAX_GRADE = 15
ERRO_GRADE = "A arrumação da cruzadinha está desatualizada. Toque em 'Montar a cruzadinha' de novo."
FORMAS_CRUZADINHA = ("teclado", "letras", "figuras")

REGRAS_PADRAO = {
    "roleta": {"fim": "todas", "giros": 10, "mostrar_palavra": True, "som": True, "voz": True},
    # Pandoo fase 2 (30/09/2026): Quiz.
    "quiz": {"modo": "ouvir", "opcoes": 3, "fim": "todas", "perguntas": 10, "som": True, "voz": True},
    # Pandoo fase 2 (01/10/2026): Memória.
    # voz_virar (16/10/2026): fala a palavra a cada carta virada; desligada por padrão.
    "memoria": {"pares": "figura", "quantidade": 6, "som": True, "voz": True, "voz_virar": False},
    # Cruzadinha (29/10/2026): `grade` é a arrumação montada no editor e guardada.
    "cruzadinha": {"formas": ["teclado", "letras"], "primeira_letra": False, "som": True, "voz": True,
                   "voz_acertar": True, "grade": None},
    # "Toque só no alvo" (05/11/2026): sem chave `voz` — o comando é sempre falado.
    "alvo": {"alvo_item_id": None, "frase_inicio": "Toque só no", "fase_inicio": 1, "fase_fim": 3,
             "subir_sozinho": True, "figuras_por_fase": 20, "velocidade": "media", "som": True,
             # 07/11/2026: voz gravada da frase do comando (opcional; no lugar da voz do navegador).
             "frase_audio": None},
    # Sequência de memória (29/12/2026).
    "sequencia": {"forma": "mesa", "ordem": "direta", "inicio": 2, "mesa": 6, "fim": "erros",
                  "rodadas": 10, "velocidade": "media", "som": True, "voz": True},
}
FORMAS_SEQUENCIA = ("mesa", "escolher")
VELOCIDADES_SEQUENCIA = ("lenta", "media", "rapida")
VELOCIDADES_ALVO = ("lenta", "media", "rapida")
MAX_FRASE_ALVO = 40
NOME_MODELO = {"roleta": "a roleta", "quiz": "o quiz", "memoria": "a memória", "cruzadinha": "a cruzadinha", "alvo": "o jogo do alvo",
               "sequencia": "a sequência de memória"}
MAX_DISTRATORES = {"quiz": 3}
_EBML = b"\x1a\x45\xdf\xa3"  # WebM: o Chrome grava voz nesse formato


class ErroPandoo(ValueError):
    pass


def _bytes_b64(b64):
    return len(b64) * 3 // 4


def _eh_webm(b64):
    # Decodifica o valor INTEIRO com validate=True (revisão final): olhar só o
    # começo deixava passar aspas/HTML depois do cabeçalho — a mesma brecha
    # que a auditoria de 25/08 fechou em validacao_arquivo._decodificar_binario.
    binario = _decodificar_binario(b64)
    return binario is not None and binario[:4] == _EBML


def _midia(valor, tipo, limite, rotulo_limite, posicao):
    if valor in (None, ""):
        return None
    if not isinstance(valor, str):
        raise ErroPandoo(f"Item {posicao}: {tipo} inválida.")
    if _bytes_b64(valor) > limite:
        raise ErroPandoo(f"Item {posicao}: {tipo} passa de {rotulo_limite}.")
    categoria = "imagem" if tipo == "imagem" else "audio"
    ok, _ = validar_arquivo_base64(valor, categoria)
    if not ok and not (tipo == "áudio" and _eh_webm(valor)):
        raise ErroPandoo(f"Item {posicao}: o arquivo enviado não é um(a) {tipo} válido(a).")
    return valor


def _lado(bruto, posicao, exigir_imagem, modelo="roleta"):
    bruto = bruto if isinstance(bruto, dict) else {}
    texto = str(bruto.get("texto") or "").strip()[:MAX_TEXTO]
    imagem = _midia(bruto.get("imagem"), "imagem", MAX_IMAGEM, "300 KB", posicao)
    audio = _midia(bruto.get("audio"), "áudio", MAX_AUDIO, "600 KB", posicao)
    if exigir_imagem and not imagem:
        raise ErroPandoo(f"Item {posicao}: {NOME_MODELO.get(modelo, 'o jogo')} precisa de uma imagem em cada figura.")
    return {"texto": texto, "imagem": imagem, "audio": audio}


def _inteiro(valor, minimo, maximo, padrao):
    try:
        return max(minimo, min(maximo, int(valor)))
    except (TypeError, ValueError):
        return padrao


def _regras(modelo, regras):
    padrao = dict(REGRAS_PADRAO[modelo])
    regras = regras if isinstance(regras, dict) else {}
    if modelo == "quiz":
        if regras.get("modo") in ("ouvir", "ver"):
            padrao["modo"] = regras["modo"]
        opcoes = _inteiro(regras.get("opcoes"), 0, 99, None)
        if opcoes in (2, 3, 4):
            padrao["opcoes"] = opcoes
        if regras.get("fim") in ("todas", "perguntas"):
            padrao["fim"] = regras["fim"]
        padrao["perguntas"] = _inteiro(regras.get("perguntas", padrao["perguntas"]), 1, 100, padrao["perguntas"])
        for chave in ("som", "voz"):
            if chave in regras:
                padrao[chave] = bool(regras[chave])
        return padrao
    if modelo == "alvo":
        if regras.get("alvo_item_id") not in (None, ""):
            padrao["alvo_item_id"] = str(regras["alvo_item_id"]).strip()[:40] or None
        frase = " ".join(str(regras.get("frase_inicio") or "").split())[:MAX_FRASE_ALVO].strip()
        if frase:
            padrao["frase_inicio"] = frase
        padrao["fase_inicio"] = _inteiro(regras.get("fase_inicio", 1), 1, 3, 1)
        padrao["fase_fim"] = max(padrao["fase_inicio"], _inteiro(regras.get("fase_fim", 3), 1, 3, 3))
        padrao["figuras_por_fase"] = _inteiro(regras.get("figuras_por_fase", 20), 10, 60, 20)
        if regras.get("velocidade") in VELOCIDADES_ALVO:
            padrao["velocidade"] = regras["velocidade"]
        for chave in ("subir_sozinho", "som"):
            if chave in regras:
                padrao[chave] = bool(regras[chave])
        try:
            padrao["frase_audio"] = _midia(regras.get("frase_audio"), "áudio", MAX_AUDIO, "600 KB", 0)
        except ErroPandoo as erro:
            raise ErroPandoo("Frase do comando: " + str(erro).split(": ", 1)[1]) from None
        return padrao
    if modelo == "sequencia":
        if regras.get("forma") in FORMAS_SEQUENCIA:
            padrao["forma"] = regras["forma"]
        if regras.get("ordem") in ("direta", "inversa"):
            padrao["ordem"] = regras["ordem"]
        if regras.get("fim") in ("erros", "rodadas"):
            padrao["fim"] = regras["fim"]
        if regras.get("velocidade") in VELOCIDADES_SEQUENCIA:
            padrao["velocidade"] = regras["velocidade"]
        padrao["inicio"] = _inteiro(regras.get("inicio", padrao["inicio"]), 2, 4, padrao["inicio"])
        padrao["mesa"] = _inteiro(regras.get("mesa", padrao["mesa"]), 3, 8, padrao["mesa"])
        padrao["rodadas"] = _inteiro(regras.get("rodadas", padrao["rodadas"]), 5, 20, padrao["rodadas"])
        for chave in ("som", "voz"):
            if chave in regras:
                padrao[chave] = bool(regras[chave])
        return padrao
    if modelo == "cruzadinha":
        formas = regras.get("formas")
        if isinstance(formas, list) and any(f in FORMAS_CRUZADINHA for f in formas if isinstance(f, str)):
            padrao["formas"] = [f for f in FORMAS_CRUZADINHA if f in formas]
        for chave in ("primeira_letra", "som", "voz", "voz_acertar"):
            if chave in regras:
                padrao[chave] = bool(regras[chave])
        padrao["grade"] = regras.get("grade")  # conferida depois, junto com os itens
        return padrao
    if modelo == "memoria":
        if regras.get("pares") in ("figura", "palavra"):
            padrao["pares"] = regras["pares"]
        quantidade = _inteiro(regras.get("quantidade"), 0, 99, None)
        if quantidade in (3, 4, 6, 8, 10):
            padrao["quantidade"] = quantidade
        for chave in ("som", "voz", "voz_virar"):
            if chave in regras:
                padrao[chave] = bool(regras[chave])
        return padrao
    if regras.get("fim") in ("todas", "giros"):
        padrao["fim"] = regras["fim"]
    try:
        padrao["giros"] = max(1, min(100, int(regras.get("giros", padrao["giros"]))))
    except (TypeError, ValueError):
        pass
    for chave in ("mostrar_palavra", "som", "voz"):
        if chave in regras:
            padrao[chave] = bool(regras[chave])
    return padrao


def _normalizar_palavra(texto):
    """Igual ao normalizarPalavra do front: sem acento, sem caixa, sem espaços nas pontas."""
    nfd = unicodedata.normalize("NFD", str(texto or ""))
    return "".join(c for c in nfd if not unicodedata.combining(c)).strip().lower()


def _sem_acento_maiuscula(texto):
    nfd = unicodedata.normalize("NFD", str(texto or ""))
    return "".join(c for c in nfd if not unicodedata.combining(c)).upper()


def casas_da_palavra(texto):
    """Casas da palavra na cruzadinha: (letra sem acento em maiúscula, fixa).
    Hífen e espaço são casas fixas, que a criança não preenche."""
    return [(c, c in "- ") for c in _sem_acento_maiuscula(texto)]


def _checar_palavra_cruzadinha(texto, posicao):
    if not re.fullmatch(r"[A-Z]+([ -][A-Z]+)*", _sem_acento_maiuscula(texto)):
        raise ErroPandoo(f"Item {posicao}: use só letras, hífen e espaço na palavra da cruzadinha.")
    letras = sum(1 for _, fixa in casas_da_palavra(texto) if not fixa)
    if not (2 <= letras <= MAX_LETRAS_CRUZADINHA):
        raise ErroPandoo(f"Item {posicao}: a palavra da cruzadinha precisa ter de 2 a {MAX_LETRAS_CRUZADINHA} letras.")


def _inteiro_exato(valor):
    return valor if isinstance(valor, int) and not isinstance(valor, bool) else None


def _checar_grade(grade, itens):
    """A grade guardada precisa bater com os itens: cada um uma vez, dentro dos
    limites, mesma letra nos cruzamentos e nenhum cruzamento em hífen/espaço."""
    if not isinstance(grade, dict) or not isinstance(grade.get("palavras"), list):
        raise ErroPandoo(ERRO_GRADE)
    linhas, colunas = _inteiro_exato(grade.get("linhas")), _inteiro_exato(grade.get("colunas"))
    if not linhas or not colunas or not (1 <= linhas <= MAX_GRADE) or not (1 <= colunas <= MAX_GRADE):
        raise ErroPandoo(ERRO_GRADE)
    textos = {item["id"]: item["pergunta"]["texto"] for item in itens}
    vistos, casas = set(), {}
    for p in grade["palavras"]:
        if not isinstance(p, dict):
            raise ErroPandoo(ERRO_GRADE)
        item_id, linha, coluna, direcao = p.get("item_id"), _inteiro_exato(p.get("linha")), _inteiro_exato(p.get("coluna")), p.get("direcao")
        if item_id not in textos or item_id in vistos or direcao not in ("h", "v") or linha is None or coluna is None:
            raise ErroPandoo(ERRO_GRADE)
        vistos.add(item_id)
        for k, (letra, fixa) in enumerate(casas_da_palavra(textos[item_id])):
            pos = (linha + (k if direcao == "v" else 0), coluna + (k if direcao == "h" else 0))
            if not (0 <= pos[0] < linhas and 0 <= pos[1] < colunas):
                raise ErroPandoo(ERRO_GRADE)
            if pos in casas:
                outra_letra, outra_fixa, outra_direcao = casas[pos]
                if fixa or outra_fixa or outra_letra != letra or outra_direcao == direcao:
                    raise ErroPandoo(ERRO_GRADE)
            casas[pos] = (letra, fixa, direcao)
    if vistos != set(textos):
        raise ErroPandoo(ERRO_GRADE)
    # Revisão final (29/10/2026): nenhuma palavra encosta em outra. Toda
    # sequência de 2+ casas ocupadas numa linha ou coluna precisa ser
    # exatamente uma palavra (senão "GATOS" + "PATO" viram "GATOSPATO").
    comecos = {(p["linha"], p["coluna"], p["direcao"]): len(casas_da_palavra(textos[p["item_id"]])) for p in grade["palavras"]}
    for (dl, dc, direcao) in ((0, 1, "h"), (1, 0, "v")):
        for (l, c) in casas:
            if (l - dl, c - dc) in casas:
                continue
            n = 0
            while (l + dl * n, c + dc * n) in casas:
                n += 1
            if n >= 2 and comecos.get((l, c, direcao)) != n:
                raise ErroPandoo(ERRO_GRADE)


def _checar_opcoes_quiz(itens, modo):
    """Revisão final (30/09/2026): toda pergunta precisa de pelo menos uma opção
    errada com palavra diferente da certa (senão ela teria 1 opção só)."""
    for posicao, item in enumerate(itens, start=1):
        propria = _normalizar_palavra(item["pergunta"]["texto"])
        outros = [o for o in itens if o is not item]
        if modo == "ver":
            candidatas = list(item["distratores"]) + [o["pergunta"]["texto"] for o in outros]
            ok = any(_normalizar_palavra(c) and _normalizar_palavra(c) != propria for c in candidatas)
        else:
            ok = any(not propria or not _normalizar_palavra(o["pergunta"]["texto"])
                     or _normalizar_palavra(o["pergunta"]["texto"]) != propria for o in outros)
        if not ok:
            raise ErroPandoo(f"Item {posicao}: o quiz precisa de pelo menos 2 palavras diferentes "
                             "para ter opções erradas.")


def validar_jogo(modelo, conteudo, regras, cenario):
    if modelo not in MODELOS:
        raise ErroPandoo("Esse modelo de jogo ainda não existe.")
    if cenario is not None and cenario not in CENARIOS:
        raise ErroPandoo("Cenário inválido.")
    if not isinstance(conteudo, dict) or conteudo.get("versao") != 1:
        raise ErroPandoo("Conteúdo em versão desconhecida.")
    itens = conteudo.get("itens")
    minimo, maximo = LIMITES_ITENS.get(modelo, (MIN_ITENS, MAX_ITENS))
    if not isinstance(itens, list) or not (minimo <= len(itens) <= maximo):
        if modelo == "cruzadinha":
            raise ErroPandoo(f"A cruzadinha precisa ter de {minimo} a {maximo} figuras.")
        raise ErroPandoo(f"O jogo precisa ter de {minimo} a {maximo} itens.")
    regras_norm = _regras(modelo, regras)
    normalizados, ids = [], set()
    for posicao, bruto in enumerate(itens, start=1):
        bruto = bruto if isinstance(bruto, dict) else {}
        item_id = str(bruto.get("id") or "").strip()[:40]
        if not item_id:
            raise ErroPandoo(f"Item {posicao}: sem identificador.")
        if item_id in ids:
            raise ErroPandoo(f"Item {posicao}: identificador repetido.")
        ids.add(item_id)
        distratores = bruto.get("distratores") if isinstance(bruto.get("distratores"), list) else []
        pergunta = _lado(bruto.get("pergunta"), posicao, exigir_imagem=(modelo in ("roleta", "quiz", "memoria", "cruzadinha", "alvo", "sequencia")), modelo=modelo)
        if modelo == "quiz" and not pergunta["texto"]:
            if regras_norm["modo"] == "ver":
                raise ErroPandoo(f"Item {posicao}: o quiz precisa da palavra de cada figura no modo "
                                 "'Ver a figura e achar a palavra'.")
            if not regras_norm["voz"]:
                raise ErroPandoo(f"Item {posicao}: o quiz precisa da palavra de cada figura quando a leitura "
                                 "em voz alta está desligada.")
            if not pergunta["audio"]:
                raise ErroPandoo(f"Item {posicao}: o quiz precisa da palavra ou a voz de cada figura no modo "
                                 "'Ouvir e achar a figura'.")
        if modelo == "cruzadinha":
            pergunta["texto"] = " ".join(pergunta["texto"].split())
            if not pergunta["texto"]:
                raise ErroPandoo(f"Item {posicao}: a cruzadinha precisa da palavra de cada figura.")
            _checar_palavra_cruzadinha(pergunta["texto"], posicao)
        if modelo == "memoria" and regras_norm["pares"] == "palavra" and not pergunta["texto"]:
            raise ErroPandoo(f"Item {posicao}: a memória precisa da palavra de cada figura no tipo "
                             "'Figura + palavra'.")
        normalizados.append({
            "id": item_id,
            "pergunta": pergunta,
            "resposta": _lado(bruto.get("resposta"), posicao, exigir_imagem=False),
            # Só texto não vazio; o limite vale depois de limpar (01/10/2026).
            # Modelo sem opções erradas próprias (ex.: roleta) não guarda nenhuma.
            "distratores": [d.strip()[:MAX_TEXTO] for d in distratores
                            if isinstance(d, str) and d.strip()][:MAX_DISTRATORES.get(modelo, 0)],
            "grupo": (str(bruto["grupo"]).strip()[:MAX_TEXTO] or None) if bruto.get("grupo") else None,
        })
    if modelo == "quiz":
        _checar_opcoes_quiz(normalizados, regras_norm["modo"])
    if modelo == "cruzadinha":
        vistas = set()
        for posicao, item in enumerate(normalizados, start=1):
            palavra = _normalizar_palavra(item["pergunta"]["texto"])
            if palavra in vistas:
                raise ErroPandoo(f"Item {posicao}: a palavra repete a de outra figura.")
            vistas.add(palavra)
        _checar_grade(regras_norm["grade"], normalizados)
    if modelo == "sequencia":
        if regras_norm["mesa"] > len(normalizados):
            raise ErroPandoo(f"A mesa usa {regras_norm['mesa']} figuras, mas o jogo tem só {len(normalizados)}. "
                             "Acrescente figuras ou diminua a mesa.")
        if regras_norm["inicio"] > regras_norm["mesa"]:
            raise ErroPandoo("A sequência não pode começar maior que a mesa.")
    if modelo == "alvo":
        posicoes = {it["id"]: (pos, it) for pos, it in enumerate(normalizados, start=1)}
        if regras_norm["alvo_item_id"] not in posicoes:
            raise ErroPandoo("Escolha qual figura é o alvo.")
        pos, alvo = posicoes[regras_norm["alvo_item_id"]]
        if not alvo["pergunta"]["texto"] and not alvo["pergunta"]["audio"]:
            raise ErroPandoo(f"Item {pos}: o alvo precisa da palavra ou a voz, porque ela é dita no começo do jogo.")
    if modelo == "memoria" and regras_norm["pares"] == "palavra":
        # Duas cartas "Gato" iguais confundiriam a criança.
        vistas = set()
        for posicao, item in enumerate(normalizados, start=1):
            palavra = _normalizar_palavra(item["pergunta"]["texto"])
            if palavra in vistas:
                raise ErroPandoo(f"Item {posicao}: a palavra repete a de outra figura — no tipo "
                                 "'Figura + palavra' as palavras precisam ser diferentes.")
            vistas.add(palavra)
    resultado = {"versao": 1, "itens": normalizados}
    if len(json.dumps(resultado)) > MAX_CONTEUDO:
        raise ErroPandoo("O jogo ficou pesado demais (limite de 10 MB). Use imagens e áudios menores ou menos itens.")
    return resultado, regras_norm


def _detalhe_alvo(d, limpo, alvo_id):
    """"Toque só no alvo" (05/11/2026): confere o detalhe pelo alvo do jogo —
    o navegador não decide o que era alvo nem o resultado."""
    tocou, fase = d.get("tocou"), d.get("fase")
    if not isinstance(tocou, bool) or isinstance(fase, bool) or fase not in (1, 2, 3):
        raise ErroPandoo("Resultado inválido.")
    alvo = limpo["item_id"] == alvo_id
    if d.get("alvo") is not None and d.get("alvo") is not alvo:
        raise ErroPandoo("Resultado inválido.")
    if limpo["resultado"] != ("conseguiu" if alvo == tocou else "treinar"):
        raise ErroPandoo("Resultado inválido.")
    limpo.update({"alvo": alvo, "tocou": tocou, "fase": fase})
    if alvo and tocou:
        tempo = _inteiro(d.get("tempo_ms"), 0, 10000, None)
        if tempo is not None:
            limpo["tempo_ms"] = tempo
    return limpo


def _lista_de_ids(valor):
    if not isinstance(valor, list) or not all(isinstance(i, str) for i in valor):
        raise ErroPandoo("Resultado inválido.")
    return valor


def _detalhe_sequencia(d, limpo, regras, ids):
    """"Sequência de memória" (29/12/2026): o servidor confere a rodada pelas
    figuras e pela ordem do jogo; o navegador não decide o resultado."""
    ordem_jogo = (regras or {}).get("ordem")
    ordem_jogo = ordem_jogo if ordem_jogo in ("direta", "inversa") else "direta"
    sequencia, tocados = _lista_de_ids(d.get("sequencia")), _lista_de_ids(d.get("tocados"))
    tamanho = d.get("tamanho")
    if (isinstance(tamanho, bool) or tamanho != len(sequencia) or not 2 <= len(sequencia) <= 8
            or d.get("ordem") != ordem_jogo or len(set(sequencia)) != len(sequencia)
            or not set(sequencia) <= set(ids or []) or not set(tocados) <= set(ids or [])
            or not 1 <= len(tocados) <= len(sequencia)):
        raise ErroPandoo("Resultado inválido.")
    esperado = sequencia[::-1] if ordem_jogo == "inversa" else sequencia
    if limpo["resultado"] == "conseguiu":
        coerente = tocados == esperado
    else:
        coerente = tocados[:-1] == esperado[:len(tocados) - 1] and tocados[-1] != esperado[len(tocados) - 1]
    if not coerente:
        raise ErroPandoo("Resultado inválido.")
    limpo.update({"item_id": "", "texto": "", "tamanho": len(sequencia), "sequencia": sequencia,
                  "tocados": tocados, "ordem": ordem_jogo})
    return limpo


def calcular_resultado(detalhes, modelo="roleta", regras=None, ids_itens=None):
    if not isinstance(detalhes, list) or len(detalhes) > MAX_RODADAS:
        raise ErroPandoo("Resultado inválido.")
    alvo_id = str((regras or {}).get("alvo_item_id") or "")[:40]
    limpos = []
    for d in detalhes:
        if not isinstance(d, dict) or d.get("resultado") not in ("conseguiu", "treinar"):
            raise ErroPandoo("Resultado inválido.")
        limpo = {"item_id": str(d.get("item_id") or "")[:40], "texto": str(d.get("texto") or "")[:MAX_TEXTO],
                 "resultado": d["resultado"]}
        if modelo == "alvo":
            limpo = _detalhe_alvo(d, limpo, alvo_id)
        elif modelo == "sequencia":
            limpo = _detalhe_sequencia(d, limpo, regras, ids_itens)
        limpos.append(limpo)
    acertos = sum(1 for d in limpos if d["resultado"] == "conseguiu")
    # No alvo, figura que só passou não é jogada: conta quantas foram tocadas
    # (a missão e o "um jogo por dia" olham total_rodadas > 0).
    rodadas = sum(1 for d in limpos if d["tocou"]) if modelo == "alvo" else len(limpos)
    return {"total_rodadas": rodadas, "acertos": acertos, "a_treinar": len(limpos) - acertos, "detalhes": limpos}


def medidas_alvo(detalhes):
    """Medidas da ficha para uma partida do "Toque só no alvo" (espelho de
    alvo_core.medidasAlvo). Usa só o que foi gravado na partida."""
    alvos = [d for d in detalhes if d.get("alvo")]
    tocados = [d for d in alvos if d.get("tocou")]
    tempos = [d["tempo_ms"] for d in tocados if isinstance(d.get("tempo_ms"), int)]
    return {
        "alvos_tocados": len(tocados),
        "alvos_total": len(alvos),
        "alvos_perdidos": len(alvos) - len(tocados),
        "toques_errados": sum(1 for d in detalhes if not d.get("alvo") and d.get("tocou")),
        "tempo_medio_ms": round(sum(tempos) / len(tempos)) if tempos else None,
        "fase_alcancada": max((d.get("fase") or 1 for d in detalhes), default=1),
    }


def medidas_sequencia(detalhes):
    """Medidas da ficha para uma partida da "Sequência de memória"."""
    certas = [d for d in detalhes if d.get("resultado") == "conseguiu"]
    return {
        "maior_sequencia": max((d.get("tamanho") or 0 for d in certas), default=0),
        "certas": len(certas),
        "erradas": len(detalhes) - len(certas),
        "ordem": (detalhes[0].get("ordem") if detalhes else None) or "direta",
    }


def imagem_cenario_valida(b64):
    if not isinstance(b64, str) or not b64 or _bytes_b64(b64) > MAX_IMAGEM_CENARIO:
        return False
    return validar_arquivo_base64(b64, "imagem")[0]
