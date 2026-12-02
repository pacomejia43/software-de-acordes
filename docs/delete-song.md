# Eliminar una canción

La papelera «Eliminar canción» aparece en las acciones de la canción abierta, también si aún no se analizó. Abre una confirmación con su título, qué se borra y aviso de cambios sin guardar. Cancelar y Escape no modifican nada. La confirmación empieza enfocada en Cancelar y mantiene el foco dentro del diálogo.

Al confirmar se detiene y libera el audio antes de pedir la eliminación a Rust. Se retiran la entrada SQLite, sus revisiones y la carpeta administrada de la canción. El archivo original seleccionado, otras canciones, modelos y cachés compartidas permanecen intactos. La lista y la selección se actualizan; eliminar la última vuelve al estado vacío. Un error conserva el diálogo y las ediciones para poder cancelar o reintentar.

Rust valida el UUID, la revisión esperada y las rutas resueltas dentro de la biblioteca. Rechaza enlaces de carpeta fuera de ella y la canción cuyo análisis sigue activo, incluso si se llama directamente al IPC. La reserva de trabajos y la eliminación comparten el bloqueo del servicio para impedir que un análisis arranque durante el borrado.

La carpeta se aparta a una ruta única dentro de la biblioteca antes de confirmar la transacción del catálogo. Un fallo al moverla revierte la transacción; un fallo de commit intenta devolverla. Tras el commit se borran los archivos apartados. Si otro proceso impide esta limpieza final, la canción ya no aparece y se comunica la ruta pendiente mediante un aviso, sin informar una limpieza completa.

Verificado en Windows el 2 de diciembre de 2026: 60 pruebas frontend, 45 Rust y cinco de empaquetado; 35 comprobaciones nativas y ocho del banco sobre la única release. Las seis pruebas nuevas de Rust cubren eliminación/reapertura, historial, original y otra canción intactos, revisión desactualizada, UUID inválido, archivos ausentes, bloqueo de análisis, archivos bloqueados y fallo real de commit con devolución de carpeta/revisiones.

El recorrido nativo confirma cancelación por botón/Escape, foco inicial y ciclo Tab, cambios sin guardar preservados al cancelar o fallar, rechazo de revisión antigua, borrado mientras se reproduce audio, persistencia después de recargar, estado vacío y rechazo de una junction fuera de la biblioteca. También comprueba que borrar una carpeta con una junction interna no elimine su destino externo. Capturas `15-delete-confirmation.png` y `16-deleted-last-song.png` revisadas visualmente.

Evidencia: [recorrido nativo](verification/delete-song-windows.json), [banco de acordes](verification/delete-song-bank-windows.json) e [identidad de la release integrada](verification/integrated-release.json). Se usó una biblioteca aislada: no se borraron canciones del usuario. Linux y macOS no se ejecutaron en este equipo.
