//! Dados de uso, só com a autorização da pessoa.
//!
//! - Vem desligado. O pedido aparece uma vez, depois do terceiro resumo pronto.
//! - As contagens ficam em `dados-de-uso.json`, na pasta de dados do app. Quem recusa não
//!   tem nada contado dali em diante.
//! - Com a opção ligada, sai um resumo por semana, em faixas ("3-5"), nunca o número exato.
//! - O que sai é só o que `report` monta: nenhum nome, texto, chave, horário ou código do
//!   computador. O app guarda uma cópia do último envio, para a pessoa ler.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use chrono::{DateTime, Local, NaiveDate, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Listener, Manager, Runtime};

const FILE_NAME: &str = "dados-de-uso.json";
const ENDPOINT: &str = "https://techfernandes.com.br/api/licencas/uso";
const FEEDBACK_EMAIL: &str = "contato@techfernandes.com.br";
const SUMMARIES_BEFORE_ASKING: u32 = 3;
const PERIOD_DAYS: i64 = 7;
/// Espera curta depois de abrir: quem fecha o app todo dia também precisa chegar ao envio.
const FIRST_CHECK: Duration = Duration::from_secs(2 * 60);
const CHECK_EVERY: Duration = Duration::from_secs(60 * 60);
/// Uma transcrição com problema falha a cada trecho: conta uma vez só por período.
const SAME_FAILURE: Duration = Duration::from_secs(5 * 60);

/// Tudo o que pode ser contado. O nome é o campo do envio.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Event {
    Recorded,
    Imported,
    SummaryLocal,
    SummaryCloud,
    LiveAssist,
    Tasks,
    Questions,
    Export,
    MicrophoneDenied,
    SystemAudioDenied,
    ModelDownloadFailed,
    TranscriptionFailed,
    SummaryFailed,
    UnexpectedExit,
}

const EVENTS: [Event; 14] = [
    Event::Recorded,
    Event::Imported,
    Event::SummaryLocal,
    Event::SummaryCloud,
    Event::LiveAssist,
    Event::Tasks,
    Event::Questions,
    Event::Export,
    Event::MicrophoneDenied,
    Event::SystemAudioDenied,
    Event::ModelDownloadFailed,
    Event::TranscriptionFailed,
    Event::SummaryFailed,
    Event::UnexpectedExit,
];

impl Event {
    fn field(self) -> &'static str {
        match self {
            Event::Recorded => "gravadas",
            Event::Imported => "importadas",
            Event::SummaryLocal => "resumos_local",
            Event::SummaryCloud => "resumos_nuvem",
            Event::LiveAssist => "ajuda_ao_vivo",
            Event::Tasks => "tarefas",
            Event::Questions => "perguntas",
            Event::Export => "exportacao",
            Event::MicrophoneDenied => "falha_microfone",
            Event::SystemAudioDenied => "falha_som_computador",
            Event::ModelDownloadFailed => "falha_download_modelo",
            Event::TranscriptionFailed => "falha_transcricao",
            Event::SummaryFailed => "falha_resumo",
            Event::UnexpectedExit => "falha_fechamento",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum Choice {
    #[default]
    Undecided,
    Yes,
    No,
}

type Report = BTreeMap<String, String>;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sent {
    on: NaiveDate,
    report: Report,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Data {
    choice: Choice,
    /// O pedido já apareceu. Com `Undecided`, quer dizer que o app fechou antes da resposta:
    /// vale como recusa, e ele não volta.
    asked: bool,
    installed_on: Option<NaiveDate>,
    summaries: u32,
    period_start: Option<NaiveDate>,
    last_used: Option<NaiveDate>,
    days_used: u32,
    counts: BTreeMap<String, u32>,
    last_sent: Option<Sent>,
    /// Versão aberta e quando abriu. Some ao fechar; se sobrar, o app caiu.
    open: Option<(String, DateTime<Utc>)>,
}

impl Data {
    fn counting(&self) -> bool {
        self.choice == Choice::Yes || (self.choice == Choice::Undecided && !self.asked)
    }

    fn start_period(&mut self, today: NaiveDate) {
        self.forget_counts();
        self.period_start = Some(today);
    }

    fn forget_counts(&mut self) {
        self.period_start = None;
        self.last_used = None;
        self.days_used = 0;
        self.counts.clear();
    }

    /// Anota um dia de uso. App aberto sem ninguém usar não conta. Sem autorização nada sai, então a contagem recomeça a cada semana.
    fn seen(&mut self, today: NaiveDate) {
        if !self.counting() {
            return;
        }
        let stale = self.choice == Choice::Undecided && self.period_over(today);
        if self.period_start.is_none() || stale {
            self.start_period(today);
        }
        if self.last_used != Some(today) {
            self.last_used = Some(today);
            self.days_used += 1;
        }
    }

    fn add(&mut self, event: Event, today: NaiveDate) {
        if !self.counting() {
            return;
        }
        self.seen(today);
        if matches!(event, Event::SummaryLocal | Event::SummaryCloud) {
            self.summaries = self.summaries.saturating_add(1);
        }
        let count = self.counts.entry(event.field().to_string()).or_default();
        *count = count.saturating_add(1);
    }

    fn period_over(&self, today: NaiveDate) -> bool {
        // Início no futuro é relógio que foi corrigido: sem o `abs`, o envio esperaria até lá.
        self.period_start
            .is_some_and(|start| (today - start).num_days().abs() >= PERIOD_DAYS)
    }

    fn should_ask(&self) -> bool {
        self.choice == Choice::Undecided && !self.asked && self.summaries >= SUMMARIES_BEFORE_ASKING
    }

    /// Ligar começa uma semana nova: o que aconteceu antes do "sim" não é enviado.
    fn choose(&mut self, enabled: bool, today: NaiveDate) {
        let next = if enabled { Choice::Yes } else { Choice::No };
        self.asked = true;
        if self.choice == next {
            return;
        }
        self.choice = next;
        if enabled {
            self.start_period(today);
            self.seen(today);
        } else {
            self.forget_counts();
            self.summaries = 0;
        }
    }
}

fn band(count: u32) -> &'static str {
    match count {
        0 => "0",
        1..=2 => "1-2",
        3..=5 => "3-5",
        6..=10 => "6-10",
        _ => "10+",
    }
}

fn installed_band(installed_on: NaiveDate, today: NaiveDate) -> &'static str {
    match (today - installed_on).num_days() {
        ..=7 => "primeira_semana",
        8..=30 => "primeiro_mes",
        31..=182 => "ate_6_meses",
        _ => "mais_de_6_meses",
    }
}

/// O computador, já do jeito que sai: sem modelo, sem número de série, sem quantidade exata.
#[derive(Debug, Clone)]
struct Computer {
    system: &'static str,
    system_major: String,
    processor: &'static str,
    memory: &'static str,
}

fn memory_band(bytes: u64) -> &'static str {
    match (bytes as f64 / (1u64 << 30) as f64).round() as u64 {
        0..=8 => "ate_8",
        9..=16 => "9_16",
        17..=32 => "17_32",
        _ => "mais_de_32",
    }
}

fn processor_kind(brand: &str) -> &'static str {
    let brand = brand.to_ascii_lowercase();
    if brand.contains("apple") {
        "apple"
    } else if brand.contains("intel") {
        "intel"
    } else {
        "outro"
    }
}

fn major_version(version: &str) -> String {
    version
        .trim()
        .chars()
        .take_while(char::is_ascii_digit)
        .take(3)
        .collect()
}

fn this_computer() -> &'static Computer {
    static COMPUTER: OnceLock<Computer> = OnceLock::new();
    COMPUTER.get_or_init(|| {
        use sysinfo::{CpuRefreshKind, MemoryRefreshKind, RefreshKind, System};
        let system = System::new_with_specifics(
            RefreshKind::new()
                .with_cpu(CpuRefreshKind::new())
                .with_memory(MemoryRefreshKind::new().with_ram()),
        );
        Computer {
            system: match std::env::consts::OS {
                "macos" => "macos",
                "windows" => "windows",
                "linux" => "linux",
                _ => "outro",
            },
            system_major: major_version(&System::os_version().unwrap_or_default()),
            processor: processor_kind(
                system
                    .cpus()
                    .first()
                    .map(|cpu| cpu.brand())
                    .unwrap_or_default(),
            ),
            memory: memory_band(system.total_memory()),
        }
    })
}

/// O envio inteiro. Campo novo aqui precisa entrar antes na política de privacidade e no servidor.
fn report(data: &Data, computer: &Computer, version: &str, today: NaiveDate) -> Report {
    let mut report: Report = [
        ("app", "meetily".to_string()),
        ("versao", version.to_string()),
        ("sistema", computer.system.to_string()),
        ("sistema_versao", computer.system_major.clone()),
        ("processador", computer.processor.to_string()),
        ("memoria", computer.memory.to_string()),
        // O app só existe em português.
        ("idioma", "pt".to_string()),
        ("dias_usados", band(data.days_used).to_string()),
        (
            "instalado_ha",
            installed_band(data.installed_on.unwrap_or(today), today).to_string(),
        ),
    ]
    .into_iter()
    .map(|(name, value)| (name.to_string(), value))
    .collect();
    for event in EVENTS {
        let count = data.counts.get(event.field()).copied().unwrap_or_default();
        report.insert(event.field().to_string(), band(count).to_string());
    }
    report
}

/// O app anterior caiu? Não dá para saber quando o computador foi reiniciado ou o app
/// foi trocado por outra versão no meio, e então não conta.
fn crashed(
    open: &Option<(String, DateTime<Utc>)>,
    version: &str,
    booted_at: DateTime<Utc>,
) -> bool {
    open.as_ref()
        .is_some_and(|(opened, at)| opened == version && *at > booted_at)
}

// ---------------------------------------------------------------------------
// Arquivo
// ---------------------------------------------------------------------------

struct Store {
    path: PathBuf,
    data: Mutex<Data>,
    last_failure: Mutex<Option<std::time::Instant>>,
}

static STORE: OnceLock<Store> = OnceLock::new();

/// Arquivo ilegível vira "recusou": na dúvida, nada é contado nem enviado.
fn read(path: &Path) -> Data {
    match std::fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).unwrap_or_else(|_| Data {
            choice: Choice::No,
            asked: true,
            ..Data::default()
        }),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Data::default(),
        Err(_) => Data {
            choice: Choice::No,
            asked: true,
            ..Data::default()
        },
    }
}

fn write(path: &Path, data: &Data) -> Result<(), String> {
    let bytes = serde_json::to_vec_pretty(data).map_err(|error| error.to_string())?;
    let temporary = path.with_extension("json.tmp");
    std::fs::write(&temporary, bytes)
        .and_then(|_| std::fs::rename(&temporary, path))
        .map_err(|error| error.to_string())
}

impl Store {
    /// Muda e grava. Se não der para gravar, a memória volta ao que estava no disco.
    fn change<T>(&self, change: impl FnOnce(&mut Data) -> T) -> Result<T, String> {
        let mut data = self
            .data
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let mut next = data.clone();
        let result = change(&mut next);
        write(&self.path, &next)?;
        *data = next;
        Ok(result)
    }

    /// O envio já saiu: mesmo sem conseguir gravar, a memória avança, para ele não se repetir.
    fn sent(&self, sent: Sent) -> Result<(), String> {
        let mut data = self
            .data
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        // A pessoa pode ter desligado durante o envio.
        if data.choice == Choice::Yes {
            data.start_period(sent.on);
        }
        data.last_sent = Some(sent);
        write(&self.path, &data)
    }

    fn snapshot(&self) -> Data {
        self.data
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }
}

fn today() -> NaiveDate {
    Local::now().date_naive()
}

fn version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Conta um acontecimento neste computador. Não faz nada para quem recusou.
pub fn count(event: Event) {
    let Some(store) = STORE.get() else { return };
    if !store.snapshot().counting() {
        return;
    }
    if event == Event::TranscriptionFailed {
        let mut last = store
            .last_failure
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if last.is_some_and(|at| at.elapsed() < SAME_FAILURE) {
            return;
        }
        *last = Some(std::time::Instant::now());
    }
    if let Err(error) = store.change(|data| data.add(event, today())) {
        log::warn!("Usage count could not be saved: {}", error);
    }
}

/// A pessoa está com a janela do app na frente.
pub fn used() {
    let Some(store) = STORE.get() else { return };
    let today = today();
    let data = store.snapshot();
    if !data.counting() || data.last_used == Some(today) {
        return;
    }
    if let Err(error) = store.change(|data| data.seen(today)) {
        log::warn!("Usage day could not be saved: {}", error);
    }
}

/// Chamar uma vez, na abertura.
pub fn start<R: Runtime>(app: &AppHandle<R>) {
    let Ok(dir) = app.path().app_data_dir() else {
        return;
    };
    let _ = std::fs::create_dir_all(&dir);
    let installed_on = std::fs::metadata(&dir)
        .and_then(|meta| meta.created())
        .map(|time| DateTime::<Local>::from(time).date_naive())
        .unwrap_or_else(|_| today());
    let path = dir.join(FILE_NAME);
    let data = Mutex::new(read(&path));
    if STORE
        .set(Store {
            path,
            data,
            last_failure: Mutex::new(None),
        })
        .is_err()
    {
        return;
    }
    let booted_at = Utc
        .timestamp_opt(sysinfo::System::boot_time() as i64, 0)
        .single()
        .unwrap_or_else(Utc::now);
    let Some(store) = STORE.get() else { return };
    let opened = store.change(|data| {
        data.installed_on.get_or_insert(installed_on);
        if data.choice == Choice::Undecided && data.asked {
            // O app fechou com o pedido na tela: vale como recusa, e as contagens somem.
            data.choose(false, today());
        }
        if crashed(&data.open, version(), booted_at) {
            data.add(Event::UnexpectedExit, today());
        }
        data.open = Some((version().to_string(), Utc::now()));
    });
    if let Err(error) = opened {
        log::warn!("Usage data could not be saved: {}", error);
    }

    for name in [
        "model-download-error",
        "parakeet-model-download-error",
        "ollama-model-download-error",
    ] {
        app.listen_any(name, |_| count(Event::ModelDownloadFailed));
    }
    app.listen_any("transcription-error", |_| count(Event::TranscriptionFailed));

    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(FIRST_CHECK).await;
        loop {
            send_if_due(store, ENDPOINT).await;
            tokio::time::sleep(CHECK_EVERY).await;
        }
    });
}

/// O app está fechando do jeito normal.
pub fn closed() {
    if let Some(store) = STORE.get() {
        let _ = store.change(|data| data.open = None);
    }
}

async fn send_if_due(store: &Store, endpoint: &str) {
    let now = today();
    let data = store.snapshot();
    if data.choice != Choice::Yes || !data.period_over(now) {
        return;
    }
    // Sem conseguir gravar, o mesmo resumo sairia de novo a cada abertura.
    if let Err(error) = store.change(|_| ()) {
        log::warn!("Usage report waits, data cannot be saved: {}", error);
        return;
    }
    let report = report(&data, this_computer(), version(), now);
    match post(endpoint, &report).await {
        Ok(()) => {
            let saved = store.sent(Sent { on: now, report });
            if let Err(error) = saved {
                log::warn!("Usage data could not be saved: {}", error);
            }
        }
        // Tenta de novo na próxima hora.
        Err(status) => log::info!("Usage report not sent: {}", status),
    }
}

async fn post(endpoint: &str, report: &Report) -> Result<(), String> {
    let response = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "client".to_string())?
        .post(endpoint)
        .json(report)
        .send()
        .await
        .map_err(|_| "offline".to_string())?;
    if response.status().is_success() {
        Ok(())
    } else {
        Err(response.status().as_u16().to_string())
    }
}

// ---------------------------------------------------------------------------
// Janela
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    enabled: bool,
    /// Hora de mostrar o pedido: nunca durante uma gravação.
    ask: bool,
    /// Gravando ou salvando a gravação: o pedido sai da frente.
    recording: bool,
    /// O que seria enviado hoje.
    report: Report,
    last_sent: Option<Sent>,
}

fn status(store: &Store, recording: bool) -> Status {
    let data = store.snapshot();
    Status {
        enabled: data.choice == Choice::Yes,
        ask: data.should_ask() && !recording,
        recording,
        report: report(&data, this_computer(), version(), today()),
        last_sent: data.last_sent,
    }
}

fn store() -> Result<&'static Store, String> {
    STORE
        .get()
        .ok_or_else(|| "Não foi possível ler a opção de dados de uso.".to_string())
}

#[tauri::command]
pub async fn usage_data_status() -> Result<Status, String> {
    Ok(status(
        store()?,
        crate::audio::recording_commands::is_recording_or_stopping_sync(),
    ))
}

/// O pedido apareceu na tela: não aparece outra vez, mesmo que o app feche agora.
#[tauri::command]
pub async fn usage_data_asked() -> Result<(), String> {
    store()?.change(|data| data.asked = true)
}

#[tauri::command]
pub async fn usage_data_choose(enabled: bool) -> Result<Status, String> {
    let store = store()?;
    store
        .change(|data| data.choose(enabled, today()))
        .map_err(|_| "Não foi possível salvar a sua escolha. Tente de novo.".to_string())?;
    Ok(status(store, false))
}

fn feedback_url() -> String {
    let computer = this_computer();
    let body = format!(
        "Conte o que aconteceu:\n\n\n\nMeetily Live Plus {} ({} {})",
        version(),
        computer.system,
        computer.system_major
    );
    format!(
        "mailto:{FEEDBACK_EMAIL}?subject={}&body={}",
        percent_encode("Meetily Live Plus: não funcionou"),
        percent_encode(&body)
    )
}

fn percent_encode(text: &str) -> String {
    text.bytes()
        .map(|byte| match byte {
            b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'-' | b'.' | b'_' | b'~' => {
                (byte as char).to_string()
            }
            _ => format!("%{byte:02X}"),
        })
        .collect()
}

/// Abre o programa de e-mail da pessoa. Ela lê, escreve e decide se envia.
#[tauri::command]
pub async fn open_feedback_email() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| open::that_detached(feedback_url()))
        .await
        .map_err(|error| error.to_string())?
        .map_err(|_| format!("Não foi possível abrir o e-mail. Escreva para {FEEDBACK_EMAIL}."))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2027, 1, day).unwrap()
    }

    fn computer() -> Computer {
        Computer {
            system: "macos",
            system_major: "27".into(),
            processor: "apple",
            memory: "9_16",
        }
    }

    fn temporary(data: Data) -> (tempfile::TempDir, Store) {
        let dir = tempfile::tempdir().unwrap();
        let store = Store {
            path: dir.path().join(FILE_NAME),
            data: Mutex::new(data),
            last_failure: Mutex::new(None),
        };
        (dir, store)
    }

    /// Servidor de uma resposta só. Devolve o endereço e o pedido recebido.
    async fn server(answer: &'static str) -> (String, tokio::task::JoinHandle<String>) {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = format!("http://{}", listener.local_addr().unwrap());
        let request = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut received = Vec::new();
            let mut buffer = [0u8; 4096];
            loop {
                let size = socket.read(&mut buffer).await.unwrap();
                received.extend_from_slice(&buffer[..size]);
                let text = String::from_utf8_lossy(&received).to_string();
                if size == 0 || text.trim_end().ends_with('}') {
                    socket.write_all(answer.as_bytes()).await.unwrap();
                    return text;
                }
            }
        });
        (address, request)
    }

    #[test]
    fn the_request_appears_once_after_the_third_summary() {
        let mut data = Data::default();
        data.add(Event::SummaryLocal, day(1));
        data.add(Event::SummaryCloud, day(2));
        data.add(Event::Recorded, day(2));
        assert!(!data.should_ask());
        data.add(Event::SummaryLocal, day(20));
        assert!(data.should_ask());
        data.asked = true;
        assert!(!data.should_ask());
        assert!(
            !data.counting(),
            "closing the app on the request counts as a no"
        );
    }

    #[test]
    fn refusing_erases_the_counts_and_stops_counting() {
        let mut data = Data::default();
        data.add(Event::Recorded, day(1));
        data.choose(false, day(1));
        data.add(Event::Recorded, day(2));
        assert!(data.counts.is_empty() && data.days_used == 0 && data.summaries == 0);
        assert!(!data.should_ask());
    }

    #[test]
    fn nothing_from_before_the_yes_is_sent() {
        let mut data = Data::default();
        data.add(Event::Export, day(1));
        data.choose(true, day(3));
        assert!(data.counts.is_empty());
        assert!(!data.period_over(day(9)));
        assert!(data.period_over(day(10)));
        data.add(Event::Export, day(4));
        data.choose(true, day(5));
        assert_eq!(
            data.counts["exportacao"], 1,
            "turning on what is on keeps the week"
        );
    }

    #[test]
    fn only_days_of_use_count_and_a_fixed_clock_does_not_hold_the_report() {
        let mut data = Data::default();
        data.choose(true, day(1));
        data.seen(day(1));
        data.seen(day(3));
        assert_eq!(data.days_used, 2);
        data.start_period(day(8));
        assert_eq!(data.days_used, 0, "a new week starts without any day of use");
        assert!(data.period_over(day(1)));
    }

    #[test]
    fn without_an_answer_the_week_restarts() {
        let mut data = Data::default();
        data.add(Event::Recorded, day(1));
        data.add(Event::Imported, day(9));
        assert_eq!(data.counts.keys().collect::<Vec<_>>(), ["importadas"]);
    }

    #[test]
    fn the_report_has_only_the_published_fields_in_ranges() {
        let mut data = Data {
            installed_on: Some(day(1)),
            ..Data::default()
        };
        for _ in 0..4 {
            data.add(Event::SummaryLocal, day(10));
        }
        let report = report(&data, &computer(), "1.9.7", day(10));
        // A mesma lista de app/uso.py do servidor, que recusa qualquer campo a mais.
        let mut expected = vec![
            "app",
            "versao",
            "sistema",
            "sistema_versao",
            "processador",
            "memoria",
            "idioma",
            "dias_usados",
            "instalado_ha",
            "gravadas",
            "importadas",
            "resumos_local",
            "resumos_nuvem",
            "ajuda_ao_vivo",
            "tarefas",
            "perguntas",
            "exportacao",
            "falha_microfone",
            "falha_som_computador",
            "falha_download_modelo",
            "falha_transcricao",
            "falha_resumo",
            "falha_fechamento",
        ];
        expected.sort_unstable();
        assert_eq!(
            report.keys().map(String::as_str).collect::<Vec<_>>(),
            expected
        );
        assert_eq!(report["resumos_local"], "3-5");
        assert_eq!(report["dias_usados"], "1-2");
        assert_eq!(report["instalado_ha"], "primeiro_mes");
    }

    #[test]
    fn ranges() {
        assert_eq!(
            [0, 1, 2, 3, 5, 6, 10, 11].map(band),
            ["0", "1-2", "1-2", "3-5", "3-5", "6-10", "6-10", "10+"]
        );
        assert_eq!(
            [8, 16, 32, 64].map(|gb| memory_band(gb << 30)),
            ["ate_8", "9_16", "17_32", "mais_de_32"]
        );
        assert_eq!(memory_band(16_900_000_000), "9_16");
        assert_eq!(
            ["Apple M4", "Intel(R) Core(TM) i7", "AMD Ryzen 7"].map(processor_kind),
            ["apple", "intel", "outro"]
        );
        assert_eq!(
            ["27.1", "11 (26100)", ""].map(major_version),
            ["27", "11", ""]
        );
    }

    #[test]
    fn a_restart_or_an_update_is_not_a_crash() {
        let at = |hour| Utc.with_ymd_and_hms(2027, 1, 2, hour, 0, 0).unwrap();
        let open = Some(("1.9.7".to_string(), at(10)));
        assert!(crashed(&open, "1.9.7", at(8)));
        assert!(!crashed(&open, "1.9.7", at(11)));
        assert!(!crashed(&open, "1.9.8", at(8)));
        assert!(!crashed(&None, "1.9.7", at(8)));
    }

    #[test]
    fn an_unreadable_file_means_no() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join(FILE_NAME);
        assert_eq!(read(&path).choice, Choice::Undecided);
        std::fs::write(&path, "{").unwrap();
        assert_eq!(read(&path).choice, Choice::No);
    }

    #[tokio::test]
    async fn sends_once_a_week_and_keeps_a_copy() {
        let week_ago = today() - chrono::Duration::days(PERIOD_DAYS);
        let mut data = Data::default();
        data.choose(true, week_ago);
        data.add(Event::Recorded, week_ago);
        let (_dir, store) = temporary(data);
        let (address, request) = server("HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\n{}").await;
        send_if_due(&store, &address).await;
        let request = request.await.unwrap();
        let body: Report = serde_json::from_str(request.split("\r\n\r\n").nth(1).unwrap()).unwrap();
        assert_eq!(body["gravadas"], "1-2");
        let headers = request
            .split("\r\n\r\n")
            .next()
            .unwrap()
            .to_ascii_lowercase();
        assert!(
            !headers.contains("user-agent")
                && !headers.contains("cookie")
                && !headers.contains("authorization")
        );
        let saved = read(&store.path);
        assert_eq!(saved.last_sent.unwrap().report, body);
        assert!(
            saved.counts.is_empty() && !saved.period_start.is_some_and(|start| start != today())
        );
    }

    #[tokio::test]
    async fn without_disk_nothing_is_sent_and_nothing_repeats() {
        let mut data = Data::default();
        data.choose(true, today() - chrono::Duration::days(PERIOD_DAYS));
        let (dir, store) = temporary(data);
        drop(dir);
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.set_nonblocking(true).unwrap();
        send_if_due(
            &store,
            &format!("http://{}", listener.local_addr().unwrap()),
        )
        .await;
        assert!(listener.accept().is_err());
        let sent = Sent {
            on: today(),
            report: Report::new(),
        };
        assert!(store.sent(sent).is_err());
        assert!(!store.snapshot().period_over(today()));
    }

    #[tokio::test]
    async fn a_failed_send_keeps_the_week() {
        let week_ago = today() - chrono::Duration::days(PERIOD_DAYS);
        let mut data = Data::default();
        data.choose(true, week_ago);
        data.add(Event::Recorded, week_ago);
        let (_dir, store) = temporary(data);
        let (address, _) = server("HTTP/1.1 503 X\r\nContent-Length: 0\r\n\r\n").await;
        send_if_due(&store, &address).await;
        let data = store.snapshot();
        assert!(
            data.last_sent.is_none() && data.counts["gravadas"] == 1 && data.period_over(today())
        );
    }

    #[tokio::test]
    async fn nothing_leaves_without_the_yes() {
        let long_ago = today() - chrono::Duration::days(40);
        for choice in [Choice::Undecided, Choice::No] {
            let (_dir, store) = temporary(Data {
                choice,
                period_start: Some(long_ago),
                ..Data::default()
            });
            // Porta fechada: se tentasse, `last_sent` continuaria vazio, mas a escuta abaixo veria a conexão.
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            listener.set_nonblocking(true).unwrap();
            send_if_due(
                &store,
                &format!("http://{}", listener.local_addr().unwrap()),
            )
            .await;
            assert!(listener.accept().is_err());
        }
    }

    #[test]
    fn the_email_is_ours_and_carries_only_versions() {
        let url = feedback_url();
        assert!(url.starts_with("mailto:contato@techfernandes.com.br?subject="));
        assert!(!url.contains(' ') && url.contains(version()));
    }
}
