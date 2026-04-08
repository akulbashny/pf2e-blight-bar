import { bbLog } from "../utils.js";

const MOD = "pf2e-blight-bar";

async function ensureMacroFromCompendium(macroName, forceUpdate = false) {
  const packKey = `${MOD}.pf2e-blight-bar-macros`;
  bbLog(`ensureMacro: looking up "${macroName}" in pack "${packKey}" (forceUpdate=${forceUpdate})`);
  const pack = game.packs.get(packKey);
  if (!pack) {
    console.error(`[Blight Bar] Compendium "${packKey}" not found — macros will not be created.`);
    return;
  }

  const existing = game.macros.find(m => m.name === macroName);
  if (existing && !forceUpdate) {
    bbLog(`ensureMacro: "${macroName}" already exists — skipping`);
    return;
  }

  const index = await pack.getIndex();
  const entry = index.find(e => e.name === macroName);
  if (!entry) {
    console.error(`[Blight Bar] Macro "${macroName}" not found in compendium.`);
    return;
  }

  const doc = await pack.getDocument(entry._id);
  if (existing) {
    await existing.update({ command: doc.command });
    console.log(`[Blight Bar] Macro "${macroName}" updated from compendium.`);
  } else {
    await Macro.create(doc.toObject());
    console.log(`[Blight Bar] Macro "${macroName}" imported from compendium.`);
  }
}

export async function ensureBlightMacro() {
  await ensureMacroFromCompendium("Register Blight Damage Types");
}

export async function ensureTransferBlightMacro() {
  await ensureMacroFromCompendium("Transfer Blight");
}

// Change Blight is always force-updated so command changes are applied automatically.
export async function ensureGmBlightMacro() {
  await ensureMacroFromCompendium("Change Blight", true);
}
