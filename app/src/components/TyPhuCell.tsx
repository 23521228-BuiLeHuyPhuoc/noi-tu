import { Image } from './Image';
import { memo } from 'react';
import { Platform, Pressable, StyleSheet, View, type TextStyle } from 'react-native';
import { TYPHU_BANK_PCT, TYPHU_BOARD, TYPHU_COURT_RATE, TYPHU_GROUPS, TYPHU_MAX_HOUSES, isTyPhuProperty, type TyPhuCell as Cell } from '../../../shared/src/typhu';
import { C } from '../theme';
import { T } from '../ui';
import { shortCellName } from '../typhuNames';
import { PICTO_BY_CELL as ICON_BY_CELL } from '../typhuPictos';
import type { BandSide } from '../typhuLayout';

export interface TyPhuCellProps {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  side: BandSide;
  ownerName: string | null;
  ownerHex: string | null;
  ownerLight: string | null;
  ownerPortrait: string | null;
  houses: number;
  /** đang chờ quyết định mua ở ô này */
  here: boolean;
  isTrail: boolean;
  isStepTarget: boolean;
  onPress: (i: number) => void;
  /** phóng chữ tên (hàng ô phía xa của bàn 3D bị bóp nhỏ khi chiếu) */
  boost?: number;
  /** tên điểm đến hiện tại của ô Sân Bay (chỉ truyền ở ô 20) */
  airportDestName?: string | null;
  /**
   * ô đã có chủ, thay cho giá mua: số tiền NGƯỜI ĐANG XEM sẽ mất khi dừng vào (vd "1,2k$", "🎲x8").
   * null = chưa có chủ.
   */
  rentTxt?: string | null;
  /** ô của chính người xem: `rentTxt` là tiền người khác vào sẽ TRẢ CHO người xem (in xanh, dấu +) */
  rentMine?: boolean;
  /** cách xếp đất của ván (đổi ván thì vẽ lại ô dù các thông số khác giống hệt) */
  layoutKey?: string;
  /** ô Xuất phát: số tiền NGƯỜI ĐANG XEM sẽ nhận khi đi qua lúc này (null = người xem không chơi) */
  startTxt?: string | null;
}

const BOARD_BG = '#CDE6D0';
const INK = '#111';

const svgUri = (body: string, vb: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><g stroke="#111" stroke-width="2" stroke-linejoin="round">${body}</g></svg>`)}`;
/** làm tối một màu hex (cho cửa/mái) */
function shade(hex: string, k = 0.6): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.round(v * k);
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}
const houseCache = new Map<string, { house: string; hotel: string }>();
/** nhà mái nhọn và khách sạn theo đúng màu người chơi sở hữu */
function buildingsOf(color: string) {
  let v = houseCache.get(color);
  if (!v) {
    const dark = shade(color);
    v = {
      house: svgUri(`<path d="M2 11L10 3L18 11V19H2Z" fill="${color}"/><path d="M2 11L10 3L18 11" fill="none"/><rect x="8" y="13" width="4" height="6" fill="${dark}"/>`, '0 0 20 21'),
      hotel: svgUri(`<path d="M2 9L8 2H28L34 9V19H2Z" fill="${color}"/><path d="M8 2H28L34 9H2Z" fill="#FFD43B"/><rect x="15" y="12" width="6" height="7" fill="${dark}"/><rect x="6" y="11" width="4" height="4" fill="#fff" stroke-width="1.2"/><rect x="26" y="11" width="4" height="4" fill="#fff" stroke-width="1.2"/><path d="M18 3.5l1 2 2 .3-1.5 1.4.4 2-1.9-1-1.9 1 .4-2L15 5.8l2-.3z" fill="#fff" stroke-width="0.8"/>`, '0 0 36 21'),
    };
    houseCache.set(color, v);
  }
  return v;
}

/** Nhà cấp 1-3: nhà nhỏ màu chủ đất; cấp 4: khách sạn mái vàng có sao. `vertical`: xếp dọc (ô ở cạnh bên). */
function Houses({ n, size, vertical, color }: { n: number; size: number; vertical: boolean; color: string }) {
  if (n <= 0) return null;
  const b = buildingsOf(color);
  if (n >= TYPHU_MAX_HOUSES) {
    return <Image source={{ uri: b.hotel }} style={vertical ? { width: size * 1.05, height: size * 0.62 } : { width: size * 1.75, height: size * 1.02 }} resizeMode="contain" />;
  }
  return (
    <View style={{ flexDirection: vertical ? 'column' : 'row', gap: 1 }}>
      {Array.from({ length: n }, (_, k) => <Image key={k} source={{ uri: b.house }} style={{ width: size, height: size * 1.05 }} resizeMode="contain" />)}
    </View>
  );
}

/** Sao nâng cấp của nhà ga (ga không xây nhà) */
function Stars({ n, size }: { n: number; size: number }) {
  if (n <= 0) return null;
  return <T numberOfLines={1} style={[styles.stars, { fontSize: size, lineHeight: Math.round(size * 1.15) }]}>{'★'.repeat(n)}</T>;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** bề rộng trung bình 1 chữ HOA in đậm so với cỡ chữ */
const CH = 0.8;

/**
 * Cỡ chữ để hiện ĐỦ tên trong khung rộng w, cao h (tối đa 2 dòng, ngắt theo từ, không cắt "…").
 * Chọn phương án (1 hay 2 dòng) cho chữ to nhất; cỡ chữ tỉ lệ theo ô nên ô to (2D tràn màn) chữ cũng to theo.
 */
export function fitCellName(name: string, w: number, h: number, maxFs: number, minFs = 6): { fs: number; lh: number; lines: number } {
  const words = name.split(/\s+/).filter(Boolean);
  const total = Math.max(1, [...name].length);
  let longest = 1;
  for (const wd of words) longest = Math.max(longest, [...wd].length);
  // ngắt 2 dòng đẹp nhất: dòng dài nhất ngắn nhất có thể
  let two = total;
  for (let k = 1; k < words.length; k++) {
    const l1 = [...words.slice(0, k).join(' ')].length;
    const l2 = [...words.slice(k).join(' ')].length;
    two = Math.min(two, Math.max(l1, l2));
  }
  two = Math.max(two, longest);
  const one = { lines: 1, fs: Math.min(maxFs, w / (total * CH), h / 1.2) };
  const dbl = { lines: 2, fs: Math.min(maxFs, w / (two * CH), h / 2.4) };
  const best = words.length > 1 && dbl.fs > one.fs * 1.12 ? dbl : one;
  // quá dài so với khung: vẫn không nhỏ hơn minFs (web tự xuống dòng nhờ wordBreak)
  const fs = Math.max(minFs, Math.floor(best.fs * 2) / 2);
  return { fs, lh: Math.round(fs * 1.2), lines: best.lines };
}

/**
 * Chỗ đặt tâm quân cờ trong ô: tránh đè lên tên/giá.
 * Ô cạnh trái/phải đủ rộng thì quân đứng ở chỗ icon (đầu ô, sau dải màu); ô hàng trên/dưới đứng giữa phần không phải dải màu.
 */
export function pawnAnchor(i: number, r: { x: number; y: number; w: number; h: number }, side: BandSide, size: number): { x: number; y: number } {
  const land = TYPHU_BOARD[i].kind === 'land';
  if (side === 'corner') return { x: r.x + r.w / 2, y: r.y + r.h / 2 + size * 0.24 };
  if (side === 'top' || side === 'bottom') {
    // quân cờ nằm góc dưới bên trái ô (dưới tên, cạnh giá) để không che tên đất; ô thấp thì thu về sát đáy
    const yFrac = side === 'top' ? 0.72 : 0.62;
    return { x: r.x + size / 2 + 3, y: r.y + r.h * yFrac + size * 0.2 };
  }
  const bandW = land ? clamp(r.w * 0.16, 14, 30) : 0;
  const x = side === 'left' ? r.x + bandW + 3 + size / 2 : r.x + 3 + size / 2;
  return { x, y: r.y + r.h / 2 + size * 0.2 };
}

const WRAP = (Platform.OS === 'web' ? { wordBreak: 'break-word' } : {}) as TextStyle;

/** chữ giá/hiệu ứng in ở mép ngoài ô, kèm dấu: -tiền (đỏ), +tiền (xanh) */
function priceOf(c: Cell): { txt: string; tone: 'minus' | 'plus' | null; say: string } {
  if (isTyPhuProperty(c)) return { txt: `${c.price}$`, tone: null, say: `giá ${c.price}$` };
  switch (c.kind) {
    case 'start': return { txt: '', tone: 'plus', say: '' };
    case 'tax': return c.rate
      ? { txt: `-${Math.round(c.rate * 100)}~${Math.round((c.topRate ?? c.rate) * 100)}%`, tone: 'minus', say: `mất ${Math.round(c.rate * 100)} đến ${Math.round((c.topRate ?? c.rate) * 100)}% tài sản` }
      : { txt: `-${c.amount}$`, tone: 'minus', say: `mất ${c.amount}$` };
    case 'toll': return { txt: `-${Math.round(c.rate * 100)}%`, tone: 'minus', say: `đi qua mất ${Math.round(c.passRate * 100)}% tài sản, dừng mất ${Math.round(c.rate * 100)}%` };
    case 'bank': return { txt: `+${TYPHU_BANK_PCT[0]}~${TYPHU_BANK_PCT[1]}%`, tone: 'plus', say: `lãi ${TYPHU_BANK_PCT[0]} đến ${TYPHU_BANK_PCT[1]}% tổng tài sản` };
    case 'festival': return { txt: 'x2', tone: 'plus', say: 'mở lễ hội, tiền thuê x2' };
    case 'casino': return { txt: '', tone: null, say: 'cược Tài Xỉu' };
    case 'court': return { txt: `±${Math.round(TYPHU_COURT_RATE * 100)}%`, tone: null, say: `kiện 1 người, bên thua mất ${Math.round(TYPHU_COURT_RATE * 100)}% tài sản` };
    case 'portal': return { txt: '', tone: null, say: 'chọn ô bất kỳ để bay tới' };
    default: return { txt: '', tone: null, say: '' };
  }
}

/** Một ô kiểu bàn cờ in, chữ luôn xuôi theo hướng người cầm máy: dải màu bộ đất ở mép trong, TÊN in hoa, giá ở mép ngoài. */
export const TyPhuCell = memo(function TyPhuCell(p: TyPhuCellProps) {
  const c = TYPHU_BOARD[p.index];
  const owned = p.ownerHex !== null;
  const isLand = c.kind === 'land';
  const base = priceOf(c);
  // đã có chủ: không hiện giá mua nữa (bán lại ngân hàng thì hiện giá như cũ).
  // Đất người khác: số đỏ là tiền bạn sẽ mất; đất của bạn: số xanh là tiền người khác vào phải trả bạn.
  const pr = c.kind === 'start' && p.startTxt ? { txt: `+${p.startTxt}`, tone: 'plus' as const, say: `bạn đi qua được ${p.startTxt}` }
    : !owned || p.rentTxt == null ? base
    : p.rentMine ? { txt: `+${p.rentTxt}`, tone: 'plus' as const, say: `người khác vào trả bạn ${p.rentTxt}` }
    : { txt: `-${p.rentTxt}`, tone: 'minus' as const, say: `bạn vào mất ${p.rentTxt} tiền thuê` };
  const name = shortCellName(c.name).toUpperCase();
  const label = `${p.index + 1}. ${c.name}${p.airportDestName ? `, bay tới ${p.airportDestName}` : ''}${p.ownerName ? `, thuộc ${p.ownerName}` : ''}${pr.say ? `, ${pr.say}` : ''}`;
  const frame = [
    styles.cell,
    { left: p.x, top: p.y, width: p.w, height: p.h, backgroundColor: owned ? p.ownerLight! : BOARD_BG },
  ];
  const hl = p.here ? C.son : p.isStepTarget || p.isTrail ? C.gold : null;
  const ring = hl ?? (owned ? p.ownerHex! : null);
  const overlay = ring ? <View pointerEvents="none" style={[styles.ring, { borderColor: ring, borderWidth: hl ? 3 : 2.5 }]} /> : null;
  const isStation = c.kind === 'station';
  const faceSize = clamp(Math.min(p.w, p.h) * 0.3, 13, 28);
  const faceStyle = { width: faceSize, height: faceSize, borderRadius: faceSize / 2 };
  // ga có sao vẫn hiện mặt chủ (sao vẽ riêng); đất có nhà thì nhà thay cho mặt chủ
  const face = owned && (p.houses === 0 || isStation) ? <Image source={{ uri: p.ownerPortrait! }} style={[styles.ownerFace, faceStyle, { borderColor: p.ownerHex! }]} /> : null;
  const priceTxt = pr.txt;
  // chuỗi dài ("-20~30%", "-12,5k$") thì chữ nhỏ lại cho vừa ô, không bị cắt "…"
  const priceChars = [...priceTxt].length * CH;
  const minus = pr.tone === 'minus';
  const plus = pr.tone === 'plus' && c.kind !== 'start';

  if (p.side === 'corner') {
    const hasPrice = priceTxt !== '';
    const hasFlight = !!p.airportDestName;
    const fit = fitCellName(name, p.w - 8, p.h * 0.26, clamp(p.h * 0.155, 7, 18), 6.5);
    const prFs = clamp(Math.min(p.h * 0.16, p.w / 6), 7, 18);
    const flightFs = clamp(Math.min(p.h * 0.135, p.w / 6.8), 6.5, 12.5);
    const bottomReserve = hasPrice ? prFs * 1.2 : hasFlight ? flightFs * 1.55 + 4 : 0;
    const nameH = fit.lh * fit.lines;
    const icon = clamp(Math.min(p.w * 0.56, p.h - nameH - bottomReserve - 6), 8, 200);
    return (
      <Pressable testID={`cell-${p.index}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => p.onPress(p.index)} style={frame}>
        <View style={styles.corner}>
          <T style={[styles.cornerName, { fontSize: fit.fs, lineHeight: fit.lh }, WRAP]}>{name}</T>
          <Image source={{ uri: ICON_BY_CELL[p.index] }} style={{ width: icon, height: icon }} resizeMode="contain" />
          {hasPrice && <T numberOfLines={1} style={[styles.price, minus ? styles.minus : styles.plus, { fontSize: prFs, lineHeight: Math.round(prFs * 1.2) }]}>{priceTxt}</T>}
          {hasFlight && (
            <View
              testID="typhu-airport-dest"
              style={styles.flightPill}
            >
              <T numberOfLines={1} style={[styles.flightTxt, { fontSize: flightFs, lineHeight: Math.round(flightFs * 1.22) }]}>
                → {p.airportDestName}
              </T>
            </View>
          )}
        </View>
        {overlay}
      </Pressable>
    );
  }

  const horiz = p.side === 'top' || p.side === 'bottom';
  const band = isLand ? TYPHU_GROUPS[c.group].color : null;

  if (horiz) {
    // ô hàng dưới (dải màu ở trên) và hàng trên (dải màu ở dưới), chữ đều xuôi
    const W = p.w;
    const H = p.h;
    const bandH = band ? Math.max(11, H * 0.22) : 0;
    const priceSize = clamp(Math.min(H * 0.16, W / Math.max(4.6, priceChars)), 6, 18);
    const priceLH = priceTxt !== '' ? Math.round(priceSize * 1.22) : 0;
    const starSize = clamp(W / 4.2, 7, 14);
    const starH = isStation && p.houses > 0 ? Math.round(starSize * 1.15) : 0;
    const inner = H - bandH - priceLH - starH - 4;
    const fit = fitCellName(name, W - 4, inner * (isLand ? 0.7 : 0.4), clamp(H * 0.17 * (p.boost ?? 1), 6.5, 19 * (p.boost ?? 1)));
    const iconSize = clamp(Math.min(W * (face ? 0.56 : 0.8), inner - fit.lh * fit.lines - 2), 8, 120);
    const bandEl = band ? (
      <View style={[styles.bandH, { height: bandH, backgroundColor: band }, p.side === 'top' ? styles.bandBorderB : styles.bandBorderT]}>
        <Houses n={p.houses} color={p.ownerHex ?? '#2FB344'} size={Math.min(bandH - 2, (W - 6) / 3.3)} vertical={false} />
      </View>
    ) : null;
    return (
      <Pressable testID={`cell-${p.index}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => p.onPress(p.index)} style={frame}>
        <View style={styles.col}>
          {p.side === 'top' && bandEl}
          <T style={[styles.name, { fontSize: fit.fs, lineHeight: fit.lh, marginTop: 1, paddingHorizontal: 2 }, WRAP]}>{name}</T>
          <View style={styles.mid}>
            {!isLand && <Image source={{ uri: ICON_BY_CELL[p.index] }} style={{ width: iconSize, height: iconSize }} resizeMode="contain" />}
            {face}
          </View>
          {isStation && <Stars n={p.houses} size={starSize} />}
          {priceTxt !== '' && <T numberOfLines={1} style={[styles.price, minus && styles.minus, plus && styles.plus, { fontSize: priceSize, lineHeight: priceLH, marginBottom: 1 }]}>{priceTxt}</T>}
          {p.side === 'bottom' && bandEl}
        </View>
        {overlay}
      </Pressable>
    );
  }

  // ô cạnh trái/phải: nằm ngang, dải màu dọc ở mép trong
  const H = p.h;
  const W = p.w;
  const bandW = band ? clamp(W * 0.16, 14, 30) : 0;
  const iconSize = clamp(Math.min(H * 0.64, W * 0.3), 8, 90);
  const faceW = isLand && face ? faceSize + 3 : 0;
  const textW = W - bandW - (isLand ? faceW : iconSize + 4) - 6;
  const priceSize = clamp(Math.min(H * 0.27, textW / Math.max(4.2, priceChars)), 6, 18);
  const priceLH = priceTxt !== '' ? Math.round(priceSize * 1.22) : 0;
  const starSize = clamp(Math.min(H * 0.24, textW / 4), 7, 14);
  const starH = isStation && p.houses > 0 ? Math.round(starSize * 1.15) : 0;
  const fit = fitCellName(name, textW, (H - priceLH - starH - 4) * 0.95, clamp(H * 0.26, 6.5, 19));
  const bandEl = band ? (
    <View style={[styles.bandV, { width: bandW, backgroundColor: band }, p.side === 'right' ? styles.bandBorderL : styles.bandBorderR]}>
      <Houses n={p.houses} color={p.ownerHex ?? '#2FB344'} size={Math.min(bandW - 2, (H - 6) / 3.3)} vertical />
    </View>
  ) : null;
  return (
    <Pressable testID={`cell-${p.index}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => p.onPress(p.index)} style={frame}>
      <View style={styles.row}>
        {p.side === 'left' && bandEl}
        {!isLand ? (
          <View style={styles.sideIconWrap}>
            <Image source={{ uri: ICON_BY_CELL[p.index] }} style={{ width: iconSize, height: iconSize }} resizeMode="contain" />
            {face && <View style={styles.sideFace}>{face}</View>}
          </View>
        ) : (
          face && <View style={{ marginLeft: p.side === 'left' ? 1 : 2, marginRight: p.side === 'right' ? 1 : 0 }}>{face}</View>
        )}
        <View style={styles.rowText}>
          <T style={[styles.name, { fontSize: fit.fs, lineHeight: fit.lh }, WRAP]}>{name}</T>
          {isStation && <Stars n={p.houses} size={starSize} />}
          {priceTxt !== '' && <T numberOfLines={1} style={[styles.price, minus && styles.minus, plus && styles.plus, { fontSize: priceSize, lineHeight: priceLH }]}>{priceTxt}</T>}
        </View>
        {p.side === 'right' && bandEl}
      </View>
      {overlay}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  cell: { position: 'absolute', borderWidth: 0.75, borderColor: INK, overflow: 'hidden' },
  ring: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 },
  col: { flex: 1, alignItems: 'center' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  rowText: { flex: 1, minWidth: 0, paddingHorizontal: 2, alignItems: 'center' },
  bandH: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  bandV: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  bandBorderB: { borderBottomWidth: 0.75, borderColor: INK },
  bandBorderT: { borderTopWidth: 0.75, borderColor: INK },
  bandBorderL: { borderLeftWidth: 0.75, borderColor: INK },
  bandBorderR: { borderRightWidth: 0.75, borderColor: INK },
  name: { color: INK, fontWeight: '700', textAlign: 'center', letterSpacing: -0.2 },
  mid: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 1 },
  price: { color: INK, fontWeight: '800', textAlign: 'center' },
  minus: { color: '#C92A2A' },
  plus: { color: '#2B8A3E' },
  stars: { color: '#F59F00', fontWeight: '900', textAlign: 'center', textShadowColor: '#111', textShadowRadius: 1.5, letterSpacing: -0.5 },
  sideIconWrap: { marginLeft: 2, alignItems: 'center', justifyContent: 'center' },
  sideFace: { position: 'absolute', right: -4, bottom: -3, transform: [{ scale: 0.8 }] },
  ownerFace: { backgroundColor: '#fff', borderWidth: 1.5 },
  corner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 1, padding: 2 },
  cornerName: { color: INK, fontWeight: '800', textAlign: 'center' },
  flightPill: {
    backgroundColor: '#0369A1',
    borderRadius: 4,
    paddingHorizontal: 3.5,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: '#38BDF8',
    maxWidth: '96%',
  },
  flightTxt: {
    fontWeight: '900',
    color: '#FEF08A',
    textAlign: 'center',
  },
});
