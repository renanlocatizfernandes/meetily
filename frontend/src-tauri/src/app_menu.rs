//! Menu bar nativo do macOS (REQUISITOS_DESKTOP.md, seções 4 e 7).
//!
//! - Só é instalado no macOS. No Windows e no Linux, `set_menu` colocaria um
//!   menu dentro de cada janela (inclusive a do assistente ao vivo); lá os
//!   mesmos comandos funcionam por atalho no frontend (`useAppCommands`).
//! - Os itens próprios do app usam ids com o prefixo `app.`. O handler de menu
//!   do tray é global e ignora esses ids; este handler ignora os do tray.
//! - Comandos de gravação e de atualização rodam aqui, com os mesmos handlers
//!   do tray. Os demais chegam ao frontend pelo evento `menu-command`, com o id
//!   sem o prefixo.
//! - Os itens de Editar e Janela são os predefinidos do sistema: sem eles,
//!   Cmd+C/V/Z param de funcionar nos campos de texto.
//!
//! Mantenha ids e atalhos em sincronia com `src/lib/appCommands.ts`.

use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, Runtime};

pub const MENU_COMMAND_EVENT: &str = "menu-command";
const PREFIX: &str = "app.";
const APP_NAME: &str = "Meetily Live Plus";

/// Itens cujo texto ou estado muda com o app.
pub struct AppMenuItems<R: Runtime> {
    sidebar: MenuItem<R>,
    record: MenuItem<R>,
    pause: MenuItem<R>,
    meeting: MeetingMenuItems<R>,
    /// Buscar Próximo / Buscar Anterior: só com a busca no documento (página da reunião).
    find_next: MenuItem<R>,
    find_previous: MenuItem<R>,
}

/// Itens do menu Reunião. Agem sobre a reunião aberta e ficam desabilitados
/// sem reunião aberta (o frontend avisa por `set_app_menu_meeting`).
struct MeetingMenuItems<R: Runtime> {
    rename: MenuItem<R>,
    classify: MenuItem<R>,
    auto_title: MenuItem<R>,
    pin: MenuItem<R>,
    export_txt: MenuItem<R>,
    export_md: MenuItem<R>,
    export_obsidian: MenuItem<R>,
    delete: MenuItem<R>,
}

pub fn install<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let item = |id: &str, text: &str, accelerator: Option<&str>| {
        MenuItem::with_id(app, format!("{PREFIX}{id}"), text, true, accelerator)
    };
    // Itens que começam desabilitados (dependem de haver uma reunião aberta).
    let meeting_item = |id: &str, text: &str| {
        MenuItem::with_id(app, format!("{PREFIX}{id}"), text, false, None::<&str>)
    };
    // Buscar Próximo/Anterior: começam desabilitados e ligam na página da reunião.
    let find_item = |id: &str, text: &str, accelerator: &str| {
        MenuItem::with_id(app, format!("{PREFIX}{id}"), text, false, Some(accelerator))
    };
    let sep = || PredefinedMenuItem::separator(app);

    let about = PredefinedMenuItem::about(
        app,
        Some(&format!("Sobre o {APP_NAME}")),
        Some(AboutMetadata {
            name: Some(APP_NAME.into()),
            version: Some(app.package_info().version.to_string()),
            copyright: Some("Tech Fernandes".into()),
            credits: Some(
                "Baseado no Meetily, projeto de código aberto da Zackriya Solutions.".into(),
            ),
            ..Default::default()
        }),
    )?;

    let app_menu = Submenu::with_items(
        app,
        APP_NAME,
        true,
        &[
            &about,
            &sep()?,
            &item("settings", "Ajustes…", Some("CmdOrCtrl+,"))?,
            &item("check_updates", "Verificar Atualizações…", None)?,
            &sep()?,
            &PredefinedMenuItem::services(app, Some("Serviços"))?,
            &sep()?,
            &PredefinedMenuItem::hide(app, Some(&format!("Ocultar {APP_NAME}")))?,
            &PredefinedMenuItem::hide_others(app, Some("Ocultar Outros"))?,
            &PredefinedMenuItem::show_all(app, Some("Mostrar Todos"))?,
            &sep()?,
            &PredefinedMenuItem::quit(app, Some(&format!("Encerrar {APP_NAME}")))?,
        ],
    )?;

    let file_menu = Submenu::with_items(
        app,
        "Arquivo",
        true,
        &[
            &item("new_meeting", "Nova Reunião", Some("CmdOrCtrl+N"))?,
            &item("import_audio", "Importar Áudio…", Some("CmdOrCtrl+O"))?,
            &sep()?,
            &PredefinedMenuItem::close_window(app, Some("Fechar Janela"))?,
        ],
    )?;

    let find_next = find_item("find_next", "Buscar Próximo", "CmdOrCtrl+G")?;
    let find_previous = find_item("find_previous", "Buscar Anterior", "Shift+CmdOrCtrl+G")?;
    let edit_menu = Submenu::with_items(
        app,
        "Editar",
        true,
        &[
            &PredefinedMenuItem::undo(app, Some("Desfazer"))?,
            &PredefinedMenuItem::redo(app, Some("Refazer"))?,
            &sep()?,
            &PredefinedMenuItem::cut(app, Some("Recortar"))?,
            &PredefinedMenuItem::copy(app, Some("Copiar"))?,
            &PredefinedMenuItem::paste(app, Some("Colar"))?,
            &PredefinedMenuItem::select_all(app, Some("Selecionar Tudo"))?,
            &sep()?,
            // "Buscar…" age no documento aberto (reunião); sem documento, abre
            // a busca nas reuniões. Próximo/Anterior só ficam habilitados com
            // a busca no documento (`set_app_menu_meeting`, campo `find`).
            &item("find", "Buscar…", Some("CmdOrCtrl+F"))?,
            &find_next,
            &find_previous,
            &item("search", "Buscar nas Reuniões…", Some("Shift+CmdOrCtrl+F"))?,
        ],
    )?;

    let sidebar = item("toggle_sidebar", "Ocultar Barra Lateral", Some("Ctrl+Cmd+S"))?;
    let view_menu = Submenu::with_items(
        app,
        "Visualizar",
        true,
        &[
            &sidebar,
            &sep()?,
            &item("zoom_in", "Aumentar", Some("CmdOrCtrl+="))?,
            &item("zoom_out", "Diminuir", Some("CmdOrCtrl+-"))?,
            &item("zoom_reset", "Tamanho Real", Some("CmdOrCtrl+0"))?,
            &sep()?,
            &PredefinedMenuItem::fullscreen(app, Some("Entrar em Tela Cheia"))?,
        ],
    )?;

    let go_menu = Submenu::with_items(
        app,
        "Ir",
        true,
        &[
            &item("go_meetings", "Reuniões", Some("CmdOrCtrl+1"))?,
            &item("go_agenda", "Agenda", Some("CmdOrCtrl+2"))?,
            &item("go_tasks", "Tarefas", Some("CmdOrCtrl+3"))?,
            &item("go_clients", "Clientes", Some("CmdOrCtrl+4"))?,
            &item("go_ask", "Perguntar às Reuniões", Some("CmdOrCtrl+5"))?,
            &sep()?,
            &item("back", "Voltar", Some("CmdOrCtrl+["))?,
            &item("forward", "Avançar", Some("CmdOrCtrl+]"))?,
        ],
    )?;

    // Mesmas ações do menu de contexto da reunião (MeetingMenuItems) e do
    // menu "Mais ações" da barra superior (ExportMenuItems).
    let meeting = MeetingMenuItems {
        rename: meeting_item("rename_meeting", "Renomear…")?,
        classify: meeting_item("classify_meeting", "Classificar…")?,
        auto_title: meeting_item("auto_title_meeting", "Gerar Título Automático")?,
        pin: meeting_item("toggle_pin_meeting", "Fixar")?,
        export_txt: meeting_item("export_meeting_txt", "Exportar em Texto (.txt)…")?,
        export_md: meeting_item("export_meeting_md", "Exportar em Markdown (.md)…")?,
        export_obsidian: meeting_item("export_meeting_obsidian", "Enviar ao Obsidian")?,
        delete: meeting_item("delete_meeting", "Excluir…")?,
    };
    let meeting_menu = Submenu::with_items(
        app,
        "Reunião",
        true,
        &[
            &meeting.rename,
            &meeting.classify,
            &meeting.auto_title,
            &meeting.pin,
            &sep()?,
            &meeting.export_txt,
            &meeting.export_md,
            &meeting.export_obsidian,
            &sep()?,
            &meeting.delete,
        ],
    )?;

    let record = item("toggle_recording", "Iniciar Gravação", Some("Shift+CmdOrCtrl+R"))?;
    let pause = MenuItem::with_id(
        app,
        format!("{PREFIX}pause_recording"),
        "Pausar Gravação",
        false,
        Some("Shift+CmdOrCtrl+P"),
    )?;
    let recording_menu = Submenu::with_items(app, "Gravação", true, &[&record, &pause])?;

    let window_menu = Submenu::with_items(
        app,
        "Janela",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("Minimizar"))?,
            &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
            &sep()?,
            &PredefinedMenuItem::bring_all_to_front(app, Some("Trazer Todas para a Frente"))?,
        ],
    )?;

    let help_menu = Submenu::with_items(
        app,
        "Ajuda",
        true,
        &[
            &item("shortcuts", "Atalhos de Teclado", Some("CmdOrCtrl+/"))?,
            &item("website", &format!("Site do {APP_NAME}"), None)?,
            &sep()?,
            &item("feedback", "Enviar Comentários…", None)?,
        ],
    )?;

    let menu = Menu::with_items(
        app,
        &[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &go_menu,
            &meeting_menu,
            &recording_menu,
            &window_menu,
            &help_menu,
        ],
    )?;
    app.set_menu(menu)?;

    // Lista de janelas no menu Janela e campo de busca no menu Ajuda.
    #[cfg(target_os = "macos")]
    {
        window_menu.set_as_windows_menu_for_nsapp()?;
        help_menu.set_as_help_menu_for_nsapp()?;
    }

    app.manage(AppMenuItems { sidebar, record, pause, meeting, find_next, find_previous });
    app.on_menu_event(|app, event| handle_menu_event(app, event.id.as_ref()));

    // Estado inicial de gravação (o app pode abrir com uma gravação retomada).
    crate::tray::update_tray_menu(app);
    Ok(())
}

fn handle_menu_event<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if let Some(command) = id.strip_prefix(PREFIX) {
        run_command(app, command);
    }
}

/// Executa um comando do app. Usado pelo menu (macOS) e pelos atalhos do
/// frontend nos outros sistemas, para os comandos que vivem no Rust.
pub fn run_command<R: Runtime>(app: &AppHandle<R>, command: &str) {
    match command {
        "check_updates" => crate::tray::check_updates_handler(app),
        "toggle_recording" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if crate::audio::recording_commands::is_recording().await {
                    crate::tray::stop_recording_handler(&app);
                } else {
                    // Iniciar fica no frontend, que confere modelo e permissões.
                    emit_to_main(&app, "toggle_recording");
                }
            });
        }
        "pause_recording" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move {
                if !crate::audio::recording_commands::is_recording().await {
                    return;
                }
                if crate::audio::recording_commands::is_recording_paused().await {
                    crate::tray::resume_recording_handler(&app);
                } else {
                    crate::tray::pause_recording_handler(&app);
                }
            });
        }
        other => emit_to_main(app, other),
    }
}

fn emit_to_main<R: Runtime>(app: &AppHandle<R>, command: &str) {
    crate::tray::focus_main_window(app);
    if let Err(e) = app.emit_to("main", MENU_COMMAND_EVENT, command.to_string()) {
        log::error!("App menu: failed to emit {}: {}", MENU_COMMAND_EVENT, e);
    }
}

/// Atualiza os itens de gravação. Chamado sempre que o menu do tray é refeito.
pub fn sync_recording<R: Runtime>(app: &AppHandle<R>, recording: bool, paused: bool) {
    let Some(items) = app.try_state::<AppMenuItems<R>>() else {
        return;
    };
    let record_text = if recording { "Parar Gravação" } else { "Iniciar Gravação" };
    let pause_text = if paused { "Retomar Gravação" } else { "Pausar Gravação" };
    let _ = items.record.set_text(record_text);
    let _ = items.pause.set_text(pause_text);
    let _ = items.pause.set_enabled(recording);
}

/// O frontend informa se a barra lateral está recolhida, para o item do menu
/// Visualizar dizer "Mostrar" ou "Ocultar".
#[tauri::command]
pub fn set_app_menu_sidebar<R: Runtime>(app: AppHandle<R>, collapsed: bool) {
    if let Some(items) = app.try_state::<AppMenuItems<R>>() {
        let text = if collapsed { "Mostrar Barra Lateral" } else { "Ocultar Barra Lateral" };
        let _ = items.sidebar.set_text(text);
    }
}

/// O frontend informa a reunião aberta, para o menu Reunião:
/// - `open`: há uma reunião aberta (sem ela, todos os itens ficam desabilitados);
/// - `organize`: o recurso de organização existe (Classificar, Gerar Título
///   Automático e Fixar dependem dele; no menu de contexto eles somem);
/// - `pinned`: a reunião está fixada ("Desafixar") ou não ("Fixar");
/// - `busy`: o título automático está sendo gerado;
/// - `find`: a página da reunião está aberta, com busca no documento
///   (habilita Editar > Buscar Próximo e Buscar Anterior).
#[tauri::command]
pub fn set_app_menu_meeting<R: Runtime>(
    app: AppHandle<R>,
    open: bool,
    organize: bool,
    pinned: bool,
    busy: bool,
    find: bool,
) {
    let Some(items) = app.try_state::<AppMenuItems<R>>() else {
        return;
    };
    let _ = items.find_next.set_enabled(find);
    let _ = items.find_previous.set_enabled(find);
    let m = &items.meeting;
    let organized = open && organize;
    for item in [&m.rename, &m.export_txt, &m.export_md, &m.export_obsidian, &m.delete] {
        let _ = item.set_enabled(open);
    }
    let _ = m.classify.set_enabled(organized);
    let _ = m.pin.set_enabled(organized);
    let _ = m.pin.set_text(if pinned { "Desafixar" } else { "Fixar" });
    let _ = m.auto_title.set_enabled(organized && !busy);
    let _ = m.auto_title.set_text(if busy { "Gerando Título…" } else { "Gerar Título Automático" });
}

/// Atalhos de gravação e atualização no Windows e no Linux, onde não há menu
/// bar: o frontend chama este comando com o mesmo id do item de menu.
#[tauri::command]
pub fn run_app_command<R: Runtime>(app: AppHandle<R>, command: String) -> Result<(), String> {
    match command.as_str() {
        "check_updates" | "toggle_recording" | "pause_recording" => {
            run_command(&app, &command);
            Ok(())
        }
        _ => Err(format!("Comando desconhecido: {command}")),
    }
}
