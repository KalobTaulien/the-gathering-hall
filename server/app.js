import express from 'express';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import { Server } from 'socket.io';
import { rateLimit } from 'express-rate-limit';
import { SignJWT } from 'jose';
import { publicMeeting } from './config.js';
import { roomAt, chairPosition } from '../shared/layout.js';
import { atriumSeatPosition, hallwayGain } from '../shared/atrium.js';

// With TURN_SECRET, coturn accepts any username that is a future expiry time
// signed with the shared secret, so no lasting credential reaches a browser.
const TURN_LIFETIME_SECONDS = 12 * 60 * 60;
function turnCredentials(env) {
  if (!env.TURN_SECRET) return { username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL };
  const username = String(Math.floor(Date.now() / 1000) + TURN_LIFETIME_SECONDS);
  const credential = createHmac('sha1', env.TURN_SECRET).update(username).digest('base64');
  return { username, credential };
}

export function createHallServer(config, env = process.env) {
  const app = express();
  app.disable('x-powered-by');
  // Rate limits need the visitor's address, not that of a proxy on this machine.
  app.set('trust proxy', 'loopback');
  app.use(express.json({ limit: '8kb' }));
  app.use((req, res, next) => {
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });
  const httpServer = createServer(app);
  const allowedOrigins = env.APP_ORIGIN?.split(',').map((origin) => origin.trim());
  const io = new Server(httpServer, {
    maxHttpBufferSize: 100_000,
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      const allowed = allowedOrigins || [
        `${req.socket.encrypted ? 'https' : 'http'}://${req.headers.host}`,
      ];
      callback(null, !origin || allowed.includes(origin));
    },
  });
  const guests = new Map();
  const requestGuest = (req) =>
    [...guests.values()].find((guest) => guest.sessionToken === req.get('X-Session-Token'));
  const getMeeting = (id) => config.meetings.find((m) => m.id === id);
  const member = (guest) => ({
    id: guest.id,
    name: guest.name,
    roomId: guest.roomId,
    muted: guest.muted,
    voice: guest.voice,
    seat: guest.seat,
    atriumSeat: guest.atriumSeat,
    position: guest.position,
  });
  const membersOf = (roomId) => [...guests.values()].filter((g) => g.roomId === roomId).map(member);
  const directory = () => config.meetings.map((m) => publicMeeting(m, membersOf(m.id)));
  const publish = () =>
    io.emit('presence', { meetings: directory(), guests: [...guests.values()].map(member) });
  const unlink = (guest, other) => {
    const { linkId } = guest.nearby.get(other.id);
    guest.nearby.delete(other.id);
    other.nearby.delete(guest.id);
    io.to(guest.id).emit('voice:left', { id: other.id, linkId });
    io.to(other.id).emit('voice:left', { id: guest.id, linkId });
  };
  // Only an in-range pair may negotiate WebRTC. Both ends share the same gain
  // and a fresh link ID on re-entry so late ICE cannot reopen an old connection.
  const updateNearby = (guest) => {
    if (!guest.voice || guest.roomId !== null) return;
    for (const other of guests.values()) {
      if (other === guest || !other.voice || other.roomId !== null) continue;
      const gain = hallwayGain(guest.position, other.position);
      let link = guest.nearby.get(other.id);
      if (!gain) {
        if (link) unlink(guest, other);
        continue;
      }
      if (link?.gain === gain) continue;
      const initiate = !link;
      if (!link) {
        link = { linkId: randomUUID(), gain };
        guest.nearby.set(other.id, link);
        other.nearby.set(guest.id, link);
      }
      link.gain = gain;
      io.to(other.id).emit('voice:nearby', { id: guest.id, ...link });
      io.to(guest.id).emit('voice:nearby', { id: other.id, ...link, initiate });
    }
  };
  const leaveVoice = (guest) => {
    for (const id of guest.nearby.keys()) unlink(guest, guests.get(id));
    if (guest.voice && guest.roomId) io.to(guest.roomId).emit('voice:left', { id: guest.id });
    guest.voice = false;
    guest.muted = true;
  };

  app.get('/api/config', (req, res) =>
    res.json({
      hallName: config.hallName,
      meetings: directory(),
      zoomConfigured: Boolean(env.ZOOM_CLIENT_ID && env.ZOOM_CLIENT_SECRET),
    }),
  );
  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/rtc-config', rateLimit({ windowMs: 60_000, limit: 60 }), (req, res) => {
    if (!requestGuest(req)) return res.status(401).json({ error: 'Enter the hall first.' });
    const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }];
    if (env.TURN_URL)
      iceServers.push({
        urls: env.TURN_URL.split(','),
        ...turnCredentials(env),
      });
    res
      .set('Cache-Control', 'no-store')
      .json({ iceServers, turnConfigured: Boolean(env.TURN_URL) });
  });
  app.post('/api/zoom/signature', rateLimit({ windowMs: 60_000, limit: 15 }), async (req, res) => {
    const guest = requestGuest(req);
    const meeting = getMeeting(req.body.meetingId);
    if (!guest || !meeting || guest.roomId !== meeting.id)
      return res.status(403).json({ error: 'Enter this meeting room first.' });
    if (!meeting.zoomId) return res.status(400).json({ error: 'This room uses hall audio.' });
    if (meeting.demo)
      return res.status(409).json({
        error:
          'This is an example room. Add a real Zoom ID and set demo to false in config/meetings.json.',
      });
    if (!env.ZOOM_CLIENT_ID || !env.ZOOM_CLIENT_SECRET)
      return res.status(503).json({
        error:
          'The host needs to configure Zoom Meeting SDK credentials. You can open the meeting in Zoom instead.',
      });
    try {
      const iat = Math.floor(Date.now() / 1000) - 30;
      const exp = iat + 7200;
      const signature = await new SignJWT({
        appKey: env.ZOOM_CLIENT_ID,
        mn: meeting.zoomId,
        role: 0,
        tokenExp: exp,
      })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setIssuedAt(iat)
        .setExpirationTime(exp)
        .sign(new TextEncoder().encode(env.ZOOM_CLIENT_SECRET));
      res
        .set('Cache-Control', 'no-store')
        .json({ signature, meetingNumber: meeting.zoomId, password: meeting.zoomPassword || '' });
    } catch {
      res.status(500).json({ error: 'Unable to prepare the Zoom meeting.' });
    }
  });

  io.on('connection', (socket) => {
    let lastPosition = 0,
      windowStart = Date.now(),
      messages = 0;
    socket.use((packet, next) => {
      if (Date.now() - windowStart > 1000) {
        windowStart = Date.now();
        messages = 0;
      }
      if (++messages > 100) return socket.disconnect(true);
      next();
    });
    socket.on('hall:enter', (data, ack = () => {}) => {
      ack = typeof ack === 'function' ? ack : () => {};
      const name =
        typeof data?.name === 'string'
          ? data.name
              .trim()
              .replace(/[\u0000-\u001f\u007f]/g, '')
              .slice(0, 32)
          : '';
      if (!name) return ack({ error: 'Please enter a first name or nickname.' });
      if (guests.has(socket.id))
        return ack({ id: socket.id, sessionToken: guests.get(socket.id).sessionToken });
      const sessionToken = randomUUID();
      guests.set(socket.id, {
        id: socket.id,
        sessionToken,
        name,
        roomId: null,
        nearby: new Map(),
        voice: false,
        muted: true,
        seat: null,
        atriumSeat: null,
        position: { x: 0, z: 19, yaw: 0 },
      });
      ack({ id: socket.id, sessionToken });
      publish();
    });
    socket.on('room:join', (data, ack = () => {}) => {
      ack = typeof ack === 'function' ? ack : () => {};
      const guest = guests.get(socket.id),
        meeting = getMeeting(data?.roomId);
      if (!guest || !meeting) return ack({ error: 'Meeting not found.' });
      if (guest.roomId === meeting.id) return ack({ ok: true });
      if (membersOf(meeting.id).length >= meeting.capacity)
        return ack({ error: 'This room is full. Please try another meeting.' });
      leaveVoice(guest);
      if (guest.roomId) socket.leave(guest.roomId);
      guest.roomId = meeting.id;
      guest.seat = null;
      guest.atriumSeat = null;
      guest.position = { x: (meeting.side === 'left' ? -1 : 1) * 7.1, z: meeting.position, yaw: 0 };
      socket.join(meeting.id);
      ack({ ok: true });
      publish();
    });
    socket.on('room:leave', (data, ack = () => {}) => {
      ack = typeof ack === 'function' ? ack : () => {};
      const guest = guests.get(socket.id);
      if (!guest) return ack({ error: 'Enter the hall first.' });
      leaveVoice(guest);
      if (guest.roomId) socket.leave(guest.roomId);
      guest.roomId = null;
      guest.seat = null;
      guest.atriumSeat = null;
      guest.position = { x: 0, z: 19, yaw: 0 };
      ack({ ok: true });
      publish();
    });
    socket.on('seat:set', (data, ack = () => {}) => {
      ack = typeof ack === 'function' ? ack : () => {};
      const guest = guests.get(socket.id),
        meeting = guest && getMeeting(guest.roomId);
      if (!meeting) return ack({ error: 'Enter a room first.' });
      const seat = data?.seat;
      if (seat !== null && (!Number.isInteger(seat) || seat < 0 || seat >= meeting.capacity))
        return ack({ error: 'Invalid seat.' });
      if (seat !== null && membersOf(meeting.id).some((g) => g.id !== guest.id && g.seat === seat))
        return ack({ error: 'Someone is already in that seat.' });
      guest.seat = seat;
      if (seat !== null) guest.position = { ...chairPosition(meeting, seat), yaw: 0 };
      ack({ ok: true });
      publish();
    });
    socket.on('atrium:seat', (data, ack = () => {}) => {
      ack = typeof ack === 'function' ? ack : () => {};
      const guest = guests.get(socket.id);
      if (!guest || guest.roomId)
        return ack({ error: 'Return to the atrium to sit under a tree.' });
      if (data?.treeId === null) {
        if (guest.atriumSeat)
          guest.position = atriumSeatPosition(
            guest.atriumSeat.treeId,
            guest.atriumSeat.index,
            true,
          );
        guest.atriumSeat = null;
      } else {
        const position = atriumSeatPosition(data?.treeId, data?.index);
        if (!position) return ack({ error: 'That reading seat does not exist.' });
        if (
          [...guests.values()].some(
            (other) =>
              other.id !== guest.id &&
              other.atriumSeat?.treeId === data.treeId &&
              other.atriumSeat.index === data.index,
          )
        )
          return ack({
            error: 'Someone is sitting there. Please choose another place around the tree.',
          });
        guest.atriumSeat = { treeId: data.treeId, index: data.index };
        guest.position = position;
      }
      updateNearby(guest);
      ack({ ok: true });
      publish();
    });
    socket.on('position', (position) => {
      const guest = guests.get(socket.id);
      if (!guest || guest.seat !== null || guest.atriumSeat || Date.now() - lastPosition < 65)
        return;
      if (!position || !['x', 'z', 'yaw'].every((k) => Number.isFinite(position[k]))) return;
      const { x, z, yaw } = position;
      if (Math.abs(x) > 17 || z < -20 || z > 22 || Math.abs(yaw) > 1000) return;
      const located = roomAt(config.meetings, x, z);
      if (located?.id !== (guest.roomId || undefined)) return;
      const moved = x !== guest.position.x || z !== guest.position.z;
      guest.position = { x, z, yaw };
      if (moved) updateNearby(guest);
      lastPosition = Date.now();
      socket.broadcast.volatile.emit('position', { id: guest.id, position: guest.position });
    });
    socket.on('voice:join', (data, ack = () => {}) => {
      ack = typeof ack === 'function' ? ack : () => {};
      const guest = guests.get(socket.id),
        meeting = guest && getMeeting(guest.roomId);
      if (!guest || (data?.roomId !== undefined && data.roomId !== guest.roomId))
        return ack({ error: 'Enter this space before joining audio.' });
      if (meeting?.zoomId)
        return ack({ error: 'Hall audio is only available in the hallway and voice rooms.' });
      const peers = meeting
        ? membersOf(guest.roomId)
            .filter((g) => g.voice && g.id !== guest.id)
            .map((g) => g.id)
        : [];
      guest.voice = true;
      guest.muted = true;
      ack({ peers });
      updateNearby(guest);
      publish();
    });
    socket.on('voice:leave', () => {
      const guest = guests.get(socket.id);
      if (guest) {
        leaveVoice(guest);
        publish();
      }
    });
    socket.on('voice:mute', (data) => {
      const guest = guests.get(socket.id);
      if (guest?.voice) {
        guest.muted = data?.muted !== false;
        publish();
      }
    });
    socket.on('voice:signal', (data) => {
      const sender = guests.get(socket.id),
        target = guests.get(data?.to);
      if (
        !sender?.voice ||
        !target?.voice ||
        sender === target ||
        sender.roomId !== target.roomId ||
        (sender.roomId === null && !sender.nearby.has(target.id)) ||
        sender.nearby.get(target.id)?.linkId !== data.linkId ||
        getMeeting(sender.roomId)?.zoomId
      )
        return;
      if (!data.description && !data.candidate) return;
      if (
        data.description &&
        (!['offer', 'answer'].includes(data.description.type) ||
          typeof data.description.sdp !== 'string' ||
          data.description.sdp.length > 65_000)
      )
        return;
      if (
        data.candidate &&
        (typeof data.candidate.candidate !== 'string' || data.candidate.candidate.length > 4000)
      )
        return;
      io.to(target.id).emit('voice:signal', {
        from: sender.id,
        roomId: sender.roomId,
        linkId: data.linkId,
        description: data.description,
        candidate: data.candidate,
      });
    });
    socket.on('disconnect', () => {
      const guest = guests.get(socket.id);
      if (guest) {
        leaveVoice(guest);
        guests.delete(socket.id);
        publish();
      }
    });
  });
  return { app, httpServer, io, guests };
}
