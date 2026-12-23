export class RoomVoice {
  constructor(socket, onState, sessionToken) {
    this.socket = socket;
    this.onState = onState;
    this.sessionToken = sessionToken;
    this.peers = new Map();
    this.audio = new Map();
    this.pending = new Map();
    this.stream = null;
    // null is the hallway, undefined means audio is off.
    this.roomId = undefined;
    this.nearby = new Map();
    this.context = null;
    this.generation = 0;
    this.silenced = new Set();
    this.muteRevision = 0;
    this.muted = true;
    this.connected = false;
    this.handleSignal = (data) => {
      const result = this.signal(data);
      const peer = this.peers.get(data.from);
      result.catch(() => this.connectionError(data.from, peer));
    };
    this.handleNearby = (data) => this.updateNearby(data);
    this.handleLeft = ({ id, linkId }) => {
      if (linkId === this.nearby.get(id)?.linkId) this.removePeer(id);
    };
    socket.on('voice:nearby', this.handleNearby);
    socket.on('voice:signal', this.handleSignal);
    socket.on('voice:left', this.handleLeft);
  }
  async join(roomId, listenOnly = false) {
    this.leave();
    const generation = this.generation;
    this.onState({ status: 'connecting', muted: true, error: '' });
    try {
      if (!window.isSecureContext || !window.RTCPeerConnection)
        throw new Error('Voice needs HTTPS or localhost and a browser with WebRTC support.');
      if (roomId === null) {
        // Start during the user's click, before the first network request.
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) throw new Error('This browser does not support hallway audio.');
        const context = new AudioContext();
        this.context = context;
        context.onstatechange = () => {
          if (this.context === context) this.onState({ blockedAudio: context.state !== 'running' });
        };
        context.resume().catch(() => {
          if (this.context === context) this.onState({ blockedAudio: true });
        });
      }
      const response = await fetch('/api/rtc-config', {
        headers: { 'X-Session-Token': this.sessionToken() },
      });
      const config = await response.json();
      if (!response.ok) throw new Error(config.error);
      if (generation !== this.generation) return;
      this.iceServers = config.iceServers;
      if (!listenOnly) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        if (generation !== this.generation) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        this.stream = stream;
        this.stream.getAudioTracks().forEach((track) => {
          track.enabled = false;
        });
      }
      this.roomId = roomId;
      const result = await this.socket.timeout(7000).emitWithAck('voice:join', { roomId });
      if (generation !== this.generation) return;
      if (result.error) throw new Error(result.error);
      this.connected = true;
      for (const id of result.peers) {
        await this.offer(id, this.createPeer(id));
        if (generation !== this.generation) return;
      }
      this.onState({
        status: 'connected',
        muted: true,
        listenOnly,
        error: '',
        blockedAudio: Boolean(this.context && this.context.state !== 'running'),
      });
    } catch (error) {
      if (generation !== this.generation) return;
      this.leave();
      this.onState({
        status: 'idle',
        error:
          error.name === 'NotAllowedError'
            ? 'Microphone access was not granted. You can still listen without a microphone.'
            : error.message || 'Unable to join audio. Please try again.',
      });
    }
  }
  updateNearby({ id, linkId, gain, initiate }) {
    if (this.roomId !== null) return;
    const existing = this.nearby.get(id);
    if (existing?.linkId === linkId) {
      existing.gain = gain;
      if (!this.silenced.has(id))
        existing.node.gain.setTargetAtTime(gain, this.context.currentTime, 0.035);
      return;
    }
    if (existing) this.removePeer(id);
    const node = this.context.createGain();
    node.gain.value = this.silenced.has(id) ? 0 : gain;
    node.connect(this.context.destination);
    this.nearby.set(id, { linkId, node, gain });
    this.onState({ nearby: this.nearby.size });
    const peer = this.createPeer(id, !initiate);
    if (initiate) this.offer(id, peer).catch(() => this.connectionError(id, peer));
  }
  connectionError(id, peer) {
    if (peer && this.peers.get(id) === peer)
      this.onState({
        error: 'A voice connection could not be established. Rejoin audio to try again.',
      });
  }
  async offer(id, peer) {
    await peer.setLocalDescription(await peer.createOffer());
    this.sendSignal(id, peer, { description: peer.localDescription });
  }
  sendSignal(id, peer, data) {
    if (this.peers.get(id) !== peer) return;
    this.socket.emit('voice:signal', { to: id, linkId: this.nearby.get(id)?.linkId, ...data });
  }
  createPeer(id, answering = false) {
    if (this.peers.has(id)) return this.peers.get(id);
    const peer = new RTCPeerConnection({ iceServers: this.iceServers });
    // The answering side adopts the offered transceiver after setRemoteDescription.
    // Pre-creating one there can leave its microphone on an unnegotiated sender.
    if (!answering) {
      const track = this.stream?.getAudioTracks()[0];
      peer.addTransceiver(track || 'audio', { direction: 'sendrecv' });
    }
    peer.onicecandidate = ({ candidate }) => {
      if (candidate) this.sendSignal(id, peer, { candidate: candidate.toJSON() });
    };
    peer.ontrack = ({ track: remoteTrack, streams }) => {
      if (this.peers.get(id) !== peer) return;
      const link = this.nearby.get(id);
      let audio = this.audio.get(id);
      if (!audio) {
        audio = document.createElement('audio');
        // Keep the remote stream playing for WebRTC, but route all hallway
        // sound through Web Audio so mobile devices also respect the gain.
        audio.muted = Boolean(link) || this.silenced.has(id);
        audio.autoplay = true;
        audio.setAttribute('playsinline', '');
        document.body.appendChild(audio);
        this.audio.set(id, audio);
      }
      audio.srcObject = streams[0] || new MediaStream([remoteTrack]);
      if (link) {
        link.source?.disconnect();
        link.source = this.context.createMediaStreamSource(audio.srcObject);
        link.source.connect(link.node);
      }
      audio.play().catch(() => {
        if (this.peers.get(id) === peer) this.onState({ blockedAudio: true });
      });
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'failed')
        this.onState({
          error: 'A participant could not connect. The host may need to configure a TURN server.',
        });
    };
    this.peers.set(id, peer);
    return peer;
  }
  async signal({ from, roomId, linkId, description, candidate }) {
    if (this.roomId === undefined || this.roomId !== roomId) return;
    if (roomId === null && (!linkId || linkId !== this.nearby.get(from)?.linkId)) return;
    if (candidate && !this.peers.has(from)) {
      const queue = this.pending.get(from) || [];
      queue.push(candidate);
      this.pending.set(from, queue);
      return;
    }
    const peer = this.createPeer(from, description?.type === 'offer');
    if (description) {
      await peer.setRemoteDescription(description);
      if (this.peers.get(from) !== peer) return;
      const pending = this.pending.get(from) || [];
      this.pending.delete(from);
      for (const ice of pending) await peer.addIceCandidate(ice);
      if (description.type === 'offer') {
        const transceiver = peer
          .getTransceivers()
          .find((item) => item.receiver.track.kind === 'audio');
        transceiver.direction = 'sendrecv';
        const track = this.stream?.getAudioTracks()[0];
        if (track) await transceiver.sender.replaceTrack(track);
        await peer.setLocalDescription(await peer.createAnswer());
        this.sendSignal(from, peer, { description: peer.localDescription });
      }
    } else if (candidate) {
      if (peer.remoteDescription) await peer.addIceCandidate(candidate);
      else {
        const queue = this.pending.get(from) || [];
        queue.push(candidate);
        this.pending.set(from, queue);
      }
    }
  }
  syncModeration(guests) {
    const previous = this.silenced;
    this.silenced = new Set(guests.filter((guest) => guest.forceMuted).map((guest) => guest.id));
    // Room audio travels directly between peers. Silence playback on every
    // listener as well as disabling the sender's actual microphone track.
    for (const [id, audio] of this.audio) {
      if (this.roomId) audio.muted = this.silenced.has(id);
    }
    // In the hallway Web Audio bypasses the muted HTML audio element.
    for (const [id, link] of this.nearby) {
      if (previous.has(id) === this.silenced.has(id)) continue;
      const now = this.context.currentTime;
      link.node.gain.cancelScheduledValues(now);
      link.node.gain.setValueAtTime(this.silenced.has(id) ? 0 : link.gain, now);
    }
    if (!previous.has(this.socket.id) && this.silenced.has(this.socket.id)) {
      this.muteRevision++;
      this.muted = true;
      this.stream?.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });
      this.onState({ muted: true });
    }
  }
  async toggleMute(muted = !this.muted) {
    if (
      !this.connected ||
      this.requestingMic ||
      this.silenced.has(this.socket.id) ||
      muted === this.muted
    )
      return;
    const generation = this.generation;
    const revision = this.muteRevision;
    try {
      if (!this.stream) {
        this.requestingMic = true;
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        if (generation !== this.generation) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        const track = stream.getAudioTracks()[0];
        track.enabled = false;
        this.stream = stream;
        for (const peer of this.peers.values()) {
          // An answering peer may still be waiting for its first offer.
          await peer.getTransceivers()[0]?.sender.replaceTrack(track);
          if (generation !== this.generation) return;
        }
      }
      if (revision !== this.muteRevision) return;
      this.muted = muted;
      this.stream.getAudioTracks().forEach((track) => {
        track.enabled = !this.muted;
      });
      this.socket.emit('voice:mute', { muted: this.muted });
      this.onState({ muted: this.muted, listenOnly: false, error: '' });
    } catch {
      if (generation !== this.generation) return;
      this.onState({
        error: 'Allow microphone access in your browser to speak. You can continue listening.',
      });
    } finally {
      if (generation === this.generation) this.requestingMic = false;
    }
  }
  async resumeAudio() {
    try {
      await Promise.all([
        this.context?.resume(),
        ...[...this.audio.values()].map((audio) => audio.play()),
      ]);
      this.onState({ blockedAudio: false });
    } catch {
      this.onState({
        error: 'Your browser is blocking playback. Check the sound permission for this site.',
      });
    }
  }
  removePeer(id) {
    const link = this.nearby.get(id);
    if (link) {
      link.source?.disconnect();
      link.node.disconnect();
      this.nearby.delete(id);
      this.onState({ nearby: this.nearby.size });
    }
    this.peers.get(id)?.close();
    this.peers.delete(id);
    this.pending.delete(id);
    const audio = this.audio.get(id);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      this.audio.delete(id);
    }
  }
  leave() {
    this.generation++;
    if (this.roomId !== undefined && this.socket.connected) this.socket.emit('voice:leave');
    for (const id of this.peers.keys()) this.removePeer(id);
    this.pending.clear();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.context?.close();
    this.context = null;
    this.roomId = undefined;
    this.requestingMic = false;
    this.connected = false;
    this.muted = true;
    this.onState({
      status: 'idle',
      muted: true,
      error: '',
      blockedAudio: false,
      listenOnly: false,
      nearby: 0,
    });
  }
  dispose() {
    this.leave();
    this.socket.off('voice:signal', this.handleSignal);
    this.socket.off('voice:nearby', this.handleNearby);
    this.socket.off('voice:left', this.handleLeft);
  }
}
