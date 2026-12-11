export type SaveData = {
  version: 1;
  bestCoins: number;
  bestTimeLeft: number;
  bestPoints: number;
};

const KEY = "gato-detective-save";

const EMPTY: SaveData = { version: 1, bestCoins: 0, bestTimeLeft: 0, bestPoints: 0 };

export function readSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (parsed.version !== 1) return EMPTY;
    return {
      version: 1,
      bestCoins: Number(parsed.bestCoins) || 0,
      bestTimeLeft: Number(parsed.bestTimeLeft) || 0,
      bestPoints: Number(parsed.bestPoints) || 0,
    };
  } catch {
    return EMPTY;
  }
}

export function writeSave(next: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
}

export function pointsFor(coins: number, timeLeft: number, won: boolean) {
  return coins * 100 + (won ? Math.floor(timeLeft) * 40 : 0);
}
