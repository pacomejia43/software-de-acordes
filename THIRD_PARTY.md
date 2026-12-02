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
| Demucs 4.1.0 | https://github.com/adefossez/demucs | Código MIT; auxiliar local por Python/PyTorch CPU |
| HTDemucs, pesos `955717e8.safetensors` | https://huggingface.co/adefossez/HTDemucs | SHA-256 `d9fa14133cfcc034a6758923bb3a8ca9f8dfd0b582134643bbf83f72c17576dd`; el autor indica que la licencia de los pesos no está clara. Preparados para evaluación local; no asumir permiso de redistribución MIT |
| Python standalone, PyTorch y dependencias de separación | https://github.com/astral-sh/python-build-standalone ; https://pytorch.org/ | Versiones en `runtime/separator/manifest.json` y `requirements-installed.txt`; conservar sus avisos incluidos en el runtime |
| IBM Plex Mono | Paquete @fontsource en package-lock.json | SIL Open Font License; recurso local para la hoja de acordes. La interfaz usa la fuente del sistema |

El inventario exacto de herramientas, versiones y hashes se produce en `runtime/manifest.json`; sus avisos se guardan en `runtime/licenses/`. No es una autorización para omitir el código fuente correspondiente ni los avisos de dependencias al publicar binarios. Esta entrega es una compilación local de desarrollo; no se ha publicado un instalador firmado.

`npm run separation:prepare` descarga explícitamente las dependencias y los pesos para la copia local de desarrollo. El análisis nunca ejecuta ese script ni consulta el hub. La copia portable local puede contener este entorno, pero una distribución pública debe resolver por separado las condiciones de los pesos o proporcionarlos mediante importación local. Los pesos no se incluyen en Git.

Muestras de verificación: `jfk.wav` del repositorio de whisper.cpp, una voz sintética local en español y señales de acordes generadas. La prueba de YouTube usó Big Buck Bunny (`aqz-KE-bpKQ`, Blender Foundation) como muestra técnica; no se incluye ese video en la distribución.
