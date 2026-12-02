use crate::{
    model::{MAX_DURATION_MS, MAX_SOURCE_BYTES},
    process::run_tool,
};
use anyhow::{Context, Result};
use sha2::{Digest, Sha256};
use std::{
    io::{Read, Write},
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};

pub fn validate_youtube_url(input: &str) -> Result<String> {
    let url = url::Url::parse(input.trim()).context("Introduce un enlace HTTPS de YouTube.")?;
    anyhow::ensure!(
        url.scheme() == "https"
            && url.username().is_empty()
            && url.password().is_none()
            && url.port().is_none(),
        "El enlace de YouTube no es válido."
    );
    let host = url.host_str().unwrap_or("");
    let id = if host == "youtu.be" {
        url.path()
            .strip_prefix('/')
            .filter(|p| !p.contains('/'))
            .map(str::to_owned)
    } else if [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "music.youtube.com",
    ]
    .contains(&host)
    {
        if url.path() == "/watch" {
            url.query_pairs()
                .find(|(key, _)| key == "v")
                .map(|(_, value)| value.into_owned())
        } else {
            url.path()
                .strip_prefix("/shorts/")
                .or_else(|| url.path().strip_prefix("/live/"))
                .map(str::to_owned)
        }
    } else {
        None
    }
    .context("Usa el enlace de un solo video de YouTube.")?;
    anyhow::ensure!(
        id.len() == 11
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-'),
        "El identificador del video no es válido."
    );
    Ok(format!("https://www.youtube.com/watch?v={id}"))
}

pub fn copy_with_hash(
    source: &Path,
    destination: &Path,
    max_bytes: u64,
    cancel: &AtomicBool,
) -> Result<String> {
    let meta = std::fs::metadata(source).context("No se pudo leer el archivo de origen.")?;
    anyhow::ensure!(
        meta.is_file() && meta.len() > 0 && meta.len() <= max_bytes,
        "El archivo está vacío o supera el tamaño permitido."
    );
    let parent = destination.parent().context("El destino no es válido.")?;
    anyhow::ensure!(
        fs2::available_space(parent)? > meta.len() + 16 * 1024 * 1024,
        "No hay espacio suficiente para copiar el archivo."
    );
    let mut reader = std::fs::File::open(source)?;
    let mut writer = tempfile::NamedTempFile::new_in(parent)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0u8; 1024 * 1024];
    let mut count = 0u64;
    loop {
        anyhow::ensure!(!cancel.load(Ordering::Relaxed), "Trabajo cancelado.");
        let read = reader.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        count += read as u64;
        anyhow::ensure!(count <= max_bytes, "El archivo supera el tamaño permitido.");
        writer.write_all(&buffer[..read])?;
        hasher.update(&buffer[..read]);
    }
    writer.as_file().sync_all()?;
    writer.persist(destination).map_err(|e| e.error)?;
    Ok(format!("{:x}", hasher.finalize()))
}

pub fn probe(ffprobe: &Path, source: &Path, cwd: &Path, cancel: &AtomicBool) -> Result<u64> {
    let text = run_tool(
        ffprobe,
        &[
            "-v",
            "error",
            "-show_entries",
            "format=duration:stream=codec_type",
            "-protocol_whitelist",
            "file,pipe",
            "-of",
            "json",
        ]
        .map(str::to_owned)
        .into_iter()
        .chain([source.to_string_lossy().into_owned()])
        .collect::<Vec<_>>(),
        cwd,
        cancel,
    )?;
    let json: serde_json::Value =
        serde_json::from_str(&text).context("FFprobe no devolvió metadatos válidos.")?;
    anyhow::ensure!(
        json["streams"]
            .as_array()
            .is_some_and(|s| s.iter().any(|s| s["codec_type"] == "audio")),
        "El archivo no contiene una pista de audio."
    );
    let seconds = json["format"]["duration"]
        .as_str()
        .and_then(|s| s.parse::<f64>().ok())
        .context("No se pudo determinar la duración del audio.")?;
    anyhow::ensure!(
        seconds.is_finite() && seconds > 0.0 && seconds * 1000.0 <= MAX_DURATION_MS as f64,
        "La duración no es válida o supera 60 minutos."
    );
    Ok((seconds * 1000.0).round() as u64)
}

pub fn convert(
    ffmpeg: &Path,
    source: &Path,
    destination: &Path,
    rate: u32,
    channels: u8,
    cwd: &Path,
    cancel: &AtomicBool,
) -> Result<()> {
    let args = vec![
        "-hide_banner".into(),
        "-nostdin".into(),
        "-v".into(),
        "error".into(),
        "-y".into(),
        "-protocol_whitelist".into(),
        "file,pipe".into(),
        "-i".into(),
        source.to_string_lossy().into_owned(),
        "-map".into(),
        "0:a:0".into(),
        "-vn".into(),
        "-ac".into(),
        channels.to_string(),
        "-ar".into(),
        rate.to_string(),
        "-c:a".into(),
        "pcm_s16le".into(),
        "-f".into(),
        "wav".into(),
        destination.to_string_lossy().into_owned(),
    ];
    run_tool(ffmpeg, &args, cwd, cancel)?;
    Ok(())
}

pub fn download(
    ytdlp: &Path,
    deno: &Path,
    url: &str,
    cwd: &Path,
    cancel: &AtomicBool,
) -> Result<PathBuf> {
    let url = validate_youtube_url(url)?;
    let args = vec![
        "--ignore-config".into(),
        "--no-plugin-dirs".into(),
        "--no-remote-components".into(),
        "--no-cache-dir".into(),
        "--no-playlist".into(),
        "--no-progress".into(),
        "--no-warnings".into(),
        "--no-update".into(),
        "--socket-timeout".into(),
        "30".into(),
        "--retries".into(),
        "2".into(),
        "--js-runtimes".into(),
        format!("deno:{}", deno.display()),
        "--max-filesize".into(),
        MAX_SOURCE_BYTES.to_string(),
        "--match-filter".into(),
        "duration <= 3600".into(),
        "-f".into(),
        "bestaudio/best".into(),
        "-o".into(),
        "download.%(ext)s".into(),
        "--".into(),
        url,
    ];
    run_tool(ytdlp, &args, cwd, cancel)
        .context("No se pudo descargar el video. Puedes importar un archivo local.")?;
    std::fs::read_dir(cwd)?
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .find(|p| {
            p.is_file()
                && p.file_name()
                    .is_some_and(|n| n.to_string_lossy().starts_with("download."))
                && !p.to_string_lossy().ends_with(".part")
        })
        .context("La descarga no produjo un archivo de audio.")
}
