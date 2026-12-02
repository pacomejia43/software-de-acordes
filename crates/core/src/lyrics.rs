use crate::model::{effective_transcription_threads, LyricSegment, LyricWord};
use anyhow::{Context, Result};
use std::{io::Read, path::Path, sync::atomic::AtomicBool};
pub const SMALL_MODEL_SHA256: &str =
    "1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b";

pub fn parse_whisper_json(
    value: &serde_json::Value,
    duration_ms: u64,
) -> Result<Vec<LyricSegment>> {
    let segments = value["transcription"]
        .as_array()
        .context("Whisper no devolvió una transcripción estructurada válida.")?;
    let mut result = Vec::new();
    let mut end = 0;
    for segment in segments {
        let text = segment["text"].as_str().unwrap_or("").trim();
        if text.is_empty()
            || [
                "[BLANK_AUDIO]",
                "[MUSIC]",
                "(music)",
                "[Music]",
                "[Silence]",
            ]
            .contains(&text)
        {
            continue;
        }
        let from = segment["offsets"]["from"]
            .as_u64()
            .context("Whisper devolvió un tiempo de inicio no válido.")?;
        let to = segment["offsets"]["to"]
            .as_u64()
            .context("Whisper devolvió un tiempo de fin no válido.")?;
        let start_ms = from.max(end).min(duration_ms);
        let end_ms = to.min(duration_ms);
        if start_ms >= end_ms {
            continue;
        }
        if result.last().is_some_and(|s: &LyricSegment| {
            s.text == text && start_ms.saturating_sub(s.end_ms) < 500
        }) {
            continue;
        }
        result.push(LyricSegment {
            start_ms,
            end_ms,
            text: text.chars().take(4096).collect(),
            words: parse_words(segment, text, start_ms, end_ms),
        });
        end = end_ms;
    }
    Ok(result)
}

pub fn validate_model(path: &Path) -> Result<()> {
    let meta = std::fs::metadata(path).context("Selecciona un modelo Whisper local en Ajustes.")?;
    anyhow::ensure!(
        meta.is_file() && meta.len() > 10 * 1024 * 1024 && meta.len() < 4 * 1024 * 1024 * 1024,
        "El archivo no es un modelo Whisper GGML compatible."
    );
    if path
        .file_name()
        .is_some_and(|n| n.to_string_lossy().eq_ignore_ascii_case("ggml-small.bin"))
    {
        anyhow::ensure!(
            meta.len() == 487601967,
            "El modelo small está incompleto o no corresponde al archivo esperado."
        );
    }
    let mut magic = [0u8; 4];
    std::fs::File::open(path)?.read_exact(&mut magic)?;
    anyhow::ensure!(
        magic == [0x6c, 0x6d, 0x67, 0x67],
        "El modelo debe estar en formato GGML de whisper.cpp (no .pt ni GGUF)."
    );
    let mut file = std::fs::File::open(path)?;
    let mut header = [0u8; 48];
    file.read_exact(&mut header)?;
    let h: Vec<i32> = header[4..]
        .chunks_exact(4)
        .map(|b| i32::from_le_bytes(b.try_into().expect("four bytes")))
        .collect();
    anyhow::ensure!(
        (50000..=52500).contains(&h[0])
            && h[1] > 0
            && h[1] <= 3000
            && h[2] > 0
            && h[2] <= 2048
            && h[2] % 64 == 0
            && h[3] == h[2] / 64
            && (1..=64).contains(&h[4])
            && h[5] == 448
            && h[6] == h[2]
            && h[7] == h[3]
            && (1..=64).contains(&h[8])
            && [80, 128].contains(&h[9]),
        "La cabecera no corresponde a un modelo Whisper compatible."
    );
    Ok(())
}

pub fn transcribe(
    exe: &Path,
    model: &Path,
    audio: &Path,
    cwd: &Path,
    duration_ms: u64,
    language: &str,
    threads: usize,
    cancel: &AtomicBool,
) -> Result<Vec<LyricSegment>> {
    validate_model(model)?;
    let output = cwd.join("lyrics");
    let args = vec![
        "--model".into(),
        model.to_string_lossy().into_owned(),
        "--file".into(),
        audio.to_string_lossy().into_owned(),
        "--output-json-full".into(),
        "--output-file".into(),
        output.to_string_lossy().into_owned(),
        "--language".into(),
        language.into(),
        "--threads".into(),
        effective_transcription_threads(threads).to_string(),
        "--no-gpu".into(),
        "--max-len".into(),
        "160".into(),
        "--split-on-word".into(),
        "--no-fallback".into(),
    ];
    crate::process::run_tool(exe, &args, cwd, cancel)?;
    let value: serde_json::Value =
        serde_json::from_slice(&std::fs::read(output.with_extension("json"))?)?;
    parse_whisper_json(&value, duration_ms)
}

fn parse_words(
    segment: &serde_json::Value,
    text: &str,
    start_ms: u64,
    end_ms: u64,
) -> Vec<LyricWord> {
    let Some(tokens) = segment["tokens"].as_array() else {
        return vec![];
    };
    let raw = segment["text"].as_str().unwrap_or("");
    let leading = raw.chars().take_while(|c| c.is_whitespace()).count();
    let mut cursor = 0usize;
    let mut pieces = vec![];
    let mut combined = String::new();
    for token in tokens {
        let part = token["text"].as_str().unwrap_or("");
        if part.starts_with("[_") {
            continue;
        }
        let length = part.chars().count();
        let from = token["offsets"]["from"].as_u64();
        let to = token["offsets"]["to"].as_u64();
        pieces.push((
            cursor.saturating_sub(leading),
            (cursor + length).saturating_sub(leading),
            from,
            to,
        ));
        cursor += length;
        combined.push_str(part);
    }
    if combined.trim() != text {
        return vec![];
    }
    let chars: Vec<char> = text.chars().collect();
    let mut result = vec![];
    let mut index = 0;
    while index < chars.len() {
        if chars[index].is_whitespace() {
            index += 1;
            continue;
        }
        let begin = index;
        while index < chars.len() && !chars[index].is_whitespace() {
            index += 1;
        }
        let relevant: Vec<_> = pieces
            .iter()
            .filter(|(a, b, from, to)| {
                *a < index && *b > begin && from.is_some() && to.is_some() && to > from
            })
            .collect();
        if relevant.is_empty() {
            continue;
        }
        let from = relevant
            .iter()
            .filter_map(|p| p.2)
            .min()
            .unwrap_or(start_ms)
            .max(start_ms);
        let to = relevant
            .iter()
            .filter_map(|p| p.3)
            .max()
            .unwrap_or(end_ms)
            .min(end_ms);
        if from < to {
            result.push(LyricWord {
                text: chars[begin..index].iter().collect(),
                start_ms: from,
                end_ms: to,
                start_char: begin,
                end_char: index,
            });
        }
    }
    result
}
