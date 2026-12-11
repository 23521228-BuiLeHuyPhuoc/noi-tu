/**
 * Cờ tỷ phú (bản gọn cho điện thoại):
 * - Đổ 2 xúc xắc. Đổ đôi được đổ tiếp; 3 lần đôi liên tiếp thì vào tù.
 * - Dừng ở đất trống: mua hoặc bỏ qua. Dừng ở đất người khác: trả tiền thuê theo số nhà,
 *   luôn x2 nếu chủ có đủ bộ cùng màu. Chủ đang ngồi tù thì không thu được tiền thuê.
 * - Dừng ở đất của mình: nâng 1 cấp nhà (tối đa 3 nhà + 1 khách sạn). Dừng ở ga của mình: nâng 1 sao (tối đa 3 sao).
 * - Ga: thuê 50$ × số ga cùng chủ (đủ 4 ga = gấp 4), mỗi sao x2.
 * - Chỉ đi VƯỢT QUA Xuất phát mới được tiền; dừng đúng ô Xuất phát không được gì. Số tiền = 500$ × (tài sản trung bình
 *   cả bàn ÷ tài sản của mình), từ 100$ tới 2.000$: nghèo được nhiều, giàu được ít. Thuế, phạt nộp ngân hàng.
 * - Cơ hội: thẻ luôn tốt, Rủi ro: thẻ luôn xấu; tiền thưởng / phạt 20-30% tổng tài sản (càng giàu càng đau).
 *   Có thẻ Thần tài (chọn 1 đất nâng thẳng khách sạn), Xe ủi (ủi sạch nhà 1 ô đối thủ), cướp / đổi / cho 50% tiền mặt...
 * - Sân bay: máy bay đưa tới một ô ngẫu nhiên. Ghé Nhà tù khi có người đang ngồi tù: mất 20% tài sản tiền thăm nuôi (chia đều).
 * - Thuế lũy tiến: 20% tài sản tới 3.000$, 30% phần vượt (ít nhất 100$). Trạm BOT: đi ngang mất 2% tài sản (chỉ trừ tiền mặt), dừng ngay trạm mất 20%.
 * - Sòng bạc: cược 10% / 30% / tất tay tiền mặt vào Tài (11-17) hoặc Xỉu (4-10) với 3 xúc xắc; ra bộ ba thì nhà cái ăn. Thắng ăn 1 đền 1.
 * - Lễ hội: chọn 1 đất/ga của mình mở lễ hội, tiền thuê ở đó x2 tới khi có người mở lễ hội khác (bán/mất ô thì hết lễ hội).
 * - Ngân hàng: nhận lãi ngẫu nhiên 50-60% tổng tài sản (ít nhất 200$).
 * - Tòa án: chọn 1 đối thủ để kiện, mỗi bên tung 2 xúc xắc; bên nhỏ hơn bồi thường bên kia 30% tổng tài sản của mình (hòa thì thôi).
 *   Bị đơn thua mà thiếu tiền mặt thì tòa kê biên: bán bớt nhà đất của họ (rẻ trước) cho đủ.
 * - Cổng dịch chuyển: chọn 1 ô bất kỳ (trừ Ngân hàng) để bay tới ngay rồi xử lý ô đó; không tính qua Xuất phát.
 * - Ở tù: phải trả 200$ (hoặc dùng vé) mới được đổ; được ở lại tối đa 3 lượt, tới lượt thứ 4 bắt buộc trả.
 * - Thiếu tiền trả: người chơi tự chọn bán từng cấp nhà / cả lô đất (được 80% giá mua) tới khi đủ;
 *   chỉ phá sản khi đã bán hết mà vẫn thiếu. Treo máy quá lâu thì hệ thống bán giúp.
 * - Bão giá: từ vòng 10, cứ 5 vòng thì giá đất, nhà, ga và tiền thuê tăng 20%.
 * - Hồn ma: phá sản rồi thì mỗi vòng được ám 1 người còn chơi (giật 5% tiền mặt / kéo lùi 2 ô / cúp điện 1 ô khỏi thu thuê).
 *   Mỗi người chỉ bị ám 1 lần mỗi vòng.
 * - Chỉ người cuối cùng còn trụ lại mới thắng; chủ phòng có thể tổng kết sớm (xếp theo tổng tài sản).
 */
import {
  TYPHU_AIRPORT, TYPHU_BOARD, TYPHU_JAIL, TYPHU_JAIL_MAX, TYPHU_MAX_HOUSES, TYPHU_SIZE,
  TYPHU_START_CASH, TYPHU_TURN_SECONDS, groupCells, rentOf, isTyPhuProperty, stationRent, courtStake, portalCells,
  liquidValueOf, maxLevelOf, upgradeCostOf, sellValueOf, resaleOf, TYPHU_MOVE_STEP_MS, TYPHU_ROLL_MIN_MS, type TyPhuMovement,
  TYPHU_HAUNT_PULL, TYPHU_INFLATION_EVERY, TYPHU_INFLATION_RATE, hauntLoot, inflationLevel, inflationMult, type TyPhuHaunt,
  TYPHU_BANK_PCT, TYPHU_CASINO_MIN, typhuCardReadMs, jailFine,
  TYPHU_TEMPLATE, typhuBoardOf, typhuLayout, withTyPhuBoard, type TyPhuCell, assetValueOf, bankInterest, baseRentAt, casinoBets, pctOf, rentMultOf, startBonus, taiXiuOf, taxDue, tollDue, visitFee,
} from '../../../shared/src/typhu';
import type { ActionResult, GameAction, TyPhuLogKind, TyPhuView } from '../../../shared/src/types';
import { DICE_DEFAULT_IMPULSE, sanitizeImpulse, type DiceRollView, type ThrowImpulse } from '../../../shared/src/dice';
import { simulateThrow } from './dice3d';
import { Timer, type EngineContext, type EnginePlayer, type GameEngine } from './engine';

const WAIT_MS = 1100;
/** người chơi còn kết nối mà không tung / không chọn sau chừng này thì hệ thống làm giúp */
const ROLL_IDLE_MS = 60_000;
const AWAY_MS = 2500;
const MAX_LOG = 30;
/** máy bay: chờ cất cánh rồi bay (ms, chia theo tốc độ) */
const FLY_DELAY_MS = 650;
const FLY_MS = 1300;

interface Card {
  text: string;
  /** bay thẳng tới ô này (không tính qua Xuất phát) */
  goto?: number;
  /** đi bộ tiến (dương) / lùi (âm) */
  move?: number;
  jail?: boolean;
  /** đi bộ tới đất/ga gần nhất phía trước của mình; chưa có đất thì nhận `gainPct` */
  ownLand?: boolean;
  /** nhận tiền Xuất phát (tính theo cả bàn) */
  startBonus?: boolean;
  /** nhận ngay 1 vé ra tù (miễn phí), cất trong túi để dùng sau */
  ticket?: boolean;
  /** cất 1 Bùa hộ mệnh: lần tới dừng ở đất người khác được miễn tiền thuê */
  shield?: boolean;
  /** công trình (nhà / sao) cao nhất của mình sập 1 cấp; chưa xây gì thì nộp `orPct` */
  storm?: boolean;
  /** nhận / nộp ngân hàng chừng này phần (0..1) tổng tài sản, ít nhất `min` */
  gainPct?: number;
  lossPct?: number;
  min?: number;
  /** mỗi người khác mừng mình chừng này phần tài sản CỦA HỌ (ít nhất `min`, chỉ bằng tiền mặt đang có) */
  eachPct?: number;
  /** mình khao cả bàn tổng chừng này phần tài sản của mình, chia đều (ít nhất `min`, chỉ bằng tiền mặt đang có) */
  treatPct?: number;
  /** chọn 1 ô: hotel = đất của mình nâng thẳng khách sạn; demolish = ủi sạch nhà / sao 1 ô đối thủ. Không có ô nào thì nhận `gainPct` */
  pick?: 'hotel' | 'demolish' | 'grab';
  /** lấy của đối thủ giàu nhất chừng này phần tài sản của họ (chỉ lấy được tiền mặt đang có) */
  steal?: number;
  /** đổi toàn bộ tiền mặt với đối thủ nhiều tiền mặt nhất (mình đã giàu nhất thì nhận `gainPct`) */
  swap?: boolean;
  /** cho đối thủ nghèo nhất nửa số tiền mặt đang có */
  giveHalf?: boolean;
  /** mọi công trình của mình sập 1 cấp; chưa xây gì thì nộp `orPct` tài sản */
  quake?: boolean;
  /** storm / quake mà chưa xây gì: nộp chừng này phần tài sản (ít nhất `min`) */
  orPct?: number;
  /** đền cho đối thủ giàu nhất chừng này phần tài sản của mình (ít nhất `min`, phải bán nhà nếu thiếu) */
  sue?: number;
  /** nhận chừng này phần TIỀN MẶT đang có (ít nhất `min`) */
  gainCashPct?: number;
  /** mất chừng này phần TIỀN MẶT đang có (không có tiền mặt thì thôi) */
  lossCashPct?: number;
  /** nhận không ô đất trống rẻ nhất còn lại của ngân hàng; hết đất trống thì nhận `gainPct` */
  freeLand?: boolean;
  /** mọi công trình (chưa tối đa) của mình lên 1 cấp; chưa xây gì thì nhận `gainPct` */
  boom?: boolean;
  /** đối thủ giàu nhất (chưa ngồi tù) vào tù ngay; ai cũng đang ở tù thì nhận `gainPct` */
  jailRichest?: boolean;
  /** được tung xúc xắc thêm một lần */
  again?: boolean;
  /** lần tới có người vào đất mình thì họ trả gấp đôi */
  boost?: boolean;
  /** lần tới mình vào đất người khác thì trả gấp đôi */
  curse?: boolean;
  /** đất chưa xây đắt nhất của mình bị thu hồi về ngân hàng, đền bù 1/4 giá; không có thì nộp `orPct` */
  seize?: boolean;
  /** đối thủ nghèo nhất lấy không đất chưa xây đắt nhất của mình; không có thì đưa họ `orPct` tài sản */
  robbed?: boolean;
  /** mất lượt kế tiếp */
  skip?: boolean;
  /** đổi toàn bộ tiền mặt với đối thủ ít tiền mặt nhất; mình đã ít nhất thì nộp `orPct` */
  swapPoor?: boolean;
  /** mỗi cấp nhà / sao tốn chừng này phần tài sản (tối đa 50%); chưa xây gì thì nộp `orPct` */
  repair?: number;
}

/** hẹn giờ chạy trên bàn của ván (mỗi ván một cách xếp đất) */
class BoardTimer extends Timer {
  constructor(private readonly boardOf: () => readonly TyPhuCell[]) { super(); }
  override set(ms: number, fn: () => void): void {
    super.set(ms, () => withTyPhuBoard(this.boardOf(), fn));
  }
}

/** mặt xúc xắc để in kết quả Tài Xỉu */
const DIE_FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

const cellNamed = (name: string) => TYPHU_BOARD.findIndex((c) => c.name === name);
/** giá mua gốc của ô (0 nếu không phải đất / ga) */
const priceAt = (i: number) => { const c = TYPHU_BOARD[i]; return isTyPhuProperty(c) ? c.price : 0; };

/** Thẻ Cơ hội: luôn có lợi (tiền 20-30% tổng tài sản) */
export const TYPHU_CARDS: Card[] = [
  { text: 'Trúng vé số độc đắc! Nhận 30% tổng tài sản', gainPct: 0.3, min: 200 },
  { text: 'Thưởng Tết to: nhận 25% tài sản', gainPct: 0.25, min: 200 },
  { text: 'Nhặt được vali tiền: nhận 20% tài sản', gainPct: 0.2, min: 200 },
  { text: 'Được hoàn thuế: nhận 22% tài sản', gainPct: 0.22, min: 200 },
  { text: 'Trúng thầu dự án: nhận 28% tài sản', gainPct: 0.28, min: 200 },
  { text: 'Sinh nhật bạn! Mỗi người mừng 20% tài sản của họ', eachPct: 0.2, min: 100 },
  { text: 'Vé ra tù 🎫: nhận ngay 1 vé cất trong túi, lúc ở tù dùng để ra ngay không mất tiền', ticket: true },
  { text: 'Tiến tới đất gần nhất của bạn để nâng cấp (chưa có đất thì nhận 20% tài sản)', ownLand: true, gainPct: 0.2, min: 200 },
  { text: 'Bùa hộ mệnh 🛡️: lần tới dừng ở đất người khác được miễn tiền thuê', shield: true },
  { text: 'Khách thuê trả trước cả năm: nhận 24% tài sản', gainPct: 0.24, min: 200 },
  { text: 'Về thẳng Xuất phát, nhận luôn tiền Xuất phát', startBonus: true, goto: 0 },
  { text: 'Thần tài gõ cửa 🏨: chọn 1 đất của bạn nâng thẳng lên khách sạn (chưa có đất thì nhận 25% tài sản)', pick: 'hotel', gainPct: 0.25, min: 200 },
  { text: 'Xe ủi 🚜: chọn 1 ô của đối thủ, ủi sạch nhà / sao ở đó (không ai có nhà thì nhận 20% tài sản)', pick: 'demolish', gainPct: 0.2, min: 200 },
  { text: 'Robin Hood 🏹: cướp của người giàu nhất 25% tài sản của họ', steal: 0.25 },
  { text: 'Đổi đời 🔄: đổi toàn bộ tiền mặt với người nhiều tiền mặt nhất (bạn đã nhiều nhất thì nhận 20% tài sản)', swap: true, gainPct: 0.2, min: 200 },
  { text: 'Trúng Vietlott 🎰: nhận 35% tài sản', gainPct: 0.35, min: 200 },
  { text: 'Cổ phiếu tăng trần 📈: tiền mặt của bạn tăng thêm 40%', gainCashPct: 0.4, min: 200 },
  { text: 'Thừa kế 📜: nhận không ô đất trống rẻ nhất còn lại (hết đất trống thì nhận 20% tài sản)', freeLand: true, gainPct: 0.2, min: 200 },
  { text: 'Được cấp phép xây 🏗️: mọi công trình của bạn lên 1 cấp (chưa xây gì thì nhận 20% tài sản)', boom: true, gainPct: 0.2, min: 200 },
  { text: 'Lệnh truy nã 🚨: tố giác người giàu nhất bàn, họ vào tù ngay', jailRichest: true, gainPct: 0.2, min: 200 },
  { text: 'Thêm lượt 🎲: được tung xúc xắc thêm một lần nữa', again: true },
  { text: 'Thu tiền gấp đôi 💰: lần tới có người vào đất bạn, họ trả gấp đôi', boost: true },
  { text: 'Thu mua cưỡng chế 🏠: chọn 1 đất chưa xây của đối thủ, trả đúng giá gốc là thành của bạn (không mua được ô nào thì nhận 20% tài sản)', pick: 'grab', gainPct: 0.2, min: 200 },
  { text: 'Ghé Ngân hàng 🏦: bay thẳng tới Ngân hàng lĩnh lãi', goto: cellNamed('Ngân hàng') },
  { text: 'Làm giám khảo hoa hậu 👑: mỗi người "bồi dưỡng" bạn 10% tài sản của họ', eachPct: 0.1, min: 100 },
];

/** Thẻ Rủi ro: luôn bất lợi (tiền 20-30% tổng tài sản) */
export const TYPHU_COMMUNITY_CARDS: Card[] = [
  { text: 'Quên đội mũ bảo hiểm, bị giam xe: nộp phạt 20% tài sản', lossPct: 0.2, min: 100 },
  { text: 'Bị bồ đá, đốt 22% tài sản đi chữa lành', lossPct: 0.22, min: 100 },
  { text: 'Viện phí: mất 28% tài sản', lossPct: 0.28, min: 100 },
  { text: 'Dính phạt nguội dồn cả năm: mất 25% tài sản', lossPct: 0.25, min: 100 },
  { text: 'Đua xe bị tóm! Vào tù', jail: true },
  { text: 'Quên ví, lùi lại 3 ô', move: -3 },
  { text: 'Bị gọi lên Cục thuế: bay tới ô Thuế lũy tiến', goto: cellNamed('Thuế lũy tiến') },
  { text: 'Nhà dột cột xiêu, đại tu: mất 24% tài sản', lossPct: 0.24, min: 100 },
  { text: 'Bão quét qua: công trình cao nhất của bạn sập 1 cấp (chưa xây gì thì mất 20% tài sản)', storm: true, orPct: 0.2, min: 100 },
  { text: 'Bị hack tài khoản: mất 26% tài sản', lossPct: 0.26, min: 100 },
  { text: 'Khao cả bàn du lịch: mất 25% tài sản chia đều cho mọi người', treatPct: 0.25, min: 100 },
  { text: 'Làm từ thiện quá tay 💸: cho người nghèo nhất bàn 50% tiền mặt', giveHalf: true },
  { text: 'Động đất 🏚️: mọi công trình của bạn sập 1 cấp (chưa xây gì thì mất 25% tài sản)', quake: true, orPct: 0.25, min: 100 },
  { text: 'Sa vào đa cấp: mất trắng 30% tài sản', lossPct: 0.3, min: 100 },
  { text: 'Đâm xe sang của người giàu nhất bàn 🚗💥: đền 25% tài sản', sue: 0.25, min: 100 },
  { text: 'Bị cướp giật 🏍️: mất 40% tiền mặt đang cầm', lossCashPct: 0.4 },
  { text: 'Đóng học phí cho con 🎓: mất 23% tài sản', lossPct: 0.23, min: 100 },
  { text: 'Bị giải tỏa 🚧: đất chưa xây đắt nhất của bạn bị thu hồi, chỉ đền bù 1/4 giá (không có thì mất 20% tài sản)', seize: true, orPct: 0.2, min: 100 },
  { text: 'Bị thâu tóm 🦈: người nghèo nhất bàn lấy không đất chưa xây đắt nhất của bạn (không có thì đưa họ 20% tài sản)', robbed: true, orPct: 0.2, min: 100 },
  { text: 'Kẹt xe 🚗🚗🚗: mất lượt kế tiếp', skip: true },
  { text: 'Xui tận mạng 😵: lần tới vào đất người khác phải trả gấp đôi', curse: true },
  { text: 'Bị CSGT dẫn đường 👮: tới thẳng Trạm BOT, đứng chắn trạm nộp phạt', goto: cellNamed('Trạm BOT') },
  { text: 'Đi lạc 🗺️: lùi lại 5 ô', move: -5 },
  { text: 'Đổi đời ngược 🔄: đổi toàn bộ tiền mặt với người ít tiền mặt nhất (bạn đã ít nhất thì mất 20% tài sản)', swapPoor: true, orPct: 0.2, min: 100 },
  { text: 'Sửa nhà 🔧: mỗi cấp nhà / sao của bạn tốn 4% tài sản (chưa xây gì thì mất 20%)', repair: 0.04, orPct: 0.2, min: 100 },
];

/** khoản người đang tới lượt phải trả mà chưa đủ tiền mặt */
interface Debt {
  amount: number;
  /** chủ nợ (null = ngân hàng) */
  to: TPlayer | null;
  why: string;
  /** trả xong thì chạy tiếp */
  then: () => void;
}

interface TPlayer extends EnginePlayer {
  cash: number;
  pos: number;
  /** null = không ở tù; số = số lượt đã ngồi */
  jail: number | null;
  bankrupt: boolean;
  doubles: number;
}

export class TyPhuGame implements GameEngine {
  private players: TPlayer[] = [];
  private names: Record<string, string> = {};
  private owners: Record<number, string> = {};
  /** cấp nâng của từng ô: số nhà ở ô đất (4 = khách sạn), số sao ở nhà ga */
  private houses: Record<number, number> = {};
  private current = 0;
  private step: TyPhuView['step'] = 'roll';
  private dice: [number, number] | null = null;
  private rolledDouble = false;
  /** tốc độ chơi 1..3 */
  private speed = 1;
  private rollId = 0;
  private rollMs = 0;
  private throwView: DiceRollView | null = null;
  private movement: TyPhuMovement | null = null;
  private movementSeq = 0;
  private pendingBuy: number | null = null;
  /** số vé ra tù mỗi người đang cất */
  private tickets: Record<string, number> = {};
  private debt: Debt | null = null;
  private turnEndsAt: number | null = null;
  private log: TyPhuView['log'] = [];
  private logSeq = 0;
  private cardNow: TyPhuView['card'] = null;
  /** thẻ đang hiện; mỗi lần đặt thẻ mới thì giữ lượt đủ lâu cho mọi người đọc (thẻ dài giữ lâu hơn) */
  private get card(): TyPhuView['card'] { return this.cardNow; }
  private set card(v: TyPhuView['card']) {
    this.cardNow = v;
    if (!v) return;
    const hold = typhuCardReadMs(v.text, this.speed);
    this.cardHoldUntil = Date.now() + hold;
    // hết giờ đọc thì báo đổi trạng thái để máy chơi tiếp (máy không ra tay khi thẻ còn trên màn hình)
    this.holdTimer.set(hold + 20, () => this.ctx.changed());
  }
  private readonly holdTimer = new BoardTimer(() => this.board);
  private readonly mode: 'classic' | 'chaos_festival';
  private festivalCell: number | null = null;
  private jackpotPool = 0;
  private buyoutOffer: { cell: number; ownerId: string; price: number } | null = null;
  private airportDest = 1;
  /** ô đang mở Lễ hội do người chơi chọn (tiền thuê x2) */
  private hostCell: number | null = null;
  /** số Bùa hộ mệnh mỗi người đang cất */
  private shields: Record<string, number> = {};
  /** thẻ Thu tiền gấp đôi: lần tới có người vào đất thì họ trả x2 */
  private boosts: Record<string, number> = {};
  /** thẻ Xui tận mạng: lần tới vào đất người khác thì trả x2 */
  private curses: Record<string, number> = {};
  /** thẻ Kẹt xe: số lượt bị bỏ qua */
  private skips: Record<string, number> = {};
  /** thẻ còn nằm trên màn hình tới lúc này (đủ thời gian đọc) thì mới sang lượt người khác */
  private cardHoldUntil = 0;
  private readonly flightRng: () => number = Math.random;
  /** thẻ Thần tài / Xe ủi đang chờ chọn ô */
  private pick: { mode: 'hotel' | 'demolish' | 'grab'; cells: number[]; card: Card } | null = null;
  private over = false;
  /** vòng đang chơi, từ 1 */
  private round = 1;
  /** số lần bão giá đã xảy ra */
  private inflation = 0;
  /** vòng gần nhất mỗi hồn ma đã ám (hoặc vòng vừa phá sản: vòng sau mới được ám) */
  private hauntedAt: Record<string, number> = {};
  /** vòng gần nhất mỗi người bị ám */
  private hauntedIn: Record<string, number> = {};
  /** ô bị cúp điện -> vòng cuối cùng còn bị */
  private blackouts: Record<number, number> = {};
  private lastHaunt: NonNullable<TyPhuView['haunt']> | null = null;
  /** cách xếp đất của ván này (vị trí -> chỉ số ô bàn mẫu); null = bàn mẫu cố định */
  private layout: number[] | null = null;
  /** bàn của ván này: mọi luật đọc TYPHU_BOARD đều chạy trên bàn này (xem withTyPhuBoard) */
  private board: readonly TyPhuCell[] = TYPHU_TEMPLATE;
  private readonly timer = new BoardTimer(() => this.board);
  private readonly turnMs: number;

  /** `shuffleBoard`: mỗi ván xáo chỗ các ô đất (phòng chơi thật bật; test để bàn cố định cho dễ đối chiếu) */
  constructor(private readonly ctx: EngineContext, private readonly opts: { shuffleBoard?: boolean } = {}) {
    this.turnMs = ctx.turnMs ?? TYPHU_TURN_SECONDS * 1000;
    this.mode = ctx.settings.typhuMode ?? 'classic';
    // mọi lối vào từ phòng chơi đều chạy trên bàn của ván này (nhiều phòng chạy cùng lúc, mỗi phòng một cách xếp)
    for (const k of ['start', 'action', 'botAction', 'removePlayer', 'onPlayerConnection', 'view', 'ownsGroup'] as const) {
      const fn = (this[k] as (...a: unknown[]) => unknown).bind(this);
      (this as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => withTyPhuBoard(this.board, () => fn(...a));
    }
  }

  start(players: EnginePlayer[]): void {
    if (this.opts.shuffleBoard) {
      this.layout = typhuLayout(this.ctx.rng);
      this.board = typhuBoardOf(this.layout);
    }
    withTyPhuBoard(this.board, () => this.begin(players));
  }

  private begin(players: EnginePlayer[]): void {
    this.players = players.map((p) => ({ ...p, cash: TYPHU_START_CASH, pos: 0, jail: null, bankrupt: false, doubles: 0 }));
    this.names = Object.fromEntries(players.map((p) => [p.id, p.name]));
    this.current = 0;
    this.airportDest = this.pickFlight();
    if (this.mode === 'chaos_festival') {
      this.jackpotPool = 200;
      this.rotateFestival();
    }
    this.beginRoll();
  }

  private rotateFestival(): void {
    if (this.mode !== 'chaos_festival') return;
    const lands = TYPHU_BOARD.flatMap((c, i) => (c.kind === 'land' ? [i] : []));
    if (lands.length === 0) return;
    const pool = lands.filter((i) => i !== this.festivalCell);
    const pickFrom = pool.length > 0 ? pool : lands;
    this.festivalCell = pickFrom[Math.floor(this.ctx.rng() * pickFrom.length) % pickFrom.length];
    this.addLog('info', `🎉 Lễ Hội Du Lịch bùng nổ tại ${TYPHU_BOARD[this.festivalCell].name} (tiền thuê x2)!`);
  }

  action(playerId: string, a: GameAction): ActionResult {
    if (this.over) return { ok: false, reason: 'not_playing' };
    if (a.type === 'speed') {
      // ai trong bàn cũng chỉnh được tốc độ, kể cả lúc quân đang đi (áp dụng từ bước sau)
      if (!this.players.some((p) => p.id === playerId && !p.bankrupt)) return { ok: false, reason: 'bad_action' };
      const v = Number(a.value);
      if (!(v === 1 || v === 2 || v === 3)) return { ok: false, reason: 'bad_action' };
      this.speed = v;
      this.ctx.changed();
      return { ok: true };
    }
    if (this.movement) return { ok: false, reason: 'bad_action' };
    if (a.type === 'end') {
      if (playerId !== this.ctx.hostId()) return { ok: false, reason: 'not_host' };
      this.end(null);
      return { ok: true };
    }
    if (a.type === 'tp_haunt') return this.haunt(playerId, a.target, a.kind, a.cell);
    const me = this.players[this.current];
    if (!me || me.id !== playerId) return { ok: false, reason: 'not_your_turn' };
    switch (a.type) {
      case 'roll':
        // đang ở tù: phải trả tiền / dùng vé ra tù trước mới được đổ
        if (this.step !== 'roll' || me.jail !== null) return { ok: false, reason: 'bad_action' };
        this.roll(sanitizeImpulse(a.impulse));
        return { ok: true };
      case 'payJail':
        if (this.step !== 'roll' || me.jail === null) return { ok: false, reason: 'bad_action' };
        // 20% tiền mặt đang có (không có mức sàn) nên lúc nào cũng trả được
        const fine = jailFine(me.cash);
        if (me.cash < fine) return { ok: false, reason: 'no_money' };
        me.cash -= fine;
        if (this.mode === 'chaos_festival') this.jackpotPool += fine;
        me.jail = null;
        this.addLog('jail', `${me.name} trả ${fmt(fine)}$ để ra tù`);
        this.rollStep();
        return { ok: true };
      case 'useTicket':
        if (this.step !== 'roll' || me.jail === null || !((this.tickets[me.id] ?? 0) > 0)) return { ok: false, reason: 'bad_action' };
        this.useTicket(me);
        this.rollStep();
        return { ok: true };
      case 'stayJail':
        if (this.step !== 'roll' || me.jail === null || me.jail >= TYPHU_JAIL_MAX) return { ok: false, reason: 'bad_action' };
        this.stayJail(me);
        return { ok: true };
      case 'buy': {
        if (this.step !== 'buy' || this.pendingBuy === null) return { ok: false, reason: 'bad_action' };
        const c = TYPHU_BOARD[this.pendingBuy];
        if (!isTyPhuProperty(c) || me.cash < c.price) return { ok: false, reason: 'no_money' };
        me.cash -= c.price;
        this.owners[this.pendingBuy] = me.id;
        this.addLog('buy', `${me.name} mua ${c.name} giá ${fmt(c.price)}$`);
        this.pendingBuy = null;
        this.afterLanding();
        return { ok: true };
      }
      case 'buyout': {
        if (this.step !== 'buyout' || !this.buyoutOffer) return { ok: false, reason: 'bad_action' };
        const { cell, ownerId, price } = this.buyoutOffer;
        if (me.cash < price) return { ok: false, reason: 'no_money' };
        const prevOwner = this.players.find((p) => p.id === ownerId);
        me.cash -= price;
        if (prevOwner && !prevOwner.bankrupt) prevOwner.cash += price;
        this.owners[cell] = me.id;
        this.addLog('buy', `🔥 THÂU TÓM! ${me.name} chi ${fmt(price)}$ mua đứt ${TYPHU_BOARD[cell].name} từ tay ${prevOwner?.name ?? 'đối thủ'}!`);
        this.buyoutOffer = null;
        this.pendingBuy = null;
        this.afterLanding();
        return { ok: true };
      }
      case 'tp_taixiu':
        return this.taiXiu(me, a.side, a.amount);
      case 'tp_festival':
        return this.hostFestival(me, a.cell);
      case 'tp_pick':
        return this.choosePick(me, a.cell);
      case 'tp_sue':
        return this.sue(me, a.target);
      case 'tp_portal':
        return this.teleport(me, a.cell);
      case 'skip':
        if (this.step === 'court') {
          this.skipCourt();
          return { ok: true };
        }
        if (this.step === 'portal') {
          this.skipPortal();
          return { ok: true };
        }
        if (this.step === 'pick') {
          this.addLog('info', `${me.name} không dùng thẻ`);
          this.pick = null;
          this.afterLanding();
          return { ok: true };
        }
        if (this.step === 'casino') {
          this.addLog('info', `${me.name} không ghé sòng bạc`);
          this.afterLanding();
          return { ok: true };
        }
        if (this.step === 'festival') {
          this.addLog('info', `${me.name} không mở lễ hội`);
          this.afterLanding();
          return { ok: true };
        }
        if (this.step === 'upgrade') {
          this.skipUpgrade();
          return { ok: true };
        }
        if (this.step === 'buyout') {
          this.skipBuyout();
          return { ok: true };
        }
        if (this.step !== 'buy') return { ok: false, reason: 'bad_action' };
        this.skipBuy();
        return { ok: true };
      case 'build':
        return this.build(me, a.cell, a.levels);
      case 'sell':
        return this.sell(me, a.cell, a.levels, a.land);
      case 'endTurn':
        if (this.step !== 'manage') return { ok: false, reason: 'bad_action' };
        this.nextPlayer();
        return { ok: true };
      default:
        return { ok: false, reason: 'bad_action' };
    }
  }

  /**
   * Máy chơi Cờ tỷ phú (mức mạnh nhất, theo luật kinh nghiệm):
   * - luôn giữ một khoản dự phòng để không phá sản vì tiền thuê; mua đất khi còn dư dự phòng,
   *   đất giúp gom đủ bộ màu / ga thì mua kể cả khi dự phòng mỏng;
   * - nâng nhà ở đất của mình khi còn dư dự phòng; ở tù: dùng vé, đủ giàu thì trả tiền ra ngay, không thì ngồi chờ đổ đôi;
   * - nợ: bán nhà trước (ô rẻ trước), hết nhà mới bán đất.
   */
  botAction(playerId: string): GameAction | null {
    if (this.over || this.movement) return null;
    // thẻ còn trên màn hình: chờ mọi người đọc xong
    if (Date.now() < this.cardHoldUntil) return null;
    if (this.canHaunt(playerId)) return this.bestHaunt(playerId);
    const me = this.players[this.current];
    if (!me || me.id !== playerId || me.bankrupt) return null;
    const reserve = 150 + 40 * this.players.filter((p) => !p.bankrupt && p.id !== me.id).length;
    switch (this.step) {
      case 'roll':
        if (me.jail === null) return { type: 'roll' };
        if ((this.tickets[me.id] ?? 0) > 0) return { type: 'useTicket' };
        // ra tù còn đủ vốn thì trả để đi tiếp, không thì ngồi lại cho đỡ dính tiền thuê
        return me.cash - jailFine(me.cash) >= reserve * 2 || me.jail >= TYPHU_JAIL_MAX ? { type: 'payJail' } : { type: 'stayJail' };
      case 'buy': {
        const cell = this.pendingBuy;
        const c = cell === null ? undefined : TYPHU_BOARD[cell];
        if (!c || !isTyPhuProperty(c) || me.cash < c.price) return { type: 'skip' };
        const mates = c.kind === 'land' ? groupCells(c.group) : TYPHU_BOARD.flatMap((x, i) => (x.kind === c.kind ? [i] : []));
        const owned = mates.filter((i) => i !== cell && this.owners[i] === me.id).length;
        const othersOwn = mates.some((i) => i !== cell && this.owners[i] && this.owners[i] !== me.id);
        const completes = c.kind === 'land' && !othersOwn && owned === mates.length - 1;
        const left = me.cash - c.price;
        return left >= reserve || ((completes || owned > 0) && left >= reserve / 3) ? { type: 'buy' } : { type: 'skip' };
      }
      case 'upgrade': {
        const cell = this.pendingBuy;
        if (cell === null) return { type: 'skip' };
        return me.cash - upgradeCostOf(cell) >= reserve ? { type: 'build', cell } : { type: 'skip' };
      }
      case 'buyout': {
        if (!this.buyoutOffer) return { type: 'skip' };
        const { cell, price } = this.buyoutOffer;
        const c = TYPHU_BOARD[cell];
        const completes = c.kind === 'land' && groupCells(c.group).filter((i) => i !== cell).every((i) => this.owners[i] === me.id);
        return (me.cash - price >= reserve * 1.5 || (completes && me.cash - price >= reserve * 0.5))
          ? { type: 'buyout' }
          : { type: 'skip' };
      }
      case 'casino': {
        // máy chỉ đánh bạc khi dư dả: cửa đổi theo lượt đổ cho khỏi cố định
        const side = this.rollId % 2 === 0 ? 'tai' : 'xiu';
        const bets = casinoBets(me.cash);
        const amount = me.cash >= 3000 + reserve ? bets[1] : me.cash >= 1200 + reserve ? bets[0] : 0;
        return amount ? { type: 'tp_taixiu', side, amount } : { type: 'skip' };
      }
      case 'pick': {
        const cell = this.bestPick(me);
        return cell === null ? { type: 'skip' } : { type: 'tp_pick', cell };
      }
      case 'festival': {
        const cell = this.bestFestivalCell(me);
        return cell === null ? { type: 'skip' } : { type: 'tp_festival', cell };
      }
      case 'court': {
        const target = this.bestSueTarget(me);
        return target === null ? { type: 'skip' } : { type: 'tp_sue', target };
      }
      case 'portal': {
        const cell = this.bestPortalCell(me, reserve);
        return cell === null ? { type: 'skip' } : { type: 'tp_portal', cell };
      }
      case 'manage':
        return { type: 'endTurn' };
      case 'debt': {
        const mine = Object.keys(this.owners).map(Number).filter((i) => this.owners[i] === me.id);
        if (mine.length === 0) return null;
        const price = (i: number) => { const c = TYPHU_BOARD[i]; return isTyPhuProperty(c) ? c.price : 0; };
        const withHouses = mine.filter((i) => (this.houses[i] ?? 0) > 0).sort((a, b) => price(a) - price(b));
        const cell = withHouses[0] ?? [...mine].sort((a, b) => price(a) - price(b))[0];
        return { type: 'sell', cell };
      }
      default:
        return null;
    }
  }

  removePlayer(playerId: string): void {
    const idx = this.players.findIndex((p) => p.id === playerId);
    const p = this.players[idx];
    if (!p || p.bankrupt || this.over) return;
    // chủ nợ bỏ đi: khoản nợ đang chờ thì trả cho ngân hàng
    if (this.debt?.to === p) this.debt.to = null;
    this.bankrupt(p, null, 'đã rời bàn');
    if (this.checkEnd()) return;
    if (idx === this.current) this.nextPlayer();
    else if (this.step === 'buyout' && this.buyoutOffer?.ownerId === playerId) this.skipBuyout();
    else this.ctx.changed();
  }

  onPlayerConnection(playerId: string, _connected: boolean): void {
    if (this.over || this.movement) return;
    const me = this.players[this.current];
    if (!me || me.id !== playerId) return;
    this.armIdle();
  }

  view(): TyPhuView & { movement: TyPhuMovement | null } {
    const by = <T,>(f: (p: TPlayer) => T) => Object.fromEntries(this.players.map((p) => [p.id, f(p)]));
    const cur = this.players[this.current];
    return {
      type: 'typhu',
      movement: this.movement ? { ...this.movement, path: [...this.movement.path] } : null,
      order: this.players.map((p) => p.id),
      names: this.names,
      cash: by((p) => p.cash),
      pos: by((p) => p.pos),
      jail: Object.fromEntries(this.players.filter((p) => p.jail !== null).map((p) => [p.id, p.jail!])),
      bankrupt: this.players.filter((p) => p.bankrupt).map((p) => p.id),
      owners: { ...this.owners },
      houses: { ...this.houses },
      currentPlayerId: this.over ? null : this.players[this.current]?.id ?? null,
      step: this.step,
      dice: this.dice ? [...this.dice] : null,
      rollId: this.rollId,
      pendingBuy: this.step === 'buy' || this.step === 'upgrade' || this.step === 'buyout' ? this.pendingBuy : null,
      tickets: Object.fromEntries(this.players.map((p) => [p.id, this.tickets[p.id] ?? 0])),
      debt: this.step === 'debt' && this.debt ? { amount: this.debt.amount, to: this.debt.to?.id ?? null, why: this.debt.why } : null,
      turnEndsAt: this.over ? null : this.turnEndsAt,
      turnSeconds: this.turnMs / 1000,
      log: this.log.map((entry) => ({ ...entry })),
      card: this.card ? { ...this.card } : null,
      roll: this.throwView,
      speed: this.speed,
      extraRoll: this.step === 'roll' && this.rolledDouble,
      mode: this.mode,
      festivalCell: this.festivalCell,
      jackpotPool: this.jackpotPool,
      buyoutOffer: this.step === 'buyout' ? this.buyoutOffer : null,
      airportDest: this.airportDest,
      hostCell: this.hostCell,
      layout: this.layout,
      shields: Object.fromEntries(this.players.map((p) => [p.id, this.shields[p.id] ?? 0])),
      boosts: Object.fromEntries(this.players.map((p) => [p.id, this.boosts[p.id] ?? 0])),
      curses: Object.fromEntries(this.players.map((p) => [p.id, this.curses[p.id] ?? 0])),
      skips: Object.fromEntries(this.players.map((p) => [p.id, this.skips[p.id] ?? 0])),
      pick: this.step === 'pick' && this.pick ? { mode: this.pick.mode, cells: [...this.pick.cells] } : null,
      court: this.step === 'court' && cur ? { targets: this.courtTargets(cur).map((p) => p.id) } : null,
      portal: this.step === 'portal' ? { cells: portalCells() } : null,
      round: this.round,
      inflation: this.inflation,
      ghosts: this.players.filter((p) => this.canHaunt(p.id)).map((p) => p.id),
      hauntable: this.hauntTargets().map((p) => p.id),
      blackouts: Object.keys(this.blackouts).map(Number),
      haunt: this.lastHaunt ? { ...this.lastHaunt } : null,
    };
  }

  dispose(): void {
    this.timer.clear();
    this.holdTimer.clear();
  }

  // ---------- luật ----------

  /** Người chơi có đủ bộ màu của ô `cell` không */
  ownsGroup(playerId: string, cell: number): boolean {
    const c = TYPHU_BOARD[cell];
    return c.kind === 'land' && groupCells(c.group).every((i) => this.owners[i] === playerId);
  }

  /**
   * Nâng cấp kiểu Cờ tỷ phú Việt: dừng ở đất/ga của mình thì được nâng thêm đúng 1 cấp ngay tại ô đó,
   * không cần đủ bộ màu. Đất: nhà cấp 1 → 2 → 3 → khách sạn. Ga: 1 → 2 → 3 sao (ga không xây nhà).
   */
  private build(me: TPlayer, cell: unknown, levels?: unknown): ActionResult {
    if (this.step !== 'upgrade' || this.pendingBuy === null || cell !== this.pendingBuy) return { ok: false, reason: 'cannot_build' };
    const c = TYPHU_BOARD[cell];
    if ((c.kind !== 'land' && c.kind !== 'station') || this.owners[cell] !== me.id) return { ok: false, reason: 'cannot_build' };
    const cur = this.houses[cell] ?? 0;
    const n = levels === undefined ? 1 : levels;
    if (n !== 1 || cur + 1 > maxLevelOf(cell)) return { ok: false, reason: 'cannot_build' };
    const cost = upgradeCostOf(cell);
    // không tự bán nhà đất: thiếu tiền mặt thì người chơi tự chọn bán trước
    if (me.cash < cost) return { ok: false, reason: 'no_money' };
    me.cash -= cost;
    const h = cur + 1;
    this.houses[cell] = h;
    this.addLog('build', c.kind === 'station' ? `${me.name} nâng ${c.name} lên ${h} sao ⭐`
      : h === TYPHU_MAX_HOUSES ? `${me.name} xây khách sạn ở ${c.name} 🏨` : `${me.name} nâng ${c.name} lên nhà cấp ${h}`);
    this.pendingBuy = null;
    this.afterLanding();
    return { ok: true };
  }

  /**
   * Người chơi tự bán (mọi thứ được 80% giá mua, đất và nhà tính riêng):
   * `levels` = bán bớt chừng này cấp nhà / sao ga (giữ đất); `land` = bán cả lô (đất + mọi nhà/sao trên đó);
   * không truyền gì = bán 1 lần (1 cấp nếu có, hết nhà thì bán đất).
   */
  private sell(me: TPlayer, cell: unknown, levels?: unknown, land?: unknown): ActionResult {
    if (
      this.step !== 'roll' && this.step !== 'buy' && this.step !== 'upgrade'
      && this.step !== 'buyout' && this.step !== 'manage' && this.step !== 'debt'
    ) {
      return { ok: false, reason: 'bad_action' };
    }
    if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell >= TYPHU_BOARD.length) {
      return { ok: false, reason: 'bad_action' };
    }
    const c = TYPHU_BOARD[cell];
    if (!isTyPhuProperty(c) || this.owners[cell] !== me.id) {
      return { ok: false, reason: 'bad_action' };
    }
    if (this.step === 'upgrade' && this.pendingBuy === cell) {
      return { ok: false, reason: 'bad_action' };
    }
    const lv = this.houses[cell] ?? 0;
    if (land === true) this.sellLot(me, cell);
    else if (levels !== undefined && levels !== null) {
      if (typeof levels !== 'number' || !Number.isInteger(levels) || levels < 1 || levels > lv) return { ok: false, reason: 'bad_action' };
      this.sellLevels(me, cell, levels);
    } else this.sellOne(me, cell);
    // đang nợ: đủ tiền thì trả luôn rồi chơi tiếp, bán hết vẫn thiếu thì phá sản; còn thiếu thì chờ bán tiếp
    if (this.step === 'debt' && this.settleDebt()) return { ok: true };
    this.armIdle();
    this.ctx.changed();
    return { ok: true };
  }

  /** Bán bớt `n` cấp nhà / sao ở ô `cell` (giữ đất), mỗi cấp được 80% giá xây. */
  private sellLevels(p: TPlayer, cell: number, n: number): void {
    const c = TYPHU_BOARD[cell];
    const lv = this.houses[cell] ?? 0;
    const k = Math.min(lv, n);
    if (k <= 0) return;
    p.cash += sellValueOf(cell, lv, { levels: k });
    if (lv - k > 0) this.houses[cell] = lv - k;
    else delete this.houses[cell];
    this.addLog('info', c.kind === 'station' ? `${p.name} bán ${k} sao ở ${c.name}` : `${p.name} bán ${k === lv ? 'hết' : k} nhà ở ${c.name}`);
  }

  /** Bán cả lô: đất + mọi nhà/sao trên đó (từng thứ 80% giá mua). */
  private sellLot(p: TPlayer, cell: number): void {
    const c = TYPHU_BOARD[cell];
    if (!isTyPhuProperty(c)) return;
    const lv = this.houses[cell] ?? 0;
    p.cash += sellValueOf(cell, lv, { land: true });
    delete this.owners[cell];
    delete this.houses[cell];
    this.releaseFestival(cell);
    this.addLog('info', `${p.name} bán cả lô ${c.name} cho ngân hàng`);
  }

  /** Bán 1 lần ở ô `cell`: còn cấp nhà/sao thì bán bớt 1 cấp, hết thì bán đất. */
  private sellOne(p: TPlayer, cell: number): void {
    const c = TYPHU_BOARD[cell];
    if (!isTyPhuProperty(c)) return;
    const lv = this.houses[cell] ?? 0;
    if (lv > 0) {
      if (lv > 1) this.houses[cell] = lv - 1;
      else delete this.houses[cell];
      p.cash += resaleOf(upgradeCostOf(cell));
      this.addLog('info', c.kind === 'station' ? `${p.name} bán bớt 1 sao ở ${c.name}` : `${p.name} bán bớt nhà ở ${c.name}`);
    } else {
      delete this.owners[cell];
      delete this.houses[cell];
      this.releaseFestival(cell);
      p.cash += resaleOf(c.price);
      this.addLog('info', `${p.name} bán ${c.name} cho ngân hàng`);
    }
  }

  /** Tung xúc xắc: server mô phỏng vật lý rồi đọc mặt ngửa; client chỉ phát lại các khung hình. */
  private roll(impulse: ThrowImpulse = DICE_DEFAULT_IMPULSE): void {
    const me = this.players[this.current];
    let res: ReturnType<typeof simulateThrow>;
    try {
      res = (this.ctx.rollDice ?? simulateThrow)(impulse, this.ctx.rng);
    } catch (err) {
      // phòng hờ: mô phỏng lỗi thì không để sập server, rơi về đổ ngẫu nhiên (client tự hiện hoạt hình)
      console.error('[typhu] mô phỏng xúc xắc lỗi, dùng kết quả ngẫu nhiên', err);
      res = { dice: [1 + Math.floor(this.ctx.rng() * 6), 1 + Math.floor(this.ctx.rng() * 6)], frames: [], ms: TYPHU_ROLL_MIN_MS, fps: 30 };
    }
    const [d1, d2] = res.dice;
    this.dice = [d1, d2];
    this.rollId++;
    this.rollMs = Math.round(res.ms / this.speed);
    this.throwView = { id: this.rollId, startedAt: Date.now(), ms: this.rollMs, fps: res.fps * this.speed, frames: res.frames };
    this.card = null;
    const isDouble = d1 === d2;
    this.rolledDouble = false;

    // "đổ đôi 3 lần liên tiếp": lần đổ không đôi (vd được tung tiếp nhờ thẻ Thêm lượt) thì đếm lại
    if (!isDouble) me.doubles = 0;
    if (isDouble) {
      me.doubles++;
      if (me.doubles >= 3) {
        this.sendToJail(me, 'đổ đôi 3 lần liên tiếp, bị nghi gian lận');
        return this.wait(() => this.nextPlayer(), this.rollMs);
      }
      this.rolledDouble = true;
    }
    this.moveBy(d1 + d2);
  }

  private moveBy(steps: number, allowCard = true, kind: TyPhuMovement['kind'] = 'roll'): void {
    const me = this.players[this.current], from = me.pos;
    const path = Array.from({ length: Math.abs(steps) }, (_, i) => ((from + Math.sign(steps) * (i + 1)) % TYPHU_SIZE + TYPHU_SIZE) % TYPHU_SIZE);
    const startedAt = Date.now();
    const delay = kind === 'roll' ? this.rollMs : kind === 'card' ? Math.round(650 / this.speed) : 0;
    const duration = delay + Math.max(1, path.length) * Math.round(TYPHU_MOVE_STEP_MS / this.speed);
    this.movement = { id: ++this.movementSeq, playerId: me.id, from, to: path.at(-1) ?? from, path, startedAt, endsAt: startedAt + duration, delay, kind };
    me.pos = this.movement.to;
    this.step = 'wait'; this.pendingBuy = null; this.turnEndsAt = this.movement.endsAt;
    this.timer.set(duration, () => {
      this.movement = null;
      this.throwView = null;
      // chỉ thưởng khi đi VƯỢT QUA Xuất phát; dừng đúng ô Xuất phát thì không được thưởng (mà được ăn hũ)
      // đi tiến ngang qua Trạm BOT (không dừng ở đó): mất phí qua trạm (trạm nằm trước Xuất phát nên tính trước)
      if (steps > 0) for (const i of path.slice(0, -1)) this.passToll(me, i);
      if (steps > 0 && from + steps > TYPHU_SIZE) this.passStart(me);
      this.land(allowCard);
    });
    this.ctx.changed();
  }

  /** Bay thẳng tới ô `cell` (sân bay, thẻ bay): không đi qua từng ô nên không nhận thưởng qua Xuất phát. */
  private flyTo(cell: number, allowCard: boolean): void {
    const me = this.players[this.current], from = me.pos;
    const startedAt = Date.now();
    const delay = Math.round(FLY_DELAY_MS / this.speed);
    const duration = delay + Math.round(FLY_MS / this.speed);
    this.movement = { id: ++this.movementSeq, playerId: me.id, from, to: cell, path: [cell], startedAt, endsAt: startedAt + duration, delay, kind: 'fly' };
    me.pos = cell;
    this.step = 'wait'; this.pendingBuy = null; this.turnEndsAt = this.movement.endsAt;
    this.timer.set(duration, () => {
      this.movement = null;
      this.throwView = null;
      this.land(allowCard);
    });
    this.ctx.changed();
  }

  private passStart(me: TPlayer): void {
    const gain = this.startBonusOf(me);
    me.cash += gain;
    this.addLog('start', `${me.name} qua Xuất phát, nhận ${fmt(gain)}$`);
  }

  /** tiền Xuất phát của `p` lúc này: càng nghèo so với cả bàn càng nhiều */
  private startBonusOf(p: TPlayer): number {
    return startBonus(this.worth(p), this.players.filter((x) => !x.bankrupt).map((x) => this.worth(x)));
  }

  /** Đi ngang qua Trạm BOT: trừ phí bằng tiền mặt đang có (không đủ thì trừ hết chừng đó, không bắt bán nhà) */
  private passToll(me: TPlayer, cell: number): void {
    const c = TYPHU_BOARD[cell];
    if (c?.kind !== 'toll') return;
    const fee = Math.min(Math.max(0, me.cash), tollDue(cell, this.worth(me), false));
    if (fee <= 0) return;
    this.transfer(me, fee, null);
    this.addLog('tax', `${me.name} qua ${c.name}, mất phí ${fmt(fee)}$`);
  }

  /** Ở tù: chọn ngồi thêm lượt này (tối đa TYPHU_JAIL_MAX lượt) */
  private stayJail(me: TPlayer): void {
    if (me.jail === null) return;
    me.jail++;
    this.addLog('jail', `${me.name} ở lại tù (${me.jail}/${TYPHU_JAIL_MAX} lượt)`);
    this.wait(() => this.nextPlayer());
  }

  private useTicket(me: TPlayer): void {
    this.tickets[me.id] = Math.max(0, (this.tickets[me.id] ?? 0) - 1);
    me.jail = null;
    this.addLog('jail', `${me.name} dùng vé ra tù 🎫`);
  }

  /** Tiền thuê khi dừng ở ô `cell` (chủ hiện tại), đã nhân lễ hội */
  private rentAt(cell: number): number {
    const base = baseRentAt(cell, this.owners, this.houses);
    return base * rentMultOf(cell, { hostCell: this.hostCell, festivalCell: this.mode === 'chaos_festival' ? this.festivalCell : null });
  }

  /** Xử lý ô vừa dừng. `allowCard`: có được rút thẻ không (tránh rút liên tiếp) */
  private land(allowCard: boolean): void {
    const me = this.players[this.current];
    const pos = me.pos;
    const c = TYPHU_BOARD[pos];
    switch (c.kind) {
      case 'land':
      case 'station': {
        const owner = this.owners[pos];
        if (!owner) {
          // đủ tiền nếu tự bán bớt nhà đất thì vẫn hỏi mua (người chơi tự chọn bán)
          if (me.cash + this.liquidValue(me) >= c.price) {
            this.pendingBuy = pos;
            this.step = 'buy';
            // không đếm ngược khi chọn mua: chỉ tự bỏ qua nếu treo máy quá lâu
            this.armIdle();
            this.ctx.changed();
            return;
          }
          this.addLog('info', `${me.name} không đủ tiền mua ${c.name}`);
        } else if (owner === me.id) {
          const lv = this.houses[pos] ?? 0;
          if (lv < maxLevelOf(pos) && me.cash + this.liquidValue(me, pos) >= upgradeCostOf(pos)) {
            this.pendingBuy = pos;
            this.step = 'upgrade';
            this.armIdle();
            this.ctx.changed();
            return;
          }
        } else {
          const o = this.players.find((p) => p.id === owner)!;
          // chủ đang ngồi tù thì không thu được tiền thuê
          if (o.jail !== null) {
            this.addLog('info', `${o.name} đang ngồi tù, ${me.name} vào ${c.name} không mất tiền thuê`);
            break;
          }
          if (pos in this.blackouts) {
            this.addLog('info', `${c.name} đang bị ma cúp điện 👻, ${me.name} vào không mất tiền thuê`);
            break;
          }
          // Bùa hộ mệnh: tự dùng, miễn tiền thuê lần này
          if ((this.shields[me.id] ?? 0) > 0) {
            this.shields[me.id]--;
            this.addLog('info', `${me.name} dùng Bùa hộ mệnh 🛡️, vào ${c.name} của ${o.name} không mất tiền thuê`);
            break;
          }
          let rent = this.rentAt(pos);
          let cardTag = '';
          if ((this.boosts[o.id] ?? 0) > 0) {
            this.boosts[o.id]--;
            rent *= 2;
            cardTag += ' (Thu gấp đôi 💰)';
          }
          if ((this.curses[me.id] ?? 0) > 0) {
            this.curses[me.id]--;
            rent *= 2;
            cardTag += ' (Xui x2 😵)';
          }
          return this.pay(me, rent, o, `trả tiền thuê ${c.name}`, () => {
            const festTag = (this.hostCell === pos ? ' (Lễ hội x2!)' : '')
              + (this.mode === 'chaos_festival' && this.festivalCell === pos ? ' (Lễ Hội x2!)' : '') + cardTag;
            this.addLog('rent', `${me.name} trả ${fmt(rent)}$ tiền thuê ${c.name} cho ${o.name}${festTag}`);
            if (this.mode === 'chaos_festival' && !me.bankrupt && this.owners[pos] === o.id) {
              const lv = this.houses[pos] ?? 0;
              const isMaxHotel = c.kind === 'land' && lv >= TYPHU_MAX_HOUSES;
              const buyoutPrice = Math.round((c.price + lv * upgradeCostOf(pos)) * 1.6);
              if (!isMaxHotel && me.cash + this.liquidValue(me) >= buyoutPrice) {
                this.buyoutOffer = { cell: pos, ownerId: o.id, price: buyoutPrice };
                this.pendingBuy = pos;
                this.step = 'buyout';
                this.armIdle();
                this.ctx.changed();
                return;
              }
            }
            this.afterLanding();
          });
        }
        break;
      }
      case 'tax': {
        const due = taxDue(pos, this.worth(me));
        return this.pay(me, due, null, `nộp ${c.name}`, () => {
          this.addLog('tax', c.rate
            ? `${me.name} nộp ${c.name} theo tài sản: ${fmt(due)}$`
            : `${me.name} nộp ${c.name} ${fmt(due)}$`);
          this.afterLanding();
        });
      }
      case 'toll': {
        const fee = tollDue(pos, this.worth(me), true);
        return this.pay(me, fee, null, `nộp phí ${c.name}`, () => {
          this.addLog('tax', `${me.name} đứng chắn ${c.name}, bị thu phí phạt ${fmt(fee)}$`);
          this.afterLanding();
        });
      }
      case 'bank': {
        const [lo, hi] = TYPHU_BANK_PCT;
        const pct = lo + Math.min(hi - lo, Math.floor(this.ctx.rng() * (hi - lo + 1)));
        const gain = bankInterest(this.worth(me), pct);
        me.cash += gain;
        this.card = { id: ++this.logSeq, title: 'Ngân hàng', text: `Trúng lãi ${pct}% tổng tài sản: +${fmt(gain)}$`, good: true };
        this.addLog('card', `${me.name} nhận lãi ngân hàng ${fmt(gain)}$ (${pct}%) 🏦`);
        break;
      }
      case 'casino':
        if (me.cash >= TYPHU_CASINO_MIN) {
          this.step = 'casino';
          this.pendingBuy = null;
          this.armIdle();
          this.ctx.changed();
          return;
        }
        this.addLog('info', `${me.name} ghé Sòng bạc nhưng không đủ ${fmt(TYPHU_CASINO_MIN)}$ tiền mặt để cược`);
        break;
      case 'festival':
        if (this.ownedProps(me.id).length > 0) {
          this.step = 'festival';
          this.pendingBuy = null;
          this.armIdle();
          this.ctx.changed();
          return;
        }
        this.addLog('info', `${me.name} tới Lễ hội nhưng chưa có đất nào để tổ chức`);
        break;
      case 'court':
        if (this.courtTargets(me).length > 0) {
          this.step = 'court';
          this.pendingBuy = null;
          this.armIdle();
          this.ctx.changed();
          return;
        }
        break;
      case 'portal':
        this.step = 'portal';
        this.pendingBuy = null;
        this.armIdle();
        this.ctx.changed();
        return;
      case 'start':
        if (this.mode === 'chaos_festival' && this.jackpotPool > 0) {
          const pot = this.jackpotPool;
          me.cash += pot;
          this.jackpotPool = 100;
          this.addLog('start', `🎰 NỔ HŨ ĐỘC ĐẮC! ${me.name} dừng đúng Xuất phát, ẵm trọn ${fmt(pot)}$ quỹ lễ hội!`);
        }
        break;
      case 'jail': {
        if (this.mode === 'chaos_festival' && me.jail === null && this.jackpotPool >= 200) {
          const bonus = Math.floor(this.jackpotPool / 2);
          me.cash += bonus;
          this.jackpotPool -= bonus;
          this.addLog('info', `🎁 ${me.name} ghé Thăm Tù nhặt được nửa Hũ Lộc ${fmt(bonus)}$!`);
        }
        // ghé thăm khi có người đang ngồi tù: gửi tiền thăm nuôi cho từng người
        const inmates = me.jail === null ? this.players.filter((p) => p !== me && !p.bankrupt && p.jail !== null) : [];
        if (inmates.length > 0) return this.payVisits(me, inmates, Math.floor(visitFee(this.worth(me)) / inmates.length));
        break;
      }
      case 'airport': {
        const dest = this.airportDest;
        this.airportDest = this.pickFlight();
        this.addLog('info', `${me.name} lên máy bay ✈️ bay tới ${TYPHU_BOARD[dest].name}`);
        return this.flyTo(dest, true);
      }
      case 'gotojail':
        this.sendToJail(me, 'bị tóm');
        return this.wait(() => this.nextPlayer());
      case 'chance':
      case 'community':
        if (allowCard) return this.drawCard(c.kind === 'chance');
        break;
      default:
        break;
    }
    this.afterLanding();
  }

  /** nhà / đất ngẫu nhiên cho chuyến bay ở Sân bay (hiện sẵn tên trên bàn cờ trước khi bay, đổi điểm mới sau mỗi chuyến) */
  private pickFlight(): number {
    const props = TYPHU_BOARD.flatMap((c, i) => (isTyPhuProperty(c) ? [i] : []));
    const pool = props.filter((i) => i !== this.airportDest);
    const pickFrom = pool.length > 0 ? pool : props;
    return pickFrom[Math.floor(this.flightRng() * pickFrom.length) % pickFrom.length];
  }

  /**
   * Rút thẻ: `good` = ô Cơ hội (thẻ luôn tốt), không thì ô Rủi ro (thẻ luôn xấu).
   * Tiền của thẻ tính theo tổng tài sản lúc rút; số tiền thật được ghi kèm vào thẻ để ai cũng thấy.
   */
  private drawCard(good: boolean): void {
    const me = this.players[this.current];
    const deck = good ? TYPHU_CARDS : TYPHU_COMMUNITY_CARDS;
    const card = deck[Math.min(deck.length - 1, Math.floor(this.ctx.rng() * deck.length))];
    const worth = this.worth(me);
    const others = this.players.filter((o) => o !== me && !o.bankrupt);
    const notes: string[] = [];
    let gain = 0;
    if (card.startBonus) gain += this.startBonusOf(me);
    // ownLand / pick / swap chỉ nhận gainPct khi không làm được việc chính (xử lý ở dưới)
    const fallbackPct = card.ownLand || card.pick || card.swap || card.freeLand || card.boom || card.jailRichest;
    if (card.gainPct && !fallbackPct) gain += pctOf(worth, card.gainPct, card.min);
    const orGain = () => pctOf(worth, card.gainPct ?? 0, card.min);
    const orCost = () => pctOf(worth, card.orPct ?? 0, card.min);
    // đất chưa xây của mình, đắt nhất trước (thẻ Giải tỏa / Thâu tóm)
    const bareLands = () => this.ownedProps(me.id)
      .filter((i) => TYPHU_BOARD[i].kind === 'land' && (this.houses[i] ?? 0) === 0)
      .sort((a, b) => priceAt(b) - priceAt(a));
    if (card.shield) this.shields[me.id] = (this.shields[me.id] ?? 0) + 1;
    if (card.eachPct) {
      // người khác mừng bằng tiền mặt đang có, không bắt bán nhà
      let got = 0;
      for (const o of others) {
        const amt = Math.min(Math.max(0, o.cash), pctOf(this.worth(o), card.eachPct, card.min));
        o.cash -= amt;
        got += amt;
      }
      me.cash += got;
      notes.push(`cả bàn mừng +${fmt(got)}$`);
    }
    if (card.steal) {
      const o = [...others].sort((a, b) => this.worth(b) - this.worth(a))[0];
      const amt = o ? Math.min(Math.max(0, o.cash), pctOf(this.worth(o), card.steal)) : 0;
      if (o && amt > 0) {
        o.cash -= amt;
        me.cash += amt;
        notes.push(`cướp ${fmt(amt)}$ của ${o.name}`);
      } else notes.push('không ai có tiền để cướp');
    }
    if (card.swap) {
      const o = [...others].sort((a, b) => b.cash - a.cash)[0];
      if (o && o.cash > me.cash) {
        notes.push(`đổi ${fmt(me.cash)}$ lấy ${fmt(o.cash)}$ của ${o.name}`);
        [me.cash, o.cash] = [o.cash, me.cash];
      } else gain += pctOf(worth, card.gainPct ?? 0, card.min);
    }
    if (card.gainCashPct) gain += pctOf(me.cash, card.gainCashPct, card.min);
    if (card.freeLand) {
      const free = TYPHU_BOARD.flatMap((c, i) => (c.kind === 'land' && !this.owners[i] ? [i] : [])).sort((a, b) => priceAt(a) - priceAt(b))[0];
      if (free === undefined) gain += orGain();
      else {
        this.owners[free] = me.id;
        notes.push(`được ${TYPHU_BOARD[free].name}`);
        this.addLog('info', `${me.name} được thừa kế ${TYPHU_BOARD[free].name} 📜`);
      }
    }
    if (card.boom) {
      const hits = this.ownedProps(me.id).filter((i) => (this.houses[i] ?? 0) > 0 && (this.houses[i] ?? 0) < maxLevelOf(i));
      if (hits.length === 0) gain += orGain();
      else {
        for (const i of hits) this.houses[i] = (this.houses[i] ?? 0) + 1;
        notes.push(`${hits.length} công trình lên 1 cấp`);
        this.addLog('build', `${me.name} được cấp phép, ${hits.map((i) => TYPHU_BOARD[i].name).join(', ')} lên 1 cấp 🏗️`);
      }
    }
    if (card.jailRichest) {
      const o = others.filter((x) => x.jail === null).sort((a, b) => this.worth(b) - this.worth(a))[0];
      if (!o) gain += orGain();
      else {
        // vào tù là của người bị tố, lượt đổ đôi của mình vẫn giữ
        const keep = this.rolledDouble;
        this.sendToJail(o, `bị ${me.name} tố giác (Lệnh truy nã)`);
        this.rolledDouble = keep;
        notes.push(`${o.name} vào tù`);
      }
    }
    if (card.again) this.rolledDouble = true;
    if (card.boost) this.boosts[me.id] = (this.boosts[me.id] ?? 0) + 1;
    if (card.curse) this.curses[me.id] = (this.curses[me.id] ?? 0) + 1;
    if (card.skip) {
      this.skips[me.id] = (this.skips[me.id] ?? 0) + 1;
      this.rolledDouble = false;
    }
    if (gain > 0) {
      me.cash += gain;
      notes.push(`+${fmt(gain)}$`);
    }
    if (card.treatPct && others.length > 0) {
      // khao bằng tiền mặt đang có, hết tiền thì thôi (không bắt bán nhà)
      const per = Math.floor(pctOf(worth, card.treatPct, card.min) / others.length);
      let paid = 0;
      for (const o of others) {
        const amt = Math.min(Math.max(0, me.cash), per);
        this.transfer(me, amt, o);
        paid += amt;
      }
      notes.push(`-${fmt(paid)}$`);
    }
    if (card.giveHalf) {
      const o = [...others].sort((a, b) => this.worth(a) - this.worth(b))[0];
      const amt = Math.floor(Math.max(0, me.cash) / 2);
      if (o && amt > 0) {
        this.transfer(me, amt, o);
        notes.push(`cho ${o.name} ${fmt(amt)}$`);
      }
    }
    let cost = card.lossPct ? pctOf(worth, card.lossPct, card.min) : 0;
    let payTo: TPlayer | null = null;
    if (card.lossCashPct) {
      cost += pctOf(me.cash, card.lossCashPct);
      if (me.cash <= 0) notes.push('may mà không cầm đồng nào');
    }
    if (card.seize) {
      const i = bareLands()[0];
      if (i === undefined) cost += orCost();
      else {
        const comp = Math.floor(priceAt(i) / 4);
        delete this.owners[i];
        this.releaseFestival(i);
        me.cash += comp;
        notes.push(`mất ${TYPHU_BOARD[i].name}, đền bù ${fmt(comp)}$`);
        this.addLog('info', `${TYPHU_BOARD[i].name} của ${me.name} bị giải tỏa, đền bù ${fmt(comp)}$ 🚧`);
      }
    }
    if (card.robbed) {
      const o = [...others].sort((a, b) => this.worth(a) - this.worth(b))[0];
      const i = bareLands()[0];
      if (o && i !== undefined) {
        this.owners[i] = o.id;
        notes.push(`${o.name} lấy ${TYPHU_BOARD[i].name}`);
        this.addLog('info', `${o.name} thâu tóm ${TYPHU_BOARD[i].name} của ${me.name} 🦈`);
      } else if (o) {
        cost += orCost();
        payTo = o;
      }
    }
    if (card.swapPoor) {
      const o = [...others].sort((a, b) => a.cash - b.cash)[0];
      if (o && o.cash < me.cash) {
        notes.push(`đổi ${fmt(me.cash)}$ lấy ${fmt(o.cash)}$ của ${o.name}`);
        [me.cash, o.cash] = [o.cash, me.cash];
      } else cost += orCost();
    }
    if (card.repair) {
      const levels = this.ownedProps(me.id).reduce((s, i) => s + (this.houses[i] ?? 0), 0);
      if (levels === 0) cost += orCost();
      else {
        cost += pctOf(worth, Math.min(0.5, levels * card.repair), card.min);
        notes.push(`${levels} cấp nhà`);
      }
    }
    if (card.storm) {
      const hit = this.tallestBuilding(me);
      if (hit === null) cost += pctOf(worth, card.orPct ?? 0, card.min);
      else {
        this.dropLevel(hit);
        notes.push(`${TYPHU_BOARD[hit].name} sập 1 cấp`);
        this.addLog('info', `Bão làm sập 1 cấp ${TYPHU_BOARD[hit].kind === 'station' ? 'sao' : 'nhà'} ở ${TYPHU_BOARD[hit].name} của ${me.name} 🌪️`);
      }
    }
    if (card.quake) {
      const hits = this.ownedProps(me.id).filter((i) => (this.houses[i] ?? 0) > 0);
      if (hits.length === 0) cost += pctOf(worth, card.orPct ?? 0, card.min);
      else {
        for (const i of hits) this.dropLevel(i);
        notes.push(`${hits.length} công trình sập 1 cấp`);
        this.addLog('info', `Động đất làm sập 1 cấp ở ${hits.map((i) => TYPHU_BOARD[i].name).join(', ')} của ${me.name} 🏚️`);
      }
    }
    if (cost > 0) notes.push(`-${fmt(cost)}$`);
    const tag = notes.length > 0 ? ` (${notes.join(', ')})` : '';
    this.card = { id: ++this.logSeq, text: card.text + tag, good };
    this.addLog('card', `${me.name} rút thẻ ${good ? 'Cơ hội' : 'Rủi ro'}: ${card.text}${tag}`);
    const next = () => this.cardEffect(card);
    if (cost > 0) return this.pay(me, cost, payTo, payTo ? `đưa ${payTo.name} theo thẻ Rủi ro` : 'trả thẻ Rủi ro', next);
    next();
  }

  /** hạ 1 cấp nhà / sao ở ô `cell` */
  private dropLevel(cell: number): void {
    const lv = (this.houses[cell] ?? 0) - 1;
    if (lv > 0) this.houses[cell] = lv;
    else delete this.houses[cell];
  }

  private cardEffect(card: Card): void {
    const me = this.players[this.current];
    if (card.ticket) {
      // trúng là nhận luôn, không phải mua
      this.tickets[me.id] = (this.tickets[me.id] ?? 0) + 1;
      this.addLog('jail', `${me.name} nhận 1 vé ra tù 🎫`);
      return this.afterLanding();
    }
    if (card.jail) {
      this.sendToJail(me, 'theo thẻ Rủi ro');
      return this.wait(() => this.nextPlayer());
    }
    if (card.sue) {
      const o = this.players.filter((p) => p !== me && !p.bankrupt).sort((a, b) => this.worth(b) - this.worth(a))[0];
      if (o) {
        const amt = pctOf(this.worth(me), card.sue, card.min);
        return this.pay(me, amt, o, `đền xe cho ${o.name}`, () => {
          this.addLog('rent', `${me.name} đền ${fmt(amt)}$ cho ${o.name} 🚗💥`);
          this.afterLanding();
        });
      }
    }
    if (card.pick) return this.startPick(me, card);
    if (card.goto !== undefined) return this.flyTo(card.goto, false);
    if (card.ownLand) {
      for (let k = 1; k < TYPHU_SIZE; k++) {
        const i = (me.pos + k) % TYPHU_SIZE;
        if (this.owners[i] === me.id && maxLevelOf(i) > 0) return this.moveBy(k, false, 'card');
      }
      const gain = pctOf(this.worth(me), card.gainPct ?? 0, card.min);
      if (gain > 0) {
        me.cash += gain;
        this.addLog('info', `${me.name} chưa có đất, nhận ${fmt(gain)}$`);
      }
      return this.afterLanding();
    }
    if (card.move) return this.moveBy(card.move, false, 'card');
    this.afterLanding();
  }

  // ---------- thẻ chọn ô (Thần tài / Xe ủi / Thu mua) ----------

  private pickCells(me: TPlayer, mode: 'hotel' | 'demolish' | 'grab'): number[] {
    if (mode === 'hotel') return this.ownedProps(me.id).filter((i) => TYPHU_BOARD[i].kind === 'land' && (this.houses[i] ?? 0) < TYPHU_MAX_HOUSES);
    if (mode === 'grab') {
      // đất chưa xây của đối thủ mà tiền mặt mình đủ trả đúng giá gốc
      return TYPHU_BOARD.flatMap((c, i) => {
        const o = this.owners[i];
        return c.kind === 'land' && o && o !== me.id && (this.houses[i] ?? 0) === 0 && c.price <= me.cash ? [i] : [];
      });
    }
    return TYPHU_BOARD.flatMap((c, i) => {
      const o = this.owners[i];
      return isTyPhuProperty(c) && o && o !== me.id && (this.houses[i] ?? 0) > 0 ? [i] : [];
    });
  }

  private startPick(me: TPlayer, card: Card): void {
    const mode = card.pick!;
    const cells = this.pickCells(me, mode);
    if (cells.length === 0) {
      const gain = pctOf(this.worth(me), card.gainPct ?? 0, card.min);
      me.cash += gain;
      this.addLog('info', mode === 'hotel'
        ? `${me.name} chưa có đất để xây khách sạn, nhận ${fmt(gain)}$`
        : mode === 'grab' ? `Không có đất nào để thu mua, ${me.name} nhận ${fmt(gain)}$`
        : `Không ai có nhà để ủi, ${me.name} nhận ${fmt(gain)}$`);
      return this.afterLanding();
    }
    this.pick = { mode, cells, card };
    this.step = 'pick';
    this.pendingBuy = null;
    this.armIdle();
    this.ctx.changed();
  }

  private choosePick(me: TPlayer, cell: unknown): ActionResult {
    if (this.step !== 'pick' || !this.pick) return { ok: false, reason: 'bad_action' };
    if (typeof cell !== 'number' || !this.pick.cells.includes(cell)) return { ok: false, reason: 'bad_action' };
    this.applyPick(me, cell);
    return { ok: true };
  }

  private applyPick(me: TPlayer, cell: number): void {
    const mode = this.pick?.mode;
    this.pick = null;
    const name = TYPHU_BOARD[cell].name;
    if (mode === 'hotel') {
      this.houses[cell] = TYPHU_MAX_HOUSES;
      this.card = { id: ++this.logSeq, title: 'Thần tài', text: `🏨 ${me.name} nâng ${name} lên khách sạn!`, good: true };
      this.addLog('build', `${me.name} được Thần tài nâng ${name} lên khách sạn 🏨`);
    } else if (mode === 'grab') {
      const ownerId = this.owners[cell];
      const o = this.players.find((x) => x.id === ownerId) ?? null;
      const price = priceAt(cell);
      this.transfer(me, price, o);
      this.owners[cell] = me.id;
      this.card = { id: ++this.logSeq, title: 'Thu mua', text: `🏠 ${me.name} mua cưỡng chế ${name} của ${o?.name ?? 'đối thủ'} giá ${fmt(price)}$`, good: true };
      this.addLog('info', `${me.name} thu mua cưỡng chế ${name} của ${o?.name ?? 'đối thủ'}, trả ${fmt(price)}$ 🏠`);
    } else {
      const owner = this.names[this.owners[cell]] ?? 'đối thủ';
      const lv = this.houses[cell] ?? 0;
      delete this.houses[cell];
      this.card = { id: ++this.logSeq, title: 'Xe ủi', text: `🚜 ${me.name} ủi sạch ${lv} cấp nhà ở ${name} của ${owner}!`, good: true };
      this.addLog('info', `${me.name} cho xe ủi san phẳng ${name} của ${owner} 🚜 (-${lv} cấp)`);
    }
    this.afterLanding();
  }

  /** ô có lợi nhất cho thẻ chọn ô: Thần tài = tiền thuê tăng nhiều nhất; Xe ủi = công trình đắt nhất của đối thủ */
  private bestPick(me: TPlayer): number | null {
    const p = this.pick;
    if (!p || p.cells.length === 0) return null;
    const score = (i: number) => p.mode === 'hotel'
      ? rentOf(i, TYPHU_MAX_HOUSES, this.ownsGroup(me.id, i)) - rentOf(i, this.houses[i] ?? 0, this.ownsGroup(me.id, i))
      : p.mode === 'grab' ? priceAt(i)
      : (this.houses[i] ?? 0) * upgradeCostOf(i) * 10 + baseRentAt(i, this.owners, this.houses);
    return [...p.cells].sort((a, b) => score(b) - score(a))[0];
  }

  // ---------- thăm tù ----------

  /** gửi tiền thăm nuôi (`fee` mỗi người) lần lượt cho những người đang ngồi tù; thiếu thì phải bán nhà */
  private payVisits(me: TPlayer, inmates: TPlayer[], fee: number): void {
    const [p, ...rest] = inmates;
    if (!p || me.bankrupt) return this.afterLanding();
    this.pay(me, fee, p, `gửi tiền thăm nuôi ${p.name}`, () => {
      this.addLog('rent', `${me.name} gửi ${fmt(fee)}$ tiền thăm nuôi cho ${p.name} 🍱`);
      this.payVisits(me, rest, fee);
    });
  }

  /** ô có công trình cao nhất (nhiều cấp nhất, đắt nhất) của người chơi; chưa xây gì thì null */
  private tallestBuilding(p: TPlayer): number | null {
    let best: number | null = null;
    for (const i of this.ownedProps(p.id)) {
      const lv = this.houses[i] ?? 0;
      if (lv <= 0) continue;
      if (best === null || lv > (this.houses[best] ?? 0) || (lv === (this.houses[best] ?? 0) && upgradeCostOf(i) > upgradeCostOf(best))) best = i;
    }
    return best;
  }

  /** các ô đất / ga của người chơi */
  private ownedProps(playerId: string): number[] {
    return TYPHU_BOARD.flatMap((c, i) => (isTyPhuProperty(c) && this.owners[i] === playerId ? [i] : []));
  }

  /** ô của mình thu được nhiều tiền thuê nhất (để mở lễ hội); chưa có ô nào thì null */
  private bestFestivalCell(p: TPlayer): number | null {
    let best: number | null = null;
    let bestRent = -1;
    for (const i of this.ownedProps(p.id)) {
      const c = TYPHU_BOARD[i];
      const count = this.ownedProps(p.id).filter((k) => TYPHU_BOARD[k].kind === c.kind).length;
      const rent = c.kind === 'station' ? stationRent(count, this.houses[i] ?? 0)
        : rentOf(i, this.houses[i] ?? 0, this.ownsGroup(p.id, i));
      if (rent > bestRent) { best = i; bestRent = rent; }
    }
    return best;
  }

  // ---------- Tòa án ----------

  /** những người `me` kiện được: mọi đối thủ còn chơi (kể cả đang ngồi tù) */
  private courtTargets(me: TPlayer): TPlayer[] {
    return this.players.filter((p) => p !== me && !p.bankrupt);
  }

  private sue(me: TPlayer, target: unknown): ActionResult {
    if (this.step !== 'court') return { ok: false, reason: 'bad_action' };
    const o = this.courtTargets(me).find((p) => p.id === target);
    if (!o) return { ok: false, reason: 'bad_action' };
    this.judge(me, o);
    return { ok: true };
  }

  /**
   * Xử kiện: nguyên đơn `me` và bị đơn `o` mỗi bên tung 2 xúc xắc, tổng lớn hơn thắng.
   * Thua: bồi thường bên thắng 30% tổng tài sản của mình. Bị đơn thiếu tiền mặt thì tòa kê biên nhà đất (rẻ trước);
   * nguyên đơn thiếu thì tự chọn bán như mọi khoản nợ khác. Hòa: tòa hoãn xử, không ai mất gì.
   */
  private judge(me: TPlayer, o: TPlayer): void {
    const die = () => 1 + Math.min(5, Math.floor(this.ctx.rng() * 6));
    const a = [die(), die()];
    const b = [die(), die()];
    const sa = a[0] + a[1];
    const sb = b[0] + b[1];
    const faces = (d: number[]) => d.map((x) => DIE_FACE[x]).join('');
    const head = `${me.name} ${faces(a)} ${sa} – ${sb} ${faces(b)} ${o.name}`;
    if (sa === sb) {
      this.card = { id: ++this.logSeq, title: 'Tòa án', text: `⚖️ ${head}. Hòa! Tòa hoãn xử, không ai mất đồng nào` };
      this.addLog('info', `${me.name} kiện ${o.name} ra tòa ⚖️: ${sa} – ${sb}, hòa, tòa hoãn xử`);
      return this.afterLanding();
    }
    if (sa > sb) {
      const amt = courtStake(this.worth(o));
      const seized = o.cash < amt;
      // tòa kê biên: bán bớt nhà đất của bị đơn cho đủ tiền bồi thường
      if (seized) this.liquidate(o, amt);
      const paid = Math.min(Math.max(0, o.cash), amt);
      this.transfer(o, paid, me);
      this.card = {
        id: ++this.logSeq, title: 'Tòa án', good: true,
        text: `⚖️ ${head}. ${me.name} thắng kiện, ${o.name} bồi thường ${fmt(paid)}$${seized ? ' (tòa kê biên nhà đất)' : ''}`,
      };
      this.addLog('rent', `${o.name} thua kiện ⚖️, bồi thường ${fmt(paid)}$ cho ${me.name}`);
      return this.afterLanding();
    }
    const amt = courtStake(this.worth(me));
    this.card = { id: ++this.logSeq, title: 'Tòa án', good: false, text: `⚖️ ${head}. ${me.name} thua kiện, phải bồi thường ${o.name} ${fmt(amt)}$` };
    this.pay(me, amt, o, `bồi thường thua kiện cho ${o.name}`, () => {
      this.addLog('rent', `${me.name} thua kiện ⚖️, bồi thường ${fmt(amt)}$ cho ${o.name}`);
      this.afterLanding();
    });
  }

  private skipCourt(): void {
    if (this.step !== 'court') return;
    this.addLog('info', `${this.players[this.current].name} không kiện ai`);
    this.afterLanding();
  }

  /**
   * Máy kiện ai: thắng hay thua kiện gần như chia đôi, nên chỉ kiện khi tiền đòi được (30% tài sản của họ)
   * nhiều hơn tiền mất nếu thua (30% tài sản của mình), tức là kiện người giàu hơn mình, giàu nhất trước.
   */
  private bestSueTarget(me: TPlayer): string | null {
    let best: string | null = null;
    let bestGain = courtStake(this.worth(me));
    for (const o of this.courtTargets(me)) {
      const gain = Math.min(courtStake(this.worth(o)), o.cash + this.liquidValue(o));
      if (gain > bestGain) { best = o.id; bestGain = gain; }
    }
    return best;
  }

  // ---------- Cổng dịch chuyển ----------

  private teleport(me: TPlayer, cell: unknown): ActionResult {
    if (this.step !== 'portal') return { ok: false, reason: 'bad_action' };
    if (typeof cell !== 'number' || !portalCells().includes(cell)) return { ok: false, reason: 'bad_action' };
    this.addLog('info', `${me.name} bước qua Cổng dịch chuyển 🌀 tới ${TYPHU_BOARD[cell].name}`);
    this.flyTo(cell, true);
    return { ok: true };
  }

  private skipPortal(): void {
    if (this.step !== 'portal') return;
    this.addLog('info', `${this.players[this.current].name} đứng yên ở Cổng dịch chuyển`);
    this.afterLanding();
  }

  /** máy chọn ô dịch chuyển có lợi nhất; không ô nào hơn đứng yên thì null */
  private bestPortalCell(me: TPlayer, reserve: number): number | null {
    let best: number | null = null;
    let bestScore = 0;
    for (const i of portalCells()) {
      const s = this.portalScore(me, i, reserve);
      if (s > bestScore) { best = i; bestScore = s; }
    }
    return best;
  }

  /** điểm (xấp xỉ $) của việc bay tới ô `i`: đất trống mua được, nâng nhà, rút thẻ Cơ hội thì có lợi; đất đối thủ thì lỗ */
  private portalScore(me: TPlayer, i: number, reserve: number): number {
    const c = TYPHU_BOARD[i];
    if (isTyPhuProperty(c)) {
      const owner = this.owners[i];
      if (!owner) {
        if (me.cash - c.price < reserve) return 0;
        const mates = c.kind === 'land' ? groupCells(c.group) : TYPHU_BOARD.flatMap((x, k) => (x.kind === c.kind ? [k] : []));
        const mine = mates.filter((k) => k !== i && this.owners[k] === me.id).length;
        const othersOwn = mates.some((k) => k !== i && this.owners[k] && this.owners[k] !== me.id);
        const completes = c.kind === 'land' && !othersOwn && mine === mates.length - 1;
        return c.price * (completes ? 2 : mine > 0 ? 1.2 : 0.8);
      }
      if (owner === me.id) {
        const lv = this.houses[i] ?? 0;
        if (lv >= maxLevelOf(i) || me.cash - upgradeCostOf(i) < reserve) return 0;
        if (c.kind === 'station') {
          const n = this.ownedProps(me.id).filter((k) => TYPHU_BOARD[k].kind === 'station').length;
          return (stationRent(n, lv + 1) - stationRent(n, lv)) * 2;
        }
        const full = this.ownsGroup(me.id, i);
        return (rentOf(i, lv + 1, full) - rentOf(i, lv, full)) * 2;
      }
      const o = this.players.find((p) => p.id === owner);
      return o && o.jail === null ? -this.rentAt(i) : 0;
    }
    // thẻ Cơ hội trung bình được khoảng 20% tài sản
    if (c.kind === 'chance') return 0.2 * this.worth(me);
    return 0;
  }

  /** ô không còn thuộc chủ cũ (bán cho ngân hàng, phá sản): lễ hội ở đó tàn */
  private releaseFestival(cell: number): void {
    if (this.hostCell !== cell) return;
    this.hostCell = null;
    this.addLog('info', `Lễ hội ở ${TYPHU_BOARD[cell].name} đã tàn`);
  }

  /** Sòng bạc: cược `amount` vào cửa `side`, tung 3 xúc xắc. Thắng ăn 1 đền 1; thua (kể cả ra bộ ba) mất tiền cược. */
  private taiXiu(me: TPlayer, side: unknown, amount: unknown): ActionResult {
    if (this.step !== 'casino') return { ok: false, reason: 'bad_action' };
    if (side !== 'tai' && side !== 'xiu') return { ok: false, reason: 'bad_action' };
    if (typeof amount !== 'number' || !casinoBets(me.cash).includes(amount)) return { ok: false, reason: 'bad_action' };
    if (me.cash < amount) return { ok: false, reason: 'no_money' };
    const allIn = amount >= me.cash;
    const dice = [0, 0, 0].map(() => 1 + Math.min(5, Math.floor(this.ctx.rng() * 6)));
    const sum = dice[0] + dice[1] + dice[2];
    const res = taiXiuOf(dice);
    const win = res === side;
    if (win) me.cash += amount;
    else this.transfer(me, amount, null);
    const resName = res === 'triple' ? 'BÃO' : res === 'tai' ? 'TÀI' : 'XỈU';
    const sideName = side === 'tai' ? 'Tài' : 'Xỉu';
    this.card = {
      id: ++this.logSeq,
      title: 'Tài Xỉu',
      text: `${dice.map((d) => DIE_FACE[d]).join(' ')} = ${sum} ${resName}${res === 'triple' ? ' (nhà cái ăn)' : ''}. Cược ${sideName}${allIn ? ' (tất tay)' : ''}: ${win ? 'thắng +' : 'thua -'}${fmt(amount)}$`,
      good: win,
    };
    this.addLog('card', `${me.name} cược ${fmt(amount)}$ cửa ${sideName}, ra ${dice.join('-')} = ${sum} ${resName}: ${win ? 'thắng' : 'thua'} ${fmt(amount)}$ 🎲`);
    this.afterLanding();
    return { ok: true };
  }

  /** Lễ hội: mở ở ô `cell` của mình (thay cho lễ hội cũ ở bất kỳ đâu) */
  private hostFestival(me: TPlayer, cell: unknown): ActionResult {
    if (this.step !== 'festival') return { ok: false, reason: 'bad_action' };
    if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell >= TYPHU_SIZE) return { ok: false, reason: 'bad_action' };
    if (!isTyPhuProperty(TYPHU_BOARD[cell]) || this.owners[cell] !== me.id) return { ok: false, reason: 'bad_action' };
    this.openFestival(me, cell);
    return { ok: true };
  }

  private openFestival(me: TPlayer, cell: number): void {
    const name = TYPHU_BOARD[cell].name;
    this.hostCell = cell;
    this.card = { id: ++this.logSeq, title: 'Lễ hội', text: `🎆 ${me.name} mở Lễ hội ở ${name}: tiền thuê x2 tới khi có lễ hội mới`, good: true };
    this.addLog('card', `${me.name} mở Lễ hội ở ${name} 🎆 (tiền thuê x2)`);
    this.afterLanding();
  }

  private skipBuy(): void {
    if (this.step !== 'buy' || this.pendingBuy === null) return;
    const me = this.players[this.current];
    this.addLog('info', `${me.name} bỏ qua ${TYPHU_BOARD[this.pendingBuy].name}`);
    this.pendingBuy = null;
    this.afterLanding();
  }

  private skipUpgrade(): void {
    if (this.step !== 'upgrade') return;
    this.pendingBuy = null;
    this.afterLanding();
  }

  private skipBuyout(): void {
    if (this.step !== 'buyout') return;
    this.buyoutOffer = null;
    this.pendingBuy = null;
    this.afterLanding();
  }

  /** Sau khi xử lý xong ô đứng: đổ tiếp (nếu đổ đôi), hoặc sang lượt sau */
  private afterLanding(): void {
    if (this.over) return;
    const me = this.players[this.current];
    if (me.bankrupt) return this.afterBankrupt();
    if (this.checkEnd()) return;
    if (this.rolledDouble && me.jail === null) return Date.now() < this.cardHoldUntil ? this.wait(() => this.beginRoll()) : this.beginRoll();
    this.wait(() => this.nextPlayer());
  }

  private afterBankrupt(): void {
    if (this.over) return;
    if (this.checkEnd()) return;
    this.wait(() => this.nextPlayer());
  }

  private sendToJail(me: TPlayer, why: string): void {
    me.pos = TYPHU_JAIL;
    me.jail = 0;
    me.doubles = 0;
    this.rolledDouble = false;
    this.addLog('jail', `${me.name} ${why}, vào tù 🚔`);
  }

  // ---------- trả tiền & nợ ----------

  /**
   * `payer` (người đang tới lượt) phải trả `amount` cho `to` (null = ngân hàng).
   * Đủ tiền mặt: trả luôn rồi chạy `then`. Thiếu: chuyển sang bước "debt", người chơi tự chọn bán
   * nhà đất từng ô cho tới khi đủ. Không còn gì để bán mà vẫn thiếu thì phá sản.
   */
  private pay(payer: TPlayer, amount: number, to: TPlayer | null, why: string, then: () => void): void {
    if (amount <= 0) return then();
    if (payer.cash >= amount) {
      this.transfer(payer, amount, to);
      return then();
    }
    if (!this.hasAssets(payer)) {
      this.goBroke(payer, to, why);
      return this.afterBankrupt();
    }
    this.debt = { amount, to, why, then };
    this.step = 'debt';
    this.pendingBuy = null;
    this.addLog('info', `${payer.name} thiếu ${fmt(amount - payer.cash)}$ để ${why}, phải bán nhà đất`);
    this.armIdle();
    this.ctx.changed();
  }

  private transfer(payer: TPlayer, amount: number, to: TPlayer | null): void {
    payer.cash -= amount;
    if (to) to.cash += amount;
    else if (this.mode === 'chaos_festival') this.jackpotPool += amount;
  }

  /** Sau mỗi lần bán ở bước "debt": đủ tiền thì trả rồi chơi tiếp; hết nhà đất mà vẫn thiếu thì phá sản. */
  private settleDebt(): boolean {
    const d = this.debt;
    const me = this.players[this.current];
    if (!d || !me) return false;
    if (me.cash >= d.amount) {
      this.debt = null;
      this.transfer(me, d.amount, d.to);
      d.then();
      return true;
    }
    if (!this.hasAssets(me)) {
      this.debt = null;
      this.goBroke(me, d.to, d.why);
      this.afterBankrupt();
      return true;
    }
    return false;
  }

  /** Người chơi treo máy quá lâu ở bước "debt": hệ thống bán giúp (rẻ trước) cho đủ rồi trả. */
  private autoSettle(): void {
    const d = this.debt;
    const me = this.players[this.current];
    if (this.step !== 'debt' || !d || !me) return;
    this.addLog('info', `${me.name} treo máy quá lâu, hệ thống bán giúp nhà đất`);
    this.liquidate(me, d.amount);
    if (!this.settleDebt()) {
      this.armIdle();
      this.ctx.changed();
    }
  }

  /** Trả hết tiền mặt còn lại cho chủ nợ rồi phá sản */
  private goBroke(p: TPlayer, to: TPlayer | null, why: string): void {
    const paid = Math.max(0, p.cash);
    if (to) to.cash += paid;
    else if (this.mode === 'chaos_festival') this.jackpotPool += paid;
    p.cash = 0;
    this.bankrupt(p, to, `không đủ tiền ${why}`);
  }

  private hasAssets(p: TPlayer): boolean {
    return Object.values(this.owners).some((o) => o === p.id);
  }

  /** Số tiền thu được nếu bán hết nhà và đất cho ngân hàng (80% giá mua) */
  private liquidValue(p: TPlayer, excludeCell?: number): number {
    return liquidValueOf(p.id, this.owners, this.houses, excludeCell);
  }

  /** Chỉ dùng khi người chơi treo máy: bán dần nhà/sao rồi đất (rẻ trước) cho ngân hàng tới khi đủ `need` */
  private liquidate(p: TPlayer, need: number): void {
    const byValue = (i: number) => (TYPHU_BOARD[i] as { price: number }).price;
    const mine = TYPHU_BOARD.flatMap((c, i) => (isTyPhuProperty(c) && this.owners[i] === p.id ? [i] : [])).sort((a, b) => byValue(a) - byValue(b));
    for (const i of mine) while (p.cash < need && (this.houses[i] ?? 0) > 0) this.sellOne(p, i);
    for (const i of mine) {
      if (p.cash >= need) break;
      if ((this.houses[i] ?? 0) === 0 && this.owners[i] === p.id) this.sellOne(p, i);
    }
  }

  private bankrupt(p: TPlayer, to: TPlayer | null, why: string): void {
    p.bankrupt = true;
    p.jail = null;
    this.hauntedAt[p.id] = this.round;
    delete this.tickets[p.id];
    delete this.shields[p.id];
    delete this.boosts[p.id];
    delete this.curses[p.id];
    delete this.skips[p.id];
    for (const [i, owner] of Object.entries(this.owners)) {
      if (owner === p.id) {
        delete this.owners[Number(i)];
        delete this.houses[Number(i)];
        this.releaseFestival(Number(i));
      }
    }
    this.addLog('bankrupt', `${p.name} ${why}, phá sản 💸${to ? ` (chủ nợ: ${to.name})` : ''}`);
  }

  /** Chỉ còn đúng 1 người trụ lại thì người đó thắng (không có luật thắng nhanh nào khác) */
  private checkEnd(): boolean {
    const alive = this.players.filter((p) => !p.bankrupt);
    if (alive.length > 1) return false;
    this.end(alive[0] ?? null);
    return true;
  }

  private nextPlayer(): void {
    if (this.over) return;
    const prevIdx = this.current;
    const me = this.players[this.current];
    if (me) me.doubles = 0;
    const n = this.players.length;
    for (let i = 1; i <= n; i++) {
      const idx = (this.current + i) % n;
      const p = this.players[idx];
      if (p.bankrupt) continue;
      // thẻ Kẹt xe: bỏ qua lượt này (không bỏ qua người vừa chơi xong, để vòng lặp luôn chọn được người)
      if (idx !== this.current && (this.skips[p.id] ?? 0) > 0) {
        this.skips[p.id]--;
        this.addLog('info', `${p.name} kẹt xe, mất lượt 🚗`);
        continue;
      }
      this.current = idx;
      break;
    }
    if (this.current <= prevIdx) this.newRound();
    // bão giá vừa đổi bàn: bước sau phải tính theo giá mới
    withTyPhuBoard(this.board, () => this.beginRoll());
  }

  /** Hết một vòng bàn: lễ hội đổi chỗ, điện có lại, tới hẹn thì bão giá */
  private newRound(): void {
    this.round++;
    this.rotateFestival();
    for (const i of Object.keys(this.blackouts).map(Number)) if (this.round > this.blackouts[i]) delete this.blackouts[i];
    const level = inflationLevel(this.round);
    if (level === this.inflation) return;
    this.inflation = level;
    this.board = typhuBoardOf(this.layout, level);
    const mult = inflationMult(level).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
    const pct = Math.round(TYPHU_INFLATION_RATE * 100);
    this.card = { id: ++this.logSeq, title: 'Bão giá', text: `Đất, nhà và tiền thuê tăng ${pct}%! Giờ gấp ${mult} lần lúc đầu`, good: false };
    this.addLog('info', `📈 Bão giá vòng ${this.round}: mọi thứ tăng ${pct}%, ${TYPHU_INFLATION_EVERY} vòng nữa lại tăng`);
  }

  // ---------- hồn ma báo oán ----------

  /** người đã phá sản còn lượt ám trong vòng này, và còn ai để ám */
  private canHaunt(id: string): boolean {
    if (this.over || !this.players.some((p) => p.id === id && p.bankrupt)) return false;
    return (this.hauntedAt[id] ?? 0) < this.round && this.hauntTargets().length > 0;
  }

  /** người còn chơi chưa bị ám trong vòng này */
  private hauntTargets(): TPlayer[] {
    return this.players.filter((p) => !p.bankrupt && (this.hauntedIn[p.id] ?? 0) < this.round);
  }

  /** kéo lùi được khi nạn nhân không ngồi tù, không đứng ở Xuất phát và không đang dở việc ở ô vừa dừng */
  private canPull(p: TPlayer): boolean {
    return p.jail === null && p.pos > 0 && (this.players[this.current] !== p || this.step === 'roll');
  }

  private haunt(ghostId: string, targetId: unknown, kind: unknown, cell: unknown): ActionResult {
    const bad: ActionResult = { ok: false, reason: 'bad_action' };
    const ghost = this.players.find((p) => p.id === ghostId);
    const target = this.hauntTargets().find((p) => p.id === targetId);
    if (!ghost || !target || !this.canHaunt(ghostId)) return bad;
    const event: NonNullable<TyPhuView['haunt']> = { id: 0, by: ghostId, target: target.id, kind: kind as TyPhuHaunt };
    let text: string;
    if (kind === 'steal') {
      const loot = hauntLoot(target.cash);
      if (loot <= 0) return bad;
      target.cash -= loot;
      if (this.mode === 'chaos_festival') this.jackpotPool += loot;
      event.amount = loot;
      text = `${ghost.name} hiện hồn giật ${fmt(loot)}$ của ${target.name} 👻`;
    } else if (kind === 'pull') {
      if (!this.canPull(target)) return bad;
      target.pos = Math.max(0, target.pos - TYPHU_HAUNT_PULL);
      event.cell = target.pos;
      text = `${ghost.name} hiện hồn kéo ${target.name} lùi về ${TYPHU_BOARD[target.pos].name} 👻`;
    } else if (kind === 'blackout') {
      if (typeof cell !== 'number' || this.owners[cell] !== target.id || cell in this.blackouts) return bad;
      this.blackouts[cell] = this.round + 1;
      event.cell = cell;
      text = `${ghost.name} cúp điện ${TYPHU_BOARD[cell].name} của ${target.name} 👻`;
    } else return bad;
    this.hauntedAt[ghostId] = this.round;
    this.hauntedIn[target.id] = this.round;
    event.id = ++this.logSeq;
    this.lastHaunt = event;
    this.addLog('ghost', text);
    this.ctx.changed();
    return { ok: true };
  }

  /** Máy làm ma: ám người giàu nhất, chọn đại một trò làm được */
  private bestHaunt(ghostId: string): GameAction | null {
    const target = [...this.hauntTargets()].sort((a, b) => this.worth(b) - this.worth(a))[0];
    if (!target || !this.canHaunt(ghostId)) return null;
    const cell = this.ownedProps(target.id).filter((i) => !(i in this.blackouts))
      .sort((a, b) => baseRentAt(b, this.owners, this.houses) - baseRentAt(a, this.owners, this.houses))[0];
    const tricks: GameAction[] = [];
    if (target.cash > 0) tricks.push({ type: 'tp_haunt', target: target.id, kind: 'steal' });
    if (this.canPull(target)) tricks.push({ type: 'tp_haunt', target: target.id, kind: 'pull' });
    if (cell !== undefined) tricks.push({ type: 'tp_haunt', target: target.id, kind: 'blackout', cell });
    return tricks[Math.floor(this.flightRng() * tricks.length)] ?? null;
  }

  private beginRoll(): void {
    this.movement = null;
    this.throwView = null;
    this.pendingBuy = null;
    this.buyoutOffer = null;
    this.debt = null;
    const me = this.players[this.current];
    // ngồi tù đủ lượt tối đa: bắt buộc ra (có vé thì dùng vé, không thì trả 20% tiền mặt)
    if (me && me.jail !== null && me.jail >= TYPHU_JAIL_MAX) {
      if ((this.tickets[me.id] ?? 0) > 0) this.useTicket(me);
      else {
        const fine = jailFine(me.cash);
        return this.pay(me, fine, null, 'trả tiền ra tù', () => {
          me.jail = null;
          this.addLog('jail', `${me.name} ngồi đủ ${TYPHU_JAIL_MAX} lượt, trả ${fmt(fine)}$ ra tù`);
          this.rollStep();
        });
      }
    }
    this.rollStep();
  }

  /** chờ người đang tới lượt đổ xúc xắc (hoặc, nếu đang ở tù, chọn trả tiền / dùng vé / ở lại) */
  private rollStep(): void {
    this.step = 'roll';
    this.pendingBuy = null;
    // không đếm ngược lúc tung: chỉ làm giúp khi người chơi treo máy quá lâu
    this.armIdle();
    this.ctx.changed();
  }

  private wait(then: () => void, extraMs = 0): void {
    this.step = 'wait';
    this.pendingBuy = null;
    // thẻ vừa rút còn trên màn hình thì chờ người chơi đọc xong mới sang bước sau
    const ms = Math.max(Math.round(WAIT_MS / this.speed) + extraMs, this.cardHoldUntil - Date.now() + Math.round(WAIT_MS / this.speed));
    this.turnEndsAt = Date.now() + ms;
    this.timer.set(ms, () => { this.throwView = null; then(); });
    this.ctx.changed();
  }

  /** hẹn giờ làm giúp khi người chơi treo máy (hoặc mất kết nối) ở bước đang chờ họ quyết định */
  private armIdle(): void {
    const me = this.players[this.current];
    if (this.step === 'roll') {
      // treo máy khi đang ở tù: coi như chọn ở lại (đủ lượt tối đa thì beginRoll đã bắt trả tiền)
      if (me && me.jail !== null) this.armTimer(() => this.stayJail(me), ROLL_IDLE_MS);
      else this.armTimer(() => this.roll(), ROLL_IDLE_MS);
    } else if (this.step === 'buy') this.armTimer(() => this.skipBuy(), ROLL_IDLE_MS);
    else if (this.step === 'upgrade') this.armTimer(() => this.skipUpgrade(), ROLL_IDLE_MS);
    else if (this.step === 'buyout') this.armTimer(() => this.skipBuyout(), ROLL_IDLE_MS);
    else if (this.step === 'debt') this.armTimer(() => this.autoSettle(), ROLL_IDLE_MS);
    else if (this.step === 'casino') this.armTimer(() => { if (this.step === 'casino') { this.addLog('info', `${me.name} không ghé sòng bạc`); this.afterLanding(); } }, ROLL_IDLE_MS);
    // treo máy ở Tòa án: không kiện ai; ở Cổng dịch chuyển: đứng yên
    else if (this.step === 'court') this.armTimer(() => this.skipCourt(), ROLL_IDLE_MS);
    else if (this.step === 'portal') this.armTimer(() => this.skipPortal(), ROLL_IDLE_MS);
    else if (this.step === 'pick') {
      this.armTimer(() => {
        if (this.step !== 'pick' || !me) return;
        const cell = this.bestPick(me);
        if (cell === null) { this.pick = null; this.afterLanding(); } else this.applyPick(me, cell);
      }, ROLL_IDLE_MS);
    } else if (this.step === 'festival') {
      // treo máy ở ô Lễ hội: tự mở ở ô thu nhiều tiền thuê nhất
      this.armTimer(() => {
        if (this.step !== 'festival' || !me) return;
        const cell = this.bestFestivalCell(me);
        if (cell === null) this.afterLanding();
        else this.openFestival(me, cell);
      }, ROLL_IDLE_MS);
    }
  }

  private armTimer(fn: () => void, onlineMs = this.turnMs): void {
    const me = this.players[this.current];
    const ms = me && !this.ctx.isConnected(me.id) ? AWAY_MS : onlineMs;
    this.turnEndsAt = Date.now() + ms;
    this.timer.set(ms, fn);
  }

  private worth(p: TPlayer): number {
    return p.cash + assetValueOf(p.id, this.owners, this.houses);
  }

  private end(winner: TPlayer | null): void {
    if (this.over) return;
    this.over = true;
    this.movement = null;
    this.buyoutOffer = null;
    this.debt = null;
    this.step = 'wait';
    this.timer.clear();
    const ranked = [...this.players].sort((a, b) => {
      if (winner && (a === winner || b === winner)) return a === winner ? -1 : 1;
      if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
      return this.worth(b) - this.worth(a);
    });
    const top = winner ?? ranked.find((p) => !p.bankrupt) ?? null;
    this.ctx.finish({
      winnerId: top?.id ?? null,
      headline: top ? `${top.name} trở thành tỷ phú với ${fmt(this.worth(top))}$!` : 'Cả bàn phá sản',
      ranking: ranked.map((p) => ({
        playerId: p.id,
        name: p.name,
        detail: p.bankrupt ? 'phá sản' : `tài sản ${fmt(this.worth(p))}$`,
      })),
    });
  }

  private addLog(kind: TyPhuLogKind, text: string): void {
    this.log.push({ id: ++this.logSeq, kind, text });
    if (this.log.length > MAX_LOG) this.log.splice(0, this.log.length - MAX_LOG);
  }
}

function fmt(n: number): string {
  return n.toLocaleString('vi-VN');
}
