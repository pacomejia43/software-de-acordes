# Siete herramientas locales de práctica

Rodrigo autorizó implementar las siete propuestas: bucle A–B, transposición/cejilla, metrónomo y BPM, mezcla de pistas, revisión de acordes dudosos, marcadores de secciones y PDF/ChordPro. Todo local y con UI sencilla.

La hoja conserva sus frases completas, etiquetas solo al cambiar y seguimiento/diagramas existentes. Un panel «Herramientas» plegado inicialmente contiene pestañas Repetir, Tono, Ritmo, Pistas, Revisar y Secciones. Las exportaciones usan un selector de formato junto al botón existente. Sin nuevas pantallas comerciales ni controles de todas las herramientas visibles simultáneamente.

Los ajustes de práctica pertenecen a cada canción, se guardan explícitamente y no alteran los acordes detectados ni las correcciones. Transposición cambia guía, diagramas y exportaciones musicales, con aviso de que el audio conserva su tono. Cejilla resta sus semitonos a las posiciones mostradas; el sonido representado es transposición + tono original. Editor y JSON conservan el original. PDF y ChordPro incluyen los ajustes guardados.

Bucle válido de al menos 500 ms, límites dentro de la duración y retorno durante reproducción, incluso al llegar al final. Metrónomo sintetizado con Web Audio, alineado al reloj del reproductor y velocidad; permite BPM, pulso manual, primer pulso y compás 2/4, 3/4, 4/4, 5/4 y 6/8. El compás es una elección explícita, no una afirmación de detección automática. La estimación local de BPM debe abstenerse ante silencio o falta de pulso.

El mezclador reproduce voz, bajo, batería y otros de la separación local existente, con volúmenes individuales y reloj común. Preparar pistas es un trabajo local cancelable que no sustituye letra/acordes, ni activa separación global ni red. Si falla la mezcla, se conserva la reproducción original. No cargar canciones completas de una hora multiplicadas por cuatro en memoria.

La revisión lista intervalos ambiguos y acordes automáticos de baja confianza; permite escucharlos en bucle y corregir su etiqueta con la protección de revisión existente. No presenta sugerencias no verificadas como detecciones ciertas. Secciones con título/tiempo editables y navegación directa, persistidas por canción y conservadas al reanalizar.

Compatibilidad: documentos anteriores cargan ajustes por defecto. La configuración de práctica tiene validación independiente y guardarla no incrementa la revisión de letra/acordes, para no sobrescribir una edición abierta. El borrado de canción retira también sus ajustes. Se conserva una sola release por arquitectura y se valida en las dos suites nativas existentes, además de pruebas específicas de las siete herramientas.

## Contratos

`PracticeSettings`: `transpose: i8`, `capo: u8`, `prefer_flats: bool`, `bpm: Option<f64>`, `beats_per_bar: u8`, `beat_unit: u8`, `beat_offset_ms: u64`, `show_grid: bool`, `metronome_enabled: bool`, `loop_start_ms: Option<u64>`, `loop_end_ms: Option<u64>`, `loop_enabled: bool`, `markers: Vec<SongMarker>`. Valores por defecto: 0, 0, false, null, 4, 4, 0, true, false, null, null, false, []. `SongMarker`: `id: String`, `start_ms: u64`, `title: String`.

`SongDocument.practice` se añade con `serde(default)`. `Store::save_practice(id, expected_revision, settings)` conserva revisión/ediciones/análisis y devuelve documento. `Store::save_stem_info(id, expected_revision, metadata)` guarda `analysis.separation` con revisión normal y sin sustituir letra/acordes. `TempoEstimate`: `{bpm: Option<f64>, confidence: f64, beat_offset_ms: u64}`. `StemTrack`: `{name: String, path: String}`; nombre vocals/bass/drums/other, convertido a `src` en el IPC TypeScript.

IPC: `save_practice(id,expectedRevision,settings)`, `estimate_tempo(id)`, `prepare_stems(id)` → Progress, `get_stem_tracks(id)` → StemTrack[]. El servicio reserva el mismo bloqueo de trabajos y admite cancelar mediante `cancel_analysis`.
