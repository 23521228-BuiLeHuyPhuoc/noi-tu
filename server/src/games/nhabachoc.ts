import {
  NBH_DIPLOMAS,
  NBH_FINAL_TURNS,
  NBH_MAX_ROUNDS,
  NBH_PAYDAY_MULT,
  NBH_PENSION_MULT,
  NBH_RETIRE_BONUS,
  NBH_SECONDS,
  NBH_START_TIEN,
  nbhFormatTien,
  nbhSalary,
  type NbhCell,
  type NbhFate,
  type NbhLogEntry,
  type NbhMovement,
  type NbhOutcome,
  type NbhPhase,
  type NbhPlayer,
  type NbhView,
} from '../../../shared/src/nhabachoc';
import { NBH_BOARD, NBH_JOBS, NBH_RETIRE } from '../../../shared/src/nhabachoc-board';
import type { ActionResult, GameAction } from '../../../shared/src/types';
import { Timer, type EngineContext, type EnginePlayer, type GameEngine } from './engine';

const LOG_KEEP = 30;
/** người tới lượt mà mất mạng: tự làm thay sau chừng này ms */
const OFFLINE_MS = 1500;

type Tone = 'good' | 'bad' | 'info';

/** quyết định đã chốt lúc quay số phận, áp dụng khi hết bước hiện kết quả */
interface FatePlan {
  out: NbhOutcome;
  /** nghề sẽ nhận (undefined = không đổi nghề) */
  jobId?: string;
  /** cùng nghề đang làm: lên tay nghề +1 lương */
  sameJob?: boolean;
}

export class NhaBacHocGame implements GameEngine {
  private order: string[] = [];
  private readonly players = new Map<string, NbhPlayer>();
  /** các CỔNG mỗi người đã qua */
  private readonly passed = new Map<string, Set<number>>();
  private turnIdx = -1;
  private round = 1;
  private phase: NbhPhase = 'roll';
  private endsAt: number | null = null;
  private phaseSec = 0;
  private finished = false;
  private readonly timer = new Timer();

  private dice: NbhView['dice'] = null;
  private movement: NbhMovement | null = null;
  private fate: NbhFate | null = null;
  private plan: FatePlan | null = null;
  private log: NbhLogEntry[] = [];
  private readonly retireOrder: string[] = [];
  private seq = 0;
  private logSeq = 0;
  private extraRoll = false;

  constructor(private readonly ctx: EngineContext) {}

  // ================= vòng đời =================

  start(players: EnginePlayer[]): void {
    this.order = players.map((p) => p.id);
    for (const p of players) {
      this.players.set(p.id, {
        id: p.id, name: p.name, pos: 0, tien: NBH_START_TIEN, job: null, raise: 0, diplomas: [],
        skip: 0, retake: false, retireRank: null, finalTurns: null,
      });
      this.passed.set(p.id, new Set());
    }
    this.addLog('👶 Oe oe! Cả phòng cùng chào đời — đường đời ai sẽ suôn sẻ nhất?', undefined, 'info');
    this.nextTurn();
  }

  dispose(): void {
    this.timer.clear();
  }

  private get current(): NbhPlayer | undefined {
    return this.players.get(this.order[this.turnIdx]);
  }

  private addLog(text: string, who?: string, tone: Tone = 'info'): void {
    this.log.push({ id: ++this.logSeq, text, ...(who ? { who } : {}), tone });
    if (this.log.length > LOG_KEEP) this.log.splice(0, this.log.length - LOG_KEEP);
  }

  private ms(sec: number): number {
    const def = Math.round(sec * 1000);
    return this.ctx.turnMs ? Math.min(def, Math.max(120, this.ctx.turnMs)) : def;
  }

  private enter(phase: NbhPhase, ms: number, onTimeout: () => void): void {
    this.phase = phase;
    this.phaseSec = Math.max(1, Math.round(ms / 1000));
    this.endsAt = Date.now() + ms;
    this.timer.set(ms, () => {
      if (!this.finished) onTimeout();
    });
  }

  private online(id: string): boolean {
    return this.ctx.isBot?.(id) === true || this.ctx.isConnected(id);
  }

  /** thời gian chờ người chơi bấm: rút ngắn khi họ mất mạng */
  private waitFor(id: string, sec: number): number {
    const full = this.ms(sec);
    return this.online(id) ? full : Math.min(OFFLINE_MS, full);
  }

  private face(): number {
    return 1 + Math.floor(Math.min(0.999999, Math.max(0, this.ctx.rng())) * 6);
  }

  private onGateUnpassed(p: NbhPlayer): boolean {
    return NBH_BOARD[p.pos]?.kind === 'gate' && !this.passed.get(p.id)!.has(p.pos);
  }

  // ================= lượt chơi =================

  private allDone(): boolean {
    return this.order.every((id) => {
      const p = this.players.get(id)!;
      return p.retireRank !== null || (p.finalTurns !== null && p.finalTurns <= 0);
    });
  }

  private nextTurn(): void {
    if (this.finished) return;
    this.fate = null;
    this.plan = null;
    const cur = this.current;
    if (this.extraRoll && cur && cur.retireRank === null) {
      this.extraRoll = false;
      this.addLog(`🎲 ${cur.name} được đổ thêm một lượt!`, cur.id, 'good');
      this.beginTurn(cur, true);
      return;
    }
    this.extraRoll = false;
    for (let guard = 0; guard < this.order.length * 30 + 10; guard++) {
      if (this.order.length === 0 || this.allDone()) return this.finishGame('done');
      this.turnIdx++;
      if (this.turnIdx >= this.order.length) {
        this.turnIdx = 0;
        this.round++;
        if (this.round > NBH_MAX_ROUNDS) return this.finishGame('rounds');
      }
      const p = this.current!;
      if (p.retireRank !== null) continue;
      if (p.finalTurns !== null && p.finalTurns <= 0) continue;
      if (p.finalTurns !== null) p.finalTurns--;
      if (p.skip > 0) {
        p.skip--;
        this.addLog(`😴 ${p.name} mất lượt${p.skip > 0 ? ` (còn ${p.skip})` : ''}`, p.id, 'bad');
        continue;
      }
      this.beginTurn(p, false);
      return;
    }
    this.finishGame('done');
  }

  private beginTurn(p: NbhPlayer, extra: boolean): void {
    this.movement = null;
    this.fate = null;
    this.plan = null;
    // lĩnh lương đầu lượt (lượt đổ thêm không lĩnh lại)
    const salary = extra ? 0 : nbhSalary(p, NBH_JOBS);
    if (salary > 0) p.tien += salary;
    if (this.onGateUnpassed(p)) {
      this.addLog(`🔁 ${p.name} quay số phận lại ở ${NBH_BOARD[p.pos].name}`, p.id, 'info');
      this.openFate(p);
      return;
    }
    this.enter('roll', this.waitFor(p.id, NBH_SECONDS.roll), () => this.doRoll(p.id));
    this.ctx.changed();
  }

  /** đường tiến `steps` ô: dừng ở CỔNG chưa qua, không quá ô nghỉ hưu */
  private forwardPath(p: NbhPlayer, steps: number): number[] {
    const path: number[] = [];
    const passed = this.passed.get(p.id)!;
    let at = p.pos;
    for (let s = 0; s < steps && at < NBH_RETIRE; s++) {
      at++;
      path.push(at);
      if (NBH_BOARD[at].kind === 'gate' && !passed.has(at)) break;
    }
    return path;
  }

  private doRoll(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || this.phase !== 'roll' || this.current?.id !== playerId) return;
    const value = this.face();
    this.dice = { seq: ++this.seq, value, playerId };
    // xúc xắc tung trước (p.pos chưa đổi), hết NBH_SECONDS.dice quân cờ mới đi
    this.movement = null;
    this.enter('moving', this.ms(NBH_SECONDS.dice), () => this.walk(p, this.forwardPath(p, value), true));
    this.ctx.changed();
  }

  /** đi từng ô theo `path`; `resolve`: xử lý ô dừng, không thì sang lượt sau */
  private walk(p: NbhPlayer, path: number[], resolve: boolean): void {
    if (path.length === 0) {
      if (resolve) this.landOn(p);
      else this.afterTeleport(p);
      return;
    }
    const from = p.pos;
    p.pos = path[path.length - 1];
    this.movement = { seq: ++this.seq, playerId: p.id, from, path, jump: false };
    this.enter('moving', this.ms((path.length * NBH_SECONDS.stepMs + 400) / 1000), () => (resolve ? this.landOn(p) : this.afterTeleport(p)));
    this.ctx.changed();
  }

  /** dịch chuyển thẳng tới ô `to` (không xử lý ô tới) rồi sang lượt sau */
  private jump(p: NbhPlayer, to: number): void {
    const target = Math.max(0, Math.min(NBH_RETIRE, to));
    if (target === p.pos) return this.afterTeleport(p);
    const from = p.pos;
    p.pos = target;
    this.movement = { seq: ++this.seq, playerId: p.id, from, path: [target], jump: true };
    this.enter('moving', this.ms(0.9), () => this.afterTeleport(p));
    this.ctx.changed();
  }

  /** sau khi bị dời ô (không xử lý ô tới): tới ô nghỉ hưu thì vẫn được nghỉ hưu */
  private afterTeleport(p: NbhPlayer): void {
    if (p.pos >= NBH_RETIRE && p.retireRank === null) return this.retire(p);
    this.nextTurn();
  }

  private landOn(p: NbhPlayer): void {
    if (this.finished) return;
    const cell = NBH_BOARD[p.pos];
    switch (cell.kind) {
      case 'retire':
        return this.retire(p);
      case 'payday': {
        const pay = NBH_PAYDAY_MULT * nbhSalary(p, NBH_JOBS);
        p.tien += pay;
        this.addLog(pay > 0
          ? `💸 ${p.name} lĩnh lương gấp ${NBH_PAYDAY_MULT}: +${nbhFormatTien(pay)}`
          : `💸 ${p.name} tới Ngày lĩnh lương nhưng chưa có việc làm`, p.id, pay > 0 ? 'good' : 'info');
        return this.nextTurn();
      }
      case 'gate':
        if (!this.onGateUnpassed(p)) return this.nextTurn();
        return this.openFate(p);
      default:
        if (cell.outcomes?.length) return this.openFate(p);
        return this.nextTurn();
    }
  }

  // ================= xúc xắc số phận =================

  private openFate(p: NbhPlayer): void {
    this.fate = { seq: ++this.seq, playerId: p.id, cell: p.pos, value: null, outcomeIndex: null, note: null };
    this.plan = null;
    this.enter('fate', this.waitFor(p.id, NBH_SECONDS.fate), () => this.doFate(p.id));
    this.ctx.changed();
  }

  private doFate(playerId: string): void {
    const p = this.players.get(playerId);
    const fate = this.fate;
    if (!p || !fate || this.phase !== 'fate' || fate.value !== null || this.current?.id !== playerId) return;
    const cell = NBH_BOARD[fate.cell];
    const outcomes = cell.outcomes ?? [];
    const value = this.face();
    let idx = outcomes.findIndex((o) => o.faces.includes(value));
    if (idx < 0) idx = 0;
    const out = outcomes[idx];
    if (!out) return this.nextTurn();
    const plan = this.planFor(p, out, cell);
    this.plan = plan.plan;
    this.fate = { ...fate, value, outcomeIndex: idx, note: plan.note };
    const bad = (out.tien ?? 0) < 0 || out.loseJob || (out.skip ?? 0) > 0 || (out.move ?? 0) < 0 || (out.raise ?? 0) < 0
      || (out.retake && !out.pass);
    const good = (out.tien ?? 0) > 0 || out.pass || out.diploma || plan.plan.jobId || (out.raise ?? 0) > 0 || out.again;
    this.addLog(`${cell.emoji} ${p.name} — ${cell.name}, ra ${value}: ${out.text}${plan.note ? ` (${plan.note})` : ''}`, p.id, bad ? 'bad' : good ? 'good' : 'info');
    this.enter('result', this.ms(NBH_SECONDS.result), () => this.applyPlan(p.id));
    this.ctx.changed();
  }

  /** chốt nghề sẽ nhận (thiếu bằng → nghề dự phòng; lương thấp hơn → giữ nghề cũ) */
  private planFor(p: NbhPlayer, out: NbhOutcome, cell: NbhCell): { plan: FatePlan; note: string | null } {
    const plan: FatePlan = { out };
    if (!out.job) return { plan, note: null };
    let jobId: string | undefined = out.job;
    let note: string | null = null;
    const job = NBH_JOBS[jobId];
    const has = (d: NonNullable<typeof job>['requires']) => !d || p.diplomas.includes(d) || (out.diploma === d);
    if (!job) return { plan, note: null };
    if (!has(job.requires)) {
      const fb = cell.fallbackJob ? NBH_JOBS[cell.fallbackJob] : undefined;
      jobId = fb && has(fb.requires) ? fb.id : undefined;
      note = `thiếu ${NBH_DIPLOMAS[job.requires!].name}${fb && jobId ? `: làm ${fb.name} thay` : ''}`;
    }
    if (!jobId) return { plan, note };
    if (p.job === jobId) {
      plan.sameJob = true;
      return { plan, note: note ?? 'đang làm nghề này: lên tay nghề +1tr/lượt' };
    }
    const next = NBH_JOBS[jobId];
    const cur = nbhSalary(p, NBH_JOBS);
    if (p.job && next.salary < cur) {
      return { plan, note: `${note ? `${note}; ` : ''}giữ nghề ${NBH_JOBS[p.job]?.name ?? ''} lương cao hơn` };
    }
    plan.jobId = jobId;
    return { plan, note };
  }

  private applyPlan(playerId: string): void {
    const p = this.players.get(playerId);
    const plan = this.plan;
    const fate = this.fate;
    this.plan = null;
    if (!p || !plan || !fate) return this.nextTurn();
    const { out } = plan;
    if (out.tien) p.tien = Math.max(0, p.tien + out.tien);
    if (out.loseJob) {
      p.job = null;
      p.raise = 0;
    }
    if (plan.jobId) {
      p.job = plan.jobId;
      p.raise = 0;
      const j = NBH_JOBS[plan.jobId];
      this.addLog(`💼 ${p.name} làm ${j.emoji} ${j.name} (${nbhFormatTien(j.salary)}/lượt)`, p.id, 'good');
    } else if (plan.sameJob) {
      p.raise += 1;
    }
    if (out.raise && p.job) p.raise += out.raise;
    if (out.diploma && !p.diplomas.includes(out.diploma)) p.diplomas.push(out.diploma);
    if (out.pass && NBH_BOARD[fate.cell]?.kind === 'gate') this.passed.get(p.id)!.add(fate.cell);
    if (out.skip) p.skip += out.skip;
    if (out.again) this.extraRoll = true;
    this.fate = null;
    if (out.goto !== undefined) return this.jump(p, out.goto);
    if (out.move) {
      if (out.move < 0) return this.jump(p, p.pos + out.move);
      return this.walk(p, this.forwardPath(p, out.move), false);
    }
    this.nextTurn();
  }

  // ================= nghỉ hưu & kết thúc =================

  private retire(p: NbhPlayer): void {
    if (p.retireRank === null) {
      const rank = this.retireOrder.length + 1;
      const bonus = NBH_RETIRE_BONUS[Math.min(rank - 1, NBH_RETIRE_BONUS.length - 1)];
      const pension = NBH_PENSION_MULT * nbhSalary(p, NBH_JOBS);
      p.retireRank = rank;
      p.finalTurns = null;
      p.tien += pension + bonus;
      this.retireOrder.push(p.id);
      this.addLog(`🏖️ ${p.name} nghỉ hưu thứ ${rank}: lương hưu ${nbhFormatTien(pension)} + thưởng ${nbhFormatTien(bonus)}`, p.id, 'good');
      if (rank === 1) {
        for (const id of this.order) {
          const o = this.players.get(id)!;
          if (o.retireRank === null) o.finalTurns = NBH_FINAL_TURNS;
        }
        if (this.order.some((id) => this.players.get(id)!.retireRank === null)) {
          this.addLog(`⏳ Những người còn lại có thêm ${NBH_FINAL_TURNS} lượt để kiếm tiền!`, undefined, 'info');
        }
      }
    }
    this.extraRoll = false;
    this.nextTurn();
  }

  private finishGame(reason: 'done' | 'rounds' | 'host' | 'alone'): void {
    if (this.finished) return;
    this.finished = true;
    this.timer.clear();
    this.phase = 'ended';
    this.endsAt = null;
    this.fate = null;
    this.plan = null;
    const list = this.order.map((id) => this.players.get(id)!).filter(Boolean);
    const sorted = [...list].sort((a, b) =>
      b.tien - a.tien
      || (a.retireRank ?? 99) - (b.retireRank ?? 99)
      || b.diplomas.length - a.diplomas.length
      || b.pos - a.pos);
    // chủ phòng kết thúc sớm khi chưa ai nghỉ hưu: không tính thắng thua (tránh ăn Ruby bằng cách bấm kết thúc ngay)
    const counts = reason !== 'host' || this.retireOrder.length > 0;
    const top = sorted[0]?.tien ?? 0;
    const winnerIds = counts ? sorted.filter((p) => p.tien === top).map((p) => p.id) : [];
    const ranking = sorted.map((p) => {
      const job = p.job ? NBH_JOBS[p.job] : undefined;
      return {
        playerId: p.id,
        name: p.name,
        detail: `${nbhFormatTien(p.tien)} · ${job ? `${job.emoji} ${job.name}` : 'Chưa có nghề'}${p.diplomas.length ? ` · ${p.diplomas.map((d) => NBH_DIPLOMAS[d].emoji).join('')}` : ''}`,
      };
    });
    const names = winnerIds.map((id) => this.players.get(id)?.name ?? '?').join(' & ');
    this.ctx.finish({
      winnerId: winnerIds[0] ?? null,
      winnerIds,
      ranking,
      headline: winnerIds.length
        ? `🏆 ${names} có đường đời viên mãn nhất (${nbhFormatTien(top)})!`
        : '🧑‍🔬 Đường đời dừng lại giữa chừng — chưa ai nghỉ hưu',
    });
  }

  // ================= hành động =================

  action(playerId: string, action: GameAction): ActionResult {
    if (this.finished) return { ok: false, reason: 'not_playing' };
    if (action.type === 'end') {
      if (playerId !== this.ctx.hostId()) return { ok: false, reason: 'not_host' };
      this.finishGame('host');
      return { ok: true };
    }
    if (!this.players.has(playerId)) return { ok: false, reason: 'spectating' };
    if (action.type !== 'nbh_roll') return { ok: false, reason: 'bad_action' };
    if (this.current?.id !== playerId) return { ok: false, reason: 'not_your_turn' };
    if (this.phase === 'roll') {
      this.doRoll(playerId);
      return { ok: true };
    }
    if (this.phase === 'fate' && this.fate && this.fate.value === null) {
      this.doFate(playerId);
      return { ok: true };
    }
    return { ok: false, reason: 'not_your_turn' };
  }

  botAction(playerId: string): GameAction | null {
    if (this.finished || this.current?.id !== playerId) return null;
    if (this.phase === 'roll') return { type: 'nbh_roll' };
    if (this.phase === 'fate' && this.fate?.value === null) return { type: 'nbh_roll' };
    return null;
  }

  removePlayer(playerId: string): void {
    if (this.finished) return;
    const idx = this.order.indexOf(playerId);
    if (idx < 0) return;
    const wasTurn = idx === this.turnIdx;
    const name = this.players.get(playerId)?.name ?? '?';
    this.order.splice(idx, 1);
    this.players.delete(playerId);
    this.addLog(`🚪 ${name} rời cuộc chơi`, undefined, 'info');
    if (this.order.length <= 1) return this.finishGame('alone');
    if (idx < this.turnIdx || wasTurn) this.turnIdx--;
    if (wasTurn) {
      this.timer.clear();
      this.extraRoll = false;
      this.fate = null;
      this.plan = null;
      this.movement = null;
      this.nextTurn();
      return;
    }
    this.ctx.changed();
  }

  onPlayerConnection(playerId: string, connected: boolean): void {
    if (this.finished) return;
    const waiting = this.phase === 'roll' || (this.phase === 'fate' && this.fate?.value === null);
    if (!connected && this.current?.id === playerId && waiting) {
      const left = (this.endsAt ?? Date.now()) - Date.now();
      if (left > OFFLINE_MS) {
        const phase = this.phase;
        this.enter(phase, OFFLINE_MS, () => (phase === 'roll' ? this.doRoll(playerId) : this.doFate(playerId)));
      }
    }
    this.ctx.changed();
  }

  renamePlayer(playerId: string, name: string): void {
    const p = this.players.get(playerId);
    if (p) p.name = name;
  }

  view(): NbhView {
    return {
      type: 'nhabachoc',
      phase: this.phase,
      order: [...this.order],
      turn: this.current?.id ?? '',
      round: Math.min(this.round, NBH_MAX_ROUNDS),
      players: Object.fromEntries([...this.players].map(([id, p]) => [id, {
        ...p,
        diplomas: [...p.diplomas],
        retake: this.onGateUnpassed(p),
      }])),
      endsAt: this.endsAt,
      phaseSec: this.phaseSec,
      dice: this.dice,
      movement: this.movement,
      fate: this.fate ? { ...this.fate } : null,
      log: [...this.log],
      retireOrder: this.retireOrder.filter((id) => this.players.has(id)),
    };
  }
}
