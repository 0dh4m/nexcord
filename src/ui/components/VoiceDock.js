import {
  escapeHtml,
  formatDuration,
  getStatusMeta,
} from "../../core/utils.js";
import {
  avatarMarkup,
  relativeVoiceStatus,
} from "./common.js";

export class VoiceDock {
  constructor(store, voiceClient) {
    this.store = store;
    this.voiceClient = voiceClient;
    this.root = document.getElementById("voice-dock");
  }

  tick() {
    const voice = this.store.state.voice;
    if (!voice.connected || !voice.roomStartedAt) return;
    const text = formatDuration(Math.floor((Date.now() - voice.roomStartedAt) / 1000));
    for (const node of this.root.querySelectorAll("[data-voice-duration]")) {
      node.textContent = text;
    }
  }

  render() {
    const state = this.store.state;
    const voice = state.voice;
    if (!voice.connected) {
      this.root.innerHTML = "";
      this.root.className = "voice-dock-root";
      return;
    }
    const server = state.data.servers.find((candidate) => candidate.id === voice.serverId);
    const channel = server?.channels.find((candidate) => candidate.id === voice.channelId);
    if (!channel || !server) {
      this.root.innerHTML = "";
      return;
    }

    const quality = relativeVoiceStatus(voice.latency);
    const collapsed = state.ui.voiceDockCollapsed;
    const duration = voice.roomStartedAt ? Math.floor((Date.now() - voice.roomStartedAt) / 1000) : 0;
    const participants = voice.participants
      .map((participant) => ({
        ...participant,
        user: state.data.users[participant.userId],
      }))
      .filter((participant) => participant.user);
    const localParticipant = participants.find(
      (participant) => participant.userId === state.data.currentUserId,
    );

    this.root.className = `voice-dock-root ${collapsed ? "is-collapsed" : "is-expanded"} ${voice.screen ? "has-screen-share" : ""}`;

    if (collapsed) {
      this.root.innerHTML = `<button class="voice-mini" type="button" data-action="toggle-voice-dock" aria-label="Expand voice stage">
        <span class="voice-mini__icon"><i class="bi bi-soundwave"></i></span>
        <span class="voice-mini__copy"><strong>${escapeHtml(channel.name)}</strong><small>${quality.label} · <span data-voice-duration>${formatDuration(duration)}</span></small></span>
        <span class="voice-mini__people">${participants
          .slice(0, 3)
          .map((participant) => avatarMarkup(participant.user, { size: "xs", showStatus: false }))
          .join("")}</span>
        <i class="bi bi-chevron-up"></i>
      </button>`;
      return;
    }

    this.root.innerHTML = `
      <section class="voice-stage" aria-label="Voice room">
        <header class="voice-stage__header">
          <div class="voice-stage__title">
            <span class="voice-stage__live"><span class="voice-live-dot"></span> Voice</span>
            <h2>${escapeHtml(channel.name)}</h2>
            <p>${escapeHtml(server.name)} · ${voice.connecting ? "Connecting" : `<span data-voice-duration>${formatDuration(duration)}</span>`}</p>
          </div>
          <div class="voice-stage__header-actions">
            <span class="voice-quality voice-quality--${quality.tone}" title="${quality.label} connection">
              <i class="bi ${quality.icon}"></i>
              ${quality.label} · ${voice.latency}ms
            </span>
            <button class="icon-button icon-button--sm" type="button" data-action="toggle-voice-dock" aria-label="Minimize voice stage" data-tooltip="Minimize">
              <i class="bi bi-chevron-down"></i>
            </button>
          </div>
        </header>

        <div class="voice-stage__body">
          ${
            voice.screen
              ? `<div class="screen-share-tile ${voice.screenUnavailable ? "is-simulated" : ""}">
                  ${
                    voice.screenUnavailable
                      ? `<div class="screen-share-fallback">
                          <span class="screen-share-fallback__grid" aria-hidden="true"></span>
                          <i class="bi bi-display"></i>
                          <strong>Screen share preview</strong>
                          <small>Display capture is restricted in this environment. The UI state is preserved for testing.</small>
                        </div>`
                      : `<video data-screen-video autoplay muted playsinline></video>`
                  }
                  <span class="screen-share-tile__label"><i class="bi bi-display"></i> ${escapeHtml(
                    state.data.users[state.data.currentUserId].displayName,
                  )}'s screen</span>
                  <button class="screen-share-tile__stop" type="button" data-action="toggle-screen" aria-label="Stop screen share"><i class="bi bi-x-lg"></i></button>
                </div>`
              : ""
          }

          <div class="voice-grid voice-grid--${Math.min(participants.length, 4)}">
            ${participants
              .map((participant) => {
                const isLocal = participant.userId === state.data.currentUserId;
                const speaking = voice.speakingUserId === participant.userId;
                const remoteStream = !isLocal
                  ? this.voiceClient.getRemoteStream(participant.userId)
                  : null;
                const hasRemoteVideo = Boolean(remoteStream?.getVideoTracks().length);
                const showCamera =
                  isLocal && voice.camera ? !voice.cameraUnavailable && this.voiceClient.getCameraStream() : hasRemoteVideo;
                return `<article class="voice-tile ${speaking ? "is-speaking" : ""} ${isLocal ? "is-local" : ""}">
                  ${
                    showCamera
                      ? `<video ${isLocal ? "data-local-video" : `data-remote-video="${participant.userId}"`} autoplay muted playsinline></video>`
                      : isLocal && voice.camera && voice.cameraUnavailable
                        ? `<div class="voice-tile__fallback">
                            <span class="camera-grid" aria-hidden="true"></span>
                            <i class="bi bi-camera-video-off"></i>
                            <small>Camera preview</small>
                          </div>`
                        : `<div class="voice-tile__avatar">${avatarMarkup(participant.user, { size: "xl", showStatus: false })}</div>`
                  }
                  <div class="voice-tile__shade"></div>
                  <div class="voice-tile__meta">
                    <span class="voice-tile__name">${escapeHtml(participant.user.displayName)}${isLocal ? " (you)" : ""}</span>
                    <span class="voice-tile__badges">
                      ${participant.muted ? '<i class="bi bi-mic-mute-fill" title="Muted"></i>' : ""}
                      ${participant.speaking ? '<span class="speaking-bars" aria-label="Speaking"><span></span><span></span><span></span></span>' : ""}
                    </span>
                  </div>
                  ${speaking ? '<span class="voice-tile__ring" aria-hidden="true"></span>' : ""}
                  ${isLocal && voice.camera ? '<span class="voice-tile__self-label">Camera</span>' : ""}
                </article>`;
              })
              .join("")}
          </div>

          ${
            !participants.length
              ? `<div class="voice-stage__empty"><i class="bi bi-soundwave"></i><p>You're the first one here. The room is open.</p></div>`
              : ""
          }
        </div>

        <footer class="voice-stage__footer">
          <div class="voice-stage__connection">
            <span class="connection-orb ${voice.captureMode === "live" ? "is-live" : ""}"></span>
            <span>${voice.captureMode === "live" ? "Live capture" : "Simulated capture"}</span>
            <span class="voice-stage__mode">${state.runtime.connectionMode === "socket" ? "WebRTC mesh" : "Local demo"}</span>
          </div>
          <div class="voice-stage__controls">
            <button class="voice-control ${voice.muted ? "is-off" : ""}" type="button" data-action="toggle-mute" aria-label="${voice.muted ? "Unmute" : "Mute"}" data-tooltip="${voice.muted ? "Unmute" : "Mute"}">
              <i class="bi ${voice.muted ? "bi-mic-mute-fill" : "bi-mic-fill"}"></i>
            </button>
            <button class="voice-control ${voice.deafened ? "is-off" : ""}" type="button" data-action="toggle-deafen" aria-label="${voice.deafened ? "Undeafen" : "Deafen"}" data-tooltip="${voice.deafened ? "Undeafen" : "Deafen"}">
              <i class="bi bi-headphones"></i>
            </button>
            <button class="voice-control ${voice.camera ? "is-on" : ""}" type="button" data-action="toggle-camera" aria-label="${voice.camera ? "Turn camera off" : "Turn camera on"}" data-tooltip="${voice.camera ? "Camera off" : "Camera on"}">
              <i class="bi ${voice.camera ? "bi-camera-video-fill" : "bi-camera-video"}"></i>
            </button>
            <button class="voice-control ${voice.screen ? "is-on" : ""}" type="button" data-action="toggle-screen" aria-label="${voice.screen ? "Stop sharing" : "Share screen"}" data-tooltip="${voice.screen ? "Stop sharing" : "Share screen"}">
              <i class="bi ${voice.screen ? "bi-display-fill" : "bi-display"}"></i>
            </button>
            <button class="voice-control voice-control--danger" type="button" data-action="leave-voice" aria-label="Disconnect" data-tooltip="Disconnect">
              <i class="bi bi-telephone-x-fill"></i>
            </button>
          </div>
        </footer>
      </section>
    `;

    this.attachMedia();
  }

  attachMedia() {
    const localVideo = this.root.querySelector("[data-local-video]");
    const cameraStream = this.voiceClient.getCameraStream();
    if (localVideo && cameraStream) {
      localVideo.srcObject = cameraStream;
      localVideo.play().catch(() => {});
    }

    const screenVideo = this.root.querySelector("[data-screen-video]");
    const screenStream = this.voiceClient.getScreenStream();
    if (screenVideo && screenStream) {
      screenVideo.srcObject = screenStream;
      screenVideo.play().catch(() => {});
    }

    for (const video of this.root.querySelectorAll("[data-remote-video]")) {
      const userId = video.dataset.remoteVideo;
      const stream = this.voiceClient.getRemoteStream(userId);
      if (stream) {
        video.srcObject = stream;
        video.play().catch(() => {});
      }
    }
  }
}

export function voiceStatusDescription(muted, deafened) {
  if (deafened) return "Deafened";
  if (muted) return "Muted";
  return "Connected";
}

export function participantStatus(user) {
  return getStatusMeta(user?.status).label;
}
