import { native } from '../native';
const d = document as any, r = document.documentElement as any;
export const isFull = () => native || !!(d.fullscreenElement || d.webkitFullscreenElement) || matchMedia('(display-mode: fullscreen)').matches || (navigator as any).standalone === true;
export const canFull = () => !native && !!(r.requestFullscreen || r.webkitRequestFullscreen) && (d.fullscreenEnabled ?? d.webkitFullscreenEnabled ?? true) !== false;
export async function goFull(): Promise<boolean> {
  if (isFull()) return true; if (!canFull()) return false;
  try { await (r.requestFullscreen ? r.requestFullscreen({ navigationUI: 'hide' }) : r.webkitRequestFullscreen()); } catch { return false; }
  try { await (navigator as any).keyboard?.lock?.(); } catch {} try { await (screen.orientation as any)?.lock?.('landscape'); } catch {} return true;
}
export async function toggleFull(): Promise<boolean> { if (d.fullscreenElement || d.webkitFullscreenElement) { try { await (d.exitFullscreen?.() ?? d.webkitExitFullscreen?.()); } catch {} return true; } return goFull(); }
export const ICON = (on: boolean) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square">${on ? '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>' : '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'}</svg>`;
