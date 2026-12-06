use mis_acordes_core::{model::*, service::Service};
use serde::Serialize;
use std::{
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tauri::{Emitter, Manager, State};

type AppService = Arc<Service>;
type CloseGuard = Mutex<ClosePhase>;
type Reply<T> = Result<T, String>;
const CLOSE_REQUESTED: &str = "close-requested";
#[cfg(target_os = "macos")]
const QUIT_MENU_ID: &str = "quit-with-confirmation";

#[derive(Clone, Copy, Default, PartialEq)]
enum ClosePhase {
    #[default]
    Starting,
    Ready,
    Confirming,
    Closing,
    Exiting,
}

fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}

#[derive(Serialize)]
struct Bootstrap {
    songs: Vec<SongDocument>,
    settings: Settings,
    diagnostics: Diagnostics,
    current_job: Option<Progress>,
}

#[tauri::command]
async fn get_bootstrap(service: State<'_, AppService>) -> Reply<Bootstrap> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || -> Reply<Bootstrap> {
        Ok(Bootstrap {
            songs: service.store.list_songs().map_err(error)?,
            settings: service.store.settings().map_err(error)?,
            diagnostics: service.diagnostics().map_err(error)?,
            current_job: service.current_job().map_err(error)?,
        })
    })
    .await
    .map_err(error)?
}
#[tauri::command]
async fn import_file(path: String, service: State<'_, AppService>) -> Reply<SongDocument> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        service.import_file(&PathBuf::from(path)).map_err(error)
    })
    .await
    .map_err(error)?
}
#[tauri::command]
fn import_youtube(url: String, service: State<'_, AppService>) -> Reply<SongDocument> {
    service.import_youtube(&url).map_err(error)
}
#[tauri::command]
fn get_song(id: String, service: State<'_, AppService>) -> Reply<SongDocument> {
    service.store.load_song(&id).map_err(error)
}
#[tauri::command]
fn save_practice(
    id: String,
    expected_revision: u64,
    settings: PracticeSettings,
    service: State<'_, AppService>,
) -> Reply<SongDocument> {
    service
        .store
        .save_practice(&id, expected_revision, settings)
        .map_err(error)
}
#[tauri::command]
async fn estimate_tempo(
    id: String,
    service: State<'_, AppService>,
) -> Reply<mis_acordes_core::tempo::TempoEstimate> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || service.estimate_tempo(&id).map_err(error))
        .await
        .map_err(error)?
}
#[tauri::command]
fn prepare_stems(
    id: String,
    app: tauri::AppHandle,
    service: State<'_, AppService>,
) -> Reply<Progress> {
    let queued = begin_job(&app, &service, &id)?;
    let worker = service.inner().clone();
    let job = queued.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _ = worker.run_stem_job(&job.job_id, &|p| {
            let _ = app.emit("analysis-progress", p);
        });
    });
    Ok(queued)
}
#[tauri::command]
async fn get_stem_tracks(
    id: String,
    app: tauri::AppHandle,
    service: State<'_, AppService>,
) -> Reply<Vec<mis_acordes_core::separation::StemTrack>> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let tracks = service.stem_tracks(&id).map_err(error)?;
        for track in &tracks {
            app.asset_protocol_scope()
                .allow_file(&track.path)
                .map_err(error)?;
        }
        Ok(tracks)
    })
    .await
    .map_err(error)?
}
#[tauri::command]
async fn get_transposed_audio(
    id: String,
    semitones: i8,
    app: tauri::AppHandle,
    service: State<'_, AppService>,
) -> Reply<String> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let path = service
            .transposed_audio(&id, semitones)
            .map_err(error)?
            .canonicalize()
            .map_err(error)?;
        app.asset_protocol_scope()
            .allow_file(&path)
            .map_err(error)?;
        Ok(path.to_string_lossy().into_owned())
    })
    .await
    .map_err(error)?
}
#[tauri::command]
async fn get_transposed_stems(
    id: String,
    semitones: i8,
    app: tauri::AppHandle,
    service: State<'_, AppService>,
) -> Reply<Vec<mis_acordes_core::separation::StemTrack>> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let tracks = service.transposed_stems(&id, semitones).map_err(error)?;
        for track in &tracks {
            app.asset_protocol_scope()
                .allow_file(&track.path)
                .map_err(error)?;
        }
        Ok(tracks)
    })
    .await
    .map_err(error)?
}
#[tauri::command]
async fn delete_song(
    id: String,
    expected_revision: u64,
    service: State<'_, AppService>,
) -> Reply<Option<String>> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        service.delete_song(&id, expected_revision).map_err(error)
    })
    .await
    .map_err(error)?
}
#[tauri::command]
fn start_analysis(
    id: String,
    with_lyrics: bool,
    app: tauri::AppHandle,
    service: State<'_, AppService>,
) -> Reply<Progress> {
    let queued = begin_job(&app, &service, &id)?;
    let worker = service.inner().clone();
    let job = queued.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _ = worker.run_job(&job.job_id, with_lyrics, &|p| {
            let _ = app.emit("analysis-progress", p);
        });
    });
    Ok(queued)
}

fn begin_job(app: &tauri::AppHandle, service: &Service, id: &str) -> Reply<Progress> {
    let guard = app.state::<CloseGuard>();
    let phase = guard.lock().map_err(error)?;
    if matches!(*phase, ClosePhase::Closing | ClosePhase::Exiting) {
        return Err("La aplicación se está cerrando.".into());
    }
    service.begin_job(id).map_err(error)
}

#[tauri::command]
fn register_close_guard(app: tauri::AppHandle, guard: State<'_, CloseGuard>) -> Reply<()> {
    let mut phase = guard.lock().map_err(error)?;
    match *phase {
        ClosePhase::Starting => *phase = ClosePhase::Ready,
        ClosePhase::Confirming => {
            // A webview reload can remove the listener while a close is requested.
            drop(phase);
            app.emit_to("main", CLOSE_REQUESTED, ()).map_err(error)?;
        }
        _ => {}
    }
    Ok(())
}

#[tauri::command]
fn answer_close_request(
    allow: bool,
    app: tauri::AppHandle,
    guard: State<'_, CloseGuard>,
    service: State<'_, AppService>,
) -> Reply<()> {
    let mut phase = guard.lock().map_err(error)?;
    if *phase != ClosePhase::Confirming {
        return Ok(());
    }
    *phase = if allow {
        ClosePhase::Closing
    } else {
        ClosePhase::Ready
    };
    drop(phase);
    if allow {
        close_when_idle(app, service.inner().clone());
    }
    Ok(())
}

#[tauri::command]
fn cancel_analysis(job_id: String, service: State<'_, AppService>) -> Reply<()> {
    service.cancel(&job_id).map_err(error)
}
#[tauri::command]
fn save_edits(
    id: String,
    expected_revision: u64,
    edits: Edits,
    service: State<'_, AppService>,
) -> Reply<SongDocument> {
    service
        .store
        .save_edits(&id, expected_revision, edits)
        .map_err(error)
}
#[tauri::command]
fn rename_song(id: String, title: String, service: State<'_, AppService>) -> Reply<SongDocument> {
    service.store.rename_song(&id, &title).map_err(error)
}
#[tauri::command]
fn set_song_color(
    id: String,
    color: Option<String>,
    service: State<'_, AppService>,
) -> Reply<SongDocument> {
    service.store.set_song_color(&id, color).map_err(error)
}
#[tauri::command]
fn set_song_lock(id: String, locked: bool, service: State<'_, AppService>) -> Reply<SongDocument> {
    service.store.set_song_lock(&id, locked).map_err(error)
}
#[tauri::command]
fn rebase_key(
    id: String,
    expected_revision: u64,
    service: State<'_, AppService>,
) -> Reply<SongDocument> {
    service
        .store
        .rebase_key(&id, expected_revision)
        .map_err(error)
}
#[tauri::command]
fn get_revisions(id: String, service: State<'_, AppService>) -> Reply<Vec<u64>> {
    service.store.revisions(&id).map_err(error)
}
#[tauri::command]
fn get_revision(id: String, revision: u64, service: State<'_, AppService>) -> Reply<SongDocument> {
    service.store.load_revision(&id, revision).map_err(error)
}
#[tauri::command]
fn save_settings(settings: Settings, service: State<'_, AppService>) -> Reply<Settings> {
    service.store.save_settings(&settings).map_err(error)?;
    Ok(settings)
}
#[tauri::command]
async fn import_model(path: String, service: State<'_, AppService>) -> Reply<Settings> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        service.import_model(&PathBuf::from(path)).map_err(error)
    })
    .await
    .map_err(error)?
}
#[tauri::command]
fn get_audio_path(
    id: String,
    app: tauri::AppHandle,
    service: State<'_, AppService>,
) -> Reply<Option<String>> {
    let song = service.store.load_song(&id).map_err(error)?;
    if song.audio_path.is_none() {
        return Ok(None);
    }
    let path = service
        .store
        .song_dir(&id)
        .map_err(error)?
        .join("playback.wav")
        .canonicalize()
        .map_err(error)?;
    app.asset_protocol_scope()
        .allow_file(&path)
        .map_err(error)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}
#[tauri::command]
async fn publish_song(id: String, service: State<'_, AppService>) -> Reply<String> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || service.publish_song(&id).map_err(error))
        .await
        .map_err(error)?
}
#[tauri::command]
async fn export_song(
    id: String,
    format: String,
    destination: String,
    service: State<'_, AppService>,
) -> Reply<()> {
    let service = service.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        service
            .store
            .export(&id, &format, &PathBuf::from(destination))
            .map_err(error)
    })
    .await
    .map_err(error)?
}

pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder
        .menu(guarded_macos_menu)
        .on_menu_event(|app, event| {
            if event.id().as_ref() == QUIT_MENU_ID {
                request_close(app);
            }
        });
    builder
        .plugin(tauri_plugin_dialog::init())
        .manage(CloseGuard::default())
        .setup(|app| {
            let root = std::env::var_os("MIS_ACORDES_DATA_DIR")
                .map(PathBuf::from)
                .unwrap_or(app.path().app_data_dir()?);
            let runtime = std::env::var_os("MIS_ACORDES_RUNTIME_DIR")
                .map(PathBuf::from)
                .unwrap_or_else(|| {
                    let bundled = mis_acordes_core::runtime::resolve_runtime(
                        &std::env::current_exe().unwrap_or_default(),
                        || app.path().resource_dir().map_err(Into::into),
                    )
                    .unwrap_or_default();
                    if bundled.is_dir() {
                        return bundled;
                    }
                    #[cfg(debug_assertions)]
                    {
                        return PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../.local/runtime");
                    }
                    #[cfg(not(debug_assertions))]
                    {
                        bundled
                    }
                });
            app.manage(Arc::new(Service::new(&root, &runtime)?));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_bootstrap,
            import_file,
            import_youtube,
            get_song,
            save_practice,
            estimate_tempo,
            prepare_stems,
            get_stem_tracks,
            get_transposed_audio,
            get_transposed_stems,
            delete_song,
            start_analysis,
            cancel_analysis,
            save_edits,
            rename_song,
            set_song_color,
            set_song_lock,
            rebase_key,
            get_revisions,
            get_revision,
            save_settings,
            import_model,
            get_audio_path,
            export_song,
            publish_song,
            register_close_guard,
            answer_close_request
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if request_close(window.app_handle()) {
                    api.prevent_close();
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("No se pudo iniciar Mis Acordes")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                if request_close(app) {
                    api.prevent_exit();
                }
            }
        });
}

#[cfg(target_os = "macos")]
fn guarded_macos_menu(app: &tauri::AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, MenuItemKind};

    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(app_menu)) = menu.items()?.first() {
        // Tauri's default app submenu ends with Cocoa's direct terminate action.
        if let Some(quit) = app_menu.items()?.last() {
            app_menu.remove(quit)?;
        }
        app_menu.append(&MenuItem::with_id(
            app,
            QUIT_MENU_ID,
            "Salir de Mis Acordes",
            true,
            Some("Cmd+Q"),
        )?)?;
    }
    Ok(menu)
}

fn request_close(app: &tauri::AppHandle) -> bool {
    let guard = app.state::<CloseGuard>();
    let mut phase = guard.lock().expect("close guard");
    match *phase {
        ClosePhase::Starting | ClosePhase::Ready => {
            if *phase == ClosePhase::Ready && app.get_webview_window("main").is_some() {
                *phase = ClosePhase::Confirming;
                drop(phase);
                if app.emit_to("main", CLOSE_REQUESTED, ()).is_err() {
                    let mut phase = guard.lock().expect("close guard");
                    if *phase == ClosePhase::Confirming {
                        *phase = ClosePhase::Ready;
                    }
                }
            } else {
                *phase = ClosePhase::Closing;
                drop(phase);
                close_when_idle(app.clone(), app.state::<AppService>().inner().clone());
            }
        }
        ClosePhase::Confirming | ClosePhase::Closing => {}
        ClosePhase::Exiting => return false,
    }
    true
}

fn close_when_idle(app: tauri::AppHandle, service: AppService) {
    std::thread::spawn(move || {
        service.cancel_all();
        while service.current_job().ok().flatten().is_some() {
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        *app.state::<CloseGuard>().lock().expect("close guard") = ClosePhase::Exiting;
        app.exit(0);
    });
}
