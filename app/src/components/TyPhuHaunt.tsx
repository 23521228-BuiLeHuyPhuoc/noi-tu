import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  TYPHU_BOARD, TYPHU_GROUPS, TYPHU_HAUNT_PULL, TYPHU_HAUNT_RATE, baseRentAt, hauntLoot, isTyPhuProperty,
} from '../../../shared/src/typhu';
import type { GameAction, TyPhuView } from '../../../shared/src/types';
import { C } from '../theme';
import { Button, T } from '../ui';
import { Image } from './Image';
import { Sheet } from './Sheet';

const fmt = (n: number) => n.toLocaleString('vi-VN');

/** Bảng của hồn ma (người đã phá sản): chọn nạn nhân rồi chọn trò ám. Mỗi vòng được ám 1 lần. */
export function TyPhuHaunt(p: {
  g: TyPhuView;
  nameOf: (id: string) => string;
  colorOf: (id: string) => string;
  portraitUriOf: (id: string) => string;
  /** quân đang đi: chờ dừng hẳn mới ám được */
  busy: boolean;
  onAct: (a: GameAction) => void;
  onClose: () => void;
}) {
  const { g } = p;
  const [picked, setPicked] = useState<string | null>(null);
  const [choosingCell, setChoosingCell] = useState(false);
  const targets = g.hauntable ?? [];
  // nạn nhân vừa bị hồn ma khác ám mất thì chọn lại
  const target = picked !== null && targets.includes(picked) ? picked : targets.length === 1 ? targets[0] : null;
  const dark = g.blackouts ?? [];
  const cells = target === null ? [] : TYPHU_BOARD
    .flatMap((c, i) => (isTyPhuProperty(c) && g.owners[i] === target && !dark.includes(i) ? [i] : []))
    .sort((a, b) => baseRentAt(b, g.owners, g.houses) - baseRentAt(a, g.owners, g.houses));
  const loot = target === null ? 0 : hauntLoot(g.cash[target] ?? 0);
  const canPull = target !== null && !(target in g.jail) && (g.pos[target] ?? 0) > 0 && (g.currentPlayerId !== target || g.step === 'roll');

  return (
    <Sheet title="Hồn ma báo oán" onClose={p.onClose}>
      <T style={styles.note}>Mỗi vòng bạn ám được 1 người. Chọn nạn nhân:</T>
      <View style={styles.row}>
        {targets.map((id) => (
          <Pressable
            key={id}
            testID={`haunt-pick-${id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: id === target }}
            accessibilityLabel={`Ám ${p.nameOf(id)}`}
            onPress={() => { setPicked(id); setChoosingCell(false); }}
            style={[styles.person, id === target && styles.personOn]}
          >
            <Image source={{ uri: p.portraitUriOf(id) }} style={[styles.face, { borderColor: p.colorOf(id) }]} />
            <T numberOfLines={1} style={styles.name}>{p.nameOf(id)}</T>
            <T style={styles.cash}>{fmt(g.cash[id] ?? 0)}$</T>
          </Pressable>
        ))}
      </View>
      {target !== null && !choosingCell && (
        <View style={styles.tricks}>
          <Button
            testID="haunt-steal" small variant="danger" disabled={p.busy || loot <= 0}
            title={`Giật ${Math.round(TYPHU_HAUNT_RATE * 100)}% tiền mặt (${fmt(loot)}$)`}
            onPress={() => p.onAct({ type: 'tp_haunt', target, kind: 'steal' })}
          />
          <Button
            testID="haunt-pull" small variant="ink" disabled={p.busy || !canPull}
            title={`Kéo lùi ${TYPHU_HAUNT_PULL} ô`}
            onPress={() => p.onAct({ type: 'tp_haunt', target, kind: 'pull' })}
          />
          <Button
            testID="haunt-blackout" small variant="paper" disabled={p.busy || cells.length === 0}
            title={cells.length === 0 ? 'Cúp điện (chưa có đất)' : 'Cúp điện 1 ô, khỏi thu thuê'}
            onPress={() => setChoosingCell(true)}
          />
        </View>
      )}
      {target !== null && choosingCell && (
        <View style={styles.row}>
          {cells.map((i) => {
            const c = TYPHU_BOARD[i];
            const color = c.kind === 'land' ? TYPHU_GROUPS[c.group].color : '#495057';
            return (
              <Pressable
                key={i}
                testID={`haunt-cell-${i}`}
                accessibilityRole="button"
                disabled={p.busy}
                onPress={() => p.onAct({ type: 'tp_haunt', target, kind: 'blackout', cell: i })}
                style={[styles.cell, { borderColor: color, backgroundColor: color + '22' }]}
              >
                <T style={styles.name}>{c.name}</T>
                <T style={styles.cash}>thuê {fmt(baseRentAt(i, g.owners, g.houses))}$</T>
              </Pressable>
            );
          })}
        </View>
      )}
      {p.busy && <T style={styles.note}>Chờ quân cờ dừng lại rồi ám nhé.</T>}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  note: { color: C.muted, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  person: { alignItems: 'center', gap: 2, width: 92, padding: 6, borderRadius: 12, borderWidth: 2, borderColor: 'transparent' },
  personOn: { borderColor: '#7C3AED', backgroundColor: '#EDE9FE' },
  face: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, backgroundColor: C.paper },
  name: { fontWeight: '600', fontSize: 13, textAlign: 'center', color: C.ink },
  cash: { fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] },
  tricks: { gap: 8 },
  cell: { borderWidth: 2, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center' },
});
