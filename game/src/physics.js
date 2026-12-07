// The match's rules and state, with no drawing and no browser in it: ten players, the ball,
// stamina, passing and shooting, tackles, keepers, goals, the clock and kickoffs. step()
// advances one fixed step and returns what happened as bit flags, so the caller can react
// (sounds, announcements) without the world knowing about screens or sound. The human plays
// team 0 (Ember Falcons); the AI drives team 1 and team 0's off-ball teammates.
import { AI, BALL, FORMATION, GOAL, GOAL_HOLD, KICKOFF_HOLD, MATCH_SECONDS, PITCH, PLAYER, STEP, TEAMS } from './config.js';
import { planTeam } from './ai.js';

export const EVENT_KICK = 1;
export const EVENT_PASS = 2;
export const EVENT_SHOT = 4;
export const EVENT_TACKLE = 8;
export const EVENT_GOAL = 16;
export const EVENT_WHISTLE = 32;
export const EVENT_BOUNCE = 64;
export const EVENT_FULLTIME = 128;

const NUMBERS = [1, 4, 5, 8, 9];

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** The goal a team attacks: its centre, in pitch coordinates. */
export function attackGoal(team) {
  const x = TEAMS[team].attacksRight ? PITCH.right : PITCH.left;
  return { x, y: (GOAL.mouthTop + GOAL.mouthBottom) / 2 };
}

/** The goal a team defends: its centre, in pitch coordinates. */
export function defendGoal(team) {
  const x = TEAMS[team].attacksRight ? PITCH.left : PITCH.right;
  return { x, y: (GOAL.mouthTop + GOAL.mouthBottom) / 2 };
}

/** A formation spot in pitch coordinates for a team's player index. */
export function formationSpot(team, index) {
  const spot = FORMATION[index];
  const width = PITCH.right - PITCH.left;
  const height = PITCH.bottom - PITCH.top;
  const fx = TEAMS[team].attacksRight ? spot.x : 1 - spot.x;
  return { x: PITCH.left + fx * width, y: PITCH.top + spot.y * height };
}

export function createMatch(random) {
  const players = [];
  for (let team = 0; team < 2; team += 1) {
    for (let index = 0; index < 5; index += 1) {
      const spot = formationSpot(team, index);
      players.push({
        team, index, role: FORMATION[index].role, number: NUMBERS[index],
        x: spot.x, y: spot.y, vx: 0, vy: 0,
        homeX: spot.x, homeY: spot.y,
        stamina: 100, tackleCd: 0, passCd: 0, protect: 0, faceX: TEAMS[team].attacksRight ? 1 : -1, faceY: 0,
      });
    }
  }
  const ball = { x: 640, y: 390, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastKickerTeam: -1, trail: [] };
  const state = {
    players, ball,
    score: [0, 0],
    clock: 0,
    phase: 'kickoff',
    phaseTimer: KICKOFF_HOLD,
    excitement: 0,
    controlled: 4,
    kickoffTeam: 0,
    lastGoalTeam: -1,
    goalScorer: '',
    stats: { passes: [0, 0], shots: [0, 0], tackles: [0, 0] },
    confetti: [],
  };

  function resetPositions(kickoffTeam) {
    for (const player of players) {
      const spot = formationSpot(player.team, player.index);
      player.x = spot.x;
      player.y = spot.y;
      player.vx = 0;
      player.vy = 0;
      player.stamina = 100;
      player.tackleCd = 0;
      player.passCd = 0;
      player.faceX = TEAMS[player.team].attacksRight ? 1 : -1;
      player.faceY = 0;
    }
    // The kickoff taker stands over the ball at the centre spot.
    const taker = players[kickoffTeam * 5 + 4];
    taker.x = 640 - (TEAMS[kickoffTeam].attacksRight ? 24 : -24);
    taker.y = 390;
    ball.x = 640;
    ball.y = 390;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.owner = taker;
    ball.lastKickerTeam = kickoffTeam;
    taker.protect = 0.8;
    ball.trail.length = 0;
    state.kickoffTeam = kickoffTeam;
  }

  function reset() {
    state.score = [0, 0];
    state.clock = 0;
    state.excitement = 0;
    state.lastGoalTeam = -1;
    state.goalScorer = '';
    state.stats = { passes: [0, 0], shots: [0, 0], tackles: [0, 0] };
    state.confetti.length = 0;
    state.phase = 'kickoff';
    state.phaseTimer = KICKOFF_HOLD;
    resetPositions(0);
    state.controlled = 4;
  }

  function nearestTeammate(player, forward) {
    let best = null;
    let bestScore = -Infinity;
    for (const mate of players) {
      if (mate.team !== player.team || mate === player) continue;
      const dx = mate.x - player.x;
      const dy = mate.y - player.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < 30) continue;
      const align = (dx * player.faceX + dy * player.faceY) / dist;
      const forwardness = TEAMS[player.team].attacksRight ? dx : -dx;
      const score = align * 1.4 + forwardness / 400 - dist / 900 + (mate.role === 'GK' ? -1.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  function passBall(player) {
    const mate = nearestTeammate(player);
    if (mate === null) return 0;
    player.passCd = 1.5;
    const dx = mate.x - player.x;
    const dy = mate.y - player.y;
    const dist = Math.hypot(dx, dy) || 1;
    const lead = 0.12;
    const tx = mate.x + mate.vx * lead;
    const ty = mate.y + mate.vy * lead;
    const aim = Math.hypot(tx - player.x, ty - player.y) || 1;
    ball.owner = null;
    ball.vx = ((tx - player.x) / aim) * BALL.passSpeed;
    ball.vy = ((ty - player.y) / aim) * BALL.passSpeed;
    ball.vz = 26;
    ball.lastKickerTeam = player.team;
    state.stats.passes[player.team] += 1;
    return EVENT_PASS | EVENT_KICK;
  }

  function shootBall(player, aimY) {
    const goal = attackGoal(player.team);
    const spread = GOAL.mouthBottom - GOAL.mouthTop;
    let targetY;
    if (aimY === null || aimY === undefined) {
      // An unaimed shot sometimes flies wide of the post entirely.
      if (random() < AI.wideShotChance) {
        targetY = goal.y + (random() < 0.5 ? -1 : 1) * (spread / 2 + 18 + random() * 30);
      } else {
        targetY = goal.y + (random() - 0.5) * spread * 0.72;
      }
    } else {
      targetY = clamp(aimY, goal.y - spread / 2 + 12, goal.y + spread / 2 - 12);
    }
    const dx = goal.x - player.x;
    const dy = targetY - player.y;
    const dist = Math.hypot(dx, dy) || 1;
    ball.owner = null;
    ball.vx = (dx / dist) * BALL.shootSpeed;
    ball.vy = (dy / dist) * BALL.shootSpeed;
    ball.vz = BALL.shootRise * (0.7 + random() * 0.5);
    ball.lastKickerTeam = player.team;
    state.stats.shots[player.team] += 1;
    state.excitement = Math.max(state.excitement, 0.45);
    return EVENT_SHOT | EVENT_KICK;
  }

  function movePlayer(player, mx, my, sprint, dt) {
    const wantSprint = sprint && player.stamina > PLAYER.sprintMin && (mx !== 0 || my !== 0);
    const speed = wantSprint ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
    if (wantSprint) player.stamina = Math.max(0, player.stamina - PLAYER.sprintDrain * dt);
    else player.stamina = Math.min(100, player.stamina + PLAYER.staminaRegen * dt);
    player.vx += mx * PLAYER.accel * dt;
    player.vy += my * PLAYER.accel * dt;
    const sp = Math.hypot(player.vx, player.vy);
    if (sp > speed) {
      player.vx = (player.vx / sp) * speed;
      player.vy = (player.vy / sp) * speed;
    }
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.x = clamp(player.x, PITCH.left - 10, PITCH.right + 10);
    player.y = clamp(player.y, PITCH.top - 6, PITCH.bottom + 6);
    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my) || 1;
      player.faceX = mx / len;
      player.faceY = my / len;
    }
    // Friction when no input: the player glides to a stop.
    if (mx === 0 && my === 0) {
      const damp = Math.max(0, 1 - PLAYER.friction * dt);
      player.vx *= damp;
      player.vy *= damp;
    }
    if (player.tackleCd > 0) player.tackleCd -= dt;
    if (player.passCd > 0) player.passCd -= dt;
    if (player.protect > 0) player.protect -= dt;
  }

  function tryTackles() {
    let events = 0;
    const owner = ball.owner;
    if (owner === null || owner.protect > 0) return 0;
    for (const player of players) {
      if (player.team === owner.team || player.tackleCd > 0) continue;
      if (distance(player.x, player.y, owner.x, owner.y) < PLAYER.radius + AI.tackleRange) {
        player.tackleCd = AI.tackleCooldown;
        if (random() < AI.tackleChance) {
          ball.owner = null;
          const angle = Math.atan2(owner.y - player.y, owner.x - player.x) + (random() - 0.5) * 1.2;
          ball.vx = Math.cos(angle) * 260;
          ball.vy = Math.sin(angle) * 260;
          ball.vz = 40;
          state.stats.tackles[player.team] += 1;
          events |= EVENT_TACKLE;
          break;
        }
      }
    }
    return events;
  }

  function stepBall(dt) {
    let events = 0;
    if (ball.owner !== null) {
      const owner = ball.owner;
      ball.x = owner.x + owner.faceX * (PLAYER.radius + BALL.radius + 2);
      ball.y = owner.y + owner.faceY * (PLAYER.radius + BALL.radius + 2);
      ball.z = 0;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.trail.push({ x: ball.x, y: ball.y });
      if (ball.trail.length > 14) ball.trail.shift();
      return 0;
    }
    // Free ball: friction, gravity, bounce off the pitch walls and the goal frame.
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 0) {
      const decel = BALL.friction * speed * dt;
      const next = Math.max(0, speed - decel);
      ball.vx = (ball.vx / speed) * next;
      ball.vy = (ball.vy / speed) * next;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;
    if (ball.z > 0) ball.vz -= BALL.gravity * dt;
    if (ball.z < 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 70) {
        ball.vz = -ball.vz * BALL.bounce;
        events |= EVENT_BOUNCE;
      } else ball.vz = 0;
    }
    ball.trail.push({ x: ball.x, y: ball.y - ball.z * 0.6 });
    if (ball.trail.length > 14) ball.trail.shift();

    const inMouth = ball.y > GOAL.mouthTop && ball.y < GOAL.mouthBottom;
    // A goal: the ball crosses the line inside the mouth and under the crossbar, travelling in.
    if (ball.x <= PITCH.left + 1 && ball.vx < 0 && inMouth && ball.z < GOAL.crossbar) {
      return scoreGoal(1);
    }
    if (ball.x >= PITCH.right - 1 && ball.vx > 0 && inMouth && ball.z < GOAL.crossbar) {
      return scoreGoal(0);
    }
    if (ball.x < PITCH.left) {
      ball.x = PITCH.left;
      ball.vx = Math.abs(ball.vx) * 0.5;
    } else if (ball.x > PITCH.right) {
      ball.x = PITCH.right;
      ball.vx = -Math.abs(ball.vx) * 0.5;
    }
    if (ball.y < PITCH.top) {
      ball.y = PITCH.top;
      ball.vy = Math.abs(ball.vy) * 0.5;
    } else if (ball.y > PITCH.bottom) {
      ball.y = PITCH.bottom;
      ball.vy = -Math.abs(ball.vy) * 0.5;
    }
    // A fast ball at the goal is saved by the keeper when he gets a glove on it, and a
    // defender in the lane can block it: shots are finished, not given. A keeper set on the
    // ball's line stops most things; a shot to the far corner, or one struck close in,
    // beats him far more often.
    const fastSpeed = Math.hypot(ball.vx, ball.vy);
    if (fastSpeed > 300) {
      for (const player of players) {
        if (player.role === 'GK') {
          const goal = defendGoal(player.team);
          const headingAtGoal = (goal.x < 640 && ball.vx < 0) || (goal.x > 640 && ball.vx > 0);
          const reach = distance(player.x, player.y, ball.x, ball.y);
          const closeIn = Math.abs(ball.x - goal.x) < 150;
          const saveChance = (reach < 30 ? 0.9 : 0.65) * (closeIn ? 0.75 : 1);
          if (
            headingAtGoal && Math.abs(ball.x - goal.x) < 230 && ball.z < 80 &&
            reach < AI.keeperSaveRange &&
            random() < saveChance
          ) {
            ball.owner = player;
            ball.vx = 0;
            ball.vy = 0;
            ball.vz = 0;
            ball.trail.length = 0;
            state.stats.tackles[player.team] += 1;
            return EVENT_TACKLE;
          }
        } else if (
          player.team !== ball.lastKickerTeam &&
          ball.z < 40 && distance(player.x, player.y, ball.x, ball.y) < PLAYER.radius + AI.blockRange &&
          random() < AI.blockChance
        ) {
          const angle = Math.atan2(ball.vy, ball.vx) + (random() < 0.5 ? 1 : -1) * (Math.PI / 2 + (random() - 0.5) * 0.6);
          ball.vx = Math.cos(angle) * fastSpeed * 0.4;
          ball.vy = Math.sin(angle) * fastSpeed * 0.4;
          ball.vz = 70;
          return EVENT_BOUNCE;
        }
      }
    }
    // A loose ball is trapped by the first player it rolls into slowly enough.
    const ballSpeed = Math.hypot(ball.vx, ball.vy);
    if (ballSpeed < 430 && ball.z < 30) {
      for (const player of players) {
        if (distance(player.x, player.y, ball.x, ball.y) < PLAYER.radius + BALL.trapRadius) {
          ball.owner = player;
          ball.lastKickerTeam = player.team;
          player.protect = 0.8;
          break;
        }
      }
    }
    return events;
  }

  function spawnConfetti(team) {
    const color = TEAMS[team].shirt;
    for (let i = 0; i < 90; i += 1) {
      state.confetti.push({
        x: 640 + (random() - 0.5) * 500,
        y: 180 + (random() - 0.5) * 120,
        vx: (random() - 0.5) * 120,
        vy: 40 + random() * 140,
        size: 3 + random() * 5,
        color: i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? color : '#f2c94c',
        life: 1.6 + random() * 0.8,
      });
    }
  }

  function scoreGoal(team) {
    state.score[team] += 1;
    state.lastGoalTeam = team;
    const scorer = ball.owner;
    state.goalScorer = scorer !== null && scorer.team === team ? `#${scorer.number} ${TEAMS[team].name}` : TEAMS[team].name;
    state.phase = 'goal';
    state.phaseTimer = GOAL_HOLD;
    state.excitement = 1;
    ball.owner = null;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    spawnConfetti(team);
    return EVENT_GOAL | EVENT_WHISTLE;
  }

  function updateConfetti(dt) {
    for (let i = state.confetti.length - 1; i >= 0; i -= 1) {
      const piece = state.confetti[i];
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.vy += 60 * dt;
      piece.life -= dt;
      if (piece.life <= 0) state.confetti.splice(i, 1);
    }
  }

  function pickControlled() {
    if (ball.owner !== null && ball.owner.team === 0 && ball.owner.role !== 'GK') {
      state.controlled = ball.owner.team * 5 + ball.owner.index;
      return;
    }
    let best = null;
    let bestDist = Infinity;
    for (const player of players) {
      if (player.team !== 0 || player.role === 'GK') continue;
      const d = distance(player.x, player.y, ball.x, ball.y);
      if (d < bestDist) {
        bestDist = d;
        best = player;
      }
    }
    if (best !== null) state.controlled = best.team * 5 + best.index;
  }

  /**
   * One fixed step. `driver` steers the human's player: {mx, my, sprint, pass, shoot, aimY}.
   * In the goal and kickoff holds the world idles; in play the AI plans every other player.
   */
  function step(dt, driver) {
    let events = 0;
    state.excitement = Math.max(0, state.excitement - 0.22 * dt);
    updateConfetti(dt);

    if (state.phase === 'goal' || state.phase === 'kickoff') {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        if (state.phase === 'goal') {
          if (state.clock >= MATCH_SECONDS) {
            state.phase = 'over';
            events |= EVENT_FULLTIME | EVENT_WHISTLE;
          } else {
            state.phase = 'kickoff';
            state.phaseTimer = KICKOFF_HOLD;
            resetPositions(1 - state.lastGoalTeam);
            events |= EVENT_WHISTLE;
          }
        } else {
          state.phase = 'play';
        }
      }
      return events;
    }
    if (state.phase === 'over') return events;

    // Play: the clock runs, the human drives one Falcon, the AI drives the rest.
    state.clock += dt;
    if (state.clock >= MATCH_SECONDS) {
      state.clock = MATCH_SECONDS;
      state.phase = 'over';
      return EVENT_FULLTIME | EVENT_WHISTLE;
    }

    pickControlled();
    const orders = planTeam(state, random);
    for (const player of players) {
      const isControlled = player.team * 5 + player.index === state.controlled;
      if (isControlled) {
        movePlayer(player, driver.mx, driver.my, driver.sprint, dt);
      } else {
        const order = orders[player.team * 5 + player.index];
        movePlayer(player, order.mx, order.my, order.sprint, dt);
      }
    }

    const controlled = players[state.controlled];
    if (ball.owner === controlled) {
      if (driver.pass) events |= passBall(controlled);
      else if (driver.shoot) events |= shootBall(controlled, driver.aimY);
    }
    events |= tryTackles();
    events |= stepBall(dt);

    // The AI shoots and passes for the team in possession (the human's teammates too).
    if (ball.owner !== null && ball.owner !== controlled && state.phase === 'play') {
      const owner = ball.owner;
      const order = orders[owner.team * 5 + owner.index];
      if (order.pass) events |= passBall(owner);
      else if (order.shoot) events |= shootBall(owner, order.aimY ?? null);
    }
    return events;
  }

  reset();
  return { state, reset, step, passBall, shootBall, resetPositions };
}
