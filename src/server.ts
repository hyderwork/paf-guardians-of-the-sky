import { native } from './native';

/** The game server: rooms and the voices that say player names. The copy on Vercel and a developer's machine have it next to the page; GitHub Pages and the phone app use the one on Vercel. */
export const HOST = 'https://guardians-of-the-sky.vercel.app/', here = !native && (/\.vercel\.app$/.test(location.hostname) || /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname));
const at = (p: string) => (here ? new URL(p, location.href.replace(/[?#].*$/, '')).href : HOST + p);
export const WS_URL: string = (import.meta as any).env?.VITE_WS_URL || at('api/ws').replace(/^http/, 'ws');
export const SAY: string = at('api/say');
