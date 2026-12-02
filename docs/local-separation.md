# Separación local de fuentes

La opción experimental en **Ajustes → Separar voz antes de analizar** ejecuta HTDemucs 4.1.0 en CPU antes del detector Rust. Se carga un único modelo Safetensors fijado por SHA-256 desde el disco. Python corre sin consola y con las conexiones de sockets bloqueadas; no se llama al hub ni a un instalador durante el análisis.

Flujo: FFmpeg genera la mezcla estéreo a 44,1 kHz; el auxiliar produce voz, bajo, batería y otros. Rust combina otros+bajo para el WAV armónico y la voz se convierte a 16 kHz para Whisper. El audio reproducido sigue siendo la mezcla original. La batería separada queda en caché, pero esta entrega no estima pulsos ni compás.

La copia local de Windows incluye Python standalone 3.12.13, Demucs 4.1.0, PyTorch 2.10.0 CPU y los pesos preparados. `npm run separation:prepare` reproduce la preparación explícita; las dependencias instaladas y la procedencia están en `runtime/separator/`. El empaquetador conserva sus rutas relativas. El código contempla Linux y macOS (Torch 2.2.2 en Mac Intel); la integración nativa de esta entrega se verifica en Windows.

## Recursos y recuperación

La normalización lee bloques de un segundo. La inferencia externa trabaja sobre regiones de hasta unos 70,2 segundos, alineadas con el salto interno de Demucs y con contexto a ambos lados; evita mantener la canción entera y sus cuatro pistas float en memoria. Las pistas intermedias se escriben a disco y el WAV final se exporta en bloques de un segundo con una ganancia común, preservando la relación de volumen entre bajo y acompañamiento. El test de rangos cubre una hora; la inferencia real comparada incluye un fragmento de 60 segundos que atraviesa un límite externo. No se ejecutó inferencia sobre una canción de una hora.

Antes de deserializar se crea una copia privada del modelo y se comprueba el hash de los bytes copiados. La caché incluye el hash del audio, del modelo, del auxiliar y del manifiesto del runtime. Se validan las seis pistas finales mediante sus hashes, formatos y cantidad exacta de muestras. El chequeo de hashes atiende cancelación cada 64 KiB.

Las salidas nuevas se publican solo tras una validación completa. Cancelar conserva el documento y las ediciones anteriores; temporales sin publicar se borran al cancelar o al reiniciar. El mínimo de espacio para análisis directo se comprueba por separado; la separación exige espacio adicional solo ante una caché ausente o dañada. Si falla normalmente, el servicio avisa y usa la mezcla original. Una cancelación se propaga, sin iniciar ese respaldo.

## Comparación observada

Se comparó el mismo detector `chroma-nnls-v2` sobre la mezcla, el instrumental sin voz y otros+bajo. Todos los análisis musicales y la separación fueron locales. Los tiempos siguientes son del flujo CPU sin transcribir, sobre el equipo de desarrollo y con otras comprobaciones ejecutándose; no son estimaciones universales.

| Entrada | Mezcla original | Otros+bajo con separación | Resultado |
| --- | --- | --- | --- |
| Tríadas sintéticas, 12 s | 1,6 s | 17,8 s | C, Am, F y G en ambos; coincidencia temporal sintética 96,66 % en los tres métodos |
| Grabación de referencia, 60 s | 2,7 s | 69,4 s | El método directo conserva F, Fm, C, Em, F, Fm en los primeros 12 s; ambos métodos separados pierden un F estable |
| Segunda grabación, 30 s | 2,4 s | 27,4 s | Otros+bajo reduce los intervalos de 34 a 21; sin anotación musical completa no puede afirmarse que sea más preciso |

El pico de memoria residente del auxiliar fue aproximadamente 1,28–1,34 GiB en estas muestras, medido por el sistema operativo. La cobertura de intervalos identificados y el número de cambios **no miden exactitud**. La primera grabación solo cuenta con el orden inicial confirmado por Rodrigo; no se inventaron límites temporales ni una anotación de la canción completa.

**La separación no demostró una mejora general y produjo una regresión en la referencia.** Por eso queda opcional y desactivada por defecto. No se ajustó el detector para ocultar ese resultado ni se codificó una regla para esa canción. El siguiente avance de precisión requiere más referencias anotadas y evaluar la combinación de evidencias originales/separadas.

Pasaron 29 pruebas frontend, 35 Rust, cinco de empaquetado, nueve del auxiliar Python y tres integraciones reales de separación. El ejecutable portable Windows pasó 25 comprobaciones nativas y ocho del banco de guitarra, incluyendo Whisper desde voz aislada, reutilización, cancelación y forma de onda idéntica a la mezcla original.

Evidencia numérica: `docs/verification/local-separation-comparison.json`; contratos y runtime: `local-separation-runtime.json`; aplicación: `local-separation-windows.json`. El resumen y SHA-256 de la única release están en `integrated-release.json`. Las pistas de las grabaciones y la biblioteca de prueba permanecen en directorios ignorados por Git; no se incluyen en el repositorio. Las condiciones de código y pesos se distinguen en `THIRD_PARTY.md`.
