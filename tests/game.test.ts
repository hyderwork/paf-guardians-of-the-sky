import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTerrain } from '../server/terrain-node.js';
import { F, Input, clonePlane, newPlane, packPlane, step, unpackPlane } from '../shared/flight.js';
import { len, qheading, rot, sub } from '../shared/math.js';
import { Room } from '../shared/room.js';
import { RoomHost } from '../shared/host.js';
import { BASE } from '../shared/terrain.js';
import { cleanName, cleanSettings } from '../shared/protocol.js';

const T = loadTerrain(), I = (o: Partial<Input> = {}): Input => ({ seq: 0, p: 0, r: 0, y: 0, t: 75, f: 0, m: 1, ...o });

test('terrain wraps and the runway is level', () => { assert.ok(Math.abs(T.raw(100, 200) - T.raw(100 + T.size, 200 - T.size)) < 0.01); for (let z = -BASE.half; z <= BASE.half; z += 100) assert.ok(Math.abs(T.raw(0, z) - BASE.alt) < 0.3, `z ${z}`); });
test('level flight holds about 1 g', () => { const s = newPlane([0, 4000, 0], qheading(0), 210); for (let i = 0; i < 600; i++) step(s, I(), T); assert.ok(Math.abs(s.g - 1) < 0.1); assert.ok(len(s.v) > 180 && len(s.v) < 300); });
test('takes off from the runway', () => { const s = newPlane([0, BASE.alt + 1.92, 1330], qheading(0), 0, true); let up = false; for (let i = 0; i < 60 * 30 && !up; i++) { const r = step(s, I({ t: 100, f: F.AB | F.GEAR, p: len(s.v) > 80 ? 50 : 0 }), T); assert.notEqual(r?.kind, 'crash'); up = !s.ground && s.p[1] > BASE.alt + 30; } assert.ok(up); assert.ok(s.p[2] > -BASE.half); });
test('stall drops the nose and recovers', () => { const s = newPlane([0, 7000, 0], qheading(0), 160); for (let i = 0; i < 60 * 14; i++) step(s, I({ m: 3, p: 100, t: 0 }), T); let low = s.p[1]; for (let i = 0; i < 60 * 14; i++) { step(s, I({ m: 1, t: 100, f: F.AB }), T); low = Math.min(low, s.p[1]); } assert.ok(s.aoa < 0.35, `aoa ${s.aoa}`); assert.ok(len(s.v) > 100); });
test('hitting a mountain is a crash', () => { const s = newPlane([-9000, T.height(-9000, 0) + 40, 0], qheading(90), 250); let hit = false; for (let i = 0; i < 3000 && !hit; i++) hit = step(s, I({ p: -100 }), T)?.kind === 'crash'; assert.ok(hit); });
test('client replay of the same inputs matches the server state', () => { const a = newPlane([0, 4000, 0], qheading(30), 220), b = clonePlane(a); for (let i = 0; i < 300; i++) { const q = I({ p: (i * 7) % 100, r: ((i * 13) % 200) - 100 }); step(a, q, T, 0.12); step(b, q, T, 0.12); } assert.ok(len(sub(a.p, b.p)) < 1e-6); const c = unpackPlane(packPlane(a)); assert.ok(len(sub(a.p, c.p)) < 0.01); });

function duel() { const r = new Room('TEST22', T, { mode: 'duel', score: 3 }); const a = r.addPlayer('A')!, b = r.addPlayer('B')!; r.start(); while (r.phase === 'count') r.tick(); return { r, a, b }; }
test('cannon damage, kill credit and match end are decided by the room', () => {
  const { r, a, b } = duel(); let seq = 1; for (let n = 0; n < 3000 && r.phase === 'live'; n++) { if (b.plane && !b.plane.dead && a.plane) { a.plane.p = [0, 5000, 0]; a.plane.q = qheading(0); a.plane.v = [0, 0, -200]; b.plane.p = [0, 5000 - 0.75, -300]; b.plane.v = [0, 0, -200]; b.plane.q = qheading(0); b.hist = []; } const f = b.plane && !b.plane.dead ? F.FIRE : 0; r.input(a.id, [I({ seq: seq++, f }), I({ seq: seq++, f })], r.k); r.input(b.id, [I({ seq: seq }), I({ seq: seq + 1 })], r.k); r.tick(); } assert.equal(r.phase, 'end'); assert.equal(a.k, 3); assert.equal(b.d, 3); assert.ok(a.dmg >= 295);
});
test('missile needs a lock and can hit', () => {
  const { r, a, b } = duel(); a.plane!.p = [0, 6000, 0]; a.plane!.q = qheading(0); a.plane!.v = [0, 0, -220]; b.plane!.p = [0, 6000, -1500]; b.plane!.q = qheading(0); b.plane!.v = [0, 0, -210]; let seq = 1; const tick = (f = 0) => { r.input(a.id, [I({ seq: seq++, f }), I({ seq: seq++ })], r.k); r.input(b.id, [I({ seq }), I({ seq: seq + 1 })], r.k); r.tick(); }; tick(F.MISSILE); assert.equal(r.missiles.length, 0, 'no launch without lock'); for (let i = 0; i < 60; i++) tick(); assert.equal(a.lock, 1); tick(F.MISSILE); assert.equal(r.missiles.length, 1); assert.equal(a.mis, 3); for (let i = 0; i < 320 && r.missiles.length; i++) tick(); assert.ok(b.plane!.hp < 60 || b.d > 0);
});
test('a flooding client cannot move faster than time allows', () => { const { r, a } = duel(); let seq = 1; const p0 = [...a.plane!.p] as [number, number, number]; for (let i = 0; i < 30; i++) { r.input(a.id, Array.from({ length: 12 }, () => I({ seq: seq++, t: 100, f: F.AB })), r.k); r.tick(); } assert.ok(len(sub(a.plane!.p, p0)) < 420, 'about one second of flight, not six'); });
test('room host: roles, bad input, rejoin with token', () => {
  const h = new RoomHost('ABCDEF', T, { mode: 'duel' }), mk = () => { const box: any[] = []; return { box, send: (o: any) => box.push(JSON.parse(JSON.stringify(o))), close: () => {} }; }; const a = mk(), b = mk(), c = mk(); h.join(a, '<img src=x>'); h.join(b, 'B'); assert.equal(h.join(c, 'C'), 'FULL'); assert.equal(h.room.players[0].name.includes('<'), false);
  h.message(b, { t: 'set', s: { score: 1 } }); assert.equal(h.room.settings.score, 5, 'guest cannot change rules'); h.message(a, { t: 'set', s: { score: 3, mode: 'free', minutes: 1e9 } }); assert.equal(h.room.settings.score, 3); assert.equal(h.room.settings.mode, 'duel'); assert.equal(h.room.settings.minutes, 20);
  h.message(a, { t: 'ready', r: true }); h.message(b, { t: 'ready', r: true }); assert.equal(h.room.phase, 'count'); h.message(a, { t: 'i', s: 1, a: [['x', NaN, 9e9, -5, 1e9, 7], null], v: 'q' }); h.message(a, { t: 'i', a: 'no' }); h.message(a, null); h.message(a, { t: 'skin', s: { a: 1 } }); for (let i = 0; i < 200; i++) h.tick(); assert.equal(h.room.phase, 'live'); assert.ok(Number.isFinite(h.room.players[0].plane!.p[0]));
  const tok = b.box.find((m) => m.t === 'w').token; h.drop(b); h.tick(); assert.equal(h.room.players[1].on, false); const b2 = mk(); assert.notEqual(typeof h.join(b2, 'B', tok), 'string'); assert.equal(h.room.players[1].on, true); assert.equal(b2.box[0].id, 2);
});
test('settings and names are sanitised', () => { assert.deepEqual(cleanSettings({ time: 'x', weather: 'lava', bot: 99 }).weather, 'scattered'); assert.equal(cleanSettings({ bot: 99 }).bot, 3); assert.equal(cleanName('  علی خان  '), 'علی خان'); });
