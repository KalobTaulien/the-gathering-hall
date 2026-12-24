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

| Action                                        | Control                                          |
| --------------------------------------------- | ------------------------------------------------ |
| Walk                                          | W / A / S / D                                    |
| Walk and turn with the keyboard               | Arrow keys                                       |
| Look around                                   | Click the scene, then move the mouse             |
| Release the cursor                            | Escape                                           |
| Open/close a door, sit, or open a Zoom screen | E or click while looking at the object           |
| Walk briskly                                  | Hold Shift while walking                         |
| Little hop                                    | Space bar                                        |
| Read a wall poster up close                   | Look at it in a room, then E or click            |
| Pick up the phone to get the C.A. app         | Look at it, then E or click (Esc to put it down) |
| Stand up                                      | W or the Stand up button                         |
| Meeting directory                             | F or Meetings                                    |
| Join audio / toggle mute                      | M or the audio button                            |
| Read beneath a tree                           | Sit at its bench, then E or Sit & read           |
| Relaxing atrium music                         | Music on/off in the bottom toolbar               |

On touch devices, drag the scene to look and use the onscreen arrows to walk. The directory offers both **Go to door** and **Enter room** shortcuts. If WebGL is unavailable, the directory and audio remain usable.

## C.A. Shop

Turn around at spawn or choose **C.A. Shop & speaker meeting** in the Atrium. Open the door with **E** and walk straight upstairs. The flight on the right goes down one floor to the speaker meeting and gallery. The shop and stairs share the Atrium’s proximity audio, including changes in elevation.

Follow the centre aisle to the shopkeeper, or use **Shop guide** to visit a department, the counter or the exit. Click a nearby piece or aim at it and press **E** for **Pickup**. The piece spins in front of you. Drag to turn it by hand, choose **Spin** to resume, or use **Put down**, **E** or **Esc** to return it. Other visitors can still inspect the same piece.

The sofa opposite Misc items seats three. Look at it and press **E** or choose **Sit**. You get the free place nearest to where you are looking, and other visitors see you there. It works like the tree benches below: press **E** for the Big Book, or a walking key or **Stand up** to leave. The places are `SHOP_BENCH` in `shared/shop.js`.

[config/shop.json](config/shop.json) has one array each for `keytags`, `medallions`, `pamphlets`, `books` and `misc`. Each department holds 30 products across three shelves. With more than 30, its rows stand closer together to fit them all. Its island repeats the first three entries. Products fill the shelves from the top left, and the places after them stay empty. Only Misc items shows temporary gift boxes in its empty places. One model file can hold several products: `keytags.glb#90-days` picks the object named `90-days`.

Each entry takes a `name`, an optional `description` (blank lines between paragraphs, `## ` headings and `*italics*`), a `model` path such as `/models/shop/book.glb` under `public/`, and an optional HTTPS `shopifyUrl`. The link appears only during Pickup and opens in a new tab. Author models upright facing +Z. The hall centres and scales them to fit. Rebuild the client after changing the catalogue.

## Lower level

Choose **Lower stairs** on the landing, walk down and press **E** to open the lower door. Both branches have tile underfoot.

- **Turn right** for the speaker meeting. Choose **Sit in back row** for an available chair, or aim at a particular back-row chair and press **E**. Each of the six places can be reserved by one visitor. Press a movement key or **Stand up** to get up.
- **Turn left** for the 25 m gallery. All four doors here are locked. Approach a poster or use **Gallery** to find it, then press **E** or click to read it. Links open in a separate tab. Press **Esc** to return.
- **Stairs to atrium** turns you toward the way back up.

Hallway voice and atrium music pause inside the speaker meeting. Visitors who had joined hallway audio return to it with their microphone off. A speaker recording plays throughout the meeting at a consistent volume and stops when the visitor leaves.

To start a talk, place an MP3 cleared for public playback at `recordings/speaker.mp3` in the running project. The room is silent without it. The client checks for changes every ten seconds. Replacing or removing the file works without restarting the hall. Listeners join a repeating playback cycle based on the file’s modification time. The server serves the recording at `/api/speaker.mp3`. The file stays out of Git and the frontend build.

## Sound effects

Doors creak open and latch shut, a page turns when you read the Steps or Traditions on a room's wall, and the receptionist and shopkeeper answer **E** with “Hello there.” Your steps sound faintly on tile in the atrium and basement, and on wood on the stairs and in the shop. Meeting rooms stay quiet. The two desk bells ring too, but nothing on screen says so. Only the visitor who causes a sound hears it. Browsers start audio only after a click or key press, so no audio runs until you first walk or use something.

[src/sounds.js](src/sounds.js) plays the recordings in `public/sounds/`, generates the bell, and speaks with a voice from the visitor's own device, so the greeting varies between systems. On a device without voices, it appears as a message instead. To change a sound, replace its WAV file. To change how loud it is, edit `VOLUMES` or `STEP_VOLUME` there. Each floor has four footsteps, played in a random order.

The recordings are cut from two CC0 sets, [Kenney's RPG sounds](https://opengameart.org/content/50-rpg-sound-effects) and [Fantozzi's footsteps](https://opengameart.org/content/fantozzis-footsteps-grasssand-stone):

| File in `public/sounds/`               | Made from                                                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `door-open.wav`                        | `doorOpen_2`                                                                                                              |
| `door-close.wav`                       | `doorClose_4`, `metalLatch`                                                                                               |
| `page-turn.wav`                        | `bookFlip2`                                                                                                               |
| `step-wood-1.wav` to `step-wood-4.wav` | `footstep00`, `02`, `06`, `07`                                                                                            |
| `step-tile-1.wav` to `step-tile-4.wav` | Fantozzi's `StoneL1`, `R1`, `L2`, `R2`, shortened, with a higher-pitched `footstep08`, `07`, `00`, `01` and a little echo |

## Reading beneath the trees

Both atrium trees have wooden circular benches with four reservable places each. Approach a bench and press **E** to sit, then **E** again or **Sit & read** to open the library. The **Read under the trees** shortcut takes you to the nearest unoccupied place. Closing the library keeps you seated. W, the touch movement controls, or **Stand up** returns you to walking. Entering a meeting or disconnecting also releases the reservation. Other guests can see you sitting; your reading selection is not broadcast or persisted.

[config/reading-library.json](config/reading-library.json) lists all 31 PDFs directly linked from the [official A.A. Big Book page](https://www.aa.org/the-big-book), checked December 21, 2026: introductory pages, eleven chapters, personal-story collections, and appendices. Search by title or filter by section. The reader embeds the original PDFs directly from aa.org using the browser's PDF viewer, without copying or rehosting the literature. Browser PDF controls provide scrolling and zoom. An **Open PDF** link and a fallback link are always available for browsers that do not support embedded PDFs, including some mobile browsers. Opening a PDF makes a request to aa.org; its service availability and privacy policies apply. The last selected document is remembered only while you remain in the hall, not your scroll position.

The catalog is a checked-in snapshot, not a crawler: update the JSON when A.A. changes its links, then rebuild for production. Literature belongs to Alcoholics Anonymous World Services, Inc.; this project is not affiliated with or endorsed by A.A.

## Blender models

The meeting-room chairs, the atrium tree areas, the meeting-room doors, sconces, signs, rugs and trees, the reading signs, the reception desk, and the people are modelled in Blender, not built in Three.js. Each script in [blender/](blender/) generates its model, saves a `.blend` next to it, and exports a `.glb` into `public/models/`, which the hall loads at runtime.

| Script                                                             | Output                                                                                                   | Notes                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [make_avatar.py](blender/make_avatar.py)                           | `public/models/avatar.glb`                                                                               | The visitor figure (face, hair, hands, t-shirt, jeans, sneakers) in a standing and a seated pose, also used for the person behind the reception desk. The standing pose is jointed at the shoulders, elbows, hips and knees so that `src/walk.js` can swing the limbs while people move. The "Shirt" materials are tinted with a colour the server picks at random at each sign-in (`shared/avatar.js`). |
| [make_chair.py](blender/make_chair.py)                             | `public/models/chair.glb`                                                                                | Cushions use a neutral "Fabric" material that is tinted with each meeting's colour.                                                                                                                                                                                                                                                                                                                      |
| [make_atrium_tree.py](blender/make_atrium_tree.py)                 | `public/models/atrium-tree.glb`                                                                          | Planter, tree and the circular bench. Seats sit on the 1.7 m radius in `shared/atrium.js`.                                                                                                                                                                                                                                                                                                               |
| [make_door.py](blender/make_door.py)                               | `public/models/door.glb`, `door-frame.glb`, `wall-sconce.glb`                                            | Panelled and glazed door leaf (opened by the hall), its frame and casings, and the brass wall sconce.                                                                                                                                                                                                                                                                                                    |
| [make_signs.py](blender/make_signs.py)                             | `public/models/door-sign.glb`, `room-plaque.glb`                                                         | Framed sign above each door, the room-number plaque, and the garden "Sit. Read. Breathe." sign in the tree planters. The hall paints each room's text onto the `SignFace` quad.                                                                                                                                                                                                                          |
| [make_reception.py](blender/make_reception.py)                     | `public/models/reception.glb`                                                                            | Welcome desk with its accessories and the two potted trees. The hall paints the `WelcomeFace` plaque.                                                                                                                                                                                                                                                                                                    |
| [make_poster.py](blender/make_poster.py)                           | `public/models/poster.glb`                                                                               | The hanging scroll poster (timber rods, brass finials, cord and hook). The hall paints the text from `shared/posters.js` onto its `PosterFace` quad.                                                                                                                                                                                                                                                     |
| [make_room.py](blender/make_room.py)                               | `public/models/room-rug.glb`, `room-table.glb`, `room-tree.glb`, `room-tv.glb`                           | The round woven rug; the central table (walnut-banded top, turned pedestal) with a vase of flowers, a candle and books; the potted tree in each room's corner; and the wall-mounted TV with soundbar in Zoom rooms, whose `ScreenFace` the hall paints. The "Accent" material takes the meeting's colour.                                                                                                |
| [make_shop_tree.py](blender/make_shop_tree.py)                     | `public/models/shop-tree.glb`                                                                            | The realistic potted fig opposite Misc items in the C.A. Shop: grown branches, textured bark and soil, and leafy sprigs on cut-out cards. The other shop trees and the meeting rooms use `room-tree.glb`.                                                                                                                                                                                                |
| [make_shop_nook.py](blender/make_shop_nook.py)                     | `public/models/shop-nook.glb`                                                                            | The seating nook opposite Misc items in the C.A. Shop: a velvet sofa, a slatted wall with the “One day at a time” sign, sconces and cabinets. The lamplight and soft shadows are baked into its textures, which takes a few minutes.                                                                                                                                                                     |
| [make_architecture.py](blender/make_architecture.py)               | `public/models/atrium-floor.glb`, `room-floor.glb`, `wall-hall.glb`, `wall-room.glb`, `wall-cornice.glb` | The atrium's limestone tiles with brass inlay and tree rings, each room's oak floor, and one-metre bays of panelled dado and crown moulding that the hall repeats along every wall (instanced). Each room's dado takes the meeting's colour. `src/surfaces.js` paints the stone, oak and plaster grain.                                                                                                  |
| [make_logo.py](blender/make_logo.py)                               | `public/models/ca-logo.glb`                                                                              | The large C.A. logo on the reception wall, traced from `public/ca-logo.png` (marching squares, then extruded in relief on a cream disc with a brass rim).                                                                                                                                                                                                                                                |
| [make_roof.py](blender/make_roof.py)                               | `public/models/atrium-truss.glb`, `atrium-roof.glb`, `room-ceiling.glb`                                  | The atrium's pitched glass roof: one king-post timber truss (repeated every 3 m by the hall), the ridge, purlins, glazing bars and a gable with its round window over each end wall. Also each room's coffered ceiling with a ceiling rose and drum pendant.                                                                                                                                             |
| [make_lights.py](blender/make_lights.py)                           | `public/models/hall-pendant.glb`                                                                         | The atrium's pendant lights: brass canopy, cord with collars, turned finial, a green bell-dome shade with cream lining and brass bands, and a glowing globe.                                                                                                                                                                                                                                             |
| [make_phone.py](blender/make_phone.py)                             | `public/models/phone.glb`, `phone-stand.glb`                                                             | The mobile phone and its walnut dock that stand on every room table and the reception desk. The hall paints the phone's `ScreenFace` (an idle screen, then iOS / Android buttons when it is picked up).                                                                                                                                                                                                  |
| [make_keytags.py](blender/make_keytags.py)                         | `public/models/shop/keytags.glb`                                                                         | Keytags for the shop, modelled from product photographs: newcomer to 20 years, with foil sunk into coloured plastic and the C.A. logo on the back. [outlines.py](blender/outlines.py) traces the logo and sets the lettering.                                                                                                                                                                            |
| [make_medallions.py](blender/make_medallions.py)                   | `public/models/shop/medallions.glb`                                                                      | Medallions for the shop, modelled from product photographs: raised lettering on aged bronze, and one in green enamel. The aging is a texture made by the script.                                                                                                                                                                                                                                         |
| [make_recovery_medallions.py](blender/make_recovery_medallions.py) | `public/models/shop/recovery-medallions.glb`                                                             | The coloured recovery medallions for the shop. They share one gold coin, and a table in the script sets each colour's enamel and the year it shows.                                                                                                                                                                                                                                                      |
| [make_pamphlets.py](blender/make_pamphlets.py)                     | `public/models/shop/pamphlets.glb`                                                                       | The pamphlets for the shop: one folded letter-size sheet and one cover layout, with a table in the script for each title and paper colour.                                                                                                                                                                                                                                                               |
| [make_books.py](blender/make_books.py)                             | `public/models/shop/books.glb`                                                                           | The six C.A. books: a block of pages in a soft cover (hard for the limited edition), with the store's cover pictures from `blender/book-covers`.                                                                                                                                                                                                                                                         |

To regenerate a model:

```bash
blender --background --python blender/make_avatar.py -- public/models/avatar.glb blender/avatar.blend
blender --background --python blender/make_chair.py -- public/models/chair.glb blender/chair.blend
blender --background --python blender/make_atrium_tree.py -- public/models/atrium-tree.glb blender/atrium-tree.blend
blender --background --python blender/make_door.py -- public/models blender/door.blend
blender --background --python blender/make_signs.py -- public/models blender/signs.blend
blender --background --python blender/make_reception.py -- public/models/reception.glb blender/reception.blend
blender --background --python blender/make_poster.py -- public/models/poster.glb blender/poster.blend
blender --background --python blender/make_room.py -- public/models blender/room.blend
blender --background --python blender/make_architecture.py -- public/models blender/architecture.blend
blender --background --python blender/make_logo.py -- public/ca-logo.png public/models/ca-logo.glb blender/logo.blend
blender --background --python blender/make_roof.py -- public/models blender/roof.blend
blender --background --python blender/make_lights.py -- public/models/hall-pendant.glb blender/lights.blend
blender --background --python blender/make_phone.py -- public/models blender/phone.blend
blender --background --python blender/make_shop.py -- public/models blender/shop.blend
blender --background --python blender/make_lectern.py -- public/models/lectern.glb blender/lectern.blend
blender --background --python blender/make_shop_tree.py -- public/models/shop-tree.glb blender/shop-tree.blend
blender --background --python blender/make_shop_nook.py -- public/models/shop-nook.glb blender/shop-nook.blend
blender --background --python blender/make_keytags.py -- public/ca-logo.png public/models/shop/keytags.glb blender/keytags.blend
blender --background --python blender/make_medallions.py -- public/ca-logo.png public/models/shop/medallions.glb blender/medallions.blend
blender --background --python blender/make_recovery_medallions.py -- public/ca-logo.png public/models/shop/recovery-medallions.glb blender/recovery-medallions.blend
blender --background --python blender/make_pamphlets.py -- public/ca-logo.png public/models/shop/pamphlets.glb blender/pamphlets.blend
blender --background --python blender/make_books.py -- blender/book-covers public/models/shop/books.glb blender/books.blend
```

The signs, reception, poster and room scripts share helpers in [blender/common.py](blender/common.py). (The `bpy` pip module works too: `python -m venv .venv && .venv/bin/pip install bpy`, then run the script with that interpreter.)

## Atrium music

**Music off** in the bottom toolbar starts a gentle original instrumental loop, synthesized locally with the Web Audio API. It is off by default, requires a click to start, and uses no audio downloads, streaming service, or microphone. A second toggle inside the reader lets you switch music on or off without closing your book. While seated at a tree, the volume slider adjusts its level. Music fades out and the audio context suspends inside any meeting room or when disconnected; it resumes in the atrium only if you previously enabled it. Leaving the hall closes the audio context and resets the toggle to off. Room voice and Zoom audio are separate from this background music.

## Meeting configuration

Edit [config/meetings.json](config/meetings.json) and restart the server. Config is validated at startup. These starter spaces are examples, not a schedule of official meetings.

```json
{
  "hallName": "The Gathering Hall",
  "meetings": [
    {
      "id": "a-new-day",
      "adminPinEnv": "ADMIN_PIN_A_NEW_DAY",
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
- `adminPinEnv` names the private environment variable holding this room's six-digit chairperson PIN. Use a different `ADMIN_PIN_` key for each room. Keep the digits out of this public file.
- `side`: `left` or `right`; `position`: the room's Z coordinate. The provided positions are `12`, `0`, and `-12`. Positions must be between -14 and 14, with at least 11 units between rooms on the same side.
- `capacity`: 2–16; determines the number of chairs and the server-enforced room limit.
- `zoomId`: `null` selects WebRTC. A string of 9–11 digits selects Zoom and adds an interactive screen to the room.
- `zoomPassword`: leave this empty, because this file is in a public repository. Set the passcode in the environment instead, as `ZOOM_PASSWORD_` plus the room's `id` in capitals with underscores (`ZOOM_PASSWORD_SERENITY_CIRCLE`). Either the typed passcode or the `pwd` value from a Zoom invite link works. It is supplied only to a guest admitted to that room when joining Zoom.
- `demo`: `true` prevents Zoom connection attempts for a sample room. Remove it or set it to `false` for a real meeting.
- `members`: keep this array empty in the file. Actual connected members, seat reservations, audio status, and occupancy are populated live in `/api/config` and the Socket.IO presence stream. Names are not written back to disk, and sample names are never counted as live participants.
- `schedule`: a human-readable schedule including the timezone. It does not automatically open/close a room.

**Serenity Circle** is connected to a real Zoom meeting, so joining it from a test or a local copy joins that meeting.

## Hall moderator

In the atrium, select **Claim Moderator** and enter the six digits stored in `MODERATOR_PIN`. This PIN must differ from every room PIN. The same provisioning and attempt limits described below apply. One moderator can hold the role at a time. It follows them between rooms until they leave the hall or disconnect.

The **Moderator** button in the header shows the total online. Open it from anywhere to see a live roster grouped by hallway and meeting room, including each person's role and hall audio status. Use the links to go directly to a room. The moderator can enter a full room without increasing the number of seats. The roster does not connect anyone to audio.

- In the hallway, select a person to manage hallway audio. In a meeting room, the moderator has **Chairperson controls** alongside the room's chairperson. The chairperson cannot moderate the moderator or undo a moderator's mute. Each mute lock ends when its issuer leaves that space or loses the role.
- To appoint someone, enter their room, select their name and choose **Grant Chairperson**. If the room already has a chairperson, confirm the transfer. The new chairperson keeps the role when the moderator moves on. They never need the room PIN for this appointment.
- **Remove from hall** is available everywhere in the moderator's roster. Confirming disconnects that person from the hall. This does not ban them from returning. Use **Kick out** in the current room to send someone to the atrium instead.

## Chairperson controls

`npm run dev` and `npm start` generate missing PINs in the ignored local `.env` file. The deployment script does the same in `/etc/gathering-hall.env` on the server. Existing PINs are preserved. To rotate a PIN, change its value to six digits (leading zeroes are fine) and restart the server. Share each PIN privately with the person responsible for that role.

Enter a room and select **Claim Chairperson**. Enter the room PIN to get the Chairperson tag on your name and open the live participant list. Five failed attempts in one minute temporarily pause claims for that room. There is one chairperson per room. Leaving, switching rooms or disconnecting releases the role.

Open **Chairperson controls** and select another participant.

- **Ask to mute** and **Ask to unmute** let the participant accept or decline. Only the participant can turn their microphone on.
- **Force mute** disables their microphone and silences playback for everyone on room audio. The mute lock lasts through audio reconnects. Asking them to unmute or either person leaving the room releases the lock and leaves the microphone off.
- **Kick out** asks for confirmation, releases their seat, closes room audio and returns them to the atrium. They can re-enter.

Microphone controls apply to hall audio. In a Zoom room, removing a hall participant closes their embedded screen. Zoom hosts manage Zoom audio and anyone connected through an external Zoom client.

## Zoom

This uses the official **Zoom Meeting SDK Component View**, hosted on a dedicated local page inside an iframe opened by the 3D room screen. The separate document keeps SDK styles and overlays isolated from the hall. A regular Zoom meeting URL is not used as an iframe. The SDK loads only when someone actually joins an embedded Zoom meeting.

1. Create a Zoom General app with Meeting SDK enabled.
2. Create a local `.env` file using [.env.example](.env.example) as the template.
3. Set `ZOOM_CLIENT_ID` and `ZOOM_CLIENT_SECRET` on the server. Do not use client-side `VITE_` variables for credentials.
4. Put the group's `zoomId` in the room's JSON configuration, without `demo`, and its passcode in `.env` as described above. On the deployed server, `/etc/gathering-hall.env` takes the place of `.env`.
5. Restart, enter that room, and select **Open Zoom screen → Join embedded meeting**.

The server issues attendee-only SDK signatures for configured meetings, only after checking the guest's room membership. Secrets and passcodes are excluded from the public config. The SDK controls its microphone/camera consent. Closing the panel leaves the embedded meeting. A separate **Open in Zoom** link is available for real meetings, including when SDK credentials have not been configured; a passcode may be requested there.

No account credentials or passcodes are included in the repository, so verify a live Zoom join after changing them. Account authorization, waiting room, registration, and host settings still apply. The current integration is for ordinary attendee meetings; it does not implement host login, registration tokens, or Zoom OAuth. Component View is primarily for desktop; use the external Zoom link on unsupported mobile browsers.

References: [Zoom Component View](https://developers.zoom.us/docs/meeting-sdk/web/component-view/import-sdk/), [join options](https://developers.zoom.us/docs/meeting-sdk/web/component-view/meetings-webinars/).

## WebRTC voice

In the atrium, select **Join hallway audio** or press **M** to listen without granting microphone access. **Unmute** or press **M** again to talk. The nearby count includes everyone in range who joined audio, including silent listeners. Use the speaker-off button to disconnect.

Hallway voices play at full volume within 1.5 metres, fade as people move apart, and cut off at 5 metres. The server uses each pair's positions, including tree seats, to open and close their connection. Returning within range reconnects automatically while both are on hallway audio. Anyone can walk into earshot. For a confidential conversation, use a private channel.

Entering any meeting disconnects hallway audio. In rooms without a Zoom ID, everyone on room audio hears each other at the same level regardless of distance. Joining starts muted. The listen-only option skips microphone access until you unmute. Leaving audio, changing rooms, leaving the hall, or disconnecting closes peer connections, removes audio elements, and stops microphone tracks.

Public STUN is included for development. Configure a TURN service for reliable communication across restrictive networks:

```dotenv
TURN_URL=turn:turn.example.org:3478,turns:turn.example.org:5349
TURN_USERNAME=your-provider-username
TURN_CREDENTIAL=your-provider-credential
```

With your own coturn server, set `TURN_SECRET` to its `static-auth-secret` instead of the username and credential. The server then issues each guest credentials that expire after 12 hours, as the deployed hall does.

The RTC configuration endpoint requires the guest's private session token. For public deployments, use short-lived TURN credentials; a fixed username and credential is intended for development or controlled deployments. Peer-to-peer connections may reveal participants' network addresses to one another. A TURN-only topology can be configured when your group's privacy requirements call for it. See [WebRTC TURN guidance](https://webrtc.org/getting-started/turn-server).

The WebRTC mesh is intended for small groups. The application server handles signaling and proximity updates. Audio travels between peers, with TURN relay when needed. Larger gatherings should use an SFU or Zoom.

## Deployment and scope

The hall runs on an Ubuntu 24.04 droplet at **https://165.245.226.167**. The files in [deploy/](deploy/) describe that server: Caddy terminates HTTPS and proxies to the Node service, and coturn relays voice for people behind restrictive networks.

```sh
deploy/deploy.sh          # test, build and publish the current code
deploy/deploy.sh --setup  # also apply changes made to the files in deploy/
```

Both use the `thegatheringhall` SSH host (override with `DEPLOY_HOST`). Deploying restarts the hall, which briefly disconnects everyone in it. `config/meetings.json` is published from this repository, so edit it here rather than on the server.

- **Domain:** add a DNS `A` record for `thegatheringhall.kalob.io` pointing to `165.245.226.167`. Nothing else is needed: Caddy fetches the certificate on the first visit. The IP address keeps working alongside it.
- **Secrets:** `/etc/gathering-hall.env` on the server holds the TURN secret and the Zoom credentials. After editing it, run `systemctl restart gathering-hall`; after changing `TURN_SECRET`, run `deploy/deploy.sh --setup` instead.
- **Logs:** `journalctl -u gathering-hall -f` (also `-u caddy` and `-u coturn`).

General notes:

- Run one Node server behind an HTTPS reverse proxy that supports WebSocket upgrades, and set `APP_ORIGIN` to the exact public origin (for example, `https://hall.example.org`), or several separated by commas.
- A single server holds live presence and reservations in memory. Server restarts clear presence; reconnecting clients return to the atrium with audio off. Multi-instance deployment would require shared state and a Socket.IO adapter.
- This is an open, nickname-based hall with PIN-protected chairperson controls. There is no member authentication, waiting room for WebRTC, or persistent membership database.
- The application does not record conversations or persist names. Zoom has its own privacy, consent, and recording controls. Remote fonts load from Google Fonts; system fonts are used if they are unavailable.
- This independent community project is not affiliated with or endorsed by Cocaine Anonymous World Services. It includes no official C.A. logo or claims of endorsement.

## Verification

```sh
npm test
npm run test:e2e
npm run build
```

Browser tests use an installed Google Chrome by default. To use Playwright Chromium instead, run `npx playwright install chromium` and `PLAYWRIGHT_CHANNEL=chromium npm run test:e2e`. Tests use synthetic media devices, not your microphone, and cover walking through doors, seating, the meeting directory, the sample Zoom screen, mobile navigation, a two-person WebRTC audio exchange, and media cleanup. Reading tests cover all 31 choices, search/filter, embedded and external URLs, keyboard/touch seating, mobile layout, music signal generation, room-based pause/resume, and audio cleanup. The regression tests intercept remote PDF requests so they do not depend on aa.org uptime; verify the live external viewer separately when updating links. Server tests cover capacity, exclusive meeting/tree seats, room isolation, disconnect cleanup, config validation, and Zoom access checks.

## Project structure

```text
config/meetings.json       Meeting definitions
config/reading-library.json Official A.A. PDF catalog
server/app.js             HTTP API, presence, seats, signaling, Zoom signatures
server/config.js          Startup validation and public config serialization
server/index.js           Development / production entry point
shared/layout.js          Room layout, chair positions, collision rules
shared/atrium.js          Shared tree positions and bench reservations
src/world.js              Three.js scene, first-person controls, doors, avatars
src/voice.js              WebRTC audio lifecycle and peer connections
src/atrium-music.js       Original ambient music and audio lifecycle
src/sounds.js              Door, page and bell effects, and the staff's greeting
src/ReadingLibrary.jsx    Searchable official PDF library and viewer
src/ZoomRoom.jsx          Zoom screen and same-origin frame messaging
src/zoom-frame.js         Lazy-loaded Zoom SDK in an isolated document
src/App.jsx               Welcome screen, directory, meeting controls, map
src/styles.css            Responsive visual design
deploy/                   Server configuration and deploy script
tests/                    Server and browser integration tests
```
