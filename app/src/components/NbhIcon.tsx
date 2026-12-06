import { memo } from 'react';
import { Text, type StyleProp, type ViewStyle } from 'react-native';
import { NBH_ICONS } from '../nbhIcons.generated';
import type { VectorDef } from '../iconPack.generated';
import { EmojiIcon, PackSvg, fluentKeyOf } from './Icons';

/** Icon Noto Emoji (Google, Apache-2.0) của game Nhà Bác Học; key đã bỏ FE0F. */
export function nbhIconOf(emoji: string): VectorDef | undefined {
  const k = emoji.trim().replace(/️/g, '');
  return NBH_ICONS[k];
}

/** Ưu tiên Noto, rồi Fluent (EmojiIcon), cuối cùng là chữ emoji hệ thống. */
export const NbhIcon = memo(function NbhIcon({
  emoji,
  size = 20,
  style,
}: {
  emoji: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const def = nbhIconOf(emoji);
  if (def) return <PackSvg def={def} size={size} style={style} />;
  if (fluentKeyOf(emoji)) return <EmojiIcon emoji={emoji} size={size} style={style} />;
  return <Text style={{ fontSize: size * 0.85, lineHeight: size }}>{emoji}</Text>;
});
