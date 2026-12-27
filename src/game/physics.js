import {
  WORLD_WIDTH,
  WORLD_HEIGHT,
  PROBE_RADIUS,
  MAX_FLIGHT_TIME,
  scoreToStars,
} from './levels.js';

export const FIXED_DT = 1 / 120;
const OOB_MARGIN = 110;

export function getAsteroidPosition(asteroid, time) {
  if (asteroid.type === 'orbit') {
    const angle = asteroid.phase + time * asteroid.speed;
    return {
      x: asteroid.cx + Math.cos(angle) * asteroid.rx,
      y: asteroid.cy + Math.sin(angle) * asteroid.ry,
      angle: time * (asteroid.rotSpeed || 0.6),
    };
  }
  const u = 0.5 + 0.5 * Math.sin(asteroid.phase + time * asteroid.speed);
  return {
    x: asteroid.x1 + (asteroid.x2 - asteroid.x1) * u,
    y: asteroid.y1 + (asteroid.y2 - asteroid.y1) * u,
    angle: time * (asteroid.rotSpeed || 0.5),
  };
}

export function computeGravity(x, y, level) {
  let ax = 0;
  let ay = 0;
  let strongPull = 0;

  for (let i = 0; i < level.planets.length; i++) {
    const p = level.planets[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const distSq = dx * dx + dy * dy;
    const soft = p.radius * 0.45;
    const denom = Math.pow(distSq + soft * soft, 1.5);
    const accel = p.mass / denom;
    ax += dx * accel;
    ay += dy * accel;
    const dist = Math.sqrt(distSq);
    if (dist < p.atmosphere * 1.15) {
      strongPull += Math.min(1.5, Math.hypot(dx * accel, dy * accel) / 260);
    }
  }

  for (let i = 0; i < level.wells.length; i++) {
    const w = level.wells[i];
    const dx = w.x - x;
    const dy = w.y - y;
    const distSq = dx * dx + dy * dy;
    const soft = 26;
    const denom = Math.pow(distSq + soft * soft, 1.5);
    const sign = w.repel ? -1 : 1;
    const accel = (sign * w.mass) / denom;
    ax += dx * accel;
    ay += dy * accel;
    const dist = Math.sqrt(distSq);
    if (dist < w.pullRadius * 1.1) {
      strongPull += Math.min(2.2, Math.hypot(dx * accel, dy * accel) / 230);
    }
  }

  return { ax, ay, mag: Math.hypot(ax, ay), strongPull };
}

export function createProbe(level, vx = 0, vy = 0, startTime = 0) {
  return {
    x: level.spawn.x,
    y: level.spawn.y,
    vx,
    vy,
    launchSpeed: Math.hypot(vx, vy),
    peakSpeed: Math.hypot(vx, vy),
    flightTime: 0,
    simTime: startTime,
    slingshotEnergy: 0,
    minClearance: Infinity,
    status: 'flying',
    hitBody: null,
  };
}

/**
 * Velocity Verlet integration step for smooth energy-conserving orbital curves.
 */
export function stepProbe(probe, level, dt = FIXED_DT) {
  if (probe.status !== 'flying') return probe.status;

  const g0 = computeGravity(probe.x, probe.y, level);
  const nx = probe.x + probe.vx * dt + 0.5 * g0.ax * dt * dt;
  const ny = probe.y + probe.vy * dt + 0.5 * g0.ay * dt * dt;
  const g1 = computeGravity(nx, ny, level);
  const nvx = probe.vx + 0.5 * (g0.ax + g1.ax) * dt;
  const nvy = probe.vy + 0.5 * (g0.ay + g1.ay) * dt;

  probe.x = nx;
  probe.y = ny;
  probe.vx = nvx;
  probe.vy = nvy;
  probe.flightTime += dt;
  probe.simTime += dt;

  const speed = Math.hypot(nvx, nvy);
  if (speed > probe.peakSpeed) probe.peakSpeed = speed;

  // Reward curved slingshot momentum spent close to planets and gravity wells.
  const avgAccel = 0.5 * (g0.mag + g1.mag);
  if (avgAccel > 85) {
    probe.slingshotEnergy += (avgAccel - 85) * dt * (1 + g1.strongPull * 0.45);
  }

  // Beacon capture check
  const bdx = nx - level.beacon.x;
  const bdy = ny - level.beacon.y;
  if (bdx * bdx + bdy * bdy <= (level.beacon.radius + PROBE_RADIUS * 0.65) ** 2) {
    probe.status = 'beacon';
    return 'beacon';
  }

  // Planet collisions
  for (let i = 0; i < level.planets.length; i++) {
    const p = level.planets[i];
    const dist = Math.hypot(nx - p.x, ny - p.y);
    const clearance = dist - p.radius - PROBE_RADIUS;
    if (clearance < probe.minClearance) probe.minClearance = clearance;
    if (dist <= p.radius + PROBE_RADIUS - 1.5) {
      probe.status = 'planet';
      probe.hitBody = { type: 'planet', id: p.id, x: p.x, y: p.y };
      return 'planet';
    }
  }

  // Gravity well core collisions
  for (let i = 0; i < level.wells.length; i++) {
    const w = level.wells[i];
    const dist = Math.hypot(nx - w.x, ny - w.y);
    const clearance = dist - w.coreRadius - PROBE_RADIUS;
    if (clearance < probe.minClearance) probe.minClearance = clearance;
    if (dist <= w.coreRadius + PROBE_RADIUS - 1) {
      probe.status = 'well';
      probe.hitBody = { type: 'well', id: w.id, x: w.x, y: w.y };
      return 'well';
    }
  }

  // Drifting asteroid collisions evaluated at current simulation time
  for (let i = 0; i < level.asteroids.length; i++) {
    const a = level.asteroids[i];
    const pos = getAsteroidPosition(a, probe.simTime);
    const dist = Math.hypot(nx - pos.x, ny - pos.y);
    if (dist <= a.radius + PROBE_RADIUS - 1.2) {
      probe.status = 'asteroid';
      probe.hitBody = { type: 'asteroid', id: a.id, x: pos.x, y: pos.y };
      return 'asteroid';
    }
  }

  if (
    nx < -OOB_MARGIN ||
    nx > WORLD_WIDTH + OOB_MARGIN ||
    ny < -OOB_MARGIN ||
    ny > WORLD_HEIGHT + OOB_MARGIN ||
    probe.flightTime > MAX_FLIGHT_TIME
  ) {
    probe.status = 'oob';
    return 'oob';
  }

  return 'flying';
}

export function simulateTrajectory(level, vx, vy, startTime = 0, maxSteps = 290) {
  const probe = createProbe(level, vx, vy, startTime);
  const points = [];
  let outcome = 'open';
  let hitPos = null;
  const sampleEvery = 3;

  for (let step = 0; step < maxSteps; step++) {
    const status = stepProbe(probe, level, FIXED_DT);
    if (step % sampleEvery === 0 || status !== 'flying') {
      const g = computeGravity(probe.x, probe.y, level);
      points.push({
        x: probe.x,
        y: probe.y,
        speed: Math.hypot(probe.vx, probe.vy),
        accelMag: g.mag,
        t: probe.flightTime,
      });
    }
    if (status === 'beacon') {
      outcome = 'beacon';
      hitPos = { x: probe.x, y: probe.y };
      break;
    }
    if (status === 'planet' || status === 'well' || status === 'asteroid') {
      outcome = 'hit';
      hitPos = { x: probe.x, y: probe.y, kind: status };
      break;
    }
    if (status === 'oob') {
      break;
    }
  }

  return { points, outcome, hitPos };
}

export function calculateScore(level, metrics) {
  const base = 1000;
  const slingshotRatio = Math.min(1, metrics.slingshotEnergy / (level.slingshotRef || 550));
  const boostRatio = Math.min(
    1,
    Math.max(0, (metrics.peakSpeed - metrics.launchSpeed) / 180),
  );
  const slingshotBonus = Math.round(1500 * Math.min(1, slingshotRatio * 0.72 + boostRatio * 0.28));

  const timeFactor = Math.max(
    0,
    Math.min(1, 1 - Math.max(0, metrics.flightTime - level.parTime * 0.62) / (level.parTime * 1.45)),
  );
  const speedBonus = Math.round(1500 * timeFactor);

  const attemptTable = [1000, 800, 620, 460, 320, 220];
  const precisionBonus =
    metrics.attempts <= attemptTable.length ? attemptTable[metrics.attempts - 1] : 150;

  const total = Math.max(1000, Math.min(5000, base + slingshotBonus + speedBonus + precisionBonus));

  return {
    base,
    slingshotBonus,
    speedBonus,
    precisionBonus,
    total,
    stars: scoreToStars(total),
  };
}
