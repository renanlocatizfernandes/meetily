<!-- Origem: "Prompt de requisitos para apps desktop macOS 27 e Windows 11 (2026-2027)", Renan Locatiz Fernandes, 1/dez/2026. Só a seção 0 foi preenchida para o Meetily Live Plus. -->

# PROMPT DE REQUISITOS: APP DESKTOP macOS 27+ / iPadOS 27 (janela) / WINDOWS 11 (padrão 2026-2027)

Você é engenheiro desktop sênior e designer de produto. Projete, implemente e revise o app abaixo seguindo TODOS os requisitos deste documento. Se um requisito conflitar com um pedido meu, aponte o conflito antes de seguir. Se a documentação oficial (Apple HIG, Microsoft Learn / Windows app design, Fluent) tiver mudado depois deste documento, siga a plataforma e me avise.

Níveis: DEVE = obrigatório. DEVERIA = padrão, só quebre com justificativa escrita. PODE = opcional.

## 0. CONTEXTO DO APP
- Nome: Meetily Live Plus
- Objetivo em uma frase: gravar reuniões, transcrever o áudio no próprio computador e gerar resumos, tarefas e respostas sobre o que foi dito.
- Tipo: baseado em biblioteca/banco de dados (reuniões em SQLite) com utilitário de bandeja (gravação em segundo plano e gravação automática).
- Público e duração típica de uso: profissionais em reuniões de 30 min a 2 h; o app fica aberto o dia todo, em segundo plano, e é usado em sessões curtas de revisão entre reuniões.
- Tarefas principais: (1) gravar uma reunião (microfone + áudio do sistema) com transcrição ao vivo; (2) revisar transcrição, resumo e tarefas de uma reunião; (3) buscar e perguntar sobre reuniões passadas; (4) acompanhar agenda, tarefas e clientes; (5) importar um áudio já gravado.
- Plataformas: macOS 27+ (Apple silicon) | Windows 11 (25H2/26H2) | Windows 10 (ESU, só compatibilidade até out/2027). Também há build Linux (deb/AppImage), fora do escopo deste documento. iPadOS: não.
- Stack: Tauri 2 (Rust) com interface Next.js 14 / React 18 exportada como site estático.
- Distribuição: Developer ID fora da loja (dmg assinado e notarizado) no Mac; instalador próprio MSI/NSIS no Windows; atualização automática pelo updater do Tauri via GitHub Releases (pacotes assinados com minisign).
- Tem conta? Não. Trabalha offline? Sim (transcrição local com Whisper/Parakeet; resumo com modelo local ou provedor na nuvem, se a pessoa configurar). Usa IA? Sim. Abre/salva arquivos? Importa áudio, exporta transcrição e resumo. Precisa de rede local? Só localhost (Ollama, se usado).

Estado de conformidade, mapa de comandos e desvios: [docs/conformidade-desktop.md](docs/conformidade-desktop.md).

## 1. Princípios
1. Nativo primeiro: janelas, barras, menus, diálogos, seletores de arquivo e controles do sistema antes de qualquer componente próprio. Não criar moldura de janela nem botões de janela customizados que imitem o sistema.
2. Cada plataforma com sua convenção: no Mac, menu bar, toolbar e sidebar com Liquid Glass; no Windows, title bar, NavigationView e CommandBar com Fluent e Mica. Mesma arquitetura de informação, aparência e atalhos nativos de cada lado.
3. Teclado e mouse são as entradas principais. Toque (Mac com tela de toque, Windows touch, iPad) é complemento: nunca a única forma, nunca ignorado.
4. Todo comando é encontrável: está em um menu, tem atalho quando frequente e aparece na toolbar só se for muito usado.
5. Janela redimensionável, estado restaurado, trabalho nunca perdido (autosave e desfazer).
6. Acessível por padrão: WCAG 2.2 AA, leitor de tela (VoiceOver / Narrator), navegação 100% por teclado, temas de contraste.

## 2. Janelas
- DEVE ser redimensionável, com tamanho mínimo que não quebre o layout e sem tamanho máximo artificial. Conteúdo reflui; nada esticado em tela ultralarga (limitar largura de texto a 45-75 caracteres por linha).
- DEVE lembrar tamanho, posição, painéis abertos e seleção entre sessões, inclusive com múltiplos monitores e monitor desconectado.
- Janela principal (navegação + conteúdo) e janelas auxiliares (uma tarefa, sem navegação, com botão de fechar). Não abrir janela nova por padrão; oferecer "Abrir em nova janela" no menu de contexto e no menu Arquivo.
- Mac: suportar tela cheia (menu Visualizar > Entrar em Tela Cheia), estados principal/chave/inativa do sistema, e não colocar nada crítico na borda inferior (a janela costuma ficar parcialmente fora da tela). Título da janela = conteúdo atual, até 15 caracteres, nunca o nome do app.
- Windows: suportar Snap Layouts (não substituir o botão maximizar sem reimplementar o menu de snap), maximizar/restaurar com duplo clique na title bar, multi-monitor com DPI diferente (per-monitor DPI aware v2).
- iPadOS 27: funcionar em tela cheia e em janela livre; controles da janela não podem cobrir itens da toolbar; suportar múltiplas janelas.
- Fechar a última janela: app de documento continua aberto no Mac (comportamento padrão); utilitário de janela única pode encerrar. No Windows, fechar a janela principal encerra o app, salvo app de bandeja declarado.

## 3. Navegação
- Até 7 seções de mesmo nível: estrutura plana. Mais que isso ou relação pai/filho clara: hierarquia.
- Mac: sidebar à esquerda para seções e coleções (no máximo 2 níveis, com grupos rotulados e disclosure). Mais profundidade: split view de 3 colunas (sidebar, lista, detalhe). Permitir ocultar a sidebar (botão + menu Visualizar), sem ocultar por padrão. Ícones da sidebar seguem a cor de destaque do sistema.
- Windows: NavigationView. À esquerda quando há mais de 5 itens; no topo quando são poucos e devem ficar todos visíveis. TabView quando o usuário abre, fecha e reorganiza documentos. BreadcrumbBar a partir de 3 níveis.
- Lista/detalhe para inbox, cadastros e entrada de dados.
- Evitar "pogo-sticking" (subir um nível e descer de novo para ver conteúdo relacionado).
- Voltar/avançar (quando houver histórico): Mac com botões na toolbar e Cmd+[ / Cmd+]; Windows com botão voltar na title bar e Alt+Esquerda. Diálogos e modos temporários não entram no histórico.
- Busca global visível (campo de busca na toolbar no Mac, no centro da title bar no Windows) e atalho Cmd/Ctrl+F (no documento) e Cmd/Ctrl+K PODE abrir paleta de comandos.

## 4. Menu bar e comandos (Mac e iPad) / menus (Windows)
- Mac e iPad: DEVE ter menu bar completo na ordem padrão: [NomeDoApp], Arquivo, Editar, Formatar (se houver texto formatado), Visualizar, menus do app, Janela, Ajuda.
- Menu do app: Sobre (primeiro, isolado), Ajustes... (Cmd+,), Ocultar, Encerrar (Cmd+Q). Nome curto do app (até 16 caracteres).
- Arquivo: Novo [Item], Abrir..., Abrir Recentes, Fechar (Cmd+W), Salvar (com autosave), Duplicar (preferir a "Salvar Como"), Renomear..., Exportar Como..., Imprimir... quando fizer sentido.
- Editar: Desfazer [ação] / Refazer [ação] com o nome da ação, Recortar, Copiar, Colar, Apagar, Selecionar Tudo, Buscar.
- Visualizar: existe mesmo que só tenha Tela Cheia. Itens de mostrar/ocultar refletem o estado atual ("Ocultar Barra Lateral" quando visível).
- Janela: existe mesmo com uma só janela (Minimizar, Zoom) para quem usa só teclado.
- Itens indisponíveis ficam desabilitados, não somem. Reticências (...) quando o comando pede mais informação antes de executar.
- TODO comando da toolbar e de menus de contexto DEVE existir também no menu bar (no Mac a toolbar pode ser oculta ou customizada).
- Windows: comandos principais na CommandBar da página (botões com rótulo/ícone e overflow "..."). App com muitos comandos PODE usar MenuBar (Arquivo, Editar, Exibir...) no topo da janela. Mostrar o atalho no item de menu e no tooltip.

## 5. Toolbar, title bar e command bar
- Mac: toolbar com itens de navegação e mostrar/ocultar sidebar à esquerda, comandos comuns no centro (customizáveis, vão para overflow automático), itens que sempre ficam visíveis, busca e ação primária à direita. No máximo 3 grupos. Uma única ação primária com estilo proeminente, à direita. Símbolos do sistema (SF Symbols) sem borda; texto só quando não há símbolo claro, separado dos itens com ícone. Não criar overflow manual. Permitir personalizar a toolbar em apps de uso longo. Não pintar fundo de toolbar: deixar o Liquid Glass agir.
- Windows: title bar padrão de 32 px (48 px com busca ou foto do usuário), fundo Mica, ícone 16x16 a 16 px da borda, título em Segoe UI Variable estilo caption, botões minimizar/maximizar/fechar do sistema. Todo espaço vazio e não interativo da title bar é arrastável. Clique direito na área vazia abre o menu do sistema. Elementos ficam semitransparentes com a janela inativa. Respeitar tema claro/escuro e alto contraste.
- Windows: se a navegação principal for por abas, as abas ocupam a title bar e os botões de janela ficam ancorados à direita.

## 6. Menus de contexto
- Clique direito (e toque longo no toque, Control+clique no Mac, tecla Menu/Shift+F10 no Windows) abre menu de contexto em todo item selecionável.
- Só ações sobre o item ou seleção, em grupos curtos; mais usadas no topo; destrutivas por último e separadas.
- Mesmo comando com o mesmo nome e o mesmo ícone em todo lugar; atalho mostrado à direita.
- Menu de contexto é atalho: a ação também existe no menu bar ou na command bar.
- Windows: integração com o menu de contexto do Explorer só pelo modelo novo do Windows 11 (sem poluir o menu raiz).

## 7. Teclado e atalhos
- DEVE ser 100% operável por teclado: ordem de Tab lógica, foco sempre visível, sem armadilha de foco, Esc fecha diálogos/popovers, Enter aciona o botão padrão.
- Atalhos padrão sem redefinir. Mac (Cmd): N novo, O abrir, S salvar, W fechar, Q encerrar, Z desfazer, Shift+Z refazer, X/C/V, A selecionar tudo, F buscar, P imprimir, vírgula Ajustes. Windows (Ctrl): N, O, S, W, P, Z desfazer, Y refazer, X/C/V, A, F buscar, H substituir, F2 renomear, F5 atualizar, Del apagar com desfazer, F6 alternar painel, Ctrl+/Ctrl- zoom, Alt+F4 fechar.
- Atalhos próprios só para comandos frequentes, fáceis com uma mão, sem conflitar com o sistema ou tecnologia assistiva, e localizáveis (atalhos mudam por idioma).
- Atalhos visíveis em menus e tooltips. PODE ter tela "Atalhos de teclado" (Cmd/Ctrl+/ ou ?).
- Windows: access keys (Alt + letra sublinhada) nos menus e na command bar.
- Mac: suportar Acesso Total por Teclado.

## 8. Mouse, trackpad, toque e arrastar e soltar
- Hover mostra estado e tooltip (com atalho) em botões de ícone; nunca esconder ação essencial só no hover (toque não tem hover).
- Seleção precisa: clique, Shift+clique (intervalo), Cmd/Ctrl+clique (múltipla), arrastar para selecionar em listas e grades.
- Gestos padrão de trackpad: rolagem com dois dedos, pinçar para zoom, deslizar para voltar onde houver histórico. Não redefinir gestos do sistema.
- Toque (Mac com tela de toque, Windows touch, iPad): alvos de pelo menos 44x44 pt/px nas ações principais, controles que crescem ao toque, sem mudar a densidade para mouse. Toque para tarefas curtas; trabalho longo continua no teclado.
- Arrastar e soltar DEVE funcionar: dentro do app (reordenar, mover), entre apps e com o Finder/Explorer (arquivos, texto, imagens). Mostrar destino válido, cursor certo, e permitir cancelar com Esc. Toda operação de arrastar tem alternativa sem arrasto (menu "Mover para...", Recortar/Colar, botões) (WCAG 2.5.7).
- Windows: rolagem horizontal com Shift+roda; Háptico de touchpad onde suportado PODE ser usado com moderação.

## 9. Layout e visual
- Densidade de desktop: aproveitar a tela grande com menos níveis e menos modais, sem apertar demais. Painéis redimensionáveis (sidebar, inspetor à direita).
- Mac: Liquid Glass só nas barras e controles, nunca no conteúdo. Respeitar o slider de transparência, Reduzir Transparência e Aumentar Contraste. Cantos concêntricos com a janela em componentes próprios. Cor de destaque do sistema.
- Windows: Mica como fundo de janelas de vida longa, Acrylic em superfícies transitórias (flyouts). Cantos arredondados do Windows 11, Segoe UI Variable, ícones Segoe Fluent / Fluent System Icons, cor de destaque do sistema.
- Tema claro, escuro e alto contraste completos, por tokens semânticos, seguindo o sistema por padrão.
- Tipografia escalável: Windows text scaling até 225%; Mac tamanho de texto do sistema e tamanho da sidebar (pequeno/médio/grande).
- Ícone do app: no Mac, formato padrão do sistema com camadas (Icon Composer); no Windows, ativos em todos os tamanhos, nítidos em claro e escuro.

## 10. Acessibilidade (mínimo WCAG 2.2 AA)
- Contraste: texto 4,5:1, texto grande e elementos funcionais 3:1, em claro e escuro. Alto contraste não substitui contraste bom no padrão.
- Nome, papel, valor e estado acessíveis em todo controle (NSAccessibility/SwiftUI accessibility; UI Automation com automation peers em controles próprios).
- Ordem de leitura igual à visual; landmarks e cabeçalhos para navegação rápida.
- Testado com VoiceOver (Mac), Narrator (Windows), Controle por Voz / Acesso por Voz, teclado só, zoom de tela e temas de contraste do Windows.
- Cor nunca é o único indicador. Respeitar Reduzir Movimento / animações desligadas.
- Nada pisca mais de 3 vezes por segundo. Limites de tempo ajustáveis. Mensagens de status anunciadas.
- Microsoft Store: declarar acessibilidade só depois de passar no checklist.

## 11. Arquivos, salvar e desfazer
- Autosave periódico e recuperação após falha; o usuário nunca perde trabalho por fechar ou travar.
- Desfazer/Refazer em toda edição, em múltiplos níveis, mostrando o resultado (rolar até o que mudou). Ação destrutiva: preferir desfazer a confirmar; exclusão sem volta pede confirmação com verbo no botão.
- Usar seletores de arquivo do sistema; lembrar última pasta; aceitar arrastar arquivo para a janela e para o ícone do app.
- Abrir Recentes com nomes reconhecíveis, sem caminho completo, mais recente primeiro.
- Mac: versões e Reverter quando houver autosave; suportar iCloud Drive se o app for de documentos. Windows: registrar tipos de arquivo e lista de atalhos (jump list) quando fizer sentido.

## 12. Feedback, estados e notificações
- Resposta visual em até 100 ms; indicador acima de 1 s; progresso com estimativa e cancelamento em operações longas. Não travar a interface: trabalho pesado fora da thread de UI.
- Estados por tela: carregando, vazio (explica e oferece ação), erro (o que houve, como resolver, tentar de novo), offline, sem permissão.
- Mensagens em linguagem simples, sem código cru, sem culpar o usuário.
- Notificações do sistema só para o que importa quando o app não está em foco; agrupadas; abrem o contexto certo; respeitam Foco / Não Perturbe.
- Utilitário de menu bar (Mac) ou bandeja (Windows): ícone monocromático do sistema, menu curto, opção de abrir a janela principal e de sair; não iniciar com o sistema sem o usuário escolher.

## 13. Ajustes / Configurações
- Mac: janela de Ajustes pelo menu do app (Cmd+,), só ajustes do app; ajustes de documento ficam no menu Arquivo. Mudanças aplicam na hora, sem botão Salvar.
- Windows: página Configurações dentro do app (item no rodapé da NavigationView), com seções e controles padrão; PODE responder a Ctrl+,.
- Valores padrão sensatos; o app funciona sem configurar nada.

## 14. IA e agentes (se houver)
- Mostrar claramente onde há IA; usuário edita, desfaz, tenta de novo e descarta; confirmação antes de ação irreversível.
- Progresso específico ("Resumindo 12 arquivos"), aviso de que pode errar, caminho sem IA quando possível.
- Preferir modelo no aparelho para dado pessoal (Foundation Models no Mac, Windows AI APIs) e dizer o que vai para a nuvem.
- PODE expor funções do app para agentes: App Intents no Mac; servidor MCP registrado como agent connector no Windows. Ações expostas seguem as mesmas permissões e confirmações da interface.

## 15. Performance, atualização e instalação
- Abrir em menos de 2 s até a janela utilizável; animações a 60 fps (120 Hz no ProMotion); memória estável em sessões de horas.
- Atualização automática segura (Sparkle no Mac fora da loja; Store, MSIX ou WinGet no Windows), com notas da versão e sem interromper trabalho.
- Instalação e desinstalação limpas; não exigir administrador sem necessidade; dados do usuário em pastas padrão do sistema.

## 16. Distribuição, assinatura e segurança
- Mac: build arm64 nativo (macOS 27 roda só em Apple silicon; apps só Intel param de rodar no macOS 28). Fora da Mac App Store: assinatura Developer ID, Hardened Runtime e notarização. Na loja: App Sandbox e permissões mínimas.
- Windows: assinar todos os EXE e DLL com certificado de CA do Microsoft Trusted Root Program ou Artifact Signing, RSA (evitar ECC), para passar no SmartScreen e no Smart App Control. Não fixar a configuração de assinatura esperada no código (troca de CAs e pós-quântico em 2027).
- Windows App SDK 2.x atualizado (versões têm data de fim de suporte).
- Electron: nodeIntegration false, contextIsolation true, sandbox true, IPC com lista permitida, CSP, nenhum conteúdo remoto com Node.
- Segredos no Keychain / Credential Manager; TLS; logs sem dados pessoais; LGPD/GDPR.

## 17. Multiplataforma (Electron, Tauri, Flutter, MAUI, Avalonia)
- Menu bar nativo no Mac (não menu dentro da janela); title bar e caption buttons nativos ou fiéis no Windows.
- Atalhos com Cmd no Mac e Ctrl no Windows, nunca o mesmo para os dois.
- Seletores de arquivo, notificações, tray/menu bar e arrastar e soltar pelas APIs nativas.
- Acessibilidade exposta à árvore nativa (VoiceOver e Narrator conseguem ler tudo).

## 18. Entregáveis
1. Mapa de janelas e navegação (janela principal, auxiliares, painéis, diálogos).
2. Mapa de comandos: cada comando com menu, atalho Mac, atalho Windows, toolbar/command bar e menu de contexto.
3. Para cada tela: objetivo, ação primária, componentes nativos no Mac e no Windows, estados, comportamento ao redimensionar.
4. Tokens de design (claro, escuro, alto contraste, tipografia escalável).
5. Código com acessibilidade e testes. Lista de desvios com motivo.

## 19. Critérios de aceite (checklist de PR e release)
- [ ] Mac: menu bar completo na ordem padrão, com menus Visualizar e Janela; todo comando da toolbar está no menu bar
- [ ] Windows: title bar com área de arraste correta, Snap Layouts funcionando, Mica e estado inativo
- [ ] Janela redimensiona sem quebrar, lembra tamanho/posição/estado, funciona em 2 monitores com DPI diferente
- [ ] 100% operável por teclado, foco visível, atalhos padrão funcionando e mostrados em menus/tooltips
- [ ] Menu de contexto em todo item selecionável; ações também existem em menu
- [ ] Arrastar e soltar dentro do app e com Finder/Explorer, com alternativa sem arrasto
- [ ] Autosave, recuperação após falha e desfazer em múltiplos níveis
- [ ] Temas claro, escuro e alto contraste; texto até 225% (Windows) sem cortar
- [ ] Testado com VoiceOver e Narrator
- [ ] Toque funciona nas ações principais (Mac com tela de toque, Windows touch, iPad)
- [ ] Todos os estados (carregando, vazio, erro, offline) definidos
- [ ] Mac: arm64 nativo, assinado e notarizado (ou sandbox na loja)
- [ ] Windows: binários assinados (Trusted Root/Artifact Signing), passam no Smart App Control
- [ ] Abertura < 2 s, UI nunca trava, memória estável em uso longo
- [ ] Testes automatizados de UI e acessibilidade no CI
