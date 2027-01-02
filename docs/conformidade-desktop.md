# Conformidade com os requisitos desktop (macOS 27 / Windows 11)

Referência: [REQUISITOS_DESKTOP.md](../REQUISITOS_DESKTOP.md). Auditoria de 1/dez/2026, branch `feature/requisitos-desktop`, versão 1.3.0.

Legenda: ✅ atende · 🟡 parcial · ❌ pendente · ➖ desvio declarado.

## Rodada de 26/dez/2026: identidade, erros em português e acessibilidade (em andamento, sem versão)

| Área | Mudança | Onde |
| --- | --- | --- |
| Identidade (§9, §12) | Ícone, glifo da barra de menus, nome e cores da identidade Duas vozes. O glifo continua template no macOS; no Windows e no Linux o ícone tem tamanhos próprios de 16 a 256 px. A Figtree aparece só no nome do app e nos títulos (`h1`); todo o resto segue a fonte do sistema. | `icons/gerar.py`, `globals.css`, `Logo.tsx`, `docs/marca/README.md` |
| Cor de quem fala (§10) | "Você" em pêssego e "Participantes" em petróleo, na Conversa e na Transcrição, com pelo menos 4,5:1 no claro e no escuro; um teste confere. O nome continua escrito. Os alertas da ajuda ao vivo usam as cores do tema: o de tarefa não tinha versão escura. | `ConversationView.tsx`, `VirtualizedTranscriptView.tsx`, `SmartAlerts.tsx`, `tests/lib/speaker-colors.test.ts` |
| Privacidade | Configurações mostra as vozes salvas e deixa apagar uma ou todas, com confirmação. Dados de uso só com autorização: vêm desligados, o pedido aparece uma vez com as duas respostas iguais, e Configurações mostra o último resumo enviado. | `VoiceModel/SavedVoicesCard.tsx`, `PreferenceSettings.tsx`, `About.tsx` |
| Permissões | O aviso de áudio do sistema mandava instalar um dispositivo virtual (BlackHole). No macOS 14.2 ou mais novo isso não é preciso: agora diz onde ligar a permissão. | `PermissionWarning.tsx`, `RecordingControls.tsx` |
| Conteúdo | Erros aparecem em português, com a causa e o que fazer. O início de gravação que falha usa o aviso do app, não o alerta do navegador. | `lib/errorText.ts` e as telas que mostram erro |
| Acessibilidade (§9) | Sete botões só de ícone ganharam nome para leitor de tela; os dois de editar e excluir seção aparecem ao receber foco. | `RecordingControls.tsx`, `DeviceSelection.tsx`, `OnboardingContainer.tsx`, `EditableTitle.tsx` e outros |
| Falhas de tela | Um erro numa aba ou tela mostra um aviso com "Tentar de novo" só naquele lugar; a barra lateral e a gravação continuam. | `Shell/CrashNotice.tsx`, `app/error.tsx`, `app/global-error.tsx` |
| Segurança (§17) | As chaves de API ficam no cofre do sistema (`secrets.rs`), não no banco. A do Meetily Plus não chega à tela. | `secrets.rs`, `database/repositories/setting.rs`, `meetily_plus.rs` |
| Segurança (§17) | A chave de API não é mais escrita no console, e o app publicado não leva `console.log`. | `ConfigContext.tsx`, `SummaryModelSettings.tsx`, `useModelConfiguration.ts`, `next.config.js` |

Nenhum comando nem atalho de menu mudou. Falta conferir no app aberto. Registro completo: [melhorias-2026-12.md](melhorias-2026-12.md).

## Rodada de 18/dez/2026: melhorias a partir das gravações reais

As causas vieram da análise local de 107 reuniões (51 h) do próprio uso. Nenhum dado delas saiu da máquina nem entrou no repositório.

| Área | Mudança | Onde |
| --- | --- | --- |
| Segurança (§17) | A janela da ajuda ao vivo tem permissão própria, sem acesso a arquivos. Antes ela tinha a mesma da janela principal, com `fs:read-all` e `fs:write-all`. Desde `feat/refinamentos`, a janela principal também não tem permissão de arquivos pela interface: o componente foi retirado. | `tauri.conf.json` (capability `live-assist`) |
| Conteúdo | O título automático não começa mais por "Outros ·" quando a reunião não tem cliente. | `organize/title.rs` |
| Dados | Salvar uma transcrição igual à de uma reunião já salva (tela de recuperação) abre a reunião existente em vez de criar uma cópia. | `database/repositories/transcript.rs` |

Também mudaram, sem efeito em tela:
- o eco do microfone e as linhas só de preenchimento ficam fora da entrada da IA (`transcript_hygiene.rs`, `transcriptHygiene.ts`);
- o microfone e as vozes remotas criam menos pessoas falsas (`speakers/book.rs`);
- a ajuda ao vivo com Ollama recebe o formato fixo, e a leitura da resposta tolera os erros comuns (`live_assist/stream.rs`, `parse.rs`).

Nenhum comando nem atalho de menu mudou.

## Correção de 7/dez/2026: aviso de gravação automática (versão 1.8.1)

| Área | Mudança | Onde |
| --- | --- | --- |
| Layout (§9) | O aviso de gravação automática deixou de flutuar fixo sobre a tela de gravação, onde cobria a sugestão de nome e o botão Confirmar; agora ocupa uma faixa própria entre o cabeçalho e a transcrição. | `AutoRecord/AutoRecordBanner.tsx` |

Nenhum comando nem atalho de menu mudou.

## Rodada de 6/dez/2026: identificação das pessoas, ao vivo e depois (versão 1.8.0)

| Área | Mudança | Onde |
| --- | --- | --- |
| Nome de uma voz (§9, §16) | O nome de quem fala, na gravação ao vivo e na aba Transcrição, abre o mesmo seletor da Conversa em vez de `window.prompt`: um popover com campo rotulado, foco no campo quando não há opções e fechamento com Esc. | `Speakers/SpeakerNamePicker.tsx`, `VirtualizedTranscriptView.tsx`, `MeetingDetails/ConversationView.tsx` |
| Nomes oferecidos | O seletor oferece primeiro a sugestão daquela voz ("Sugerido"), depois os participantes, as vozes salvas e, por último, nomes que já são de outra voz ("Já é outra voz: junta as duas"). Sem repetir nomes e sem rótulos padrão. | `lib/speakerChoices.ts`, comando `list_voice_profile_names` |
| Sugestão durante a gravação | A cada 25 s, com falas novas da chamada, o que foi dito procura apresentações, agradecimentos e passagens de palavra; uma linha no topo da transcrição ao vivo mostra "Pessoa 2 pode ser Carla", com Confirmar e Dispensar (região `aria-live="polite"`). Nada é renomeado sem o clique. | `useLiveSpeakerSuggestions.ts`, `lib/liveSpeakerSuggestions.ts`, `Speakers/LiveSpeakerSuggestion.tsx`, comando `api_suggest_speaker_names_live` |
| Pistas da fala | Nova pista "passo a palavra para a Carla" / "Bruno, com você": vale para quem fala em seguida. Cada sugestão traz o trecho que entregou o nome, mostrado só no computador e nunca registrado em log. | `speakers/suggest.rs` |
| Participantes | Depois da reunião, um primeiro nome ouvido que é de um só participante vira o nome completo, com mais confiança; quando sobram uma voz frequente sem nome e um participante sem voz, eles são sugeridos um para o outro. O seu nome nas Configurações nunca entra nessa conta. | `speakers/suggest.rs` (`with_participants`) |

Nenhum comando nem atalho de menu mudou.

## Rodada de 5/dez/2026: piloto automático na aba Resumo e tema nas Configurações (versão 1.7.0)

| Área | Mudança | Onde |
| --- | --- | --- |
| Piloto automático | Cartão dentro da aba Resumo (aberto quando falhou, fechado quando deu certo); sem resumo, a aba mostra as listas do piloto; o ícone da aba gira enquanto ele roda, sem trocar a aba. Um piloto interrompido deixa de ficar "trabalhando…". | `Autopilot/*`, `MeetingDetails/SummaryPanel.tsx`, `meeting-details/page-content.tsx`, `autopilot/commands.rs`, `autopilot/service.rs` |
| Barra lateral (§9, §16) | A linha gira enquanto o piloto trabalha, com o estado no nome acessível; a busca acha por participante ("Com …"). O tema saiu do rodapé. | `Sidebar/*`, `lib/agenda.ts` |
| Configurações (§12) | Cartão "Aparência" em Geral (Sistema, Claro, Escuro), um radiogroup com rótulo. | `Shell/ThemeSwitch.tsx`, `PreferenceSettings.tsx` |
| Agenda | Só calendário ("Dia" e "Semana"), títulos curtos, aviso de período vazio com "Ir para a última reunião". | `Agenda/AgendaView.tsx` |

Detalhes nas linhas Layout e Barra lateral abaixo. Nenhum comando nem atalho de menu mudou.

## Rodada de 4/dez/2026: ajuda ao vivo por reunião (versão 1.6.3)

| Área | Mudança | Onde |
| --- | --- | --- |
| Ajuda ao vivo | Vale para uma reunião só. Toda gravação começa com ela desligada, e ela volta a desligada no fim da gravação (parada pelo usuário, pela bandeja, pela gravação automática ou por perda de áudio) e ao abrir o app depois de uma gravação interrompida. Uma migração desliga uma vez quem tinha deixado ligada para todas as reuniões. Modelo, idioma, frequência e atalho não mudam. | `live_assist/settings_store.rs`, `live_assist/service.rs`, `recording_commands.rs`, `lib.rs`, `recording_marker.rs` |
| Controles (§9, §12) | Durante a gravação, a barra de gravação mostra "Ligar ajuda ao vivo" (ponto vazado) quando ela está desligada; o clique liga para a reunião e abre o painel. O painel ganhou "Ligar nesta reunião" e "Desligar". Em Configurações o interruptor diz "Ligar na próxima reunião" (ou "Ligada nesta reunião" durante a gravação). A janela sempre visível segue a mudança feita na janela principal. Nenhum comando nem atalho mudou. | `app/page.tsx`, `LiveAssist/LiveAssistPanel.tsx`, `LiveAssist/LiveAssistSettings.tsx`, `contexts/LiveAssistContext.tsx` |

## Rodada de 3/dez/2026: barra lateral focada nas conversas

| Área | Mudança | Onde |
| --- | --- | --- |
| Item da lista (§9, §10) | A primeira linha mostra o assunto da conversa, não o título inteiro "Cliente · Assunto · data", que repetia o cliente e a data e cortava o assunto. O título inteiro continua na dica e no nome acessível. A segunda linha traz o cliente com um ponto na cor dele (paleta `--speaker-N`, estável por hash do nome; a cor nunca é o único sinal, o nome está escrito), a hora e a duração. A categoria aparece só sem cliente e nunca como "Outros". Agrupada por cliente, a linha não repete o cliente. Saiu o ✦ de "título automático" de toda linha; ficam o indicador de geração e o alfinete. Os chips de cliente ganharam o mesmo ponto colorido. | `Sidebar/ConversationList.tsx`, `src/lib/organize.ts` |
| Cliente da conversa | Um cliente da lista de conhecidos só é usado se o nome (ou um apelido de Gerenciar clientes…) foi dito na transcrição. Antes, o modelo pequeno escolhia um nome da lista para quase toda conversa. Uma correção roda uma vez ao abrir a versão nova e tira o cliente das conversas organizadas automaticamente em que ele nunca foi dito; classificação manual e cliente vindo do domínio de e-mail dos participantes não são tocados. | `organize/classify.rs`, `organize/service.rs` |
| Barra lateral (§9) | O topo ficou com Nova reunião, um botão de ícone para Importar áudio e uma busca só. Saíram da lista de navegação: Reuniões (a lista está logo abaixo), Configurações (já no rodapé), Buscar / Perguntar e Perguntar às reuniões (a busca da barra pergunta: botão ✦, a linha "Perguntar às reuniões" ou Enter numa frase com "?" abre o chat de /ask com a pergunta), Clientes (agora em "Agrupar por" > Gerenciar clientes…). Agenda e Tarefas viraram ícones no cabeçalho de Conversas. A barra recolhida segue o mesmo corte, com Configurações no rodapé. Comandos e atalhos não mudaram: ⌘1–⌘5, ⌘O e ⌘K continuam; ⇧⌘F agora leva o foco para a busca da barra quando ela está aberta. A linha da reunião gira enquanto o título é gerado ou o piloto automático trabalha; o leitor de tela ouve o estado no nome da linha. A Agenda ficou com Dia e Semana, com o mesmo título curto da lista (a categoria vai para o detalhe quando não há cliente); a lista por data é a da barra lateral. A Agenda não tem busca própria: a busca é a da barra lateral, que também acha pelo nome de quem participou e então mostra "Com …" na linha. Num dia ou semana sem reuniões, a Agenda diz "Nenhuma reunião gravada neste dia." (ou "nesta semana.") e oferece "Ir para a última reunião". O tema saiu do rodapé e foi para Configurações > Geral (Aparência: Sistema, Claro, Escuro). | `Sidebar/index.tsx`, `Sidebar/ConversationList.tsx`, `Sidebar/rowStatus.ts`, `Agenda/AgendaView.tsx`, `lib/agenda.ts`, `Shell/ThemeSwitch.tsx`, `PreferenceSettings.tsx`, `Ask/AskPanel.tsx` |

## Rodada de 3/dez/2026: página da reunião

| Área | Mudança | Onde |
| --- | --- | --- |
| Layout (§9) | O resumo deixou de ser um painel fixo ao lado: virou a aba "Resumo", na mesma barra de Conversa, Transcrição e Pessoas e tarefas, e cada aba usa a largura inteira (texto em coluna de até 900 px). A barra é de abas Radix: setas, Home/End e foco visível. A aba escolhida é lembrada; sem escolha, a reunião abre no resumo. Um resumo que termina de gerar vem para a frente, e a aba mostra um indicador enquanto gera. O campo "Contexto para o resumo" foi para a aba Resumo e fica recolhido no botão "Adicionar contexto para o resumo" até ser usado. O piloto automático saiu da faixa acima das abas e virou um cartão na aba Resumo: antes do vazio quando não há resumo nem listas, no fim das listas do piloto, ou embaixo do resumo; começa aberto só quando falhou ou ficou pela metade, e enquanto roda o indicador da aba Resumo gira. Sem resumo, a barra da aba não repete "Gerar resumo" (o botão está no meio da aba); com resumo ela mostra "Gerar resumo de novo" e, gerando, "Parar". | `MeetingDetails/MeetingTabs.tsx`, `meeting-details/page-content.tsx`, `MeetingDetails/SummaryPanel.tsx`, `MeetingDetails/summaryToolbar.ts`, `Autopilot/AutopilotPanel.tsx` |
| Busca na reunião (§7) | Transcrição e Resumo ficam montados mesmo fora da frente, então ⌘F / Ctrl+F continua procurando nos dois e, ao ir a uma ocorrência, abre a aba certa. Nenhum comando nem atalho mudou. | `MeetingTabs.tsx`, `useDocumentFind.ts` |
| Cor por pessoa (§10) | Na Conversa, cada pessoa tem o nome numa cor própria (20 tokens `--speaker-N`, estável por hash do nome, sem repetir cor dentro da reunião até 20 pessoas). Contraste calculado contra o balão e o balão "Você": pelo menos 4,8:1 no claro e no escuro e 7,2:1 com Aumentar contraste; um teste confere. A cor nunca é o único sinal: o nome está escrito, e voz não identificada aparece como "Participante ?" em itálico. Nos temas de contraste do Windows o sistema troca as cores. | `globals.css`, `src/lib/speakerColors.ts`, `tests/lib/speaker-colors.test.ts` |
| Quem falou (§12) | A Conversa diz o que não dá para saber com segurança: reunião salva sem vozes, microfone que não gravou fala, pessoas separadas só pelo timbre. | `ConversationView.tsx` |

## Rodada de 3/dez/2026 (versão 1.5.0)

| Área | Mudança | Onde |
| --- | --- | --- |
| Gravação fora da janela (§12) | Enquanto grava, o Dock mostra o selo "REC" ("II" em pausa) e a barra de tarefas do Windows 11 mostra um ponto vermelho (âmbar em pausa) sobre o ícone. A dica da bandeja diz "gravando" ou "gravação pausada". O estado é lido a cada atualização da bandeja, então todo início, pausa, retomada e parada limpa ou mostra o indicador. | `src-tauri/src/tray.rs`, `icons/taskbar/` |
| Tema da title bar (§9) | A barra de título nativa e os controles do sistema seguem a escolha Claro/Escuro feita no app; com "Sistema" voltam a seguir o sistema. | `src/lib/theme.ts`, permissão `core:window:allow-set-theme` |
| Reduzir movimento (§9) | As animações em JavaScript (framer-motion) agora também param com "Reduzir movimento" (macOS) e "Efeitos de animação" desligado (Windows 11); antes só o CSS respeitava. | `src/app/layout.tsx` |
| Reduzir transparência e Aumentar contraste (§9) | Sem desfoque nem superfícies translúcidas com "Reduzir transparência"/"Efeitos de transparência" desligado; bordas, texto secundário e foco mais fortes com "Aumentar contraste". | `globals.css` |
| Barras de rolagem (§9) | No macOS ficam as barras do sistema (sobrepostas, seguem Ajustes > Aparência); a barra fina desenhada pelo app vale só para Windows e Linux. | `globals.css`, `data-platform` em `theme.ts` |
| Fonte do sistema (§9) | Segoe UI Variable no Windows 11 e SF Pro no macOS, sem Inter no meio da pilha e sem os ajustes de glifo que só existem no Inter. | `tailwind.config.js`, `globals.css` |
| Permissão de Automação (§16) | `NSAppleEventsUsageDescription` e o entitlement `automation.apple-events`: a leitura da próxima reunião pelo app Calendário mostra o pedido de permissão com o motivo, em vez de falhar calada no app notarizado. | `Info.plist`, `entitlements.plist` |
| Versão mínima do macOS (§15) | `minimumSystemVersion` 14.2, a primeira com captura de áudio do sistema por Core Audio taps. Antes o pacote dizia 10.13 e abria em sistemas onde a gravação não funciona. | `tauri.conf.json` |
| Instalador do Windows (§15) | NSIS em português do Brasil, instalação por usuário (sem pedir administrador) declarada explicitamente e WebView2 instalado em silêncio quando faltar. | `tauri.conf.json` (`bundle.windows`) |
| Detecção de plataforma | O onboarding perguntava a plataforma ao plugin de SO, que não está registrado no app: toda chamada falhava e caía no plano B. Agora lê direto do WebView. | `usePlatform.ts`, `onboarding/` |
| Desempenho (§17) | SQLite em WAL com `synchronous=NORMAL` e espera de 5 s em vez de erro de banco ocupado; índice de transcrições por reunião; busca devolve um trecho por reunião (e não quebra mais com acentos); reamostragem, filtro passa-alta, supressão de ruído e VAD sem alocar a cada bloco de áudio; `transcripts.json` gravado sem cópia profunda nem árvore JSON intermediária; busca da barra lateral com espera de 250 ms e lista adiada; transcrição virtualizada com chave por segmento e sem logs por evento em produção. | ver [notas da 1.5.0](releases/1.5.0.md) |

Verificação: `cargo check`, `cargo test` dos módulos alterados (16 testes, 3 novos) e do `meetily-mcp` (12), `pnpm exec tsc --noEmit` e `bun test tests/` (164). O indicador de gravação na barra de tarefas, o instalador em pt-BR e a fonte Segoe UI Variable foram compilados, mas não vistos rodando: não havia máquina Windows.

## O que mudou nesta rodada

| Área | Mudança | Onde |
| --- | --- | --- |
| Menu bar do Mac (§4) | Menu nativo em português, na ordem padrão: Meetily Live Plus, Arquivo, Editar, Visualizar, Ir, Gravação, Janela, Ajuda. Editar e Janela usam os itens do sistema, que são os que fazem Cmd+C/V/Z funcionarem nos campos de texto. Janela lista as janelas abertas e Ajuda tem o campo de busca do macOS. "Ocultar/Mostrar Barra Lateral" e "Iniciar/Parar", "Pausar/Retomar Gravação" mudam de texto conforme o estado. | `src-tauri/src/app_menu.rs` |
| Camada única de comandos (§18.2) | Um registro com id, nome, atalho do Mac e atalho do Windows. O menu do Mac e os atalhos do Windows/Linux executam o mesmo comando. A tela de atalhos e as dicas da barra lateral leem a mesma lista. Um teste confere que todo item do menu em Rust existe no registro. | `src/lib/appCommands.ts`, `src/hooks/useAppCommands.ts`, `tests/lib/app-commands.test.ts` |
| Atalhos (§7) | Ajustes (⌘, / Ctrl+,), Nova reunião (⌘N / Ctrl+N, só abre a tela; não começa a gravar), Importar áudio (⌘O / Ctrl+O), Buscar no documento (⌘F / Ctrl+F; ⌘G e ⇧⌘G, F3 e Shift+F3), Buscar nas reuniões (⇧⌘F / Ctrl+Shift+F), Voltar/Avançar (⌘[ ⌘] / Alt+Setas), seções (⌘1 a ⌘5), gravação (⇧⌘R, ⇧⌘P) e tela "Atalhos de teclado" (⌘/ / Ctrl+/). A dica "⌘K" deixou de aparecer no Windows: lá aparece "Ctrl+K". | idem |
| Estado da janela (§2) | Tamanho, posição e maximizado/tela cheia são lembrados entre sessões (`tauri-plugin-window-state`), sem restaurar a janela escondida. Tamanho mínimo de 760×520. | `src-tauri/src/lib.rs`, `tauri.conf.json` |
| Título da janela (§2) | O título mostra o conteúdo atual (nome da reunião, Agenda, Tarefas…). No Windows vem seguido de " - Meetily Live Plus". | `useWindowTitle` |
| Menu de contexto (§6) | Antes ficava bloqueado no app inteiro em produção. Agora campos de texto e texto selecionado têm o menu do sistema (Recortar, Copiar, Colar). As demais áreas continuam sem o menu do WebView (Recarregar, Inspecionar). | `src/app/layout.tsx` |
| Idioma do sistema (§4) | `Info.plist` declara pt-BR, para que os itens que o macOS acrescenta sozinho (Ferramentas de Escrita, Emoji e Símbolos, Preenchimento Automático, opções de janela) e os painéis do sistema apareçam em português. | `src-tauri/Info.plist` |
| Menu Reunião (§4) | Novo menu entre Ir e Gravação: Renomear…, Classificar…, Gerar Título Automático, Fixar/Desafixar, Exportar em Texto/Markdown, Enviar ao Obsidian e Excluir…, sempre sobre a reunião aberta e com o mesmo código do menu de contexto. Sem reunião aberta, os itens ficam desabilitados. F2 renomeia no Windows. | `app_menu.rs`, `Sidebar/index.tsx`, `MeetingDetails/ExportMenuItems.tsx` |
| Menus de contexto (§6) | Tarefas (Concluir/Reabrir, Editar, Mover para…, Excluir), clientes (Editar, Remover da lista) e reuniões na agenda (o mesmo menu da barra lateral). Cada item chama o handler do controle que já existia na tela. | `Tasks/TaskList.tsx`, `Clients/ClientsView.tsx`, `Agenda/AgendaView.tsx` |
| Tamanho do texto (§9) | Visualizar > Aumentar (⌘+ / Ctrl+=), Diminuir (⌘− / Ctrl+−) e Tamanho Real (⌘0 / Ctrl+0), de 80% a 225%, salvo entre sessões. Usa o zoom do WebView, que escala texto e controles juntos. | `src/lib/zoom.ts` |
| Alto contraste (§10) | Com os temas de contraste do Windows (`forced-colors`), controles ganham borda, o item ativo usa a cor de destaque do sistema e o foco fica com contorno de 3 px. | `globals.css` |
| Toque (§8) | Depois de um toque, botões, itens de navegação e de menu crescem para 44 px; com mouse ou trackpad a densidade não muda. | `globals.css`, `layout.tsx`, `ui/button.tsx`, `ui/icon-button.tsx` |
| Bandeja no Mac (§12) | Ícone monocromático (template) que o macOS adapta ao tema claro e escuro. | `src-tauri/icons/tray/`, `tray.rs` |
| Agentes (§14) | Servidor MCP local, só leitura, por stdio: listar reuniões, buscar nas transcrições, ler resumo e transcrição. Não vem no instalador. | `meetily-mcp/`, [docs/mcp.md](mcp.md) |
| Bandeja (§12) | Itens em português ("Iniciar Gravação", "Abrir Meetily Live Plus", "Configurações…", "Encerrar"). | `src-tauri/src/tray.rs` |

## Como foi verificado (1/dez/2026, macOS 27.2, Apple silicon)

- `cargo check --features metal` e `pnpm exec tsc --noEmit` sem erros. `bun test tests/`: 142 testes passando, 5 deles novos (`app-commands.test.ts`). Lint não rodou: `pnpm lint` (`next lint`) pede configuração e o ESLint não está instalado no projeto.
- App rodando em modo dev: o menu bar aparece em português, na ordem acima. Clicados pelo menu: Ir > Agenda e Tarefas, Visualizar > Ocultar/Mostrar Barra Lateral (o texto do item muda), Ajuda > Atalhos de Teclado (a tela mostra ⌘1, ⌃⌘S etc.) e Ajustes… O título da janela acompanhou a tela ("Nova reunião", "Tarefas", "Ajustes").
- Ainda não verificados:
  - atalhos e build no Windows (não havia máquina Windows nesta rodada). O `Cargo.lock` foi re-resolvido ao adicionar o plugin de estado da janela: nenhuma versão de pacote mudou, mas cerca de dez pacotes passaram a apontar para outras versões de `windows-sys` e `socket2`, o que muda o que o build do Windows compila;
  - Ir > Voltar/Avançar (a leitura do teste atrasou e não confirmou);
  - menu Reunião com uma reunião aberta (sem reunião aberta, todos os itens aparecem desabilitados, como esperado) e o efeito visual de Aumentar/Diminuir: o menu aparece, mas a tela ficou bloqueada antes da captura;
  - menus de contexto de tarefas, clientes e agenda, alto contraste e alvos de toque no app;
  - Cmd+C/V/Z em campo de texto com o menu novo;
  - menu de contexto liberado em campos e seleção (só vale no build de produção);
  - restauração de tamanho e posição depois de encerrar e abrir de novo;
  - itens de gravação do menu durante uma gravação real;
  - o pt-BR do `Info.plist`, que só aparece no app empacotado.

## Critérios de aceite (§19)

| Critério | Estado | Observação |
| --- | --- | --- |
| Mac: menu bar completo na ordem padrão, com Visualizar e Janela; todo comando da toolbar está no menu | 🟡 | Menu completo, com o menu Reunião. Ficam de fora: "Desfazer [ação]" com o nome da ação (o item predefinido não permite), "Abrir no Obsidian" e copiar a transcrição/abrir a pasta da reunião, que são botões do painel da transcrição. |
| Windows: title bar com área de arraste correta, Snap Layouts, Mica e estado inativo | 🟡 | Title bar nativa (decorations: true), então arraste, Snap e estado inativo vêm do sistema. Sem Mica: o fundo da interface web é opaco. |
| Janela redimensiona sem quebrar, lembra tamanho/posição/estado, 2 monitores com DPI diferente | 🟡 | Estado lembrado e tamanho mínimo definidos nesta rodada. Falta testar em 2 monitores com DPI diferente e com monitor desconectado. |
| 100% operável por teclado, foco visível, atalhos padrão funcionando e mostrados | 🟡 | Foco visível global já existia (`globals.css`). Atalhos padrão nesta rodada. Falta auditar a ordem de Tab e armadilhas de foco em todas as telas. Windows: sem access keys (Alt + letra), porque não há MenuBar. |
| Menu de contexto em todo item selecionável; ações também em menu | 🟡 | Reuniões (lista e agenda), tarefas e clientes têm menu de contexto, e as ações de reunião estão no menu bar. Ainda não conferido no app: clique direito, Shift+F10 e foco. |
| Arrastar e soltar dentro do app e com Finder/Explorer, com alternativa sem arrasto | 🟡 | Soltar arquivo de áudio na janela importa (recurso beta), com alternativa por Arquivo > Importar Áudio. Não há arrastar para dentro do app (reordenar) nem para fora (exportar arrastando). |
| Autosave, recuperação após falha e desfazer em múltiplos níveis | 🟡 | Recuperação de gravação interrompida existe (`TranscriptRecovery`). O editor de resumo tem desfazer. Falta conferir desfazer ao apagar reunião, tarefa e cliente. |
| Temas claro, escuro e alto contraste; texto até 225% sem cortar | 🟡 | Claro e escuro seguem o sistema, e a title bar nativa acompanha a escolha manual (1.5.0). "Aumentar contraste" e "Reduzir transparência" respeitados (1.5.0). Regras de `forced-colors` e zoom até 225% feitos nesta rodada; falta testar com os temas de contraste do Windows e com a escala de texto do sistema. |
| Testado com VoiceOver e Narrator | ❌ | Não testado. |
| Toque funciona nas ações principais | 🟡 | Alvos crescem para 44 px depois de um toque. Não testado em tela de toque. |
| Estados carregando, vazio, erro, offline definidos | 🟡 | Lista vazia e erros de gravação têm mensagens. Falta revisão tela a tela. |
| Mac: arm64 nativo, assinado e notarizado | ✅ | `scripts/release/mac.sh`: alvo aarch64, Developer ID, notarização e verificação com `spctl`. |
| Windows: binários assinados (Trusted Root/Artifact Signing), passam no Smart App Control | ❌ | `scripts/release/windows.sh` só assina o pacote do atualizador (minisign). Sem Authenticode, o SmartScreen e o Smart App Control vão barrar o instalador. Precisa de conta no Artifact Signing ou certificado de CA. |
| Abertura < 2 s, UI nunca trava, memória estável | ❌ | Não medido. Depois de um travamento do WindowServer com o Mac sem memória (02/12/2026): durante a gravação, o monitor de dispositivos no macOS lê só os nomes dos dispositivos e espera os avisos do Core Audio, em vez de abrir 27 unidades de áudio a cada 2 s; as sugestões ao vivo com modelo local pausam e liberam o modelo quando o macOS sinaliza pressão de memória. Na 1.5.0, o caminho de áudio deixou de alocar a cada bloco, o banco passou a WAL com índice por reunião e a busca deixou de consultar o banco a cada tecla. Abertura e memória em sessão longa continuam sem medição. |
| Testes automatizados de UI e acessibilidade no CI | ❌ | Há testes de unidade (`bun test`), sem testes de UI nem de acessibilidade. Regra do repositório: sem CI pago; rodar localmente ou no hook `pre-push`. |

## Mapa de comandos (§18.2)

| Comando | Menu (Mac) | Atalho Mac | Atalho Windows | Barra lateral | Menu de contexto |
| --- | --- | --- | --- | --- | --- |
| Ajustes / Configurações | Meetily Live Plus > Ajustes… | ⌘, | Ctrl+, | Configurações | — |
| Verificar atualizações | Meetily Live Plus > Verificar Atualizações… | — | — | — | Bandeja |
| Nova reunião | Arquivo > Nova Reunião | ⌘N | Ctrl+N | Nova reunião | — |
| Importar áudio | Arquivo > Importar Áudio… | ⌘O | Ctrl+O | Importar áudio (beta) | — |
| Fechar janela | Arquivo > Fechar Janela | ⌘W | Alt+F4 (sistema) | — | — |
| Desfazer, Refazer, Recortar, Copiar, Colar, Selecionar tudo | Editar | ⌘Z ⇧⌘Z ⌘X ⌘C ⌘V ⌘A | Ctrl+Z Ctrl+Y Ctrl+X Ctrl+C Ctrl+V Ctrl+A (WebView) | — | Campos de texto |
| Buscar (no documento) | Editar > Buscar… | ⌘F | Ctrl+F | — | — |
| Buscar próximo / anterior | Editar > Buscar Próximo / Buscar Anterior | ⌘G / ⇧⌘G | F3 / Shift+F3 | Barra de busca (setas, Enter / Shift+Enter) | — |
| Buscar nas reuniões | Editar > Buscar nas Reuniões… | ⇧⌘F | Ctrl+Shift+F | Buscar / Perguntar | — |
| Buscar ou perguntar (paleta) | — | ⌘K | Ctrl+K | Buscar / Perguntar | — |
| Mostrar/ocultar barra lateral | Visualizar | ⌃⌘S | Ctrl+Shift+B | Recolher/Expandir | — |
| Aumentar / Diminuir / Tamanho real | Visualizar | ⌘+ / ⌘− / ⌘0 | Ctrl+= / Ctrl+− / Ctrl+0 | — | — |
| Renomear, Classificar, Gerar título, Fixar, Exportar, Obsidian, Excluir | Reunião | — | F2 (Renomear) | Página da reunião (Mais ações) | Lista e agenda |
| Tela cheia | Visualizar > Entrar em Tela Cheia | ⌃⌘F (sistema) | F11 não tratado | — | — |
| Reuniões, Agenda, Tarefas, Clientes, Perguntar | Ir | ⌘1 a ⌘5 | Ctrl+1 a Ctrl+5 | Itens de navegação | — |
| Voltar / Avançar | Ir | ⌘[ / ⌘] | Alt+Esquerda / Alt+Direita | — | — |
| Iniciar/parar gravação | Gravação | ⇧⌘R | Ctrl+Shift+R | Gravar / Parar | Bandeja |
| Pausar/retomar gravação | Gravação | ⇧⌘P | Ctrl+Shift+P | Controles da gravação | Bandeja |
| Assistente ao vivo | — | ⇧⌘L (global, configurável) | Ctrl+Shift+L | — | — |
| Atalhos de teclado | Ajuda > Atalhos de Teclado | ⌘/ | Ctrl+/ | — | — |
| Site / Enviar comentários | Ajuda | — | — | Comentários | — |
| Minimizar, Zoom, Trazer todas para a frente | Janela | ⌘M | sistema | — | — |
| Encerrar | Meetily Live Plus > Encerrar | ⌘Q | Encerrar na bandeja | — | Bandeja |

Ctrl+Shift+B foi escolhido no Windows porque Ctrl+B é negrito no editor e Ctrl+Shift+L é o atalho global do assistente ao vivo.

## Desvios declarados

- **Fechar a janela esconde na bandeja, nos dois sistemas.** O app é declarado como app de bandeja: grava em segundo plano e tem gravação automática. Encerrar fica no menu do app (⌘Q) e na bandeja. No Mac isso já é o padrão para app que continua aberto.
- **Sem menu bar no Windows.** O documento permite CommandBar na página; o app usa a barra lateral para navegação e ações, e os atalhos acima. Consequência: não há access keys (Alt + letra).
- **Barra lateral e barra superior próprias, sem Liquid Glass nem Mica.** A interface é web (Tauri); componentes nativos de toolbar e sidebar não estão disponíveis. A janela e a title bar continuam sendo as do sistema.
- **Título da janela no Mac sem limite de 15 caracteres.** Nomes de reunião longos são cortados pelo próprio macOS.
- **Buscar (⌘F / Ctrl+F) busca no documento só na página da reunião.** Lá abre uma barra que procura na transcrição e no resumo (sem diferenciar maiúsculas nem acentos), com contagem "3 de 12", anterior/próximo, Esc para fechar e destaque das ocorrências. Nas outras telas não há documento: ⌘F abre a busca nas reuniões, que também fica em ⇧⌘F / Ctrl+Shift+F.
- **Limites da busca no documento.** A transcrição é procurada nos dados (a lista é virtualizada) e, ao abrir a busca, o resto da transcrição é carregado. Ordem: transcrição, depois resumo; ir a uma ocorrência abre a aba "Transcrição" ou "Resumo", saindo de "Conversa" ou "Pessoas e tarefas" se for preciso. Não procura nos nomes de quem fala nem nas visões "Conversa" e "Pessoas". O destaque do resumo usa a CSS Custom Highlight API; sem ela (WebView antigo) a busca conta e rola, mas não pinta. "Buscar Próximo" e "Buscar Anterior" só ficam habilitados no menu na página da reunião.

## Pendências, por prioridade

1. **Assinar os binários do Windows** (Artifact Signing ou certificado de CA, RSA). Sem isso o Smart App Control bloqueia a instalação. Decisão de 1/dez/2026: fica para depois.
2. **Teste com VoiceOver e Narrator** e auditoria de teclado tela a tela (ordem de Tab, armadilhas de foco, anúncios de status).
3. **Testar no Windows**: atalhos, temas de contraste, escala de texto, Snap, 2 monitores com DPI diferente.
4. **Testar em tela de toque** (Mac com tela de toque, Windows touch).
5. **Medir abertura e memória** em sessão longa, com build de produção.
6. **Registro para agentes do sistema**: o servidor MCP local já existe ([docs/mcp.md](mcp.md)), mas o agent connector do Windows exige empacotamento MSIX e os App Intents do Mac exigem um alvo Swift nativo.
