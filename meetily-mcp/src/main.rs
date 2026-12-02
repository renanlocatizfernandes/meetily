//! `meetily-mcp`: servidor MCP local, somente leitura, por stdio.
//!
//! stdout carrega só o protocolo (JSON-RPC, uma mensagem por linha).
//! Diagnósticos vão para o stderr e nunca incluem conteúdo de reunião.

mod dados;
mod protocolo;

use std::io::{BufRead, Write};
use std::path::PathBuf;

const AJUDA: &str = "meetily-mcp: servidor MCP somente leitura do Meetily Live Plus (stdio)

Uso: meetily-mcp [--db <caminho do meeting_minutes.sqlite>]

Sem --db, usa o banco do app no diretório de dados do sistema
(macOS: ~/Library/Application Support/com.techfernandes.meetilylive/meeting_minutes.sqlite).";

fn main() {
    let caminho = match caminho_do_banco(std::env::args().skip(1)) {
        Ok(Some(c)) => c,
        Ok(None) => return,
        Err(msg) => {
            eprintln!("meetily-mcp: {msg}\n\n{AJUDA}");
            std::process::exit(2);
        }
    };

    let runtime = match tokio::runtime::Builder::new_current_thread().enable_all().build() {
        Ok(r) => r,
        Err(e) => {
            eprintln!("meetily-mcp: não foi possível iniciar o runtime: {e}");
            std::process::exit(1);
        }
    };

    let mut servidor = protocolo::Servidor::new(caminho);
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout().lock();
    for linha in stdin.lock().lines() {
        let Ok(linha) = linha else {
            eprintln!("meetily-mcp: falha ao ler a entrada; encerrando");
            break;
        };
        if linha.trim().is_empty() {
            continue;
        }
        if let Some(resposta) = runtime.block_on(servidor.tratar_linha(&linha)) {
            if writeln!(stdout, "{resposta}").and_then(|_| stdout.flush()).is_err() {
                break; // o cliente fechou a saída
            }
        }
    }
}

/// `Ok(None)` quando só era para mostrar ajuda ou versão.
fn caminho_do_banco(mut args: impl Iterator<Item = String>) -> Result<Option<PathBuf>, String> {
    let mut caminho = None;
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--db" => caminho = Some(PathBuf::from(args.next().ok_or("--db precisa de um caminho")?)),
            "-h" | "--help" => {
                eprintln!("{AJUDA}");
                return Ok(None);
            }
            "-V" | "--version" => {
                eprintln!("meetily-mcp {}", env!("CARGO_PKG_VERSION"));
                return Ok(None);
            }
            outro => return Err(format!("argumento desconhecido: {outro}")),
        }
    }
    match caminho {
        Some(c) => Ok(Some(c)),
        None => dados::caminho_padrao()
            .map(Some)
            .ok_or_else(|| "não foi possível descobrir o diretório de dados do sistema; use --db".to_string()),
    }
}
