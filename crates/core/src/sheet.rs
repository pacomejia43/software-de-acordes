use crate::model::{ChordSegment, LyricAnchor, LyricSegment, SongDocument};

pub fn word_spans(text: &str) -> Vec<(usize, String)> {
    let chars: Vec<char> = text.chars().collect();
    let mut out = vec![];
    let mut i = 0;
    while i < chars.len() {
        if chars[i].is_whitespace() {
            i += 1;
            continue;
        }
        let start = i;
        while i < chars.len() && !chars[i].is_whitespace() {
            i += 1;
        }
        out.push((start, chars[start..i].iter().collect()));
    }
    out
}
fn is_heading(text: &str) -> bool {
    let text = text.trim().trim_end_matches(|c| c == ':' || c == '.');
    [
        "CORO",
        "ESTROFA",
        "VERSO",
        "INTRO",
        "PUENTE",
        "OUTRO",
        "PRECORO",
        "PRE-CORO",
        "PRE CORO",
        "INSTRUMENTAL",
    ]
    .iter()
    .any(|s| {
        text == *s
            || text
                .strip_prefix(s)
                .is_some_and(|tail| !tail.is_empty() && tail.trim().parse::<u32>().is_ok())
    })
}
pub fn resolve_anchor(chord: &ChordSegment, lyrics: &[LyricSegment]) -> Option<LyricAnchor> {
    if chord.label == "N" {
        return None;
    }
    if let Some(a) = &chord.lyric_anchor {
        if lyrics
            .get(a.lyric_index)
            .is_some_and(|l| a.char_index < l.text.chars().count())
        {
            return Some(a.clone());
        }
    }
    let (index, lyric) = lyrics
        .iter()
        .enumerate()
        .find(|(_, l)| l.end_ms > chord.start_ms && l.start_ms < chord.end_ms)?;
    let mut offset = 0;
    let mut spans = vec![];
    for line in lyric.text.split('\n') {
        if !is_heading(line) {
            spans.extend(word_spans(line).into_iter().map(|(i, w)| (offset + i, w)));
        }
        offset += line.chars().count() + 1;
    }
    if spans.is_empty() {
        return None;
    }
    let timed = lyric
        .words
        .iter()
        .find(|w| w.start_ms <= chord.start_ms && w.end_ms > chord.start_ms)
        .or_else(|| {
            lyric
                .words
                .iter()
                .rev()
                .find(|w| w.start_ms <= chord.start_ms)
        })
        .or_else(|| lyric.words.first());
    let fraction = chord.start_ms.saturating_sub(lyric.start_ms) as f64
        / (lyric.end_ms - lyric.start_ms).max(1) as f64;
    let character = timed.map(|w| w.start_char).unwrap_or(
        spans[((fraction * spans.len() as f64).floor() as usize).min(spans.len() - 1)].0,
    );
    Some(LyricAnchor {
        lyric_index: index,
        char_index: character,
    })
}

pub fn render(song: &SongDocument) -> String {
    let lyrics = song.effective_lyrics();
    let chords = song.effective_chords();
    let anchors: Vec<_> = chords.iter().map(|c| resolve_anchor(c, lyrics)).collect();
    let mut out = String::new();
    for (index, lyric) in lyrics.iter().enumerate() {
        let mut offset = 0;
        for line in lyric.text.split('\n') {
            if line.trim().is_empty() {
                out.push('\n');
                offset += line.chars().count() + 1;
                continue;
            }
            let has_chord = anchors.iter().any(|a| {
                a.as_ref().is_some_and(|a| {
                    a.lyric_index == index
                        && a.char_index >= offset
                        && a.char_index < offset + line.chars().count()
                })
            });
            if is_heading(line) && !has_chord {
                out.push_str(line);
                out.push('\n');
                offset += line.chars().count() + 1;
                continue;
            }
            let spans = word_spans(line);
            let mut top = String::new();
            let mut bottom = String::new();
            for (start, word) in spans {
                let labels = chords
                    .iter()
                    .zip(&anchors)
                    .filter(|(_, a)| {
                        a.as_ref().is_some_and(|a| {
                            a.lyric_index == index
                                && a.char_index >= offset + start
                                && a.char_index < offset + start + word.chars().count()
                        })
                    })
                    .map(|(c, _)| c.label.as_str())
                    .collect::<Vec<_>>()
                    .join(" ");
                let width = word.chars().count().max(labels.chars().count());
                top.push_str(&labels);
                top.push_str(&" ".repeat(width - labels.chars().count() + 1));
                bottom.push_str(&word);
                bottom.push_str(&" ".repeat(width - word.chars().count() + 1));
            }
            out.push_str(top.trim_end());
            out.push('\n');
            out.push_str(bottom.trim_end());
            out.push_str("\n\n");
            offset += line.chars().count() + 1;
        }
    }
    let instrumental: Vec<_> = chords
        .iter()
        .zip(&anchors)
        .filter(|(c, a)| a.is_none() && c.label != "N")
        .collect();
    if !instrumental.is_empty() {
        out.push_str("[Instrumental / sin letra]\n");
        for (c, _) in instrumental {
            out.push_str(&format!(
                "[{}] {}\n",
                crate::store::timestamp(c.start_ms),
                c.label
            ));
        }
    }
    out
}
