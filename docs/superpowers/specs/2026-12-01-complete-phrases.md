# Frases completas como formato estándar

Rodrigo confirmó que «California en tu piel» debe ocupar un solo renglón con Em, F, Fm y C encima de sus palabras. El comportamiento debe aplicarse a todas las canciones, sin reglas por título ni número fijo de acordes. Este requisito sustituye el corte por intervalo armónico documentado en `2026-12-01-chord-rows.md`.

La unidad de lectura es la frase guardada por la transcripción, con todos sus cambios de acorde. Los saltos explícitos dentro del texto, las líneas vacías y los encabezados de secciones mantienen su separación. Ningún cambio de acorde divide ni duplica una palabra. Las frases largas siguen en una sola fila y desplazan horizontalmente dentro de la hoja.

Para transcripciones fragmentadas, se unen segmentos consecutivos de hasta dos palabras cuando la separación entre sus tiempos es de 0 a 500 ms, la cadena resultante dura como máximo 12 segundos y tiene como máximo 80 caracteres Unicode. Un cierre de frase (`.`, `!`, `?`, `…`), una sección o un salto explícito detiene la unión. Es una regla conservadora de presentación; no estima semánticamente todas las frases ni mide límites de compás. La segmentación de Whisper puede requerir corrección en el editor.

Los tiempos de las palabras y los anclajes manuales determinan las posiciones de los acordes. Rodrigo aclaró después que un acorde sostenido se sobreentiende hasta el siguiente cambio: no se repite al comenzar otra frase. Confirmaciones del mismo acorde a través de incertidumbre tampoco generan otra etiqueta; ver `docs/chord-cleanup.md`. Cada palabra conserva su índice de segmento y carácter original para no invalidar anclajes.

React y la exportación TXT en Rust usan el mismo criterio y fixtures compartidos. Se aplica inmediatamente a canciones nuevas y existentes sin reanalizar, migrar ni alterar la biblioteca. La detección armónica, las descargas con título, el banco de guitarra y la transcripción local permanecen integrados en la única release.

Validación realizada: tres, cuatro y cinco cambios por frase; varios cambios dentro de una palabra; segmentos completos y fragmentados; anclajes manuales y tiempos ausentes; estrofas, pausas y saltos explícitos; continuidad entre frases; fila larga en 1024 × 768; TXT y aplicación Tauri real. Pasaron 29 pruebas frontend, 29 Rust, cinco de empaquetado y 22 + ocho comprobaciones nativas sobre el mismo ejecutable. Se revisaron las capturas de la frase de cuatro cambios y de la hoja con estrofa/CORO. Evidencia y SHA-256 vigentes en `docs/verification/integrated-release.json`.
