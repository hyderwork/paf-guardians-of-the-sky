/** Line icons drawn for this game. One weight, round ends, 24 unit grid. */
const P: Record<string, string> = {
  gun: '<circle cx="12" cy="12" r="6.2"/><path d="M12 2.8v5M12 16.2v5M2.8 12h5M16.2 12h5"/><circle cx="12" cy="12" r=".7" fill="currentColor"/>',
  missile: '<path d="M19.6 4.4c-3.6-.4-6.2.7-8.3 2.8l-5 5 5.5 5.5 5-5c2.1-2.1 3.2-4.7 2.8-8.3z"/><path d="M8.6 9.9 5 10.3 3 12.6l3.3.6M14.1 15.4l-.4 3.6-2.3 2-.6-3.3M6.2 17.8 3.4 20.6"/>',
  flare: '<path d="M12 2.8v4M12 17.2v4M2.8 12h4M17.2 12h4M5.5 5.5l2.7 2.7M15.8 15.8l2.7 2.7M18.5 5.5l-2.7 2.7M8.2 15.8l-2.7 2.7"/><circle cx="12" cy="12" r="2.3"/>',
  roll: '<path d="M4.2 13.5A7.9 7.9 0 1 1 8 18.8"/><path d="M3 9.6l1.2 4 4-1.2M9.3 12h5.4M12 9.9v3.7"/>',
  flip: '<path d="M7 20V9.5a5 5 0 0 1 10 0V14"/><path d="M13.4 11l3.6 3.6L20.6 11"/>',
  reload: '<path d="M19.8 12a7.8 7.8 0 1 1-2.5-5.7"/><path d="M20 3v4.2h-4.2"/><path d="M12 8.5v7M9.6 10.9 12 8.5l2.4 2.4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20.5c.6-4.2 3.7-6.3 8-6.3s7.4 2.1 8 6.3"/>',
  menu: '<path d="M4.5 7.5h15M4.5 12h15M4.5 16.5h15"/>',
  cam: '<rect x="3" y="7" width="12.5" height="10" rx="2.5"/><path d="M15.5 11l5-2.8v7.6l-5-2.8"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  score: '<path d="M5 20v-7M12 20V4.5M19 20v-10"/>',
  center: '<circle cx="12" cy="12" r="2.2"/><path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M20 9V5.5A1.5 1.5 0 0 0 18.5 4H15M4 15v3.5A1.5 1.5 0 0 0 5.5 20H9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15"/>',
  brake: '<path d="M12 4v10M7.5 9.8 12 14.2l4.5-4.4M5 19.5h14"/>',
  gear: '<path d="M12 3v9M8 6.5h8"/><circle cx="12" cy="16.5" r="4.2"/><circle cx="12" cy="16.5" r=".8" fill="currentColor"/>',
  flap: '<path d="M3 9.5c5-2.5 10-2 13 .5"/><path d="M16 10l4.5 6M3 9.5c3 1.8 8 2 13 .5"/>',
  yawl: '<path d="M19 17c0-6-4-9-12-9"/><path d="M10.5 4 6.5 8l4 4"/>', yawr: '<path d="M5 17c0-6 4-9 12-9"/><path d="M13.5 4l4 4-4 4"/>',
  duel: '<path d="M2.5 12h7M6 8l4 4-4 4M21.5 12h-7M18 8l-4 4 4 4"/><path d="M12 4v2.5M12 17.5V20"/>',
  team: '<circle cx="8" cy="8.5" r="3"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M2.5 19c.4-3.6 2.6-5.4 5.5-5.4s5.1 1.8 5.5 5.4M16 14.6c2.9-.2 4.9 1.3 5.4 4.4"/>',
  join: '<path d="M13.5 4H18a1.8 1.8 0 0 1 1.8 1.8v12.4A1.8 1.8 0 0 1 18 20h-4.5M4 12h10.5M10.8 8l4 4-4 4"/>',
  solo: '<circle cx="12" cy="12" r="8.3"/><circle cx="12" cy="12" r="3.6"/><path d="M12 1.8v4M12 18.2v4M1.8 12h4M18.2 12h4"/>',
  free: '<path d="M2.5 17.5c3.5 0 5-2.6 7.5-6.5S15.5 5 21.5 5"/><path d="M17 2.5 21.5 5l-3 4M3 21.5h18"/>',
  jet: '<path d="M12 2.5c1.1 1.4 1.5 3 1.5 5.2l7 6.3v2l-7-2v4l2.3 1.9v1.4L12 20.3l-3.8 1v-1.4L10.5 18v-4l-7 2v-2l7-6.3c0-2.2.4-3.8 1.5-5.2z"/>',
  pad: '<path d="M7.5 6.5h9c2.6 0 4 1.8 4.6 5l.7 4.2c.4 2.6-2.6 3.7-4 1.6l-1.5-2.3H7.7l-1.5 2.3c-1.4 2.1-4.4 1-4-1.6l.7-4.2c.6-3.2 2-5 4.6-5z"/><path d="M8 9.3v3M6.5 10.8h3"/><circle cx="16" cy="10.8" r="1" fill="currentColor"/>',
  help: '<circle cx="12" cy="12" r="8.8"/><path d="M9.5 9.6a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.2 1-1.2 1.9"/><circle cx="12" cy="16.6" r=".6" fill="currentColor"/>',
  set: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  get: '<path d="M12 3.5v11M7.4 10.2 12 14.8l4.6-4.6M4.5 19.8h15"/>',
  info: '<circle cx="12" cy="12" r="8.8"/><path d="M12 11v5.5"/><circle cx="12" cy="7.7" r=".6" fill="currentColor"/>',
};
export const icon = (n: string, z = 24) => `<svg viewBox="0 0 24 24" width="${z}" height="${z}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] ?? ''}</svg>`;
/** a light tap in the hand, where the phone allows it */
export const tap = (ms = 8) => { try { navigator.vibrate?.(ms); } catch {} };
