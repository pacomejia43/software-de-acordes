# Verificación de Mis Acordes — 2026-12-01

Primera implementación funcional de Tauri/Rust verificada en Windows x64. Se mantiene la detección musical como experimental y la validación nativa de Linux/macOS como pendiente.

## Release única integrada

La entrega vigente es **`release/win32-x64/Mis Acordes.exe`**. Integra la sesión «Crear banco de acordes» con los títulos de YouTube, el detector armónico v2, los renglones por tramo de acorde, edición/exportación y Whisper local. La otra sesión había completado sus cambios en el mismo directorio; se integraron y verificaron todos juntos desde el frontend y el núcleo actuales, sin usar una copia antigua de la UI.

- `npm test`: **24/24**; `cargo test --workspace --locked --quiet`: **28 aprobadas**.
- `npm run test:packaging`: **5/5**. Se observaron fallos antes de impedir variantes; ahora una variante por funcionalidad se rechaza antes de crear otra carpeta.
- `npm run desktop:release`: frontend y Rust/Tauri compilados, paquete actualizado en la ruta única. Ambos recorridos nativos usan por defecto esa misma ruta.
- `scripts/verify-native.mjs`: **21/21** sobre el paquete integrado, incluida la grabación de referencia y los metadatos de una descarga real reutilizados offline. Evidencia: `docs/verification/integrated-native-windows.json`.
- `scripts/verify-chord-bank.mjs`: **8/8** sobre el mismo ejecutable: banco de 60 acordes, búsquedas, posiciones, digitaciones, teclado, diagramas de canción y vista compacta. Evidencia: `docs/verification/integrated-chord-bank-windows.json`.

Al combinar inicialmente la UI, el recorrido principal detectó que los diagramas abiertos dejaban poco espacio para la letra. La fila comienza plegada y se abre desde «Acordes de la canción»; conserva las fichas y el acceso desde el acorde actual. Ambos recorridos pasan así juntos, sin errores JavaScript ni peticiones externas de la UI.

`release/` contiene únicamente `win32-x64/`. Las cinco carpetas antiguas se archivaron en `.local/retired-releases/2026-12-01/` después de que Rodrigo cerrara la aplicación. El borrado fue rechazado por el control automático sin motivo más específico, por lo que se eligió un archivo reversible fuera de la entrega pública. La biblioteca del usuario permanece en su directorio de datos. Los paquetes citados en las secciones siguientes son evidencia histórica y ya no son entregas vigentes.

La convención se guarda en `AGENTS.md`, README y scripts: una release por plataforma/arquitectura, sin `--variant`, compilada con todos los cambios integrados. Inventario y SHA-256 del ejecutable: `docs/verification/integrated-release.json`.

## Títulos de YouTube

Las nuevas descargas obtienen ID, título y ruta final con `--print-to-file` en la etapa `after_move` de yt-dlp ([documentación oficial](https://github.com/yt-dlp/yt-dlp#output-template)). Se lee la ruta exacta del audio y se comprueba que pertenece a la carpeta temporal. Se guardan únicamente ID/título en `youtube.json`; las rutas temporales y las URL de medios no se conservan en esos metadatos.

Al guardar el análisis, el título sustituye el nombre provisional `YouTube · ID` en la misma transacción. Los nombres personalizados se conservan y se comprueba que los metadatos pertenecen al video esperado. El título admite Unicode/comillas, normaliza controles/espacios y respeta el límite del catálogo. Se conserva en la biblioteca, el TXT y al reabrir o reanalizar offline. Las descargas antiguas sin metadatos mantienen su nombre; no se añade ninguna consulta automática de red para renombrarlas.

- La regresión de almacenamiento falló primero con el ID y pasó después con el título. Incluye exportación, reapertura, reanálisis sin metadatos, nombres personalizados, ID incorrecto y título vacío.
- `cargo test --workspace --locked --quiet`: **28 pruebas aprobadas** en la copia aislada; los casos opcionales permanecen separados.
- `cargo test -p mis-acordes-core --test youtube -- --ignored --nocapture`: **1/1**. Descarga real de Big Buck Bunny, título completo, caché de metadatos, exportación y nuevo análisis offline con rutas de yt-dlp/Deno deliberadamente inexistentes. Reapertura verificada. Evidencia: `docs/verification/youtube-title-download.json`.
- Compilación Vite/TypeScript y `cargo build -p mis-acordes --release --locked --quiet`: aprobadas. Se exportó una copia estable desde `40ce76d` con el parche de títulos para evitar incluir cambios de interfaz de otra tarea en curso. La primera preparación carecía de la ruta del runtime; se enlazaron los recursos locales y se repitieron comprobaciones/compilación correctamente.
- `release/win32-x64-youtube-title/Mis Acordes.exe`: **21/21 comprobaciones nativas**. Además de las regresiones previas, importa una caché producida por la descarga real en otra biblioteca aislada, analiza offline y comprueba el título en encabezado, lista y TXT. La interfaz no registró peticiones externas ni errores JavaScript. Evidencia: `docs/verification/youtube-title-windows.json`.

El título se obtiene durante la descarga; la biblioteca muestra el nombre nuevo cuando termina el análisis. El procesamiento de letra/acordes y la reutilización de la fuente descargada siguen siendo locales.

## Renglones según los tramos de acordes

La hoja ahora agrupa las palabras de un intervalo de acorde en un renglón. Divide frases de Whisper que contienen varios cambios y une frases consecutivas cuando siguen bajo el mismo acorde. La agrupación usa tiempos por palabra y anclajes manuales; los tiempos ausentes se aproximan dentro del segmento. Respeta fin de intervalo, estrofas/rótulos, repeticiones separadas y cambios dentro de una misma palabra sin duplicarla. El TXT comparte un caso de referencia con la UI (`fixtures/chord-rows.json`). No modifica los datos guardados ni requiere reanálisis.

- Se observaron fallos antes de implementar los cortes y las uniones, tanto en TypeScript como en Rust. La regresión de seguimiento también falló antes de adaptar la fila activa.
- `npm test`: **15/15**. Incluye cortes/uniones, fin de acorde con hueco, anclajes manuales con/sin tiempos, repeticiones, varios cambios dentro de una palabra y seguimiento entre frases.
- `cargo test --workspace --locked --quiet`: **26 pruebas aprobadas**. La regresión privada de armonía y tres integraciones siguen optativas; la comprobación nativa de esta entrega volvió a ejecutar el recorrido real con FFmpeg y la grabación local.
- `npm run build` y `cargo build -p mis-acordes --release --locked --quiet`: aprobados; formato TypeScript/CSS/Rust comprobado.
- `release/win32-x64-chord-rows/Mis Acordes.exe`: **20/20 comprobaciones nativas**. Verifica filas separadas al cambiar de acorde, recolocación manual persistida con TXT actualizado y una fila de 35 palabras en ventana 1024 × 768: todas mantienen la misma altura y el desplazamiento horizontal queda dentro de la hoja. Continúan pasando reproducción, zoom, edición, exportación, transcripción/cancelación, regresión armónica de la grabación y ausencia de peticiones externas/errores JavaScript.

Evidencia en `docs/verification/chord-rows-windows.json`; capturas del formato y la fila larga revisadas. Se conservó abierta la versión del usuario. La agrupación representa intervalos armónicos: no añade un estimador de tempo/pulsos o de compases cuando el mismo acorde dura varios.

## Corrección armónica v2

La grabación importada por Rodrigo sirve como regresión local parcial: intro F → Fm y primera vuelta C → Em → F → Fm. Se reprodujeron los fallos del motor v1 antes de modificarlo. La prueba sintética con arpegios, bajo grave y batería también falló antes de la corrección. Causa y cambios en [harmony-v2.md](harmony-v2.md).

- `cargo test --workspace --locked --quiet`: **25 pruebas aprobadas**; la grabación privada y tres integraciones nativas se marcan optativas y se ejecutaron aparte.
- `cargo test -p mis-acordes-core --test native_pipeline -- --ignored`: **3/3**.
- `cargo test -p mis-acordes-core --test chords local_recording_keeps_intro_and_first_progression -- --ignored`: **1/1**, sobre WAV preparado desde la fuente descargada original. Comprueba orden de los seis acordes estables y cobertura armónica mínima en los primeros doce segundos.
- `cargo build -p mis-acordes --release --locked --quiet`: aprobado. Paquete `release/win32-x64-harmony-v2/Mis Acordes.exe` con herramientas y modelo locales.
- Verificación real de ese paquete: **18/18**. Incluye importar la fuente original en una biblioteca aislada, analizarla desde la interfaz, comprobar la progresión y buscar a 3500 ms para mostrar Fm. Las 17 comprobaciones existentes de audio, edición, exportación, formato, ASR y cancelación continúan pasando. Cero peticiones externas de interfaz y cero errores JavaScript.

Evidencia: `docs/verification/harmony-v2-windows.json` y `docs/verification/harmony-v2-recording.json`. No se modificó la biblioteca real ni se cerró su ventana. La corrección se aplica a las canciones existentes al volver a analizar. Esta regresión parcial no certifica el resto de la canción, precisión general ni detección de pulsos/compás. La interfaz y la transcripción no cambiaron.

## Actualización de interfaz simple

La corrección solicitada por Rodrigo elimina la presentación SaaS y prioriza una herramienta de escritorio: barra de acciones, lista de canciones, reproductor compacto y hoja de letra/acordes. Texto base de 16 px, controles de al menos 14 px y hoja monoespaciada de 20 px con ajuste entre 16 y 32 px. La secuencia es opcional; avisos y herramientas avanzadas usan detalles desplegables.

- `npm test`: **8/8**; `npm run test:packaging`: **4/4**, incluida la variante de distribución que evita reemplazar un ejecutable abierto.
- `npm run build` y `cargo build -p mis-acordes --release --quiet`: aprobados.
- Ejecutable `release/win32-x64-ui-simple/Mis Acordes.exe`: **17/17 comprobaciones nativas**, con herramientas y modelo incluidos. Evidencia: `docs/verification/ui-simple-windows.json`.
- La hoja midió 574 px de alto en un viewport de 960 px y el reproductor 96 px. En 1024 × 768, la hoja mantuvo 388 px y no hubo desbordamiento horizontal. Se verificó el cambio de texto 20 → 22 → 20 px y mostrar/ocultar la secuencia.
- Se revisaron las capturas del formato de acordes y de la ventana compacta. Continúan aprobados importación, análisis, reproducción, edición, exportación, transcripción Whisper real en español y cancelación. La interfaz registró cero peticiones externas y cero errores JavaScript.

El ejecutable anterior permaneció abierto y no se cerró ni sobrescribió. La nueva carpeta contiene el mismo runtime y modelo local. El núcleo musical y los formatos de datos no cambiaron; los resultados iniciales del núcleo y los límites indicados abajo siguen aplicando.

## Evidencia final

- `cargo test --workspace --locked --quiet`: **24 pruebas de núcleo aprobadas**, más los targets Tauri/CLI compilados; tres integraciones nativas se ejecutan aparte.
- `MIS_ACORDES_TEST_RUNTIME=... cargo test -p mis-acordes-core --test native_pipeline -- --ignored`: **3/3**. Conversión FFmpeg real, preservación de acordes/correcciones sin modelo, cancelación del proceso y cancelación justo al guardar sin crear una revisión.
- `npm test`: **8/8**. Límites de intervalos, estrofas/instrumentales, palabras Unicode, anclajes automáticos/manuales y seguimiento de letra independiente del acorde.
- `npm run test:packaging`: **3/3**. Layout `.app`/Resources, archivo tar Unix y estructura efectiva después de extraer archivos de prueba; los permisos Unix se comprueban cuando la prueba corre en Unix.
- `npm run build` y `cargo build -p mis-acordes --release`: aprobados.
- `scripts/verify-native.mjs` sobre **`release/win32-x64/Mis Acordes.exe`**, con directorio de trabajo fuera del proyecto y sin sustituir el runtime: **14/14 comprobaciones reales**. Resultado copiado en `docs/verification/native-windows.json`.

Las 14 comprobaciones incluyen inicio real de Tauri, herramientas/modelo incluidos, verificación de checksum antes de importar el modelo, importación/conversión/detección, reproducción y seek de audio local, correcciones conservando originales, reabrir/exportar, fallo de modelo sin pérdida, acordes azules encima de palabras monoespaciadas, recolocación manual persistida, ASR real en español con tiempos por palabra y cancelación de Whisper conservando la revisión previa. No se observaron peticiones externas de la interfaz ni errores JavaScript.

La letra española de prueba se sintetizó localmente con una voz SAPI de Windows; sirve para comprobar ASR y sincronización, no para medir precisión en canto. La muestra `jfk.wav` de whisper.cpp también se transcribió realmente con small. En la descarga YouTube se procesó Big Buck Bunny (`aqz-KE-bpKQ`): audio de **634578 ms** y **600 intervalos** musicales. Esa cifra describe el recorrido técnico y no certifica que los acordes sean correctos.

El modelo small multilingüe incluido tiene SHA-256 `1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b`. Las herramientas tienen inventario de versión, tamaño y hash en `release/win32-x64/runtime/manifest.json`.

## Revisión independiente y correcciones

Un revisor independiente examinó `bc19cac..fc8cbc4` y encontró un P1 y siete P2. Se reprodujeron los fallos materiales con pruebas y se corrigieron en una sola ronda:

1. Resolución del runtime antes de consultar recursos específicos de plataforma; `.app` macOS y tar Unix para conservar permisos.
2. Cancelación cooperativa durante el cálculo de waveform y antes de publicar/guardar; cierre que espera al trabajo sin abandonar a los cinco segundos.
3. Preparar y verificar la copia local antes de publicar una canción en el catálogo.
4. Validar cabecera y checksum small; probar otros modelos con Whisper antes de reemplazar el instalado.
5. Conservar acordes colocados sobre rótulos como CORO también en TXT y reconocer rótulos con punto.
6. Indicar la frase activa aunque no cambie el acorde o solo exista letra.
7. Reubicar preferencias que apuntaban a una carpeta portable ya movida.
8. Limpiar temporales interrumpidos con límites de directorio explícitos, preservando originales y documentos.

Los fallos de regresión se observaron antes de corregirlos. Las pruebas del paquete extraído complementan la comprobación del ejecutable en `target/release`. No quedaron hallazgos menores deliberadamente aplazados en esa revisión. No se hizo una segunda revisión de autoría independiente; las correcciones se comprobaron con regresiones y la suite completa.

## Decisiones durante ejecución

- Repositorio nuevo en la ruta elegida, rama `codex/local-desktop`; no existía otra rama de producto que necesitara worktree. Un futuro colaborador puede crear otro checkout.
- Comandos y seguimiento con PowerShell/ledger propio, evitando los ayudantes Bash/Git de los skills para respetar AGENTS.md. Sin cambio de comportamiento del producto.
- Los tiempos de palabra se estiman localmente y las posiciones manuales usan índices de caracteres Unicode. Las voces cantadas difíciles pueden requerir recolocación manual.
- FFmpeg del sistema en Unix puede requerir bibliotecas compartidas. No se afirma que esos paquetes sean autónomos hasta verificarlos en cada sistema objetivo.
- No se publicaron repositorio ni instaladores y se conserva la rama local con sus commits; no hay una rama base previa a la que integrar este proyecto nuevo.

## Límites de la comprobación

- No hay cinco extractos de canciones reales con acordes/tiempos de referencia revisados por una persona. La precisión musical y en canto sigue sin cuantificarse; las señales controladas no sustituyen ese corpus.
- No se ejecutaron aplicaciones nativas en Linux/macOS ni se publicó la matriz GitHub Actions. Su código y empaquetado están preparados y los layouts se probaron con fixtures, pero falta la ejecución en esos equipos.
- Se automatizaron rutas IPC reales de selección/guardado; no los clics físicos en diálogos del sistema operativo.
- El equipo conservó conexión durante las pruebas. El análisis usa motores/archivos locales y protocolos de archivo/tubería; la captura de red de la interfaz registró cero solicitudes externas. No se modificó el firewall ni la red global del equipo para esta comprobación.
- La carpeta portable Windows necesita WebView2 instalado. La configuración del instalador incluye la opción offline, pero el instalador firmado no se ha generado/publicado.
- Graphify contiene el mapa del diseño inicial; su informe no se presenta como un mapa actualizado de símbolos de la implementación.
