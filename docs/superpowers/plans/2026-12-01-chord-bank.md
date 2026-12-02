# Banco de acordes: plan de implementación

**Objetivo:** consultar cómo tocar los acordes de guitarra desde el banco y desde cada canción.
**Arquitectura:** catálogo TypeScript independiente, dibujo SVG reutilizable y diálogo React; sin cambios al motor Rust o al formato guardado.
**Especificación:** ../specs/2026-12-01-chord-bank-design.md
**Restricciones:** interfaz sobria; totalmente local; preservar los cambios existentes en la hoja de acordes.

## Trabajo

- [x] Escribir pruebas del catálogo: acordes de la referencia, 60 identidades, equivalencias, símbolos no admitidos, notas musicales y cejillas válidas. Ejecutar y confirmar fallo antes de implementar.
- [x] Implementar `src/lib/guitarChords.ts`: tipos, catálogo, resolución estricta y acordes únicos por canción.
- [x] Implementar `ChordDiagram`, `ChordBankDialog` y `SongChordDiagrams`; añadir acceso desde App y SongWorkspace, con estilos propios.
- [x] Verificar pruebas, compilación y comportamiento real: búsqueda, variantes, apertura desde canción, foco/Escape, tamaño reducido y funcionamiento sin red. Preparar una nueva versión portable si la compilación nativa está disponible.
- [x] Registrar resultado y límites en la nota del proyecto de Obsidian.

## Revisión

Las inversiones, extensiones no incluidas y «N» no deben mostrar una digitación incorrecta. Los aliases no deben confundir mayor/menor. Las cejillas deben coincidir con los dedos y los trastes. Las canciones sin acordes y la edición manual no deben perder estado. El banco debe funcionar sin biblioteca o conexión.

## Resultado

24 pruebas frontend, cuatro de empaquetado, compilación Tauri release y ocho grupos de comprobaciones reales del portable Windows aprobados. Revisión independiente del código sin hallazgos pendientes tras corregir los nombres españoles equivalentes. La verificación nativa detectó y permitió corregir el foco inicial y el ciclo Tab en WebView2.

Evidencia: `docs/verification/chord-bank-windows.json`. Portable: `release/win32-x64-chord-bank/Mis Acordes.exe`. No se modificaron los archivos de la hoja de acordes ni los cambios Rust concurrentes.
