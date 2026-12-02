# Servidor MCP do Meetily (somente leitura)

O `meetily-mcp` é um servidor [MCP](https://modelcontextprotocol.io) local que deixa um agente de IA (Claude Code, Codex e outros clientes MCP) consultar as reuniões gravadas neste computador. Ele atende em parte ao item opcional de exposição a agentes do `REQUISITOS_DESKTOP.md` (§14): o servidor existe, mas o registro como agent connector do Windows e os App Intents do Mac estão pendentes (ver o fim desta página). O agente só lê o que a própria interface já mostra e não ganha nenhuma ação que a interface não ofereça.

## O que expõe

| Ferramenta | Entrada | Saída |
| --- | --- | --- |
| `listar_reunioes` | `limite` (padrão 20, máximo 200) | id, título, datas de criação e atualização, se há resumo pronto e quantos segmentos de transcrição existem, da mais recente para a mais antiga |
| `buscar_transcricoes` | `texto` (até 200 caracteres), `limite` (padrão 10, máximo 50) | trechos curtos (cerca de 80 caracteres de cada lado da ocorrência) com id e título da reunião e o horário da fala |
| `ler_resumo` | `reuniao_id` | resumo em Markdown (a chave `markdown` de `summary_processes.result`). Sem resumo pronto, devolve o status e `resumo: null` |
| `ler_transcricao` | `reuniao_id`, `limite_caracteres` (padrão 20.000, máximo 200.000) | falas em ordem cronológica, uma por linha com horário e quem falou, cortadas no limite e marcadas com `truncada` |

A busca não diferencia maiúsculas de minúsculas, inclusive em letras acentuadas ("REUNIÃO" acha "reunião"). Os acentos, porém, precisam coincidir: "reuniao" não acha "reunião".

Reunião inexistente ou banco ausente voltam como erro da ferramenta (`isError: true`). Argumento inválido ou ferramenta desconhecida voltam como erro JSON-RPC `-32602`.

## Só leitura

- O banco abre com `SQLITE_OPEN_READONLY` e `PRAGMA query_only = ON`. Um teste confirma que um `INSERT` pela mesma conexão é recusado.
- Não há ferramenta que grave, apague, inicie ou pare gravação, gere resumo ou envie dados. O processo não abre conexão de rede.
- O servidor funciona com o app aberto ou fechado: o banco do app está em modo WAL (padrão do `sqlx` ao criá-lo) e pode ser lido enquanto o app escreve, o que também é coberto por teste. Com o app fechado, o SQLite pode deixar os arquivos auxiliares `meeting_minutes.sqlite-wal` e `-shm` ao lado do banco. Eles são reaproveitados pelo app e não mudam o conteúdo do banco.
- O stdout leva só o protocolo. O stderr recebe apenas avisos sem conteúdo de reunião (por exemplo, "ler_transcricao terminou com erro"). Argumentos e textos nunca são registrados.
- O que as ferramentas devolvem vai para o agente e, portanto, para o provedor do modelo que ele usa. Registre o servidor só em agentes com os quais você aceita compartilhar o conteúdo das reuniões.

## Onde fica o banco

Sem `--db`, o servidor usa o mesmo arquivo do app, `meeting_minutes.sqlite`, no diretório de dados do identificador `com.techfernandes.meetilylive`:

| Sistema | Caminho |
| --- | --- |
| macOS | `~/Library/Application Support/com.techfernandes.meetilylive/meeting_minutes.sqlite` |
| Windows | `%APPDATA%\com.techfernandes.meetilylive\meeting_minutes.sqlite` |
| Linux | `~/.local/share/com.techfernandes.meetilylive/meeting_minutes.sqlite` |

O servidor nunca cria esse arquivo. Se ele não existir (o app ainda não foi aberto), cada chamada devolve um erro explicando isso. `--db <caminho>` aponta para outro banco, o que é útil para testes com dados sintéticos.

## Compilar

O servidor é um crate próprio do workspace (`meetily-mcp/`, ao lado de `llama-helper/`). Na raiz do repositório:

```sh
cargo build --release -p meetily-mcp     # binário em target/release/meetily-mcp
cargo test -p meetily-mcp                # testes com SQLite temporário criado pelas migrations
```

O binário não entra no instalador do app. Ele não ficou em `frontend/src-tauri/src/bin/` porque o `tauri-cli` inclui no bundle todo binário que encontra ali (e o assina e notariza junto com o app) e passaria a exigir `default-run` no pacote do app. Como crate separado, ele também compila sem whisper, llama e Tauri.

## Registrar no Claude Code

```sh
claude mcp add meetily -- /caminho/para/meetily-live/target/release/meetily-mcp
```

Para outro banco: `claude mcp add meetily -- /caminho/para/meetily-mcp --db /caminho/teste.sqlite`. Confira com `claude mcp list`. Outros clientes MCP usam o mesmo comando como servidor `stdio`.

Teste manual sem cliente (uma mensagem JSON por linha):

```sh
printf '%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{}}}' \
  '{"jsonrpc":"2.0","method":"notifications/initialized"}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' \
  '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"listar_reunioes","arguments":{"limite":5}}}' \
  | target/release/meetily-mcp --db /caminho/teste.sqlite
```

## Pendências

- **Agent connector no Windows.** Para aparecer como conector de agente do Windows 11, o servidor precisa ser declarado no manifesto de um pacote MSIX, com a extensão de app correspondente e identidade de pacote. Hoje o app sai como instalador NSIS, sem MSIX, então o registro fica para quando houver empacotamento MSIX. Até lá, o binário funciona em qualquer cliente MCP configurado à mão.
- **App Intents no Mac.** App Intents são declarados em Swift, num alvo nativo, e o Xcode gera os metadados (`Metadata.appintents`) na compilação. O app é Rust/Tauri sem alvo Swift, então isso exigiria um alvo Swift no projeto, compilado pelo Xcode e embutido no bundle. Fica pendente.
- **Ações além da leitura.** Se um dia o servidor passar a disparar ações (iniciar gravação, gerar resumo), elas precisam das mesmas permissões e confirmações da interface (§14) e de um canal com o app em execução, não do acesso direto ao banco.
