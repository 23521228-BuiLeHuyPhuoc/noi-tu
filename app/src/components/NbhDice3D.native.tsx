import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import type { NbhDiceProps } from './NbhDice3D';

export type { NbhDiceProps } from './NbhDice3D';
export const NBH_DICE_MS = 1000;

const DOTS: Record<number, number[]> = {
  1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function Face({ value, size }: { value: number; size: number }) {
  const pad = size * 0.16;
  const cell = (size - pad * 2) / 3;
  const d = size * 0.19;
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size * 0.2, backgroundColor: '#FBF6E8', borderWidth: 1, borderColor: 'rgba(90,70,30,0.35)',
        borderBottomWidth: Math.max(2, size * 0.05), borderBottomColor: 'rgba(150,120,60,0.55)', overflow: 'hidden',
      }}
    >
      <View style={{ position: 'absolute', left: 0, top: 0, right: 0, height: size * 0.4, backgroundColor: 'rgba(255,255,255,0.45)' }} />
      {(DOTS[value] ?? []).map((k) => (
        <View
          key={k}
          style={{
            position: 'absolute', width: d, height: d, borderRadius: d / 2, backgroundColor: value === 1 ? '#B5121B' : '#1A1A1A',
            borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.7)',
            left: pad + (k % 3) * cell + (cell - d) / 2, top: pad + Math.floor(k / 3) * cell + (cell - d) / 2,
          }}
        />
      ))}
    </View>
  );
}

/** Bản native: xúc xắc 2D lắc/xoay, nảy 3 lần, có bóng; dừng ở mặt `value` */
export function NbhDice3D({ value, seq, size, playOnMount, still, reach = 1, testID, onDone }: NbhDiceProps) {
  const S = Math.max(16, Math.round(size));
  const v = clamp(Math.round(value) || 1, 1, 6);
  const [p] = useState(() => new Animated.Value(still || !playOnMount ? 1 : 0));
  const played = useRef<number | null>(playOnMount ? null : seq);
  const [face, setFace] = useState(v);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });

  useEffect(() => {
    if (still || played.current === seq) {
      p.setValue(1);
      setFace(v);
      return;
    }
    p.setValue(0);
    const iv = setInterval(() => setFace(1 + Math.floor(Math.random() * 6)), 80);
    const stop = setTimeout(() => { clearInterval(iv); setFace(v); }, NBH_DICE_MS * 0.82);
    const a = Animated.timing(p, { toValue: 1, duration: NBH_DICE_MS, easing: Easing.linear, useNativeDriver: true });
    a.start(({ finished }) => {
      if (finished) { played.current = seq; done.current?.(); }
    });
    return () => { a.stop(); clearInterval(iv); clearTimeout(stop); };
  }, [seq, v, still, p]);

  const h = S * reach;
  const rng = [0, 0.3, 0.43, 0.56, 0.66, 0.76, 0.83, 0.9, 1];
  const ty = p.interpolate({ inputRange: rng, outputRange: [-1.1 * h, 0, -0.55 * h, 0, -0.22 * h, 0, -0.07 * h, 0, 0] });
  const tx = p.interpolate({ inputRange: [0, 0.8, 1], outputRange: [-S * 1.2 * reach, 0, 0] });
  const rot = p.interpolate({ inputRange: [0, 0.84, 1], outputRange: ['-900deg', '0deg', '0deg'] });
  const shScale = p.interpolate({ inputRange: rng, outputRange: [0.45, 1, 0.7, 1, 0.88, 1, 0.96, 1, 1] });
  const shOp = p.interpolate({ inputRange: rng, outputRange: [0.18, 0.5, 0.3, 0.5, 0.4, 0.5, 0.46, 0.5, 0.5] });
  const box = Math.round(S * 1.25);
  return (
    <View testID={testID} accessibilityLabel={`Xúc xắc ra ${v}`} pointerEvents="none" style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute', bottom: box * 0.1, width: S, height: S * 0.26, borderRadius: S, backgroundColor: '#000',
          opacity: shOp, transform: [{ translateX: tx }, { scaleX: shScale }],
        }}
      />
      <Animated.View style={{ transform: [{ translateX: tx }, { translateY: ty }, { rotate: rot }] }}>
        <Face value={face} size={S} />
      </Animated.View>
    </View>
  );
}
