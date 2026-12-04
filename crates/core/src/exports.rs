use crate::model::{ChordSegment, SongDocument, SongMarker};
use crate::notation::{chordpro_symbol, display_song};
use crate::sheet::{reading_sheet, ReadingSheet, Row, RowKind};
use crate::store::timestamp;
use anyhow::Result;
use printpdf::{
    lopdf::{content::Operation, Dictionary, Object, StringFormat},
    Color, IndirectFontRef, Mm, PdfDocument, PdfDocumentReference, PdfLayerReference, Rgb,
};
use std::fmt::Write;
use ttf_parser::Face;
use unicode_normalization::UnicodeNormalization;
use unifont_bitmap::Unifont;

enum Event<'a> {
    Marker(&'a SongMarker),
    Instrument(&'a ChordSegment),
    Phrase(&'a Row),
}

fn events<'a>(song: &'a SongDocument, sheet: &'a ReadingSheet) -> Vec<Event<'a>> {
    let mut events = Vec::new();
    for marker in &song.practice.markers {
        events.push((marker.start_ms, 0, Event::Marker(marker)));
    }
    for &i in &sheet.instrumental {
        let chord = &sheet.chords[i];
        events.push((chord.start_ms, 1, Event::Instrument(chord)));
    }
    // Empty lines and explicit headings can share their segment's start time.
    // Keep source order if an untimed row follows a timed phrase in that segment.
    let mut time = 0;
    for row in &sheet.rows {
        time = time.max(row.start_ms);
        events.push((time, 2, Event::Phrase(row)));
    }
    events.sort_by_key(|e| (e.0, e.1));
    events.into_iter().map(|(_, _, event)| event).collect()
}

fn plain_heading(row: &Row) -> bool {
    row.kind == RowKind::Section && row.words.iter().all(|w| w.chords.is_empty())
}

// The reference ChordPro parser handles literal square brackets through its
// altbrackets setting, after parsing chord cues. Backslashes do not quote them.
fn literal_brackets(song: &SongDocument, sheet: &ReadingSheet) -> Option<(char, char)> {
    let mut used = std::collections::HashSet::new();
    for text in sheet
        .rows
        .iter()
        .map(|r| r.text.as_str())
        .chain(sheet.chords.iter().map(|c| c.label.as_str()))
        .chain(song.practice.markers.iter().map(|m| m.title.as_str()))
    {
        used.extend(text.chars());
    }
    if !used.contains(&'[') && !used.contains(&']') {
        return None;
    }
    let mut available = ['［', '］', '⟦', '⟧']
        .into_iter()
        .chain(('\u{e000}'..='\u{f8ff}').chain('\u{f0000}'..='\u{ffffd}'))
        .filter(|c| !used.contains(c));
    Some((available.next()?, available.next()?))
}

fn literal(text: &str, brackets: Option<(char, char)>) -> String {
    let mut out = String::new();
    let mut input = text.chars().peekable();
    while let Some(c) = input.next() {
        match c {
            '\\' => out.push_str(r"\u{5c}"),
            '[' | ']' if brackets.is_some() => {
                let (open, close) = brackets.unwrap();
                out.push(if c == '[' { open } else { close });
            }
            // A word joiner preserves the printed character while preventing
            // a lyric from becoming layout markup or a metadata substitution.
            '<' => out.push_str("<\u{2060}"),
            '%' if input.peek() == Some(&'{') => out.push_str("%\u{2060}"),
            c if c.is_control() => out.push(' '),
            c => out.push(c),
        }
    }
    out
}

pub fn chordpro(raw: &SongDocument) -> String {
    let song = display_song(raw);
    let sheet = reading_sheet(&song);
    let brackets = literal_brackets(&song, &sheet);
    let mut out = String::new();
    if let Some((open, close)) = brackets {
        writeln!(
            out,
            "##config: json\n# {{\"parser\":{{\"altbrackets\":\"{open}{close}\"}}}}"
        )
        .unwrap();
    }
    let settings = &song.practice;
    writeln!(out, "{{title: {}}}", literal(&song.title, None)).unwrap();
    writeln!(out, "{{capo: {}}}", settings.capo).unwrap();
    writeln!(
        out,
        "{{time: {}/{}}}",
        settings.beats_per_bar, settings.beat_unit
    )
    .unwrap();
    if let Some(bpm) = settings.bpm {
        writeln!(out, "{{tempo: {bpm}}}").unwrap();
    }
    if settings.transpose != 0 {
        writeln!(
            out,
            "{{comment: Transposición {:+} semitonos}}",
            settings.transpose
        )
        .unwrap();
    }
    out.push('\n');
    for event in events(&song, &sheet) {
        match event {
            Event::Marker(m) => writeln!(
                out,
                "{{comment: {}{} · {}}}",
                // With no cue the reference parser skips literal-bracket
                // decoding in comments. An empty cue prints no chord.
                if m.title.contains(['[', ']']) {
                    "[]"
                } else {
                    ""
                },
                timestamp(m.start_ms),
                literal(&m.title, brackets)
            )
            .unwrap(),
            Event::Instrument(c) => writeln!(
                out,
                "[{}] {}",
                literal(&chordpro_symbol(&c.label), brackets),
                timestamp(c.start_ms)
            )
            .unwrap(),
            Event::Phrase(r) if plain_heading(r) => {
                writeln!(out, "{{comment: {}}}", literal(&r.text, brackets)).unwrap()
            }
            Event::Phrase(r) => {
                let mut line = String::new();
                let mut words = r.words.iter();
                for token in r.text.split_inclusive(char::is_whitespace) {
                    if token.starts_with(|c: char| !c.is_whitespace()) {
                        if let Some(word) = words.next() {
                            // Cada acorde se escribe justo antes de su sílaba.
                            let chars: Vec<char> = token.chars().collect();
                            let mut from = 0;
                            for (&i, &offset) in word.chords.iter().zip(&word.offsets) {
                                let at = offset.min(chars.len());
                                if at > from {
                                    let part: String = chars[from..at].iter().collect();
                                    line.push_str(&literal(&part, brackets));
                                    from = at;
                                }
                                write!(
                                    line,
                                    "[{}]",
                                    literal(&chordpro_symbol(&sheet.chords[i].label), brackets)
                                )
                                .unwrap();
                            }
                            let rest: String = chars[from..].iter().collect();
                            line.push_str(&literal(&rest, brackets));
                            continue;
                        }
                    }
                    line.push_str(&literal(token, brackets));
                }
                if line.trim_start().starts_with(['{', '#']) {
                    out.push_str("[]");
                }
                out.push_str(&line);
                out.push('\n');
            }
        }
    }
    out
}

const FONT: &[u8] = include_bytes!("../assets/fonts/DejaVuSansMono.ttf");
const MM_PER_PT: f32 = 25.4 / 72.;
const LEFT: f32 = 18.;
const RIGHT: f32 = 192.;
const TOP: f32 = 274.;
const BOTTOM: f32 = 22.;
const BODY_SIZE: f32 = 11.;

struct Paper {
    doc: PdfDocumentReference,
    layer: PdfLayerReference,
    font: IndirectFontRef,
    face: Face<'static>,
    fallback: Unifont,
    y: f32,
    page: usize,
}

impl Paper {
    fn new(title: &str) -> Result<Self> {
        let (doc, page, layer) = PdfDocument::new(title, Mm(210.), Mm(297.), "Guía");
        let layer = doc.get_page(page).get_layer(layer);
        let font = doc.add_external_font(FONT)?;
        let face =
            Face::parse(FONT, 0).map_err(|_| anyhow::anyhow!("Fuente de la guía inválida."))?;
        Ok(Self {
            doc,
            layer,
            font,
            face,
            fallback: Unifont::open(),
            y: TOP,
            page: 1,
        })
    }

    fn reserve(&mut self, height: f32) {
        if self.y - height < BOTTOM {
            self.footer();
            let (page, layer) = self.doc.add_page(Mm(210.), Mm(297.), "Guía");
            self.layer = self.doc.get_page(page).get_layer(layer);
            self.page += 1;
            self.y = TOP;
        }
    }

    fn footer(&mut self) {
        self.ink(0.38, 0.40, 0.42);
        self.layer.use_text(
            format!("Mis Acordes  ·  {}", self.page),
            8.,
            Mm(LEFT),
            Mm(12.),
            &self.font,
        );
    }

    fn ink(&self, r: f32, g: f32, b: f32) {
        self.layer
            .set_fill_color(Color::Rgb(Rgb::new(r, g, b, None)));
    }

    fn columns(&self, c: char) -> usize {
        if self.face.glyph_index(c).is_some() && c.len_utf16() == 1 {
            1
        } else {
            2
        }
    }

    fn width(&self, text: &str) -> usize {
        text.chars().map(|c| self.columns(c)).sum()
    }

    fn cell_mm(&self, size: f32) -> f32 {
        let glyph = self.face.glyph_index(' ').unwrap();
        f32::from(self.face.glyph_hor_advance(glyph).unwrap()) / f32::from(self.face.units_per_em())
            * size
            * MM_PER_PT
    }

    fn capacity(&self, size: f32) -> usize {
        ((RIGHT - LEFT) / self.cell_mm(size)) as usize
    }

    // Characters outside DejaVu Sans Mono use an offline GNU Unifont bitmap.
    // ActualText preserves their original codepoints for selection and copying.
    fn text(&mut self, text: &str, size: f32) {
        let mut x = LEFT;
        let advance = self.cell_mm(size);
        let mut start = 0;
        for (i, c) in text.char_indices() {
            if self.columns(c) == 1 {
                continue;
            }
            let run = &text[start..i];
            self.layer
                .use_text(run, size, Mm(x), Mm(self.y), &self.font);
            x += run.chars().count() as f32 * advance;
            self.bitmap(c, x, size);
            x += 2. * advance;
            start = i + c.len_utf8();
        }
        if start < text.len() {
            self.layer
                .use_text(&text[start..], size, Mm(x), Mm(self.y), &self.font);
        }
    }

    fn bitmap(&mut self, c: char, x: f32, size: f32) {
        let bitmap = self.fallback.load_bitmap(c as u32);
        let bytes = bitmap.get_bytes();
        let stride = bytes.len() / 16;
        let mut actual = vec![0xfe, 0xff];
        for unit in c.encode_utf16(&mut [0; 2]) {
            actual.extend(unit.to_be_bytes());
        }
        let mut props = Dictionary::new();
        props.set(
            "ActualText",
            Object::String(actual, StringFormat::Hexadecimal),
        );
        self.layer.add_operation(Operation::new(
            "BDC",
            vec!["Span".into(), Object::Dictionary(props)],
        ));
        self.layer
            .use_text(" ", size, Mm(x), Mm(self.y), &self.font);
        // One 1-bit inline image per missing glyph keeps a long non-Latin
        // lyric compact. Only the trusted 16/32-byte font bitmap enters ID.
        let width = stride * 8;
        let mut image = format!("BI /W {width} /H 16 /IM true /BPC 1 /D [1 0] /F /AHx ID\n");
        for &byte in bytes {
            write!(image, "{byte:02X}").unwrap();
        }
        image.push_str(">\nEI");
        self.layer.save_graphics_state();
        self.layer.set_ctm(printpdf::CurTransMat::Raw([
            width as f32 * size / 16.,
            0.,
            0.,
            size,
            x / MM_PER_PT,
            self.y / MM_PER_PT - size * 0.17,
        ]));
        self.layer.add_operation(Operation::new(&image, Vec::new()));
        self.layer.restore_graphics_state();
        self.layer.add_operation(Operation::new("EMC", vec![]));
    }

    fn chunks<'a>(&self, text: &'a str, max: usize) -> Vec<&'a str> {
        let mut chunks = Vec::new();
        let (mut start, mut width) = (0, 0);
        for (i, c) in text.char_indices() {
            let next = self.columns(c);
            if width + next > max {
                chunks.push(&text[start..i]);
                start = i;
                width = 0;
            }
            width += next;
        }
        chunks.push(&text[start..]);
        chunks
    }

    fn paragraph(&mut self, text: &str, size: f32, height: f32) {
        let normalized: String = text.nfc().collect();
        for line in normalized.lines() {
            for part in self.chunks(line, self.capacity(size)) {
                self.reserve(height);
                self.text(part, size);
                self.y -= height;
            }
        }
    }

    fn pair(&mut self, top: &str, bottom: &str) {
        let has_chords = !top.trim().is_empty();
        self.reserve(if has_chords { 13. } else { 7. });
        if has_chords {
            self.ink(0.08, 0.32, 0.34);
            self.text(top.trim_end(), BODY_SIZE);
            self.y -= 5.;
        }
        self.ink(0.10, 0.12, 0.14);
        self.text(bottom.trim_end(), BODY_SIZE);
        self.y -= 7.;
    }

    fn phrase(&mut self, row: &Row, chords: &[ChordSegment]) {
        let limit = self.capacity(BODY_SIZE);
        let (mut top, mut bottom) = (String::new(), String::new());
        let mut occupied = 0;
        for word in &row.words {
            // Apply NFC after resolving anchors against the original character
            // offsets. A decomposed accent otherwise takes its own mono cell.
            let lyric: String = word.text.nfc().collect();
            let labels: String = word.chord_line(chords).nfc().collect();
            let max = self.width(&lyric).max(self.width(&labels));
            if occupied > 0 && occupied + 1 + max > limit {
                self.pair(&top, &bottom);
                top.clear();
                bottom.clear();
                occupied = 0;
            }
            let upper = self.chunks(&labels, limit);
            let lower = self.chunks(&lyric, limit);
            for i in 0..upper.len().max(lower.len()) {
                if i > 0 {
                    self.pair(&top, &bottom);
                    top.clear();
                    bottom.clear();
                    occupied = 0;
                }
                let chord = upper.get(i).copied().unwrap_or_default();
                let lyric = lower.get(i).copied().unwrap_or_default();
                let chord_width = self.width(chord);
                let lyric_width = self.width(lyric);
                let width = chord_width.max(lyric_width);
                if occupied > 0 {
                    top.push(' ');
                    bottom.push(' ');
                    occupied += 1;
                }
                top.push_str(chord);
                top.push_str(&" ".repeat(width - chord_width));
                bottom.push_str(lyric);
                bottom.push_str(&" ".repeat(width - lyric_width));
                occupied += width;
            }
        }
        if occupied > 0 {
            self.pair(&top, &bottom);
        }
    }
}

pub fn pdf(raw: &SongDocument) -> Result<Vec<u8>> {
    let song = display_song(raw);
    let sheet = reading_sheet(&song);
    let mut paper = Paper::new(&song.title)?;
    paper.ink(0.08, 0.12, 0.14);
    paper.paragraph(&song.title, 19., 10.);
    let p = &song.practice;
    let mut details = format!(
        "Cejilla {}  ·  Transposición {:+}  ·  Compás {}/{}",
        p.capo, p.transpose, p.beats_per_bar, p.beat_unit
    );
    if let Some(bpm) = p.bpm {
        write!(details, "  ·  {bpm} BPM").unwrap();
    }
    paper.ink(0.30, 0.35, 0.36);
    paper.paragraph(&details, 9., 7.);
    paper.y -= 4.;
    for event in events(&song, &sheet) {
        match event {
            Event::Marker(m) => {
                paper.reserve(21.);
                paper.ink(0.08, 0.32, 0.34);
                paper.paragraph(
                    &format!("{}  ·  {}", timestamp(m.start_ms), m.title),
                    10.,
                    7.,
                );
            }
            Event::Instrument(c) => {
                paper.ink(0.08, 0.32, 0.34);
                paper.paragraph(
                    &format!("{}  {}", timestamp(c.start_ms), c.label),
                    BODY_SIZE,
                    7.,
                );
            }
            Event::Phrase(r) if r.kind == RowKind::Blank => paper.y -= 4.,
            Event::Phrase(r) if plain_heading(r) => {
                paper.reserve(21.);
                paper.ink(0.08, 0.32, 0.34);
                paper.paragraph(&r.text, 12., 8.);
            }
            Event::Phrase(r) => paper.phrase(r, &sheet.chords),
        }
    }
    paper.footer();
    Ok(paper.doc.save_to_bytes()?)
}
