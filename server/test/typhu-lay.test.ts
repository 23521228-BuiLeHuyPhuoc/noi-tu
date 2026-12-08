/**
 * Luật "lầy" của Cờ tỷ phú: thẻ tính theo phần trăm tài sản, thẻ Thần tài / Xe ủi / Robin Hood / Đổi đời /
 * Làm từ thiện / Động đất / Đâm xe sang, tiền thăm nuôi khi ghé tù. Mọi sự kiện chỉ xảy ra khi đi vào ô.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TyPhuGame, TYPHU_CARDS, TYPHU_COMMUNITY_CARDS } from '../src/games/typhu';
import type { EngineContext } from '../src/games/engine';
import type { GameAction, TyPhuView } from '../../shared/src/types';
import {
  TYPHU_BOARD, TYPHU_JAIL, TYPHU_MAX_HOUSES, assetValueOf, baseRentAt, maxLevelOf, pctOf, rentMultOf, rentOf, startBonus,
  typhuCardReadMs, visitFee, TYPHU_TEMPLATE, typhuBoardOf, typhuLayout, withTyPhuBoard, TYPHU_GROUPS, groupCells, upgradeCostOf, courtStake,
  resaleOf, sellValueOf, TYPHU_SELL_RATE,
} from '../../shared/src/typhu';
import { smallDict } from './helpers';

type Q = number | { card: number; community?: boolean };

function make(n = 2) {
  const q: Q[] = [];
  let s = 7;
  const rng = () => {
    const v = q.shift();
    if (v === undefined) { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }
    if (typeof v === 'number') return (v - 1) / 6 + 0.01;
    return v.card / (v.community ? TYPHU_COMMUNITY_CARDS.length : TYPHU_CARDS.length) + 0.001;
  };
  const ctx: EngineContext = {
    rng,
    rollDice: (_i, r) => ({ dice: [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)], frames: [], ms: 0, fps: 30 }),
    dict: smallDict(),
    settings: { ludoPieces: 4 },
    turnMs: 20_000,
    hostId: () => 'p0',
    isConnected: () => true,
    changed: () => {},
    finish: () => {},
    learnWord: () => {},
  };
  const g = new TyPhuGame(ctx);
  const inner = g as unknown as {
    owners: Record<number, string>; houses: Record<number, number>;
    players: { cash: number; pos: number; jail: number | null }[];
  };
  g.start(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })));
  const v = () => g.view() as TyPhuView & { movement: { endsAt: number } | null };
  const settle = () => { let k = 0; while (v().movement && k++ < 20) vi.advanceTimersByTime(v().movement!.endsAt - Date.now()); };
  const pl = (i: number) => inner.players[i];
  const own = (cells: number[], who: string, houses = 0) => {
    for (const c of cells) { inner.owners[c] = who; if (houses) inner.houses[c] = houses; }
  };
  const rollFrom = (from: number, d1 = 1, d2 = 3, who = 0, then: Q[] = []) => {
    pl(who).pos = from;
    q.push(d1, d2, ...then);
    expect(g.action(`p${who}`, { type: 'roll' }).ok).toBe(true);
    settle();
  };
  /** rút thẻ Cơ hội thỏa `pred` (ô 7, từ ô 3 đổ 1+3) */
  const drawGood = (pred: (c: (typeof TYPHU_CARDS)[number]) => boolean) => {
    const i = TYPHU_CARDS.findIndex(pred);
    expect(i).toBeGreaterThanOrEqual(0);
    rollFrom(3, 1, 3, 0, [{ card: i }]);
  };
  /** rút thẻ Rủi ro thỏa `pred` (ô 2, từ ô 0 đổ đôi 1+1) */
  const drawBad = (pred: (c: (typeof TYPHU_COMMUNITY_CARDS)[number]) => boolean) => {
    const i = TYPHU_COMMUNITY_CARDS.findIndex(pred);
    expect(i).toBeGreaterThanOrEqual(0);
    rollFrom(0, 1, 1, 0, [{ card: i, community: true }]);
  };
  return { g, v, pl, own, settle, rollFrom, drawGood, drawBad, inner, push: (...x: Q[]) => q.push(...x) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Thẻ tính theo tài sản', () => {
  it('vé số: 30% tài sản, người giàu nhận gấp nhiều lần người nghèo', () => {
    const poor = make();
    poor.drawGood((c) => c.gainPct === 0.3);
    expect(poor.v().cash.p0).toBe(1500 + 450);
    const rich = make();
    rich.pl(0).cash = 10000;
    rich.own([37, 39], 'p0', 4); // 350 + 400 + 8 × 150 = 1950
    rich.drawGood((c) => c.gainPct === 0.3);
    expect(rich.v().cash.p0).toBe(10000 + pctOf(11950, 0.3));
    expect(rich.v().card?.text).toContain(`+${(3590).toLocaleString('vi-VN')}$`);
  });

  it('viện phí: 28% tài sản, giàu thì đau', () => {
    const a = make();
    a.pl(0).cash = 8000;
    a.drawBad((c) => c.lossPct === 0.28);
    expect(a.v().cash.p0).toBe(8000 - 2240);
  });

  it('sinh nhật: mỗi người mừng 20% tài sản của chính họ, chỉ bằng tiền mặt', () => {
    const a = make(3);
    a.pl(1).cash = 6000;
    a.pl(2).cash = 10;
    a.drawGood((c) => !!c.eachPct);
    expect(a.v().cash.p1).toBe(6000 - 1200);
    expect(a.v().cash.p2).toBe(0);
    expect(a.v().cash.p0).toBe(1500 + 1200 + 10);
  });
});

describe('Thẻ Cơ hội mới', () => {
  it('Thần tài: chọn đất của mình nâng thẳng khách sạn', () => {
    const { g, v, own, drawGood } = make();
    own([1], 'p0');
    own([39], 'p0', 2);
    own([37], 'p1');
    drawGood((c) => c.pick === 'hotel');
    expect(v().step).toBe('pick');
    expect(v().pick).toEqual({ mode: 'hotel', cells: [1, 39] });
    expect(g.action('p0', { type: 'tp_pick', cell: 37 }).ok).toBe(false); // đất người khác
    expect(g.action('p1', { type: 'tp_pick', cell: 1 }).ok).toBe(false); // không phải lượt
    expect(g.botAction('p0')).toBeNull(); // thẻ còn trên màn hình: máy chờ người chơi đọc xong
    vi.advanceTimersByTime(8000);
    expect(g.botAction('p0')).toEqual({ type: 'tp_pick', cell: 39 }); // máy chọn ô tăng tiền thuê nhiều nhất
    expect(g.action('p0', { type: 'tp_pick', cell: 1 }).ok).toBe(true);
    expect(v().houses[1]).toBe(TYPHU_MAX_HOUSES);
    expect(v().card).toMatchObject({ title: 'Thần tài', good: true });
    expect(v().step).toBe('wait');
  });

  it('Thần tài: chưa có đất thì nhận 25% tài sản', () => {
    const { v, drawGood } = make();
    drawGood((c) => c.pick === 'hotel');
    expect(v().step).not.toBe('pick');
    expect(v().cash.p0).toBe(1880);
  });

  it('Xe ủi: ủi sạch nhà một ô đối thủ, không đền đồng nào', () => {
    const { g, v, own, drawGood } = make(3);
    own([39], 'p1', 4);
    own([37], 'p2', 1);
    own([1], 'p1'); // đất trống không có nhà: không chọn được
    drawGood((c) => c.pick === 'demolish');
    expect(v().pick).toEqual({ mode: 'demolish', cells: [37, 39] });
    expect(g.action('p0', { type: 'tp_pick', cell: 1 }).ok).toBe(false);
    vi.advanceTimersByTime(8000);
    expect(g.botAction('p0')).toEqual({ type: 'tp_pick', cell: 39 });
    expect(g.action('p0', { type: 'tp_pick', cell: 39 }).ok).toBe(true);
    expect(v().houses[39]).toBeUndefined();
    expect(v().owners[39]).toBe('p1');
    expect(v().cash.p1).toBe(1500);
  });

  it('treo máy ở bước chọn ô thì hệ thống chọn ô tốt nhất', () => {
    const { v, own, drawGood } = make();
    own([1], 'p0');
    own([39], 'p0', 1);
    drawGood((c) => c.pick === 'hotel');
    vi.advanceTimersByTime(61_000);
    expect(v().houses[39]).toBe(TYPHU_MAX_HOUSES);
  });

  it('Robin Hood: cướp của người giàu nhất 25% tài sản của họ', () => {
    const { v, pl, drawGood } = make(3);
    pl(1).cash = 4000;
    pl(2).cash = 900;
    drawGood((c) => !!c.steal);
    expect(v().cash.p1).toBe(4000 - 1000);
    expect(v().cash.p0).toBe(1500 + 1000);
    expect(v().cash.p2).toBe(900);
  });

  it('Đổi đời: đổi toàn bộ tiền mặt với người nhiều tiền mặt nhất; mình giàu nhất thì nhận 20% tài sản', () => {
    const a = make(3);
    a.pl(0).cash = 100;
    a.pl(1).cash = 7000;
    a.drawGood((c) => !!c.swap);
    expect(a.v().cash.p0).toBe(7000);
    expect(a.v().cash.p1).toBe(100);
    const b = make();
    b.pl(0).cash = 5000;
    b.drawGood((c) => !!c.swap);
    expect(b.v().cash.p0).toBe(5000 + 1000);
    expect(b.v().cash.p1).toBe(1500);
  });
});

describe('Thẻ Rủi ro mới', () => {
  it('Làm từ thiện: cho người nghèo nhất (theo tài sản) nửa tiền mặt', () => {
    const { v, pl, own, drawBad } = make(3);
    pl(0).cash = 3000;
    pl(1).cash = 800;
    own([39], 'p1', 4);
    pl(2).cash = 1000;
    drawBad((c) => !!c.giveHalf);
    expect(v().cash.p0).toBe(1500);
    expect(v().cash.p2).toBe(2500);
    expect(v().cash.p1).toBe(800);
  });

  it('Động đất: mọi công trình sập 1 cấp; chưa xây gì thì mất 25% tài sản', () => {
    const a = make();
    a.own([1], 'p0', 1);
    a.own([39], 'p0', 4);
    a.own([5], 'p0', 2);
    a.drawBad((c) => !!c.quake);
    expect(a.v().houses).toEqual({ 39: 3, 5: 1 });
    expect(a.v().cash.p0).toBe(1500);
    const b = make();
    b.drawBad((c) => !!c.quake);
    expect(b.v().cash.p0).toBe(1500 - 380);
  });

  it('Đâm xe sang: đền người giàu nhất 25% tài sản, thiếu thì phải bán nhà', () => {
    const a = make(3);
    a.pl(0).cash = 4000;
    a.pl(2).cash = 9000;
    a.drawBad((c) => !!c.sue);
    expect(a.v().cash.p0).toBe(3000);
    expect(a.v().cash.p2).toBe(10000);
    const b = make();
    b.pl(0).cash = 20;
    b.own([39], 'p0', 2);
    b.drawBad((c) => !!c.sue);
    expect(b.v().step).toBe('debt');
    expect(b.v().debt?.to).toBe('p1');
  });

  it('phạt nặng mà trắng tay thì phá sản, không bao giờ âm tiền', () => {
    const { v, pl, drawBad } = make();
    pl(0).cash = 40;
    drawBad((c) => c.lossPct === 0.3);
    expect(v().cash.p0).toBeGreaterThanOrEqual(0);
    expect(v().bankrupt).toContain('p0');
  });
});

describe('Thăm tù', () => {
  it('ghé Nhà tù khi có người đang ngồi tù: mất 20% tài sản, chia đều cho họ', () => {
    const { v, pl, own, rollFrom } = make(3);
    pl(1).jail = 1; pl(1).pos = 10;
    pl(2).jail = 0; pl(2).pos = 10;
    pl(0).cash = 4000;
    own([39], 'p0', 4); // 400 + 4 × 150 = 1000 -> tài sản 5000
    rollFrom(6); // 6 + 4 = 10
    expect(v().pos.p0).toBe(10);
    expect(visitFee(5000)).toBe(1000);
    expect(v().cash.p1).toBe(1500 + 500);
    expect(v().cash.p2).toBe(1500 + 500);
    expect(v().cash.p0).toBe(4000 - 1000);
    expect(v().log.filter((l) => l.kind === 'rent' && l.text.includes('thăm nuôi'))).toHaveLength(2);
  });

  it('không ai ở tù thì ghé thăm miễn phí; người vừa bị bắt vào tù không phải trả', () => {
    const a = make();
    a.rollFrom(6);
    expect(a.v().cash.p0).toBe(1500);
    const b = make();
    b.pl(1).jail = 0; b.pl(1).pos = 10;
    b.rollFrom(26, 2, 2); // ô 30 Vào tù
    expect(b.v().jail.p0).toBe(0);
    expect(b.v().cash.p1).toBe(1500);
  });

  it('thiếu tiền thăm nuôi thì phải bán nhà', () => {
    const { v, pl, own, rollFrom } = make();
    pl(1).jail = 0; pl(1).pos = 10;
    pl(0).cash = 10;
    own([39], 'p0');
    rollFrom(6);
    expect(v().step).toBe('debt');
    expect(v().debt).toMatchObject({ to: 'p1' });
  });
});

describe('Xuất phát bù người yếu', () => {
  it('bằng nhau thì 500$; càng nghèo so với cả bàn càng được nhiều, càng giàu càng ít', () => {
    expect(startBonus(1500, [1500, 1500])).toBe(500);
    // một người 5.000$, một người 500$: trung bình 2.750$
    expect(startBonus(500, [5000, 500])).toBe(2000); // người sắp thua: đụng trần 2.000$
    expect(startBonus(5000, [5000, 500])).toBe(280); // người dẫn đầu: 500 × 2750/5000
    expect(startBonus(100_000, [100_000, 500])).toBe(250);
    expect(startBonus(100_000, [100_000, 500, 500, 500, 500])).toBe(100); // sàn 100$
    const table = [200, 1000, 3000, 9000];
    const got = table.map((w) => startBonus(w, table));
    for (let i = 1; i < got.length; i++) expect(got[i]).toBeLessThanOrEqual(got[i - 1]);
    expect(got[0]).toBeGreaterThan(got[3] * 5);
  });

  it('đi qua Xuất phát: người nghèo nhận nhiều hơn hẳn người giàu', () => {
    const poor = make();
    poor.pl(0).cash = 500;
    poor.pl(1).cash = 5000;
    poor.rollFrom(38, 1, 2); // 39, 0, 1
    expect(poor.v().cash.p0).toBe(500 + 2000);
    expect(poor.v().log.some((l) => l.kind === 'start' && l.text.includes('2.000$'))).toBe(true);
    const rich = make();
    rich.pl(0).cash = 5000;
    rich.pl(1).cash = 500;
    rich.rollFrom(38, 1, 2);
    expect(rich.v().cash.p0).toBe(5000 + 280);
  });
});

describe('Sự kiện chỉ xảy ra khi đi vào ô', () => {
  it('qua nhiều vòng mà không dẫm ô sự kiện thì không có thẻ nào bật lên, tiền không đổi', () => {
    const { g, v, pl, push, settle } = make();
    for (let t = 0; t < 6; t++) {
      const who = t % 2;
      pl(who).pos = 10; // từ Nhà tù đổ 1+2 tới ô 13 Nha Trang (đất trống)
      push(1, 2);
      expect(g.action(`p${who}`, { type: 'roll' }).ok).toBe(true);
      settle();
      expect(g.action(`p${who}`, { type: 'skip' }).ok).toBe(true);
      vi.advanceTimersByTime(3000);
      expect(v().card).toBeNull();
    }
    expect(v().cash).toEqual({ p0: 1500, p1: 1500 });
  });

  it('tiền thuê hiển thị trên ô khớp tiền thật phải trả', () => {
    const { v, own, inner, rollFrom, pl } = make();
    own([37, 39], 'p1', 3);
    (inner as unknown as { hostCell: number }).hostCell = 39;
    pl(0).cash = 20000;
    const shown = baseRentAt(39, v().owners, v().houses) * rentMultOf(39, { hostCell: 39 });
    rollFrom(35);
    expect(v().cash.p1).toBe(1500 + shown);
  });

  it('máy chơi biết dùng bước chọn ô', () => {
    const { g, v, own, drawGood } = make();
    own([1, 3], 'p0');
    drawGood((c) => c.pick === 'hotel');
    vi.advanceTimersByTime(8000);
    const act = g.botAction('p0') as Extract<GameAction, { type: 'tp_pick' }>;
    expect(act.type).toBe('tp_pick');
    expect(g.action('p0', act).ok).toBe(true);
    expect(v().houses[act.cell]).toBe(TYPHU_MAX_HOUSES);
  });
});

describe('Thẻ đợt 2', () => {
  /** ô đang chờ mua: bỏ qua cho hết lượt */
  const pass = (m: ReturnType<typeof make>, who: string) => {
    if (m.v().step === 'buy') m.g.action(who, { type: 'skip' });
    vi.advanceTimersByTime(9000);
  };

  it('Kẹt xe: mất lượt kế tiếp, kể cả đang đổ đôi', () => {
    const m = make(3);
    m.drawBad((c) => !!c.skip);
    expect(m.v().skips?.p0).toBe(1);
    vi.advanceTimersByTime(9000);
    expect(m.v().currentPlayerId).toBe('p1'); // đổ đôi mà không được tung tiếp
    m.rollFrom(0, 1, 2, 1);
    pass(m, 'p1');
    expect(m.v().currentPlayerId).toBe('p2');
    m.rollFrom(0, 1, 2, 2);
    pass(m, 'p2');
    expect(m.v().currentPlayerId).toBe('p1'); // p0 bị bỏ qua
    expect(m.v().skips?.p0).toBe(0);
    expect(m.v().log.some((l) => l.text === 'P0 kẹt xe, mất lượt 🚗')).toBe(true);
  });

  it('Thu tiền gấp đôi / Xui tận mạng: tiền thuê x2, có cả hai thì x4, dùng xong là hết', () => {
    const m = make();
    m.own([39], 'p0');
    m.drawGood((c) => !!c.boost);
    expect(m.v().boosts?.p0).toBe(1);
    vi.advanceTimersByTime(9000);
    (m.g as unknown as { curses: Record<string, number> }).curses.p1 = 1;
    m.rollFrom(35, 1, 3, 1); // p1: 36, 37, 38 (BOT -30), 39 Sài Gòn
    const rent = rentOf(39, 0, false) * 4;
    expect(m.v().cash.p1).toBe(1500 - 30 - rent);
    expect(m.v().cash.p0).toBe(1500 + rent);
    expect(m.v().boosts?.p0).toBe(0);
    expect(m.v().curses?.p1).toBe(0);
    expect(m.v().log.some((l) => l.kind === 'rent' && l.text.includes('Thu gấp đôi') && l.text.includes('Xui x2'))).toBe(true);
  });

  it('Thu mua cưỡng chế: chọn đất chưa xây của đối thủ, trả đúng giá gốc', () => {
    const { g, v, own, drawGood } = make();
    own([1, 39], 'p1');
    own([37], 'p1', 1); // có nhà: không mua được
    drawGood((c) => c.pick === 'grab');
    expect(v().pick).toEqual({ mode: 'grab', cells: [1, 39] });
    vi.advanceTimersByTime(8000);
    expect(g.botAction('p0')).toEqual({ type: 'tp_pick', cell: 39 }); // máy chọn ô đắt nhất
    expect(g.action('p0', { type: 'tp_pick', cell: 39 }).ok).toBe(true);
    expect(v().owners[39]).toBe('p0');
    expect(v().cash.p0).toBe(1500 - 400);
    expect(v().cash.p1).toBe(1500 + 400);
    expect(v().card).toMatchObject({ title: 'Thu mua', good: true });
  });

  it('Bị giải tỏa: mất đất chưa xây đắt nhất, đền 1/4 giá; không có đất thì mất 20%', () => {
    const a = make();
    a.own([1, 39], 'p0');
    a.own([37], 'p0', 2);
    a.drawBad((c) => !!c.seize);
    expect(a.v().owners[39]).toBeUndefined();
    expect(a.v().owners[1]).toBe('p0');
    expect(a.v().cash.p0).toBe(1500 + 100);
    const b = make();
    b.drawBad((c) => !!c.seize);
    expect(b.v().cash.p0).toBe(1500 - 300);
  });

  it('Bị thâu tóm: người nghèo nhất lấy không đất chưa xây đắt nhất; không có đất thì đưa họ 20%', () => {
    const a = make(3);
    a.own([1, 39], 'p0');
    a.pl(1).cash = 900;
    a.pl(2).cash = 3000;
    a.drawBad((c) => !!c.robbed);
    expect(a.v().owners[39]).toBe('p1');
    expect(a.v().cash.p0).toBe(1500);
    const b = make(3);
    b.pl(1).cash = 900;
    b.drawBad((c) => !!c.robbed);
    expect(b.v().cash.p0).toBe(1500 - 300);
    expect(b.v().cash.p1).toBe(900 + 300);
  });

  it('Lệnh truy nã: người giàu nhất (chưa ở tù) vào tù ngay', () => {
    const { v, pl, drawGood } = make(3);
    pl(1).cash = 5000;
    drawGood((c) => !!c.jailRichest);
    expect(v().pos.p1).toBe(TYPHU_JAIL);
    expect('p1' in v().jail).toBe(true);
    expect('p0' in v().jail).toBe(false);
  });

  it('Thêm lượt: được tung tiếp sau khi đọc thẻ', () => {
    const { v, drawGood } = make();
    drawGood((c) => !!c.again);
    expect(v().step).toBe('wait');
    vi.advanceTimersByTime(9000);
    expect(v().currentPlayerId).toBe('p0');
    expect(v().step).toBe('roll');
  });

  it('Thừa kế: nhận không ô đất trống rẻ nhất', () => {
    const { v, own, drawGood } = make();
    own([1], 'p1');
    drawGood((c) => !!c.freeLand);
    const cheapest = TYPHU_BOARD.flatMap((c, i) => (c.kind === 'land' && i !== 1 ? [{ i, p: c.price }] : [])).sort((x, y) => x.p - y.p)[0].i;
    expect(v().owners[cheapest]).toBe('p0');
    expect(v().cash.p0).toBe(1500);
  });

  it('Được cấp phép xây: mọi công trình chưa tối đa lên 1 cấp; Sửa nhà: mỗi cấp tốn 4% tài sản', () => {
    const a = make();
    a.own([1], 'p0', 1);
    a.own([39], 'p0', TYPHU_MAX_HOUSES);
    a.own([5], 'p0', 1);
    a.drawGood((c) => !!c.boom);
    expect(a.v().houses[1]).toBe(2);
    expect(a.v().houses[39]).toBe(TYPHU_MAX_HOUSES);
    expect(a.v().houses[5]).toBe(Math.min(2, maxLevelOf(5)));
    const b = make();
    b.own([1], 'p0', 1);
    b.own([39], 'p0', 4);
    const worth = 1500 + assetValueOf('p0', b.v().owners, b.v().houses);
    b.drawBad((c) => !!c.repair);
    expect(b.v().cash.p0).toBe(1500 - pctOf(worth, 5 * 0.04, 100));
  });

  it('tiền mặt: Cổ phiếu tăng trần +40%, Cướp giật -40%, Đổi đời ngược đổi với người ít tiền nhất', () => {
    const a = make();
    a.pl(0).cash = 2000;
    a.drawGood((c) => !!c.gainCashPct);
    expect(a.v().cash.p0).toBe(2800);
    const b = make();
    b.pl(0).cash = 2000;
    b.drawBad((c) => !!c.lossCashPct);
    expect(b.v().cash.p0).toBe(1200);
    const c3 = make(3);
    c3.pl(0).cash = 5000;
    c3.pl(1).cash = 200;
    c3.pl(2).cash = 900;
    c3.drawBad((c) => !!c.swapPoor);
    expect(c3.v().cash.p0).toBe(200);
    expect(c3.v().cash.p1).toBe(5000);
  });
});

describe('Thời gian đọc thẻ', () => {
  it('thẻ dài nằm lâu hơn thẻ ngắn; chơi nhanh rút bớt nhưng không dưới một nửa', () => {
    const short = typhuCardReadMs('Quên ví, lùi lại 3 ô');
    const long = typhuCardReadMs(TYPHU_CARDS.find((c) => c.pick === 'grab')!.text);
    expect(short).toBeGreaterThanOrEqual(2500);
    expect(long).toBeGreaterThan(short + 2000);
    expect(long).toBeLessThanOrEqual(7000);
    expect(typhuCardReadMs('x'.repeat(200), 3)).toBeGreaterThanOrEqual(3500);
  });

  it('chưa đọc xong thẻ thì chưa sang lượt người khác', () => {
    const { v, drawGood } = make();
    drawGood((c) => !!c.steal);
    const hold = typhuCardReadMs(v().card!.text);
    vi.advanceTimersByTime(hold - 200);
    expect(v().currentPlayerId).toBe('p0');
    vi.advanceTimersByTime(1500);
    expect(v().currentPlayerId).toBe('p1');
  });
});

describe('Xếp đất ngẫu nhiên mỗi ván', () => {
  const lcg = (seed: number) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; };
  const priceOf = (k: number) => (TYPHU_TEMPLATE[k] as { price: number }).price;

  it('ô đặc biệt đứng yên, 22 ô đất xáo lại, xen kẽ một rẻ một đắt, mỗi ván một kiểu', () => {
    const seen = new Set<string>();
    const lands = TYPHU_TEMPLATE.flatMap((c, i) => (c.kind === 'land' ? [i] : []));
    const half = lands.length / 2;
    const cheapSet = new Set([...lands].sort((x, y) => priceOf(x) - priceOf(y)).slice(0, half));
    for (let seed = 1; seed <= 30; seed++) {
      const layout = typhuLayout(lcg(seed));
      expect([...layout].sort((x, y) => x - y)).toEqual(TYPHU_TEMPLATE.map((_, i) => i));
      TYPHU_TEMPLATE.forEach((c, i) => { if (c.kind !== 'land') expect(layout[i]).toBe(i); else expect(TYPHU_TEMPLATE[layout[i]].kind).toBe('land'); });
      // hai ô đất liền nhau (theo thứ tự trên bàn) luôn một rẻ một đắt
      const cheap = lands.map((pos) => cheapSet.has(layout[pos]));
      for (let k = 1; k < cheap.length; k++) expect(cheap[k]).not.toBe(cheap[k - 1]);
      // màu (bộ) theo vị trí như bàn mẫu: các ô liền nhau vẫn cùng bộ; giá nhà đi theo đất
      const board = typhuBoardOf(layout);
      for (const pos of lands) {
        const c = board[pos] as Extract<(typeof board)[number], { kind: 'land' }>;
        const from = TYPHU_TEMPLATE[layout[pos]] as typeof c;
        expect(c.group).toBe((TYPHU_TEMPLATE[pos] as typeof c).group);
        expect(c.name).toBe(from.name);
        expect(c.price).toBe(from.price);
        expect(withTyPhuBoard(board, () => upgradeCostOf(pos))).toBe(TYPHU_GROUPS[from.group].house);
      }
      seen.add(layout.join(','));
    }
    expect(seen.size).toBe(30);
  });

  it('bàn xáo: đủ bộ màu (các ô liền nhau) thì tiền thuê x2', () => {
    const board = typhuBoardOf(typhuLayout(lcg(42)));
    withTyPhuBoard(board, () => {
      const owners: Record<number, string> = {};
      for (const i of groupCells('nau')) owners[i] = 'p1';
      expect(groupCells('nau')).toEqual([1, 3]);
      expect(baseRentAt(3, owners, {})).toBe(rentOf(3, 0, false) * 2);
      delete owners[1];
      expect(baseRentAt(3, owners, {})).toBe(rentOf(3, 0, false));
    });
  });

  it('ván xáo bàn: tên, giá, tiền thuê đều theo bàn của ván; bàn mẫu ngoài ván không đổi', () => {
    const q: number[] = [];
    let s = 3;
    const ctx = {
      rng: () => { const v = q.shift(); if (v !== undefined) return (v - 1) / 6 + 0.01; s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; },
      rollDice: (_i: unknown, r: () => number) => ({ dice: [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)] as [number, number], frames: [], ms: 0, fps: 30 }),
      dict: smallDict(), settings: { ludoPieces: 4 }, turnMs: 20_000,
      hostId: () => 'p0', isConnected: () => true, changed: () => {}, finish: () => {}, learnWord: () => {},
    } as unknown as EngineContext;
    const g = new TyPhuGame(ctx, { shuffleBoard: true });
    g.start([{ id: 'p0', name: 'P0' }, { id: 'p1', name: 'P1' }]);
    const view = () => g.view() as TyPhuView & { movement: { endsAt: number } | null };
    const layout = view().layout!;
    expect(layout).toHaveLength(40);
    const board = typhuBoardOf(layout);
    const inner = g as unknown as { owners: Record<number, string>; players: { pos: number }[] };
    inner.owners[3] = 'p1';
    inner.players[0].pos = 0;
    q.push(1, 2);
    expect(g.action('p0', { type: 'roll' }).ok).toBe(true);
    while (view().movement) vi.advanceTimersByTime(view().movement!.endsAt - Date.now());
    const rent = withTyPhuBoard(board, () => rentOf(3, 0, false));
    expect(view().cash.p0).toBe(1500 - rent);
    expect(view().log.some((l) => l.kind === 'rent' && l.text.includes(board[3].name))).toBe(true);
    expect(TYPHU_BOARD[3]).toBe(TYPHU_TEMPLATE[3]); // ngoài ván vẫn là bàn mẫu
  });
});

describe('Bàn cờ', () => {
  it('hai chồng thẻ dài bằng nhau, thẻ Cơ hội không trừ tiền, thẻ Rủi ro không cộng tiền', () => {
    expect(TYPHU_CARDS).toHaveLength(TYPHU_COMMUNITY_CARDS.length);
    expect(TYPHU_CARDS.length).toBeGreaterThanOrEqual(25);
    for (const c of TYPHU_CARDS) expect(!c.lossPct && !c.giveHalf && !c.quake && !c.sue && !c.treatPct).toBe(true);
    for (const c of TYPHU_CARDS) expect(!c.lossCashPct && !c.seize && !c.robbed && !c.skip && !c.curse && !c.swapPoor && !c.repair).toBe(true);
    for (const c of TYPHU_COMMUNITY_CARDS) expect(!c.gainPct && !c.pick && !c.steal && !c.swap && !c.eachPct).toBe(true);
    for (const c of TYPHU_COMMUNITY_CARDS) expect(!c.gainCashPct && !c.freeLand && !c.boom && !c.jailRichest && !c.again && !c.boost).toBe(true);
    for (const c of [...TYPHU_CARDS, ...TYPHU_COMMUNITY_CARDS]) if (c.goto !== undefined) expect(c.goto).toBeGreaterThanOrEqual(0);
    expect(TYPHU_BOARD.some((c) => c.kind === 'toll')).toBe(true);
  });
});

describe('Tòa án', () => {
  /** ô Tòa án ở 12: từ ô 8 đổ 1+3 */
  const toCourt = (m: ReturnType<typeof make>) => {
    m.rollFrom(8, 1, 3);
    expect(m.v().pos.p0).toBe(12);
    expect(m.v().step).toBe('court');
  };

  it('dừng ở Tòa án thì chọn người để kiện: mọi đối thủ còn chơi, kể cả đang ngồi tù', () => {
    const m = make(4);
    m.pl(2).jail = 0;
    m.pl(2).pos = TYPHU_JAIL;
    (m.inner.players[3] as unknown as { bankrupt: boolean }).bankrupt = true;
    toCourt(m);
    expect(m.v().court?.targets).toEqual(['p1', 'p2']);
    expect(m.g.action('p0', { type: 'tp_sue', target: 'p0' }).ok).toBe(false); // tự kiện mình
    expect(m.g.action('p0', { type: 'tp_sue', target: 'p3' }).ok).toBe(false); // đã phá sản
    expect(m.g.action('p0', { type: 'tp_sue', target: 'nobody' }).ok).toBe(false);
    expect(m.g.action('p1', { type: 'tp_sue', target: 'p0' }).ok).toBe(false); // không phải lượt
    expect(m.g.action('p0', { type: 'tp_portal', cell: 1 }).ok).toBe(false); // không phải ô cổng
  });

  it('thắng kiện: bị đơn bồi thường 30% TỔNG tài sản của họ (tính cả đất, nhà)', () => {
    const m = make();
    m.pl(1).cash = 3000;
    m.own([39], 'p1'); // Sài Gòn 400$: tổng tài sản 3.400$
    toCourt(m);
    m.push(6, 5, 2, 1); // nguyên đơn 11, bị đơn 3
    expect(m.g.action('p0', { type: 'tp_sue', target: 'p1' }).ok).toBe(true);
    expect(courtStake(3400)).toBe(1020);
    expect(m.v().cash.p0).toBe(1500 + 1020);
    expect(m.v().cash.p1).toBe(3000 - 1020);
    expect(m.v().card).toMatchObject({ title: 'Tòa án', good: true });
    expect(m.v().card?.text).toContain('11 – 3');
    expect(m.v().log.at(-1)).toMatchObject({ kind: 'rent', text: 'P1 thua kiện ⚖️, bồi thường 1.020$ cho P0' });
  });

  it('thua kiện: nguyên đơn bồi thường 30% tổng tài sản của chính mình', () => {
    const m = make();
    m.pl(1).cash = 4000;
    toCourt(m);
    m.push(1, 1, 6, 6);
    expect(m.g.action('p0', { type: 'tp_sue', target: 'p1' }).ok).toBe(true);
    expect(courtStake(1500)).toBe(450);
    expect(m.v().cash.p0).toBe(1500 - 450);
    expect(m.v().cash.p1).toBe(4000 + 450);
    expect(m.v().card).toMatchObject({ title: 'Tòa án', good: false });
    expect(m.v().log.at(-1)).toMatchObject({ kind: 'rent', text: 'P0 thua kiện ⚖️, bồi thường 450$ cho P1' });
  });

  it('hòa: tòa hoãn xử, không ai mất đồng nào', () => {
    const m = make();
    toCourt(m);
    m.push(3, 4, 5, 2);
    expect(m.g.action('p0', { type: 'tp_sue', target: 'p1' }).ok).toBe(true);
    expect(m.v().cash).toEqual({ p0: 1500, p1: 1500 });
    expect(m.v().card?.text).toContain('Hòa');
  });

  it('bị đơn thua mà thiếu tiền mặt: tòa kê biên, bán bớt nhà của họ cho đủ', () => {
    const m = make();
    m.pl(1).cash = 250;
    m.own([39], 'p1', 2);
    toCourt(m);
    const stake = courtStake(250 + assetValueOf('p1', m.inner.owners, m.inner.houses));
    expect(stake).toBe(290);
    m.push(6, 6, 1, 1);
    expect(m.g.action('p0', { type: 'tp_sue', target: 'p1' }).ok).toBe(true);
    expect(m.v().cash.p0).toBe(1500 + stake);
    expect(m.v().houses[39]).toBe(1); // bán 1 nhà là đủ
    expect(m.v().owners[39]).toBe('p1');
    expect(m.v().cash.p1).toBe(250 + resaleOf(upgradeCostOf(39)) - stake);
    expect(m.v().card?.text).toContain('kê biên');
  });

  it('nguyên đơn thua mà thiếu tiền: tự chọn bán nhà đất như mọi khoản nợ', () => {
    const m = make();
    m.pl(0).cash = 0;
    m.own([1], 'p0');
    toCourt(m);
    m.push(1, 1, 6, 6);
    expect(m.g.action('p0', { type: 'tp_sue', target: 'p1' }).ok).toBe(true);
    expect(m.v().step).toBe('debt');
    expect(m.v().debt).toMatchObject({ amount: 100, to: 'p1' });
  });

  it('không kiện ai thì thôi; treo máy quá lâu cũng coi như không kiện', () => {
    const a = make();
    toCourt(a);
    expect(a.g.action('p0', { type: 'skip' }).ok).toBe(true);
    expect(a.v().log.at(-1)?.text).toBe('P0 không kiện ai');
    expect(a.v().cash).toEqual({ p0: 1500, p1: 1500 });
    const b = make();
    toCourt(b);
    vi.advanceTimersByTime(61_000);
    expect(b.v().log.some((l) => l.text === 'P0 không kiện ai')).toBe(true);
  });

  it('máy chỉ kiện người giàu hơn mình, giàu nhất trước', () => {
    const a = make(3);
    toCourt(a);
    expect(a.g.botAction('p0')).toEqual({ type: 'skip' }); // ai cũng bằng mình: thắng thua như nhau, không kiện
    const b = make(3);
    b.pl(1).cash = 3000;
    b.pl(2).cash = 6000;
    toCourt(b);
    expect(b.g.botAction('p0')).toEqual({ type: 'tp_sue', target: 'p2' });
  });
});

describe('Cổng dịch chuyển', () => {
  /** ô Cổng ở 28: từ ô 24 đổ 1+3 */
  const toPortal = (m: ReturnType<typeof make>) => {
    m.rollFrom(24, 1, 3);
    expect(m.v().pos.p0).toBe(28);
    expect(m.v().step).toBe('portal');
  };
  const bank = TYPHU_BOARD.findIndex((c) => c.kind === 'bank');

  it('chọn được mọi ô trừ chính cổng và Ngân hàng', () => {
    const m = make();
    toPortal(m);
    const cells = m.v().portal?.cells ?? [];
    expect(cells).toHaveLength(38);
    expect(cells).not.toContain(28);
    expect(cells).not.toContain(bank);
    expect(m.g.action('p0', { type: 'tp_portal', cell: bank }).ok).toBe(false);
    expect(m.g.action('p0', { type: 'tp_portal', cell: 28 }).ok).toBe(false);
    expect(m.g.action('p0', { type: 'tp_portal', cell: 40 }).ok).toBe(false);
    expect(m.g.action('p0', { type: 'tp_sue', target: 'p1' }).ok).toBe(false); // không phải ô Tòa án
  });

  it('bay tới ô đã chọn rồi xử lý ô đó, không tính qua Xuất phát', () => {
    const m = make();
    toPortal(m);
    expect(m.g.action('p0', { type: 'tp_portal', cell: 3 }).ok).toBe(true);
    expect(m.v().movement).toMatchObject({ kind: 'fly', from: 28, to: 3 });
    m.settle();
    expect(m.v().pos.p0).toBe(3);
    expect(m.v().step).toBe('buy');
    expect(m.v().pendingBuy).toBe(3);
    expect(m.v().cash.p0).toBe(1500); // không nhận tiền Xuất phát
  });

  it('bay tới ô Cơ hội thì được rút thẻ', () => {
    const m = make();
    toPortal(m);
    m.push({ card: TYPHU_CARDS.findIndex((c) => c.gainPct === 0.3) });
    expect(m.g.action('p0', { type: 'tp_portal', cell: 7 }).ok).toBe(true);
    m.settle();
    expect(m.v().card?.good).toBe(true);
    expect(m.v().cash.p0).toBe(1500 + 450);
  });

  it('đứng yên thì thôi; treo máy quá lâu cũng đứng yên', () => {
    const a = make();
    toPortal(a);
    expect(a.g.action('p0', { type: 'skip' }).ok).toBe(true);
    expect(a.v().pos.p0).toBe(28);
    expect(a.v().log.at(-1)?.text).toBe('P0 đứng yên ở Cổng dịch chuyển');
    const b = make();
    toPortal(b);
    vi.advanceTimersByTime(61_000);
    expect(b.v().pos.p0).toBe(28);
  });

  it('máy bay tới chỗ lợi nhất: ô gom đủ bộ màu trước', () => {
    const m = make();
    m.own([37], 'p0'); // Hà Nội, thiếu Sài Gòn là đủ bộ xanh lam
    toPortal(m);
    expect(m.g.botAction('p0')).toEqual({ type: 'tp_portal', cell: 39 });
  });

  it('Sân bay không bao giờ đưa tới Tòa án hay Cổng dịch chuyển', () => {
    const m = make();
    const dests = new Set<number>();
    const inner = m.g as unknown as { pickFlight(): number; airportDest: number };
    for (let k = 0; k < 300; k++) { const d = inner.pickFlight(); dests.add(d); inner.airportDest = d; }
    for (const d of dests) expect(['court', 'portal']).not.toContain(TYPHU_BOARD[d].kind);
  });
});

describe('Bán lại được 80% giá mua', () => {
  it('đất, nhà và sao ga đều bán lại cho ngân hàng được 80% giá mua', () => {
    expect(TYPHU_SELL_RATE).toBe(0.8);
    const m = make();
    const sg = 39; // Sài Gòn: đất 400, mỗi nhà 150
    m.own([sg], 'p0', 3);
    expect(upgradeCostOf(sg)).toBe(150);
    expect(resaleOf(150)).toBe(120);
    expect(sellValueOf(sg, 3, { levels: 1 })).toBe(120);
    expect(sellValueOf(sg, 3, { land: true })).toBe(320 + 3 * 120);
    expect(m.g.action('p0', { type: 'sell', cell: sg, levels: 1 }).ok).toBe(true);
    expect(m.v().cash.p0).toBe(1500 + 120);
    expect(m.g.action('p0', { type: 'sell', cell: sg, land: true }).ok).toBe(true); // đất 320 + 2 nhà 240
    expect(m.v().cash.p0).toBe(1620 + 320 + 240);
    m.own([5], 'p0', 2); // ga 200, mỗi sao 100
    expect(m.g.action('p0', { type: 'sell', cell: 5, land: true }).ok).toBe(true);
    expect(m.v().cash.p0).toBe(2180 + 160 + 2 * 80);
  });
});
