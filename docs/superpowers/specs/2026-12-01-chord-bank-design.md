# Banco de acordes de guitarra

Referencia: imagen proporcionada por Rodrigo, con diagramas verticales de seis cuerdas, posiciones, dedos y cejillas. Se integra en la aplicación Tauri/React existente y conserva su interfaz de escritorio sencilla.

## Alcance

- Banco local disponible desde «Acordes», incluso sin canciones.
- Afinación estándar Mi–La–Re–Sol–Si–Mi; sexta cuerda a la izquierda.
- 60 acordes: doce fundamentales × mayor, menor, séptima, séptima mayor y séptima menor. Varias posiciones por acorde, incluidos los acordes abiertos habituales.
- Diagramas SVG propios con cejuela, traste inicial, puntos, cejillas, ○ para cuerdas al aire, × para cuerdas apagadas y números de dedos debajo.
- Búsqueda por cifrado americano o nombres españoles y equivalencias de sostenidos/bemoles. Un símbolo no admitido se indica como «Sin diagrama»; nunca se aproxima a otro acorde.
- Fila plegable de los acordes únicos de la canción, en orden de aparición; seleccionar uno abre su ficha. Se respetan las correcciones manuales y la navegación existente por la letra. Al integrar la release única comienza plegada para conservar el espacio principal de la letra.
- Ficha ampliada con posiciones y leyenda. Diálogo con foco contenido, Escape y retorno al control original.

## Enfoque

SVG y datos TypeScript locales: escalables, accesibles y sin dependencias ni peticiones de red. Las imágenes estáticas duplicarían datos y dificultarían las variantes; un servicio externo contradiría el uso sin conexión. No se añade editor de digitaciones, otros instrumentos ni reproducción sintetizada.

Se verifican todas las posiciones mediante sus notas reales en afinación estándar, además de pruebas de símbolos no admitidos, cejillas y deduplicación. Referencias de consulta: [Fender Cmaj7](https://www.fender.com/articles/chords/how-to-play-cmaj7-guitar-chord), [Fender Fm](https://www.fender.com/articles/chords/how-to-play-an-f-minor-guitar-chord).
