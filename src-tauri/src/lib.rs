use mis_acordes_core::{model::*, service::Service};
use serde::Serialize;
use std::{path::PathBuf, sync::Arc};
use tauri::{Emitter, Manager, State};

type AppService = Arc<Service>;
type Reply<T> = Result<T, String>;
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
    let queued = service.begin_job(&id).map_err(error)?;
    let worker = service.inner().clone();
    let job = queued.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let _ = worker.run_job(&job.job_id, with_lyrics, &|p| {
            let _ = app.emit("analysis-progress", p);
        });
    });
    Ok(queued)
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
fn get_revisions(id: String, service: State<'_, AppService>) -> Reply<Vec<u64>> {
    service.store.revisions(&id).map_err(error)
}
#[tauri::command]
fn get_revision(id: String, revision: u64, service: State<'_, AppService>) -> Reply<SongDocument> {
    service.store.load_revision(&id, revision).map_err(error)
}
#[tauri::command]
fn save_settings(settings: Settings, service: State<'_, AppService>) -> Reply<Settings> {
    if settings.offline {
        if let Some(job) = service.current_job().map_err(error)? {
            if job.stage == "downloading" {
                service.cancel(&job.job_id).map_err(error)?;
            }
        }
    }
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
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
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
            delete_song,
            start_analysis,
            cancel_analysis,
            save_edits,
            get_revisions,
            get_revision,
            save_settings,
            import_model,
            get_audio_path,
            export_song
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let service = window.state::<AppService>();
                if service.current_job().ok().flatten().is_some() {
                    api.prevent_close();
                    close_when_idle(window.app_handle().clone(), service.inner().clone());
                }
            }
        })
        .build(tauri::generate_context!())
        .expect("No se pudo iniciar Mis Acordes")
        .run(|app, event| {
            if let tauri::RunEvent::ExitRequested { api, .. } = event {
                let service = app.state::<AppService>();
                if service.current_job().ok().flatten().is_some() {
                    api.prevent_exit();
                    close_when_idle(app.clone(), service.inner().clone());
                }
            }
        });
}

fn close_when_idle(app: tauri::AppHandle, service: AppService) {
    service.cancel_all();
    std::thread::spawn(move || {
        while service.current_job().ok().flatten().is_some() {
            std::thread::sleep(std::time::Duration::from_millis(25));
        }
        app.exit(0);
    });
}
