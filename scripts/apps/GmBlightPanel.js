import { blightLevelTable, blightClass } from "../constants.js";
import { bbLog } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class GmBlightPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "gm-blight-panel",
    classes: ["blight-bar-app"],
    window: { frame: false, positioned: true },
    position: { width: 260 }
  };

  static PARTS = {
    panel: { template: "modules/pf2e-blight-bar/templates/gm-blight-panel.html" }
  };

  _posKey = "gm-panel";

  _insertElement(element) {
    document.body.appendChild(element);
  }

  async _prepareContext(_options) {
    const playerUsers = game.users.filter(u => !u.isGM && u.character);
    bbLog(`GmBlightPanel._prepareContext: ${playerUsers.length} player(s)`);
    const secConfig   = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
    const ovr         = JSON.parse(game.settings.get("pf2e-blight-bar", "blight-bar-overrides") || "[]");

    const players = playerUsers.map(u => {
      const c      = u.character;
      const blight = foundry.utils.getProperty(c.system, "attributes.blight") || 0;
      const level  = Number(c.system.details.level?.value || 1);
      const max    = ovr[level - 1] > 0 ? ovr[level - 1] : blightLevelTable[Math.min(level - 1, 19)] || 300;
      const pct    = Math.min(100, Math.round((blight / max) * 100));

      const config = secConfig[c.id];
      let secData  = { hasSecondary: false };
      if (config) {
        const secBlight = foundry.utils.getProperty(c.system, "attributes.blightSecondary") || 0;
        const secMax    = config.levels[level - 1] || blightLevelTable[Math.min(level - 1, 19)] || 300;
        const secPct    = Math.min(100, Math.round((secBlight / secMax) * 100));
        secData = {
          hasSecondary:  true,
          secLabel:      config.label,
          secBlight,
          secMax,
          secPct,
          secBlightClass: blightClass(secPct),
        };
      }

      return {
        charId: c.id, charName: c.name, playerName: u.name,
        blight, maxBlight: max, pct, blightClass: blightClass(pct),
        ...secData
      };
    });
    return { players };
  }

  _onRender(context, options) {
    const el = this.element;
    el.style.position = "fixed";
    el.style.zIndex   = "10000";
    el.classList.add("gm-blight-panel-active");

    const n         = context.players.length;
    const secCount  = context.players.filter(p => p.hasSecondary).length;
    const h         = 12 + 22 + 3 + n * 31 + secCount * 26;

    const saved  = game.settings.get("pf2e-blight-bar", "blight-bar-positions") || {};
    const stored = saved[this._posKey] ?? { left: 60, bottom: 45 };

    this.setPosition({
      width:  260,
      height: Math.max(38, h),
      left:   Math.max(0, stored.left),
      top:    Math.max(0, window.innerHeight - stored.bottom - Math.max(38, h)),
    });

    if (options.isFirstRender) this._activateDrag();
  }

  _activateDrag() {
    const el = this.element;
    el.addEventListener("mousedown", (e) => {
      const startX = e.clientX, startY = e.clientY;
      const rect   = el.getBoundingClientRect();

      const onMove = (mv) => {
        el.style.left = `${rect.left + mv.clientX - startX}px`;
        el.style.top  = `${rect.top  + mv.clientY - startY}px`;
      };
      const onUp = () => {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup",   onUp);
        this._savePosition();
      };
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup",   onUp);
    });
  }

  _savePosition() {
    const el   = this.element;
    const left = Math.max(0, parseInt(el.style.left) || 60);
    const top  = Math.max(0, parseInt(el.style.top)  || (window.innerHeight - 150));
    const h    = parseInt(el.style.height) || 100;
    const positions = game.settings.get("pf2e-blight-bar", "blight-bar-positions") || {};
    positions[this._posKey] = { left, bottom: window.innerHeight - top - h };
    game.settings.set("pf2e-blight-bar", "blight-bar-positions", positions);
  }

  /** Targeted DOM update for a single actor — no full re-render. */
  updateBlight(actorId) {
    const el = this.element;
    if (!el) {
      bbLog(`GmBlightPanel.updateBlight: no element for actor ${actorId} — falling back to full render`);
      return this.render({ force: true });
    }
    bbLog(`GmBlightPanel.updateBlight: updating DOM for actor ${actorId}`);

    const container = el.querySelector(`[data-char-id="${actorId}"]`);
    if (!container) return;

    const actor = game.actors.get(actorId);
    if (!actor) return;

    const level = Number(actor.system.details.level?.value || 1);
    const ovr   = JSON.parse(game.settings.get("pf2e-blight-bar", "blight-bar-overrides") || "[]");
    const max   = ovr[level - 1] > 0 ? ovr[level - 1] : blightLevelTable[Math.min(level - 1, 19)] || 300;

    // Primary bar
    const blight = foundry.utils.getProperty(actor.system, "attributes.blight") || 0;
    const pct    = Math.min(100, Math.round((blight / max) * 100));
    const cls    = blightClass(pct);

    const fill  = container.querySelector(".gm-blight-fill");
    const label = container.querySelector(".gm-blight-pct");
    if (fill)  { fill.style.width = `${pct}%`; fill.className = `gm-blight-fill ${cls}`; }
    if (label) { label.textContent = `${pct}%`; label.title = `${blight} / ${max}`; }

    // Secondary bar
    const secConfig = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
    const config    = secConfig[actorId];
    if (!config) return;

    const secBlight = foundry.utils.getProperty(actor.system, "attributes.blightSecondary") || 0;
    const secMax    = config.levels[level - 1] || blightLevelTable[Math.min(level - 1, 19)] || 300;
    const secPct    = Math.min(100, Math.round((secBlight / secMax) * 100));
    const secCls    = blightClass(secPct);

    const secFill  = container.querySelector(".gm-secondary-fill");
    const secLabel = container.querySelector(".gm-secondary-pct");
    if (secFill)  { secFill.style.width = `${secPct}%`; secFill.className = `gm-secondary-fill ${secCls}`; }
    if (secLabel) { secLabel.textContent = `${secPct}%`; secLabel.title = `${secBlight} / ${secMax}`; }
  }
}
