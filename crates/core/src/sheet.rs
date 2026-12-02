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

#[derive(Clone, Copy, PartialEq)]
enum RowKind {
    Lyric,
    Section,
    Blank,
}

struct Word {
    text: String,
    start_ms: u64,
    chords: Vec<usize>,
    owner: Option<usize>,
}

struct Row {
    text: String,
    kind: RowKind,
    words: Vec<Word>,
    owner: Option<usize>,
    source_row: usize,
}

fn chord_rows(
    lyrics: &[LyricSegment],
    chords: &[ChordSegment],
    anchors: &[Option<LyricAnchor>],
) -> Vec<Row> {
    let mut phrases = Vec::new();
    for (index, lyric) in lyrics.iter().enumerate() {
        let count = lyric
            .text
            .split('\n')
            .filter(|l| !is_heading(l))
            .map(|l| word_spans(l).len())
            .sum::<usize>()
            .max(1);
        let mut rank = 0;
        let mut offset = 0;
        for line in lyric.text.split('\n') {
            let kind = if line.trim().is_empty() {
                RowKind::Blank
            } else if is_heading(line) {
                RowKind::Section
            } else {
                RowKind::Lyric
            };
            let mut words = Vec::new();
            for (start, text) in word_spans(line) {
                let start_char = offset + start;
                let end_char = start_char + text.chars().count();
                let start_ms = lyric
                    .words
                    .iter()
                    .filter(|w| w.start_char < end_char && w.end_char > start_char)
                    .map(|w| w.start_ms)
                    .min()
                    .unwrap_or(
                        lyric.start_ms
                            + (lyric.end_ms - lyric.start_ms) * rank as u64 / count as u64,
                    );
                if kind == RowKind::Lyric {
                    rank += 1;
                }
                let attached = anchors
                    .iter()
                    .enumerate()
                    .filter(|(_, a)| {
                        a.as_ref().is_some_and(|a| {
                            a.lyric_index == index
                                && a.char_index >= start_char
                                && a.char_index < end_char
                        })
                    })
                    .map(|(i, _)| i)
                    .collect();
                words.push(Word {
                    text,
                    start_ms,
                    chords: attached,
                    owner: None,
                });
            }
            phrases.push(Row {
                text: line.into(),
                kind,
                words,
                owner: None,
                source_row: phrases.len(),
            });
            offset += line.chars().count() + 1;
        }
    }
    let positions: Vec<_> = phrases
        .iter()
        .enumerate()
        .filter(|(_, r)| r.kind == RowKind::Lyric)
        .flat_map(|(r, row)| (0..row.words.len()).map(move |w| (r, w)))
        .collect();
    let starts: Vec<_> = positions
        .iter()
        .enumerate()
        .filter_map(|(index, (r, w))| phrases[*r].words[*w].chords.last().map(|c| (index, *c)))
        .collect();
    for (i, (start, chord)) in starts.iter().enumerate() {
        let next = starts.get(i + 1).map(|s| s.0).unwrap_or(positions.len());
        let mut end = start + 1;
        let adjacent = starts
            .get(i + 1)
            .is_some_and(|s| chords[s.1].start_ms == chords[*chord].end_ms);
        while end < next {
            let (r, w) = positions[end];
            if !adjacent && phrases[r].words[w].start_ms >= chords[*chord].end_ms {
                break;
            }
            end += 1;
        }
        for (r, w) in &positions[*start..end] {
            phrases[*r].words[*w].owner = Some(*chord);
        }
    }
    let mut rows: Vec<Row> = Vec::new();
    for phrase in phrases {
        if phrase.kind != RowKind::Lyric {
            rows.push(phrase);
            continue;
        }
        for word in phrase.words {
            let merge = rows.last().is_some_and(|last| {
                last.kind == RowKind::Lyric
                    && last.owner == word.owner
                    && (word.owner.is_some() || last.source_row == phrase.source_row)
            });
            if merge {
                let last = rows.last_mut().unwrap();
                last.text.push(' ');
                last.text.push_str(&word.text);
                last.words.push(word);
            } else {
                rows.push(Row {
                    text: word.text.clone(),
                    kind: RowKind::Lyric,
                    owner: word.owner,
                    words: vec![word],
                    source_row: phrase.source_row,
                });
            }
        }
    }
    rows
}

pub fn render(song: &SongDocument) -> String {
    let lyrics = song.effective_lyrics();
    let chords = song.effective_chords();
    let anchors: Vec<_> = chords.iter().map(|c| resolve_anchor(c, lyrics)).collect();
    let mut out = String::new();
    for row in chord_rows(lyrics, chords, &anchors) {
        if row.kind == RowKind::Blank {
            out.push('\n');
            continue;
        }
        if row.kind == RowKind::Section && row.words.iter().all(|w| w.chords.is_empty()) {
            out.push_str(&row.text);
            out.push('\n');
            continue;
        }
        let mut top = String::new();
        let mut bottom = String::new();
        for word in row.words {
            let labels = word
                .chords
                .iter()
                .map(|c| chords[*c].label.as_str())
                .collect::<Vec<_>>()
                .join(" ");
            let width = word.text.chars().count().max(labels.chars().count());
            top.push_str(&labels);
            top.push_str(&" ".repeat(width - labels.chars().count() + 1));
            bottom.push_str(&word.text);
            bottom.push_str(&" ".repeat(width - word.text.chars().count() + 1));
        }
        out.push_str(top.trim_end());
        out.push('\n');
        out.push_str(bottom.trim_end());
        out.push_str("\n\n");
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
