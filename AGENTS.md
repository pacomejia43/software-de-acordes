# Release de Mis Acordes

- Mantener una sola release vigente por plataforma/arquitectura. En Windows: `release/win32-x64/Mis Acordes.exe`.
- Integrar y verificar juntos los cambios de las sesiones del proyecto antes de entregar. No compilar una UI antigua para separar funcionalidades ya autorizadas de otra sesión.
- Usar `npm run desktop:release` para compilar el frontend, Rust/Tauri y actualizar esa misma carpeta. No crear carpetas de release con sufijos por funcionalidad ni volver a habilitar `--variant`.
- Si el ejecutable está abierto, pedir que se guarden los cambios y se cierre la aplicación para actualizarlo; no crear otra release como alternativa.
- Verificar la entrega integrada con las pruebas del proyecto y ambos recorridos nativos: `scripts/verify-native.mjs` y `scripts/verify-chord-bank.mjs`.

# Presentación de letra y acordes

- Para todas las canciones, mantener frases completas en un renglón con sus acordes encima de las palabras. Un cambio de acorde no inicia otro renglón; no imponer un número fijo de acordes por fila.
- Conservar saltos explícitos, estrofas, secciones y anclajes manuales. El TXT debe usar el mismo criterio que la hoja de la aplicación.
- Este estándar sustituye el anterior corte por intervalo de acorde. No confundir agrupación por frases con detección de compás musical. Referencia vigente: `docs/superpowers/specs/2026-12-01-complete-phrases.md`.
- Limpiar repeticiones de lectura con el mismo criterio en hoja, reproductor, secuencia y TXT: unir etiquetas iguales contiguas y cortes N ambiguos de hasta 500 ms entre el mismo acorde; respetar silencios, huecos y cambios reales. Mantener análisis/ediciones originales en editor y JSON. Referencia: `docs/chord-cleanup.md`.
- Escribir el acorde solo cuando cambia: no repetirlo al comenzar otra frase. Confirmaciones del mismo acorde separadas por N ambiguos reutilizan su primera etiqueta, incluso cuando la incertidumbre supera 500 ms; esos tramos largos conservan N y su duración en el reloj del reproductor. Esta regla sustituye la referencia repetida por renglón de diseños anteriores.
- Destacar una sola aparición del acorde actual y seguirla dentro de la hoja, en ambos ejes. El desplazamiento manual pausa el seguimiento; «Seguir» lo reanuda. Respetar reducción de movimiento y conservar el foco. Referencia: `docs/chord-follow.md`.

# Edición de acordes y letra

- Solo hay dos pestañas: Teleprompter y «Editar letra y acordes». El segundo del acorde es fijo; arrastrar un acorde solo cambia la sílaba (`lyric_anchor`) y la letra se alinea al segundo con `alignLyrics` (vista derivada). Los cambios de segundo se hacen en la barra del acorde seleccionado.
- El arrastre usa eventos de puntero, no HTML5 drag & drop (bloqueado por el manejador nativo de Tauri).
- La letra guardada por el usuario reemplaza a la de la app (documento e historial) y un nuevo análisis no la sobrescribe. El título se renombra con doble clic (`rename_song`, sin crear revisión).
