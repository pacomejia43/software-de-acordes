# Seguimiento del acorde actual

Rodrigo pidió que la hoja desplace el scroll hasta el acorde que suena y que se vea claramente cuál es. El seguimiento usa el reloj existente del audio local y los intervalos de lectura limpios, sin cambiar el análisis, la letra ni las correcciones guardadas.

Se destaca una sola aparición del acorde con fondo azul sólido, texto blanco y peso 600 de IBM Plex Mono empaquetado localmente. Rodrigo aclaró que un acorde persistente solo se escribe cuando cambia, sin repetirlo por frase: el seguimiento mantiene su posición original. Si se confirma el mismo acorde después de un tramo incierto largo, vuelve a destacar esa misma etiqueta; durante el tramo N no marca un acorde confirmado. Los cambios dentro de una misma palabra se marcan individualmente. Los pasajes instrumentales reciben el mismo énfasis y las pausas no marcan un acorde.

**Seguir** empieza activado al abrir una canción. La hoja revela el acorde cuando sale de una zona cómoda de lectura, con desplazamiento vertical y horizontal en frases largas. Se mueve solo el contenedor de letra, sin desplazar el reproductor ni cambiar el foco del teclado. Volver hacia atrás en el audio también devuelve la hoja a la posición correspondiente. La ventana y el tamaño de letra pueden cambiar sin perder la posición actual.

La rueda, los gestos táctiles, el arrastre de la barra y las teclas de desplazamiento pausan el seguimiento para permitir leer otra parte. El acorde sigue marcado según el audio. Pulsar **Seguir** vuelve al acorde y reanuda el desplazamiento, incluso con la reproducción pausada. Desactivar el botón también detiene un desplazamiento automático en curso. Se respeta la preferencia del sistema de reducir movimiento.

Pruebas: aparición única del acorde sostenido, cambios en una palabra, instrumentales, silencio, límites del scroll y retorno al principio; aplicación real con veinte frases, una fila de cuarenta palabras, rueda/teclado y reanudación, contraste del marcador, reducción de movimiento y reproducción real pasando de C a Em.

Verificación inicial en la única release Windows el 1 de diciembre de 2026: 48 pruebas frontend, 37 Rust, cinco de empaquetado, 28 comprobaciones nativas y ocho del banco de acordes. Las capturas `12-follow-vertical.png` y `13-follow-horizontal.png` del recorrido nativo se revisaron visualmente. Los ensayos usan una biblioteca aislada. No se modificó la biblioteca del usuario ni se reanalizaron sus canciones.

Evidencia: [recorrido nativo](verification/chord-follow-windows.json), [banco de acordes](verification/chord-follow-bank-windows.json) e [identidad de la release integrada](verification/integrated-release.json). Las comprobaciones nativas se ejecutaron en Windows; Linux y macOS no se ejecutaron en este equipo.

La regla posterior de escribir solo cambios de acorde volvió a validarse con 60 pruebas frontend, 39 Rust y 29 + ocho comprobaciones nativas. Incluye el regreso del marcador a un mismo Fm tras 1486 ms de incertidumbre, sin duplicarlo en otra frase. Evidencia vigente en [single-chord-cues-windows.json](verification/single-chord-cues-windows.json).
