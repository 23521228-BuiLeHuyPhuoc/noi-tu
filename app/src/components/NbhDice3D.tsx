import { useEffect, useRef } from 'react';

/** Xúc xắc 3D của "Nhà Bác Học" (web: khối lập phương CSS 3D thật). Bản native: NbhDice3D.native.tsx (2D). */
export interface NbhDiceProps {
  /** mặt ngửa (1–6) */
  value: number;
  /** đổi seq thì tung lại (không tung ở lần hiện đầu tiên trừ khi `playOnMount`) */
  seq: number;
  /** cạnh khối lập phương (px) */
  size: number;
  /** tung ngay khi hiện */
  playOnMount?: boolean;
  /** giảm chuyển động: nằm yên ở mặt `value` */
  still?: boolean;
  /** tầm bay (độ cao nảy + quãng lăn vào), 1 = đủ lớn */
  reach?: number;
  testID?: string;
  onDone?: () => void;
}

export const NBH_DICE_MS = 1000;

/** phép xoay đưa mặt v (đặt bởi FACE_CSS) hướng về người xem */
const ORIENT: Record<number, string> = {
  1: '', 6: 'rotateY(-180deg)', 3: 'rotateY(-90deg)', 4: 'rotateY(90deg)', 2: 'rotateX(90deg)', 5: 'rotateX(-90deg)',
};
const FACE_CSS: Record<number, string> = {
  1: '', 6: 'rotateY(180deg)', 3: 'rotateY(90deg)', 4: 'rotateY(-90deg)', 2: 'rotateX(-90deg)', 5: 'rotateX(90deg)',
};
/** màu nền từng mặt: shading nhẹ theo hướng mặt */
const FACE_BG: Record<number, string> = {
  1: 'linear-gradient(145deg,#FFFFFA,#F1E9D6)',
  2: 'linear-gradient(160deg,#F2EAD8,#E3D8C0)',
  3: 'linear-gradient(145deg,#F9F3E3,#EBE1CB)',
  4: 'linear-gradient(145deg,#EEE5D0,#DDD1B6)',
  5: 'linear-gradient(160deg,#FCF7EA,#EFE6D1)',
  6: 'linear-gradient(145deg,#ECE3CE,#DBCFB3)',
};
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 2], [1, 0], [1, 2], [2, 0], [2, 2]],
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const easeOut = (u: number) => 1 - (1 - u) ** 3;

function rng(seed: number): () => number {
  let a = (seed * 2654435761 + 12345) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** các đoạn nảy: [bắt đầu, kết thúc, đỉnh (đơn vị cạnh xúc xắc)] — rơi xuống rồi nảy 3 lần, thấp dần */
const BOUNCES: [number, number, number][] = [[0.3, 0.56, 0.55], [0.56, 0.76, 0.22], [0.76, 0.9, 0.07]];

/** độ cao (đơn vị cạnh) tại thời điểm chuẩn hoá t∈[0,1] */
function heightAt(t: number): number {
  if (t < 0.3) {
    const u = t / 0.3;
    return 1.1 * (1 - u) + 0.3 * 4 * u * (1 - u);
  }
  for (const [a, b, peak] of BOUNCES) {
    if (t >= a && t < b) {
      const u = (t - a) / (b - a);
      return peak * 4 * u * (1 - u);
    }
  }
  return 0;
}

interface Throw { ax: number; ay: number; az: number; spin: number; startX: number }
function throwOf(seq: number): Throw {
  const r = rng(seq);
  const v: [number, number, number] = [r() - 0.5, r() - 0.5, r() - 0.5];
  const l = Math.hypot(...v) || 1;
  return {
    ax: v[0] / l, ay: v[1] / l, az: v[2] / l,
    spin: (2 + r() * 1.5) * 360 * (r() < 0.5 ? -1 : 1),
    startX: (r() < 0.5 ? -1 : 1) * (1.2 + r() * 0.5),
  };
}

const TILT = 'rotateX(-13deg) rotateY(17deg)';

function poseAt(cube: HTMLElement | null, shadow: HTMLElement | null, S: number, reach: number, th: Throw, value: number, t: number): void {
  const spinU = easeOut(clamp(t / 0.84, 0, 1));
  const ang = th.spin * (1 - spinU);
  const x = th.startX * reach * S * (1 - easeOut(clamp(t / 0.8, 0, 1)));
  const h = heightAt(t) * reach;
  if (cube) {
    cube.style.transform = `translate3d(${x.toFixed(2)}px,${(-h * S).toFixed(2)}px,0) ${TILT} rotate3d(${th.ax.toFixed(3)},${th.ay.toFixed(3)},${th.az.toFixed(3)},${ang.toFixed(2)}deg) ${ORIENT[value] ?? ''}`;
  }
  if (shadow) {
    const hn = clamp(h / 1.1, 0, 1);
    shadow.style.transform = `translate3d(${x.toFixed(2)}px,${(S * 0.5).toFixed(2)}px,0) scale(${(1 - 0.5 * hn).toFixed(3)})`;
    shadow.style.opacity = String((0.5 * (1 - 0.65 * hn)).toFixed(3));
  }
}

export function NbhDice3D({ value, seq, size, playOnMount, still, reach = 1, testID, onDone }: NbhDiceProps) {
  const S = Math.max(16, Math.round(size));
  const v = clamp(Math.round(value) || 1, 1, 6);
  const cube = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLDivElement>(null);
  /** seq đã tung xong (không tung lại khi chỉ đổi kích thước) */
  const played = useRef<number | null>(playOnMount ? null : seq);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  useEffect(() => {
    const th = throwOf(seq);
    if (still || played.current === seq) {
      poseAt(cube.current, shadow.current, S, reach, th, v, 1);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      const t = clamp((performance.now() - t0) / NBH_DICE_MS, 0, 1);
      poseAt(cube.current, shadow.current, S, reach, th, v, t);
      if (t < 1) raf = requestAnimationFrame(tick);
      else { played.current = seq; done.current?.(); }
    };
    poseAt(cube.current, shadow.current, S, reach, th, v, 0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seq, v, S, reach, still]);

  const box = Math.round(S * 1.25);
  const pip = S * 0.19;
  return (
    <div
      data-testid={testID}
      data-value={v}
      role="img"
      aria-label={`Xúc xắc ra ${v}`}
      style={{ position: 'relative', width: box, height: box, flexShrink: 0, pointerEvents: 'none' }}
    >
      <div style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, perspective: S * 6, transformStyle: 'preserve-3d' }}>
        <div
          ref={shadow}
          style={{
            position: 'absolute', left: -S * 0.5, top: -S * 0.14, width: S, height: S * 0.28, borderRadius: '50%',
            background: 'radial-gradient(ellipse, rgba(0,0,0,0.65) 0%, rgba(0,0,0,0) 72%)', opacity: 0.5,
          }}
        />
        <div
          ref={cube}
          style={{ position: 'absolute', left: -S / 2, top: -S / 2, width: S, height: S, transformStyle: 'preserve-3d', willChange: 'transform' }}
        >
          {[1, 2, 3, 4, 5, 6].map((f) => (
            <div
              key={f}
              style={{
                position: 'absolute', left: 0, top: 0, width: S, height: S, boxSizing: 'border-box', background: FACE_BG[f],
                border: '1px solid rgba(90,70,30,0.28)', borderRadius: S * 0.2, backfaceVisibility: 'hidden',
                boxShadow: `inset 0 0 ${S * 0.14}px rgba(120,92,40,0.28), inset 0 ${S * 0.02}px 0 rgba(255,255,255,0.8)`,
                transform: `${FACE_CSS[f]} translateZ(${S / 2}px)`,
              }}
            >
              {PIPS[f].map(([r, c], k) => (
                <div
                  key={k}
                  style={{
                    position: 'absolute', width: pip, height: pip, borderRadius: '50%', marginLeft: -pip / 2, marginTop: -pip / 2,
                    left: `${[24, 50, 76][c]}%`, top: `${[24, 50, 76][r]}%`,
                    background: f === 1 ? 'radial-gradient(circle at 35% 30%,#F0555C,#B5121B 70%)' : 'radial-gradient(circle at 35% 30%,#4A4A4A,#141414 75%)',
                    boxShadow: `inset 0 ${S * 0.02}px ${S * 0.03}px rgba(0,0,0,0.55), 0 1px 0 rgba(255,255,255,0.75)`,
                  }}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
