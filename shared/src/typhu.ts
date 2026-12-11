/** Bàn Cờ tỷ phú 32 ô (9×9 viền). Dùng chung cho server (luật) và app (vẽ bàn). */

export type TyPhuGroup = 'nau' | 'troi' | 'hong' | 'cam' | 'do' | 'lam' | 'vang' | 'luc';

export type TyPhuCell =
  | { kind: 'start'; name: string }
  | { kind: 'jail'; name: string }
  | { kind: 'airport'; name: string }
  | { kind: 'gotojail'; name: string }
  | { kind: 'chance'; name: string }
  /** ô Rủi ro: chỉ rút thẻ xấu (ô Cơ hội chỉ rút thẻ tốt) */
  | { kind: 'community'; name: string }
  /** unit: tiền thuê mỗi ga cùng chủ, house: giá 1 sao (chỉ có khi bão giá, bình thường 50$ / 100$) */
  | { kind: 'station'; name: string; price: number; unit?: number; house?: number }
  /** Tòa án: chọn 1 đối thủ để kiện, mỗi bên tung 2 xúc xắc, bên thua bồi thường bên kia 30% tổng tài sản của mình (hòa thì thôi) */
  | { kind: 'court'; name: string }
  /** Cổng dịch chuyển: chọn 1 ô bất kỳ (trừ Ngân hàng) để bay tới ngay, không tính qua Xuất phát; không thích thì đứng yên */
  | { kind: 'portal'; name: string }
  /** thuế: nộp `amount`$; có `rate` thì là thuế lũy tiến = `rate` × tổng tài sản (tiền + đất + nhà), `amount` là mức tối thiểu */
  /** amount: mức tối thiểu; rate: thuế suất phần tài sản tới `bracket`, topRate: phần vượt `bracket` (lũy tiến) */
  | { kind: 'tax'; name: string; amount: number; rate?: number; topRate?: number; bracket?: number }
  /** Sòng bạc: đặt cược Tài / Xỉu, tung 3 xúc xắc (ra bộ ba thì nhà cái ăn hết) */
  | { kind: 'casino'; name: string }
  /** Lễ hội: chọn 1 đất / ga của mình mở lễ hội, tiền thuê ở đó x2 tới khi có lễ hội mới */
  | { kind: 'festival'; name: string }
  /** Ngân hàng: nhận lãi theo số tiền mặt đang có */
  | { kind: 'bank'; name: string }
  /** Trạm BOT: đi ngang qua mất `pass`$, dừng ngay trạm mất `amount`$ */
  /** pass / amount: phí tối thiểu khi đi ngang / dừng ngay trạm; passRate / rate: phần trăm tổng tài sản */
  | { kind: 'toll'; name: string; pass: number; amount: number; passRate: number; rate: number }
  /** house: giá 1 nhà ở đất này (bàn xáo: đi theo đất, không theo màu ô); không có thì lấy theo màu */
  | { kind: 'land'; name: string; group: TyPhuGroup; price: number; rent: number; house?: number };

export const TYPHU_GROUPS: Record<TyPhuGroup, { color: string; house: number; name: string }> = {
  nau: { color: '#9C6644', house: 50, name: 'Bộ màu nâu' },
  troi: { color: '#74C0FC', house: 50, name: 'Bộ xanh trời' },
  hong: { color: '#F783AC', house: 100, name: 'Bộ màu hồng' },
  cam: { color: '#FF922B', house: 100, name: 'Bộ màu cam' },
  do: { color: '#E03131', house: 150, name: 'Bộ màu đỏ' },
  vang: { color: '#FCC419', house: 150, name: 'Bộ màu vàng' },
  luc: { color: '#2F9E44', house: 200, name: 'Bộ xanh lá' },
  lam: { color: '#364FC7', house: 150, name: 'Bộ xanh lam' },
};

const land = (name: string, group: TyPhuGroup, price: number): TyPhuCell => ({
  // tiền thuê đất trống = 3/4 giá đất (Cần Thơ 60 -> 45, Sài Gòn 400 -> 300): đi vào đất người khác là đau
  kind: 'land', name, group, price, rent: Math.round((price * 3) / 4),
});

/**
 * Bàn mẫu 40 ô theo chiều kim đồng hồ, bắt đầu từ góc dưới-phải (4 góc + 9 ô mỗi cạnh).
 * Mỗi ván, 22 ô đất được xáo lại chỗ (xen kẽ rẻ / đắt, xem typhuLayout); các ô đặc biệt luôn đứng yên.
 * Màu (bộ đất, đủ bộ thì thuê x2) gắn với VỊ TRÍ: các ô liền nhau vẫn cùng màu như bàn mẫu.
 */
export const TYPHU_TEMPLATE: readonly TyPhuCell[] = [
  { kind: 'start', name: 'Xuất phát' },
  land('Cà Mau', 'nau', 60),
  { kind: 'community', name: 'Rủi ro' },
  land('Bạc Liêu', 'nau', 60),
  { kind: 'tax', name: 'Thuế lũy tiến', amount: 100, rate: 0.2, topRate: 0.3, bracket: 3000 },
  { kind: 'station', name: 'Ga miền Tây', price: 200 },
  land('Châu Đốc', 'troi', 100),
  { kind: 'chance', name: 'Cơ hội' },
  land('Cần Thơ', 'troi', 100),
  land('Vĩnh Long', 'troi', 120),
  { kind: 'jail', name: 'Nhà tù' },
  land('Quy Nhơn', 'hong', 140),
  { kind: 'court', name: 'Tòa án' },
  land('Nha Trang', 'hong', 140),
  land('Phan Thiết', 'hong', 160),
  { kind: 'station', name: 'Ga miền Trung', price: 200 },
  land('Huế', 'cam', 180),
  { kind: 'casino', name: 'Sòng bạc' },
  land('Hội An', 'cam', 180),
  land('Đà Nẵng', 'cam', 200),
  { kind: 'airport', name: 'Sân bay' },
  land('Hạ Long', 'do', 220),
  { kind: 'festival', name: 'Lễ hội' },
  land('Hải Phòng', 'do', 220),
  land('Sa Pa', 'do', 240),
  { kind: 'station', name: 'Ga miền Bắc', price: 200 },
  land('Đà Lạt', 'vang', 260),
  land('Buôn Ma Thuột', 'vang', 260),
  { kind: 'portal', name: 'Cổng dịch chuyển' },
  land('Pleiku', 'vang', 280),
  { kind: 'gotojail', name: 'Vào tù' },
  land('Biên Hòa', 'luc', 300),
  land('Bình Dương', 'luc', 300),
  { kind: 'bank', name: 'Ngân hàng' },
  land('Vũng Tàu', 'luc', 320),
  { kind: 'station', name: 'Ga miền Nam', price: 200 },
  { kind: 'chance', name: 'Cơ hội' },
  land('Hà Nội', 'lam', 350),
  { kind: 'toll', name: 'Trạm BOT', pass: 30, amount: 150, passRate: 0.02, rate: 0.2 },
  land('Sài Gòn', 'lam', 400),
];

// ---------- bàn cờ của ván đang chơi ----------

/** bàn đang dùng (mặc định là bàn mẫu); server đặt tạm theo từng ván, app đặt theo ván đang xem */
let activeBoard: readonly TyPhuCell[] = TYPHU_TEMPLATE;

/**
 * Bàn cờ của ván đang chơi: `TYPHU_BOARD[i]` là ô ở vị trí `i`. Đọc qua bàn đang dùng (withTyPhuBoard / setTyPhuBoard),
 * nên mọi luật (tiền thuê, bộ màu, giá nhà...) tự theo đúng cách xếp đất của ván đó.
 */
export const TYPHU_BOARD: readonly TyPhuCell[] = new Proxy(TYPHU_TEMPLATE as TyPhuCell[], {
  get(_t, key) {
    const b = activeBoard as unknown as Record<PropertyKey, unknown>;
    const v = b[key];
    return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(activeBoard) : v;
  },
});

/** chạy `fn` với bàn `board` (server: mỗi ván một cách xếp, nhiều phòng chạy cùng lúc nên chỉ đặt tạm) */
export function withTyPhuBoard<T>(board: readonly TyPhuCell[], fn: () => T): T {
  const prev = activeBoard;
  activeBoard = board;
  try {
    return fn();
  } finally {
    activeBoard = prev;
  }
}

/** đặt hẳn bàn đang dùng (app: chỉ xem 1 ván một lúc) */
export function setTyPhuBoard(board: readonly TyPhuCell[]): void {
  activeBoard = board;
}

/**
 * Bàn theo cách xếp `layout` (vị trí -> chỉ số ô trong bàn mẫu); không có thì là bàn mẫu.
 * Đất mang theo tên, giá, tiền thuê và giá nhà của nó; còn màu (bộ) lấy theo vị trí đặt xuống,
 * nên các ô liền nhau vẫn là một bộ như cũ.
 */
export function typhuBoardOf(layout?: readonly number[] | null, inflation = 0): readonly TyPhuCell[] {
  const board = !layout || layout.length !== TYPHU_TEMPLATE.length ? TYPHU_TEMPLATE : layout.map((k, pos) => {
    const c = TYPHU_TEMPLATE[k] ?? TYPHU_TEMPLATE[0];
    const slot = TYPHU_TEMPLATE[pos];
    if (c.kind !== 'land' || slot.kind !== 'land') return c;
    return { ...c, group: slot.group, house: c.house ?? TYPHU_GROUPS[c.group].house };
  });
  return inflation > 0 ? board.map((c) => inflate(c, inflation)) : board;
}

// ---------- Bão giá ----------

/** Bão giá: từ vòng này trở đi, cứ TYPHU_INFLATION_EVERY vòng thì đất, nhà, ga và tiền thuê tăng TYPHU_INFLATION_RATE */
export const TYPHU_INFLATION_FROM = 10;
export const TYPHU_INFLATION_EVERY = 5;
export const TYPHU_INFLATION_RATE = 0.2;

/** số lần bão giá đã xảy ra tính tới vòng `round` (vòng đầu là 1) */
export function inflationLevel(round: number): number {
  return round < TYPHU_INFLATION_FROM ? 0 : Math.floor((round - TYPHU_INFLATION_FROM) / TYPHU_INFLATION_EVERY) + 1;
}

/** giá đang gấp mấy lần lúc đầu sau `level` lần bão giá */
export function inflationMult(level: number): number {
  return (1 + TYPHU_INFLATION_RATE) ** level;
}

/** ô `c` sau `level` lần bão giá: giá mua, tiền thuê và giá nhà / sao cùng tăng (làm tròn hàng chục) */
function inflate(c: TyPhuCell, level: number): TyPhuCell {
  const up = (n: number) => Math.round((n * inflationMult(level)) / 10) * 10;
  if (c.kind === 'land') return { ...c, price: up(c.price), rent: up(c.rent), house: up(c.house ?? TYPHU_GROUPS[c.group].house) };
  if (c.kind === 'station') return { ...c, price: up(c.price), unit: up(50), house: up(100) };
  return c;
}

/**
 * Xếp đất cho một ván: các ô đặc biệt giữ chỗ, 22 ô đất xáo ngẫu nhiên nhưng xen kẽ một ô rẻ một ô đắt
 * (nửa rẻ / nửa đắt theo giá), để giá không tăng dần từ Xuất phát tới cuối bàn. Trả về vị trí -> chỉ số ô mẫu.
 */
export function typhuLayout(rng: () => number): number[] {
  const layout = TYPHU_TEMPLATE.map((_, i) => i);
  const slots = layout.filter((i) => TYPHU_TEMPLATE[i].kind === 'land');
  const byPrice = [...slots].sort((a, b) => (TYPHU_TEMPLATE[a] as { price: number }).price - (TYPHU_TEMPLATE[b] as { price: number }).price);
  const shuffle = (xs: number[]) => {
    for (let i = xs.length - 1; i > 0; i--) {
      const j = Math.min(i, Math.floor(rng() * (i + 1)));
      [xs[i], xs[j]] = [xs[j], xs[i]];
    }
    return xs;
  };
  const half = Math.floor(byPrice.length / 2);
  const cheap = shuffle(byPrice.slice(0, half));
  const dear = shuffle(byPrice.slice(half));
  const cheapFirst = rng() < 0.5;
  slots.forEach((pos, k) => {
    const wantCheap = (k % 2 === 0) === cheapFirst;
    layout[pos] = (wantCheap ? cheap.pop() : dear.pop()) ?? cheap.pop() ?? dear.pop()!;
  });
  return layout;
}

export interface TyPhuMovement {
  id: number;
  playerId: string;
  from: number;
  to: number;
  path: number[];
  startedAt: number;
  endsAt: number;
  /** thời gian xúc xắc lăn trước khi quân cờ bắt đầu đi (ms) */
  delay: number;
  /** fly: bay thẳng tới ô đích (sân bay, thẻ bay), không đi qua từng ô nên không tính qua Xuất phát */
  kind: 'roll' | 'card' | 'jail' | 'fly';
}
/** mỗi ô quân cờ đi mất ~300ms (chia cho tốc độ x2, x3); xúc xắc lăn 1,6-2,1s tuỳ mô phỏng vật lý */
export const TYPHU_MOVE_STEP_MS = 300;
export const TYPHU_ROLL_MIN_MS = 1600;
export const TYPHU_ROLL_MAX_MS = 2100;
export function isTyPhuProperty(cell: TyPhuCell): cell is Extract<TyPhuCell, { price: number }> {
  return cell.kind === 'land' || cell.kind === 'station';
}
/** tiền thuê ga: 50$ × số ga cùng chủ (1 ga 50, 2 ga 100, 3 ga 150, đủ 4 ga 200 = gấp 4), mỗi sao của ga đó nhân đôi */
export function stationRent(count: number, stars = 0): number { return count > 0 ? stationUnit() * count * 2 ** stars : 0; }
/** tiền thuê cho mỗi ga cùng chủ trên bàn đang dùng (bình thường 50$, bão giá thì tăng) */
export function stationUnit(): number {
  const s = activeBoard.find((c) => c.kind === 'station');
  return s?.kind === 'station' ? s.unit ?? 50 : 50;
}

export const TYPHU_SIZE = TYPHU_BOARD.length;
export const TYPHU_JAIL = 10;
/** bàn vuông 11 × 11: 4 góc + 9 ô mỗi cạnh */
export const TYPHU_COLS = 11;
export const TYPHU_ROWS = 11;
export const TYPHU_START_CASH = 1500;
/** tiền ra tù = chừng này phần tiền mặt đang có (không có mức sàn), trả (hoặc dùng vé ra tù) mới được đổ */
export const TYPHU_JAIL_RATE = 0.2;
/** ngồi tối đa chừng này lượt, tới lượt kế tiếp bắt buộc trả tiền ra tù */
export const TYPHU_JAIL_MAX = 3;
export const TYPHU_MAX_HOUSES = 4; // 4 = khách sạn
/** nhà ga chỉ nâng sao (không xây nhà): tối đa 3 sao, mỗi sao 100$ */
export const TYPHU_STATION_MAX = 3;
export const TYPHU_STATION_UPGRADE = 100;
/** máy bay ở ô Sân bay bay tới các ô này (mọi ô trừ chính Sân bay) */
export const TYPHU_AIRPORT = 20;
export const TYPHU_TURN_SECONDS = 20;
export const TYPHU_SPEEDS = [1, 2, 3] as const;
/** Sòng bạc: 3 mức cược theo tiền mặt đang có (10%, 30%, tất tay), mỗi mức ít nhất 100$ */
export const TYPHU_CASINO_MIN = 100;
export const TYPHU_CASINO_PCTS = [0.1, 0.3, 1] as const;
export type TyPhuTaiXiu = 'tai' | 'xiu';
/** Ngân hàng: lãi ngẫu nhiên 50-60% tổng tài sản (ít nhất 200$) */
export const TYPHU_BANK_PCT = [50, 60] as const;
export const TYPHU_BANK_MIN = 200;
/** Thăm tù: ghé khi có người đang ngồi tù mất 20% tổng tài sản (ít nhất 100$), chia đều cho những người đang ở tù */
export const TYPHU_VISIT_RATE = 0.2;
export const TYPHU_VISIT_MIN = 100;
/**
 * Xuất phát: 500$ × (tài sản trung bình cả bàn ÷ tài sản người nhận), thấp nhất 100$, cao nhất 2.000$.
 * Có trần cố định để tiền trong ván không phình theo cấp số nhân.
 */
export const TYPHU_START_BASE = 500;
export const TYPHU_START_MIN = 100;
export const TYPHU_START_MAX = 2000;
/** hệ số tiền thuê theo số nhà (1..4) */
export const TYPHU_HOUSE_MULT = [2, 4, 6, 9];

/** làm tròn tới hàng chục */
const round10 = (n: number) => Math.round(n / 10) * 10;

/** phần trăm `rate` của `worth`, làm tròn hàng chục, ít nhất `min` */
/**
 * Thẻ (Cơ hội, Rủi ro, kết quả Tài Xỉu...) nằm trên màn hình bao lâu (ms) cho kịp đọc:
 * thẻ ngắn ~2,5 giây, thẻ dài tới 7 giây. Chơi nhanh thì rút bớt nhưng không dưới một nửa.
 */
export function typhuCardReadMs(text: string, speed = 1): number {
  const ms = Math.min(7000, Math.max(2500, 1200 + 55 * [...text].length));
  return Math.round(ms / Math.min(2, Math.sqrt(Math.max(1, speed))));
}

export function pctOf(worth: number, rate: number, min = 0): number {
  return Math.max(min, round10(Math.max(0, worth) * rate));
}

/** tiền ra tù khi đang có `cash` tiền mặt: 20%, làm tròn hàng chục, không có mức sàn (nên không bao giờ quá số tiền đang có) */
export function jailFine(cash: number): number {
  return pctOf(cash, TYPHU_JAIL_RATE);
}

/** các mức cược Tài Xỉu với `cash` tiền mặt (bỏ trùng; không đủ tiền cược tối thiểu thì rỗng) */
export function casinoBets(cash: number): number[] {
  if (cash < TYPHU_CASINO_MIN) return [];
  const out: number[] = [];
  for (const p of TYPHU_CASINO_PCTS) {
    const b = p >= 1 ? Math.floor(cash) : Math.min(Math.floor(cash), pctOf(cash, p, TYPHU_CASINO_MIN));
    if (!out.includes(b)) out.push(b);
  }
  return out;
}

/** tiền lãi khi dừng ở Ngân hàng với tổng tài sản `worth` và lãi suất bốc được `pct` (%) */
export function bankInterest(worth: number, pct: number): number {
  return pctOf(worth, pct / 100, TYPHU_BANK_MIN);
}

/** tổng tiền thăm nuôi khi ghé tù với tổng tài sản `worth` */
export function visitFee(worth: number): number {
  return pctOf(worth, TYPHU_VISIT_RATE, TYPHU_VISIT_MIN);
}

/**
 * tiền qua Xuất phát của người có tổng tài sản `mine`, trong bàn mà những người còn chơi (kể cả mình) có tài sản `all`:
 * người càng nghèo so với cả bàn càng được nhiều, càng giàu càng được ít.
 */
export function startBonus(mine: number, all: readonly number[]): number {
  const avg = all.reduce((s, x) => s + Math.max(0, x), 0) / Math.max(1, all.length);
  return Math.min(TYPHU_START_MAX, Math.max(TYPHU_START_MIN, round10((TYPHU_START_BASE * avg) / Math.max(1, mine))));
}

/** số tiền phải nộp ở ô thuế `cell` khi tổng tài sản là `worth` (lũy tiến: phần vượt `bracket` chịu `topRate`) */
export function taxDue(cell: number, worth: number): number {
  const c = TYPHU_BOARD[cell];
  if (c?.kind !== 'tax') return 0;
  if (!c.rate) return c.amount;
  const w = Math.max(0, worth);
  const cut = c.bracket ?? Infinity;
  const raw = Math.min(w, cut) * c.rate + Math.max(0, w - cut) * (c.topRate ?? c.rate);
  return Math.max(c.amount, round10(raw));
}

/** phí Trạm BOT ô `cell`: đi ngang (`stop` = false) hoặc dừng ngay trạm, theo tổng tài sản `worth` */
export function tollDue(cell: number, worth: number, stop: boolean): number {
  const c = TYPHU_BOARD[cell];
  if (c?.kind !== 'toll') return 0;
  return stop ? pctOf(worth, c.rate, c.amount) : pctOf(worth, c.passRate, c.pass);
}

/** Tài (11-17), Xỉu (4-10); ba mặt giống nhau là "bão": nhà cái ăn cả hai cửa */
export function taiXiuOf(dice: readonly number[]): TyPhuTaiXiu | 'triple' {
  if (dice.length === 3 && dice[0] === dice[1] && dice[1] === dice[2]) return 'triple';
  return dice.reduce((s, d) => s + d, 0) >= 11 ? 'tai' : 'xiu';
}

/** giá trị đất + nhà/sao (theo giá mua) của một người chơi, chưa tính tiền mặt */
export function assetValueOf(playerId: string, owners: Record<number, string>, houses: Record<number, number>): number {
  let v = 0;
  for (const [k, owner] of Object.entries(owners)) {
    const i = Number(k);
    const c = TYPHU_BOARD[i];
    if (owner !== playerId || !c || !isTyPhuProperty(c)) continue;
    v += c.price + (houses[i] ?? 0) * upgradeCostOf(i);
  }
  return v;
}

export function groupCells(group: TyPhuGroup): number[] {
  return TYPHU_BOARD.flatMap((c, i) => (c.kind === 'land' && c.group === group ? [i] : []));
}

/** Tiền thuê một ô đất: theo số nhà, và luôn x2 nếu chủ có đủ bộ cùng màu (kể cả khi đã xây nhà) */
export function rentOf(cell: number, houses: number, fullGroup: boolean): number {
  const c = TYPHU_BOARD[cell];
  if (c.kind !== 'land') return 0;
  const base = houses > 0 ? c.rent * TYPHU_HOUSE_MULT[houses - 1] : c.rent;
  return fullGroup ? base * 2 : base;
}

/** cấp tối đa của ô: đất 4 (khách sạn), ga 3 sao, ô khác không nâng được */
export function maxLevelOf(cell: number): number {
  const c = TYPHU_BOARD[cell];
  return c?.kind === 'land' ? TYPHU_MAX_HOUSES : c?.kind === 'station' ? TYPHU_STATION_MAX : 0;
}

/** giá nâng 1 cấp (1 nhà ở đất, 1 sao ở ga) */
export function upgradeCostOf(cell: number): number {
  const c = TYPHU_BOARD[cell];
  return c?.kind === 'land' ? c.house ?? TYPHU_GROUPS[c.group].house : c?.kind === 'station' ? c.house ?? TYPHU_STATION_UPGRADE : 0;
}

/** bán lại cho ngân hàng (đất, nhà, sao ga) được chừng này phần giá mua */
export const TYPHU_SELL_RATE = 0.8;

/** tiền ngân hàng trả khi bán lại 1 thứ mua giá `cost` (80% giá mua) */
export function resaleOf(cost: number): number {
  return Math.round(cost * TYPHU_SELL_RATE);
}

/** số tiền ngân hàng trả khi bán 1 lần ở ô này: còn cấp nhà/sao thì bán bớt 1 cấp, hết thì bán đất (đều 80% giá mua) */
export function sellRefundOf(cell: number, level: number): number {
  const c = TYPHU_BOARD[cell];
  if (!c || !isTyPhuProperty(c)) return 0;
  return resaleOf(level > 0 ? upgradeCostOf(cell) : c.price);
}

/**
 * Tiền thu về khi bán ở ô `cell` đang có `level` cấp nhà/sao (mọi thứ đều 80% giá mua, tính riêng từng thứ):
 * `levels` = bán bớt chừng này cấp nhà/sao (giữ đất); `land` = bán cả lô (đất + toàn bộ nhà/sao trên đó).
 */
export function sellValueOf(cell: number, level: number, opt: { levels?: number; land?: boolean }): number {
  const c = TYPHU_BOARD[cell];
  if (!c || !isTyPhuProperty(c)) return 0;
  const per = resaleOf(upgradeCostOf(cell));
  if (opt.land) return resaleOf(c.price) + level * per;
  return Math.max(0, Math.min(level, opt.levels ?? 0)) * per;
}

export interface TyPhuSaleItem {
  cell: number;
  kind: 'house' | 'property';
  name: string;
  refund: number;
  houses: number;
  suggested: boolean;
}

/** Tổng số tiền thu được nếu người chơi bán hết nhà và đất cho ngân hàng (80% giá mua), có thể trừ ra 1 ô đang xét nâng cấp. */
export function liquidValueOf(
  playerId: string,
  owners: Record<number, string>,
  houses: Record<number, number>,
  excludeCell?: number,
): number {
  let v = 0;
  for (const [k, owner] of Object.entries(owners)) {
    const i = Number(k);
    if (owner !== playerId || i === excludeCell) continue;
    const c = TYPHU_BOARD[i];
    if (!c || !isTyPhuProperty(c)) continue;
    v += resaleOf(c.price) + (houses[i] ?? 0) * resaleOf(upgradeCostOf(i));
  }
  return v;
}

/** Danh sách tài sản có thể bán của người chơi (kèm đánh dấu những ô hệ thống đề xuất bán trước để đủ `needTotal`). */
export function suggestSales(
  playerId: string,
  needTotal: number,
  cash: number,
  owners: Record<number, string>,
  houses: Record<number, number>,
  excludeCell?: number,
): TyPhuSaleItem[] {
  const mine = TYPHU_BOARD.flatMap((c, i) => (isTyPhuProperty(c) && owners[i] === playerId && i !== excludeCell ? [i] : []));
  const byValue = (i: number) => (TYPHU_BOARD[i] as { price: number }).price;
  const sorted = [...mine].sort((a, b) => byValue(a) - byValue(b));

  let simCash = cash;
  const simHouses: Record<number, number> = { ...houses };
  const suggestedCells = new Set<number>();

  for (const i of sorted) {
    while (simCash < needTotal && (simHouses[i] ?? 0) > 0) {
      simHouses[i]--;
      simCash += resaleOf(upgradeCostOf(i));
      suggestedCells.add(i);
    }
  }
  for (const i of sorted) {
    if (simCash >= needTotal) break;
    if ((simHouses[i] ?? 0) > 0) continue;
    simCash += resaleOf(byValue(i));
    suggestedCells.add(i);
  }

  const items: TyPhuSaleItem[] = sorted.map((i) => {
    const c = TYPHU_BOARD[i] as Extract<TyPhuCell, { price: number }>;
    const h = houses[i] ?? 0;
    if (h > 0) {
      return {
        cell: i,
        kind: 'house',
        name: c.name,
        refund: resaleOf(upgradeCostOf(i)),
        houses: h,
        suggested: suggestedCells.has(i),
      };
    }
    return {
      cell: i,
      kind: 'property',
      name: c.name,
      refund: resaleOf(c.price),
      houses: 0,
      suggested: suggestedCells.has(i),
    };
  });

  return items.sort((a, b) => (a.suggested === b.suggested ? 0 : a.suggested ? -1 : 1));
}

/** Toạ độ (hàng, cột) trên lưới 9×9. */
export function typhuCellPos(i: number): [number, number] {
  if (i <= 10) return [10, 10 - i];
  if (i <= 19) return [20 - i, 0];
  if (i <= 30) return [0, i - 20];
  return [i - 30, 10];
}

// ---------- tiền thuê ----------

/** hệ số nhân tiền thuê ở ô `cell`: Lễ hội người chơi mở x2, Lễ Hội Du lịch (chế độ hỗn loạn) x2; trùng ô thì x4 */
export function rentMultOf(cell: number, opt: { hostCell?: number | null; festivalCell?: number | null }): number {
  return (opt.hostCell === cell ? 2 : 1) * (opt.festivalCell === cell ? 2 : 1);
}

/** tiền thuê gốc (chưa nhân lễ hội) ở ô `cell` của chủ hiện tại */
export function baseRentAt(cell: number, owners: Record<number, string>, houses: Record<number, number>): number {
  const c = TYPHU_BOARD[cell];
  const owner = owners[cell];
  if (!owner || !isTyPhuProperty(c)) return 0;
  if (c.kind === 'station') {
    const count = Object.entries(owners).filter(([i, id]) => id === owner && TYPHU_BOARD[Number(i)]?.kind === 'station').length;
    return stationRent(count, houses[cell] ?? 0);
  }
  const full = groupCells(c.group).every((i) => owners[i] === owner);
  return rentOf(cell, houses[cell] ?? 0, full);
}

// ---------- Tòa án & Cổng dịch chuyển ----------

/** Tòa án: bên thua kiện bồi thường bên thắng chừng này phần tổng tài sản CỦA MÌNH (ít nhất TYPHU_COURT_MIN) */
export const TYPHU_COURT_RATE = 0.3;
export const TYPHU_COURT_MIN = 100;

/** tiền bồi thường khi thua kiện với tổng tài sản `worth` */
export function courtStake(worth: number): number {
  return pctOf(worth, TYPHU_COURT_RATE, TYPHU_COURT_MIN);
}

/** các ô Cổng dịch chuyển cho bay tới: mọi ô trừ chính cổng và Ngân hàng (lãi 50-60% thì ai cũng chọn) */
export function portalCells(): number[] {
  return TYPHU_BOARD.flatMap((c, i) => (c.kind === 'portal' || c.kind === 'bank' ? [] : [i]));
}

// ---------- Hồn ma báo oán ----------

/** Phá sản thành ma: giật chừng này phần tiền mặt của nạn nhân (ít nhất TYPHU_HAUNT_MIN, không quá số đang có) */
export const TYPHU_HAUNT_RATE = 0.05;
export const TYPHU_HAUNT_MIN = 50;
/** Kéo lùi chừng này ô (không lùi qua Xuất phát) */
export const TYPHU_HAUNT_PULL = 2;
/** steal: giật tiền mặt; pull: kéo lùi; blackout: cúp điện 1 ô, hết vòng sau mới thu thuê lại được */
export type TyPhuHaunt = 'steal' | 'pull' | 'blackout';

/** số tiền hồn ma giật được của người đang có `cash` tiền mặt */
export function hauntLoot(cash: number): number {
  return Math.min(Math.max(0, cash), pctOf(cash, TYPHU_HAUNT_RATE, TYPHU_HAUNT_MIN));
}
