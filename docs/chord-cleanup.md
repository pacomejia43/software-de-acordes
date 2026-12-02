# Acordes sin repeticiones redundantes

Rodrigo pidió limpiar `C C Em` sobre «Está» y conservar la lectura «Está sola como ayer» con C, Em, F, Fm y el retorno a C. La causa comprobada en su biblioteca fue `C → N ambiguo de 465 ms → C`: al ocultar N, la hoja mostraba dos C seguidos. No se modifica la biblioteca real para resolverlo.

La misma regla de lectura se aplica a todas las canciones, al reproductor, la hoja, la secuencia, los pasajes instrumentales y el TXT:

- Unir intervalos contiguos con la misma etiqueta de acorde.
- Unir dos intervalos del mismo acorde separados únicamente por una cadena contigua de N ambiguos cuya duración total no supera 500 ms.
- Conservar silencios, descansos manuales, huecos sin anotación, incertidumbres más largas y cambios a otro acorde. C → Em → C mantiene el último C.
- Conservar una referencia al acorde sostenido al iniciar una nueva frase. La letra sigue en frases completas y se mantienen sus saltos explícitos.

Las duraciones de la vista se amplían a través de la interrupción breve, de modo que el resaltado y los saltos del reproductor siguen siendo coherentes. Se conserva el primer anclaje explícito del grupo. El editor y el JSON completo mantienen los intervalos, puntuaciones y anclajes originales; la limpieza no convierte una similitud en certeza ni retoca el motor de reconocimiento.

La transformación es idempotente y no modifica los datos de entrada. Rust y TypeScript comparten los mismos casos de prueba, incluyendo pausas, huecos, varios N consecutivos y un retorno al mismo acorde. `fixtures/clean-chords.json` reproduce el caso aportado con tiempos relativos; `fixtures/chord-cleanup-cases.json` define los límites generales.

Se aplica al abrir canciones ya guardadas, sin reanalizar. Mantiene el análisis local, la separación opcional, el banco de guitarra y la única release vigente.

Verificación: 41 pruebas frontend, 37 Rust y cinco de empaquetado; 26 comprobaciones nativas y ocho del banco sobre el mismo ejecutable. La prueba de la app comprueba un solo C sobre «Está», C activo durante el hueco ambiguo, el C final conservado, la secuencia sin duplicación, el TXT idéntico y los ocho intervalos originales todavía intactos. Se revisó la captura `11-clean-chords.png`. Evidencia y SHA-256 en `docs/verification/integrated-release.json`, `clean-chords-windows.json` y `clean-chords-bank-windows.json`.
