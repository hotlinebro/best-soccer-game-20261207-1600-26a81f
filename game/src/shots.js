// The screenshot scenes behind ?shot=kickoff|attack|goal|fulltime. Each one plays the real
// rules forward from a fresh match for a fixed time, steered by a simple autopilot (chase the
// ball, dribble at the goal, pass when pressed, shoot when close), so the frame is what a real
// game looks like and the same seed always gives the same frame.
import { GOAL, PITCH, STEP } from './config.js';
import { attackGoal } from './physics.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

const IDLE = { mx: 0, my: 0, sprint: false, pass: false, shoot: false, aimY: null };

/** The autopilot's driver for one step: chase the ball, dribble at the goal, pass only to a
 * teammate with space, sidestep a defender who is on top of us, shoot when close. */
function autopilot(match) {
  const state = match.state;
  const controlled = state.players[state.controlled];
  const ball = state.ball;
  const goal = attackGoal(0);
  const driver = { mx: 0, my: 0, sprint: false, pass: false, shoot: false, aimY: null };
  if (ball.owner === controlled) {
    const distGoal = Math.hypot(goal.x - controlled.x, goal.y - controlled.y);
    if (distGoal < 230) {
      driver.shoot = true;
      driver.aimY = GOAL.mouthBottom - 22;
      return driver;
    }
    let nearestFoe = Infinity;
    let foeX = 0;
    let foeY = 0;
    for (const player of state.players) {
      if (player.team !== 0) {
        const d = Math.hypot(player.x - controlled.x, player.y - controlled.y);
        if (d < nearestFoe) {
          nearestFoe = d;
          foeX = player.x;
          foeY = player.y;
        }
      }
    }
    const gx = goal.x - controlled.x;
    const gy = goal.y + (controlled.y - goal.y) * 0.3 - controlled.y;
    const glen = Math.hypot(gx, gy) || 1;
    if (nearestFoe < 46) {
      // A teammate with no defender near them, up the pitch, is worth the pass; otherwise
      // sidestep the defender instead of giving the ball away.
      let openMate = false;
      for (const mate of state.players) {
        if (mate.team !== 0 || mate === controlled) continue;
        if (mate.x < controlled.x + 40) continue;
        let foeNear = Infinity;
        for (const player of state.players) {
          if (player.team !== 0) foeNear = Math.min(foeNear, Math.hypot(player.x - mate.x, player.y - mate.y));
        }
        if (foeNear > 80) {
          openMate = true;
          break;
        }
      }
      if (openMate) {
        driver.pass = true;
        return driver;
      }
      const px = -gy / glen;
      const py = gx / glen;
      const away = (px * (foeX - controlled.x) + py * (foeY - controlled.y)) < 0 ? 1 : -1;
      driver.mx = (gx / glen) * 0.45 + px * away * 0.9;
      driver.my = (gy / glen) * 0.45 + py * away * 0.9;
      const slen = Math.hypot(driver.mx, driver.my) || 1;
      driver.mx /= slen;
      driver.my /= slen;
      driver.sprint = controlled.stamina > 45;
      return driver;
    }
    driver.mx = gx / glen;
    driver.my = gy / glen;
    driver.sprint = controlled.stamina > 45;
    return driver;
  }
  const dx = ball.x - controlled.x;
  const dy = ball.y - controlled.y;
  const len = Math.hypot(dx, dy) || 1;
  driver.mx = dx / len;
  driver.my = dy / len;
  driver.sprint = len > 140 && controlled.stamina > 40;
  return driver;
}

function runFor(match, seconds, driverFn) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    const events = match.step(STEP, driverFn === null ? IDLE : driverFn(match));
    if (match.state.phase === 'over') break;
  }
}

/**
 * Set `match` to the named scene and return the screen to draw over it and the best margin to show.
 * kickoff: the opening formation, a breath after the whistle. attack: five seconds of a real
 * build-up, the Falcons carrying the ball up the pitch. goal: a finished chance, the ball in
 * the net and the crowd on its feet. fulltime: a whole two-minute match, played out.
 */
export function stageShot(name, match) {
  match.reset();
  if (name === 'attack') {
    runFor(match, 3.2, autopilot);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'goal') {
    // Let a couple of seconds of play run first, so the clock reads past 00:00, then stage
    // the finish: the Falcons' striker over the ball, close in, the keeper drawn to
    // the far post — and let the real shot fly at the near bottom corner.
    runFor(match, 3, null);
    const state = match.state;
    state.phase = 'play';
    const striker = state.players[4];
    striker.x = 1130;
    striker.y = 390;
    striker.vx = 0;
    striker.vy = 0;
    const keeper = state.players[5];
    keeper.x = 1175;
    keeper.y = 305;
    keeper.vx = 0;
    keeper.vy = 0;
    state.ball.owner = striker;
    state.ball.x = striker.x + 15;
    state.ball.y = 390;
    state.ball.z = 0;
    state.controlled = 4;
    match.step(STEP, { mx: 0, my: 0, sprint: false, pass: false, shoot: true, aimY: GOAL.mouthBottom - 8 });
    let guard = 0;
    while (state.phase !== 'goal' && guard < 240) {
      match.step(STEP, IDLE);
      guard += 1;
    }
    runFor(match, 0.7, null);
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'fulltime') {
    runFor(match, 200, autopilot);
    return { screen: SCREEN_OVER, best: Math.max(0, match.state.score[0] - match.state.score[1]) };
  }
  runFor(match, 0.6, null);
  return { screen: SCREEN_PLAY, best: 0 };
}
