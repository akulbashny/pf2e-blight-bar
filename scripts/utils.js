/** Returns all active blight bar / GM panel instances. */
export function getAllBars() {
  const comp = window.blightBar;
  if (!comp) return [];
  if (game.user.isGM) return comp.gmPanel ? [comp.gmPanel] : [];
  return comp.bar ? [comp.bar] : [];
}

/** Resolves an actor from a name string, id string, actor object, or null (own character). */
export function resolveActor(actorRef) {
  if (actorRef == null) return game.user.character ?? null;
  if (typeof actorRef === "string") {
    return game.actors.getName(actorRef) ?? game.actors.get(actorRef) ?? null;
  }
  return actorRef;
}

/**
 * Debug log — outputs when the "Debug Logging" module setting is enabled.
 * Can also be toggled live via window.blightBar.DEBUG = true/false.
 */
export function bbLog(msg, ...args) {
  try {
    if (game.settings.get("pf2e-blight-bar", "debug") || window.blightBar?.DEBUG)
      console.log("[Blight Bar]", msg, ...args);
  } catch { /* settings not yet initialised during early startup */ }
}
