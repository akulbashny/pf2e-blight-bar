import { getAllBars } from "../utils.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class BlightBarPlayerSettings extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "blight-bar-settings",
    window: { title: "Blight Bar", resizable: false },
    position: { width: 320 },
  };

  static PARTS = {
    settings: { template: "modules/pf2e-blight-bar/templates/blight-bar-settings.html" }
  };

  async _prepareContext(_options) {
    return {
      disableBlink: !!game.settings.get("pf2e-blight-bar", "blight-bar-disable-blink"),
      disableEyes:  !!game.settings.get("pf2e-blight-bar", "blight-bar-disable-eyes"),
    };
  }

  _onRender(_context, _options) {
    const el = this.element;

    el.querySelector("#disable-blink")?.addEventListener("change", async (e) => {
      await game.settings.set("pf2e-blight-bar", "blight-bar-disable-blink", e.target.checked);
      getAllBars().forEach(bar => bar.render({ force: true }));
    });

    el.querySelector("#disable-eyes")?.addEventListener("change", async (e) => {
      await game.settings.set("pf2e-blight-bar", "blight-bar-disable-eyes", e.target.checked);
      getAllBars().forEach(bar => bar.render({ force: true }));
    });

    el.querySelector("#reset-position")?.addEventListener("click", async () => {
      const bars = getAllBars();
      if (!bars.length) { ui.notifications.warn("No blight bar instance found."); return; }
      const positions = game.settings.get("pf2e-blight-bar", "blight-bar-positions") || {};
      bars.forEach(bar => { positions[bar._posKey] = { left: 60, bottom: 45 }; });
      await game.settings.set("pf2e-blight-bar", "blight-bar-positions", positions);
      bars.forEach(bar => bar.render({ force: true }));
      ui.notifications.info("Position reset.");
    });

    el.querySelector("#show-blight-bar")?.addEventListener("click", () => {
      const bars = getAllBars();
      bars.forEach(bar => bar.render({ force: true }));
      ui.notifications.info(bars.length ? "Blight bar shown." : "No blight bar instance found.");
    });
  }
}
