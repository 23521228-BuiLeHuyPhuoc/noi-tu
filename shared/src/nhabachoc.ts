/**
 * Nhà Bác Học — "Đường Đời": một đời người trên đường uốn khúc 90 ô, hoàn toàn nhờ may rủi.
 * Chào đời → Ở nhà → Mẫu giáo → Cấp 1 → Cấp 2 → Cấp 3 → Đại học → Đi làm (rất nhiều nghề) → Nghỉ hưu.
 *
 * Mỗi lượt: lĩnh lương nghề đang làm → đổ xúc xắc đi → dừng ở ô nào thì quay "xúc xắc số phận"
 * và tra bảng kết quả của ô đó (vd 1–2: bỏ học đi bán vé số, 3–4: lưu ban, 5–6: lên lớp).
 * CỔNG (thi chuyển cấp) bắt buộc dừng lại. Có bằng cấp mới làm được nghề lương cao.
 * Ai nhiều 💰 nhất khi cả phòng nghỉ hưu thì thắng.
 */

export type NbhStage = 'nha' | 'mau_giao' | 'cap1' | 'cap2' | 'cap3' | 'dai_hoc' | 'di_lam' | 'nghi_huu';

export const NBH_STAGE_NAME: Record<NbhStage, string> = {
  nha: 'Ở nhà',
  mau_giao: 'Mẫu giáo',
  cap1: 'Cấp 1',
  cap2: 'Cấp 2',
  cap3: 'Cấp 3',
  dai_hoc: 'Đại học',
  di_lam: 'Đi làm',
  nghi_huu: 'Nghỉ hưu',
};

/** Bằng cấp: có bằng mới làm được một số nghề */
export type NbhDiploma = 'tieu_hoc' | 'thcs' | 'thpt' | 'dai_hoc';
export const NBH_DIPLOMAS: Record<NbhDiploma, { name: string; emoji: string }> = {
  tieu_hoc: { name: 'Bằng Tiểu học', emoji: '✏️' },
  thcs: { name: 'Bằng THCS', emoji: '📘' },
  thpt: { name: 'Bằng THPT', emoji: '📗' },
  dai_hoc: { name: 'Bằng Đại học', emoji: '🎓' },
};
export const NBH_DIPLOMA_ORDER: NbhDiploma[] = ['tieu_hoc', 'thcs', 'thpt', 'dai_hoc'];

/** Một nghề: lương nhận mỗi lượt (triệu đồng) */
export interface NbhJob {
  id: string;
  name: string;
  emoji: string;
  /** lương mỗi lượt, đơn vị triệu đồng */
  salary: number;
  /** bằng cấp tối thiểu */
  requires?: NbhDiploma;
}

/**
 * Một dòng trong bảng xúc xắc số phận của ô.
 * Các trường cùng áp dụng theo thứ tự: tiền → nghề → tăng lương → bằng → mất lượt → di chuyển.
 */
export interface NbhOutcome {
  /** các mặt xúc xắc ứng với dòng này (mỗi ô phải phủ đủ 1..6, không trùng) */
  faces: number[];
  /** câu kể chuyện ngắn, hiện trên ô và khi quay trúng */
  text: string;
  /** cộng/trừ tiền (triệu) */
  tien?: number;
  /** nhận nghề này (thay nghề cũ nếu lương không thấp hơn) */
  job?: string;
  /** mất việc */
  loseJob?: boolean;
  /** tăng lương mỗi lượt cho nghề đang làm (triệu); có thể âm (giảm lương) */
  raise?: number;
  /** nhận bằng */
  diploma?: NbhDiploma;
  /** ô CỔNG: được đi tiếp (đã qua cổng) */
  pass?: boolean;
  /** ô CỔNG: lượt sau phải quay lại số phận tại cổng (không đổ xúc xắc đi) */
  retake?: boolean;
  /** mất chừng này lượt */
  skip?: number;
  /** tiến (+) hoặc lùi (−) chừng này ô — không xử lý ô tới */
  move?: number;
  /** dịch chuyển tới ô này — không xử lý ô tới */
  goto?: number;
  /** được đổ xúc xắc thêm một lượt */
  again?: boolean;
}

export type NbhCellKind = 'start' | 'event' | 'gate' | 'job' | 'payday' | 'retire';

export interface NbhCell {
  kind: NbhCellKind;
  /** tên đầy đủ */
  name: string;
  /** tên ngắn hiện trên ô (≤ 12 ký tự) */
  short: string;
  emoji: string;
  stage: NbhStage;
  /** mô tả ngắn khi chạm vào ô */
  desc: string;
  /** bảng xúc xắc số phận (event / gate / job); start / payday / retire không có */
  outcomes?: NbhOutcome[];
  /** ô nghề: bằng cấp cần để nhận nghề trong bảng */
  requires?: NbhDiploma;
  /** ô nghề: thiếu bằng thì nhận nghề này thay (id) */
  fallbackJob?: string;
}

/** thời lượng các bước (giây) */
export const NBH_SECONDS = {
  roll: 15,
  /** chờ người chơi bấm quay xúc xắc số phận */
  fate: 10,
  /** hiện kết quả số phận */
  result: 3.2,
  /** xúc xắc đi tung xong mới cho quân cờ đi */
  dice: 1.1,
  /** mỗi ô quân cờ đi qua (ms) */
  stepMs: 220,
} as const;

/** ô Ngày lĩnh lương: nhận chừng này lần lương */
export const NBH_PAYDAY_MULT = 2;
/** nghỉ hưu: lương hưu = chừng này lần lương đang có */
export const NBH_PENSION_MULT = 5;
/** thưởng nghỉ hưu theo thứ tự (triệu; người thứ 4 trở đi lấy phần tử cuối) */
export const NBH_RETIRE_BONUS = [20, 12, 6, 2];
/** sau khi có người nghỉ hưu, mỗi người còn lại được thêm chừng này lượt */
export const NBH_FINAL_TURNS = 3;
/** giới hạn số vòng */
export const NBH_MAX_ROUNDS = 60;
/** tiền khởi đầu */
export const NBH_START_TIEN = 0;

export function nbhFormatTien(n: number): string {
  return `${n.toLocaleString('vi-VN')}tr`;
}

// ================= Trạng thái gửi cho app =================

export type NbhPhase = 'roll' | 'moving' | 'fate' | 'result' | 'ended';

export interface NbhPlayer {
  id: string;
  name: string;
  pos: number;
  /** tiền (triệu) */
  tien: number;
  /** id nghề đang làm, null = chưa đi làm / thất nghiệp */
  job: string | null;
  /** tăng lương cộng dồn cho nghề hiện tại */
  raise: number;
  diplomas: NbhDiploma[];
  /** số lượt còn bị mất */
  skip: number;
  /** đang ở CỔNG, lượt sau quay số phận lại */
  retake: boolean;
  /** thứ tự nghỉ hưu (1 = đầu tiên), null = chưa */
  retireRank: number | null;
  /** sau khi có người nghỉ hưu: số lượt còn lại */
  finalTurns: number | null;
}

export interface NbhMovement {
  seq: number;
  playerId: string;
  from: number;
  /** các ô lần lượt đi qua, phần tử cuối là ô dừng */
  path: number[];
  /** dịch chuyển thẳng (bỏ học, lùi về...) thay vì đi từng bước */
  jump: boolean;
}

export interface NbhFate {
  seq: number;
  playerId: string;
  /** ô đang tra bảng */
  cell: number;
  /** mặt xúc xắc số phận (null = chưa quay) */
  value: number | null;
  /** dòng kết quả trúng trong `outcomes` của ô (null = chưa quay) */
  outcomeIndex: number | null;
  /** ghi chú thêm do luật (vd "không đủ bằng: làm Bảo vệ") */
  note: string | null;
}

export interface NbhLogEntry {
  id: number;
  text: string;
  who?: string;
  tone?: 'good' | 'bad' | 'info';
}

export interface NbhView {
  type: 'nhabachoc';
  phase: NbhPhase;
  order: string[];
  turn: string;
  round: number;
  players: Record<string, NbhPlayer>;
  endsAt: number | null;
  phaseSec: number;
  /** xúc xắc đi gần nhất */
  dice: { seq: number; value: number; playerId: string } | null;
  movement: NbhMovement | null;
  fate: NbhFate | null;
  log: NbhLogEntry[];
  retireOrder: string[];
}

/** `nbh_roll`: ở bước roll là đổ xúc xắc đi, ở bước fate là quay xúc xắc số phận */
export type NbhAction = { type: 'nbh_roll' };

/** lương mỗi lượt của người chơi (0 nếu chưa có nghề) */
export function nbhSalary(p: Pick<NbhPlayer, 'job' | 'raise'>, jobs: Record<string, NbhJob>): number {
  if (!p.job) return 0;
  return Math.max(0, (jobs[p.job]?.salary ?? 0) + p.raise);
}

/**
 * Bố cục đường uốn khúc: ô `i` nằm ở (hàng, cột) trong lưới `cols` cột.
 * Hàng chẵn đi trái → phải, hàng lẻ đi phải → trái (như rắn bò), bắt đầu từ góc trên trái.
 */
export function nbhSnakePos(i: number, cols: number): [number, number] {
  const row = Math.floor(i / cols);
  const k = i % cols;
  return [row, row % 2 === 0 ? k : cols - 1 - k];
}
