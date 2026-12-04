//! Transposición del audio sin cambiar la duración, con FFmpeg + Rubber Band.
//! La voz conserva sus formantes para que no suene «de ardilla» ni «de monstruo».

use crate::process::run_tool;
use anyhow::{ensure, Context, Result};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::atomic::AtomicBool,
};

pub const MAX_SEMITONES: i8 = 12;

/// Qué tipo de material se transpone: ajusta el algoritmo de Rubber Band.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Material {
    /// Voz o mezcla completa: formantes conservados.
    Voice,
    /// Instrumentos afinados.
    Instrument,
}

pub fn ratio(semitones: i8) -> f64 {
    2f64.powf(f64::from(semitones) / 12.0)
}

pub fn filter(semitones: i8, material: Material) -> String {
    let pitch = format!("{:.8}", ratio(semitones));
    match material {
        Material::Voice => {
            format!("rubberband=pitch={pitch}:formant=preserved:pitchq=quality:transients=smooth")
        }
        Material::Instrument => format!("rubberband=pitch={pitch}:pitchq=quality"),
    }
}

/// Nombre de caché: cambia si cambia el archivo de origen.
pub fn cache_name(source: &Path, label: &str, semitones: i8) -> Result<String> {
    let meta = fs::metadata(source).with_context(|| format!("No existe {}", source.display()))?;
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_nanos());
    Ok(format!(
        "{label}.{semitones:+}.{}.{modified:x}.wav",
        meta.len()
    ))
}

pub fn ensure_supported(ffmpeg: &Path, cwd: &Path, cancel: &AtomicBool) -> Result<()> {
    let out = run_tool(
        ffmpeg,
        &["-hide_banner".into(), "-filters".into()],
        cwd,
        cancel,
    )?;
    ensure!(
        out.contains("rubberband"),
        "Tu FFmpeg no incluye el filtro «rubberband», necesario para transponer el audio sin \
         deformar la voz. Instala una versión «full» de FFmpeg (por ejemplo la build «full» de \
         gyan.dev) y vuelve a copiarla a la carpeta runtime."
    );
    Ok(())
}

/// Genera (o reutiliza) el archivo transpuesto y devuelve su ruta.
pub fn shifted(
    ffmpeg: &Path,
    source: &Path,
    out_dir: &Path,
    label: &str,
    semitones: i8,
    material: Material,
    cancel: &AtomicBool,
) -> Result<PathBuf> {
    ensure!(
        semitones != 0 && semitones.abs() <= MAX_SEMITONES,
        "El tono debe estar entre -12 y +12 semitonos."
    );
    fs::create_dir_all(out_dir)?;
    let target = out_dir.join(cache_name(source, label, semitones)?);
    if target.is_file() {
        return Ok(target);
    }
    ensure_supported(ffmpeg, out_dir, cancel)?;
    let temp = out_dir.join(format!(".{label}.{semitones:+}.part.wav"));
    let _ = fs::remove_file(&temp);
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
        "-af".into(),
        filter(semitones, material),
        "-c:a".into(),
        "pcm_s16le".into(),
        "-f".into(),
        "wav".into(),
        temp.to_string_lossy().into_owned(),
    ];
    if let Err(e) = run_tool(ffmpeg, &args, out_dir, cancel) {
        let _ = fs::remove_file(&temp);
        return Err(e.context("No se pudo transponer el audio."));
    }
    fs::rename(&temp, &target)?;
    // Mantiene solo las versiones vigentes de este material.
    if let Ok(entries) = fs::read_dir(out_dir) {
        let prefix = format!("{label}.{semitones:+}.");
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with(&prefix) && entry.path() != target {
                let _ = fs::remove_file(entry.path());
            }
        }
    }
    Ok(target)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ratio_is_an_equal_tempered_semitone() {
        assert!((ratio(12) - 2.0).abs() < 1e-9);
        assert!((ratio(-12) - 0.5).abs() < 1e-9);
        assert!((ratio(2) - 1.122_462_048).abs() < 1e-6);
    }

    #[test]
    fn voice_keeps_formants_and_instruments_do_not() {
        assert!(filter(2, Material::Voice).contains("formant=preserved"));
        assert!(!filter(2, Material::Instrument).contains("formant"));
    }
}
