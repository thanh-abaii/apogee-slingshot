import { LEVELS } from './game/levels.js';
import { OrbitalGameEngine } from './game/engine.js';
import { sound } from './game/audio.js';
import {
  auth,
  onAuthStateChanged,
  signInWithGoogle,
  signOutUser,
} from './firebase.js';
import {
  sanitizeDisplayName,
  fetchLevelLeaderboard,
  loadUserPersonalBests,
  saveBestScore,
} from './leaderboard.js';

const el = {
  canvas: document.getElementById('game-canvas'),
  levelSelector: document.getElementById('level-selector'),
  btnSound: document.getElementById('btn-sound'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  btnLeaderboard: document.getElementById('btn-leaderboard'),
  btnRefreshLb: document.getElementById('btn-refresh-lb'),
  btnCloseDrawer: document.getElementById('btn-close-drawer'),
  drawer: document.getElementById('leaderboard-drawer'),
  lbTabs: document.getElementById('lb-tabs'),
  lbStatus: document.getElementById('lb-status'),
  lbList: document.getElementById('lb-list'),
  btnSignIn: document.getElementById('btn-signin'),
  userPill: document.getElementById('user-pill'),
  userName: document.getElementById('user-name'),
  btnSignOut: document.getElementById('btn-signout'),
  alertBanner: document.getElementById('alert-banner'),
  alertText: document.getElementById('alert-text'),
  alertExternalLink: document.getElementById('alert-external-link'),
  btnDismissAlert: document.getElementById('btn-dismiss-alert'),
  hudLevelCode: document.getElementById('hud-level-code'),
  hudLevelName: document.getElementById('hud-level-name'),
  hudLevelBrief: document.getElementById('hud-level-brief'),
  aimHint: document.getElementById('aim-hint'),
  hudAngle: document.getElementById('hud-angle'),
  hudPower: document.getElementById('hud-power'),
  hudAttempt: document.getElementById('hud-attempt'),
  hudBest: document.getElementById('hud-best'),
  btnRetry: document.getElementById('btn-retry'),
  btnReset: document.getElementById('btn-reset'),
  winModal: document.getElementById('win-modal'),
  winLevelLabel: document.getElementById('win-level-label'),
  winStars: document.getElementById('win-stars'),
  winScoreTotal: document.getElementById('win-score-total'),
  bdBase: document.getElementById('bd-base'),
  bdSlingshot: document.getElementById('bd-slingshot'),
  bdSpeed: document.getElementById('bd-speed'),
  bdPrecision: document.getElementById('bd-precision'),
  winSaveStatus: document.getElementById('win-save-status'),
  btnWinSignInSave: document.getElementById('btn-win-signin-save'),
  winExternalLink: document.getElementById('win-external-link'),
  btnWinReplay: document.getElementById('btn-win-replay'),
  btnWinNext: document.getElementById('btn-win-next'),
};

let currentUser = null;
let currentLevelId = 1;
let leaderboardLevelId = 1;
let cancelLeaderboardRequest = null;
let savedBests = {};
let sessionStars = {};
let pendingWin = null; // { levelId, score, stars, shot }

function showAlert(message, externalUrl = null) {
  el.alertText.textContent = message;
  if (externalUrl) {
    el.alertExternalLink.href = externalUrl;
    el.alertExternalLink.classList.remove('hidden');
  } else {
    el.alertExternalLink.classList.add('hidden');
  }
  el.alertBanner.classList.remove('hidden');
}

function hideAlert() {
  el.alertBanner.classList.add('hidden');
}

function renderLevelSelector() {
  el.levelSelector.replaceChildren();
  for (const lvl of LEVELS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `level-btn-${lvl.id}`;
    btn.className = `level-pill${lvl.id >= 7 ? ' expert' : ''}${lvl.id === currentLevelId ? ' active' : ''}`;
    btn.setAttribute('aria-label', `Level ${lvl.id}: ${lvl.name}`);

    const code = document.createElement('span');
    code.textContent = lvl.code;
    btn.appendChild(code);

    const starsRow = document.createElement('span');
    starsRow.className = 'level-stars-row';
    const earned = Math.max(
      savedBests[lvl.id] ? savedBests[lvl.id].stars : 0,
      sessionStars[lvl.id] || 0,
    );
    for (let s = 1; s <= 3; s++) {
      const pip = document.createElement('span');
      pip.className = `pip-star${s <= earned ? ' earned' : ''}`;
      starsRow.appendChild(pip);
    }
    btn.appendChild(starsRow);

    btn.addEventListener('click', () => selectLevel(lvl.id));
    el.levelSelector.appendChild(btn);
    if (lvl.id === currentLevelId) {
      requestAnimationFrame(() => btn.scrollIntoView({ inline: 'nearest', block: 'nearest' }));
    }
  }
}

function renderLeaderboardTabs() {
  el.lbTabs.replaceChildren();
  for (const lvl of LEVELS) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.role = 'tab';
    tab.id = `lb-tab-${lvl.id}`;
    tab.className = `lb-tab${lvl.id === leaderboardLevelId ? ' active' : ''}`;
    tab.setAttribute('aria-selected', String(lvl.id === leaderboardLevelId));
    tab.textContent = lvl.code;
    tab.addEventListener('click', () => openLeaderboardLevel(lvl.id));
    el.lbTabs.appendChild(tab);
  }
}

function renderLeaderboardRows(entries) {
  el.lbList.replaceChildren();
  if (!entries || entries.length === 0) {
    el.lbStatus.textContent = 'No scores posted yet for this level. Be the first!';
    el.lbStatus.classList.remove('hidden');
    return;
  }
  el.lbStatus.classList.add('hidden');

  entries.forEach((entry, idx) => {
    const li = document.createElement('li');
    li.className = `lb-row${entry.isOwn ? ' own' : ''}`;

    const rank = document.createElement('span');
    const rankNum = idx + 1;
    rank.className = `lb-rank${rankNum <= 3 ? ` top-${rankNum}` : ''}`;
    rank.textContent = String(rankNum);

    const name = document.createElement('span');
    name.className = 'lb-name';
    name.textContent = entry.displayName;

    const stars = document.createElement('span');
    stars.className = 'lb-stars';
    stars.setAttribute('aria-label', `${entry.stars} stars`);
    stars.textContent = '★'.repeat(entry.stars);

    const score = document.createElement('span');
    score.className = 'lb-score';
    score.textContent = entry.score.toLocaleString();

    li.append(rank, name, stars, score);
    el.lbList.appendChild(li);
  });
}

function openLeaderboardLevel(levelId) {
  leaderboardLevelId = levelId;
  renderLeaderboardTabs();
  if (cancelLeaderboardRequest) {
    cancelLeaderboardRequest();
    cancelLeaderboardRequest = null;
  }
  el.lbList.replaceChildren();
  el.lbStatus.textContent = 'Loading standings…';
  el.lbStatus.classList.remove('hidden');

  cancelLeaderboardRequest = fetchLevelLeaderboard(
    levelId,
    (entries) => renderLeaderboardRows(entries),
    (msg) => {
      el.lbStatus.textContent = msg;
      el.lbStatus.classList.remove('hidden');
      showAlert(msg);
    },
  );
}

function updateBestHud() {
  const best = savedBests[currentLevelId];
  el.hudBest.textContent = best ? best.score.toLocaleString() : '--';
}

function selectLevel(levelId) {
  currentLevelId = levelId;
  hideWinModal();
  engine.loadLevel(levelId, true);
  renderLevelSelector();
  updateBestHud();
  if (el.drawer.classList.contains('open')) {
    openLeaderboardLevel(levelId);
  }
}

function hideWinModal() {
  el.winModal.classList.add('hidden');
  el.btnWinSignInSave.classList.add('hidden');
  el.winExternalLink.classList.add('hidden');
  pendingWin = null;
}

async function attemptSaveCurrentScore(levelId, score) {
  el.winSaveStatus.className = 'win-save-status';
  el.winSaveStatus.textContent = 'Saving your best score…';
  el.btnWinSignInSave.classList.add('hidden');
  el.winExternalLink.classList.add('hidden');

  try {
    const result = await saveBestScore(levelId, score);
    if (result.needsSignIn) {
      el.winSaveStatus.textContent = result.message || 'Sign in with Google to save your score.';
      el.btnWinSignInSave.classList.remove('hidden');
      if (result.needsExternalBrowser && result.standaloneUrl) {
        el.winExternalLink.href = result.standaloneUrl;
        el.winExternalLink.classList.remove('hidden');
      }
      return;
    }

    if (result.saved) {
      savedBests[levelId] = {
        score: result.bestScore,
        displayName: result.displayName,
        stars: result.stars,
      };
      el.winSaveStatus.className = 'win-save-status success';
      el.winSaveStatus.textContent = result.previousBest
        ? `New personal best saved! (Prev: ${result.previousBest.toLocaleString()})`
        : 'New personal best saved to the leaderboard!';
      if (el.drawer.classList.contains('open')) {
        openLeaderboardLevel(leaderboardLevelId);
      }
    } else {
      savedBests[levelId] = {
        score: result.bestScore,
        displayName: result.displayName,
        stars: result.stars,
      };
      el.winSaveStatus.textContent = `Personal best remains ${result.bestScore.toLocaleString()}.`;
    }

    renderLevelSelector();
    updateBestHud();
  } catch (err) {
    el.winSaveStatus.className = 'win-save-status error';
    const rawMsg = err instanceof Error ? err.message.trim() : '';
    el.winSaveStatus.textContent =
      rawMsg && !rawMsg.startsWith('{')
        ? rawMsg
        : 'Could not save score right now. Please try again.';
  }
}

function showWinModal(level, breakdown) {
  pendingWin = { levelId: level.id, score: breakdown.total, stars: breakdown.stars };
  sessionStars[level.id] = Math.max(sessionStars[level.id] || 0, breakdown.stars);
  renderLevelSelector();

  el.winLevelLabel.textContent = `Level ${level.code} · ${level.name}`;
  el.winScoreTotal.textContent = breakdown.total.toLocaleString();
  el.bdBase.textContent = `+${breakdown.base}`;
  el.bdSlingshot.textContent = `+${breakdown.slingshotBonus}`;
  el.bdSpeed.textContent = `+${breakdown.speedBonus}`;
  el.bdPrecision.textContent = `+${breakdown.precisionBonus}`;

  const stars = el.winStars.querySelectorAll('.star-svg');
  stars.forEach((svg, idx) => {
    svg.classList.remove('lit');
    if (idx < breakdown.stars) {
      window.setTimeout(() => svg.classList.add('lit'), 90 + idx * 140);
    }
  });

  el.btnWinNext.textContent = level.id < LEVELS.length ? 'Next Level' : 'Play Again';
  el.winModal.classList.remove('hidden');

  if (currentUser) {
    attemptSaveCurrentScore(level.id, breakdown.total);
  } else {
    el.winSaveStatus.className = 'win-save-status';
    el.winSaveStatus.textContent = 'Sign in with Google to save your display name and best score.';
    el.btnWinSignInSave.classList.remove('hidden');
  }
}

const engine = new OrbitalGameEngine(el.canvas, {
  onHudUpdate(hud) {
    el.hudLevelCode.textContent = hud.levelCode;
    el.hudLevelName.textContent = hud.levelName;
    el.hudLevelBrief.textContent = hud.briefing;
    el.hudAttempt.textContent = String(hud.attempts);
    el.hudAngle.textContent = hud.aiming ? `${hud.angleDeg}°` : '--';
    el.hudPower.textContent = hud.aiming ? `${hud.powerPct}%` : '--';
    if (hud.hasLaunchedOnce || hud.levelId !== 1) {
      el.aimHint.classList.add('fade-out');
    } else {
      el.aimHint.classList.remove('fade-out');
    }
  },
  onWin(level, breakdown) {
    showWinModal(level, breakdown);
  },
  onRequestLevel(id) {
    selectLevel(id);
  },
  onRequestNextLevel() {
    if (!el.winModal.classList.contains('hidden')) {
      const next = currentLevelId < LEVELS.length ? currentLevelId + 1 : 1;
      selectLevel(next);
    }
  },
});

// Wire controls
el.btnSound.addEventListener('click', () => {
  const muted = sound.toggleMute();
  el.iconSoundOn.classList.toggle('hidden', muted);
  el.iconSoundOff.classList.toggle('hidden', !muted);
});

el.btnLeaderboard.addEventListener('click', () => {
  const willOpen = !el.drawer.classList.contains('open');
  el.drawer.classList.toggle('open', willOpen);
  el.drawer.setAttribute('aria-hidden', String(!willOpen));
  el.btnLeaderboard.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) {
    openLeaderboardLevel(currentLevelId);
  }
});

el.btnRefreshLb.addEventListener('click', () => {
  openLeaderboardLevel(leaderboardLevelId);
});

el.btnCloseDrawer.addEventListener('click', () => {
  el.drawer.classList.remove('open');
  el.drawer.setAttribute('aria-hidden', 'true');
  el.btnLeaderboard.setAttribute('aria-expanded', 'false');
});

el.btnRetry.addEventListener('click', () => {
  hideWinModal();
  engine.retryShot();
});

el.btnReset.addEventListener('click', () => {
  hideWinModal();
  engine.cleanReset();
});

el.btnWinReplay.addEventListener('click', () => {
  hideWinModal();
  engine.cleanReset();
});

el.btnWinNext.addEventListener('click', () => {
  const next = currentLevelId < LEVELS.length ? currentLevelId + 1 : 1;
  selectLevel(next);
});

el.btnDismissAlert.addEventListener('click', hideAlert);

el.btnSignIn.addEventListener('click', async () => {
  hideAlert();
  const res = await signInWithGoogle();
  if (!res.user && res.message) {
    showAlert(res.message, res.needsExternalBrowser ? res.standaloneUrl : null);
  }
});

el.btnWinSignInSave.addEventListener('click', async () => {
  if (!pendingWin) return;
  hideAlert();
  await attemptSaveCurrentScore(pendingWin.levelId, pendingWin.score);
});

el.btnSignOut.addEventListener('click', async () => {
  hideAlert();
  await signOutUser();
});

// Track auth state and load personal bests only when signed in
onAuthStateChanged(auth, async (user) => {
  currentUser = user;
  if (user) {
    el.btnSignIn.classList.add('hidden');
    el.userPill.classList.remove('hidden');
    el.userName.textContent = sanitizeDisplayName(user);
    try {
      savedBests = await loadUserPersonalBests(user.uid);
    } catch {
      savedBests = {};
      showAlert('Could not load your saved personal bests right now.');
    }
    renderLevelSelector();
    updateBestHud();
    if (el.drawer.classList.contains('open')) {
      openLeaderboardLevel(leaderboardLevelId);
    }
  } else {
    el.btnSignIn.classList.remove('hidden');
    el.userPill.classList.add('hidden');
    savedBests = {};
    renderLevelSelector();
    updateBestHud();
    if (el.drawer.classList.contains('open')) {
      openLeaderboardLevel(leaderboardLevelId);
    }
  }
});

// Initial render (zero Firestore reads until user opens Leaderboard or signs in)
renderLevelSelector();
renderLeaderboardTabs();
updateBestHud();
