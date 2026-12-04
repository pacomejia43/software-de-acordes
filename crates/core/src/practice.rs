use crate::model::PracticeSettings;
use anyhow::{ensure, Result};
use std::collections::HashSet;

pub fn validate(p: &PracticeSettings, duration: u64) -> Result<()> {
    ensure!(
        duration > 0 && duration <= crate::model::MAX_DURATION_MS,
        "Analiza la canción antes de guardar la práctica."
    );
    ensure!(
        (-12..=12).contains(&p.transpose) && p.capo <= 12,
        "El tono o la cejilla están fuera de rango."
    );
    ensure!(
        p.bpm
            .is_none_or(|b| b.is_finite() && (30.0..=300.0).contains(&b)),
        "Los BPM deben estar entre 30 y 300."
    );
    ensure!(
        (2..=12).contains(&p.beats_per_bar) && [4, 8].contains(&p.beat_unit),
        "El compás no es válido."
    );
    ensure!(
        p.beat_offset_ms <= duration,
        "El primer pulso está fuera de la canción."
    );
    ensure!(
        p.loop_start_ms.is_none_or(|t| t <= duration)
            && p.loop_end_ms.is_none_or(|t| t <= duration),
        "El bucle está fuera de la canción."
    );
    let a = p.loop_start_ms.unwrap_or(0);
    let b = p.loop_end_ms.unwrap_or(duration);
    ensure!(
        (p.loop_start_ms.is_none() || p.loop_end_ms.is_none() || b > a)
            && (!p.loop_enabled || b.saturating_sub(a) >= 500),
        "El final del bucle debe estar después del inicio y durar al menos medio segundo."
    );
    ensure!(p.markers.len() <= 256, "Hay demasiadas secciones.");
    let mut ids = HashSet::new();
    let mut previous = 0;
    for marker in &p.markers {
        ensure!(
            !marker.id.is_empty()
                && marker.id.len() <= 64
                && marker
                    .id
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
                && ids.insert(&marker.id),
            "El identificador de sección no es válido o está repetido."
        );
        ensure!(
            marker.start_ms < duration && marker.start_ms >= previous,
            "Las secciones deben estar ordenadas y dentro de la canción."
        );
        ensure!(
            !marker.title.trim().is_empty()
                && marker.title.chars().count() <= 80
                && !marker.title.chars().any(char::is_control),
            "El nombre de sección no es válido."
        );
        previous = marker.start_ms;
    }
    ensure!(p.notes.len() <= 512, "Hay demasiadas notas.");
    let mut note_ids = HashSet::new();
    for note in &p.notes {
        ensure!(
            !note.id.is_empty()
                && note.id.len() <= 64
                && note
                    .id
                    .bytes()
                    .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
                && note_ids.insert(&note.id),
            "El identificador de nota no es válido o está repetido."
        );
        ensure!(
            note.start_ms < duration,
            "Las notas deben estar dentro de la canción."
        );
        ensure!(
            !note.text.trim().is_empty()
                && note.text.chars().count() <= 120
                && !note.text.chars().any(char::is_control),
            "El texto de la nota no es válido."
        );
    }
    Ok(())
}
pub fn fit_duration(p: &mut PracticeSettings, duration: u64) {
    p.markers.retain(|m| m.start_ms < duration);
    p.notes.retain(|n| n.start_ms < duration);
    p.beat_offset_ms = p.beat_offset_ms.min(duration);
    p.loop_start_ms = p.loop_start_ms.map(|v| v.min(duration));
    p.loop_end_ms = p.loop_end_ms.map(|v| v.min(duration));
    if p.loop_end_ms
        .unwrap_or(duration)
        .saturating_sub(p.loop_start_ms.unwrap_or(0))
        < 500
    {
        p.loop_enabled = false;
        p.loop_start_ms = None;
        p.loop_end_ms = None;
    }
}
