# Componentes y fuentes

El código propio de Mis Acordes se distribuye bajo MIT. Los ejecutables auxiliares y los pesos conservan sus licencias; no se relicencian como parte del código propio.

| Componente | Fuente | Aviso |
| --- | --- | --- |
| Tauri, React, RustFFT y dependencias Rust/JS | Cargo.lock / package-lock.json | Revisar los avisos de cada dependencia al distribuir |
| whisper.cpp b5907 | https://github.com/ggml-org/whisper.cpp/tree/b5907 | MIT; binarios Windows oficiales, compilación desde fuentes en Unix |
| Whisper small multilingüe GGML | https://huggingface.co/ggerganov/whisper.cpp | Modelo Whisper MIT; SHA-256 `1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b` |
| FFmpeg/ffprobe | https://ffmpeg.org/ ; build Windows Gyan 8.1.1 | La licencia depende de la build; conservar configuración y cumplir avisos/fuentes de la build concreta |
| yt-dlp ejecutable oficial | https://github.com/yt-dlp/yt-dlp | Código principal Unlicense; el ejecutable empaqueta componentes adicionales con sus propias licencias |
| Deno | https://github.com/denoland/deno | MIT y avisos de sus dependencias |
| DM Sans, DM Serif Display, IBM Plex Mono | Paquetes @fontsource en package-lock.json | SIL Open Font License; recursos locales, sin Google Fonts/CDN en ejecución |

El inventario exacto de herramientas, versiones y hashes se produce en `runtime/manifest.json`; sus avisos se guardan en `runtime/licenses/`. No es una autorización para omitir el código fuente correspondiente ni los avisos de dependencias al publicar binarios. Esta entrega es una compilación local de desarrollo; no se ha publicado un instalador firmado.

Muestras de verificación: `jfk.wav` del repositorio de whisper.cpp, una voz sintética local en español y señales de acordes generadas. La prueba de YouTube usó Big Buck Bunny (`aqz-KE-bpKQ`, Blender Foundation) como muestra técnica; no se incluye ese video en la distribución.
