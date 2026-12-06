import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Vibration, View, type LayoutChangeEvent } from 'react-native';
import type { RoomState } from '../../../shared/src/types';
import {
  NBH_DIPLOMAS, NBH_PAYDAY_MULT, NBH_SECONDS, NBH_STAGE_NAME, nbhFormatTien, nbhSalary, nbhSnakePos,
  type NbhOutcome, type NbhPlayer, type NbhStage, type NbhView,
} from '../../../shared/src/nhabachoc';
import { NBH_BOARD, NBH_CAREER_START, NBH_JOBS, NBH_SIZE } from '../../../shared/src/nhabachoc-board';
import type { Game } from '../useGame';
import { portraitOf, type PortraitSource } from '../avatars';
import { C, backdropPalette, sticker } from '../theme';
import { actionText } from '../messages';
import { useOnChange, useStableWindow } from '../hooks';
import { play } from '../sound';
import { Button, T, useFeed } from '../ui';
import { Shell } from '../components/Shell';
import { Sheet } from '../components/Sheet';
import { Portrait } from '../components/Avatar';
import { CountdownBar } from '../components/TimerBar';
import { NbhIcon } from '../components/NbhIcon';
import { fitCellName } from '../components/TyPhuCell';
import { NBH_DICE_MS, NbhDice3D } from '../components/NbhDice3D';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const GOLD = '#D99A00';
/** quân cờ bay cung cao khi dịch chuyển (ms) */
const JUMP_MS = 650;

/** chọn số cột (6–18) cho ô lớn nhất vừa khung W×H */
function pickGrid(W: number, H: number): { cols: number; raw: number } {
  let best = { cols: 9, raw: 0 };
  for (let c = 6; c <= 18; c++) {
    const r = Math.ceil(NBH_SIZE / c);
    const raw = Math.min(W / c, H / r);
    if (raw > best.raw + 0.01) best = { cols: c, raw };
  }
  return best;
}

/** 8 màu chặng, hài hòa theo vòng đời: ấm → mát → tím → hồng → vàng hưu trí */
const STAGE_ORDER: NbhStage[] = ['nha', 'mau_giao', 'cap1', 'cap2', 'cap3', 'dai_hoc', 'di_lam', 'nghi_huu'];
const STAGE_COLOR: Record<NbhStage, string> = {
  nha: '#E8A87C',
  mau_giao: '#F2CC60',
  cap1: '#8CC96E',
  cap2: '#4FB99F',
  cap3: '#4F9BE0',
  dai_hoc: '#8E7CE0',
  di_lam: '#E8788F',
  nghi_huu: '#D4A72C',
};

const KIND_NAME: Record<string, string> = {
  start: 'Xuất phát', event: 'Sự kiện', gate: 'CỔNG thi', job: 'Ô nghề', payday: 'Lĩnh lương', retire: 'Nghỉ hưu',
};

type Tone = 'good' | 'bad' | 'info';
const TONE_COLOR: Record<Tone, string> = { good: C.jade, bad: C.danger, info: C.secondary };
const TONE_BG: Record<Tone, string> = { good: C.jadeSoft, bad: C.dangerSoft, info: C.mist };

/** người dùng bật "giảm chuyển động" của hệ điều hành */
function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let on = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (on) setReduce(v); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { on = false; sub.remove(); };
  }, []);
  return reduce;
}

/** nhịp nhấp nháy dùng chung 0↔1 (một vòng lặp cho cả màn; giảm chuyển động thì đứng yên ở 1) */
function usePulse(reduce: boolean): Animated.Value {
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduce) { pulse.setValue(1); return; }
    pulse.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 620, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
      Animated.timing(pulse, { toValue: 0, duration: 620, easing: Easing.inOut(Easing.sin), useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [pulse, reduce]);
  return pulse;
}

/** icon Noto Emoji (Google) cho mọi emoji của game; thiếu thì Fluent / chữ emoji hệ thống */
function Emo({ emoji, size = 14 }: { emoji: string; size?: number }) {
  return <NbhIcon emoji={emoji} size={size} />;
}

// ================= Dữ liệu suy ra từ bàn cờ =================

/** lương nghề cao nhất trong bảng kết quả của ô nghề / ô đi làm (null nếu không phải; ô CỔNG có dòng bỏ học đi làm cũng không hiện) */
const CELL_SALARY: (number | null)[] = NBH_BOARD.map((c) => {
  if (c.kind === 'gate' || c.stage !== 'di_lam') return null;
  let best: number | null = null;
  for (const o of c.outcomes ?? []) {
    const s = o.job ? NBH_JOBS[o.job]?.salary : undefined;
    if (s !== undefined && (best === null || s > best)) best = s;
  }
  return best;
});

function outcomeTone(o: NbhOutcome | undefined): Tone {
  if (!o) return 'info';
  let s = 0;
  if (o.tien) s += Math.sign(o.tien);
  if (o.raise) s += Math.sign(o.raise);
  if (o.job || o.diploma || o.pass) s += 1;
  if (o.loseJob || o.retake || o.skip) s -= 1;
  if (o.move) s += Math.sign(o.move);
  return s > 0 ? 'good' : s < 0 ? 'bad' : 'info';
}

function facesLabel(faces: number[]): string {
  const f = [...faces].sort((a, b) => a - b);
  const out: string[] = [];
  let i = 0;
  while (i < f.length) {
    let j = i;
    while (j + 1 < f.length && f[j + 1] === f[j] + 1) j++;
    out.push(j > i ? `${f[i]}–${f[j]}` : `${f[i]}`);
    i = j + 1;
  }
  return out.join(', ');
}

function effectTags(o: NbhOutcome): { key: string; label: string; tone: Tone }[] {
  const t: { key: string; label: string; tone: Tone }[] = [];
  if (o.tien) t.push({ key: 'tien', label: `${o.tien > 0 ? '+' : '−'}${Math.abs(o.tien)}tr`, tone: o.tien > 0 ? 'good' : 'bad' });
  if (o.job) {
    const j = NBH_JOBS[o.job];
    t.push({ key: 'job', label: `💼 ${j ? `${j.name} (${j.salary}tr)` : o.job}`, tone: 'good' });
  }
  if (o.loseJob) t.push({ key: 'lose', label: '❌ mất việc', tone: 'bad' });
  if (o.raise) t.push({ key: 'raise', label: `📈 ${o.raise > 0 ? '+' : '−'}${Math.abs(o.raise)}tr/lượt`, tone: o.raise > 0 ? 'good' : 'bad' });
  if (o.diploma) t.push({ key: 'dip', label: `🎓 ${NBH_DIPLOMAS[o.diploma].name}`, tone: 'good' });
  if (o.pass) t.push({ key: 'pass', label: '✅ qua cổng', tone: 'good' });
  if (o.retake) t.push({ key: 'retake', label: '🔁 thi lại', tone: 'bad' });
  if (o.skip) t.push({ key: 'skip', label: `😴 mất ${o.skip} lượt`, tone: 'bad' });
  if (o.move) t.push({ key: 'move', label: o.move > 0 ? `⏭ tiến ${o.move} ô` : `⏮ lùi ${Math.abs(o.move)} ô`, tone: o.move > 0 ? 'good' : 'bad' });
  if (o.goto !== undefined) {
    const to = NBH_BOARD[o.goto];
    t.push({ key: 'goto', label: `⏭ tới ${to?.short ?? `ô ${o.goto + 1}`}`, tone: to && o.goto < 0 ? 'bad' : 'info' });
  }
  if (o.again) t.push({ key: 'again', label: '🎲 đổ thêm', tone: 'good' });
  return t;
}

// ================= Xúc xắc =================

const DOTS: Record<number, number[]> = {
  0: [], 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};

function DiceFace({ value, size, dot = C.ink, bg = '#FFFFFF', mark }: { value: number; size: number; dot?: string; bg?: string; mark?: string }) {
  const pad = size * 0.16;
  const cell = (size - pad * 2) / 3;
  const d = size * 0.19;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.2, backgroundColor: bg, borderWidth: 1.5, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
      {(DOTS[clamp(Math.round(value), 0, 6)] ?? []).map((k) => (
        <View
          key={k}
          style={{
            position: 'absolute', width: d, height: d, borderRadius: d / 2, backgroundColor: dot,
            left: pad + (k % 3) * cell + (cell - d) / 2, top: pad + Math.floor(k / 3) * cell + (cell - d) / 2,
          }}
        />
      ))}
      {mark ? <T style={{ fontSize: size * 0.5, fontWeight: '800', color: C.muted }}>{mark}</T> : null}
    </View>
  );
}

/** Xúc xắc lắc ngắn khi `seq` đổi (không lắc ở lần hiện đầu tiên) */
function RollingDie({ seq, value, size }: { seq: number; value: number; size: number }) {
  const [face, setFace] = useState(value);
  const [rolling, setRolling] = useState(false);
  useOnChange(seq, () => setRolling(true));
  useEffect(() => {
    if (!rolling) return;
    const iv = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 70);
    const to = setTimeout(() => setRolling(false), NBH_DICE_MS);
    return () => { clearInterval(iv); clearTimeout(to); };
  }, [rolling]);
  return <DiceFace value={rolling ? face : value} size={size} />;
}

/** khay tung xúc xắc lớn giữa khung bàn: xúc xắc 3D lăn vào rồi dừng, số "+N ô" bật lên, rồi mờ dần (không chặn thao tác) */
function DiceThrowBody({ d, name, hex, size, reduce }: { d: NonNullable<NbhView['dice']>; name: string; hex: string; size: number; reduce: boolean }) {
  const { styles, fs } = useUi();
  const [fade] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => {
    const a = Animated.sequence([
      Animated.timing(fade, { toValue: 1, duration: 120, useNativeDriver: false }),
      Animated.delay(1330),
      Animated.timing(fade, { toValue: 0, duration: 350, useNativeDriver: false }),
    ]);
    a.start();
    const b = Animated.sequence([
      Animated.delay(reduce ? 0 : NBH_DICE_MS),
      Animated.spring(pop, { toValue: 1, friction: 4.5, tension: 150, useNativeDriver: false }),
    ]);
    b.start();
    return () => { a.stop(); b.stop(); };
  }, [fade, pop, reduce]);
  const badge = Math.round(34 * fs);
  return (
    <Animated.View testID="nbh-dice-throw" pointerEvents="none" style={[styles.throwWrap, { opacity: fade }]}>
      <View style={[styles.throwGlow, { width: size * 3.1, height: size * 2.3 }]} />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <NbhDice3D testID="nbh-dice-3d" value={d.value} seq={d.seq} size={size} playOnMount still={reduce} reach={0.85} />
        <Animated.View
          style={[
            styles.throwBadge, { borderColor: hex, opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }] },
          ]}
        >
          <T style={[styles.throwNum, { fontSize: badge, lineHeight: Math.round(badge * 1.15) }]}>+{d.value} ô</T>
        </Animated.View>
        <Animated.View style={{ opacity: pop }}>
          <T numberOfLines={1} style={styles.throwWho}>{name} đổ được {d.value}</T>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

function DiceThrow({ dice, players, hexOf, size, reduce }: {
  dice: NbhView['dice']; players: NbhView['players']; hexOf: (id: string) => string; size: number; reduce: boolean;
}) {
  const [seen, setSeen] = useState(dice?.seq ?? 0);
  const [cur, setCur] = useState<NonNullable<NbhView['dice']> | null>(null);
  if (dice && dice.seq !== seen) {
    setSeen(dice.seq);
    setCur(dice);
  }
  useEffect(() => {
    if (!cur) return;
    const t = setTimeout(() => setCur((c) => (c && c.seq === cur.seq ? null : c)), 2000);
    return () => clearTimeout(t);
  }, [cur]);
  if (!cur) return null;
  return <DiceThrowBody key={cur.seq} d={cur} name={players[cur.playerId]?.name ?? '?'} hex={players[cur.playerId] ? hexOf(cur.playerId) : GOLD} size={size} reduce={reduce} />;
}

// ================= Banner chuyển lượt =================

const SPARKS = [
  { l: '3%', t: -7, s: 11 }, { l: '27%', t: -11, s: 8 }, { l: '58%', t: -9, s: 10 }, { l: '90%', t: -6, s: 12 },
  { l: '10%', b: -9, s: 9 }, { l: '44%', b: -11, s: 11 }, { l: '80%', b: -9, s: 8 },
];

function TurnBannerBody({ id, name, src, hex, mine, phase, round, slideW, reduce, pulse }: {
  id: string; name: string; src: PortraitSource; hex: string; mine: boolean; phase: string; round: number; slideW: number; reduce: boolean; pulse: Animated.Value;
}) {
  const { styles, fs } = useUi();
  const [x] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.sequence([
      Animated.timing(x, { toValue: 1, duration: reduce ? 150 : 280, easing: Easing.out(Easing.back(1.1)), useNativeDriver: false }),
      Animated.delay(reduce ? 900 : 740),
      Animated.timing(x, { toValue: 2, duration: reduce ? 200 : 300, easing: Easing.in(Easing.cubic), useNativeDriver: false }),
    ]);
    a.start();
    if (mine && !reduce && Platform.OS !== 'web') Vibration.vibrate(35);
    return () => a.stop();
  }, [x, reduce, mine]);
  const travel = reduce ? 0 : slideW;
  const tx = x.interpolate({ inputRange: [0, 1, 2], outputRange: [-travel, 0, travel] });
  const op = x.interpolate({ inputRange: [0, 0.5, 1.5, 2], outputRange: [0, 1, 1, 0] });
  const glowOp = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.85] });
  const glowSc = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
  const w = Math.min(slideW - 24, Math.round(360 * fs));
  return (
    <Animated.View testID="nbh-turn-banner" pointerEvents="none" style={[styles.bannerWrap, { opacity: op, transform: [{ translateX: tx }] }]}>
      <View style={{ width: w }}>
        {mine ? <Animated.View style={[styles.bannerGlow, { opacity: glowOp, transform: [{ scale: glowSc }] }]} /> : null}
        <View style={[styles.banner, mine ? styles.bannerMine : { borderColor: hex }]}>
          <View style={[styles.bannerBar, { backgroundColor: mine ? '#B07A00' : hex }]} />
          <Portrait p={src} size={Math.round((mine ? 50 : 44) * fs)} border={2} active={mine} />
          <View style={{ flex: 1, minWidth: 0 }}>
            {mine ? (
              <>
                <T numberOfLines={1} style={styles.bannerMineTxt}>LƯỢT CỦA BẠN!</T>
                <T numberOfLines={1} style={styles.bannerSub}>{phase === 'fate' ? 'Quay số phận nào!' : 'Đổ xúc xắc nào!'}</T>
              </>
            ) : (
              <>
                <T numberOfLines={1} style={styles.bannerTxt}>Lượt của <T style={{ color: hex }}>{name}</T></T>
                <T numberOfLines={1} style={styles.bannerSub}>Vòng {round}</T>
              </>
            )}
          </View>
        </View>
        {mine ? SPARKS.map((s, i) => (
          <Animated.View
            key={`${id}${i}`}
            style={{
              position: 'absolute', left: s.l as `${number}%`, ...(s.t !== undefined ? { top: s.t } : { bottom: s.b }), width: s.s, height: s.s,
              backgroundColor: '#FFF3B0', borderWidth: 1.5, borderColor: '#FFB800', transform: [{ rotate: '45deg' }, { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: i % 2 ? [0.5, 1.25] : [1.25, 0.5] }) }],
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: i % 2 ? [0.3, 1] : [1, 0.3] }),
            }}
          />
        )) : null}
      </View>
    </Animated.View>
  );
}

function TurnBanner({ view, me, srcOf, hexOf, slideW, reduce, pulse }: {
  view: NbhView; me: string; srcOf: Record<string, PortraitSource>; hexOf: (id: string) => string; slideW: number; reduce: boolean; pulse: Animated.Value;
}) {
  const key = view.phase === 'ended' || !view.players[view.turn] ? '' : `${view.turn}|${view.round}`;
  const [seen, setSeen] = useState('');
  const [cur, setCur] = useState<{ k: string; id: string } | null>(null);
  if (key && key !== seen) {
    setSeen(key);
    setCur({ k: key, id: view.turn });
  }
  useEffect(() => {
    if (!cur) return;
    const t = setTimeout(() => setCur((c) => (c && c.k === cur.k ? null : c)), reduce ? 1350 : 1450);
    return () => clearTimeout(t);
  }, [cur, reduce]);
  const p = cur ? view.players[cur.id] : undefined;
  if (!cur || !p) return null;
  return (
    <TurnBannerBody
      key={cur.k}
      id={cur.id}
      name={p.name}
      src={srcOf[cur.id] ?? { avatar: 0 }}
      hex={hexOf(cur.id)}
      mine={cur.id === me}
      phase={view.phase}
      round={view.round}
      slideW={slideW}
      reduce={reduce}
      pulse={pulse}
    />
  );
}

// ================= Đường đi: nối các ô liên tiếp bằng đường + mũi tên =================

const PathLayer = memo(function PathLayer({ cs, cols }: { cs: number; cols: number }) {
  const els: ReactNode[] = [];
  const th = clamp(cs * 0.09, 2.5, 8);
  const a = clamp(cs * 0.1, 3, 9);
  for (let i = 0; i < NBH_SIZE - 1; i++) {
    const [r1, c1] = nbhSnakePos(i, cols);
    const [r2, c2] = nbhSnakePos(i + 1, cols);
    const x1 = c1 * cs + cs / 2;
    const y1 = r1 * cs + cs / 2;
    const x2 = c2 * cs + cs / 2;
    const y2 = r2 * cs + cs / 2;
    const horiz = r1 === r2;
    els.push(
      <View
        key={`l${i}`}
        style={{
          position: 'absolute', backgroundColor: '#C9B99C',
          left: horiz ? Math.min(x1, x2) : x1 - th / 2, top: horiz ? y1 - th / 2 : Math.min(y1, y2),
          width: horiz ? Math.abs(x2 - x1) : th, height: horiz ? th : Math.abs(y2 - y1),
        }}
      />,
    );
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const dx = Math.sign(x2 - x1);
    const dy = Math.sign(y2 - y1);
    const len = a * 1.5;
    const tri = dx !== 0
      ? {
        left: mx - len / 2, top: my - a, borderTopWidth: a, borderBottomWidth: a,
        borderTopColor: 'transparent', borderBottomColor: 'transparent',
        ...(dx > 0 ? { borderLeftWidth: len, borderLeftColor: '#8F7B58' } : { borderRightWidth: len, borderRightColor: '#8F7B58' }),
      }
      : {
        left: mx - a, top: my - len / 2, borderLeftWidth: a, borderRightWidth: a,
        borderLeftColor: 'transparent', borderRightColor: 'transparent',
        ...(dy > 0 ? { borderTopWidth: len, borderTopColor: '#8F7B58' } : { borderBottomWidth: len, borderBottomColor: '#8F7B58' }),
      };
    els.push(<View key={`a${i}`} style={[{ position: 'absolute', width: 0, height: 0 }, tri]} />);
  }
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>{els}</View>;
});

// ================= Ô bàn cờ =================

/** viền + nền nhạt màu người tới lượt, nhấp nháy theo `pulse` dùng chung */
function RingPulse({ color, pulse }: { color: string; pulse: Animated.Value }) {
  const { styles } = useUi();
  const op = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });
  const fill = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.05, 0.3] });
  return (
    <>
      <Animated.View pointerEvents="none" style={[styles.ringFill, { backgroundColor: color, opacity: fill }]} />
      <Animated.View pointerEvents="none" style={[styles.ring, { borderColor: color, opacity: op }]} />
    </>
  );
}

const BoardCell = memo(function BoardCell({ index, x, y, size, ring, pulse, onPress }: {
  index: number; x: number; y: number; size: number; ring: string | null; pulse: Animated.Value; onPress: (i: number) => void;
}) {
  const c = NBH_BOARD[index];
  const color = STAGE_COLOR[c.stage];
  const gate = c.kind === 'gate';
  const retire = c.kind === 'retire';
  const salary = CELL_SALARY[index];
  const w = size;
  const band = clamp(w * 0.09, 2.5, 9);
  const gateFs = clamp(w * 0.17, 5.5, 15);
  const topH = gate ? Math.round(gateFs * 1.35) : band;
  const tagFs = clamp(w * 0.17, 6, 15);
  const tagText = salary !== null ? `💼${salary}tr` : c.kind === 'payday' ? `×${NBH_PAYDAY_MULT}` : null;
  const tagH = tagText ? Math.round(tagFs * 1.2) : 0;
  const inner = w - topH - 2;
  const emoji = clamp(Math.min(w * 0.5, (inner - tagH) * 0.52), 11, 54);
  const fit = fitCellName(c.short, w - 3, Math.max(8, inner - tagH - emoji), clamp(w * 0.22, 6, 20), 5.5);
  return (
    <Pressable
      testID={`nbh-cell-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`${index + 1}. ${c.name}`}
      onPress={() => onPress(index)}
      style={[
        styles.cell,
        { left: x, top: y, width: w, height: w, backgroundColor: retire ? '#FFE9A0' : `${color}38` },
        (gate || retire) && { borderColor: GOLD, borderWidth: 2 },
      ]}
    >
      <View style={[{ height: topH, alignItems: 'center', justifyContent: 'center', backgroundColor: gate ? GOLD : color }]}>
        {gate ? <T style={{ fontSize: gateFs, lineHeight: Math.round(gateFs * 1.2), fontWeight: '900', color: '#3F2C00' }}>CỔNG</T> : null}
      </View>
      <View style={styles.cellBody}>
        <Emo emoji={c.emoji} size={emoji} />
        <T numberOfLines={fit.lines + 1} style={[styles.cellName, { fontSize: fit.fs, lineHeight: fit.lh }]}>{c.short}</T>
        {tagText ? <T style={{ fontSize: tagFs, lineHeight: tagH, fontWeight: '800', color: salary !== null ? '#7A4B00' : C.jade }}>{tagText}</T> : null}
      </View>
      {ring ? <RingPulse color={ring} pulse={pulse} /> : null}
    </Pressable>
  );
});

// ================= Quân cờ =================

const Pawn = memo(function Pawn({ x, y, size, duration, color, src, turn, waiting, name, hop, labelBelow, pulse, reduce, z }: {
  x: number; y: number; size: number; duration: number; color: string; src: PortraitSource; turn: boolean; waiting: boolean; name: string;
  /** 0 = trượt thẳng; 1 = nhảy vòng cung từng ô; 2 = bay cung cao (dịch chuyển) */
  hop: 0 | 1 | 2; labelBelow: boolean; pulse: Animated.Value; reduce: boolean; z: number;
}) {
  const [v] = useState(() => new Animated.ValueXY({ x, y }));
  const [h] = useState(() => new Animated.Value(1));
  const last = useRef({ x, y });
  useEffect(() => {
    const moved = last.current.x !== x || last.current.y !== y;
    last.current = { x, y };
    const a = Animated.timing(v, { toValue: { x, y }, duration, easing: Easing.linear, useNativeDriver: false });
    a.start();
    let b: Animated.CompositeAnimation | null = null;
    if (hop && moved && !reduce) {
      h.setValue(0);
      b = Animated.timing(h, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: false });
      b.start();
    }
    return () => { a.stop(); b?.stop(); };
  }, [v, h, x, y, duration, hop, reduce]);
  const outer = size + 4;
  const lift = hop === 2 ? size * 1.7 : size * 0.55;
  const hopY = h.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -0.75 * lift, -lift, -0.75 * lift, 0] });
  const hopS = h.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, hop === 2 ? 1.3 : 1.08, 1] });
  const glowOp = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.6] });
  const glowSc = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.18] });
  const bob = pulse.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.16] });
  const labelFs = Math.max(10, Math.round(size * 0.3));
  const glowD = outer * 1.95;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pawnWrap,
        { width: outer, height: outer, marginLeft: -outer / 2, marginTop: -outer / 2, zIndex: z, transform: [...v.getTranslateTransform(), { translateY: hopY }] },
      ]}
    >
      {turn ? (
        <Animated.View
          style={{
            position: 'absolute', left: (outer - glowD) / 2, top: (outer - glowD) / 2 + outer * 0.12, width: glowD, height: glowD, borderRadius: glowD / 2,
            backgroundColor: color, borderWidth: 2, borderColor: color, opacity: glowOp, transform: [{ scale: glowSc }],
          }}
        />
      ) : null}
      <Animated.View style={{ width: outer, height: outer, transform: [{ translateY: waiting && !reduce ? bob : 0 }, { scale: Animated.multiply(hopS, turn ? 1.15 : 1) }] }}>
        <View
          style={[
            styles.pawn,
            { width: outer, height: outer, borderRadius: outer / 2, borderColor: turn ? GOLD : color, borderWidth: turn ? 3 : 2 },
          ]}
        >
          <Portrait p={src} size={size - (turn ? 2 : 0)} border={0} />
        </View>
        {turn ? (
          <View style={[styles.pawnLabelBox, labelBelow ? { top: outer * 1.04 } : { bottom: outer * 1.04 }]}>
            <View style={[styles.pawnLabel, { backgroundColor: color }]}>
              <T numberOfLines={1} style={[styles.pawnLabelTxt, { fontSize: labelFs, lineHeight: Math.round(labelFs * 1.25) }]}>{name}</T>
            </View>
          </View>
        ) : null}
      </Animated.View>
    </Animated.View>
  );
});

// ================= Bảng xúc xắc của ô =================

function OutcomeTable({ outcomes, hi, compact }: { outcomes: NbhOutcome[]; hi: number | null; compact: boolean }) {
  const { styles } = useUi();
  return (
    <View style={{ gap: compact ? 3 : 5 }}>
      {outcomes.map((o, i) => {
        const tags = effectTags(o);
        const on = hi === i;
        const dim = hi !== null && !on;
        return (
          <View
            key={i}
            testID={`nbh-outcome-${i}`}
            style={[styles.orow, compact && { paddingVertical: 3 }, on && styles.orowOn, dim && { opacity: 0.38 }]}
          >
            <View style={[styles.faces, on && { backgroundColor: C.goldDeep }]}>
              <T style={[styles.facesTxt, on && { color: '#FFF' }]}>{facesLabel(o.faces)}</T>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T style={styles.otext}>{o.text}</T>
              {tags.length > 0 && (
                <View style={styles.tagRow}>
                  {tags.map((g) => (
                    <View key={g.key} style={[styles.tag, { backgroundColor: TONE_BG[g.tone] }]}>
                      <T style={[styles.tagTxt, { color: TONE_COLOR[g.tone] }]}>{g.label}</T>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ================= Bảng số phận =================

function FatePanel({ view, me, busy, compact, onFate, maxH }: {
  view: NbhView; me: string; busy: boolean; compact: boolean; onFate: () => void; maxH?: number;
}) {
  const { styles, fs, reduce } = useUi();
  const f = view.fate!;
  const cell = NBH_BOARD[f.cell];
  const outcomes = cell?.outcomes ?? [];
  const who = view.players[f.playerId]?.name ?? '?';
  const mine = f.playerId === me;
  const value = f.value;

  const [shownFor, setShownFor] = useState<number | null>(null);
  const shown = value !== null && shownFor === value;
  useEffect(() => {
    if (value === null) return;
    // chờ xúc xắc 3D tung xong rồi mới hiện kết quả
    const t = setTimeout(() => setShownFor(value), reduce ? 200 : NBH_DICE_MS + 50);
    return () => clearTimeout(t);
  }, [value, reduce]);

  const hi = shown ? f.outcomeIndex : null;
  const res = hi !== null ? outcomes[hi] : undefined;
  const tone = res ? outcomeTone(res) : 'info';
  const dieSize = Math.round((compact ? 48 : 56) * fs);
  const dieS = Math.round(dieSize * 0.8);
  const dieBox = Math.round(dieS * 1.25);
  return (
    <View
      testID="nbh-fate-panel"
      style={[styles.fatePanel, sticker(2), maxH ? { maxHeight: maxH } : null, shown && { borderColor: TONE_COLOR[tone] }]}
    >
      <View style={styles.rowC}>
        <Emo emoji={cell?.emoji ?? '🎲'} size={Math.round((compact ? 28 : 32) * fs)} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T numberOfLines={1} style={styles.panelTitle}>{cell?.name}</T>
          <T numberOfLines={1} style={styles.hint}>
            {mine ? 'Bạn' : who} · {cell ? NBH_STAGE_NAME[cell.stage] : ''}{cell?.kind === 'gate' ? ' · CỔNG' : ''}
          </T>
        </View>
        {value === null
          ? (
            <View style={{ width: dieBox, height: dieBox, alignItems: 'center', justifyContent: 'center' }}>
              <DiceFace value={0} size={dieS} mark="?" />
            </View>
          )
          : <NbhDice3D testID="nbh-fate-dice" value={value} seq={f.seq} size={dieS} playOnMount still={reduce} reach={0.5} />}
      </View>
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingBottom: 2 }} showsVerticalScrollIndicator={false}>
        <OutcomeTable outcomes={outcomes} hi={hi} compact={compact} />
      </ScrollView>
      {shown && f.note ? <T testID="nbh-fate-note" style={styles.note}>{f.note}</T> : null}
      {value === null && (
        mine ? (
          <Pressable
            testID="nbh-fate"
            accessibilityRole="button"
            disabled={busy}
            onPress={onFate}
            style={({ pressed }) => [styles.bigBtn, pressed && { opacity: 0.8 }, busy && { opacity: 0.6 }]}
          >
            <Emo emoji="🎲" size={Math.round(22 * fs)} />
            <T style={styles.bigBtnTxt}>Quay số phận</T>
          </Pressable>
        ) : (
          <T testID="nbh-fate-wait" style={styles.waitTxt}>{who} đang quay số phận…</T>
        )
      )}
    </View>
  );
}

// ================= HUD lượt =================

function Hud({ view, me, game, src, hex, pulse, busy, onRoll, big }: {
  view: NbhView; me: string; game: Game; src: PortraitSource | undefined; hex: string | null; pulse: Animated.Value; busy: boolean; onRoll: () => void; big: boolean;
}) {
  const { styles, fs, reduce } = useUi();
  const turnP = view.players[view.turn];
  const myTurn = view.turn === me && view.phase !== 'ended';
  const canRoll = view.phase === 'roll' && myTurn;
  const dice = view.dice;
  const dsz = Math.round((big ? 44 : 40) * fs);
  const name = turnP?.name ?? '?';
  const status = myTurn
    ? 'Lượt của bạn!'
    : view.phase === 'roll' ? `${name} đang đổ xúc xắc…`
      : view.phase === 'moving' ? `${name} đang di chuyển…`
        : view.phase === 'fate' ? `${name} quay số phận…`
          : view.phase === 'result' ? 'Kết quả số phận'
            : 'Kết thúc';
  return (
    <View testID="nbh-hud" style={[styles.hud, sticker(1), hex ? { borderColor: hex, borderWidth: 2 } : null]}>
      {hex ? <View pointerEvents="none" style={[styles.hudTint, { backgroundColor: hex }]} /> : null}
      <View style={styles.hudRow}>
        {src && (big || !canRoll) && <Portrait p={src} size={Math.round((big ? 38 : 36) * fs)} border={2} active={myTurn} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T numberOfLines={1} style={styles.hudName}>
            <T style={styles.hudRound}>Vòng {view.round} · </T>{name}
          </T>
          <T testID="nbh-turn" numberOfLines={1} style={[styles.hudStatus, myTurn && { color: C.goldDeep, fontWeight: '800' }]}>{status}</T>
        </View>
        <View style={styles.rowC}>
          {dice ? <RollingDie seq={dice.seq} value={dice.value} size={dsz} /> : <DiceFace value={0} size={dsz} bg={C.mist} />}
        </View>
        {canRoll && (
          <Animated.View style={reduce ? undefined : { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] }}>
            <Pressable
              testID="nbh-roll"
              accessibilityRole="button"
              disabled={busy}
              onPress={onRoll}
              style={({ pressed }) => [styles.rollBtn, pressed && { opacity: 0.8 }, busy && { opacity: 0.6 }]}
            >
              <Emo emoji="🎲" size={Math.round(22 * fs)} />
              <T style={styles.rollTxt}>Đổ xúc xắc</T>
            </Pressable>
          </Animated.View>
        )}
      </View>
      <CountdownBar endsAt={view.endsAt} total={view.phaseSec} clockOffset={game.clockOffset} testID="nbh-timer" />
    </View>
  );
}

// ================= Thẻ người chơi =================

const PlayerCard = memo(function PlayerCard({ p, src, isMe, isTurn, compact, hex, pulse }: {
  p: NbhPlayer; src: PortraitSource; isMe: boolean; isTurn: boolean; compact: boolean; hex: string; pulse: Animated.Value;
}) {
  const { styles, fs } = useUi();
  const job = p.job ? NBH_JOBS[p.job] : undefined;
  const salary = nbhSalary(p, NBH_JOBS);
  const badges: { key: string; text: string; tone: Tone }[] = [];
  if (p.skip > 0) badges.push({ key: 'skip', text: `😴 mất ${p.skip} lượt`, tone: 'bad' });
  if (p.retake) badges.push({ key: 'retake', text: '🔁 thi lại', tone: 'bad' });
  if (p.retireRank !== null) badges.push({ key: 'ret', text: `🏖️ nghỉ hưu #${p.retireRank}`, tone: 'good' });
  if (p.finalTurns !== null && p.retireRank === null) badges.push({ key: 'ft', text: `còn ${p.finalTurns} lượt`, tone: 'info' });
  return (
    <View
      testID={`nbh-player-${p.id}`}
      style={[styles.pcard, sticker(1), compact ? styles.pcardCompact : styles.pcardWide, isTurn && styles.pcardTurn, isTurn && { borderColor: hex, backgroundColor: `${hex}22` }]}
    >
      {isTurn ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.pcardGlow, { borderColor: hex, opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }]}
        />
      ) : null}
      <View style={styles.pcardTop}>
        <View style={[styles.pcardPortrait, { borderColor: hex }]}>
          <Portrait p={src} size={Math.round((compact ? 28 : 32) * fs)} border={0} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.rowC}>
            <T numberOfLines={1} style={[styles.pname, { flexShrink: 1 }]}>{p.name}</T>
            {isMe && <T style={styles.meTag}>Bạn</T>}
          </View>
          <View style={styles.rowC}>
            <Emo emoji="💰" size={Math.round(15 * fs)} />
            <T testID={`nbh-tien-${p.id}`} style={[styles.stat, p.tien < 0 && { color: C.danger }]}>{nbhFormatTien(p.tien)}</T>
            {isTurn ? <T testID={`nbh-turntag-${p.id}`} style={[styles.turnTag, { backgroundColor: hex }]}>ĐANG ĐI</T> : null}
          </View>
        </View>
      </View>
      <View style={styles.rowC}>
        {job ? <Emo emoji={job.emoji} size={Math.round(15 * fs)} /> : null}
        <T numberOfLines={1} style={[styles.jobTxt, !job && { color: C.muted }]}>
          {job ? `${job.name} · ${nbhFormatTien(salary)}/lượt` : p.pos < NBH_CAREER_START ? 'Chưa đi làm' : 'Thất nghiệp'}
        </T>
      </View>
      {(p.diplomas.length > 0 || badges.length > 0) && (
        <View style={styles.emojiRow}>
          {p.diplomas.map((d) => <Emo key={d} emoji={NBH_DIPLOMAS[d].emoji} size={Math.round(15 * fs)} />)}
          {badges.map((b) => (
            <View key={b.key} style={[styles.badge, { backgroundColor: TONE_BG[b.tone] }]}>
              <T style={[styles.badgeTxt, { color: TONE_COLOR[b.tone] }]}>{b.text}</T>
            </View>
          ))}
        </View>
      )}
    </View>
  );
});

// ================= Chú giải chặng =================

const Legend = memo(function Legend() {
  const { styles } = useUi();
  return (
    <View style={styles.legend}>
      {STAGE_ORDER.map((s) => (
        <View key={s} style={styles.legendChip}>
          <View style={[styles.legendDot, { backgroundColor: STAGE_COLOR[s] }]} />
          <T style={styles.legendTxt}>{NBH_STAGE_NAME[s]}</T>
        </View>
      ))}
      <View style={styles.legendChip}>
        <View style={[styles.legendDot, { backgroundColor: GOLD }]} />
        <T style={styles.legendTxt}>CỔNG</T>
      </View>
    </View>
  );
});

// ================= Màn hình =================

export function NhaBacHocScreen({ game, room }: { game: Game; room: RoomState }) {
  const view = room.game as NbhView;
  const me = game.me ?? '';
  const isHost = room.hostId === me;
  const feed = useFeed();
  const activeThemeId = room.settings.roomTheme ?? game.user?.equipped?.roomTheme ?? 'son_mac_dinh';
  const pal = backdropPalette(activeThemeId);
  const { width, height } = useStableWindow();
  const landLow = height < 520 && width >= 600;
  const wide = width >= 900 || landLow;
  const tablet = !wide && width >= 600;
  const fs = landLow ? 1 : wide ? (width >= 1600 ? 1.25 : width >= 1280 ? 1.15 : 1.05) : tablet ? 1.1 : 1;
  const styles = useMemo(() => makeStyles(fs), [fs]);
  const reduce = useReduceMotion();
  const pulse = usePulse(reduce);
  const ui = useMemo(() => ({ fs, styles, reduce }), [fs, styles, reduce]);
  const [area, setArea] = useState<{ w: number; h: number } | null>(null);
  const [vp, setVp] = useState<{ w: number; h: number } | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const stripRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const stripW = useRef(0);
  const cardPos = useRef<Record<string, { x: number; w: number }>>({});
  const [detail, setDetail] = useState<number | null>(null);
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setArea((a) => (a && Math.abs(a.w - w) < 1 && Math.abs(a.h - h) < 1 ? a : { w, h }));
  }, []);
  const onVpLayout = useCallback((e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setVp((a) => (a && Math.abs(a.w - w) < 1 && Math.abs(a.h - h) < 1 ? a : { w, h }));
  }, []);

  // ---- người chơi ----
  const srcOf = useMemo(() => {
    const m: Record<string, PortraitSource> = {};
    view.order.forEach((id, i) => {
      const p = room.players.find((x) => x.id === id);
      m[id] = p ?? { avatar: i };
    });
    return m;
  }, [room.players, view.order]);
  const hexOf = useCallback((id: string) => portraitOf(srcOf[id] ?? { avatar: 0 }).hex, [srcOf]);

  // ---- animation quân cờ ----
  type Anim = { seq: number; id: string; steps: number[]; idx: number; jump: boolean };
  const mv = view.movement;
  const [seenSeq, setSeenSeq] = useState(mv?.seq ?? 0);
  const [anim, setAnim] = useState<Anim | null>(null);
  if (mv && mv.seq !== seenSeq) {
    setSeenSeq(mv.seq);
    if (mv.jump || mv.path.length === 0) {
      setAnim(mv.path.length ? { seq: mv.seq, id: mv.playerId, steps: [mv.path[mv.path.length - 1]], idx: 0, jump: true } : null);
    } else {
      setAnim({ seq: mv.seq, id: mv.playerId, steps: [mv.from, ...mv.path], idx: 0, jump: false });
    }
  }
  useEffect(() => {
    if (!anim) return;
    const last = anim.idx >= anim.steps.length - 1;
    const t = setTimeout(
      () => setAnim((a) => (a && a.seq === anim.seq ? (last ? null : { ...a, idx: a.idx + 1 }) : a)),
      last ? (anim.jump ? JUMP_MS : NBH_SECONDS.stepMs + 40) : anim.idx === 0 ? 60 : NBH_SECONDS.stepMs,
    );
    return () => clearTimeout(t);
  }, [anim]);

  // ---- âm thanh ----
  useOnChange(view.dice?.seq ?? 0, (s) => { if (s) play('dice', { speakerId: null }); });
  useOnChange(view.fate && view.fate.value !== null ? view.fate.seq : 0, (s) => {
    if (!s) return;
    play('dice', { speakerId: null });
    const f = view.fate;
    const o = f && f.outcomeIndex !== null ? NBH_BOARD[f.cell]?.outcomes?.[f.outcomeIndex] : undefined;
    const tone = outcomeTone(o);
    setTimeout(() => {
      if (tone === 'good') play(o?.tien && o.tien > 0 ? 'coin' : 'sparkle', { speakerId: null });
      else if (tone === 'bad') play('sad', { speakerId: null });
      else play('reveal', { speakerId: null });
    }, NBH_DICE_MS + 50);
  });
  useOnChange(`${view.turn}|${view.round}|${view.phase === 'roll'}`, () => {
    if (view.turn === me && (view.phase === 'roll' || view.phase === 'fate')) play('turn', { speakerId: null });
  });

  // ---- hành động ----
  const send = async (a: Parameters<Game['act']>[0]) => {
    if (busy) return;
    setBusy(true);
    const res = await game.act(a);
    setBusy(false);
    if (!res.ok) {
      play('error', { speakerId: game.me });
      feed(actionText[res.reason] ?? 'Không thực hiện được', 'bad');
    }
  };
  const onRoll = () => void send({ type: 'nbh_roll' });
  const onCell = useCallback((i: number) => setDetail(i), []);

  // ---- hình học bàn ----
  const shellMax = wide ? (width >= 1200 ? Math.min(width, 1600) : undefined) : tablet ? 800 : undefined;
  const areaW = area?.w ?? Math.max(300, Math.min(width, shellMax ?? (wide ? 1120 : 640)) - 28);
  const areaH = area?.h ?? Math.max(300, height - 110);
  const SIDE = landLow ? 250 : clamp(areaW * 0.27, 320, 420);
  let cols: number;
  let cs: number;
  let scrolls = false;
  if (wide) {
    const bw = areaW - SIDE - 12;
    const g = pickGrid(bw, areaH - 4);
    if (landLow && g.raw < 48) {
      // điện thoại xoay ngang: không vừa một màn thì cho bàn cuộn dọc, ô ≥ ~50px
      cols = clamp(Math.floor(bw / 52), 6, 12);
      cs = Math.floor(clamp(bw / cols, 24, 96));
      scrolls = true;
    } else {
      cols = g.cols;
      cs = Math.floor(clamp(g.raw, 24, 96));
    }
  } else {
    const vw = vp?.w ?? areaW;
    const vh = vp?.h ?? Math.max(240, areaH - 230);
    const g = pickGrid(vw, vh - 4);
    if (g.raw >= (tablet ? 56 : 50)) {
      cols = g.cols;
      cs = Math.floor(clamp(g.raw, 24, 96));
    } else {
      // không vừa một màn: bàn cuộn dọc, 6–7 cột để ô to dễ bấm
      cols = Math.floor(vw / 7) >= 54 ? 7 : 6;
      cs = Math.floor(clamp(vw / cols, 24, 96));
      scrolls = true;
    }
  }
  const rows = Math.ceil(NBH_SIZE / cols);
  const boardW = cols * cs;
  const boardH = rows * cs;
  const inset = clamp(cs * 0.07, 1.5, 6);
  const cellSize = cs - inset * 2;
  const pawnSize = Math.round(clamp(cs * 0.5, 14, 48));

  const dispCell = (id: string) => (anim && anim.id === id ? anim.steps[anim.idx] : view.players[id]?.pos ?? 0);
  const turnCell = dispCell(view.turn);
  const turnHex = view.players[view.turn] ? hexOf(view.turn) : null;

  const isTurnOf = (id: string) => id === view.turn && view.phase !== 'ended';

  const groups = new Map<number, string[]>();
  for (const id of view.order) {
    if (!view.players[id]) continue;
    const c = dispCell(id);
    groups.set(c, [...(groups.get(c) ?? []), id]);
  }
  const pawns = view.order.flatMap((id) => {
    const p = view.players[id];
    if (!p) return [];
    const cell = dispCell(id);
    const [r, c] = nbhSnakePos(cell, cols);
    const grp = groups.get(cell) ?? [id];
    const k = grp.indexOf(id);
    const n = grp.length;
    const off = pawnSize * 0.55;
    const col = n === 1 ? 0 : (k % 3) - (Math.min(n, 3) - 1) / 2;
    const row = n <= 3 ? 0 : Math.floor(k / 3) - 0.5;
    const x = c * cs + cs / 2 + col * off;
    const y = r * cs + cs / 2 + row * off + (n > 1 ? pawnSize * 0.1 : 0);
    const walking = anim && anim.id === id;
    return [(
      <Pawn
        key={id}
        x={x}
        y={y}
        size={pawnSize}
        duration={walking ? (anim.jump ? JUMP_MS : NBH_SECONDS.stepMs) : 320}
        color={hexOf(id)}
        src={srcOf[id] ?? { avatar: 0 }}
        turn={isTurnOf(id)}
        waiting={isTurnOf(id) && (view.phase === 'roll' || (view.phase === 'fate' && view.fate?.value === null))}
        name={p.name}
        hop={walking ? (anim.jump ? 2 : 1) : 0}
        labelBelow={r === 0}
        pulse={pulse}
        reduce={reduce}
        z={isTurnOf(id) ? 20 : 10 + k}
      />
    )];
  });

  const cells = useMemo(() => NBH_BOARD.map((_, i) => {
    const [r, c] = nbhSnakePos(i, cols);
    return { i, x: c * cs + inset, y: r * cs + inset };
  }), [cols, cs, inset]);

  const showFate = (view.phase === 'fate' || view.phase === 'result') && !!view.fate && !anim;
  const fatePanel = showFate ? (
    <FatePanel key={view.fate!.seq} view={view} me={me} busy={busy} compact={!wide} onFate={onRoll} maxH={wide ? undefined : Math.round((vp?.h ?? 400) * 0.6)} />
  ) : null;
  // bảng số phận là bottom sheet cố định trên khung nhìn bàn (không nằm trong phần cuộn);
  // bàn vừa một màn thì đặt ở nửa đối diện ô đang tra bảng để không che quân cờ
  const fateRow = view.fate ? nbhSnakePos(view.fate.cell, cols)[0] : 0;
  const overlayAtBottom = scrolls || fateRow < rows / 2;

  // bàn cuộn: tự cuộn theo quân cờ đang đi / người tới lượt
  const followCell = anim ? anim.steps[anim.idx] : turnCell;
  useEffect(() => {
    const vh = wide ? areaH : vp?.h;
    if (!scrolls || !vh) return;
    const r = nbhSnakePos(followCell, cols)[0];
    const y = Math.max(0, r * cs + cs / 2 - vh * (showFate && !wide ? 0.2 : 0.42));
    scrollRef.current?.scrollTo({ y, animated: true });
  }, [wide, scrolls, vp, areaH, followCell, cols, cs, showFate]);

  const board = (
    <View testID="nbh-board" style={[styles.board, { width: boardW, height: boardH }]}>
      <PathLayer cs={cs} cols={cols} />
      {cells.map((c) => (
        <BoardCell key={c.i} index={c.i} x={c.x} y={c.y} size={cellSize} ring={c.i === turnCell ? turnHex : null} pulse={pulse} onPress={onCell} />
      ))}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>{pawns}</View>
    </View>
  );

  const playerCards = view.order.filter((id) => view.players[id]).map((id) => {
    const card = (
      <PlayerCard
        key={id}
        p={view.players[id]}
        src={srcOf[id] ?? { avatar: 0 }}
        isMe={id === me}
        isTurn={isTurnOf(id)}
        compact={!wide}
        hex={hexOf(id)}
        pulse={pulse}
      />
    );
    if (wide) return card;
    return (
      <View key={id} onLayout={(e) => { cardPos.current[id] = { x: e.nativeEvent.layout.x, w: e.nativeEvent.layout.width }; }}>{card}</View>
    );
  });

  // điện thoại: dải thẻ cuộn ngang tới thẻ của người tới lượt
  const stripKey = wide || view.phase === 'ended' ? '' : view.turn;
  useEffect(() => {
    if (!stripKey) return;
    const t = setTimeout(() => {
      const c = cardPos.current[stripKey];
      if (!c) return;
      stripRef.current?.scrollTo({ x: Math.max(0, c.x - (stripW.current - c.w) / 2), animated: !reduce });
    }, 60);
    return () => clearTimeout(t);
  }, [stripKey, reduce]);

  const logs = view.log.slice(-5).reverse();
  const logEl = (
    <View testID="nbh-log" style={[styles.logBox, sticker(1)]}>
      {logs.length === 0 && <T style={styles.hint}>Hành trình bắt đầu…</T>}
      {logs.map((l) => (
        <View key={l.id} style={styles.logRow}>
          <View style={[styles.logDot, { backgroundColor: l.who && view.players[l.who] ? hexOf(l.who) : TONE_COLOR[l.tone ?? 'info'] }]} />
          <T style={[styles.logTxt, { color: TONE_COLOR[l.tone ?? 'info'] }]}>{l.text}</T>
        </View>
      ))}
    </View>
  );
  const hostRow = isHost ? (
    <View style={styles.hostRow}>
      <T style={[styles.hint, { color: pal.muted }]}>Chủ phòng</T>
      <Button testID="nbh-end" small variant="paper" title="Tổng kết" onPress={() => setEnding(true)} />
    </View>
  ) : null;
  const hud = <Hud view={view} me={me} game={game} src={srcOf[view.turn]} hex={turnHex} pulse={pulse} busy={busy} onRoll={onRoll} big={wide} />;

  // lớp hiệu ứng nằm trên khung bàn (không chặn thao tác): banner chuyển lượt + khay tung xúc xắc
  const fxLayer = (
    <View pointerEvents="none" style={styles.fxLayer}>
      <TurnBanner view={view} me={me} srcOf={srcOf} hexOf={hexOf} slideW={areaW} reduce={reduce} pulse={pulse} />
      <DiceThrow dice={view.dice} players={view.players} hexOf={hexOf} size={wide ? 92 : 76} reduce={reduce} />
    </View>
  );

  const d = detail !== null ? NBH_BOARD[detail] : null;
  const standing = detail !== null ? view.order.filter((id) => view.players[id]?.pos === detail) : [];
  const fb = d?.fallbackJob ? NBH_JOBS[d.fallbackJob] : undefined;

  return (
    <StyleCtx.Provider value={ui}>
    <Shell game={game} room={room} scroll={false} hideStrip wide={wide} maxWidth={shellMax}>
      <View style={styles.root} onLayout={onLayout}>
        {wide ? (
          <View style={styles.wideRow}>
            {scrolls ? (
              <View style={{ width: boardW }}>
                <ScrollView ref={scrollRef} style={{ width: boardW, flexGrow: 0 }} showsVerticalScrollIndicator={false}>{board}</ScrollView>
                {fxLayer}
              </View>
            ) : (
              <View style={{ width: boardW }}>{board}{fxLayer}</View>
            )}
            <ScrollView style={{ flex: 1, minWidth: 0 }} contentContainerStyle={styles.sideCol}>
              {hud}
              {fatePanel}
              <View style={styles.grid}>{playerCards}</View>
              {logEl}
              <Legend />
              {hostRow}
            </ScrollView>
          </View>
        ) : (
          <View style={{ flex: 1, minHeight: 0, gap: 6 }}>
            {hud}
            <View style={{ flex: 1, minHeight: 0 }} onLayout={onVpLayout}>
              <ScrollView
                ref={scrollRef}
                style={{ flex: 1 }}
                contentContainerStyle={styles.sideCol}
                showsVerticalScrollIndicator={false}
              >
                <View style={{ alignSelf: 'center' }}>{board}</View>
                <Legend />
                {logEl}
                {hostRow}
              </ScrollView>
              {fatePanel ? (
                <View pointerEvents="box-none" style={[styles.overlay, overlayAtBottom ? { bottom: 6 } : { top: 6 }]}>{fatePanel}</View>
              ) : null}
              {fxLayer}
            </View>
            <ScrollView
              ref={stripRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.strip}
              contentContainerStyle={styles.stripRow}
              onLayout={(e) => { stripW.current = e.nativeEvent.layout.width; }}
            >
              {playerCards}
            </ScrollView>
          </View>
        )}
      </View>

      {d && detail !== null && (
        <Sheet title={d.name} onClose={() => setDetail(null)}>
          <View style={styles.rowC}>
            <Emo emoji={d.emoji} size={Math.round(44 * fs)} />
            <View style={{ flex: 1, gap: 4 }}>
              <View style={styles.chips}>
                <View style={[styles.chip, { backgroundColor: `${STAGE_COLOR[d.stage]}55` }]}><T style={styles.chipTxt}>{NBH_STAGE_NAME[d.stage]}</T></View>
                <View style={[styles.chip, d.kind === 'gate' && { backgroundColor: '#FFF1BD', borderColor: GOLD }]}><T style={styles.chipTxt}>{KIND_NAME[d.kind] ?? d.kind}</T></View>
                <View style={styles.chip}><T style={styles.chipTxt}>Ô {detail + 1}</T></View>
              </View>
            </View>
          </View>
          <T style={styles.sheetDesc}>{d.desc}</T>
          {d.requires && (
            <T style={[styles.hint, { color: '#7A4B00' }]}>
              Cần {NBH_DIPLOMAS[d.requires].emoji} {NBH_DIPLOMAS[d.requires].name}
              {fb ? ` — thiếu bằng: làm ${fb.emoji} ${fb.name} (${fb.salary}tr/lượt)` : ''}
            </T>
          )}
          {d.kind === 'gate' && <T style={styles.hint}>CỔNG thi chuyển cấp: bắt buộc dừng lại; chưa qua thì lượt sau phải quay lại tại đây.</T>}
          {d.kind === 'payday' && <T style={styles.hint}>Ngày lĩnh lương: nhận gấp {NBH_PAYDAY_MULT} lần lương.</T>}
          {standing.length > 0 && <T style={styles.hint}>Đang đứng ở đây: {standing.map((id) => view.players[id].name).join(', ')}</T>}
          {d.outcomes && d.outcomes.length > 0 && (
            <View style={{ gap: 6 }}>
              <T style={styles.panelTitle}>🎲 Bảng xúc xắc số phận</T>
              <OutcomeTable outcomes={d.outcomes} hi={null} compact={false} />
            </View>
          )}
        </Sheet>
      )}

      {ending && (
        <Sheet title="Tổng kết ván" onClose={() => setEnding(false)}>
          <T style={{ color: C.secondary, fontSize: Math.round(14 * fs) }}>Kết thúc ván ngay bây giờ và tính điểm theo số tiền hiện có?</T>
          <Button
            testID="nbh-end-confirm"
            title="Tổng kết"
            variant="ink"
            onPress={() => { setEnding(false); void send({ type: 'end' }); }}
          />
          <Button title="Chơi tiếp" variant="paper" onPress={() => setEnding(false)} />
        </Sheet>
      )}
    </Shell>
    </StyleCtx.Provider>
  );
}

/** style theo hệ số scale thiết bị `fs` (chữ không nhỏ hơn 11px) */
function makeStyles(fs: number) {
  const z = (n: number) => Math.round(n * fs * 2) / 2;
  const t = (n: number) => Math.max(11, z(n));
  return StyleSheet.create({
    root: { flex: 1, minHeight: 0 },
    wideRow: { flex: 1, flexDirection: 'row', gap: 12, minHeight: 0 },
    sideCol: { gap: z(8), paddingBottom: 8 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: z(6) },
    strip: { flexGrow: 0, flexShrink: 0 },
    stripRow: { gap: z(6), paddingHorizontal: 1, paddingBottom: 2 },
    rowC: { flexDirection: 'row', alignItems: 'center', gap: z(5) },

    board: { backgroundColor: '#F3EBDD', borderWidth: 0, borderRadius: 6, overflow: 'hidden' },
    cell: { position: 'absolute', borderWidth: 0.75, borderColor: 'rgba(31,27,22,0.45)', borderRadius: 4, overflow: 'hidden' },
    cellBody: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 0, paddingHorizontal: 1 },
    cellName: { color: C.ink, fontWeight: '700', textAlign: 'center', letterSpacing: -0.2 },
    ring: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderWidth: 3, borderRadius: 4 },
    ringFill: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 4 },
    pawnWrap: { position: 'absolute', left: 0, top: 0 },
    pawn: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF', overflow: 'hidden' },
    pawnLabelBox: { position: 'absolute', left: -60, right: -60, alignItems: 'center' },
    pawnLabel: { maxWidth: 120, borderRadius: 8, paddingHorizontal: 6, borderWidth: 1.5, borderColor: '#FFFFFF' },
    pawnLabelTxt: { color: '#FFFFFF', fontWeight: '800', textShadowColor: 'rgba(0,0,0,0.65)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
    overlay: { position: 'absolute', left: 6, right: 6, zIndex: 50 },
    fxLayer: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 60, alignItems: 'center', justifyContent: 'center' },

    throwWrap: { alignItems: 'center', justifyContent: 'center' },
    throwGlow: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(30,20,10,0.26)' },
    throwBadge: {
      backgroundColor: '#1F1B16', borderWidth: 3, borderRadius: 16, paddingHorizontal: z(16), paddingVertical: z(2),
      shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 6, shadowOffset: { width: 0, height: 3 },
    },
    throwNum: { color: '#FFD23F', fontWeight: '900', letterSpacing: 0.5 },
    throwWho: { fontSize: t(12.5), fontWeight: '700', color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.75)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },

    bannerWrap: { position: 'absolute', left: 0, right: 0, top: '10%', alignItems: 'center' },
    banner: {
      flexDirection: 'row', alignItems: 'center', gap: z(10), backgroundColor: C.paper, borderRadius: 14, borderWidth: 2.5,
      paddingVertical: z(8), paddingRight: z(14), paddingLeft: z(14), overflow: 'hidden',
    },
    bannerMine: { backgroundColor: '#FFD23F', borderColor: '#B07A00', borderWidth: 3 },
    bannerGlow: { position: 'absolute', left: -8, right: -8, top: -8, bottom: -8, borderRadius: 22, backgroundColor: 'rgba(255,200,0,0.5)' },
    bannerBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: z(7) },
    bannerTxt: { fontSize: t(18), fontWeight: '800', color: C.ink },
    bannerMineTxt: { fontSize: t(21), fontWeight: '900', color: '#3F2C00', letterSpacing: 0.5 },
    bannerSub: { fontSize: t(12.5), fontWeight: '700', color: '#6B5A3A' },

    hud: { backgroundColor: C.paper, borderRadius: 12, paddingHorizontal: z(9), paddingVertical: z(7), gap: 4 },
    hudTint: { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 10, opacity: 0.12 },
    hudRow: { flexDirection: 'row', alignItems: 'center', gap: z(8) },
    hudName: { fontSize: t(15), fontWeight: '700', color: C.ink },
    hudRound: { fontSize: t(12.5), fontWeight: '600', color: C.muted },
    hudStatus: { fontSize: t(13), fontWeight: '600', color: C.secondary },
    rollBtn: {
      flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.gold, borderRadius: 12,
      borderWidth: 1, borderColor: 'rgba(180,83,9,0.45)', paddingHorizontal: z(13), height: Math.max(44, z(44)),
    },
    rollTxt: { color: C.ink, fontWeight: '800', fontSize: t(15) },

    fatePanel: {
      backgroundColor: C.paper, borderRadius: 12, borderWidth: 2, borderColor: GOLD, padding: z(9), gap: z(7),
    },
    panelTitle: { fontSize: t(15), fontWeight: '700', color: C.ink },
    hint: { fontSize: t(12.5), fontWeight: '500', color: C.secondary },
    note: { fontSize: t(13.5), fontWeight: '700', color: C.goldDeep, textAlign: 'center' },
    waitTxt: { fontSize: t(14.5), fontWeight: '700', color: C.secondary, textAlign: 'center', paddingVertical: 4 },
    bigBtn: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.gold, borderRadius: 14,
      borderWidth: 1, borderColor: 'rgba(180,83,9,0.45)', height: Math.max(50, z(50)),
    },
    bigBtnTxt: { color: C.ink, fontWeight: '800', fontSize: t(17) },

    orow: {
      flexDirection: 'row', alignItems: 'flex-start', gap: z(7), borderRadius: 8, paddingVertical: z(5), paddingHorizontal: z(5),
      backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.borderSubtle,
    },
    orowOn: { backgroundColor: C.goldSoft, borderColor: C.goldDeep, borderWidth: 2 },
    faces: { minWidth: z(36), paddingHorizontal: 4, paddingVertical: 2, borderRadius: 6, backgroundColor: C.mist, alignItems: 'center' },
    facesTxt: { fontSize: t(13), fontWeight: '800', color: C.ink, fontVariant: ['tabular-nums'] },
    otext: { fontSize: t(14), lineHeight: z(18.5), fontWeight: '600', color: C.ink },
    tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
    tag: { borderRadius: 5, paddingHorizontal: 4, paddingVertical: 1 },
    tagTxt: { fontSize: t(11.5), fontWeight: '700' },

    pcard: { backgroundColor: C.paper, borderRadius: 10, padding: z(7), gap: z(3) },
    pcardCompact: { width: z(168) },
    pcardWide: { flexGrow: 1, flexBasis: z(165), minWidth: z(150) },
    pcardTurn: { backgroundColor: C.goldSoft, borderColor: C.goldDeep, borderWidth: 2 },
    pcardGlow: { position: 'absolute', left: -1, top: -1, right: -1, bottom: -1, borderRadius: 10, borderWidth: 4 },
    turnTag: {
      marginLeft: 'auto', fontSize: t(10.5), fontWeight: '900', color: '#FFFFFF', borderRadius: 5, paddingHorizontal: 4, paddingVertical: 1, overflow: 'hidden', flexShrink: 0,
      textShadowColor: 'rgba(0,0,0,0.5)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1.5,
    },
    pcardTop: { flexDirection: 'row', alignItems: 'center', gap: z(6) },
    pcardPortrait: { borderRadius: 20, borderWidth: 2, overflow: 'hidden' },
    pname: { fontSize: t(13.5), fontWeight: '700', color: C.ink },
    meTag: { fontSize: t(11), fontWeight: '700', color: C.secondary, backgroundColor: C.mist, borderRadius: 4, paddingHorizontal: 4, overflow: 'hidden' },
    stat: { fontSize: t(13.5), fontWeight: '800', color: C.ink, fontVariant: ['tabular-nums'] },
    jobTxt: { flex: 1, fontSize: t(12), fontWeight: '600', color: C.ink },
    emojiRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 3 },
    badge: { borderRadius: 6, paddingHorizontal: 4, paddingVertical: 1 },
    badgeTxt: { fontSize: t(11), fontWeight: '700' },

    chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
    chip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: C.mist, borderWidth: 1, borderColor: C.borderSubtle, maxWidth: '100%' },
    chipTxt: { fontSize: t(12.5), fontWeight: '600', color: C.secondary },
    sheetDesc: { fontSize: t(15.5), lineHeight: z(21.5), color: C.ink },

    legend: { flexDirection: 'row', flexWrap: 'wrap', gap: z(5) },
    legendChip: {
      flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: z(6), paddingVertical: z(2), borderRadius: 6,
      backgroundColor: C.paper, borderWidth: 1, borderColor: C.borderSubtle,
    },
    legendDot: { width: z(9), height: z(9), borderRadius: z(5) },
    legendTxt: { fontSize: t(11.5), fontWeight: '600', color: C.secondary },

    logBox: { backgroundColor: C.paper, borderRadius: 10, padding: z(9), gap: z(4) },
    logRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
    logDot: { width: 7, height: 7, borderRadius: 4, marginTop: z(6) },
    logTxt: { flex: 1, fontSize: t(13.5), lineHeight: z(18.5), fontWeight: '500' },
    hostRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  });
}

type UiCtx = { fs: number; styles: ReturnType<typeof makeStyles>; reduce: boolean };
const styles = makeStyles(1);
const StyleCtx = createContext<UiCtx>({ fs: 1, styles, reduce: false });
const useUi = () => useContext(StyleCtx);
