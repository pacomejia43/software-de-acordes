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
        "SOLO",
        "CORTE",
        "CORTES",
        "RIFF",
        "INTERLUDIO",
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
pub(crate) enum RowKind {
    Lyric,
    Section,
    Blank,
}

pub(crate) struct Word {
    pub text: String,
    start_ms: u64,
    end_ms: u64,
    pub chords: Vec<usize>,
    /// Caracteres desde el inicio de la palabra hasta la sílaba de cada acorde.
    pub offsets: Vec<usize>,
}

impl Word {
    /// Acordes escritos sobre su sílaba (fuente monoespaciada), sin espacio final.
    pub(crate) fn chord_line(&self, chords: &[ChordSegment]) -> String {
        let mut line = String::new();
        let mut col = 0usize;
        for (&index, &offset) in self.chords.iter().zip(&self.offsets) {
            let gap = offset.saturating_sub(col);
            let label = &chords[index].label;
            line.push_str(&" ".repeat(gap));
            line.push_str(label);
            line.push(' ');
            col += gap + label.chars().count() + 1;
        }
        line.trim_end().to_string()
    }
}

pub(crate) struct Row {
    pub text: String,
    pub kind: RowKind,
    pub words: Vec<Word>,
    pub start_ms: u64,
    end_ms: u64,
}

fn ends_phrase(text: &str) -> bool {
    text.trim()
        .trim_end_matches(['"', '\'', '»', '”', ')'])
        .ends_with(['.', '!', '?', '…'])
}

fn chord_rows(lyrics: &[LyricSegment], anchors: &[Option<LyricAnchor>]) -> Vec<Row> {
    let mut phrases: Vec<Row> = Vec::new();
    let mut last_was_fragment = false;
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
        for (part_index, line) in lyric.text.split('\n').enumerate() {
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
                let end_ms = lyric
                    .words
                    .iter()
                    .filter(|w| w.start_char < end_char && w.end_char > start_char)
                    .map(|w| w.end_ms)
                    .max()
                    .unwrap_or(
                        lyric.start_ms
                            + (lyric.end_ms - lyric.start_ms) * (rank + 1) as u64 / count as u64,
                    );
                if kind == RowKind::Lyric {
                    rank += 1;
                }
                let mut attached: Vec<(usize, usize)> = anchors
                    .iter()
                    .enumerate()
                    .filter_map(|(i, a)| {
                        a.as_ref()
                            .filter(|a| {
                                a.lyric_index == index
                                    && a.char_index >= start_char
                                    && a.char_index < end_char
                            })
                            .map(|a| (a.char_index - start_char, i))
                    })
                    .collect();
                attached.sort();
                let (offsets, attached): (Vec<usize>, Vec<usize>) = attached.into_iter().unzip();
                words.push(Word {
                    text,
                    start_ms,
                    end_ms,
                    chords: attached,
                    offsets,
                });
            }
            let phrase = Row {
                text: line.into(),
                kind,
                start_ms: words.first().map_or(lyric.start_ms, |w| w.start_ms),
                end_ms: words.last().map_or(lyric.end_ms, |w| w.end_ms),
                words,
            };
            let fragment = kind == RowKind::Lyric && phrase.words.len() <= 2;
            let merge = fragment
                && last_was_fragment
                && part_index == 0
                && phrases.last().is_some_and(|previous| {
                    previous.kind == RowKind::Lyric
                        && phrase.start_ms >= previous.end_ms
                        && phrase.start_ms - previous.end_ms <= 500
                        && phrase.end_ms - previous.start_ms <= 12000
                        && previous.text.chars().count() + 1 + line.chars().count() <= 80
                });
            if merge {
                let previous = phrases.last_mut().unwrap();
                previous.text.push(' ');
                previous.text.push_str(line);
                previous.end_ms = phrase.end_ms;
                previous.words.extend(phrase.words);
            } else {
                phrases.push(phrase);
            }
            last_was_fragment = fragment && !ends_phrase(line);
            offset += line.chars().count() + 1;
        }
    }
    phrases
}

pub(crate) struct ReadingSheet {
    pub rows: Vec<Row>,
    pub chords: Vec<ChordSegment>,
    pub instrumental: Vec<usize>,
}

pub(crate) fn reading_sheet(song: &SongDocument) -> ReadingSheet {
    let lyrics = song.effective_lyrics();
    let chords = crate::chord_display::readable_chords(song.effective_chords());
    let representatives = crate::chord_display::chord_representatives(&chords);
    let anchors: Vec<_> = chords
        .iter()
        .enumerate()
        .map(|(i, c)| {
            if representatives[i] == i {
                resolve_anchor(c, lyrics)
            } else {
                None
            }
        })
        .collect();
    let instrumental = chords
        .iter()
        .enumerate()
        .filter(|(i, c)| representatives[*i] == *i && anchors[*i].is_none() && c.label != "N")
        .map(|(i, _)| i)
        .collect();
    ReadingSheet {
        rows: chord_rows(lyrics, &anchors),
        chords,
        instrumental,
    }
}

pub fn render(song: &SongDocument) -> String {
    let ReadingSheet {
        rows,
        chords,
        instrumental,
    } = reading_sheet(song);
    let mut out = String::new();
    for row in rows {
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
            let labels = word.chord_line(&chords);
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
    if !instrumental.is_empty() {
        out.push_str("[Instrumental / sin letra]\n");
        for index in instrumental {
            let c = &chords[index];
            out.push_str(&format!(
                "[{}] {}\n",
                crate::store::timestamp(c.start_ms),
                c.label
            ));
        }
    }
    out
}
