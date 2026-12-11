/** Cờ tỷ phú: tự chơi (admin), bão giá, hồn ma báo oán. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { io as connect } from 'socket.io-client';
import { createGameServer } from '../src/app';
import { MemoryStore } from '../src/store';
import { TyPhuGame } from '../src/games/typhu';
import type { EngineContext } from '../src/games/engine';
import type { GameResult, TyPhuView } from '../../shared/src/types';
import { TYPHU_BOARD, hauntLoot, inflationLevel, rentOf, stationRent, typhuBoardOf, upgradeCostOf, withTyPhuBoard } from '../../shared/src/typhu';
import { setup, smallDict } from './helpers';

type P = { cash: number; pos: number; jail: number | null; bankrupt: boolean };
interface Guts {
  players: P[]; owners: Record<number, string>; houses: Record<number, number>;
  current: number; round: number; inflation: number;
  nextPlayer(): void; bankrupt(p: P, to: P | null, why: string): void;
}

function make(n = 3, mode: 'classic' | 'chaos_festival' = 'classic') {
  let s = 7;
  const rng = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
  const finished: GameResult[] = [];
  const ctx: EngineContext = {
    rng, dict: smallDict(), settings: { ludoPieces: 4, typhuMode: mode }, turnMs: 20_000,
    rollDice: (_i, r) => ({ dice: [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)], frames: [], ms: 0, fps: 30 }),
    hostId: () => 'p0', isConnected: () => true, changed: () => {}, finish: (r) => finished.push(r), learnWord: () => {},
  };
  const g = new TyPhuGame(ctx);
  g.start(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })));
  const guts = g as unknown as Guts;
  const rounds = (k: number) => { const to = guts.round + k; while (guts.round < to) guts.nextPlayer(); };
  const kill = (i: number) => guts.bankrupt(guts.players[i], null, 'test');
  return { g, guts, v: () => g.view() as TyPhuView, rounds, kill, finished };
}

describe('Bão giá', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('vòng 10 bắt đầu, cứ 5 vòng tăng một lần', () => {
    expect([1, 9, 10, 14, 15, 20].map(inflationLevel)).toEqual([0, 0, 1, 1, 2, 3]);
  });

  it('đất, nhà, ga và tiền thuê cùng tăng 20%; ô khác giữ nguyên', () => {
    const b = typhuBoardOf(null, 1);
    withTyPhuBoard(b, () => {
      expect(TYPHU_BOARD[39]).toMatchObject({ name: 'Sài Gòn', price: 480, rent: 360 });
      expect(upgradeCostOf(39)).toBe(180);
      expect(rentOf(39, 0, true)).toBe(720);
      expect(TYPHU_BOARD[5]).toMatchObject({ price: 240 });
      expect(stationRent(4)).toBe(240);
      expect(upgradeCostOf(5)).toBe(120);
      expect(TYPHU_BOARD[4]).toEqual(typhuBoardOf()[4]);
    });
    expect(stationRent(4)).toBe(200);
  });

  it('trong ván: sang vòng 10 thì báo bão giá, mua đất theo giá mới, ván khác không bị ảnh hưởng', () => {
    const { g, guts, v, rounds } = make(2);
    rounds(8);
    expect(v().inflation).toBe(0);
    rounds(1);
    expect(v()).toMatchObject({ round: 10, inflation: 1 });
    expect(v().card?.title).toBe('Bão giá');
    const who = guts.current;
    Object.assign(g, { step: 'buy', pendingBuy: 39 });
    const before = guts.players[who].cash;
    expect(g.action(`p${who}`, { type: 'buy' }).ok).toBe(true);
    expect(before - guts.players[who].cash).toBe(480);
    expect(TYPHU_BOARD[39]).toMatchObject({ price: 400 });
  });
});

describe('Hồn ma báo oán', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('vòng sau mới được ám, mỗi vòng 1 lần; người còn sống không ám được', () => {
    const { g, v, rounds, kill } = make();
    kill(2);
    const steal = { type: 'tp_haunt', target: 'p0', kind: 'steal' } as const;
    expect(v().ghosts).toEqual([]);
    expect(g.action('p2', steal).ok).toBe(false);
    rounds(1);
    expect(v().ghosts).toEqual(['p2']);
    expect(g.action('p1', steal).ok).toBe(false);
    expect(g.action('p2', steal).ok).toBe(true);
    expect(g.action('p2', { ...steal, target: 'p1' }).ok).toBe(false);
    rounds(1);
    expect(g.action('p2', steal).ok).toBe(true);
  });

  it('mỗi người chỉ bị ám 1 lần mỗi vòng', () => {
    const { g, v, rounds, kill } = make(4);
    kill(2); kill(3);
    rounds(1);
    expect(g.action('p2', { type: 'tp_haunt', target: 'p0', kind: 'steal' }).ok).toBe(true);
    expect(v().hauntable).toEqual(['p1']);
    expect(g.action('p3', { type: 'tp_haunt', target: 'p0', kind: 'steal' }).ok).toBe(false);
    expect(g.action('p3', { type: 'tp_haunt', target: 'p1', kind: 'steal' }).ok).toBe(true);
  });

  it('giật tiền: 5% tiền mặt, ít nhất 50$, không bao giờ làm âm tiền', () => {
    expect([2000, 300, 20, 0].map(hauntLoot)).toEqual([100, 50, 20, 0]);
    const { g, guts, rounds, kill } = make();
    kill(2); rounds(1);
    guts.players[0].cash = 20;
    expect(g.action('p2', { type: 'tp_haunt', target: 'p0', kind: 'steal' }).ok).toBe(true);
    expect(guts.players[0].cash).toBe(0);
  });

  it('kéo lùi 2 ô, không lùi qua Xuất phát; không kéo người ở tù hoặc đang dở việc', () => {
    const { g, guts, rounds, kill } = make();
    const pull = { type: 'tp_haunt', target: 'p0', kind: 'pull' } as const;
    kill(2); rounds(1);
    Object.assign(guts.players[0], { pos: 12, jail: 0 });
    expect(g.action('p2', pull).ok).toBe(false);
    guts.players[0].jail = null;
    Object.assign(g, { current: 0, step: 'buy' });
    expect(g.action('p2', pull).ok).toBe(false);
    Object.assign(g, { step: 'roll' });
    expect(g.action('p2', pull).ok).toBe(true);
    expect(guts.players[0].pos).toBe(10);
    rounds(1);
    guts.players[0].pos = 1;
    Object.assign(g, { step: 'roll' });
    expect(g.action('p2', pull).ok).toBe(true);
    expect(guts.players[0].pos).toBe(0);
  });

  it('cúp điện: ô đó không thu được thuê, hết vòng sau thì có điện lại', () => {
    const { g, guts, v, rounds, kill } = make();
    kill(2); rounds(1);
    guts.owners[39] = 'p0';
    expect(g.action('p2', { type: 'tp_haunt', target: 'p1', kind: 'blackout', cell: 39 }).ok).toBe(false);
    expect(g.action('p2', { type: 'tp_haunt', target: 'p0', kind: 'blackout', cell: 39 }).ok).toBe(true);
    expect(v().blackouts).toEqual([39]);
    const cash = guts.players.map((p) => p.cash);
    guts.current = 1;
    guts.players[1].pos = 39;
    (g as unknown as { land(a: boolean): void }).land(true);
    expect(guts.players.map((p) => p.cash)).toEqual(cash);
    rounds(1);
    expect(v().blackouts).toEqual([39]);
    rounds(1);
    expect(v().blackouts).toEqual([]);
  });

  it('máy thành ma cũng tự ám', () => {
    const { g, rounds, kill } = make();
    kill(2); rounds(1);
    const a = g.botAction('p2');
    expect(a?.type).toBe('tp_haunt');
    expect(g.action('p2', a!).ok).toBe(true);
    expect(g.botAction('p2')).toBeNull();
  });
});

describe('Tự chơi', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function playing() {
    const s = setup(['An', 'Bình']);
    s.room.configure(s.ids[0], 'typhu');
    expect(s.room.start(s.ids[0])).toEqual({ ok: true });
    return s;
  }
  const view = (s: ReturnType<typeof playing>) => s.room.toPublic().game as TyPhuView;

  it('bật thì máy tự đổ; tắt thì thôi; chỉ áp cho người bật', () => {
    const s = playing();
    const cur = view(s).currentPlayerId!;
    const other = s.ids.find((x) => x !== cur)!;
    s.room.setAuto(other, true);
    vi.advanceTimersByTime(10_000);
    expect(view(s).rollId).toBe(0);
    expect(s.room.setAuto(cur, true)).toEqual({ ok: true });
    expect(s.room.toPublic().players.find((p) => p.id === cur)).toMatchObject({ auto: true });
    vi.advanceTimersByTime(3000);
    expect(view(s).rollId).toBe(1);
    s.room.dispose();
  });

  it('tắt ngay lúc máy đang "suy nghĩ" thì máy không đánh nữa', () => {
    const s = playing();
    const cur = view(s).currentPlayerId!;
    s.room.setAuto(cur, true);
    s.room.setAuto(cur, false);
    vi.advanceTimersByTime(10_000);
    expect(view(s).rollId).toBe(0);
    s.room.dispose();
  });

  it('cả hai bật thì ván tự chạy nhiều lượt, kể cả khi rớt mạng; hết ván tự tắt', () => {
    const s = playing();
    for (const id of s.ids) s.room.setAuto(id, true);
    s.room.setConnected(s.ids[1], false);
    vi.advanceTimersByTime(180_000);
    expect(view(s).rollId).toBeGreaterThan(8);
    if (s.room.phase === 'playing') {
      for (let i = 0; i < 50 && !s.room.action(s.ids[0], { type: 'end' }).ok; i++) vi.advanceTimersByTime(500);
    }
    expect(s.room.phase).toBe('finished');
    expect(s.room.toPublic().players.some((p) => p.auto)).toBe(false);
    s.room.dispose();
  });

  it('không bật được ở phòng chờ hay game khác', () => {
    const s = setup(['An', 'Bình']);
    expect(s.room.setAuto(s.ids[0], true).ok).toBe(false);
    s.room.configure(s.ids[0], 'baucua');
    s.room.start(s.ids[0]);
    expect(s.room.setAuto(s.ids[0], true).ok).toBe(false);
    s.room.dispose();
  });
});

describe('Tự chơi qua socket', () => {
  it('chỉ tài khoản quản trị bật được', async () => {
    const old = process.env.ADMIN_USERNAMES;
    process.env.ADMIN_USERNAMES = 'boss';
    const server = createGameServer(smallDict(), { store: new MemoryStore(), mailer: null, room: { disconnectGraceMs: 300 }, emptyRoomTtlMs: 300 });
    await new Promise<void>((r) => server.http.listen(0, r));
    const url = `http://localhost:${(server.http.address() as AddressInfo).port}`;
    const open = async (username: string) => {
      const c = connect(url, { transports: ['websocket'], forceNew: true, reconnection: false });
      await new Promise<void>((r) => c.on('connect', () => r()));
      expect((await c.emitWithAck('auth:register', { username, email: `${username}@x.vn`, password: 'matkhau1', displayName: username })).ok).toBe(true);
      return c;
    };
    const boss = await open('boss');
    const guest = await open('khach');
    try {
      const room = await boss.emitWithAck('room:create', { name: 'boss', gameType: 'typhu' });
      expect((await guest.emitWithAck('room:join', { code: room.code, name: 'khach' })).ok).toBe(true);
      expect((await boss.emitWithAck('game:start')).ok).toBe(true);
      expect((await guest.emitWithAck('game:auto', { on: true })).ok).toBe(false);
      expect((await boss.emitWithAck('game:auto', { on: true })).ok).toBe(true);
      expect((await boss.emitWithAck('game:auto', { on: false })).ok).toBe(true);
    } finally {
      boss.disconnect(); guest.disconnect();
      await server.close();
      process.env.ADMIN_USERNAMES = old;
    }
  });
});
