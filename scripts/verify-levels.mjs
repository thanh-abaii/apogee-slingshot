import {
  LEVELS,
  MIN_LAUNCH_SPEED,
  MAX_LAUNCH_SPEED,
} from '../src/game/levels.js';
import {
  FIXED_DT,
  createProbe,
  stepProbe,
  calculateScore,
} from '../src/game/physics.js';

let allOk = true;
console.log(`Verifying ${LEVELS.length} handcrafted orbital levels...\n`);
console.log('LVL  NAME                 WINS  BEST_SCORE  STARS  BEST_SHOT');
console.log('-------------------------------------------------------------------');

for (const level of LEVELS) {
  let wins = 0;
  let bestScore = 0;
  let bestStars = 0;
  let bestDesc = '-';

  const phases = level.asteroids.length > 0 ? [0, 1.4, 2.8] : [0];

  for (const startTime of phases) {
    for (let deg = -140; deg <= 140; deg += 4) {
      const rad = (deg * Math.PI) / 180;
      for (let p = 0.25; p <= 1.001; p += 0.05) {
        const speed = MIN_LAUNCH_SPEED + p * (MAX_LAUNCH_SPEED - MIN_LAUNCH_SPEED);
        const vx = Math.cos(rad) * speed;
        const vy = -Math.sin(rad) * speed;
        const probe = createProbe(level, vx, vy, startTime);

        let status = 'flying';
        for (let step = 0; step < 1200; step++) {
          status = stepProbe(probe, level, FIXED_DT);
          if (status !== 'flying') break;
        }
        if (status === 'beacon') {
          wins++;
          const res = calculateScore(level, {
            flightTime: probe.flightTime,
            attempts: 1,
            slingshotEnergy: probe.slingshotEnergy,
            peakSpeed: probe.peakSpeed,
            launchSpeed: probe.launchSpeed,
          });
          if (res.total > bestScore) {
            bestScore = res.total;
            bestStars = res.stars;
            bestDesc = `${deg}° @ ${Math.round(p * 100)}% (t=${startTime.toFixed(1)}s, ${probe.flightTime.toFixed(2)}s)`;
          }
        }
      }
    }
  }

  const ok = wins >= 15 && bestStars === 3;
  if (!ok) allOk = false;
  const flag = ok ? 'OK  ' : 'FAIL';
  console.log(
    `${level.code}   ${level.name.padEnd(20)} ${String(wins).padStart(4)}  ${String(bestScore).padStart(10)}  ${bestStars}*     ${bestDesc}  [${flag}]`,
  );
}

console.log('-------------------------------------------------------------------');
if (!allOk) {
  console.error('One or more levels failed playability or 3-star achievability checks.');
  process.exit(1);
}
console.log(`All ${LEVELS.length} levels passed playability (>= 15 winning vectors) and 3-star achievability!`);
