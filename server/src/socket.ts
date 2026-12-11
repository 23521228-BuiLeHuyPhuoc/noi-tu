import type { Server, Socket } from 'socket.io';
import type { AuthAck, ChaosAck, ClientToServerEvents, FunAck, FunSend, GameType, ServerToClientEvents } from '../../shared/src/types';
import type { RoomManager } from './roomManager';
import { ACCOUNT_PREFIX, cleanName, type Room } from './room';
import { cleanFun, isDisruptive, isHardFx, isScreenTroll, isTrollFx, pauseMsOf, pickChaosPoke, pickPokeSide, RateLimiter, trollExtras, WindowLimiter } from './fun';
import { isAdmin } from './admin';
import { pokeItem } from '../../shared/src/pokes';
import { giftRubyForReceiver } from '../../shared/src/ruby';
import type { Auth } from './auth';
import { PhotoService } from './avatar';
import { attachWalletHandlers } from './wallet';
import { attachShopHandlers, chargeRuby, cosmeticsOf, type ShopContext } from './shop';
import { CHAOS_POKE_RUBY, POKE_OVERFLOW_RUBY, STICKER_PACK_ID, isPaidSticker, prestigePoints, shopItem, skillPrice, vipOf } from '../../shared/src/shop';
import { isFreeTheme } from '../../shared/src/themes';
import { AVATAR_PRESETS } from '../../shared/src/avatars';
import type { UserRecord } from './store';

type IO = Server<ClientToServerEvents, ServerToClientEvents>;
type Sock = Socket<ClientToServerEvents, ServerToClientEvents>;

export function broadcastRoom(io: IO, room: Room): void {
  if (!room.hasPerPlayerView) {
    io.to(room.code).emit('room:state', room.toPublic());
    return;
  }
  const sids = io.sockets.adapter.rooms.get(room.code);
  if (!sids) return;
  const viewFor = room.toPublicFactory();
  for (const sid of sids) {
    const s = io.sockets.sockets.get(sid);
    if (s) s.emit('room:state', viewFor((s.data as { playerId?: string }).playerId));
  }
}

let funSeq = 0;

/** Gắn các xử lý sự kiện. Server là trọng tài duy nhất: mọi kiểm tra đều ở đây và trong Room/engine. */
export function attachSocketHandlers(io: IO, manager: RoomManager, auth: Auth, photos: PhotoService = new PhotoService(), walletCtx?: ShopContext): void {
  // socket đang đại diện cho mỗi người chơi ("CODE:playerId" -> socket.id)
  const activeSocket = new Map<string, string>();
  const key = (code: string, playerId: string) => `${code}:${playerId}`;

  io.on('connection', (socket: Sock) => {
    let session: { code: string; playerId: string } | null = null;
    let user: UserRecord | null = null;
    let token: string | null = null;
    const limiter = new RateLimiter();
    const chatLimiter = new RateLimiter(5, 1500);
    // chọc mất dạy: tối đa 4 lần liền, hồi 1 lần mỗi 3 giây
    const trollLimiter = new RateLimiter(4, 3000);
    // chiêu rung/xoay/sụp nguồn/gián/mực/hối: mỗi người gửi tối đa 3 lần mỗi 15 giây
    const disruptSender = new WindowLimiter();
    // admin "chọc loạn xạ": tối đa 3 lần liền, hồi 1 lần mỗi 1/3 giây
    const chaosLimiter = new RateLimiter(3, 333);
    const authLimiter = new RateLimiter(6, 4000);
    const photoLimiter = new RateLimiter(2, 8000);
    const profileLimiter = new RateLimiter(8, 2000);
    /** gốc địa chỉ server (cho ảnh khách giữ trong bộ nhớ) */
    const origin = () => {
      const h = socket.handshake.headers;
      const proto = String(h['x-forwarded-proto'] ?? '').split(',')[0].trim() || (socket.handshake.secure ? 'https' : 'http');
      return `${proto}://${h.host ?? 'localhost'}`;
    };

    const currentRoom = (): Room | undefined => {
      if (!session) return undefined;
      const room = manager.get(session.code);
      return room && room.has(session.playerId) ? room : undefined;
    };

    const detach = (remove: boolean) => {
      if (!session) return;
      const { code, playerId } = session;
      socket.leave(code);
      session = null;
      (socket.data as { playerId?: string }).playerId = undefined;
      const room = manager.get(code);
      const mine = activeSocket.get(key(code, playerId)) === socket.id;
      if (mine) activeSocket.delete(key(code, playerId));
      if (!room) return;
      if (remove) room.removePlayer(playerId);
      else if (mine) room.setConnected(playerId, false);
    };

    const enter = (room: Room, name: unknown, playerId: unknown, guest: { avatar?: unknown; avatarUrl?: unknown } = {}) => {
      // đã đăng nhập: luôn dùng id + tên + ảnh của tài khoản
      const wanted = user ? ACCOUNT_PREFIX + user.id : typeof playerId === 'string' ? playerId : undefined;
      const displayName = user ? user.displayName : name;
      // khách: mặt đại diện đã chọn và ảnh đã tải lên trước đó (chỉ nhận ảnh do server này cấp)
      const guestAvatar = Number.isInteger(guest.avatar) && (guest.avatar as number) >= 0 && (guest.avatar as number) < AVATAR_PRESETS.length
        ? (guest.avatar as number) : undefined;
      const guestUrl = photos.trusted(guest.avatarUrl) ? guest.avatarUrl : undefined;
      // vào socket room trước để nhận được room:state ngay sau khi thêm người chơi
      const already = !!wanted && room.has(wanted);
      socket.join(room.code);
      const res = room.addPlayer(displayName, wanted, user
        ? {
            avatar: user.avatar,
            avatarUrl: user.avatarUrl,
            account: true,
            cosmetics: cosmeticsOf(user.equipped),
            vipTier: vipOf(prestigePoints(user.rubySpent, user.owned)).tier,
          }
        : { avatar: guestAvatar, avatarUrl: guestUrl });
      if (!res.ok) {
        socket.leave(room.code);
        return res;
      }
      session = { code: room.code, playerId: res.playerId };
      (socket.data as { playerId?: string }).playerId = res.playerId;
      activeSocket.set(key(room.code, res.playerId), socket.id);
      socket.emit('room:state', room.toPublic(res.playerId));
      socket.emit('chat:history', room.chatLog);
      // hiệu ứng vào phòng (chỉ lần đầu vào, không phát lại khi nối lại)
      const fx = user?.equipped?.entrance;
      if (user && fx && !already) io.to(room.code).emit('fun:event', { kind: 'entrance', fx, id: ++funSeq, from: res.playerId });
      return { ok: true as const, code: room.code, playerId: res.playerId };
    };

    socket.on('room:create', (p, ack) => {
      if (typeof ack !== 'function') return;
      if (!p || typeof p !== 'object') return ack({ ok: false, error: 'bad_request' });
      if (!user && !cleanName(p.name)) return ack({ ok: false, error: 'invalid_name' });
      detach(true);
      const room = manager.create();
      const res = enter(room, p.name, p.playerId, p);
      if (res.ok && p.gameType) room.configure(res.playerId, p.gameType as GameType);
      ack(res);
    });

    socket.on('room:join', (p, ack) => {
      if (typeof ack !== 'function') return;
      if (!p || typeof p !== 'object') return ack({ ok: false, error: 'bad_request' });
      const room = manager.get(p.code);
      if (!room) return ack({ ok: false, error: 'room_not_found' });
      const me = user ? ACCOUNT_PREFIX + user.id : p.playerId;
      if (session && (session.code !== room.code || session.playerId !== me)) detach(true);
      ack(enter(room, p.name, p.playerId, p));
    });

    // đổi tên / mặt đại diện ngay trong phòng (khách) — được cả khi đang chơi
    socket.on('player:profile', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      if (!p || typeof p !== 'object' || user) return ack({ ok: false, error: 'bad_request' });
      if (!profileLimiter.take()) return ack({ ok: false, error: 'bad_request' });
      const avatar = Number.isInteger(p.avatar) && p.avatar! >= 0 && p.avatar! < AVATAR_PRESETS.length ? p.avatar : undefined;
      if (p.avatar !== undefined && avatar === undefined) return ack({ ok: false, error: 'bad_request' });
      const ok = room.patchProfile(session.playerId, { name: p.name, avatar, explicit: avatar !== undefined });
      ack(ok ? { ok: true } : { ok: false, error: 'invalid_name' });
    });

    // ảnh đại diện của khách (hoặc tài khoản khi server chưa có kho ảnh lâu dài): tải ở trang chủ hay giữa ván đều được
    socket.on('player:photo', (p, ack) => {
      if (typeof ack !== 'function') return;
      if (!p || typeof p !== 'object') return ack({ ok: false, error: 'invalid_image' });
      const room = currentRoom();
      const playerId = session?.playerId;
      if (p.remove === true) {
        if (room && playerId) room.patchProfile(playerId, { avatarUrl: null });
        return ack({ ok: true });
      }
      if (!photoLimiter.take()) return ack({ ok: false, error: 'rate_limited' });
      const img = PhotoService.decode(p.data);
      if (!img) return ack({ ok: false, error: 'invalid_image' });
      photos.saveGuest(img, origin()).then(
        (avatarUrl) => {
          if (room && playerId) manager.get(room.code)?.patchProfile(playerId, { avatarUrl });
          ack({ ok: true, avatarUrl });
        },
        () => ack({ ok: false, error: 'avatar_unavailable' }),
      );
    });

    socket.on('room:config', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      if (!p || typeof p !== 'object') return ack({ ok: false, error: 'bad_request' });
      const theme = p.settings?.roomTheme;
      if (theme !== undefined && !isFreeTheme(theme)) {
        if (!user || !walletCtx) return ack({ ok: false, error: 'bad_request' });
        const pid = session.playerId;
        walletCtx.store.userById(user.id).then(
          (u) => {
            const cur = currentRoom();
            if (!cur || session?.playerId !== pid) return ack({ ok: false, error: 'not_in_room' });
            if (!u?.owned?.includes(theme)) return ack({ ok: false, error: 'bad_request' });
            ack(cur.configure(pid, p.gameType, p.settings));
          },
          () => ack({ ok: false, error: 'bad_request' }),
        );
        return;
      }
      ack(room.configure(session.playerId, p.gameType, p.settings));
    });

    // chủ phòng thêm / bỏ máy chơi cùng (phòng chờ)
    socket.on('room:addBot', (ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      ack(room.addBot(session.playerId));
    });
    socket.on('room:removeBot', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      ack(room.removeBot(session.playerId, p?.id));
    });
    socket.on('room:pickTeam', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      ack(room.pickTeam(session.playerId, p?.team ?? null));
    });
    socket.on('room:shuffleTeams', (ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      ack(room.shuffleTeams(session.playerId));
    });
    socket.on('room:pickVoice', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      ack(room.pickVoice(session.playerId, p?.voice ?? null));
    });

    socket.on('player:customize', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      if (!p || typeof p !== 'object') return ack({ ok: false, error: 'bad_request' });
      ack(room.customize(session.playerId, p));
    });

    socket.on('game:start', (ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      ack(room.start(session.playerId));
    });

    socket.on('game:action', (a, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, reason: 'not_playing' });
      ack(room.action(session.playerId, a));
    });

    socket.on('game:input', (a) => {
      const room = currentRoom();
      if (!room || !session) return;
      room.action(session.playerId, a);
    });

    socket.on('game:restart', (ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      ack(room.restart(session.playerId));
    });

    socket.on('room:leave', (ack) => {
      detach(true);
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on('room:visibility', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      ack(room.setPublic(session.playerId, p && typeof p === 'object' ? p.public : undefined));
    });

    // chủ phòng mời một người ra: báo riêng cho máy người đó rồi cho rời kênh của phòng
    socket.on('room:kick', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      const target = p && typeof p === 'object' ? p.playerId : undefined;
      const res = room.kick(session.playerId, target);
      if (res.ok && typeof target === 'string') {
        const k = key(room.code, target);
        const sid = activeSocket.get(k);
        activeSocket.delete(k);
        const s = sid ? io.sockets.sockets.get(sid) : undefined;
        if (s) {
          s.emit('room:kicked', { code: room.code });
          s.leave(room.code);
        }
      }
      ack(res);
    });

    // khóa đếm lượt chọc miễn phí: id người chơi (tài khoản: "u-" + id)
    const quotaKey = () => (user ? ACCOUNT_PREFIX + user.id : session?.playerId ?? null);

    // ném dép, khịa, hối, thả emoji, đánh nhau, kỹ năng trả Ruby, tặng quà: phát cho cả phòng, có giới hạn tần suất chống spam
    socket.on('fun:send', (raw, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      sendFun(raw, reply).catch((e) => {
        console.error('fun error', e);
        reply({ ok: false });
      });
    });

    const sendFun = async (raw: unknown, reply: (r: FunAck) => void): Promise<void> => {
      const f = cleanFun(raw);
      if (!f) return reply({ ok: false });
      // phí: kỹ năng và quà trả Ruby mỗi lần; các chiêu còn lại (trừ emoji) có 30 lượt miễn phí mỗi ngày rồi 1 Ruby / lần
      const price = f.kind === 'gift' ? shopItem(f.gift)?.price : f.kind === 'poke' && f.poke ? pokeItem(f.poke)?.price : skillPrice(f.kind);
      const metered = price === undefined && f.kind !== 'emoji';
      const key = quotaKey();
      const free = metered && key !== null && !!walletCtx && walletCtx.quota.left(key) > 0;
      const cost = price ?? (metered && !free ? POKE_OVERFLOW_RUBY : 0);
      const noRuby = price !== undefined ? 'need_ruby' as const : 'quota' as const;
      if (cost > 0) {
        // người nhận không hợp lệ thì từ chối ngay, không đụng tới ví
        const r0 = currentRoom();
        if (!r0 || !session || r0.isSpectator(session.playerId) || ('to' in f && (!r0.has(f.to) || f.to === session.playerId))) return reply({ ok: false });
        if (!user || !walletCtx) return reply({ ok: false, reason: price !== undefined ? 'need_account' : 'quota' });
        // kiểm tra số dư trước khi giữ lượt giới hạn của ai khác
        if ((await walletCtx.wallet.balance(user.id)) < cost) return reply({ ok: false, reason: noRuby });
      }
      // từ đây tới lúc phát là đồng bộ (trừ lần trừ Ruby cuối): kiểm tra lại phòng vì có thể đã đổi trong lúc chờ
      const room = currentRoom();
      if (!room || !session || room.isSpectator(session.playerId)) return reply({ ok: false });
      if ('to' in f && (!room.has(f.to) || f.to === session.playerId)) return reply({ ok: false });
      if (!limiter.take()) return reply({ ok: false, reason: 'busy' });
      // chiêu làm rung/lắc/che màn hình: mỗi người chỉ nhận 3 lần mỗi 15 giây, mỗi người gửi 3 lần mỗi 15 giây.
      // Quá giới hạn: chiêu chỉ để phá (rung, xoay, sụp nguồn, gián, mực, hối...) bị chặn; đánh/ném vẫn bay tới avatar nhưng không rung màn hình.
      const target = 'to' in f ? f.to : null;
      const disruptive = target !== null && isDisruptive(f);
      const hard = isHardFx(f);
      let soft = false;
      if (disruptive) {
        const wait = room.disruptLimiter.wait(target);
        if (hard) {
          const retryMs = Math.max(wait, disruptSender.wait('me'));
          if (retryMs > 0) return reply({ ok: false, reason: 'limited', retryMs });
        } else soft = wait > 0;
      }
      if (isTrollFx(f)) {
        if (!trollLimiter.take()) return reply({ ok: false, reason: 'busy' });
        if (isScreenTroll(f.kind) && target && !room.screenCooldown.take(target)) return reply({ ok: false, reason: 'busy' });
      }
      if (disruptive && !soft) {
        room.disruptLimiter.take(target);
        if (hard) disruptSender.take('me');
      }
      const from = session.playerId;
      if (free && key !== null && walletCtx) walletCtx.quota.consume(key);
      if (cost > 0 && user && walletCtx) {
        const ref = f.kind === 'gift' ? f.gift : f.kind === 'poke' && f.poke ? `poke:${f.poke}` : price !== undefined ? f.kind : 'poke_' + f.kind;
        const balance = await chargeRuby(walletCtx, user.id, cost, f.kind === 'gift' ? 'gift' : 'skill', ref);
        if (balance === null) return reply({ ok: false, reason: noRuby });
      }
      const extra = f.kind === 'hit' ? room.hp.hit(f.to, f.move) : trollExtras(f);
      const pokeIt = f.kind === 'poke' && f.poke ? pokeItem(f.poke) : undefined;
      // người đã bị chọc đủ giới hạn chỉ dính hiệu ứng phụ trên avatar, không đụng màn hình
      const side = pokeIt ? pickPokeSide(pokeIt, soft || (target !== null && !disruptive && room.disruptLimiter.wait(target) > 0)) : undefined;
      // người đang tới lượt Nối từ được bù lại thời gian bị phá
      const pausedMs = disruptive && !soft ? room.disrupt(target, pauseMsOf(f, extra)) : 0;
      io.to(room.code).emit('fun:event', {
        ...f, ...extra, ...(soft ? { soft: true } : {}), ...(pausedMs ? { pausedMs } : {}), ...(side ? { side } : {}), id: ++funSeq, from,
      });
      // người nhận quà có tài khoản được cộng điểm quà và hưởng 70% Ruby từ món quà
      if (f.kind === 'gift' && price !== undefined && f.to.startsWith(ACCOUNT_PREFIX)) {
        const recipientId = f.to.slice(ACCOUNT_PREFIX.length);
        walletCtx?.store.addGiftPoints(recipientId, price).catch((e) => console.error('giftPoints', e));
        const giftRuby = giftRubyForReceiver(price);
        if (giftRuby > 0 && walletCtx) {
          const recBalance = await walletCtx.wallet.creditRuby(recipientId, giftRuby, 'gift_receive', f.gift, user?.username);
          if (recBalance !== null) {
            walletCtx.events.update(recipientId, { ruby: recBalance, delta: giftRuby, reason: 'gift_receive' });
          }
        }
      }
      reply({ ok: true });
    };

    // admin "chọc loạn xạ": mọi người khác đang kết nối dính một món ngẫu nhiên, trừ Ruby một lần mỗi lần bấm
    socket.on('fun:chaos', (ack) => {
      if (typeof ack !== 'function') return;
      sendChaos().then(ack, (e) => {
        console.error('chaos error', e);
        ack({ ok: false, reason: 'busy' });
      });
    });

    // admin: bật / tắt tự chơi Cờ tỷ phú (máy đánh hộ)
    socket.on('game:auto', (p, ack) => {
      if (typeof ack !== 'function') return;
      const room = currentRoom();
      if (!room || !session) return ack({ ok: false, error: 'not_in_room' });
      const on = p?.on === true;
      if (on && !isAdmin(user?.username)) return ack({ ok: false, error: 'bad_request' });
      ack(room.setAuto(session.playerId, on));
    });

    const chaosTargets = (room: Room, me: string) => room.players.filter((p) => p.connected && p.id !== me).map((p) => p.id);

    const sendChaos = async (): Promise<ChaosAck> => {
      if (!user || !walletCtx || !isAdmin(user.username)) return { ok: false, reason: 'forbidden' };
      const r0 = currentRoom();
      if (!r0 || !session) return { ok: false, reason: 'empty' };
      if (!chaosLimiter.take()) return { ok: false, reason: 'busy' };
      if (!chaosTargets(r0, session.playerId).length) return { ok: false, reason: 'empty' };
      if ((await walletCtx.wallet.balance(user.id)) < CHAOS_POKE_RUBY) return { ok: false, reason: 'need_ruby' };
      // từ đây tới lúc trừ Ruby là đồng bộ: lấy lại phòng vì có thể đã đổi trong lúc chờ
      const room = currentRoom();
      if (!room || !session) return { ok: false, reason: 'empty' };
      const from = session.playerId;
      const targets = chaosTargets(room, from);
      if (!targets.length) return { ok: false, reason: 'empty' };
      const events = targets.map((to) => {
        const limited = room.disruptLimiter.wait(to) > 0;
        const item = pickChaosPoke(limited);
        const f: FunSend = { kind: 'poke', to, poke: item.id };
        const side = pickPokeSide(item, limited);
        let pausedMs = 0;
        if (isDisruptive(f) && !limited) {
          room.disruptLimiter.take(to);
          pausedMs = room.disrupt(to, pauseMsOf(f));
        }
        return { ...f, ...trollExtras(f), ...(limited && isDisruptive(f) ? { soft: true } : {}), ...(pausedMs ? { pausedMs } : {}), ...(side ? { side } : {}) };
      });
      const balance = await chargeRuby(walletCtx, user.id, CHAOS_POKE_RUBY, 'skill', 'chaos');
      if (balance === null) return { ok: false, reason: 'need_ruby' };
      for (const e of events) io.to(room.code).emit('fun:event', { ...e, chaos: true, id: ++funSeq, from });
      return { ok: true, hit: events.length, cost: CHAOS_POKE_RUBY, balance };
    };

    socket.on('fun:quota', (ack) => {
      if (typeof ack !== 'function') return;
      const key = quotaKey();
      const free = walletCtx?.quota.free ?? 0;
      ack({ free, left: key !== null && walletCtx ? walletCtx.quota.left(key) : free });
    });

    socket.on('meme:play', (payload) => {
      const room = currentRoom();
      if (!session || !room || activeSocket.get(key(room.code, session.playerId)) !== socket.id) return;
      const memeId = payload?.memeId;
      if (room.takeMeme(session.playerId, memeId)) {
        socket.to(room.code).emit('meme:played', { code: room.code, playerId: session.playerId, memeId });
      }
    });

    socket.on('chat:send', (p, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      const room = currentRoom();
      if (!room || !session || !p || typeof p !== 'object' || room.isSpectator(session.playerId)) return reply({ ok: false });
      if (!chatLimiter.take()) return reply({ ok: false });
      const pid = session.playerId;
      const post = () => {
        const r = currentRoom();
        if (!r || session?.playerId !== pid) return reply({ ok: false });
        const msg = r.addChat(pid, p);
        if (!msg) return reply({ ok: false });
        io.to(r.code).emit('chat:msg', msg);
        reply({ ok: true });
      };
      // sticker của bộ trả phí: chỉ người đã mua bộ mới gửi được (kiểm tra theo kho mới nhất của tài khoản)
      if (p.kind === 'sticker' && isPaidSticker(String(p.stickerId))) {
        if (!user || !walletCtx) return reply({ ok: false });
        walletCtx.store.userById(user.id).then(
          (u) => (u?.owned?.includes(STICKER_PACK_ID) ? post() : reply({ ok: false })),
          () => reply({ ok: false }),
        );
        return;
      }
      post();
    });

    // ---------- tài khoản ----------

    type AuthResult = { ack: AuthAck | { ok: true }; user?: UserRecord };
    const handleAuth = (
      ack: unknown,
      run: () => Promise<AuthResult>,
      after?: (r: AuthResult) => void,
      limited = true,
    ) => {
      if (typeof ack !== 'function') return;
      const reply = ack as (r: AuthResult['ack']) => void;
      if (limited && !authLimiter.take()) return reply({ ok: false, error: 'rate_limited' });
      run()
        .then((r) => {
          if (r.ack.ok && r.user) {
            user = r.user;
            token = 'token' in r.ack ? r.ack.token : token;
          }
          after?.(r);
          reply(r.ack);
        })
        .catch((e) => {
          console.error('auth error', e);
          reply({ ok: false, error: 'server_error' });
        });
    };

    socket.on('auth:register', (p, ack) => handleAuth(ack, () => auth.register(p ?? {})));
    socket.on('auth:forgot', (p, ack) => handleAuth(ack, () => auth.forgot(p)));
    // đặt lại / đổi mật khẩu xong: thu hồi mọi socket khác đang đăng nhập tài khoản đó (giữ phiên vừa tạo / đang dùng)
    socket.on('auth:reset', (p, ack) => handleAuth(ack, () => auth.reset(p), (r) => {
      if (r.ack.ok && 'user' in r.ack) auth.profiles.emit('revoked', r.ack.user.id, r.ack.token);
    }));
    socket.on('auth:setEmail', (p, ack) => handleAuth(ack, () => user && token ? auth.setEmail(user.id, token, p) : Promise.resolve({ ack: { ok: false, error: 'session_expired' } })));
    socket.on('auth:changePassword', (p, ack) => handleAuth(ack, () => user && token ? auth.changePassword(user.id, token, p) : Promise.resolve({ ack: { ok: false, error: 'session_expired' } }), (r) => {
      if (r.ack.ok && 'user' in r.ack) auth.profiles.emit('revoked', r.ack.user.id, r.ack.token);
    }));
    socket.on('auth:login', (p, ack) => handleAuth(ack, () => auth.login(p ?? {})));
    socket.on('auth:resume', (p, ack) => handleAuth(ack, () => auth.resume(p?.token), undefined, false));

    socket.on('auth:update', (p, ack) => {
      if (!user || !token) {
        if (typeof ack === 'function') ack({ ok: false, error: 'session_expired' });
        return;
      }
      const uid = user.id;
      const tk = token;
      handleAuth(
        ack,
        () => auth.update(uid, tk, p ?? {}),
        (r) => {
          const room = currentRoom();
          if (r.ack.ok && 'user' in r.ack && room && session?.playerId === ACCOUNT_PREFIX + uid) {
            // chính người chơi vừa chọn mặt mới: áp nhân vật theo mặt đó ngay (kể cả đang chơi)
            room.updateProfile(session.playerId, r.ack.user.displayName, r.ack.user.avatar, r.ack.user.avatarUrl, p?.avatar !== undefined);
          }
        },
      );
    });

    socket.on('auth:logout', (ack) => {
      const tk = token;
      user = null;
      token = null;
      // đăng xuất thì rời phòng (id người chơi gắn với tài khoản)
      detach(true);
      const done = () => typeof ack === 'function' && ack({ ok: true });
      if (tk) auth.logout(tk).then(done, done);
      else done();
    });

    const profileChanged = (updated: UserRecord) => {
      if (user?.id !== updated.id) return;
      user = updated;
      const room = currentRoom();
      if (room && session?.playerId === ACCOUNT_PREFIX + updated.id) {
        room.updateProfile(session.playerId, updated.displayName, updated.avatar, updated.avatarUrl);
        room.setCosmetics(session.playerId, cosmeticsOf(updated.equipped));
        room.setVipTier(session.playerId, vipOf(prestigePoints(updated.rubySpent, updated.owned)).tier);
      }
    };
    auth.profiles.on('updated', profileChanged);
    // phiên của socket này đã bị thu hồi (mật khẩu vừa đổi ở máy khác): đăng xuất ngay, mất quyền ví/quản trị
    const sessionRevoked = (userId: string, keepToken?: string) => {
      if (!user || user.id !== userId || token === keepToken) return;
      user = null;
      token = null;
      detach(true);
      socket.emit('auth:revoked');
    };
    auth.profiles.on('revoked', sessionRevoked);
    // ví Ruby + quản trị
    const detachWallet = walletCtx ? attachWalletHandlers(socket, walletCtx, () => user) : () => {};
    // cửa hàng + điểm danh: trang bị đổi thì báo mọi máy của tài khoản (cập nhật hồ sơ trong phòng)
    if (walletCtx) attachShopHandlers(socket, walletCtx, () => user, (u) => auth.profiles.emit('updated', u));
    socket.on('disconnect', () => { auth.profiles.off('updated', profileChanged); auth.profiles.off('revoked', sessionRevoked); detachWallet(); detach(false); });
  });
}
