# Acordes sin repeticiones redundantes

Rodrigo pidió limpiar `C C Em` sobre «Está» y conservar la lectura «Está sola como ayer» con C, Em, F, Fm y el retorno a C. La causa comprobada en su biblioteca fue `C → N ambiguo de 465 ms → C`: al ocultar N, la hoja mostraba dos C seguidos. No se modifica la biblioteca real para resolverlo.

Rodrigo encontró además `Fm` sobre «el» y otro `Fm` sobre «cariño», en «Amor, es tan corto el cariño». La biblioteca, consultada en modo lectura, tenía un N ambiguo de 1486 ms entre ambas confirmaciones (107322–108808 ms), mayor que el límite anterior. Aclaró que una nota persistente se sobreentiende hasta la siguiente y no debe reescribirse por frase.

La misma regla de lectura se aplica a todas las canciones, la hoja, la secuencia, los pasajes instrumentales y el TXT:

- Unir intervalos contiguos con la misma etiqueta de acorde.
- Unir dos intervalos del mismo acorde separados únicamente por una cadena contigua de N ambiguos cuya duración total no supera 500 ms.
- Escribir una sola etiqueta para confirmaciones del mismo acorde a través de una cadena contigua de N ambiguos, sin límite de duración para esta supresión visual. El N largo y sus tiempos siguen en el reloj del reproductor: no se extiende un acorde confirmado sobre esa incertidumbre.
- Conservar silencios, descansos manuales, huecos sin anotación y cambios a otro acorde como límites de esa continuidad. C → Em → C mantiene el último C.
- No añadir una referencia al acorde sostenido al iniciar una nueva frase. Solo se escribe al cambiar. La letra sigue en frases completas y se mantienen sus saltos explícitos.

La normalización temporal anterior de interrupciones breves conserva su límite de 500 ms. Encima se calcula un mapa de intervalos a su primera etiqueta: permite que una confirmación posterior destaque y siga la posición original, sin modificar duraciones ni inventar evidencia en un N largo. Se conserva el anclaje de la primera etiqueta de cada cambio. El editor y el JSON completo mantienen los intervalos, puntuaciones y anclajes originales; no se retoca el motor de reconocimiento.

La transformación temporal es idempotente y el mapa visual no modifica los datos de entrada. Rust y TypeScript comparten `fixtures/chord-cleanup-cases.json` y `fixtures/chord-cue-cases.json`, incluyendo pausas, huecos dentro de cadenas ambiguas, incertidumbre prolongada, mayor/menor y retornos reales. `fixtures/clean-chords.json` y `fixtures/repeated-fm.json` reproducen ambos casos con tiempos relativos. También se comprueba que una canción instrumental muestre un solo Fm.

Se aplica al abrir canciones ya guardadas, sin reanalizar. Mantiene el análisis local, la separación opcional, el banco de guitarra y la única release vigente.

La regresión nativa comprueba una sola etiqueta Fm en hoja y secuencia, sin repetición en la siguiente frase; ningún acorde confirmado durante el N de 1486 ms; el mismo Fm destacado antes y después de la incertidumbre; TXT idéntico y ocho intervalos originales intactos. La verificación inicial se conserva en `clean-chords-windows.json`; la evidencia vigente se referencia desde `docs/verification/integrated-release.json`.

Verificación vigente: 60 pruebas frontend, 39 Rust, cinco de empaquetado, 29 comprobaciones nativas y ocho del banco. Se revisó visualmente `14-single-fm.png`. Resultados: [aplicación](verification/single-chord-cues-windows.json) y [banco](verification/single-chord-cues-bank-windows.json), sobre el mismo ejecutable Windows; no se ejecutaron Linux ni macOS en este equipo.
