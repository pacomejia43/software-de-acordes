import { isTauri } from "@tauri-apps/api/core";

/** Pantalla completa real: la ventana de Tauri o, en el navegador, el elemento. */
export async function setScreenFullscreen(
  on: boolean,
  element?: HTMLElement | null,
): Promise<void> {
  try {
    if (isTauri()) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().setFullscreen(on);
    } else if (on) {
      await element?.requestFullscreen?.();
    } else if (document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // La vista ampliada de la propia página sigue funcionando.
  }
}
