export class RoomVoice {
  constructor(socket, onState, sessionToken) {
    this.socket = socket;
    this.onState = onState;
    this.sessionToken = sessionToken;
    this.peers = new Map();
    this.audio = new Map();
    this.pending = new Map();
    this.stream = null;
    this.roomId = null;
    this.generation = 0;
    this.muted = true;
    this.connected = false;
    this.handleSignal = (data) =>
      this.signal(data).catch(() =>
        this.onState({
          error: 'A voice connection could not be established. Rejoin audio to try again.',
        }),
      );
    this.handleLeft = ({ id }) => this.removePeer(id);
    socket.on('voice:signal', this.handleSignal);
    socket.on('voice:left', this.handleLeft);
  }
  async join(roomId, listenOnly = false) {
    this.leave();
    const generation = this.generation;
    this.roomId = roomId;
    this.onState({ status: 'connecting', muted: true, error: '' });
    try {
      if (!window.isSecureContext || !window.RTCPeerConnection)
        throw new Error('Voice needs HTTPS or localhost and a browser with WebRTC support.');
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
      const result = await this.socket.timeout(7000).emitWithAck('voice:join', {});
      if (generation !== this.generation) return;
      if (result.error) throw new Error(result.error);
      this.connected = true;
      for (const id of result.peers) {
        const peer = this.createPeer(id);
        await peer.setLocalDescription(await peer.createOffer());
        if (generation !== this.generation) return;
        this.socket.emit('voice:signal', { to: id, description: peer.localDescription });
      }
      this.onState({
        status: 'connected',
        muted: true,
        listenOnly,
        error: '',
        blockedAudio: false,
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
      if (candidate && this.roomId)
        this.socket.emit('voice:signal', { to: id, candidate: candidate.toJSON() });
    };
    peer.ontrack = ({ track: remoteTrack, streams }) => {
      let audio = this.audio.get(id);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.setAttribute('playsinline', '');
        document.body.appendChild(audio);
        this.audio.set(id, audio);
      }
      audio.srcObject = streams[0] || new MediaStream([remoteTrack]);
      audio.play().catch(() => this.onState({ blockedAudio: true }));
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
  async signal({ from, roomId, description, candidate }) {
    if (this.roomId !== roomId) return;
    const generation = this.generation;
    if (candidate && !this.peers.has(from)) {
      const queue = this.pending.get(from) || [];
      queue.push(candidate);
      this.pending.set(from, queue);
      return;
    }
    const peer = this.createPeer(from, description?.type === 'offer');
    if (description) {
      await peer.setRemoteDescription(description);
      if (generation !== this.generation) return;
      for (const ice of this.pending.get(from) || []) await peer.addIceCandidate(ice);
      this.pending.delete(from);
      if (description.type === 'offer') {
        const transceiver = peer
          .getTransceivers()
          .find((item) => item.receiver.track.kind === 'audio');
        transceiver.direction = 'sendrecv';
        const track = this.stream?.getAudioTracks()[0];
        if (track) await transceiver.sender.replaceTrack(track);
        await peer.setLocalDescription(await peer.createAnswer());
        if (generation !== this.generation) return;
        this.socket.emit('voice:signal', { to: from, description: peer.localDescription });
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
  async toggleMute() {
    if (!this.connected) return;
    const generation = this.generation;
    try {
      if (!this.stream) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
          video: false,
        });
        if (generation !== this.generation) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        this.stream = stream;
        for (const peer of this.peers.values())
          await peer.getTransceivers()[0].sender.replaceTrack(stream.getAudioTracks()[0]);
      }
      this.muted = !this.muted;
      this.stream.getAudioTracks().forEach((track) => {
        track.enabled = !this.muted;
      });
      this.socket.emit('voice:mute', { muted: this.muted });
      this.onState({ muted: this.muted, listenOnly: false, error: '' });
    } catch {
      this.onState({
        error: 'Allow microphone access in your browser to speak. You can continue listening.',
      });
    }
  }
  async resumeAudio() {
    try {
      await Promise.all([...this.audio.values()].map((audio) => audio.play()));
      this.onState({ blockedAudio: false });
    } catch {
      this.onState({
        error: 'Your browser is blocking playback. Check the sound permission for this site.',
      });
    }
  }
  removePeer(id) {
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
    if (this.roomId && this.socket.connected) this.socket.emit('voice:leave');
    for (const id of this.peers.keys()) this.removePeer(id);
    this.pending.clear();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.roomId = null;
    this.connected = false;
    this.muted = true;
    this.onState({
      status: 'idle',
      muted: true,
      error: '',
      blockedAudio: false,
      listenOnly: false,
    });
  }
  dispose() {
    this.leave();
    this.socket.off('voice:signal', this.handleSignal);
    this.socket.off('voice:left', this.handleLeft);
  }
}
