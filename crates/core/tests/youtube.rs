use mis_acordes_core::{service::Service, store::export_text};
use std::path::PathBuf;

#[test]
#[ignore = "requires explicit YouTube access and the prepared local runtime"]
fn real_download_keeps_video_title_in_library_and_offline_reanalysis() {
    let runtime = PathBuf::from(
        std::env::var_os("MIS_ACORDES_TEST_RUNTIME").expect("MIS_ACORDES_TEST_RUNTIME"),
    );
    let temp = tempfile::tempdir().unwrap();
    let root = std::env::var_os("MIS_ACORDES_YOUTUBE_TEST_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|| temp.path().join("library"));
    let service = Service::new(&root, &runtime).unwrap();
    let mut settings = service.store.settings().unwrap();
    settings.offline = false;
    service.store.save_settings(&settings).unwrap();
    let song = service
        .import_youtube("https://www.youtube.com/watch?v=aqz-KE-bpKQ")
        .unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let first = service
        .run_job(&job.job_id, false, &|p| {
            if p.stage == "downloading" {
                eprintln!("Downloading reference video and its title with yt-dlp");
            }
        })
        .unwrap();
    assert!(first.title.contains("Big Buck Bunny"), "{}", first.title);
    assert_ne!(first.title, song.title);
    assert_eq!(first.analysis["youtube"]["id"], "aqz-KE-bpKQ");
    assert!(export_text(&first).starts_with(&format!("{}\n", first.title)));
    let cache = service
        .store
        .song_dir(&song.id)
        .unwrap()
        .join("youtube.json");
    let metadata: serde_json::Value =
        serde_json::from_slice(&std::fs::read(cache).unwrap()).unwrap();
    assert_eq!(metadata["title"], first.title);
    settings.offline = true;
    settings.ytdlp_path = root
        .join("must-not-run-downloader.exe")
        .to_string_lossy()
        .into_owned();
    settings.deno_path = root
        .join("must-not-run-deno.exe")
        .to_string_lossy()
        .into_owned();
    service.store.save_settings(&settings).unwrap();
    let job = service.begin_job(&song.id).unwrap();
    let again = service.run_job(&job.job_id, false, &|_| {}).unwrap();
    assert_eq!(again.title, first.title);
    assert_eq!(again.analysis["youtube"]["title"], first.title);
    assert!(again.revision > first.revision);
    drop(service);
    let reopened = Service::new(&root, &runtime).unwrap();
    assert_eq!(
        reopened.store.load_song(&song.id).unwrap().title,
        first.title
    );
    let report = serde_json::json!({"passed":true,"title":first.title,"source":first.source,"duration_ms":first.duration_ms,"offline_reanalysis":true,"reopened":true,"library":root});
    if let Some(output) = std::env::var_os("MIS_ACORDES_YOUTUBE_TEST_REPORT") {
        std::fs::write(output, serde_json::to_vec_pretty(&report).unwrap()).unwrap();
    }
    println!("{}", report);
}
