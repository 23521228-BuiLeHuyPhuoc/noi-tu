/**
 * Nhà Bác Học — dữ liệu bàn cờ 90 ô + danh sách nghề.
 * Ô 0 Chào đời · 1–10 Ở nhà/Mẫu giáo · 11 cổng lớp 1 · 12–20 Cấp 1 · 21 cổng lớp 6 · 22–30 Cấp 2 ·
 * 31 cổng lớp 10 · 32–40 Cấp 3 · 41 cổng THPT/ĐH · 42–48 Đại học · 49 cổng tốt nghiệp ·
 * 50–88 Đi làm · 89 Nghỉ hưu.
 */
import type { NbhCell, NbhJob, NbhOutcome, NbhDiploma, NbhStage } from './nhabachoc';

const j = (id: string, name: string, emoji: string, salary: number, requires?: NbhDiploma): NbhJob =>
  requires ? { id, name, emoji, salary, requires } : { id, name, emoji, salary };

const JOB_LIST: NbhJob[] = [
  // lương thấp 2–4
  j('ban_ve_so', 'Bán vé số', '🎟️', 2),
  j('ban_bao', 'Bán báo', '📰', 2),
  j('phu_ho', 'Phụ hồ', '🪣', 3),
  j('lao_cong', 'Lao công', '🧹', 3),
  j('ban_hang_rong', 'Bán hàng rong', '🛒', 3),
  j('nong_dan', 'Nông dân', '🌾', 3),
  j('bao_ve', 'Bảo vệ', '🛡️', 3),
  j('cong_nhan', 'Công nhân', '🏭', 4),
  j('shipper', 'Shipper', '📦', 4),
  j('xe_om', 'Xe ôm công nghệ', '🏍️', 4),
  j('ngu_dan', 'Ngư dân', '🎣', 4),
  // nghề tay chân 4–7
  j('tho_ho', 'Thợ hồ', '🧱', 5),
  j('tho_may', 'Thợ may', '🧵', 5, 'thcs'),
  j('tho_cat_toc', 'Thợ cắt tóc', '✂️', 5, 'thcs'),
  j('ban_hang_online', 'Bán hàng online', '🛍️', 5, 'thpt'),
  j('tiktoker', 'TikToker', '🤳', 6),
  j('tho_dien', 'Thợ điện', '💡', 6, 'thcs'),
  j('dau_bep', 'Đầu bếp', '🍳', 6, 'thcs'),
  j('tai_xe_tai', 'Tài xế xe tải', '🚚', 6, 'thcs'),
  j('y_ta', 'Y tá', '💉', 7, 'thpt'),
  j('bo_doi', 'Bộ đội', '🪖', 7, 'thpt'),
  // có bằng 7–15
  j('cong_an', 'Công an', '👮', 8, 'thpt'),
  j('ke_toan', 'Kế toán', '🧮', 8, 'dai_hoc'),
  j('nha_bao', 'Nhà báo', '✍️', 9, 'dai_hoc'),
  j('giao_vien', 'Giáo viên', '🍎', 9, 'dai_hoc'),
  j('ca_si', 'Ca sĩ', '🎤', 10, 'thpt'),
  j('dien_vien', 'Diễn viên', '🎬', 10, 'thpt'),
  j('duoc_si', 'Dược sĩ', '💊', 10, 'dai_hoc'),
  j('ky_su_xd', 'Kỹ sư xây dựng', '👷', 11, 'dai_hoc'),
  j('luat_su', 'Luật sư', '⚖️', 12, 'dai_hoc'),
  j('kien_truc_su', 'Kiến trúc sư', '📐', 12, 'dai_hoc'),
  j('lap_trinh_vien', 'Lập trình viên', '💻', 13, 'dai_hoc'),
  j('bac_si', 'Bác sĩ', '🩺', 14, 'dai_hoc'),
  // đỉnh cao 15–25
  j('doanh_nhan', 'Doanh nhân', '💼', 18, 'thpt'),
  j('phi_cong', 'Phi công', '✈️', 20, 'dai_hoc'),
  j('nha_khoa_hoc', 'Nhà bác học', '🔬', 25, 'dai_hoc'),
];

export const NBH_JOBS: Record<string, NbhJob> = Object.fromEntries(JOB_LIST.map((x) => [x.id, x]));

// ---------- helpers ----------
type Extra = Omit<NbhOutcome, 'faces' | 'text'>;
const o = (faces: number[], text: string, extra: Extra = {}): NbhOutcome => ({ faces, text, ...extra });

const ev = (
  stage: NbhStage,
  short: string,
  name: string,
  emoji: string,
  desc: string,
  outcomes: NbhOutcome[],
): NbhCell => ({ kind: 'event', name, short, emoji, stage, desc, outcomes });

const gate = (
  stage: NbhStage,
  short: string,
  name: string,
  emoji: string,
  desc: string,
  outcomes: NbhOutcome[],
): NbhCell => ({ kind: 'gate', name, short, emoji, stage, desc, outcomes });

const jb = (
  short: string,
  name: string,
  emoji: string,
  desc: string,
  requires: NbhDiploma | undefined,
  fallbackJob: string | undefined,
  outcomes: NbhOutcome[],
): NbhCell => {
  const c: NbhCell = { kind: 'job', name, short, emoji, stage: 'di_lam', desc, outcomes };
  if (requires) c.requires = requires;
  if (fallbackJob) c.fallbackJob = fallbackJob;
  return c;
};

const payday = (): NbhCell => ({
  kind: 'payday',
  name: 'Ngày lĩnh lương',
  short: 'Lĩnh lương',
  emoji: '💵',
  stage: 'di_lam',
  desc: 'Đến kỳ phát lương: nhận thêm lương gấp đôi!',
});

export const NBH_BOARD: NbhCell[] = [
  // ===== 0: chào đời =====
  { kind: 'start', name: 'Chào đời', short: 'Chào đời', emoji: '👶', stage: 'nha', desc: 'Oe oe! Một cuộc đời mới bắt đầu.' },

  // ===== 1–5: ở nhà =====
  ev('nha', 'Tập đi', 'Tập đi chập chững', '🚼', 'Bước những bước đầu tiên trong nhà.', [
    o([1, 2], 'Tập đi ngã sấp mặt, khóc um cả xóm.'),
    o([3, 4], 'Đi được ba bước, cả nhà vỗ tay thưởng.', { tien: 1 }),
    o([5, 6], 'Chạy một mạch ra ngõ, ai cũng khen giỏi.', { tien: 2 }),
  ]),
  ev('nha', 'Tập nói', 'Tập nói', '🗣️', 'Tiếng nói đầu đời của bé.', [
    o([1, 2, 3], 'Nói ngọng líu lô, cả nhà cười lăn.'),
    o([4, 5], 'Gọi "ba" rõ ràng, ba mừng rơi nước mắt.', { tien: 1 }),
    o([6], 'Câu đầu tiên là "tiền"! Bà thưởng ngay.', { tien: 3 }),
  ]),
  ev('nha', 'Lì xì Tết', 'Lì xì ngày Tết', '🧧', 'Tết đến, bé đi chúc Tết nhận lì xì.', [
    o([1, 2], 'Mẹ "giữ hộ" hết bao lì xì, bé chỉ biết khóc.', { tien: -1 }),
    o([3, 4], 'Nhận được vài bao lì xì mỏng tang.', { tien: 1 }),
    o([5, 6], 'Chúc Tết ngọt như mía, lì xì nặng tay.', { tien: 3 }),
  ]),
  ev('nha', 'Ốm vặt', 'Ốm vặt', '🤒', 'Trái nắng trở trời, bé sổ mũi sốt nhẹ.', [
    o([1, 2], 'Sốt nằm bẹp, tiền thuốc tốn một khoản.', { tien: -2 }),
    o([3, 4, 5], 'Uống thuốc là khỏi, lại nhảy tưng tưng.'),
    o([6], 'Ông bà thương mua quà bù cho bé.', { tien: 2 }),
  ]),
  ev('nha', 'Đi lạc', 'Đi lạc ở chợ', '🧭', 'Mải ngắm đồ chơi, bé lạc mất mẹ.', [
    o([1], 'Khóc ròng giữa chợ, mẹ tìm mãi mới thấy.', { tien: -1 }),
    o([2, 3, 4], 'Chú công an dắt về tận nhà, mẹ cảm ơn rối rít.'),
    o([5, 6], 'Cô bán hàng cho kẹo, về còn được thưởng.', { tien: 2 }),
  ]),

  // ===== 6–10: mẫu giáo =====
  ev('mau_giao', 'Nhớ mẹ', 'Ngày đầu đi học', '😭', 'Ngày đầu tới lớp mẫu giáo.', [
    o([1, 2], 'Ôm cột cổng trường khóc đòi mẹ.'),
    o([3, 4], 'Khóc một lát rồi quên, mê đồ chơi.', { tien: 1 }),
    o([5, 6], 'Cô khen bé ngoan, tặng bé một bông hoa.', { tien: 2 }),
  ]),
  ev('mau_giao', 'Văn nghệ', 'Biểu diễn văn nghệ', '🎤', 'Bé lên sân khấu hát múa.', [
    o([1], 'Quên lời, đứng giữa sân khấu cười toe.'),
    o([2, 3], 'Hát lạc tông nhưng khán giả vẫn vỗ tay.', { tien: 1 }),
    o([4, 5, 6], 'Múa dẻo như cô tiên, cả lớp reo hò.', { tien: 2 }),
  ]),
  ev('mau_giao', 'Ngủ trưa', 'Giờ ngủ trưa', '😴', 'Cả lớp nằm ngủ trưa trên chiếu.', [
    o([1, 2], 'Nghịch không chịu ngủ, bị cô nhắc cả buổi.'),
    o([3, 4], 'Ngủ một mạch, mơ thấy mình là siêu nhân.', { tien: 1 }),
    o([5, 6], 'Bạn bên cạnh tặng nửa chiếc bánh quy.', { tien: 1, move: 1 }),
  ]),
  ev('mau_giao', 'Vẽ tường', 'Vẽ lên tường', '🖍️', 'Bé hứng chí vẽ tác phẩm đầu tay.', [
    o([1, 2], 'Vẽ kín tường nhà, ba mẹ phải sơn lại.', { tien: -2 }),
    o([3, 4], 'Vẽ được con mèo giống con chó, cả nhà khen.'),
    o([5, 6], 'Tranh được treo lớp, bé được tặng bút màu.', { tien: 2 }),
  ]),
  ev('mau_giao', 'Bé ngoan', 'Bé ngoan thứ sáu', '⭐', 'Cuối tuần cô phát phiếu bé ngoan.', [
    o([1, 2, 3], 'Chưa được phiếu, hứa tuần sau sẽ ngoan.'),
    o([4, 5], 'Nhận phiếu bé ngoan, mẹ thưởng cây kem.', { tien: 1 }),
    o([6], 'Được bé ngoan nhất tuần, mẹ mừng tuổi.', { tien: 3 }),
  ]),

  // ===== 11: CỔNG vào lớp 1 =====
  gate('mau_giao', 'Vào lớp 1', 'Cổng: Vào lớp 1', '🏫', 'Bé sắp lên lớp 1, cần sẵn sàng đi học.', [
    o([1, 2], 'Chưa chịu đi học, ôm mẹ không buông. Lượt sau thử lại.', { retake: true }),
    o([3, 4, 5, 6], 'Đeo cặp tới trường, vào lớp 1 thật oai!', { pass: true }),
  ]),

  // ===== 12–20: cấp 1 =====
  ev('cap1', 'Khai giảng', 'Ngày khai giảng', '🎒', 'Cờ hoa rợp trời, trống trường vang.', [
    o([1, 2], 'Quên mang mũ, bị chú bảo vệ nhắc.'),
    o([3, 4], 'Gặp bạn cũ, vui như hội.', { tien: 1 }),
    o([5, 6], 'Được phát quà khai giảng, cặp nặng trĩu.', { tien: 2 }),
  ]),
  ev('cap1', 'Quên bài', 'Quên làm bài tập', '📝', 'Sáng ra mới nhớ chưa làm bài.', [
    o([1], 'Bị cô phạt chép bài mười lần.', { tien: -1 }),
    o([2, 3, 4], 'Chép vội của bạn, may mà cô không phát hiện.'),
    o([5, 6], 'Cô tha, còn khen bạn nhận lỗi thật thà.', { tien: 1 }),
  ]),
  ev('cap1', 'Điểm 10', 'Điểm 10 đầu tiên', '💯', 'Bài kiểm tra Toán được trả về.', [
    o([1, 2], 'Điểm 5, cầm về mà run như cầy sấy.'),
    o([3, 4], 'Điểm 8, ba gật đầu hài lòng.', { tien: 1 }),
    o([5, 6], 'Điểm 10 chói lọi, ba mẹ thưởng luôn!', { tien: 3 }),
  ]),
  ev('cap1', 'Rơi tiền ăn', 'Đánh rơi tiền ăn sáng', '🥖', 'Mẹ cho tiền mua bánh mì ăn sáng.', [
    o([1, 2], 'Đánh rơi tờ tiền, nhịn đói tới trưa.', { tien: -1 }),
    o([3, 4], 'Mua bánh mì ngon, ăn no căng bụng.'),
    o([5, 6], 'Nhặt được tiền lẻ, đem nộp lại, được thưởng.', { tien: 2 }),
  ]),
  ev('cap1', 'HS giỏi', 'Bình xét học sinh giỏi', '🏅', 'Cuối kỳ cô bình xét thi đua.', [
    o([1, 2, 3], 'Chỉ được tiên tiến, mẹ bảo cố lên.'),
    o([4, 5], 'Được học sinh giỏi, nhận giấy khen.', { tien: 2 }),
    o([6], 'Học sinh xuất sắc, cả họ tới khen.', { tien: 3 }),
  ]),
  ev('cap1', 'Bắn bi', 'Chơi bắn bi', '🔮', 'Giờ ra chơi, cả bọn bắn bi ra trò.', [
    o([1, 2], 'Thua sạch bi, đi về buồn so.', { tien: -1 }),
    o([3, 4], 'Hòa vốn, cả bọn cười hề hề.'),
    o([5, 6], 'Thắng đậm, thu về cả túi bi.', { tien: 2, move: 1 }),
  ]),
  ev('cap1', 'Hội chợ', 'Hội chợ trường', '🎪', 'Trường tổ chức hội chợ xuân vui nhộn.', [
    o([1], 'Mua nhầm đồ chơi hỏng, đành tiếc rẻ.', { tien: -2 }),
    o([2, 3, 4], 'Ăn kem, thả bóng bay, vui hết cỡ.'),
    o([5], 'Trúng giải ném vòng, ôm gấu bông về.', { tien: 2 }),
    o([6], 'Gian hàng của lớp bán đắt như tôm tươi!', { tien: 3 }),
  ]),
  ev('cap1', 'Chữ đẹp', 'Thi viết chữ đẹp', '✒️', 'Cả lớp thi viết chữ đẹp.', [
    o([1, 2], 'Mực đổ lem cả vở, nộp bài như bản đồ.'),
    o([3, 4, 5], 'Viết nắn nót, được giải khuyến khích.', { tien: 1 }),
    o([6], 'Chữ đẹp như in, đoạt giải nhất toàn trường.', { tien: 3 }),
  ]),
  ev('cap1', 'Dã ngoại', 'Chuyến dã ngoại', '🚌', 'Cả lớp đi tham quan bằng xe buýt.', [
    o([1, 2], 'Say xe nôn thốc nôn tháo, bạn bè tránh xa.'),
    o([3, 4], 'Hát vang cả đường, vui không tả nổi.', { tien: 1 }),
    o([5, 6], 'Mua được quà lưu niệm giá hời cho cả nhà.', { tien: 2 }),
  ]),

  // ===== 21: CỔNG thi vào lớp 6 =====
  gate('cap1', 'Thi lớp 6', 'Cổng: Thi vào lớp 6', '📜', 'Kỳ thi chuyển cấp lên Trung học cơ sở.', [
    o([1], 'Sợ thi quá, bỏ học đi bán vé số kiếm sống!', { goto: 50, job: 'ban_ve_so' }),
    o([2, 3], 'Điểm thấp, phải ôn và thi lại.', { retake: true }),
    o([4, 5, 6], 'Đậu vào lớp 6, nhận bằng Tiểu học!', { pass: true, diploma: 'tieu_hoc' }),
  ]),

  // ===== 22–30: cấp 2 =====
  ev('cap2', 'Dậy thì', 'Tuổi dậy thì', '😅', 'Giọng vỡ, mụn mọc, tâm trạng thất thường.', [
    o([1, 2], 'Mụn mọc đầy mặt, không dám nhìn gương.'),
    o([3, 4], 'Cao vổng lên, bạn bè ngỡ ngàng.', { tien: 1 }),
    o([5, 6], 'Trổ mã đẹp trai xinh gái, được nhiều người khen.', { tien: 2 }),
  ]),
  ev('cap2', 'Học thêm', 'Đi học thêm', '📚', 'Phụ huynh xếp lịch học thêm kín tuần.', [
    o([1, 2], 'Lịch học thêm kín mít, mệt đến chẳng buồn ăn.', { tien: -2 }),
    o([3, 4], 'Học thêm có tiến bộ, điểm cải thiện rõ.'),
    o([5, 6], 'Thầy quý, miễn học phí cả tháng.', { tien: 2 }),
  ]),
  ev('cap2', 'Thi HSG', 'Thi học sinh giỏi', '🏆', 'Trường chọn đội tuyển đi thi cấp huyện.', [
    o([1, 2, 3], 'Rớt vòng loại, trở về hăng hái ôn tiếp.'),
    o([4, 5], 'Đạt giải ba cấp huyện, được thưởng.', { tien: 2 }),
    o([6], 'Giải nhất cấp tỉnh! Ba mẹ nở mày nở mặt.', { tien: 3 }),
  ]),
  ev('cap2', 'Crush', 'Có người thầm thương', '💘', 'Trái tim bé nhỏ bỗng loạn nhịp.', [
    o([1, 2], 'Viết thư tỏ tình bị bạn đưa cô giáo đọc.', { move: -1 }),
    o([3, 4], 'Thầm thích cả năm mà chưa dám nói.'),
    o([5, 6], 'Hai đứa cùng học nhóm, điểm tăng vù vù.', { tien: 2 }),
  ]),
  ev('cap2', 'Điểm kém', 'Bài kiểm tra tệ', '😰', 'Cuốn bài kiểm tra Văn đầy mực đỏ.', [
    o([1], 'Điểm 3, ba mẹ gọi lên "nói chuyện".', { tien: -2 }),
    o([2, 3, 4], 'Điểm 5, lần sau chắc chắn sẽ khá hơn.'),
    o([5, 6], 'Làm lại bài, cô cộng điểm vì cố gắng.', { tien: 1 }),
  ]),
  ev('cap2', 'Cắm trại', 'Cắm trại cuối tuần', '⛺', 'Đoàn trường tổ chức cắm trại.', [
    o([1, 2], 'Lều dột mưa ướt sạch, mất hết bánh.', { tien: -1 }),
    o([3, 4], 'Nướng khoai bên lửa trại, hát đến khuya.'),
    o([5, 6], 'Trại của lớp đoạt giải nhất, cả lớp được thưởng.', { tien: 3, move: 1 }),
  ]),
  ev('cap2', 'Quên ví', 'Quên ví ở căn tin', '👛', 'Giờ ra chơi đói meo bụng.', [
    o([1, 2], 'Quên ví, phải nhịn đói đến hết tiết.'),
    o([3, 4], 'Bạn cho mượn tiền, hứa mai trả.', { tien: -1 }),
    o([5, 6], 'Bác căn tin thương, tặng chiếc bánh mì.', { tien: 1 }),
  ]),
  ev('cap2', 'Học nhóm', 'Học nhóm', '🤝', 'Cả nhóm hẹn học nhà bạn.', [
    o([1, 2], 'Học nhóm thành chơi nhóm, điểm tụt dốc.', { tien: -1 }),
    o([3, 4, 5], 'Giải xong đề khó nhờ cả nhóm góp sức.', { tien: 1 }),
    o([6], 'Mẹ bạn làm chè đãi cả nhóm, ăn no nê.', { tien: 2 }),
  ]),
  ev('cap2', 'Ôn thi', 'Ôn thi cuối cấp', '📖', 'Sắp thi vào lớp 10, cả lớp ôn như điên.', [
    o([1, 2], 'Thức khuya học bài, sáng ngủ gục trên bàn.'),
    o([3, 4], 'Cô ôn tận tình, kiến thức vào đầu.', { tien: 1 }),
    o([5, 6], 'Đoán trúng tủ đề thi, tự tin tràn đầy.', { tien: 2 }),
  ]),

  // ===== 31: CỔNG thi vào lớp 10 =====
  gate('cap2', 'Thi lớp 10', 'Cổng: Thi vào lớp 10', '📋', 'Thi vào lớp 10, cánh cửa vào cấp 3.', [
    o([1], 'Trượt nguyện vọng, đành đi học nghề phụ hồ.', { goto: 50, job: 'phu_ho', diploma: 'thcs' }),
    o([2], 'Trượt, vào xưởng làm công nhân.', { goto: 50, job: 'cong_nhan', diploma: 'thcs' }),
    o([3], 'Thiếu một điểm! Chờ thi lại đợt hai.', { retake: true }),
    o([4, 5, 6], 'Đậu lớp 10, nhận bằng THCS!', { pass: true, diploma: 'thcs' }),
  ]),

  // ===== 32–40: cấp 3 =====
  ev('cap3', 'Lớp 10', 'Lớp 10 mới', '🏫', 'Môi trường mới, bạn bè mới, áp lực mới.', [
    o([1, 2], 'Lạc đường đi tìm lớp, vào muộn tiết đầu.'),
    o([3, 4], 'Làm quen cả đống bạn mới.', { tien: 1 }),
    o([5, 6], 'Được bầu làm lớp trưởng, oai ra phết.', { tien: 2 }),
  ]),
  ev('cap3', 'Chọn khối', 'Chọn khối thi', '🧪', 'Tự nhiên hay xã hội? Khó nghĩ quá.', [
    o([1, 2], 'Chọn khối theo bạn, sau mới thấy không hợp.', { tien: -2 }),
    o([3, 4], 'Chọn theo sở thích, học vui vẻ.'),
    o([5, 6], 'Chọn đúng sở trường, điểm tăng vọt.', { tien: 3 }),
  ]),
  ev('cap3', 'Ôn thi đêm', 'Ôn thi xuyên đêm', '🌙', 'Cà phê và mì gói là bạn đồng hành.', [
    o([1, 2], 'Ngủ gật giữa giờ, mệt phờ cả ngày.', { tien: -2 }),
    o([3, 4, 5], 'Học xuyên đêm, kiến thức thấm dần.', { tien: 1 }),
    o([6], 'Học tủ đúng đề, điểm vọt lên.', { tien: 3 }),
  ]),
  ev('cap3', 'Học bổng', 'Xét học bổng', '🎓', 'Nhà trường xét học bổng khuyến học.', [
    o([1, 2, 3], 'Chỉ thiếu 0,1 điểm, tiếc hùi hụi.'),
    o([4, 5], 'Nhận học bổng khuyến học, đỡ cho ba mẹ.', { tien: 3 }),
    o([6], 'Học bổng toàn phần, ba mẹ mở tiệc.', { tien: 5 }),
  ]),
  ev('cap3', 'Sinh nhật', 'Sinh nhật bạn thân', '🎂', 'Bạn thân tổ chức sinh nhật.', [
    o([1, 2], 'Quên mua quà, đành tặng bài thơ tự chế.', { tien: -1 }),
    o([3, 4], 'Ăn bánh kem no nê, cười hết nấc.'),
    o([5, 6], 'Bốc thăm trúng quà tặng to nhất bữa tiệc.', { tien: 2 }),
  ]),
  ev('cap3', 'Nghỉ lễ', 'Kỳ nghỉ lễ', '🏖️', 'Nghỉ lễ dài, cả nhóm rủ nhau đi biển.', [
    o([1, 2], 'Mải chơi quên ôn, về nhà hối hận.', { tien: -2 }),
    o([3, 4], 'Tắm biển, ăn hải sản, da đen nhẻm.'),
    o([5, 6], 'Nhặt được vỏ sò đẹp, bán cho khách.', { tien: 2 }),
  ]),
  ev('cap3', 'Thi thử', 'Kỳ thi thử', '📊', 'Thi thử để biết sức mình tới đâu.', [
    o([1, 2], 'Điểm thi thử thấp, chạy nước rút ôn bài.'),
    o([3, 4], 'Điểm khá ổn, còn cần cố gắng thêm.', { tien: 1 }),
    o([5, 6], 'Thủ khoa lớp thi thử, thầy cô tin tưởng.', { tien: 3, move: 1 }),
  ]),
  ev('cap3', 'Nguyện vọng', 'Chọn nguyện vọng', '📝', 'Điền nguyện vọng vào đại học, hồi hộp lắm.', [
    o([1, 2], 'Điền sai mã trường, phải đi sửa mất công.', { tien: -1 }),
    o([3, 4, 5], 'Chọn kỹ ba nguyện vọng, yên tâm.'),
    o([6], 'Được thầy cô tư vấn chuẩn, tự tin hẳn lên.', { tien: 2 }),
  ]),
  ev('cap3', 'Tri ân', 'Lễ tri ân và trưởng thành', '🌸', 'Buổi lễ chia tay mái trường.', [
    o([1, 2], 'Khóc sưng cả mắt vì chia tay lớp.'),
    o([3, 4], 'Lưu bút kín những lời chúc đẹp.', { tien: 1 }),
    o([5, 6], 'Nhận quà tri ân từ thầy cô, xúc động.', { tien: 2 }),
  ]),

  // ===== 41: CỔNG thi THPT & Đại học =====
  gate('cap3', 'Thi THPT', 'Cổng: Thi THPT & Đại học', '🎯', 'Kỳ thi quyết định tương lai.', [
    o([1], 'Trượt tốt nghiệp! Đành ra đời làm lao công.', { goto: 50, job: 'lao_cong' }),
    o([2, 3], 'Đỗ tốt nghiệp, trượt ĐH, đi học nghề thợ điện.', { goto: 50, job: 'tho_dien', diploma: 'thpt' }),
    o([4, 5, 6], 'Đỗ tốt nghiệp và đỗ đại học, nhận bằng THPT!', { pass: true, diploma: 'thpt' }),
  ]),

  // ===== 42–48: đại học =====
  ev('dai_hoc', 'Ký túc xá', 'Cuộc sống ký túc xá', '🛏️', 'Sống tự lập, mì tôm là chân ái.', [
    o([1, 2], 'Bạn cùng phòng ngáy to, mất ngủ cả tuần.', { tien: -2 }),
    o([3, 4], 'Nấu ăn chung, tình bạn thêm thắm thiết.'),
    o([5, 6], 'Cả phòng góp tiền mua nồi cơm, tiết kiệm hẳn.', { tien: 3 }),
  ]),
  ev('dai_hoc', 'Làm thêm', 'Đi làm thêm', '🧑‍🍳', 'Sinh viên tranh thủ làm thêm kiếm tiền.', [
    o([1, 2], 'Làm ca đêm mệt rã rời, trễ học sáng.', { tien: 2, skip: 1 }),
    o([3, 4], 'Làm thêm đều đặn, tiền vào đều.', { tien: 4 }),
    o([5, 6], 'Chủ quán quý, thưởng nóng cả triệu.', { tien: 6 }),
  ]),
  ev('dai_hoc', 'Thi lại', 'Thi lại môn', '📕', 'Một môn bị điểm F, phải thi lại.', [
    o([1], 'Rớt môn, đóng tiền học lại.', { tien: -5 }),
    o([2, 3], 'Thi lại qua được, hú hồn.', { tien: -1 }),
    o([4, 5, 6], 'Học bù chăm chỉ, đạt điểm cao.', { tien: 2 }),
  ]),
  ev('dai_hoc', 'Yêu đương', 'Mối tình sinh viên', '💞', 'Giảng đường đẹp nhờ có người thương.', [
    o([1, 2], 'Chia tay vì tính cách khác biệt, buồn bã.', { move: -1 }),
    o([3, 4], 'Hẹn hò quán cà phê, tốn chút tiền.', { tien: -2 }),
    o([5, 6], 'Yêu nhau, cùng học cùng tiến bộ.', { tien: 3 }),
  ]),
  ev('dai_hoc', 'Học bổng ĐH', 'Học bổng đại học', '🏅', 'Trường xét học bổng cho sinh viên giỏi.', [
    o([1, 2, 3], 'Hụt học bổng, chờ kỳ sau vậy.'),
    o([4, 5], 'Nhận học bổng khuyến khích học tập.', { tien: 5 }),
    o([6], 'Học bổng doanh nghiệp, kèm cơ hội thực tập.', { tien: 8 }),
  ]),
  ev('dai_hoc', 'Thực tập', 'Thực tập công ty', '🏢', 'Kỳ thực tập đầu tiên tại công ty.', [
    o([1, 2], 'Chỉ được giao pha cà phê và photo tài liệu.'),
    o([3, 4], 'Làm việc chăm chỉ, nhận phụ cấp ít ỏi.', { tien: 3 }),
    o([5, 6], 'Gây ấn tượng với sếp, được hứa tuyển dụng.', { tien: 5 }),
  ]),
  ev('dai_hoc', 'Đồ án', 'Làm đồ án', '🧑‍💻', 'Đồ án tốt nghiệp đang vào giai đoạn nước rút.', [
    o([1, 2], 'Máy tính hỏng, mất sạch dữ liệu đồ án.', { tien: -4 }),
    o([3, 4], 'Thức trắng đêm hoàn thành đồ án.'),
    o([5, 6], 'Thầy hướng dẫn khen, giới thiệu việc làm.', { tien: 4 }),
  ]),

  // ===== 49: CỔNG tốt nghiệp đại học =====
  gate('dai_hoc', 'Tốt nghiệp', 'Cổng: Tốt nghiệp Đại học', '👩‍🎓', 'Bảo vệ đồ án và nhận bằng cử nhân.', [
    o([1], 'Chán học, bỏ ngang đi bán hàng online!', { goto: 50, job: 'ban_hang_online' }),
    o([2], 'Nợ môn, phải học lại một kỳ.', { retake: true }),
    o([3, 4, 5, 6], 'Bảo vệ thành công, nhận bằng Đại học!', { pass: true, diploma: 'dai_hoc' }),
  ]),

  // ===== 50: Vào đời =====
  {
    ...ev('di_lam', 'Vào đời', 'Vào đời tìm việc', '🚪', 'Xách hồ sơ đi xin việc. Có bằng Đại học thì dễ vào công ty hơn.', [
      o([1], 'Xin mãi không được, đành phụ hồ kiếm sống.', { job: 'phu_ho' }),
      o([2], 'Làm shipper, chạy xe khắp thành phố.', { job: 'shipper' }),
      o([3, 4], 'Trúng tuyển nhân viên kế toán công ty.', { job: 'ke_toan' }),
      o([5, 6], 'Được nhận làm lập trình viên!', { job: 'lap_trinh_vien' }),
    ]),
    requires: 'dai_hoc',
    fallbackJob: 'cong_nhan',
  },

  // ===== 51–88: đi làm =====
  jb('Bến xe', 'Bến xe ôm', '🏍️', 'Ghé bến xe, chạy xe ôm công nghệ kiếm cơm.', undefined, undefined, [
    o([1, 2], 'Xe hỏng giữa đường, tốn tiền sửa.', { tien: -3 }),
    o([3, 4], 'Nhận cuốc đầu tiên, chạy xe ôm công nghệ.', { job: 'xe_om' }),
    o([5, 6], 'Gặp khách sộp boa lớn, chạy xe ôm.', { job: 'xe_om', tien: 4 }),
  ]),
  ev('di_lam', 'Cưới hỏi', 'Cưới vợ / chồng', '💒', 'Duyên số đưa đẩy, cưới xin rình rang.', [
    o([1], 'Nhà gái thách cưới cao, vét sạch túi.', { tien: -20 }),
    o([2, 3], 'Đám cưới giản dị, ấm cúng, tốn chút ít.', { tien: -5 }),
    o([4, 5], 'Tiền mừng cưới đầy phong bì.', { tien: 15 }),
    o([6], 'Đám cưới đông khách, mừng vượt dự kiến!', { tien: 30 }),
  ]),
  jb('Công trường', 'Công trường xây dựng', '🧱', 'Công trường tuyển thợ hồ, có sức là làm được.', undefined, undefined, [
    o([1], 'Giàn giáo đổ, may thoát nhưng mất tiền thuốc.', { tien: -8, skip: 1 }),
    o([2, 3, 4], 'Nhận việc thợ hồ, trộn vữa từ sáng.', { job: 'tho_ho' }),
    o([5, 6], 'Chủ thầu quý, nhận thợ hồ kèm thưởng.', { job: 'tho_ho', tien: 5 }),
  ]),
  jb('Xưởng may', 'Xưởng may', '🧵', 'Xưởng may nhận thợ, cần có bằng THCS.', 'thcs', 'cong_nhan', [
    o([1, 2], 'Kim đâm vào tay, nghỉ lượt băng bó.', { skip: 1, tien: -2 }),
    o([3, 4], 'Nhận làm ở xưởng, ngồi máy may cả ngày.', { job: 'tho_may' }),
    o([5, 6], 'Làm đẹp áo, xưởng thưởng tăng lương.', { job: 'tho_may', raise: 1 }),
  ]),
  ev('di_lam', 'Có con', 'Sinh con', '🍼', 'Gia đình thêm thành viên bé nhỏ.', [
    o([1, 2], 'Tiền sữa, tã khiến ví gầy hẳn đi.', { tien: -8 }),
    o([3, 4], 'Con ngoan ăn ngủ, ông bà mừng tuổi.', { tien: 2 }),
    o([5, 6], 'Sinh đôi! Họ hàng tới mừng cả đống.', { tien: 10 }),
  ]),
  jb('Trường học', 'Trường học', '🍎', 'Trường tuyển giáo viên, cần có bằng Đại học.', 'dai_hoc', 'lao_cong', [
    o([1, 2], 'Học sinh nghịch phá, bị phụ huynh khiếu nại.', { tien: -4 }),
    o([3, 4], 'Vào làm giáo viên, đứng lớp đầu tiên.', { job: 'giao_vien' }),
    o([5, 6], 'Dạy hay, được thưởng và tăng lương.', { job: 'giao_vien', tien: 5, raise: 1 }),
  ]),
  payday(),
  jb('Bệnh viện', 'Bệnh viện', '🩺', 'Bệnh viện cần bác sĩ, ai có bằng Đại học được thử.', 'dai_hoc', 'lao_cong', [
    o([1], 'Trực đêm quá sức, gục ngã nghỉ hai lượt.', { skip: 2, tien: -6 }),
    o([2, 3, 4, 5], 'Được nhận làm bác sĩ, khoác áo blouse trắng.', { job: 'bac_si' }),
    o([6], 'Cứu sống ca nặng, bệnh viện thưởng lớn.', { job: 'bac_si', tien: 12, raise: 2 }),
  ]),
  ev('di_lam', 'Trúng số', 'Trúng số', '🎰', 'Mua tờ vé số thử vận may.', [
    o([1, 2, 3], 'Cả xấp vé số, trúng đúng cái nắp chai.', { tien: -1 }),
    o([4, 5], 'Trúng giải khuyến khích, đủ đãi bạn bè.', { tien: 8 }),
    o([6], 'TRÚNG ĐỘC ĐẮC! Cả xóm kéo tới chúc mừng!', { tien: 80 }),
  ]),
  jb('KCN', 'Khu công nghiệp', '🏭', 'Khu công nghiệp tuyển công nhân hàng loạt.', undefined, undefined, [
    o([1, 2], 'Tăng ca liên tục, ốm một trận nằm nhà.', { skip: 1, tien: -3 }),
    o([3, 4], 'Trúng tuyển, nhận thẻ công nhân.', { job: 'cong_nhan' }),
    o([5, 6], 'Làm giỏi, tổ trưởng đề bạt tăng lương.', { job: 'cong_nhan', raise: 1, tien: 3 }),
  ]),
  jb('Đồng ruộng', 'Đồng ruộng quê nhà', '🌾', 'Về quê làm ruộng, trời thương thì được mùa.', undefined, undefined, [
    o([1], 'Bão về, lúa đổ rạp, mất trắng vụ mùa.', { tien: -10 }),
    o([2, 3, 4, 5], 'Cày cấy sớm hôm, trở thành nông dân.', { job: 'nong_dan' }),
    o([6], 'Trúng mùa được giá, bán lúa lãi to.', { job: 'nong_dan', tien: 12 }),
  ]),
  ev('di_lam', 'Đa cấp', 'Bị lừa đa cấp', '🕸️', 'Anh bạn cũ chợt rủ đi "đầu tư lợi nhuận khủng".', [
    o([1, 2], 'Ném tiền vào đa cấp, mất sạch không đòi được.', { tien: -25 }),
    o([3], 'Mua cả đống thực phẩm chức năng không dùng nổi.', { tien: -8 }),
    o([4, 5], 'Tỉnh táo từ chối khéo, giữ chặt ví.'),
    o([6], 'Tố giác đường dây lừa đảo, được khen thưởng.', { tien: 10 }),
  ]),
  jb('Cảng cá', 'Cảng cá', '🎣', 'Cảng cá nhộn nhịp, thuyền cần người đi biển.', undefined, undefined, [
    o([1, 2], 'Sóng to gió lớn, thuyền về tay không.', { tien: -4 }),
    o([3, 4], 'Theo thuyền ra khơi, thành ngư dân.', { job: 'ngu_dan' }),
    o([5, 6], 'Trúng mẻ cá lớn, chia phần dày dặn.', { job: 'ngu_dan', tien: 9 }),
  ]),
  jb('Tiệm tóc', 'Tiệm cắt tóc', '✂️', 'Tiệm cắt tóc nhận người, cần bằng THCS.', 'thcs', 'phu_ho', [
    o([1, 2], 'Cắt hỏng đầu khách, phải đền tiền.', { tien: -5 }),
    o([3, 4], 'Nhận làm thợ cắt tóc, tay kéo thoăn thoắt.', { job: 'tho_cat_toc' }),
    o([5, 6], 'Khách ruột kéo tới đông, tiền boa rủng rỉnh.', { job: 'tho_cat_toc', tien: 6 }),
  ]),
  payday(),
  jb('Công ty IT', 'Công ty phần mềm', '💻', 'Công ty phần mềm cần lập trình viên, cần bằng ĐH.', 'dai_hoc', 'shipper', [
    o([1, 2], 'Code lỗi sập hệ thống, bị phạt nặng.', { tien: -10 }),
    o([3, 4], 'Qua phỏng vấn, thành lập trình viên.', { job: 'lap_trinh_vien' }),
    o([5, 6], 'Fix bug thần tốc, sếp thưởng nóng, tăng lương.', { job: 'lap_trinh_vien', tien: 8, raise: 2 }),
  ]),
  ev('di_lam', 'Mua nhà', 'Mua nhà', '🏠', 'Tích cóp bao năm, giờ tính chuyện an cư.', [
    o([1, 2], 'Mua phải căn nhà dính quy hoạch, mất tiền oan.', { tien: -20 }),
    o([3, 4], 'Vay ngân hàng mua căn hộ nhỏ xinh.', { tien: -5 }),
    o([5, 6], 'Đất lên giá, bán đi lời to.', { tien: 25 }),
  ]),
  jb('Đồn công an', 'Đồn công an', '👮', 'Tuyển công an, cần bằng THPT.', 'thpt', 'bao_ve', [
    o([1, 2], 'Trực ca đêm vất vả, mất một lượt.', { skip: 1 }),
    o([3, 4], 'Được nhận vào ngành, khoác lên quân phục.', { job: 'cong_an' }),
    o([5, 6], 'Phá được chuyên án, nhận bằng khen và thưởng.', { job: 'cong_an', tien: 7 }),
  ]),
  jb('Bếp nhà hàng', 'Nhà hàng', '🍳', 'Nhà hàng tuyển đầu bếp, cần bằng THCS.', 'thcs', 'ban_hang_rong', [
    o([1, 2], 'Nấu cháy món chính, sếp trừ lương.', { tien: -4 }),
    o([3, 4], 'Nhận làm đầu bếp, đứng bếp từ sáng.', { job: 'dau_bep' }),
    o([5, 6], 'Món mới nổi tiếng, được thưởng cả triệu.', { job: 'dau_bep', tien: 8 }),
  ]),
  ev('di_lam', 'Ốm nặng', 'Ốm nặng', '🏥', 'Làm việc quá sức, cơ thể lên tiếng.', [
    o([1], 'Nhập viện dài ngày, tốn kém khủng khiếp.', { tien: -25, skip: 2 }),
    o([2, 3], 'Nằm viện vài hôm, mất một lượt.', { tien: -10, skip: 1 }),
    o([4, 5], 'Bác sĩ dặn nghỉ ngơi, bồi bổ.', { tien: -3 }),
    o([6], 'Chỉ là cảm cúm, hú hồn!'),
  ]),
  jb('Phòng luật', 'Văn phòng luật', '⚖️', 'Văn phòng luật tuyển luật sư, cần bằng ĐH.', 'dai_hoc', 'bao_ve', [
    o([1, 2], 'Thua kiện vì thiếu chứng cứ, mất uy tín.', { tien: -8 }),
    o([3, 4], 'Nhận làm luật sư tập sự, rồi thành luật sư.', { job: 'luat_su' }),
    o([5, 6], 'Thắng vụ lớn, khách hàng trả công hậu hĩnh.', { job: 'luat_su', tien: 15 }),
  ]),
  jb('Sân bay', 'Sân bay', '✈️', 'Hãng bay tuyển phi công — rất khó, cần bằng ĐH.', 'dai_hoc', 'lao_cong', [
    o([1], 'Trượt kiểm tra sức khỏe, xách đồ ra về.', { tien: -3 }),
    o([2, 3, 4, 5], 'Qua sơ tuyển, vẫn còn đang đợi kết quả.', { tien: 2 }),
    o([6], 'ĐẬU PHI CÔNG! Bay cao bay xa nhé!', { job: 'phi_cong', tien: 10 }),
  ]),
  ev('di_lam', 'Thất nghiệp', 'Khủng hoảng kinh tế', '📉', 'Kinh tế đi xuống, công ty cắt giảm nhân sự.', [
    o([1, 2], 'Bị cắt giảm, mất việc đột xuất.', { loseJob: true, tien: -3 }),
    o([3, 4], 'Giữ được việc nhưng bị giảm lương.', { raise: -1 }),
    o([5, 6], 'Vượt khủng hoảng nhờ chăm chỉ, được thưởng.', { tien: 5 }),
  ]),
  jb('Tòa soạn', 'Tòa soạn báo', '✍️', 'Tòa soạn cần phóng viên, cần bằng ĐH.', 'dai_hoc', 'ban_bao', [
    o([1, 2], 'Bài viết bị gỡ vì đưa sai tin, bị phạt.', { tien: -5 }),
    o([3, 4], 'Nhận thẻ nhà báo, đi săn tin khắp nơi.', { job: 'nha_bao' }),
    o([5, 6], 'Bài phóng sự gây tiếng vang, nhận nhuận bút lớn.', { job: 'nha_bao', tien: 8 }),
  ]),
  jb('Hãng xe tải', 'Hãng xe tải', '🚚', 'Hãng vận tải tuyển tài xế, cần bằng THCS.', 'thcs', 'xe_om', [
    o([1, 2], 'Bị cảnh sát giao thông phạt vì chạy quá tải.', { tien: -6 }),
    o([3, 4], 'Nhận chìa khóa xe tải, lên đường.', { job: 'tai_xe_tai' }),
    o([5, 6], 'Giao hàng nhanh, được thưởng thêm chuyến.', { job: 'tai_xe_tai', tien: 6 }),
  ]),
  payday(),
  jb('Phòng TN', 'Phòng thí nghiệm', '🔬', 'Viện nghiên cứu tìm nhà bác học, cần bằng ĐH.', 'dai_hoc', 'lao_cong', [
    o([1, 2, 3], 'Thí nghiệm nổ tung, nhọ nhem như than.', { tien: -5 }),
    o([4, 5], 'Nghiên cứu có kết quả bước đầu, được thưởng.', { tien: 8 }),
    o([6], 'PHÁT MINH ĐỘT PHÁ! Thành nhà bác học!', { job: 'nha_khoa_hoc', tien: 20 }),
  ]),
  ev('di_lam', 'Hỏa hoạn', 'Hỏa hoạn', '🔥', 'Chập điện bất ngờ giữa đêm.', [
    o([1], 'Cháy rụi nhà cửa, mất gần hết của cải.', { tien: -30 }),
    o([2, 3], 'Chập điện nhỏ, may dập lửa kịp.', { tien: -6 }),
    o([4, 5, 6], 'Báo động giả, hàng xóm mang trái cây tới.', { tien: 2 }),
  ]),
  jb('Studio', 'Studio TikTok', '🤳', 'Cầm điện thoại quay clip, biết đâu nổi tiếng.', undefined, undefined, [
    o([1], 'Clip bị chỉ trích, mất sạch người theo dõi.', { tien: -5 }),
    o([2, 3, 4, 5], 'Quay clip đều đặn, thành TikToker.', { job: 'tiktoker' }),
    o([6], 'Clip lên xu hướng, nhận hợp đồng quảng cáo.', { job: 'tiktoker', tien: 15 }),
  ]),
  jb('Sân khấu', 'Sân khấu ca nhạc', '🎤', 'Thi tìm ca sĩ, cần bằng THPT.', 'thpt', 'ban_hang_rong', [
    o([1, 2], 'Hát lạc tông, bị khán giả la ó.', { tien: -3 }),
    o([3, 4], 'Giọng ca được chọn, ký hợp đồng ca sĩ.', { job: 'ca_si' }),
    o([5, 6], 'Hát hay, bài hát nổi tiếng, tiền về như nước.', { job: 'ca_si', tien: 10, raise: 1 }),
  ]),
  jb('Doanh trại', 'Doanh trại bộ đội', '🪖', 'Nhập ngũ, cần bằng THPT.', 'thpt', 'bao_ve', [
    o([1, 2], 'Hành quân vất vả, đau chân mất một lượt.', { skip: 1 }),
    o([3, 4], 'Nhập ngũ, thành người lính.', { job: 'bo_doi' }),
    o([5, 6], 'Đạt thành tích xuất sắc, nhận thưởng.', { job: 'bo_doi', tien: 6 }),
  ]),
  jb('Công ty KT', 'Công ty kế toán', '🧮', 'Công ty kế toán tuyển nhân viên, cần bằng ĐH.', 'dai_hoc', 'shipper', [
    o([1, 2], 'Nhập nhầm số liệu, sếp phạt tiền.', { tien: -4 }),
    o([3, 4], 'Nhận làm kế toán, ngày ngày tính tiền.', { job: 'ke_toan' }),
    o([5, 6], 'Báo cáo chuẩn từng đồng, được thưởng tết.', { job: 'ke_toan', tien: 6, raise: 1 }),
  ]),
  ev('di_lam', 'Xuất khẩu LĐ', 'Xuất khẩu lao động', '🛫', 'Có cơ hội đi làm nước ngoài, nhiều rủi ro.', [
    o([1], 'Bị môi giới lừa, mất tiền đặt cọc.', { tien: -20 }),
    o([2, 3], 'Đi Nhật làm việc, gửi tiền về đều đặn.', { tien: 10, skip: 1 }),
    o([4, 5], 'Đi Hàn Quốc, lương cao nhưng nhớ nhà.', { tien: 15, skip: 1 }),
    o([6], 'Làm giỏi, ông chủ thưởng lớn và tăng lương.', { tien: 25, raise: 1 }),
  ]),
  jb('Shop online', 'Cửa hàng online', '🛍️', 'Mở shop online chốt đơn, cần bằng THPT.', 'thpt', 'ban_hang_rong', [
    o([1, 2], 'Hàng ế, tồn kho chất đống, lỗ vốn.', { tien: -7 }),
    o([3, 4], 'Có đơn đầu tiên, bán hàng online.', { job: 'ban_hang_online' }),
    o([5, 6], 'Livestream chốt đơn cháy hàng.', { job: 'ban_hang_online', tien: 10 }),
  ]),
  jb('Văn phòng', 'Văn phòng điều hành', '💼', 'Khởi nghiệp làm ông chủ, cần bằng THPT.', 'thpt', 'ban_hang_rong', [
    o([1], 'Công ty phá sản, nợ nần chồng chất.', { tien: -15 }),
    o([2, 3, 4, 5], 'Công ty chật vật qua ngày, lãi chút ít.', { tien: 2 }),
    o([6], 'Công ty lên sàn! Thành doanh nhân thành đạt.', { job: 'doanh_nhan', tien: 15 }),
  ]),
  jb('Thợ điện', 'Công ty điện lực', '💡', 'Công ty điện lực tuyển thợ, cần bằng THCS.', 'thcs', 'phu_ho', [
    o([1, 2], 'Bị điện giật nhẹ, nghỉ lượt thở.', { skip: 1, tien: -2 }),
    o([3, 4], 'Nhận làm thợ điện, leo cột như khỉ.', { job: 'tho_dien' }),
    o([5, 6], 'Sửa lưới điện nhanh, được thưởng nóng.', { job: 'tho_dien', tien: 5 }),
  ]),
  jb('Phim trường', 'Phim trường', '🎬', 'Đoàn phim tuyển diễn viên, cần bằng THPT.', 'thpt', 'tiktoker', [
    o([1, 2], 'Quên thoại, đạo diễn quát ầm lên.'),
    o([3, 4], 'Nhận vai phụ, bước đầu thành diễn viên.', { job: 'dien_vien' }),
    o([5, 6], 'Vai diễn gây sốt, cát-xê tăng gấp bội.', { job: 'dien_vien', tien: 10, raise: 2 }),
  ]),
  jb('Công trình', 'Công ty xây dựng', '👷', 'Công ty xây dựng tuyển kỹ sư, cần bằng ĐH.', 'dai_hoc', 'phu_ho', [
    o([1, 2], 'Sai bản vẽ phải làm lại, tốn kém.', { tien: -8 }),
    o([3, 4], 'Nhận làm kỹ sư xây dựng, đội mũ bảo hộ.', { job: 'ky_su_xd' }),
    o([5, 6], 'Hoàn thành dự án sớm, nhận thưởng hậu hĩnh.', { job: 'ky_su_xd', tien: 10, raise: 1 }),
  ]),

  // ===== 89: nghỉ hưu =====
  { kind: 'retire', name: 'Nghỉ hưu', short: 'Nghỉ hưu', emoji: '🏖️', stage: 'nghi_huu', desc: 'Cuối cùng cũng được nghỉ ngơi, an nhàn tuổi già.' },
];

export const NBH_SIZE = NBH_BOARD.length;
export const NBH_RETIRE = NBH_SIZE - 1;
export const NBH_CAREER_START = 50;
