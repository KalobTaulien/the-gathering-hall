let client = null;
let sdk = null;
let joining = false;
let cancelled = false;
const status = document.getElementById('connection-status');
const notify = (type, extra = {}) =>
  window.parent.postMessage({ type, ...extra }, window.location.origin);

async function leave() {
  cancelled = true;
  try {
    await client?.leaveMeeting();
  } catch {
    /* Removing the frame also closes its media context. */
  }
  sdk?.destroyClient();
}

window.addEventListener('message', async (event) => {
  if (event.origin !== window.location.origin || event.source !== window.parent) return;
  if (event.data?.type === 'zoom:leave') return leave();
  if (event.data?.type !== 'zoom:join' || joining || !event.data.credentials) return;
  joining = true;
  try {
    const { default: ZoomMtgEmbedded } = await import('@zoom/meetingsdk/embedded');
    if (cancelled) return;
    sdk = ZoomMtgEmbedded;
    client = sdk.createClient();
    await client.init({
      zoomAppRoot: document.getElementById('meeting-root'),
      language: 'en-US',
      patchJsMedia: true,
      leaveOnPageUnload: true,
      customize: {
        video: {
          isResizable: true,
          viewSizes: {
            default: { width: Math.max(280, Math.min(860, window.innerWidth - 20)), height: 480 },
          },
        },
      },
    });
    if (cancelled) return leave();
    client.on('connection-change', (payload) => {
      if (payload.state === 'Closed') notify('zoom:left');
    });
    await client.join({ ...event.data.credentials, userName: event.data.name });
    if (cancelled) return leave();
    status.hidden = true;
    notify('zoom:connected');
  } catch (error) {
    const message =
      error.message ||
      error.reason ||
      'Zoom could not connect. Check the meeting details or open Zoom in a new tab.';
    status.textContent = message;
    notify('zoom:error', { message });
    await leave();
  }
});
window.addEventListener('pagehide', () => {
  cancelled = true;
  client?.leaveMeeting()?.catch?.(() => {});
});
