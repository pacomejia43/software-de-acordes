# Renglones según los tramos de acordes

Solicitud de Rodrigo: dividir la letra para facilitar su lectura al tocar; las palabras desde el inicio de un acorde hasta su fin deben permanecer en el mismo renglón. En su canción de referencia hay un acorde por compás de 4/4.

Aplicar sobre la hoja simple existente: una fila por intervalo de acorde, reuniendo palabras aunque Whisper las haya separado en varias frases y cortando una frase cuando cambia el acorde. Usar tiempos por palabra y posiciones manuales; si faltan tiempos, estimarlos dentro del segmento. No cortar palabras. Los cambios dentro de una misma palabra conservan sus etiquetas sobre ella. Las estrofas vacías y los rótulos siguen separados. La letra sin acordes conserva sus frases.

El inicio de cada fila mantiene el acorde azul encima de la palabra correspondiente. Una fila musical no se parte al estrechar la ventana: el desplazamiento horizontal queda dentro de la hoja. El seguimiento de reproducción resalta la fila correspondiente. Exportar TXT con las mismas agrupaciones. El acomodo es derivado y conserva texto, tiempos y anclajes guardados sin migración ni nuevo análisis.

La referencia habla de compases; esta entrega agrupa por intervalos de acordes existentes. No calcula tempo/pulsos ni inventa límites de compás cuando un mismo acorde dura varios. La nueva solicitud reemplaza la presentación anterior de varios cambios dentro de una frase de Whisper.

Implementación: pruebas de agrupación y exportación antes del cambio; transformar palabras y límites en TypeScript/Rust con casos compartidos, adaptar CSS/seguimiento y comprobar el ejecutable Windows real, incluido un renglón largo en ventana compacta.
