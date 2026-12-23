let client = null;
let sdk = null;
let joining = false;
let cancelled = false;
const status = document.getElementById('connection-status');
const notify = (type, extra = {}) =>
  window.parent.postMessage({ type, ...extra }, window.location.origin);

// Fill the frame, leaving room for Zoom's toolbar below the video. In gallery view the SDK makes
// the video at least 411/720 of its width tall (and no larger than 1440 x 822), so the width has
// to follow the height we can afford or the toolbar is pushed out of the frame.
const GALLERY_ASPECT = 411 / 720;
const TOOLBAR = 100;
const fullSize = () => {
  const height = Math.max(240, window.innerHeight - TOOLBAR);
  const width = Math.min(window.innerWidth, 1440, Math.floor(height / GALLERY_ASPECT));
  return { width: Math.max(280, width), height: Math.min(height, 822) };
};
const fitToFrame = () => {
  if (!client || cancelled) return;
  try {
    client.updateVideoOptions?.({ viewSizes: { default: fullSize() } });
  } catch {
    /* The meeting keeps its previous size if the SDK refuses the update. */
  }
};
window.addEventListener('resize', fitToFrame);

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
          isResizable: false,
          viewSizes: { default: fullSize() },
          // Only the gallery layout honours the size above; the compact speaker layout is a
          // small fixed-size popup.
          defaultViewType: 'gallery',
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
    try {
      client.setViewType?.('gallery');
    } catch {
      /* Keep whatever layout the SDK chose. */
    }
    fitToFrame();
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
