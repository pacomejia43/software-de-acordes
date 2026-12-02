//! Local, deliberately limited triad recognizer. Scores are uncalibrated similarities.
use crate::model::ChordSegment;
use anyhow::{Context, Result};
use rustfft::{num_complex::Complex32, FftPlanner};
use std::{
    f32::consts::TAU,
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};

const FFT: usize = 8192;
const HOP: usize = 2048;
const SR: u32 = 22050;
const MIN_MIDI: i32 = 32;
const BINS: usize = 80;
const NOTES: usize = 60;
const STATES: usize = 25;
const N: usize = 24;
pub const ENGINE: &str = "chroma-nnls-v1";
const NAMES: [&str; 12] = [
    "C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B",
];

struct Features {
    emissions: [f32; STATES],
    scores: [f32; STATES],
    silent: bool,
}

pub fn analyze_wav(
    path: &Path,
    cancel: &AtomicBool,
    progress: &dyn Fn(f32),
) -> Result<Vec<ChordSegment>> {
    check_cancel(cancel)?;
    let mut reader =
        hound::WavReader::open(path).context("No se pudo abrir el audio de análisis.")?;
    let spec = reader.spec();
    anyhow::ensure!(
        spec.channels == 1
            && spec.sample_rate == SR
            && spec.bits_per_sample == 16
            && spec.sample_format == hound::SampleFormat::Int,
        "El análisis requiere WAV mono PCM16 a 22050 Hz."
    );
    let total = reader.duration() as usize;
    anyhow::ensure!(
        total > 0 && total <= SR as usize * 3600,
        "El audio está vacío o supera 60 minutos."
    );
    let duration_ms = (total as u64 * 1000 / SR as u64).max(1);
    let mut planner = FftPlanner::<f32>::new();
    let fft = planner.plan_fft_forward(FFT);
    let window: Vec<f32> = (0..FFT)
        .map(|i| 0.5 - 0.5 * (TAU * i as f32 / (FFT - 1) as f32).cos())
        .collect();
    let tuning = estimate_tuning(path, &*fft, &window, cancel)?;
    let dictionary = note_dictionary();
    let mut samples = reader.samples::<i16>();
    let mut buffer = vec![0.0f32; FFT];
    for value in &mut buffer {
        *value = match samples.next() {
            Some(s) => s? as f32 / 32768.0,
            None => 0.0,
        };
    }
    let mut spectrum = vec![Complex32::default(); FFT];
    let mut frames = Vec::with_capacity(total / HOP + 1);
    let mut start = 0;
    while start < total {
        check_cancel(cancel)?;
        let rms = (buffer.iter().map(|v| v * v).sum::<f32>() / FFT as f32).sqrt();
        for i in 0..FFT {
            spectrum[i] = Complex32::new(buffer[i] * window[i], 0.0);
        }
        fft.process(&mut spectrum);
        let mut observed = [0.0f32; BINS];
        for (bin, value) in spectrum.iter().enumerate().take(FFT / 2).skip(1) {
            let hz = bin as f32 * SR as f32 / FFT as f32;
            let midi = 69.0 + 12.0 * (hz / 440.0).log2() - tuning;
            let index = midi.round() as i32 - MIN_MIDI;
            if (0..BINS as i32).contains(&index) {
                observed[index as usize] += value.norm_sqr();
            }
        }
        for value in &mut observed {
            *value = value.sqrt();
        }
        frames.push(classify(&observed, &dictionary, rms));
        buffer.copy_within(HOP.., 0);
        for value in &mut buffer[FFT - HOP..] {
            *value = match samples.next() {
                Some(s) => s? as f32 / 32768.0,
                None => 0.0,
            };
        }
        start += HOP;
        if frames.len() % 16 == 0 {
            progress((start as f32 / total as f32).min(0.98));
        }
    }
    let path = decode(&frames);
    let mut result = Vec::new();
    let mut first = 0;
    while first < path.len() {
        let state = path[first];
        let mut last = first + 1;
        while last < path.len() && path[last] == state {
            last += 1;
        }
        let boundary = |i: usize| -> u64 {
            if i == 0 {
                0
            } else if i >= path.len() {
                duration_ms
            } else {
                ((i * HOP + FFT / 2 - HOP / 2) as u64 * 1000 / SR as u64).min(duration_ms)
            }
        };
        let start_ms = boundary(first);
        let end_ms = boundary(last);
        if end_ms > start_ms {
            let root = (state / 2) as u8;
            let minor = state % 2 == 1;
            let score = frames[first..last]
                .iter()
                .map(|f| f.scores[state])
                .sum::<f32>()
                / (last - first) as f32;
            let silent = frames[first..last].iter().all(|f| f.silent);
            result.push(ChordSegment {
                lyric_anchor: None,
                start_ms,
                end_ms,
                root: if state == N { None } else { Some(root) },
                quality: if state == N {
                    None
                } else {
                    Some(if minor { "minor" } else { "major" }.into())
                },
                label: if state == N {
                    "N".into()
                } else {
                    format!("{}{}", NAMES[root as usize], if minor { "m" } else { "" })
                },
                score: score.clamp(0.0, 1.0),
                evidence_kind: if state != N {
                    "harmonic"
                } else if silent {
                    "silence"
                } else {
                    "ambiguous"
                }
                .into(),
                engine_version: ENGINE.into(),
            });
        }
        first = last;
    }
    progress(1.0);
    Ok(result)
}

fn check_cancel(cancel: &AtomicBool) -> Result<()> {
    anyhow::ensure!(!cancel.load(Ordering::Relaxed), "Trabajo cancelado.");
    Ok(())
}

fn note_dictionary() -> Vec<Vec<(usize, f32)>> {
    (0..NOTES)
        .map(|n| {
            let midi = 36 + n as i32;
            (1..=6)
                .filter_map(|h| {
                    let bin = (midi as f32 + 12.0 * (h as f32).log2()).round() as i32 - MIN_MIDI;
                    (bin >= 0 && bin < BINS as i32)
                        .then_some((bin as usize, 1.0 / (h as f32).powf(1.1)))
                })
                .collect()
        })
        .collect()
}

fn classify(observed: &[f32; BINS], dictionary: &[Vec<(usize, f32)>], rms: f32) -> Features {
    let mut residual = *observed;
    let mut coefficients = [0.0f32; NOTES];
    // Coordinate descent NNLS removes modeled overtones before folding octaves.
    for _ in 0..18 {
        for (n, template) in dictionary.iter().enumerate() {
            let dot = template.iter().map(|(b, w)| residual[*b] * w).sum::<f32>();
            let norm = template.iter().map(|(_, w)| w * w).sum::<f32>();
            let next = (coefficients[n] + dot / norm).max(0.0);
            let delta = next - coefficients[n];
            for (bin, weight) in template {
                residual[*bin] -= delta * weight;
            }
            coefficients[n] = next;
        }
    }
    let max = coefficients.iter().copied().fold(0.0, f32::max);
    let mut chroma = [0.0f32; 12];
    for (n, amplitude) in coefficients.iter().enumerate() {
        if *amplitude > max * 0.06 {
            chroma[n % 12] += amplitude;
        }
    }
    let norm = chroma.iter().map(|v| v * v).sum::<f32>().sqrt();
    let peak = chroma.iter().copied().fold(0.0, f32::max);
    let active = chroma.iter().filter(|v| **v > peak * 0.20).count();
    let mut scores = [0.0; STATES];
    let mut best = 0.0f32;
    for root in 0..12 {
        for minor in [false, true] {
            let third = if minor { 3 } else { 4 };
            let score = if norm > 1e-9 {
                (chroma[root] + chroma[(root + third) % 12] + chroma[(root + 7) % 12])
                    / (3f32.sqrt() * norm)
            } else {
                0.0
            };
            let state = root * 2 + usize::from(minor);
            scores[state] = score;
            best = best.max(score);
        }
    }
    let silent = rms < 0.001;
    let valid = !silent && active >= 3 && best >= 0.78;
    let mut emissions = [-6.0; STATES];
    for s in 0..N {
        if valid {
            emissions[s] = (scores[s] - best) * 14.0;
        }
    }
    emissions[N] = if valid { -2.2 } else { 0.0 };
    scores[N] = if silent { 1.0 } else { (1.0 - best).max(0.0) };
    Features {
        emissions,
        scores,
        silent,
    }
}

fn decode(frames: &[Features]) -> Vec<usize> {
    if frames.is_empty() {
        return vec![];
    }
    let mut previous = frames[0].emissions;
    let mut back = vec![[0u8; STATES]; frames.len()];
    for (i, frame) in frames.iter().enumerate().skip(1) {
        let mut next = [f32::NEG_INFINITY; STATES];
        for s in 0..STATES {
            for (p, value) in previous.iter().enumerate() {
                let penalty = if s == p {
                    0.0
                } else if s == N || p == N {
                    1.5
                } else {
                    2.4
                };
                let candidate = value - penalty + frame.emissions[s];
                if candidate > next[s] {
                    next[s] = candidate;
                    back[i][s] = p as u8;
                }
            }
        }
        previous = next;
    }
    let mut state = (0..STATES)
        .max_by(|a, b| previous[*a].total_cmp(&previous[*b]))
        .unwrap_or(N);
    let mut path = vec![N; frames.len()];
    for i in (0..frames.len()).rev() {
        path[i] = state;
        state = back[i][state] as usize;
    }
    path
}

fn estimate_tuning(
    path: &Path,
    fft: &dyn rustfft::Fft<f32>,
    window: &[f32],
    cancel: &AtomicBool,
) -> Result<f32> {
    let mut reader = hound::WavReader::open(path)?;
    let mut samples = reader.samples::<i16>();
    let mut histogram = [0.0f32; 100];
    let mut spectrum = vec![Complex32::default(); FFT];
    for _ in 0..54 {
        check_cancel(cancel)?;
        let mut count = 0;
        for i in 0..FFT {
            let sample = match samples.next() {
                Some(s) => {
                    count += 1;
                    s? as f32 / 32768.0
                }
                None => 0.0,
            };
            spectrum[i] = Complex32::new(sample * window[i], 0.0);
        }
        if count < FFT / 2 {
            break;
        }
        fft.process(&mut spectrum);
        for b in 32..450 {
            let y = spectrum[b].norm();
            if y > 1.0 && y > spectrum[b - 1].norm() && y > spectrum[b + 1].norm() {
                let a = spectrum[b - 1].norm().max(1e-12).ln();
                let c = spectrum[b + 1].norm().max(1e-12).ln();
                let center = y.ln();
                let offset = (0.5 * (a - c) / (a - 2.0 * center + c)).clamp(-0.5, 0.5);
                let midi =
                    69.0 + 12.0 * (((b as f32 + offset) * SR as f32 / FFT as f32) / 440.0).log2();
                let cents = ((midi - midi.round()) * 100.0).round() as i32;
                histogram[(cents + 50).clamp(0, 99) as usize] += y.sqrt();
            }
        }
    }
    let center = (0..100)
        .max_by(|a, b| histogram[*a].total_cmp(&histogram[*b]))
        .unwrap_or(50);
    let mut sum = 0.0;
    let mut weight = 0.0;
    for (i, v) in histogram.iter().enumerate() {
        if i.abs_diff(center) <= 4 {
            sum += (i as f32 - 50.0) * v;
            weight += v;
        }
    }
    Ok(if weight > 0.0 {
        sum / weight / 100.0
    } else {
        0.0
    })
}
