/**
 * Biểu tượng ô đặc biệt của Cờ tỷ phú:
 * - Nhà tù (Prisoner behind iron bars — @iconify-json/game-icons, 3k+ ⭐)
 * - Vào tù (Police Officer 3D — @iconify-json/fluent-emoji, 17k+ ⭐)
 * - Sân bay (Airplane Departure 3D — @iconify-json/fluent-emoji, 17k+ ⭐)
 * - Rủi ro (Warning Sign 3D — @iconify-json/fluent-emoji, 17k+ ⭐)
 * - Sòng bạc (Slot Machine), Lễ hội (Fireworks), Ngân hàng (Bank), Trạm BOT (Vertical Traffic Light),
 *   Tòa án (Balance Scale), Cổng dịch chuyển (Cyclone) — @iconify-json/fluent-emoji
 * - Bến ga / Cơ hội / Thuế: lấy từ kho biểu tượng chuẩn PACK (`typhuIconPack`).
 */
import { TYPHU_BOARD, type TyPhuCell } from '../../shared/src/typhu';
import { fluentSvgUri, gameIconSvgUri } from './components/Icons';
import { PACK } from './typhuIconPack';

const PICTO = {
  airport: fluentSvgUri('airplane-departure'),
  risk: fluentSvgUri('warning'),
  jail: gameIconSvgUri('prisoner', '#0F172A', '#FB923C'),
  gotojail: fluentSvgUri('man-police-officer'),
  casino: fluentSvgUri('slot-machine'),
  festival: fluentSvgUri('fireworks'),
  bank: fluentSvgUri('bank'),
  toll: fluentSvgUri('vertical-traffic-light'),
  court: fluentSvgUri('balance-scale'),
  portal: fluentSvgUri('cyclone'),
};

/** icon theo đúng vị trí trên bàn 40 ô */
const BY_INDEX: Record<number, string> = {
  0: PACK.goArrow,
  2: PICTO.risk,
  4: PACK.taxIncome,
  5: PACK.trainReading,
  7: PACK.chancePink,
  10: PICTO.jail,
  15: PACK.trainPenn,
  20: PICTO.airport,
  25: PACK.trainBo,
  30: PICTO.gotojail,
  35: PACK.trainShort,
  36: PACK.chanceOrange,
};

/** biểu tượng ô Sân bay và ô Rủi ro (dùng cả ở bảng chi tiết, thẻ rút) */
export const AIRPORT_ICON = PICTO.airport;
export const RISK_ICON = PICTO.risk;
/** biểu tượng các ô đặc biệt mới (Sòng bạc, Lễ hội, Ngân hàng, Trạm BOT, Tòa án, Cổng dịch chuyển) */
export const SPECIAL_ICON: Partial<Record<TyPhuCell['kind'], string>> = {
  casino: PICTO.casino, festival: PICTO.festival, bank: PICTO.bank, toll: PICTO.toll, court: PICTO.court, portal: PICTO.portal,
};

function pictoOf(c: TyPhuCell, i: number): string {
  if (BY_INDEX[i]) return BY_INDEX[i];
  switch (c.kind) {
    case 'chance':
      return PACK.chanceOrange;
    case 'community':
      return PICTO.risk;
    case 'station':
      return PACK.trainReading;
    case 'court':
      return PICTO.court;
    case 'portal':
      return PICTO.portal;
    case 'tax':
      return c.name.includes('xa xỉ') ? PACK.ring : PACK.taxIncome;
    case 'start':
      return PACK.goArrow;
    case 'jail':
      return PICTO.jail;
    case 'airport':
      return PICTO.airport;
    case 'gotojail':
      return PICTO.gotojail;
    case 'casino':
      return PICTO.casino;
    case 'festival':
      return PICTO.festival;
    case 'bank':
      return PICTO.bank;
    case 'toll':
      return PICTO.toll;
    default:
      return '';
  }
}

/** biểu tượng theo vị trí ô (rỗng với ô đất) */
export const PICTO_BY_CELL: string[] = TYPHU_BOARD.map((c, i) => pictoOf(c, i));
