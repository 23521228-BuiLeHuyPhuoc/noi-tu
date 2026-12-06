import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NBH_FINAL_TURNS,
  NBH_MAX_ROUNDS,
  NBH_PAYDAY_MULT,
  NBH_PENSION_MULT,
  NBH_RETIRE_BONUS,
  NBH_SECONDS,
  nbhSalary,
  nbhSnakePos,
  type NbhOutcome,
  type NbhPlayer,
  type NbhView,
} from '../../shared/src/nhabachoc';
import { NBH_BOARD, NBH_CAREER_START, NBH_JOBS, NBH_RETIRE, NBH_SIZE } from '../../shared/src/nhabachoc-board';
import type { GameResult } from '../../shared/src/types';
import { Dictionary } from '../src/dictionary';
import type { EngineContext } from '../src/games/engine';
import { NhaBacHocGame } from '../src/games/nhabachoc';
import { SMALL_WORDS, setup } from './helpers';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  for (const [i, o] of savedCells) NBH_BOARD[i].outcomes = o;
  savedCells.clear();
  vi.useRealTimers();
});

// ======================================================================
// Tiện ích
// ======================================================================

/** rng cho ra đúng mặt `f` (1..6) */
const faceRng = (f: number) => (f - 0.5) / 6;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const savedCells = new Map<number, NbhOutcome[] | undefined>();
/** thay tạm bảng kết quả của một ô (tự khôi phục sau mỗi test) */
function patchCell(i: number, outcomes: NbhOutcome[]): void {
  if (!savedCells.has(i)) savedCells.set(i, NBH_BOARD[i].outcomes);
  NBH_BOARD[i].outcomes = outcomes;
}
const ALL_FACES = [1, 2, 3, 4, 5, 6];

const cellIdx = (short: string): number => {
  const i = NBH_BOARD.findIndex((c) => c.short === short);
  if (i < 0) throw new Error(`không có ô "${short}"`);
  return i;
};

interface Opts {
  turnMs?: number;
  connected?: (id: string) => boolean;
  bot?: (id: string) => boolean;
  /** mặt xúc xắc mặc định khi hàng đợi rỗng */
  fallbackFace?: number;
  rng?: () => number;
}

function mk(n = 2, o: Opts = {}) {
  const q: number[] = [];
  let result: GameResult | null = null;
  let finishes = 0;
  const ctx: EngineContext = {
    rng: o.rng ?? (() => (q.length ? q.shift()! : faceRng(o.fallbackFace ?? 4))),
    dict: new Dictionary(SMALL_WORDS),
    settings: {},
    turnMs: o.turnMs ?? 200,
    hostId: () => 'p0',
    isConnected: o.connected ?? (() => true),
    isBot: o.bot ?? (() => false),
    changed: () => {},
    finish: (r) => { result = r; finishes += 1; },
    learnWord: () => {},
  };
  const g = new NhaBacHocGame(ctx);
  let lastMove: NbhView['movement'] = null;
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  g.start(ids.map((id, i) => ({ id, name: `Người ${i}` })));
  const priv = g as unknown as { players: Map<string, NbhPlayer>; passed: Map<string, Set<number>> };
  const t = {
    g,
    ids,
    q,
    push: (...faces: number[]) => { q.push(...faces.map(faceRng)); },
    view: (): NbhView => g.view(),
    P: (id: string): NbhPlayer => priv.players.get(id)!,
    passed: (id: string): Set<number> => priv.passed.get(id)!,
    roll: (id: string) => g.action(id, { type: 'nbh_roll' }),
    result: () => result,
    finishes: () => finishes,
    /** chuyển động gần nhất đã thấy (view.movement bị xoá khi sang lượt mới) */
    lastMove: () => lastMove,
    /** chạy các bước chuyển động / hiện kết quả tới khi cần người chơi bấm (hoặc hết ván) */
    settle: () => {
      for (let i = 0; i < 60; i++) {
        const mv = g.view().movement;
        if (mv) lastMove = mv;
        const ph = g.view().phase;
        if (ph !== 'moving' && ph !== 'result') return;
        vi.advanceTimersToNextTimer();
      }
      throw new Error('settle: kẹt');
    },
    /** đặt quân đứng trước ô `idx`, đổ 1, đi tới ô và dừng ở bước quay số phận */
    toFate: (id: string, idx: number) => {
      t.P(id).pos = idx - 1;
      t.push(1);
      expect(t.roll(id)).toEqual({ ok: true });
      t.settle();
      expect(g.view().phase).toBe('fate');
      expect(g.view().fate).toMatchObject({ playerId: id, cell: idx, value: null, outcomeIndex: null });
    },
    /** quay số phận mặt `f` (chưa chờ hiện kết quả) */
    fateRoll: (id: string, f: number) => {
      t.push(f);
      expect(t.roll(id)).toEqual({ ok: true });
    },
    /** một lượt trọn vẹn: đổ `r`, rồi nếu cần quay số phận mặt `f` */
    turn: (id: string, r: number, f?: number) => {
      expect(g.view().turn).toBe(id);
      expect(g.view().phase).toBe('roll');
      t.push(r);
      expect(t.roll(id)).toEqual({ ok: true });
      t.settle();
      if (f !== undefined) {
        expect(g.view().phase).toBe('fate');
        t.fateRoll(id, f);
        t.settle();
      }
    },
    /** tới ô `idx`, quay mặt `f`, áp dụng kết quả */
    land: (id: string, idx: number, f: number) => {
      t.toFate(id, idx);
      t.fateRoll(id, f);
      t.settle();
    },
    /** tự chơi (đổ/quay ngay khi tới lượt) tới hết ván; trả về số lần đổ của từng người */
    playOut: (max = 20000) => {
      const rolls: Record<string, number> = {};
      for (let i = 0; i < max; i++) {
        const v = g.view();
        if (v.phase === 'ended') return rolls;
        if (v.phase === 'roll') {
          rolls[v.turn] = (rolls[v.turn] ?? 0) + 1;
          g.action(v.turn, { type: 'nbh_roll' });
        } else if (v.phase === 'fate' && v.fate?.value === null) {
          g.action(v.turn, { type: 'nbh_roll' });
        } else {
          vi.advanceTimersToNextTimer();
        }
      }
      throw new Error('playOut: không kết thúc');
    },
  };
  return t;
}
type T = ReturnType<typeof mk>;

// ======================================================================
// 1. Dữ liệu bàn cờ
// ======================================================================

describe('nhabachoc: dữ liệu bàn cờ', () => {
  const faceCover = (outs: NbhOutcome[]) => outs.flatMap((o) => o.faces).sort((a, b) => a - b);

  it('90 ô; ô 0 là Chào đời, ô 89 là Nghỉ hưu', () => {
    expect(NBH_BOARD).toHaveLength(90);
    expect(NBH_SIZE).toBe(90);
    expect(NBH_RETIRE).toBe(89);
    expect(NBH_BOARD[0].kind).toBe('start');
    expect(NBH_BOARD[89].kind).toBe('retire');
    expect(NBH_CAREER_START).toBe(50);
    expect(NBH_BOARD.filter((c) => c.kind === 'start')).toHaveLength(1);
    expect(NBH_BOARD.filter((c) => c.kind === 'retire')).toHaveLength(1);
  });

  it('cổng đúng ở ô 11/21/31/41/49, mỗi cổng có dòng pass và mọi dòng không pass đều retake hoặc goto', () => {
    const gates = NBH_BOARD.flatMap((c, i) => (c.kind === 'gate' ? [i] : []));
    expect(gates).toEqual([11, 21, 31, 41, 49]);
    for (const i of gates) {
      const outs = NBH_BOARD[i].outcomes!;
      expect(outs.some((o) => o.pass), `cổng ${i} thiếu dòng pass`).toBe(true);
      for (const o of outs) {
        if (!o.pass) expect(o.retake === true || o.goto !== undefined, `cổng ${i}: "${o.text}"`).toBe(true);
        if (o.pass) {
          expect(o.retake).toBeFalsy();
          expect(o.goto).toBeUndefined();
        }
      }
    }
  });

  it('mọi ô event/gate/job có bảng phủ đủ mặt 1..6 đúng một lần; start/payday/retire không có bảng', () => {
    for (const [i, c] of NBH_BOARD.entries()) {
      if (c.kind === 'event' || c.kind === 'gate' || c.kind === 'job') {
        expect(c.outcomes?.length, `ô ${i} ${c.name}`).toBeGreaterThan(0);
        expect(faceCover(c.outcomes!), `ô ${i} ${c.name}`).toEqual(ALL_FACES);
        for (const o of c.outcomes!) expect(o.text.length).toBeGreaterThan(0);
      } else {
        expect(c.outcomes, `ô ${i} ${c.kind}`).toBeUndefined();
      }
    }
  });

  it('id nghề (trong bảng và fallbackJob) đều tồn tại; goto nằm trong bàn và không phải cổng', () => {
    for (const [i, c] of NBH_BOARD.entries()) {
      if (c.fallbackJob) {
        expect(NBH_JOBS[c.fallbackJob], `ô ${i} fallbackJob`).toBeDefined();
        expect(NBH_JOBS[c.fallbackJob].requires, `ô ${i}: nghề dự phòng không được đòi bằng`).toBeUndefined();
      }
      for (const o of c.outcomes ?? []) {
        if (o.job) expect(NBH_JOBS[o.job], `ô ${i} job ${o.job}`).toBeDefined();
        if (o.goto !== undefined) {
          expect(Number.isInteger(o.goto)).toBe(true);
          expect(o.goto).toBeGreaterThanOrEqual(0);
          expect(o.goto).toBeLessThanOrEqual(NBH_RETIRE);
          expect(NBH_BOARD[o.goto].kind, `ô ${i} goto ${o.goto}`).not.toBe('gate');
        }
        if (o.pass || o.retake) expect(c.kind, `ô ${i}: pass/retake chỉ ở cổng`).toBe('gate');
      }
    }
  });

  it('ô nghề: bằng cấp của ô khớp bằng của nghề trong bảng; ô có fallbackJob phải có requires', () => {
    for (const [i, c] of NBH_BOARD.entries()) {
      if (c.kind !== 'job') continue;
      for (const o of c.outcomes!) {
        if (o.job) expect(NBH_JOBS[o.job].requires, `ô ${i} ${c.name}`).toBe(c.requires);
      }
      if (c.fallbackJob) expect(c.requires, `ô ${i}`).toBeDefined();
    }
  });

  it('tên ngắn ≤ 12 ký tự, đủ trường bắt buộc', () => {
    for (const [i, c] of NBH_BOARD.entries()) {
      expect(Array.from(c.short.normalize('NFC')).length, `ô ${i} "${c.short}"`).toBeLessThanOrEqual(12);
      expect(c.short.length).toBeGreaterThan(0);
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.emoji.length).toBeGreaterThan(0);
      expect(c.desc.length).toBeGreaterThan(0);
    }
  });

  it('nghề: có đủ nghề bắt buộc, ≥ 30 nghề, ≥ 26 ô nghề, 3 ô lĩnh lương; lương hợp lệ', () => {
    for (const id of ['ban_ve_so', 'tho_ho', 'phu_ho', 'ban_bao', 'giao_vien', 'bac_si', 'y_ta', 'lao_cong', 'cong_nhan']) {
      expect(NBH_JOBS[id], id).toBeDefined();
    }
    const jobs = Object.values(NBH_JOBS);
    expect(jobs.length).toBeGreaterThanOrEqual(30);
    expect(new Set(jobs.map((j) => j.id)).size).toBe(jobs.length);
    for (const j of jobs) {
      expect(NBH_JOBS[j.id]).toBe(j);
      expect(Number.isInteger(j.salary) && j.salary > 0).toBe(true);
    }
    expect(NBH_BOARD.filter((c) => c.kind === 'job').length).toBeGreaterThanOrEqual(26);
    expect(NBH_BOARD.filter((c) => c.kind === 'payday')).toHaveLength(3);
  });

  it('các giai đoạn đi theo thứ tự tăng dần dọc đường', () => {
    const order = ['nha', 'mau_giao', 'cap1', 'cap2', 'cap3', 'dai_hoc', 'di_lam', 'nghi_huu'];
    let last = 0;
    for (const c of NBH_BOARD) {
      const k = order.indexOf(c.stage);
      expect(k).toBeGreaterThanOrEqual(last);
      last = k;
    }
    expect(NBH_BOARD[NBH_CAREER_START].stage).toBe('di_lam');
  });
});

// ======================================================================
// 2. nbhSalary / nbhSnakePos
// ======================================================================

describe('nbhSalary', () => {
  it('0 khi chưa có nghề; lương nghề + tăng lương; không âm', () => {
    expect(nbhSalary({ job: null, raise: 5 }, NBH_JOBS)).toBe(0);
    expect(nbhSalary({ job: 'bac_si', raise: 0 }, NBH_JOBS)).toBe(14);
    expect(nbhSalary({ job: 'bac_si', raise: 3 }, NBH_JOBS)).toBe(17);
    expect(nbhSalary({ job: 'cong_nhan', raise: -1 }, NBH_JOBS)).toBe(3);
    expect(nbhSalary({ job: 'ban_ve_so', raise: -50 }, NBH_JOBS)).toBe(0);
    expect(nbhSalary({ job: 'khong_co', raise: 4 }, NBH_JOBS)).toBe(4);
    expect(nbhSalary({ job: 'khong_co', raise: -4 }, NBH_JOBS)).toBe(0);
  });
});

describe('nbhSnakePos', () => {
  it('hàng chẵn đi trái → phải, hàng lẻ phải → trái', () => {
    const cols = 10;
    expect(nbhSnakePos(0, cols)).toEqual([0, 0]);
    expect(nbhSnakePos(9, cols)).toEqual([0, 9]);
    expect(nbhSnakePos(10, cols)).toEqual([1, 9]);
    expect(nbhSnakePos(19, cols)).toEqual([1, 0]);
    expect(nbhSnakePos(20, cols)).toEqual([2, 0]);
    expect(nbhSnakePos(89, cols)).toEqual([8, 9]);
    expect(nbhSnakePos(3, 5)).toEqual([0, 3]);
    expect(nbhSnakePos(5, 5)).toEqual([1, 4]);
    expect(nbhSnakePos(7, 5)).toEqual([1, 2]);
  });

  it('ô liền nhau luôn kề nhau trên lưới và không ô nào trùng', () => {
    for (const cols of [5, 6, 9, 10]) {
      const seen = new Set<string>();
      let prev = nbhSnakePos(0, cols);
      seen.add(prev.join(','));
      for (let i = 1; i < NBH_SIZE; i++) {
        const cur = nbhSnakePos(i, cols);
        expect(Math.abs(cur[0] - prev[0]) + Math.abs(cur[1] - prev[1]), `cols ${cols} ô ${i}`).toBe(1);
        expect(cur[1]).toBeGreaterThanOrEqual(0);
        expect(cur[1]).toBeLessThan(cols);
        expect(seen.has(cur.join(','))).toBe(false);
        seen.add(cur.join(','));
        prev = cur;
      }
    }
  });
});

// ======================================================================
// 3. Engine: luồng cơ bản
// ======================================================================

describe('nhabachoc engine: luồng lượt chơi', () => {
  it('người đầu tiên ở bước roll; view đầy đủ', () => {
    const t = mk(3);
    const v = t.view();
    expect(v.type).toBe('nhabachoc');
    expect(v.phase).toBe('roll');
    expect(v.turn).toBe('p0');
    expect(v.order).toEqual(['p0', 'p1', 'p2']);
    expect(v.round).toBe(1);
    expect(v.endsAt).not.toBeNull();
    expect(v.fate).toBeNull();
    expect(v.movement).toBeNull();
    expect(v.dice).toBeNull();
    expect(v.retireOrder).toEqual([]);
    expect(v.log.length).toBeGreaterThan(0);
    for (const id of t.ids) {
      expect(v.players[id]).toMatchObject({
        pos: 0, tien: 0, job: null, raise: 0, diplomas: [], skip: 0, retake: false, retireRank: null, finalTurns: null,
      });
    }
    t.g.dispose();
  });

  it('sai người → not_your_turn; hành động lạ → bad_action; người ngoài → spectating', () => {
    const t = mk(2);
    expect(t.roll('p1')).toEqual({ ok: false, reason: 'not_your_turn' });
    expect(t.g.action('zzz', { type: 'nbh_roll' })).toEqual({ ok: false, reason: 'spectating' });
    expect(t.g.action('p0', { type: 'submit', word: 'x' } as never)).toEqual({ ok: false, reason: 'bad_action' });
    expect(t.view().phase).toBe('roll');
    t.g.dispose();
  });

  it('đổ xúc xắc: quân đi đúng số ô, movement.from/path nhất quán, không roll lại khi đang di chuyển', () => {
    const t = mk(2);
    t.push(3);
    expect(t.roll('p0')).toEqual({ ok: true });
    // bước tung xúc xắc: xúc xắc đã có, quân cờ chưa đi
    let v = t.view();
    expect(v.phase).toBe('moving');
    expect(v.dice).toMatchObject({ value: 3, playerId: 'p0' });
    expect(v.movement).toBeNull();
    expect(v.players.p0.pos).toBe(0);
    expect(v.endsAt! - Date.now()).toBe(200); // turnMs 200 rút ngắn NBH_SECONDS.dice
    expect(t.roll('p0')).toEqual({ ok: false, reason: 'not_your_turn' });
    vi.advanceTimersToNextTimer(); // hết bước tung → quân đi
    v = t.view();
    expect(v.phase).toBe('moving');
    expect(v.movement).toMatchObject({ playerId: 'p0', from: 0, path: [1, 2, 3], jump: false });
    expect(v.players.p0.pos).toBe(3);
    expect(t.roll('p0')).toEqual({ ok: false, reason: 'not_your_turn' });
    expect(t.roll('p1')).toEqual({ ok: false, reason: 'not_your_turn' });
    t.g.dispose();
  });

  it('mặt xúc xắc theo rng: biên 0 → 1, gần 1 → 6, rng ngoài khoảng vẫn an toàn', () => {
    for (const [r, face] of [[0, 1], [0.999999, 6], [1, 6], [1.5, 6], [-1, 1], [0.5, 4]] as const) {
      const t = mk(2, { rng: () => r });
      t.roll('p0');
      expect(t.view().dice?.value, `rng ${r}`).toBe(face);
      t.g.dispose();
    }
  });

  it('dừng ở ô sự kiện → bước fate (value null); nbh_roll → result đúng bảng; hết giờ result thì áp dụng', () => {
    const t = mk(2);
    t.turn('p0', 3); // dừng ở ô 3 (Lì xì Tết)
    expect(t.view().phase).toBe('fate');
    expect(t.view().fate).toMatchObject({ playerId: 'p0', cell: 3, value: null, outcomeIndex: null });
    expect(t.view().turn).toBe('p0');
    // người khác không được quay thay
    expect(t.roll('p1')).toEqual({ ok: false, reason: 'not_your_turn' });
    t.fateRoll('p0', 6);
    const v = t.view();
    expect(v.phase).toBe('result');
    expect(v.fate).toMatchObject({ value: 6, outcomeIndex: 2, cell: 3 });
    expect(NBH_BOARD[3].outcomes![2].faces).toContain(6);
    expect(v.players.p0.tien).toBe(0); // chưa áp dụng
    // đang hiện kết quả: không quay lại được
    expect(t.roll('p0')).toEqual({ ok: false, reason: 'not_your_turn' });
    t.settle();
    expect(t.view().players.p0.tien).toBe(3);
    expect(t.view().turn).toBe('p1');
    expect(t.view().phase).toBe('roll');
    expect(t.view().fate).toBeNull();
    t.g.dispose();
  });

  it('bước fate/result hết giờ mà không ai bấm thì tự quay và tự áp dụng', () => {
    const t = mk(2, { fallbackFace: 6 });
    t.push(1);
    t.roll('p0');
    vi.advanceTimersToNextTimer(); // hết bước tung xúc xắc
    vi.advanceTimersToNextTimer(); // tới ô 1 → fate
    expect(t.view().phase).toBe('fate');
    vi.advanceTimersToNextTimer(); // hết giờ fate → tự quay (rng 6)
    expect(t.view().phase).toBe('result');
    expect(t.view().fate?.value).toBe(6);
    vi.advanceTimersToNextTimer(); // hết giờ result
    expect(t.view().players.p0.tien).toBe(2);
    expect(t.view().turn).toBe('p1');
    t.g.dispose();
  });

  it('đang ở bước roll hết giờ thì tự đổ', () => {
    const t = mk(2);
    expect(t.view().phase).toBe('roll');
    vi.advanceTimersToNextTimer();
    expect(t.view().phase).toBe('moving');
    expect(t.view().dice?.playerId).toBe('p0');
    t.g.dispose();
  });

  it('mỗi ô (event/gate/job) và mỗi mặt: result khớp bảng của ô, áp dụng xong không hỏng trạng thái', () => {
    for (const [idx, c] of NBH_BOARD.entries()) {
      if (!c.outcomes) continue;
      for (const f of ALL_FACES) {
        const t = mk(2);
        t.toFate('p0', idx);
        t.fateRoll('p0', f);
        const v = t.view();
        const want = c.outcomes.findIndex((o) => o.faces.includes(f));
        expect(v.phase, `ô ${idx} mặt ${f}`).toBe('result');
        expect(v.fate).toMatchObject({ cell: idx, value: f, outcomeIndex: want });
        expect(v.log.at(-1)!.text).toContain(c.outcomes[want].text);
        t.settle();
        const p = t.view().players.p0;
        expect(p.tien).toBeGreaterThanOrEqual(0);
        expect(p.pos).toBeGreaterThanOrEqual(0);
        expect(p.pos).toBeLessThanOrEqual(NBH_RETIRE);
        t.g.dispose();
      }
    }
  });

  it('thời lượng các bước rút theo turnMs, view có endsAt/phaseSec', () => {
    const t = mk(2, { turnMs: 30_000 });
    expect(t.view().phaseSec).toBe(NBH_SECONDS.roll);
    expect(t.view().endsAt! - Date.now()).toBe(NBH_SECONDS.roll * 1000);
    t.push(2);
    t.roll('p0');
    expect(t.view().endsAt! - Date.now()).toBe(NBH_SECONDS.dice * 1000); // bước tung xúc xắc
    t.g.dispose();
    const u = mk(2, { turnMs: 1 });
    expect(u.view().endsAt! - Date.now()).toBe(120);
    u.g.dispose();
  });
});

// ======================================================================
// 3b. Cổng
// ======================================================================

describe('nhabachoc engine: cổng', () => {
  it('đi qua cổng chưa qua thì dừng NGAY TRÊN cổng và mở bước fate', () => {
    const t = mk(2);
    t.P('p0').pos = 9;
    t.push(6);
    t.roll('p0');
    vi.advanceTimersToNextTimer(); // hết bước tung xúc xắc
    expect(t.view().movement).toMatchObject({ from: 9, path: [10, 11], jump: false });
    expect(t.view().players.p0.pos).toBe(11);
    t.settle();
    expect(t.view().phase).toBe('fate');
    expect(t.view().fate).toMatchObject({ cell: 11, value: null, outcomeIndex: null, playerId: 'p0' });
    t.g.dispose();
  });

  it('đứng ngay trước cổng và đổ lớn: vẫn chỉ tiến 1 ô tới cổng', () => {
    const t = mk(2);
    t.P('p0').pos = 20;
    t.push(5);
    t.roll('p0');
    vi.advanceTimersToNextTimer(); // hết bước tung xúc xắc
    expect(t.view().movement!.path).toEqual([21]);
    t.g.dispose();
  });

  it('dòng pass: đánh dấu đã qua cổng, lượt sau đi xuyên cổng', () => {
    const t = mk(2);
    t.land('p0', 11, 4); // pass
    expect(t.passed('p0').has(11)).toBe(true);
    expect(t.view().players.p0.retake).toBe(false);
    expect(t.view().turn).toBe('p1');
    t.turn('p1', 2, 1);
    expect(t.view().turn).toBe('p0');
    expect(t.view().phase).toBe('roll'); // không tự mở fate
    t.push(6);
    t.roll('p0');
    vi.advanceTimersToNextTimer(); // hết bước tung xúc xắc
    expect(t.view().movement).toMatchObject({ from: 11, path: [12, 13, 14, 15, 16, 17] });
    expect(t.view().players.p0.pos).toBe(17);
    t.g.dispose();
  });

  it('dòng không pass (retake): quân ở lại cổng, lượt sau vào thẳng bước fate; sau đó pass thì đi tiếp', () => {
    const t = mk(2);
    t.land('p0', 11, 1); // retake
    expect(t.view().players.p0.pos).toBe(11);
    expect(t.passed('p0').has(11)).toBe(false);
    expect(t.view().players.p0.retake).toBe(true);
    expect(t.view().turn).toBe('p1');
    expect(t.view().phase).toBe('roll');
    t.turn('p1', 1, 1);
    // lượt p0: vào thẳng fate, không đổ xúc xắc đi
    const v = t.view();
    expect(v.turn).toBe('p0');
    expect(v.phase).toBe('fate');
    expect(v.fate).toMatchObject({ playerId: 'p0', cell: 11, value: null });
    expect(v.players.p0.retake).toBe(true);
    t.fateRoll('p0', 1); // lại retake
    t.settle();
    expect(t.view().turn).toBe('p1');
    t.turn('p1', 1, 1);
    expect(t.view().phase).toBe('fate');
    t.fateRoll('p0', 5); // pass
    t.settle();
    expect(t.passed('p0').has(11)).toBe(true);
    expect(t.view().players.p0.retake).toBe(false);
    expect(t.view().players.p0.pos).toBe(11);
    t.g.dispose();
  });

  it('retake: tới lượt tại cổng vẫn được lĩnh lương rồi mới quay', () => {
    const t = mk(2);
    t.land('p0', 21, 2); // retake
    t.P('p0').job = 'xe_om';
    t.turn('p1', 1, 1);
    expect(t.view().phase).toBe('fate');
    expect(t.view().players.p0.tien).toBe(4);
    t.g.dispose();
  });

  it('bỏ học (goto 50 kèm nghề): nhận nghề, dịch chuyển thẳng tới ô 50, không xử lý ô 50', () => {
    const t = mk(2);
    t.toFate('p0', 21);
    t.fateRoll('p0', 1);
    t.settle();
    // nhảy: không có fate ở ô 50 cho p0
    const p = t.view().players.p0;
    expect(p.pos).toBe(50);
    expect(p.job).toBe('ban_ve_so');
    expect(p.diplomas).toEqual([]);
    expect(t.lastMove()).toMatchObject({ from: 21, path: [50], jump: true, playerId: 'p0' });
    expect(t.view().turn).toBe('p1');
    expect(t.view().phase).toBe('roll');
    expect(t.view().fate).toBeNull();
    t.turn('p1', 1, 1);
    // p0 đi tiếp từ ô 50
    expect(t.view().players.p0.tien).toBe(2); // lương Bán vé số
    t.push(2);
    t.roll('p0');
    vi.advanceTimersToNextTimer(); // hết bước tung xúc xắc
    expect(t.view().movement).toMatchObject({ from: 50, path: [51, 52] });
    t.g.dispose();
  });

  it('cổng 31: trượt → bỏ học phụ hồ/công nhân kèm bằng THCS; cổng 41: lao công / thợ điện kèm bằng THPT; cổng 49: bán hàng online', () => {
    const cases: { gate: number; face: number; job: string; dip: string | null; have?: NbhPlayer['diplomas'] }[] = [
      { gate: 31, face: 1, job: 'phu_ho', dip: 'thcs' },
      { gate: 31, face: 2, job: 'cong_nhan', dip: 'thcs' },
      { gate: 41, face: 1, job: 'lao_cong', dip: null },
      { gate: 41, face: 2, job: 'tho_dien', dip: 'thpt', have: ['tieu_hoc', 'thcs'] },
      { gate: 49, face: 1, job: 'ban_hang_online', dip: null, have: ['tieu_hoc', 'thcs', 'thpt'] },
    ];
    for (const c of cases) {
      const t = mk(2);
      if (c.have) t.P('p0').diplomas = [...c.have];
      t.land('p0', c.gate, c.face);
      const p = t.view().players.p0;
      expect(p.job, `cổng ${c.gate}/${c.face}`).toBe(c.job);
      expect(p.pos).toBe(NBH_CAREER_START);
      if (c.dip) expect(p.diplomas).toContain(c.dip);
      expect(t.passed('p0').has(c.gate)).toBe(false);
      t.g.dispose();
    }
  });

  it('cổng 21 pass (4–6): nhận bằng Tiểu học; cổng 31/41/49 pass: nhận bằng tương ứng', () => {
    const cases: [number, string][] = [[21, 'tieu_hoc'], [31, 'thcs'], [41, 'thpt'], [49, 'dai_hoc']];
    for (const [gate, dip] of cases) {
      const t = mk(2);
      t.land('p0', gate, 6);
      expect(t.view().players.p0.diplomas).toEqual([dip]);
      expect(t.passed('p0').has(gate)).toBe(true);
      expect(t.view().players.p0.pos).toBe(gate);
      t.g.dispose();
    }
  });
});

// ======================================================================
// 4. Kết quả (outcomes)
// ======================================================================

describe('nhabachoc engine: kết quả số phận', () => {
  it('tien: cộng và trừ; không bao giờ xuống dưới 0', () => {
    let t = mk(2);
    t.land('p0', cellIdx('Tập nói'), 6); // +3
    expect(t.view().players.p0.tien).toBe(3);
    t.g.dispose();

    t = mk(2);
    t.P('p0').tien = 5;
    t.land('p0', cellIdx('Lì xì Tết'), 1); // -1
    expect(t.view().players.p0.tien).toBe(4);
    t.g.dispose();

    t = mk(2);
    t.land('p0', cellIdx('Lì xì Tết'), 1); // 0 - 1 → 0
    expect(t.view().players.p0.tien).toBe(0);
    t.g.dispose();

    t = mk(2);
    t.P('p0').tien = 5;
    t.land('p0', cellIdx('Cưới hỏi'), 1); // -20
    expect(t.view().players.p0.tien).toBe(0);
    t.g.dispose();

    t = mk(2);
    t.P('p0').tien = 50;
    t.land('p0', cellIdx('Cưới hỏi'), 1);
    expect(t.view().players.p0.tien).toBe(30);
    t.g.dispose();
  });

  it('nhận nghề khi chưa có nghề; thay nghề khi lương mới ≥ lương hiện tại', () => {
    let t = mk(2);
    t.land('p0', cellIdx('Bến xe'), 3);
    expect(t.view().players.p0).toMatchObject({ job: 'xe_om', raise: 0 });
    expect(t.view().log.some((l) => l.text.includes('Xe ôm'))).toBe(true);
    t.g.dispose();

    // nghề cũ lương thấp hơn → thay, và tăng lương cũ bị xoá
    t = mk(2);
    Object.assign(t.P('p0'), { job: 'phu_ho', raise: 1 });
    t.land('p0', cellIdx('Bến xe'), 3);
    expect(t.view().players.p0).toMatchObject({ job: 'xe_om', raise: 0 });
    t.g.dispose();

    // lương bằng nhau (kể cả tính tăng lương cũ) → vẫn thay: Xe ôm 4 vs Công nhân 4
    t = mk(2);
    Object.assign(t.P('p0'), { job: 'cong_nhan', raise: 0 });
    t.land('p0', cellIdx('Bến xe'), 3);
    expect(t.view().players.p0.job).toBe('xe_om');
    t.g.dispose();
  });

  it('giữ nghề cũ khi nghề mới lương thấp hơn (note nhắc giữ nghề), vẫn nhận phần tiền của dòng', () => {
    const t = mk(2);
    Object.assign(t.P('p0'), { job: 'bac_si', raise: 0 });
    t.toFate('p0', cellIdx('Bến xe'));
    t.fateRoll('p0', 6); // xe ôm + 4tr
    expect(t.view().fate!.note).toMatch(/giữ nghề/);
    t.settle();
    expect(t.view().players.p0).toMatchObject({ job: 'bac_si', raise: 0, tien: 4 });
    t.g.dispose();
  });

  it('tăng lương cộng dồn làm nghề cũ khó bị thay: so lương bằng nbhSalary (gồm raise)', () => {
    const t = mk(2);
    Object.assign(t.P('p0'), { job: 'phu_ho', raise: 5 }); // lương 8
    t.toFate('p0', cellIdx('Bến xe'));
    t.fateRoll('p0', 3); // xe ôm lương 4 < 8
    expect(t.view().fate!.note).toMatch(/giữ nghề/);
    t.settle();
    expect(t.view().players.p0).toMatchObject({ job: 'phu_ho', raise: 5 });
    t.g.dispose();
  });

  it('cùng nghề đang làm: +1 tay nghề (note), cộng dồn qua các lần', () => {
    const t = mk(2);
    Object.assign(t.P('p0'), { job: 'xe_om', raise: 0 });
    t.toFate('p0', cellIdx('Bến xe'));
    t.fateRoll('p0', 4);
    expect(t.view().fate!.note).toMatch(/tay nghề/);
    t.settle();
    expect(t.view().players.p0).toMatchObject({ job: 'xe_om', raise: 1 });
    expect(nbhSalary(t.view().players.p0, NBH_JOBS)).toBe(5);
    t.g.dispose();
  });

  it('thiếu bằng → nghề dự phòng + note "thiếu …"; có bằng thì nhận đúng nghề', () => {
    let t = mk(2);
    t.toFate('p0', cellIdx('Trường học'));
    t.fateRoll('p0', 3);
    expect(t.view().fate!.note).toMatch(/^thiếu Bằng Đại học/);
    expect(t.view().fate!.note).toContain('Lao công');
    t.settle();
    expect(t.view().players.p0.job).toBe('lao_cong');
    t.g.dispose();

    t = mk(2);
    t.P('p0').diplomas = ['dai_hoc'];
    t.toFate('p0', cellIdx('Trường học'));
    t.fateRoll('p0', 3);
    expect(t.view().fate!.note).toBeNull();
    t.settle();
    expect(t.view().players.p0.job).toBe('giao_vien');
    t.g.dispose();
  });

  it('bằng thấp hơn yêu cầu vẫn thiếu: có THPT mà ô đòi Đại học → dự phòng', () => {
    const t = mk(2);
    t.P('p0').diplomas = ['tieu_hoc', 'thcs', 'thpt'];
    t.land('p0', cellIdx('Bệnh viện'), 3);
    expect(t.view().players.p0.job).toBe('lao_cong');
    t.g.dispose();
  });

  it('thiếu bằng và nghề dự phòng lương thấp hơn nghề đang có: giữ nghề đang có, note có cả hai ý', () => {
    const t = mk(2);
    Object.assign(t.P('p0'), { job: 'bac_si' });
    t.toFate('p0', cellIdx('Trường học'));
    t.fateRoll('p0', 4);
    expect(t.view().fate!.note).toMatch(/thiếu/);
    expect(t.view().fate!.note).toMatch(/giữ nghề/);
    t.settle();
    expect(t.view().players.p0.job).toBe('bac_si');
    t.g.dispose();
  });

  it('thiếu bằng nhưng đã làm đúng nghề dự phòng: +1 tay nghề', () => {
    const t = mk(2);
    Object.assign(t.P('p0'), { job: 'lao_cong', raise: 0 });
    t.land('p0', cellIdx('Trường học'), 4);
    expect(t.view().players.p0).toMatchObject({ job: 'lao_cong', raise: 1 });
    t.g.dispose();
  });

  it('ô Vào đời (50): thiếu bằng ĐH → Công nhân; có bằng → nghề trong bảng', () => {
    let t = mk(2);
    t.land('p0', NBH_CAREER_START, 5);
    expect(t.view().players.p0.job).toBe('cong_nhan');
    t.g.dispose();

    t = mk(2);
    t.P('p0').diplomas = ['dai_hoc'];
    t.land('p0', NBH_CAREER_START, 5);
    expect(t.view().players.p0.job).toBe('lap_trinh_vien');
    t.g.dispose();

    t = mk(2);
    t.land('p0', NBH_CAREER_START, 1); // phụ hồ không cần bằng
    expect(t.view().players.p0.job).toBe('phu_ho');
    t.g.dispose();
  });

  it('loseJob: mất nghề, xoá tăng lương, vẫn trừ tiền (không âm)', () => {
    const t = mk(2);
    Object.assign(t.P('p0'), { job: 'cong_nhan', raise: 2, tien: 1 });
    t.land('p0', cellIdx('Thất nghiệp'), 1);
    expect(t.view().players.p0).toMatchObject({ job: null, raise: 0, tien: 0 });
    expect(nbhSalary(t.view().players.p0, NBH_JOBS)).toBe(0);
    t.g.dispose();
  });

  it('raise: âm (giảm lương) và dương; không có nghề thì không có tác dụng', () => {
    let t = mk(2);
    Object.assign(t.P('p0'), { job: 'cong_nhan', raise: 0 });
    t.land('p0', cellIdx('Thất nghiệp'), 3); // raise -1
    expect(t.view().players.p0.raise).toBe(-1);
    expect(nbhSalary(t.view().players.p0, NBH_JOBS)).toBe(3);
    t.g.dispose();

    t = mk(2);
    t.land('p0', cellIdx('Thất nghiệp'), 3); // không nghề
    expect(t.view().players.p0).toMatchObject({ job: null, raise: 0 });
    t.g.dispose();

    t = mk(2);
    t.P('p0').diplomas = ['dai_hoc'];
    t.land('p0', cellIdx('Trường học'), 6); // giáo viên + 5tr + raise 1
    expect(t.view().players.p0).toMatchObject({ job: 'giao_vien', raise: 1, tien: 5 });
    expect(nbhSalary(t.view().players.p0, NBH_JOBS)).toBe(10);
    t.g.dispose();

    // cùng nghề + raise của dòng: +1 tay nghề rồi +raise
    t = mk(2);
    Object.assign(t.P('p0'), { job: 'bac_si', raise: 0, diplomas: ['dai_hoc'] });
    t.land('p0', cellIdx('Bệnh viện'), 6);
    expect(t.view().players.p0).toMatchObject({ job: 'bac_si', raise: 3, tien: 12 });
    t.g.dispose();
  });

  it('diploma: nhận bằng không trùng lặp', () => {
    const t = mk(2);
    t.P('p0').diplomas = ['tieu_hoc'];
    t.land('p0', 21, 5);
    expect(t.view().players.p0.diplomas).toEqual(['tieu_hoc']);
    t.g.dispose();
  });

  it('skip: mất lượt kế tiếp, không được lĩnh lương ở lượt bị bỏ; sau đó chơi lại bình thường', () => {
    const t = mk(2);
    t.P('p0').job = 'xe_om';
    t.land('p0', cellIdx('Làm thêm'), 1); // tien +2, skip 1
    expect(t.view().players.p0).toMatchObject({ tien: 2, skip: 1 });
    expect(t.view().turn).toBe('p1');
    t.turn('p1', 1, 1);
    // lượt p0 bị bỏ qua → p1 đi tiếp
    expect(t.view().turn).toBe('p1');
    expect(t.view().players.p0.skip).toBe(0);
    expect(t.view().players.p0.tien).toBe(2);
    expect(t.view().log.some((l) => l.text.includes('mất lượt'))).toBe(true);
    t.turn('p1', 1, 1);
    expect(t.view().turn).toBe('p0');
    expect(t.view().phase).toBe('roll');
    expect(t.view().players.p0.tien).toBe(6); // lương 4 trở lại
    t.g.dispose();
  });

  it('skip 2: bỏ liên tiếp hai lượt', () => {
    const t = mk(2);
    t.land('p0', cellIdx('Bệnh viện'), 1); // skip 2, tien -6
    expect(t.view().players.p0.skip).toBe(2);
    t.turn('p1', 1, 1);
    t.turn('p1', 1, 1);
    t.turn('p1', 1, 1);
    expect(t.view().turn).toBe('p0');
    expect(t.view().players.p0.skip).toBe(0);
    t.g.dispose();
  });

  it('again: được đổ thêm một lượt (không lĩnh lương lần hai); lượt thường sau đó lĩnh lương', () => {
    patchCell(1, [{ faces: ALL_FACES, text: 'đổ thêm', tien: 1, again: true }]);
    const t = mk(2);
    t.P('p0').job = 'xe_om';
    t.turn('p0', 1, 3);
    let v = t.view();
    expect(v.turn).toBe('p0');
    expect(v.phase).toBe('roll');
    expect(v.players.p0.tien).toBe(1); // chỉ +1 của dòng, không +4 lương
    expect(v.log.some((l) => l.text.includes('đổ thêm một lượt'))).toBe(true);
    t.turn('p0', 1, 1); // ô 2 (Tập nói) mặt 1: không gì
    v = t.view();
    expect(v.turn).toBe('p1');
    expect(v.players.p0.tien).toBe(1);
    t.turn('p1', 2, 1);
    v = t.view();
    expect(v.turn).toBe('p0');
    expect(v.players.p0.tien).toBe(5); // lương lượt thường
    t.g.dispose();
  });

  it('again + goto: vẫn được đổ thêm sau khi bị dịch chuyển', () => {
    patchCell(1, [{ faces: ALL_FACES, text: 'x', again: true, goto: 60 }]);
    const t = mk(2);
    t.turn('p0', 1, 2);
    expect(t.view().players.p0.pos).toBe(60);
    expect(t.view().turn).toBe('p0');
    expect(t.view().phase).toBe('roll');
    t.g.dispose();
  });

  it('move âm: nhảy lùi, không xử lý ô tới (không mở fate)', () => {
    const idx = cellIdx('Crush');
    const t = mk(2);
    t.toFate('p0', idx);
    t.fateRoll('p0', 1); // move -1
    expect(t.view().phase).toBe('result');
    vi.advanceTimersToNextTimer();
    expect(t.view().phase).toBe('moving');
    expect(t.view().movement).toMatchObject({ playerId: 'p0', from: idx, path: [idx - 1], jump: true });
    t.settle();
    expect(t.view().players.p0.pos).toBe(idx - 1);
    expect(t.view().turn).toBe('p1');
    expect(t.view().phase).toBe('roll');
    expect(t.view().fate).toBeNull();
    t.g.dispose();
  });

  it('move dương: tiến thêm, không xử lý ô tới, movement không phải jump', () => {
    const idx = cellIdx('Ngủ trưa');
    const t = mk(2);
    t.toFate('p0', idx);
    t.fateRoll('p0', 5); // tien 1, move 1
    t.settle();
    expect(t.lastMove()).toMatchObject({ from: idx, path: [idx + 1], jump: false });
    expect(t.view().players.p0).toMatchObject({ pos: idx + 1, tien: 1 });
    expect(t.view().turn).toBe('p1');
    expect(t.view().fate).toBeNull();
    t.g.dispose();
  });

  it('move dương không vượt cổng chưa qua: dừng trên cổng và lượt sau quay thẳng', () => {
    patchCell(1, [{ faces: ALL_FACES, text: 'x', move: 30 }]);
    const t = mk(2);
    t.turn('p0', 1, 1);
    expect(t.view().players.p0.pos).toBe(11);
    expect(t.lastMove()!.path.at(-1)).toBe(11);
    t.turn('p1', 2, 1);
    expect(t.view().turn).toBe('p0');
    expect(t.view().phase).toBe('fate');
    expect(t.view().fate).toMatchObject({ cell: 11, value: null });
    t.g.dispose();
  });

  it('move âm không xuống dưới ô 0', () => {
    patchCell(1, [{ faces: ALL_FACES, text: 'x', move: -50 }]);
    const t = mk(2);
    t.turn('p0', 1, 1);
    expect(t.view().players.p0.pos).toBe(0);
    expect(t.view().turn).toBe('p1');
    t.g.dispose();
  });

  it('log: tối đa 30 dòng, id tăng dần', () => {
    const t = mk(2);
    for (let i = 0; i < 25; i++) {
      if (t.view().phase === 'ended') break;
      const id = t.view().turn;
      if (t.view().phase === 'fate') { t.fateRoll(id, 2); t.settle(); continue; }
      t.turn(id, 1, 2);
    }
    const log = t.view().log;
    expect(log.length).toBeLessThanOrEqual(30);
    for (let i = 1; i < log.length; i++) expect(log[i].id).toBeGreaterThan(log[i - 1].id);
    t.g.dispose();
  });
});

// ======================================================================
// 5. Lương
// ======================================================================

describe('nhabachoc engine: lương', () => {
  it('lĩnh lương đầu mỗi lượt thường (kể cả tăng lương), người không nghề thì không', () => {
    const t = mk(2);
    t.P('p0').job = 'xe_om';
    t.P('p0').raise = 2;
    t.turn('p0', 1, 1);
    expect(t.view().players.p0.tien).toBe(0); // chưa tới lượt kế
    t.turn('p1', 1, 1);
    expect(t.view().turn).toBe('p0');
    expect(t.view().players.p0.tien).toBe(6);
    expect(t.view().players.p1.tien).toBe(0);
    t.turn('p0', 1, 1);
    t.turn('p1', 1, 1);
    expect(t.view().players.p0.tien).toBe(12);
    t.g.dispose();
  });

  it('lương không được trả lặp khi chỉ đổi bước trong cùng lượt', () => {
    const t = mk(2);
    t.turn('p0', 1, 1);
    t.P('p1').job = 'bac_si';
    t.turn('p1', 2, 1);
    t.P('p0').job = null;
    expect(t.view().players.p1.tien).toBe(0);
    t.turn('p0', 1, 1);
    expect(t.view().players.p1.tien).toBe(14);
    t.g.dispose();
  });

  it('ô Lĩnh lương: nhận NBH_PAYDAY_MULT × lương ngay, không mở fate, sang lượt kế', () => {
    const paydays = NBH_BOARD.flatMap((c, i) => (c.kind === 'payday' ? [i] : []));
    expect(paydays).toHaveLength(3);
    for (const idx of paydays) {
      const t = mk(2);
      Object.assign(t.P('p0'), { job: 'xe_om', raise: 1 }); // lương 5
      t.P('p0').pos = idx - 1;
      t.push(1);
      t.roll('p0');
      t.settle();
      const v = t.view();
      expect(v.players.p0.tien).toBe(NBH_PAYDAY_MULT * 5);
      expect(v.phase).toBe('roll');
      expect(v.turn).toBe('p1');
      expect(v.fate).toBeNull();
      t.g.dispose();
    }
  });

  it('ô Lĩnh lương khi chưa có việc: 0, không lỗi', () => {
    const idx = NBH_BOARD.findIndex((c) => c.kind === 'payday');
    const t = mk(2);
    t.P('p0').pos = idx - 1;
    t.push(1);
    t.roll('p0');
    t.settle();
    expect(t.view().players.p0.tien).toBe(0);
    expect(t.view().turn).toBe('p1');
    t.g.dispose();
  });
});

// ======================================================================
// 6. Nghỉ hưu & kết thúc
// ======================================================================

describe('nhabachoc engine: nghỉ hưu', () => {
  it('đi bộ tới ô 89: lương hưu + thưởng, người khác có NBH_FINAL_TURNS lượt, ván kết thúc khi hết lượt', () => {
    const t = mk(2);
    Object.assign(t.P('p0'), { pos: 85, tien: 7, job: 'bac_si', raise: 0 });
    t.push(6);
    t.roll('p0');
    vi.advanceTimersToNextTimer(); // hết bước tung xúc xắc
    expect(t.view().movement).toMatchObject({ from: 85, path: [86, 87, 88, 89] }); // dừng ở 89 dù đổ 6
    t.settle();
    let v = t.view();
    expect(v.players.p0).toMatchObject({ pos: 89, retireRank: 1, finalTurns: null });
    expect(v.players.p0.tien).toBe(7 + NBH_PENSION_MULT * 14 + NBH_RETIRE_BONUS[0]);
    expect(v.retireOrder).toEqual(['p0']);
    expect(v.turn).toBe('p1');
    expect(v.players.p1.finalTurns).toBe(NBH_FINAL_TURNS - 1); // đã bắt đầu lượt đầu
    expect(v.log.some((l) => l.text.includes('nghỉ hưu thứ 1'))).toBe(true);

    const rolls = t.playOut();
    expect(rolls.p1).toBe(NBH_FINAL_TURNS);
    expect(rolls.p0).toBeUndefined();
    v = t.view();
    expect(v.phase).toBe('ended');
    expect(t.finishes()).toBe(1);
    expect(t.result()!.winnerId).toBe('p0');
    expect(t.result()!.winnerIds).toEqual(['p0']);
    expect(t.result()!.ranking.map((r) => r.playerId)).toEqual(['p0', 'p1']);
    t.g.dispose();
  });

  it('nghỉ hưu khi không có nghề: lương hưu 0, chỉ có thưởng', () => {
    const t = mk(2);
    t.P('p0').pos = 88;
    t.push(1);
    t.roll('p0');
    t.settle();
    expect(t.view().players.p0.tien).toBe(NBH_RETIRE_BONUS[0]);
    t.g.dispose();
  });

  it('đã nghỉ hưu thì không có lượt, không được đổ', () => {
    const t = mk(3);
    t.P('p0').pos = 88;
    t.push(1);
    t.roll('p0');
    t.settle();
    expect(t.roll('p0')).toEqual({ ok: false, reason: 'not_your_turn' });
    t.turn('p1', 1, 1);
    t.turn('p2', 1, 1);
    expect(t.view().turn).toBe('p1'); // p0 bị bỏ qua
    t.g.dispose();
  });

  it('dịch chuyển (goto 89) tới ô nghỉ hưu cũng được nghỉ hưu', () => {
    patchCell(1, [{ faces: ALL_FACES, text: 'bay thẳng', goto: 89 }]);
    const t = mk(3);
    t.P('p0').job = 'xe_om';
    t.turn('p0', 1, 2);
    const v = t.view();
    expect(v.players.p0).toMatchObject({ pos: 89, retireRank: 1 });
    expect(v.players.p0.tien).toBe(NBH_PENSION_MULT * 4 + NBH_RETIRE_BONUS[0]);
    expect(v.players.p1.finalTurns).toBe(NBH_FINAL_TURNS - 1);
    expect(v.players.p2.finalTurns).toBe(NBH_FINAL_TURNS);
    expect(v.retireOrder).toEqual(['p0']);
    expect(v.turn).toBe('p1');
    t.g.dispose();
  });

  it('dịch chuyển (move lớn) tới ô nghỉ hưu: bị chặn ở 89 và nghỉ hưu', () => {
    patchCell(1, [{ faces: ALL_FACES, text: 'tiến vượt bậc', move: 500 }]);
    const t = mk(2);
    Object.assign(t.P('p0'), { passed: undefined });
    for (const g of [11, 21, 31, 41, 49]) t.passed('p0').add(g);
    t.turn('p0', 1, 2);
    expect(t.lastMove()!.path.at(-1)).toBe(89);
    expect(t.view().players.p0).toMatchObject({ pos: 89, retireRank: 1 });
    t.g.dispose();
  });

  it('move lớn không nhảy qua cổng chưa qua', () => {
    patchCell(1, [{ faces: ALL_FACES, text: 'tiến vượt bậc', move: 500 }]);
    const t = mk(2);
    t.turn('p0', 1, 2);
    expect(t.view().players.p0).toMatchObject({ pos: 11, retireRank: null });
    t.g.dispose();
  });

  it('thưởng nghỉ hưu theo thứ tự 20/12/6/2/2; ván kết thúc khi cả phòng nghỉ hưu; hoà tiền xếp theo thứ tự nghỉ hưu', () => {
    const t = mk(5);
    for (let i = 0; i < 5; i++) {
      const id = `p${i}`;
      expect(t.view().turn).toBe(id);
      t.P(id).pos = 88;
      t.push(1);
      t.roll(id);
      t.settle();
      expect(t.view().players[id].retireRank).toBe(i + 1);
    }
    const v = t.view();
    expect(v.phase).toBe('ended');
    expect(v.retireOrder).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
    expect(t.ids.map((id) => v.players[id].tien)).toEqual([20, 12, 6, 2, 2]);
    expect(NBH_RETIRE_BONUS).toEqual([20, 12, 6, 2]);
    expect(t.finishes()).toBe(1);
    const r = t.result()!;
    expect(r.ranking.map((x) => x.playerId)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
    expect(r.winnerId).toBe('p0');
    expect(r.winnerIds).toEqual(['p0']);
    expect(r.headline.length).toBeGreaterThan(0);
    t.g.dispose();
  });

  it('winners = mọi người đồng tiền cao nhất (hoà)', () => {
    const t = mk(2);
    t.P('p0').pos = 88;
    t.push(1);
    t.roll('p0');
    t.settle(); // p0: 20
    Object.assign(t.P('p1'), { pos: 88, tien: 8 });
    t.push(1);
    t.roll('p1');
    t.settle(); // p1: 8 + 12 = 20
    expect(t.view().phase).toBe('ended');
    const r = t.result()!;
    expect(r.winnerIds).toEqual(['p0', 'p1']);
    expect(r.winnerId).toBe('p0');
    t.g.dispose();
  });

  it('xếp hạng theo tiền giảm dần; người nghỉ hưu sớm không nhất thiết thắng', () => {
    const t = mk(3);
    Object.assign(t.P('p0'), { pos: 88 });
    Object.assign(t.P('p1'), { tien: 500 });
    Object.assign(t.P('p2'), { tien: 90 });
    t.push(1);
    t.roll('p0');
    t.settle();
    t.P('p1').pos = 100 - 12; // giữ nguyên, chỉ để các lượt sau chạy
    t.P('p1').pos = 0;
    t.playOut();
    const r = t.result()!;
    const tien = (id: string) => t.view().players[id].tien;
    const ids = r.ranking.map((x) => x.playerId);
    for (let i = 1; i < ids.length; i++) expect(tien(ids[i - 1])).toBeGreaterThanOrEqual(tien(ids[i]));
    expect(r.winnerId).toBe('p1');
    expect(r.winnerIds).toEqual(['p1']);
    t.g.dispose();
  });

  it('hết NBH_MAX_ROUNDS mà chưa ai nghỉ hưu: vẫn kết thúc, có người thắng theo tiền', () => {
    // mọi ô event cho 0 tiền: dùng bàn thật nhưng đổ 1 và quay 1 mãi; kiểm tra kết thúc trong giới hạn vòng
    const t = mk(2, { fallbackFace: 1 });
    const rolls = t.playOut();
    expect(t.view().phase).toBe('ended');
    expect(Math.max(...Object.values(rolls))).toBeLessThanOrEqual(NBH_MAX_ROUNDS);
    expect(t.finishes()).toBe(1);
    t.g.dispose();
  });

  it('sau khi ván kết thúc mọi hành động bị từ chối, timer không còn chạy', () => {
    const t = mk(2);
    t.g.action('p0', { type: 'end' });
    expect(t.roll('p0')).toEqual({ ok: false, reason: 'not_playing' });
    expect(t.g.action('p0', { type: 'end' })).toEqual({ ok: false, reason: 'not_playing' });
    expect(t.g.botAction('p0')).toBeNull();
    vi.advanceTimersByTime(120_000);
    expect(t.finishes()).toBe(1);
    expect(t.view().phase).toBe('ended');
    expect(t.view().endsAt).toBeNull();
    t.g.dispose();
  });
});

// ======================================================================
// 7. Chủ phòng kết thúc
// ======================================================================

describe('nhabachoc engine: chủ phòng kết thúc ván', () => {
  it('end khi chưa ai nghỉ hưu: kết thúc không ai thắng', () => {
    const t = mk(3);
    Object.assign(t.P('p1'), { tien: 99 });
    expect(t.g.action('p0', { type: 'end' })).toEqual({ ok: true });
    expect(t.view().phase).toBe('ended');
    const r = t.result()!;
    expect(r.winnerId).toBeNull();
    expect(r.winnerIds).toEqual([]);
    expect(r.ranking).toHaveLength(3);
    expect(r.ranking[0].playerId).toBe('p1'); // vẫn xếp theo tiền
    expect(r.headline).toMatch(/chưa ai nghỉ hưu/);
    t.g.dispose();
  });

  it('end khi đã có người nghỉ hưu: tính thắng thua bình thường', () => {
    const t = mk(2);
    t.P('p0').pos = 88;
    t.push(1);
    t.roll('p0');
    t.settle();
    expect(t.g.action('p0', { type: 'end' })).toEqual({ ok: true });
    expect(t.result()!.winnerIds).toEqual(['p0']);
    t.g.dispose();
  });

  it('người không phải chủ phòng → not_host, ván vẫn tiếp tục', () => {
    const t = mk(3);
    expect(t.g.action('p1', { type: 'end' })).toEqual({ ok: false, reason: 'not_host' });
    expect(t.g.action('p2', { type: 'end' })).toEqual({ ok: false, reason: 'not_host' });
    expect(t.view().phase).toBe('roll');
    expect(t.finishes()).toBe(0);
    t.g.dispose();
  });
});

// ======================================================================
// 8. Rời phòng / mất kết nối
// ======================================================================

describe('nhabachoc engine: removePlayer', () => {
  it('người đang tới lượt rời đi: chuyển lượt cho người kế, xoá khỏi order/players', () => {
    const t = mk(3);
    t.g.removePlayer('p0');
    const v = t.view();
    expect(v.order).toEqual(['p1', 'p2']);
    expect(v.players.p0).toBeUndefined();
    expect(v.turn).toBe('p1');
    expect(v.phase).toBe('roll');
    expect(t.roll('p0')).toEqual({ ok: false, reason: 'spectating' });
    t.turn('p1', 1, 1);
    expect(t.view().turn).toBe('p2');
    t.turn('p2', 1, 1);
    expect(t.view().turn).toBe('p1');
    expect(t.view().round).toBe(2);
    t.g.dispose();
  });

  it('người ở giữa vòng rời khi đang quay số phận: lượt sang người kế, không còn timer cũ', () => {
    const t = mk(3);
    t.turn('p0', 1, 1);
    t.push(2);
    t.roll('p1');
    t.settle();
    expect(t.view().phase).toBe('fate');
    t.g.removePlayer('p1');
    expect(t.view()).toMatchObject({ order: ['p0', 'p2'], turn: 'p2', phase: 'roll', fate: null });
    t.turn('p2', 1, 1);
    expect(t.view().turn).toBe('p0');
    t.g.dispose();
  });

  it('người cuối vòng rời khi đang tới lượt: vòng mới, bắt đầu từ người đầu', () => {
    const t = mk(3);
    t.turn('p0', 1, 1);
    t.turn('p1', 1, 1);
    expect(t.view().turn).toBe('p2');
    t.g.removePlayer('p2');
    expect(t.view()).toMatchObject({ order: ['p0', 'p1'], turn: 'p0', round: 2, phase: 'roll' });
    t.g.dispose();
  });

  it('người rời đi KHÔNG phải người đang chơi (đứng trước hoặc sau) không làm lệch lượt', () => {
    let t = mk(3);
    t.turn('p0', 1, 1);
    expect(t.view().turn).toBe('p1');
    const endsAt = t.view().endsAt;
    t.g.removePlayer('p0'); // đứng trước
    expect(t.view().turn).toBe('p1');
    expect(t.view().phase).toBe('roll');
    expect(t.view().endsAt).toBe(endsAt);
    t.turn('p1', 1, 1);
    expect(t.view().turn).toBe('p2');
    t.g.dispose();

    t = mk(3);
    t.g.removePlayer('p2'); // đứng sau
    expect(t.view().turn).toBe('p0');
    t.turn('p0', 1, 1);
    t.turn('p1', 1, 1);
    expect(t.view().turn).toBe('p0');
    t.g.dispose();
  });

  it('chỉ còn 1 người thì kết thúc ván (người còn lại thắng)', () => {
    const t = mk(3);
    t.g.removePlayer('p1');
    expect(t.view().phase).toBe('roll');
    t.g.removePlayer('p0');
    expect(t.view().phase).toBe('ended');
    expect(t.finishes()).toBe(1);
    expect(t.result()!.winnerId).toBe('p2');
    expect(t.result()!.ranking).toHaveLength(1);
    // rời thêm sau khi đã kết thúc: không lỗi, không kết thúc lần hai
    t.g.removePlayer('p2');
    expect(t.finishes()).toBe(1);
    t.g.dispose();
  });

  it('người không tồn tại: bỏ qua', () => {
    const t = mk(2);
    t.g.removePlayer('zzz');
    expect(t.view().order).toEqual(['p0', 'p1']);
    t.g.dispose();
  });

  it('người còn lại đều đã nghỉ hưu sau khi có người rời: ván kết thúc', () => {
    const t = mk(3);
    t.P('p0').pos = 88;
    t.push(1);
    t.roll('p0');
    t.settle(); // p0 nghỉ hưu
    t.P('p1').pos = 88;
    t.push(1);
    t.roll('p1');
    t.settle(); // p1 nghỉ hưu
    expect(t.view().turn).toBe('p2');
    t.g.removePlayer('p2');
    expect(t.view().phase).toBe('ended');
    expect(t.finishes()).toBe(1);
    expect(t.result()!.winnerIds).toEqual(['p0']);
    t.g.dispose();
  });

  it('rời đi giữa ván rồi chạy tiếp tới hết ván không lỗi', () => {
    const t = mk(4, { rng: mulberry32(5) });
    t.turn('p0', 1, 1);
    t.g.removePlayer('p2');
    t.g.removePlayer('p1');
    expect(t.view().order).toEqual(['p0', 'p3']);
    t.playOut();
    expect(t.view().phase).toBe('ended');
    expect(t.finishes()).toBe(1);
    t.g.dispose();
  });

  it('renamePlayer đổi tên trong view', () => {
    const t = mk(2);
    t.g.renamePlayer('p1', 'Tèo');
    expect(t.view().players.p1.name).toBe('Tèo');
    t.g.dispose();
  });
});

describe('nhabachoc engine: mất kết nối', () => {
  it('đang ở bước roll mà mất mạng: rút còn ~1,5s rồi tự đổ', () => {
    const off = new Set<string>();
    const t = mk(2, { turnMs: 30_000, connected: (id) => !off.has(id) });
    expect(t.view().endsAt! - Date.now()).toBe(15_000);
    off.add('p0');
    t.g.onPlayerConnection('p0', false);
    expect(t.view().endsAt! - Date.now()).toBe(1500);
    vi.advanceTimersByTime(1499);
    expect(t.view().phase).toBe('roll');
    vi.advanceTimersByTime(1);
    expect(t.view().phase).toBe('moving');
    expect(t.view().dice?.playerId).toBe('p0');
    t.g.dispose();
  });

  it('đang ở bước fate mà mất mạng: rút còn ~1,5s rồi tự quay', () => {
    const off = new Set<string>();
    const t = mk(2, { turnMs: 30_000, connected: (id) => !off.has(id) });
    t.push(1);
    t.roll('p0');
    t.settle();
    expect(t.view().phase).toBe('fate');
    expect(t.view().endsAt! - Date.now()).toBe(NBH_SECONDS.fate * 1000);
    off.add('p0');
    t.g.onPlayerConnection('p0', false);
    expect(t.view().endsAt! - Date.now()).toBe(1500);
    vi.advanceTimersByTime(1500);
    expect(t.view().phase).toBe('result');
    expect(t.view().fate!.value).not.toBeNull();
    t.g.dispose();
  });

  it('người không phải đang tới lượt mất mạng: không đổi gì; đang di chuyển/hiện kết quả: không đổi', () => {
    const off = new Set<string>();
    const t = mk(2, { turnMs: 30_000, connected: (id) => !off.has(id) });
    const endsAt = t.view().endsAt;
    off.add('p1');
    t.g.onPlayerConnection('p1', false);
    expect(t.view().endsAt).toBe(endsAt);
    t.push(1);
    t.roll('p0');
    const movingEnds = t.view().endsAt;
    off.add('p0');
    t.g.onPlayerConnection('p0', false);
    expect(t.view().phase).toBe('moving');
    expect(t.view().endsAt).toBe(movingEnds);
    t.g.dispose();
  });

  it('kết nối lại không đổi gì; mất mạng khi thời gian còn ≤ 1,5s không kéo dài', () => {
    const off = new Set<string>();
    const t = mk(2, { turnMs: 30_000, connected: (id) => !off.has(id) });
    vi.advanceTimersByTime(14_000);
    const endsAt = t.view().endsAt;
    off.add('p0');
    t.g.onPlayerConnection('p0', false);
    expect(t.view().endsAt).toBe(endsAt);
    off.delete('p0');
    t.g.onPlayerConnection('p0', true);
    expect(t.view().endsAt).toBe(endsAt);
    t.g.dispose();
  });

  it('lượt của người đã mất mạng ngay từ đầu chỉ chờ ~1,5s; máy thì chờ đủ', () => {
    const off = new Set<string>(['p1']);
    const t = mk(2, { turnMs: 30_000, connected: (id) => !off.has(id) });
    t.turn('p0', 1, 1);
    expect(t.view().turn).toBe('p1');
    expect(t.view().endsAt! - Date.now()).toBe(1500);
    t.g.dispose();

    const u = mk(2, { turnMs: 30_000, connected: () => false, bot: (id) => id === 'p0' });
    expect(u.view().endsAt! - Date.now()).toBe(15_000); // máy tính là đang online
    u.g.dispose();
  });
});

// ======================================================================
// Máy chơi
// ======================================================================

describe('nhabachoc engine: botAction', () => {
  it('chỉ có việc khi tới lượt và đang chờ roll / fate (value null)', () => {
    const t = mk(2);
    expect(t.g.botAction('p1')).toBeNull();
    expect(t.g.botAction('zzz')).toBeNull();
    expect(t.g.botAction('p0')).toEqual({ type: 'nbh_roll' });
    t.push(1);
    t.roll('p0');
    expect(t.g.botAction('p0')).toBeNull(); // moving
    t.settle();
    expect(t.view().phase).toBe('fate');
    expect(t.g.botAction('p0')).toEqual({ type: 'nbh_roll' });
    t.fateRoll('p0', 2);
    expect(t.g.botAction('p0')).toBeNull(); // result
    t.g.dispose();
  });
});

// ======================================================================
// 9. Phòng thật với máy + mô phỏng
// ======================================================================

describe('nhabachoc: ván trọn vẹn qua Room với máy', () => {
  it.each([
    { name: 'người chơi tự bấm', humanPlays: true },
    { name: 'người chơi để mặc (hết giờ tự đi)', humanPlays: false },
  ])('1 người + 2 máy chơi tới hết ván ($name)', ({ humanPlays }) => {
    const s = setup(['An'], { rng: mulberry32(2024), turnMs: 600 });
    const host = s.ids[0];
    expect(s.room.configure(host, 'nhabachoc')).toEqual({ ok: true });
    expect(s.room.addBot(host).ok).toBe(true);
    expect(s.room.addBot(host).ok).toBe(true);
    expect(s.room.start(host)).toEqual({ ok: true });
    const game = () => s.room.toPublic().game as NbhView;
    expect(game().type).toBe('nhabachoc');
    expect(game().order).toHaveLength(3);

    let steps = 0;
    while (s.room.toPublic().phase === 'playing' && steps++ < 20_000) {
      const v = game();
      if (humanPlays && v.turn === host && (v.phase === 'roll' || (v.phase === 'fate' && v.fate?.value === null))) {
        expect(s.room.action(host, { type: 'nbh_roll' }).ok).toBe(true);
      }
      vi.advanceTimersByTime(150);
    }
    expect(s.room.toPublic().phase).toBe('finished');
    expect(s.finishes).toHaveLength(1);
    expect(s.finishes[0].gameType).toBe('nhabachoc');
    expect(s.finishes[0].participants).toHaveLength(3);
    const g = game();
    expect(g.phase).toBe('ended');
    for (const p of Object.values(g.players)) {
      expect(p.tien).toBeGreaterThanOrEqual(0);
      expect(p.pos).toBeLessThanOrEqual(NBH_RETIRE);
    }
    s.room.dispose();
  });
});

describe('nhabachoc: mô phỏng nhiều ván (botAction + timers)', () => {
  const PHASES = new Set(['roll', 'moving', 'fate', 'result', 'ended']);

  function checkInvariants(v: NbhView, ids: string[]): void {
    expect(PHASES.has(v.phase)).toBe(true);
    expect(v.round).toBeGreaterThanOrEqual(1);
    expect(v.round).toBeLessThanOrEqual(NBH_MAX_ROUNDS);
    for (const id of ids) {
      const p = v.players[id];
      expect(p, id).toBeDefined();
      expect(Number.isInteger(p.tien)).toBe(true);
      expect(p.tien).toBeGreaterThanOrEqual(0);
      expect(p.pos).toBeGreaterThanOrEqual(0);
      expect(p.pos).toBeLessThanOrEqual(NBH_RETIRE);
      expect(p.skip).toBeGreaterThanOrEqual(0);
      if (p.job !== null) expect(NBH_JOBS[p.job], `nghề ${p.job}`).toBeDefined();
      else expect(p.raise).toBe(0);
      const sal = nbhSalary(p, NBH_JOBS);
      expect(sal).toBe(p.job ? Math.max(0, NBH_JOBS[p.job].salary + p.raise) : 0);
      expect(sal).toBeGreaterThanOrEqual(0);
      if (p.retireRank !== null) {
        expect(p.pos).toBe(NBH_RETIRE);
        expect(p.finalTurns).toBeNull();
      } else if (p.finalTurns !== null) {
        expect(p.finalTurns).toBeGreaterThanOrEqual(0);
        expect(p.finalTurns).toBeLessThanOrEqual(NBH_FINAL_TURNS);
      }
      expect(new Set(p.diplomas).size).toBe(p.diplomas.length);
      // ở ô cổng chưa qua thì retake phải bật
      if (NBH_BOARD[p.pos].kind === 'gate' && p.retireRank === null) {
        expect(typeof p.retake).toBe('boolean');
      }
    }
    if (v.phase !== 'ended') {
      expect(ids).toContain(v.turn);
      expect(v.endsAt).not.toBeNull();
      if (v.phase === 'fate') {
        expect(v.fate).not.toBeNull();
        expect(v.fate!.playerId).toBe(v.turn);
        expect(v.players[v.turn].pos).toBe(v.fate!.cell);
        expect(NBH_BOARD[v.fate!.cell].outcomes?.length).toBeGreaterThan(0);
      }
      if (v.phase === 'result') {
        const f = v.fate!;
        expect(f.value).not.toBeNull();
        expect(NBH_BOARD[f.cell].outcomes![f.outcomeIndex!].faces).toContain(f.value);
      }
      if (v.phase === 'roll') expect(v.fate).toBeNull();
    } else {
      expect(v.endsAt).toBeNull();
    }
    const seen = new Set<string>();
    for (const id of v.retireOrder) {
      expect(seen.has(id)).toBe(false);
      seen.add(id);
      expect(v.players[id].retireRank).toBe(seen.size);
    }
  }

  it('30 ván ngẫu nhiên (2–6 người) luôn kết thúc trong NBH_MAX_ROUNDS và giữ đúng bất biến', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const n = 2 + (seed % 5);
      const t = mk(n, { rng: mulberry32(seed * 7919), turnMs: 300 });
      const pick = mulberry32(seed * 104729 + 3);
      const rolls: Record<string, number> = {};
      let lastMove = 0;
      let steps = 0;
      for (; steps < 60_000; steps++) {
        const v = t.view();
        checkInvariants(v, t.ids);
        if (v.movement && v.movement.seq !== lastMove) {
          lastMove = v.movement.seq;
          const m = v.movement;
          expect(m.path.length).toBeGreaterThan(0);
          expect(m.path.at(-1)).toBe(v.players[m.playerId].pos);
          if (m.jump) expect(m.path).toHaveLength(1);
          else {
            let at = m.from;
            for (const c of m.path) {
              expect(c, `seed ${seed}`).toBe(at + 1);
              at = c;
            }
          }
        }
        if (v.phase === 'ended') break;
        const id = v.turn;
        const a = t.g.botAction(id);
        // ~80% bấm ngay, còn lại để hết giờ tự đi
        if (a && pick() < 0.8) {
          if (v.phase === 'roll') rolls[id] = (rolls[id] ?? 0) + 1;
          expect(t.g.action(id, a), `seed ${seed}`).toEqual({ ok: true });
        } else {
          if (v.phase === 'roll') rolls[id] = (rolls[id] ?? 0) + 1;
          vi.advanceTimersToNextTimer();
        }
      }
      const v = t.view();
      expect(v.phase, `seed ${seed} không kết thúc`).toBe('ended');
      expect(t.finishes(), `seed ${seed}`).toBe(1);
      for (const c of Object.values(rolls)) expect(c).toBeLessThanOrEqual(NBH_MAX_ROUNDS + 1);

      const r = t.result()!;
      expect(r.ranking).toHaveLength(n);
      expect(new Set(r.ranking.map((x) => x.playerId)).size).toBe(n);
      const tien = (id: string) => v.players[id].tien;
      const ids = r.ranking.map((x) => x.playerId);
      for (let i = 1; i < ids.length; i++) expect(tien(ids[i - 1])).toBeGreaterThanOrEqual(tien(ids[i]));
      const top = Math.max(...t.ids.map(tien));
      expect(r.winnerIds!.length).toBeGreaterThan(0);
      for (const id of r.winnerIds!) expect(tien(id)).toBe(top);
      expect(r.winnerIds!.length).toBe(t.ids.filter((id) => tien(id) === top).length);
      expect(r.winnerId).toBe(r.winnerIds![0]);
      // kết thúc vì hết vòng hoặc vì cả phòng đã xong
      const allRetired = t.ids.every((id) => v.players[id].retireRank !== null);
      const allDone = t.ids.every((id) => v.players[id].retireRank !== null || v.players[id].finalTurns === 0);
      const maxed = v.round >= NBH_MAX_ROUNDS;
      expect(allRetired || allDone || maxed, `seed ${seed} kết thúc bất thường`).toBe(true);
      t.g.dispose();
    }
  }, 60_000);
});
