//! Acesso somente leitura ao banco SQLite do Meetily Live Plus.
//!
//! As tabelas e colunas vêm de `frontend/src-tauri/migrations/`:
//! `meetings`, `transcripts` e `summary_processes`. Nada aqui grava no banco:
//! a conexão abre com `SQLITE_OPEN_READONLY` e `PRAGMA query_only = ON`.

use futures_util::TryStreamExt;
use serde_json::{json, Value};
use sqlx::sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions};
use sqlx::Row;
use std::path::{Path, PathBuf};

/// `identifier` do `frontend/src-tauri/tauri.conf.json` (conferido em teste).
pub const IDENTIFICADOR_APP: &str = "com.techfernandes.meetilylive";
/// Nome do arquivo usado por `DatabaseManager::new_from_app_handle`.
pub const ARQUIVO_BANCO: &str = "meeting_minutes.sqlite";

pub const LIMITE_REUNIOES_PADRAO: i64 = 20;
pub const LIMITE_REUNIOES_MAX: i64 = 200;
pub const LIMITE_TRECHOS_PADRAO: usize = 10;
pub const LIMITE_TRECHOS_MAX: usize = 50;
pub const LIMITE_CARACTERES_PADRAO: usize = 20_000;
pub const LIMITE_CARACTERES_MAX: usize = 200_000;
pub const TAMANHO_MAX_BUSCA: usize = 200;
/// Caracteres de contexto mostrados antes e depois de cada ocorrência.
const JANELA_TRECHO: usize = 80;

/// Erros das ferramentas. As mensagens vão para o agente, nunca para o stderr.
#[derive(Debug, PartialEq)]
pub enum Erro {
    /// Argumento inválido: vira erro JSON-RPC -32602.
    Parametro(String),
    /// Falha ao executar (banco ausente, reunião inexistente): vira `isError`.
    Execucao(String),
}

impl Erro {
    fn banco(e: sqlx::Error) -> Self {
        Erro::Execucao(format!("Falha ao consultar o banco: {e}"))
    }
}

/// Mesmo diretório que o Tauri usa em `app_data_dir()`:
/// macOS `~/Library/Application Support/<id>`, Windows `%APPDATA%\<id>`,
/// Linux `~/.local/share/<id>`.
pub fn caminho_padrao() -> Option<PathBuf> {
    dirs::data_dir().map(|d| d.join(IDENTIFICADOR_APP).join(ARQUIVO_BANCO))
}

pub async fn abrir_somente_leitura(caminho: &Path) -> Result<SqlitePool, Erro> {
    if !caminho.is_file() {
        return Err(Erro::Execucao(format!(
            "Banco do Meetily não encontrado em {}. Abra o app ao menos uma vez ou informe --db.",
            caminho.display()
        )));
    }
    let opcoes = SqliteConnectOptions::new()
        .filename(caminho)
        .read_only(true)
        .create_if_missing(false)
        .pragma("query_only", "ON");
    SqlitePoolOptions::new()
        .max_connections(1)
        .connect_with(opcoes)
        .await
        .map_err(|e| Erro::Execucao(format!("Não foi possível abrir o banco em modo somente leitura: {e}")))
}

pub fn limitar(valor: Option<i64>, padrao: i64, maximo: i64) -> i64 {
    valor.unwrap_or(padrao).clamp(1, maximo)
}

pub async fn listar_reunioes(pool: &SqlitePool, limite: i64) -> Result<Value, Erro> {
    let linhas = sqlx::query(
        "SELECT m.id, m.title, m.created_at, m.updated_at,
                EXISTS(SELECT 1 FROM summary_processes s
                       WHERE s.meeting_id = m.id AND s.status = 'completed') AS tem_resumo,
                (SELECT COUNT(*) FROM transcripts t WHERE t.meeting_id = m.id) AS segmentos
         FROM meetings m
         ORDER BY m.created_at DESC
         LIMIT ?",
    )
    .bind(limite)
    .fetch_all(pool)
    .await
    .map_err(Erro::banco)?;

    let reunioes: Vec<Value> = linhas
        .iter()
        .map(|l| {
            json!({
                "id": l.get::<String, _>("id"),
                "titulo": l.get::<String, _>("title"),
                "criada_em": l.get::<String, _>("created_at"),
                "atualizada_em": l.get::<String, _>("updated_at"),
                "tem_resumo": l.get::<bool, _>("tem_resumo"),
                "segmentos_de_transcricao": l.get::<i64, _>("segmentos"),
            })
        })
        .collect();
    Ok(json!({ "total": reunioes.len(), "reunioes": reunioes }))
}

pub async fn buscar_transcricoes(pool: &SqlitePool, texto: &str, limite: usize) -> Result<Value, Erro> {
    let texto = texto.trim();
    if texto.is_empty() {
        return Err(Erro::Parametro("`texto` não pode ser vazio.".into()));
    }
    if texto.chars().count() > TAMANHO_MAX_BUSCA {
        return Err(Erro::Parametro(format!("`texto` aceita até {TAMANHO_MAX_BUSCA} caracteres.")));
    }
    let agulha: Vec<char> = texto.chars().flat_map(char::to_lowercase).collect();

    // O LIKE do SQLite só ignora maiúsculas em ASCII ("REUNIÃO" não acharia
    // "reunião"), então a comparação é feita aqui, linha a linha, parando no limite.
    let mut linhas = sqlx::query(
        "SELECT t.meeting_id, m.title, t.timestamp, t.transcript
         FROM transcripts t JOIN meetings m ON m.id = t.meeting_id
         ORDER BY m.created_at DESC, t.audio_start_time ASC, t.timestamp ASC",
    )
    .fetch(pool);

    let mut trechos = Vec::new();
    while let Some(linha) = linhas.try_next().await.map_err(Erro::banco)? {
        let conteudo: String = linha.get("transcript");
        if let Some(trecho) = recortar_ocorrencia(&conteudo, &agulha) {
            trechos.push(json!({
                "reuniao_id": linha.get::<String, _>("meeting_id"),
                "titulo": linha.get::<String, _>("title"),
                "momento": linha.get::<String, _>("timestamp"),
                "trecho": trecho,
            }));
            if trechos.len() >= limite {
                break;
            }
        }
    }
    Ok(json!({ "total": trechos.len(), "limite": limite, "trechos": trechos }))
}

/// Acha `agulha` (já em minúsculas) em `texto` sem diferenciar maiúsculas,
/// também fora do ASCII, e devolve a ocorrência com um pouco de contexto.
/// Trabalha por `char` para nunca cortar um caractere acentuado ao meio.
fn recortar_ocorrencia(texto: &str, agulha: &[char]) -> Option<String> {
    let originais: Vec<char> = texto.chars().collect();
    // Minúsculas com o índice do caractere original de onde cada uma veio.
    let mut minusculas = Vec::with_capacity(originais.len());
    let mut origem = Vec::with_capacity(originais.len());
    for (i, c) in originais.iter().enumerate() {
        for m in c.to_lowercase() {
            minusculas.push(m);
            origem.push(i);
        }
    }
    let pos = minusculas.windows(agulha.len()).position(|janela| janela == agulha)?;
    let inicio_match = origem[pos];
    let fim_match = origem[pos + agulha.len() - 1] + 1;
    let inicio = inicio_match.saturating_sub(JANELA_TRECHO);
    let fim = (fim_match + JANELA_TRECHO).min(originais.len());

    let mut trecho = String::new();
    if inicio > 0 {
        trecho.push('…');
    }
    trecho.extend(&originais[inicio..fim]);
    if fim < originais.len() {
        trecho.push('…');
    }
    Some(trecho)
}

async fn titulo_da_reuniao(pool: &SqlitePool, id: &str) -> Result<String, Erro> {
    sqlx::query_scalar::<_, String>("SELECT title FROM meetings WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await
        .map_err(Erro::banco)?
        .ok_or_else(|| Erro::Execucao(format!("Reunião não encontrada: {id}")))
}

pub async fn ler_resumo(pool: &SqlitePool, id: &str) -> Result<Value, Erro> {
    let titulo = titulo_da_reuniao(pool, id).await?;
    let linha = sqlx::query("SELECT status, result FROM summary_processes WHERE meeting_id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await
        .map_err(Erro::banco)?;

    let Some(linha) = linha else {
        return Ok(json!({ "reuniao_id": id, "titulo": titulo, "status": "sem_resumo", "resumo": null }));
    };
    let status: String = linha.get("status");
    let resultado: Option<String> = linha.get("result");
    if status != "completed" {
        return Ok(json!({ "reuniao_id": id, "titulo": titulo, "status": status, "resumo": null }));
    }
    let resumo = resultado.as_deref().and_then(markdown_do_resultado);
    match resumo {
        Some(markdown) => Ok(json!({ "reuniao_id": id, "titulo": titulo, "status": status, "resumo": markdown })),
        None => Ok(json!({
            "reuniao_id": id,
            "titulo": titulo,
            "status": status,
            "resumo": null,
            "aviso": "Resumo em formato não reconhecido por esta ferramenta; abra a reunião no app.",
        })),
    }
}

/// `summary_processes.result` guarda JSON com a chave `markdown`
/// (ver `summary::service`); a chave `english_cache` é ignorada.
fn markdown_do_resultado(resultado: &str) -> Option<String> {
    match serde_json::from_str::<Value>(resultado).ok()? {
        Value::Object(obj) => obj.get("markdown")?.as_str().map(str::to_owned),
        Value::String(s) => Some(s),
        _ => None,
    }
}

pub async fn ler_transcricao(pool: &SqlitePool, id: &str, limite_caracteres: usize) -> Result<Value, Erro> {
    let titulo = titulo_da_reuniao(pool, id).await?;
    let linhas = sqlx::query(
        "SELECT transcript, timestamp, speaker FROM transcripts
         WHERE meeting_id = ?
         ORDER BY audio_start_time ASC, timestamp ASC",
    )
    .bind(id)
    .fetch_all(pool)
    .await
    .map_err(Erro::banco)?;

    let mut texto = String::new();
    for linha in &linhas {
        let fala: String = linha.get("transcript");
        let momento: String = linha.get("timestamp");
        let quem: Option<String> = linha.get("speaker");
        texto.push_str(&format!("[{momento}] "));
        if let Some(quem) = quem.filter(|q| !q.trim().is_empty()) {
            texto.push_str(&format!("{quem}: "));
        }
        texto.push_str(fala.trim());
        texto.push('\n');
    }

    let total = texto.chars().count();
    let truncada = total > limite_caracteres;
    if truncada {
        // Corte por caractere, não por byte: acentos não quebram a string.
        texto = texto.chars().take(limite_caracteres).collect();
    }
    Ok(json!({
        "reuniao_id": id,
        "titulo": titulo,
        "segmentos": linhas.len(),
        "caracteres_totais": total,
        "truncada": truncada,
        "transcricao": texto,
    }))
}

#[cfg(test)]
pub(crate) mod testes {
    use super::*;
    use tempfile::TempDir;

    /// Cria um banco com as migrations reais do app e dados sintéticos,
    /// fecha a conexão de escrita e devolve o caminho do arquivo.
    pub(crate) async fn banco_de_teste(wal: bool) -> (TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        let caminho = dir.path().join(ARQUIVO_BANCO);
        let opcoes = SqliteConnectOptions::new().filename(&caminho).create_if_missing(true);
        let pool = SqlitePool::connect_with(opcoes).await.unwrap();
        sqlx::migrate!("../frontend/src-tauri/migrations").run(&pool).await.unwrap();
        if wal {
            sqlx::query("PRAGMA journal_mode=WAL").execute(&pool).await.unwrap();
        }
        for sql in [
            "INSERT INTO meetings (id, title, created_at, updated_at) VALUES
                ('m1', 'Planejamento do trimestre', '2026-11-01T10:00:00Z', '2026-11-01T11:00:00Z'),
                ('m2', 'Reunião de sincronia', '2026-11-02T10:00:00Z', '2026-11-02T10:30:00Z')",
            "INSERT INTO transcripts (id, meeting_id, transcript, timestamp, audio_start_time, speaker) VALUES
                ('t1', 'm1', 'Vamos revisar o orçamento da REUNIÃO anual.', '00:00:05', 5.0, 'Ana'),
                ('t2', 'm1', 'Fechado, o prazo é sexta.', '00:00:15', 15.0, NULL),
                ('t3', 'm2', 'Bom dia a todos, começando a reunião.', '00:00:01', 1.0, 'Bruno')",
            r###"INSERT INTO summary_processes (meeting_id, status, created_at, updated_at, result) VALUES
                ('m1', 'completed', '2026-11-01T11:00:00Z', '2026-11-01T11:00:00Z',
                 '{"markdown":"## Decisões\n- Prazo na sexta","english_cache":{"markdown":"x"}}'),
                ('m2', 'processing', '2026-11-02T10:30:00Z', '2026-11-02T10:30:00Z', NULL)"###,
        ] {
            sqlx::query(sql).execute(&pool).await.unwrap();
        }
        pool.close().await;
        (dir, caminho)
    }

    #[tokio::test]
    async fn lista_reunioes_mais_recentes_primeiro() {
        let (_dir, caminho) = banco_de_teste(false).await;
        let pool = abrir_somente_leitura(&caminho).await.unwrap();
        let r = listar_reunioes(&pool, 10).await.unwrap();
        assert_eq!(r["total"], 2);
        assert_eq!(r["reunioes"][0]["id"], "m2");
        assert_eq!(r["reunioes"][1]["tem_resumo"], true);
        assert_eq!(r["reunioes"][1]["segmentos_de_transcricao"], 2);
        let um = listar_reunioes(&pool, limitar(Some(0), 20, 200)).await.unwrap();
        assert_eq!(um["total"], 1);
    }

    #[tokio::test]
    async fn busca_ignora_maiusculas_com_acento() {
        let (_dir, caminho) = banco_de_teste(false).await;
        let pool = abrir_somente_leitura(&caminho).await.unwrap();
        let r = buscar_transcricoes(&pool, "reunião", 10).await.unwrap();
        assert_eq!(r["total"], 2);
        let ids: Vec<&str> = r["trechos"].as_array().unwrap().iter().map(|t| t["reuniao_id"].as_str().unwrap()).collect();
        assert!(ids.contains(&"m1") && ids.contains(&"m2"));
        let limitada = buscar_transcricoes(&pool, "reunião", 1).await.unwrap();
        assert_eq!(limitada["total"], 1);
        assert_eq!(buscar_transcricoes(&pool, "   ", 5).await, Err(Erro::Parametro("`texto` não pode ser vazio.".into())));
    }

    #[test]
    fn recorte_respeita_limite_de_caractere() {
        let texto = format!("{}ação{}", "é".repeat(200), "ü".repeat(200));
        let trecho = recortar_ocorrencia(&texto, &['a', 'ç', 'ã', 'o']).unwrap();
        assert!(trecho.starts_with('…') && trecho.ends_with('…'));
        assert!(trecho.contains("ação"));
        assert_eq!(trecho.chars().count(), 2 + 2 * JANELA_TRECHO + 4);
        assert!(recortar_ocorrencia("nada aqui", &['x', 'y']).is_none());
    }

    #[tokio::test]
    async fn le_resumo_em_markdown() {
        let (_dir, caminho) = banco_de_teste(false).await;
        let pool = abrir_somente_leitura(&caminho).await.unwrap();
        let r = ler_resumo(&pool, "m1").await.unwrap();
        assert_eq!(r["resumo"], "## Decisões\n- Prazo na sexta");
        let pendente = ler_resumo(&pool, "m2").await.unwrap();
        assert_eq!(pendente["status"], "processing");
        assert!(pendente["resumo"].is_null());
    }

    #[tokio::test]
    async fn le_transcricao_em_ordem_e_trunca() {
        let (_dir, caminho) = banco_de_teste(false).await;
        let pool = abrir_somente_leitura(&caminho).await.unwrap();
        let r = ler_transcricao(&pool, "m1", 10_000).await.unwrap();
        let texto = r["transcricao"].as_str().unwrap();
        assert!(texto.starts_with("[00:00:05] Ana: Vamos revisar o orçamento"));
        assert!(texto.contains("[00:00:15] Fechado, o prazo é sexta."));
        assert_eq!(r["truncada"], false);
        let curta = ler_transcricao(&pool, "m1", 30).await.unwrap();
        assert_eq!(curta["truncada"], true);
        assert_eq!(curta["transcricao"].as_str().unwrap().chars().count(), 30);
    }

    #[tokio::test]
    async fn reuniao_inexistente_e_banco_ausente_dao_erro() {
        let (dir, caminho) = banco_de_teste(false).await;
        let pool = abrir_somente_leitura(&caminho).await.unwrap();
        assert!(matches!(ler_resumo(&pool, "nao-existe").await, Err(Erro::Execucao(_))));
        assert!(matches!(ler_transcricao(&pool, "nao-existe", 100).await, Err(Erro::Execucao(_))));
        let ausente = dir.path().join("outro.sqlite");
        assert!(matches!(abrir_somente_leitura(&ausente).await, Err(Erro::Execucao(_))));
        assert!(!ausente.exists(), "não pode criar o arquivo");
    }

    #[tokio::test]
    async fn conexao_recusa_escrita() {
        let (_dir, caminho) = banco_de_teste(false).await;
        let pool = abrir_somente_leitura(&caminho).await.unwrap();
        let tentativa = sqlx::query(
            "INSERT INTO meetings (id, title, created_at, updated_at) VALUES ('x', 'x', 'x', 'x')",
        )
        .execute(&pool)
        .await;
        assert!(tentativa.is_err());
        assert_eq!(listar_reunioes(&pool, 10).await.unwrap()["total"], 2);
    }

    #[tokio::test]
    async fn abre_banco_em_modo_wal() {
        let (_dir, caminho) = banco_de_teste(true).await;
        // App fechado: sem -wal/-shm no disco.
        let pool = abrir_somente_leitura(&caminho).await.unwrap();
        assert_eq!(listar_reunioes(&pool, 10).await.unwrap()["total"], 2);
        // App aberto e gravando: o mesmo pool (o servidor o mantém) vê o commit novo.
        let app = SqlitePool::connect_with(SqliteConnectOptions::new().filename(&caminho)).await.unwrap();
        sqlx::query("INSERT INTO meetings (id, title, created_at, updated_at) VALUES ('m3', 'Nova', '2026-11-03', '2026-11-03')")
            .execute(&app)
            .await
            .unwrap();
        assert_eq!(listar_reunioes(&pool, 10).await.unwrap()["total"], 3);
        app.close().await;
        pool.close().await;
    }

    #[test]
    fn identificador_igual_ao_do_tauri_conf() {
        let conf = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../frontend/src-tauri/tauri.conf.json")).unwrap();
        let conf: Value = serde_json::from_str(&conf).unwrap();
        assert_eq!(conf["identifier"], IDENTIFICADOR_APP);
        assert!(caminho_padrao().unwrap().ends_with(format!("{IDENTIFICADOR_APP}/{ARQUIVO_BANCO}")));
    }
}
