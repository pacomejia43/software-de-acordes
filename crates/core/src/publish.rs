use crate::model::{Settings, SongDocument};
use anyhow::{Context, Result};
use serde_json::{json, Value};
use std::time::Duration;
use url::Url;

/// Keep in step with LIMITS in web/shared/model.ts.
const MAX_BODY_BYTES: usize = 1_400_000;
const MAX_LYRICS: usize = 3000;
const MAX_CHORDS: usize = 20000;

/// Empty means "not configured". Otherwise HTTPS, or plain HTTP only on this machine.
pub fn validate_target(base: &str) -> Result<()> {
    if base.trim().is_empty() {
        return Ok(());
    }
    parse_base(base).map(|_| ())
}

fn parse_base(base: &str) -> Result<Url> {
    let url = Url::parse(base.trim()).context("La dirección del visor no es válida.")?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    anyhow::ensure!(
        url.scheme() == "https" || (url.scheme() == "http" && local),
        "La dirección del visor debe empezar con https://."
    );
    anyhow::ensure!(
        url.username().is_empty() && url.password().is_none() && url.host_str().is_some(),
        "La dirección del visor no debe incluir usuario ni contraseña."
    );
    Ok(url)
}

/// What the viewer needs to read a song. Uses the corrected lyrics and chords
/// when the user edited them, and never includes the audio.
pub fn shared_song(song: &SongDocument) -> Value {
    let lyrics = song.edits.lyrics.as_ref().unwrap_or(&song.lyrics);
    let chords = song.edits.chords.as_ref().unwrap_or(&song.chords);
    let p = &song.practice;
    json!({
        "title": song.title,
        "duration_ms": song.duration_ms,
        "revision": song.revision,
        "lyrics": lyrics,
        "chords": chords,
        "practice": {
            "transpose": p.transpose,
            "capo": p.capo,
            "prefer_flats": p.prefer_flats,
            "bpm": p.bpm,
            "beats_per_bar": p.beats_per_bar,
            "beat_offset_ms": p.beat_offset_ms,
        },
    })
}

pub fn publish(settings: &Settings, song: &SongDocument) -> Result<String> {
    anyhow::ensure!(
        !settings.publish_url.trim().is_empty() && !settings.publish_key.is_empty(),
        "Configura la dirección del visor y la llave de publicación en Ajustes."
    );
    anyhow::ensure!(
        song.status == "ready" || !song.chords.is_empty() || !song.lyrics.is_empty(),
        "Analiza la canción antes de publicarla."
    );
    anyhow::ensure!(
        song.lyrics.len() <= MAX_LYRICS && song.chords.len() <= MAX_CHORDS,
        "La canción es demasiado grande para publicarla."
    );
    let body = serde_json::to_vec(&shared_song(song))?;
    anyhow::ensure!(
        body.len() <= MAX_BODY_BYTES,
        "La canción es demasiado grande para publicarla."
    );
    let mut url = parse_base(&settings.publish_url)?;
    url.set_path(&format!("/api/songs/{}", song.id));
    url.set_query(None);
    match ureq::put(url.as_str())
        .timeout(Duration::from_secs(30))
        .set("content-type", "application/json")
        .set("x-publish-key", &settings.publish_key)
        .send_bytes(&body)
    {
        Ok(_) => Ok(format!("«{}» publicada en el visor.", song.title)),
        Err(ureq::Error::Status(code, response)) => {
            let detail = response
                .into_json::<Value>()
                .ok()
                .and_then(|v| v["error"].as_str().map(str::to_owned))
                .unwrap_or_else(|| "sin detalle".into());
            anyhow::bail!("El servidor rechazó la publicación ({code}): {detail}")
        }
        Err(e) => anyhow::bail!("No se pudo contactar al visor: {e}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Edits, LyricSegment, PracticeSettings};

    fn song() -> SongDocument {
        SongDocument {
            schema_version: 1,
            id: "abc-123".into(),
            title: "Prueba".into(),
            source: "x".into(),
            created_at: 0,
            revision: 4,
            duration_ms: 9000,
            status: "ready".into(),
            audio_path: Some("playback.wav".into()),
            lyrics: vec![LyricSegment {
                start_ms: 0,
                end_ms: 1000,
                text: "original".into(),
                words: vec![],
            }],
            chords: vec![],
            edits: Edits {
                lyrics: Some(vec![LyricSegment {
                    start_ms: 0,
                    end_ms: 1000,
                    text: "corregida".into(),
                    words: vec![],
                }]),
                chords: None,
            },
            warnings: vec![],
            analysis: Value::Null,
            practice: PracticeSettings {
                transpose: 2,
                capo: 1,
                ..Default::default()
            },
            practice_revision: 0,
            key_shift: 0,
            locked: false,
            color: None,
            tint: None,
        }
    }

    #[test]
    fn payload_uses_edits_and_never_the_audio() {
        let value = shared_song(&song());
        assert_eq!(value["lyrics"][0]["text"], "corregida");
        assert_eq!(value["practice"]["transpose"], 2);
        assert_eq!(value["practice"]["capo"], 1);
        assert!(value.get("audio_path").is_none());
        assert!(!value.to_string().contains("playback.wav"));
    }

    #[test]
    fn target_must_be_https_or_local() {
        assert!(validate_target("").is_ok());
        assert!(validate_target("https://banda.vercel.app").is_ok());
        assert!(validate_target("http://127.0.0.1:3001").is_ok());
        assert!(validate_target("http://banda.example.com").is_err());
        assert!(validate_target("https://user:pw@banda.example.com").is_err());
        assert!(validate_target("ftp://banda.example.com").is_err());
        assert!(validate_target("no es url").is_err());
    }

    #[test]
    fn publishing_requires_configuration() {
        let settings = Settings::default();
        assert!(publish(&settings, &song()).is_err());
    }
}
