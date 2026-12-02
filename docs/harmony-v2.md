# Corrección del detector armónico

Referencia aportada por Rodrigo: compás de 4/4, un acorde por compás en la progresión C → Em → F → Fm; el intro usa F → Fm. La grabación está descargada en su biblioteca local. El audio no se incluye en el repositorio.

## Causa observada

El motor v1 descartaba la mayor parte de la mezcla: 145,52 de 180,44 segundos estaban etiquetados como N y había 93 intervalos de menos de 400 ms. Su puerta de confianza operaba sobre cada ventana corta, antes de integrar notas arpegiadas. El diccionario comenzaba en C2, dejando fuera fundamentales graves de bajo, y los ataques y armónicos podían dominar el chroma. El inicio no producía ningún F/Fm de duración suficiente; en la primera vuelta aparecían B y Am en lugar de Em y F.

## Cambio

`chroma-nnls-v2` conserva el reconocimiento Rust local de 24 tríadas:

- Amplía los fundamentales modelados a C1–B6 y el diccionario a doce parciales.
- Filtra ataques de banda ancha mediante medianas temporales y espectrales sobre el espectro logarítmico compacto.
- Integra siete ventanas antes de NNLS y comprime amplitudes para conservar terceras débiles frente al bajo o una nota pulsada.
- Combina evidencia de las voces con un chroma grave separado, con apoyo parcial para inversiones.
- Mantiene el acorde a través de una ventana breve de evidencia débil; el silencio real y la ambigüedad persistente siguen permitiendo N.

El motor evalúa todas las raíces mayores/menores: no contiene una regla específica de la progresión de prueba. La separación de evidencia grave y general se apoya en los principios descritos por [Mauch y Dixon, ISMIR 2010](https://webspace.eecs.qmul.ac.uk/s.e.dixon/pub/2010/Mauch-Dixon-ISMIR-2010.pdf). La documentación oficial de [NNLSChroma de Essentia](https://essentia.upf.edu/reference/std_NNLSChroma.html) explica también esta separación. Esta implementación no incorpora código de Chordino/Essentia ni un modelo o servicio remoto.

## Comprobación

Se observaron fallos antes de corregirlos: una mezcla sintética a 120 BPM con cuatro pulsos por compás, arpegios, bajo E1/F1 y batería; y la grabación local con el intro y la primera vuelta indicados por Rodrigo. Ahora ambas regresiones pasan. La regresión de la grabación comprueba el orden F, Fm, C, Em, F, Fm entre intervalos estables y al menos 10,8 segundos identificados en los primeros 12 segundos.

Para repetir la comprobación privada, convierte la fuente local a WAV mono PCM16 a 22050 Hz, define `MIS_ACORDES_TEST_SONG` con su ruta y ejecuta:

```text
cargo test -p mis-acordes-core --test chords local_recording_keeps_intro_and_first_progression -- --ignored
```

`MIS_ACORDES_TEST_CHORD_OUTPUT` permite guardar los intervalos de esa ejecución en un JSON. La prueba es optativa porque requiere una grabación que no se redistribuye. La prueba sintética y las de 24 tríadas, desafinación, ruido, monofonía y silencio se ejecutan normalmente.

## Límites

La corrección verifica el inicio y una progresión parcial de una grabación; no mide precisión sobre toda la canción ni sobre un corpus independiente. Integrar ventanas puede suavizar cambios rápidos. Los tiempos de cambio siguen siendo estimaciones del audio: no se estima automáticamente tempo, posición de pulsos o compás, ni se fuerza un acorde por compás. La identificación de séptimas y otras extensiones sigue pendiente.

Los resultados existentes no cambian hasta volver a analizar. Las revisiones y correcciones mantienen su comportamiento anterior. Esta actualización no modifica la transcripción ni necesita otra descarga de YouTube si ya existe la copia local.
