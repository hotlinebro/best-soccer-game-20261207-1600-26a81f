// The AI: pressing, positioning and the keeper. planTeam looks at the match state and returns
// one steering order per player ({mx, my, sprint, pass, shoot}). The human's controlled
// player gets an order too, but physics ignores it; the human's off-ball teammates follow
// theirs, so a move is built by the whole team, not by one chaser.
import { AI, BALL, GOAL, PITCH, PLAYER } from './config.js';
import { attackGoal, defendGoal, formationSpot } from './physics.js';

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function toward(fromX, fromY, toX, toY, arrive) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  if (dist < arrive) return { mx: 0, my: 0, dist };
  return { mx: dx / dist, my: dy / dist, dist };
}

/** Where a player should stand when their team does not have the ball: their spot, pulled toward it. */
function defensiveSpot(state, player) {
  const spot = formationSpot(player.team, player.index);
  const pull = 0.38;
  return {
    x: spot.x + (state.ball.x - spot.x) * pull * 0.5,
    y: spot.y + (state.ball.y - spot.y) * pull,
  };
}

/** Where a teammate should stand to offer a pass: their spot, pushed up the pitch. */
function supportSpot(state, player) {
  const spot = formationSpot(player.team, player.index);
  const push = player.role === 'FW' ? 110 : 40;
  const dir = state.ball.x > 640 ? 1 : -1;
  return {
    x: clamp(spot.x + (state.ball.x - spot.x) * 0.4 + dir * push * 0.3, PITCH.left + 20, PITCH.right - 20),
    y: clamp(spot.y + (state.ball.y - spot.y) * 0.45, PITCH.top + 20, PITCH.bottom - 20),
  };
}

function keeperOrder(state, player) {
  const goal = defendGoal(player.team);
  const mouthCentre = (GOAL.mouthTop + GOAL.mouthBottom) / 2;
  const ball = state.ball;
  const guardX = goal.x + (goal.x < 640 ? 16 : -16);
  const guardY = clamp(ball.y, GOAL.mouthTop + 24, GOAL.mouthBottom - 24);
  const ballNear = Math.hypot(ball.x - goal.x, ball.y - mouthCentre) < AI.keeperRush;
  const loose = ball.owner === null;
  // A shot flying at the goal: cut across to where it will cross the line.
  if (loose && Math.abs(ball.x - goal.x) < 230) {
    const towardGoal = (goal.x < 640 && ball.vx < 0) || (goal.x > 640 && ball.vx > 0);
    if (towardGoal && Math.abs(ball.vx) > 120) {
      const time = (goal.x - ball.x) / ball.vx;
      const interceptY = clamp(ball.y + ball.vy * time, GOAL.mouthTop + 10, GOAL.mouthBottom - 10);
      const move = toward(player.x, player.y, guardX, interceptY, 8);
      return { mx: move.mx, my: move.my, sprint: true, pass: false, shoot: false };
    }
  }
  if ((ballNear && loose) || (ballNear && ball.owner !== null && ball.owner.team !== player.team)) {
    const move = toward(player.x, player.y, ball.x, ball.y, 10);
    return { mx: move.mx, my: move.my, sprint: move.dist > 90, pass: false, shoot: false };
  }
  const move = toward(player.x, player.y, guardX, guardY, 8);
  return { mx: move.mx, my: move.my, sprint: false, pass: false, shoot: false };
}

function ownerOrder(state, player, random) {
  // A keeper who catches the ball distributes it at once; he never dribbles up the pitch.
  if (player.role === 'GK') {
    if (player.passCd <= 0) return { mx: 0, my: 0, sprint: false, pass: true, shoot: false };
    return { mx: 0, my: 0, sprint: false, pass: false, shoot: false };
  }
  const goal = attackGoal(player.team);
  const ball = state.ball;
  const distGoal = Math.hypot(goal.x - player.x, goal.y - player.y);
  let nearestFoe = Infinity;
  let foeX = 0;
  let foeY = 0;
  for (const other of state.players) {
    if (other.team === player.team) continue;
    const d = Math.hypot(other.x - player.x, other.y - player.y);
    if (d < nearestFoe) {
      nearestFoe = d;
      foeX = other.x;
      foeY = other.y;
    }
  }
  // Shoot when close enough to the goal with a lane; aim for the corner furthest from the
  // keeper, not at the ball's own height — the keeper already guards that line.
  const keeper = state.players.find((other) => other.team !== player.team && other.role === 'GK');
  const aimY = keeper && keeper.y > goal.y ? GOAL.mouthTop + 14 : GOAL.mouthBottom - 14;
  if (distGoal < AI.shootDistance && Math.abs(player.y - goal.y) < 190) {
    return { mx: 0, my: 0, sprint: false, pass: false, shoot: true, aimY };
  }
  if (player.passCd <= 0 && nearestFoe < AI.passUnderPressure && random() < 0.2) {
    return { mx: 0, my: 0, sprint: false, pass: true, shoot: false };
  }
  // Dribble at the goal, veering away from the nearest defender.
  let tx = goal.x;
  let ty = goal.y + (player.y - goal.y) * 0.35;
  if (nearestFoe < 90) {
    const away = Math.atan2(player.y - foeY, player.x - foeX);
    tx += Math.cos(away) * 70;
    ty += Math.sin(away) * 70;
  }
  const move = toward(player.x, player.y, tx, ty, 12);
  return { mx: move.mx, my: move.my, sprint: move.dist > 60 && player.stamina > 40, pass: false, shoot: false };
}

function pressOrder(state, player, rank) {
  const ball = state.ball;
  const lead = 0.18;
  const tx = ball.x + ball.vx * lead;
  const ty = ball.y + ball.vy * lead;
  const move = toward(player.x, player.y, tx, ty, 14);
  return { mx: move.mx, my: move.my, sprint: move.dist > 70 && player.stamina > 25, pass: false, shoot: false };
}

function chaseOrder(state, player) {
  const ball = state.ball;
  const move = toward(player.x, player.y, ball.x, ball.y, 12);
  return { mx: move.mx, my: move.my, sprint: move.dist > 80 && player.stamina > 25, pass: false, shoot: false };
}

function holdOrder(state, player, spot) {
  const move = toward(player.x, player.y, spot.x, spot.y, 10);
  return { mx: move.mx, my: move.my, sprint: move.dist > 140 && player.stamina > 50, pass: false, shoot: false };
}

/**
 * One order per player, in players[] order. `random` is the match's seeded random, so the
 * AI's choices are repeatable for a seed.
 */
export function planTeam(state, random) {
  const orders = [];
  const ball = state.ball;
  const owner = ball.owner;
  for (const player of state.players) {
    // The ball carrier decides first — a keeper with the ball distributes it instead of
    // guarding a goal he is already standing in.
    if (owner !== null && owner === player) {
      orders.push(ownerOrder(state, player, random));
      continue;
    }
    if (player.role === 'GK') {
      orders.push(keeperOrder(state, player));
      continue;
    }
    if (owner !== null && owner.team === player.team) {
      orders.push(holdOrder(state, player, supportSpot(state, player)));
      continue;
    }
    if (owner !== null && owner.team !== player.team) {
      // Press with the two nearest outfielders; the rest hold a defensive shape.
      let rank = 0;
      for (const mate of state.players) {
        if (mate.team !== player.team || mate.role === 'GK') continue;
        const dMate = Math.hypot(mate.x - ball.x, mate.y - ball.y);
        const dMine = Math.hypot(player.x - ball.x, player.y - ball.y);
        if (dMate < dMine) rank += 1;
      }
      if (rank < 2) orders.push(pressOrder(state, player, rank));
      else orders.push(holdOrder(state, player, defensiveSpot(state, player)));
      continue;
    }
    // Loose ball: the nearest outfielder of each team chases it.
    let nearest = true;
    for (const mate of state.players) {
      if (mate.team !== player.team || mate.role === 'GK') continue;
      if (Math.hypot(mate.x - ball.x, mate.y - ball.y) < Math.hypot(player.x - ball.x, player.y - ball.y)) {
        nearest = false;
        break;
      }
    }
    if (nearest) orders.push(chaseOrder(state, player));
    else orders.push(holdOrder(state, player, defensiveSpot(state, player)));
  }
  return orders;
}
