/**
 * Ô và thẻ mới của Cờ tỷ phú: Thuế lũy tiến, Sòng bạc Tài Xỉu, Lễ hội, Ngân hàng, Trạm BOT,
 * thẻ Bùa hộ mệnh / Khách thuê trả trước / Về thẳng Xuất phát / Bão / Móc túi / Khao trà sữa.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TyPhuGame, TYPHU_CARDS, TYPHU_COMMUNITY_CARDS } from '../src/games/typhu';
import type { EngineContext } from '../src/games/engine';
import type { GameAction, GameResult, TyPhuView } from '../../shared/src/types';
import {
  TYPHU_BOARD, bankInterest, casinoBets, rentOf, taiXiuOf, taxDue, tollDue,
} from '../../shared/src/typhu';
import { smallDict } from './helpers';

const cellOf = (kind: string) => TYPHU_BOARD.findIndex((c) => c.kind === kind);
const TAX = cellOf('tax');
const CASINO = cellOf('casino');
const FESTIVAL = cellOf('festival');
const BANK = cellOf('bank');
const TOLL = cellOf('toll');

/** rng giả: số 1..6 = mặt xúc xắc, {card} = chọn thẻ (Cơ hội, hoặc Rủi ro nếu community) */
function make(n = 2) {
  const q: (number | { card: number; community?: boolean })[] = [];
  let s = 7;
  const rng = () => {
    const v = q.shift();
    if (v === undefined) { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }
    if (typeof v === 'number') return (v - 1) / 6 + 0.01;
    return v.card / (v.community ? TYPHU_COMMUNITY_CARDS.length : TYPHU_CARDS.length) + 0.001;
  };
  const finished: GameResult[] = [];
  const ctx: EngineContext = {
    rng,
    rollDice: (_i, r) => ({ dice: [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)], frames: [], ms: 0, fps: 30 }),
    dict: smallDict(),
    settings: { ludoPieces: 4 },
    turnMs: 20_000,
    hostId: () => 'p0',
    isConnected: () => true,
    changed: () => {},
    finish: (r) => finished.push(r),
    learnWord: () => {},
  };
  const g = new TyPhuGame(ctx);
  g.start(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })));
  const v = () => g.view() as TyPhuView & { movement: { endsAt: number } | null };
  const settle = () => { let k = 0; while (v().movement && k++ < 20) vi.advanceTimersByTime(v().movement!.endsAt - Date.now()); };
  type P = { cash: number; pos: number; jail: number | null };
  const pl = (i: number) => (g as unknown as { players: P[] }).players[i];
  const internals = g as unknown as { owners: Record<number, string>; houses: Record<number, number>; shields: Record<string, number> };
  const own = (cells: number[], who: string, houses = 0) => {
    for (const c of cells) { internals.owners[c] = who; if (houses) internals.houses[c] = houses; }
  };
  /** đặt người chơi `who` ở ô `from` rồi đổ đúng d1 + d2 (mặc định 1 + 3), `then` = giá trị rng dùng sau khi đổ (thẻ, Tài Xỉu) */
  const rollFrom = (from: number, d1 = 1, d2 = 3, who = 0, then: typeof q = []) => {
    pl(who).pos = from;
    q.push(d1, d2, ...then);
    expect(g.action(`p${who}`, { type: 'roll' }).ok).toBe(true);
    settle();
  };
  return { g, v, pl, own, settle, rollFrom, push: (...x: typeof q) => q.push(...x), internals, finished };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Thuế lũy tiến', () => {
  it('lũy tiến: 20% tài sản tới 3.000$, 30% phần vượt (tiền + đất + nhà), làm tròn chục', () => {
    const { v, pl, own, rollFrom } = make();
    pl(0).cash = 2000;
    own([37, 39], 'p0', 2); // Hà Nội 350 + Sài Gòn 400, mỗi ô 2 nhà × 150
    // tài sản = 2000 + 350 + 400 + 4 × 150 = 3350 -> 600 + 350 × 30% = 705 -> làm tròn 710
    expect(taxDue(TAX, 3350)).toBe(710);
    expect(taxDue(TAX, 1500)).toBe(300);
    expect(taxDue(TAX, 10000)).toBe(2700);
    rollFrom(0);
    expect(v().pos.p0).toBe(TAX);
    expect(v().cash.p0).toBe(2000 - 710);
    expect(v().log.at(-1)?.text).toContain('theo tài sản: 710$');
  });

  it('người nghèo vẫn nộp tối thiểu 100$', () => {
    const { v, pl, rollFrom } = make();
    pl(0).cash = 120;
    rollFrom(0);
    expect(v().cash.p0).toBe(20);
  });
});

describe('Trạm BOT', () => {
  it('phí theo tài sản: đi ngang 2% (ít nhất 30$), dừng ngay trạm 20% (ít nhất 150$)', () => {
    expect(tollDue(TOLL, 1500, false)).toBe(30);
    expect(tollDue(TOLL, 8000, false)).toBe(160);
    expect(tollDue(TOLL, 1500, true)).toBe(300);
    expect(tollDue(TOLL, 8000, true)).toBe(1600);
    const { v, pl, own, rollFrom } = make();
    own([37, 39], 'p0', 4);
    pl(0).cash = 3000;
    const worth = 3000 + 350 + 400 + 8 * 150;
    rollFrom(34);
    expect(v().cash.p0).toBe(3000 - tollDue(TOLL, worth, true));
  });

  it('đi ngang qua mất 30$, dừng ngay trạm bị phạt 300$', () => {
    const a = make();
    a.rollFrom(36, 1, 2); // 37, 38, 39: đi ngang trạm
    expect(a.v().cash.p0).toBe(1500 - 30);
    expect(a.v().log.some((l) => l.text.includes('qua Trạm BOT, mất phí 30$'))).toBe(true);
    const b = make();
    b.rollFrom(34);
    expect(b.v().pos.p0).toBe(TOLL);
    expect(b.v().cash.p0).toBe(1500 - 300);
  });

  it('đi ngang mà không đủ 30$ thì chỉ mất số tiền mặt đang có, không phải bán nhà', () => {
    const { v, pl, own, rollFrom } = make();
    pl(0).cash = 12;
    own([1], 'p0');
    rollFrom(36, 1, 2);
    expect(v().cash.p0).toBe(0);
    expect(v().owners[1]).toBe('p0');
    expect(v().step).not.toBe('debt');
  });

  it('bay qua trạm (thẻ Về thẳng Xuất phát) thì không mất phí', () => {
    const { v, rollFrom } = make();
    // ô 36 Cơ hội "Về thẳng Xuất phát": bay qua trạm, không mất phí, nhận luôn 500$
    const goStart = TYPHU_CARDS.findIndex((c) => c.goto === 0);
    rollFrom(32, 1, 3, 0, [{ card: goStart }]);
    expect(v().pos.p0).toBe(0);
    expect(v().cash.p0).toBe(1500 + 500);
  });
});

describe('Ngân hàng', () => {
  it('trúng lãi ngẫu nhiên 50-60% tổng tài sản (ít nhất 200$)', () => {
    expect(bankInterest(1500, 50)).toBe(750);
    expect(bankInterest(9000, 60)).toBe(5400);
    expect(bankInterest(100, 50)).toBe(200);
    const { v, pl, own, rollFrom } = make();
    pl(0).cash = 3000;
    own([37, 39], 'p1', 4); // đất người khác không tính
    own([11], 'p0', 4); // Quy Nhơn 140 + 4 × 100
    rollFrom(29, 1, 3, 0, [4]); // rng của lãi suất: mặt 4 -> 55%
    expect(v().pos.p0).toBe(BANK);
    // tài sản 3000 + 540 = 3540 -> 55% = 1947 -> 1950
    expect(v().cash.p0).toBe(3000 + 1950);
    expect(v().card).toMatchObject({ title: 'Ngân hàng', good: true });
    expect(v().card?.text).toContain('55%');
  });
});

describe('Sòng bạc Tài Xỉu', () => {
  it('phân loại Tài / Xỉu / bão', () => {
    expect(taiXiuOf([4, 5, 6])).toBe('tai');
    expect(taiXiuOf([1, 2, 3])).toBe('xiu');
    expect(taiXiuOf([5, 5, 1])).toBe('tai');
    expect(taiXiuOf([6, 6, 6])).toBe('triple');
    expect(taiXiuOf([1, 1, 1])).toBe('triple');
  });

  it('dừng ở Sòng bạc thì được chọn cược; thắng ăn 1 đền 1', () => {
    const { g, v, push, rollFrom } = make();
    rollFrom(13);
    expect(v().pos.p0).toBe(CASINO);
    expect(v().step).toBe('casino');
    expect(casinoBets(1500)).toEqual([150, 450, 1500]);
    expect(casinoBets(250)).toEqual([100, 250]);
    expect(casinoBets(60)).toEqual([]);
    expect(g.action('p0', { type: 'tp_taixiu', side: 'tai', amount: 250 }).ok).toBe(false); // mức cược không có
    expect(g.action('p0', { type: 'tp_taixiu', side: 'chan' as 'tai', amount: 150 }).ok).toBe(false);
    expect(g.action('p1', { type: 'tp_taixiu', side: 'tai', amount: 150 }).ok).toBe(false); // không phải lượt
    push(4, 5, 6); // 15 Tài
    expect(g.action('p0', { type: 'tp_taixiu', side: 'tai', amount: 450 }).ok).toBe(true);
    expect(v().cash.p0).toBe(1500 + 450);
    expect(v().card).toMatchObject({ title: 'Tài Xỉu', good: true });
    expect(v().card?.text).toContain('= 15 TÀI');
    expect(v().step).toBe('wait');
  });

  it('thua mất tiền cược; ra bộ ba thì nhà cái ăn cả cửa đã chọn đúng tổng', () => {
    const a = make();
    a.rollFrom(13);
    a.push(1, 2, 2); // 5 Xỉu
    expect(a.g.action('p0', { type: 'tp_taixiu', side: 'tai', amount: 1500 }).ok).toBe(true); // tất tay
    expect(a.v().cash.p0).toBe(0);
    expect(a.v().card?.text).toContain('tất tay');
    expect(a.v().card?.good).toBe(false);
    const b = make();
    b.rollFrom(13);
    b.push(6, 6, 6); // 18 nhưng là bão
    expect(b.g.action('p0', { type: 'tp_taixiu', side: 'tai', amount: 150 }).ok).toBe(true);
    expect(b.v().cash.p0).toBe(1350);
    expect(b.v().card?.text).toContain('BÃO');
  });

  it('không cược quá tiền mặt; bỏ qua được; không đủ 100$ thì không hỏi', () => {
    const a = make();
    a.pl(0).cash = 250;
    a.rollFrom(13);
    expect(a.g.action('p0', { type: 'tp_taixiu', side: 'xiu', amount: 300 })).toEqual({ ok: false, reason: 'bad_action' });
    expect(a.g.action('p0', { type: 'skip' }).ok).toBe(true);
    expect(a.v().cash.p0).toBe(250);
    const b = make();
    b.pl(0).cash = 60;
    b.rollFrom(13);
    expect(b.v().step).not.toBe('casino');
  });

  it('treo máy ở sòng bạc thì tự bỏ qua, không mất tiền', () => {
    const { v, rollFrom } = make();
    rollFrom(13);
    expect(v().step).toBe('casino');
    vi.advanceTimersByTime(61_000);
    expect(v().step).not.toBe('casino');
    expect(v().cash.p0).toBe(1500);
  });

  it('đổ đôi vào sòng bạc: cược xong vẫn được tung tiếp', () => {
    const { g, v, push, rollFrom } = make();
    rollFrom(13, 2, 2);
    expect(v().step).toBe('casino');
    push(1, 1, 2);
    g.action('p0', { type: 'tp_taixiu', side: 'xiu', amount: 150 });
    expect(v().cash.p0).toBe(1650);
    expect(v().currentPlayerId).toBe('p0');
    expect(v().step).toBe('wait'); // chờ đọc thẻ kết quả rồi mới tung tiếp
    vi.advanceTimersByTime(8000);
    expect(v().step).toBe('roll');
    expect(v().extraRoll).toBe(true);
  });
});

describe('Lễ hội', () => {
  it('chọn đất của mình mở lễ hội: tiền thuê ở đó x2 cho người khác', () => {
    const { g, v, own, rollFrom } = make();
    own([39], 'p0');
    own([1], 'p1');
    rollFrom(18);
    expect(v().pos.p0).toBe(FESTIVAL);
    expect(v().step).toBe('festival');
    expect(g.action('p0', { type: 'tp_festival', cell: 1 }).ok).toBe(false); // đất người khác
    expect(g.action('p0', { type: 'tp_festival', cell: 7 }).ok).toBe(false); // không phải đất
    expect(g.action('p0', { type: 'tp_festival', cell: 39 }).ok).toBe(true);
    expect(v().hostCell).toBe(39);
    expect(v().card).toMatchObject({ title: 'Lễ hội', good: true });
    vi.advanceTimersByTime(9000);
    expect(v().currentPlayerId).toBe('p1');
    rollFrom(35, 1, 3, 1); // p1: 36, 37, 38 (BOT -30), 39 Sài Gòn
    const rent = rentOf(39, 0, false) * 2;
    expect(v().cash.p1).toBe(1500 - 30 - rent);
    expect(v().cash.p0).toBe(1500 + rent);
    expect(v().log.some((l) => l.kind === 'rent' && l.text.includes('Lễ hội x2'))).toBe(true);
  });

  it('chưa có đất thì không hỏi; lễ hội mới thay lễ hội cũ; bán ô thì lễ hội tàn', () => {
    const a = make();
    a.rollFrom(18);
    expect(a.v().step).not.toBe('festival');
    const b = make();
    b.own([1, 3], 'p0');
    b.rollFrom(18);
    b.g.action('p0', { type: 'tp_festival', cell: 1 });
    expect(b.v().hostCell).toBe(1);
    vi.advanceTimersByTime(9000);
    b.own([6], 'p1');
    b.rollFrom(18, 1, 3, 1);
    expect(b.g.action('p1', { type: 'tp_festival', cell: 6 }).ok).toBe(true);
    expect(b.v().hostCell).toBe(6);
    vi.advanceTimersByTime(9000);
    // p0 bán ô đang có lễ hội: tàn
    b.internals.owners[6] = 'p0';
    (b.g as unknown as { hostCell: number }).hostCell = 6;
    expect(b.g.action('p0', { type: 'sell', cell: 6, land: true }).ok).toBe(true);
    expect(b.v().hostCell).toBeNull();
  });

  it('treo máy ở ô Lễ hội: tự mở ở ô thu nhiều tiền thuê nhất', () => {
    const { v, own, rollFrom } = make();
    own([1], 'p0');
    own([39], 'p0', 3);
    rollFrom(18);
    vi.advanceTimersByTime(61_000);
    expect(v().hostCell).toBe(39);
  });
});

describe('Thẻ mới', () => {
  const card = (deck: typeof TYPHU_CARDS, pred: (c: (typeof TYPHU_CARDS)[number]) => boolean) => {
    const i = deck.findIndex(pred);
    expect(i).toBeGreaterThanOrEqual(0);
    return i;
  };

  it('Bùa hộ mệnh: cất trong túi, lần tới vào đất người khác được miễn thuê', () => {
    const a = make();
    a.rollFrom(3, 1, 3, 0, [{ card: card(TYPHU_CARDS, (c) => !!c.shield) }]); // ô 7 Cơ hội
    expect(a.v().shields?.p0).toBe(1);
    const b = make();
    b.internals.shields.p0 = 1;
    b.own([39], 'p1', 4);
    b.rollFrom(35); // vào Sài Gòn có khách sạn của p1
    expect(b.v().cash.p0).toBe(1500 - 30); // chỉ mất phí đi ngang BOT
    expect(b.v().cash.p1).toBe(1500);
    expect(b.v().shields?.p0).toBe(0);
    expect(b.v().log.some((l) => l.text.includes('Bùa hộ mệnh'))).toBe(true);
    // hết bùa thì trả như thường
    const c = make();
    c.pl(0).cash = 5000;
    c.own([39], 'p1', 4);
    c.rollFrom(35);
    expect(c.v().cash.p1).toBe(1500 + rentOf(39, 4, false));
  });

  it('Khách thuê trả trước: nhận 24% tổng tài sản', () => {
    const a = make();
    a.own([1, 3], 'p0', 3); // 1500 + 60 + 60 + 6 × 50 = 1920 -> 24% = 460,8
    a.rollFrom(3, 1, 3, 0, [{ card: card(TYPHU_CARDS, (c) => c.gainPct === 0.24) }]);
    expect(a.v().cash.p0).toBe(1500 + 460);
    const b = make();
    b.rollFrom(3, 1, 3, 0, [{ card: card(TYPHU_CARDS, (c) => c.gainPct === 0.24) }]);
    expect(b.v().cash.p0).toBe(1860);
  });

  it('Bão: công trình cao nhất sập 1 cấp; chưa xây gì thì mất 20% tài sản', () => {
    const a = make();
    a.own([1], 'p0', 1);
    a.own([11], 'p0', 3);
    a.rollFrom(0, 1, 1, 0, [{ card: card(TYPHU_COMMUNITY_CARDS, (c) => !!c.storm), community: true }]); // ô 2 Rủi ro (đôi)
    expect(a.v().houses[11]).toBe(2);
    expect(a.v().houses[1]).toBe(1);
    expect(a.v().cash.p0).toBe(1500);
    const b = make();
    b.rollFrom(0, 1, 1, 0, [{ card: card(TYPHU_COMMUNITY_CARDS, (c) => !!c.storm), community: true }]);
    expect(b.v().cash.p0).toBe(1500 - 300);
  });

  it('Hack tài khoản mất 26% tài sản; khao du lịch chia 25% tài sản cho cả bàn bằng tiền mặt đang có', () => {
    const a = make();
    a.pl(0).cash = 1000;
    a.rollFrom(0, 1, 1, 0, [{ card: card(TYPHU_COMMUNITY_CARDS, (c) => c.lossPct === 0.26), community: true }]);
    expect(a.v().cash.p0).toBe(1000 - 260);
    const b = make(3);
    b.pl(0).cash = 40;
    b.own([1], 'p0');
    b.rollFrom(0, 1, 1, 0, [{ card: card(TYPHU_COMMUNITY_CARDS, (c) => !!c.treatPct), community: true }]);
    expect(b.v().cash.p0).toBe(0);
    expect(b.v().cash.p1 + b.v().cash.p2).toBe(3000 + 40);
    expect(b.v().owners[1]).toBe('p0');
    expect(b.v().bankrupt).toEqual([]);
  });

  it('thẻ Cơ hội mới đều có lợi, thẻ Rủi ro mới đều có hại', () => {
    for (const c of TYPHU_CARDS) expect(!c.storm && !c.lossPct && !c.treatPct).toBe(true);
    for (const c of TYPHU_COMMUNITY_CARDS) expect(!c.shield && !c.gainPct && !c.startBonus).toBe(true);
    expect(TYPHU_CARDS).toHaveLength(TYPHU_COMMUNITY_CARDS.length);
  });
});

describe('Máy chơi ô mới', () => {
  it('máy chỉ cược khi dư dả và mở lễ hội ở ô thu nhiều tiền nhất', () => {
    const a = make();
    a.pl(0).cash = 400;
    a.rollFrom(13);
    expect(a.g.botAction('p0')).toEqual({ type: 'skip' });
    const b = make();
    b.pl(0).cash = 5000;
    b.rollFrom(13);
    const act = b.g.botAction('p0') as Extract<GameAction, { type: 'tp_taixiu' }>;
    expect(act.type).toBe('tp_taixiu');
    expect(b.g.action('p0', act).ok).toBe(true);
    const c = make();
    c.own([1, 3], 'p0');
    c.own([6], 'p0', 2);
    c.rollFrom(18);
    expect(c.g.botAction('p0')).toEqual({ type: 'tp_festival', cell: 6 });
  });
});
