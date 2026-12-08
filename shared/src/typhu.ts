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
  | { kind: 'station'; name: string; price: number }
  | { kind: 'utility'; name: string; price: number }
  /** thuế: nộp `amount`$; có `rate` thì là thuế lũy tiến = `rate` × tổng tài sản (tiền + đất + nhà), `amount` là mức tối thiểu */
  | { kind: 'tax'; name: string; amount: number; rate?: number }
  /** Sòng bạc: đặt cược Tài / Xỉu, tung 3 xúc xắc (ra bộ ba thì nhà cái ăn hết) */
  | { kind: 'casino'; name: string }
  /** Lễ hội: chọn 1 đất / ga / công ty của mình mở lễ hội, tiền thuê ở đó x2 tới khi có lễ hội mới */
  | { kind: 'festival'; name: string }
  /** Ngân hàng: nhận lãi theo số tiền mặt đang có */
  | { kind: 'bank'; name: string }
  /** Trạm BOT: đi ngang qua mất `pass`$, dừng ngay trạm mất `amount`$ */
  | { kind: 'toll'; name: string; pass: number; amount: number }
  | { kind: 'land'; name: string; group: TyPhuGroup; price: number; rent: number };

export const TYPHU_GROUPS: Record<TyPhuGroup, { color: string; house: number; name: string }> = {
  nau: { color: '#9C6644', house: 50, name: 'Miền Tây' },
  troi: { color: '#74C0FC', house: 50, name: 'Biển xanh' },
  hong: { color: '#F783AC', house: 100, name: 'Miền Trung' },
  cam: { color: '#FF922B', house: 100, name: 'Di sản' },
  do: { color: '#E03131', house: 150, name: 'Miền Bắc' },
  vang: { color: '#FCC419', house: 150, name: 'Cao nguyên' },
  luc: { color: '#2F9E44', house: 200, name: 'Đô thị' },
  lam: { color: '#364FC7', house: 150, name: 'Thành phố lớn' },
};

const land = (name: string, group: TyPhuGroup, price: number): TyPhuCell => ({
  // tiền thuê đất trống = 3/4 giá đất (Cần Thơ 60 -> 45, Sài Gòn 400 -> 300): đi vào đất người khác là đau
  kind: 'land', name, group, price, rent: Math.round((price * 3) / 4),
});

/** 40 ô theo chiều kim đồng hồ, bắt đầu từ góc dưới-phải (4 góc + 9 ô mỗi cạnh), thứ tự như bàn cờ in cổ điển. */
export const TYPHU_BOARD: TyPhuCell[] = [
  { kind: 'start', name: 'Xuất phát' },
  land('Cà Mau', 'nau', 60),
  { kind: 'community', name: 'Rủi ro' },
  land('Bạc Liêu', 'nau', 60),
  { kind: 'tax', name: 'Thuế lũy tiến', amount: 50, rate: 0.1 },
  { kind: 'station', name: 'Ga miền Tây', price: 200 },
  land('Châu Đốc', 'troi', 100),
  { kind: 'chance', name: 'Cơ hội' },
  land('Cần Thơ', 'troi', 100),
  land('Vĩnh Long', 'troi', 120),
  { kind: 'jail', name: 'Nhà tù' },
  land('Quy Nhơn', 'hong', 140),
  { kind: 'utility', name: 'Công ty điện', price: 150 },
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
  { kind: 'utility', name: 'Công ty nước', price: 150 },
  land('Pleiku', 'vang', 280),
  { kind: 'gotojail', name: 'Vào tù' },
  land('Biên Hòa', 'luc', 300),
  land('Bình Dương', 'luc', 300),
  { kind: 'bank', name: 'Ngân hàng' },
  land('Vũng Tàu', 'luc', 320),
  { kind: 'station', name: 'Ga miền Nam', price: 200 },
  { kind: 'chance', name: 'Cơ hội' },
  land('Hà Nội', 'lam', 350),
  { kind: 'toll', name: 'Trạm BOT', pass: 30, amount: 150 },
  land('Sài Gòn', 'lam', 400),
];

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
  return cell.kind === 'land' || cell.kind === 'station' || cell.kind === 'utility';
}
/** tiền thuê ga: 50$ × số ga cùng chủ (1 ga 50, 2 ga 100, 3 ga 150, đủ 4 ga 200 = gấp 4), mỗi sao của ga đó nhân đôi */
export function stationRent(count: number, stars = 0): number { return count > 0 ? 50 * count * 2 ** stars : 0; }
/** công ty điện / nước: thuê = tổng xúc xắc người dừng vừa đổ × 8 (có cả hai công ty thì × 20) */
export function utilityRent(count: number, diceTotal: number): number { return count > 0 ? diceTotal * (count >= 2 ? 20 : 8) : 0; }

export const TYPHU_SIZE = TYPHU_BOARD.length;
export const TYPHU_JAIL = 10;
/** bàn vuông 11 × 11: 4 góc + 9 ô mỗi cạnh */
export const TYPHU_COLS = 11;
export const TYPHU_ROWS = 11;
export const TYPHU_START_CASH = 1500;
export const TYPHU_PASS_START = 500;
/** tiền ra tù; phải trả (hoặc dùng vé) mới được đổ xúc xắc */
export const TYPHU_JAIL_FINE = 200;
/** ngồi tối đa chừng này lượt, tới lượt kế tiếp bắt buộc trả tiền ra tù (thiếu thì tự chọn bán tài sản) */
export const TYPHU_JAIL_MAX = 3;
/** vé ra tù (thẻ Cơ hội): mua bằng nửa tiền ra tù, cất trong túi, dùng để ra tù miễn phí */
export const TYPHU_JAIL_TICKET = TYPHU_JAIL_FINE / 2;
export const TYPHU_MAX_HOUSES = 4; // 4 = khách sạn
/** nhà ga chỉ nâng sao (không xây nhà): tối đa 3 sao, mỗi sao 100$ */
export const TYPHU_STATION_MAX = 3;
export const TYPHU_STATION_UPGRADE = 100;
/** máy bay ở ô Sân bay bay tới các ô này (mọi ô trừ chính Sân bay) */
export const TYPHU_AIRPORT = 20;
export const TYPHU_TURN_SECONDS = 20;
export const TYPHU_SPEEDS = [1, 2, 3] as const;
/** Sòng bạc: các mức cược Tài Xỉu (chỉ cược bằng tiền mặt đang có) */
export const TYPHU_CASINO_BETS = [100, 300, 500] as const;
export type TyPhuTaiXiu = 'tai' | 'xiu';
/** Ngân hàng: lãi 10% tiền mặt, ít nhất 50$, nhiều nhất 300$ */
export const TYPHU_BANK_RATE = 0.1;
export const TYPHU_BANK_MIN = 50;
export const TYPHU_BANK_MAX = 300;
/** hệ số tiền thuê theo số nhà (1..4) */
export const TYPHU_HOUSE_MULT = [2, 4, 6, 9];

/** làm tròn tới hàng chục */
const round10 = (n: number) => Math.round(n / 10) * 10;

/** tiền lãi khi dừng ở Ngân hàng với `cash` tiền mặt */
export function bankInterest(cash: number): number {
  return Math.min(TYPHU_BANK_MAX, Math.max(TYPHU_BANK_MIN, round10(Math.max(0, cash) * TYPHU_BANK_RATE)));
}

/** số tiền phải nộp ở ô thuế `cell` khi tổng tài sản là `worth` (thuế cố định thì bỏ qua `worth`) */
export function taxDue(cell: number, worth: number): number {
  const c = TYPHU_BOARD[cell];
  if (c?.kind !== 'tax') return 0;
  return c.rate ? Math.max(c.amount, round10(Math.max(0, worth) * c.rate)) : c.amount;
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
  return c?.kind === 'land' ? TYPHU_GROUPS[c.group].house : c?.kind === 'station' ? TYPHU_STATION_UPGRADE : 0;
}

/** số tiền ngân hàng trả khi bán 1 lần ở ô này: còn cấp nhà/sao thì bán bớt 1 cấp, hết thì bán đất (đều nửa giá) */
export function sellRefundOf(cell: number, level: number): number {
  const c = TYPHU_BOARD[cell];
  if (!c || !isTyPhuProperty(c)) return 0;
  return level > 0 ? upgradeCostOf(cell) / 2 : c.price / 2;
}

/**
 * Tiền thu về khi bán ở ô `cell` đang có `level` cấp nhà/sao (mọi thứ đều nửa giá mua, tính riêng từng thứ):
 * `levels` = bán bớt chừng này cấp nhà/sao (giữ đất); `land` = bán cả lô (đất + toàn bộ nhà/sao trên đó).
 */
export function sellValueOf(cell: number, level: number, opt: { levels?: number; land?: boolean }): number {
  const c = TYPHU_BOARD[cell];
  if (!c || !isTyPhuProperty(c)) return 0;
  const per = upgradeCostOf(cell) / 2;
  if (opt.land) return c.price / 2 + level * per;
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

/** Tổng số tiền thu được nếu người chơi bán hết nhà và đất cho ngân hàng (nửa giá), có thể trừ ra 1 ô đang xét nâng cấp. */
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
    v += c.price / 2 + ((houses[i] ?? 0) * upgradeCostOf(i)) / 2;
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
      simCash += upgradeCostOf(i) / 2;
      suggestedCells.add(i);
    }
  }
  for (const i of sorted) {
    if (simCash >= needTotal) break;
    if ((simHouses[i] ?? 0) > 0) continue;
    simCash += byValue(i) / 2;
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
        refund: upgradeCostOf(i) / 2,
        houses: h,
        suggested: suggestedCells.has(i),
      };
    }
    return {
      cell: i,
      kind: 'property',
      name: c.name,
      refund: c.price / 2,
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
