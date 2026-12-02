/**
 * Tamanho do texto e da interface (REQUISITOS_DESKTOP.md §9: tipografia escalável).
 * Usa o zoom nativo do WebView, que aumenta texto e controles juntos sem cortar
 * o layout. O nível fica salvo entre sessões.
 */
import { getCurrentWebview } from '@tauri-apps/api/webview';

const STORAGE_KEY = 'meetily.zoom';
export const ZOOM_LEVELS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.25];
const DEFAULT_ZOOM = 1;

export function readZoom(): number {
  if (typeof localStorage === 'undefined') return DEFAULT_ZOOM;
  const value = Number(localStorage.getItem(STORAGE_KEY));
  return ZOOM_LEVELS.includes(value) ? value : DEFAULT_ZOOM;
}

/** Próximo nível na direção pedida (+1 aumenta, -1 diminui), sem sair da lista. */
export function stepZoom(current: number, direction: 1 | -1): number {
  const index = ZOOM_LEVELS.indexOf(current);
  const base = index === -1 ? ZOOM_LEVELS.indexOf(DEFAULT_ZOOM) : index;
  const next = Math.min(ZOOM_LEVELS.length - 1, Math.max(0, base + direction));
  return ZOOM_LEVELS[next];
}

export async function applyZoom(level: number): Promise<void> {
  try {
    localStorage.setItem(STORAGE_KEY, String(level));
    await getCurrentWebview().setZoom(level);
  } catch (error) {
    // Fora do Tauri (testes, navegador) não há WebView nativo.
    console.warn('[Zoom] Não foi possível aplicar o zoom:', error);
  }
}

export const zoomIn = () => applyZoom(stepZoom(readZoom(), 1));
export const zoomOut = () => applyZoom(stepZoom(readZoom(), -1));
export const zoomReset = () => applyZoom(DEFAULT_ZOOM);
