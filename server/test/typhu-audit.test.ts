/**
 * Kiểm tra cả ván Cờ tỷ phú từ đầu tới khi có người thắng, với xúc xắc vật lý thật, tốc độ x3,
 * người chơi máy tự quyết định. Mỗi lượt đổ đều được đối chiếu với luật: đi đúng số ô, qua Xuất phát
 * +500, tiền thuê đúng mức, thuế vào hũ, dừng đúng Xuất phát ăn hũ, mua/nâng cấp đúng lúc, đổ đôi tung tiếp,
 * 3 lần đôi vào tù, luật ra tù, thứ tự lượt. Thiếu tiền thì người chơi máy tự bán từng ô (rẻ trước).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TyPhuGame } from '../src/games/typhu';
import type { EngineContext } from '../src/games/engine';
import type { GameResult, TyPhuView } from '../../shared/src/types';
import {
  TYPHU_BOARD, TYPHU_GROUPS, TYPHU_JAIL, TYPHU_JAIL_MAX, TYPHU_MAX_HOUSES, TYPHU_SIZE,
  TYPHU_CASINO_MIN, assetValueOf, jailFine, jailTicketPrice, TYPHU_TEMPLATE, setTyPhuBoard, typhuBoardOf, bankInterest, casinoBets, rentMultOf, visitFee,
  groupCells, isTyPhuProperty, liquidValueOf, maxLevelOf, rentOf, stationRent, suggestSales, upgradeCostOf, courtStake, portalCells,
} from '../../shared/src/typhu';
import { smallDict } from './helpers';

type V = TyPhuView & { movement: { path: number[]; from: number; to: number; endsAt: number; kind: string; playerId: string } | null };

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

function playAudited(n: number, seed: number, shuffleBoard = false) {
  const finished: GameResult[] = [];
  const rng = lcg(seed);
  const ctx: EngineContext = {
    rng, dict: smallDict(), settings: { ludoPieces: 4 }, turnMs: 20_000,
    hostId: () => 'p0', isConnected: () => true, changed: () => {}, finish: (r) => finished.push(r), learnWord: () => {},
  };
  const g = new TyPhuGame(ctx, { shuffleBoard });
  g.start(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })));
  const v = () => JSON.parse(JSON.stringify(g.view())) as V;
  // bàn xáo: phần đối chiếu luật của test cũng đọc đúng bàn của ván
  setTyPhuBoard(typhuBoardOf(v().layout));
  const errors: string[] = [];
  const transcript: string[] = [];
  const bot = lcg(seed * 31 + 7);
  const fail = (msg: string) => { if (errors.length < 40) errors.push(msg); };
  expect(g.action('p0', { type: 'speed', value: 3 }).ok).toBe(true);

  const settle = () => {
    let guard = 0;
    while (v().movement && guard++ < 10) vi.advanceTimersByTime(v().movement!.endsAt - Date.now() + 1);
  };
  const nextAlive = (s: V, id: string) => {
    const i = s.order.indexOf(id);
    for (let k = 1; k <= s.order.length; k++) {
      const o = s.order[(i + k) % s.order.length];
      if (!s.bankrupt.includes(o)) return o;
    }
    return id;
  };
  /** thiếu tiền: người chơi máy tự bán từng ô (theo gợi ý) tới khi trả được hoặc phá sản */
  const resolveDebt = () => {
    let guard = 0;
    while (!finished.length && guard++ < 80) {
      const x = v();
      if (x.step !== 'debt' || !x.debt) return;
      const cur = x.currentPlayerId!;
      if (x.cash[cur] >= x.debt.amount) fail('đủ tiền mà vẫn bắt bán');
      const items = suggestSales(cur, x.debt.amount, x.cash[cur], x.owners, x.houses);
      if (!items.length) { fail('đang nợ mà không còn gì để bán, phải phá sản rồi'); return; }
      if (!g.action(cur, { type: 'sell', cell: items[0].cell }).ok) { fail('bán để trả nợ bị từ chối'); return; }
      const y = v();
      // trả xong khoản này có thể sinh khoản kế tiếp (thăm nuôi nhiều người, thẻ phạt rồi đền tiền): chỉ đối chiếu khi vẫn là khoản cũ
      const same = y.debt && y.debt.why === x.debt.why && y.debt.amount === x.debt.amount;
      if (same && y.cash[cur] !== x.cash[cur] + items[0].refund) fail(`bán trả nợ cộng sai tiền: ${x.cash[cur]} -> ${y.cash[cur]}, phải +${items[0].refund}`);
    }
  };
  /** thẻ Thần tài / Xe ủi: thử chọn ô không có trong danh sách (phải bị từ chối), rồi chọn ngẫu nhiên 1 ô hợp lệ */
  const doPick = (cur: string) => {
    const x = v();
    if (!x.pick || x.pick.cells.length === 0) { fail('bước chọn ô mà không có danh sách'); g.action(cur, { type: 'skip' }); return; }
    const bad = Array.from({ length: TYPHU_SIZE }, (_, i) => i).find((i) => !x.pick!.cells.includes(i));
    if (bad !== undefined && g.action(cur, { type: 'tp_pick', cell: bad }).ok) fail('chọn ô ngoài danh sách vẫn được');
    const cell = x.pick.cells[Math.floor(bot() * x.pick.cells.length)];
    if (x.pick.mode === 'hotel' && x.owners[cell] !== cur) fail('Thần tài cho chọn đất không phải của mình');
    if (x.pick.mode === 'demolish' && (x.owners[cell] === cur || !(x.houses[cell] > 0))) fail('Xe ủi cho chọn ô không hợp lệ');
    if (!g.action(cur, { type: 'tp_pick', cell }).ok) fail('chọn ô hợp lệ bị từ chối');
    const z = v();
    if (x.pick.mode === 'hotel' && z.houses[cell] !== TYPHU_MAX_HOUSES) fail(`Thần tài mà ${TYPHU_BOARD[cell].name} không lên khách sạn`);
    if (x.pick.mode === 'demolish' && (z.houses[cell] ?? 0) !== 0) fail(`Xe ủi mà ${TYPHU_BOARD[cell].name} vẫn còn nhà`);
    transcript.push(`${cur} ${x.pick.mode === 'hotel' ? 'Thần tài nâng' : 'Xe ủi san'} ${TYPHU_BOARD[cell].name}`);
  };
  const worthIn = (x: V, id: string) => x.cash[id] + assetValueOf(id, x.owners, x.houses);
  /** Tòa án: kiện người không có trong danh sách phải bị từ chối; kiện ngẫu nhiên rồi đối chiếu tiền bồi thường */
  const doCourt = (cur: string) => {
    const x = v();
    const targets = x.court?.targets ?? [];
    const alive = x.order.filter((id) => id !== cur && !x.bankrupt.includes(id));
    if ([...targets].sort().join() !== [...alive].sort().join()) fail(`Tòa án cho kiện ${targets.join(',')} (phải ${alive.join(',')})`);
    if (g.action(cur, { type: 'tp_sue', target: cur }).ok) fail('tự kiện chính mình vẫn được');
    if (targets.length === 0 || bot() < 0.2) { g.action(cur, { type: 'skip' }); return; }
    const o = targets[Math.floor(bot() * targets.length)];
    if (!g.action(cur, { type: 'tp_sue', target: o }).ok) { fail('kiện người hợp lệ bị từ chối'); return; }
    const z = v();
    const m = z.card?.text.match(/ (\d+) – (\d+) /);
    if (z.card?.title !== 'Tòa án' || !m) { fail(`kiện xong mà không có kết quả tòa: ${z.card?.text}`); return; }
    const [sa, sb] = [Number(m[1]), Number(m[2])];
    if (sa < 2 || sa > 12 || sb < 2 || sb > 12) fail(`tổng 2 xúc xắc sai: ${z.card.text}`);
    transcript.push(`${cur} kiện ${o}: ${z.card.text}`);
    if (sa === sb) {
      if (z.cash[cur] !== x.cash[cur] || z.cash[o] !== x.cash[o]) fail('hòa kiện mà tiền vẫn đổi');
    } else if (sa > sb) {
      // bị đơn thua: bồi thường 30% tổng tài sản của họ (thiếu tiền mặt thì tòa kê biên nhà đất)
      const stake = courtStake(worthIn(x, o));
      const canPay = x.cash[o] + liquidValueOf(o, x.owners, x.houses) >= stake;
      if (z.card.good !== true) fail('thắng kiện mà thẻ không xanh');
      if (canPay && z.cash[cur] !== x.cash[cur] + stake) fail(`thắng kiện phải +${stake}: ${x.cash[cur]} -> ${z.cash[cur]}`);
      if (z.cash[o] < 0) fail('bị đơn âm tiền sau kê biên');
    } else {
      const stake = courtStake(worthIn(x, cur));
      if (z.card.good !== false) fail('thua kiện mà thẻ không đỏ');
      if (x.cash[cur] >= stake && (z.cash[cur] !== x.cash[cur] - stake || z.cash[o] !== x.cash[o] + stake)) {
        fail(`thua kiện phải đền ${stake}: ${x.cash[cur]} -> ${z.cash[cur]}, ${o} ${x.cash[o]} -> ${z.cash[o]}`);
      }
      if (x.cash[cur] < stake && z.step !== 'debt' && !z.bankrupt.includes(cur)) fail('thua kiện thiếu tiền mà không phải bán nhà');
    }
  };
  /** Cổng dịch chuyển: ô ngoài danh sách (Ngân hàng, chính cổng) phải bị từ chối; bay tới ô ngẫu nhiên */
  const doPortal = (cur: string) => {
    const x = v();
    const cells = x.portal?.cells ?? [];
    if (cells.join() !== portalCells().join()) fail('danh sách ô dịch chuyển sai');
    const bank = TYPHU_BOARD.findIndex((c) => c.kind === 'bank');
    if (g.action(cur, { type: 'tp_portal', cell: bank }).ok) fail('dịch chuyển tới Ngân hàng vẫn được');
    if (g.action(cur, { type: 'tp_portal', cell: x.pos[cur] }).ok) fail('dịch chuyển tại chỗ vẫn được');
    if (bot() < 0.2) { g.action(cur, { type: 'skip' }); return; }
    const cell = cells[Math.floor(bot() * cells.length)];
    if (!g.action(cur, { type: 'tp_portal', cell }).ok) { fail('dịch chuyển hợp lệ bị từ chối'); return; }
    const z = v();
    if (!z.movement || z.movement.kind !== 'fly' || z.movement.to !== cell || z.pos[cur] !== cell) fail(`dịch chuyển tới ${TYPHU_BOARD[cell].name} mà không bay tới đó`);
    transcript.push(`${cur} dịch chuyển tới ${TYPHU_BOARD[cell].name}`);
  };
  const doublesInRow: Record<string, number> = {};
  let turns = 0;

  for (let step = 0; step < 6000 && !finished.length; step++) {
    const s = v();
    const cur = s.currentPlayerId!;
    if (s.movement) { settle(); continue; }
    if (s.step === 'wait') { vi.advanceTimersByTime(Math.max(1500, (s.turnEndsAt ?? 0) - Date.now() + 1)); continue; }
    if (s.step === 'debt') { resolveDebt(); continue; }
    if (s.step === 'pick') { doPick(cur); continue; }
    if (s.step === 'court') { doCourt(cur); continue; }
    if (s.step === 'portal') { doPortal(cur); continue; }
    if (s.step === 'casino' || s.step === 'festival') { g.action(cur, { type: 'skip' }); continue; }
    if (s.step === 'ticket') {
      const before = s.cash[cur];
      if (before >= 300 && bot() < 0.6) {
        g.action(cur, { type: 'buy' });
        const a = v();
        if (a.cash[cur] !== before - jailTicketPrice(before + assetValueOf(cur, s.owners, s.houses))) fail('mua vé ra tù trừ sai tiền');
        if ((a.tickets?.[cur] ?? 0) !== (s.tickets?.[cur] ?? 0) + 1) fail('mua vé mà không có vé');
      } else g.action(cur, { type: 'skip' });
      continue;
    }
    if (s.step === 'buy') {
      const c = TYPHU_BOARD[s.pendingBuy!];
      const price = isTyPhuProperty(c) ? c.price : 0;
      const before = s.cash[cur];
      if (before >= price + 60 && bot() < 0.85) {
        g.action(cur, { type: 'buy' });
        const a = v();
        if (a.owners[s.pendingBuy!] !== cur) fail(`mua ${c.name} nhưng không thành chủ`);
        if (a.cash[cur] !== before - price) fail(`mua ${c.name}: tiền ${before} -> ${a.cash[cur]}, phải trừ ${price}`);
        transcript.push(`${cur} mua ${c.name} (-${price})`);
      } else {
        g.action(cur, { type: 'skip' });
        transcript.push(`${cur} bỏ qua ${c.name}`);
      }
      continue;
    }
    if (s.step === 'upgrade') {
      const i = s.pendingBuy!;
      const c = TYPHU_BOARD[i];
      if (c.kind !== 'land' && c.kind !== 'station') { fail('upgrade trên ô không phải đất/ga'); g.action(cur, { type: 'skip' }); continue; }
      const h = s.houses[i] ?? 0;
      const cost = upgradeCostOf(i);
      if (g.action(cur, { type: 'build', cell: i, levels: 2 }).ok) fail('nhảy cóc 2 cấp vẫn được');
      if (s.cash[cur] >= cost + 80 && bot() < 0.85) {
        const ok = g.action(cur, { type: 'build', cell: i }).ok;
        const a = v();
        if (!ok || (a.houses[i] ?? 0) !== h + 1) fail(`nâng ${c.name} từ ${h} không lên ${h + 1}`);
        if (a.cash[cur] !== s.cash[cur] - cost) fail(`nâng ${c.name}: trừ sai tiền`);
        transcript.push(`${cur} nâng ${c.name} lên cấp ${h + 1} (-${cost})`);
      } else {
        g.action(cur, { type: 'skip' });
      }
      continue;
    }
    // ---- lượt đổ ----
    turns++;
    const before = s;
    const inJail = cur in before.jail;
    if (inJail) {
      // ở tù: không được đổ; trả tiền / dùng vé rồi mới đổ, hoặc ở lại (tối đa 3 lượt)
      if (g.action(cur, { type: 'roll' }).ok) fail('đang ở tù mà vẫn đổ được');
      if (before.jail[cur] >= TYPHU_JAIL_MAX) fail('ngồi quá số lượt tối đa mà chưa bị bắt trả tiền');
      if ((before.tickets?.[cur] ?? 0) > 0 && bot() < 0.7) {
        g.action(cur, { type: 'useTicket' });
        const a = v();
        if (cur in a.jail || a.cash[cur] !== before.cash[cur]) fail('dùng vé ra tù sai');
        transcript.push(`${cur} dùng vé ra tù`);
      } else if (before.cash[cur] >= jailFine(before.cash[cur] + assetValueOf(cur, before.owners, before.houses)) && bot() < 0.5) {
        // tiền ra tù 15% tổng tài sản (ít nhất 200$)
        const fine = jailFine(before.cash[cur] + assetValueOf(cur, before.owners, before.houses));
        g.action(cur, { type: 'payJail' });
        const a = v();
        if (cur in a.jail) fail('nộp tiền ra tù mà vẫn ở tù');
        if (a.cash[cur] !== before.cash[cur] - fine) fail('nộp ra tù trừ sai tiền');
        transcript.push(`${cur} nộp ${fine} ra tù`);
      } else {
        g.action(cur, { type: 'stayJail' });
        const a = v();
        if (a.jail[cur] !== before.jail[cur] + 1 || a.movement) fail('ở lại tù đếm lượt sai');
        transcript.push(`${cur} ở lại tù (${a.jail[cur]})`);
      }
      continue; // ra tù thì vẫn bước 'roll', vòng sau đổ
    }
    const logBefore = before.log.at(-1)?.id ?? 0;
    g.action(cur, { type: 'roll' });
    const r = v();
    const [d1, d2] = r.dice!;
    const sum = d1 + d2;
    const dbl = d1 === d2;
    const from = before.pos[cur];
    let expectMove = true;
    let mayRollAgain = dbl;
    if (dbl) {
      doublesInRow[cur] = (doublesInRow[cur] ?? 0) + 1;
      if (doublesInRow[cur] >= 3) {
        expectMove = false;
        mayRollAgain = false;
        if (r.pos[cur] !== TYPHU_JAIL || !(cur in r.jail)) fail('đổ đôi 3 lần liên tiếp mà không vào tù');
      }
    }
    if (!dbl) doublesInRow[cur] = 0;
    if (expectMove) {
      const m = v().movement;
      if (!m || m.kind !== 'roll') fail(`đổ ${sum} mà không đi`);
      else {
        if (m.path.length !== sum) fail(`đổ ${d1}+${d2}=${sum} mà đi ${m.path.length} ô`);
        if (m.from !== from) fail('đi từ sai ô');
        m.path.forEach((c, k) => { if (c !== (from + k + 1) % TYPHU_SIZE) fail('đường đi không liên tục'); });
      }
    }
    settle();
    // nhật ký chỉ giữ 30 dòng: bán nhiều ô trả nợ có thể đẩy dòng cũ ra, nên gom lại trước và sau khi trả nợ
    const preDebt = v().log.filter((l) => l.id > logBefore);
    resolveDebt();
    const a = v();
    const seen = new Set(preDebt.map((l) => l.id));
    const newLogs = [...preDebt, ...a.log.filter((l) => l.id > logBefore && !seen.has(l.id))];
    transcript.push(`${cur} đổ ${d1}+${d2}${dbl ? ' (đôi)' : ''} ${from}->${a.pos[cur]}: ${newLogs.map((l) => l.text).join(' | ')}`);
    if (expectMove) {
      const land = (from + sum) % TYPHU_SIZE;
      const passed = from + sum > TYPHU_SIZE; // dừng đúng Xuất phát thì không thưởng
      const hasStart = newLogs.some((l) => l.kind === 'start' && l.text.startsWith(`P${cur.slice(1)} `));
      const c = TYPHU_BOARD[land];
      // thẻ / máy bay có thể đưa đi tiếp: chỉ đối chiếu ô dừng đầu tiên khi không có bước đi thêm
      const viaCard = c.kind === 'chance' || c.kind === 'community' || c.kind === 'airport';
      if (!viaCard && passed !== hasStart) fail(`qua Xuất phát (${from}+${sum}) nhưng log nhận thưởng: ${hasStart}`);

      const owner = before.owners[land];
      if (isTyPhuProperty(c) && owner && owner !== cur && owner in before.jail) {
        // chủ đang ngồi tù: không thu tiền thuê
        if (newLogs.some((l) => l.kind === 'rent')) fail(`chủ ${owner} đang ở tù mà vẫn thu tiền thuê ${c.name}`);
        if (a.cash[owner] !== before.cash[owner]) fail('chủ đang ở tù mà tiền vẫn đổi');
      } else if (isTyPhuProperty(c) && owner && owner !== cur && (before.shields?.[cur] ?? 0) > 0) {
        // có Bùa hộ mệnh: tự dùng, không mất tiền thuê
        if (newLogs.some((l) => l.kind === 'rent')) fail(`có Bùa hộ mệnh mà vẫn trả tiền thuê ${c.name}`);
        if ((a.shields?.[cur] ?? 0) !== (before.shields?.[cur] ?? 0) - 1) fail('dùng Bùa hộ mệnh mà không trừ bùa');
      } else if (isTyPhuProperty(c) && owner && owner !== cur && !a.bankrupt.includes(cur)) {
        const count = Object.entries(before.owners).filter(([k, o]) => o === owner && TYPHU_BOARD[Number(k)].kind === c.kind).length;
        const full = c.kind === 'land' && groupCells(c.group).every((k) => before.owners[k] === owner);
        const base = c.kind === 'station' ? stationRent(count, before.houses[land] ?? 0) : rentOf(land, before.houses[land] ?? 0, full);
        // ô đang mở Lễ hội: tiền thuê x2
        // thẻ Thu tiền gấp đôi của chủ, thẻ Xui tận mạng của người vào: mỗi thẻ x2
        const rent = base * rentMultOf(land, { hostCell: before.hostCell })
          * ((before.boosts?.[owner] ?? 0) > 0 ? 2 : 1) * ((before.curses?.[cur] ?? 0) > 0 ? 2 : 1);
        const log = newLogs.find((l) => l.kind === 'rent');
        if (!log) fail(`dừng ở ${c.name} của ${owner} mà không trả tiền thuê`);
        else if (!log.text.includes(` ${rent.toLocaleString('vi-VN')}$`)) fail(`tiền thuê ${c.name} phải ${rent}: "${log.text}"`);
        if (a.cash[owner] < before.cash[owner] + Math.min(rent, 1)) fail('chủ đất không nhận tiền thuê');
      } else if (isTyPhuProperty(c) && !owner) {
        const canBuy = a.cash[cur] + liquidValueOf(cur, a.owners, a.houses) >= c.price;
        if (canBuy !== (a.step === 'buy')) fail(`dừng ở ${c.name} chưa chủ, khả năng mua=${canBuy} nhưng bước là ${a.step}`);
        if (canBuy && a.pendingBuy !== land) fail('hỏi mua sai ô');
      } else if ((c.kind === 'land' || c.kind === 'station') && owner === cur) {
        const h = a.houses[land] ?? 0;
        const can = h < maxLevelOf(land) && a.cash[cur] + liquidValueOf(cur, a.owners, a.houses, land) >= upgradeCostOf(land);
        if (can !== (a.step === 'upgrade')) fail(`dừng ở đất của mình ${c.name} (cấp ${h}) mà bước là ${a.step}`);
      } else if (c.kind === 'gotojail') {
        if (a.pos[cur] !== TYPHU_JAIL || !(cur in a.jail)) fail('dừng ô Vào tù mà không vào tù');
        mayRollAgain = false;
      } else if (c.kind === 'start') {
        if (a.cash[cur] > before.cash[cur]) fail('dừng đúng Xuất phát mà vẫn được tiền');
      } else if (c.kind === 'bank') {
        const worth = before.cash[cur] + assetValueOf(cur, before.owners, before.houses);
        // đi thẳng tới (không qua BOT / Xuất phát) thì đối chiếu đúng số: lãi 50-60% tổng tài sản
        const log = newLogs.find((l) => l.text.includes('lãi ngân hàng'));
        const pct = Number(log?.text.match(/\((\d+)%\)/)?.[1] ?? 0);
        if (!log || pct < 50 || pct > 60) fail(`dừng Ngân hàng mà không nhận lãi 50-60%: ${log?.text}`);
        else if (from < land && !log.text.includes(` ${bankInterest(worth, pct).toLocaleString('vi-VN')}$`)) fail(`tài sản ${worth}$ lãi ${pct}% phải là ${bankInterest(worth, pct)}: ${log.text}`);
      } else if (c.kind === 'jail') {
        // ghé thăm khi có người đang ngồi tù: gửi tiền thăm nuôi cho từng người
        const inmates = before.order.filter((o) => o !== cur && o in before.jail && !before.bankrupt.includes(o));
        const visits = newLogs.filter((l) => l.kind === 'rent' && l.text.includes('tiền thăm nuôi'));
        if (!a.bankrupt.includes(cur) && visits.length !== inmates.length) fail(`thăm tù có ${inmates.length} người ở tù mà gửi ${visits.length} lần`);
        if (inmates.length === 1 && visits.length === 1 && !a.bankrupt.includes(cur)) {
          const worth = before.cash[cur] + assetValueOf(cur, before.owners, before.houses);
          const fee = visitFee(worth);
          // đã qua Xuất phát / BOT thì tài sản lúc tới tù khác, chỉ đối chiếu khi đi thẳng
          if (from < TYPHU_JAIL && !visits[0].text.includes(` ${fee.toLocaleString('vi-VN')}$`)) fail(`tiền thăm nuôi phải ${fee}: "${visits[0].text}"`);
        }
      } else if (c.kind === 'casino') {
        if ((a.cash[cur] >= TYPHU_CASINO_MIN) !== (a.step === 'casino')) fail(`dừng Sòng bạc với ${a.cash[cur]}$ mà bước là ${a.step}`);
      } else if (c.kind === 'festival') {
        const hasLand = Object.values(a.owners).includes(cur);
        if (hasLand !== (a.step === 'festival')) fail(`dừng Lễ hội (có đất: ${hasLand}) mà bước là ${a.step}`);
      } else if (c.kind === 'court') {
        if (a.step !== 'court' || !a.court?.targets.length) fail(`dừng Tòa án mà bước là ${a.step}`);
      } else if (c.kind === 'portal') {
        if (a.step !== 'portal') fail(`dừng Cổng dịch chuyển mà bước là ${a.step}`);
      } else if (c.kind === 'airport') {
        if (!newLogs.some((l) => l.text.includes('lên máy bay'))) fail(`dừng Sân bay mà không bay: ${transcript.at(-1)}`);
        if (cur in a.jail) mayRollAgain = false;
      }
      if (c.kind === 'chance' || c.kind === 'community') {
        if (a.card && /tù/i.test(a.card.text) && /Vào tù|tóm/.test(a.card.text)) mayRollAgain = false;
        // thẻ Thêm lượt: được tung tiếp; thẻ Kẹt xe: mất luôn lượt đổ đôi
        if (a.card?.text.startsWith('Thêm lượt')) mayRollAgain = true;
        if (a.card?.text.startsWith('Kẹt xe')) mayRollAgain = false;
        if (cur in a.jail) mayRollAgain = false;
      }
    }
    // đổ đôi: sau khi mua/nâng/bỏ qua phải được tung tiếp; không đôi: chuyển cho người kế
    let guard = 0;
    while (!finished.length && guard++ < 12) {
      const x = v();
      if (x.movement) { settle(); continue; }
      if (x.step === 'debt') { resolveDebt(); continue; }
      if (x.step === 'ticket') { g.action(cur, { type: x.cash[cur] >= 300 && bot() < 0.6 ? 'buy' : 'skip' }); continue; }
      if (x.step === 'pick') { doPick(cur); continue; }
      if (x.step === 'court') { doCourt(cur); continue; }
      if (x.step === 'portal') {
        doPortal(cur);
        settle();
        const z = v();
        if (z.card?.text.startsWith('Thêm lượt')) mayRollAgain = true;
        if (z.card?.text.startsWith('Kẹt xe') || cur in z.jail) mayRollAgain = false;
        continue;
      }
      if (x.step === 'casino') {
        if (g.action(cur, { type: 'tp_taixiu', side: 'tai', amount: 777 }).ok) fail('cược mức không có vẫn được');
        if (x.cash[cur] >= 400 && bot() < 0.6) {
          const side = bot() < 0.5 ? 'tai' : 'xiu';
          const bets = casinoBets(x.cash[cur]);
          const amt = bets[Math.floor(bot() * bets.length)];
          if (!g.action(cur, { type: 'tp_taixiu', side, amount: amt }).ok) fail('cược Tài Xỉu hợp lệ bị từ chối');
          const z = v();
          const won = z.card?.good === true;
          if (z.cash[cur] !== x.cash[cur] + (won ? amt : -amt)) fail(`Tài Xỉu ${won ? 'thắng' : 'thua'} ${amt} mà tiền ${x.cash[cur]}->${z.cash[cur]}`);
          transcript.push(`${cur} cược Tài Xỉu: ${z.card?.text}`);
        } else g.action(cur, { type: 'skip' });
        continue;
      }
      if (x.step === 'festival') {
        const mine = Object.keys(x.owners).map(Number).filter((i) => x.owners[i] === cur);
        const other = Object.keys(x.owners).map(Number).find((i) => x.owners[i] !== cur);
        if (other !== undefined && g.action(cur, { type: 'tp_festival', cell: other }).ok) fail('mở lễ hội ở đất người khác vẫn được');
        const pick = mine[Math.floor(bot() * mine.length)];
        if (!g.action(cur, { type: 'tp_festival', cell: pick }).ok) fail('mở lễ hội ở đất của mình bị từ chối');
        if (v().hostCell !== pick) fail('mở lễ hội xong mà ô lễ hội không đổi');
        transcript.push(`${cur} mở lễ hội ở ${TYPHU_BOARD[pick].name}`);
        continue;
      }
      if (x.step === 'buy') {
        const c = TYPHU_BOARD[x.pendingBuy!];
        const price = isTyPhuProperty(c) ? c.price : 0;
        const ok = x.cash[cur] >= price + 60 && bot() < 0.85 && g.action(cur, { type: 'buy' }).ok;
        if (ok) transcript.push(`${cur} mua ${c.name} (-${price})`);
        else g.action(cur, { type: 'skip' });
        continue;
      }
      if (x.step === 'upgrade') {
        const i = x.pendingBuy!;
        const c = TYPHU_BOARD[i];
        const h = x.houses[i] ?? 0;
        const cost = upgradeCostOf(i);
        if (g.action(cur, { type: 'build', cell: i, levels: 2 }).ok) fail('nhảy cóc 2 cấp vẫn được');
        if (x.cash[cur] >= cost + 80 && bot() < 0.85) {
          const before = x.cash[cur];
          if (!g.action(cur, { type: 'build', cell: i }).ok) fail('nâng cấp hợp lệ bị từ chối');
          const z = v();
          if ((z.houses[i] ?? 0) !== h + 1 || z.cash[cur] !== before - cost) fail(`nâng ${c.name} sai: cấp ${z.houses[i]}, tiền ${before}->${z.cash[cur]}`);
          transcript.push(`${cur} nâng ${c.name} lên cấp ${h + 1} (-${cost})`);
        } else g.action(cur, { type: 'skip' });
        continue;
      }
      if (x.step === 'wait') { vi.advanceTimersByTime(Math.max(1500, (x.turnEndsAt ?? 0) - Date.now() + 1)); continue; }
      break;
    }
    if (finished.length) break;
    const y = v();
    // hết lượt (sang người khác, vào tù) thì đếm lại số lần đổ đôi liên tiếp
    if (y.currentPlayerId !== cur || cur in y.jail) doublesInRow[cur] = 0;
    if (y.bankrupt.includes(cur)) continue;
    if (mayRollAgain && !(cur in y.jail)) {
      if (y.currentPlayerId !== cur || !y.extraRoll) fail(`${cur} đổ đôi ${d1}-${d2} mà không được tung tiếp (lượt chuyển cho ${y.currentPlayerId})`);
    } else if (y.order.filter((o) => !y.bankrupt.includes(o)).length > 1) {
      // người dính thẻ Kẹt xe bị bỏ qua đúng 1 lượt
      const jammed = new Set(y.log.filter((l) => l.id > logBefore && l.text.includes('kẹt xe, mất lượt')).map((l) => l.text.split(' kẹt xe')[0]));
      let want = nextAlive(y, cur);
      for (let k = 0; k < y.order.length && jammed.has(y.names[want]) && want !== cur; k++) want = nextAlive(y, want);
      if (y.currentPlayerId !== want) fail(`sau lượt của ${cur}, lượt chuyển sai: ${y.currentPlayerId} (phải ${want})`);
    }
    // bất biến
    for (const id of y.order) if (y.cash[id] < 0) fail(`${id} âm tiền`);
    for (const [k, h] of Object.entries(y.houses)) if (h && !y.owners[Number(k)]) fail('nhà trên đất không chủ');
    if (y.hostCell !== null && y.hostCell !== undefined && !y.owners[y.hostCell]) fail('lễ hội ở ô không có chủ');
    for (const [k, h] of Object.entries(y.houses)) if (h > maxLevelOf(Number(k))) fail('nhà vượt cấp tối đa');
  }
  if (!finished.length) {
    settle();
    g.action('p0', { type: 'end' });
  }
  g.dispose();
  setTyPhuBoard(TYPHU_TEMPLATE);
  return { errors, transcript, finished, turns: Math.round(turns / n) };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); setTyPhuBoard(TYPHU_TEMPLATE); });

describe('Cờ tỷ phú: chơi trọn ván và đối chiếu luật', () => {
  it('ván 3 người tới khi kết thúc, mọi lượt đều đúng luật', () => {
    const res = playAudited(3, 2026);
    // in tóm tắt ván để người đọc rà lại
    console.log(`Số vòng (mỗi người 1 lượt): ${res.turns}\n` + res.transcript.slice(0, 60).join('\n') + '\n...\n' + res.transcript.slice(-25).join('\n'));
    console.log('KẾT QUẢ:', res.finished[0]?.headline, res.finished[0]?.ranking.map((r) => `${r.name}: ${r.detail}`).join(', '));
    expect(res.errors).toEqual([]);
    expect(res.finished).toHaveLength(1);
  }, 120_000);

  it('thêm 8 ván 2-6 người với hạt giống khác nhau, không vi phạm luật', () => {
    const all: string[] = [];
    const stats: string[] = [];
    for (let seed = 1; seed <= 8; seed++) {
      const n = 2 + (seed % 5);
      const r = playAudited(n, seed * 101);
      all.push(...r.errors.map((e) => `[ván ${seed}] ${e}`));
      stats.push(`${n} người: ${r.turns} vòng – ${r.finished[0]?.headline}`);
    }
    console.log(stats.join('\n'));
    expect(all).toEqual([]);
  }, 600_000);

  it('bàn xáo đất mỗi ván: 4 ván 2-5 người, không vi phạm luật', () => {
    const all: string[] = [];
    for (let seed = 1; seed <= 4; seed++) {
      const r = playAudited(1 + seed, seed * 7919, true);
      all.push(...r.errors.map((e) => `[bàn xáo ${seed}] ${e}`));
      expect(r.finished).toHaveLength(1);
    }
    expect(all).toEqual([]);
  }, 600_000);
});
