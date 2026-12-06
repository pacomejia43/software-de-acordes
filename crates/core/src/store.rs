use crate::model::*;

const LOCKED: &str = "La pista está bloqueada. Quita el candado para hacer cambios.";
use anyhow::{Context, Result};
use rusqlite::{params, Connection, OptionalExtension};
use std::{
    io::Write,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
    time::{SystemTime, UNIX_EPOCH},
};

pub struct Store {
    pub root: PathBuf,
    connection: Mutex<Connection>,
}

impl Store {
    pub fn open(root: &Path) -> Result<Self> {
        std::fs::create_dir_all(root.join("songs"))?;
        std::fs::create_dir_all(root.join("models"))?;
        let conn = Connection::open(root.join("library.sqlite3"))?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
            CREATE TABLE IF NOT EXISTS songs(id TEXT PRIMARY KEY, document TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS revisions(song_id TEXT NOT NULL, revision INTEGER NOT NULL, document TEXT NOT NULL, PRIMARY KEY(song_id,revision));
            CREATE TABLE IF NOT EXISTS preferences(key TEXT PRIMARY KEY, value TEXT NOT NULL);
            UPDATE preferences SET value='false' WHERE key='job_active';")?;
        Ok(Self {
            root: root.to_owned(),
            connection: Mutex::new(conn),
        })
    }

    fn connection(&self) -> Result<MutexGuard<'_, Connection>> {
        self.connection
            .lock()
            .map_err(|_| anyhow::anyhow!("El catálogo está ocupado por un error interno."))
    }

    pub fn song_dir(&self, id: &str) -> Result<PathBuf> {
        uuid::Uuid::parse_str(id).context("El identificador de canción no es válido.")?;
        Ok(self.root.join("songs").join(id))
    }

    pub fn create_song(&self, title: &str, source: &str) -> Result<SongDocument> {
        self.register_song(title, source, None)
    }

    pub fn create_prepared_song(
        &self,
        title: &str,
        source: &str,
        prepared: &Path,
    ) -> Result<SongDocument> {
        anyhow::ensure!(
            prepared.canonicalize()?.parent() == Some(self.root.canonicalize()?.as_path()),
            "La importación temporal está fuera de la biblioteca."
        );
        self.register_song(title, source, Some(prepared))
    }

    fn register_song(
        &self,
        title: &str,
        source: &str,
        prepared: Option<&Path>,
    ) -> Result<SongDocument> {
        anyhow::ensure!(
            !title.trim().is_empty() && title.len() <= 1024,
            "El título no es válido."
        );
        let song = SongDocument {
            schema_version: 1,
            id: uuid::Uuid::new_v4().to_string(),
            title: title.into(),
            source: source.into(),
            created_at: SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs(),
            revision: 0,
            duration_ms: 0,
            status: "imported".into(),
            audio_path: None,
            lyrics: vec![],
            chords: vec![],
            edits: Edits::default(),
            warnings: vec![],
            analysis: serde_json::json!({}),
            practice: PracticeSettings::default(),
            practice_revision: 0,
            key_shift: 0,
            locked: false,
            color: None,
            tint: None,
        };
        if let Some(prepared) = prepared {
            std::fs::rename(prepared, self.song_dir(&song.id)?)?;
        } else {
            std::fs::create_dir_all(self.song_dir(&song.id)?)?;
        }
        self.connection()?.execute(
            "INSERT INTO songs(id,document) VALUES(?1,?2)",
            params![song.id, serde_json::to_string(&song)?],
        )?;
        Ok(song)
    }

    pub fn load_song(&self, id: &str) -> Result<SongDocument> {
        self.song_dir(id)?;
        let json: String = self
            .connection()?
            .query_row("SELECT document FROM songs WHERE id=?1", [id], |r| r.get(0))
            .context("La canción no existe en la biblioteca.")?;
        Ok(serde_json::from_str(&json)?)
    }

    pub fn list_songs(&self) -> Result<Vec<SongDocument>> {
        let conn = self.connection()?;
        let mut stmt = conn.prepare("SELECT document FROM songs ORDER BY rowid DESC")?;
        let documents = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        documents
            .into_iter()
            .map(|j| Ok(serde_json::from_str(&j)?))
            .collect()
    }

    pub fn delete_song(&self, id: &str, expected_revision: u64) -> Result<Option<String>> {
        self.song_dir(id)?;
        let mut conn = self.connection()?;
        let tx = conn.transaction()?;
        let document: String = tx
            .query_row("SELECT document FROM songs WHERE id=?1", [id], |r| r.get(0))
            .context("La canción ya no existe en la biblioteca.")?;
        let song: SongDocument = serde_json::from_str(&document)?;
        anyhow::ensure!(
            song.revision == expected_revision,
            "La canción cambió. Vuelve a abrirla antes de eliminarla."
        );
        anyhow::ensure!(
            !song.locked,
            "La pista está bloqueada. Quita el candado para hacer cambios."
        );

        // Resolve both sides before moving or recursively deleting a directory.
        // UUID validation alone does not protect against a linked songs folder.
        let root = self.root.canonicalize()?;
        let songs = root.join("songs");
        anyhow::ensure!(
            songs.canonicalize()? == songs,
            "La carpeta de canciones está enlazada fuera de la biblioteca."
        );
        let target = songs.join(id);
        let staged = root.join(format!(".deleted-{}", uuid::Uuid::new_v4()));
        let moved = match std::fs::symlink_metadata(&target) {
            Ok(meta) => {
                anyhow::ensure!(
                    meta.is_dir()
                        && !meta.file_type().is_symlink()
                        && target.canonicalize()? == target,
                    "La carpeta de esta canción no es una carpeta local de la biblioteca."
                );
                anyhow::ensure!(
                    staged.parent() == Some(root.as_path()) && !staged.exists(),
                    "El destino de eliminación no es válido."
                );
                std::fs::rename(&target, &staged).context("No se pudieron retirar los archivos de la canción. Cierra otros programas que los estén usando.")?;
                true
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => false,
            Err(e) => return Err(e.into()),
        };
        let deleted = (|| -> Result<()> {
            tx.execute("DELETE FROM revisions WHERE song_id=?1", [id])?;
            tx.execute("DELETE FROM songs WHERE id=?1", [id])?;
            tx.commit()?;
            Ok(())
        })();
        if let Err(error) = deleted {
            if moved {
                std::fs::rename(&staged, &target).context("Falló la eliminación del catálogo y no se pudieron devolver los archivos apartados.")?;
            }
            return Err(error);
        }
        if moved {
            let cleanup = (|| -> std::io::Result<()> {
                if staged.canonicalize()? != staged {
                    return Err(std::io::Error::new(
                        std::io::ErrorKind::PermissionDenied,
                        "La carpeta apartada cambió de ubicación.",
                    ));
                }
                std::fs::remove_dir_all(&staged)
            })();
            if let Err(error) = cleanup {
                return Ok(Some(format!("La canción se eliminó de la biblioteca, pero no se pudieron borrar todos sus archivos. Carpeta pendiente: {}. {error}", staged.display())));
            }
        }
        Ok(None)
    }

    fn update(
        &self,
        id: &str,
        expected_revision: Option<u64>,
        f: impl FnOnce(&mut SongDocument) -> Result<()>,
    ) -> Result<SongDocument> {
        self.song_dir(id)?;
        let mut conn = self.connection()?;
        let tx = conn.transaction()?;
        let old: String =
            tx.query_row("SELECT document FROM songs WHERE id=?1", [id], |r| r.get(0))?;
        let mut song: SongDocument = serde_json::from_str(&old)?;
        anyhow::ensure!(
            expected_revision.is_none_or(|r| r == song.revision),
            "La canción cambió. Vuelve a abrirla antes de guardar."
        );
        f(&mut song)?;
        tx.execute(
            "INSERT OR IGNORE INTO revisions(song_id,revision,document) VALUES(?1,?2,?3)",
            params![id, song.revision, old],
        )?;
        song.revision += 1;
        tx.execute(
            "UPDATE songs SET document=?1 WHERE id=?2",
            params![serde_json::to_string(&song)?, id],
        )?;
        tx.commit()?;
        Ok(song)
    }

    /// Guarda las correcciones. La letra escrita por el usuario sustituye a la de
    /// la app: ya no se conserva ninguna copia automática, ni en el documento
    /// vigente ni en el historial, y un nuevo análisis no la reemplaza.
    pub fn save_edits(&self, id: &str, revision: u64, mut edits: Edits) -> Result<SongDocument> {
        let saved = self.update(id, Some(revision), |song| {
            anyhow::ensure!(
                !song.locked,
                "La pista está bloqueada. Quita el candado para hacer cambios."
            );
            if edits.lyrics.is_none() && song.edits.lyrics.is_some() {
                edits.lyrics = song.edits.lyrics.clone();
            }
            validate_segments(
                song.duration_ms,
                edits.lyrics.as_deref().unwrap_or(&song.lyrics),
                edits.chords.as_deref().unwrap_or(&song.chords),
            )?;
            if let Some(lyrics) = &edits.lyrics {
                song.lyrics = lyrics.clone();
            }
            song.edits = edits;
            Ok(())
        })?;
        if let Some(lyrics) = &saved.edits.lyrics {
            self.replace_revision_lyrics(id, lyrics)?;
        }
        Ok(saved)
    }

    fn replace_revision_lyrics(&self, id: &str, lyrics: &[LyricSegment]) -> Result<()> {
        let mut conn = self.connection()?;
        let tx = conn.transaction()?;
        let rows = {
            let mut stmt =
                tx.prepare("SELECT revision, document FROM revisions WHERE song_id=?1")?;
            let rows = stmt
                .query_map([id], |r| Ok((r.get::<_, u64>(0)?, r.get::<_, String>(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            rows
        };
        for (revision, document) in rows {
            let mut old: SongDocument = serde_json::from_str(&document)?;
            if old.lyrics == lyrics && old.edits.lyrics.as_deref() == Some(lyrics) {
                continue;
            }
            old.lyrics = lyrics.to_vec();
            if old.edits.lyrics.is_some() {
                old.edits.lyrics = Some(lyrics.to_vec());
            }
            tx.execute(
                "UPDATE revisions SET document=?1 WHERE song_id=?2 AND revision=?3",
                params![serde_json::to_string(&old)?, id, revision],
            )?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Cambios de metadatos (título, color, candado): no crean revisión.
    fn update_meta(
        &self,
        id: &str,
        f: impl FnOnce(&mut SongDocument) -> Result<()>,
    ) -> Result<SongDocument> {
        self.song_dir(id)?;
        let mut conn = self.connection()?;
        let tx = conn.transaction()?;
        let json: String =
            tx.query_row("SELECT document FROM songs WHERE id=?1", [id], |r| r.get(0))?;
        let mut song: SongDocument = serde_json::from_str(&json)?;
        f(&mut song)?;
        tx.execute(
            "UPDATE songs SET document=?1 WHERE id=?2",
            params![serde_json::to_string(&song)?, id],
        )?;
        tx.commit()?;
        Ok(song)
    }

    pub fn rename_song(&self, id: &str, title: &str) -> Result<SongDocument> {
        let title = title.trim().to_string();
        anyhow::ensure!(
            !title.is_empty() && title.chars().count() <= 200,
            "El título debe tener entre 1 y 200 caracteres."
        );
        self.update_meta(id, |song| {
            anyhow::ensure!(!song.locked, LOCKED);
            song.title = title;
            Ok(())
        })
    }

    pub fn set_song_color(&self, id: &str, color: Option<String>) -> Result<SongDocument> {
        let color = color.map(|c| c.trim().to_ascii_lowercase());
        anyhow::ensure!(
            color.as_deref().is_none_or(|c| {
                c.len() == 7
                    && c.starts_with('#')
                    && c[1..].chars().all(|d| d.is_ascii_hexdigit())
            }),
            "El color no es válido."
        );
        self.update_meta(id, |song| {
            anyhow::ensure!(!song.locked, LOCKED);
            song.color = None;
            song.tint = color;
            Ok(())
        })
    }

    pub fn set_song_lock(&self, id: &str, locked: bool) -> Result<SongDocument> {
        self.update_meta(id, |song| {
            song.locked = locked;
            Ok(())
        })
    }

    /// Fija el tono actual como tono original: transpone los acordes guardados y
    /// recuerda los semitonos para el audio. La transposición vuelve a «Original».
    pub fn rebase_key(&self, id: &str, expected_revision: u64) -> Result<SongDocument> {
        self.update(id, Some(expected_revision), |song| {
            anyhow::ensure!(!song.locked, LOCKED);
            let shift = i32::from(song.practice.transpose);
            anyhow::ensure!(shift != 0, "No hay un cambio de tono que fijar.");
            let key = song.key_shift + shift;
            anyhow::ensure!(
                (-12..=12).contains(&key),
                "El tono queda fuera del rango de ±12 semitonos."
            );
            let flats = song.practice.prefer_flats;
            for chord in song
                .chords
                .iter_mut()
                .chain(song.edits.chords.iter_mut().flatten())
            {
                chord.label = crate::notation::transpose_label(&chord.label, shift, flats);
                if let Some(root) = chord.root {
                    chord.root = Some((i32::from(root) + shift).rem_euclid(12) as u8);
                }
            }
            song.key_shift = key;
            song.practice.transpose = 0;
            song.practice_revision += 1;
            Ok(())
        })
    }

    pub fn save_practice(
        &self,
        id: &str,
        expected_revision: u64,
        settings: PracticeSettings,
    ) -> Result<SongDocument> {
        self.song_dir(id)?;
        let mut conn = self.connection()?;
        let tx = conn.transaction()?;
        let json: String =
            tx.query_row("SELECT document FROM songs WHERE id=?1", [id], |r| r.get(0))?;
        let mut song: SongDocument = serde_json::from_str(&json)?;
        anyhow::ensure!(
            song.revision == expected_revision,
            "La canción cambió. Vuelve a abrirla antes de guardar la práctica."
        );
        crate::practice::validate(&settings, song.duration_ms)?;
        anyhow::ensure!(
            !song.locked
                || (settings.transpose == song.practice.transpose
                    && settings.capo == song.practice.capo
                    && settings.prefer_flats == song.practice.prefer_flats
                    && settings.notes == song.practice.notes),
            "La pista está bloqueada. Quita el candado para hacer cambios."
        );
        song.practice = settings;
        song.practice_revision = song
            .practice_revision
            .checked_add(1)
            .context("Hay demasiadas revisiones de práctica.")?;
        tx.execute(
            "UPDATE songs SET document=?1 WHERE id=?2",
            params![serde_json::to_string(&song)?, id],
        )?;
        tx.commit()?;
        Ok(song)
    }

    pub fn save_stem_info(
        &self,
        id: &str,
        expected_revision: u64,
        metadata: serde_json::Value,
    ) -> Result<SongDocument> {
        self.update(id, Some(expected_revision), |song| {
            anyhow::ensure!(
                metadata.is_object(),
                "Los metadatos de pistas no son válidos."
            );
            if !song.analysis["separation"].is_object() {
                song.analysis["separation"] = serde_json::json!({});
            }
            song.analysis["separation"]["practice"] = metadata;
            Ok(())
        })
    }

    pub fn save_analysis(&self, id: &str, result: AnalysisResult) -> Result<SongDocument> {
        validate_segments(result.duration_ms, &result.lyrics, &result.chords)?;
        self.update(id, None, |song| {
            anyhow::ensure!(!song.locked, "La pista está bloqueada. Quita el candado para hacer cambios.");
            if let Some(video) = result.analysis.get("youtube")
                .and_then(|value| crate::media::youtube_metadata(value, &song.source).ok()) {
                if song.title == format!("YouTube · {}", video.id) {
                    song.title = video.title;
                }
            }
            if song.duration_ms != 0 && song.duration_ms != result.duration_ms {
                crate::practice::fit_duration(&mut song.practice,result.duration_ms);
                song.edits = Edits::default();
                song.warnings = vec!["La duración cambió; las correcciones anteriores se conservan en el historial de revisiones.".into()];
            } else { song.warnings.clear(); }
            let keep_user_lyrics = song.duration_ms == result.duration_ms && song.edits.lyrics.is_some();
            if keep_user_lyrics {
                song.warnings.push("Se conservó tu letra; el análisis nuevo no la reemplaza.".into());
            } else if song.duration_ms==result.duration_ms && song.lyrics!=result.lyrics && song.edits.chords.as_ref().is_some_and(|c|c.iter().any(|c|c.lyric_anchor.is_some())) {
                song.edits.lyrics=Some(song.lyrics.clone());
                song.warnings.push("Se conservó la letra anterior para respetar las posiciones manuales de los acordes.".into());
            }
            song.duration_ms = result.duration_ms;
            if !keep_user_lyrics { song.lyrics = result.lyrics; }
            song.chords = result.chords;
            song.warnings.extend(result.warnings);
            song.analysis = result.analysis;
            song.audio_path = Some("playback.wav".into());
            song.status = if song.warnings.is_empty() { "ready" } else { "ready_with_warnings" }.into();
            Ok(())
        })
    }

    pub fn revisions(&self, id: &str) -> Result<Vec<u64>> {
        self.song_dir(id)?;
        let conn = self.connection()?;
        let mut stmt =
            conn.prepare("SELECT revision FROM revisions WHERE song_id=?1 ORDER BY revision DESC")?;
        let rows = stmt
            .query_map([id], |r| r.get(0))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn load_revision(&self, id: &str, revision: u64) -> Result<SongDocument> {
        self.song_dir(id)?;
        let text: String = self.connection()?.query_row(
            "SELECT document FROM revisions WHERE song_id=?1 AND revision=?2",
            params![id, revision],
            |r| r.get(0),
        )?;
        Ok(serde_json::from_str(&text)?)
    }

    pub fn settings(&self) -> Result<Settings> {
        let saved: Option<String> = self
            .connection()?
            .query_row(
                "SELECT value FROM preferences WHERE key='settings'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        Ok(saved
            .map(|s| serde_json::from_str(&s))
            .transpose()?
            .unwrap_or_default())
    }

    pub fn save_settings(&self, settings: &Settings) -> Result<()> {
        let max_threads = transcription_thread_limit().unwrap_or(64);
        anyhow::ensure!(
            settings.threads > 0 && settings.threads <= max_threads,
            "Usa entre 1 y {max_threads} hilos."
        );
        anyhow::ensure!(
            settings.language == "auto"
                || (settings.language.len() >= 2
                    && settings.language.len() <= 8
                    && settings
                        .language
                        .bytes()
                        .all(|b| b.is_ascii_lowercase() || b == b'-')),
            "El idioma no es válido."
        );
        crate::publish::validate_target(&settings.publish_url)?;
        self.connection()?.execute("INSERT INTO preferences(key,value) VALUES('settings',?1) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [serde_json::to_string(settings)?])?;
        Ok(())
    }

    pub fn export(&self, id: &str, format: &str, destination: &Path) -> Result<()> {
        let song = self.load_song(id)?;
        let bytes = match format {
            "json" => serde_json::to_vec_pretty(&song)?,
            "txt" => export_text(&crate::notation::display_song(&song)).into_bytes(),
            "pdf" => crate::exports::pdf(&song)?,
            "chordpro" => crate::exports::chordpro(&song).into_bytes(),
            _ => anyhow::bail!("El formato no es válido."),
        };
        let parent = destination.parent().context("El destino no es válido.")?;
        let mut file = tempfile::NamedTempFile::new_in(parent)?;
        file.write_all(&bytes)?;
        file.as_file().sync_all()?;
        file.persist(destination).map_err(|e| e.error)?;
        Ok(())
    }
}

pub fn export_text(song: &SongDocument) -> String {
    if !song.effective_lyrics().is_empty() {
        return format!(
            "{}\nGuía de acordes · Mis Acordes\n\n{}",
            song.title,
            crate::sheet::render(song)
        );
    }
    format!(
        "{}\nGuía automática de acompañamiento · Mis Acordes\n\n{}",
        song.title,
        crate::sheet::render(song)
    )
}

pub fn timestamp(ms: u64) -> String {
    format!("{:02}:{:02}.{:03}", ms / 60000, (ms / 1000) % 60, ms % 1000)
}
