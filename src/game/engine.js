import {
  LEVELS,
  getLevelById,
  MAX_DRAG_DIST,
  MIN_DRAG_DIST,
  MAX_LAUNCH_SPEED,
  MIN_LAUNCH_SPEED,
} from './levels.js';
import {
  FIXED_DT,
  createProbe,
  stepProbe,
  simulateTrajectory,
  calculateScore,
  computeGravity,
} from './physics.js';
import { OrbitalRenderer } from './renderer.js';
import { sound } from './audio.js';

export class OrbitalGameEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.renderer = new OrbitalRenderer(canvas);
    this.callbacks = callbacks;

    this.level = getLevelById(1);
    this.phase = 'idle'; // 'idle' | 'flying' | 'won' | 'crashed'
    this.attempts = 1;
    this.simTime = 0;
    this.visualTime = 0;
    this.accumulator = 0;
    this.lastFrameAt = 0;
    this.rafId = null;

    this.probe = createProbe(this.level, 0, 0, 0);
    this.trail = [];
    this.ghostTrail = [];
    this.particles = [];
    this.shake = 0;
    this.hasLaunchedOnce = false;
    this.preview = null;
    this.aim = {
      active: false,
      pointerId: null,
      handleX: this.level.spawn.x,
      handleY: this.level.spawn.y,
      vx: 0,
      vy: 0,
      powerRatio: 0,
      angleDeg: 0,
    };

    this.boundResize = () => this.renderer.resize();
    this.boundPointerDown = (e) => this.handlePointerDown(e);
    this.boundPointerMove = (e) => this.handlePointerMove(e);
    this.boundPointerUp = (e) => this.handlePointerUp(e);
    this.boundPointerCancel = () => this.cancelAim();
    this.boundKeyDown = (e) => this.handleKeyDown(e);

    this.attachEvents();
    this.emitHud();
    this.startLoop();
  }

  attachEvents() {
    window.addEventListener('resize', this.boundResize);
    window.addEventListener('keydown', this.boundKeyDown);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerCancel);
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('keydown', this.boundKeyDown);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerCancel);
  }

  loadLevel(levelId, resetAttempts = true) {
    this.level = getLevelById(levelId);
    this.phase = 'idle';
    if (resetAttempts) {
      this.attempts = 1;
      this.ghostTrail = [];
    }
    this.simTime = 0;
    this.accumulator = 0;
    this.probe = createProbe(this.level, 0, 0, 0);
    this.trail = [];
    this.particles = [];
    this.shake = 0;
    this.preview = null;
    this.aim.active = false;
    this.aim.pointerId = null;
    this.aim.powerRatio = 0;
    this.aim.angleDeg = 0;
    this.emitHud();
    this.callbacks.onLevelChange?.(this.level);
  }

  retryShot() {
    if (this.trail.length > 4) {
      this.ghostTrail = this.trail.slice(0, 260).map((p) => ({ x: p.x, y: p.y }));
    }
    this.attempts += 1;
    this.phase = 'idle';
    this.probe = createProbe(this.level, 0, 0, this.simTime);
    this.trail = [];
    this.preview = null;
    this.aim.active = false;
    this.aim.pointerId = null;
    this.aim.powerRatio = 0;
    this.aim.angleDeg = 0;
    this.emitHud();
  }

  cleanReset() {
    this.loadLevel(this.level.id, true);
  }

  handleKeyDown(e) {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.key === 'Escape' && this.aim.active) {
      this.cancelAim();
      return;
    }
    if (e.key === 'r' || e.key === 'R') {
      if (e.shiftKey) this.cleanReset();
      else this.retryShot();
      return;
    }
    if ((e.key === ' ' || e.key === 'Enter') && this.phase === 'won') {
      e.preventDefault();
      this.callbacks.onRequestNextLevel?.();
      return;
    }
    if (e.key >= '1' && e.key <= '9') {
      const lvlId = Number(e.key);
      if (lvlId <= LEVELS.length) this.callbacks.onRequestLevel?.(lvlId);
    } else if (e.key === '0' && LEVELS.length >= 10) {
      this.callbacks.onRequestLevel?.(10);
    }
  }

  handlePointerDown(e) {
    if (this.phase !== 'idle') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    sound.ensureContext();
    const pos = this.renderer.clientToWorld(e.clientX, e.clientY);
    const dist = Math.hypot(pos.x - this.level.spawn.x, pos.y - this.level.spawn.y);
    // Allow generous drag start anywhere near the left launch zone
    if (dist > 260 && pos.x > this.level.spawn.x + 150) return;

    e.preventDefault();
    this.canvas.setPointerCapture?.(e.pointerId);
    this.aim.active = true;
    this.aim.pointerId = e.pointerId;
    this.updateAim(pos);
  }

  handlePointerMove(e) {
    if (!this.aim.active || e.pointerId !== this.aim.pointerId) return;
    const pos = this.renderer.clientToWorld(e.clientX, e.clientY);
    this.updateAim(pos);
  }

  handlePointerUp(e) {
    if (!this.aim.active || e.pointerId !== this.aim.pointerId) return;
    const pos = this.renderer.clientToWorld(e.clientX, e.clientY);
    this.updateAim(pos);

    const dragDist = Math.hypot(this.level.spawn.x - this.aim.handleX, this.level.spawn.y - this.aim.handleY);
    this.aim.active = false;
    this.aim.pointerId = null;

    if (dragDist < MIN_DRAG_DIST) {
      this.preview = null;
      this.aim.powerRatio = 0;
      this.emitHud();
      return;
    }

    this.launchProbe(this.aim.vx, this.aim.vy);
  }

  cancelAim() {
    this.aim.active = false;
    this.aim.pointerId = null;
    this.aim.powerRatio = 0;
    this.preview = null;
    this.emitHud();
  }

  updateAim(worldPos) {
    const sx = this.level.spawn.x;
    const sy = this.level.spawn.y;
    let dx = sx - worldPos.x;
    let dy = sy - worldPos.y;
    let dist = Math.hypot(dx, dy);

    if (dist > MAX_DRAG_DIST) {
      const k = MAX_DRAG_DIST / dist;
      dx *= k;
      dy *= k;
      dist = MAX_DRAG_DIST;
    }

    this.aim.handleX = sx - dx;
    this.aim.handleY = sy - dy;

    if (dist < MIN_DRAG_DIST) {
      this.aim.powerRatio = 0;
      this.aim.angleDeg = 0;
      this.aim.vx = 0;
      this.aim.vy = 0;
      this.preview = null;
      this.emitHud();
      return;
    }

    const powerRatio = (dist - MIN_DRAG_DIST) / (MAX_DRAG_DIST - MIN_DRAG_DIST);
    const speed = MIN_LAUNCH_SPEED + powerRatio * (MAX_LAUNCH_SPEED - MIN_LAUNCH_SPEED);
    const dirX = dx / dist;
    const dirY = dy / dist;
    const prevTick = Math.floor(this.aim.powerRatio * 12);
    const nextTick = Math.floor(powerRatio * 12);

    this.aim.powerRatio = powerRatio;
    this.aim.angleDeg = Math.round((Math.atan2(-dirY, dirX) * 180) / Math.PI);
    this.aim.vx = dirX * speed;
    this.aim.vy = dirY * speed;

    if (nextTick !== prevTick) {
      sound.playAimTick(powerRatio);
    }

    this.preview = simulateTrajectory(this.level, this.aim.vx, this.aim.vy, this.simTime, this.level.previewSteps || 285);
    this.emitHud();
  }

  launchProbe(vx, vy) {
    this.hasLaunchedOnce = true;
    this.lastLaunch = {
      levelId: this.level.id,
      vx,
      vy,
      launchTime: this.simTime,
    };
    this.phase = 'flying';
    this.probe = createProbe(this.level, vx, vy, this.simTime);
    this.trail = [{ x: this.probe.x, y: this.probe.y, highG: false }];
    this.preview = null;
    this.spawnBurst(this.probe.x, this.probe.y, '#38BDF8', 14, 130);
    sound.playLaunch(this.aim.powerRatio);
    this.emitHud();
  }

  spawnBurst(x, y, color, count = 22, speedMax = 210) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * speedMax;
      const life = 0.45 + Math.random() * 0.55;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life,
        maxLife: life,
        size: 1.8 + Math.random() * 3.1,
        color,
        alpha: 0.95,
      });
    }
  }

  spawnThrusterSpark() {
    const g = computeGravity(this.probe.x, this.probe.y, this.level);
    const highG = g.mag > 210;
    const speed = Math.hypot(this.probe.vx, this.probe.vy) || 1;
    const backX = -this.probe.vx / speed;
    const backY = -this.probe.vy / speed;
    this.particles.push({
      x: this.probe.x + backX * 7 + (Math.random() - 0.5) * 4,
      y: this.probe.y + backY * 7 + (Math.random() - 0.5) * 4,
      vx: backX * (35 + Math.random() * 45) + (Math.random() - 0.5) * 32,
      vy: backY * (35 + Math.random() * 45) + (Math.random() - 0.5) * 32,
      life: 0.28 + Math.random() * 0.22,
      maxLife: 0.5,
      size: highG ? 3.2 : 2.1,
      color: highG ? '#FBBF24' : '#38BDF8',
      alpha: 0.78,
    });
  }

  update(dt) {
    this.visualTime += dt;
    this.shake = Math.max(0, this.shake - dt * 2.8);

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.985;
      pt.vy *= 0.985;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }

    // Advance physics with fixed timestep
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 10) {
      this.accumulator -= FIXED_DT;
      steps++;

      if (this.phase === 'idle') {
        this.simTime += FIXED_DT;
      } else if (this.phase === 'flying') {
        const status = stepProbe(this.probe, this.level, FIXED_DT);
        this.simTime = this.probe.simTime;

        if (steps % 2 === 0 || status !== 'flying') {
          const g = computeGravity(this.probe.x, this.probe.y, this.level);
          this.trail.push({
            x: this.probe.x,
            y: this.probe.y,
            highG: g.mag > 205,
          });
          if (this.trail.length > 260) this.trail.shift();
          if (Math.random() < 0.75) this.spawnThrusterSpark();
        }

        if (status === 'beacon') {
          this.phase = 'won';
          this.spawnBurst(this.probe.x, this.probe.y, '#2DD4BF', 34, 240);
          this.spawnBurst(this.probe.x, this.probe.y, '#FBBF24', 24, 190);
          const breakdown = calculateScore(this.level, {
            flightTime: this.probe.flightTime,
            attempts: this.attempts,
            slingshotEnergy: this.probe.slingshotEnergy,
            peakSpeed: this.probe.peakSpeed,
            launchSpeed: this.probe.launchSpeed,
          });
          sound.playBeacon(breakdown.stars);
          this.emitHud();
          const shot = this.lastLaunch
            ? { ...this.lastLaunch, attempts: this.attempts }
            : { levelId: this.level.id, vx: 0, vy: 0, launchTime: 0, attempts: this.attempts };
          this.callbacks.onWin?.(this.level, breakdown, shot);
          break;
        }

        if (status === 'planet' || status === 'well' || status === 'asteroid') {
          this.phase = 'crashed';
          this.shake = 1.0;
          this.spawnBurst(this.probe.x, this.probe.y, '#FB7185', 28, 220);
          this.spawnBurst(this.probe.x, this.probe.y, '#F59E0B', 14, 140);
          sound.playCrash();
          this.emitHud();
          window.setTimeout(() => {
            if (this.phase === 'crashed') this.retryShot();
          }, 720);
          break;
        }

        if (status === 'oob') {
          this.phase = 'crashed';
          this.emitHud();
          window.setTimeout(() => {
            if (this.phase === 'crashed') this.retryShot();
          }, 420);
          break;
        }
      }
    }

    // Keep trajectory preview synchronized with moving asteroids while aiming
    if (this.phase === 'idle' && this.aim.active && this.aim.powerRatio > 0 && this.level.asteroids.length > 0) {
      this.preview = simulateTrajectory(this.level, this.aim.vx, this.aim.vy, this.simTime, this.level.previewSteps || 285);
    }
  }

  emitHud() {
    this.callbacks.onHudUpdate?.({
      levelId: this.level.id,
      levelCode: this.level.code,
      levelName: this.level.name,
      briefing: this.level.briefing,
      phase: this.phase,
      attempts: this.attempts,
      aiming: this.aim.active && this.aim.powerRatio > 0,
      angleDeg: this.aim.angleDeg,
      powerPct: Math.round(this.aim.powerRatio * 100),
      hasLaunchedOnce: this.hasLaunchedOnce,
    });
  }

  startLoop() {
    this.lastFrameAt = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0, (now - this.lastFrameAt) / 1000));
      this.lastFrameAt = now;
      this.update(dt);
      this.renderer.render({
        level: this.level,
        phase: this.phase,
        probe: this.probe,
        trail: this.trail,
        ghostTrail: this.ghostTrail,
        particles: this.particles,
        preview: this.preview,
        aim: this.aim,
        simTime: this.simTime,
        visualTime: this.visualTime,
        shake: this.shake,
        hasLaunchedOnce: this.hasLaunchedOnce,
      });
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }
}
