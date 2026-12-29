# Pandoo — Sequência de memória: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** novo modelo do Pandoo `sequencia` ("Sequência de memória", 🔢): a criança vê uma sequência de figuras e a repete tocando nelas, em duas formas (mesa fixa / mostrar e escolher), com ordem direta ou inversa e fim por "duas chances" ou "N rodadas".

**Architecture:** igual ao "Toque só no alvo": validação e conferência do resultado em `backend/pandoo_service.py`; regras puras da partida em `frontend/js/pandoo/sequencia_core.js` (testadas no Node); o jogo em `frontend/js/pandoo/jogos/sequencia.js` só desenha e trata toques, usando o palco comum; editor em `views/pandoo.js`; ficha em `views/jornada.js`. Sem migração.

**Tech Stack:** Flask/Python 3.11 + pytest; JS puro (sem framework) + `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-29-pandoo-sequencia-memoria-design.md` (prévia aprovada: artifact "Prévia Sequência de memória Pandoo", 29/12/2026).

## Global Constraints

- Código do modelo `sequencia`; nome "Sequência de memória"; ícone 🔢; `NOME_MODELO["sequencia"] = "a sequência de memória"`.
- `REGRAS_PADRAO["sequencia"] = {"forma": "mesa", "ordem": "direta", "inicio": 2, "mesa": 6, "fim": "erros", "rodadas": 10, "velocidade": "media", "som": True, "voz": True}`.
- Faixas: `forma` mesa/escolher; `ordem` direta/inversa; `fim` erros/rodadas; `velocidade` lenta/media/rapida; `inicio` 2–4; `mesa` 3–8; `rodadas` 5–20. Inválido cai no padrão.
- Figuras: 3 a 24 (`LIMITES_ITENS["sequencia"] = (3, 24)`), imagem obrigatória em todas; palavra e voz opcionais.
- Mensagens 400 exatas: "A mesa usa N figuras, mas o jogo tem só M. Acrescente figuras ou diminua a mesa." e "A sequência não pode começar maior que a mesa."; resultado incoerente → "Resultado inválido.".
- Tempos por figura: lenta 1500 ms, média 1000 ms, rápida 700 ms; intervalo 300 ms; fala começa junto com a figura (sem `ATRASO_VOZ_MS`), e a próxima espera a fala até no máximo 3000 ms.
- Textos do palco: "Olhe com atenção!", "Agora é a sua vez!", "Agora de trás para frente!"; resumo "Você lembrou uma sequência de N figuras!" / "Você lembrou todas!" / "Você treinou sequências hoje!"; aviso sem rodada "Para valer, a criança precisa responder pelo menos uma sequência.". Nada de "perdeu" nem promessa de tratamento.
- Linha da ficha: "🔢 Maior sequência: N · certas X · erradas Y" + " · de trás para frente" quando `ordem == "inversa"`.
- Testes no Windows: `cd backend && PYTHONUTF8=1 ENCANTO_SECRET=teste-local FLASK_DEBUG=1 venv/Scripts/python.exe -m pytest -q`; front: `node --test frontend/tests/*.test.js`.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Branch: continuar no `spec-pandoo-sequencia` (já tem a spec e este plano), um PR só no fim.

## Review Focus

1. **Jogo com 3–5 figuras e a mesa padrão 6**: o editor baixa a mesa (e o "Começar com") sozinho; salvar nunca dá 400 com o padrão. → teste no Task 3 (`problemasDoConteudo`) e conferência manual no Task 5.
2. **"Finalizar jogo" durante a exibição ou no meio da resposta**: a rodada em andamento não vira detalhe, os timers param e nada fica falando. → teste de `houveJogadaSequencia([])` no Task 3 + verificação no navegador no Task 6.
3. **Toques fora de hora** (durante a exibição, dois toques rápidos, toque depois do erro): ignorados; um só detalhe por rodada. → `tocarSequencia` depois de completo/errado devolve `null` (Task 3).
4. **Figura sem palavra nem voz, ou voz gravada longa**: a exibição não trava (sem fala = só o tempo da velocidade; fala longa = no máximo 3 s). → verificação no Task 6.
5. **Forma "escolher" com mesa = número de figuras e sequência do tamanho da mesa, em ordem inversa**: a mesa é exatamente as figuras da sequência, embaralhada; o servidor aceita o detalhe. → teste no Task 2 (inversa, tamanho 8) e no Task 3 (`rodadaSequencia`).

---

### Task 1: Backend — regras e validação do modelo

**Files:**
- Modify: `backend/pandoo_service.py` (`MODELOS`, `LIMITES_ITENS`, `REGRAS_PADRAO`, `NOME_MODELO`, novas constantes `FORMAS_SEQUENCIA`, `VELOCIDADES_SEQUENCIA`, ramo `sequencia` em `_regras`, lista de `exigir_imagem` e checagens em `validar_jogo`)
- Test: `backend/tests/test_pandoo_sequencia.py` (novo; mesmos helpers `_c`/`_it`/`PNG` de `test_pandoo_alvo.py`)

**Interfaces:**
- Produces: `validar_jogo("sequencia", conteudo, regras, cenario) -> (conteudo_norm, regras_norm)` com as regras normalizadas da seção Global Constraints.

- [ ] **Step 1: Testes que falham**
  - `test_regras_padrao`: 3 figuras + `{"mesa": 3}` → regras = padrão com `mesa == 3`.
  - `test_normalizacao`: 8 figuras + `{"forma": "x", "ordem": "inversa", "inicio": 9, "mesa": 99, "fim": "rodadas", "rodadas": 99, "velocidade": "turbo", "som": 0, "voz": 0}` → `forma "mesa"`, `ordem "inversa"`, `inicio 4`, `mesa 8`, `fim "rodadas"`, `rodadas 20`, `velocidade "media"`, `som False`, `voz False`; `{"rodadas": 1}` → `rodadas 5`.
  - `test_inicio_maior_que_mesa`: 8 figuras + `{"inicio": 4, "mesa": 3}` → `ErroPandoo` "A sequência não pode começar maior que a mesa."
  - `test_mesa_maior_que_figuras`: 4 figuras, padrão (mesa 6) → `ErroPandoo` com "A mesa usa 6 figuras, mas o jogo tem só 4. Acrescente figuras ou diminua a mesa."
  - `test_minimo_tres_figuras`: 2 figuras → `ErroPandoo` ("de 3 a 24").
  - `test_imagem_obrigatoria`: figura sem imagem → `ErroPandoo` com "a sequência de memória precisa de uma imagem".
  - `test_palavra_opcional`: figuras com `texto=""` e sem áudio → aceito.
- [ ] **Step 2:** rodar `pytest tests/test_pandoo_sequencia.py -q` → FAIL ("Esse modelo de jogo ainda não existe").
- [ ] **Step 3:** implementar. `_regras` usa `_inteiro` para `inicio`/`mesa`/`rodadas` e `bool` para `som`/`voz` (padrão do Quiz). As duas checagens de mesa ficam em `validar_jogo` depois de contar os itens (mesa > itens primeiro, depois início > mesa).
- [ ] **Step 4:** rodar o arquivo → PASS; rodar `tests/test_pandoo_*.py` inteiro → PASS.
- [ ] **Step 5:** commit "Pandoo Sequência: regras e validação do modelo".

### Task 2: Backend — conferência do resultado, medidas e listagem

**Files:**
- Modify: `backend/pandoo_service.py` (`_detalhe_sequencia`, `calcular_resultado`, `medidas_sequencia`)
- Modify: `backend/blueprints/pandoo_bp.py` (POST `/pandoo/resultados`: passar os ids das figuras; GET `/pandoo/resultados`: `medidas` para `sequencia`, fora do "por figura")
- Test: `backend/tests/test_pandoo_sequencia.py`

**Interfaces:**
- Produces: `calcular_resultado(detalhes, modelo="roleta", regras=None, ids_itens=None) -> dict` (parâmetro novo opcional; outros modelos ignoram). Para `sequencia`, cada detalhe limpo = `{"item_id": "", "texto": "", "resultado", "tamanho", "sequencia", "tocados", "ordem"}`; `total_rodadas = len(detalhes)`.
- Produces: `medidas_sequencia(detalhes) -> {"maior_sequencia": int, "certas": int, "erradas": int, "ordem": "direta"|"inversa"}` (`ordem` do 1º detalhe; `"direta"` sem detalhes).

- [ ] **Step 1: Testes que falham** (`R = {"ordem": "direta"}`, `IDS = ["i1".."i8"]`)
  - `test_rodada_certa_direta`: `sequencia ["i1","i2","i3"]`, `tocados` iguais, `conseguiu` → aceito, `total_rodadas == 1`, `acertos == 1`.
  - `test_rodada_certa_inversa_tamanho_8`: `ordem "inversa"` nas regras e no detalhe, 8 ids, `tocados` invertidos → aceito.
  - `test_rodada_errada`: `tocados ["i1","i5"]` para `["i1","i2","i3"]`, `treinar` → aceito.
  - `test_incoerentes_dao_400` (parametrizado): `conseguiu` com tocados incompletos; `treinar` com tocados certos; `treinar` com erro antes do último; id fora de `IDS`; figura repetida na sequência; tamanho 1 e 9; `ordem` do detalhe diferente da das regras; `tocados` maior que o tamanho; `tocados` vazio → todos `ErroPandoo("Resultado inválido.")`.
  - `test_medidas`: detalhes 2✔, 3✔, 4✖, 4✖ → `{"maior_sequencia": 3, "certas": 2, "erradas": 2, "ordem": "direta"}`; sem acerto → `maior_sequencia 0`.
  - `test_rota_resultados` (cliente de teste, como nos testes de rota do alvo): salvar partida de `sequencia` → 201/200; GET de resultados do paciente traz `medidas` na partida e o jogo **não** aparece no agrupamento "por figura".
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar `_detalhe_sequencia(d, limpo, regras, ids)` no padrão de `_detalhe_alvo`; regra de coerência da spec §3 (esperado = sequência ou invertida; `conseguiu` ⇔ `tocados == esperado`; `treinar` ⇔ `tocados[:-1] == esperado[:len-1]` e último diferente). Na rota, `ids = [it["id"] for it in json.loads(jogo["conteudo_json"])["itens"]]`. `pandoo_bp` importa `medidas_sequencia`.
- [ ] **Step 4:** rodar o arquivo e `tests/test_pandoo_*.py` → PASS.
- [ ] **Step 5:** commit "Pandoo Sequência: resultado conferido no servidor e medidas da ficha".

### Task 3: Front — regras puras (`sequencia_core.js`) e limites

**Files:**
- Create: `frontend/js/pandoo/sequencia_core.js` (cabeçalho e `module.exports` no padrão de `alvo_core.js`)
- Modify: `frontend/js/pandoo/pandoo_core.js` (`limitesDoModelo("sequencia")` → mín. 3; `problemasDoConteudo`: `sequencia` exige imagem e as duas checagens de mesa, com as mesmas mensagens do backend)
- Test: `frontend/tests/pandoo_sequencia.test.js` (gerador `semente` igual ao de `pandoo_alvo.test.js`)

**Interfaces (Produces, todas puras; `aleatorio = Math.random` por padrão):**
- `TEMPOS_SEQUENCIA = {lenta: 1500, media: 1000, rapida: 700}`, `INTERVALO_SEQUENCIA_MS = 300`, `ESPERA_FALA_MAX_MS = 3000`, `AVISO_SEM_RODADA_SEQUENCIA` (texto da Global Constraints).
- `estadoInicialSequencia(itens, regras, aleatorio) -> {tamanho, errosNoTamanho: 0, rodadas: 0, mesaFixa: item[]|null, terminou: false, todas: false}` — `mesaFixa` só na forma `mesa` (`regras.mesa` figuras sorteadas, ordem = posições).
- `rodadaSequencia(estado, itens, regras, aleatorio) -> {sequencia: string[], mesa: item[]}` — forma `mesa`: sequência sorteada da `mesaFixa`, `mesa = estado.mesaFixa`; forma `escolher`: sequência sorteada de `itens`, mesa = sequência + outras até `regras.mesa`, embaralhada.
- `esperadoSequencia(sequencia, ordem) -> string[]`.
- `tocarSequencia(esperado, tocados, id) -> "certo"|"completo"|"errado"|null` (null quando a rodada já acabou).
- `detalheSequencia(sequencia, tocados, ordem) -> {resultado, tamanho, sequencia, tocados, ordem}` (o `extra` do `palco.registrar`).
- `proximoEstadoSequencia(estado, acertou, regras) -> estado` (novo objeto; regras da spec §2 "Tamanho da próxima sequência").
- `houveJogadaSequencia(detalhes) -> boolean`; `medidasSequencia(detalhes)` (espelho do backend); `tituloResumoSequencia(medidas, todas) -> string`; `textoMedidasSequencia(medidas) -> string` (linha da ficha); `colunasMesaSequencia(n) -> número` (3→3, 4→2, 5→3, 6→3, 7→4, 8→4).

- [ ] **Step 1: Testes que falham**
  - mesa fixa: `estadoInicialSequencia` (forma mesa, 8 itens, mesa 5) → 5 figuras distintas; 20 `rodadaSequencia` seguidas usam sempre a mesma `mesa` e sequências do tamanho do estado, sem repetir id.
  - escolher: mesa com `regras.mesa` figuras, contém toda a sequência, sem repetir; com 6 itens, mesa 6 e tamanho 6 → mesa = as 6 da sequência.
  - `esperadoSequencia(["a","b","c"], "inversa")` → `["c","b","a"]`.
  - `tocarSequencia`: certo, completo, errado, e `null` depois de completo e depois de errado.
  - progressão `erros`: acerto → +1; erro → mesmo tamanho; 2º erro seguido no tamanho → `terminou`; acerto zera `errosNoTamanho`; acerto no tamanho = mesa → `terminou` e `todas`.
  - progressão `rodadas` (rodadas 5, início 2, mesa 3): acerto não passa de 3; erro não desce de 2; `terminou` exatamente na 5ª.
  - `medidasSequencia` e `textoMedidasSequencia` com e sem inversa; `tituloResumoSequencia` nos três casos; `houveJogadaSequencia([])` → false.
  - `problemasDoConteudo("sequencia", …)`: 4 figuras com mesa 6 → contém a mensagem da mesa; 2 figuras → mensagem de 3 a 24.
- [ ] **Step 2:** `node --test frontend/tests/pandoo_sequencia.test.js` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `node --test frontend/tests/*.test.js` → PASS (todos).
- [ ] **Step 5:** commit "Pandoo Sequência: regras puras da partida".

### Task 4: Front — o jogo no palco

**Files:**
- Create: `frontend/js/pandoo/jogos/sequencia.js`
- Modify: `frontend/index.html` (`sequencia_core.js` logo depois de `alvo_core.js`; `jogos/sequencia.js` depois de `jogos/alvo.js`)
- Modify: `frontend/css/pandoo.css` (classes com prefixo `.pds-`: mesa, figura, acesa, certa, dica, errada/balança, figura sozinha, bolinhas de progresso; animações desligadas com `prefers-reduced-motion`)

**Interfaces:**
- Consumes: tudo do Task 3; `palco.area`, `palco.registrar(item, resultado, {comemorar, extra})`, `palco.atualizarPlacar({progresso, estrelas})`, `palco.finalizar({encerradoAntes})`, `palco.aoEncerrar(fn)`, `palco.encerrado`, `PandooSom` (fala do item sem atraso: `falarItem(item, {atrasoMs: 0})` ou equivalente que avise o fim da fala), `_imgItemPandoo`.
- Produces: `registrarJogo("sequencia", {nome: "Sequência de memória", icone: "🔢", rotuloRodada: ["sequência", "sequências"], avisoSemRodada: AVISO_SEM_RODADA_SEQUENCIA, requisitos: (c, r) => problemasDoConteudo("sequencia", c, r), houveJogada: houveJogadaSequencia, resumo, iniciar})`.

- [ ] **Step 1:** implementar a partida conforme a spec §2 e a prévia aprovada: "Olhe com atenção!" → exibição (mesa acende / figura sozinha no meio com bolinhas) → texto da vez → toques. Cada rodada vira **um** `palco.registrar({id: "", pergunta: {texto: ""}}, resultado, {comemorar: resultado === "conseguiu", extra: detalheSequencia(...)})`. Toques desligados fora da vez; todos os timers num `Set` limpo em `palco.aoEncerrar`. Fim → `palco.finalizar({encerradoAntes: false})`. Placar: progresso "Sequência de N" (+ " · rodada X/N" no modo rodadas).
- [ ] **Step 2:** `node --check frontend/js/pandoo/jogos/sequencia.js` e `node --test frontend/tests/*.test.js` → sem erro.
- [ ] **Step 3:** commit "Pandoo Sequência: jogo no palco".

### Task 5: Front — editor e ficha do paciente

**Files:**
- Modify: `frontend/js/views/pandoo.js` (`MODELOS_PANDOO_EDITOR`: `{codigo: "sequencia", nome: "Sequência de memória", icone: "🔢", pronto: true}` antes dos `pronto: false`; painel em `renderRegras`; `lerRegras`; dica das figuras "3. … De 3 a 24 figuras, todas com imagem. A palavra ou a sua voz é dita quando a figura aparece (opcional)."; ajuste automático da mesa/início quando o número de figuras muda)
- Modify: `frontend/js/views/jornada.js` (linha da partida: `p.medidas` de `sequencia` usa `textoMedidasSequencia`, a do alvo continua `textoMedidasAlvo` — decidir pelo `p.modelo`)

**Interfaces:**
- Consumes: `REGRAS_PADRAO` do backend (via o padrão do editor), `textoMedidasSequencia` (Task 3), `limitesDoModelo`.

- [ ] **Step 1:** painel de regras conforme a spec §4 (forma em dois cartões-botão com uma linha de explicação cada; "Repetir de trás para frente"; "Começar com" 2/3/4; "Figuras na mesa" 3–8 com as opções acima do número de figuras desligadas; "Como termina" com o campo de rodadas 5–20; velocidade; som; voz). Com menos figuras que a mesa, a mesa baixa para o número de figuras (mínimo 3) e o início para a mesa.
- [ ] **Step 2:** ficha: escolher o texto pela `p.modelo`.
- [ ] **Step 3:** `node --check` nos dois arquivos; suíte Node → PASS.
- [ ] **Step 4:** commit "Pandoo Sequência: editor e linha na ficha".

### Task 6: Verificação completa, documentação e PR

**Files:**
- Modify: `CLAUDE.md` (item novo na seção 5 depois de "bc": "bd) Pandoo — Sequência de memória"; seção 6 sem mudança; seção 7: fila do Pandoo passa a "Caça-figura → Associação/Separar por grupo → Quebra-cabeça → Flashcards"; seção 8: linha `sequencia_core.js` + teste; contagens de testes)

- [ ] **Step 1:** suíte completa do backend e do Node → tudo verde (anotar os números).
- [ ] **Step 2:** varredura no navegador (seed local, gestor), 1366 e 390 px: criar um jogo com 3 figuras (mesa ajusta sozinha) e um com 8; prévia nas duas formas, com e sem inversa, fim por erros e por rodadas; "Finalizar" durante a exibição (fecha sem salvar); figura sem palavra; colocar o jogo numa missão, jogar como responsável no Mundo da Criança (libera a missão; "encerrado por hoje" depois); ficha com a linha de medidas. Console sem erro.
- [ ] **Step 3:** atualizar `CLAUDE.md`; commit "Pandoo Sequência: documenta no CLAUDE.md".
- [ ] **Step 4:** push, PR para `main`, `gh pr checks` verde → merge automático (regra do CLAUDE.md, sem schema nem cobrança); `git checkout main && git pull` e suíte de novo. Avisar o usuário: **sem migração**; deploy de sempre (`git pull` + `touch tmp/restart.txt`).
