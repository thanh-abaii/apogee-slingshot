import { WORLD_WIDTH, WORLD_HEIGHT, PROBE_RADIUS } from './levels.js';
import { getAsteroidPosition } from './physics.js';

const PLANET_PALETTES = {
  amber: {
    core: '#FEF3C7',
    mid: '#F59E0B',
    dark: '#78350F',
    glow: 'rgba(245, 158, 11, 0.34)',
    rim: 'rgba(253, 224, 71, 0.7)',
    ring: 'rgba(251, 191, 36, 0.36)',
  },
  cyan: {
    core: '#E0F2FE',
    mid: '#0EA5E9',
    dark: '#0C4A6E',
    glow: 'rgba(56, 189, 248, 0.34)',
    rim: 'rgba(125, 211, 252, 0.72)',
    ring: 'rgba(56, 189, 248, 0.32)',
  },
  coral: {
    core: '#FFE4E6',
    mid: '#F43F5E',
    dark: '#881337',
    glow: 'rgba(251, 113, 133, 0.32)',
    rim: 'rgba(253, 164, 175, 0.68)',
    ring: 'rgba(251, 113, 133, 0.34)',
  },
  slate: {
    core: '#E2E8F0',
    mid: '#64748B',
    dark: '#1E293B',
    glow: 'rgba(148, 163, 184, 0.25)',
    rim: 'rgba(203, 213, 225, 0.6)',
    ring: 'rgba(148, 163, 184, 0.28)',
  },
};

const WELL_PALETTES = {
  amber: { ring: '#F59E0B', glow: 'rgba(245, 158, 11, 0.28)', soft: 'rgba(245, 158, 11, 0.08)' },
  cyan: { ring: '#38BDF8', glow: 'rgba(56, 189, 248, 0.28)', soft: 'rgba(56, 189, 248, 0.08)' },
  teal: { ring: '#2DD4BF', glow: 'rgba(45, 212, 191, 0.28)', soft: 'rgba(45, 212, 191, 0.08)' },
  coral: { ring: '#FB7185', glow: 'rgba(251, 113, 133, 0.30)', soft: 'rgba(251, 113, 133, 0.09)' },
};

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class OrbitalRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.stars = this.generateStarfield(190);
    this.asteroidShapes = new Map();
    this.scale = 1;
    this.offsetX = 0;
    this.offsetY = 0;
    this.dpr = 1;
    this.resize();
  }

  generateStarfield(count) {
    const rng = seededRandom(202606);
    const stars = [];
    const tints = ['#F8FAFC', '#E0F2FE', '#FEF3C7', '#CBD5E1'];
    for (let i = 0; i < count; i++) {
      stars.push({
        x: rng() * WORLD_WIDTH,
        y: rng() * WORLD_HEIGHT,
        r: 0.5 + rng() * 1.45,
        alpha: 0.2 + rng() * 0.65,
        twinkleSpeed: 0.6 + rng() * 2.1,
        twinklePhase: rng() * Math.PI * 2,
        tint: tints[Math.floor(rng() * tints.length)],
      });
    }
    return stars;
  }

  getAsteroidShape(asteroid) {
    if (this.asteroidShapes.has(asteroid.id + ':' + asteroid.seed)) {
      return this.asteroidShapes.get(asteroid.id + ':' + asteroid.seed);
    }
    const rng = seededRandom(asteroid.seed || 7);
    const verts = 9;
    const pts = [];
    for (let i = 0; i < verts; i++) {
      const theta = (i / verts) * Math.PI * 2;
      const rr = asteroid.radius * (0.76 + rng() * 0.34);
      pts.push({ x: Math.cos(theta) * rr, y: Math.sin(theta) * rr });
    }
    const craters = [];
    for (let i = 0; i < 3; i++) {
      craters.push({
        x: (rng() - 0.5) * asteroid.radius * 0.85,
        y: (rng() - 0.5) * asteroid.radius * 0.85,
        r: asteroid.radius * (0.14 + rng() * 0.14),
      });
    }
    const shape = { pts, craters };
    this.asteroidShapes.set(asteroid.id + ':' + asteroid.seed, shape);
    return shape;
  }

  resize() {
    const rect = this.canvas.parentElement
      ? this.canvas.parentElement.getBoundingClientRect()
      : { width: window.innerWidth, height: window.innerHeight };
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(240, Math.floor(rect.height));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;

    // Fit logical 1200x720 world with comfortable HUD breathing room
    const padX = Math.max(16, w * 0.02);
    const padTop = w <= 720 ? 108 : 74;
    const padBottom = w < 720 ? 78 : 70;
    const availW = Math.max(200, w - padX * 2);
    const availH = Math.max(160, h - padTop - padBottom);
    this.scale = Math.min(availW / WORLD_WIDTH, availH / WORLD_HEIGHT);
    this.offsetX = (w - WORLD_WIDTH * this.scale) * 0.5;
    this.offsetY = padTop + (availH - WORLD_HEIGHT * this.scale) * 0.5;
    this.viewW = w;
    this.viewH = h;
  }

  clientToWorld(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: (sx - this.offsetX) / this.scale,
      y: (sy - this.offsetY) / this.scale,
    };
  }

  render(state) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Full-viewport deep observatory void background (no purple, no grid)
    const bg = ctx.createRadialGradient(
      this.viewW * 0.52,
      this.viewH * 0.42,
      40,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.78,
    );
    bg.addColorStop(0, '#0D1729');
    bg.addColorStop(0.55, '#070C17');
    bg.addColorStop(1, '#04070D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Subtle soft atmospheric horizon nebulae (warm amber + deep teal)
    this.drawAmbientNebula(ctx, this.viewW * 0.22, this.viewH * 0.72, Math.max(this.viewW, 500) * 0.32, 'rgba(14, 165, 233, 0.055)');
    this.drawAmbientNebula(ctx, this.viewW * 0.82, this.viewH * 0.28, Math.max(this.viewW, 500) * 0.28, 'rgba(245, 158, 11, 0.05)');
    this.drawAmbientNebula(ctx, this.viewW * 0.56, this.viewH * 0.84, Math.max(this.viewW, 500) * 0.26, 'rgba(45, 212, 191, 0.04)');

    // Transform into logical world coordinates with subtle screen shake
    const shakeX = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 10 : 0;
    const shakeY = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 10 : 0;
    ctx.translate(this.offsetX + shakeX, this.offsetY + shakeY);
    ctx.scale(this.scale, this.scale);

    // Crisp subtle arena frame boundary
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 1.2;
    this.roundRect(ctx, 8, 8, WORLD_WIDTH - 16, WORLD_HEIGHT - 16, 20);
    ctx.stroke();
    ctx.restore();

    this.drawStars(ctx, state.visualTime);
    this.drawAsteroidTracks(ctx, state.level);

    // Gravity wells (behind planets for clean depth)
    for (const well of state.level.wells) {
      this.drawGravityWell(ctx, well, state.visualTime);
    }

    // Previous shot ghost arc
    if (state.ghostTrail && state.ghostTrail.length > 1) {
      this.drawGhostTrail(ctx, state.ghostTrail);
    }

    // Planets (back ring, glow, lit body, front ring)
    for (const planet of state.level.planets) {
      this.drawPlanet(ctx, planet, state.visualTime);
    }

    // Target beacon
    this.drawBeacon(ctx, state.level.beacon, state.visualTime, state.phase === 'won');

    // Drifting asteroids
    for (const asteroid of state.level.asteroids) {
      this.drawAsteroid(ctx, asteroid, state.simTime);
    }

    // Curved trajectory preview & slingshot aim tether
    if (state.phase === 'idle' && state.aim && state.aim.active && state.preview) {
      this.drawTrajectoryPreview(ctx, state.preview);
      this.drawAimTether(ctx, state.level.spawn, state.aim);
    } else if (state.phase === 'idle' && state.level.id === 1 && !state.hasLaunchedOnce) {
      this.drawFirstLevelPulse(ctx, state.level.spawn, state.visualTime);
    }

    // Active probe ribbon trail
    if (state.trail && state.trail.length > 1) {
      this.drawProbeTrail(ctx, state.trail);
    }

    // Particles (sparks, dust, bursts)
    this.drawParticles(ctx, state.particles);

    // Launch pad reticle
    this.drawLaunchPad(ctx, state.level.spawn, state.visualTime, state.phase === 'idle');

    // Probe
    if (state.probe && state.phase !== 'crashed') {
      this.drawProbe(ctx, state.probe, state.aim, state.phase, state.visualTime);
    }

    ctx.restore();
  }

  drawAmbientNebula(ctx, x, y, radius, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  drawStars(ctx, time) {
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const twinkle = 0.65 + 0.35 * Math.sin(time * s.twinkleSpeed + s.twinklePhase);
      ctx.globalAlpha = s.alpha * twinkle;
      ctx.fillStyle = s.tint;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawAsteroidTracks(ctx, level) {
    ctx.save();
    ctx.setLineDash([4, 8]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    for (const a of level.asteroids) {
      ctx.beginPath();
      if (a.type === 'orbit') {
        ctx.ellipse(a.cx, a.cy, a.rx, a.ry, 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(a.x1, a.y1);
        ctx.lineTo(a.x2, a.y2);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPlanet(ctx, p, time) {
    const pal = PLANET_PALETTES[p.theme] || PLANET_PALETTES.amber;

    // Subtle gravity influence contour
    ctx.save();
    const fieldGrad = ctx.createRadialGradient(p.x, p.y, p.radius, p.x, p.y, p.atmosphere);
    fieldGrad.addColorStop(0, pal.glow);
    fieldGrad.addColorStop(0.55, pal.glow.replace(/0\.\d+\)/, '0.07)'));
    fieldGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fieldGrad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.atmosphere, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = pal.glow.replace(/0\.\d+\)/, '0.16)');
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 9]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.atmosphere * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Back half of planetary ring
    if (p.hasRing) {
      this.drawRingHalf(ctx, p, pal, Math.PI, Math.PI * 2);
    }

    // Lit planet sphere
    const bodyGrad = ctx.createRadialGradient(
      p.x - p.radius * 0.34,
      p.y - p.radius * 0.34,
      p.radius * 0.08,
      p.x + p.radius * 0.12,
      p.y + p.radius * 0.14,
      p.radius * 1.08,
    );
    bodyGrad.addColorStop(0, pal.core);
    bodyGrad.addColorStop(0.38, pal.mid);
    bodyGrad.addColorStop(1, pal.dark);

    ctx.save();
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);

    // Subtle drifting equatorial cloud bands
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = '#FFFFFF';
    const drift = Math.sin(time * 0.25 + p.x * 0.01) * 5;
    for (let b = -2; b <= 2; b++) {
      ctx.beginPath();
      ctx.ellipse(p.x + drift, p.y + b * (p.radius * 0.31), p.radius * 1.15, p.radius * 0.075, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Fresnel atmospheric rim
    ctx.strokeStyle = pal.rim;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius - 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // Front half of planetary ring
    if (p.hasRing) {
      this.drawRingHalf(ctx, p, pal, 0, Math.PI);
    }

    ctx.restore();
  }

  drawRingHalf(ctx, p, pal, startAngle, endAngle) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.ringAngle || -0.3);
    ctx.strokeStyle = pal.ring;
    ctx.lineWidth = p.radius * 0.18;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.radius * p.ringOuter * 0.88, p.radius * p.ringOuter * 0.24, 0, startAngle, endAngle);
    ctx.stroke();
    ctx.strokeStyle = pal.rim.replace(/0\.\d+\)/, '0.28)');
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.radius * p.ringInner * 0.96, p.radius * p.ringInner * 0.26, 0, startAngle, endAngle);
    ctx.stroke();
    ctx.restore();
  }

  drawGravityWell(ctx, w, time) {
    const pal = WELL_PALETTES[w.theme] || WELL_PALETTES.amber;
    const isRepel = Boolean(w.repel);
    ctx.save();

    // Outer swirling pull/push basin
    const basin = ctx.createRadialGradient(w.x, w.y, w.coreRadius, w.x, w.y, w.pullRadius);
    basin.addColorStop(0, pal.glow);
    basin.addColorStop(0.38, pal.soft);
    basin.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = basin;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.pullRadius, 0, Math.PI * 2);
    ctx.fill();

    // Pulsing concentric ripples (outward for repulsors, inward for attractors)
    for (let i = 0; i < 3; i++) {
      const cycle = isRepel
        ? (time * 0.52 + i / 3) % 1
        : 1 - ((time * 0.45 + i / 3) % 1);
      const rr = w.coreRadius + 10 + cycle * (w.pullRadius * 0.72);
      ctx.globalAlpha = (1 - cycle) * (isRepel ? 0.34 : 0.28);
      ctx.strokeStyle = pal.ring;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(w.x, w.y, rr, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Rotating gravitational lensing arcs (reversed for repulsors)
    ctx.translate(w.x, w.y);
    ctx.rotate(isRepel ? -time * 1.1 : time * 0.95);
    for (let i = 0; i < 3; i++) {
      const a0 = (i * Math.PI * 2) / 3;
      ctx.strokeStyle = pal.ring;
      ctx.lineWidth = 2.6;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(0, 0, w.coreRadius + 11, a0, a0 + 1.18);
      ctx.stroke();
    }
    ctx.rotate(isRepel ? time * 1.65 : -time * 1.55);
    for (let i = 0; i < 2; i++) {
      const a0 = i * Math.PI;
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 1.4;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(0, 0, w.coreRadius + 5.5, a0, a0 + 1.35);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Core (crimson-tinted with bright flare for repulsors, dark event horizon for attractors)
    ctx.fillStyle = isRepel ? '#220810' : '#03060C';
    ctx.beginPath();
    ctx.arc(0, 0, w.coreRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = pal.ring;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    if (isRepel) {
      const rOuter = w.coreRadius * 0.52;
      const rInner = w.coreRadius * 0.18;
      ctx.fillStyle = '#FFE4E6';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const rr = i % 2 === 0 ? rOuter : rInner;
        const px = Math.cos(ang) * rr;
        const py = Math.sin(ang) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  drawAsteroid(ctx, a, simTime) {
    const pos = getAsteroidPosition(a, simTime);
    const shape = this.getAsteroidShape(a);
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pos.angle);

    ctx.beginPath();
    shape.pts.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();

    const grad = ctx.createRadialGradient(-a.radius * 0.3, -a.radius * 0.3, 1, 0, 0, a.radius * 1.1);
    grad.addColorStop(0, '#94A3B8');
    grad.addColorStop(0.55, '#475569');
    grad.addColorStop(1, '#1E293B');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.42)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    for (const c of shape.craters) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  drawBeacon(ctx, b, time, captured) {
    ctx.save();
    const glowR = captured ? b.radius * 3.1 : b.radius * 2.55;
    const g = ctx.createRadialGradient(b.x, b.y, 4, b.x, b.y, glowR);
    g.addColorStop(0, captured ? 'rgba(45, 212, 191, 0.52)' : 'rgba(45, 212, 191, 0.32)');
    g.addColorStop(0.45, 'rgba(45, 212, 191, 0.09)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Expanding sonar pulse rings
    for (let i = 0; i < 2; i++) {
      const p = (time * 0.72 + i * 0.5) % 1;
      ctx.strokeStyle = '#2DD4BF';
      ctx.globalAlpha = (1 - p) * (captured ? 0.65 : 0.42);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * (0.85 + p * 1.15), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Rotating outer segmented aperture
    ctx.translate(b.x, b.y);
    ctx.rotate(time * 0.65);
    ctx.strokeStyle = '#2DD4BF';
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 4; i++) {
      const a0 = i * (Math.PI * 0.5) + 0.18;
      ctx.beginPath();
      ctx.arc(0, 0, b.radius, a0, a0 + Math.PI * 0.5 - 0.36);
      ctx.stroke();
    }

    // Counter-rotating inner ring
    ctx.rotate(-time * 1.45);
    ctx.strokeStyle = 'rgba(204, 251, 241, 0.75)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, b.radius * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Core jewel
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, b.radius * 0.36);
    core.addColorStop(0, '#FFFFFF');
    core.addColorStop(0.55, '#5EEAD4');
    core.addColorStop(1, 'rgba(45, 212, 191, 0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius * 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawLaunchPad(ctx, spawn, time, active) {
    ctx.save();
    ctx.translate(spawn.x, spawn.y);
    ctx.strokeStyle = active ? 'rgba(56, 189, 248, 0.55)' : 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    if (active) {
      const pulse = 1 + 0.08 * Math.sin(time * 3.5);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.beginPath();
      ctx.arc(0, 0, 31 * pulse, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFirstLevelPulse(ctx, spawn, time) {
    ctx.save();
    const p = (time * 0.7) % 1;
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.48)';
    ctx.globalAlpha = 1 - p;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(spawn.x, spawn.y, 20 + p * 46, 0, Math.PI * 2);
    ctx.stroke();

    // Subtle pull-back cue arrow
    const wave = Math.sin(time * 2.4) * 5;
    ctx.globalAlpha = 0.65;
    ctx.strokeStyle = '#38BDF8';
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(spawn.x - 16, spawn.y + 8);
    ctx.lineTo(spawn.x - 62 - wave, spawn.y + 30 + wave * 0.4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  drawGhostTrail(ctx, points) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  drawTrajectoryPreview(ctx, preview) {
    const pts = preview.points;
    if (!pts || pts.length === 0) return;

    ctx.save();
    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      const frac = i / Math.max(1, pts.length - 1);
      const alpha = (1 - frac * 0.84) * (preview.outcome === 'beacon' ? 0.98 : 0.85);
      const gFactor = Math.min(1, pt.accelMag / 340);

      let color = '#38BDF8';
      if (preview.outcome === 'beacon') {
        color = gFactor > 0.55 ? '#FBBF24' : '#2DD4BF';
      } else if (gFactor > 0.55) {
        color = '#F59E0B';
      }

      const radius = Math.max(1.4, 3.6 - frac * 2.1);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    if (preview.hitPos) {
      ctx.globalAlpha = 0.9;
      if (preview.outcome === 'beacon') {
        ctx.strokeStyle = '#2DD4BF';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(preview.hitPos.x, preview.hitPos.y, 13, 0, Math.PI * 2);
        ctx.stroke();
      } else if (preview.outcome === 'hit') {
        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 2.4;
        const { x, y } = preview.hitPos;
        ctx.beginPath();
        ctx.moveTo(x - 6, y - 6);
        ctx.lineTo(x + 6, y + 6);
        ctx.moveTo(x + 6, y - 6);
        ctx.lineTo(x - 6, y + 6);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawAimTether(ctx, spawn, aim) {
    ctx.save();
    // Slingshot band
    ctx.strokeStyle = aim.powerRatio > 0.78 ? 'rgba(245, 158, 11, 0.82)' : 'rgba(56, 189, 248, 0.82)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(spawn.x, spawn.y);
    ctx.lineTo(aim.handleX, aim.handleY);
    ctx.stroke();

    // Drag handle
    ctx.fillStyle = '#0B1220';
    ctx.strokeStyle = aim.powerRatio > 0.78 ? '#F59E0B' : '#38BDF8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(aim.handleX, aim.handleY, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Power meter arc around spawn
    ctx.strokeStyle = aim.powerRatio > 0.78 ? '#F59E0B' : '#38BDF8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(spawn.x, spawn.y, 26, -Math.PI * 0.5, -Math.PI * 0.5 + aim.powerRatio * Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawProbeTrail(ctx, trail) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1];
      const b = trail[i];
      const frac = i / trail.length;
      const alpha = frac * 0.85;
      ctx.strokeStyle = b.highG
        ? `rgba(245, 158, 11, ${alpha.toFixed(3)})`
        : `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 1.2 + frac * 4.2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawProbe(ctx, probe, aim, phase, time) {
    let angle = 0;
    if (phase === 'idle' && aim && aim.active) {
      angle = Math.atan2(aim.vy, aim.vx);
    } else if (phase === 'flying' || phase === 'won') {
      angle = Math.atan2(probe.vy, probe.vx);
    }

    ctx.save();
    ctx.translate(probe.x, probe.y);
    ctx.rotate(angle);

    // Outer glow halo
    const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, PROBE_RADIUS * 3.1);
    halo.addColorStop(0, phase === 'won' ? 'rgba(45, 212, 191, 0.55)' : 'rgba(56, 189, 248, 0.45)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, PROBE_RADIUS * 3.1, 0, Math.PI * 2);
    ctx.fill();

    // Animated thruster flame when in flight
    if (phase === 'flying') {
      const flicker = 0.8 + 0.35 * Math.sin(time * 48);
      const flameGrad = ctx.createLinearGradient(-PROBE_RADIUS, 0, -PROBE_RADIUS - 16 * flicker, 0);
      flameGrad.addColorStop(0, '#FEF08A');
      flameGrad.addColorStop(0.5, '#F59E0B');
      flameGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = flameGrad;
      ctx.beginPath();
      ctx.moveTo(-PROBE_RADIUS + 2, -4.2);
      ctx.lineTo(-PROBE_RADIUS - 16 * flicker, 0);
      ctx.lineTo(-PROBE_RADIUS + 2, 4.2);
      ctx.closePath();
      ctx.fill();
    }

    // Sleek triangular probe hull
    ctx.beginPath();
    ctx.moveTo(PROBE_RADIUS + 4.5, 0);
    ctx.lineTo(-PROBE_RADIUS + 0.5, -6.5);
    ctx.lineTo(-PROBE_RADIUS + 3.2, 0);
    ctx.lineTo(-PROBE_RADIUS + 0.5, 6.5);
    ctx.closePath();
    ctx.fillStyle = '#F8FAFC';
    ctx.fill();
    ctx.strokeStyle = phase === 'won' ? '#2DD4BF' : '#38BDF8';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Cockpit glint
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(2.2, 0, 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  drawParticles(ctx, particles) {
    if (!particles || particles.length === 0) return;
    ctx.save();
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      const lifeRatio = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = lifeRatio * pt.alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.4 + 0.6 * lifeRatio), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
