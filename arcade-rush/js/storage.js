const KEY = "arcadeRush.save.v1";

const DEFAULTS = {
  best: 0,
  totalKills: 0,
  runs: 0,
  bestCombo: 0,
  skin: "arc",
  muted: false,
  lang: "ko",
};

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const v = JSON.parse(raw);
    return { ...DEFAULTS, ...v };
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* storage can be blocked; the game still runs */
  }
}

export function bumpSave(save, patch) {
  Object.assign(save, patch);
  writeSave(save);
  return save;
}
