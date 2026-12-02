# Separación local antes de detectar acordes

Rodrigo autorizó implementar y probar la propuesta de separar voz, bajo, batería y acompañamiento con Demucs local. Rust conserva la coordinación, cancelación, biblioteca y detector de tríadas. Python/PyTorch se ejecuta como auxiliar sin consola y sin red. Las rutas del runtime son relativas al paquete; no se exige instalar Python al usuario de la release preparada.

La opción «Separar voz» se configura en Ajustes. Se conserva el modo directo y se hace explícito el coste de tiempo. La opción permanece desactivada por defecto hasta evaluar más canciones; la release incluye las herramientas y el modelo preparados localmente para poder activarla. Al separar, el detector usa acompañamiento sin batería y bajo; Whisper usa la voz. El audio reproducido sigue siendo la mezcla original.

El auxiliar solo carga el modelo fijo `htdemucs` desde archivos locales comprobados por SHA-256; prohíbe conexiones de red durante la inferencia. No se ejecutan descargas ni instalación en un análisis. Herramienta y pesos ausentes/corruptos producen un aviso y permiten análisis directo. Cancelar aborta, conserva resultados anteriores y no publica una caché parcial.

Las cuatro pistas y dos mezclas derivadas se guardan en una caché por hash del audio, del modelo, del auxiliar y del manifiesto del runtime. Se validan formato, duración, rutas y hashes antes de reutilizarla, con cancelación entre bloques de lectura. Un cambio de fuente/modelo o corrupción regenera la separación. El resultado guarda método, modelo, caché, recursos medidos y procedencia del audio de acordes/letra en el JSON.

La normalización, la inferencia externa y la exportación trabajan en bloques acotados, con pistas float intermedias en disco. El modelo se deserializa desde una copia privada cuyos bytes se verificaron durante la copia. El espacio adicional se comprueba solo cuando la caché necesita generarse; si no cabe, se conserva la posibilidad de análisis directo.

La preparación del entorno y descarga explícita del modelo viven en un script separado, con versiones fijadas y manifiesto. No se incorporan pesos al repositorio. Los avisos de terceros distinguen licencia del código y del modelo. La preparación local no autoriza publicación pública de pesos con condiciones sin aclarar.

Pruebas: formato y settings antiguos; fallo/ausencia/corrupción; red bloqueada; salida alineada; caché y cancelación real; comparación del mismo detector sobre mezcla, instrumental y acompañamiento+bajo. La única referencia musical real anotada disponible es el intro y primera vuelta aportados por Rodrigo; las demás comparaciones no se presentarán como precisión medida. No se implementa detección de compás ni extensiones de acordes en esta tarea.

Mantener frases completas, banco de guitarra, títulos de YouTube y una sola release `release/win32-x64/Mis Acordes.exe`. Validar frontend, Rust, empaquetado y ambos recorridos nativos.
