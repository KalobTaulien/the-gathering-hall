import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Armchair,
  DoorOpen,
  ExternalLink,
  Headphones,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { POSTERS, posterImage } from './gallery.js';
import { SEATS, BACK_ROW } from '../shared/basement.js';

export function BasementNav({ area, visit, guests, seated, stand, sit, disabled, guide }) {
  if (area === 'speaker') {
    const free = SEATS.map((_, i) => i).filter(
      (i) => !guests.some((g) => g.atriumSeat?.treeId === BACK_ROW && g.atriumSeat.index === i),
    );
    free.sort((a, b) => Math.abs(SEATS[a]) - Math.abs(SEATS[b]));
    return (
      <>
        {seated ? (
          <button onClick={stand}>Stand up</button>
        ) : (
          <button disabled={disabled || !free.length} onClick={() => sit(BACK_ROW, free[0])}>
            <Armchair size={16} />
            {free.length ? 'Sit in back row' : 'Back row full'}
          </button>
        )}
        <button onClick={() => visit('gallery')}>
          <DoorOpen size={16} />
          Leave meeting
        </button>
      </>
    );
  }
  return (
    <>
      <button onClick={guide}>
        <ArrowLeft size={15} />
        Gallery
      </button>
      <button onClick={() => visit('speaker')}>
        Speaker meeting
        <ArrowRight size={15} />
      </button>
      <button onClick={() => visit('stairs')}>
        <DoorOpen size={15} />
        Stairs to atrium
      </button>
    </>
  );
}

export function GalleryGuide({ visit }) {
  return (
    <div className="shop-guide">
      <p>
        Walk down the gallery or choose a poster to stand in front of it. Press E or select Read to
        bring it closer.
      </p>
      <button onClick={() => visit('gallery')}>
        <ArrowLeft size={16} />
        Start of gallery
      </button>
      {POSTERS.map((poster, i) => (
        <button key={poster.id} onClick={() => visit(poster)}>
          <span style={{ background: '#255148' }}>0{i + 1}</span>
          {poster.title}
          <ArrowRight size={16} />
        </button>
      ))}
    </div>
  );
}

export function GalleryPoster({ id, close }) {
  const poster = POSTERS.find((p) => p.id === id);
  const dialog = useRef(null);
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  return (
    <dialog
      className="gallery-reader"
      ref={dialog}
      aria-label={poster.title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (e.code === 'KeyE' && !e.repeat) close();
      }}
    >
      <div>
        <img src={posterImage(poster)} alt={poster.title + '. ' + poster.text} />
        <section>
          {poster.links.map(([label, url]) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer">
              {label}
              <ExternalLink size={14} />
            </a>
          ))}
          <button onClick={close} aria-label="Put poster back">
            <X size={19} />
          </button>
        </section>
      </div>
    </dialog>
  );
}

// A non-positional stream. The server's clock puts visitors who arrive partway
// through the talk at the same point, regardless of which chair they choose.
export function SpeakerAudio() {
  const ref = useRef(null);
  const [status, setStatus] = useState('silent');
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const audio = new Audio();
    ref.current = audio;
    audio.loop = true;
    let version,
      closed = false,
      timer;
    const stop = () => {
      audio.onerror = null;
      audio.onloadedmetadata = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
    const check = async () => {
      try {
        const response = await fetch('/api/speaker', { cache: 'no-store' });
        if (!response.ok) throw new Error();
        const info = await response.json();
        if (closed || info.version === version) return;
        stop();
        version = info.version;
        setStatus('silent');
        if (!version) return;
        const received = performance.now();
        audio.onloadedmetadata = () => {
          if (closed || !(audio.duration > 0)) return;
          audio.currentTime =
            ((info.elapsed + performance.now() - received) / 1000) % audio.duration;
          audio
            .play()
            .then(() => setStatus('playing'))
            .catch(() => setStatus('blocked'));
        };
        audio.onerror = () => {
          version = undefined;
          setStatus('silent');
        };
        audio.src = '/api/speaker.mp3?v=' + encodeURIComponent(version);
      } catch {
        if (!closed) {
          stop();
          version = undefined;
          setStatus('silent');
        }
      } finally {
        if (!closed) timer = setTimeout(check, 10000);
      }
    };
    check();
    return () => {
      closed = true;
      clearTimeout(timer);
      stop();
    };
  }, []);
  if (status === 'silent')
    return (
      <span className="speaker-status">
        <Headphones size={16} />
        Hallway audio paused
      </span>
    );
  return (
    <button
      onClick={() => {
        if (status === 'blocked')
          ref.current
            .play()
            .then(() => setStatus('playing'))
            .catch(() => setStatus('blocked'));
        else {
          ref.current.muted = !muted;
          setMuted(!muted);
        }
      }}
    >
      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}{' '}
      {status === 'blocked' ? 'Listen to speaker' : muted ? 'Unmute speaker' : 'Mute speaker'}
    </button>
  );
}
