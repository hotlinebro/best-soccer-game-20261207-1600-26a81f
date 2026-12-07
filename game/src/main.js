// Boot and the one loop: input is read every frame, the match advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is there.
// The game moves between four screens: title, play, paused and full time.
//
// ?seed=N fixes the match. ?shot=kickoff|attack|goal|fulltime (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createMatch, EVENT_BOUNCE, EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_PASS, EVENT_SHOT, EVENT_TACKLE, EVENT_WHISTLE } from './physics.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const match = createMatch(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, match);
  let painted = 0;
  function paint() {
    renderer.draw(match.state, scene.screen, scene.best, 1.2);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let mouseShootLatched = false;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    match.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.enable();
    audio.whistle(1);
    announce('Kick off. Ember Falcons against Harbor Blues, two minutes.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const margin = match.state.score[0] - match.state.score[1];
    if (margin > best) {
      best = margin;
      saveBest(best);
    }
    const s = match.state.score;
    announce(`Full time. Ember Falcons ${s[0]}, Harbor Blues ${s[1]}.`);
  }

  function handleEvents(events) {
    if (events & EVENT_GOAL) {
      audio.cheer();
      audio.horn();
      const s = match.state.score;
      announce(`Goal! Ember Falcons ${s[0]}, Harbor Blues ${s[1]}.`);
    }
    if (events & EVENT_FULLTIME) {
      audio.whistle(3);
      endGame();
    } else if (events & EVENT_WHISTLE) {
      audio.whistle(1);
    }
    if (events & EVENT_SHOT) audio.shoot();
    else if (events & EVENT_PASS) audio.pass();
    else if (events & EVENT_KICK) audio.kick(0.8);
    if (events & EVENT_TACKLE) audio.tackle();
    if (events & EVENT_BOUNCE) audio.bounce();
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM) audio.enable();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    return actions;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = handleActions();
    if (screen === SCREEN_PLAY) {
      const move = input.move();
      const pointer = input.pointer();
      // A click during play is an aimed shot at the pointer's height; the latch keeps one
      // click to one shot.
      let shoot = Boolean(actions & ACTION_SHOOT);
      let aimY = null;
      if (pointer.down && !mouseShootLatched) {
        mouseShootLatched = true;
        shoot = true;
        aimY = pointer.y;
      }
      if (!pointer.down) mouseShootLatched = false;
      const driver = {
        mx: move.x,
        my: move.y,
        sprint: input.sprinting(),
        pass: Boolean(actions & ACTION_PASS),
        shoot,
        aimY,
      };
      while (accumulator >= STEP) {
        const events = match.step(STEP, driver);
        handleEvents(events);
        driver.pass = false;
        driver.shoot = false;
        accumulator -= STEP;
        if (match.state.phase === 'over') break;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(match.state, screen, best, now / 1000);
  }

  // Leaving the tab pauses a running game rather than letting the match run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce("Striker's Dawn. Press Space or click to kick off.");
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
