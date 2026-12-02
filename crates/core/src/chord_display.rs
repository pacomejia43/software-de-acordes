//! Conservative reading timeline, without changing stored analysis or edits.
use crate::model::ChordSegment;

/// Map confirmations of the same chord to one notation cue. Unknown intervals
/// retain their own identity and duration; silence, gaps and real changes reset.
pub fn chord_representatives(chords: &[ChordSegment]) -> Vec<usize> {
    let mut result = Vec::with_capacity(chords.len());
    let mut previous: Option<usize> = None;
    let mut edge = 0;
    for (index, chord) in chords.iter().enumerate() {
        if chord.start_ms != edge {
            previous = None;
        }
        if chord.label == "N" {
            if chord.evidence_kind != "ambiguous" {
                previous = None;
            }
            result.push(index);
        } else {
            if previous.is_none_or(|p| chords[p].label != chord.label) {
                previous = Some(index);
            }
            result.push(previous.unwrap());
        }
        edge = chord.end_ms;
    }
    result
}

pub fn readable_chords(chords: &[ChordSegment]) -> Vec<ChordSegment> {
    let mut result: Vec<ChordSegment> = Vec::new();
    let mut i = 0;
    while i < chords.len() {
        let current = &chords[i];
        if let Some(previous) = result.last_mut() {
            if previous.label != "N" && current.label == "N" {
                let mut next = i;
                let mut edge = previous.end_ms;
                while chords.get(next).is_some_and(|c| {
                    c.label == "N" && c.evidence_kind == "ambiguous" && c.start_ms == edge
                }) {
                    edge = chords[next].end_ms;
                    next += 1;
                }
                if next > i && edge - previous.end_ms <= 500 {
                    if let Some(right) = chords
                        .get(next)
                        .filter(|c| c.label == previous.label && c.start_ms == edge)
                    {
                        extend(previous, right);
                        i = next + 1;
                        continue;
                    }
                }
            }
            if previous.label == current.label
                && previous.end_ms == current.start_ms
                && (current.label != "N" || previous.evidence_kind == current.evidence_kind)
            {
                extend(previous, current);
                i += 1;
                continue;
            }
        }
        result.push(current.clone());
        i += 1;
    }
    result
}

fn extend(left: &mut ChordSegment, right: &ChordSegment) {
    left.end_ms = right.end_ms;
    if left.lyric_anchor.is_none() {
        left.lyric_anchor = right.lyric_anchor.clone();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shared_cue_cases_preserve_uncertainty_rests_and_real_changes() {
        let cases: serde_json::Value =
            serde_json::from_str(include_str!("../../../fixtures/chord-cue-cases.json")).unwrap();
        for case in cases.as_array().unwrap() {
            let input: Vec<ChordSegment> = case["input"].as_array().unwrap().iter().map(|c| serde_json::from_value(serde_json::json!({
                "start_ms":c[0],"end_ms":c[1],"label":c[2],"evidence_kind":c[3],"root":null,"quality":null,"score":0.8,"engine_version":"test"
            })).unwrap()).collect();
            let snapshot = input.clone();
            assert_eq!(
                serde_json::json!(chord_representatives(&input)),
                case["expected"],
                "{}",
                case["name"]
            );
            let timeline = readable_chords(&input);
            for unknown in input.iter().filter(|c| c.label == "N") {
                assert!(timeline.iter().any(|c| c.label == "N"
                    && c.evidence_kind == unknown.evidence_kind
                    && c.start_ms <= unknown.start_ms
                    && c.end_ms >= unknown.end_ms));
            }
            assert_eq!(input, snapshot);
        }
    }
    #[test]
    fn shared_cleanup_cases_preserve_real_changes_rests_and_source_data() {
        let cases: serde_json::Value =
            serde_json::from_str(include_str!("../../../fixtures/chord-cleanup-cases.json"))
                .unwrap();
        for case in cases.as_array().unwrap() {
            let input: Vec<ChordSegment> = case["input"].as_array().unwrap().iter().map(|c| serde_json::from_value(serde_json::json!({
                "start_ms":c[0],"end_ms":c[1],"label":c[2],"evidence_kind":c[3],"root":null,"quality":null,"score":0.8,"engine_version":"test"
            })).unwrap()).collect();
            let snapshot = input.clone();
            let output = readable_chords(&input);
            let values: Vec<_> = output
                .iter()
                .map(|c| serde_json::json!([c.start_ms, c.end_ms, c.label]))
                .collect();
            assert_eq!(
                serde_json::json!(values),
                case["expected"],
                "{}",
                case["name"]
            );
            assert_eq!(readable_chords(&output), output);
            assert_eq!(input, snapshot);
        }
    }
}
