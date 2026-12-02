# Mis Acordes: diseño propuesto

Fecha: 2026-12-01. Estado: aprobado por Rodrigo para iniciar implementación con Tauri y Rust, manteniendo todo el análisis local.

## Intención y requisitos de Rodrigo

Crear una aplicación para obtener la letra y los acordes de una canción y poder acompañarla al tocar. Debe aceptar archivos locales de audio/video y enlaces de YouTube. La transcripción y la detección musical se ejecutan en el equipo, sin APIs de inferencia ni procesamiento remoto.

Rodrigo pidió Rust y aclaró que quiere una aplicación de escritorio para Windows, Linux y macOS, de preferencia con Tauri. Estas son decisiones del usuario. Los detalles restantes de este documento son propuestas técnicas del agente.

El objetivo inicial es una guía de acompañamiento editable. Obtener una partitura con todas las notas de cada instrumento sería un producto de mayor alcance; este diseño analiza la armonía de la mezcla para sugerir acordes.

## Estado encontrado

- `D:\mis-acordes` no contenía código ni repositorio Git. Graphify se consultó primero y detectó cero archivos analizables; quedaron sus metadatos de detección en `graphify-out/`.
- No se encontró una nota previa de este proyecto en el vault. Hay experiencia relacionada con Tauri en [[lolsito]] y con procesamiento de medios en [[meme-factory]].
- En el equipo de desarrollo existen Rust/Cargo, FFmpeg y yt-dlp. No se encontró `whisper-cli` en PATH. No se han comprobado sus versiones ni se han ejecutado modelos.
- Equipo observado: Intel i9-12900KF, 64 GB de RAM y NVIDIA RTX 5080. Esto permite explorar aceleración local, pero todavía no hay mediciones de esta aplicación.

## Enfoques considerados

| Enfoque local | Ventajas | Costes o límites | Decisión propuesta |
| --- | --- | --- | --- |
| Tauri + Rust; análisis de chroma y decodificación temporal en Rust; Whisper nativo para letra | Motor musical pequeño, trazable y portable; no necesita un modelo de acordes | La precisión en mezclas reales debe medirse; acordes extendidos y arreglos densos son difíciles | Base de la primera versión |
| Tauri + Rust con Chordino/Vamp como motor musical externo | Algoritmo de acordes existente con NNLS y HMM/Viterbi | Añade host/plugin, empaquetado y obligaciones de distribución; no es un detector moderno de referencia | Comparador opcional de desarrollo, no dependencia inicial |
| Tauri + Rust con un modelo neuronal de acordes local | Permite evaluar representaciones aprendidas y vocabularios más amplios | Hay que seleccionar y validar modelo, licencia, pesos, runtime y compatibilidad; añade tamaño | Iteración posterior si la evaluación lo justifica |

Se propone el primer enfoque y una interfaz de motor reemplazable. No se ha elegido todavía un modelo neuronal ni se presume que cualquier modelo supere al algoritmo base. React/TypeScript para la interfaz es una elección del agente; el procesamiento y la gestión de archivos/trabajos quedan en Rust.

## Primera versión funcional

1. Importar un archivo local o introducir un enlace de YouTube de un solo video.
2. Preparar audio local con FFmpeg y conservar una copia administrada para poder reabrir el proyecto sin el archivo original.
3. Transcribir la letra con un modelo Whisper multilingüe instalado localmente.
4. Detectar intervalos de acordes y tramos sin armonía reconocible, independientemente de la transcripción.
5. Reproducir la canción y seguir el acorde activo y el segmento de letra mediante el mismo reloj de reproducción.
6. Corregir texto, etiquetas de acordes y tiempos; guardar y reabrir el resultado.
7. Exportar una guía de texto y los datos completos en JSON versionado.

La detección automática inicial cubre las 12 raíces con acordes mayores y menores, más un estado sin acorde. La edición manual admite otras etiquetas sin alterar el resultado automático original. Séptimas, inversiones y acordes suspendidos automáticos se incorporarán después de medir la base. En una canción instrumental debe poder usarse la línea de acordes sin letra.

No se incluye en esta versión la separación de voz/instrumentos, la transcripción polifónica a MIDI, tablaturas, detección en tiempo real por micrófono ni una biblioteca compartida en la nube. La primera versión sí incluye ambas entradas solicitadas y el recorrido completo hasta un resultado persistido.

## Qué significa offline

- Una vez disponibles aplicación, herramientas y modelo, abrir archivos, analizar, reproducir, editar y exportar funciona sin conexión.
- El enlace de YouTube requiere red exclusivamente durante su descarga. Se descarga la pista de audio por defecto para evitar transferir imágenes innecesarias; los videos locales también se aceptan y se extrae su audio.
- La primera instalación necesita disponer de los binarios y pesos. Se permite importarlos desde disco; el flujo offline no debe depender de una descarga inicial obligatoria de modelos.
- No se suben archivos, fragmentos, letras, características musicales ni resultados a servidores. La interfaz, fuentes y otros recursos se distribuyen dentro de la aplicación.
- Sin comprobaciones automáticas de actualizaciones, telemetría ni descarga silenciosa de modelos. Las actualizaciones del descargador serán una operación explícita.
- Un modo «sin conexión» deshabilita la entrada de YouTube. Se verificará además el análisis con la red bloqueada; este modo de interfaz no sustituye esa prueba.

## Componentes y contratos

### Aplicación Tauri 2

Frontend React + TypeScript + Vite con archivos empaquetados. El frontend invoca operaciones específicas de Rust y recibe eventos de progreso; no obtiene un ejecutor de shell genérico. La capa Rust administra importación, catálogo local, trabajos, conversión, motores y persistencia. No se necesita un servidor web de inferencia ni cuentas.

Los estados de trabajo son `queued`, `downloading`, `preparing`, `transcribing`, `analyzing`, `saving`, `completed`, `completed_with_warnings`, `failed` y `cancelled`. Un trabajo de análisis pesado a la vez como valor inicial; la interfaz sigue respondiendo. La transcripción y los acordes tienen estado independiente: un fallo de letra no descarta acordes ya calculados. Reintentar una etapa no borra correcciones.

### Herramientas nativas

Usar FFmpeg/ffprobe, yt-dlp y whisper.cpp/whisper-cli como ejecutables auxiliares controlados desde Rust. Esto mantiene el código del producto en Rust/TypeScript y evita crear un backend Python propio. Son herramientas existentes escritas en otros lenguajes; no se promete que todo el código de terceros sea Rust.

La distribución debe suministrar binarios compatibles con cada sistema y arquitectura. Se registran versión y hash en un manifiesto; no se ejecutan binarios arbitrarios proporcionados por un proyecto importado. El desarrollo puede usar rutas configuradas a herramientas existentes.

Para soporte completo actual de YouTube se contempla también un runtime JavaScript compatible, propuesto Deno, y los componentes EJS de yt-dlp ya empaquetados. No depender de descargar código auxiliar durante el análisis. El descargador se lanza con configuración y plugins de usuario deshabilitados, una URL validada como argumento, sin listas de reproducción, y directorio propio por trabajo. Si YouTube exige autenticación o rechaza una descarga, se informa y se mantiene disponible la importación local. No se incluye manejo de cuentas/cookies en la primera versión.

### Audio y reproducción

ffprobe comprueba duración y existencia de una pista de audio antes de analizar. La copia administrada conserva la fuente importada/descargada. FFmpeg genera audio PCM WAV de reproducción a 44,1 kHz y las variantes de análisis necesarias; la transcripción usa mono a 16 kHz y el motor musical mono a 22,05 kHz.

Todos los tiempos internos son enteros en milisegundos sobre el inicio del audio de reproducción. Ningún recorte, concatenación por actividad de voz o eliminación de silencios puede cambiar ese origen sin mantener un mapa de tiempos. La reproducción usa un elemento de audio local servido por el protocolo de recursos de Tauri, limitado a archivos administrados; WAV evita depender de códecs distintos entre WebView2 y WebKit. Se valida `seek` y duración en cada plataforma.

Los derivados se escriben en archivos temporales y se publican al completarse. Cancelar detiene el proceso y sus hijos, conserva el original y los resultados previos, y elimina solo temporales del trabajo. En Windows todos los procesos se crean sin ventana de consola; no se usan shells para construir comandos.

### Letra local

Motor inicial: whisper-cli de whisper.cpp, con salida estructurada y tiempos por segmento. Modelo propuesto por defecto: Whisper `small` multilingüe, importado desde disco y validado contra el manifiesto de modelos compatibles. Se podrá seleccionar otro modelo admitido; `large-v3-turbo` es candidato para equipos potentes, pendiente de medición.

Se propone español por defecto con selector de idioma, incluida detección automática, y operación de transcripción en el idioma original. No se usa traducción al inglés. El modo CPU es obligatorio. La aceleración NVIDIA/Metal se implementa como variante opcional después de validar versiones, drivers y empaquetado; CPU debe poder seleccionarse explícitamente.

El canto no tiene la misma distribución que el habla y los tiempos estimados pueden desviarse. Los segmentos se presentan como transcripción automática editable. Silencio e instrumental no deben producir letra inventada aceptada como fiable: usar controles de silencio/repetición y señalar resultados dudosos. No se promete eliminar todas las alucinaciones del modelo.

### Acordes locales en Rust

Motor base propuesto: análisis espectral por ventanas, estimación de afinación global, proyección a clases de altura con reducción de la influencia de armónicos, normalización y comparación con perfiles de acordes. RustFFT es la base de FFT propuesta. La resolución de ventanas, rango de frecuencias y regularización quedan al implementador, con decisiones y medidas registradas.

Las similitudes alimentan un decodificador temporal tipo HMM/Viterbi con estado sin acorde, penalización de cambios espurios y consolidación de intervalos. Se evalúan por separado silencio, percusión sola, melodía sin acompañamiento y mezclas armónicas. Un pico dominante no basta para afirmar un acorde. Se conserva una puntuación relativa de fiabilidad por intervalo, identificada como puntuación y no como probabilidad calibrada.

El estado sin acorde incluye tramos sin armonía reconocible y baja evidencia. En los informes de evaluación se distinguen silencios reales y abstenciones del detector para que no aparenten aciertos. La primera versión no debe inferir que todo pasaje contiene uno de los 24 acordes admitidos.

Contrato de motor musical: audio normalizado + parámetros -> intervalos ordenados `{start_ms, end_ms, root?, quality?, label, score, evidence_kind, engine_version}`. Se incluyen comprobaciones de finitud, límites y ausencia de solapamientos. Cambiar de motor no cambia el contrato de interfaz ni los datos editados.

### Relación entre letra y acordes

**Actualización explícita de Rodrigo durante implementación, 2026-12-01:** mostrar la letra como una guía monoespaciada con los acordes azules encima de palabras concretas, separación entre estrofas y rótulos como CORO, según su captura de referencia. Este requisito reemplaza la presentación inicial por chips y el aplazamiento de anclajes por palabra descrito debajo. Usar tiempos por palabra derivados de la salida JSON completa de Whisper local cuando estén disponibles, una aproximación cuando no lo estén y correcciones manuales persistentes. La exportación de texto debe reproducir el formato de acordes sobre letra. Los tiempos estimados de canto siguen siendo corregibles y no se afirman exactos.

La línea temporal musical es independiente de la letra para conservar introducciones, solos y finales. La vista muestra los acordes que coinciden con cada segmento transcrito y el acorde activo durante reproducción. No se promete alinear cada cambio con una palabra exacta: Whisper por segmentos no aporta esa garantía. El usuario puede corregir tiempos y anclajes.

La exportación de texto inicial agrupa cada segmento con sus tiempos y la secuencia de acordes correspondiente; las secciones instrumentales aparecen con sus acordes y tiempos. El JSON conserva toda la precisión y las correcciones. Colocar acordes sobre palabras concretas con alineación forzada queda para una iteración posterior.

### Datos y persistencia

Catálogo SQLite local con preferencias, canciones y trabajos; archivos grandes dentro del directorio de datos de la aplicación. Cada canción tiene identificador generado, metadatos de origen, hash de contenido, rutas administradas relativas, audio y documento JSON con `schema_version`.

El documento guarda duración, versiones de motor/modelo/parámetros, segmentos originales, acordes originales y una capa de correcciones manuales. Reanalizar genera una revisión nueva y preserva la anterior y las correcciones; estas no se reaplican ciegamente si cambian los tiempos. Actualizaciones del documento mediante escritura temporal y reemplazo atómico. Nunca modificar ni borrar la fuente que eligió el usuario.

La primera versión acepta archivos de hasta 2 GiB y 60 minutos, con comprobación de espacio para derivados antes de convertir. Son límites iniciales elegidos por el agente, configurables después de medir recursos. Análisis por lectura incremental para no cargar la canción completa varias veces; una pausa/cierre inesperado debe poder recuperarse como trabajo interrumpido y reintentable.

## Plataformas y distribución

Objetivos iniciales: Windows 10/11 x86_64, Linux x86_64 y macOS tanto Apple Silicon como Intel. Versiones mínimas concretas de macOS/Linux se fijarán en el plan según la matriz soportada por Tauri y los binarios elegidos; no se promete compatibilidad universal con distribuciones Linux.

Paquetes propuestos: instalador Windows, AppImage/.deb para Linux y .app/.dmg para macOS. Compilar y probar cada plataforma en su sistema correspondiente. Las pruebas Windows no certifican macOS/Linux. Firma y notarización de distribución pública quedan como trabajo de publicación; los builds locales deben identificarse como tales.

En Windows, el instalador destinado a uso totalmente offline debe incorporar el instalador offline de WebView2 o documentar un requisito ya satisfecho; no usar exclusivamente un bootstrapper que requiera red. En Linux se documentan y suministran las dependencias necesarias dentro de lo permitido por el formato elegido. Se entregan avisos y licencias de los binarios y modelos; la build concreta de FFmpeg debe inventariarse antes de distribuir.

## Verificación y criterio de éxito

- Caso completo con archivo local: importar, preparar, transcribir con modelo real, analizar, reproducir/seek, corregir, cerrar, reabrir y exportar sin red.
- Caso YouTube autorizado de prueba: descargar audio real y verificar que el procesamiento restante termina tras desconectar la red. Los errores de descarga se informan sin impedir otras canciones.
- Datos musicales controlados: acordes mayores/menores de las 12 raíces, transiciones, timbres con armónicos, variaciones de afinación, silencio y percusión. Comprobar intervalos y abstenciones, no solo etiquetas aisladas.
- Calidad real: preparar al menos cinco extractos de 30-60 segundos con audio permitido y acordes de referencia revisados por una persona. Informar concordancia ponderada por duración, tasa de abstención y errores por tipo. Registrar dificultad/fuente de las referencias; las señales sintéticas no sustituyen estas muestras.
- Letra: medir errores y desfase de segmentos en extractos cantados en español; incluir instrumental y silencios como casos negativos. No publicar porcentajes de precisión ni tiempos de procesamiento sin mediciones.
- Si no hay corpus real validado disponible, la aplicación se identifica como experimental. Un resultado funcional en datos sintéticos no demuestra calidad de acompañamiento en canciones reales; se conserva la posibilidad de mejorar o reemplazar el motor.
- Fallos: archivo sin audio, corrupto, demasiado grande, falta de espacio, modelo ausente/incompatible, dependencia ausente y cancelación en descarga/conversión/transcripción/análisis. Las correcciones previas deben conservarse.
- Portabilidad: repetir un caso real offline y la recuperación de trabajos en Windows, Linux y macOS antes de declarar validado ese sistema. Comprobar recursos locales, ejecución sin consola en Windows y que no hay peticiones propias de inferencia/telemetría.

## Orden propuesto de construcción

1. Núcleo Rust de proyecto/trabajos y recorrido real de archivo local con FFmpeg, Whisper CPU y detector base; guardar resultados y evaluación musical temprana.
2. Interfaz Tauri con importación, progreso/cancelación, reproducción, letra/acordes sincronizados por segmento y edición persistida.
3. Entrada YouTube con ejecutables auxiliares completos y exportaciones; verificar el recorrido completo.
4. Matriz de paquetes y pruebas reales por plataforma; medir aceleración opcional e iterar la calidad con evidencia.

Se trata de un proyecto completo, no de una modificación pequeña. Estas etapas forman una entrega funcional progresiva; un esqueleto de interfaz o un detector que solo pasa muestras artificiales no constituye la aplicación terminada.

## Fuentes primarias consultadas

Consultadas el 2026-12-01; las versiones exactas se fijarán al implementar.

- [Tauri: distribución](https://v2.tauri.app/distribute/), [binarios auxiliares](https://v2.tauri.app/develop/sidecar/) y [motores WebView](https://v2.tauri.app/reference/webview-versions/).
- [Tauri: instalador Windows y opciones offline de WebView2](https://v2.tauri.app/distribute/windows-installer/).
- [whisper.cpp: plataformas, ejecución local y CPU/GPU](https://github.com/ggml-org/whisper.cpp).
- [Whisper: ficha del modelo, usos y limitaciones](https://github.com/openai/whisper/blob/main/model-card.md).
- [yt-dlp: dependencias, EJS y runtime JavaScript](https://github.com/yt-dlp/yt-dlp#dependencies).
- [RustFFT: biblioteca FFT en Rust](https://docs.rs/rustfft/latest/rustfft/).
- [Chordino/NNLS Chroma: representación y suavizado temporal](https://isophonics.net/nnls-chroma). Se consulta como antecedente; este diseño no afirma replicar su implementación.
