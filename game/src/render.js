// Drawing only: the match state and the current screen in, pixels out. The 1280x720 pitch
// is scaled to fit the window and centred, the margin filled with the backdrop colour. The
// crowd sits in stands above and below the pitch and jumps when the excitement is high; the
// ball's shadow stays on the grass while the ball itself rises, so a lobbed shot reads at speed.
import { BALL, FIELD, FONT, GOAL, MATCH_SECONDS, PALETTE, PITCH, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const CROWD_COLORS = ['#e5484d', '#2f6fed', '#f2c94c', '#ffffff', '#ff8a3d', '#7ee081', '#e8b4ff', '#ffd23f', '#8ecae6', '#ffb703'];

function crowdSeed(index) {
  let a = (index * 2654435761) >>> 0;
  a = (a ^ (a >>> 15)) >>> 0;
  a = Math.imul(a, 2246822519) >>> 0;
  a = (a ^ (a >>> 13)) >>> 0;
  return a / 4294967296;
}

function formatClock(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');
  const clockLabel = cachedLabel('');
  const fonts = new Map();

  // The crowd, fixed at boot: rows above and below the pitch, each dot with a colour and a jump phase.
  const crowd = [];
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 96; col += 1) {
      const top = row < 3;
      crowd.push({
        x: 60 + col * 12.4 + crowdSeed(row * 96 + col) * 8,
        y: top ? 34 + row * 20 : 676 + row * 14,
        color: CROWD_COLORS[Math.floor(crowdSeed(row * 96 + col + 7) * CROWD_COLORS.length)],
        phase: crowdSeed(row * 96 + col + 13) * Math.PI * 2,
        size: 4 + crowdSeed(row * 96 + col + 29) * 3,
      });
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight || ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawCrowd(state, now) {
    context.fillStyle = PALETTE.stand;
    context.fillRect(0, 0, FIELD.width, PITCH.top - 8);
    context.fillRect(0, PITCH.bottom + 8, FIELD.width, FIELD.height - PITCH.bottom - 8);
    context.fillStyle = PALETTE.standRow;
    for (let row = 0; row < 3; row += 1) context.fillRect(0, 26 + row * 20, FIELD.width, 3);
    const excitement = state.excitement;
    for (let i = 0; i < crowd.length; i += 1) {
      const dot = crowd[i];
      const jump = excitement > 0.05 ? Math.abs(Math.sin(now * 9 + dot.phase)) * excitement * 13 : 0;
      context.fillStyle = dot.color;
      context.beginPath();
      context.arc(dot.x, dot.y - jump, dot.size, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawPitch() {
    // Mowing stripes, then the marked areas: boundary, halfway line, centre circle and
    // spot, penalty boxes and arcs, corner arcs, and the two goals with their nets.
    const stripes = 8;
    const stripeWidth = (PITCH.right - PITCH.left) / stripes;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.left + i * stripeWidth, PITCH.top, stripeWidth + 1, PITCH.bottom - PITCH.top);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    context.beginPath();
    context.moveTo(640, PITCH.top);
    context.lineTo(640, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc(640, 390, 78, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(640, 390, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes and six-yard boxes, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? PITCH.left : PITCH.right;
      const dir = side === 0 ? 1 : -1;
      context.strokeRect(Math.min(x0, x0 + dir * 150), 220, 150, 340);
      context.strokeRect(Math.min(x0, x0 + dir * 62), 290, 62, 200);
      context.beginPath();
      context.arc(x0 + dir * 150, 390, 62, side === 0 ? -Math.PI / 3 : Math.PI * 2 / 3, side === 0 ? Math.PI / 3 : Math.PI * 4 / 3);
      context.stroke();
      context.beginPath();
      context.arc(x0 + dir * 104, 390, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Corner arcs.
    for (const cx of [PITCH.left, PITCH.right]) {
      for (const cy of [PITCH.top, PITCH.bottom]) {
        context.beginPath();
        context.arc(cx, cy, 18, cx === PITCH.left ? 0 : Math.PI / 2, cx === PITCH.left ? Math.PI / 2 : Math.PI);
        context.stroke();
      }
    }
    drawGoal(PITCH.left, -1);
    drawGoal(PITCH.right, 1);
  }

  function drawGoal(lineX, dir) {
    const x0 = lineX + (dir < 0 ? -GOAL.depth : 0);
    // Net: pale hatch behind the line, then the posts.
    context.fillStyle = 'rgba(255,255,255,0.10)';
    context.fillRect(x0, GOAL.mouthTop, GOAL.depth, GOAL.mouthBottom - GOAL.mouthTop);
    context.strokeStyle = PALETTE.net;
    context.lineWidth = 1;
    for (let y = GOAL.mouthTop + 8; y < GOAL.mouthBottom; y += 12) {
      context.beginPath();
      context.moveTo(x0, y);
      context.lineTo(x0 + GOAL.depth, y);
      context.stroke();
    }
    for (let x = x0 + 8; x < x0 + GOAL.depth; x += 10) {
      context.beginPath();
      context.moveTo(x, GOAL.mouthTop);
      context.lineTo(x, GOAL.mouthBottom);
      context.stroke();
    }
    context.strokeStyle = '#ffffff';
    context.lineWidth = 5;
    context.beginPath();
    context.moveTo(lineX, GOAL.mouthTop);
    context.lineTo(lineX, GOAL.mouthBottom);
    context.stroke();
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(lineX, GOAL.mouthTop, 5, 0, Math.PI * 2);
    context.arc(lineX, GOAL.mouthBottom, 5, 0, Math.PI * 2);
    context.fill();
  }

  function drawPlayers(state, now) {
    const sorted = [...state.players].sort((a, b) => a.y - b.y);
    for (const player of sorted) {
      const team = TEAMS[player.team];
      const controlled = state.players[state.controlled] === player;
      // Shadow, then the kit: shirt circle, shorts arc, number, facing tick.
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.beginPath();
      context.ellipse(player.x, player.y + PLAYER.radius * 0.8, PLAYER.radius, PLAYER.radius * 0.4, 0, 0, Math.PI * 2);
      context.fill();
      if (controlled) {
        context.strokeStyle = '#ffffff';
        context.lineWidth = 3;
        context.beginPath();
        context.arc(player.x, player.y, PLAYER.radius + 5, 0, Math.PI * 2);
        context.stroke();
      }
      context.fillStyle = team.shirt;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER.radius, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = team.shorts;
      context.beginPath();
      context.arc(player.x, player.y + PLAYER.radius * 0.55, PLAYER.radius * 0.62, 0, Math.PI);
      context.fill();
      text(String(player.number), player.x, player.y + 5, 13, team.number, 'center', '700');
      context.strokeStyle = team.shirtDark;
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(player.x + player.faceX * PLAYER.radius, player.y + player.faceY * PLAYER.radius);
      context.lineTo(player.x + player.faceX * (PLAYER.radius + 6), player.y + player.faceY * (PLAYER.radius + 6));
      context.stroke();
      if (state.ball.owner === player) {
        context.fillStyle = '#ffffff';
        context.beginPath();
        context.moveTo(player.x, player.y - PLAYER.radius - 14);
        context.lineTo(player.x - 6, player.y - PLAYER.radius - 22);
        context.lineTo(player.x + 6, player.y - PLAYER.radius - 22);
        context.closePath();
        context.fill();
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    // The trail reads as speed; the shadow stays on the grass while the ball rises.
    for (let i = 0; i < ball.trail.length; i += 1) {
      const point = ball.trail[i];
      const alpha = (i / ball.trail.length) * 0.22;
      context.fillStyle = `rgba(255,255,255,${alpha})`;
      context.beginPath();
      context.arc(point.x, point.y, BALL.radius * (0.4 + 0.6 * (i / ball.trail.length)), 0, Math.PI * 2);
      context.fill();
    }
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath();
    context.ellipse(ball.x, ball.y + BALL.radius * 0.7, BALL.radius * (1 + ball.z / 300), BALL.radius * 0.45, 0, 0, Math.PI * 2);
    context.fill();
    const lift = ball.z * 0.6;
    const by = ball.y - lift;
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#222222';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(ball.x, by, BALL.radius, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = '#222222';
    context.beginPath();
    context.arc(ball.x, by, 2.6, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x - 4.4, by - 2.6, 1.6, 0, Math.PI * 2);
    context.arc(ball.x + 4.4, by - 2.6, 1.6, 0, Math.PI * 2);
    context.arc(ball.x, by + 4.6, 1.6, 0, Math.PI * 2);
    context.fill();
  }

  function drawConfetti(state) {
    for (const piece of state.confetti) {
      context.globalAlpha = Math.max(0, Math.min(1, piece.life));
      context.fillStyle = piece.color;
      context.fillRect(piece.x, piece.y, piece.size, piece.size * 0.6);
    }
    context.globalAlpha = 1;
  }

  function drawScoreboard(state) {
    const w = 420;
    const h = 52;
    const x = (FIELD.width - w) / 2;
    const y = 10;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, w, h, 10);
    context.fill();
    context.textBaseline = 'middle';
    text(TEAMS[0].short, x + 66, y + h / 2 + 1, 24, TEAMS[0].shirt, 'center', '800');
    text(TEAMS[1].short, x + w - 66, y + h / 2 + 1, 24, TEAMS[1].shirt, 'center', '800');
    const score = `${state.score[0]} — ${state.score[1]}`;
    text(scoreLabel(score), x + w / 2, y + h / 2 - 9, 26, PALETTE.text, 'center', '800');
    text(clockLabel(formatClock(state.clock)), x + w / 2, y + h / 2 + 14, 15, PALETTE.muted, 'center', '600');
    context.fillStyle = TEAMS[0].shirt;
    context.fillRect(x + 14, y + h / 2 - 8, 26, 16);
    context.fillStyle = TEAMS[1].shirt;
    context.fillRect(x + w - 40, y + h / 2 - 8, 26, 16);
  }

  function drawStamina(state) {
    const player = state.players[state.controlled];
    if (player === undefined) return;
    const x = 24;
    const y = FIELD.height - 40;
    context.textBaseline = 'alphabetic';
    text('STAMINA', x, y - 8, 13, PALETTE.muted, 'left', '700');
    context.fillStyle = 'rgba(255,255,255,0.18)';
    context.beginPath();
    context.roundRect(x, y, 170, 12, 6);
    context.fill();
    context.fillStyle = player.stamina > 30 ? '#7ee081' : '#f2c94c';
    context.beginPath();
    context.roundRect(x, y, 170 * (player.stamina / 100), 12, 6);
    context.fill();
    text('WASD move · SHIFT sprint · J pass · K shoot · click aims a shot · P pause', FIELD.width - 24, FIELD.height - 22, 14, PALETTE.muted, 'right');
  }

  function drawGoalBanner(state) {
    if (state.phase !== 'goal') return;
    context.fillStyle = 'rgba(0,0,0,0.35)';
    context.fillRect(0, 240, FIELD.width, 150);
    context.textBaseline = 'middle';
    text('GOAL!', FIELD.width / 2, 300, 84, PALETTE.banner, 'center', '900');
    text(`${state.goalScorer} scores!`, FIELD.width / 2, 356, 24, PALETTE.text, 'center', '600');
  }

  function drawKickoffHint(state) {
    if (state.phase !== 'kickoff') return;
    context.textBaseline = 'middle';
    text('KICK OFF', FIELD.width / 2, 200, 40, PALETTE.text, 'center', '800');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.beginPath();
    context.roundRect(x, y, PANEL.width, height, 14);
    context.fill();
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 48, PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 22, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 40, 24, PALETTE.gold, 'center', '700');
  }

  /** Paint one frame: stands and crowd, pitch, players, ball, then the HUD or a panel. */
  function draw(state, screen, best, now) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawCrowd(state, now);
    drawPitch();
    drawPlayers(state, now);
    drawBall(state);
    drawConfetti(state);
    drawScoreboard(state);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Ember Falcons vs Harbor Blues — five-a-side, two minutes.',
        'Move with WASD or arrows. SHIFT sprints and drains stamina.',
        'J passes to a teammate. K shoots — click to aim at the corner.',
        'Build the move, then finish it. First to the final whistle wins.',
        best > 0 ? `Best winning margin: ${best}` : '',
      ];
      drawPanel("Striker's Dawn", lines, 'Press Space or click to kick off');
      return;
    }
    drawStamina(state);
    drawGoalBanner(state);
    drawKickoffHint(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The match will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const home = state.score[0];
      const away = state.score[1];
      const result = home > away ? 'Ember Falcons win!' : away > home ? 'Harbor Blues win!' : 'A draw under the lights.';
      const lines = [
        result,
        `${TEAMS[0].name} ${home} — ${away} ${TEAMS[1].name}`,
        `Passes ${state.stats.passes[0]} · Shots ${state.stats.shots[0]} · Tackles ${state.stats.tackles[0]}`,
        best > 0 ? `Best winning margin: ${best}` : '',
      ];
      drawPanel('Full time', lines, 'Press Space or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, formatClock };
}
