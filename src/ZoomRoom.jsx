import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Video, LoaderCircle } from 'lucide-react';

export default function ZoomRoom({ meeting, name, sessionToken }) {
  const frame = useRef(null),
    credentials = useRef(null),
    alive = useRef(true);
  const [status, setStatus] = useState('idle'),
    [error, setError] = useState('');
  useEffect(() => {
    alive.current = true;
    const handleMessage = (event) => {
      if (event.origin !== window.location.origin || event.source !== frame.current?.contentWindow)
        return;
      if (event.data?.type === 'zoom:connected') setStatus('connected');
      if (event.data?.type === 'zoom:error') {
        setStatus('idle');
        setError(event.data.message);
      }
      if (event.data?.type === 'zoom:left') {
        setStatus('idle');
        credentials.current = null;
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      alive.current = false;
      window.removeEventListener('message', handleMessage);
      frame.current?.contentWindow?.postMessage({ type: 'zoom:leave' }, window.location.origin);
    };
  }, []);
  async function join() {
    setStatus('connecting');
    setError('');
    try {
      const response = await fetch('/api/zoom/signature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-Token': sessionToken },
        body: JSON.stringify({ meetingId: meeting.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (!alive.current) return;
      credentials.current = result;
      setStatus('loading-frame');
    } catch (err) {
      if (alive.current) {
        setStatus('idle');
        setError(
          err.message ||
            err.reason ||
            'Zoom could not connect. Check the meeting details or open Zoom in a new tab.',
        );
      }
    }
  }
  return (
    <div className="zoom-content">
      {['idle', 'connecting'].includes(status) && (
        <div className="zoom-prejoin">
          <span className="large-icon">
            <Video size={30} strokeWidth={1.4} />
          </span>
          <h3>A window into your meeting.</h3>
          <p>
            {meeting.demo
              ? 'This room is ready for your group’s Zoom meeting. Add your meeting ID in config/meetings.json, set demo to false, and configure the Zoom credentials in .env.'
              : 'Join the Zoom meeting right here, within the hall. Zoom will ask for your camera and microphone preferences.'}
          </p>
          {!meeting.demo && (
            <button className="primary-button" onClick={join} disabled={status === 'connecting'}>
              {status === 'connecting' ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <Video size={18} />
              )}
              {status === 'connecting' ? 'Connecting to Zoom…' : 'Join embedded meeting'}
            </button>
          )}
          {!meeting.demo && (
            <a
              className="text-button"
              href={`https://zoom.us/j/${meeting.zoomId}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open in Zoom <ExternalLink size={14} />
            </a>
          )}
          {meeting.demo && <span className="tag">Example room · no live meeting attached</span>}
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
      {['loading-frame', 'connected'].includes(status) && (
        <iframe
          ref={frame}
          className="zoom-frame"
          src="/zoom.html"
          title={`${meeting.name} — embedded Zoom meeting`}
          allow="camera; microphone; display-capture; fullscreen; autoplay; clipboard-write"
          allowFullScreen
          onLoad={() =>
            frame.current?.contentWindow?.postMessage(
              { type: 'zoom:join', credentials: credentials.current, name },
              window.location.origin,
            )
          }
        />
      )}
    </div>
  );
}
