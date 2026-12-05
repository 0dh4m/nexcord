import { realtime } from "./realtime.js";
import { store } from "./store.js";
import { chooseRandom, createId } from "./utils.js";

const ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
];

export class VoiceClient {
  constructor() {
    this.localStream = null;
    this.cameraStream = null;
    this.screenStream = null;
    this.audioContext = null;
    this.analyser = null;
    this.analyserSource = null;
    this.analyserFrame = 0;
    this.mockTimer = 0;
    this.qualityTimer = 0;
    this.peers = new Map();
    this.remoteStreams = new Map();
    this.audioElements = new Map();
    this.hasWarnedMicrophone = false;
    this.hasWarnedCamera = false;
    this.hasWarnedScreen = false;
    this.remoteHandlerCleanup = [];
    this.joinedChannelId = null;
    this.bindSignaling();
  }

  bindSignaling() {
    this.remoteHandlerCleanup.push(
      realtime.on("voice:peers", (payload) => this.handleExistingPeers(payload)),
      realtime.on("voice:peer-joined", (payload) => this.handlePeerJoined(payload)),
      realtime.on("voice:peer-left", (payload) => this.handlePeerLeft(payload)),
      realtime.on("webrtc:offer", (payload) => this.handleOffer(payload)),
      realtime.on("webrtc:answer", (payload) => this.handleAnswer(payload)),
      realtime.on("webrtc:ice-candidate", (payload) => this.handleIceCandidate(payload)),
      realtime.on("system:notice", (payload) => {
        if (payload?.message) {
          store.addToast({
            title: "Realtime notice",
            message: payload.message,
            type: "info",
            icon: "bi-broadcast",
          });
        }
      }),
    );
  }

  get isLiveCapture() {
    return Boolean(this.localStream);
  }

  getCameraStream() {
    return this.cameraStream;
  }

  getScreenStream() {
    return this.screenStream;
  }

  getRemoteStream(userId) {
    return this.remoteStreams.get(userId) ?? null;
  }

  async join(serverId, channelId) {
    if (store.state.voice.connected) this.leave({ silent: true });
    const started = store.startVoiceSession(serverId, channelId);
    if (!started) return false;
    this.joinedChannelId = channelId;

    await this.startMicrophone();

    if (realtime.mode === "socket") {
      realtime.send("voice:join", {
        serverId,
        channelId,
        userId: store.state.data.currentUserId,
      });
    }

    if (!this.localStream) {
      this.startMockSpeakerLoop();
    }
    this.startQualityLoop();

    store.setConnectionMode(realtime.mode, realtime.mode === "socket");
    return true;
  }

  leave(options = {}) {
    if (this.joinedChannelId && realtime.mode === "socket") {
      realtime.send("voice:leave", { channelId: this.joinedChannelId });
    }
    this.joinedChannelId = null;
    this.stopAllMedia();
    this.closeAllPeers();
    this.stopMockSpeakerLoop();
    this.stopQualityLoop();
    store.endVoiceSession(options);
  }

  async startMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) {
      store.setVoiceControls({ captureMode: "mock" });
      return false;
    }
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !store.state.voice.muted;
      });
      store.setVoiceControls({ captureMode: "live", microphoneUnavailable: false });
      this.startAnalyser();
      return true;
    } catch (error) {
      store.setVoiceControls({ captureMode: "mock", microphoneUnavailable: true });
      if (!this.hasWarnedMicrophone) {
        this.hasWarnedMicrophone = true;
        store.addToast({
          title: "Microphone access unavailable",
          message: "Voice controls remain interactive in simulated-capture mode. Check browser permissions to use live audio.",
          type: "warning",
          icon: "bi-mic-mute",
          duration: 5_000,
        });
      }
      console.info("Microphone unavailable; using simulated voice capture.", error?.message);
      return false;
    }
  }

  toggleMute() {
    const muted = store.toggleVoiceMute();
    this.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
    if (realtime.mode === "socket") {
      realtime.send("voice:state", {
        channelId: this.joinedChannelId,
        muted,
        deafened: store.state.voice.deafened,
      });
    }
    return muted;
  }

  toggleDeafen() {
    const deafened = store.toggleVoiceDeafen();
    for (const audio of this.audioElements.values()) {
      audio.muted = deafened;
    }
    this.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = !store.state.voice.muted;
    });
    if (realtime.mode === "socket") {
      realtime.send("voice:state", {
        channelId: this.joinedChannelId,
        muted: store.state.voice.muted,
        deafened,
      });
    }
    return deafened;
  }

  async toggleCamera() {
    if (!store.state.voice.connected) return false;
    if (store.state.voice.camera) {
      this.stopCamera();
      store.setVoiceControls({ camera: false, cameraUnavailable: false });
      return false;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      store.setVoiceControls({ camera: true, cameraUnavailable: true });
      this.warnCamera();
      return true;
    }
    try {
      this.cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
        audio: false,
      });
      for (const { pc } of this.peers.values()) {
        for (const track of this.cameraStream.getVideoTracks()) {
          const sender = pc.getSenders().find((candidate) => candidate.track?.kind === "video");
          if (sender) sender.replaceTrack(track);
          else pc.addTrack(track, this.cameraStream);
        }
        this.renegotiate(pc);
      }
      store.setVoiceControls({ camera: true, cameraUnavailable: false });
      return true;
    } catch (error) {
      store.setVoiceControls({ camera: true, cameraUnavailable: true });
      this.warnCamera();
      console.info("Camera unavailable; showing a styled preview tile.", error?.message);
      return true;
    }
  }

  warnCamera() {
    if (this.hasWarnedCamera) return;
    this.hasWarnedCamera = true;
    store.addToast({
      title: "Camera preview unavailable",
      message: "NexCord is showing a designed placeholder tile. Grant camera access to enable live video.",
      type: "warning",
      icon: "bi-camera-video-off",
      duration: 4_600,
    });
  }

  async toggleScreenShare() {
    if (!store.state.voice.connected) return false;
    if (store.state.voice.screen) {
      this.stopScreenShare();
      return false;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      store.setVoiceControls({ screen: true, screenUnavailable: true });
      this.warnScreen();
      return true;
    }
    try {
      this.screenStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30, max: 60 } },
        audio: false,
      });
      const [track] = this.screenStream.getVideoTracks();
      track.addEventListener("ended", () => {
        if (store.state.voice.screen) this.stopScreenShare();
      });
      for (const { pc } of this.peers.values()) {
        for (const screenTrack of this.screenStream.getVideoTracks()) {
          const sender = pc
            .getSenders()
            .find((candidate) => candidate.track?.kind === "video" && candidate !== pc.getSenders()[0]);
          if (sender) sender.replaceTrack(screenTrack);
          else pc.addTrack(screenTrack, this.screenStream);
        }
        this.renegotiate(pc);
      }
      store.setVoiceControls({ screen: true, screenUnavailable: false });
      store.addToast({
        title: "Screen sharing started",
        message: "Your preview is visible in the voice stage.",
        type: "success",
        icon: "bi-display",
        duration: 3_000,
      });
      return true;
    } catch (error) {
      store.setVoiceControls({ screen: true, screenUnavailable: true });
      this.warnScreen();
      console.info("Screen capture unavailable; showing a simulated stage.", error?.message);
      return true;
    }
  }

  warnScreen() {
    if (this.hasWarnedScreen) return;
    this.hasWarnedScreen = true;
    store.addToast({
      title: "Screen capture restricted",
      message: "The browser blocked display capture. NexCord switched to a local simulated share state so the flow remains testable.",
      type: "warning",
      icon: "bi-display",
      duration: 5_200,
    });
  }

  stopCamera() {
    const cameraTracks = new Set(this.cameraStream?.getTracks() ?? []);
    for (const { pc } of this.peers.values()) {
      for (const sender of pc.getSenders()) {
        if (sender.track && cameraTracks.has(sender.track)) {
          sender.replaceTrack(null).catch(() => {});
        }
      }
    }
    for (const track of cameraTracks) track.stop();
    this.cameraStream = null;
  }

  stopScreenShare() {
    const screenTracks = new Set(this.screenStream?.getTracks() ?? []);
    const cameraTrack = this.cameraStream?.getVideoTracks()[0] ?? null;
    for (const { pc } of this.peers.values()) {
      let changed = false;
      for (const sender of pc.getSenders()) {
        if (sender.track && screenTracks.has(sender.track)) {
          sender.replaceTrack(cameraTrack).catch(() => {});
          changed = true;
        }
      }
      if (changed) this.renegotiate(pc);
    }
    for (const track of screenTracks) track.stop();
    this.screenStream = null;
    store.setVoiceControls({ screen: false, screenUnavailable: false });
  }

  stopAllMedia() {
    for (const track of this.localStream?.getTracks() ?? []) track.stop();
    this.localStream = null;
    this.stopCamera();
    if (this.screenStream) {
      for (const track of this.screenStream.getTracks()) track.stop();
      this.screenStream = null;
    }
    this.stopAnalyser();
    for (const audio of this.audioElements.values()) audio.remove();
    this.audioElements.clear();
    this.remoteStreams.clear();
  }

  startAnalyser() {
    if (!this.localStream || this.audioContext) return;
    try {
      this.audioContext = new AudioContext();
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyserSource = this.audioContext.createMediaStreamSource(this.localStream);
      this.analyserSource.connect(this.analyser);
      const samples = new Uint8Array(this.analyser.fftSize);
      let wasSpeaking = false;

      const measure = () => {
        if (!this.analyser) return;
        this.analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          sum += normalized * normalized;
        }
        const rms = Math.sqrt(sum / samples.length);
        const speaking = rms > 0.045 && !store.state.voice.muted && !store.state.voice.deafened;
        if (speaking !== wasSpeaking) {
          wasSpeaking = speaking;
          if (speaking) store.setVoiceSpeaking(store.state.data.currentUserId);
          else if (store.state.voice.speakingUserId === store.state.data.currentUserId) {
            store.setVoiceSpeaking(null);
          }
        }
        this.analyserFrame = window.requestAnimationFrame(measure);
      };
      this.analyserFrame = window.requestAnimationFrame(measure);
    } catch (error) {
      console.info("Audio analyser unavailable.", error?.message);
    }
  }

  stopAnalyser() {
    window.cancelAnimationFrame(this.analyserFrame);
    this.analyserFrame = 0;
    this.analyserSource?.disconnect();
    this.analyser?.disconnect();
    this.analyserSource = null;
    this.analyser = null;
    this.audioContext?.close().catch(() => {});
    this.audioContext = null;
  }

  startMockSpeakerLoop() {
    this.stopMockSpeakerLoop();
    const tick = () => {
      if (!store.state.voice.connected || this.localStream) return;
      const participants = store.state.voice.participants.filter(
        (participant) => participant.userId !== store.state.data.currentUserId,
      );
      if (!participants.length) return;
      const speaking = Math.random() > 0.35 ? chooseRandom(participants) : null;
      store.setVoiceSpeaking(speaking?.userId ?? null);
    };
    this.mockTimer = window.setInterval(tick, 3_400);
    window.setTimeout(tick, 600);
  }

  stopMockSpeakerLoop() {
    window.clearInterval(this.mockTimer);
    this.mockTimer = 0;
  }

  startQualityLoop() {
    this.stopQualityLoop();
    this.qualityTimer = window.setInterval(() => {
      if (!store.state.voice.connected) return;
      store.setVoiceControls({
        latency: store.state.voice.connecting
          ? 84
          : Math.max(24, Math.min(72, 35 + Math.round(Math.random() * 12))),
      });
    }, 4_800);
  }

  stopQualityLoop() {
    window.clearInterval(this.qualityTimer);
    this.qualityTimer = 0;
  }

  /* ------------------------------------------------------------------ */
  /* WebRTC peer scaffolding                                            */
  /* ------------------------------------------------------------------ */

  ensurePeer(peerId, { userId = null, initiator = false } = {}) {
    if (!peerId || peerId === "self") return null;
    if (this.peers.has(peerId)) return this.peers.get(peerId);
    if (typeof RTCPeerConnection === "undefined") return null;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const entry = { pc, userId, initiator };
    this.peers.set(peerId, entry);

    for (const track of this.localStream?.getTracks() ?? []) {
      pc.addTrack(track, this.localStream);
    }
    for (const track of this.cameraStream?.getTracks() ?? []) {
      pc.addTrack(track, this.cameraStream);
    }

    pc.onicecandidate = (event) => {
      if (!event.candidate || realtime.mode !== "socket") return;
      realtime.send("webrtc:ice-candidate", {
        targetSocketId: peerId,
        candidate: event.candidate,
        channelId: this.joinedChannelId,
        userId: store.state.data.currentUserId,
      });
    };

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (!stream) return;
      this.remoteStreams.set(userId ?? peerId, stream);
      this.attachRemoteAudio(stream, userId ?? peerId);
      this.ensureParticipant(userId, { video: stream.getVideoTracks().length > 0 });
      store.setVoiceControls({
        participants: [...store.state.voice.participants],
      });
    };

    pc.onconnectionstatechange = () => {
      if (["failed", "closed", "disconnected"].includes(pc.connectionState)) {
        this.removePeer(peerId);
      }
    };

    if (initiator) this.createOffer(peerId);
    return entry;
  }

  async createOffer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    try {
      const offer = await entry.pc.createOffer();
      await entry.pc.setLocalDescription(offer);
      realtime.send("webrtc:offer", {
        targetSocketId: peerId,
        description: entry.pc.localDescription,
        channelId: this.joinedChannelId,
        userId: store.state.data.currentUserId,
      });
    } catch (error) {
      console.info("Could not create WebRTC offer.", error?.message);
    }
  }

  async renegotiate(pc) {
    if (realtime.mode !== "socket") return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const peer = [...this.peers.entries()].find(([, entry]) => entry.pc === pc);
      if (!peer) return;
      realtime.send("webrtc:offer", {
        targetSocketId: peer[0],
        description: pc.localDescription,
        channelId: this.joinedChannelId,
        userId: store.state.data.currentUserId,
      });
    } catch (error) {
      console.info("WebRTC renegotiation skipped.", error?.message);
    }
  }

  async handleExistingPeers(payload = {}) {
    if (payload.channelId && payload.channelId !== this.joinedChannelId) return;
    for (const peer of payload.peers ?? []) {
      if (!peer.socketId || peer.userId === store.state.data.currentUserId) continue;
      this.ensurePeer(peer.socketId, { userId: peer.userId, initiator: true });
    }
  }

  handlePeerJoined(payload = {}) {
    if (!payload.socketId || payload.channelId !== this.joinedChannelId) return;
    if (payload.userId === store.state.data.currentUserId) return;
    this.ensureParticipant(payload.userId);
  }

  handlePeerLeft(payload = {}) {
    if (payload.channelId && payload.channelId !== this.joinedChannelId) return;
    if (payload.socketId) this.removePeer(payload.socketId);
    if (payload.userId) {
      const participants = store.state.voice.participants.filter(
        (participant) => participant.userId !== payload.userId,
      );
      store.setVoiceParticipants(participants);
    }
  }

  async handleOffer(payload = {}) {
    if (payload.channelId && payload.channelId !== this.joinedChannelId) return;
    const from = payload.fromSocketId ?? payload.from;
    if (!from) return;
    const entry = this.ensurePeer(from, { userId: payload.userId, initiator: false });
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(payload.description);
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      realtime.send("webrtc:answer", {
        targetSocketId: from,
        description: entry.pc.localDescription,
        channelId: this.joinedChannelId,
        userId: store.state.data.currentUserId,
      });
    } catch (error) {
      console.info("Could not answer WebRTC offer.", error?.message);
    }
  }

  async handleAnswer(payload = {}) {
    const from = payload.fromSocketId ?? payload.from;
    const entry = this.peers.get(from);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(payload.description);
    } catch (error) {
      console.info("Could not apply WebRTC answer.", error?.message);
    }
  }

  async handleIceCandidate(payload = {}) {
    const from = payload.fromSocketId ?? payload.from;
    const entry = this.peers.get(from);
    if (!entry || !payload.candidate) return;
    try {
      await entry.pc.addIceCandidate(payload.candidate);
    } catch (error) {
      console.info("Could not add ICE candidate.", error?.message);
    }
  }

  ensureParticipant(userId, patch = {}) {
    if (!userId) return;
    const existing = store.state.voice.participants.find(
      (participant) => participant.userId === userId,
    );
    if (existing) {
      store.setVoiceParticipants(
        store.state.voice.participants.map((participant) =>
          participant.userId === userId ? { ...participant, ...patch } : participant,
        ),
      );
      return;
    }
    store.setVoiceParticipants([
      ...store.state.voice.participants,
      {
        userId,
        muted: false,
        speaking: false,
        video: false,
        ...patch,
      },
    ]);
  }

  attachRemoteAudio(stream, userId) {
    let audio = this.audioElements.get(userId);
    if (!audio) {
      audio = document.createElement("audio");
      audio.autoplay = true;
      audio.playsInline = true;
      audio.dataset.voiceUserId = userId;
      document.body.append(audio);
      this.audioElements.set(userId, audio);
    }
    audio.srcObject = stream;
    audio.muted = store.state.voice.deafened;
    audio.play().catch(() => {
      console.info("Remote audio is waiting for a user gesture.");
    });
  }

  removePeer(peerId) {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    entry.pc.close();
    this.peers.delete(peerId);
    const userId = entry.userId ?? null;
    if (userId) {
      const stillConnected = [...this.peers.values()].some(
        (candidate) => candidate.userId === userId,
      );
      if (!stillConnected) this.detachRemoteMedia(userId);
    } else {
      this.detachRemoteMedia(peerId);
    }
  }

  detachRemoteMedia(userId) {
    const audio = this.audioElements.get(userId);
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      this.audioElements.delete(userId);
    }
    this.remoteStreams.delete(userId);
  }

  closeAllPeers() {
    for (const { pc } of this.peers.values()) pc.close();
    this.peers.clear();
  }

  destroy() {
    this.leave({ silent: true });
    for (const cleanup of this.remoteHandlerCleanup) cleanup();
    this.remoteHandlerCleanup = [];
  }
}

export const voiceClient = new VoiceClient();
