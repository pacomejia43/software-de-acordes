# Siete herramientas locales de práctica

Alcance autorizado el 2 de diciembre de 2026: bucle A–B, guía transpuesta y cejilla, BPM/metrónomo, mezcla de cuatro pistas, revisión asistida, secciones y PDF/ChordPro. Diseño: [spec](../superpowers/specs/2026-12-02-practice-suite.md); ejecución: [plan](../superpowers/plans/2026-12-02-practice-suite.md).

## Comportamiento

El panel Herramientas empieza plegado, con seis pestañas y una sola vista de controles visible. La hoja conserva las frases completas, las etiquetas solo cuando cambia el acorde, los diagramas al pasar el cursor y el seguimiento del acorde actual.

La práctica se guarda explícitamente por canción, con un contador separado del historial de letra/acordes. Las guías muestran transposición menos cejilla; el audio, el editor y el JSON conservan su contenido original. Preparar cuatro pistas reutiliza Demucs local sin transcribir ni reemplazar el análisis. El mezclador reproduce WAV en streaming y usa el original como reloj. Una interrupción devuelve la reproducción al original.

La revisión usa un bucle temporal, separado del A–B guardado, y guarda las correcciones como ediciones manuales. Los marcadores no parten frases. El BPM se estima sobre hasta 120 segundos con memoria acotada y puede abstenerse; el compás se elige manualmente. PDF incorpora fuentes locales, paginación y Unicode; ChordPro conserva posiciones y protege metacaracteres.

## Decisiones de integración

Estas decisiones se tomaron dentro del alcance autorizado:

1. Integrar en el checkout existente y en la misma release. El coste de una separación incorrecta sería entregar una UI antigua; los archivos compartidos se coordinaron y revisaron juntos.
2. Adaptar las herramientas de los skills a PowerShell sin perfiles ni ventanas. No se ejecutaron sus ejemplos Bash; las mismas operaciones se realizaron con herramientas nativas.
3. Delegar por archivos a implementadores independientes y reservar la integración al coordinador. El riesgo de contratos incompatibles se cubrió con interfaces escritas, revisiones y recorridos nativos.
4. Exigir Guardar práctica antes de exportar; preparar pistas y analizar no guardan cambios pendientes. Requiere una acción explícita adicional y evita persistir cambios solo por probar un control.
5. Distribuir los avisos completos de las fuentes en THIRD_PARTY.md usando el empaquetador existente. Aumenta el documento de avisos; las fuentes y sus licencias también están en el repositorio.
6. Mantener practice_revision independiente del contenido. El historial de acordes no restaura tono, bucles o secciones; el guardado y la combinación de respuestas protegen esos datos por separado.

## Verificación

La misma release `release/win32-x64/Mis Acordes.exe` se actualizó con `npm run desktop:release` tras el cierre confirmado por Rodrigo. [integrated-release.json](integrated-release.json) registra su SHA y la evidencia final. No se creó otra release.

Pasaron de nuevo 116 pruebas frontend, 59 Rust y cinco de empaquetado. Los tres recorridos sobre el ejecutable canónico con `MIS_ACORDES_VERIFY_BUNDLED=1` aprobaron 37 comprobaciones generales, 11 del banco y 16 de práctica: [aplicación](practice-release-windows.json), [banco](practice-release-bank-windows.json), [herramientas](practice-release-tools-windows.json). Incluyen la resolución del runtime y modelo desde fuera del proyecto, reproducción real, Demucs, caché y cancelación, guardado/reapertura y cierre nativo. No se observaron errores JavaScript ni solicitudes externas.

La implementación también pasó 13 pruebas enfocadas con Demucs real. Las tres observaciones de la revisión final se corrigieron y su re-revisión quedó aprobada. El registro [practice-candidate.json](practice-candidate.json) conserva la evidencia anterior e identifica la entrega que lo sustituye.

Las comprobaciones se ejecutan en bibliotecas aisladas; no cambian la biblioteca real. Los diálogos del sistema de selección y guardado se prueban mediante las rutas IPC nativas. El cierre de ventana y la reproducción se ejercitan en la aplicación real.

Las pruebas de PDF incluyen una guía nativa y un documento de tres páginas con Unicode, palabras largas y saltos. Se renderizaron e inspeccionaron las páginas. La importación con ChordPro oficial comprobó cifrados, aliases y corchetes literales.

La validación nativa corresponde a Windows. Linux y macOS conservan el código multiplataforma, sin certificación por ejecución en este equipo. No se midió una hora completa de reproducción con cuatro pistas. Esta entrega no cambia la precisión del detector ni demuestra que separar fuentes mejore todas las canciones; la separación para análisis sigue opcional y desactivada inicialmente.
