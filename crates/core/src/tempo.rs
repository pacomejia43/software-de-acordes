//! A streaming onset-envelope estimator for the original playback audio.
use anyhow::{Context, Result};
use serde::Serialize;
use std::path::Path;

const FRAME_MS: usize = 10;
const MAX_FRAMES: usize = 120_000 / FRAME_MS;
const MIN_LAG: usize = 27;
const MAX_LAG: usize = 133;
const MIN_CORRELATION: f64 = 0.45;

#[derive(Debug, Serialize)]
pub struct TempoEstimate {
    pub bpm: Option<f64>,
    pub confidence: f64,
    pub beat_offset_ms: u64,
}

pub fn estimate(path: &Path) -> Result<TempoEstimate> {
    let mut wav = hound::WavReader::open(path).context("No se pudo leer el audio local.")?;
    let spec = wav.spec();
    anyhow::ensure!(
        (1..=2).contains(&spec.channels)
            && spec.sample_rate >= 8000
            && spec.bits_per_sample == 16
            && spec.sample_format == hound::SampleFormat::Int,
        "El audio local no tiene un formato compatible con la estimación de tempo."
    );

    let mut envelope = Vec::new();
    let mut square_sum = 0.0;
    let mut previous_level = 0.0;
    let channels = u64::from(spec.channels);
    let mut start = 0;
    let mut end = u64::from(spec.sample_rate) / (1000 / FRAME_MS) as u64 * channels;
    for (index, sample) in wav.samples::<i16>().enumerate() {
        // Per-channel energy avoids cancelling transients in stereo with opposite polarity.
        let sample = f64::from(sample?) / 32768.0;
        square_sum += sample * sample;
        if index as u64 + 1 == end {
            let level = (80.0 * (square_sum / (end - start) as f64).sqrt()).ln_1p();
            envelope.push((level - previous_level).max(0.0));
            if envelope.len() == MAX_FRAMES {
                break;
            }
            previous_level = level;
            square_sum = 0.0;
            start = end;
            end = (envelope.len() as u64 + 1) * u64::from(spec.sample_rate)
                / (1000 / FRAME_MS) as u64
                * channels;
        }
    }
    Ok(find_pulse(&envelope))
}

fn find_pulse(envelope: &[f64]) -> TempoEstimate {
    let abstain = |confidence| TempoEstimate {
        bpm: None,
        confidence,
        beat_offset_ms: 0,
    };
    let peak = envelope.iter().copied().fold(0.0, f64::max);
    let mut onsets: Vec<usize> = Vec::new();
    for (index, &flux) in envelope.iter().enumerate() {
        let neighborhood = &envelope[index.saturating_sub(20)..(index + 21).min(envelope.len())];
        let baseline = neighborhood.iter().sum::<f64>() / neighborhood.len() as f64;
        if flux <= 0.035_f64.max(peak * 0.05).max(baseline * 2.5) {
            continue;
        }
        if let Some(last) = onsets.last_mut().filter(|last| index - **last < 8) {
            if flux > envelope[*last] {
                *last = index;
            }
        } else {
            onsets.push(index);
        }
    }
    if onsets.len() < 5 {
        return abstain(0.0);
    }

    // Broaden the peaks by 20 ms to tolerate timing jitter and frame quantization.
    let mut novelty = vec![0.0; envelope.len()];
    for &onset in &onsets {
        let strength = (envelope[onset] / peak).sqrt();
        let first = onset.saturating_sub(2);
        let last = (onset + 2).min(novelty.len() - 1);
        for (index, value) in novelty.iter_mut().enumerate().take(last + 1).skip(first) {
            *value = strength * (1.0 - onset.abs_diff(index) as f64 / 3.0);
        }
    }
    let energy = novelty.iter().map(|value| value * value).sum::<f64>();
    let last_lag = MAX_LAG.min(novelty.len() - 1);
    if last_lag < MIN_LAG {
        return abstain(0.0);
    }
    let correlation: Vec<_> = (MIN_LAG..=last_lag)
        .map(|lag| {
            novelty
                .iter()
                .zip(&novelty[lag..])
                .map(|(current, next)| current * next)
                .sum::<f64>()
                / energy
        })
        .collect();
    let (index, &best) = correlation
        .iter()
        .enumerate()
        .max_by(|(_, a), (_, b)| a.total_cmp(b))
        .expect("valid range contains at least one lag");
    if best < MIN_CORRELATION {
        return abstain(best);
    }

    // Prefer a shorter near-equivalent pulse over its integer multiple.
    let best_lag = index + MIN_LAG;
    let lag = (MIN_LAG..best_lag)
        .find(|&lag| {
            let ratio = best_lag as f64 / lag as f64;
            (ratio - ratio.round()).abs() <= 0.07
                && ratio.round() >= 2.0
                && correlation[lag - MIN_LAG] >= best * 0.93
        })
        .unwrap_or(best_lag);
    let tolerance = (lag / 25).max(2);
    let mut intervals = 0;
    let mut interval_total = 0;
    let mut first_beat = None;
    for (index, &onset) in onsets.iter().enumerate() {
        let next = &onsets[index + 1..];
        let near = |target: usize| {
            let index = next.partition_point(|&time| time < target.saturating_sub(tolerance));
            next.get(index)
                .copied()
                .filter(|&time| time.abs_diff(target) <= tolerance)
        };
        if let Some(beat) = near(onset + lag) {
            intervals += 1;
            interval_total += beat - onset;
            if first_beat.is_none() && near(beat + lag).is_some() {
                first_beat = Some(onset);
            }
        }
    }
    let Some(first_beat) = first_beat.filter(|_| intervals >= 4) else {
        return abstain(best.min(MIN_CORRELATION));
    };
    let period_ms = interval_total as f64 / f64::from(intervals) * FRAME_MS as f64;
    TempoEstimate {
        bpm: Some((600_000.0 / period_ms).round() / 10.0),
        confidence: correlation[lag - MIN_LAG].clamp(0.0, 1.0),
        beat_offset_ms: (first_beat * FRAME_MS) as u64,
    }
}
