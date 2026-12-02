# Mis Acordes

Aplicación de escritorio Tauri 2 con núcleo Rust para importar una canción o video, transcribir su letra y detectar acordes **en el equipo**. Interfaz React/TypeScript empaquetada, sin cuentas, servicios de inferencia, fuentes remotas ni telemetría.

## Usar la versión Windows preparada

La única release Windows está en `release/win32-x64/Mis Acordes.exe`. Integra el banco de acordes de guitarra, los títulos de YouTube, la letra en frases completas con sus acordes encima, la interfaz simplificada y el detector armónico v2. Conserva sus carpetas `runtime/` y `models/` al lado del ejecutable. Esta carpeta de desarrollo incluye Whisper small multilingüe y las herramientas locales. La biblioteca se crea en el directorio de datos del usuario, separada del programa.

1. Elige un archivo o arrástralo a la ventana.
2. Pulsa **Analizar**; puedes desactivar **Letra** para un instrumental.
3. Reproduce y busca momentos del audio. Los acordes aparecen en azul encima de las palabras de la letra, con tipografía monoespaciada. Cada frase ocupa un renglón con todos sus cambios de acorde; cambiar de acorde no parte la letra.
4. En **Editar**, corrige letra, acordes y tiempos. **Elegir palabra** coloca un acorde sobre una palabra concreta. Los cambios se guardan sin borrar los resultados originales.
5. Elige TXT, PDF, ChordPro o JSON y pulsa **Exportar**. El historial permite recuperar revisiones.

La ventana tiene una barra de herramientas y la lista de canciones a la izquierda. La hoja usa texto de 20 px, ajustable con **− / +** entre 16 y 32 px; **Secuencia** muestra u oculta la lista de cambios de acorde. Los detalles técnicos de los ajustes y avisos se despliegan cuando se necesitan.

Para quitar una canción, ábrela y pulsa la papelera **Eliminar canción** en sus acciones. La confirmación elimina su copia de audio, letra, acordes e historial de la biblioteca; conserva el archivo original. Si hay cambios sin guardar, los indica antes de eliminar. Termina o cancela el análisis de esa canción para poder borrarla. Detalles en [docs/delete-song.md](docs/delete-song.md).

**Seguir** mantiene visible el acorde actual y lo destaca con fondo azul y texto blanco. La hoja se desplaza también horizontalmente si una frase es larga. Al usar la rueda, gestos, barra de scroll o teclas de desplazamiento se pausa el seguimiento; pulsa **Seguir** para volver al acorde. El resaltado sigue activo y se respeta la reducción de movimiento del sistema. Funciona con canciones guardadas, sin reanalizar. Detalles en [docs/chord-follow.md](docs/chord-follow.md).

**Acordes** abre el banco local de guitarra, disponible incluso sin canciones. Incluye 60 acordes mayores, menores, de séptima, séptima mayor y séptima menor, con posiciones alternativas. Busca por cifrado o nombre español (`Cmaj7`, `Sib`, `Re bemol menor`). Los diagramas muestran dedos, cejillas, cuerdas al aire (○) y cuerdas que no se tocan (×), en afinación estándar. Despliega **Acordes de la canción** para ver sus diagramas en orden de aparición; pulsa uno para ampliarlo. La fila comienza plegada para dejar espacio a la letra, y el acorde actual del reproductor también abre su ficha. Los tipos todavía no incluidos muestran «Sin diagrama».

Pasa el cursor sobre un acorde de la letra, un instrumental, el reproductor o la secuencia para ver su diagrama de guitarra. También aparece al enfocarlo con el teclado; **Escape** lo cierra. El clic conserva el salto al audio o la apertura del banco. La vista usa las digitaciones locales y se mantiene dentro de la ventana. Detalles en [docs/chord-hover.md](docs/chord-hover.md).

El formato es el mismo para todas las canciones, independientemente del número de acordes de cada frase. Se conservan las frases de la transcripción; fragmentos breves consecutivos se unen cuando no hay pausa ni cierre de frase. Un acorde se escribe una sola vez y se entiende que continúa hasta el siguiente cambio: pasar a otro renglón no lo repite. Los renglones permanecen juntos al reducir la ventana; los largos permiten desplazamiento horizontal dentro de la hoja. El TXT conserva la misma agrupación. Se aplica al abrir las canciones existentes, sin analizarlas otra vez ni modificar su letra guardada. La agrupación es por frases; no implica una estimación de compás musical.

Las posiciones automáticas usan tiempos estimados de palabras de Whisper cuando están disponibles; son aproximadas. El editor permite corregirlas. Se conservan los saltos de línea explícitos dentro del texto, las líneas vacías y los rótulos como `CORO`. Cambiar el texto de una frase reinicia las posiciones manuales de esa frase para evitar anclajes a caracteres equivocados.

La lectura elimina repeticiones redundantes: `C C Em` pasa a `C Em` cuando los C son contiguos o están separados por hasta 500 ms de evidencia dudosa. Se conservan silencios y retornos como `C Em C`. La hoja, el reproductor, la secuencia y el TXT usan el mismo criterio; el editor y el JSON conservan los intervalos originales. También funciona en canciones guardadas, sin volver a analizarlas. Detalles en [docs/chord-cleanup.md](docs/chord-cleanup.md).

El modo sin conexión está activo inicialmente. Para un enlace de YouTube, habilita las descargas y pega la URL de un video individual. Solo esta descarga necesita red; los análisis posteriores son locales. Los modelos pueden importarse desde disco en Ajustes, en formato GGML de whisper.cpp (`.bin`, no `.pt`/GGUF). No se descargan modelos automáticamente.

En **Ajustes → Separar voz antes de analizar** puedes activar la separación local experimental. Demucs separa voz, bajo, batería y otros instrumentos: los acordes se calculan con acompañamiento+bajo y Whisper recibe la voz; el reproductor conserva la mezcla original. Para usarlo en una canción guardada pulsa **Volver a analizar**. La copia Windows preparada incluye el auxiliar CPU y el modelo local; no necesita Python instalado ni conexión durante el análisis.

La opción empieza desactivada porque la separación no siempre mejora los acordes: puede eliminar notas del acompañamiento. Puedes volver al análisis directo desactivándola y reanalizando; las revisiones y correcciones se conservan. Las pistas se reutilizan desde una caché verificada por audio/modelo/runtime; cancelar no reemplaza el análisis guardado. Si falta el auxiliar, el modelo está dañado o no hay espacio para separar, se muestra un aviso y se analiza la mezcla original cuando el análisis directo sí puede ejecutarse.

## Herramientas para practicar

Debajo del reproductor, **Herramientas** abre un panel plegado inicialmente. Sus seis pestañas muestran solo los controles de la tarea elegida. Todo funciona localmente.

- **Repetir:** marca A y B en el audio y activa el bucle. El intervalo mínimo es de medio segundo; puedes repetir hasta el final de la canción.
- **Tono:** cambia el cifrado entre −12 y +12 semitonos, elige bemoles o añade una cejilla. La hoja, los diagramas y las guías exportadas muestran la transposición menos la cejilla. El audio conserva su tono y el editor conserva los acordes originales.
- **Ritmo:** estima el BPM desde el audio local, escríbelo o márcalo con pulsaciones. Ajusta el compás y fija el primer pulso para alinear la cuadrícula y el metrónomo con el reproductor. El clic sigue los cambios de velocidad y se detiene al pausar. La estimación puede abstenerse si no encuentra un pulso claro; el compás se elige manualmente.
- **Pistas:** prepara voz, bajo, batería y otros con el separador local, y mezcla sus volúmenes durante la reproducción. Prepararlas no vuelve a transcribir ni cambia el análisis de acordes. El audio original mantiene el reloj; si una pista falla, la reproducción vuelve a la mezcla original. Requiere el auxiliar y modelo Demucs preparados desde disco.
- **Revisar:** recorre los acordes automáticos de menor confianza, escucha cada fragmento en un bucle temporal y guarda una corrección manual. El bucle de revisión no reemplaza el bucle A–B guardado. La confianza es orientativa, no una medida de exactitud musical.
- **Secciones:** añade, renombra o elimina marcas como Intro, Verso y Coro. Cada marca permite saltar a su posición; no modifica los saltos ni las frases de la letra.
- **Exportación:** PDF con tipografía incrustada y paginación, ChordPro con acordes sobre palabras, TXT con la misma lectura limpia y JSON con los datos originales. Las secciones guardadas se incluyen en PDF y ChordPro. Las guías usan el tono y la cejilla elegidos; JSON conserva el análisis y las ediciones sin transponer.

Pulsa **Guardar práctica** para conservar tono, bucle, ritmo y secciones por canción. Salir con cambios pendientes pide confirmación; exportar pide guardarlos primero. Las correcciones de acordes se guardan explícitamente y mantienen el historial.

Las nuevas descargas guardan el título del video junto con su ID. Al terminar el análisis, el título reemplaza el nombre provisional en la biblioteca y las exportaciones; se conserva al reabrir y al analizar sin conexión. Las descargas antiguas sin estos metadatos conservan su nombre, y no se consulta YouTube automáticamente para renombrarlas.

## Alcance de esta primera versión

- Archivos de hasta 2 GiB y audio de hasta 60 minutos.
- Detección automática de las 12 raíces en mayor/menor, más abstención; permite editar otras etiquetas.
- Análisis por CPU. La GPU no es un requisito ni está habilitada en esta entrega.
- El detector es experimental: pasó señales controladas y una regresión parcial sobre una grabación con armonía indicada por el usuario. Falta un corpus independiente de canciones anotadas; no se afirma una precisión porcentual en canciones reales. No estima automáticamente el compás. Detalles en [docs/harmony-v2.md](docs/harmony-v2.md).
- Se probó el ejecutable en Windows. Hay código y matriz de compilación para Linux x64 y macOS Intel/Apple Silicon; esas compilaciones no se han ejecutado en este equipo Windows. Los paquetes Unix preparados desde FFmpeg del sistema pueden necesitar sus bibliotecas compartidas y no se consideran distribuciones autónomas certificadas.

El empaquetador genera una carpeta portable en Windows, un archivo `tar.gz` en Linux y un `.app` dentro de un `tar.gz` en macOS. Los archivos tar conservan los permisos de ejecución en transferencias y en los artefactos de CI. El programa busca primero herramientas junto al ejecutable y después en los recursos del bundle; vuelve a localizar las rutas guardadas que dejaron de existir al mover el paquete.

## Desarrollar

Requiere Rust estable, Node 22.19 o posterior, FFmpeg/ffprobe, Deno y los requisitos nativos de Tauri. En Linux se usan las dependencias de WebKitGTK 4.1; en macOS, Xcode Command Line Tools y CMake. El script de preparación compila Whisper CPU estático en macOS/Linux; Windows usa los binarios oficiales de whisper.cpp b5907.

```text
npm ci
npm run runtime:prepare -- --model small
npm run desktop
```

Para preparar también el separador local, ejecuta explícitamente `npm run separation:prepare` antes de empaquetar. Requiere `uv` y descarga Python standalone, Demucs/PyTorch CPU y el modelo fijo HTDemucs con verificación SHA-256 en `.local/runtime/separator/`. La selección **Elegir carpeta** de Ajustes permite usar un entorno ya preparado desde disco. El análisis no instala dependencias ni obtiene pesos de internet. El empaquetador incluye el entorno si está preparado; las condiciones de los pesos se documentan por separado en [THIRD_PARTY.md](THIRD_PARTY.md).

El script de preparación necesita red explícitamente para obtener herramientas, avisos y opcionalmente el modelo. Registra versiones y SHA-256 en `.local/runtime/manifest.json`; verifica el SHA-256 conocido del modelo small. También puedes proporcionar herramientas y modelos locales desde Ajustes. Para preparar un equipo sin internet, transfiere previamente herramientas, dependencias del sistema y modelos.

## Comprobar y compilar

```text
cargo test -p mis-acordes-core
npm test
npm run test:packaging
npm run build
cargo build -p mis-acordes --release --locked
node scripts/package-portable.mjs
```

`npm run desktop:release` compila toda la aplicación y actualiza la misma carpeta `release/win32-x64/` en Windows (una carpeta por plataforma/arquitectura). Integra los cambios de las sesiones del proyecto antes de generar la entrega. No se admiten variantes por funcionalidad. Cierra la aplicación antes de actualizar el ejecutable; si está abierto, se debe cerrar en lugar de crear otra release.

La compilación directa usa recursos empaquetados y no depende de Vite al ejecutar. `npm run desktop:build` usa el CLI Tauri. La configuración del instalador Windows utiliza el instalador **offline** de WebView2; la carpeta portable necesita que WebView2 ya esté instalado. El instalador completo y la firma pública no se han publicado.

Para las integraciones FFmpeg reales, define `MIS_ACORDES_TEST_RUNTIME` con la ruta absoluta de `.local/runtime` y ejecuta `cargo test -p mis-acordes-core --test native_pipeline -- --ignored`. `npm run verify:e2e` verifica el ejecutable real Windows mediante CDP en un perfil/biblioteca aislados; no simula el backend. Los diálogos nativos de selección/guardado se ejercitan mediante sus rutas IPC, no mediante clics físicos del sistema operativo.

`node scripts/verify-chord-bank.mjs` verifica el banco en el ejecutable Windows: búsqueda, posiciones, teclado, diagramas de una canción real de prueba, tamaño de ventana y ausencia de solicitudes externas. Usa una biblioteca aislada y guarda evidencia en `test-results/`.

`node scripts/verify-practice.mjs` comprueba las siete herramientas con audio generado, reproducción real, separación local y exportaciones, en otra biblioteca aislada. Usa el runtime de desarrollo salvo que se indique `MIS_ACORDES_VERIFY_BUNDLED=1` para comprobar los recursos junto a la release. Los informes y capturas se guardan en `test-results/practice-*`.

CLI del mismo núcleo: `cargo run -p mis-acordes-core --bin mis-acordes-cli -- doctor`. Comandos: `import`, `analyze-file`, `analyze`, `youtube`, `list`, `show`, `export` y `settings`. Parámetros globales: `--data-dir RUTA` y `--runtime RUTA`.

Arquitectura: `crates/core/` (análisis, procesos y SQLite), `src-tauri/` (IPC y ventana), `src/` (interfaz), `scripts/` (preparación y comprobaciones). Diseño y plan en `docs/superpowers/`.

## Datos y privacidad

Los originales se copian a la biblioteca y nunca se modifican. SQLite guarda documentos JSON y revisiones en transacciones; el audio se procesa con archivos temporales. Cancelar detiene el grupo de procesos; un reinicio deja el trabajo disponible para reintentar. FFmpeg/ffprobe solo admiten protocolos de archivo y tubería al preparar medios locales. El frontend no tiene un ejecutor de shell genérico.

La importación de modelos valida su cabecera; el small conocido debe coincidir además con su SHA-256. Otros modelos se prueban con Whisper antes de reemplazar un archivo instalado. La recuperación limpia únicamente temporales dentro del directorio administrado, conservando originales y revisiones.

Sin un modelo de letra válido, se conservan los acordes y se muestra un aviso. Los resultados automáticos de canto y armonía pueden necesitar corrección manual.

Consulta [THIRD_PARTY.md](THIRD_PARTY.md) para herramientas, pesos y condiciones de redistribución.
