import { blightLevelTable, DEFAULT_EYE_CONFIG, blightClass } from "../constants.js";

const MOD = "pf2e-blight-bar";
import { bbLog } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class BlightBarApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "blight-container",
    classes: ["blight-bar-app"],
    window: { frame: false, positioned: true },
    position: { width: 300 }
  };

  static PARTS = {
    bar: { template: "modules/pf2e-blight-bar/templates/blight-bar.html" }
  };

  constructor(options = {}) {
    super(options);
    this._posKey = options.posKey ?? game.user.id;
  }

  _insertElement(element) {
    document.body.appendChild(element);
  }

  get _char() { return game.user.character ?? null; }

  // ── Context ────────────────────────────────────────────────────────────────
  async _prepareContext(_options) {
    const target = this._char;
    if (!target) {
      bbLog("BlightBarApp._prepareContext: no character assigned — rendering empty bar");
      return { pct: 0, blight: 0, maxBlight: 100, blightClass: "low", eyes: [], hasSecondary: false };
    }

    const blight    = foundry.utils.getProperty(target.system, "attributes.blight") || 0;
    const max       = this._getMaxBlight();
    const pct       = Math.min(100, Math.round((blight / max) * 100));
    const level     = Number(target.system.details.level?.value || 1);
    bbLog(`BlightBarApp._prepareContext: "${target.name}" blight=${blight}/${max} (${pct}%) level=${level}`);

    const eyeConfig = game.settings.get(MOD, "blight-bar-eye-config") ?? DEFAULT_EYE_CONFIG;
    const eyes = eyeConfig.map((pos, i) => ({
      idx:        i,
      leftPx:     pos.l,
      topPx:      pos.t,
      on:         pct >= pos.threshold,
      blinkDur:   `${pos.dur}s`,
      blinkDelay: `${pos.delay}s`,
    }));

    const secConfig = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
    const config    = secConfig[target.id];
    bbLog(`BlightBarApp._prepareContext: secondary config ${config ? `found (label="${config.label}")` : "not found"}`);
    let secondary   = {};

    if (config) {
      const secBlight = foundry.utils.getProperty(target.system, "attributes.blightSecondary") || 0;
      const secMax    = config.levels[level - 1] || blightLevelTable[Math.min(level - 1, 19)] || 300;
      const secPct    = Math.min(100, Math.round((secBlight / secMax) * 100));
      secondary = {
        hasSecondary:  true,
        secLabel:      config.label,
        secBlight,
        secMax,
        secPct,
        secBlightClass: blightClass(secPct),
      };
    }

    return { pct, blight, maxBlight: max, blightClass: blightClass(pct), eyes, hasSecondary: false, ...secondary };
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  _onRender(context, options) {
    const el = this.element;
    el.style.position = "fixed";
    el.style.zIndex   = "10000";

    const h      = context.hasSecondary ? 125 : 90;
    const saved  = game.settings.get("pf2e-blight-bar", "blight-bar-positions") || {};
    const stored = saved[this._posKey] ?? { left: 60, bottom: 45 };

    this.setPosition({
      width:  300,
      height: h,
      left:   Math.max(0, stored.left),
      top:    Math.max(0, window.innerHeight - stored.bottom - h),
    });
    // Force height directly — setPosition can be constrained by ApplicationV2 internals
    el.style.height = `${h}px`;

    el.classList.toggle("bb-no-blink", !!game.settings.get("pf2e-blight-bar", "blight-bar-disable-blink"));
    el.classList.toggle("bb-no-eyes",  !!game.settings.get("pf2e-blight-bar", "blight-bar-disable-eyes"));

    if (options.isFirstRender) this._activateDrag();
    this._initEyeTracking();
  }

  // ── Drag ───────────────────────────────────────────────────────────────────
  _activateDrag() {
    const el = this.element;
    el.addEventListener("mousedown", (e) => {
      const startX    = e.clientX, startY    = e.clientY;
      const rect      = el.getBoundingClientRect();
      const startLeft = rect.left,  startTop  = rect.top;

      const onMove = (mv) => {
        el.style.left = `${startLeft + mv.clientX - startX}px`;
        el.style.top  = `${startTop  + mv.clientY - startY}px`;
        // Eye centers are cached from screen coordinates — refresh while moving
        // so the eyes keep tracking the cursor from their new position.
        this._updateEyeCenters?.();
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
    const h    = parseInt(el.style.height) || 90;
    const left = Math.max(0, parseInt(el.style.left) || 60);
    const top  = Math.max(0, parseInt(el.style.top)  || (window.innerHeight - h - 45));
    const positions = game.settings.get("pf2e-blight-bar", "blight-bar-positions") || {};
    positions[this._posKey] = { left, bottom: window.innerHeight - top - h };
    game.settings.set("pf2e-blight-bar", "blight-bar-positions", positions);
  }

  // ── Eye tracking ───────────────────────────────────────────────────────────
  _initEyeTracking() {
    this._teardownEyeTracking();
    const el = this.element;
    let eyeCenters = [];

    this._updateEyeCenters = () => {
      eyeCenters = [...el.querySelectorAll(".eye-wrap")].map(eyeEl => {
        const r = eyeEl.getBoundingClientRect();
        return { el: eyeEl, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      });
    };

    this._mouseMoveHandler = (e) => {
      // This runs on every document mousemove — bail when no eye is visible.
      if (el.classList.contains("bb-no-eyes")) return;
      const mx = e.clientX, my = e.clientY;
      for (const { el: eyeEl, cx, cy } of eyeCenters) {
        if (!eyeEl.classList.contains("on")) continue;
        const a  = Math.atan2(my - cy, mx - cx);
        const R  = 3;
        const nx = (25 + Math.cos(a) * R).toFixed(2);
        const ny = (16 + Math.sin(a) * R).toFixed(2);
        eyeEl.querySelector(".eye-iris")?.setAttribute("cx", nx);
        eyeEl.querySelector(".eye-iris")?.setAttribute("cy", ny);
        eyeEl.querySelector(".eye-pupil")?.setAttribute("cx", nx);
        eyeEl.querySelector(".eye-pupil")?.setAttribute("cy", ny);
      }
    };

    this._eyeResizeHandler = this._updateEyeCenters;
    document.addEventListener("mousemove", this._mouseMoveHandler);
    window.addEventListener("resize",      this._eyeResizeHandler);
    this._updateEyeCenters();
  }

  _teardownEyeTracking() {
    if (this._mouseMoveHandler) {
      document.removeEventListener("mousemove", this._mouseMoveHandler);
      this._mouseMoveHandler = null;
    }
    if (this._eyeResizeHandler) {
      window.removeEventListener("resize", this._eyeResizeHandler);
      this._eyeResizeHandler = null;
      this._updateEyeCenters = null;
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────────────
  _getMaxBlight() {
    const level = Number(this._char?.system.details.level?.value || 1);
    const ovr   = JSON.parse(game.settings.get("pf2e-blight-bar", "blight-bar-overrides") || "[]");
    return ovr[level - 1] > 0 ? ovr[level - 1] : blightLevelTable[Math.min(level - 1, 19)] || 300;
  }

  _getSecondaryMaxBlight() {
    const level     = Number(this._char?.system.details.level?.value || 1);
    const secConfig = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
    const config    = secConfig[this._char?.id];
    if (!config) return 100;
    return config.levels[level - 1] || blightLevelTable[Math.min(level - 1, 19)] || 300;
  }

  /** Direct DOM update — preserves drag position. */
  updateBlight() {
    const el     = this.element;
    const target = this._char;
    if (!el || !target) return this.render({ force: true });

    // Primary bar
    const blight = foundry.utils.getProperty(target.system, "attributes.blight") || 0;
    const max    = this._getMaxBlight();
    const pct    = Math.min(100, Math.round((blight / max) * 100));
    const cls    = blightClass(pct);

    const fill  = el.querySelector(".bar-fill");
    const label = el.querySelector(".lbl-pct");
    const wrap  = el.querySelector(".blight-bar-wrap");
    if (fill)  { fill.style.width = `${pct}%`; fill.className = `bar-fill ${cls}`; }
    if (label) label.textContent = game.i18n.format("BLIGHTBAR.Bar.Label", { pct });
    if (wrap)  wrap.title = game.i18n.format("BLIGHTBAR.Bar.Tooltip", { current: blight, max });

    const eyeConfig = game.settings.get(MOD, "blight-bar-eye-config") ?? DEFAULT_EYE_CONFIG;
    for (let i = 0; i < eyeConfig.length; i++) {
      el.querySelector(`.eye-wrap[data-eye="${i}"]`)?.classList.toggle("on", pct >= eyeConfig[i].threshold);
    }
    this._updateEyeCenters?.();

    // Secondary bar
    const secConfig = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
    const config    = secConfig[target.id];
    if (!config) return;

    const secBlight = foundry.utils.getProperty(target.system, "attributes.blightSecondary") || 0;
    const secMax    = this._getSecondaryMaxBlight();
    const secPct    = Math.min(100, Math.round((secBlight / secMax) * 100));
    const secCls    = blightClass(secPct);

    const secFill  = el.querySelector(".secondary-blight-fill");
    const secLabel = el.querySelector(".secondary-blight-pct");
    const secWrap  = el.querySelector(".secondary-blight-wrap");
    if (secFill)  { secFill.style.width = `${secPct}%`; secFill.className = `secondary-blight-fill ${secCls}`; }
    if (secLabel) secLabel.textContent = `${secPct}%`;
    if (secWrap)  secWrap.title = game.i18n.format("BLIGHTBAR.Bar.TooltipSecondary", { current: secBlight, max: secMax, label: config.label });
  }
}
