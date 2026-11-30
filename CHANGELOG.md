# Changelog

Todas as mudanças relevantes do módulo **Lumenn Notify** são registradas aqui.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/)
e o versionamento é [SemVer](https://semver.org/lang/pt-BR/).

## [0.4.1] - 2026-11-30

- **Correção:** o tipo narrativo da Constelação (`narrative`) se perdia ao salvar
  e ao importar perfis, porque `normalizeProfile()` não o devolvia e o seletor
  voltava a "Nenhum". Agora ele é mantido para perfis do tipo Constelação quando
  é `observa`, `mensagem_indireta`, `bencao`, `interesse` ou `rejeita`; qualquer
  outro valor vira vazio. Quatro testes novos no harness.

## [0.4.0] - 2026-11-30

- **Export para Journal.** Cada mensagem enviada vira uma entrada num
  JournalEntry, uma página por dia. Mensagens públicas vão para
  "Lumenn Notify · Registro geral" (todos observam). Whispers para jogadores
  criam um Journal exclusivo por jogador ("Mensagens privadas · <nome>",
  ownership padrão NONE e só aquele jogador OBSERVER). Whispers só para o GM vão
  para "Registro do GM", invisível aos jogadores. Só o cliente do GM escreve, o
  conteúdo é escapado e uma falha no Journal não impede a mensagem. Pode ser
  desligado em "Exportar mensagens para Journal" (ligado por padrão).
- **HUD refeita** (SAO + The King's Avatar): fundo quase preto, amarelo só na
  ação principal, ciano na estrutura, cantos chanfrados, scanlines estáticas e
  Barlow Condensed embutida (`assets/fonts/`, licença OFL). A coluna direita vira
  despacho (preset, prévia, resumo de destino e barra de envio fixa) e a janela
  compacta rola sem estourar na horizontal.
- **Cartão de chat do tema System** na mesma paleta da HUD: sem borda dupla nem
  "STATUS ONLINE" no log, título condensado em uma linha, corpo de 15px e barra de
  acento na esquerda. Perfis sem tag não mostram mais um chip vazio.
- O selo "Nativo" por perfil virou um cadeado (o texto segue para leitor de tela).
- O teste estático troca a proibição de caixa alta por um limite: só em rótulos de
  exibição, no máximo 14 regras.

## [0.3.3] - 2026-10-12

- O cartão no ChatLog vira entrada de log: título em uma linha, corpo denso e
  nenhuma moldura competindo com o texto. Medido no Chromium sobre o HTML real
  de `renderMessage()`, numa coluna de 380px cada mensagem caiu de 213–285px
  para 122–166px de altura.
- O cartão passa a responder à largura do próprio contêiner, em dois degraus
  (520px e 340px): na barra lateral padrão do Foundry a tabuleta ganha linha
  própria e o título recebe a largura inteira; a prévia do gerenciador mostra o
  mesmo formato do chat; o overlay mantém o cartão grande.
- Dentro do log o cartão não anima mais e perde `filter` e `backdrop-filter`:
  com dezenas de mensagens, cada quadro animado era repintura. O overlay
  conserva os três.
- A tabuleta sai do canto superior — onde passava por baixo do título quando ele
  quebrava — para a linha do título.
- Decoração de tema vira fundo: a faixa listrada do cyberpunk não corta mais o
  rodapé e a vignette do horror não escurece o texto no cartão curto; a fita
  costurada do fantasy não é mais pisada pelo texto.
- `assets/manager-bg-16x9.png` (2.163.122 bytes, sem nenhuma referência no
  código, nos estilos ou no manifesto) vira `manager-bg-16x9.webp`
  (179.344 bytes) — 91,7% menores, mesma arte e mesmas dimensões (1672×941).
  É o que fazia o pacote pesar 2,18 MB.

## [0.3.2] - 2026-10-01

- Reforça a identidade visual dos quatro temas no gerenciador e nos cartões,
  incluindo molduras, materiais, ornamentos e semântica de alerta próprios.
- Torna a janela responsiva, melhora a legibilidade dos campos e mantém a
  prévia utilizável em larguras menores.
- Bloqueia o salvamento ambíguo de presets nativos e orienta a duplicação para
  edição; documenta a seleção múltipla de jogadores nos grupos.

## [0.3.1] - 2026-10-01

- Consolida os temas em `system`, `fantasy`, `cyberpunk` e `horror`, com tokens
  escopados por `data-theme` e severidade visual `info/success/warning/error`.
- Migra `manhwa`, `orv` e `manhwa-dark` para SYSTEM sem recarregar o mundo.
- Adiciona modo leve, orçamento de dez overlays e verificações de contraste AA.

## [0.3.0] - 2026-09-30

- Faz o tema global alcançar toda a janela `ApplicationV2` (chrome do Foundry,
  header, conteúdo, sidebar, toolbar e editor), não apenas a prévia/cartão.
- Registra configurações de GM para duração, modo, som padrão e limite de
  overlays simultâneos.
- Preserva duração `0` como "até clicar" e usa os defaults configurados em
  perfis novos.

## [0.2.9] - 2026-09-30

- Publica a correção do ChatLog e os cinco temas globais implementados na versão 0.2.8 local.
- Atualiza o pacote para instalação pelo manifesto `v0.2.9`.

## [0.2.5] - 2026-09-29

- Inclui fundo holográfico 16:9 no gerenciador, com moldura angular e constelações.
- Empacota os assets visuais no módulo para que a instalação do Foundry receba o novo design.

## [0.2.6] - 2026-09-30

- Corrige o botão **Usar** para enviar o rascunho atual da prévia, incluindo texto, tema e stats editados.
- Mantém a seleção de destinatário e jogador/grupo no mesmo envio.

## [0.2.7] - 2026-09-30

- Move o controle de tema para Configurações → Configurar módulos → Lumenn Notify.
- Renomeia a interface para Lumenn Notify e remove a marcação “Console do Monarca”.
- Corrige a busca da aba Grupos e adiciona contexto visual para destinatários salvos.

## [0.2.8] - 2026-09-30

- Usa `renderChatMessageHTML` para marcar cartões sem alterar a estrutura global do ChatLog.
- Remove `:has` e a exclusão automática de ChatMessages no modo overlay.
- Corrige clique, limite e limpeza de overlays.
- Adiciona os temas Manhwa dark, Fantasia épica, Cyberpunk e Terror com tokens próprios de cor, forma, tipografia e VFX.
- Mantém o tema salvo no snapshot de cada mensagem; perfis legados `orv` migram para `manhwa`.
- Atualiza a prévia aberta quando o tema global muda em Game Settings.

## [0.2.4] - 2026-09-29

- Adiciona fundo atmosférico holográfico ao gerenciador.
- Melhora contraste, profundidade e legibilidade dos campos e do preview.
- Mantém a identidade visual dos temas sem sacrificar a leitura.

## [0.2.3] - 2026-09-29

- Atualiza o gerenciador para uma janela 16:9 com preview mais amplo e legível.
- Adiciona preview inicial e atualização ao vivo para campos, tema e tipo.
- Reforça as molduras SYSTEM, ORV e FANTASY no preview, chat e overlay.

## [0.2.2.1] - 2026-09-29

- Refina a HUD do gerenciador com identidade visual do Monarca e seleção visual de tema.

## [0.2.2] - 2026-09-29

- Implementa `_replaceHTML` para tornar o gerenciador compatível com o ciclo de renderização do `ApplicationV2` no Foundry v14.

## [0.2.1] - 2026-09-29

- Corrige a abertura do gerenciador no Foundry v14: o estado interno não tenta mais escrever na propriedade somente leitura de `ApplicationV2`.

## [0.1.0] - 2026-09-29

### Adicionado

- Módulo Foundry VTT `lumenn-notify` v0.1.0 (manifesto `minimum/verified: 14`).
- API pública `game.lumennNotify` (`openManager`, `send`, `getProfiles`,
  `saveProfile`, `deleteProfile`, `getGroups`, `saveGroups`, `renderMessage`,
  `normalizeProfile`).
- Gerenciador de perfis em ApplicationV2 (`scripts/lumenn-notify-manager.js`):
  lista lateral, busca, criar, duplicar, renomear, salvar, excluir (com
  confirmação), importar e exportar JSON.
- Presets nativos protegidos: `system`, `quest`, `alert`, `danger`, `skill`,
  `levelup`, `constellation`.
- Destinatários: todos, GM, jogador individual e grupos salvos; envio inválido
  bloqueado com aviso.
- Grupos: criar, nomear, selecionar usuários, salvar, excluir e poda automática
  de User IDs inexistentes.
- Cartão de chat pré-renderizado com snapshot do perfil no flag da mensagem.
- Overlay no receptor via hook `createChatMessage` (RF-009), com fila (máx. 5),
  som opcional e respeito a `prefers-reduced-motion`.
- Três temas CSS isolados por `[data-lm-theme]`: `system`, `orv`, `fantasy`.
- Migração da biblioteca legada `gondolin-sls.biblioteca` para o novo schema.
- Compatibilidade `window.SLS.send(...)` e `window.SLS.abrir()`.
- Testes: `tests/static-check.mjs` (manifesto, sintaxe, temas, API) e
  `tests/runtime-harness.mjs` (boot simulado, presets, CRUD, envio, overlay).
- Workflow de release GitHub Actions (tag `v*` → `module.json` + `module.zip`).

## [Não publicado]

- Gate Foundry v14 real (GM + jogador) pendente: CT-001 a CT-020.

## [0.2.0] - 2026-09-29

### Adicionado

- **Ponto de entrada na UI (GM)**: botão na paleta de Scene Controls
  (`getSceneControlButtons`) que abre o gerenciador de mensagens.
- Keybinding `Alt+N` (GM) para abrir o gerenciador.
- Correção: campo de duração no editor agora converte segundos ↔ ms.
- Correção: estado do checkbox de som lido corretamente no manager.
- Manager: métodos de seleção viraram de instância; handlers assíncronos com `await`.

### Alterado

- Macro legada movida para `legacy/sistema-solo-leveling.js` (fora do pacote).

### Corrigido

- O módulo não tinha como ser aberto pela UI; agora há botão e keybinding.

## [0.1.1] - 2026-09-29

### Corrigido

- Manifesto `download` apontando para a tag correta (`v...`), corrigindo o 404
  do Foundry ao baixar o `module.zip`.
