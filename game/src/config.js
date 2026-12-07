// Every tuning number and colour in one place. The match is a fixed 1280x720 logical
// pitch; the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };
export const PITCH = { left: 84, top: 118, right: 1196, bottom: 662 };
export const GOAL = { mouthTop: 300, mouthBottom: 420, depth: 26, crossbar: 92 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;
/** A full match, in seconds of play. */
export const MATCH_SECONDS = 120;
/** Seconds the GOAL! celebration holds play after a goal, before the next kickoff. */
export const GOAL_HOLD = 2.6;
/** Seconds of kickoff countdown shown before play resumes. */
export const KICKOFF_HOLD = 0.9;

export const PLAYER = {
  radius: 13,
  accel: 1500,
  walkSpeed: 215,
  sprintSpeed: 335,
  sprintDrain: 34,
  sprintMin: 14,
  staminaRegen: 20,
  friction: 6.5,
};

export const BALL = {
  radius: 8,
  friction: 0.55,
  passSpeed: 560,
  shootSpeed: 820,
  shootRise: 300,
  trapRadius: 26,
  gravity: 980,
  bounce: 0.45,
};

export const AI = {
  pressDistance: 300,
  shootDistance: 320,
  passUnderPressure: 30,
  tackleRange: 14,
  tackleCooldown: 1.6,
  tackleChance: 0.3,
  keeperRush: 170,
  keeperSaveRange: 58,
  blockRange: 20,
  blockChance: 0.5,
  wideShotChance: 0.12,
};

export const TEAMS = [
  {
    name: 'Ember Falcons',
    short: 'EMB',
    shirt: '#e5484d',
    shirtDark: '#a92c31',
    shorts: '#f5f0e6',
    sock: '#e5484d',
    number: '#ffffff',
    attacksRight: true,
  },
  {
    name: 'Harbor Blues',
    short: 'HAR',
    shirt: '#2f6fed',
    shirtDark: '#1d4cb0',
    shorts: '#ffffff',
    sock: '#2f6fed',
    number: '#ffffff',
    attacksRight: false,
  },
];

/** Formation spots, as fractions across the pitch from the team's own goal. */
export const FORMATION = [
  { role: 'GK', x: 0.035, y: 0.5 },
  { role: 'DF', x: 0.24, y: 0.26 },
  { role: 'DF', x: 0.24, y: 0.74 },
  { role: 'MF', x: 0.48, y: 0.5 },
  { role: 'FW', x: 0.7, y: 0.5 },
];

export const PALETTE = {
  backdrop: '#0c1a12',
  stand: '#12291b',
  standRow: '#1b3a28',
  grassA: '#3da35d',
  grassB: '#379452',
  line: 'rgba(255,255,255,0.92)',
  lineSoft: 'rgba(255,255,255,0.55)',
  net: 'rgba(255,255,255,0.85)',
  panel: 'rgba(10, 20, 14, 0.88)',
  text: '#f2f5f0',
  muted: '#b9c8bd',
  gold: '#f2c94c',
  banner: '#ffd23f',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result (biggest winning margin) is kept between visits (this browser only). */
export const BEST_KEY = 'strikers-dawn.best';
