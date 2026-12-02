//! Optional offline separation, validated cache and aligned audio inputs.
use crate::process::run_tool;
use anyhow::{Context, Result};
use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::{
    collections::HashMap,
    fs::File,
    io::Read,
    path::{Component, Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
};

pub const ENGINE: &str = "htdemucs-4.1.0-cpu-v2";
pub const MODEL_SHA256: &str = "d9fa14133cfcc034a6758923bb3a8ca9f8dfd0b582134643bbf83f72c17576dd";
const SOURCES: [&str; 4] = ["drums", "bass", "other", "vocals"];

#[derive(Deserialize)]
struct Manifest {
    schema_version: u32,
    engine: String,
    python: String,
    worker: String,
    worker_sha256: String,
    model: String,
    model_sha256: String,
}
pub struct Runtime {
    python: PathBuf,
    worker: PathBuf,
    model: PathBuf,
    worker_sha256: String,
    identity: String,
}
#[derive(Deserialize)]
pub struct Stem {
    file: String,
    sha256: String,
}
#[derive(Deserialize)]
pub struct Report {
    schema_version: u32,
    engine: String,
    model_sha256: String,
    sample_rate: u32,
    channels: u16,
    samples: u64,
    seconds: f64,
    offline: bool,
    #[serde(default)]
    peak_memory_bytes: Option<u64>,
    stems: HashMap<String, Stem>,
}
pub struct Separation {
    pub vocals: PathBuf,
    pub harmonic: PathBuf,
    pub instrumental: PathBuf,
    pub metadata: serde_json::Value,
}

pub fn file_hash(path: &Path) -> Result<String> {
    file_hash_with_cancel(path, &AtomicBool::new(false))
}
pub fn file_hash_with_cancel(path: &Path, cancel: &AtomicBool) -> Result<String> {
    check(cancel)?;
    let mut file = File::open(path)?;
    let mut hash = Sha256::new();
    let mut buffer = [0u8; 65536];
    loop {
        check(cancel)?;
        let n = file.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        hash.update(&buffer[..n]);
    }
    Ok(format!("{:x}", hash.finalize()))
}
fn local_file(root: &Path, relative: &str) -> Result<PathBuf> {
    let path = Path::new(relative);
    anyhow::ensure!(
        !relative.is_empty() && path.components().all(|c| matches!(c, Component::Normal(_))),
        "La ruta del separador debe ser relativa a su carpeta."
    );
    let path = root
        .join(path)
        .canonicalize()
        .context("Falta un archivo del separador local")?;
    anyhow::ensure!(
        path.starts_with(root.canonicalize()?) && path.is_file(),
        "La ruta del separador sale de su carpeta."
    );
    Ok(path)
}
pub fn validate_runtime(root: &Path) -> Result<Runtime> {
    validate_runtime_with_cancel(root, &AtomicBool::new(false))
}
fn validate_runtime_with_cancel(root: &Path, cancel: &AtomicBool) -> Result<Runtime> {
    let manifest: Manifest = serde_json::from_reader(
        File::open(root.join("manifest.json")).context("Falta preparar el separador local")?,
    )?;
    anyhow::ensure!(
        manifest.schema_version == 1
            && manifest.engine == ENGINE
            && manifest.model_sha256 == MODEL_SHA256,
        "El modelo del separador no es compatible."
    );
    let python = local_file(root, &manifest.python)?;
    let worker = local_file(root, &manifest.worker)?;
    let model = local_file(root, &manifest.model)?;
    anyhow::ensure!(
        file_hash_with_cancel(&worker, cancel)? == manifest.worker_sha256,
        "El SHA-256 del auxiliar no coincide."
    );
    anyhow::ensure!(
        file_hash_with_cancel(&model, cancel)? == MODEL_SHA256,
        "El SHA-256 del modelo de separación no coincide."
    );
    Ok(Runtime {
        python,
        worker,
        model,
        worker_sha256: manifest.worker_sha256,
        identity: file_hash_with_cancel(&root.join("manifest.json"), cancel)?,
    })
}
pub fn validate_stems(root: &Path, expected_samples: u64) -> Result<Report> {
    validate_stems_with_cancel(root, expected_samples, &AtomicBool::new(false))
}
fn validate_stems_with_cancel(
    root: &Path,
    expected_samples: u64,
    cancel: &AtomicBool,
) -> Result<Report> {
    let report: Report = serde_json::from_reader(File::open(root.join("report.json"))?)?;
    anyhow::ensure!(
        report.schema_version == 1
            && report.engine == ENGINE
            && report.model_sha256 == MODEL_SHA256
            && report.offline
            && report.samples == expected_samples
            && expected_samples > 0
            && report.sample_rate == 44100
            && report.channels == 2
            && report.seconds.is_finite()
            && report.seconds >= 0.0,
        "La separación no corresponde al audio esperado."
    );
    anyhow::ensure!(
        report.stems.len() == SOURCES.len(),
        "Faltan pistas de separación."
    );
    for name in SOURCES {
        let stem = report
            .stems
            .get(name)
            .context("Falta una pista de separación")?;
        anyhow::ensure!(
            stem.file == format!("{name}.wav"),
            "La ruta de la pista no es válida."
        );
        let path = local_file(root, &stem.file)?;
        anyhow::ensure!(
            file_hash_with_cancel(&path, cancel)? == stem.sha256,
            "La pista {name} está dañada."
        );
        validate_wav(&path, expected_samples)?;
    }
    Ok(report)
}
fn validate_wav(path: &Path, samples: u64) -> Result<()> {
    let wav = hound::WavReader::open(path)?;
    let spec = wav.spec();
    anyhow::ensure!(
        spec.channels == 2
            && spec.sample_rate == 44100
            && spec.bits_per_sample == 16
            && spec.sample_format == hound::SampleFormat::Int
            && wav.duration() as u64 == samples,
        "Las pistas de separación no están alineadas."
    );
    Ok(())
}
fn check(cancel: &AtomicBool) -> Result<()> {
    anyhow::ensure!(!cancel.load(Ordering::Relaxed), "Trabajo cancelado.");
    Ok(())
}
fn mix_stems(root: &Path, names: &[&str], destination: &Path, cancel: &AtomicBool) -> Result<()> {
    // Two streaming passes avoid clipping and avoid holding complete tracks in RAM.
    let mut peak = 32768i32;
    let mut gain = 1.0;
    for pass in 0..2 {
        let mut readers = names
            .iter()
            .map(|n| hound::WavReader::open(root.join(format!("{n}.wav"))))
            .collect::<std::result::Result<Vec<_>, _>>()?;
        let spec = readers[0].spec();
        let count = readers[0].len();
        let mut streams = readers
            .iter_mut()
            .map(|r| r.samples::<i16>())
            .collect::<Vec<_>>();
        let mut writer = if pass == 1 {
            Some(hound::WavWriter::create(destination, spec)?)
        } else {
            None
        };
        for i in 0..count {
            if i % 44100 == 0 {
                check(cancel)?;
            }
            let mut sum = 0i32;
            for stream in &mut streams {
                sum += stream.next().context("Pista incompleta")?? as i32;
            }
            if let Some(writer) = &mut writer {
                writer.write_sample((sum as f32 * gain).round().clamp(-32768.0, 32767.0) as i16)?;
            } else {
                peak = peak.max(sum.abs());
            }
        }
        gain = 32767.0 / peak as f32;
        if let Some(writer) = writer {
            writer.finalize()?;
        }
    }
    Ok(())
}

pub fn prepare(
    runtime_root: &Path,
    playback: &Path,
    cache_root: &Path,
    threads: usize,
    cancel: &AtomicBool,
) -> Result<Separation> {
    check(cancel)?;
    let runtime = validate_runtime_with_cancel(runtime_root, cancel)?;
    let input = hound::WavReader::open(playback)?;
    let samples = input.duration() as u64;
    validate_wav(playback, samples)?;
    drop(input);
    let source_sha256 = file_hash_with_cancel(playback, cancel)?;
    check(cancel)?;
    let key = format!(
        "{:x}",
        Sha256::digest(
            format!(
                "{ENGINE}:{source_sha256}:{MODEL_SHA256}:{}:{}",
                runtime.worker_sha256, runtime.identity
            )
            .as_bytes()
        )
    );
    std::fs::create_dir_all(cache_root)?;
    let cached = cache_root.join(&key);
    let read_cache = |root: &Path| -> Result<Report> {
        let identity: serde_json::Value =
            serde_json::from_reader(File::open(root.join("cache.json"))?)?;
        anyhow::ensure!(
            identity["key"] == key && identity["source_sha256"] == source_sha256,
            "Caché de otro audio."
        );
        let report = validate_stems_with_cancel(root, samples, cancel)?;
        for name in ["harmonic", "instrumental"] {
            let path = local_file(root, &format!("{name}.wav"))?;
            validate_wav(&path, samples)?;
            anyhow::ensure!(
                identity[format!("{name}_sha256")] == file_hash_with_cancel(&path, cancel)?,
                "Caché dañada."
            );
        }
        Ok(report)
    };
    let hit = read_cache(&cached).ok();
    check(cancel)?;
    let (report, cache_hit) = if let Some(report) = hit {
        (report, true)
    } else {
        anyhow::ensure!(
            fs2::available_space(cache_root)? > samples * 64 + 128 * 1024 * 1024,
            "No hay espacio suficiente para separar; el análisis directo sigue disponible."
        );
        let stage = tempfile::Builder::new()
            .prefix(".separation-")
            .tempdir_in(cache_root)?;
        let args = vec![
            "-I".into(),
            "-u".into(),
            runtime.worker.to_string_lossy().into_owned(),
            "--input".into(),
            playback.to_string_lossy().into_owned(),
            "--output".into(),
            stage.path().to_string_lossy().into_owned(),
            "--model-dir".into(),
            runtime
                .model
                .parent()
                .context("Modelo sin carpeta")?
                .to_string_lossy()
                .into_owned(),
            "--threads".into(),
            threads.clamp(1, 32).to_string(),
        ];
        run_tool(&runtime.python, &args, stage.path(), cancel)?;
        check(cancel)?;
        let report = validate_stems_with_cancel(stage.path(), samples, cancel)?;
        mix_stems(
            stage.path(),
            &["other", "bass"],
            &stage.path().join("harmonic.wav"),
            cancel,
        )?;
        mix_stems(
            stage.path(),
            &["other", "bass", "drums"],
            &stage.path().join("instrumental.wav"),
            cancel,
        )?;
        std::fs::write(
            stage.path().join("cache.json"),
            serde_json::to_vec(&serde_json::json!({
                "key":key,"source_sha256":source_sha256,
                "harmonic_sha256":file_hash_with_cancel(&stage.path().join("harmonic.wav"), cancel)?,
                "instrumental_sha256":file_hash_with_cancel(&stage.path().join("instrumental.wav"), cancel)?
            }))?,
        )?;
        read_cache(stage.path())?;
        check(cancel)?;
        // Replace only this managed cache entry after its replacement is complete.
        let retired = tempfile::Builder::new()
            .prefix(".separation-retired-")
            .tempdir_in(cache_root)?;
        if cached.exists() {
            std::fs::rename(&cached, retired.path().join("invalid"))?;
        }
        std::fs::rename(stage.path(), &cached)?;
        (report, false)
    };
    check(cancel)?;
    Ok(Separation {
        vocals: cached.join("vocals.wav"),
        harmonic: cached.join("harmonic.wav"),
        instrumental: cached.join("instrumental.wav"),
        metadata: serde_json::json!({"enabled":true,"used":true,"engine":ENGINE,"model_sha256":MODEL_SHA256,
            "runtime_sha256":runtime.identity,
            "peak_memory_bytes":report.peak_memory_bytes,
            "cache_key":key,"cache_hit":cache_hit,"separation_seconds":report.seconds,
            "chord_input":"other+bass","lyric_input":"vocals","offline":true}),
    })
}
