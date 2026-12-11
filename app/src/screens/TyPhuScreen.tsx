import { Image } from '../components/Image';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { PLAYER_COLORS, type RoomState, type TyPhuView } from '../../../shared/src/types';
import {
  TYPHU_BOARD, TYPHU_GROUPS, TYPHU_JAIL, TYPHU_JAIL_MAX, TYPHU_STATION_MAX,
  TYPHU_STATION_UPGRADE, isTyPhuProperty, stationRent, maxLevelOf, upgradeCostOf, sellValueOf, courtStake, TYPHU_COURT_RATE,
  TYPHU_SELL_RATE, resaleOf,
  TYPHU_HOUSE_MULT, TYPHU_MAX_HOUSES, groupCells, rentOf, liquidValueOf, suggestSales,
  TYPHU_BANK_MIN, TYPHU_BANK_PCT, assetValueOf, bankInterest, baseRentAt, casinoBets, rentMultOf, startBonus, taxDue, tollDue,
  TYPHU_HAUNT_PULL, TYPHU_HAUNT_RATE, TYPHU_INFLATION_EVERY, TYPHU_INFLATION_FROM, TYPHU_INFLATION_RATE, stationUnit,
  visitFee, typhuCardReadMs, jailFine, TYPHU_JAIL_RATE, TYPHU_TEMPLATE, setTyPhuBoard, typhuBoardOf,
} from '../../../shared/src/typhu';
import type { Game } from '../useGame';
import { actionText } from '../messages';
import { characterSvgUri, playerColorOf } from '../avatars';
import { TYPHU_PHOTOS } from '../typhuArt';
import { ICON_BY_CELL, iconUri } from '../typhuCellIcons';
import type { DiceRollView } from '../../../shared/src/dice';
import { TYPHU_VIEW_LABEL, TYPHU_VIEW_MODES, makeCenterLayout, makeGeo, readViewMode, saveViewMode, type Rect, type TyPhuViewMode } from '../typhuLayout';
import { useOnChange, useSecondsLeft, useStableWindow } from '../hooks';
import { Rotator } from '../components/Rotator';
import { play, playMemePool } from '../sound';
import { vibrate } from '../web';
import { C, sticker } from '../theme';
import { Button, T, useFeed } from '../ui';
import { Shell, useShellTools } from '../components/Shell';
import { Sheet } from '../components/Sheet';
import { TyPhuCell, pawnAnchor } from '../components/TyPhuCell';
import { TyPhuCenter, type CardFx } from '../components/TyPhuCenter';
import { TyPhuHaunt } from '../components/TyPhuHaunt';
import { ANNOUNCE_MS, TyPhuAnnounce, type Announce } from '../components/TyPhuAnnounce';
import { Pawn, TyPhuFxLayer, fxEnd, type Fx } from '../components/TyPhuFx';
import { ThrowSheet, useShake } from '../components/Fun';
import { UiIcon } from '../components/Icons';

/** màu dự phòng theo thứ tự lượt nếu người chơi chưa có character */
export const TOKEN_COLORS = PLAYER_COLORS.map((c) => c.hex);
const fmt = (n: number) => n.toLocaleString('vi-VN');
/** tiền gọn cho ô bàn cờ: 950$, 1,2k$, 12k$ */
export function compactMoney(n: number): string {
  if (n < 1000) return `${n}$`;
  const k = n / 1000;
  return `${(k >= 10 ? Math.round(k).toString() : k.toFixed(1).replace(/\.0$/, '')).replace('.', ',')}k$`;
}
/** tổng tài sản (tiền mặt + đất + nhà) của một người chơi */
const worthOf = (g: TyPhuView, id: string) => (g.cash[id] ?? 0) + assetValueOf(id, g.owners, g.houses);
/** tiền Xuất phát người `id` sẽ nhận nếu đi qua lúc này; người xem không chơi (hoặc đã phá sản) thì null */
function startBonusFor(g: TyPhuView, id: string): number | null {
  if (!g.order.includes(id) || g.bankrupt.includes(id)) return null;
  return startBonus(worthOf(g, id), g.order.filter((x) => !g.bankrupt.includes(x)).map((x) => worthOf(g, x)));
}
/**
 * chữ tiền thuê người xem `viewer` sẽ mất ở ô đã có chủ (thay cho giá mua).
 * Ô của chính người xem trả về '' (không hiện số), ô chưa có chủ trả về null (hiện giá mua).
 */
function rentLabelOf(g: TyPhuView, i: number, viewer: string): string | null {
  const owner = g.owners[i];
  const c = TYPHU_BOARD[i];
  if (!owner || !isTyPhuProperty(c)) return null;
  if (owner in g.jail || g.blackouts?.includes(i)) return '0$';
  // thẻ Thu tiền gấp đôi của chủ; người xem cầm thẻ Xui tận mạng thì vào đất người khác trả x2
  const mult = rentMultOf(i, {
    hostCell: g.hostCell,
    festivalCell: g.mode === 'chaos_festival' ? g.festivalCell : null,
  }) * ((g.boosts?.[owner] ?? 0) > 0 ? 2 : 1) * (owner !== viewer && (g.curses?.[viewer] ?? 0) > 0 ? 2 : 1);
  return compactMoney(baseRentAt(i, g.owners, g.houses) * mult);
}
/** đồng hồ gọi trong callback sự kiện (không gọi lúc render) */
const clockNow = () => Date.now();

export function TyPhuScreen(props: { game: Game; room: RoomState }) {
  return <Rotator><TyPhuBody {...props} /></Rotator>;
}

function TyPhuBody({ game, room }: { game: Game; room: RoomState }) {
  const g = room.game as TyPhuView;
  // mỗi ván một cách xếp đất: đặt bàn của ván này trước khi vẽ (các ô, luật tính tiền đều đọc TYPHU_BOARD)
  // bão giá làm giá trên ô đổi theo, nên nằm chung trong khóa vẽ lại ô
  const layoutKey = `${g.layout ? g.layout.join(',') : ''}|${g.inflation ?? 0}`;
  const board = useMemo(() => typhuBoardOf(g.layout, g.inflation), [layoutKey]); // eslint-disable-line react-hooks/exhaustive-deps
  setTyPhuBoard(board);
  useEffect(() => () => setTyPhuBoard(TYPHU_TEMPLATE), []);
  const me = game.me ?? '';
  const isHost = room.hostId === me;
  const { width, height } = useStableWindow();
  const feed = useFeed();
  const shake = useShake();
  const [detail, setDetail] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  // bảng bán tài sản (từng lô một): tự mở khi thiếu tiền; lúc khác mở bằng nút "Bán tài sản"
  const [sellOpen, setSellOpen] = useState(false);
  const [sellFocus, setSellFocus] = useState<number | null>(null);
  const [sellKey, setSellKey] = useState('');
  // Cổng dịch chuyển: chiếu sáng ô đang chọn trên bàn, chạm ô khác để đổi chỗ đáp
  const [portalFocus, setPortalFocus] = useState<number | null>(null);
  // ô bàn cờ được memo nên giữ nguyên 1 hàm onPress, đổi việc nó làm qua ref (xem ô / chọn chỗ đáp)
  const cellPressRef = useRef<(i: number) => void>(setDetail);
  const onCellPress = useCallback((i: number) => cellPressRef.current(i), []);
  const [throwAt, setThrowAt] = useState<string | null>(null);
  // bảng chọn người để ám (khi mình đã phá sản thành ma)
  const [hauntOpen, setHauntOpen] = useState(false);
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null);

  const playerById = new Map(room.players.map((p) => [p.id, p]));
  const autoIds = useMemo(() => new Set(room.players.filter((p) => p.auto).map((p) => p.id)), [room.players]);
  const auto = autoIds.has(me);
  // đang bật tự chơi thì máy lo hết: coi như không phải lượt mình để khỏi hiện bảng hỏi
  const myTurn = g.currentPlayerId === me && !auto;
  const canHaunt = !auto && !!g.ghosts?.includes(me);
  const colorEntryOf = (id: string) => {
    const p = playerById.get(id);
    if (p?.character) return playerColorOf(p.character);
    const idx = Math.max(0, g.order.indexOf(id));
    return playerColorOf(idx);
  };
  const colorOf = (id: string) => colorEntryOf(id).hex;
  const lightColorOf = (id: string) => colorEntryOf(id).light;
  const portraits = useMemo(() => {
    const m: Record<string, string> = {};
    for (const id of g.order) {
      const p = room.players.find((x) => x.id === id);
      m[id] = p?.avatarUrl
        ?? characterSvgUri(p?.character ?? { gender: 'nam', age: 'tre', hair: 'han', color: Math.max(0, g.order.indexOf(id)) });
    }
    return m;
  }, [room.players, g.order]);
  const portraitUriOf = (id: string) => portraits[id] ?? characterSvgUri();
  // tên đầy đủ (không rút gọn / cắt "…"): chỗ hiện tên tự thu nhỏ chữ hoặc xuống dòng cho vừa
  const nameOf = (id: string) => (id === me ? 'Bạn' : g.names[id] ?? '?');
  const left = useSecondsLeft(g.turnEndsAt, game.clockOffset, g.turnSeconds);
  const inJail = me in g.jail;

  const availW = stageSize && stageSize.w > 200 ? stageSize.w - 4 : Math.max(320, width - 12);
  const availH = stageSize && stageSize.h > 200 ? stageSize.h - 8 : Math.max(220, height - 60);
  // chế độ xem (lưu trên máy): 3D nghiêng / 2D phẳng vuông / 2D tràn kín màn hình
  const [viewMode, setViewMode] = useState<TyPhuViewMode>(readViewMode);
  const cycleView = () => {
    const next = TYPHU_VIEW_MODES[(TYPHU_VIEW_MODES.indexOf(viewMode) + 1) % TYPHU_VIEW_MODES.length];
    setViewMode(next);
    saveViewMode(next);
  };
  const tiltDeg = tiltDegFor(availW, availH);
  const tilt = useMemo(() => fitTilted(availW, availH, tiltDeg), [availW, availH, tiltDeg]);
  const flatS = Math.floor(Math.min(availW, availH));
  const boardW = viewMode === 'tilt' ? tilt.S : viewMode === 'flat' ? flatS : Math.floor(availW);
  const boardH = viewMode === 'tilt' ? tilt.S : viewMode === 'flat' ? flatS : Math.floor(availH);
  const geo = useMemo(() => makeGeo(boardW, boardH), [boardW, boardH]);
  const hasCard = !!g.card;
  const speed = Math.max(1, Math.min(3, g.speed ?? 1));
  // bấm x1/x2/x3 liên tiếp nhanh: tính mức kế tiếp từ lần bấm trước, không chờ server trả về
  const speedRef = useRef(speed);
  useEffect(() => { speedRef.current = speed; }, [speed]);
  // phần giữa bàn dựng ở cỡ "chuẩn" (~460x330) rồi phóng k lần: bàn to (màn lớn, 2D tràn màn) thì nút, tên, tiền cũng to theo
  const cw = geo.center.w - 6;
  const chh = geo.center.h - 6;
  const k = Math.round(Math.max(1, Math.min(2.4, Math.min(cw / 460, chh / 330))) * 20) / 20;
  const layout = useMemo(
    () => makeCenterLayout(cw / k, chh / k, Math.max(1, g.order.length), hasCard),
    [cw, chh, k, g.order.length, hasCard],
  );
  const pawnBase = Math.max(16, Math.min(viewMode === 'tilt' ? 26 : 34, Math.min(geo.wm * 0.62, geo.hm * 0.58)));

  const [now, setNow] = useState(() => Date.now());
  const [playback, setPlayback] = useState<DiceRollView | null>(g.roll);
  if (g.roll && g.roll !== playback) setPlayback(g.roll);
  else if (!g.roll && playback && playback.id !== g.rollId) setPlayback(null);
  const [announces, setAnnounces] = useState<Announce[]>([]);
  const lastAnnEnd = useRef(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [fx, setFx] = useState<Fx[]>([]);
  const [cardFx, setCardFx] = useState<CardFx | null>(null);
  const prevCashRef = useRef<Record<string, number>>({ ...g.cash });
  const [reacts, setReacts] = useState<Record<string, Reaction>>({});
  const [rulesOpen, setRulesOpen] = useState(false);
  // chọn người để chọc (bàn cờ không có hàng avatar như các game khác)
  const [pokeOpen, setPokeOpen] = useState(false);
  const lastHauntRef = useRef(g.haunt?.id ?? 0);
  const prevOwnersRef = useRef<Record<number, string>>({ ...g.owners });
  const prevHousesRef = useRef<Record<number, number>>({ ...g.houses });
  const lastLogRef = useRef(g.log.at(-1)?.id ?? 0);
  const fxSeq = useRef(1);

  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (mounted) setReducedMotion(value); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducedMotion);
    return () => { mounted = false; sub.remove(); };
  }, []);

  const serverNow = now + game.clockOffset;
  const movement = g.movement;
  const moving = !!movement && serverNow < movement.endsAt;
  const rollInfo = g.roll ? { startedAt: g.roll.startedAt, ms: g.roll.ms }
    : movement?.kind === 'roll' ? { startedAt: movement.startedAt, ms: movement.delay } : null;
  const rollElapsed = rollInfo ? Math.max(0, serverNow - rollInfo.startedAt) : 1e9;
  const diceAnimating = !reducedMotion && !!rollInfo && rollElapsed < rollInfo.ms;
  const dicePhase: 'roll' | 'bounce' | 'reveal' = diceAnimating && rollInfo
    ? rollElapsed < rollInfo.ms - 600 ? 'roll' : rollElapsed < rollInfo.ms - 180 ? 'bounce' : 'reveal'
    : 'reveal';
  const fxEndsAt = Math.max(
    0,
    ...fx.map(fxEnd),
    ...announces.map((x) => x.end),
    cardFx ? cardFx.at + typhuCardReadMs(cardFx.text, speed) : 0,
    ...Object.values(reacts).map((r) => r.until),
  );
  const animationEndsAt = reducedMotion ? 0 : Math.max(
    movement?.endsAt ?? 0,
    rollInfo ? rollInfo.startedAt + rollInfo.ms : 0,
  );
  const animating = serverNow < animationEndsAt || (!reducedMotion && now < fxEndsAt);
  useEffect(() => {
    if (!animating) return;
    const tick = setInterval(() => setNow(Date.now()), 32);
    return () => clearInterval(tick);
  }, [animating, animationEndsAt, fxEndsAt]);

  /** Vị trí quân cờ theo pixel trên bàn (giữa ô); đang đi thì nội suy giữa hai ô liên tiếp và nhảy vòm. */
  // quân cờ đứng ở phần trên/trái của ô (che icon, chừa tên và giá cho dễ đọc)
  const cellMid = (i: number) => {
    // mặt quân cờ (vòng tròn avatar) nằm ở chỗ ít chữ nhất của ô; mũi ghim nhô xuống dưới
    return pawnAnchor(i, geo.rect[i], geo.side[i], pawnBase);
  };
  const tokenMoveState = (id: string): { x: number; y: number; hop: number; active: boolean; stepCell: number | null; trail: Set<number>; visualCell: number } => {
    const still = (cell = g.pos[id]) => ({ ...cellMid(cell), hop: 0, active: false, stepCell: null, trail: new Set<number>(), visualCell: cell });
    if (!movement || movement.playerId !== id || serverNow >= movement.endsAt || reducedMotion) return still();
    const delay = movement.delay;
    const elapsed = serverNow - movement.startedAt - delay;
    if (elapsed <= 0 || !movement.path.length) {
      return still(movement.from);
    }
    const duration = Math.max(1, movement.endsAt - movement.startedAt - delay);
    const progress = Math.min(movement.path.length, (elapsed / duration) * movement.path.length);
    const step = Math.floor(progress);
    const sub = progress - step;
    const from = step === 0 ? movement.from : movement.path[step - 1];
    const to = movement.path[Math.min(step, movement.path.length - 1)];
    const a = cellMid(from);
    const b = cellMid(to);
    return {
      x: a.x + (b.x - a.x) * sub, y: a.y + (b.y - a.y) * sub,
      hop: Math.sin(sub * Math.PI) * (movement.kind === 'fly' ? 70 : 15), active: true, stepCell: to,
      trail: new Set<number>([movement.from, ...movement.path.slice(0, Math.min(movement.path.length, step + 1))]),
      visualCell: -1,
    };
  };
  const activeMovementState = movement && moving ? tokenMoveState(movement.playerId) : null;

  // ---- hiệu ứng theo sự kiện: so sánh ảnh chụp trạng thái mới với lần trước ----
  const wealthRectOf = (id: string): Rect => {
    const r = layout.wealth[Math.max(0, g.order.indexOf(id))] ?? layout.wealth[0];
    return { x: geo.center.x + 3 + r.x * k, y: geo.center.y + 3 + r.y * k, w: r.w * k, h: r.h * k };
  };
  const msUntilArrive = () => Math.max(0, movement ? movement.endsAt - (clockNow() + game.clockOffset) : 0, g.roll ? g.roll.startedAt + g.roll.ms - (clockNow() + game.clockOffset) : 0);
  const msUntilReach = (cell: number) => {
    if (!movement) return 0;
    const idx = movement.path.indexOf(cell);
    if (idx < 0) return msUntilArrive();
    const delay = movement.delay;
    const reach = movement.startedAt + delay + ((idx + 1) / movement.path.length) * (movement.endsAt - movement.startedAt - delay);
    return Math.max(0, reach - (clockNow() + game.clockOffset));
  };
  const snapKey = `${g.log.at(-1)?.id ?? 0}|${g.order.map((id) => `${id}:${g.cash[id] ?? 0}`).join(',')}|${TYPHU_BOARD.map((_, i) => `${g.owners[i] ?? ''}:${g.houses[i] ?? 0}`).join(',')}|${g.card?.id ?? 0}`;
  useOnChange(snapKey, () => {
    const t0 = clockNow();
    const seqId = () => fxSeq.current++;
    const adds: Fx[] = [];
    const later = (ms: number, fn: () => void) => { if (ms <= 0) fn(); else setTimeout(fn, ms); };
    // tiền
    const deltas: Record<string, number> = {};
    for (const id of g.order) {
      const cur = g.cash[id] ?? 0;
      const old = prevCashRef.current[id];
      if (old !== undefined && cur !== old) deltas[id] = cur - old;
      prevCashRef.current[id] = cur;
    }
    const consumed = new Set<string>();
    const newLogs = g.log.filter((l) => l.id > lastLogRef.current);
    if (newLogs.length) lastLogRef.current = newLogs[newLogs.length - 1].id;
    const bankruptNow = newLogs.some((l) => l.kind === 'bankrupt');
    // thông báo lớn: chỉ hiện cho người liên quan và hiện nhanh, xếp hàng nối đuôi nhau
    const anns: Announce[] = [];
    const SOUND: Record<Announce['kind'], Parameters<typeof play>[0]> = { buy: 'stamp', reward: 'win', loss: 'sad', build: 'cash', bankrupt: 'boom' };
    const announce = (kind: Announce['kind'], at: number, data: Omit<Announce, 'id' | 'kind' | 'start' | 'end'>, announcer = me) => {
      const start = Math.max(at, lastAnnEnd.current);
      const dur = Math.round((ANNOUNCE_MS[kind] / speed) * (start > at + 500 ? 0.72 : 1));
      lastAnnEnd.current = start + dur + 60;
      anns.push({ id: seqId(), kind, start, end: start + dur, ...data });
      later(start - t0, () => {
        if (kind === 'bankrupt') playMemePool('broke', { speakerId: announcer, cooldownMs: 2000 });
        else if (kind === 'loss') playMemePool('lose', { speakerId: announcer, cooldownMs: 2200 });
        else if (kind === 'reward') playMemePool('win', { speakerId: announcer, cooldownMs: 2200 });
        else if (kind === 'buy' || kind === 'build') playMemePool('money', { speakerId: announcer, cooldownMs: 2200 });
        play(SOUND[kind], { speakerId: announcer });
      });
    };
    // khớp tên dài trước ("An 2" trước "An") và phải theo sau bởi khoảng trắng để tránh trùng tiền tố
    const sortedIds = Object.keys(g.names).sort((a, b) => (g.names[b]?.length ?? 0) - (g.names[a]?.length ?? 0));
    const idOfName = (text: string) => sortedIds.find((id) => {
      const name = g.names[id];
      return !!name && (text === name || text.startsWith(`${name} `) || text.startsWith(`${name},`));
    });
    const parseXu = (s: string): number | null => {
      const m = s.match(/([\d.]+)\s*\$/);
      if (!m) return null;
      const n = Number(m[1].replace(/\./g, ''));
      return Number.isFinite(n) ? n : null;
    };
    const cur = g.currentPlayerId ?? '';
    // tiền Xuất phát mỗi người vừa nhận (số thay đổi theo cả bàn nên đọc từ nhật ký)
    const startGains: Record<string, number> = {};
    for (const l of newLogs) {
      if (l.kind !== 'start') continue;
      const id = idOfName(l.text) ?? cur;
      startGains[id] = (startGains[id] ?? 0) + (parseXu(l.text) ?? 0);
    }
    // đất & nhà
    for (let i = 0; i < TYPHU_BOARD.length; i++) {
      const owner = g.owners[i];
      const houses = g.houses[i] ?? 0;
      const cell = TYPHU_BOARD[i];
      if (owner && prevOwnersRef.current[i] !== owner && !bankruptNow) {
        adds.push({ k: 'stamp', id: seqId(), at: t0, cell: i, text: 'Đã mua', color: colorOf(owner) });
        const price = isTyPhuProperty(cell) ? cell.price : 0;
        // thông báo mua to chỉ hiện cho chính người mua; người khác chỉ thấy dấu "Đã mua" trên ô
        if (owner === me) announce('buy', t0, {
          title: cell.name, sub: `${nameOf(owner)} · ${fmt(price)}$`, amount: price, portrait: portraitUriOf(owner), color: colorOf(owner), icon: ICON_BY_CELL[i],
        });
        else playMemePool('money', { speakerId: owner, cooldownMs: 3200 });
      } else if (owner && houses > (prevHousesRef.current[i] ?? 0)) {
        const station = cell.kind === 'station';
        if (station) adds.push({ k: 'stamp', id: seqId(), at: t0, cell: i, text: '★'.repeat(houses), color: colorOf(owner) });
        else adds.push({ k: 'build', id: seqId(), at: t0, cell: i, level: houses });
        if (owner === me) announce('build', t0, {
          title: station ? `Ga lên ${houses} sao` : houses >= TYPHU_MAX_HOUSES ? 'Lên khách sạn' : `Xây nhà cấp ${houses}`, sub: `${nameOf(owner)} · ${cell.name}`, level: station ? undefined : houses, color: colorOf(owner),
        });
        else playMemePool('money', { speakerId: owner, cooldownMs: 3200 });
      }
      prevOwnersRef.current[i] = owner ?? '';
      prevHousesRef.current[i] = houses;
    }
    for (const l of newLogs) {
      const who = idOfName(l.text) ?? cur;
      const mine = who === me;
      if (l.kind === 'rent') {
        const payer = who;
        const taker = sortedIds.find((id) => l.text.endsWith(` cho ${g.names[id]}`))
          ?? Object.keys(deltas).find((id) => id !== payer && deltas[id] > 0);
        const amount = parseXu(l.text) ?? (taker ? Math.abs(deltas[taker] ?? 0) : 0);
        const delay = msUntilArrive();
        if (payer && taker && amount > 0) {
          consumed.add(payer); consumed.add(taker);
          adds.push({ k: 'rent', id: seqId(), at: t0 + delay, from: wealthRectOf(payer), to: wealthRectOf(taker), fromId: payer, toId: taker, amount });
          const cellName = TYPHU_BOARD[g.pos[payer]]?.name ?? '';
          // tiền thuê, tiền thăm nuôi người ở tù, hay tiền đền (thẻ Đâm xe sang)
          const what = l.text.includes('thăm nuôi') ? 'tiền thăm nuôi' : l.text.includes('thua kiện') ? 'tiền bồi thường' : l.text.includes(' đền ') ? 'tiền đền xe' : `tiền thuê ${cellName}`;
          if (taker === me) {
            announce('reward', t0 + delay, { title: `${nameOf(payer)} gửi ${what}`, amount, portrait: portraitUriOf(taker), color: colorOf(taker) });
          } else if (payer === me) {
            announce('loss', t0 + delay, { title: `Bạn trả ${what}`, sub: `cho ${nameOf(taker)}`, amount: -amount, portrait: portraitUriOf(payer), color: colorOf(payer) });
          }
        }
      } else if (l.kind === 'start') {
        const reach = t0 + msUntilReach(0);
        adds.push({ k: 'start', id: seqId(), at: reach, amount: parseXu(l.text) ?? 0 });
        if (mine) {
          announce('reward', reach, { title: 'Qua Xuất phát', amount: parseXu(l.text) ?? undefined, portrait: portraitUriOf(who), color: colorOf(who) });
        }
      } else if (l.kind === 'card') {
        const text = g.card?.text ?? l.text;
        // thẻ vé ra tù: nhận vé chứ không nhận tiền
        const parsed = /vé ra tù/i.test(text) ? 0 : parseXu(text) ?? 0;
        const netWho = (deltas[who] ?? 0) - (startGains[who] ?? 0);
        // Cơ hội luôn tốt, Rủi ro luôn xấu: biết ngay từ loại thẻ
        const good = g.card?.good ?? netWho > 0;
        const cardDelta = netWho !== 0 ? netWho : good ? parsed : -parsed;
        // thẻ nằm trên bàn đủ lâu để đọc (thẻ dài lâu hơn), đọc xong mới bật số tiền to
        const cardShownAt = t0 + (movement?.kind === 'card' || movement?.kind === 'fly' ? 0 : msUntilArrive());
        const cardAt = cardShownAt + Math.max(Math.round(450 / speed), typhuCardReadMs(text, speed) - Math.round(300 / speed));
        // ô đặc biệt (Tài Xỉu, Ngân hàng, Lễ hội) gửi kèm tiêu đề riêng
        const special = g.card?.title;
        if (mine) {
          // chữ thẻ đã hiện trên lá bài: thông báo chỉ còn tiêu đề + số tiền (không có tiền thì thôi)
          if (good && cardDelta > 0) announce('reward', cardAt, { title: special ?? 'Thẻ Cơ hội', amount: cardDelta, portrait: portraitUriOf(who), color: colorOf(who) });
          else if (!good && cardDelta < 0) announce('loss', cardAt, { title: special ?? 'Thẻ Rủi ro', amount: cardDelta, portrait: portraitUriOf(who), color: colorOf(who) });
        } else if (/mỗi người/i.test(text) && (deltas[me] ?? 0) !== 0) {
          const myDelta = deltas[me];
          if (myDelta > 0) announce('reward', cardAt, { title: /trà sữa/i.test(text) ? `${nameOf(who)} khao trà sữa` : `${nameOf(who)} mừng cưới`, sub: text, amount: myDelta, portrait: portraitUriOf(me), color: colorOf(me) });
          else if (myDelta < 0) announce('loss', cardAt, { title: /giám khảo/i.test(text) ? `Bồi dưỡng giám khảo ${nameOf(who)}` : `Mừng sinh nhật ${nameOf(who)}`, sub: text, amount: myDelta, portrait: portraitUriOf(me), color: colorOf(me) });
        }
      } else if (l.kind === 'tax') {
        const amount = -(parseXu(l.text) ?? Math.abs(deltas[who] ?? 0));
        if (mine) {
          // phí đi ngang Trạm BOT báo lúc quân đi qua trạm, không phải lúc tới ô dừng
          const toll = l.text.includes('Trạm BOT');
          const passing = toll && l.text.includes(' qua ');
          const tollCell = TYPHU_BOARD.findIndex((c) => c.kind === 'toll');
          announce('loss', t0 + (passing ? msUntilReach(tollCell) : msUntilArrive()), {
            title: toll ? 'Trạm BOT' : TYPHU_BOARD[g.pos[who] ?? 0]?.name ?? 'Thuế',
            sub: passing ? 'Phí đi ngang trạm' : toll ? 'Đứng chắn trạm, bị phạt' : 'Nộp cho ngân hàng',
            amount, portrait: portraitUriOf(who), color: colorOf(who),
          });
        }
      } else if (l.kind === 'jail' && l.text.includes('vào tù')) {
        const delay = msUntilArrive();
        adds.push({ k: 'jail', id: seqId(), at: t0 + delay, cell: TYPHU_JAIL });
        later(delay, () => {
          playMemePool('eliminated', { speakerId: who, cooldownMs: 1600 });
          play('siren', { speakerId: who });
        });
        feed(l.text, 'bad');
        if (mine) {
          announce('loss', t0 + delay, { title: 'Vào tù', sub: l.text.replace(`${g.names[who] ?? ''} `, ''), portrait: portraitUriOf(who), color: colorOf(who) });
          shake();
        }
      } else if (l.kind === 'jail' && l.text.includes('ra tù')) {
        playMemePool('relief', { speakerId: who, cooldownMs: 1800 });
      } else if (l.kind === 'bankrupt') {
        const delay = msUntilArrive();
        adds.push({ k: 'bankrupt', id: seqId(), at: t0 + delay, name: nameOf(who) });
        const creditorMe = !!g.names[me] && l.text.includes(`(chủ nợ: ${g.names[me]})`);
        if (mine || creditorMe) {
          announce('bankrupt', t0 + delay, { title: l.text, portrait: portraitUriOf(who), color: colorOf(who) }, who);
        } else {
          later(delay, () => {
            playMemePool('broke', { speakerId: who, cooldownMs: 1800 });
            play('boom', { speakerId: who });
          });
        }
        feed(l.text, 'bad');
      } else if (l.kind === 'ghost') {
        feed(l.text, 'info');
      }
    }
    // bị hồn ma ám: nạn nhân thấy thông báo to
    const h = g.haunt;
    if (h && h.id !== lastHauntRef.current) {
      lastHauntRef.current = h.id;
      if (h.target === me) {
        const at = h.cell !== undefined ? TYPHU_BOARD[h.cell]?.name ?? '' : '';
        announce('loss', t0, {
          title: `${nameOf(h.by)} hiện hồn ám bạn`,
          sub: h.kind === 'steal' ? 'Giật tiền mặt' : h.kind === 'pull' ? `Bị kéo lùi về ${at}` : `Cúp điện ${at}, tạm hết thu thuê`,
          amount: h.amount ? -h.amount : undefined, portrait: portraitUriOf(h.by), color: colorOf(h.by),
        });
      }
    }
    // người chơi chửi thề khi mất tiền, sướng rơn khi được tiền
    // chỉ phản ứng khi mất/được tiền vì dừng ô, bị thu tiền thuê, thẻ, thuế; tự mua đất / xây nhà / nộp tiền ra tù thì không
    const spenders = new Set(
      newLogs
        .filter((l) => l.kind === 'buy' || l.kind === 'build' || (l.kind === 'jail' && (l.text.includes('để ra tù') || l.text.includes('mua vé ra tù'))))
        .map((l) => idOfName(l.text))
        .filter(Boolean),
    );
    const liquidated = new Set(
      newLogs
        .filter((l) => l.kind === 'info' && l.text.includes('bán '))
        .map((l) => idOfName(l.text))
        .filter(Boolean),
    );
    const ids = Object.keys(deltas).filter((id) => !spenders.has(id));
    if (ids.length) {
      // nói sau khi thông báo to của sự kiện này tắt
      const start = anns.length && !reducedMotion ? Math.max(t0, lastAnnEnd.current - 250) : t0;
      const picked: Record<string, Reaction> = {};
      for (const id of ids) {
        const isLoss = deltas[id] < 0 || liquidated.has(id);
        const lines = isLoss ? REACT_LOSS : REACT_GAIN;
        picked[id] = { text: lines[(seqId() * 7 + Math.abs(deltas[id])) % lines.length], kind: isLoss ? 'loss' : 'gain', from: start, until: start + Math.round(2200 / speed) };
      }
      setReacts((o) => ({ ...o, ...picked }));
    }
    if (anns.length && !reducedMotion) setAnnounces((old) => [...old.filter((x) => x.end > t0), ...anns]);
    for (const [id, delta] of Object.entries(deltas)) {
      if (consumed.has(id)) continue;
      adds.push({ k: 'float', id: seqId(), at: t0 + msUntilArrive(), at2: wealthRectOf(id), who: id, delta });
    }
    if (g.card && g.card.id !== (cardFx?.id ?? 0)) {
      const kindCell = TYPHU_BOARD[movement?.kind === 'card' || movement?.kind === 'fly' ? movement.from : g.pos[g.currentPlayerId ?? ''] ?? 0];
      const delay = movement?.kind === 'card' || movement?.kind === 'fly' ? 0 : msUntilArrive();
      const risky = g.card.good === false || (g.card.good === undefined && kindCell?.kind === 'community');
      const specialKind = g.card.title === 'Tài Xỉu' ? 'casino' : g.card.title === 'Ngân hàng' ? 'bank' : g.card.title === 'Lễ hội' ? 'festival' : g.card.title === 'Tòa án' ? 'court' : null;
      const specialCell = specialKind ? TYPHU_BOARD.findIndex((c) => c.kind === specialKind) : -1;
      setCardFx({
        id: g.card.id, text: g.card.text, title: g.card.title ?? (risky ? 'Rủi ro' : 'Cơ hội'), at: t0 + delay, good: !risky,
        icon: g.card.title === 'Bão giá' ? iconUri('1f4b8') : specialCell >= 0 ? ICON_BY_CELL[specialCell] : undefined,
      });
      later(delay, () => {
        playMemePool('twist', { speakerId: g.currentPlayerId, cooldownMs: 2200 });
        play('flip', { speakerId: g.currentPlayerId });
      });
    }
    if (adds.length && !reducedMotion) setFx((old) => [...old.filter((f) => fxEnd(f) > t0), ...adds]);
    setNow(t0);
  });
  useOnChange(g.rollId, () => {
    setNow(clockNow());
    play('dice', { speakerId: g.currentPlayerId });
  });
  useOnChange(myTurn && g.step === 'roll', (turnNow) => {
    if (turnNow) {
      play('turn', { speakerId: me });
      vibrate();
    }
  });

  const act = async (a: Parameters<Game['act']>[0]) => {
    if (moving) return false;
    const r = await game.act(a);
    if (!r.ok) {
      setError(actionText[r.reason]);
      playMemePool('wrong', { speakerId: me, cooldownMs: 1200 });
      play('error', { speakerId: me });
    } else {
      setError(null);
      if (a.type === 'sell') playMemePool('money', { speakerId: me, cooldownMs: 1800 });
      else if (a.type === 'buyout') playMemePool('troll', { speakerId: me, cooldownMs: 1400 });
      else if (a.type === 'useTicket' || a.type === 'payJail') playMemePool('relief', { speakerId: me, cooldownMs: 1800 });
    }
    return r.ok;
  };

  const ownsGroup = (id: string, i: number) => {
    const c = TYPHU_BOARD[i];
    return c.kind === 'land' && groupCells(c.group).every((x) => g.owners[x] === id);
  };
  /** được nâng cấp ô này (có thể phải tự bán bớt nhà đất khác trước cho đủ tiền mặt) */
  const canBuild = (i: number) => (
    !moving && myTurn && g.step === 'upgrade' && g.pendingBuy === i && g.owners[i] === me &&
    (g.houses[i] ?? 0) < maxLevelOf(i) &&
    (g.cash[me] ?? 0) + liquidValueOf(me, g.owners, g.houses, i) >= upgradeCostOf(i)
  );
  const canSellCell = (i: number) => {
    const c = TYPHU_BOARD[i];
    return (
      !moving && myTurn && (g.step === 'roll' || g.step === 'buy' || g.step === 'upgrade' || g.step === 'manage' || g.step === 'debt') &&
      isTyPhuProperty(c) && g.owners[i] === me && !(g.step === 'upgrade' && g.pendingBuy === i)
    );
  };


  const pending = g.pendingBuy !== null ? TYPHU_BOARD[g.pendingBuy] : null;

  // ---- bán tài sản từng lô ----
  // sang lượt / bước khác thì đóng bảng bán tự mở
  const turnKey = `${g.currentPlayerId}|${g.step}`;
  if (turnKey !== sellKey) {
    setSellKey(turnKey);
    if (sellOpen) setSellOpen(false);
    if (sellFocus !== null) setSellFocus(null);
    if (portalFocus !== null) setPortalFocus(null);
  }
  const myCash = g.cash[me] ?? 0;
  const sellList = TYPHU_BOARD.flatMap((_, i) => (canSellCell(i) ? [i] : []));
  const sellMode = !moving && myTurn && sellList.length > 0 && (g.step === 'debt' || sellOpen);
  // ô đang hỏi bán: lần đầu là ô gợi ý (rẻ nhất), bán hết lô đó thì nhảy sang lô kế tiếp theo vòng bàn
  const firstPick = g.step === 'debt' && g.debt ? suggestSales(me, g.debt.amount, myCash, g.owners, g.houses)[0]?.cell : undefined;
  const focusCell = !sellMode ? null
    : sellFocus === null ? (firstPick !== undefined && sellList.includes(firstPick) ? firstPick : sellList[0])
    : sellList.includes(sellFocus) ? sellFocus
    : sellList.find((i) => i > sellFocus) ?? sellList[0];
  // Cổng dịch chuyển: chọn chỗ đáp ngay trên bàn; lần đầu chiếu sáng ô có lợi nhất
  const portalCells = !moving && myTurn && g.step === 'portal' && g.portal && g.portal.cells.length > 0 ? g.portal.cells : null;
  const portalCell = !portalCells ? null
    : portalFocus !== null && portalCells.includes(portalFocus) ? portalFocus
    : portalCells.reduce((best, i) => (portalRowOf(g, me, i).rank > portalRowOf(g, me, best).rank ? i : best), portalCells[0]);
  // không ghi ref lúc render (luật React): đổi việc của onPress trong effect, chỉ khi danh sách ô đổi
  const portalKey = portalCells ? portalCells.join(',') : '';
  useEffect(() => {
    const cells = portalKey ? portalKey.split(',').map(Number) : null;
    cellPressRef.current = cells
      ? (i) => { if (cells.includes(i)) { play('pop'); setPortalFocus(i); } }
      : setDetail;
  }, [portalKey]);
  const sellNeed = g.step === 'debt' && g.debt ? g.debt.amount - myCash
    : g.step === 'buy' && pending && isTyPhuProperty(pending) ? pending.price - myCash
    : g.step === 'upgrade' && g.pendingBuy !== null ? upgradeCostOf(g.pendingBuy) - myCash
    : g.step === 'buyout' && g.buyoutOffer ? g.buyoutOffer.price - myCash
    : null;
  const curName = g.currentPlayerId ? nameOf(g.currentPlayerId) : '';
  const status = diceAnimating ? `${g.currentPlayerId ? nameOf(g.currentPlayerId) : 'Người chơi'} đang đổ xúc xắc…`
    : moving ? `${nameOf(movement!.playerId)} đang di chuyển từng ô…`
    : auto && g.currentPlayerId === me ? '🤖 Máy đang chơi hộ bạn…' : myTurn
    ? g.step === 'roll'
      ? inJail
        ? `Bạn đang ở tù: trả ${fmt(jailFine(myCash))}$ / dùng vé để đổ, hoặc ở lại`
        : 'Tới lượt bạn, đổ xúc xắc'
      : g.step === 'buy'
        ? pending && isTyPhuProperty(pending) ? `Mua ${pending.name} giá ${fmt(pending.price)}$` : 'Mua miếng đất này'
        : g.step === 'upgrade'
          ? pending?.kind === 'station' ? 'Nâng sao cho nhà ga của bạn' : 'Nâng cấp nhà ở đất của bạn'
          : g.step === 'buyout' && g.buyoutOffer
            ? `Thâu tóm ${TYPHU_BOARD[g.buyoutOffer.cell].name} với giá ${fmt(g.buyoutOffer.price)}$`
          : g.step === 'debt' && g.debt
            ? `Thiếu ${fmt(Math.max(0, g.debt.amount - (g.cash[me] ?? 0)))}$: chọn lô để bán`
          : g.step === 'casino'
            ? 'Sòng bạc: cược Tài hay Xỉu?'
          : g.step === 'festival'
            ? 'Lễ hội: chọn đất để mở lễ hội (thuê x2)'
          : g.step === 'pick'
            ? g.pick?.mode === 'hotel' ? 'Thần tài: chọn đất nâng lên khách sạn' : g.pick?.mode === 'grab' ? 'Thu mua: chọn đất đối thủ để mua lại' : 'Xe ủi: chọn nhà đối thủ để san phẳng'
          : g.step === 'court'
            ? 'Tòa án: chọn người để kiện'
          : g.step === 'portal'
            ? 'Cổng dịch chuyển: chạm ô trên bàn để chọn chỗ đáp'
            : 'Chờ chút…'
    : g.step === 'debt' ? `${curName} thiếu tiền, đang bán nhà đất…`
    : g.step === 'buyout' ? `${curName} đang cân nhắc thâu tóm đất`
    : g.step === 'casino' ? `${curName} đang cân kèo Tài Xỉu 🎲`
    : g.step === 'festival' ? `${curName} đang chọn chỗ mở lễ hội 🎆`
    : g.step === 'court' ? `${curName} đang chọn người để kiện ⚖️`
    : g.step === 'portal' ? `${curName} đang chọn chỗ dịch chuyển 🌀`
    : g.step === 'pick' ? (g.pick?.mode === 'hotel' ? `${curName} được Thần tài chọn đất xây khách sạn 🏨` : g.pick?.mode === 'grab' ? `${curName} đang chọn đất để thu mua cưỡng chế 🏠` : `${curName} đang lái xe ủi tìm nhà để san 🚜`)
    : g.step === 'roll' && g.currentPlayerId && g.currentPlayerId in g.jail ? `${curName} đang ở tù`
    : g.step === 'roll' && g.extraRoll ? `${curName} đổ đôi, được tung tiếp` : `Lượt của ${curName}`;

  const d = detail !== null ? TYPHU_BOARD[detail] : null;
  const myStart = startBonusFor(g, me);
  const landscape = true;
  const buyable = !moving && myTurn && g.step === 'buy' && pending && isTyPhuProperty(pending) ? pending : null;

  const activeAnn = reducedMotion ? null : announces.find((x) => now >= x.start && now < x.end) ?? null;

  // thẻ tài sản nháy xanh/đỏ khi vừa nhận/mất tiền
  const flash: Record<string, 'gain' | 'loss'> = {};
  for (const f of fx) {
    if (now < f.at || now > f.at + 1100) continue;
    if (f.k === 'rent') { flash[f.fromId] = 'loss'; flash[f.toId] = 'gain'; }
    if (f.k === 'float') flash[f.who] = f.delta > 0 ? 'gain' : 'loss';
  }

  // quân cờ: chia chỗ khi nhiều người chung một ô (hỗ trợ tối đa 6 người)
  const alive = g.order.filter((id) => !g.bankrupt.includes(id));
  const moveStates = Object.fromEntries(alive.map((id) => [id, tokenMoveState(id)]));
  const isParticipant = g.order.includes(me);
  const canChangeSpeed = isParticipant && !g.bankrupt.includes(me);
  const offsetsFor = (n: number, size: number, cellW: number, sideWide = false, rowLeft = false): [number, number][] => {
    // ô trên/dưới: quân chung ô xếp thành hàng ngang từ góc trái, chồng nhẹ lên nhau
    if (rowLeft && n <= 4) {
      const step = Math.min(size * 0.55, Math.max(4, (cellW - size - 6) / Math.max(1, n - 1)));
      return Array.from({ length: n }, (_, i): [number, number] => [i * step, 0]);
    }
    // ô hai bên bàn (rộng, thấp): quân cờ nằm sát mép ngoài, xếp dọc để không đè lên tên đất
    if (sideWide && n <= 4) {
      const vy = Math.min(size * 0.42, 22);
      if (n === 1) return [[0, 0]];
      if (n === 2) return [[0, -vy], [0, vy]];
      if (n === 3) return [[0, -vy], [0, vy], [size * 0.6, 0]];
      return [[0, -vy], [0, vy], [size * 0.6, -vy], [size * 0.6, vy]];
    }
    const dx = Math.min(size * 0.5, cellW * 0.32);
    const dy = size * 0.3;
    if (n === 1) return [[0, 0]];
    if (n === 2) return [[-dx, 0], [dx, 0]];
    if (n === 3) return [[-dx, -dy], [dx, -dy], [0, dy]];
    if (n === 4) return [[-dx, -dy], [dx, -dy], [-dx, dy], [dx, dy]];
    const dx3 = Math.min(size * 0.56, cellW * 0.36);
    if (n === 5) return [[-dx3, -dy], [0, -dy], [dx3, -dy], [-dx * 0.7, dy], [dx * 0.7, dy]];
    return [[-dx3, -dy], [0, -dy], [dx3, -dy], [-dx3, dy], [0, dy], [dx3, dy]];
  };

  return (
    <Shell
      wide
      fullscreen
      hideStrip
      bare
      overlay={activeAnn ? <TyPhuAnnounce a={activeAnn} now={now} W={width} H={height} /> : undefined}
      scroll={false}
      game={game}
      room={room}
      strip={{
        order: g.order,
        active: g.currentPlayerId,
        dim: (p) => g.bankrupt.includes(p.id),
        ring: (p) => (g.order.includes(p.id) ? colorOf(p.id) : undefined),
        sub: (p) =>
          g.bankrupt.includes(p.id) ? 'phá sản' : p.id in g.cash ? `${fmt(g.cash[p.id])}$${p.id in g.jail ? ' (tù)' : ''}` : undefined,
      }}
    >
      <View
        style={styles.stageWrap}
        onLayout={(e) => {
          const { width: lw, height: lh } = e.nativeEvent.layout;
          if (lw > 0 && lh > 0) setStageSize({ w: Math.floor(lw), h: Math.floor(lh) });
        }}
      >
        <View
          style={[
            styles.board,
            { width: boardW, height: boardH },
            viewMode === 'tilt' && { transform: [{ perspective: TILT_PERSP }, { translateY: tilt.dy }, { rotateX: `${tiltDeg}deg` }] },
          ]}
        >
          {/* 40 ô (memo: chỉ vẽ lại khi ô đó đổi) */}
          {TYPHU_BOARD.map((_, i) => {
            const owner = g.owners[i];
            const r = geo.rect[i];
            return (
              <TyPhuCell
                key={i}
                index={i}
                x={r.x}
                y={r.y}
                w={r.w}
                h={r.h}
                side={geo.side[i]}
                ownerName={owner ? nameOf(owner) : null}
                ownerHex={owner ? colorOf(owner) : null}
                ownerLight={owner ? lightColorOf(owner) : null}
                ownerPortrait={owner ? portraitUriOf(owner) : null}
                houses={g.houses[i] ?? 0}
                here={g.pendingBuy === i}
                isTrail={activeMovementState?.trail.has(i) ?? false}
                isStepTarget={activeMovementState?.stepCell === i}
                onPress={onCellPress}
                boost={viewMode === 'tilt' && geo.side[i] === 'bottom' ? 1.3 : 1}
                layoutKey={layoutKey}
                rentTxt={rentLabelOf(g, i, me)}
                rentMine={!!g.owners[i] && g.owners[i] === me}
                startTxt={i === 0 && myStart !== null ? compactMoney(myStart) : null}
                airportDestName={
                  TYPHU_BOARD[i].kind === 'airport' && g.airportDest !== undefined && TYPHU_BOARD[g.airportDest]
                    ? TYPHU_BOARD[g.airportDest].name.replace(/^Ga\s+/i, '')
                    : null
                }
              />
            );
          })}

          {/* Đánh dấu ô thành phố đang mở Lễ Hội Du Lịch x2 */}
          {g.mode === 'chaos_festival' && g.festivalCell !== null && g.festivalCell !== undefined && geo.rect[g.festivalCell] && (
            <View
              pointerEvents="none"
              testID="typhu-festival-marker"
              style={{
                position: 'absolute',
                left: geo.rect[g.festivalCell].x - 2,
                top: geo.rect[g.festivalCell].y - 2,
                width: geo.rect[g.festivalCell].w + 4,
                height: geo.rect[g.festivalCell].h + 4,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: C.lotus,
                backgroundColor: 'rgba(190, 24, 93, 0.14)',
                alignItems: 'center',
                justifyContent: 'flex-end',
                zIndex: 18,
              }}
            >
              <View style={{ backgroundColor: C.lotus, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, marginBottom: 1 }}>
                <T style={{ fontSize: 8.5, fontWeight: '600', color: '#FFFFFF', fontVariant: ['tabular-nums'] }}>×2</T>
              </View>
            </View>
          )}

          {/* Đánh dấu ô người chơi đang mở Lễ hội (thuê x2) */}
          {g.hostCell !== null && g.hostCell !== undefined && geo.rect[g.hostCell] && (
            <View
              pointerEvents="none"
              testID="typhu-host-marker"
              style={{
                position: 'absolute',
                left: geo.rect[g.hostCell].x - 2,
                top: geo.rect[g.hostCell].y - 2,
                width: geo.rect[g.hostCell].w + 4,
                height: geo.rect[g.hostCell].h + 4,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: '#7C3AED',
                backgroundColor: 'rgba(124, 58, 237, 0.12)',
                alignItems: 'flex-end',
                justifyContent: 'flex-start',
                zIndex: 18,
              }}
            >
              <View style={{ backgroundColor: '#7C3AED', borderRadius: 4, paddingHorizontal: 3, paddingVertical: 0.5, margin: 1 }}>
                <T style={{ fontSize: 8.5, fontWeight: '600', color: '#FFFFFF', fontVariant: ['tabular-nums'] }}>🎆×2</T>
              </View>
            </View>
          )}

          {/* Đánh dấu ô đang bị hồn ma cúp điện (không thu được thuê) */}
          {(g.blackouts ?? []).map((i) => geo.rect[i] && (
            <View
              key={`dark-${i}`}
              pointerEvents="none"
              testID={`typhu-blackout-${i}`}
              style={{
                position: 'absolute', left: geo.rect[i].x, top: geo.rect[i].y, width: geo.rect[i].w, height: geo.rect[i].h, borderRadius: 6,
                backgroundColor: 'rgba(17, 12, 34, 0.5)', alignItems: 'center', justifyContent: 'center', zIndex: 17,
              }}
            >
              <Image source={{ uri: iconUri('1f47b') }} style={{ width: 20, height: 20 }} />
            </View>
          ))}

          {/* TRUNG TÂM: người đang chơi, xúc xắc, nút, tài sản, đất của tôi, diễn biến */}
          <View style={[styles.center, { left: geo.center.x + 1.5, top: geo.center.y + 1.5, width: geo.center.w - 3, height: geo.center.h - 3 }]}>
            <View style={{ position: 'absolute', left: 3, top: 3, width: (geo.center.w - 9) / k, height: (geo.center.h - 9) / k, transform: [{ scale: k }], transformOrigin: '0px 0px' }}>
              <TyPhuCenter
                layout={layout}
                size={{ w: cw / k, h: chh / k }}
                g={g}
                me={me}
                now={now}
                nameOf={nameOf}
                colorOf={colorOf}
                lightColorOf={lightColorOf}
                portraitUriOf={portraitUriOf}
                status={status}
                myTurn={myTurn}
                moving={moving}
                inJail={inJail}
                buyable={buyable ? { name: buyable.name, price: buyable.price } : null}
                left={left}
                paused={g.step === 'wait' || moving || diceAnimating}
                dice={{ phase: dicePhase, animating: diceAnimating, elapsed: rollElapsed }}
                playback={playback}
                clockOffset={game.clockOffset}
                onThrow={(impulse) => void act({ type: 'roll', impulse })}
                flash={flash}
                reacts={reacts}
                card={cardFx}
                reducedMotion={reducedMotion}
                error={error}
                isHost={isHost}
                onEnd={() => setEnding(true)}
                onAct={(a) => { void act({ type: a }); }}
                speed={speed}
                onRules={() => setRulesOpen(true)}
                viewLabel={TYPHU_VIEW_LABEL[viewMode]}
                onView={cycleView}
                onPoke={g.order.filter((id) => id !== me && room.players.some((x) => x.id === id)).length > 0 ? () => setPokeOpen(true) : undefined}
                onSpeed={canChangeSpeed ? () => { const next = speedRef.current >= 3 ? 1 : speedRef.current + 1; speedRef.current = next; void act({ type: 'speed', value: next }); } : undefined}
                onCell={setDetail}
                autoIds={autoIds}
                onAuto={game.user?.admin && isParticipant ? () => { void game.setAuto(!auto).then((err) => { if (err) setError(err); }); } : undefined}
                ghost={!auto && g.bankrupt.includes(me) ? { onHaunt: canHaunt ? () => setHauntOpen(true) : undefined } : null}
                onPlayer={(id) => { if (isParticipant && id !== me) setThrowAt(id); }}
              />
            </View>
          </View>

          {/* quân cờ */}
          {alive.map((id) => {
            const st = moveStates[id];
            const here = st.visualCell >= 0 ? alive.filter((o) => moveStates[o].visualCell === st.visualCell) : [id];
            const stacked = !st.active && here.length > 1;
            const size = pawnBase * (stacked ? (here.length > 4 ? 0.76 : 0.84) : 1);
            const cellRect = geo.rect[st.visualCell >= 0 ? st.visualCell : g.pos[id]];
            const off = stacked ? offsetsFor(Math.min(6, here.length), size, cellRect.w, (geo.side[st.visualCell >= 0 ? st.visualCell : g.pos[id]] === 'left' || geo.side[st.visualCell >= 0 ? st.visualCell : g.pos[id]] === 'right'), geo.side[st.visualCell >= 0 ? st.visualCell : g.pos[id]] === 'top' || geo.side[st.visualCell >= 0 ? st.visualCell : g.pos[id]] === 'bottom')[Math.min(5, here.indexOf(id))] : [0, 0];
            return (
              <Pawn
                key={id}
                testID={`token-${id}`}
                label={`${nameOf(id)}, ô ${g.pos[id] + 1}`}
                uri={portraitUriOf(id)}
                color={colorOf(id)}
                light={lightColorOf(id)}
                x={st.x + off[0]}
                y={st.y + off[1]}
                size={size}
                hop={st.hop}
                active={id === g.currentPlayerId}
                moving={st.active}
              />
            );
          })}

          <TyPhuFxLayer fx={reducedMotion ? [] : fx} now={now} cells={geo.rect} W={boardW} H={boardH} center={geo.center} />

          {/* đang bán tài sản: tối cả bàn, chỉ sáng ô đang hỏi bán */}
          {focusCell !== null && !activeAnn && detail === null && (
            <SellSpotlight rect={geo.rect[focusCell]} W={boardW - 4} H={boardH - 4} />
          )}
          {/* Cổng dịch chuyển: tối cả bàn, chỉ sáng ô đang chọn để đáp */}
          {portalCell !== null && !activeAnn && detail === null && (
            <SellSpotlight rect={geo.rect[portalCell]} W={boardW - 4} H={boardH - 4} testID="portal-focus" color="#22D3EE" />
          )}
        </View>

        {/* bán tài sản từng lô: bảng nhỏ nằm giữa bàn (không che ô đang hỏi bán) */}
        {focusCell !== null && !activeAnn && detail === null ? (
          <SellPicker
            g={g}
            me={me}
            cell={focusCell}
            list={sellList}
            need={sellNeed}
            debt={g.step === 'debt'}
            total={myCash + liquidValueOf(me, g.owners, g.houses)}
            onFocus={setSellFocus}
            onSell={(opt) => { setSellFocus(focusCell); void act({ type: 'sell', cell: focusCell, ...opt }); }}
            onClose={g.step === 'debt' ? undefined : () => setSellOpen(false)}
          />
        ) : portalCell !== null && portalCells && !activeAnn && detail === null ? (
          <PortalPicker g={g} me={me} cell={portalCell} list={portalCells} onFocus={setPortalFocus} onAct={(a) => void act(a)} />
        ) : myTurn && !moving && !activeAnn && detail === null && (g.step === 'buy' || g.step === 'upgrade' || g.step === 'buyout' || g.step === 'casino' || g.step === 'festival' || g.step === 'pick' || g.step === 'court' || (g.step === 'roll' && inJail)) && (
          /* bảng thông tin nổi khi tới ô mua được, được nâng cấp, đang ở tù, rút được vé ra tù (không nghiêng theo bàn) */
          <DecisionCard
            onPoke={g.order.filter((id) => id !== me && room.players.some((x) => x.id === id)).length > 0 ? () => setPokeOpen(true) : undefined}
            g={g}
            me={me}
            canBuild={canBuild}
            faceOf={portraitUriOf}
            colorOf={colorOf}
            onAct={(a) => void act(a)}
            onOpenSell={sellList.length ? () => { setSellFocus(null); setSellOpen(true); } : undefined}
          />
        )}
      </View>

      {d && detail !== null && (
        <Sheet title={d.name} onClose={() => setDetail(null)}>
          <View style={landscape ? styles.detailRow : undefined}>
            {TYPHU_PHOTOS[d.name] && (
              <Image
                source={{ uri: TYPHU_PHOTOS[d.name] }}
                style={[styles.detailPhoto, landscape ? styles.detailPhotoSide : styles.detailPhotoTop]}
                resizeMode="cover"
              />
            )}
            <View style={[{ gap: 8 }, landscape && { flex: 1 }]}>
              <View style={styles.detailIconRow}>
                <Image source={{ uri: ICON_BY_CELL[detail] }} style={styles.detailIcon} />
                <T style={styles.detailKind}>{d.kind === 'land' ? 'Địa danh' : d.kind === 'station' ? 'Nhà ga' : d.kind === 'court' ? 'Tòa án (kiện nhau)' : d.kind === 'portal' ? 'Cổng dịch chuyển' : d.kind === 'tax' ? 'Thuế' : d.kind === 'chance' ? 'Cơ hội (thẻ tốt)' : d.kind === 'community' ? 'Rủi ro (thẻ xấu)' : d.kind === 'airport' ? 'Sân bay' : d.kind === 'casino' ? 'Sòng bạc (Tài Xỉu)' : d.kind === 'festival' ? 'Lễ hội (thuê x2)' : d.kind === 'bank' ? 'Ngân hàng (lãi tiền mặt)' : d.kind === 'toll' ? 'Trạm thu phí' : 'Ô đặc biệt'}</T>
              </View>
          {d.kind === 'land' ? (
            <View style={{ gap: 8 }}>
              <View style={[styles.detailBand, { backgroundColor: TYPHU_GROUPS[d.group].color }]}>
                <T style={styles.detailGroup}>{TYPHU_GROUPS[d.group].name}</T>
              </View>
              <T style={{ fontVariant: ['tabular-nums'] }}>
                Giá đất: <T style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>{fmt(d.price)}$</T>, xây mỗi nhà {fmt(upgradeCostOf(detail))}$. Bán lại: đất và từng nhà đều được {Math.round(TYPHU_SELL_RATE * 100)}% giá mua.
              </T>
              <T>
                Chủ: <T style={{ fontWeight: '600' }}>{g.owners[detail] ? nameOf(g.owners[detail]) : 'chưa có'}</T>
                {g.houses[detail] ? `, ${g.houses[detail] === TYPHU_MAX_HOUSES ? 'có khách sạn' : `nhà cấp ${g.houses[detail]}`}` : ''}
              </T>
              <View style={styles.rents}>
                {[
                  ['Đất trống', d.rent],
                  ['Đủ bộ cùng màu (mọi mức x2)', d.rent * 2],
                  ...TYPHU_HOUSE_MULT.map((m, k) => [k === 3 ? 'Khách sạn (Cấp 4)' : `Nhà cấp ${k + 1} (${k + 1} nhà)`, d.rent * m] as [string, number]),
                ].map(([label, v]) => (
                  <View key={label} style={styles.rentRow}>
                    <T style={{ color: C.muted, fontSize: 13 }}>{label}</T>
                    <T style={{ fontWeight: '600', fontSize: 13, fontVariant: ['tabular-nums'] }}>{fmt(v as number)}$</T>
                  </View>
                ))}
              </View>
              {g.owners[detail] && (
                <T style={{ color: C.muted, fontVariant: ['tabular-nums'] }}>
                  Tiền thuê hiện tại: {fmt(rentOf(detail, g.houses[detail] ?? 0, ownsGroup(g.owners[detail], detail)) * rentMultOf(detail, { hostCell: g.hostCell, festivalCell: g.mode === 'chaos_festival' ? g.festivalCell : null }))}$
                  {g.hostCell === detail ? ' (đang mở Lễ hội x2)' : ''}
                  {g.owners[detail] in g.jail ? ' (chủ đang ở tù: không thu được)' : g.blackouts?.includes(detail) ? ' (ma cúp điện: không thu được)' : ''}
                </T>
              )}
              {canBuild(detail) && (
                <Button
                  testID="build-btn"
                  iconNode={<UiIcon name="Plus" size={15} color={C.onSon} strokeWidth={1.65} />}
                  disabled={(g.cash[me] ?? 0) < upgradeCostOf(detail)}
                  title={`Xây ${(g.houses[detail] ?? 0) === TYPHU_MAX_HOUSES - 1 ? 'khách sạn' : 'nhà'} (${fmt(upgradeCostOf(detail))}$)`}
                  onPress={() => { void act({ type: 'build', cell: detail }).then((ok) => { if (ok) setDetail(null); }); }}
                />
              )}
              {canSellCell(detail) && (
                <Button
                  testID="sell-btn"
                  small
                  variant="paper"
                  iconNode={<UiIcon name="Wallet" size={14} color={C.ink} strokeWidth={1.65} />}
                  title="Bán nhà / đất ở ô này"
                  onPress={() => { setSellFocus(detail); setSellOpen(true); setDetail(null); }}
                />
              )}
            </View>
          ) : d.kind === 'station' ? (
            <View style={{ gap: 10 }}>
              <T style={{ fontVariant: ['tabular-nums'] }}>Giá mua: {fmt(d.price)}$ (bán lại được {fmt(resaleOf(d.price))}$)</T>
              <T>Chủ: {g.owners[detail] ? nameOf(g.owners[detail]) : 'Chưa có'}</T>
              <T>
                {`Tiền thuê = ${fmt(stationUnit())}$ × số ga cùng chủ: ${[1, 2, 3].map((n) => `${n} ga ${fmt(stationRent(n))}$`).join(', ')}, đủ 4 ga ${fmt(stationRent(4))}$ (gấp 4). Ga không xây nhà, chỉ nâng sao: dừng ở ga của mình được nâng 1 sao (${fmt(upgradeCostOf(detail))}$, tối đa ${TYPHU_STATION_MAX} sao), mỗi sao nhân đôi tiền thuê ga đó.`}
              </T>
              {g.owners[detail] && (
                <T>Ga này: <T style={{ fontWeight: '600', color: C.goldDeep }}>{(g.houses[detail] ?? 0) > 0 ? '★'.repeat(g.houses[detail] ?? 0) : 'chưa có sao'}</T></T>
              )}
              {g.owners[detail] && (
                <T style={{ fontVariant: ['tabular-nums'] }}>
                  Tiền thuê hiện tại:{' '}
                  {fmt(stationRent(TYPHU_BOARD.filter((c, i) => c.kind === 'station' && g.owners[i] === g.owners[detail]).length, g.houses[detail] ?? 0))}$
                </T>
              )}
              {canSellCell(detail) && (
                <Button
                  testID="sell-btn"
                  small
                  variant="paper"
                  iconNode={<UiIcon name="Wallet" size={14} color={C.ink} strokeWidth={1.65} />}
                  title="Bán nhà / đất ở ô này"
                  onPress={() => { setSellFocus(detail); setSellOpen(true); setDetail(null); }}
                />
              )}
            </View>
          ) : (
            <T style={{ color: C.muted }}>
              {d.kind === 'start' && `Đi vượt qua ô này được 500$ × (tài sản trung bình cả bàn ÷ tài sản của bạn), từ 100$ tới 2.000$: càng nghèo càng được nhiều, càng giàu càng ít.${myStart !== null ? ` Bạn đi qua lúc này nhận ${fmt(myStart)}$.` : ''} Dừng đúng ô này thì không được đồng nào.`}
              {d.kind === 'jail' && `Bị giam: phải trả ${Math.round(TYPHU_JAIL_RATE * 100)}% số tiền mặt đang có${g.order.includes(me) ? ` (bạn lúc này ${fmt(jailFine(g.cash[me] ?? 0))}$)` : ''}, hoặc dùng vé ra tù, mới được đổ xúc xắc. Được ở lại tối đa ${TYPHU_JAIL_MAX} lượt, hết lượt thì bắt buộc trả. Đang ngồi tù thì đất của mình không thu được tiền thuê. Chỉ đi ngang qua thì không sao.`}
              {d.kind === 'airport' && (
                `Dừng ở đây là lên máy bay bay thẳng tới ô đang mở chuyến hiện tại: «${
                  g.airportDest !== undefined && TYPHU_BOARD[g.airportDest] ? TYPHU_BOARD[g.airportDest].name : 'ngẫu nhiên'
                }» rồi xử lý ô đó (mua đất, trả thuê, rút thẻ…). Ngay sau khi bay xong, sân bay sẽ mở chuyến ngẫu nhiên mới cho lượt tiếp theo (bay không tính thưởng qua Xuất phát).`
              )}
              {d.kind === 'gotojail' && 'Dừng ở đây là vào tù ngay.'}
              {d.kind === 'community' && 'Rút thẻ Rủi ro, luôn xấu, thường mất 20-30% tổng tài sản (càng giàu càng đau): giam xe, viện phí, đa cấp, hack tài khoản, cướp giật 40% tiền mặt, sửa nhà (mỗi cấp nhà 4%), bão / động đất sập nhà, giải tỏa đất, bị người nghèo nhất thâu tóm đất, khao cả bàn, đâm xe sang phải đền người giàu nhất, đổi tiền mặt với người nghèo nhất, kẹt xe mất lượt, xui tận mạng (lần tới trả thuê x2); hoặc cho người nghèo nhất 50% tiền mặt, vào tù, lùi 3-5 ô, lên Cục thuế, tới Trạm BOT.'}
              {d.kind === 'chance' && `Rút thẻ Cơ hội, luôn tốt, thường được 20-35% tổng tài sản: trúng số, mừng sinh nhật, cổ phiếu tăng trần +40% tiền mặt, thừa kế đất trống, Thần tài nâng 1 đất lên khách sạn, cấp phép xây (mọi nhà lên 1 cấp), Xe ủi san nhà đối thủ, thu mua cưỡng chế đất đối thủ, Robin Hood cướp người giàu nhất, Lệnh truy nã tống người giàu nhất vào tù, Đổi đời đổi tiền mặt, thêm lượt, thu tiền thuê gấp đôi, Bùa hộ mệnh, bay tới Ngân hàng, về thẳng Xuất phát, hoặc nhận ngay vé ra tù.`}
              {d.kind === 'jail' && `Ghé thăm khi có người đang ngồi tù: mất 20% tổng tài sản tiền thăm nuôi, chia đều cho những người đang ở tù.${g.order.includes(me) ? ` Bạn mà ghé lúc này mất ${fmt(visitFee(worthOf(g, me)))}$.` : ''}`}
              {d.kind === 'tax' && (d.rate
                ? `Thuế lũy tiến: nộp ${Math.round(d.rate * 100)}% phần tài sản tới ${fmt(d.bracket ?? 0)}$ và ${Math.round((d.topRate ?? d.rate) * 100)}% phần vượt (tiền mặt + giá đất + nhà), ít nhất ${fmt(d.amount)}$. Càng giàu càng đóng đau.${g.order.includes(me) ? ` Bạn mà dừng lúc này sẽ nộp ${fmt(taxDue(detail, (g.cash[me] ?? 0) + assetValueOf(me, g.owners, g.houses)))}$.` : ''}`
                : `Dừng ở đây: nộp ${fmt(d.amount)}$ cho ngân hàng.`)}
              {d.kind === 'toll' && `Trạm BOT: mỗi lần đi NGANG QUA mất ${Math.round(d.passRate * 100)}% tổng tài sản (ít nhất ${fmt(d.pass)}$; thiếu thì trừ hết tiền mặt đang có, không phải bán nhà). Dừng ngay tại trạm bị phạt ${Math.round(d.rate * 100)}% tài sản (ít nhất ${fmt(d.amount)}$).${g.order.includes(me) ? ` Với bạn lúc này: qua ${fmt(tollDue(detail, (g.cash[me] ?? 0) + assetValueOf(me, g.owners, g.houses), false))}$, dừng ${fmt(tollDue(detail, (g.cash[me] ?? 0) + assetValueOf(me, g.owners, g.houses), true))}$.` : ''} Bay qua hay đi lùi thì không mất phí.`}
              {d.kind === 'bank' && `Dừng ở đây trúng lãi ngẫu nhiên ${TYPHU_BANK_PCT[0]}-${TYPHU_BANK_PCT[1]}% tổng tài sản (ít nhất ${fmt(TYPHU_BANK_MIN)}$).${g.order.includes(me) ? ` Bạn mà dừng lúc này nhận ${fmt(bankInterest(worthOf(g, me), TYPHU_BANK_PCT[0]))}$ đến ${fmt(bankInterest(worthOf(g, me), TYPHU_BANK_PCT[1]))}$.` : ''}`}
              {d.kind === 'casino' && `Sòng bạc: dừng ở đây được chọn cược 10% / 30% tiền mặt hoặc TẤT TAY (mỗi mức ít nhất 100$) vào cửa Tài (tổng 3 xúc xắc 11-17) hoặc Xỉu (4-10). Đúng cửa ăn 1 đền 1, sai cửa mất tiền cược; ra bộ ba giống nhau (bão) thì nhà cái ăn hết. Không muốn chơi thì bỏ qua.`}
              {d.kind === 'court' && `Tòa án: dừng ở đây được chọn 1 người để kiện. Hai bên mỗi người tung 2 xúc xắc, tổng lớn hơn thắng; bên thua bồi thường bên thắng ${Math.round(TYPHU_COURT_RATE * 100)}% tổng tài sản CỦA MÌNH (hòa thì tòa hoãn xử). Kiện người giàu hơn thì thắng được nhiều mà thua mất ít. Bị đơn thiếu tiền mặt thì tòa kê biên, bán bớt nhà đất của họ cho đủ. Không muốn kiện thì bỏ qua.${g.order.includes(me) ? ` Bạn mà thua kiện lúc này mất ${fmt(courtStake(worthOf(g, me)))}$.` : ''}`}
              {d.kind === 'portal' && 'Cổng dịch chuyển: dừng ở đây được chọn 1 ô bất kỳ (trừ Ngân hàng) để bay tới ngay, miễn phí, rồi xử lý ô đó: mua đất trống, nâng nhà của mình, rút thẻ Cơ hội… (bay vào đất người khác vẫn phải trả thuê). Bay thì không tính qua Xuất phát. Không thích thì đứng yên.'}
              {d.kind === 'festival' && `Lễ hội: dừng ở đây được chọn 1 đất / ga của mình để mở lễ hội, ai vào đó trả tiền thuê gấp đôi, tới khi có người khác mở lễ hội mới. Bán hay mất ô đó thì lễ hội tàn.${g.hostCell !== null && g.hostCell !== undefined && TYPHU_BOARD[g.hostCell] ? ` Lễ hội đang mở ở ${TYPHU_BOARD[g.hostCell].name}.` : ''}`}
            </T>
          )}
              <T style={styles.credit}>Nguồn icon/ảnh: icon Twemoji (CC-BY 4.0, jdecked/twemoji); ảnh địa danh từ Wikimedia Commons / Wikipedia.</T>
            </View>
          </View>
        </Sheet>
      )}

      {throwAt && playerById.get(throwAt) && (
        <ThrowSheet game={game} target={playerById.get(throwAt)!} onClose={() => setThrowAt(null)} />
      )}

      {hauntOpen && canHaunt && (
        <TyPhuHaunt
          g={g}
          nameOf={nameOf}
          colorOf={colorOf}
          portraitUriOf={portraitUriOf}
          busy={moving}
          onAct={(a) => { void act(a).then((ok) => { if (ok) setHauntOpen(false); }); }}
          onClose={() => setHauntOpen(false)}
        />
      )}

      {pokeOpen && (
        <Sheet title="Chọn người để chọc" onClose={() => setPokeOpen(false)}>
          <View style={styles.pokeRow}>
            {g.order.filter((id) => id !== me && playerById.get(id)).map((id) => (
              <Pressable
                key={id}
                testID={`poke-pick-${id}`}
                accessibilityRole="button"
                accessibilityLabel={`Chọc ${nameOf(id)}`}
                onPress={() => { setPokeOpen(false); setThrowAt(id); }}
                style={styles.pokePick}
              >
                <Image source={{ uri: portraitUriOf(id) }} style={[styles.pokeFace, { borderColor: colorOf(id) }]} />
                <T style={styles.pokeName}>{nameOf(id)}</T>
              </Pressable>
            ))}
          </View>
        </Sheet>
      )}

      {rulesOpen && (
        <Sheet title="Luật chơi Cờ tỷ phú" onClose={() => setRulesOpen(false)}>
          {RULES.map((r) => <T key={r} style={{ fontSize: 13, lineHeight: 19 }}>• {r}</T>)}
          <Button title="Đã hiểu" variant="ink" onPress={() => setRulesOpen(false)} />
        </Sheet>
      )}

      {ending && (
        <Sheet title="Tổng kết ván cờ" onClose={() => setEnding(false)}>
          <T style={{ color: C.secondary, fontSize: 13.5, lineHeight: 19 }}>Ván sẽ dừng lại và xếp hạng theo tổng tài sản (tiền mặt + đất + nhà).</T>
          <Button testID="end-confirm" title="Tổng kết" variant="ink" disabled={moving} onPress={() => act({ type: 'end' })} />
          <Button title="Chơi tiếp" variant="paper" onPress={() => setEnding(false)} />
        </Sheet>
      )}
    </Shell>
  );
}


export type Reaction = { text: string; kind: 'gain' | 'loss'; from: number; until: number };
const REACT_LOSS = [
  'Cay thế nhỉ', 'Mất tiền rồi', 'Xui thật sự', 'Khó đỡ nổi', 'Cay như ớt hiểm',
  'Trời ơi tiền của tui', 'Nghèo luôn rồi', 'Ức chế quá đi', 'Thôi xong rồi',
];
const REACT_GAIN = [
  'Quá đã', 'Sướng thật sự', 'Trúng mánh rồi', 'Tiền về tới tấp', 'Ngon lành',
  'Giàu rồi anh em ơi', 'Quá êm', 'Quá đã luôn',
];

const RULES = [
  'Mỗi người có 1.500$. Đổ 2 xúc xắc rồi đi theo chiều kim đồng hồ.',
  'Đổ đôi được tung thêm lượt; đổ đôi 3 lần liên tiếp thì vào tù.',
  'Chỉ đi VƯỢT QUA Xuất phát mới được tiền (dừng đúng ô thì không). Số tiền = 500$ × (tài sản trung bình cả bàn ÷ tài sản của bạn), từ 100$ tới 2.000$: nghèo được nhiều, giàu được ít. Ô Xuất phát hiện sẵn số bạn sẽ nhận. Thuế, tiền phạt nộp cho ngân hàng.',
  'Dừng ở đất chưa ai mua: được mua. Dừng ở đất người khác: trả tiền thuê. Chủ có đủ bộ ô cùng màu (dải màu trên đỉnh ô) thì mọi mức thuê luôn x2.',
  'Dừng ở đất của mình: nâng lên đúng 1 cấp (nhà cấp 1 → 2 → 3 → khách sạn). Lần sau dừng lại mới nâng tiếp.',
  'Tiền thuê đất trống bằng 3/4 giá đất; mỗi cấp nhà tăng mạnh (cấp 1 x2, cấp 2 x4, cấp 3 x6, khách sạn x9).',
  `Ga: thuê 50$ × số ga cùng chủ (đủ 4 ga = 200$, gấp 4). Ga không xây nhà mà nâng sao: dừng ở ga của mình được nâng 1 sao (${TYPHU_STATION_UPGRADE}$, tối đa ${TYPHU_STATION_MAX} sao), mỗi sao x2 tiền thuê ga đó.`,
  `Tòa án ⚖️: chọn 1 người để kiện, mỗi bên tung 2 xúc xắc, tổng lớn hơn thắng. Bên thua bồi thường bên thắng ${Math.round(TYPHU_COURT_RATE * 100)}% tổng tài sản của mình (hòa thì thôi). Bị đơn thiếu tiền mặt thì tòa kê biên, bán bớt nhà đất của họ.`,
  'Cổng dịch chuyển 🌀: chọn 1 ô bất kỳ (trừ Ngân hàng) để bay tới ngay, miễn phí, rồi xử lý ô đó (mua đất, nâng nhà, rút thẻ, trả thuê…). Không tính qua Xuất phát; không thích thì đứng yên.',
  'Tiền thưởng / phạt của thẻ, thuế, BOT, thăm tù, ngân hàng đều tính theo % TỔNG TÀI SẢN (tiền mặt + đất + nhà): càng giàu càng nhiều.',
  'Bàn cờ: mỗi ván các ô đất được xáo chỗ, xen kẽ một ô rẻ một ô đắt (ô đặc biệt như Xuất phát, Nhà tù, Cơ hội, Ga, Tòa án... giữ nguyên chỗ). Màu ô vẫn theo vị trí như cũ: mấy ô liền nhau cùng màu là một bộ, có đủ bộ thì tiền thuê x2. Giá nhà đi theo đất (đất đắt thì nhà đắt).',
  `Cơ hội: thẻ luôn tốt, thường được 20-35% tài sản (trúng số, sinh nhật, cổ phiếu +40% tiền mặt, thừa kế đất trống, Thần tài 🏨 nâng 1 đất lên khách sạn, cấp phép xây 🏗️ mọi nhà lên 1 cấp, Xe ủi 🚜 san sạch nhà 1 ô đối thủ, thu mua cưỡng chế 🏠 đất đối thủ, Robin Hood cướp người giàu nhất, Lệnh truy nã 🚨 tống người giàu nhất vào tù, Đổi đời đổi tiền mặt, thêm lượt 🎲, thu tiền thuê gấp đôi 💰, Bùa hộ mệnh 🛡️, bay tới Ngân hàng, về thẳng Xuất phát, vé ra tù miễn phí). Rủi ro: thẻ luôn xấu, thường mất 20-30% tài sản (giam xe, viện phí, đa cấp, hack, cướp giật 40% tiền mặt, sửa nhà 🔧, bão / động đất sập nhà, giải tỏa 🚧, bị thâu tóm đất 🦈, khao cả bàn, đâm xe sang đền người giàu nhất, đổi tiền với người nghèo nhất, kẹt xe 🚗 mất lượt, xui tận mạng 😵 trả thuê x2; hoặc từ thiện 50% tiền mặt, vào tù, lùi, lên Cục thuế, tới Trạm BOT). Thẻ dài nằm trên bàn lâu hơn cho kịp đọc.`,
  'Thuế lũy tiến: 20% tài sản tới 3.000$ + 30% phần vượt, ít nhất 100$.',
  `Trạm BOT: đi ngang qua mất 2% tài sản (ít nhất 30$), dừng ngay tại trạm bị phạt 20% (ít nhất 150$). Ngân hàng: trúng lãi ngẫu nhiên ${TYPHU_BANK_PCT[0]}-${TYPHU_BANK_PCT[1]}% tổng tài sản.`,
  'Sòng bạc: cược 10% / 30% tiền mặt hoặc tất tay vào Tài (11-17) hay Xỉu (4-10) với 3 xúc xắc. Đúng cửa ăn 1 đền 1; ra bộ ba (bão) nhà cái ăn hết.',
  'Thăm tù: dừng ở Nhà tù khi có người đang ngồi tù thì mất 20% tài sản tiền thăm nuôi, chia đều cho họ.',
  'Ô đã có chủ không hiện giá mua nữa. Đất người khác hiện số đỏ là tiền thuê bạn sẽ mất khi dừng vào (đã tính lễ hội); đất của bạn không hiện số. Bán lại ngân hàng thì hiện giá như cũ.',
  'Lễ hội: chọn 1 đất của mình mở lễ hội, ai vào đó trả tiền thuê x2 tới khi có lễ hội mới. Bán / mất ô đó thì lễ hội tàn.',
  'Sân bay: máy bay đưa bạn tới một ô ngẫu nhiên. Bay thì không tính qua Xuất phát.',
  `Vào tù: phải trả ${Math.round(TYPHU_JAIL_RATE * 100)}% số tiền mặt đang có (hoặc dùng vé ra tù, trúng thẻ Cơ hội là được vé luôn) mới được đổ. Được ở lại tối đa ${TYPHU_JAIL_MAX} lượt; hết lượt bắt buộc trả. Đang ở tù thì đất của mình không thu được tiền thuê.`,
  `Thiếu tiền: bảng bán hiện từng lô một (ô đó được chiếu sáng trên bàn). Chọn bán 1 nhà, 2 nhà… hoặc bán cả lô (đất + nhà); "Bỏ qua" để xem lô tiếp theo. Mọi thứ bán được ${Math.round(TYPHU_SELL_RATE * 100)}% giá mua. Chỉ phá sản khi đã bán hết mà vẫn thiếu. Treo máy quá 60 giây thì hệ thống bán giúp.`,
  `Bão giá 📈: từ vòng ${TYPHU_INFLATION_FROM}, cứ ${TYPHU_INFLATION_EVERY} vòng thì giá đất, nhà, ga và tiền thuê tăng ${Math.round(TYPHU_INFLATION_RATE * 100)}%. Bán lại cũng được theo giá mới.`,
  `Hồn ma báo oán 👻: phá sản rồi thì mỗi vòng được ám 1 người còn chơi: giật ${Math.round(TYPHU_HAUNT_RATE * 100)}% tiền mặt, kéo lùi ${TYPHU_HAUNT_PULL} ô, hoặc cúp điện 1 ô khỏi thu thuê tới hết vòng sau. Mỗi người chỉ bị ám 1 lần mỗi vòng.`,
  'Không có thắng nhanh: chỉ người cuối cùng còn trụ lại mới thắng.',
  'Nút x1/x2/x3 chỉnh tốc độ cho cả bàn. Chủ phòng có thể Tổng kết sớm: xếp theo tổng tài sản.',
];

const money = (n: number) => n.toLocaleString('vi-VN');

/**
 * Phủ tối cả bàn, chỉ chừa sáng đúng ô đang chọn bán + viền vàng nhấp nháy (vẽ trong bàn nên nghiêng theo bàn),
 * để người chơi nhìn rõ lô đất / ngôi nhà nào đang được hỏi bán.
 */
function SellSpotlight({ rect, W, H, testID = 'sell-focus', color = C.gold }: { rect: Rect; W: number; H: number; testID?: string; color?: string }) {
  const dim = 'rgba(31, 27, 22, 0.58)';
  const pad = 3;
  const x = Math.max(0, rect.x - pad);
  const y = Math.max(0, rect.y - pad);
  const w = Math.min(W - x, rect.w + pad * 2);
  const h = Math.min(H - y, rect.h + pad * 2);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 30 }]}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: W, height: y, backgroundColor: dim }} />
      <View style={{ position: 'absolute', left: 0, top: y + h, width: W, height: Math.max(0, H - y - h), backgroundColor: dim }} />
      <View style={{ position: 'absolute', left: 0, top: y, width: x, height: h, backgroundColor: dim }} />
      <View style={{ position: 'absolute', left: x + w, top: y, width: Math.max(0, W - x - w), height: h, backgroundColor: dim }} />
      <View
        testID={testID}
        style={{
          position: 'absolute', left: x, top: y, width: w, height: h, borderRadius: 6, borderWidth: 2.5,
          borderColor: color,
        }}
      />
    </View>
  );
}

/** Một lựa chọn bán: tên việc ở trên, số tiền thu về ở dưới. */
function SellOpt(p: { testID: string; label: string; sub?: string; amount: number; tone: 'house' | 'lot'; onPress: () => void }) {
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      accessibilityLabel={`${p.label}${p.sub ? ` (${p.sub})` : ''}, nhận ${p.amount}$`}
      onPress={() => { play('pop'); p.onPress(); }}
      style={({ pressed }) => [dc.opt, p.tone === 'lot' ? dc.optLot : dc.optHouse, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}
    >
      <T numberOfLines={1} style={[dc.optTxt, p.tone === 'lot' && { color: '#FFFFFF' }]}>{p.label}</T>
      <T numberOfLines={1} style={[dc.optAmt, p.tone === 'lot' && { color: C.goldSoft }]}>+{money(p.amount)}${p.sub ? <T style={[dc.optSub, p.tone === 'lot' && { color: '#FEE2E2' }]}> · {p.sub}</T> : null}</T>
    </Pressable>
  );
}

/** Cổng dịch chuyển: chữ tóm tắt chuyện sẽ xảy ra khi đáp xuống ô `i`, kèm điểm gợi ý (ô có lợi điểm cao) */
function portalRowOf(g: TyPhuView, me: string, i: number): { label: string; tone: 'plus' | 'minus' | null; rank: number } {
  const cash = g.cash[me] ?? 0;
  const worth = worthOf(g, me);
  const c = TYPHU_BOARD[i];
  if (isTyPhuProperty(c)) {
    const owner = g.owners[i];
    if (!owner) return cash >= c.price ? { label: `mua đất ${money(c.price)}$`, tone: 'plus', rank: 3000 + c.price } : { label: `đất trống ${money(c.price)}$ (chưa đủ tiền)`, tone: null, rank: 900 };
    if (owner === me) {
      const cost = upgradeCostOf(i);
      return (g.houses[i] ?? 0) < maxLevelOf(i) && cash >= cost
        ? { label: `nâng cấp -${money(cost)}$`, tone: 'plus', rank: 2500 + cost }
        : { label: 'đất của bạn', tone: null, rank: 900 };
    }
    const rent = rentLabelOf(g, i, me) ?? '';
    return rent === '0$' ? { label: 'chủ đang ở tù, miễn thuê', tone: null, rank: 950 } : { label: `trả thuê -${rent}`, tone: 'minus', rank: 500 - baseRentAt(i, g.owners, g.houses) };
  }
  switch (c.kind) {
    case 'chance': return { label: 'rút thẻ Cơ hội', tone: 'plus', rank: 2400 };
    case 'festival': return { label: 'mở lễ hội x2', tone: 'plus', rank: Object.values(g.owners).includes(me) ? 2300 : 800 };
    case 'court': return { label: 'kiện người khác', tone: null, rank: 2200 };
    case 'casino': return { label: 'chơi Tài Xỉu', tone: null, rank: 2100 };
    case 'airport': return { label: `bay tiếp tới ${g.airportDest !== undefined && TYPHU_BOARD[g.airportDest] ? TYPHU_BOARD[g.airportDest].name : '?'}`, tone: null, rank: 2000 };
    case 'start': return { label: 'không được tiền', tone: null, rank: 1000 };
    case 'jail': {
      const inmates = g.order.filter((id) => id !== me && id in g.jail && !g.bankrupt.includes(id)).length;
      return inmates > 0 ? { label: `thăm tù -${money(visitFee(worth))}$`, tone: 'minus', rank: -visitFee(worth) } : { label: 'ghé thăm tù', tone: null, rank: 1000 };
    }
    case 'community': return { label: 'rút thẻ Rủi ro', tone: 'minus', rank: -200 };
    case 'tax': return { label: `nộp thuế -${money(taxDue(i, worth))}$`, tone: 'minus', rank: -taxDue(i, worth) };
    case 'toll': return { label: `phạt BOT -${money(tollDue(i, worth, true))}$`, tone: 'minus', rank: -tollDue(i, worth, true) };
    case 'gotojail': return { label: 'vào tù!', tone: 'minus', rank: -5000 };
    default: return { label: '', tone: null, rank: 0 };
  }
}

/**
 * Cổng dịch chuyển kiểu chọn trên bàn (như bảng bán tài sản): ô đang chọn được chiếu sáng,
 * chạm ô khác trên bàn hoặc bấm mũi tên để đổi, bảng nhỏ giữa bàn nói đáp xuống đó sẽ ra sao.
 */
function PortalPicker(p: {
  g: TyPhuView;
  me: string;
  cell: number;
  list: number[];
  onFocus: (cell: number) => void;
  onAct: (a: Parameters<Game['act']>[0]) => void;
}) {
  const { g, cell, list } = p;
  const c = TYPHU_BOARD[cell];
  const idx = Math.max(0, list.indexOf(cell));
  const row = portalRowOf(g, p.me, cell);
  const color = c.kind === 'land' ? TYPHU_GROUPS[c.group].color : '#0E7490';
  const go = (d: number) => { play('pop'); p.onFocus(list[(idx + d + list.length) % list.length]); };
  return (
    <View style={dc.pickWrap} pointerEvents="box-none">
      <View testID="portal-picker" style={[dc.pick, sticker(3)]}>
        <View style={[dc.pickHead, { backgroundColor: color }]}>
          <T style={dc.headSub}>🌀 Cổng dịch chuyển · chọn chỗ đáp</T>
          <T testID="portal-picker-name" numberOfLines={1} style={dc.pickName}>{c.name}</T>
        </View>
        <View style={dc.pickBody}>
          {row.label ? (
            <T
              testID="portal-picker-effect"
              style={[dc.portalFx, row.tone === 'plus' && { color: C.jadeDeep }, row.tone === 'minus' && { color: C.danger }]}
            >
              Đáp xuống: {row.label}
            </T>
          ) : null}
          <T style={[dc.pickInfo, { textAlign: 'center' }]}>Chạm vào ô bất kỳ trên bàn (trừ Ngân hàng) để đổi chỗ đáp. Bay miễn phí, không tính qua Xuất phát.</T>
          <Button
            testID="portal-go"
            small
            variant="jade"
            title="Đáp xuống đây"
            onPress={() => { play('pop'); p.onAct({ type: 'tp_portal', cell }); }}
          />
          <View style={dc.btns}>
            <Button
              testID="portal-prev"
              small
              variant="paper"
              iconNode={<UiIcon name="ChevronLeft" size={15} color={C.ink} strokeWidth={1.65} />}
              title=""
              accessibilityLabel="Ô trước"
              style={{ width: 44 }}
              onPress={() => go(-1)}
            />
            <Button
              testID="portal-next"
              small
              variant="paper"
              iconNode={<UiIcon name="ChevronRight" size={15} color={C.ink} strokeWidth={1.65} />}
              title=""
              accessibilityLabel="Ô sau"
              style={{ width: 44 }}
              onPress={() => go(1)}
            />
            <Button testID="skip-btn" small variant="paper" title="Đứng yên" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'skip' })} />
          </View>
        </View>
      </View>
    </View>
  );
}

/**
 * Bảng bán tài sản kiểu "từng lô một": bàn cờ chiếu sáng đúng ô đang hỏi, bảng nhỏ nằm giữa bàn (không che ô đó)
 * hỏi bán gì ở lô này: bán 1 nhà, 2 nhà, … hết nhà (giữ đất), hoặc bán cả lô (đất + nhà). Mọi thứ được 80% giá mua.
 */
function SellPicker(p: {
  g: TyPhuView;
  me: string;
  cell: number;
  list: number[];
  /** còn thiếu bao nhiêu (null = bán tự do, không có mục tiêu) */
  need: number | null;
  debt: boolean;
  /** tiền mặt + bán hết mọi thứ */
  total: number;
  onFocus: (cell: number) => void;
  onSell: (opt: { levels?: number; land?: boolean }) => void;
  onClose?: () => void;
}) {
  const { g, cell, list } = p;
  const c = TYPHU_BOARD[cell];
  if (!isTyPhuProperty(c)) return null;
  const idx = Math.max(0, list.indexOf(cell));
  const lv = g.houses[cell] ?? 0;
  const station = c.kind === 'station';
  const unit = station ? 'sao' : 'nhà';
  const per = upgradeCostOf(cell);
  const cash = g.cash[p.me] ?? 0;
  const color = c.kind === 'land' ? TYPHU_GROUPS[c.group].color : '#495057';
  const lvName = c.kind === 'land'
    ? lv === 0 ? 'Đất trống' : lv >= TYPHU_MAX_HOUSES ? 'Khách sạn (4 nhà)' : `Nhà cấp ${lv} (${lv} nhà)`
    : lv ? `Ga ${'★'.repeat(lv)}` : 'Ga chưa có sao';
  const go = (d: number) => p.onFocus(list[(idx + d + list.length) % list.length]);
  const lotLabel = c.kind === 'land' ? (lv > 0 ? 'Bán cả lô' : 'Bán lô đất') : lv > 0 ? 'Bán cả ga' : 'Bán nhà ga';
  const lotSub = lv > 0 ? `đất + ${lv} ${unit}` : undefined;
  const short = p.debt && p.total < (g.debt?.amount ?? 0);
  return (
    <View style={dc.pickWrap} pointerEvents="box-none">
      <View testID="sell-picker" style={[dc.pick, sticker(3)]}>
        <View style={[dc.pickHead, { backgroundColor: color }]}>
          <T style={dc.headSub}>{p.debt ? 'Thiếu tiền · ' : ''}Bán tài sản · Lô {idx + 1}/{list.length}</T>
          <T testID="sell-picker-name" numberOfLines={1} style={dc.pickName}>{c.name}</T>
        </View>
        <View style={dc.pickBody}>
          <View style={dc.rentRow}>
            <T style={dc.cashK}>Đang có <T style={dc.cashV}>{money(cash)}$</T></T>
            {p.need !== null && (p.need > 0
              ? <T testID="sell-need" style={[dc.cashK, { color: C.danger, fontWeight: '600', fontVariant: ['tabular-nums'] }]}>{p.debt ? 'Còn thiếu' : 'Cần thêm'} {money(p.need)}$</T>
              : <T testID="sell-need" style={[dc.cashK, { color: C.jade, fontWeight: '600' }]}>Đã đủ tiền</T>)}
          </View>
          <T style={dc.pickInfo}>
            {lvName} · đất {money(c.price)}$ (bán {money(resaleOf(c.price))}$){per > 0 && lv > 0 ? ` · mỗi ${unit} ${money(per)}$ (bán ${money(resaleOf(per))}$)` : ''}
          </T>
          {short && <T style={[dc.pickInfo, { color: C.danger, fontWeight: '600' }]}>Bán hết cũng chưa đủ: bán xong món cuối là phá sản.</T>}
          <View style={dc.opts}>
            {Array.from({ length: lv }, (_, k) => k + 1).map((k) => (
              <SellOpt
                key={k}
                testID={`sell-lv-${k}`}
                tone="house"
                label={k === lv && k > 1 ? `Bán cả ${k} ${unit}` : `Bán ${k} ${unit}`}
                amount={sellValueOf(cell, lv, { levels: k })}
                onPress={() => p.onSell({ levels: k })}
              />
            ))}
            <SellOpt testID="sell-lot" tone="lot" label={lotLabel} sub={lotSub} amount={sellValueOf(cell, lv, { land: true })} onPress={() => p.onSell({ land: true })} />
          </View>
          <View style={dc.btns}>
            <Button
              testID="sell-prev"
              small
              variant="paper"
              iconNode={<UiIcon name="ChevronLeft" size={15} color={C.ink} strokeWidth={1.65} />}
              title=""
              accessibilityLabel="Lô trước"
              disabled={list.length < 2}
              style={{ width: 44 }}
              onPress={() => go(-1)}
            />
            <Button
              testID="sell-next"
              small
              variant="paper"
              title="Bỏ qua, lô tiếp"
              disabled={list.length < 2}
              style={{ flex: 1 }}
              onPress={() => go(1)}
            />
            {p.onClose && <Button testID="sell-done" small variant="jade" title="Xong" style={{ width: 64 }} onPress={p.onClose} />}
          </View>
        </View>
      </View>
    </View>
  );
}

/** Thẻ quyết định kiểu "giấy chủ quyền": mua đất / bỏ qua, nâng cấp, ở tù, mua vé ra tù. */
function DecisionCard(p: Parameters<typeof DecisionBody>[0] & { onPoke?: () => void }) {
  const tools = useShellTools();
  return (
    <>
      <DecisionBody {...p} />
      {p.onPoke && (
        <Pressable testID="poke-open-dialog" accessibilityRole="button" accessibilityLabel="Chọc đối thủ" onPress={p.onPoke} hitSlop={6} style={[dc.chatPeek, sticker(2), { top: 50 }]}>
          <UiIcon name="Zap" size={15} color={C.son} strokeWidth={1.65} />
        </Pressable>
      )}
      {tools && (
        <Pressable
          testID="chat-open-dialog"
          accessibilityRole="button"
          accessibilityLabel="Trò chuyện"
          onPress={tools.openChat}
          hitSlop={6}
          style={[dc.chatPeek, sticker(2)]}
        >
          <UiIcon name="MessageCircle" size={15} color={C.ink} strokeWidth={1.65} />
          {tools.unread > 0 && <View style={dc.chatPeekBadge}><T style={{ fontSize: 9, fontWeight: '600', color: C.goldDeep, fontVariant: ['tabular-nums'] }}>{tools.unread > 9 ? '9+' : tools.unread}</T></View>}
        </Pressable>
      )}
    </>
  );
}

function DecisionBody(p: {
  g: TyPhuView;
  me: string;
  canBuild: (i: number) => boolean;
  onAct: (a: Parameters<Game['act']>[0]) => void;
  /** mở bảng bán tài sản (không có gì để bán thì undefined) */
  onOpenSell?: () => void;
  /** ảnh đại diện / màu người chơi (bảng Tòa án) */
  faceOf?: (id: string) => string;
  colorOf?: (id: string) => string;
}) {
  const { g } = p;
  const cash = g.cash[p.me] ?? 0;
  const sellBtn = (need: number) => (p.onOpenSell
    ? <Button testID="open-sell" small variant="paper" iconNode={<UiIcon name="Wallet" size={14} color={C.ink} strokeWidth={1.65} />} title={`Bán tài sản (thiếu ${money(need)}$)`} onPress={p.onOpenSell} />
    : <T style={[dc.note, { color: C.danger }]}>Không còn gì để bán</T>);
  if (g.step === 'roll' && p.me in g.jail) {
    const sat = g.jail[p.me] ?? 0;
    const tix = g.tickets?.[p.me] ?? 0;
    const fine = jailFine(cash);
    const afford = cash >= fine;
    return (
      <View style={dc.wrap} pointerEvents="box-none">
        <View testID="jail-card" style={[dc.card, sticker(3)]}>
          <View style={[dc.head, { backgroundColor: '#374151' }]}>
            <T style={dc.headSub}>Lượt ở tù thứ {sat + 1}/{TYPHU_JAIL_MAX}</T>
            <T numberOfLines={1} style={dc.headName}>Nhà tù</T>
          </View>
          <View style={dc.body}>
            <T style={dc.note}>Phải trả {money(fine)}$ ({Math.round(TYPHU_JAIL_RATE * 100)}% tiền mặt, hoặc dùng vé) mới được đổ xúc xắc. Ở lại thì mất lượt này; ngồi đủ {TYPHU_JAIL_MAX} lượt là bắt buộc trả.</T>
            <View testID="decision-cash" style={dc.cashBox}>
              <View style={dc.rentRow}><T style={dc.cashK}>Bạn đang có</T><T style={dc.cashV}>{money(cash)}$</T></View>
              {tix > 0 && <View style={dc.rentRow}><T style={dc.cashK}>Vé ra tù</T><T style={dc.cashV}>×{tix}</T></View>}
            </View>
            {!afford && !tix && sellBtn(fine - cash)}
            <View style={dc.btns}>
              <Button testID="stay-jail" small variant="paper" title="Ở lại" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'stayJail' })} />
              {tix > 0 ? (
                <Button testID="use-ticket" small variant="jade" iconNode={<UiIcon name="KeyRound" size={14} color="#FFFFFF" strokeWidth={1.65} />} title="Dùng vé" style={{ flex: 1.4 }} onPress={() => p.onAct({ type: 'useTicket' })} />
              ) : (
                <Button testID="pay-jail" small variant="jade" disabled={!afford} title={`Trả ${money(fine)}$`} style={{ flex: 1.4 }} onPress={() => p.onAct({ type: 'payJail' })} />
              )}
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (g.step === 'casino') {
    return (
      <View style={dc.wrap} pointerEvents="box-none">
        <View testID="casino-card" style={[dc.card, sticker(3)]}>
          <View style={[dc.head, { backgroundColor: '#991B1B' }]}>
            <T style={dc.headSub}>Sòng bạc · 3 xúc xắc</T>
            <T numberOfLines={1} style={dc.headName}>🎲 Tài hay Xỉu?</T>
          </View>
          <View style={dc.body}>
            <T style={dc.note}>Tài: tổng 11-17 · Xỉu: tổng 4-10. Đúng cửa ăn 1 đền 1. Ra bộ ba giống nhau (bão) nhà cái ăn hết.</T>
            <View testID="decision-cash" style={dc.cashBox}>
              <View style={dc.rentRow}><T style={dc.cashK}>Bạn đang có</T><T style={dc.cashV}>{money(cash)}$</T></View>
            </View>
            {(['tai', 'xiu'] as const).map((side) => (
              <View key={side} style={dc.betRow}>
                <View style={[dc.betSide, { backgroundColor: side === 'tai' ? '#B91C1C' : '#1D4ED8' }]}>
                  <T style={dc.betSideTxt}>{side === 'tai' ? 'TÀI' : 'XỈU'}</T>
                </View>
                {casinoBets(cash).map((amt, k, all) => (
                  <Button
                    key={amt}
                    testID={`bet-${side}-${k}`}
                    small
                    variant={side === 'tai' ? 'danger' : 'royal'}
                    disabled={cash < amt}
                    title={k === all.length - 1 && amt >= cash ? `Tất tay ${compactMoney(amt)}` : compactMoney(amt)}
                    accessibilityLabel={`Cược ${money(amt)}$ cửa ${side === 'tai' ? 'Tài' : 'Xỉu'}${amt >= cash ? ' (tất tay)' : ''}`}
                    style={{ flex: 1, paddingHorizontal: 2 }}
                    onPress={() => p.onAct({ type: 'tp_taixiu', side, amount: amt })}
                  />
                ))}
              </View>
            ))}
            <View style={dc.btns}>
              <Button testID="skip-btn" small variant="paper" title="Không chơi" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'skip' })} />
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (g.step === 'pick' && g.pick) {
    const hotel = g.pick.mode === 'hotel';
    const grab = g.pick.mode === 'grab';
    const rentLv = (i: number, lv: number) => {
      const c = TYPHU_BOARD[i];
      const o = g.owners[i];
      if (c.kind === 'station') return stationRent(TYPHU_BOARD.filter((x, k) => x.kind === 'station' && g.owners[k] === o).length, lv);
      return rentOf(i, lv, c.kind === 'land' && groupCells(c.group).every((x) => g.owners[x] === o));
    };
    const rows = g.pick.cells.map((i) => {
      const lv = g.houses[i] ?? 0;
      const before = rentLv(i, lv);
      const after = rentLv(i, hotel ? TYPHU_MAX_HOUSES : 0);
      if (grab) {
        // thu mua: xếp theo giá (đắt trước), hiện giá phải trả
        const price = isTyPhuProperty(TYPHU_BOARD[i]) ? TYPHU_BOARD[i].price : 0;
        return { i, lv, before: price, after: price, gainScore: price };
      }
      return { i, lv, before, after, gainScore: Math.abs(after - before) };
    }).sort((a, b) => b.gainScore - a.gainScore);
    return (
      <View style={dc.wrap} pointerEvents="box-none">
        <View testID="pick-card" style={[dc.card, sticker(3)]}>
          <View style={[dc.head, { backgroundColor: hotel ? '#B45309' : grab ? '#1D4ED8' : '#57534E' }]}>
            <T style={dc.headSub}>{hotel ? 'Thần tài gõ cửa' : grab ? 'Thu mua cưỡng chế' : 'Xe ủi tới rồi'}</T>
            <T numberOfLines={1} style={dc.headName}>{hotel ? '🏨 Nâng đất nào lên khách sạn?' : grab ? '🏠 Mua lại đất nào?' : '🚜 Ủi nhà của ai?'}</T>
          </View>
          <View style={dc.body}>
            <T style={dc.note}>{hotel ? 'Chọn 1 đất của bạn: lên thẳng khách sạn, không mất đồng nào.' : grab ? 'Chọn 1 đất chưa xây của đối thủ: trả đúng giá gốc cho chủ, chủ không được từ chối.' : 'Chọn 1 ô của đối thủ: san sạch nhà / sao, chủ không được đền.'}</T>
            <ScrollView style={{ maxHeight: 170 }} contentContainerStyle={dc.festList}>
              {rows.map(({ i, lv, before, after }) => {
                const c = TYPHU_BOARD[i];
                const color = c.kind === 'land' ? TYPHU_GROUPS[c.group].color : '#495057';
                const who = g.owners[i] && g.owners[i] !== p.me ? ` · ${g.names[g.owners[i]] ?? ''}` : '';
                return (
                  <Pressable
                    key={i}
                    testID={`pick-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={grab ? `Mua ${c.name}${who} giá ${money(before)}$` : `${hotel ? 'Nâng' : 'Ủi'} ${c.name}${who}, tiền thuê ${money(before)}$ thành ${money(after)}$`}
                    onPress={() => { play('pop'); p.onAct({ type: 'tp_pick', cell: i }); }}
                    style={({ pressed }) => [dc.festRow, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}
                  >
                    <View style={[dc.festDot, { backgroundColor: color }]} />
                    <T numberOfLines={1} style={dc.festName}>{c.name}{who}{lv > 0 ? ` (${c.kind === 'station' ? `${lv}★` : lv >= TYPHU_MAX_HOUSES ? 'KS' : `${lv} nhà`})` : ''}</T>
                    {grab
                      ? <T numberOfLines={1} style={dc.festRent}>giá <T style={{ color: '#1D4ED8', fontWeight: '700' }}>{money(before)}$</T></T>
                      : <T numberOfLines={1} style={dc.festRent}>{money(before)}$ → <T style={{ color: hotel ? '#B45309' : C.danger, fontWeight: '700' }}>{money(after)}$</T></T>}
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={dc.btns}>
              <Button testID="skip-btn" small variant="paper" title="Bỏ thẻ" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'skip' })} />
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (g.step === 'court' && g.court) {
    const risk = courtStake(worthOf(g, p.me));
    // tiền đòi được nếu thắng: 30% tổng tài sản của họ (tòa kê biên nếu thiếu tiền mặt), người giàu nhất trước
    const rows = g.court.targets
      .map((id) => ({ id, win: Math.min(courtStake(worthOf(g, id)), (g.cash[id] ?? 0) + liquidValueOf(id, g.owners, g.houses)) }))
      .sort((a, b) => b.win - a.win);
    return (
      <View style={dc.wrap} pointerEvents="box-none">
        <View testID="court-card" style={[dc.card, sticker(3)]}>
          <View style={[dc.head, { backgroundColor: '#78350F' }]}>
            <T style={dc.headSub}>Tòa án · mỗi bên tung 2 xúc xắc</T>
            <T numberOfLines={1} style={dc.headName}>⚖️ Kiện ai đây?</T>
          </View>
          <View style={dc.body}>
            <T style={dc.note}>Tổng lớn hơn thắng kiện. Bên thua bồi thường bên thắng {Math.round(TYPHU_COURT_RATE * 100)}% tài sản của mình; hòa thì thôi.</T>
            <View testID="decision-cash" style={dc.cashBox}>
              <View style={dc.rentRow}><T style={dc.cashK}>Thua kiện bạn mất</T><T style={[dc.cashV, { color: C.danger }]}>{money(risk)}$</T></View>
            </View>
            <ScrollView style={{ maxHeight: 150 }} contentContainerStyle={dc.festList}>
              {rows.map(({ id, win }) => (
                <Pressable
                  key={id}
                  testID={`sue-${id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Kiện ${g.names[id] ?? ''}: thắng được ${money(win)}$, thua mất ${money(risk)}$`}
                  onPress={() => { play('pop'); p.onAct({ type: 'tp_sue', target: id }); }}
                  style={({ pressed }) => [dc.festRow, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}
                >
                  {p.faceOf
                    ? <Image source={{ uri: p.faceOf(id) }} style={[dc.suedFace, { borderColor: p.colorOf?.(id) ?? C.borderSubtle }]} />
                    : <View style={[dc.festDot, { backgroundColor: p.colorOf?.(id) ?? '#495057' }]} />}
                  <T numberOfLines={1} style={dc.festName}>{g.names[id] ?? '?'}{id in g.jail ? ' (ở tù)' : ''}</T>
                  <T numberOfLines={1} style={dc.festRent}>thắng <T style={{ color: C.jadeDeep, fontWeight: '700' }}>+{money(win)}$</T></T>
                </Pressable>
              ))}
            </ScrollView>
            <View style={dc.btns}>
              <Button testID="skip-btn" small variant="paper" title="Thôi, không kiện" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'skip' })} />
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (g.step === 'festival') {
    const rentNow = (i: number): { now: string; fest: string; val: number } => {
      const c = TYPHU_BOARD[i];
      const count = (kind: string) => TYPHU_BOARD.filter((x, k) => x.kind === kind && g.owners[k] === p.me).length;
      const r = c.kind === 'station' ? stationRent(count('station'), g.houses[i] ?? 0)
        : rentOf(i, g.houses[i] ?? 0, c.kind === 'land' && groupCells(c.group).every((x) => g.owners[x] === p.me));
      return { now: `${money(r)}$`, fest: `${money(r * 2)}$`, val: r };
    };
    const mine = TYPHU_BOARD.flatMap((c, i) => (isTyPhuProperty(c) && g.owners[i] === p.me ? [i] : []))
      .sort((a, b) => rentNow(b).val - rentNow(a).val);
    const cur = g.hostCell ?? null;
    return (
      <View style={dc.wrap} pointerEvents="box-none">
        <View testID="festival-card" style={[dc.card, sticker(3)]}>
          <View style={[dc.head, { backgroundColor: '#6D28D9' }]}>
            <T style={dc.headSub}>Ô Lễ hội · tiền thuê x2</T>
            <T numberOfLines={1} style={dc.headName}>🎆 Mở lễ hội ở đâu?</T>
          </View>
          <View style={dc.body}>
            <T style={dc.note}>
              Ai vào ô đó trả gấp đôi, tới khi có người mở lễ hội khác.{cur !== null && TYPHU_BOARD[cur] ? ` Đang mở ở ${TYPHU_BOARD[cur].name}${g.owners[cur] && g.owners[cur] !== p.me ? ` của ${g.names[g.owners[cur]] ?? 'đối thủ'}` : ''}.` : ''}
            </T>
            <ScrollView style={{ maxHeight: 170 }} contentContainerStyle={dc.festList}>
              {mine.map((i) => {
                const c = TYPHU_BOARD[i];
                const color = c.kind === 'land' ? TYPHU_GROUPS[c.group].color : '#495057';
                const r = rentNow(i);
                return (
                  <Pressable
                    key={i}
                    testID={`festival-pick-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Mở lễ hội ở ${c.name}, tiền thuê ${r.now} lên ${r.fest}`}
                    onPress={() => { play('pop'); p.onAct({ type: 'tp_festival', cell: i }); }}
                    style={({ pressed }) => [dc.festRow, cur === i && dc.festRowOn, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}
                  >
                    <View style={[dc.festDot, { backgroundColor: color }]} />
                    <T numberOfLines={1} style={dc.festName}>{c.name}{cur === i ? ' 🎆' : ''}</T>
                    <T numberOfLines={1} style={dc.festRent}>{r.now} → <T style={{ color: '#6D28D9', fontWeight: '700' }}>{r.fest}</T></T>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={dc.btns}>
              <Button testID="skip-btn" small variant="paper" title="Thôi, không mở" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'skip' })} />
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (g.step === 'buy' && g.pendingBuy !== null) {
    const i = g.pendingBuy;
    const c = TYPHU_BOARD[i];
    if (!isTyPhuProperty(c)) return null;
    const color = c.kind === 'land' ? TYPHU_GROUPS[c.group].color : '#495057';
    const afford = cash >= c.price;
    const fullRows: [string, number | string][] = c.kind === 'land'
      ? [['Đất trống', c.rent], ['Đủ bộ cùng màu', `x2 = ${money(c.rent * 2)}$`], ...TYPHU_HOUSE_MULT.map((m, k) => [k === 3 ? 'Khách sạn' : `Nhà cấp ${k + 1}`, c.rent * m] as [string, number])]
      : [1, 2, 3, 4].map((n) => [`Có ${n} ga`, stationRent(n)] as [string, number]);
    const rows = afford ? fullRows : fullRows.slice(0, 2);
    return (
      <View style={dc.wrap} pointerEvents="box-none">
        <View style={[dc.card, sticker(3)]}>
          <View style={[dc.head, { backgroundColor: color }]}>
            <T style={dc.headSub}>{c.kind === 'land' ? TYPHU_GROUPS[c.group].name : 'Nhà ga'}</T>
            <T numberOfLines={1} style={dc.headName}>{c.name}</T>
          </View>
          <View style={dc.body}>
            {rows.map(([k, v]) => (
              <View key={k} style={dc.rentRow}><T style={dc.rentK}>{k}</T><T style={dc.rentV}>{typeof v === 'number' ? `${money(v)}$` : v}</T></View>
            ))}
            {afford && c.kind === 'land' && <T style={dc.note}>Mỗi lần nâng nhà: -{money(upgradeCostOf(i))}$. Đủ bộ cùng màu: mọi mức thuê x2</T>}
            {afford && c.kind === 'station' && <T style={dc.note}>Ga nâng sao: -{money(upgradeCostOf(i))}$/sao, mỗi sao x2 tiền thuê</T>}
            <View testID="decision-cash" style={dc.cashBox}>
              <View style={dc.rentRow}><T style={dc.cashK}>Bạn đang có</T><T style={dc.cashV}>{money(cash)}$</T></View>
              <View style={dc.rentRow}>
                <T style={dc.cashK}>{afford ? 'Mua xong còn' : `Giá ${money(c.price)}$ · Còn thiếu`}</T>
                <T style={[dc.cashV, !afford && { color: C.danger }]}>{money(Math.abs(cash - c.price))}$</T>
              </View>
            </View>
            {!afford && sellBtn(c.price - cash)}
            <View style={dc.btns}>
              <Button testID="skip-btn" small variant="paper" title="Không mua" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'skip' })} />
              <Button
                testID="buy-btn"
                small
                variant="jade"
                disabled={!afford}
                title={`Mua -${money(c.price)}$`}
                style={{ flex: 1.4 }}
                onPress={() => p.onAct({ type: 'buy' })}
              />
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (g.step === 'upgrade' && g.pendingBuy !== null) {
    const i = g.pendingBuy;
    const c = TYPHU_BOARD[i];
    if (c.kind !== 'land' && c.kind !== 'station') return null;
    const station = c.kind === 'station';
    const h = g.houses[i] ?? 0;
    const cost = upgradeCostOf(i);
    const full = !station && groupCells(c.group).every((x) => g.owners[x] === p.me);
    const myStations = TYPHU_BOARD.filter((x, k) => x.kind === 'station' && g.owners[k] === p.me).length;
    const fest = g.hostCell === i ? 2 : 1;
    const rentAt = (lv: number) => (station ? stationRent(myStations, lv) : rentOf(i, lv, full)) * fest;
    // mỗi lần dừng chỉ lên đúng 1 cấp: đất trống -> cấp 1 -> 2 -> 3 -> khách sạn; ga: 1 -> 2 -> 3 sao
    const afford = cash >= cost;
    const label = (lv: number) => (station ? `${lv} sao` : lv >= TYPHU_MAX_HOUSES ? 'Khách sạn' : `Nhà cấp ${lv}`);
    const now = station ? (h === 0 ? 'Chưa có sao' : '★'.repeat(h)) : h === 0 ? 'Đất trống' : label(h);
    return (
      <View style={dc.wrap} pointerEvents="box-none">
        <View testID="upgrade-card" style={[dc.card, sticker(3)]}>
          <View style={[dc.head, { backgroundColor: station ? '#495057' : TYPHU_GROUPS[c.group].color }]}>
            <T style={dc.headSub}>{station ? 'Nhà ga của bạn' : 'Đất của bạn'} · {now}</T>
            <T numberOfLines={1} style={dc.headName}>{c.name}</T>
          </View>
          <View style={dc.body}>
            <View style={dc.rentRow}><T style={dc.rentK}>Tiền thuê hiện tại{full ? ' (đủ bộ x2)' : ''}</T><T style={dc.rentV}>{money(rentAt(h))}$</T></View>
            <View style={dc.rentRow}><T style={dc.rentK}>Lên {label(h + 1)}</T><T style={dc.rentV}>thuê {money(rentAt(h + 1))}$</T></View>
            <View testID="decision-cash" style={dc.cashBox}>
              <View style={dc.rentRow}><T style={dc.cashK}>Bạn đang có</T><T style={dc.cashV}>{money(cash)}$</T></View>
              <View style={dc.rentRow}>
                <T style={dc.cashK}>{afford ? 'Nâng xong còn' : `Giá ${money(cost)}$ · Còn thiếu`}</T>
                <T style={[dc.cashV, !afford && { color: C.danger }]}>{money(Math.abs(cash - cost))}$</T>
              </View>
            </View>
            {!afford && sellBtn(cost - cash)}
            {afford && h + 1 < maxLevelOf(i) && <T style={dc.note}>Lần sau dừng ở đây mới lên tiếp {label(h + 2)}</T>}
            <View style={dc.btns}>
              <Button testID="skip-btn" small variant="paper" title="Để sau" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'skip' })} />
              <Button
                testID="build-btn"
                small
                variant="gold"
                disabled={!afford || !p.canBuild(i)}
                title={`${station ? 'Nâng sao' : 'Nâng cấp'} -${money(cost)}$`}
                style={{ flex: 1.4 }}
                onPress={() => p.onAct({ type: 'build', cell: i })}
              />
            </View>
          </View>
        </View>
      </View>
    );
  }
  if (g.step === 'buyout' && g.buyoutOffer) {
    const { cell: i, ownerId, price } = g.buyoutOffer;
    const c = TYPHU_BOARD[i];
    if (!isTyPhuProperty(c)) return null;
    const lv = g.houses[i] ?? 0;
    const afford = cash >= price;
    const prevName = g.names[ownerId] ?? 'đối thủ';
    return (
      <View style={dc.wrap} pointerEvents="box-none">
        <View testID="buyout-card" style={[dc.card, sticker(3)]}>
          <View style={[dc.head, { backgroundColor: C.danger }]}>
            <T style={dc.headSub}>Thâu tóm địa bàn (giá 160%)</T>
            <T numberOfLines={1} style={dc.headName}>{c.name}</T>
          </View>
          <View style={dc.body}>
            <T style={dc.note}>
              Cơ hội mua lại sổ đỏ {c.name}{lv > 0 ? ` (kèm ${lv} cấp đã xây)` : ''} từ <T style={{ fontWeight: '600' }}>{prevName}</T>.
            </T>
            <View testID="decision-cash" style={dc.cashBox}>
              <View style={dc.rentRow}><T style={dc.cashK}>Bạn đang có</T><T style={dc.cashV}>{money(cash)}$</T></View>
              <View style={dc.rentRow}>
                <T style={dc.cashK}>{afford ? 'Mua đứt xong còn' : `Giá thâu tóm ${money(price)}$ · Thiếu`}</T>
                <T style={[dc.cashV, !afford && { color: C.danger }]}>{money(Math.abs(cash - price))}$</T>
              </View>
            </View>
            {!afford && sellBtn(price - cash)}
            <View style={dc.btns}>
              <Button testID="skip-btn" small variant="paper" title="Tha cho" style={{ flex: 1 }} onPress={() => p.onAct({ type: 'skip' })} />
              <Button
                testID="buyout-btn"
                small
                variant="ink"
                iconNode={<UiIcon name="Flame" size={14} color={C.onSon} strokeWidth={1.65} />}
                disabled={!afford}
                title={`Mua đứt -${money(price)}$`}
                style={{ flex: 1.5 }}
                onPress={() => p.onAct({ type: 'buyout' })}
              />
            </View>
          </View>
        </View>
      </View>
    );
  }
  return null;
}

const dc = StyleSheet.create({
  chatPeek: { position: 'absolute', left: 8, top: 8, zIndex: 45, width: 34, height: 34, borderRadius: 10, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' },
  chatPeekBadge: { position: 'absolute', top: -5, right: -5, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: C.goldSoft, borderWidth: 1, borderColor: C.goldDeep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  wrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 40, backgroundColor: 'rgba(28, 25, 23, 0.28)' },
  card: { width: 260, backgroundColor: C.paper, borderRadius: 14, overflow: 'hidden' },
  head: { paddingVertical: 8, paddingHorizontal: 10, alignItems: 'center', borderBottomWidth: 1, borderColor: C.borderSubtle },
  headSub: { color: 'rgba(255, 255, 255, 0.92)', fontSize: 10.5, lineHeight: 14, fontWeight: '500', fontVariant: ['tabular-nums'] },
  headName: { color: '#FFFFFF', fontSize: 16, lineHeight: 20, fontWeight: '600' },
  body: { padding: 10, gap: 4 },
  rentRow: { flexDirection: 'row', justifyContent: 'space-between' },
  rentK: { fontSize: 11.5, lineHeight: 15, color: C.muted, fontWeight: '500' },
  rentV: { fontSize: 12, lineHeight: 16, color: C.ink, fontWeight: '600', fontVariant: ['tabular-nums'] },
  note: { fontSize: 11.5, lineHeight: 15, color: C.secondary, textAlign: 'center' },
  btns: { flexDirection: 'row', gap: 6, marginTop: 4 },
  cashBox: { backgroundColor: C.goldSoft, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(180, 83, 9, 0.25)', paddingHorizontal: 8, paddingVertical: 5, marginTop: 4, gap: 2 },
  cashK: { fontSize: 12, lineHeight: 16, color: C.ink, fontWeight: '500' },
  cashV: { fontSize: 13, lineHeight: 17, color: C.goldDeep, fontWeight: '600', fontVariant: ['tabular-nums'] },
  pickWrap: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 40 },
  pick: { width: 272, backgroundColor: C.paper, borderRadius: 14, overflow: 'hidden' },
  pickHead: { paddingVertical: 6, paddingHorizontal: 10, alignItems: 'center', borderBottomWidth: 1, borderColor: C.borderSubtle },
  pickName: { color: '#FFFFFF', fontSize: 15, lineHeight: 19, fontWeight: '600' },
  pickBody: { paddingHorizontal: 8, paddingVertical: 6, gap: 4 },
  pickInfo: { fontSize: 11, lineHeight: 14, color: C.secondary, fontWeight: '500', fontVariant: ['tabular-nums'] },
  portalFx: { fontSize: 14, lineHeight: 19, color: C.ink, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  opt: { flexGrow: 1, flexBasis: '46%', borderRadius: 8, borderWidth: 1, paddingVertical: 4, paddingHorizontal: 6, alignItems: 'center' },
  optHouse: { backgroundColor: C.goldSoft, borderColor: 'rgba(180, 83, 9, 0.28)' },
  optLot: { backgroundColor: C.danger, borderColor: '#991B1B' },
  optTxt: { fontSize: 11.5, lineHeight: 15, fontWeight: '600', color: C.ink },
  optAmt: { fontSize: 11.5, lineHeight: 15, fontWeight: '600', color: C.jade, fontVariant: ['tabular-nums'] },
  optSub: { fontSize: 10, fontWeight: '500', color: C.secondary },
  betRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  betSide: { width: 40, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  betSideTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  festList: { gap: 4, paddingVertical: 2 },
  festRow: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: C.borderSubtle, borderRadius: 8, paddingVertical: 5, paddingHorizontal: 7, backgroundColor: '#FFFFFF' },
  festRowOn: { borderColor: '#7C3AED', backgroundColor: '#F5F3FF' },
  festDot: { width: 10, height: 10, borderRadius: 3, borderWidth: 1, borderColor: 'rgba(0,0,0,0.35)' },
  suedFace: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, backgroundColor: '#FFFFFF' },
  festName: { flex: 1, fontSize: 12, lineHeight: 15, fontWeight: '600', color: C.ink },
  festRent: { fontSize: 11.5, lineHeight: 15, fontWeight: '500', color: C.secondary, fontVariant: ['tabular-nums'] },
});

/** góc nghiêng bàn cờ 3D (nhìn từ phía người chơi) */
const TILT_DEG = 36;
/** màn hình nhỏ: nghiêng ít hơn để hàng ô phía xa không bị bóp tới mức chữ không đọc được */
const tiltDegFor = (availW: number, availH: number) => (Math.min(availW, availH) < 440 ? 24 : TILT_DEG);
const TILT_PERSP = 1100;
/** Tìm cạnh bàn vuông lớn nhất mà sau khi nghiêng 3D vẫn lọt khung, kèm độ dời để hình chiếu nằm giữa. */
function fitTilted(availW: number, availH: number, deg: number): { S: number; dy: number } {
  const th = (deg * Math.PI) / 180;
  const proj = (S: number) => {
    const a = S / 2;
    const st = TILT_PERSP / (TILT_PERSP + a * Math.sin(th));
    const sb = TILT_PERSP / (TILT_PERSP - a * Math.sin(th));
    return { h: a * Math.cos(th) * (st + sb), w: S * sb, dy: -(a * Math.cos(th) * (sb - st)) / 2 };
  };
  let lo = 200;
  let hi = 2000;
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    const pr = proj(mid);
    if (pr.h <= availH - 4 && pr.w <= availW - 4) lo = mid; else hi = mid;
  }
  const S = Math.floor(lo);
  return { S, dy: proj(S).dy };
}

const styles = StyleSheet.create({
  pokeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  pokePick: { alignItems: 'center', gap: 4, width: 96 },
  pokeFace: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, backgroundColor: C.paper },
  pokeName: { fontWeight: '600', textAlign: 'center', color: C.ink },
  stageWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  board: { backgroundColor: '#CDE6D0', borderWidth: 1, borderColor: C.borderStrong, position: 'relative', boxShadow: '0px 12px 24px rgba(31, 27, 22, 0.22)' },
  center: {
    position: 'absolute', zIndex: 4,
  },
  detailPhoto: { borderRadius: 12, borderWidth: 1, borderColor: C.borderSubtle },
  // ảnh gốc 116x80: chỉ phóng tối đa ~1,7 lần
  detailPhotoTop: { width: 197, height: 136, alignSelf: 'center', marginBottom: 8 },
  detailPhotoSide: { width: 140, height: 97 },
  detailRow: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  detailIconRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailIcon: { width: 44, height: 44 },
  detailKind: { fontWeight: '600', color: C.secondary },
  credit: { fontSize: 11, color: C.muted, marginTop: 4 },
  detailBand: { borderRadius: 8, paddingVertical: 6, paddingHorizontal: 10, borderWidth: 1, borderColor: C.borderSubtle },
  detailGroup: { color: '#FFFFFF', fontWeight: '600' },
  rents: { backgroundColor: C.mist, borderRadius: 10, borderWidth: 1, borderColor: C.borderSubtle, padding: 10, gap: 4 },
  rentRow: { flexDirection: 'row', justifyContent: 'space-between' },
});
