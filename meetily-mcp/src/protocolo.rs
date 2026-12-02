//! MCP (Model Context Protocol) sobre JSON-RPC 2.0, uma mensagem por linha.
//! Só `initialize`, `ping`, `tools/list` e `tools/call`; todas as ferramentas leem.

use crate::dados::{self, Erro};
use serde_json::{json, Value};
use sqlx::SqlitePool;
use std::path::PathBuf;

const VERSAO_PROTOCOLO_PADRAO: &str = "2025-06-18";

const ERRO_PARSE: i64 = -32700;
const ERRO_REQUISICAO: i64 = -32600;
const ERRO_METODO: i64 = -32601;
const ERRO_PARAMETROS: i64 = -32602;

pub struct Servidor {
    caminho_banco: PathBuf,
    // Aberto na primeira chamada: o servidor sobe mesmo antes de o app criar o banco.
    pool: Option<SqlitePool>,
}

impl Servidor {
    pub fn new(caminho_banco: PathBuf) -> Self {
        Self { caminho_banco, pool: None }
    }

    /// Trata uma linha recebida. `None` quando não há resposta (notificação).
    pub async fn tratar_linha(&mut self, linha: &str) -> Option<String> {
        let mensagem: Value = match serde_json::from_str(linha) {
            Ok(v) => v,
            Err(_) => return Some(erro(Value::Null, ERRO_PARSE, "JSON inválido.").to_string()),
        };
        self.tratar(mensagem).await.map(|v| v.to_string())
    }

    async fn tratar(&mut self, mensagem: Value) -> Option<Value> {
        let id = mensagem.get("id").cloned();
        let metodo = mensagem.get("method").and_then(Value::as_str);
        let Some(metodo) = metodo else {
            // Resposta de um pedido nosso (não fazemos nenhum) ou lixo.
            return id.map(|id| erro(id, ERRO_REQUISICAO, "Requisição sem `method`."));
        };
        // Sem `id` é notificação (ex.: notifications/initialized): não se responde.
        let id = id?;
        let params = mensagem.get("params").cloned().unwrap_or(Value::Null);

        let resultado = match metodo {
            "initialize" => Ok(inicializar(&params)),
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": ferramentas() })),
            "tools/call" => self.chamar(&params).await,
            _ => Err((ERRO_METODO, format!("Método não suportado: {metodo}"))),
        };
        Some(match resultado {
            Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
            Err((codigo, msg)) => erro(id, codigo, &msg),
        })
    }

    async fn chamar(&mut self, params: &Value) -> Result<Value, (i64, String)> {
        let nome = params
            .get("name")
            .and_then(Value::as_str)
            .ok_or((ERRO_PARAMETROS, "`name` é obrigatório.".to_string()))?;
        let args = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
        if !ferramentas().iter().any(|f| f["name"] == nome) {
            return Err((ERRO_PARAMETROS, format!("Ferramenta desconhecida: {nome}")));
        }
        // Valida os argumentos antes de tocar no banco.
        let chamada = Chamada::de(nome, &args).map_err(|e| (ERRO_PARAMETROS, e))?;

        let saida = match self.pool().await {
            Ok(pool) => chamada.executar(pool).await,
            Err(e) => Err(e),
        };
        match saida {
            Ok(valor) => Ok(json!({
                "content": [{ "type": "text", "text": serde_json::to_string_pretty(&valor).unwrap_or_default() }],
                "structuredContent": valor,
                "isError": false,
            })),
            Err(Erro::Parametro(msg)) => Err((ERRO_PARAMETROS, msg)),
            Err(Erro::Execucao(msg)) => {
                // Só o nome da ferramenta vai para o stderr; nunca argumentos ou conteúdo.
                eprintln!("meetily-mcp: {nome} terminou com erro");
                Ok(json!({ "content": [{ "type": "text", "text": msg }], "isError": true }))
            }
        }
    }

    async fn pool(&mut self) -> Result<&SqlitePool, Erro> {
        if self.pool.is_none() {
            self.pool = Some(dados::abrir_somente_leitura(&self.caminho_banco).await?);
        }
        Ok(self.pool.as_ref().expect("pool acabou de ser aberto"))
    }
}

enum Chamada {
    Listar { limite: i64 },
    Buscar { texto: String, limite: usize },
    Resumo { id: String },
    Transcricao { id: String, limite: usize },
}

impl Chamada {
    fn de(nome: &str, args: &Value) -> Result<Self, String> {
        let inteiro = |campo: &str| -> Result<Option<i64>, String> {
            match args.get(campo) {
                None | Some(Value::Null) => Ok(None),
                Some(v) => v.as_i64().map(Some).ok_or(format!("`{campo}` deve ser um número inteiro.")),
            }
        };
        let texto = |campo: &str| -> Result<String, String> {
            args.get(campo)
                .and_then(Value::as_str)
                .map(str::to_owned)
                .ok_or(format!("`{campo}` é obrigatório e deve ser texto."))
        };
        Ok(match nome {
            "listar_reunioes" => Chamada::Listar {
                limite: dados::limitar(inteiro("limite")?, dados::LIMITE_REUNIOES_PADRAO, dados::LIMITE_REUNIOES_MAX),
            },
            "buscar_transcricoes" => Chamada::Buscar {
                texto: texto("texto")?,
                limite: dados::limitar(
                    inteiro("limite")?,
                    dados::LIMITE_TRECHOS_PADRAO as i64,
                    dados::LIMITE_TRECHOS_MAX as i64,
                ) as usize,
            },
            "ler_resumo" => Chamada::Resumo { id: texto("reuniao_id")? },
            "ler_transcricao" => Chamada::Transcricao {
                id: texto("reuniao_id")?,
                limite: dados::limitar(
                    inteiro("limite_caracteres")?,
                    dados::LIMITE_CARACTERES_PADRAO as i64,
                    dados::LIMITE_CARACTERES_MAX as i64,
                ) as usize,
            },
            outro => return Err(format!("Ferramenta desconhecida: {outro}")),
        })
    }

    async fn executar(self, pool: &SqlitePool) -> Result<Value, Erro> {
        match self {
            Chamada::Listar { limite } => dados::listar_reunioes(pool, limite).await,
            Chamada::Buscar { texto, limite } => dados::buscar_transcricoes(pool, &texto, limite).await,
            Chamada::Resumo { id } => dados::ler_resumo(pool, &id).await,
            Chamada::Transcricao { id, limite } => dados::ler_transcricao(pool, &id, limite).await,
        }
    }
}

fn inicializar(params: &Value) -> Value {
    let versao = params
        .get("protocolVersion")
        .and_then(Value::as_str)
        .unwrap_or(VERSAO_PROTOCOLO_PADRAO);
    json!({
        "protocolVersion": versao,
        "capabilities": { "tools": { "listChanged": false } },
        "serverInfo": { "name": "meetily", "title": "Meetily Live Plus", "version": env!("CARGO_PKG_VERSION") },
        "instructions": "Consulta somente leitura das reuniões gravadas no Meetily Live Plus deste computador: \
            lista reuniões, busca nas transcrições e lê resumos e transcrições. Não grava, não apaga, \
            não grava áudio e não envia dados para fora. Use listar_reunioes ou buscar_transcricoes \
            para achar o id da reunião antes de ler_resumo ou ler_transcricao.",
    })
}

fn somente_leitura() -> Value {
    json!({ "readOnlyHint": true, "destructiveHint": false, "idempotentHint": true, "openWorldHint": false })
}

fn ferramentas() -> Vec<Value> {
    vec![
        json!({
            "name": "listar_reunioes",
            "title": "Listar reuniões",
            "description": "Lista as reuniões gravadas no Meetily, da mais recente para a mais antiga, com id, título, datas de criação e atualização, se há resumo pronto e quantos segmentos de transcrição existem.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "limite": { "type": "integer", "minimum": 1, "maximum": dados::LIMITE_REUNIOES_MAX, "default": dados::LIMITE_REUNIOES_PADRAO, "description": "Quantas reuniões devolver." }
                },
                "additionalProperties": false
            },
            "annotations": somente_leitura(),
        }),
        json!({
            "name": "buscar_transcricoes",
            "title": "Buscar nas transcrições",
            "description": "Procura um texto nas transcrições de todas as reuniões, sem diferenciar maiúsculas de minúsculas (acentos precisam coincidir), e devolve trechos curtos com o id e o título da reunião.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "texto": { "type": "string", "minLength": 1, "maxLength": dados::TAMANHO_MAX_BUSCA, "description": "Texto a procurar." },
                    "limite": { "type": "integer", "minimum": 1, "maximum": dados::LIMITE_TRECHOS_MAX, "default": dados::LIMITE_TRECHOS_PADRAO, "description": "Quantos trechos devolver." }
                },
                "required": ["texto"],
                "additionalProperties": false
            },
            "annotations": somente_leitura(),
        }),
        json!({
            "name": "ler_resumo",
            "title": "Ler resumo",
            "description": "Devolve o resumo em Markdown de uma reunião. Se o resumo ainda não existe ou está sendo gerado, informa o status e devolve resumo nulo.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "reuniao_id": { "type": "string", "description": "Id da reunião (de listar_reunioes ou buscar_transcricoes)." }
                },
                "required": ["reuniao_id"],
                "additionalProperties": false
            },
            "annotations": somente_leitura(),
        }),
        json!({
            "name": "ler_transcricao",
            "title": "Ler transcrição",
            "description": "Devolve a transcrição de uma reunião em ordem cronológica, uma fala por linha com horário e, quando houver, o nome de quem falou. Textos longos são cortados no limite de caracteres e marcados como truncados.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "reuniao_id": { "type": "string", "description": "Id da reunião." },
                    "limite_caracteres": { "type": "integer", "minimum": 1, "maximum": dados::LIMITE_CARACTERES_MAX, "default": dados::LIMITE_CARACTERES_PADRAO, "description": "Tamanho máximo do texto devolvido." }
                },
                "required": ["reuniao_id"],
                "additionalProperties": false
            },
            "annotations": somente_leitura(),
        }),
    ]
}

fn erro(id: Value, codigo: i64, mensagem: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "error": { "code": codigo, "message": mensagem } })
}

#[cfg(test)]
mod testes {
    use super::*;
    use crate::dados::testes::banco_de_teste;

    async fn enviar(s: &mut Servidor, msg: Value) -> Value {
        let linha = s.tratar_linha(&msg.to_string()).await.expect("esperava resposta");
        serde_json::from_str(&linha).unwrap()
    }

    #[tokio::test]
    async fn fluxo_completo() {
        let (_dir, caminho) = banco_de_teste(false).await;
        let mut s = Servidor::new(caminho);

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"t","version":"0"}}})).await;
        assert_eq!(r["result"]["protocolVersion"], "2025-03-26");
        assert_eq!(r["result"]["serverInfo"]["name"], "meetily");

        assert!(s.tratar_linha(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#).await.is_none());

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":2,"method":"tools/list"})).await;
        let nomes: Vec<&str> = r["result"]["tools"].as_array().unwrap().iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert_eq!(nomes, ["listar_reunioes", "buscar_transcricoes", "ler_resumo", "ler_transcricao"]);

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"listar_reunioes","arguments":{"limite":5}}})).await;
        assert_eq!(r["result"]["isError"], false);
        assert_eq!(r["result"]["structuredContent"]["total"], 2);

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"buscar_transcricoes","arguments":{"texto":"PRAZO"}}})).await;
        assert_eq!(r["result"]["structuredContent"]["trechos"][0]["reuniao_id"], "m1");

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"ler_resumo","arguments":{"reuniao_id":"m1"}}})).await;
        assert!(r["result"]["content"][0]["text"].as_str().unwrap().contains("Prazo na sexta"));

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"ler_transcricao","arguments":{"reuniao_id":"m2"}}})).await;
        assert!(r["result"]["structuredContent"]["transcricao"].as_str().unwrap().contains("Bruno: Bom dia"));
    }

    #[tokio::test]
    async fn erros_do_protocolo() {
        let (_dir, caminho) = banco_de_teste(false).await;
        let mut s = Servidor::new(caminho);

        let r: Value = serde_json::from_str(&s.tratar_linha("{nao é json").await.unwrap()).unwrap();
        assert_eq!(r["error"]["code"], ERRO_PARSE);

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":1,"method":"resources/list"})).await;
        assert_eq!(r["error"]["code"], ERRO_METODO);

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"apagar_reuniao","arguments":{}}})).await;
        assert_eq!(r["error"]["code"], ERRO_PARAMETROS);

        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"ler_resumo","arguments":{}}})).await;
        assert_eq!(r["error"]["code"], ERRO_PARAMETROS);

        // Reunião inexistente é erro de execução, não de protocolo.
        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"ler_transcricao","arguments":{"reuniao_id":"nao-existe"}}})).await;
        assert_eq!(r["result"]["isError"], true);
    }

    #[tokio::test]
    async fn banco_ausente_vira_erro_de_ferramenta() {
        let dir = tempfile::tempdir().unwrap();
        let mut s = Servidor::new(dir.path().join("nao-existe.sqlite"));
        let r = enviar(&mut s, json!({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"listar_reunioes"}})).await;
        assert_eq!(r["result"]["isError"], true);
        assert!(r["result"]["content"][0]["text"].as_str().unwrap().contains("não encontrado"));
    }
}
