import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  query,
  orderBy,
  limit,
} from 'firebase/firestore';
import {
  db,
  auth,
  OperationType,
  handleFirestoreError,
  signInWithGoogle,
} from './firebase.js';
import { LEVELS, scoreToStars } from './game/levels.js';

const LEADERBOARD_LIMIT = 25;
const NON_ASCII_SPACE_RE = /[\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g;
const STRIP_CHARS_RE = /[\p{Cc}\p{Cf}\p{Cs}\u034F\u115F\u1160\u17B4\u17B5\u180E\u2800\u3164\uFFA0]/gu;

function cleanNameText(value) {
  const raw = typeof value === 'string' ? value : '';
  const noControl = raw.replace(STRIP_CHARS_RE, '').replace(NON_ASCII_SPACE_RE, ' ');
  const noEmail = noControl.split(/[@＠﹫]/)[0];
  const collapsed = noEmail.replace(/ +/g, ' ').trim();
  if (!collapsed) return 'Orbital Pilot';
  return Array.from(collapsed).slice(0, 60).join('').trim() || 'Orbital Pilot';
}

/**
 * Strictly derives a public display name without ever exposing email addresses,
 * control/format/surrogate characters, blank fillers, non-ASCII spaces, or split UTF-16 surrogates.
 */
export function sanitizeDisplayName(user) {
  const raw = user && typeof user.displayName === 'string' ? user.displayName : '';
  return cleanNameText(raw);
}

/**
 * Fetches the public top-25 leaderboard for one level directly from Firestore (zero polling).
 * Uses subcollection levels/{levelId}/scores/{userId} so single-field orderBy('score','desc')
 * works automatically on Spark Standard Native mode with zero composite indexes.
 */
export function fetchLevelLeaderboard(levelId, onData, onError) {
  const numericLevel = Math.round(Number(levelId));
  let cancelled = false;
  const colPath = `levels/${numericLevel}/scores`;

  (async () => {
    try {
      const q = query(
        collection(db, 'levels', String(numericLevel), 'scores'),
        orderBy('score', 'desc'),
        limit(LEADERBOARD_LIMIT),
      );
      const snap = await getDocs(q);
      if (cancelled) return;
      const currentUid = auth.currentUser ? auth.currentUser.uid : null;
      const entries = snap.docs.map((docSnap, idx) => {
        const d = docSnap.data();
        const safeName =
          typeof d.displayName === 'string' && !/[@＠﹫]/.test(d.displayName)
            ? cleanNameText(d.displayName)
            : 'Orbital Pilot';
        const safeScore =
          typeof d.score === 'number' && Number.isFinite(d.score)
            ? Math.max(1000, Math.min(5000, Math.round(d.score)))
            : 1000;
        return {
          rank: idx + 1,
          displayName: safeName,
          score: safeScore,
          stars: scoreToStars(safeScore),
          isOwn: Boolean(currentUid && docSnap.id === currentUid),
        };
      });
      onData(entries);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.LIST, colPath);
      } catch {
        // Logged structured non-PII error info
      }
      if (!cancelled) {
        onError?.('Unable to load leaderboard right now. Please try again shortly.');
      }
    }
  })();

  return () => {
    cancelled = true;
  };
}

/**
 * Loads the signed-in user's own personal bests across levels 1..10 via direct owner-only doc reads.
 * Must only be invoked inside onAuthStateChanged when user is non-null.
 */
export async function loadUserPersonalBests(uid) {
  const bests = {};
  if (!uid) return bests;

  const tasks = LEVELS.map(async (lvl) => {
    const levelKey = String(lvl.id);
    const docPath = `levels/${levelKey}/scores/${uid}`;
    try {
      const snap = await getDoc(doc(db, 'levels', levelKey, 'scores', uid));
      if (snap.exists()) {
        const d = snap.data();
        const scoreVal = typeof d.score === 'number' ? Math.round(d.score) : 0;
        bests[lvl.id] = {
          score: scoreVal,
          displayName: typeof d.displayName === 'string' ? d.displayName : 'Orbital Pilot',
          stars: scoreToStars(scoreVal),
        };
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, docPath);
    }
  });

  await Promise.all(tasks);
  return bests;
}

/**
 * Atomically saves the signed-in user's best score directly to Firestore via runTransaction.
 * Preserves existing displayName on score improvements to match firestore.rules immutability.
 * Prompts Google Sign-In first when unauthenticated; never stores guest data locally.
 */
export async function saveBestScore(levelId, score) {
  const numericLevel = Math.round(Number(levelId));
  const numericScore = Math.max(1000, Math.min(5000, Math.round(Number(score))));
  if (numericLevel < 1 || numericLevel > LEVELS.length || !Number.isInteger(numericScore)) {
    throw new Error('Invalid level or score value.');
  }

  let user = auth.currentUser;
  if (!user) {
    const signInResult = await signInWithGoogle();
    if (!signInResult || !signInResult.user) {
      return {
        saved: false,
        needsSignIn: true,
        needsExternalBrowser: Boolean(signInResult && signInResult.needsExternalBrowser),
        standaloneUrl: signInResult ? signInResult.standaloneUrl : undefined,
        message: signInResult && signInResult.message
          ? signInResult.message
          : 'Sign in with Google to save your score.',
      };
    }
    user = signInResult.user;
  }

  const levelKey = String(numericLevel);
  const docPath = `levels/${levelKey}/scores/${user.uid}`;
  const ref = doc(db, 'levels', levelKey, 'scores', user.uid);
  const freshDisplayName = sanitizeDisplayName(user);

  try {
    return await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(ref);
      if (existingSnap.exists()) {
        const d = existingSnap.data();
        const existingScore = typeof d.score === 'number' ? Math.round(d.score) : 0;
        const existingName =
          typeof d.displayName === 'string' && d.displayName.length > 0
            ? d.displayName
            : freshDisplayName;

        if (existingScore >= numericScore) {
          return {
            saved: false,
            improved: false,
            bestScore: existingScore,
            stars: scoreToStars(existingScore),
            displayName: existingName,
          };
        }

        tx.set(ref, {
          displayName: existingName,
          score: numericScore,
        });

        return {
          saved: true,
          improved: true,
          bestScore: numericScore,
          previousBest: existingScore,
          stars: scoreToStars(numericScore),
          displayName: existingName,
        };
      }

      tx.set(ref, {
        displayName: freshDisplayName,
        score: numericScore,
      });

      return {
        saved: true,
        improved: true,
        bestScore: numericScore,
        previousBest: null,
        stars: scoreToStars(numericScore),
        displayName: freshDisplayName,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}
