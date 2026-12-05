import { getDmUnread, getServerUnread } from "../../core/store.js";
import { escapeHtml, getInitials } from "../../core/utils.js";
import { serverIconMarkup, unreadBadgeMarkup } from "./common.js";

export class ServerRail {
  constructor(store) {
    this.store = store;
    this.root = document.getElementById("server-rail");
  }

  render() {
    const state = this.store.state;
    const isHome = state.ui.view !== "server";
    const dmUnread = getDmUnread(state);
    const servers = state.data.servers;
    const homeBadge = dmUnread.mentions || dmUnread.unread;

    this.root.innerHTML = `
      <div class="rail-top">
        <button
          class="rail-home ${isHome ? "is-active" : ""}"
          type="button"
          data-action="select-home"
          data-view="friends"
          aria-label="Home and direct messages"
          data-tooltip="Direct Messages"
        >
          <span class="rail-home__mark" aria-hidden="true">
            <span></span><span></span><span></span>
          </span>
          ${homeBadge ? unreadBadgeMarkup(homeBadge, { mentions: Boolean(dmUnread.mentions), className: "rail-badge" }) : ""}
          <span class="rail-active-pill" aria-hidden="true"></span>
        </button>
        <div class="rail-divider" aria-hidden="true"></div>
        <div class="rail-servers" role="list" aria-label="Your servers">
          ${servers
            .map((server) => {
              const unread = getServerUnread(state, server.id);
              const active = state.ui.view === "server" && state.ui.activeServerId === server.id;
              const badge = unread.mentions || unread.unread;
              return `
                <button
                  class="rail-server ${active ? "is-active" : ""} ${unread.unread && !active ? "has-unread" : ""}"
                  type="button"
                  role="listitem"
                  data-action="select-server"
                  data-server-id="${server.id}"
                  aria-label="${escapeHtml(server.name)}${unread.mentions ? `, ${unread.mentions} mentions` : ""}"
                  data-tooltip="${escapeHtml(server.name)}"
                >
                  <span class="rail-active-pill" aria-hidden="true"></span>
                  ${serverIconMarkup(server, "lg")}
                  ${badge ? unreadBadgeMarkup(badge, { mentions: Boolean(unread.mentions), className: "rail-badge" }) : ""}
                  <span class="rail-unread-dot" aria-hidden="true"></span>
                </button>
              `;
            })
            .join("")}
        </div>
        <div class="rail-divider" aria-hidden="true"></div>
        <button
          class="rail-action rail-action--add"
          type="button"
          data-action="open-create-server"
          aria-label="Add a server"
          data-tooltip="Add a server"
        >
          <i class="bi bi-plus-lg" aria-hidden="true"></i>
        </button>
        <button
          class="rail-action rail-action--explore"
          type="button"
          data-action="open-explore"
          aria-label="Explore public servers"
          data-tooltip="Explore servers"
        >
          <i class="bi bi-compass" aria-hidden="true"></i>
        </button>
      </div>
      <div class="rail-bottom">
        <button
          class="rail-action rail-action--download"
          type="button"
          data-action="show-download-info"
          aria-label="Download NexCord"
          data-tooltip="Get the desktop app"
        >
          <i class="bi bi-download" aria-hidden="true"></i>
        </button>
        <span class="rail-version" title="NexCord 1.0.0">1.0</span>
      </div>
    `;
  }
}

export function buildRailBrandMark() {
  return `<span class="rail-home__mark" aria-hidden="true"><span></span><span></span><span></span></span>`;
}

export function serverInitials(server) {
  return server?.shortName || getInitials(server?.name ?? "?");
}
