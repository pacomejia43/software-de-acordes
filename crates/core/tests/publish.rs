use mis_acordes_core::{model::*, publish::publish};
use std::{
    io::{Read, Write},
    net::TcpListener,
    thread,
};

fn song() -> SongDocument {
    serde_json::from_value(serde_json::json!({
        "schema_version": 1, "id": "song-1", "title": "Prueba", "source": "x",
        "created_at": 0, "revision": 2, "duration_ms": 5000, "status": "ready",
        "audio_path": "playback.wav",
        "lyrics": [{"start_ms": 0, "end_ms": 1000, "text": "hola", "words": []}],
        "chords": [], "edits": {"lyrics": null, "chords": null},
        "warnings": [], "analysis": null
    }))
    .unwrap()
}

fn serve(status: &'static str, reply: &'static str) -> (String, thread::JoinHandle<String>) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let handle = thread::spawn(move || {
        let (mut stream, _) = listener.accept().unwrap();
        let mut request = Vec::new();
        let mut buffer = [0u8; 4096];
        loop {
            let n = stream.read(&mut buffer).unwrap();
            request.extend_from_slice(&buffer[..n]);
            let text = String::from_utf8_lossy(&request).to_string();
            if let Some(split) = text.find("\r\n\r\n") {
                let length = text[..split]
                    .lines()
                    .find_map(|l| {
                        l.to_ascii_lowercase()
                            .strip_prefix("content-length: ")
                            .map(|v| v.trim().parse::<usize>().unwrap())
                    })
                    .unwrap_or(0);
                if request.len() >= split + 4 + length {
                    break;
                }
            }
        }
        let response = format!(
            "HTTP/1.1 {status}\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{reply}",
            reply.len()
        );
        stream.write_all(response.as_bytes()).unwrap();
        String::from_utf8_lossy(&request).to_string()
    });
    (base, handle)
}

fn settings(base: String) -> Settings {
    Settings {
        offline: false,
        publish_url: base,
        publish_key: "llave-secreta".into(),
        ..Default::default()
    }
}

#[test]
fn sends_the_song_with_the_key_and_without_audio() {
    let (base, server) = serve("200 OK", "{}");
    let message = publish(&settings(base), &song()).unwrap();
    assert!(message.contains("Prueba"));
    let request = server.join().unwrap();
    assert!(request.starts_with("PUT /api/songs/song-1 "));
    assert!(request
        .to_ascii_lowercase()
        .contains("x-publish-key: llave-secreta"));
    assert!(request.contains("\"hola\""));
    assert!(!request.contains("playback.wav"));
}

#[test]
fn reports_the_server_reason_when_rejected() {
    let (base, server) = serve(
        "401 Unauthorized",
        "{\"error\":\"Llave de publicación incorrecta.\"}",
    );
    let error = publish(&settings(base), &song()).unwrap_err().to_string();
    server.join().unwrap();
    assert!(error.contains("401") && error.contains("Llave de publicación incorrecta."));
}
