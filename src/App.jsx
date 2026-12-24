import { BACK_ROW } from '../shared/basement.js';
import { BasementNav, GalleryGuide, GalleryPoster, SpeakerAudio } from './Basement.jsx';
import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  Coffee,
  Compass,
  DoorOpen,
  Headphones,
  Heart,
  HelpCircle,
  Info,
  Leaf,
  List,
  LoaderCircle,
  MapPin,
  Maximize,
  Mic,
  MicOff,
  MousePointer2,
  Music2,
  Navigation,
  Smartphone,
  ShieldCheck,
  Store,
  Users,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { HallWorld } from './world.js';
import { RoomVoice } from './voice.js';
import ZoomRoom from './ZoomRoom.jsx';
import { ClaimRole, ModeratorRoster, RoleBadge, RoomControls } from './Moderation.jsx';
import ReadingLibrary from './ReadingLibrary.jsx';
import { AtriumMusic } from './atrium-music.js';
import {
  ATRIUM_TREES,
  HALLWAY_VOICE_RANGE,
  TREE_SEAT_COUNT,
  atriumSeatPosition,
} from '../shared/atrium.js';
import { POSTERS } from '../shared/posters.js';
import { APP_LINKS } from '../shared/app-links.js';
import { areaAt, FLIGHT_START, SHOP_BENCH } from '../shared/shop.js';
import { ItemView, ShopGuide } from './Shop.jsx';

function occupancy(room) {
  return room.memberCount > room.capacity
    ? `${room.memberCount} here`
    : `${room.memberCount}/${room.capacity}`;
}

function HallMark({ small = false }) {
  return (
    <svg
      className={`hall-mark ${small ? 'small' : ''}`}
      viewBox="0 0 44 48"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M6 43V22a16 16 0 0 1 32 0v21M14 43V22a8 8 0 0 1 16 0v21M2 44h40"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M22 5V1M7 9 4 6M37 9l3-3" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function Modal({ title, eyebrow, onClose, children, wide = false, className = '' }) {
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={`modal ${wide ? 'wide' : ''} ${className}`}
      aria-label={title}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
        </div>
        <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
          <X size={21} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

function PosterModal({ poster, other, onSwitch, onClose }) {
  return (
    <Modal title={poster.title} eyebrow="ON THE WALL" className="poster-modal" onClose={onClose}>
      <ol className="poster-text">
        {poster.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ol>
      <button className="text-button poster-switch" onClick={() => onSwitch(other.id)}>
        Read {other.short}
        <ArrowRight size={15} />
      </button>
    </Modal>
  );
}

function MiniMap({ meetings, position, roomId }) {
  return (
    <div className="minimap">
      <div className="minimap-title">
        <Compass size={14} />
        <span>The hall</span>
        <span>01</span>
      </div>
      <svg
        viewBox="0 0 156 204"
        role="img"
        aria-label={`Hall map. You are ${roomId ? 'in a meeting room' : 'in the atrium'}.`}
      >
        <rect x="55" y="12" width="46" height="180" rx="3" fill="#e6e4d8" />
        {meetings.map((m, i) => (
          <g key={m.id}>
            <rect
              x={m.side === 'left' ? 8 : 103}
              y={22 + (m.position + 20) * 4 - 20}
              width="45"
              height="40"
              rx="3"
              fill={roomId === m.id ? m.color : '#d4d8c9'}
            />
            <text
              x={m.side === 'left' ? 30 : 125}
              y={22 + (m.position + 20) * 4 + 5}
              textAnchor="middle"
              fill={roomId === m.id ? '#fff' : '#6b776b'}
              fontSize="10"
              fontFamily="sans-serif"
            >
              {String(i + 1).padStart(2, '0')}
            </text>
          </g>
        ))}
        <circle cx="78" cy="74" r="6" fill="#a0af8d" />
        <circle cx="78" cy="125" r="6" fill="#a0af8d" />
        <g
          transform={`translate(${78 + position.x * 4},${22 + (position.z + 20) * 4}) rotate(${(-position.yaw * 180) / Math.PI})`}
        >
          <path d="M0 -13 -7 2 7 2Z" fill="#5d7b5e" opacity="0.17" />
          <circle r="4" fill="#365941" stroke="white" strokeWidth="2" />
        </g>
        <text x="78" y="201" textAnchor="middle" fill="#8b9084" fontSize="7" letterSpacing="1.6">
          ENTRANCE
        </text>
      </svg>
      <div className="map-legend">
        <i /> You are here
      </div>
    </div>
  );
}

export default function App() {
  const [config, setConfig] = useState(null),
    [loadError, setLoadError] = useState('');
  const [name, setName] = useState(''),
    [entered, setEntered] = useState(false),
    [entering, setEntering] = useState(false);
  const [connected, setConnected] = useState(false),
    [locked, setLocked] = useState(false),
    [directory, setDirectory] = useState(false);
  const [modal, setModal] = useState(null),
    [hint, setHint] = useState(''),
    [posterId, setPosterId] = useState('steps'),
    [phoneOpen, setPhoneOpen] = useState(false),
    [pickup, setPickup] = useState(null),
    [toast, setToast] = useState('');
  const [meetings, setMeetings] = useState([]),
    [guests, setGuests] = useState([]),
    [roomId, setRoomId] = useState(null),
    [joiningRoom, setJoiningRoom] = useState(false);
  const [seat, setSeat] = useState(null),
    [voiceRequest, setVoiceRequest] = useState(null),
    [voiceState, setVoiceState] = useState({ status: 'idle', muted: true, error: '' });
  const [atriumSeat, setAtriumSeat] = useState(null),
    [seating, setSeating] = useState(false),
    [readingId, setReadingId] = useState(null),
    [musicEnabled, setMusicEnabled] = useState(false),
    [musicVolume, setMusicVolume] = useState(22);
  const [position, setPosition] = useState({ x: 0, z: 19, yaw: 0 }),
    [search, setSearch] = useState(''),
    [worldError, setWorldError] = useState('');
  const container = useRef(null),
    world = useRef(null),
    socket = useRef(null),
    voice = useRef(null),
    handlers = useRef({});
  const atriumSeatRef = useRef(null),
    seatRequest = useRef(0),
    seatPending = useRef(false),
    music = useRef(null);
  const roomRef = useRef(null),
    sessionToken = useRef(''),
    nameRef = useRef(''),
    enteredRef = useRef(false),
    selfId = useRef(null),
    toastTimer = useRef(null);
  const room = meetings.find((m) => m.id === roomId);
  const area = room ? 'atrium' : areaAt(position);
  const inShop = area === 'shop';
  const inSpeaker = area === 'speaker';
  const basement = inSpeaker || area === 'gallery';
  const onBackRow = atriumSeat?.treeId === BACK_ROW;
  const locationName = inSpeaker
    ? 'Speaker meeting'
    : basement
      ? 'Lower hall'
      : inShop
        ? 'C.A. Shop'
        : area === 'lower'
          ? 'Lower level'
          : 'Shop stairs';
  const resumeHallway = useRef(false);
  const inExtension = area !== 'atrium';
  const onShopBench = atriumSeat?.treeId === SHOP_BENCH.id;
  const facingStairs =
    !room && position.z >= 17 && Math.abs(position.x) < 2.5 && Math.cos(position.yaw) < -0.74;
  const level =
    inShop || area === 'upper'
      ? 'UPPER FLOOR'
      : basement || area === 'lower'
        ? 'LOWER FLOOR'
        : area === 'stairs'
          ? 'STAIRWELL'
          : 'GROUND FLOOR';
  const chair = room?.members.find((member) => member.chairperson);
  const isChair = Boolean(chair && chair.id === selfId.current);
  const moderator = guests.find((guest) => guest.moderator);
  const self = guests.find((guest) => guest.id === selfId.current);
  const isModerator = self?.moderator;
  const forceMuted = self?.forceMuted;
  const mutedBy = self?.mutedByModerator ? 'moderator' : 'chairperson';
  const requester = guests.find(
    (guest) =>
      voiceRequest &&
      guest.id === voiceRequest.chairId &&
      guest.roomId === roomId &&
      (guest.moderator || guest.chairperson),
  );

  function notify(message) {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 5500);
  }

  useEffect(() => {
    let live = true;
    fetch('/api/config')
      .then((response) => {
        if (!response.ok) throw new Error('The hall could not load.');
        return response.json();
      })
      .then((data) => {
        if (live) {
          setConfig(data);
          setMeetings(data.meetings);
          document.title = `${data.hallName} · A space for recovery`;
        }
      })
      .catch((error) => {
        if (live) setLoadError(error.message);
      });
    const connection = io({ autoConnect: false });
    socket.current = connection;
    voice.current = new RoomVoice(
      connection,
      (updates) => {
        setVoiceState((previous) => ({ ...previous, ...updates }));
        if (updates.status === 'idle' || updates.muted !== undefined) setVoiceRequest(null);
        if (roomRef.current === null) {
          if (updates.error) notify(updates.error);
          else if (updates.status === 'connected')
            notify(
              `You're muted. Anyone on hallway audio within ${HALLWAY_VOICE_RANGE} metres can hear you when you unmute.`,
            );
        }
      },
      () => sessionToken.current,
    );
    music.current = new AtriumMusic();
    connection.on('connect', async () => {
      try {
        const result = await connection
          .timeout(7000)
          .emitWithAck('hall:enter', { name: nameRef.current });
        if (result.error) throw new Error(result.error);
        selfId.current = result.id;
        sessionToken.current = result.sessionToken;
        setConnected(true);
        setEntering(false);
        if (!enteredRef.current) {
          enteredRef.current = true;
          setEntered(true);
          world.current?.enter();
        } else {
          roomRef.current = null;
          setRoomId(null);
          setSeat(null);
          atriumSeatRef.current = null;
          setAtriumSeat(null);
          setJoiningRoom(false);
          world.current?.lobby();
          notify('You’re connected again. Welcome back to the atrium.');
        }
      } catch (error) {
        notify(error.message || 'Could not enter the hall. Please try again.');
        setEntering(false);
        connection.disconnect();
      }
    });
    connection.on('connect_error', () => {
      setConnected(false);
      setEntering(false);
      notify('The hall is reconnecting. Please check your connection.');
    });
    connection.on('disconnect', () => {
      setConnected(false);
      voice.current?.leave();
      world.current?.clearPickup();
      seatRequest.current++;
      seatPending.current = false;
      setSeating(false);
      atriumSeatRef.current = null;
      setAtriumSeat(null);
      setModal(null);
      world.current?.stand();
      setJoiningRoom(false);
    });
    connection.on('presence', (data) => {
      voice.current.syncModeration(data.guests);
      setMeetings(data.meetings);
      setGuests(data.guests);
      world.current?.setMembers(data.guests, selfId.current);
    });
    connection.on('chair:assigned', ({ roomId, assigned }) => {
      if (roomId !== roomRef.current) return;
      setModal((current) => (current === 'chair' ? null : current));
      notify(
        assigned
          ? 'The moderator made you Chairperson of this room.'
          : 'The moderator assigned a new Chairperson.',
      );
    });
    connection.on('hall:kicked', () => {
      world.current?.closePhone();
      handlers.current.leaveHall();
      notify('The moderator removed you from the hall.');
    });
    connection.on('room:kicked', ({ roomId, moderator }) => {
      if (roomId !== roomRef.current) return;
      roomRef.current = null;
      voice.current.leave();
      setRoomId(null);
      setSeat(null);
      setDirectory(false);
      setModal(null);
      setJoiningRoom(false);
      world.current?.closePhone();
      world.current?.lobby();
      notify(
        `The ${moderator ? 'moderator' : 'chairperson'} removed you from the room. You’re back in the atrium.`,
      );
    });
    connection.on('voice:request', (request) => {
      if (request.roomId === roomRef.current && voice.current.connected) setVoiceRequest(request);
    });
    connection.on('position', (data) => world.current?.moveMember(data.id, data.position));
    return () => {
      live = false;
      clearTimeout(toastTimer.current);
      voice.current?.dispose();
      music.current?.dispose();
      connection.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!config || !container.current) return;
    try {
      const instance = new HallWorld(container.current, config.meetings, {
        onLock: setLocked,
        onHint: setHint,
        onRoom: (id) => handlers.current.switchRoom(id),
        onSeat: (meeting, index) => handlers.current.takeSeat(meeting, index),
        onTreeSeat: (treeId, index) => handlers.current.takeTreeSeat(treeId, index),
        onRead: () => handlers.current.openReading(),
        onStand: () => handlers.current.stand(),
        onScreen: (meeting) => {
          if (roomRef.current === meeting.id) setModal('zoom');
        },
        onPhoneView: setPhoneOpen,
        onPickup: setPickup,
        onGalleryPoster: (poster) => {
          setPosterId(poster.id);
          setModal('galleryPoster');
        },
        onPoster: (meeting, id) => {
          if (roomRef.current !== meeting.id) return;
          setPosterId(id);
          setModal('poster');
          world.current?.sounds.play('page-turn');
        },
        onPosition: (p) => {
          setPosition(p);
          if (socket.current?.connected) socket.current.volatile.emit('position', p);
        },
        onMute: () => handlers.current.toggleAudio(),
        onDirectory: () => setDirectory((value) => !value),
        onNotice: notify,
      });
      world.current = instance;
      return () => {
        instance.dispose();
        world.current = null;
      };
    } catch {
      setWorldError(
        'Your browser could not start the 3D view. You can still enter the hall and use the meeting directory. Try enabling hardware acceleration for the full experience.',
      );
    }
  }, [config]);

  useEffect(() => {
    world.current?.pause(Boolean(modal || directory || phoneOpen || voiceRequest || pickup));
  }, [modal, directory, phoneOpen, voiceRequest, pickup]);

  useEffect(() => {
    if (modal === 'chair' && chair && !isChair && !isModerator) {
      setModal(null);
      notify('This room already has a chairperson.');
    }
    if (modal === 'moderator' && moderator && !isModerator) {
      setModal(null);
      notify('The hall already has a moderator.');
    }
    if (voiceRequest && (!requester || voiceState.muted !== (voiceRequest.action === 'ask-unmute')))
      setVoiceRequest(null);
  }, [chair, isChair, moderator, isModerator, modal, requester, voiceRequest, voiceState.muted]);

  useEffect(() => {
    if (!entered || !connected || roomId) {
      resumeHallway.current = false;
    } else if (inSpeaker) {
      setToast('');
      resumeHallway.current = voice.current?.connected;
      voice.current?.leave();
    } else if (resumeHallway.current) {
      resumeHallway.current = false;
      voice.current?.join(null, true);
    }
  }, [inSpeaker, entered, connected, roomId]);

  useEffect(() => {
    music.current
      ?.setPlaying(musicEnabled && entered && connected && !roomId && !inSpeaker)
      .catch((error) => {
        setMusicEnabled(false);
        notify(error.message || 'Music could not start. Please try again.');
      });
  }, [musicEnabled, entered, connected, roomId, inSpeaker]);

  async function switchRoom(id) {
    if (roomRef.current === id) return;
    voice.current?.leave();
    seatRequest.current++;
    seatPending.current = false;
    setSeating(false);
    atriumSeatRef.current = null;
    setAtriumSeat(null);
    setSeat(null);
    setModal(null);
    roomRef.current = id;
    setRoomId(id);
    setJoiningRoom(true);
    try {
      if (!socket.current.connected) throw new Error('Reconnect to enter a meeting.');
      const result = await socket.current
        .timeout(7000)
        .emitWithAck(id ? 'room:join' : 'room:leave', id ? { roomId: id } : {});
      if (roomRef.current !== id) return;
      if (result.error) throw new Error(result.error);
      if (id) notify('Welcome in. Take a seat, or join audio whenever you’re ready.');
    } catch (error) {
      if (roomRef.current !== id) return;
      notify(error.message || 'The meeting could not be joined.');
      roomRef.current = null;
      setRoomId(null);
      const failedMeeting = meetings.find((m) => m.id === id);
      if (failedMeeting) world.current?.navigate(failedMeeting);
      else world.current?.lobby();
      socket.current.emit('room:leave', {});
    } finally {
      if (roomRef.current === id || !roomRef.current) setJoiningRoom(false);
    }
  }
  async function takeSeat(meeting, index) {
    if (roomRef.current !== meeting.id || joiningRoom) return;
    try {
      const result = await socket.current.timeout(5000).emitWithAck('seat:set', { seat: index });
      if (roomRef.current !== meeting.id) return;
      if (result.error) return notify(result.error);
      setSeat(index);
      world.current?.sit(meeting, index);
      notify('Make yourself at home. Press W or “Stand up” to leave your seat.');
    } catch {
      notify('Could not reserve that seat. Please try again.');
    }
  }
  async function takeTreeSeat(treeId, index) {
    if (!connected || roomRef.current || seatPending.current) return;
    if (treeId === SHOP_BENCH.id) {
      // Anywhere on the bench will do, so take the free place nearest the one aimed at.
      const distance = (place) => Math.abs(place - index);
      const free = SHOP_BENCH.seats
        .map((_, place) => place)
        .filter(
          (place) =>
            !guests.some(
              ({ id, atriumSeat: seat }) =>
                id !== selfId.current && seat?.treeId === treeId && seat.index === place,
            ),
        )
        .sort((a, b) => distance(a) - distance(b));
      if (!free.length) return notify('The bench is full just now. Please try again in a moment.');
      index = free[0];
    }
    const request = ++seatRequest.current;
    seatPending.current = true;
    setSeating(true);
    try {
      const result = await socket.current
        .timeout(5000)
        .emitWithAck('atrium:seat', { treeId, index });
      if (request !== seatRequest.current || roomRef.current || !enteredRef.current) return;
      if (result.error) return notify(result.error);
      atriumSeatRef.current = { treeId, index };
      setAtriumSeat({ treeId, index });
      setDirectory(false);
      world.current?.sitAtTree(treeId, index);
    } catch {
      if (request === seatRequest.current) {
        // Release a reservation whose acknowledgement may have been lost.
        socket.current?.emit('atrium:seat', { treeId: null });
        notify('Could not reserve that place. Please try again.');
      }
    } finally {
      if (request === seatRequest.current) {
        seatPending.current = false;
        setSeating(false);
      }
    }
  }
  function readUnderTree() {
    const places = ATRIUM_TREES.flatMap((tree) =>
      Array.from({ length: TREE_SEAT_COUNT }, (_, index) => ({
        treeId: tree.id,
        index,
        ...atriumSeatPosition(tree.id, index),
      })),
    );
    places.sort(
      (a, b) =>
        Math.hypot(position.x - a.x, position.z - a.z) -
        Math.hypot(position.x - b.x, position.z - b.z),
    );
    const free = places.find(
      (place) =>
        !guests.some(
          (guest) =>
            guest.atriumSeat?.treeId === place.treeId && guest.atriumSeat.index === place.index,
        ),
    );
    if (free) takeTreeSeat(free.treeId, free.index);
    else notify('Both tree benches are full just now. Please try again in a moment.');
  }
  function openReading() {
    if (atriumSeatRef.current && !roomRef.current && socket.current?.connected) setModal('reading');
  }
  function stand() {
    if (atriumSeatRef.current || seatPending.current) {
      seatRequest.current++;
      seatPending.current = false;
      setSeating(false);
      atriumSeatRef.current = null;
      setAtriumSeat(null);
      setModal((current) => (current === 'reading' ? null : current));
      if (socket.current?.connected) socket.current.emit('atrium:seat', { treeId: null });
    }
    world.current?.stand();
    setSeat(null);
    if (socket.current?.connected && roomRef.current)
      socket.current.emit('seat:set', { seat: null });
  }
  const inAudio = voiceState.status === 'connected';
  const micOn = inAudio && !voiceState.muted;
  const AudioIcon = !room && !inAudio ? Headphones : micOn ? Mic : MicOff;
  function audioLabel() {
    if (room?.zoomId) return 'Zoom audio';
    if (voiceState.status === 'connecting') return 'Connecting…';
    if (!inAudio) return room ? 'Mic off' : 'Join hallway audio';
    if (forceMuted && !room) return 'Muted by moderator';
    if (micOn) return 'Mic on';
    return room ? 'Muted' : 'Unmute';
  }
  function toggleAudio() {
    if (inSpeaker) return;
    if (!connected || joiningRoom || voiceState.status === 'connecting') return;
    if (room?.zoomId) {
      setModal('zoom');
      return;
    }
    if (inAudio) voice.current?.toggleMute();
    else voice.current?.join(roomId, !room);
  }
  function toggleMusic() {
    const enable = !musicEnabled;
    if (enable && (!connected || roomRef.current)) return;
    setMusicEnabled(enable);
    // Resume within the click gesture, as required by browser autoplay policies.
    music.current?.setPlaying(enable).catch((error) => {
      setMusicEnabled(false);
      notify(error.message || 'Music could not start. Please try again.');
    });
  }
  handlers.current = {
    switchRoom,
    takeSeat,
    takeTreeSeat,
    openReading,
    stand,
    toggleAudio,
    leaveHall,
  };

  function enter(event) {
    event.preventDefault();
    if (!name.trim()) return;
    nameRef.current = name.trim();
    setEntering(true);
    if (socket.current.connected) socket.current.disconnect();
    socket.current.connect();
  }
  function visit(meeting, inside) {
    if (atriumSeatRef.current || seatPending.current) stand();
    setDirectory(false);
    if (world.current) world.current.navigate(meeting, inside);
    else switchRoom(meeting.id);
    if (!inside && world.current)
      notify(`You’re outside ${meeting.name}. Press E to open the door, then walk inside.`);
  }
  function visitBasement(spot) {
    if (atriumSeatRef.current || seatPending.current) stand();
    setModal(null);
    world.current.goToBasementSpot(spot);
  }
  function leaveRoom() {
    switchRoom(null);
    world.current?.lobby();
  }
  function leaveHall() {
    stand();
    music.current?.dispose();
    setMusicEnabled(false);
    setReadingId(null);
    voice.current?.leave();
    socket.current.disconnect();
    enteredRef.current = false;
    roomRef.current = null;
    setEntered(false);
    setPosition({ x: 0, z: 19, yaw: 0 });
    setRoomId(null);
    setDirectory(false);
    setModal(null);
    setSeat(null);
    setGuests([]);
    setMeetings(config.meetings.map((m) => ({ ...m, memberCount: 0, members: [] })));
    if (world.current) {
      world.current.active = false;
      world.current.room = null;
      world.current.unlock();
      world.current.setMembers([], null);
    }
  }
  function firstAvailableSeat() {
    const occupied = new Set(
      room.members.filter((member) => member.seat !== null).map((member) => member.seat),
    );
    for (let i = 0; i < room.capacity; i++) if (!occupied.has(i)) return takeSeat(room, i);
    notify('Every seat is taken right now.');
  }
  const filteredMeetings = meetings.filter((m) =>
    `${m.name} ${m.format} ${m.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase()),
  );

  if (loadError)
    return (
      <main className="loading-screen">
        <HallMark />
        <h1>The hall is taking a moment.</h1>
        <p>{loadError}</p>
        <button className="primary-button" onClick={() => location.reload()}>
          Try again <ArrowRight size={17} />
        </button>
      </main>
    );
  if (!config)
    return (
      <main className="loading-screen">
        <HallMark />
        <h1>Opening the doors…</h1>
        <LoaderCircle className="spin" size={22} />
      </main>
    );

  return (
    <div className={`app ${entered ? 'in-hall' : 'welcome'}`}>
      <div ref={container} className="world-container" />
      <div className="scene-shade" />
      <header className="header">
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            if (entered) setModal('about');
          }}
          aria-label={config.hallName}
        >
          <HallMark />
          <span>
            {config.hallName}
            <small>A SPACE FOR RECOVERY</small>
          </span>
        </a>
        <div className="header-center">
          {entered ? (
            <span className="location-chip">
              <MapPin size={14} />
              {room ? room.name : inExtension ? locationName : 'The Atrium'}
              <span className="chip-divider" />
              {level}
            </span>
          ) : (
            <span className="welcome-topline">A little connection. A little hope.</span>
          )}
        </div>
        <div className="header-actions">
          {entered ? (
            <>
              {(isModerator || (!room && !moderator)) && (
                <button
                  className={`toolbar-button moderator-button ${isModerator ? 'selected' : ''}`}
                  disabled={!connected || joiningRoom}
                  onClick={() => setModal('moderator')}
                  aria-label={isModerator ? 'Moderator controls' : 'Claim Moderator'}
                >
                  <ShieldCheck size={17} />
                  {isModerator ? 'Moderator' : 'Claim Moderator'}
                  {isModerator && <span>{guests.length}</span>}
                </button>
              )}
              <button
                className={`toolbar-button ${directory ? 'selected' : ''}`}
                onClick={() => setDirectory((value) => !value)}
                title="Meeting directory (F)"
              >
                <List size={17} />
                <span>Meetings</span>
              </button>
              <button
                className="icon-button"
                aria-label="How to explore"
                onClick={() => setModal('help')}
              >
                <HelpCircle size={20} />
              </button>
              <span className="profile-avatar" title={nameRef.current}>
                {nameRef.current.slice(0, 1).toUpperCase()}
              </span>
            </>
          ) : (
            <button className="about-button" onClick={() => setModal('about')}>
              About the hall <ArrowRight size={16} />
            </button>
          )}
        </div>
      </header>

      {!entered && (
        <>
          <main className="welcome-card">
            <div className="eyebrow welcome-eyebrow">
              <span className="small-line" /> COME AS YOU ARE
            </div>
            <h1>
              A place to pause.
              <br />A place to <em>belong.</em>
            </h1>
            <p className="welcome-description">
              Walk in. Find your people. Take a seat.
              <br />A shared space for Cocaine Anonymous
              <br className="desktop-break" /> meetings, connection, and recovery.
            </p>
            <div className="welcome-note">
              <span className="note-icon">
                <Leaf size={20} strokeWidth={1.5} />
              </span>
              <span>
                Your journey is your own.
                <br />
                <strong>You don’t have to walk it alone.</strong>
              </span>
            </div>
            <form onSubmit={enter} className="entry-form">
              <label htmlFor="display-name">
                What should we call you?<span>A first name or nickname is perfect.</span>
              </label>
              <div className="name-field">
                <Users size={18} />
                <input
                  id="display-name"
                  name="displayName"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name or nickname"
                  maxLength={32}
                  required
                  autoComplete="off"
                />
              </div>
              <button
                className="primary-button enter-button"
                type="submit"
                disabled={!name.trim() || entering}
              >
                {entering ? <LoaderCircle className="spin" size={18} /> : <DoorOpen size={19} />}
                <span>{entering ? 'Opening the doors…' : 'Enter the hall'}</span>
                <ArrowRight size={18} />
              </button>
              <p className="privacy-note">
                <ShieldCheck size={14} />
                No account needed. Your microphone starts off.
              </p>
            </form>
            <div className="welcome-bottom">
              <span className="status-dot" />
              <span>{meetings.length} spaces to connect</span>
              <span className="bullet">·</span>
              <span>One day at a time</span>
            </div>
          </main>
          <div className="preview-caption">
            <span className="preview-tag">
              <span className="status-dot" /> YOUR VIRTUAL MEETING SPACE
            </span>
            <h2>The door is always open.</h2>
            <p>A familiar feeling. A new way to be together.</p>
          </div>
          <div className="preview-coordinate">
            <Navigation size={15} />
            <span>THE ATRIUM</span>
            <small>01 / THE GATHERING HALL</small>
          </div>
          <footer className="welcome-footer">
            <span>Built around connection. Grounded in anonymity.</span>
            <span>
              <Heart size={13} /> You’re welcome here.
            </span>
          </footer>
        </>
      )}

      {entered && (
        <>
          {inExtension && !directory && (
            <section
              className={basement ? 'shop-location basement-nav' : 'shop-location'}
              aria-label={basement ? 'Basement navigation' : 'Shop navigation'}
            >
              <div>
                <span className="eyebrow">{level}</span>
                <h1>{locationName}</h1>
              </div>
              {area === 'stairs' && position.z < FLIGHT_START && (
                <>
                  <button onClick={() => world.current.goToShopSpot('upper')}>↑ Shop stairs</button>
                  <button onClick={() => world.current.goToShopSpot('lower')}>
                    ↓ Lower stairs
                  </button>
                </>
              )}
              {basement ? (
                <BasementNav
                  area={area}
                  visit={visitBasement}
                  guests={guests}
                  seated={onBackRow}
                  stand={stand}
                  sit={takeTreeSeat}
                  disabled={!connected || seating}
                  guide={() => setModal('gallery')}
                />
              ) : inShop ? (
                <button onClick={() => setModal('shop')}>
                  <Store size={16} />
                  Shop guide
                  <ChevronRight size={15} />
                </button>
              ) : (
                <button onClick={() => world.current.lobby()}>
                  <ArrowLeft size={15} />
                  Back to atrium
                </button>
              )}
            </section>
          )}
          {!inExtension && !facingStairs && (
            <>
              <div className="hall-location">
                <span className="eyebrow">
                  {room
                    ? `ROOM ${String(meetings.indexOf(room) + 1).padStart(2, '0')}`
                    : 'WELCOME TO THE ATRIUM'}
                </span>
                <h1>{room ? room.name : `Make yourself at home, ${nameRef.current}.`}</h1>
                <p>{room ? room.subtitle : 'Every door is a chance to connect.'}</p>
              </div>
              {!directory && (
                <button className="directory-shortcut" onClick={() => setDirectory(true)}>
                  <List size={18} />
                  <span>
                    Find your meeting<small>{meetings.length} welcoming spaces</small>
                  </span>
                  <ChevronRight size={18} />
                </button>
              )}
              {!room && !directory && !atriumSeat && (
                <>
                  <button
                    className="directory-shortcut reading-shortcut"
                    onClick={readUnderTree}
                    disabled={!connected || seating}
                  >
                    {seating ? <LoaderCircle className="spin" size={18} /> : <BookOpen size={18} />}
                    <span>
                      Read under the trees<small>A quiet corner. A good book.</small>
                    </span>
                    <ChevronRight size={18} />
                  </button>
                  {!worldError && (
                    <button
                      className="directory-shortcut shop-shortcut"
                      disabled={!connected || seating}
                      onClick={() => world.current.goToShopSpot('entrance')}
                    >
                      <Store size={18} />
                      <span>
                        C.A. Shop &amp; speaker meeting<small>Go to the stairs</small>
                      </span>
                      <ChevronRight size={18} />
                    </button>
                  )}
                </>
              )}
              <div className="right-hud">
                <MiniMap meetings={meetings} position={position} roomId={roomId} />
                {!room && (
                  <div className="quiet-note">
                    <Leaf size={16} />
                    <span>
                      Take your time.
                      <br />
                      There’s no rush here.
                    </span>
                  </div>
                )}
              </div>
            </>
          )}
          <div className={`crosshair ${locked || inShop || basement ? 'visible' : ''}`} />
          {pickup && <ItemView selection={pickup} world={world.current} />}
          {phoneOpen && (
            <>
              <div className="phone-backdrop" aria-hidden="true" />
              <section className="phone-panel" aria-label="Get the C.A. Meeting Finder app">
                <a href={APP_LINKS.ios} target="_blank" rel="noopener noreferrer">
                  <Smartphone size={16} />
                  iOS · App Store
                </a>
                <a href={APP_LINKS.android} target="_blank" rel="noopener noreferrer">
                  <Smartphone size={16} />
                  Android · Google Play
                </a>
                <button className="text-button" onClick={() => world.current?.closePhone()}>
                  Put the phone down<span>ESC</span>
                </button>
              </section>
            </>
          )}
          {hint && !directory && !modal && !phoneOpen && (
            <button className="interaction-hint" onClick={() => world.current?.interact()}>
              <kbd>E</kbd>
              {hint}
            </button>
          )}
          {!locked && !directory && !modal && !phoneOpen && !worldError && !atriumSeat && (
            <button className="look-prompt" onClick={() => world.current?.lock()}>
              <MousePointer2 size={15} />
              {inShop ? 'Click to look around' : 'Click the hall to look around'}
              <span>ESC to release your cursor</span>
            </button>
          )}

          {atriumSeat && !onBackRow && !room && !directory && (
            <section
              className="room-panel tree-panel"
              aria-label={`${onShopBench ? 'Shop' : 'Tree'} bench controls`}
            >
              <div className="room-type">
                <Leaf size={15} /> A MOMENT FOR YOURSELF
              </div>
              <h2>
                {onShopBench
                  ? SHOP_BENCH.name
                  : ATRIUM_TREES.find((tree) => tree.id === atriumSeat.treeId)?.name}
              </h2>
              <p>You’ve found a quiet spot. Settle in with the Big Book, one page at a time.</p>
              <button className="primary-button" onClick={openReading}>
                <BookOpen size={17} />
                Sit &amp; read
                <ArrowRight size={16} />
              </button>
              <label className="music-volume">
                <Volume2 size={15} />
                <span>Music volume</span>
                <input
                  type="range"
                  min="0"
                  max="50"
                  value={musicVolume}
                  disabled={!musicEnabled}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setMusicVolume(value);
                    music.current?.setVolume(value / 100);
                  }}
                />
                <output>{musicVolume * 2}%</output>
              </label>
              <div className="room-actions">
                <span>Press E to open your book</span>
                <button onClick={stand}>
                  Stand up
                  <ArrowRight size={14} />
                </button>
              </div>
            </section>
          )}

          {room && !directory && (
            <section className="room-panel" aria-label="Meeting controls">
              <div className="room-panel-top">
                <button
                  className="room-type room-details-button"
                  onClick={() => setModal('meeting-info')}
                  aria-label="Meeting information"
                >
                  {room.zoomId ? <Video size={15} /> : <Headphones size={15} />}
                  {room.format}
                  <Info size={12} />
                </button>
                <span className="member-count">
                  <Users size={14} />
                  {occupancy(room)}
                </span>
              </div>
              <h2>{room.zoomId ? 'Your meeting, right here.' : 'There’s room for your voice.'}</h2>
              <p>
                {room.zoomId
                  ? 'The screen in this room connects to Zoom.'
                  : voiceState.status === 'connected'
                    ? forceMuted
                      ? `The ${mutedBy} muted your microphone.`
                      : 'You’re connected. Listen, or unmute when you’re ready.'
                    : 'Join the room’s audio when you’re ready. You can simply listen, too.'}
              </p>
              <div className="member-list" aria-label="People in this room">
                {room.members.map((member) => (
                  <div key={member.id} className="member-row">
                    <span className="member-avatar" style={{ background: room.color }}>
                      {member.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span>
                      {member.name}
                      {member.id === selfId.current && <small> (you)</small>}
                    </span>
                    <RoleBadge member={member} />
                    {member.voice ? (
                      member.muted ? (
                        <MicOff size={13} />
                      ) : (
                        <Mic size={13} />
                      )
                    ) : (
                      <span className="member-presence">In room</span>
                    )}
                  </div>
                ))}
              </div>
              {(!chair || isChair || isModerator) && (
                <button
                  className="chair-button"
                  disabled={!connected || joiningRoom}
                  onClick={() => setModal('chair')}
                >
                  <ShieldCheck size={15} />
                  {isChair || isModerator ? 'Chairperson controls' : 'Claim Chairperson'}
                  <ChevronRight size={14} />
                </button>
              )}
              {joiningRoom ? (
                <button className="primary-button" disabled>
                  <LoaderCircle className="spin" size={17} />
                  Entering meeting…
                </button>
              ) : room.zoomId ? (
                <button className="primary-button" onClick={() => setModal('zoom')}>
                  <Video size={17} />
                  {room.demo ? 'View example Zoom screen' : 'Open Zoom screen'}
                  <ArrowRight size={16} />
                </button>
              ) : voiceState.status !== 'connected' ? (
                <>
                  <button
                    className="primary-button"
                    onClick={() => voice.current.join(room.id)}
                    disabled={!connected || voiceState.status === 'connecting'}
                  >
                    {voiceState.status === 'connecting' ? (
                      <LoaderCircle className="spin" size={17} />
                    ) : (
                      <Headphones size={17} />
                    )}
                    {voiceState.status === 'connecting' ? 'Connecting audio…' : 'Join room audio'}
                  </button>
                  <button
                    className="text-button listen-button"
                    disabled={!connected || voiceState.status === 'connecting'}
                    onClick={() => voice.current.join(room.id, true)}
                  >
                    I’d just like to listen
                  </button>
                </>
              ) : (
                <div className="audio-buttons">
                  <button
                    className={`primary-button ${!voiceState.muted ? 'live-mic' : ''}`}
                    disabled={forceMuted}
                    onClick={() => voice.current.toggleMute()}
                  >
                    {voiceState.muted ? <MicOff size={17} /> : <Mic size={17} />}
                    {forceMuted
                      ? `Muted by ${mutedBy}`
                      : voiceState.muted
                        ? 'Unmute microphone'
                        : 'Microphone on'}
                  </button>
                  <button
                    className="icon-button outline"
                    aria-label="Disconnect room audio"
                    onClick={() => voice.current.leave()}
                  >
                    <VolumeX size={18} />
                  </button>
                </div>
              )}
              {voiceState.blockedAudio && (
                <button className="text-button" onClick={() => voice.current.resumeAudio()}>
                  <Volume2 size={15} />
                  Enable audio playback
                </button>
              )}
              {voiceState.error && (
                <p className="inline-error" role="alert">
                  {voiceState.error}
                </p>
              )}
              <div className="room-actions">
                <button
                  onClick={seat !== null ? stand : firstAvailableSeat}
                  disabled={joiningRoom || !connected}
                >
                  {seat !== null ? 'Stand up' : 'Take a seat'}
                  <ArrowDown size={14} />
                </button>
                <button onClick={leaveRoom}>
                  Back to atrium
                  <ArrowRight size={14} />
                </button>
              </div>
            </section>
          )}

          {directory && (
            <aside className="directory-panel" aria-label="Meeting directory">
              <div className="directory-heading">
                <div>
                  <span className="eyebrow">FIND YOUR PEOPLE</span>
                  <h2>A door for everyone.</h2>
                </div>
                <button
                  className="icon-button"
                  aria-label="Close meeting directory"
                  onClick={() => setDirectory(false)}
                >
                  <X size={20} />
                </button>
              </div>
              <p className="directory-intro">
                Explore a room and settle in. You’re welcome to listen.
              </p>
              <label className="search-box">
                <List size={17} />
                <input
                  aria-label="Find a meeting"
                  placeholder="Find a meeting or topic…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <div className="directory-list">
                {filteredMeetings.map((meeting, index) => (
                  <article className="meeting-card" key={meeting.id}>
                    <div className="meeting-card-top">
                      <span className="room-number" style={{ color: meeting.color }}>
                        0{meetings.indexOf(meeting) + 1}
                      </span>
                      <span className="meeting-format">
                        {meeting.zoomId ? <Video size={12} /> : <Volume2 size={12} />}
                        {meeting.format}
                      </span>
                      <span className="meeting-occupancy">
                        <Users size={12} />
                        {occupancy(meeting)}
                      </span>
                    </div>
                    <h3>{meeting.name}</h3>
                    <p>{meeting.subtitle}</p>
                    <p className="meeting-schedule">{meeting.schedule}</p>
                    <div className="meeting-tags">
                      {meeting.tags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                    <div className="meeting-card-actions">
                      <button onClick={() => visit(meeting, false)} disabled={!connected}>
                        <Navigation size={14} />
                        Go to door
                      </button>
                      <button
                        onClick={() => visit(meeting, true)}
                        disabled={
                          !connected ||
                          (!isModerator &&
                            meeting.members.filter((guest) => !guest.moderator).length >=
                              meeting.capacity &&
                            roomId !== meeting.id)
                        }
                      >
                        Enter room
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  </article>
                ))}
                {filteredMeetings.length === 0 && (
                  <p className="empty-state">
                    No meetings match that search. Try a different name or topic.
                  </p>
                )}
              </div>
              <div className="directory-foot">
                <ShieldCheck size={14} />
                Only people currently here appear in room counts.
              </div>
            </aside>
          )}

          <div className="bottom-hud">
            <div className="movement-guide">
              <span className="key-cluster">
                <kbd>W</kbd>
                <span>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd>
                </span>
              </span>
              <span>Walk</span>
              <span className="control-separator" />
              <MousePointer2 size={18} />
              <span>Look</span>
              <span className="control-separator" />
              <kbd>E</kbd>
              <span>Interact</span>
            </div>
            <div className="bottom-message">
              <span className={`status-dot ${connected ? '' : 'offline'}`} />
              {connected
                ? room
                  ? `${room.memberCount} ${room.memberCount === 1 ? 'person' : 'people'} in this room`
                  : `${guests.length} ${guests.length === 1 ? 'person' : 'people'} in the hall`
                : 'Reconnecting…'}
            </div>
            <div className="bottom-actions">
              {inSpeaker ? (
                entered && connected && <SpeakerAudio />
              ) : (
                <>
                  <button
                    className={musicEnabled && !room ? 'music-on' : ''}
                    onClick={toggleMusic}
                    aria-label={`Turn atrium music ${musicEnabled ? 'off' : 'on'}`}
                    aria-pressed={musicEnabled}
                    disabled={(!connected || Boolean(room)) && !musicEnabled}
                    title={room ? 'Music pauses in meeting rooms' : 'Gentle atrium music'}
                  >
                    <Music2 size={17} />
                    <span>{musicEnabled ? (room ? 'Music paused' : 'Music on') : 'Music off'}</span>
                  </button>
                  <button
                    className={micOn ? 'speaking' : ''}
                    onClick={toggleAudio}
                    disabled={
                      joiningRoom ||
                      !connected ||
                      voiceState.status === 'connecting' ||
                      (forceMuted && inAudio)
                    }
                    title={
                      !room && !inAudio
                        ? 'Listen to nearby people. Your mic starts off (M)'
                        : 'Microphone (M)'
                    }
                  >
                    <AudioIcon size={17} />
                    <span>
                      {audioLabel()}
                      {!room && inAudio && (
                        <small className="nearby-count">{voiceState.nearby} nearby</small>
                      )}
                    </span>
                  </button>
                  {!room && inAudio && (
                    <>
                      {voiceState.blockedAudio && (
                        <button
                          onClick={() => voice.current.resumeAudio()}
                          title="Enable audio playback"
                        >
                          <Volume2 size={17} />
                          Enable sound
                        </button>
                      )}
                      <button
                        onClick={() => voice.current.leave()}
                        title="Disconnect hallway audio"
                        aria-label="Disconnect hallway audio"
                      >
                        <VolumeX size={17} />
                      </button>
                    </>
                  )}
                </>
              )}
              <button onClick={() => setModal('leave')} title="Leave hall">
                <DoorOpen size={18} />
                <span>Leave</span>
              </button>
            </div>
          </div>
          <div
            className="touch-controls"
            aria-label="Touch movement controls"
            onContextMenu={(e) => e.preventDefault()}
          >
            {[
              ['↑', 0, -1],
              ['←', -1, 0],
              ['↓', 0, 1],
              ['→', 1, 0],
            ].map(([label, x, y]) => (
              <button
                key={label}
                aria-label={`Move ${label}`}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  if (world.current && world.current.seated !== null) stand();
                  if (world.current) world.current.touchMove = { x, y };
                }}
                onPointerUp={() => {
                  if (world.current) world.current.touchMove = { x: 0, y: 0 };
                  // For footsteps. Lifting a finger allows a page to start audio; touching down doesn't.
                  world.current?.sounds.start();
                }}
                onPointerCancel={() => {
                  if (world.current) world.current.touchMove = { x: 0, y: 0 };
                }}
              >
                {label}
              </button>
            ))}
            <button onClick={() => world.current?.interact()}>E</button>
          </div>
        </>
      )}

      {worldError && (
        <div className="world-error" role="alert">
          <Info size={18} />
          <p>{worldError}</p>
          {entered && <button onClick={() => setDirectory(true)}>Open directory</button>}
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Info size={17} />
          <span>{toast}</span>
          <button aria-label="Dismiss message" onClick={() => setToast('')}>
            <X size={15} />
          </button>
        </div>
      )}

      {modal === 'about' && (
        <Modal
          title="A little connection goes a long way."
          eyebrow="THE GATHERING HALL"
          onClose={() => setModal(null)}
        >
          <div className="about-content">
            <p>
              This is a virtual place to gather for Cocaine Anonymous meetings and fellowship. Walk
              through the atrium, find a room, and take a seat in the circle.
            </p>
            <div className="about-value">
              <Heart size={23} />
              <div>
                <h3>Come as you are.</h3>
                <p>
                  You don’t need an account, your full name, or a camera. Listening is always
                  welcome.
                </p>
              </div>
            </div>
            <div className="about-value">
              <ShieldCheck size={23} />
              <div>
                <h3>Respect the room.</h3>
                <p>
                  Please protect each other’s anonymity. This app does not record or store
                  conversations. Display names and room presence are kept in memory while you’re
                  connected.
                </p>
              </div>
            </div>
            <div className="about-value">
              <Coffee size={23} />
              <div>
                <h3>Built for fellowship.</h3>
                <p>
                  The included rooms are starter spaces, not a published schedule of official C.A.
                  meetings. A group can configure its own meetings and times.
                </p>
              </div>
            </div>
            <p className="affiliation-note">
              An independent community project, not affiliated with or endorsed by Cocaine Anonymous
              World Services. Use of third-party services does not imply affiliation or endorsement.
            </p>
          </div>
        </Modal>
      )}
      {modal === 'reading' && atriumSeat && !room && (
        <Modal
          className="reading-modal"
          wide
          title="A quiet moment, a good book."
          eyebrow={onShopBench ? 'IN THE C.A. SHOP' : 'UNDER THE TREES'}
          onClose={() => setModal(null)}
        >
          <ReadingLibrary
            selectedId={readingId}
            onSelect={setReadingId}
            musicEnabled={musicEnabled}
            onToggleMusic={toggleMusic}
          />
        </Modal>
      )}
      {modal === 'help' && (
        <Modal
          title="Make yourself at home."
          eyebrow="A QUICK GUIDE"
          onClose={() => setModal(null)}
        >
          <div className="help-content">
            <p>
              Click inside the hall to look around with your mouse. Press Escape whenever you want
              your cursor back.
            </p>
            <div className="help-controls">
              <div>
                <span>
                  <kbd>W</kbd>
                  <kbd>A</kbd>
                  <kbd>S</kbd>
                  <kbd>D</kbd>
                </span>
                <span>Walk around</span>
              </div>
              <div>
                <span>
                  <kbd>↑</kbd>
                  <kbd>↓</kbd>
                  <kbd>←</kbd>
                  <kbd>→</kbd>
                </span>
                <span>Walk and turn without a mouse</span>
              </div>
              <div>
                <kbd>E</kbd>
                <span>Open a door, sit down, read, or open a screen</span>
              </div>
              <div>
                <kbd>M</kbd>
                <span>Join audio or toggle your microphone</span>
              </div>
              <div>
                <kbd>F</kbd>
                <span>Open the meeting directory</span>
              </div>
              <div>
                <kbd>ESC</kbd>
                <span>Release your cursor</span>
              </div>
            </div>
            <p>
              On a touch screen, drag the scene to look and use the arrows to move. The meeting
              directory also lets you enter any room directly.
            </p>
            <p>
              Turn around at the entrance and take the stairs up to the C.A. Shop. Aim at a display
              piece and press E for Pickup. Drag to rotate it or press Esc to put it down.
            </p>
            <p>
              Sit on either tree bench in the atrium, or on the sofa in the shop, then choose “Sit
              &amp; read” to browse the Big Book PDFs. Press W or “Stand up” when you’re ready to
              go. The music button starts a gentle instrumental loop; it pauses inside meetings.
            </p>
            <div className="soft-note">
              <Headphones size={20} />
              <span>
                Join hallway audio to listen. Unmute to talk to anyone nearby. Voices fade as you
                walk apart and stop at {HALLWAY_VOICE_RANGE} metres. Entering a meeting disconnects
                hallway audio. In a meeting, everyone on room audio hears you at the same volume.
              </span>
            </div>
          </div>
        </Modal>
      )}
      {modal === 'galleryPoster' && <GalleryPoster id={posterId} close={() => setModal(null)} />}
      {modal === 'gallery' && (
        <Modal title="Gallery" eyebrow="Lower level" onClose={() => setModal(null)}>
          <GalleryGuide visit={visitBasement} />
        </Modal>
      )}
      {modal === 'shop' && (
        <Modal title="Shop guide" eyebrow="C.A. Shop · Upper floor" onClose={() => setModal(null)}>
          <ShopGuide
            onVisit={(spot) => {
              if (atriumSeatRef.current || seatPending.current) stand();
              setModal(null);
              world.current.goToShopSpot(spot);
            }}
          />
        </Modal>
      )}
      {modal === 'poster' && room && (
        <PosterModal
          key={posterId}
          poster={POSTERS.find((poster) => poster.id === posterId)}
          other={POSTERS.find((poster) => poster.id !== posterId)}
          onSwitch={(id) => {
            setPosterId(id);
            world.current?.sounds.play('page-turn');
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === 'moderator' && (!moderator || isModerator) && (
        <Modal
          title={isModerator ? 'Everyone in the hall' : 'Claim Moderator'}
          eyebrow={isModerator ? `Moderator · ${guests.length} online` : config.hallName}
          onClose={() => setModal(null)}
        >
          {isModerator ? (
            <ModeratorRoster
              guests={guests}
              meetings={meetings}
              roomId={roomId}
              socket={socket.current}
              onVisit={(space) => {
                setModal(null);
                setDirectory(false);
                if (space.id) visit(space, true);
                else leaveRoom();
              }}
            />
          ) : (
            <ClaimRole socket={socket.current} />
          )}
        </Modal>
      )}
      {modal === 'chair' && room && (!chair || isChair || isModerator) && (
        <Modal
          title={isChair || isModerator ? 'Chairperson controls' : 'Claim Chairperson'}
          eyebrow={room.name}
          onClose={() => setModal(null)}
        >
          {isChair || isModerator ? (
            <RoomControls room={room} moderator={isModerator} socket={socket.current} />
          ) : (
            <ClaimRole room={room} socket={socket.current} />
          )}
        </Modal>
      )}
      {voiceRequest && requester && inAudio && (
        <Modal
          title={voiceState.muted ? 'Would you like to unmute?' : 'Would you mute your microphone?'}
          eyebrow={`Request from ${requester.name} · ${requester.moderator ? 'Moderator' : 'Chairperson'}`}
          onClose={() => setVoiceRequest(null)}
        >
          <div className="leave-content">
            <button
              className="primary-button"
              onClick={() => {
                voice.current.toggleMute(voiceRequest.action === 'ask-mute');
                setVoiceRequest(null);
              }}
            >
              {voiceState.muted ? 'Unmute' : 'Mute'}
            </button>
            <button className="text-button" onClick={() => setVoiceRequest(null)}>
              Decline
            </button>
          </div>
        </Modal>
      )}
      {modal === 'meeting-info' && room && (
        <Modal title={room.name} eyebrow="ABOUT THIS MEETING" onClose={() => setModal(null)}>
          <div className="about-content">
            <p>{room.description}</p>
            <div className="soft-note">
              <Info size={20} />
              <span>
                {room.schedule}
                <br />
                {room.format} · {room.capacity} seats
              </span>
            </div>
            <div className="meeting-tags">
              {room.tags.map((tag) => (
                <span key={tag}>{tag}</span>
              ))}
            </div>
          </div>
        </Modal>
      )}
      {modal === 'zoom' && room?.zoomId && (
        <Modal
          wide
          className="zoom-modal"
          title={room.name}
          eyebrow="THE MEETING SCREEN"
          onClose={() => setModal(null)}
        >
          <ZoomRoom meeting={room} name={nameRef.current} sessionToken={sessionToken.current} />
        </Modal>
      )}
      {modal === 'leave' && (
        <Modal
          title="See you again soon."
          eyebrow="ONE DAY AT A TIME"
          onClose={() => setModal(null)}
        >
          <div className="leave-content">
            <p>Leaving the hall will disconnect your audio and remove your name from the room.</p>
            <button className="primary-button" onClick={leaveHall}>
              <DoorOpen size={17} />
              Leave the hall
            </button>
            <button className="text-button" onClick={() => setModal(null)}>
              Stay a little longer
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
