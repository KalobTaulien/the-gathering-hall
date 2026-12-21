# The Gathering Hall

A first-person 3D meeting space for Cocaine Anonymous groups. A skylit atrium connects six named meeting rooms, each with a circle of chairs. People enter with a nickname, walk around, open doors, see other participants, take a seat, and connect through room audio or Zoom.

## Run locally

Requires Node.js 22 or newer.

```sh
npm install
npm run dev
```

Open **http://localhost:3000**. The same server serves the frontend, room presence, and WebRTC signaling. Open a second browser or tab with a different name to try a meeting together. No account or external service is needed for local WebRTC testing.

```sh
npm run build
npm start
```

`npm start` serves the production build. Set `PORT` to change the default port, 3000. The server listens on all interfaces; use HTTPS when accessing it from another device because browsers restrict microphone access to secure contexts (localhost is exempt).

## Controls

| Action                                        | Control                                |
| --------------------------------------------- | -------------------------------------- |
| Walk                                          | W / A / S / D                          |
| Walk and turn with the keyboard               | Arrow keys                             |
| Look around                                   | Click the scene, then move the mouse   |
| Release the cursor                            | Escape                                 |
| Open/close a door, sit, or open a Zoom screen | E or click while looking at the object |
| Walk faster                                   | Shift + movement                       |
| Stand up                                      | W or the Stand up button               |
| Meeting directory                             | F or Meetings                          |
| Join audio / toggle mute                      | M or the audio button                  |

On touch devices, drag the scene to look and use the onscreen arrows to walk. The directory offers both **Go to door** and **Enter room** shortcuts. If WebGL is unavailable, the directory and audio remain usable.

## Meeting configuration

Edit [config/meetings.json](config/meetings.json) and restart the server. Config is validated at startup. These starter spaces are examples, not a schedule of official meetings.

```json
{
  "hallName": "The Gathering Hall",
  "meetings": [
    {
      "id": "a-new-day",
      "name": "A New Day",
      "subtitle": "There is a place for you here.",
      "description": "Your meeting information.",
      "format": "Open sharing",
      "schedule": "Mondays, 7 pm America/Edmonton",
      "tags": ["Newcomer friendly", "Open meeting"],
      "color": "#607d69",
      "side": "left",
      "position": 12,
      "capacity": 12,
      "zoomId": null,
      "zoomPassword": "",
      "members": []
    }
  ]
}
```

- `id`: unique lowercase slug.
- `side`: `left` or `right`; `position`: the room's Z coordinate. The provided positions are `12`, `0`, and `-12`. Positions must be between -14 and 14, with at least 11 units between rooms on the same side.
- `capacity`: 2–16; determines the number of chairs and the server-enforced room limit.
- `zoomId`: `null` selects WebRTC. A string of 9–11 digits selects Zoom and adds an interactive screen to the room.
- `zoomPassword`: a raw Zoom passcode, stored only on the server and supplied only to a guest admitted to that room when joining Zoom.
- `demo`: `true` prevents Zoom connection attempts for a sample room. Remove it or set it to `false` for a real meeting.
- `members`: keep this array empty in the file. Actual connected members, seat reservations, audio status, and occupancy are populated live in `/api/config` and the Socket.IO presence stream. Names are not written back to disk, and sample names are never counted as live participants.
- `schedule`: a human-readable schedule including the timezone. It does not automatically open/close a room.

The supplied **Serenity Circle** has a placeholder Zoom ID and `demo: true`. It displays setup information and never attempts to join that ID.

## Zoom

This uses the official **Zoom Meeting SDK Component View**, hosted on a dedicated local page inside an iframe opened by the 3D room screen. The separate document keeps SDK styles and overlays isolated from the hall. A regular Zoom meeting URL is not used as an iframe. The SDK loads only when someone actually joins an embedded Zoom meeting.

1. Create a Zoom General app with Meeting SDK enabled.
2. Create a local `.env` file using [.env.example](.env.example) as the template.
3. Set `ZOOM_CLIENT_ID` and `ZOOM_CLIENT_SECRET` on the server. Do not use client-side `VITE_` variables for credentials.
4. Put the group's real `zoomId` and `zoomPassword` in the room's JSON configuration and set `demo` to `false`.
5. Restart, enter that room, and select **Open Zoom screen → Join embedded meeting**.

The server issues attendee-only SDK signatures for configured meetings, only after checking the guest's room membership. Secrets and passcodes are excluded from the public config. The SDK controls its microphone/camera consent. Closing the panel leaves the embedded meeting. A separate **Open in Zoom** link is available for real meetings, including when SDK credentials have not been configured; a passcode may be requested there.

No real Zoom meeting or account credentials are included, so a live Zoom join must be verified with the group's account. Account authorization, waiting room, registration, and host settings still apply. The current integration is for ordinary attendee meetings; it does not implement host login, registration tokens, or Zoom OAuth. Component View is primarily for desktop; use the external Zoom link on unsupported mobile browsers.

References: [Zoom Component View](https://developers.zoom.us/docs/meeting-sdk/web/component-view/import-sdk/), [join options](https://developers.zoom.us/docs/meeting-sdk/web/component-view/meetings-webinars/).

## WebRTC voice

Rooms without a Zoom ID use a peer-to-peer audio mesh, with Socket.IO carrying signaling only. Audio does not pass through the application server. Joining starts muted; **Listen only** receives audio without requesting microphone access. Unmute explicitly enables the microphone. Leaving audio, changing rooms, leaving the hall, or disconnecting closes peer connections, removes audio elements, and stops microphone tracks.

Public STUN is included for development. Configure a TURN service for reliable communication across restrictive networks:

```dotenv
TURN_URL=turn:turn.example.org:3478,turns:turn.example.org:5349
TURN_USERNAME=your-provider-username
TURN_CREDENTIAL=your-provider-credential
```

The RTC configuration endpoint requires the guest's private session token. For public deployments, use short-lived TURN credentials from your provider; the example environment configuration is intended for development or controlled deployments. Peer-to-peer connections may reveal participants' network addresses to one another. A TURN-only topology can be configured when your group's privacy requirements call for it. See [WebRTC TURN guidance](https://webrtc.org/getting-started/turn-server).

The mesh is intended for small groups. Every connected participant has a connection to every other audio participant. Larger gatherings should use an SFU or Zoom.

## Deployment and scope

- Run one Node server behind an HTTPS reverse proxy that supports WebSocket upgrades, and set `APP_ORIGIN` to the exact public origin (for example, `https://hall.example.org`).
- A single server holds live presence and reservations in memory. Server restarts clear presence; reconnecting clients return to the atrium with audio off. Multi-instance deployment would require shared state and a Socket.IO adapter.
- This is an open, nickname-based hall. There is no member authentication, host moderation, waiting room for WebRTC, or persistent membership database. Use a controlled audience until your group's access and moderation requirements are implemented.
- The application does not record conversations or persist names. Zoom has its own privacy, consent, and recording controls. Remote fonts load from Google Fonts; system fonts are used if they are unavailable.
- This independent community project is not affiliated with or endorsed by Cocaine Anonymous World Services. It includes no official C.A. logo or claims of endorsement.

## Verification

```sh
npm test
npm run test:e2e
npm run build
```

Browser tests use an installed Google Chrome by default. To use Playwright Chromium instead, run `npx playwright install chromium` and `PLAYWRIGHT_CHANNEL=chromium npm run test:e2e`. Tests use synthetic media devices, not your microphone, and cover walking through doors, seating, the meeting directory, the sample Zoom screen, mobile navigation, a two-person WebRTC audio exchange, and media cleanup. Server tests cover capacity, exclusive seats, room isolation, disconnect cleanup, config validation, and Zoom access checks.

## Project structure

```text
config/meetings.json       Meeting definitions
server/app.js             HTTP API, presence, seats, signaling, Zoom signatures
server/config.js          Startup validation and public config serialization
server/index.js           Development / production entry point
shared/layout.js          Room layout, chair positions, collision rules
src/world.js              Three.js scene, first-person controls, doors, avatars
src/voice.js              WebRTC audio lifecycle and peer connections
src/ZoomRoom.jsx          Zoom screen and same-origin frame messaging
src/zoom-frame.js         Lazy-loaded Zoom SDK in an isolated document
src/App.jsx               Welcome screen, directory, meeting controls, map
src/styles.css            Responsive visual design
tests/                    Server and browser integration tests
```
