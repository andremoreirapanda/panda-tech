# Pandoo — Sequência de memória

Data: 29/12/2026 · Status: aprovada pelo usuário em 29/12/2026, depois da prévia jogável (artifact "Prévia Sequência de memória Pandoo").

## Por que existe

Segundo jogo da leva para **psicologia e terapia ocupacional** combinada em
05/11/2026 (ver a spec do "Toque só no alvo",
`2026-11-05-pandoo-toque-no-alvo-design.md`): as clínicas do período de teste
atendem muitas crianças com **TDAH**, e o usuário quer modelos prontos dessas
áreas para mostrar aos profissionais e ajustar com eles durante o teste.
Este treina a **memória de curto prazo** (e, na ordem inversa, a memória de
trabalho) com as figuras da própria clínica.

O Pandoo é **ferramenta da sessão e da tarefa de casa, não tratamento**:
nenhum texto da tela promete melhora de sintomas. O jogo é do gênero comum
"repita a sequência" (tarefa de amplitude de memória usada em clínica); não
copia nenhum jogo existente (nome, cores, sons ou visual).

## Objetivos, fora do escopo e o que seria um fracasso

**Objetivos**
- A criança vê uma sequência de figuras e a repete tocando nelas; a
  sequência cresce quando ela acerta.
- O profissional escolhe a **forma** (figuras paradas na mesa ou mostrar e
  depois escolher), a **ordem** (igual ou de trás para frente) e como a
  partida termina.
- A ficha do paciente mostra a **maior sequência lembrada** por partida, a
  medida que os profissionais costumam usar.

**Fora do escopo**
- Sequência que só acrescenta uma figura no fim da anterior (estilo "Simon"):
  cada rodada sorteia uma sequência nova.
- Limite de tempo para responder; dificuldade automática por idade;
  sequências de cores, sons, letras ou números (só as figuras do jogo).
- Gráfico de evolução entre partidas na ficha (por enquanto, uma linha por
  partida, como no alvo).

**Seria um fracasso, mesmo funcionando**
- A criança sair se sentindo derrotada: o fim é sempre positivo ("Você
  lembrou uma sequência de 4 figuras!"), nunca "Você perdeu".
- Texto prometendo tratamento ou resultado clínico.
- Medida da ficha que dependa do que o navegador diz sem conferência.

## Decisões do usuário (29/12/2026)

1. **As duas formas**, escolhidas no editor (como "ouvir"/"ver" do Quiz):
   - **Figuras paradas na mesa** (`forma: "mesa"`): as figuras ficam fixas na
     tela e acendem uma por vez; depois a criança toca na mesma ordem.
   - **Mostrar e depois escolher** (`forma: "escolher"`): as figuras aparecem
     uma por vez, sozinhas, no meio da tela; depois voltam todas misturadas e
     a criança toca na ordem em que apareceram (sem a pista do lugar).
2. **Ordem inversa** como chave do editor ("repetir de trás para frente"),
   valendo para as duas formas.
3. **Fim da partida — duas chances por tamanho** como padrão (como nos testes
   de amplitude): errou, vem outra sequência do mesmo tamanho; errou as duas
   seguidas, a partida acaba. **Opção no editor: "jogar N rodadas"**: errou,
   a sequência diminui uma figura; a partida acaba ao fim das N rodadas.

Propostas de Claude aceitas na conversa (sem contestação): sequência começa
com 2 figuras (o profissional escolhe 2, 3 ou 4); mesa de 3 a 8 figuras;
a sequência não repete figura, então o tamanho máximo é o da mesa; acertar a
sequência do tamanho máximo termina a partida com "Você lembrou todas!"
(modo duas chances) ou mantém o tamanho máximo (modo rodadas); rodadas de 5 a
20, padrão 10; a voz diz o nome de cada figura ao mostrar; a ficha mostra
maior sequência, certas, erradas e a ordem; a missão libera com pelo menos
uma sequência respondida e o jogo trava no dia, como os outros.

## Abordagens consideradas

- **Escolhida — um modelo novo `sequencia`**, com forma, ordem e fim como
  regras dele; regras puras num arquivo próprio (`sequencia_core.js`, como
  `alvo_core.js` e `cruzadinha_core.js`), testadas no Node; o jogo
  (`jogos/sequencia.js`) só desenha e trata os toques; palco, som, cenário e
  salvar vêm prontos; o servidor confere cada rodada e calcula as medidas.
- Descartada — **opção dentro da Memória**: mistura dois jogos que medem
  coisas diferentes (achar pares × lembrar ordem) e complica o editor e a
  ficha da Memória.
- Descartada — **dois modelos** (um por forma): dobra editor, validação e
  testes sem ganho; as regras das duas formas são quase as mesmas.

## 1. Conteúdo e regras (backend, `pandoo_service.py`)

Código do modelo: **`sequencia`**. Nome na tela: **"Sequência de memória"**,
ícone **🔢** (escolha de Claude). Sem migração: o resultado vai em
`detalhes_json`, como nos outros jogos.

**Itens**: de **3 a 24** figuras (`LIMITES_ITENS["sequencia"] = (3, 24)`,
porque a mesa tem no mínimo 3). `pergunta.imagem` obrigatória em todas
(entra na lista de modelos que exigem imagem em `validar_jogo`). Palavra e
voz gravada são opcionais: sem nenhuma das duas, a figura aparece sem fala.

`REGRAS_PADRAO["sequencia"]`:
```json
{"forma": "mesa", "ordem": "direta", "inicio": 2, "mesa": 6,
 "fim": "erros", "rodadas": 10, "velocidade": "media", "som": true, "voz": true}
```
Normalização em `_regras` (valor inválido cai no padrão, como nos outros
modelos):
- `forma` ∈ `mesa`/`escolher`; `ordem` ∈ `direta`/`inversa`;
  `fim` ∈ `erros`/`rodadas`; `velocidade` ∈ `lenta`/`media`/`rapida`.
- `inicio`: 2 a 4; `mesa`: 3 a 8; `rodadas`: 5 a 20 (`_inteiro`).
- `som`, `voz`: booleanos.

Validação de `validar_jogo` (400 com mensagem clara):
- `mesa` maior que o número de figuras → "A mesa usa N figuras, mas o jogo
  tem só M. Acrescente figuras ou diminua a mesa."
- `inicio` maior que `mesa` → "A sequência não pode começar maior que a mesa."

`NOME_MODELO["sequencia"] = "a sequência de memória"`.

## 2. Como a partida funciona (`sequencia_core.js`, funções puras)

**Mesa**
- Forma `mesa`: no começo da partida, sorteia `mesa` figuras entre as do
  jogo e as posições delas; **ficam iguais a partida inteira**.
- Forma `escolher`: a cada rodada, a mesa da resposta tem `mesa` figuras =
  as da sequência + outras do jogo sorteadas para completar, **em posições
  novas a cada rodada**.
- Nas duas, a sequência de cada rodada é sorteada **entre as figuras da mesa,
  sem repetir figura**. Quando o jogo tem mais figuras que a mesa, a forma
  `escolher` varia quais aparecem.

**Rodada**
1. "Olhe com atenção!" (escrito) e um som curto.
2. **Mostrar**: cada figura da sequência, uma por vez. Forma `mesa`: a
   figura da mesa acende (cresce e brilha); toques desligados. Forma
   `escolher`: a figura aparece grande e sozinha no meio da tela; a mesa fica
   escondida. Com `voz`, diz a palavra (ou toca a gravação) da figura.
   Tempo por figura: lenta 1,5 s, média 1,0 s, rápida 0,7 s, com 0,3 s de
   intervalo; se a fala passar disso, a próxima espera a fala terminar (até
   3 s). A fala começa **junto** com a figura, sem a espera padrão de 0,6 s
   (`ATRASO_VOZ_MS`), que quase ocupa o tempo da velocidade rápida (decisão
   de Claude).
3. "Agora é a sua vez!" — ou, na ordem inversa, "Agora de trás para
   frente!" (escrito). Forma `escolher`: a mesa aparece, misturada.
4. **Responder**: cada toque certo brilha (som curto se `som`). **O primeiro
   toque errado encerra a rodada**: a figura balança (som de "quase"), a
   figura certa pisca rapidamente e a rodada conta como errada. Acertou a
   sequência inteira: comemora (`palco.registrar(..., {comemorar: true})`).
   Sem tempo limite para responder.
5. Próxima rodada depois de ~1,2 s.

**Tamanho da próxima sequência**
- Fim `erros` (duas chances): acertou → tamanho + 1; errou a primeira vez
  naquele tamanho → mesmo tamanho, sequência nova; errou a segunda seguida
  naquele tamanho → **fim**. Acertou no tamanho máximo (= `mesa`) → **fim**
  com "Você lembrou todas!".
- Fim `rodadas`: acertou → tamanho + 1 (no máximo `mesa`); errou → tamanho
  − 1 (no mínimo `inicio`); **fim** ao completar `rodadas` rodadas.
- "Finalizar jogo" a qualquer momento encerra; a rodada em andamento (ainda
  sem resposta completa ou erro) **não conta**.

## 3. Resultado (o que o navegador manda e o servidor confere)

**Um detalhe por rodada** (não por figura), via `palco.registrar` com
`extra`:
```json
{"item_id": "", "texto": "", "resultado": "conseguiu" | "treinar",
 "tamanho": 3, "sequencia": ["id1", "id2", "id3"], "tocados": ["id1", "id2"],
 "ordem": "direta" | "inversa"}
```
`_detalhe_sequencia` em `pandoo_service.py` (400 "Resultado inválido." se
falhar; segue o padrão de `_detalhe_alvo`):
- `ordem` = a das regras do jogo; `tamanho` = `len(sequencia)`, de 2 a 8;
  ids de `sequencia` distintos e todos ids de figuras do jogo; `tocados` só
  com ids do jogo e no máximo `tamanho`.
- Esperado = `sequencia` (direta) ou invertida (inversa).
  `conseguiu` ⇔ `tocados == esperado`; `treinar` ⇔ todos os `tocados` menos o
  último batem com o começo do esperado e o último é diferente.
- O servidor **não** confere a progressão entre rodadas (crescer, diminuir,
  duas chances): só a coerência de cada rodada. Decisão de Claude — conferir
  a progressão exigiria repetir no servidor a lógica toda do jogo, e a
  medida principal (maior sequência certa) já sai de rodadas conferidas.

**Jogo editado durante a partida** (decisão de Claude, igual ao alvo): se o
profissional trocar a ordem ou tirar uma figura enquanto a criança joga, a
conferência falha (400) e aquela partida não é salva. É raro e o alvo já
funciona assim; guardar uma "foto" das regras no começo da partida ficaria
para depois, se aparecer no teste.

`calcular_resultado(detalhes, "sequencia", regras)`: precisa receber também
os ids das figuras do jogo (hoje recebe só as regras; a rota já tem o
conteúdo do jogo à mão). `total_rodadas` = número de rodadas respondidas
(a missão e o "um jogo por dia" continuam olhando `total_rodadas > 0`).

**Medidas** (`medidas_sequencia(detalhes)`, espelho de
`sequencia_core.medidasSequencia`):
```json
{"maior_sequencia": 4, "certas": 5, "erradas": 2, "ordem": "direta"}
```
`maior_sequencia` = maior `tamanho` com `conseguiu` (0 se nenhuma).

## 4. Telas

**Palco** (`jogos/sequencia.js`, `registrarJogo("sequencia", …)`):
- `rotuloRodada: ["sequência", "sequências"]`;
  `avisoSemRodada`: "Para valer, a criança precisa responder pelo menos uma
  sequência."
- `resumo`: "Você lembrou uma sequência de N figuras!" (ou "Você lembrou
  todas!"; com 0, "Você treinou sequências hoje!"), mais certas e erradas.
- Mesa em grade que cabe na tela (3 → 3×1; 4 → 2×2; 5–6 → 3×2; 7–8 → 4×2;
  no celular em pé, pode virar 2 colunas): o arranjo é do construtor, com a
  mesma preocupação de caber na tela que a Memória (`layoutMesaMemoria`).
- Cada figura da mesa é um botão com `aria-label` = palavra (ou "Figura N").
- Placar: tamanho atual ("Sequência de 3") e estrelas das rodadas certas.

**Editor** (`views/pandoo.js`): entrada em `MODELOS_PANDOO_EDITOR`
(`pronto: true`), painel em `renderRegras`/`lerRegras`:
- Forma (dois cartões-botão: "Figuras paradas na mesa" / "Mostrar e depois
  escolher", com uma linha de explicação cada).
- "Repetir de trás para frente" (liga/desliga).
- "Começar com" 2/3/4 figuras; "Figuras na mesa" 3 a 8 (as opções acima do
  número de figuras do jogo ficam desligadas, com aviso). Com menos de 6
  figuras, o editor baixa a mesa sozinho para o número de figuras (e o
  "Começar com" para a mesa, se preciso), para o padrão não dar erro ao
  salvar (decisão de Claude).
- "Como termina": "Depois de errar duas vezes o mesmo tamanho" / "Depois de
  N rodadas" (campo 5–20).
- Velocidade (lenta/média/rápida), som, voz.
- `limitesDoModelo("sequencia")` = 3 a 24 figuras.

**Ficha do paciente** (`views/jornada.js`): como o alvo, uma linha por
partida com as medidas, fora do "por figura" (`pandoo_bp` põe `medidas` para
`modelo == "sequencia"` e pula o agrupamento):
"🔢 Maior sequência: 4 · certas 5 · erradas 2" + " · de trás para frente"
quando `ordem == "inversa"`.

**Biblioteca, seletor da missão, Mundo da Criança e prévia**: nada novo —
vêm do comportamento comum do Pandoo.

## 5. Testes

- Backend `backend/tests/test_pandoo_sequencia.py`: regras padrão e
  normalização; mesa maior que as figuras e início maior que a mesa (400);
  mínimo de 3 figuras; detalhe coerente (direta e inversa) aceito; detalhe
  incoerente, id de fora, figura repetida, tamanho fora de 2–8 (400);
  `total_rodadas`; medidas na listagem de resultados e fora do "por figura".
- Front `frontend/tests/pandoo_sequencia.test.js`: sorteio da mesa (fixa ×
  nova por rodada), sequência sem repetir, esperado na inversa, primeiro erro
  encerra a rodada, progressão nos dois fins (duas chances, máximo, rodadas
  com piso e teto), medidas.
- Varredura no navegador (1366 e 390 px): editor, prévia das duas formas e
  da inversa, missão (libera e trava o dia), ficha.

## 6. O que fica com o construtor

Arranjo exato da mesa e animações (acender, aparecer no meio, balançar);
sons usados; textos de ajuda do editor; ordem das funções em
`sequencia_core.js`; como passar os ids das figuras para
`calcular_resultado`.

## 7. Depois do teste com os profissionais (não agora)

- Frases de comando faladas ("Olhe com atenção", "Agora é a sua vez"),
  além de escritas — hoje só escritas para não misturar com as palavras da
  sequência (decisão de Claude, revisar no teste).
- Gráfico da maior sequência ao longo das partidas.
