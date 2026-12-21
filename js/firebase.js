// Firebase Auth (Google + email/password) + Firestore sync.
// The SDK is served from this origin (vendor/firebase-10.14.1, copied from
// www.gstatic.com/firebasejs/10.14.1 with only their import of firebase-app.js
// repointed) and precached: js/app.js imports this file at startup, so an SDK
// file that cannot be fetched leaves the app on the splash. Login and sync
// themselves still need the network.
import { initializeApp } from '../vendor/firebase-10.14.1/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile,
  deleteUser, reauthenticateWithPopup, reauthenticateWithCredential, EmailAuthProvider, signInWithCredential,
  connectAuthEmulator,
} from '../vendor/firebase-10.14.1/firebase-auth.js';
import {
  getFirestore, doc, getDoc, getDocFromServer, setDoc, updateDoc, deleteDoc, deleteField, collection, query, where, orderBy, limit, getDocs,
  // Masterclass. onSnapshot drives the live board — watchLiveState() below is
  // the only place in the app that opens a Firestore listener at all.
  addDoc, collectionGroup, serverTimestamp, writeBatch, onSnapshot,
  // Students homework: progress is added, not overwritten, so two phones add up.
  increment, arrayUnion,
  // School groups: the legacy-links query compares createdAt with a cutoff.
  Timestamp, connectFirestoreEmulator,
  // Group homework: open homework per student, counted without downloading it.
  getCountFromServer,
} from '../vendor/firebase-10.14.1/firebase-firestore.js';
import { initializeAppCheck, ReCaptchaV3Provider } from '../vendor/firebase-10.14.1/firebase-app-check.js';
import * as db from './db.js';
import { NATIVE, nativeGoogleIdToken } from './native.js';
import { mergeSolved, solvedNewer } from './endgame-fresh.js';
import { mergeStreak } from './streak-rules.js';
import { mergeHistory, newerEntries, EGH_MAX } from './eg-history.js';
import { ACCOUNT_GROW_KEYS, grow, ahead } from './transfer-rules.js';
import { PULSO, applySolve, applyMistake, decideResult, unpackIds, clockOffset } from './pulso.js';
import {
  SIMUL, startClocks, checkStart, positionOf, tryMove, packMove, moveWrite, inTime,
  mayClaimFlag, flagResult, resultOf, mayOfferDraw, inviteOpen, mayReplace, voidable,
} from './simul.js';

const firebaseConfig = {
  apiKey: 'AIzaSyBaJJ3kBUkAupKiqysQCSJ20qXpSUurAxU',
  authDomain: 'chess-training-center.firebaseapp.com',
  projectId: 'chess-training-center',
  storageBucket: 'chess-training-center.firebasestorage.app',
  messagingSenderId: '250476356665',
  appId: '1:250476356665:web:55901e5504aaedc47799e8',
};

// Keys that follow the signed-in user across devices.
export const SYNCED_KEYS = [
  'profileName', 'username', 'firstName', 'lastName', 'dateOfBirth', 'profileVisibility',
  // The one emoji after the name (2026-12-21): '' = none. Published below.
  'nameEmoji',
  'streakCount', 'streakLastDate',
  // The home-screen widgets' private codes (see publishWidget below). Synced so
  // every device of the account updates every widget document.
  'widgetTokens',
  'puzzleElo', 'puzzleThemeElo', 'puzzlesSolved',
  'openingElo', 'endgameElo', 'boardTheme', 'pieceSet', 'colorMode', 'variationColor',
  'puzzleEloHistory', 'openingEloHistory', 'endgameEloHistory', 'avatarId',
  'earnedBadges', 'bestStreak', 'endgameConverted', 'firstImportDone', 'firstEngineUsed',
  'rushBestScore', 'rushBest180', 'rushBest300',
  'rushMonth180', 'rushMonth300', 'rushMonthKey',
  'egRushBest180', 'egRushBest300', 'egRushMonth180', 'egRushMonth300', 'puzzleAttemptCount', 'radarThemes',
  'blindfoldElo', 'blindfoldEloHistory', 'blindfoldHintWarningSeen', 'soundEnabled',
  'puzzleSkipConfirm',
  // v361: starred endgames and openings (js/favorites.js; base games stay local)
  'favEndgames', 'favOpenings',
  // v380: Mini-games stars per level (js/minigames.js).
  'mgStars',
  // The welcome level's head start is given once per account (js/app.js applyStartLevel).
  'startEloDone',
  // Baby Kael, the beta testers' avatar (js/avatars.js): once earned it goes
  // with the account to every device.
  'testerAvatar', 'testerThanksShown',
  // The streak and mission icons already congratulated (js/avatars.js).
  'avatarsCelebrated',
  // Challenges (js/challenges.js): what was won, the banner, the season's best.
  'chDone', 'bannerId', 'chSeasonBest', 'chPlanWeeks', 'chAnalyzed', 'chCelebrated',
  // Streak restores (js/rescue.js): the month's count goes with the account so
  // a second phone cannot hand out two more; the flame run that broke too.
  'streakRestores', 'streakLost',
  'survivalBest',
  'blindfoldAttemptCount', 'blindfoldSeconds',
  // Blindfold puzzles already solved: each pays rating once (v262).
  'blindfoldSolved',
  // A message the team leaves on one account, and the ones it has seen (js/account-notice.js).
  'accountNotice', 'accountNoticeSeen',
  // Sealed Moves: its own rating. The keys say calc, like every id of the mode.
  // calcElo is also published (PUBLIC_ALWAYS_KEYS); the other three are not.
  'calcElo', 'calcEloHistory', 'calcAttemptCount', 'calcSolved',
  // Coordinates (Learn): the player's own best timed score, one per exercise
  // and per length of run (js/coord.js names them; the first two are the
  // 30-second ones). A training tool: NEVER published, never on a leaderboard.
  'coordBestFind', 'coordBestName',
  'coordBestFind60', 'coordBestFind90', 'coordBestFind120', 'coordBestFind150', 'coordBestFind180',
  'coordBestName60', 'coordBestName90', 'coordBestName120', 'coordBestName150', 'coordBestName180',
  // Endings: { endgameId: 'YYYY-MM-DD' }, the day each was last solved. Private.
  // Also in DAY_MAP_KEYS below: two phones add to it, so it is merged, not replaced.
  'endgameSolvedAt',
  // v395: the endgames played (Rush and Learn) and the ones to review
  // (js/eg-history.js). In LIST_MERGE_KEYS below: merged, never replaced.
  'egHistory',
];

// Synced maps of days that every phone of the account adds to. Everywhere else
// the account's copy simply replaces the phone's; here that would throw away
// whatever one phone solved. So: on sign-in the two are merged (the newer day
// wins per entry), and a phone only ever SENDS the entries it has newer —
// setDoc(merge) writes those fields and leaves the rest of the map alone.
const DAY_MAP_KEYS = ['endgameSolvedAt'];
// Merged on sign-in by mergeStreak (js/streak-rules.js), never just replaced.
const STREAK_KEYS = ['streakCount', 'streakLastDate', 'bestStreak'];
const accountDayMaps = {};   // key → what the account is known to hold
// Synced lists every phone appends to (v395, the endgame history). On sign-in
// the phone's and the account's are merged; after that a phone only SENDS the
// entries the account lacks, with arrayUnion, so two phones never erase each
// other's games. The account's copy is trimmed back to EGH_MAX on sign-in.
const LIST_MERGE_KEYS = ['egHistory'];
const accountLists = {};

// v399 (Adrian, 2026-12-19: an update of the app left his season days behind):
// progress that only grows and used to live on one phone — the days played
// (the season missions count them), the Learn stars, the guess-the-move bests,
// the engine levels beaten, the best mission run. The higher number wins on
// both sides, so no phone can lower another's. Nothing is sent before the
// account's copy has been read (accountGrow has no entry yet): a phone that
// starts empty would write its small numbers over the big ones. The pull sends
// what the phone was ahead on. activityLog changes on every puzzle, so sends
// wait GROW_WAIT and go together.
const accountGrow = {};
const GROW_WAIT = 15000;
const ACCOUNT_LOG_DAYS = 120;   // older days are taken off the account's copy
const growTimers = new Map();
async function sendGrow(uid, key) {
  growTimers.delete(key);
  if (Auth.user?.uid !== uid || !(key in accountGrow)) return;
  const owed = ahead(await db.kvGet(key, null), accountGrow[key]);
  if (owed === undefined || Auth.user?.uid !== uid) return;
  accountGrow[key] = grow(accountGrow[key], owed);
  setDoc(doc(firestore, 'users', uid), { [key]: owed }, { merge: true }).catch(e => console.error('Firestore sync failed for', key, e));
}
function flushGrow() {
  const uid = Auth.user?.uid, keys = [...growTimers.keys()];
  for (const id of growTimers.values()) clearTimeout(id);
  growTimers.clear();
  return uid ? Promise.all(keys.map(k => sendGrow(uid, k).catch(() => {}))) : Promise.resolve();
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushGrow(); });
async function pullGrow(uid, remote) {
  const cut = new Date(Date.now() - ACCOUNT_LOG_DAYS * 864e5).toISOString().slice(0, 10);
  for (const key of ACCOUNT_GROW_KEYS) {
    const local = await db.kvGet(key, null), merged = grow(local, remote[key]);
    accountGrow[key] = remote[key] ?? null;
    if (merged !== null && merged !== undefined && JSON.stringify(merged) !== JSON.stringify(local)) await db.kvSet(key, merged);
    await sendGrow(uid, key);
  }
  const old = Object.keys(remote.activityLog || {}).filter(d => d < cut);
  if (old.length) {
    setDoc(doc(firestore, 'users', uid), { activityLog: Object.fromEntries(old.map(d => [d, deleteField()])) }, { merge: true })
      .catch(e => console.error('Firestore trim failed', e));
  }
}

// Profile visibility is stored as a WORD, not a yes/no, so further levels
// ('friends', …) can be added later without changing the stored shape or
// rewriting the security rules. Anything unrecognised reads as public.
export const VISIBILITY = { PUBLIC: 'public', PRIVATE: 'private' };
const VISIBILITY_LEVELS = Object.values(VISIBILITY);

// Subset that gets mirrored into the PUBLIC /leaderboard/{uid} doc — never
// email, real name, or date of birth. Changing any of these re-publishes it.
//
// Split in two because /leaderboard is world-readable: hiding a section in the
// UI would hide nothing, so privacy is enforced by NOT PUBLISHING the data.
// These always go out — the leaderboard rows sort and draw on them, so they
// are identical for every player whatever their privacy setting.
const PUBLIC_ALWAYS_KEYS = ['profileName', 'username', 'avatarId', 'puzzleElo',
  'rushBestScore', 'rushBest180', 'rushBest300',
  'rushMonth180', 'rushMonth300', 'rushMonthKey',
  'egRushBest180', 'egRushBest300', 'egRushMonth180', 'egRushMonth300', 'blindfoldElo',
  // Sealed Moves. Private until v189, then given its own board. It is saved
  // only from the first rated puzzle on, so until then there is nothing to
  // publish and the player is simply not on that board.
  'calcElo'];

// These only go out while the profile is public. On a private profile they are
// actively DELETED from the public doc — merge writes never remove a field, so
// merely skipping them would leave yesterday's copy readable forever.
// streakLastDate and bestStreak feed the Wall of Flames (js/wall.js).
const PUBLIC_DETAIL_KEYS = ['puzzleThemeElo', 'openingElo', 'endgameElo', 'streakCount',
  'streakLastDate', 'bestStreak'];

// Any of these changing means the public doc needs rewriting.
const PUBLISHED_KEYS = [...PUBLIC_ALWAYS_KEYS, ...PUBLIC_DETAIL_KEYS, 'profileVisibility', 'bannerId', 'nameEmoji'];

// Mean of a {name: rating} map, or null when there is nothing to average.
// Published as a plain number so a private profile can still show its Opening
// and Endgame ELO without exposing the per-opening breakdown behind it.
function avgOf(map) {
  const vals = Object.values(map || {}).filter(v => typeof v === 'number');
  return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
}

const app = initializeApp(firebaseConfig);

// App Check attests that Auth/Firestore requests come from this real app
// (not a scripted client hitting the API directly). The reCAPTCHA site is
// only registered for chesstrainingcenter.app, so local dev over localhost
// needs a debug token instead — enable it once, register the token Firebase
// logs to the console under App Check > Apps > Manage debug tokens, and it's
// remembered for that browser afterward. Enforcement is left in "Monitor"
// mode in Firebase Console for now, so a missing/failed token here doesn't
// block anything yet — this only starts actually rejecting requests once
// enforcement is switched on.
if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
}
// DEV ONLY: http://localhost:8811/?emu points the app at the local Auth +
// Firestore emulators (`npx.cmd firebase emulators:start --only auth,firestore`),
// so a feature whose rules are not deployed yet can be tried end to end with
// throwaway accounts. Never true on the real site or in the TWA. The
// emulators do not check App Check, and its token request (403 in the
// browser pane) would hold every Auth call back, so it is skipped there.
const EMULATORS = location.hostname === 'localhost' && new URLSearchParams(location.search).has('emu');
if (!EMULATORS) {
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider('6LeR3GYtAAAAACqUurrsfN2K6oTEywe0RGhW0yTc'),
    isTokenAutoRefreshEnabled: true,
  });
}

const auth = getAuth(app);
const firestore = getFirestore(app);

if (EMULATORS) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
}

let suppressSync = false;

export const Auth = {
  user: null,
  // False until Firebase has said who is signed in, or that nobody is. Until
  // then `user: null` means "not known yet", not "signed out".
  known: false,
  // True once the account's data has been pulled in (or nobody is signed in):
  // from then on this phone's copy is the merged one. Streak.init writes a
  // broken streak's 0 only after this (js/app.js).
  settled: false,
  needsProfileCompletion: false,
  // The account's username is someone else's, or not a valid name (2026-12-21:
  // two players were both "?"): asked once to choose a new one.
  needsRename: false,
  listeners: [],

  onChange(fn) { this.listeners.push(fn); },
  _notify() { for (const fn of this.listeners) fn(this.user); },

  async signInWithGoogle() {
    // The Android app: Google refuses its web sign-in inside an app, so Android's
    // own Google sign-in gives the token and Firebase signs in with it.
    if (NATIVE) { await signInWithCredential(auth, GoogleAuthProvider.credential(await nativeGoogleIdToken())); return; }
    await signInWithPopup(auth, new GoogleAuthProvider());
  },

  async signUpWithEmail({ email, password, firstName, lastName, username, dateOfBirth }) {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    // The form checked the name was free; claim it now that there is an
    // account to hold it. Lost a race to someone else: no name yet, so the
    // name dialog asks again on this first open.
    try { username = await claimUsername(username); } catch (e) { console.error('[username] claim at sign-up', e); username = ''; }
    // Real name and birth date are OPTIONAL (school pilot, 2026-10-16): with
    // no name, the auth display name is the username.
    const displayName = `${firstName || ''} ${lastName || ''}`.trim() || username;
    await updateProfile(cred.user, { displayName });
    suppressSync = true;
    try {
      await db.kvSet('profileName', username);
      await db.kvSet('username', username);
      await db.kvSet('firstName', firstName);
      await db.kvSet('lastName', lastName);
      await db.kvSet('dateOfBirth', dateOfBirth);
    } finally {
      suppressSync = false;
    }
    const local = { profileName: username, username, firstName, lastName, dateOfBirth, email };
    await setDoc(doc(firestore, 'users', cred.user.uid), local, { merge: true });
    await updatePublicLeaderboardDoc(cred.user.uid);
    this.needsProfileCompletion = false;
  },

  async signInWithEmail(email, password) {
    await signInWithEmailAndPassword(auth, email, password);
  },

  async completeProfile({ firstName, lastName, username, dateOfBirth }) {
    if (!this.user) return;
    username = await claimUsername(username);
    suppressSync = true;
    try {
      await db.kvSet('profileName', username);
      await db.kvSet('username', username);
      await db.kvSet('firstName', firstName);
      await db.kvSet('lastName', lastName);
      await db.kvSet('dateOfBirth', dateOfBirth);
    } finally {
      suppressSync = false;
    }
    await setDoc(doc(firestore, 'users', this.user.uid), { profileName: username, username, firstName, lastName, dateOfBirth }, { merge: true });
    await updatePublicLeaderboardDoc(this.user.uid);
    this.needsProfileCompletion = false;
    this.needsRename = false;
    this._notify();
  },

  // The rename asked of a player whose name went to an older account or is
  // not a valid name (needsRename). The shown name follows when it was the
  // same as the old username.
  async renameUsername(username) {
    if (!this.user) return;
    const old = (await db.kvGet('username', '')) || '';
    username = await claimUsername(username);
    const shown = (await db.kvGet('profileName', '')) || '';
    const profileName = !shown || shown === old || !usernameValid(shown) ? username : shown;
    suppressSync = true;
    try {
      await db.kvSet('username', username);
      await db.kvSet('profileName', profileName);
    } finally {
      suppressSync = false;
    }
    await setDoc(doc(firestore, 'users', this.user.uid), { username, profileName }, { merge: true });
    await updatePublicLeaderboardDoc(this.user.uid);
    this.needsRename = false;
    this._notify();
  },

  // Clears local profile/settings data first so a different account
  // signing in next on this device (shared computer) can't inherit stray
  // local values — pullOrBootstrap below would otherwise either leave a
  // previous identity's stats in place (remote missing that key) or, for
  // a brand-new account, push them to Firestore as if they belonged to it.
  async signOut() {
    // First, while the login can still delete this device's reminder document.
    await dropThisDevicePush();
    await flushGrow();   // the last 15 seconds of play, before the phone forgets them
    await db.clearSyncedProfileData();
    for (const key of DAY_MAP_KEYS) delete accountDayMaps[key];
    await signOut(auth);
  },

  // Re-proves identity right before a sensitive op (account deletion) —
  // Firebase requires a "recent" login for this, which a long-lived session
  // usually isn't. Google accounts reauth via a fresh popup; password
  // accounts need the password typed again (passed in for those).
  async reauthenticate(password) {
    const user = auth.currentUser;
    if (!user) return;
    const providerId = user.providerData[0]?.providerId;
    if (providerId === 'google.com') {
      if (NATIVE) await reauthenticateWithCredential(user, GoogleAuthProvider.credential(await nativeGoogleIdToken()));
      else await reauthenticateWithPopup(user, new GoogleAuthProvider());
    } else {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    }
  },

  // Permanently deletes the account: the Students summary, coaching links and
  // homework (given or received), the public leaderboard entry, the private
  // user document, and the Firebase Auth account itself.
  // Firestore doc deletes are best-effort and swallow permission-denied
  // specifically (rather than aborting) — losing the Auth account is far
  // worse for the user than an orphaned leaderboard doc. Any other error
  // (network, etc.) still propagates normally.
  //
  // This used to say the rules were known NOT to allow client-side deletes on
  // /leaderboard/{uid}. That stopped being true when the delete rule was added
  // in fa39468; verified 2026-08-14 by diffing the deployed console rules
  // against firestore.rules (identical) — see firestore.rules:25 and the
  // covering test in tests/rules/existing.test.js. The tolerant handling stays
  // anyway: account deletion must never strand a user with a live login.
  async deleteAccount() {
    const user = auth.currentUser;
    if (!user) return;
    const uid = user.uid;
    // Students: my summary, and every coaching link where I am the teacher or
    // the student. The links are found by query first because their ids name
    // the other person. As a teacher, a link the student DECLINED cannot be
    // deleted by me (the rules keep a decline until the student clears it); it
    // is skipped with the usual warning and holds nothing but the two uids.
    const paths = [['studentReports', uid]];
    for (const field of ['teacherUid', 'studentUid']) {
      try {
        const snap = await getDocs(query(collection(firestore, 'coaching'), where(field, '==', uid)));
        snap.forEach(d => paths.push(['coaching', d.id]));
      } catch (e) {
        if (e.code !== 'permission-denied') throw e;
        console.warn(`Could not list coaching links (${field}) — proceeding anyway`, e);
      }
    }
    // Homework after the links: as a student I may delete it only once the
    // link is no longer active, and the loop below deletes in order.
    for (const field of ['teacherUid', 'studentUid']) {
      try {
        const snap = await getDocs(query(collection(firestore, 'homework'), where(field, '==', uid)));
        snap.forEach(d => paths.push(['homework', d.id]));
      } catch (e) {
        if (e.code !== 'permission-denied') throw e;
        console.warn(`Could not list homework (${field}) — proceeding anyway`, e);
      }
      try {
        const snap = await getDocs(query(collection(firestore, 'schedules'), where(field, '==', uid)));
        snap.forEach(d => paths.push(['schedules', d.id]));
      } catch (e) {
        if (e.code !== 'permission-denied') throw e;
      }
    }
    // Reminder subscriptions live UNDER users/{uid}; deleting the parent does
    // not delete them, so they go first.
    try {
      const snap = await getDocs(pushSubsCol(uid));
      snap.forEach(d => paths.push(['users', uid, 'pushSubs', d.id]));
    } catch (e) {
      if (e.code !== 'permission-denied') throw e;
      console.warn('Could not list push subscriptions — proceeding anyway', e);
    }
    // The home-screen widgets' documents are keyed by their codes, not the uid
    // (plus the one code of the old copy-and-paste widget, if this phone has it).
    for (const token of [...await widgetTokens(), await db.kvGet('widgetToken', null)]) {
      if (WIDGET_TOKEN_RE.test(token || '')) paths.push(['streakWidget', token]);
    }
    paths.push(['leaderboard', uid], ['users', uid]);
    for (const path of paths) {
      try {
        await deleteDoc(doc(firestore, ...path));
      } catch (e) {
        if (e.code !== 'permission-denied') throw e;
        console.warn(`Could not delete ${path.join('/')} (permission-denied) — proceeding anyway`, e);
      }
    }
    await dropThisDevicePush();
    await deleteUser(user);
  },
};

// Friendly bilingual messages for the most common auth error codes.
export function authErrorMessage(code, lang) {
  const es = {
    'auth/email-already-in-use': 'Ese correo ya tiene una cuenta. Intenta iniciar sesión.',
    'auth/invalid-email': 'El correo no es válido.',
    'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
    'auth/user-not-found': 'No existe una cuenta con ese correo.',
    'auth/wrong-password': 'Contraseña incorrecta.',
    'auth/invalid-credential': 'Correo o contraseña incorrectos.',
    'auth/too-many-requests': 'Demasiados intentos. Espera un momento e inténtalo de nuevo.',
    'auth/popup-blocked': 'El navegador bloqueó la ventana de Google. Permite ventanas emergentes e inténtalo de nuevo.',
    'auth/popup-closed-by-user': null,
    'auth/cancelled-popup-request': null,
    'auth/operation-not-allowed': 'El inicio de sesión con correo aún no está activado en el servidor.',
    'auth/network-request-failed': 'Fallo de red. Revisa tu conexión e inténtalo de nuevo.',
    'username-taken': 'Ese nombre ya existe. Elige otro.',
    'username-invalid': 'El nombre debe tener de 3 a 20 caracteres: letras, números, _ o -.',
  };
  const en = {
    'auth/email-already-in-use': 'That email already has an account. Try signing in instead.',
    'auth/invalid-email': 'That email address is not valid.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/user-not-found': 'No account exists with that email.',
    'auth/wrong-password': 'Incorrect password.',
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/too-many-requests': 'Too many attempts. Wait a moment and try again.',
    'auth/popup-blocked': 'Your browser blocked the Google popup. Allow popups and try again.',
    'auth/popup-closed-by-user': null,
    'auth/cancelled-popup-request': null,
    'auth/operation-not-allowed': 'Email sign-in is not enabled on the server yet.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
    'username-taken': 'That name already exists. Choose another.',
    'username-invalid': 'Names are 3 to 20 characters: letters, numbers, _ or -.',
  };
  const dict = lang === 'en' ? en : es;
  if (code in dict) return dict[code];
  return lang === 'en' ? 'Something went wrong. Please try again.' : 'Algo salió mal. Inténtalo de nuevo.';
}

async function updatePublicLeaderboardDoc(uid) {
  const visibility = await db.kvGet('profileVisibility', VISIBILITY.PUBLIC);
  const isPublic = visibility !== VISIBILITY.PRIVATE;
  const pub = { profileVisibility: VISIBILITY_LEVELS.includes(visibility) ? visibility : VISIBILITY.PUBLIC };

  for (const key of PUBLIC_ALWAYS_KEYS) {
    const v = await db.kvGet(key, null);
    if (v !== null) pub[key] = v;
  }

  // username.toLowerCase(), published so friend search can match without
  // caring about capitals. Derived here on the way out — it is never a stored
  // local key, so there is nothing to keep in sync. Accounts that predate this
  // become findable the next time their public doc is rewritten, which happens
  // on sign-in via pullOrBootstrap.
  pub.usernameLower = typeof pub.username === 'string' && pub.username
    ? pub.username.toLowerCase()
    : deleteField();

  // The emoji after the name: '' (none) is removed from the public doc — a
  // merge write would otherwise keep the old one forever.
  const emo = await db.kvGet('nameEmoji', '');
  pub.nameEmoji = typeof emo === 'string' && emo && emo.length <= 32 ? emo : deleteField();

  // Averages of the two breakdown maps. Always published: they are what a
  // private profile shows in place of the maps themselves.
  const openingAvg = avgOf(await db.kvGet('openingElo', null));
  const endgameAvg = avgOf(await db.kvGet('endgameElo', null));
  pub.openingEloAvg = openingAvg === null ? deleteField() : openingAvg;
  pub.endgameEloAvg = endgameAvg === null ? deleteField() : endgameAvg;

  for (const key of PUBLIC_DETAIL_KEYS) {
    const v = await db.kvGet(key, null);
    pub[key] = (isPublic && v !== null) ? v : deleteField();
  }

  // The Profile banner (v299, js/challenges.js): shown to whoever opens the
  // profile, never in the rankings. Taken off when none is chosen.
  const banner = await db.kvGet('bannerId', null);
  pub.bannerId = typeof banner === 'string' && /^[a-z0-9_]{1,32}$/.test(banner) ? banner : deleteField();

  pub.updatedAt = Date.now();
  await setDoc(doc(firestore, 'leaderboard', uid), pub, { merge: true });
}

db.setSyncHook((key, value) => {
  if (!suppressSync && Auth.user && ACCOUNT_GROW_KEYS.includes(key)) {
    const uid = Auth.user.uid;
    if (!growTimers.has(key)) growTimers.set(key, setTimeout(() => sendGrow(uid, key).catch(e => console.error('[sync]', key, e)), GROW_WAIT));
    return;
  }
  if (suppressSync || !Auth.user || !SYNCED_KEYS.includes(key)) return;
  const uid = Auth.user.uid;
  if (DAY_MAP_KEYS.includes(key)) {
    value = solvedNewer(value, accountDayMaps[key]);
    if (!Object.keys(value).length) return;
    accountDayMaps[key] = mergeSolved(accountDayMaps[key], value);
  }
  if (LIST_MERGE_KEYS.includes(key)) {
    const add = newerEntries(value, accountLists[key]);
    if (!add.length) return;
    accountLists[key] = mergeHistory(accountLists[key], add);
    setDoc(doc(firestore, 'users', uid), { [key]: arrayUnion(...add) }, { merge: true }).catch(e => {
      console.error('Firestore sync failed for', key, e);
    });
    return;
  }
  setDoc(doc(firestore, 'users', uid), { [key]: value }, { merge: true }).catch(e => {
    console.error('Firestore sync failed for', key, e);
  });
  if (PUBLISHED_KEYS.includes(key)) {
    updatePublicLeaderboardDoc(uid).catch(e => console.error('Leaderboard sync failed', e));
  }
  if (WIDGET_KEYS.includes(key)) publishWidget();
});

// ── Home-screen streak widget ──
// The Android widget has no Firebase login. It reads streakWidget/{code} by
// REST with only its code, so the code is the whole permission: 128 random
// bits made by the Android app, never derived from the uid. The document holds
// the streak number and its local date and nothing else; the widget applies
// the same day rules as Streak (lit today, grey yesterday, 0 if older).
// LINKING IS AUTOMATIC: the Android app opens CTC with ?ctcWidget=<its code>
// (LauncherActivity.getLaunchingUrl) until the widget has read its document
// once. The page takes the code out of the address and, signed in, adds it to
// the account's list; signed out it waits in `widgetPending` for a sign-in.
const WIDGET_KEYS = ['streakCount', 'streakLastDate', 'widgetTokens'];
const WIDGET_TOKEN_RE = /^[0-9a-f]{32}$/;
// One code per phone with the app; a sixth phone drops the oldest code.
const WIDGET_MAX = 5;
// No streak yet: a date that reads as "long ago", so the widget shows a grey 0.
// The rules need a YYYY-MM-DD string, and null would be refused.
const WIDGET_NO_DATE = '1970-01-01';

// Read once at load, before app.js looks at the address.
const widgetFromUrl = (() => {
  try {
    const url = new URL(location.href);
    const code = url.searchParams.get('ctcWidget');
    if (code === null) return null;
    url.searchParams.delete('ctcWidget');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    return WIDGET_TOKEN_RE.test(code) ? code : null;
  } catch (e) { return null; }
})();
const widgetPendingSaved = widgetFromUrl ? db.kvSet('widgetPending', widgetFromUrl) : Promise.resolve();

async function widgetTokens() {
  const list = await db.kvGet('widgetTokens', []);
  return Array.isArray(list) ? list.filter(t => WIDGET_TOKEN_RE.test(t || '')).slice(0, WIDGET_MAX) : [];
}

// Writes are chained so they reach Firestore in the order they were asked
// for: recordActivity sets the count and then the date, and the second write
// (both new values) must be the one that lands last. Each code is written on
// its own: one refused write (a code another account already owns) must not
// stop the rest.
let widgetChain = Promise.resolve(true);
function publishWidget() {
  widgetChain = widgetChain.then(async () => {
    const user = auth.currentUser;
    const tokens = await widgetTokens();
    if (!user || !tokens.length) return false;
    const count = Math.max(0, Math.min(30000, Math.floor(+(await db.kvGet('streakCount', 0)) || 0)));
    const lastDate = await db.kvGet('streakLastDate', null);
    const data = {
      owner: user.uid,
      count,
      lastDate: /^\d{4}-\d{2}-\d{2}$/.test(lastDate || '') ? lastDate : WIDGET_NO_DATE,
      updatedAt: serverTimestamp(),
    };
    const done = await Promise.all(tokens.map(token => setDoc(doc(firestore, 'streakWidget', token), data)
      .then(() => true, e => { console.error('Widget sync failed', token.slice(0, 4), e); return false; })));
    return done.every(Boolean);
  }).catch(e => { console.error('Widget sync failed', e); return false; });
  return widgetChain;
}

// Signed in: the code the Android app handed over joins the account's list
// (the sync hook then publishes every code). Already on the list: written
// again anyway, so a first write that never landed is retried.
async function adoptWidget() {
  await widgetPendingSaved;
  // The copy-and-paste widget's single code (before 2026-10-15): its document goes.
  const old = await db.kvGet('widgetToken', null);
  if (old !== null) {
    await db.kvSet('widgetToken', null);
    if (WIDGET_TOKEN_RE.test(old)) {
      deleteDoc(doc(firestore, 'streakWidget', old)).catch(e => console.warn('Old widget code not deleted', e));
    }
  }
  const code = await db.kvGet('widgetPending', null);
  if (!auth.currentUser || !WIDGET_TOKEN_RE.test(code || '')) return;
  await db.kvSet('widgetPending', null);
  const list = await widgetTokens();
  if (list.includes(code)) { publishWidget(); return; }
  const next = [code, ...list];
  await db.kvSet('widgetTokens', next.slice(0, WIDGET_MAX));
  for (const dropped of next.slice(WIDGET_MAX)) {
    deleteDoc(doc(firestore, 'streakWidget', dropped)).catch(e => console.warn('Dropped widget code not deleted', e));
  }
}

// Top N players by the given field (default puzzle ELO). Public read — no
// sign-in required to view.
export async function fetchLeaderboard(limitN = 200, orderByField = 'puzzleElo') {
  const q = query(collection(firestore, 'leaderboard'), orderBy(orderByField, 'desc'), limit(limitN));
  const snap = await getDocs(q);
  const out = [];
  // 2026-12-21: an account that never chose a name showed as "?" on every
  // board (three of them, Adrian saw two). Not listed until it has one; the
  // app asks for it the next time that player opens it.
  const named = v => typeof v === 'string' && v.trim() !== '';
  snap.forEach(d => { const r = d.data(); if (named(r.profileName) || named(r.username)) out.push({ uid: d.id, ...r }); });
  return out;
}

// Prefix username match against /leaderboard, which is already world-readable,
// so this adds no new exposure. `\uf8ff` is the last character Firestore will
// sort, so the range [needle, needle + \uf8ff) is exactly "starts with needle".
//
// This was an exact match until 2026-08-15, on the reasoning that a prefix
// search lets the alphabet enumerate the whole app. That reasoning was wrong:
// /leaderboard is world-readable and fetchLeaderboard() already hands anyone
// 200 whole rows in one call, so a prefix search leaks nothing new. It cost
// real usability — you had to type the username perfectly to find anybody.
//
// Both bounds are on the SAME field, so the automatic single-field index serves
// this. No composite index is needed; confirmed against production over the
// REST API on 2026-08-15, not just assumed.
//
// SEARCH_MIN_CHARS is a useful-results floor, not a privacy measure: a single
// letter would return five arbitrary strangers, which is a worse answer than
// none. Usernames are unique since 2026-12-21, but this is a prefix, so it returns a short list,
// and the five it returns are the alphabetically first five — someone with a
// very common prefix has to be typed out further.
export const SEARCH_MIN_CHARS = 2;

// ── Unique usernames (Adrian, 2026-12-21) ──
// /usernames/{lower case name} = { uid, at }: the name's owner. Created to
// claim a name (the rules refuse it if it exists), deleted to let one go.
// Names that existed before were reserved once, oldest account first
// (tools/reserve-usernames.mjs); a player whose name went to an older account,
// or whose name is not valid, is asked for a new one (checkMyUsername).
export const USERNAME_RE = /^[\p{L}\p{N}_-]{3,20}$/u;
export function usernameValid(name) { return typeof name === 'string' && USERNAME_RE.test(name.trim()); }

// 'invalid' | 'free' | 'mine' | 'taken' | 'offline'
export async function usernameStatus(name) {
  const n = (name || '').trim();
  if (!usernameValid(n)) return 'invalid';
  const lower = n.toLowerCase(), me = auth.currentUser?.uid || null;
  try {
    const r = await getDocFromServer(doc(firestore, 'usernames', lower));
    if (r.exists()) return r.data().uid === me ? 'mine' : 'taken';
    // Someone who had the name before reservations and was not reserved for
    // (there should be none): still theirs.
    const q = await getDocs(query(collection(firestore, 'leaderboard'), where('usernameLower', '==', lower), limit(3)));
    return q.docs.some(d => d.id !== me) ? 'taken' : 'free';
  } catch (e) {
    console.error('[username] status', e);
    return 'offline';
  }
}

function usernameError(code) { const e = new Error(code); e.code = code; return e; }

// Claims `name` for the signed-in account and lets its previous name go.
// Returns the name as typed (trimmed). Throws username-invalid / -taken /
// auth/network-request-failed.
export async function claimUsername(name) {
  const user = auth.currentUser;
  const n = (name || '').trim();
  if (!usernameValid(n)) throw usernameError('username-invalid');
  if (!user) return n;
  const st = await usernameStatus(n);
  if (st === 'taken') throw usernameError('username-taken');
  if (st === 'offline') throw usernameError('auth/network-request-failed');
  const lower = n.toLowerCase();
  if (st === 'free') {
    try { await setDoc(doc(firestore, 'usernames', lower), { uid: user.uid, at: serverTimestamp() }); }
    catch (e) { console.error('[username] claim', e); throw usernameError('username-taken'); }   // someone was faster
  }
  const old = await db.kvGet('username', '');
  if (old && old.toLowerCase() !== lower) {
    deleteDoc(doc(firestore, 'usernames', old.toLowerCase())).catch(() => {});   // only works if it was ours
  }
  return n;
}

// On every sign-in: is this account's name really its own? Sets
// Auth.needsRename; claims a name nobody holds (an account that signed up
// while offline). Offline: no answer, nothing changes.
export async function checkMyUsername() {
  const user = auth.currentUser;
  const name = (await db.kvGet('username', '')) || '';
  if (!user || !name) { Auth.needsRename = false; return; }
  if (!usernameValid(name)) { Auth.needsRename = true; return; }
  const st = await usernameStatus(name);
  if (st === 'taken') { Auth.needsRename = true; return; }
  Auth.needsRename = false;
  if (st === 'free') {
    setDoc(doc(firestore, 'usernames', name.toLowerCase()), { uid: user.uid, at: serverTimestamp() })
      .catch(e => console.error('[username] late claim', e));
  }
}

export async function searchByUsername(typed) {
  const needle = (typed || '').trim().toLowerCase();
  if (needle.length < SEARCH_MIN_CHARS) return [];
  const q = query(collection(firestore, 'leaderboard'),
    where('usernameLower', '>=', needle),
    where('usernameLower', '<', needle + '\uf8ff'),
    limit(5));
  const snap = await getDocs(q);
  const out = [];
  snap.forEach(d => out.push({ uid: d.id, ...d.data() }));
  return out;
}

// friendRequests/{fromUid_toUid} with exactly the four fields the rules allow.
// The id is deterministic, so asking twice writes the same document — and the
// second attempt is denied outright, because the create rule no longer applies
// to a document that exists. That is how repeat-spam is prevented.
//
// Returns true only when a request was actually created. A permission error
// means either that or a block, and the caller must show the same neutral
// toast for every outcome — a blocked person must not be able to detect the
// block. Do not surface this return value as an error message.
export async function sendFriendRequest(toUid) {
  const user = auth.currentUser;
  if (!user || !toUid || toUid === user.uid) return false;
  await setDoc(doc(firestore, 'friendRequests', `${user.uid}_${toUid}`), {
    from: user.uid,
    to: toUid,
    status: 'pending',
    createdAt: Date.now(),
  });
  return true;
}

// The two Requests-tab queries. Each one needs a composite index on
// friendRequests — both are written out in the commit 4 section of
// docs/superpowers/plans/2026-08-14-friends-system.md.
//
// The read rule uses resource.data.get('from','') rather than a direct field
// read precisely so these two can each pass on the field it constrained. Do not
// tidy that rule; it would break both queries.
export async function fetchIncomingRequests() {
  const user = auth.currentUser;
  if (!user) return [];
  const q = query(collection(firestore, 'friendRequests'),
    where('to', '==', user.uid), where('status', '==', 'pending'),
    orderBy('createdAt', 'desc'), limit(100));
  const snap = await getDocs(q);
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  return out;
}

// No status filter here on purpose: a rejected request must look exactly like a
// pending one to the person who sent it. They keep seeing "Request sent".
export async function fetchOutgoingRequests() {
  const user = auth.currentUser;
  if (!user) return [];
  const q = query(collection(firestore, 'friendRequests'),
    where('from', '==', user.uid), orderBy('createdAt', 'desc'), limit(100));
  const snap = await getDocs(q);
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  return out;
}

// Every friendship I am a member of. `members` is the sorted pair, so one
// array-contains query finds both halves — there is no "mine" and "theirs".
// array-contains alone needs no composite index; adding an orderBy here would
// require one, so the list is sorted client-side instead.
//
// Returns the OTHER person's uid for each friendship, capped at the same 100
// the cap check uses.
export async function fetchFriendUids() {
  const user = auth.currentUser;
  if (!user) return [];
  const q = query(collection(firestore, 'friendships'),
    where('members', 'array-contains', user.uid), limit(100));
  const snap = await getDocs(q);
  const out = [];
  snap.forEach(d => {
    const members = d.data().members || [];
    const other = members.find(u => u !== user.uid);
    if (other) out.push(other);
  });
  return out;
}

// Public leaderboard rows for a short list of uids, keyed by uid. Names,
// avatars and ratings are never copied into a request or a friendship — they
// are read live from here, so they cannot go stale and a stranger cannot store
// text on someone else's document. World-readable, and these lists are capped
// at 100, so one plain read per uid is fine.
export async function fetchLeaderboardByUids(uids) {
  const list = [...new Set(uids)].filter(Boolean);
  const snaps = await Promise.all(list.map(u => getDoc(doc(firestore, 'leaderboard', u))));
  const out = {};
  snaps.forEach((s, i) => { if (s.exists()) out[list[i]] = { uid: list[i], ...s.data() }; });
  return out;
}

// Accepting: the friendship is created FIRST and the request deleted after.
// That order is load-bearing — the create rule requires the sender's pending
// request to still exist at that moment. There is no transaction; if the delete
// fails the worst case is a stale request row, which the UI drops on the next
// load because the friendship is already there.
export async function acceptFriendRequest(fromUid) {
  const user = auth.currentUser;
  if (!user || !fromUid) return false;
  const members = [user.uid, fromUid].sort();
  await setDoc(doc(firestore, 'friendships', members.join('_')), {
    members,
    createdAt: Date.now(),
  });
  await deleteDoc(doc(firestore, 'friendRequests', `${fromUid}_${user.uid}`));
  return true;
}

// Rejecting keeps the document and flips it to 'rejected'. The sender is told
// nothing: their outgoing row still reads "Request sent", and the rules stop
// them putting it back to pending by asking again. One rejection is a
// permanent, silent no.
export async function rejectFriendRequest(fromUid) {
  const user = auth.currentUser;
  if (!user || !fromUid) return false;
  await updateDoc(doc(firestore, 'friendRequests', `${fromUid}_${user.uid}`), {
    status: 'rejected',
  });
  return true;
}

// The sender changing their mind — the document goes away entirely, so the
// recipient's incoming row disappears and the pair can start over.
export async function cancelFriendRequest(toUid) {
  const user = auth.currentUser;
  if (!user || !toUid) return false;
  await deleteDoc(doc(firestore, 'friendRequests', `${user.uid}_${toUid}`));
  return true;
}

// The friendship id both sides compute the same way: the two uids sorted and
// joined. The rules require members[0] < members[1] and the id to match, so
// this is the only shape that can exist.
function pairIdOf(a, b) {
  return [a, b].sort().join('_');
}

// Unfriending. Either member may delete the document and the other person is
// told nothing — there is no notification and no "removed you" state. The rules
// have `allow update: if false`, so a friendship is only ever created or
// deleted.
export async function unfriend(otherUid) {
  const user = auth.currentUser;
  if (!user || !otherUid) return false;
  await deleteDoc(doc(firestore, 'friendships', pairIdOf(user.uid, otherUid)));
  return true;
}

// Blocking, which is four things in one action:
//
//   1. write blocks/{me}/blocked/{them} — this is the part that matters, so it
//      goes first and its error is the only one that propagates. From this
//      moment the rules deny any request they try to send me.
//   2. delete the friendship, if there is one.
//   3. reject any request THEY have pending to me, rather than deleting it.
//      Deleting would make their outgoing row vanish, which is a change they
//      could see and correlate with being blocked; 'rejected' is the existing
//      silent no — their row still reads "Request sent" forever.
//   4. delete any request I have pending to them — that is just cancelling my
//      own, and I clearly no longer want it.
//
// Steps 2-4 are attempted blind rather than read first. A get() on a document
// that does not exist is itself a permission error here (the rules read
// resource.data, and resource is null), so checking first would cost the same
// throw plus an extra round trip. Their failures are swallowed on purpose: a
// half-finished teardown must not undo the block.
export async function blockUser(otherUid) {
  const user = auth.currentUser;
  if (!user || !otherUid || otherUid === user.uid) return false;
  await setDoc(doc(firestore, 'blocks', user.uid, 'blocked', otherUid), {
    createdAt: Date.now(),
  });
  const quiet = p => p.catch(() => {});
  await Promise.all([
    quiet(deleteDoc(doc(firestore, 'friendships', pairIdOf(user.uid, otherUid)))),
    quiet(updateDoc(doc(firestore, 'friendRequests', `${otherUid}_${user.uid}`),
      { status: 'rejected' })),
    quiet(deleteDoc(doc(firestore, 'friendRequests', `${user.uid}_${otherUid}`))),
    // Coaching ends in both directions (plan 3.5; the rules do not do this).
    // As their student I may delete any status; as their teacher a 'declined'
    // link is refused by design and simply stays.
    quiet(deleteDoc(doc(firestore, 'coaching', coachingIdOf(user.uid, otherUid)))),
    quiet(deleteDoc(doc(firestore, 'coaching', coachingIdOf(otherUid, user.uid)))),
  ]);
  // Homework between us goes too, after the links (a student may delete it
  // only once the link is not active). Quiet for the same reason as above.
  await quiet(deleteHomeworkBetween(otherUid, user.uid));
  await quiet(deleteHomeworkBetween(user.uid, otherUid));
  // Rebuilt from the links that are left, so a blocked teacher drops out of
  // my summary now rather than on my next app open.
  await quiet(publishStudentReport());
  return true;
}

// Unblocking removes the block and nothing else — it does not restore a
// friendship or a request. The two of you go back to being strangers who may
// ask again.
export async function unblockUser(otherUid) {
  const user = auth.currentUser;
  if (!user || !otherUid) return false;
  await deleteDoc(doc(firestore, 'blocks', user.uid, 'blocked', otherUid));
  return true;
}

// My own block list. Only I can read it, which is what stops a blocked person
// discovering the block by looking. The document id is the blocked uid; names
// and avatars come from fetchLeaderboardByUids, exactly as everywhere else.
export async function fetchBlockedUids() {
  const user = auth.currentUser;
  if (!user) return [];
  const snap = await getDocs(query(
    collection(firestore, 'blocks', user.uid, 'blocked'), limit(200)));
  const out = [];
  snap.forEach(d => out.push(d.id));
  return out;
}

// ── Pulso ─────────────────────────────────────────────────────────────────
// A live 1-v-1 puzzle tug-of-war between two friends. ONE document per
// friendship, pulso/{pairId}, reused for every match. The rules (the Pulso
// block in firestore.rules, tested in tests/rules/pulso.test.js) are the
// referee — there is no Cloud Function — so every write below is shaped to be
// exactly what one clause of that block accepts, and nothing more.
// Spec: docs/superpowers/plans/2026-10-pulso.md, section 5. The arithmetic is
// js/pulso.js; this section only reads and writes.
//
// Everything hangs off ONE listener, watchPulso(). It is also this section's
// memory: pulsoMove() and finishPulso() work from the copy it keeps, so no
// function here ever reads a document, and none of them works until it runs.

let pulsoStop = null;
let pulsoDocs = new Map();   // pairId -> the match as last delivered
let pulsoClock = null;       // a clock measurement waiting for its two halves
let pulsoOffset = null;      // server time minus this phone's time, in ms

const pulsoRef = pairId => doc(firestore, 'pulso', pairId);

// A match as the screens get it: the stored fields, plus
//   id        the pairId — what every function below except the challenge takes
//   me        'a' or 'b': which set of counters is mine
//   friend    the other player's uid
//   invitedAt, startAt   milliseconds of SERVER time, or null
//   pending   true while a write of mine has not reached the server. A stamp I
//             have just written reads null until then.
function pulsoView(d, uid) {
  const x = d.data();
  const ms = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : null);
  const iAmA = x.members[0] === uid;
  return {
    ...x, id: d.id, me: iAmA ? 'a' : 'b', friend: x.members[iAmA ? 1 : 0],
    invitedAt: ms(x.invitedAt), startAt: ms(x.startAt),
    pending: d.metadata.hasPendingWrites,
  };
}

// The app's one always-on listener: every Pulso document I am a member of, so
// it delivers an incoming challenge and the live match alike. array-contains
// alone needs no composite index (the same shape as fetchFriendUids). The first
// load costs one read per friend I have ever played; after that only a
// document that changes is billed.
//
// cb(matches, { fromCache }). Returns the unsubscribe function. Calling it again
// stops the listener before — there is never more than one.
//
// { includeMetadataChanges: true } for the same reason as watchLiveState(), and
// one more: it is how `pending` turns false, which is what finishPulso() and
// the clock measurement wait for.
export function watchPulso(cb) {
  const user = auth.currentUser;
  if (pulsoStop) pulsoStop();
  if (!user) return () => {};
  const stop = onSnapshot(
    query(collection(firestore, 'pulso'), where('members', 'array-contains', user.uid), limit(100)),
    { includeMetadataChanges: true },
    snap => {
      const next = new Map();
      snap.forEach(d => next.set(d.id, pulsoView(d, user.uid)));
      pulsoDocs = next;
      measurePulsoClock();
      cb([...next.values()], { fromCache: snap.metadata.fromCache });
    },
    err => { console.error('pulso watch failed', err); pulsoDocs = new Map(); cb([], { fromCache: true }); });
  pulsoStop = () => { stop(); pulsoStop = null; pulsoDocs = new Map(); pulsoClock = null; };
  return pulsoStop;
}

// How the two phones agree on the time. Firestore has no "what time is it"
// call, so each phone measures from the one stamped write it makes anyway —
// the challenger from the invite, the friend from the accept: the stamp the
// server put on it, minus the middle of "sent" and "confirmed" on this phone
// (clockOffset in js/pulso.js). No extra read: the stamp arrives through the
// listener, in the first snapshot after the write that is no longer pending.
//
// `sawPending` is what proves that snapshot carries THIS write. On a rematch
// the document already holds the last match's stamp, and without it that old
// stamp could be taken for the new one.
function armPulsoClock(id, field) {
  pulsoClock = { id, field, t0: Date.now(), t1: null, server: null, sawPending: false };
  return pulsoClock;
}
function measurePulsoClock() {
  const c = pulsoClock;
  if (!c) return;
  const m = pulsoDocs.get(c.id);
  if (m && m.pending) c.sawPending = true;
  else if (m && c.sawPending && c.server === null && m[c.field] !== null) c.server = m[c.field];
  // t1 is only ever set when the write succeeded, so a refused write (whose
  // snapshot snaps back to the old stamp) can never finish a measurement.
  if (c.server !== null && c.t1 !== null) {
    // A write that waited for a signal says nothing about the time: the
    // measurement is out by half of however long it waited. syncPulsoClock()
    // takes another when this one is dropped.
    if (c.t1 - c.t0 <= PULSO_CLOCK_MAX_MS) pulsoOffset = clockOffset(c.server, c.t0, c.t1);
    pulsoClock = null;
  }
}
async function stampedPulsoWrite(id, field, write) {
  const clock = armPulsoClock(id, field);
  try {
    await write();
  } catch (e) {
    if (pulsoClock === clock) pulsoClock = null;
    throw e;
  }
  clock.t1 = Date.now();
  measurePulsoClock();
}

// null until this phone has measured: by sending a challenge, by accepting
// one, or through syncPulsoClock() below.
export function pulsoClockOffset() { return pulsoOffset; }
// The server's clock as best this phone knows it. Count down to
// startAt + PULSO.COUNTDOWN_MS against this, never against Date.now().
export function pulsoServerNow() { return Date.now() + (pulsoOffset || 0); }

// The measurement for a phone that has made neither of those two writes in
// this session: one that reloaded the app in the middle of a match, and the
// friend's phone from the moment a challenge reaches it. Without it that phone
// would count down by its own clock, which can be seconds out.
//
// The Pulso rules let nothing be stamped during a match (a move may touch only
// my four counters), so the stamp goes on my OWN private document instead —
// users/{uid}, which only I can read or write and which has no list of allowed
// fields — and is read straight back from the server. One write and one read,
// at most once per session, and only when a challenge or a match is open
// (PulsoUI.sync() is the caller). `clockAt` means nothing to anything else.
//
// Resolves true once this phone has an offset. Safe to call again and again:
// it does nothing while a measurement is being taken or once there is one.
const PULSO_CLOCK_MAX_MS = 3000;
let pulsoSyncing = null;
export function syncPulsoClock() {
  const user = auth.currentUser;
  // pulsoClock: a challenge or an accept of mine is being measured right now.
  if (pulsoOffset !== null || !user || pulsoClock) return Promise.resolve(pulsoOffset !== null);
  if (!pulsoSyncing) {
    pulsoSyncing = (async () => {
      const ref = doc(firestore, 'users', user.uid);
      try {
        const t0 = Date.now();
        await setDoc(ref, { clockAt: serverTimestamp() }, { merge: true });
        const t1 = Date.now();
        const at = (await getDocFromServer(ref)).get('clockAt');
        if (pulsoOffset === null && at && t1 - t0 <= PULSO_CLOCK_MAX_MS && auth.currentUser === user) {
          pulsoOffset = clockOffset(at.toMillis(), t0, t1);
        }
      } catch (e) {
        console.warn('Pulso clock was not measured', e);
      }
      pulsoSyncing = null;
      return pulsoOffset !== null;
    })();
  }
  return pulsoSyncing;
}

// Challenge a friend: the first one ever and every later one, rematch included.
// `pz` is the 300-character list from packIds(buildList(PUZZLES)).
//
// One write that is right for both cases, without reading first to see which:
// a merge. On a document that does not exist it creates all 19 fields the
// create rule lists. On one that does, `members` is the same value it already
// holds and increment(0) leaves the tally exactly as it is, so neither shows
// up as changed and the "new challenge" rule sees only the 15 fields it
// allows. Writing 0 instead of increment(0) would be refused on a rematch —
// rightly: it would wipe the score between two friends.
//
// serverTimestamp(), never Date.now(): the rule is `invitedAt == request.time`.
//
// Throws when the rules refuse: not friends (any more), a challenge between
// these two still waiting, or a match in play.
export async function sendPulsoChallenge(friendUid, pz) {
  const user = auth.currentUser;
  if (!user || !friendUid || friendUid === user.uid || !unpackIds(pz)) return false;
  const id = pairIdOf(user.uid, friendUid);
  await stampedPulsoWrite(id, 'invitedAt', () => setDoc(pulsoRef(id), {
    members: [user.uid, friendUid].sort(),
    status: 'invited',
    host: user.uid,
    invitedAt: serverTimestamp(),
    startAt: null,
    pz,
    aS: 0, aM: 0, aK: 0, aP: 0,
    bS: 0, bM: 0, bK: 0, bP: 0,
    winner: null,
    reason: null,
    aW: increment(0), bW: increment(0), dr: increment(0),
  }, { merge: true }));
  return true;
}

// The host taking a challenge back, and the friend saying no, are the same
// write: invited → idle, nothing else. Either member may make it and there is
// no time limit, so it also clears a challenge that has run out.
export async function cancelPulso(pairId) {
  if (!auth.currentUser || !pairId) return false;
  await updateDoc(pulsoRef(pairId), { status: 'idle' });
  return true;
}
export const declinePulso = cancelPulso;

// The friend says yes, and the server stamps the start — nobody can start the
// clock in the past. Only status and startAt may change. Throws when the rules
// refuse: I am the host, the 5 minutes are up, or it was cancelled first.
//
// The caller loads the puzzles and checks all 60 are there (resolveList in
// js/pulso.js) BEFORE calling this: the clock runs from this write.
export async function acceptPulso(pairId) {
  if (!auth.currentUser || !pairId) return false;
  await stampedPulsoWrite(pairId, 'startAt', () => updateDoc(pulsoRef(pairId), {
    status: 'live',
    startAt: serverTimestamp(),
  }));
  return true;
}

// One attempt: a solve or a mistake. Only MY four counters are written, as the
// plain numbers the rules will work out for themselves — not increment(), so
// what the rule compares and what the screen shows cannot drift apart.
//
// The numbers come from the listener's copy, which is patched here straight
// away so a second attempt made before the first is echoed still starts from
// the right place. If the rules refuse a move (too late, mostly) the next
// snapshot puts the server's numbers back.
//
// DO NOT await this during play. The promise settles only when the server
// answers, and a phone with no signal would freeze the board; Firestore queues
// the write and sends it when it can. Returns false, writing nothing, when
// there is no live match or no puzzle left.
export async function pulsoMove(pairId, solved) {
  const m = pulsoDocs.get(pairId);
  if (!auth.currentUser || !m || m.status !== 'live') return false;
  const k = m.me;
  const next = (solved ? applySolve : applyMistake)(
    { S: m[k + 'S'], M: m[k + 'M'], K: m[k + 'K'], P: m[k + 'P'] });
  if (!next) return false;
  const patch = { [k + 'S']: next.S, [k + 'M']: next.M, [k + 'K']: next.K, [k + 'P']: next.P };
  pulsoDocs.set(pairId, { ...m, ...patch, pending: true });
  await updateDoc(pulsoRef(pairId), patch);
  return true;
}

// Record the result. Call it whenever a snapshot might have ended the match,
// and on the clock; it works out for itself whether there is anything to
// record and returns false when there is not.
//
// `left: true` is my own forfeit — the friend wins, whatever the numbers say.
// Otherwise the claim comes from decideResult() over numbers the SERVER has
// confirmed: while a move of mine is still pending this waits, because a claim
// built on a move that then arrives too late would be refused.
//
// A refusal is normal and is swallowed (false): both phones send this and the
// second finds the match already 'done', or the friend pulled back in the same
// instant and play goes on, or this phone's clock ran a little ahead of the
// server's. The tally goes up by increment(1), which is the one thing the rule
// accepts there.
export async function finishPulso(pairId, { left = false } = {}) {
  const m = pulsoDocs.get(pairId);
  if (!auth.currentUser || !m || m.status !== 'live') return false;
  let result;
  if (left) {
    result = { winner: m.me === 'a' ? 'b' : 'a', reason: 'left' };
  } else {
    if (m.pending) return false;
    const timeUp = pulsoServerNow() >= m.startAt + PULSO.COUNTDOWN_MS + PULSO.PLAY_MS + PULSO.GRACE_MS;
    result = decideResult(m, timeUp);
    if (!result) return false;
  }
  const { winner, reason } = result;
  try {
    await updateDoc(pulsoRef(pairId), {
      status: 'done',
      winner: winner === 'draw' ? 'draw' : m.members[winner === 'a' ? 0 : 1],
      reason,
      [winner === 'a' ? 'aW' : winner === 'b' ? 'bW' : 'dr']: increment(1),
    });
  } catch (e) {
    if (e && e.code === 'permission-denied') return false;
    throw e;
  }
  return true;
}

// ── Simul ─────────────────────────────────────────────────────────────────
// A teacher plays several students at once. ONE document per teacher–student
// pair, simulGames/{teacherUid}_{studentUid}, reused for every simul; the rules
// (the Simul block in firestore.rules, tested in tests/rules/simul.test.js) are
// the referee, so every write below is shaped to be exactly what one clause of
// that block accepts. Spec: docs/superpowers/specs/2026-10-11-students-simul-design.md,
// section 3k. The chess and the arithmetic are js/simul.js; this section only
// reads and writes.
//
// Three listeners, one per query the read rule allows: the teacher's boards,
// the student's own boards, and the boards of a simul I was invited to (and a
// fourth on one single board of those, watchSimulBoard). They
// are also this section's memory, as watchPulso() is Pulso's: every function
// that writes works from the copy the teacher's or the student's listener
// keeps, so none of them reads a document and none works until it runs.
//
// Every function that writes resolves to { ok: true, … } or to
// { ok: false, reason }, which a screen can show. 'refused' is the rules
// saying no (too late, mostly, or the other phone got there first); the next
// snapshot puts the server's copy back.

const simulRef = id => doc(firestore, 'simulGames', id);
const simulSeen = { t: new Map(), s: new Map(), cls: new Map() };
const simulStops = { t: null, s: null, cls: null, one: null };
// id -> `at` exactly as the server holds it. A move must write it back as
// prevAt, and the rule compares the two stamps whole, finer than the
// millisecond a board is given.
const simulStamps = new Map();
const simulNo = (reason, more) => ({ ok: false, reason, ...more });
const simulOther = who => (who === 't' ? 's' : 't');

// CUT to whole milliseconds, not Timestamp.toMillis(): that one returns a
// fraction for a stamp finer than a millisecond, and the rule's toMillis()
// does not. A clock settled from fractions is a number the rule never takes
// (tests/rules/simul.test.js, "stamps finer than a millisecond").
function simulMs(v) {
  return v && typeof v.seconds === 'number' ? v.seconds * 1000 + Math.floor(v.nanoseconds / 1e6) : null;
}

// A board as the screens and js/simul.js get it: the stored fields, with
//   id        teacherUid_studentUid — what the functions below take
//   me        't', 's', or null on a classmate's board I am only watching
//   invitedAt, startAt, at, prevAt   milliseconds of SERVER time, or null
//   pending   true while a write of mine has not reached the server. A stamp I
//             have just written is this phone's guess until then.
function simulView(d, uid) {
  const x = d.data({ serverTimestamps: 'estimate' });
  return {
    ...x, id: d.id, me: x.t === uid ? 't' : x.s === uid ? 's' : null,
    invitedAt: simulMs(x.invitedAt), startAt: simulMs(x.startAt), at: simulMs(x.at), prevAt: simulMs(x.prevAt),
    pending: d.metadata.hasPendingWrites,
  };
}

function watchSimul(kind, constraint, max, cb) {
  const user = auth.currentUser;
  if (simulStops[kind]) simulStops[kind]();
  if (!user) return () => {};
  const stop = onSnapshot(
    query(collection(firestore, 'simulGames'), constraint(user.uid), limit(max)),
    { includeMetadataChanges: true },
    snap => {
      const next = new Map();
      snap.forEach(d => {
        const g = simulView(d, user.uid);
        next.set(d.id, g);
        if (!g.pending) simulStamps.set(d.id, d.get('at'));
      });
      simulSeen[kind] = next;
      cb([...next.values()], { fromCache: snap.metadata.fromCache });
    },
    err => { console.error('simul watch failed', kind, err); simulSeen[kind] = new Map(); cb([], { fromCache: true }); });
  simulStops[kind] = () => { stop(); simulStops[kind] = null; simulSeen[kind] = new Map(); };
  return simulStops[kind];
}

// cb(boards, { fromCache }); each returns its unsubscribe function, and calling
// one again stops the listener before. A single-field filter needs no index.
// A document that changes is billed as one read to each listener holding it.
//
// The teacher's boards: one per student they have ever played.
export function watchSimulTeacher(cb) {
  return watchSimul('t', uid => where('t', '==', uid), MAX_STUDENTS, cb);
}
// The student's: one per teacher, so at most 3. This is the one that delivers
// an invitation.
export function watchSimulStudent(cb) {
  return watchSimul('s', uid => where('s', '==', uid), MAX_TEACHERS, cb);
}
// Every board of a simul I was invited to, my own included ("Otros tableros").
// Open it only while that list is on screen: it is billed for every move on
// every board it holds.
export function watchSimulClass(cb) {
  return watchSimul('cls', uid => where('cls', 'array-contains', uid), 100, cb);
}
// ONE board I may read and do not play on: a classmate's, while it is the board
// on screen. One read to open it and one for every move made on it. cb(board),
// or cb(null) when it is not there or not mine to read. It is no part of this
// section's memory: nothing that writes will work from it.
export function watchSimulBoard(id, cb) {
  const user = auth.currentUser;
  if (simulStops.one) simulStops.one();
  if (!user) return () => {};
  const stop = onSnapshot(simulRef(id), { includeMetadataChanges: true },
    d => cb(d.exists() ? simulView(d, user.uid) : null),
    err => { console.error('simul watch failed', id, err); cb(null); });
  simulStops.one = () => { stop(); simulStops.one = null; };
  return simulStops.one;
}

// One phone has one clock, so the offset Duel measured is the offset here: the
// same stamped write to my own users/{uid}, at most once a session. Call
// syncSimulClock() when an invitation or a game is on screen, and count every
// clock against simulServerNow(), never Date.now(). Rounded: the offset is a
// midpoint, so half a millisecond, and a board's times are whole ones.
export const syncSimulClock = syncPulsoClock;
export const simulServerNow = () => Math.round(pulsoServerNow());

const simulMine = id => simulSeen.t.get(id) || simulSeen.s.get(id) || null;
// The listener's copy, patched straight away so a second tap made before the
// first write is echoed starts from the right place.
function simulPatch(id, patch) {
  for (const k of ['t', 's']) {
    const g = simulSeen[k].get(id);
    if (g) simulSeen[k].set(id, { ...g, ...patch, pending: true });
  }
}
async function simulWrite(write) {
  try {
    await write();
    return null;
  } catch (e) {
    if (e && e.code === 'permission-denied') return simulNo('refused');
    throw e;
  }
}

// The teacher's boards that share the newest invitation stamp: one batch, one
// server time, so that is exactly "this simul".
function simulCurrent() {
  const all = [...simulSeen.t.values()];
  const last = Math.max(0, ...all.map(g => g.invitedAt || 0));
  return all.filter(g => g.invitedAt === last);
}

// Invite: one board per student, all in ONE batch, so every board carries the
// same invitation stamp and either all of them exist or none does.
//   boards   [{ s, tc, fen, op }] — the student, the teacher's colour there
//            (coloursFor), the start position (buildStart) and the packed
//            opening (replayOpening), at most 10
//   clock    one of SIMUL.CLOCKS, or SIMUL.NO_CLOCK
//   extraS   the teacher's extra seconds on every board
// A set() of all 23 fields is right for a first board and for one over an old
// game alike. Refused by the rules when a student's link is not active, or a
// board of theirs is still waiting or in play. reason 'start' (with `s`): that
// board's position or opening does not hold; 'busy' (with `s`): this phone
// already knows the board cannot be replaced yet.
export async function sendSimulInvite(boards, clock = SIMUL.NO_CLOCK, extraS = 0) {
  const user = auth.currentUser;
  if (!user) return simulNo('signed-out');
  const cls = Array.isArray(boards) ? boards.map(b => b && b.s) : [];
  if (!cls.length || cls.length > SIMUL.MAX_BOARDS || new Set(cls).size !== cls.length) return simulNo('count');
  const now = simulServerNow();
  for (const b of boards) {
    if (!b.s || b.s === user.uid || (b.tc !== 'w' && b.tc !== 'b') || !checkStart(b.fen, b.op || '').ok) {
      return simulNo('start', { s: b.s });
    }
    if (!mayReplace(simulSeen.t.get(coachingIdOf(user.uid, b.s)), now)) return simulNo('busy', { s: b.s });
  }
  const batch = writeBatch(firestore);
  const ids = cls.map(s => coachingIdOf(user.uid, s));
  boards.forEach((b, i) => batch.set(simulRef(ids[i]), {
    t: user.uid, s: b.s, cls, status: 'invited',
    invitedAt: serverTimestamp(), startAt: null, at: null, prevAt: null,
    fen: b.fen, op: b.op || '', tc: b.tc,
    ...startClocks(clock, extraS),
    mv: '', n: 0, draw: null, tDr: -1, sDr: -1, winner: null, reason: null, by: null,
  }));
  return await simulWrite(() => batch.commit()) || { ok: true, ids };
}

// The student's answer. Join checks the position first: the database cannot
// judge what the teacher's phone sent (spec section 6), so this phone does.
export async function joinSimul(id) {
  const g = simulSeen.s.get(id);
  if (!auth.currentUser || !g || g.status !== 'invited') return simulNo('gone');
  if (!inviteOpen(g, simulServerNow())) return simulNo('expired');
  if (!checkStart(g.fen, g.op).ok) return simulNo('start');
  return await simulWrite(() => updateDoc(simulRef(id), { status: 'joined' })) || { ok: true };
}
export async function declineSimul(id) {
  const g = simulSeen.s.get(id);
  if (!auth.currentUser || !g || g.status !== 'invited') return simulNo('gone');
  if (!inviteOpen(g, simulServerNow())) return simulNo('expired');
  return await simulWrite(() => updateDoc(simulRef(id), { status: 'out' })) || { ok: true };
}

// Start: every board of this simul in ONE batch, so they all begin at the same
// server instant. A student who joined goes live; one who did not is left out.
// 'nobody': no one has joined. 'refused' also when a student joined in the
// instant between this phone's copy and the write: press again.
export async function startSimul() {
  if (!auth.currentUser) return simulNo('signed-out');
  const now = simulServerNow();
  const boards = simulCurrent().filter(g => inviteOpen(g, now));
  if (boards.some(g => g.pending)) return simulNo('pending');
  const joined = boards.filter(g => g.status === 'joined');
  if (!joined.length) return simulNo('nobody');
  const batch = writeBatch(firestore);
  for (const g of boards) {
    batch.update(simulRef(g.id), g.status === 'joined'
      ? { status: 'live', startAt: serverTimestamp(), at: serverTimestamp(), prevAt: serverTimestamp() }
      : { status: 'out' });
  }
  return await simulWrite(() => batch.commit())
    || { ok: true, started: joined.length, left: boards.length - joined.length };
}

// One move, mine: `move` is chess.js's { from, to, promotion } or five packed
// characters. Checked here as the rules cannot check it (legal on the board as
// it stands) and as they will (my turn, in time). When the move ends the game
// (mate, or a draw the board itself decides) the result goes in the same write.
//
// The numbers come from moveWrite() over the listener's copy; prevAt is the
// server's own stamp, handed back untouched.
//
// DO NOT await this before showing the move: it settles only when the server
// answers, and Firestore queues the write for a phone with no signal.
// reason: 'gone' (no live game of mine), 'pending' (my last write is not
// confirmed), 'turn', 'illegal', 'position' (the stored game cannot be
// replayed: void it), 'time' (my flag is down).
export async function simulMove(id, move) {
  const g = simulMine(id);
  if (!auth.currentUser || !g || g.status !== 'live') return simulNo('gone');
  if (g.pending || !simulStamps.get(id)) return simulNo('pending');
  const packed = typeof move === 'string' ? move : packMove(move);
  if (!packed) return simulNo('illegal');
  const w = moveWrite(g, g.me, packed);
  if (!w) return simulNo('turn');
  const pos = positionOf(g);
  if (!pos.ok) return simulNo('position');
  const played = tryMove(pos.chess, packed);
  if (!played.ok) return simulNo('illegal');
  if (!inTime(g, g.me, simulServerNow())) return simulNo('time');
  const end = resultOf(g, pos.chess);
  const result = end ? { status: 'done', winner: end.winner, reason: end.reason } : {};
  const prevAt = simulStamps.get(id);
  simulPatch(id, { ...w, ...result, at: simulServerNow() });
  return await simulWrite(() => updateDoc(simulRef(id), { ...w, ...result, prevAt, at: serverTimestamp() }))
    || { ok: true, san: played.san, result: end };
}

// 'limit': an offer is standing, or mine was less than 10 moves by each side ago.
export async function offerSimulDraw(id) {
  const g = simulMine(id);
  if (!auth.currentUser || !g || g.status !== 'live') return simulNo('gone');
  if (!mayOfferDraw(g, g.me)) return simulNo('limit');
  const patch = { draw: g.me, [g.me + 'Dr']: g.n };
  simulPatch(id, patch);
  return await simulWrite(() => updateDoc(simulRef(id), patch)) || { ok: true };
}

// Yes or no to the OTHER side's offer. 'none': there is not one.
export async function answerSimulDraw(id, accept) {
  const g = simulMine(id);
  if (!auth.currentUser || !g || g.status !== 'live') return simulNo('gone');
  if (!g.draw || g.draw === g.me) return simulNo('none');
  const patch = accept ? { status: 'done', winner: 'draw', reason: 'agreed' } : { draw: null };
  simulPatch(id, patch);
  return await simulWrite(() => updateDoc(simulRef(id), patch)) || { ok: true };
}

// My own board only: the other one wins.
export async function resignSimul(id) {
  const g = simulMine(id);
  if (!auth.currentUser || !g || g.status !== 'live') return simulNo('gone');
  return await simulWrite(() => updateDoc(simulRef(id), {
    status: 'done', winner: simulOther(g.me), reason: 'resign',
  })) || { ok: true };
}

// The side to move is out of time by server time. Either phone may send it,
// the loser's included, and both will: the second is quietly refused. 'early':
// by this phone's reckoning there is time left, and nothing is written. A draw
// when the other side cannot mate: both phones read it from the same stored
// moves (flagResult).
export async function claimSimulFlag(id) {
  const g = simulMine(id);
  if (!auth.currentUser || !g || g.status !== 'live') return simulNo('gone');
  const now = simulServerNow();
  if (!mayClaimFlag(g, g.me, now)) return simulNo('early');
  return await simulWrite(() => updateDoc(simulRef(id), {
    status: 'done', winner: flagResult(g), reason: 'flag',
  })) || { ok: true };
}

// The other side's move cannot be played, or its "checkmate" is not one: the
// board stops with no winner, and the record says who stopped it. A game in
// play is stopped; one that the other side's last move ended (a mate or an
// automatic draw the board does not show) loses its winner.
export async function voidSimul(id) {
  const g = simulMine(id);
  if (!auth.currentUser || !g || !voidable(g)) return simulNo('gone');
  return await simulWrite(() => updateDoc(simulRef(id), g.status === 'live'
    ? { status: 'done', reason: 'void', by: g.me }
    : { reason: 'void', winner: null, by: g.me })) || { ok: true };
}

// The teacher ends the simul: every board still open is recorded not finished,
// with no winner; finished boards keep their result. One write a board, not a
// batch: a board that ends by itself in the same instant must not undo the rest.
export async function endSimul() {
  if (!auth.currentUser) return simulNo('signed-out');
  const open = [...simulSeen.t.values()].filter(g => g.status === 'live');
  const done = await Promise.all(open.map(g =>
    simulWrite(() => updateDoc(simulRef(g.id), { status: 'done', reason: 'unfinished' }))));
  return { ok: true, ended: done.filter(x => !x).length };
}

// ── Masterclass ──────────────────────────────────────────────────────────
// A Masterclass is an online, shared database: chapters the owner publishes and
// members who read them. Plan:
// docs/superpowers/plans/2026-08-16-masterclass-stage-1.md

// ADVISORY, UI-side only. This cap cannot be enforced in Firestore rules
// without a server-maintained counter, and a counter the client can write is
// not a security control. It counts the classes you OWN, not the ones you have
// been added to. js/masterclass.js imports this — there must never be a second
// copy of the number.
export const MAX_MASTERCLASSES = 5;

// A Masterclass is created as TWO writes, in this order: the class document
// first, then the owner's own membership. The order is load-bearing — the
// member create rule reads the parent's ownerUid to decide who may add members,
// so the parent has to exist first. There is no transaction; if the second
// write fails the owner is left with a class they can still read (the get rule
// also accepts resource.data.ownerUid == me()) but which does not appear in
// their list, and creating it again is harmless.
//
// serverTimestamp(), not Date.now(): the rules require createdAt == request.time
// and a client clock that is a few seconds out would be refused.
export async function createMasterclass(name) {
  const user = auth.currentUser;
  if (!user || !name) return null;
  const ref = await addDoc(collection(firestore, 'masterclasses'), {
    ownerUid: user.uid,
    name: String(name).slice(0, 60),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    memberCount: 1,
  });
  await setDoc(doc(firestore, 'masterclasses', ref.id, 'members', user.uid), {
    uid: user.uid,
    role: 'owner',
    addedBy: user.uid,
    addedAt: serverTimestamp(),
  });
  return ref.id;
}

// One collection-group query over every membership document carrying my uid,
// then one read per class for its name. `masterclasses` itself has
// `allow list: if false`, so this membership-first shape is the ONLY way to
// find my classes — and it is also what stops anyone enumerating the
// collection. Needs the COLLECTION_GROUP index on members.uid in
// firestore.indexes.json (deployed 2026-08-16); without it this throws
// 'failed-precondition'.
//
// The limit is MAX_MASTERCLASSES * 4, not MAX_MASTERCLASSES: the cap is on
// classes you OWN and you can be a viewer in many more.
//
// Rows come back keyed `id`, not `mcId` — the whole app identifies a row by
// `id` (bases, friends, history), and js/masterclass.js opens on `mc.id`. The
// rename happens here, at the boundary, so exactly one shape exists above it.
export async function fetchMyMasterclasses() {
  const user = auth.currentUser;
  if (!user) return [];
  const snap = await getDocs(query(
    collectionGroup(firestore, 'members'),
    where('uid', '==', user.uid),
    limit(MAX_MASTERCLASSES * 4)));
  const rows = [];
  snap.forEach(d => {
    const parent = d.ref.parent.parent;
    if (parent) rows.push({ id: parent.id, role: d.data().role || 'viewer' });
  });
  const classes = await Promise.all(
    rows.map(r => getDoc(doc(firestore, 'masterclasses', r.id))));
  const out = [];
  classes.forEach((c, i) => {
    // A membership whose class has been deleted is skipped, not shown. See
    // deleteMasterclass() for the one document that can be left behind.
    if (c.exists()) out.push({ ...rows[i], ...c.data() });
  });
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

// One class, by id, for a screen that was reached without the list in hand.
// Returns null when it does not exist or is not mine to read. Nothing calls
// this yet — the list carries every field the Masterclass screen needs today.
// Commit 4 uses it to reread a class after a chapter write moves updatedAt.
export async function fetchMasterclass(mcId) {
  if (!mcId) return null;
  const snap = await getDoc(doc(firestore, 'masterclasses', mcId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// Firestore does NOT cascade. Deleting the class document alone would leave its
// members and chapters readable by anyone still holding a membership document —
// a privacy problem, not just untidiness. So the subcollections go FIRST and the
// parent LAST: if this is interrupted the class is still there and the owner can
// try again. A batch caps at 500 operations, which the advisory 50-chapter and
// 30-member caps stay well inside.
//
// TWO deletes here are refused by the current rules and are therefore made
// OUTSIDE the batch, quietly. This was measured against the emulator, not
// assumed — the plan had both inside the batch, and because a batch is atomic
// that would have made deleting a Masterclass fail outright, every time:
//
//   * live/state — the live block has one `allow write` whose every clause
//     reads after(), i.e. request.resource.data. On a delete request.resource
//     is null, so the rule errors and denies. There is no id under live/ that
//     the owner can delete. Commit 6, which is the commit that first writes
//     this document, must add `allow delete: if mcIsOwner(mcId);` and a test.
//     Until then the call is a no-op against a document that never exists.
//   * the owner's own membership — this one is now CLOSED, and closing it is
//     the reason the last two lines below are ordered the way they are. The
//     member rule still refuses an owner deleting their own membership while
//     the class exists (that would orphan a class nobody could read), so the
//     delete has to come AFTER the parent: firestore.rules gained a clause
//     reading `memberUid == me() && !exists(mcPath(mcId))`, which is only ever
//     true once the parent is gone. Do not hoist this line above the parent
//     delete — that is the one order in which it cannot succeed. It keeps its
//     .catch() because a failure here leaves one unreadable document behind,
//     which is not worth failing an otherwise complete delete over.
//
// Everyone ELSE's membership and every chapter go first, which is the part
// that matters.
export async function deleteMasterclass(mcId) {
  const user = auth.currentUser;
  if (!user || !mcId) return;
  const batch = writeBatch(firestore);
  const [chapters, members] = await Promise.all([
    getDocs(collection(firestore, 'masterclasses', mcId, 'chapters')),
    getDocs(collection(firestore, 'masterclasses', mcId, 'members')),
  ]);
  chapters.forEach(d => batch.delete(d.ref));
  members.forEach(d => { if (d.id !== user.uid) batch.delete(d.ref); });
  await batch.commit();
  // Before the parent goes, so this starts working by itself the day commit 6
  // adds the delete rule.
  await deleteDoc(doc(firestore, 'masterclasses', mcId, 'live', 'state'))
    .catch(() => {});
  await deleteDoc(doc(firestore, 'masterclasses', mcId));
  // LAST, and only here: the rule that permits it requires the parent to be
  // gone already. See the note above.
  await deleteDoc(doc(firestore, 'masterclasses', mcId, 'members', user.uid))
    .catch(() => {});
}

// ── Chapters ──────────────────────────────────────────────────────────────
// A chapter IS a game: the PGN is produced by tree.toPgn() and consumed by
// parsePgn(), both already in js/tree.js, so nothing new is serialised and a
// chapter opens in the normal Analysis board.

// ADVISORY, UI-side only, exactly like MAX_MASTERCLASSES: no rule can count
// documents without a server-maintained counter. It is also the `limit()` on
// the fetch below, so a class that somehow held more would still cost one
// bounded read.
export const MAX_CHAPTERS = 50;
// This one is REAL — firestore.rules refuses `pgn.size() > 100000`. The client
// checks it too so an oversized game gives a readable message instead of a
// bare permission-denied.
export const MAX_CHAPTER_BYTES = 100000;

// The stored fields are exactly the ones the rules allow — the key set is
// checked with hasOnly(), so adding another here fails the write. orientation
// ('w'|'b') is optional in the rules, so a chapter written before it existed
// still reads and still accepts writes from an older app.
// serverTimestamp(), never Date.now(): the rule is `updatedAt == request.time`
// and a client clock a few seconds out would be refused.
export async function addChapter(mcId, { title, pgn, startFen, order, orientation }) {
  // Size first, so an oversized PGN always reports itself the same way — this
  // is validation of the input, not of the session. Blob counts bytes and the
  // rule counts characters, so it is the stricter of the two and can never let
  // through something the rules would refuse.
  if (new Blob([pgn || '']).size > MAX_CHAPTER_BYTES) throw new Error('chapter-too-big');
  const user = auth.currentUser;
  if (!user || !mcId) return null;
  const ref = await addDoc(collection(firestore, 'masterclasses', mcId, 'chapters'), {
    title: String(title || '').slice(0, 80),
    pgn,
    startFen: String(startFen || '').slice(0, 100),
    order: Number(order) || 0,
    // Which side the owner had at the bottom; openChapter() opens it that way.
    orientation: orientation === 'b' ? 'b' : 'w',
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

// The other half of addChapter(), and the reason a chapter opened on the
// Analysis board can be edited at all. Before this existed a chapter was
// add-and-delete only: 💾 Save to database put a COPY in a local base, because
// openChapter() loads with baseId: null, and nothing ever wrote back to the
// class.
//
// No rules change was needed for it. `allow write` on a chapter covers create
// AND update, and the clauses it already carries are exactly the ones an edit
// has to satisfy — so this passes the same six keys addChapter() does, in full.
// It is setDoc(), not updateDoc(), on purpose: hasOnly() is checked against the
// WHOLE resulting document, so writing all six keys every time makes the write
// mean the same thing whatever shape the stored document had.
//
// updatedAt is serverTimestamp() for the same reason as everywhere else here —
// the rule is `updatedAt == request.time` and a client clock a few seconds out
// is refused.
export async function updateChapter(mcId, chapterId, { title, pgn, startFen, order, orientation }) {
  // Checked before the session, identically to addChapter(), so an oversized
  // PGN reports itself the same way whichever door it came through.
  if (new Blob([pgn || '']).size > MAX_CHAPTER_BYTES) throw new Error('chapter-too-big');
  const user = auth.currentUser;
  if (!user || !mcId || !chapterId) return;
  await setDoc(doc(firestore, 'masterclasses', mcId, 'chapters', chapterId), {
    title: String(title || '').slice(0, 80),
    pgn,
    startFen: String(startFen || '').slice(0, 100),
    order: Number(order) || 0,
    // Which side the owner had at the bottom; openChapter() opens it that way.
    orientation: orientation === 'b' ? 'b' : 'w',
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });
}

// Moving a chapter. This writes `order` and nothing else, so the PGN never
// leaves the phone — which is the whole reason it is not updateChapter().
//
// updateDoc(), not setDoc(), and that is safe for a reason worth writing down:
// the chapter rule tests after().keys().hasOnly([...six...]) against the WHOLE
// RESULTING document, not against the keys this call sends. A stored chapter
// already has all six, so touching three of them leaves six behind and the rule
// is satisfied. updateChapter() uses setDoc() because it changes `pgn` and so
// has to send `pgn` anyway; there, writing all six makes the write mean the same
// thing whatever shape the stored document had.
//
// updatedAt is serverTimestamp() because the rule is `updatedAt == request.time`.
export async function setChapterOrder(mcId, chapterId, order) {
  const user = auth.currentUser;
  if (!user || !mcId || !chapterId) return;
  await updateDoc(doc(firestore, 'masterclasses', mcId, 'chapters', chapterId), {
    order: Number(order) || 0,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  });
}

// Sorted here rather than with orderBy so no composite index is needed — the
// same shape the friends list uses. The whole PGN of every chapter comes down,
// which is why the cap is also the limit.
export async function fetchChapters(mcId) {
  if (!mcId) return [];
  const snap = await getDocs(query(
    collection(firestore, 'masterclasses', mcId, 'chapters'),
    limit(MAX_CHAPTERS)));
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  return out.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

// `allow delete: if mcIsOwner(mcId)` — unlike live/state, a chapter really can
// be deleted, and the rules test for it passes.
export async function deleteChapter(mcId, chapterId) {
  if (!mcId || !chapterId) return;
  await deleteDoc(doc(firestore, 'masterclasses', mcId, 'chapters', chapterId));
}

// ── Members ───────────────────────────────────────────────────────────────
// A member document is four fields and NOT ONE OF THEM IS A NAME. Names,
// usernames and avatars are read live from /leaderboard with
// fetchLeaderboardByUids(), exactly as the friends list and the request lists
// do — so they cannot go stale, and nobody can store text on a document that
// carries somebody else's uid.

// ADVISORY, UI-side only, like MAX_MASTERCLASSES and MAX_CHAPTERS: no rule can
// count documents without a server-maintained counter, and a counter the client
// writes is not a security control. It is also the bound on the fetch below.
export const MAX_MEMBERS = 30;

// Each add is its own write, and each one can legitimately fail on its own —
// the create rule refuses anyone who has blocked the owner. Failures are
// COUNTED, never named and never thrown, so inviting five friends when one has
// blocked you still adds four and reports four. Naming the one that failed
// would make a block detectable, which is the very thing sendFriendRequest()'s
// single neutral toast exists to prevent.
//
// serverTimestamp(), never Date.now(): the rule is `addedAt == request.time`
// and a client clock a few seconds out would be refused.
export async function addMembers(mcId, uids, role = 'viewer') {
  const user = auth.currentUser;
  if (!user || !mcId) return 0;
  let added = 0;
  // My own membership already exists and the rule would refuse a second one,
  // so it is filtered out rather than counted as a failure.
  for (const uid of [...new Set(uids)].filter(u => u && u !== user.uid)) {
    try {
      await setDoc(doc(firestore, 'masterclasses', mcId, 'members', uid), {
        uid, role, addedBy: user.uid, addedAt: serverTimestamp(),
      });
      added++;
    } catch { /* blocked, or offline — silent by design, see above */ }
  }
  return added;
}

// Students stage 5: a chapter homework makes the student a viewer of the
// class, if they are not in it already. One read (their member doc) when they
// are; one write more when they are not. `memberCount` is the class row's
// advisory count — the 30-member cap is app-side only, like everywhere else,
// so a full class is refused HERE rather than silently going to 31.
// Returns 'member' | 'added' | 'full' | 'failed'.
export async function ensureViewer(mcId, uid, memberCount = 0) {
  if (!auth.currentUser || !mcId || !uid) return 'failed';
  try {
    const snap = await getDoc(doc(firestore, 'masterclasses', mcId, 'members', uid));
    if (snap.exists()) return 'member';
  } catch { return 'failed'; }
  if (memberCount >= MAX_MEMBERS) return 'full';
  if (!await addMembers(mcId, [uid], 'viewer')) return 'failed';
  // Keep the Bases row honest; a failure here only leaves the number stale.
  try { await setMemberCount(mcId, memberCount + 1); } catch { /* advisory */ }
  return 'added';
}

// Everyone in the class can see who else is in it. Unsorted here; the screen
// sorts, the same way fetchChapters() and the friends list do, so no composite
// index is needed.
export async function fetchMembers(mcId) {
  if (!mcId) return [];
  const snap = await getDocs(query(
    collection(firestore, 'masterclasses', mcId, 'members'),
    limit(MAX_MEMBERS + 10)));
  const out = [];
  snap.forEach(d => out.push({ uid: d.id, ...d.data() }));
  return out;
}

// The owner removing somebody. The rule refuses `memberUid == me()` here, so
// the owner cannot remove themselves — a class with no owner-member is
// unreachable. js/masterclass.js therefore draws no ⋯ on the owner's own row.
export async function removeMember(mcId, uid) {
  if (!mcId || !uid) return;
  await deleteDoc(doc(firestore, 'masterclasses', mcId, 'members', uid));
}

// Leaving is the same delete, done to my own document, and the rule allows it
// only while I am NOT the owner — for the same reason.
export async function leaveMasterclass(mcId) {
  const user = auth.currentUser;
  if (!user || !mcId) return;
  await deleteDoc(doc(firestore, 'masterclasses', mcId, 'members', user.uid));
}

// The number on the Bases row, so the list can say "3 members" without reading
// the subcollection. Advisory — if it drifts, the member screen is the truth.
//
// BOTH fields are mandatory. The parent update rule requires
// `after().updatedAt == request.time` AND
// `keys().hasOnly(['ownerUid','name','createdAt','updatedAt','memberCount'])`,
// so sending memberCount on its own is DENIED, not merely untidy.
//
// Only the owner may update the parent, so a member who LEAVES cannot fix the
// count. That is deliberate and there is nothing to do about it client-side:
// the number goes stale by one until the owner next opens the class, and the
// member list underneath it is always right.
// updateDoc, not setDoc, and that is the whole reason this is three lines. The
// class update rule checks hasOnly() against the WHOLE resulting document, so a
// two-field patch still satisfies it — while a setDoc would have to re-send
// createdAt and memberCount, and re-sending a memberCount from a client that
// has not reloaded the class would quietly write back a stale number.
//
// The 60-character bound is the rule's (`name.size() <= 60`); the slice here
// keeps a long name from being a permission-denied instead of a trimmed name.
// An empty name is refused by the rule, so the caller checks for one first.
export async function renameMasterclass(mcId, name) {
  const user = auth.currentUser;
  if (!user || !mcId) return;
  await updateDoc(doc(firestore, 'masterclasses', mcId), {
    name: String(name || '').slice(0, 60),
    updatedAt: serverTimestamp(),
  });
}

export async function setMemberCount(mcId, n) {
  const user = auth.currentUser;
  if (!user || !mcId) return;
  await updateDoc(doc(firestore, 'masterclasses', mcId), {
    memberCount: Math.max(0, Math.round(n) || 0),
    updatedAt: serverTimestamp(),
  });
}

// ── The live board ────────────────────────────────────────────────────────
// One document per class, `masterclasses/{mcId}/live/state`, holding where the
// teacher is right now. It is not a history and it is not a message queue: a
// viewer who reconnects gets the CURRENT position, never a replay of the moves
// they missed. For a lesson that is the right behaviour.

// Firestore's sustained write limit on a SINGLE document is about one write per
// second. This document is written on every move the teacher makes, so writes
// are coalesced: at most one per second, and the newest pending state wins.
// That coalescing is LOSSLESS now that the document carries the whole line and
// not a pointer: a burst of ten moves in one second collapses to one write that
// still contains all ten, where a dropped intermediate write used to be a
// skipped position. The payload grows through a lesson but stays at hundreds of
// bytes, so it has no effect on the throttle.
// Removing this throttle does not fail loudly — it degrades into rejected
// writes and rising latency under exactly the conditions (a busy lesson) where
// it matters most. Do not remove it.
export const LIVE_THROTTLE_MS = 1000;

let livePending = null;
let liveTimer = null;

export function pushLiveState(mcId, next) {
  const user = auth.currentUser;
  if (!user || !mcId) return;
  livePending = { mcId, next };
  // Leading edge: the first move of a quiet minute goes out at once, and only a
  // burst gets coalesced. A trailing-only throttle would put a second of lag on
  // every single move.
  if (liveTimer) return;
  const flush = () => {
    liveTimer = null;
    if (!livePending) return;
    const { mcId: id, next: state } = livePending;
    livePending = null;
    liveTimer = setTimeout(flush, LIVE_THROTTLE_MS);
    // The rule refuses a line over 4096 characters, and a line is SAN moves
    // joined by single spaces — so it is cut at a SEPARATOR, never mid-move. A
    // trimmed line still replays to a real, earlier position in the lesson
    // rather than to half a move, and the teacher's next move sends the whole
    // line again anyway. At roughly five characters a move that is about 800
    // plies; like the 512-character path before it, no real lesson reaches it.
    let line = String(state.line || '');
    if (line.length > 4096) {
      const cut = line.lastIndexOf(' ', 4096);
      line = cut > 0 ? line.slice(0, cut) : '';
    }
    setDoc(doc(firestore, 'masterclasses', id, 'live', 'state'), {
      chapterId: state.chapterId ?? null,
      fen: String(state.fen || '').slice(0, 100),
      line,
      // Already packed by packShapes() in js/masterclass.js and capped there;
      // the rule refuses anything over 32 arrows or 32 squares.
      shapes: state.shapes || { a: '', s: '' },
      drivenBy: user.uid,
      // serverTimestamp(), never Date.now(): the rule is
      // `updatedAt == request.time` and a client clock a few seconds out would
      // be refused.
      updatedAt: serverTimestamp(),
    }).catch(e => console.error('live push failed', e));
  };
  flush();
}

// Stopping a broadcast has to cancel the queued write FIRST. Without this, an
// owner who moves and immediately taps Stop deletes the document and then the
// pending flush writes it straight back, and the class looks live with nobody
// driving it. The delete needs the rule this commit added — before it, the
// `allow write` block's after() clauses evaluated against null and denied.
export async function stopLiveState(mcId) {
  livePending = null;
  if (liveTimer) { clearTimeout(liveTimer); liveTimer = null; }
  if (!mcId || !auth.currentUser) return;
  await deleteDoc(doc(firestore, 'masterclasses', mcId, 'live', 'state'));
}

// metadata.fromCache is the ONLY reliable signal that this client has lost the
// server. It flips true the moment the connection drops and false on
// resubscribe. Note the app does NOT enable Firestore disk persistence (plain
// getFirestore above), so that cache is in-memory and dies on reload — a viewer
// who reloads while offline sees the offline state, not stale content. That is
// intended, not a bug. Commit 7 is what draws a Reconnecting… bar from it.
//
// Returns the unsubscribe function. A listener left running is a document read
// per teacher move, forever, so every caller must hold onto it.
//
// { includeMetadataChanges: true } is LOAD-BEARING, and it is what commit 7
// added. By default onSnapshot only raises an event when the document DATA
// changes — losing the server is a metadata-only change, so an idle viewer whose
// connection dropped would never be called back and the Reconnecting bar would
// never appear. The flag costs no document reads: the extra events are raised
// locally, from the same snapshot, and Firestore bills reads, not callbacks.
export function watchLiveState(mcId, cb) {
  if (!mcId) return () => {};
  return onSnapshot(doc(firestore, 'masterclasses', mcId, 'live', 'state'),
    { includeMetadataChanges: true },
    snap => cb(snap.exists() ? snap.data() : null, { fromCache: snap.metadata.fromCache }),
    err => { console.error('live watch failed', err); cb(null, { fromCache: true }); });
}

// ── Students ──────────────────────────────────────────────────────────────
// A teacher follows a student's training. Two collections, both guarded in
// firestore.rules (Students block) and tested in tests/rules/students.test.js:
//   coaching/{teacherUid}_{studentUid}  the link: 'pending' → 'active' | 'declined'
//   studentReports/{studentUid}         the summary, written ONLY by the student
// Plan: docs/plans/2026-09-29-students.md. The screen is js/students.js.
//
// Unlike addMembers() above, nothing here gives anyone access without the
// other person's yes: the teacher can only create a PENDING link, and only the
// student can make it active.

// ADVISORY, UI-side only, like MAX_MEMBERS: no rule can count a teacher's
// links. It is also the bound on fetchMyStudentLinks() / fetchStudentReports().
export const MAX_STUDENTS = 30;
// REAL — the studentReports rule refuses `teachers.size() > 3`. The client
// checks it too (acceptTeacher) so a 4th accept gets a readable refusal
// instead of a half-applied state.
export const MAX_TEACHERS = 3;

// Directional, teacher first — NOT pairIdOf(). The rules require exactly this.
function coachingIdOf(teacherUid, studentUid) {
  return `${teacherUid}_${studentUid}`;
}

// Teacher side. Throws on a permission error, like sendFriendRequest(): that
// error means not-friends OR a block, and the caller must show the same
// neutral "Invite sent" for both — a block is never revealed.
// serverTimestamp(), never Date.now(): the rule is `createdAt == request.time`.
export async function inviteStudent(studentUid) {
  const user = auth.currentUser;
  if (!user || !studentUid || studentUid === user.uid) return false;
  await setDoc(doc(firestore, 'coaching', coachingIdOf(user.uid, studentUid)), {
    teacherUid: user.uid,
    studentUid,
    status: 'pending',
    groupId: '',   // not in a group: the "Individual" roster asks for exactly this
    createdAt: serverTimestamp(),
  });
  return true;
}

// Teacher side: removing an active student. The rule lets the teacher delete
// a 'pending' or 'active' link but NOT a 'declined' one — a decline stays until
// the student clears it, so deleting and re-inviting cannot pester them.
//
// The student's summary still lists this teacher until the student's app next
// runs publishStudentReport(), which prunes it. The teacher cannot edit the
// student's document; this is documented in firestore.rules, not a leak.
//
// The homework I gave this student goes in the same batch (the teacher may
// always delete their own homework). A pending invite has none; the query is
// one read either way.
export async function removeStudent(studentUid) {
  const user = auth.currentUser;
  if (!user || !studentUid) return false;
  const hw = await homeworkRefs(user.uid, studentUid);
  const batch = writeBatch(firestore);
  batch.delete(doc(firestore, 'coaching', coachingIdOf(user.uid, studentUid)));
  hw.forEach(r => batch.delete(r));
  batch.delete(doc(firestore, 'schedules', coachingIdOf(user.uid, studentUid)));
  await batch.commit();
  return true;
}

// Withdrawing a pending invite is the same delete. Two names so the stage 2
// screen reads the way the person thinks about it.
export const withdrawInvite = removeStudent;

// Each list query constrains ONE of the two uid fields. The read rule uses
// .get(field, '') precisely so each can pass on the field it constrained — do
// not tidy that rule. No orderBy, so no composite index; the screen sorts.
async function fetchLinksWhere(field, max) {
  const user = auth.currentUser;
  if (!user) return [];
  const snap = await getDocs(query(collection(firestore, 'coaching'),
    where(field, '==', user.uid), limit(max)));
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  return out;
}
export const fetchMyTeacherLinks = () => fetchLinksWhere('studentUid', 50);

// Teacher side, the "Individual" roster: links I made by inviting a friend,
// i.e. NOT in a group. New ones carry groupId '' and are asked for directly.
// Links made before groupId existed have no such field, and Firestore cannot
// ask for a missing field — so a second query takes every link of mine made
// before LEGACY_LINK_CUTOFF (index: coaching teacherUid+createdAt) and keeps
// the ungrouped ones. Before that index is deployed the second query fails;
// then the old capped query stands in, which is exact while no groups exist.
const LEGACY_LINK_CUTOFF = Date.UTC(2026, 10, 1);
export async function fetchMyStudentLinks() {
  const user = auth.currentUser;
  if (!user) return [];
  const col = collection(firestore, 'coaching');
  const out = new Map();
  const add = snap => snap.forEach(d => { if (!d.data().groupId) out.set(d.id, { id: d.id, ...d.data() }); });
  add(await getDocs(query(col, where('teacherUid', '==', user.uid), where('groupId', '==', ''),
    limit(MAX_STUDENTS + 10))));
  try {
    add(await getDocs(query(col, where('teacherUid', '==', user.uid),
      where('createdAt', '<', Timestamp.fromMillis(LEGACY_LINK_CUTOFF)), limit(MAX_GROUP_STUDENTS))));
  } catch (e) {
    console.warn('Legacy links query failed (index not deployed yet?) — using the capped query', e);
    add(await getDocs(query(col, where('teacherUid', '==', user.uid), limit(MAX_STUDENTS + 10))));
  }
  return [...out.values()];
}

// Teacher uids with an ACTIVE link to me, oldest acceptance first, capped at
// MAX_TEACHERS. The summary's `teachers` list is always built from this, never
// from an older copy of the summary: the rules refuse any listed teacher whose
// link is not active, so a stale list would fail the whole write.
function activeTeacherUids(links, { add = null, drop = null } = {}) {
  const ms = t => (t && typeof t.toMillis === 'function') ? t.toMillis() : 0;
  const uids = links
    .filter(l => l.status === 'active' && l.teacherUid !== drop)
    .sort((a, b) => ms(a.respondedAt) - ms(b.respondedAt))
    .map(l => l.teacherUid);
  if (add && !uids.includes(add)) uids.push(add);
  return uids.slice(0, MAX_TEACHERS);
}

// The summary a teacher sees, built from local kv keys. ONLY these fields —
// the rules allowlist refuses anything else (real name, birth date, email,
// games, bases, books). Values that would break a rule bound are left out
// rather than sent, so one odd local value cannot block the whole summary.
// activeTime is the last 30 days of the local 'activeTime' kv (js/activity.js),
// whole seconds per area. hwOpen/hwDone come from the kv HW_COUNTS_KEY that
// js/students.js writes whenever it fetches my homework (all my teachers'
// together — the summary is one document for all of them).
const HISTORY_SENT = 120; // the device keeps 400 (recordEloHistory, js/app.js)
async function buildStudentReport(teachers) {
  const out = { teachers, updatedAt: serverTimestamp() };
  const str = async (key, max) => {
    const v = await db.kvGet(key, null);
    if (typeof v === 'string') out[key] = v.slice(0, max);
  };
  const numIn = (key, v, lo, hi) => {
    if (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi) out[key] = v;
  };
  await str('profileName', 60);
  await str('username', 60);
  await str('avatarId', 64);
  numIn('puzzleElo', await db.kvGet('puzzleElo', null), 0, 4000);
  numIn('blindfoldElo', await db.kvGet('blindfoldElo', null), 0, 4000);
  numIn('openingEloAvg', avgOf(await db.kvGet('openingElo', null)), 0, 4000);
  numIn('endgameEloAvg', avgOf(await db.kvGet('endgameElo', null)), 0, 4000);
  const themes = await db.kvGet('puzzleThemeElo', null);
  if (themes && typeof themes === 'object' && !Array.isArray(themes)) out.puzzleThemeElo = themes;
  for (const key of ['puzzleEloHistory', 'openingEloHistory', 'endgameEloHistory', 'blindfoldEloHistory']) {
    const h = await db.kvGet(key, null);
    if (Array.isArray(h)) out[key] = h.slice(-HISTORY_SENT);
  }
  // puzzlesSolved is {puzzleId: themes|true} — only its size leaves the device.
  const solved = await db.kvGet('puzzlesSolved', null);
  if (solved && typeof solved === 'object') numIn('puzzlesSolvedCount', Object.keys(solved).length, 0, 1000000);
  numIn('puzzleAttemptCount', await db.kvGet('puzzleAttemptCount', null), 0, 10000000);
  numIn('streakCount', await db.kvGet('streakCount', null), 0, 30000);
  numIn('bestStreak', await db.kvGet('bestStreak', null), 0, 30000);
  // Rules: a map of at most 31 days. Dates are the device's own, like the
  // rating histories. Unknown shapes are skipped, never sent.
  const act = await db.kvGet('activeTime', null);
  if (act && typeof act === 'object' && !Array.isArray(act)) {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    const p = n => String(n).padStart(2, '0');
    const cut = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    const days = {};
    for (const date of Object.keys(act).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && k >= cut).sort().slice(-30)) {
      const row = {};
      for (const [area, sec] of Object.entries(act[date] || {})) {
        if (typeof sec === 'number' && sec > 0 && sec <= 86400) row[area.slice(0, 20)] = Math.round(sec);
      }
      if (Object.keys(row).length) days[date] = row;
    }
    out.activeTime = days;
  }
  const hw = await db.kvGet(HW_COUNTS_KEY, null);
  if (hw && typeof hw === 'object') {
    numIn('hwOpen', hw.open, 0, 1000);
    numIn('hwDone', hw.done, 0, 1000);
  }
  return out;
}

// The summary exactly as a teacher would get it, for the student's own
// "what my teachers see" view. Built locally; nothing is written.
export function previewStudentReport() {
  return buildStudentReport([]);
}

// Student side: Accept is ONE batch — the link goes active AND the summary
// naming this teacher is written. The rule checks the summary's teachers with
// getAfter(), which sees the link as it will be after this batch; with get()
// this batch could never succeed. Throws an error with code 'max-teachers'
// when three are already active, before anything is written.
export async function acceptTeacher(teacherUid) {
  const user = auth.currentUser;
  if (!user || !teacherUid) return false;
  const links = await fetchMyTeacherLinks();
  const already = activeTeacherUids(links, { drop: teacherUid });
  if (already.length >= MAX_TEACHERS) {
    const e = new Error('A student can have at most 3 teachers');
    e.code = 'max-teachers';
    throw e;
  }
  const batch = writeBatch(firestore);
  batch.update(doc(firestore, 'coaching', coachingIdOf(teacherUid, user.uid)),
    { status: 'active', respondedAt: serverTimestamp() });
  batch.set(doc(firestore, 'studentReports', user.uid),
    await buildStudentReport([...already, teacherUid]));
  await batch.commit();
  return true;
}

// Student side. One answer only: the rules refuse any change after this, and
// only the student can clear it (endCoaching).
export async function declineTeacher(teacherUid) {
  const user = auth.currentUser;
  if (!user || !teacherUid) return false;
  await updateDoc(doc(firestore, 'coaching', coachingIdOf(teacherUid, user.uid)),
    { status: 'declined', respondedAt: serverTimestamp() });
  return true;
}

// Student side "End" (also clears a pending or declined link). ONE batch:
// the link and that teacher's homework are deleted and the teacher is pruned
// from the summary in the same instant, or the summary is deleted when no teacher is left. The remaining
// list comes from the links, not from the summary, because a teacher who
// removed me has no link left and the rules would refuse keeping them.
export async function endCoaching(teacherUid) {
  const user = auth.currentUser;
  if (!user || !teacherUid) return false;
  const reportRef = doc(firestore, 'studentReports', user.uid);
  const [links, report, hw] = await Promise.all([
    fetchMyTeacherLinks(), getDoc(reportRef), homeworkRefs(teacherUid, user.uid)]);
  const batch = writeBatch(firestore);
  batch.delete(doc(firestore, 'coaching', coachingIdOf(teacherUid, user.uid)));
  // That teacher's homework, in the same instant. The rule lets the student
  // delete it only once the link is not active — checked with existsAfter(),
  // so it passes inside this very batch.
  hw.forEach(r => batch.delete(r));
  batch.delete(doc(firestore, 'schedules', coachingIdOf(teacherUid, user.uid)));
  if (report.exists()) {
    const remaining = activeTeacherUids(links, { drop: teacherUid });
    if (remaining.length) batch.update(reportRef, { teachers: remaining, updatedAt: serverTimestamp() });
    else batch.delete(reportRef);
  }
  await batch.commit();
  return true;
}

// Student side: rewrite the whole summary (setDoc, no merge, so a field that
// is gone locally is gone remotely too). Teachers without an ACTIVE link are
// pruned first — that is how a teacher who removed me stops being able to read
// it. With no active teacher left the summary is deleted instead; returns
// false in that case. js/students.js decides WHEN this runs (on app open with
// a teacher, then at most every 15 minutes of practice). `links` lets a caller
// that has just fetched fetchMyTeacherLinks() skip a second query.
export async function publishStudentReport(links = null) {
  const user = auth.currentUser;
  if (!user) return false;
  const ref = doc(firestore, 'studentReports', user.uid);
  const teachers = activeTeacherUids(links || await fetchMyTeacherLinks());
  if (!teachers.length) {
    await deleteDoc(ref);
    return false;
  }
  await setDoc(ref, await buildStudentReport(teachers));
  return true;
}

// Teacher side: every summary that lists me, in ONE array-contains query — the
// read rule can prove it from the query, so it costs one read per student and
// no get(). Keyed by student uid. array-contains alone needs no index.
export async function fetchStudentReports() {
  const user = auth.currentUser;
  if (!user) return {};
  const snap = await getDocs(query(collection(firestore, 'studentReports'),
    where('teachers', 'array-contains', user.uid), limit(MAX_STUDENTS + 10)));
  const out = {};
  snap.forEach(d => { out[d.id] = { uid: d.id, ...d.data() }; });
  return out;
}

// Teacher side, for a roster that may be one group of hundreds: the summaries
// of exactly these students, one getDoc each. A summary that does not list me
// (not published yet, or I was pruned) is a permission error — skipped.
export async function fetchReportsFor(uids) {
  const out = {};
  await Promise.all([...new Set(uids)].map(async uid => {
    try {
      const d = await getDoc(doc(firestore, 'studentReports', uid));
      if (d.exists()) out[uid] = { uid, ...d.data() };
    } catch (e) { /* not shared with me */ }
  }));
  return out;
}

// ── Groups and class codes (school pilot) ─────────────────────────────────
// groups/{code}: a teacher's group; the class code IS the document id. A
// student who types the code creates their own coaching link already active
// (joinGroup) — the code is the yes. Rules: the groups block and
// groupJoinOk() in firestore.rules; tests: tests/rules/groups.test.js.
// Plan: docs/plans/2026-10-16-school-groups.md.

// 6 characters, no look-alikes (Adrian, 2026-10-16): no 0/O, no 1/I. The
// rules check exactly this alphabet.
export const GROUP_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const GROUP_CODE_LEN = 6;
// ADVISORY, like MAX_STUDENTS: no rule can count. MAX_GROUP_STUDENTS bounds
// one group's roster query; MAX_GROUPS the group list.
export const MAX_GROUPS = 30;
export const MAX_GROUP_STUDENTS = 200;
export const GROUP_NAME_MAX = 40;
export const GROUP_SCHOOL_MAX = 60;

// What the student typed → the code, or '' if it cannot be one. Spaces and
// dashes are dropped and case ignored, so "k7r-m3p" works.
export function normalizeGroupCode(typed) {
  const c = String(typed || '').toUpperCase().replace(/[\s-]/g, '');
  return c.length === GROUP_CODE_LEN && [...c].every(ch => GROUP_CODE_CHARS.includes(ch)) ? c : '';
}

function newGroupCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(GROUP_CODE_LEN));
  // 256 is a multiple of 32, so `% 32` is unbiased.
  return [...bytes].map(b => GROUP_CODE_CHARS[b % GROUP_CODE_CHARS.length]).join('');
}

function groupFields(name, school) {
  const out = { name: String(name || '').trim().slice(0, GROUP_NAME_MAX) };
  const s = String(school || '').trim().slice(0, GROUP_SCHOOL_MAX);
  if (s) out.school = s;
  return out;
}

// A new open group with a fresh code. The get() first avoids a collision; a
// setDoc on somebody else's code would be refused by the rules anyway.
export async function createGroup(name, school = '') {
  const user = auth.currentUser;
  if (!user) return null;
  const fields = groupFields(name, school);
  if (!fields.name) return null;
  for (let i = 0; i < 6; i++) {
    const code = newGroupCode();
    const ref = doc(firestore, 'groups', code);
    if ((await getDoc(ref)).exists()) continue;
    await setDoc(ref, { teacherUid: user.uid, ...fields, open: true, createdAt: serverTimestamp() });
    return { id: code, teacherUid: user.uid, ...fields, open: true };
  }
  throw new Error('No free class code found');
}

export async function fetchMyGroups() {
  const user = auth.currentUser;
  if (!user) return [];
  const snap = await getDocs(query(collection(firestore, 'groups'),
    where('teacherUid', '==', user.uid), limit(MAX_GROUPS + 5)));
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  return out;
}

// school '' removes it (deleteField), so a typo can be undone.
export async function renameGroup(code, name, school = '') {
  const f = groupFields(name, school);
  if (!f.name) return false;
  await updateDoc(doc(firestore, 'groups', code), { name: f.name, school: f.school || deleteField() });
  return true;
}

// Closed = nobody new can join with the code; who is in stays in.
export async function setGroupOpen(code, open) {
  await updateDoc(doc(firestore, 'groups', code), { open: !!open });
  return true;
}

// One group's links (teacher side). Equality filters only: no composite index.
export async function fetchGroupLinks(code) {
  const user = auth.currentUser;
  if (!user || !code) return [];
  const snap = await getDocs(query(collection(firestore, 'coaching'),
    where('teacherUid', '==', user.uid), where('groupId', '==', code), limit(MAX_GROUP_STUDENTS)));
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  return out;
}

// Delete a group: every student in it is removed (their link and the homework
// I gave them, as removeStudent does), then the group. Batches of ≤ 450
// writes; the group goes last, so a failure halfway leaves the group there to
// delete again rather than students without a group.
export async function deleteGroup(code) {
  const user = auth.currentUser;
  if (!user || !code) return false;
  const links = await fetchGroupLinks(code);
  const refs = [];
  for (const l of links) {
    refs.push(doc(firestore, 'coaching', l.id));
    refs.push(...await homeworkRefs(user.uid, l.studentUid));
    refs.push(doc(firestore, 'schedules', l.id));
  }
  for (let i = 0; i < refs.length; i += 450) {
    const batch = writeBatch(firestore);
    refs.slice(i, i + 450).forEach(r => batch.delete(r));
    await batch.commit();
  }
  await deleteDoc(doc(firestore, 'groups', code));
  return true;
}

// Any signed-in user may read a group by its code. null = no such code.
export async function lookupGroup(code) {
  if (!normalizeGroupCode(code)) return null;
  const d = await getDoc(doc(firestore, 'groups', code));
  return d.exists() ? { id: d.id, ...d.data() } : null;
}

// The groups behind my links (student side, for the badge). Deleted ones are
// left out.
export async function fetchGroupsByIds(codes) {
  const out = {};
  await Promise.all([...new Set(codes)].filter(c => normalizeGroupCode(c)).map(async c => {
    try {
      const g = await lookupGroup(c);
      if (g) out[c] = g;
    } catch (e) { /* offline or gone */ }
  }));
  return out;
}

// Student side: typing the code. ONE batch — my link to that teacher becomes
// active in the group (created, or updated if one already exists: a pending
// invite, an old decline, another of that teacher's groups) AND my summary is
// rewritten naming the teacher, so the 3-teacher cap in the summary rule holds.
// Throws an Error whose .code says why, before anything is written:
// 'bad-code' | 'lookalike' | 'no-group' | 'closed' | 'own-group' | 'max-teachers'.
export async function joinGroup(typed) {
  const user = auth.currentUser;
  if (!user) return null;
  const fail = code => { const e = new Error(code); e.code = code; return e; };
  const code = normalizeGroupCode(typed);
  // Right length but a 0/O/1/I in it: say that, not "wrong length".
  if (!code) throw fail(String(typed || '').replace(/[\s-]/g, '').length === GROUP_CODE_LEN ? 'lookalike' : 'bad-code');
  const g = await lookupGroup(code);
  if (!g) throw fail('no-group');
  if (g.teacherUid === user.uid) throw fail('own-group');
  if (!g.open) throw fail('closed');
  const links = await fetchMyTeacherLinks();
  const others = activeTeacherUids(links, { drop: g.teacherUid });
  if (others.length >= MAX_TEACHERS) throw fail('max-teachers');
  const ref = doc(firestore, 'coaching', coachingIdOf(g.teacherUid, user.uid));
  const batch = writeBatch(firestore);
  if (links.some(l => l.teacherUid === g.teacherUid)) {
    batch.update(ref, { status: 'active', groupId: code, respondedAt: serverTimestamp() });
  } else {
    batch.set(ref, {
      teacherUid: g.teacherUid, studentUid: user.uid, status: 'active', groupId: code,
      createdAt: serverTimestamp(), respondedAt: serverTimestamp(),
    });
  }
  batch.set(doc(firestore, 'studentReports', user.uid), await buildStudentReport([...others, g.teacherUid]));
  await batch.commit();
  return g;
}

// ── Homework (Students stage 4) ─────────────────────────────────────
// homework/{autoId}: the teacher writes the task once; after that only the
// student's app moves it, and only done / seconds / status / completedAt.
// Guarded by the homework block in firestore.rules. Kinds:
// 'puzzles' {themes ≤ 5, minRating, maxRating, count 1–100} and 'text' {}
// (stage 4); 'chapter' {mcId, chapterId} and 'list' {puzzles: ≤ 20 packed
// strings} (stage 5). A list also carries doneIds (arrayUnion, student only).

// ADVISORY, app-side only (no rule can count): open homework per student.
export const MAX_OPEN_HOMEWORK = 10;
// kv key for {open, done}: what the student's summary sends as hwOpen/hwDone.
export const HW_COUNTS_KEY = 'hwCounts';
// A 'list' holds at most this many puzzles (enforced by the rules too).
export const MAX_LIST_PUZZLES = 20;

// A list puzzle is stored as ONE string, id|fen|moves|rating|themes — see the
// hwPzOk comment in firestore.rules: a map per puzzle cost too many rule
// expressions to fit 20. This regex is the rule's regex, so a puzzle the app
// would pack but the rules would refuse is caught here, before the write.
const PZ_RE = new RegExp('^[A-Za-z0-9_-]{1,40}[|]'
  + '[1-8pnbrqkPNBRQK/]{15,71} [wb] [-KQkq]{1,4} [-a-h1-8]{1,2} [0-9]{1,3} [0-9]{1,4}[|]'
  + '[a-h][1-8][a-h][1-8][qrbn]?( [a-h][1-8][a-h][1-8][qrbn]?){0,39}[|]'
  + '(4000|[0-3]?[0-9]{1,3})[|]'
  + '([A-Za-z0-9]{1,40}( [A-Za-z0-9]{1,40}){0,19})?$');

// A puzzle object → the stored string, or null if it cannot be stored.
export function packPuzzle(p) {
  if (!p || !Array.isArray(p.moves)) return null;
  const themes = (Array.isArray(p.themes) ? p.themes : []).filter(x => /^[A-Za-z0-9]{1,40}$/.test(x)).slice(0, 20);
  const s = [p.id, p.fen, p.moves.join(' '), Math.round(p.rating), themes.join(' ')].join('|');
  return PZ_RE.test(s) ? s : null;
}

// The stored string → a puzzle object the Puzzles board plays, or null.
export function unpackPuzzle(s) {
  if (typeof s !== 'string' || !PZ_RE.test(s)) return null;
  const [id, fen, moves, rating, themes] = s.split('|');
  return { id, fen, moves: moves.split(' '), rating: Number(rating), themes: themes ? themes.split(' ') : [] };
}

// Stage 6 — how each puzzle of a homework went, one string per ATTEMPT:
// <packed puzzle>|<1 first try, 0 not>|<seconds>. The whole puzzle is in it so
// the teacher's phone can redraw the position without loading a rating band.
// The rules match the same shape (hwResultsOk) and cap the list at these two
// numbers; past them the count still works, the detail just stops.
export const MAX_HW_RESULTS = 300;
export const MAX_HW_RESULTS_CHARS = 120000;

export function packResult(p, ok, secs) {
  const s = packPuzzle(p);
  return s ? `${s}|${ok ? 1 : 0}|${Math.max(0, Math.min(99999, Math.round(secs) || 0))}` : null;
}

// → {puzzle, ok, secs}, or null. Written by another user's phone: anything
// that is not exactly the shape is dropped, never shown.
export function unpackResult(s) {
  const m = typeof s === 'string' && /^(.*)[|]([01])[|]([0-9]{1,5})$/.exec(s);
  const puzzle = m && unpackPuzzle(m[1]);
  return puzzle ? { puzzle, ok: m[2] === '1', secs: Number(m[3]) } : null;
}

// ── Training schedules (v296) ──
// schedules/{teacherUid}_{studentUid}: the week a teacher prepared for one
// student. The teacher writes `blocks`; the student's app writes `following`,
// `followSince` and `progress` ({weekMonday: {done, total, m: {'day|blockId': min}}}).
// Rules: the schedules block in firestore.rules, tests/rules/schedules.test.js.
const schedRef = (teacherUid, studentUid) => doc(firestore, 'schedules', coachingIdOf(teacherUid, studentUid));
const schedOut = d => (d.exists() ? { id: d.id, ...d.data() } : null);

// Teacher side: mine for this student, or null.
export async function fetchScheduleFor(studentUid) {
  const user = auth.currentUser;
  if (!user || !studentUid) return null;
  return schedOut(await getDoc(schedRef(user.uid, studentUid)));
}

// Teacher side: create, or replace the week of, the schedule for one student.
// A new one starts not followed; an existing one keeps the student's fields.
export async function saveScheduleFor(studentUid, blocks, teacherName) {
  const user = auth.currentUser;
  if (!user || !studentUid) return false;
  const ref = schedRef(user.uid, studentUid);
  const name = String(teacherName || '').slice(0, 60);
  if ((await getDoc(ref)).exists()) {
    await updateDoc(ref, { blocks, teacherName: name, updatedAt: serverTimestamp() });
  } else {
    await setDoc(ref, { teacherUid: user.uid, studentUid, teacherName: name, blocks,
      updatedAt: serverTimestamp(), following: false, progress: {} });
  }
  return true;
}

export async function deleteScheduleFor(studentUid) {
  const user = auth.currentUser;
  if (!user || !studentUid) return false;
  await deleteDoc(schedRef(user.uid, studentUid));
  return true;
}

// Teacher side: every schedule I gave → {studentUid: {following, progress}}
// (one query; the Class list shows each student's % of this week).
export async function fetchSchedulesIGave() {
  const user = auth.currentUser;
  if (!user) return {};
  const snap = await getDocs(query(collection(firestore, 'schedules'), where('teacherUid', '==', user.uid), limit(300)));
  const out = {};
  snap.forEach(d => { const x = d.data(); out[x.studentUid] = { following: !!x.following, progress: x.progress || {}, blocks: x.blocks || {} }; });
  return out;
}

// Student side: every schedule my teachers prepared for me.
export async function fetchMySchedules() {
  const user = auth.currentUser;
  if (!user) return [];
  const snap = await getDocs(query(collection(firestore, 'schedules'), where('studentUid', '==', user.uid), limit(20)));
  return snap.docs.map(schedOut);
}

// Student side: follow it (or stop), and report this week's progress. Only
// the fields given are written; `progress` replaces the map (≤ 6 weeks).
export async function saveMySchedule(teacherUid, { following, followSince, progress }) {
  const user = auth.currentUser;
  if (!user || !teacherUid) return false;
  const data = { progressAt: serverTimestamp() };
  if (following != null) data.following = !!following;
  if (followSince) data.followSince = followSince;
  if (progress) data.progress = progress;
  await updateDoc(schedRef(teacherUid, user.uid), data);
  return true;
}

// Refs of every homework `teacherUid` gave `studentUid`. Both fields are
// constrained, so either side may run it (the read rule uses .get(field, '')).
async function homeworkRefs(teacherUid, studentUid) {
  const snap = await getDocs(query(collection(firestore, 'homework'),
    where('teacherUid', '==', teacherUid), where('studentUid', '==', studentUid), limit(100)));
  return snap.docs.map(d => d.ref);
}

async function deleteHomeworkBetween(teacherUid, studentUid) {
  const refs = await homeworkRefs(teacherUid, studentUid);
  const batch = writeBatch(firestore);
  refs.forEach(r => batch.delete(r));
  batch.delete(doc(firestore, 'schedules', coachingIdOf(teacherUid, studentUid)));
  await batch.commit();
}

// Teacher side. The rule refuses it unless the link is ACTIVE right now.
// Everything starts at zero; createdAt is the server's clock.
export async function assignHomework(studentUid, task) {
  const user = auth.currentUser;
  if (!user || !studentUid) return null;
  const ref = await addDoc(collection(firestore, 'homework'), homeworkData(user.uid, studentUid, task));
  return ref.id;
}

// ── Homework to a whole group (school pilot, session 2) ──
// Plan: docs/plans/2026-10-16-school-groups.md, "Session 2". No rule of its
// own: one ordinary homework doc per student. Each create's rule reads its
// coaching link and a batch may make 20 reads, so 8 per batch (measured: 20
// fit, 18 for a chapter; tests/rules/group-homework.test.js pins 8).
export const GROUP_HW_BATCH = 8;

function homeworkData(teacherUid, studentUid, { kind, title, note, params, dueDate }) {
  const data = {
    teacherUid, studentUid, kind,
    title: String(title).slice(0, 80), params,
    status: 'open', done: 0, seconds: 0, createdAt: serverTimestamp(),
  };
  if (note) data.note = String(note).slice(0, 500);
  if (dueDate) data.dueDate = dueDate;
  return data;
}

// How many open homework I gave each of these students: one count() each
// (1 read, nothing downloaded). A failed count is left out = not known.
export async function countOpenHomework(uids) {
  const user = auth.currentUser;
  const out = {};
  if (!user) return out;
  await Promise.all([...new Set(uids)].map(async uid => {
    try {
      const snap = await getCountFromServer(query(collection(firestore, 'homework'),
        where('teacherUid', '==', user.uid), where('studentUid', '==', uid), where('status', '==', 'open')));
      out[uid] = snap.data().count;
    } catch (e) { /* offline, or not mine to count */ }
  }));
  return out;
}

// The same task to every uid, GROUP_HW_BATCH per batch. A refused batch (one
// link no longer active refuses all of it) is retried one by one, so only
// the real failures come back. onProgress(done, total) after each step.
export async function assignHomeworkToMany(uids, task, onProgress = () => {}) {
  const user = auth.currentUser;
  const sent = [], failed = [];
  if (!user) return { sent, failed: [...uids] };
  const col = collection(firestore, 'homework');
  for (let i = 0; i < uids.length; i += GROUP_HW_BATCH) {
    const part = uids.slice(i, i + GROUP_HW_BATCH);
    try {
      const batch = writeBatch(firestore);
      for (const uid of part) batch.set(doc(col), homeworkData(user.uid, uid, task));
      await batch.commit();
      sent.push(...part);
    } catch (e) {
      for (const uid of part) {
        try { await addDoc(col, homeworkData(user.uid, uid, task)); sent.push(uid); }
        catch (e2) { failed.push(uid); }
      }
    }
    onProgress(sent.length + failed.length, uids.length);
  }
  return { sent, failed };
}

// Grade table: homework of MINE finished in the last 7 days, counted per
// student. One query on the (teacherUid, completedAt) index that
// fetchFinishedHomework already uses; every group shares it.
export const WEEK_MS = 7 * 24 * 3600 * 1000;
export async function countDoneThisWeek() {
  const user = auth.currentUser;
  const out = {};
  if (!user) return out;
  const snap = await getDocs(query(collection(firestore, 'homework'),
    where('teacherUid', '==', user.uid), where('completedAt', '>', new Date(Date.now() - WEEK_MS)),
    orderBy('completedAt'), limit(1000)));
  snap.forEach(d => { const s = d.data().studentUid; out[s] = (out[s] || 0) + 1; });
  return out;
}

function hwList(snap) {
  const out = [];
  snap.forEach(d => out.push({ id: d.id, ...d.data() }));
  return out;
}

// Teacher side: what I gave one student. Fetched when the student page opens,
// so the roster itself costs no homework reads.
export async function fetchHomeworkFor(studentUid) {
  const user = auth.currentUser;
  if (!user || !studentUid) return [];
  return hwList(await getDocs(query(collection(firestore, 'homework'),
    where('teacherUid', '==', user.uid), where('studentUid', '==', studentUid), limit(100))));
}

// Teacher side, stage 6: homework of MINE finished after `sinceMs` — how a
// teacher is told at all on the free plan (no push). One query: 1 read when
// nothing is new, else 1 per finished homework. Only a finished homework has
// completedAt, so the range filter is also the "status == done" filter. Needs
// the (teacherUid, completedAt) index in firestore.indexes.json. `doneMs` is
// added because a Timestamp loses its methods (and its milliseconds, if read
// as seconds) once cached.
export async function fetchFinishedHomework(sinceMs) {
  const user = auth.currentUser;
  if (!user) return [];
  const snap = await getDocs(query(collection(firestore, 'homework'),
    where('teacherUid', '==', user.uid), where('completedAt', '>', new Date(sinceMs)),
    orderBy('completedAt'), limit(20)));
  const out = [];
  snap.forEach(d => {
    const data = d.data();
    const at = data.completedAt;
    out.push({ id: d.id, ...data, doneMs: at && typeof at.toMillis === 'function' ? at.toMillis() : 0 });
  });
  return out;
}

// Student side: everything assigned to me, by every teacher.
export async function fetchMyHomework() {
  const user = auth.currentUser;
  if (!user) return [];
  return hwList(await getDocs(query(collection(firestore, 'homework'),
    where('studentUid', '==', user.uid), limit(100))));
}

// Teacher side. The teacher never edits a task — delete and assign again.
export async function deleteHomework(hwId) {
  if (!auth.currentUser || !hwId) return false;
  await deleteDoc(doc(firestore, 'homework', hwId));
  return true;
}

// Student side: one bundled save. increment(), never an absolute number, so a
// second phone adds its own puzzles instead of overwriting (the rules only let
// the counters go up). `finish` stamps status 'done' + completedAt from the
// server; the rules accept that only once the target is reached.
export const MAX_HW_GAME_CHARS = 4800;   // a 'position' game's moves: 800 plies of UCI

export async function saveHomeworkProgress(hwId, { addDone = 0, addSeconds = 0, finish = false, addIds = [], addResults = [], addTries = 0, mistakes = null, game = null } = {}) {
  if (!auth.currentUser || !hwId) return false;
  const patch = {};
  if (addDone > 0) patch.done = increment(Math.round(addDone));
  // A list's solved puzzle ids. arrayUnion, so two phones merge.
  if (addIds.length) patch.doneIds = arrayUnion(...addIds);
  if (addSeconds > 0) patch.seconds = increment(Math.round(addSeconds));
  if (finish) { patch.status = 'done'; patch.completedAt = serverTimestamp(); }
  // Per-puzzle results (stage 6), arrayUnion for the same reason.
  if (addResults.length) patch.results = arrayUnion(...addResults);
  // An endgame's detail: practices started, and the wrong moves of the one
  // that solved it (the rules take `mistakes` only on the finishing write).
  if (addTries > 0) patch.tries = increment(Math.round(addTries));
  if (finish && Number.isInteger(mistakes)) patch.mistakes = Math.max(0, Math.min(999, mistakes));
  // A 'position' homework's game: how it ended and its moves. Not optional
  // detail: the rules finish a position only WITH it, so it is never dropped.
  if (finish && game) patch.game = { outcome: game.outcome, end: game.end, moves: String(game.moves).length <= MAX_HW_GAME_CHARS ? String(game.moves) : '' };
  if (!Object.keys(patch).length) return false;
  const ref = doc(firestore, 'homework', hwId);
  try {
    await updateDoc(ref, patch);
  } catch (e) {
    // The detail is optional, the count is not. If the write was refused with
    // results or an endgame's tries in it (a second phone filled the cap, or
    // those rules are not deployed yet), send the same bundle again without
    // them.
    if (!patch.results && !patch.tries && !('mistakes' in patch)) throw e;
    delete patch.results;
    delete patch.tries;
    delete patch.mistakes;
    if (!Object.keys(patch).length) throw e;
    await updateDoc(ref, patch);
  }
  return true;
}

// A username this account already has in its own public leaderboard entry
// (only the account can write it, so it is the account's own name). Null when
// there is none, which is the only time to ask. Not this phone's stored name:
// that can be a different account's (checked in tools/emu-verify-username.mjs).
async function knownUsername(uid) {
  try {
    const pub = await getDoc(doc(firestore, 'leaderboard', uid));
    const v = pub.exists() ? pub.data().username : null;
    return typeof v === 'string' && v.trim() ? v.trim() : null;
  } catch (e) { console.warn('Leaderboard name not read', e); return null; }
}

async function pullOrBootstrap(uid) {
  const ref = doc(firestore, 'users', uid);
  const snap = await getDoc(ref);
  suppressSync = true;
  try {
    if (snap.exists()) {
      const remote = snap.data();
      // The streak is merged, not replaced: see mergeStreak in js/streak-rules.js.
      const streak = mergeStreak(
        { count: await db.kvGet('streakCount', 0), lastDate: await db.kvGet('streakLastDate', null), best: await db.kvGet('bestStreak', 0) },
        { count: remote.streakCount, lastDate: remote.streakLastDate, best: remote.bestStreak });
      for (const key of SYNCED_KEYS) {
        if (DAY_MAP_KEYS.includes(key) || STREAK_KEYS.includes(key) || LIST_MERGE_KEYS.includes(key)) continue;
        if (remote[key] !== undefined) await db.kvSet(key, remote[key]);
      }
      await db.kvSet('streakCount', streak.count);
      if (streak.lastDate) await db.kvSet('streakLastDate', streak.lastDate);
      await db.kvSet('bestStreak', streak.best);
      // This phone is ahead of the account: put the account right. Not awaited
      // (a write waits forever while offline).
      if (streak.push) {
        setDoc(ref, { streakCount: streak.count, bestStreak: streak.best, ...(streak.lastDate ? { streakLastDate: streak.lastDate } : {}) }, { merge: true })
          .catch(e => console.error('Firestore sync failed for the streak', e));
      }
      for (const key of DAY_MAP_KEYS) {
        const local = await db.kvGet(key, null);
        accountDayMaps[key] = mergeSolved(remote[key], null);
        if (local !== null || remote[key] !== undefined) await db.kvSet(key, mergeSolved(local, remote[key]));
        // What this phone solved that the account has not seen (offline, or
        // before signing in). Not awaited: a write waits forever while offline.
        const owed = solvedNewer(local, remote[key]);
        if (Object.keys(owed).length) {
          accountDayMaps[key] = mergeSolved(accountDayMaps[key], owed);
          setDoc(ref, { [key]: owed }, { merge: true }).catch(e => console.error('Firestore sync failed for', key, e));
        }
      }
      for (const key of LIST_MERGE_KEYS) {
        const local = await db.kvGet(key, null);
        const merged = mergeHistory(local, remote[key]);
        accountLists[key] = mergeHistory(remote[key], null);
        if (merged.length) await db.kvSet(key, merged);
        // Not awaited (a write waits forever while offline).
        const long = Array.isArray(remote[key]) && remote[key].length > EGH_MAX + 100;
        const owed = newerEntries(local, remote[key]);
        if (long) {
          accountLists[key] = merged;
          setDoc(ref, { [key]: merged }, { merge: true }).catch(e => console.error('Firestore sync failed for', key, e));
        } else if (owed.length) {
          accountLists[key] = mergeHistory(accountLists[key], owed);
          setDoc(ref, { [key]: arrayUnion(...owed) }, { merge: true }).catch(e => console.error('Firestore sync failed for', key, e));
        }
      }
      await pullGrow(uid, remote);
      // The username is the gate. It arrived with Friends, so every
      // account created before it has a firstName and no username — and those
      // accounts passed a firstName-only gate forever, were never asked, and
      // updatePublicLeaderboardDoc() below deletes usernameLower for them.
      // The result is an account that is visible everywhere except friend
      // search, which is the one place it needs to be found. A Google sign-in
      // never sets a username either: the provider supplies a display name and
      // nothing else, so it lands in exactly the same hole.
      // Only the username: a real name is optional since the school pilot,
      // so an account without one must not be asked again on every open.
      // Never ask for a name the account already has (2026-10-28: Adrian's
      // account was asked on a new phone, and the new answer replaced the old
      // name everywhere). If this document has none, the account's public
      // leaderboard entry or this phone may still hold it: put it back
      // instead of asking.
      const name = remote.username || await knownUsername(uid);
      if (name && !remote.username) {
        await db.kvSet('username', name);
        if (!remote.profileName) await db.kvSet('profileName', name);
        setDoc(ref, { username: name, ...(remote.profileName ? {} : { profileName: name }) }, { merge: true })
          .catch(e => console.error('Username repair failed', e));
      }
      Auth.needsProfileCompletion = !name;
    } else {
      const local = {};
      for (const key of SYNCED_KEYS) {
        const v = await db.kvGet(key, null);
        if (v !== null) local[key] = v;
      }
      if (!local.username) {
        const name = await knownUsername(uid);
        if (name) { local.username = name; local.profileName ??= name; await db.kvSet('username', name); }
      }
      for (const key of LIST_MERGE_KEYS) if (local[key]) local[key] = mergeHistory(local[key], null);
      await setDoc(ref, local, { merge: true });
      for (const key of DAY_MAP_KEYS) accountDayMaps[key] = mergeSolved(local[key], null);
      for (const key of LIST_MERGE_KEYS) accountLists[key] = mergeHistory(local[key], null);
      await pullGrow(uid, {});
      Auth.needsProfileCompletion = !local.username;
    }
  } finally {
    suppressSync = false;
  }
  updatePublicLeaderboardDoc(uid).catch(e => console.error('Leaderboard publish failed', e));
}

// ───────── Daily streak reminder (Web Push) ─────────
// Spec: docs/superpowers/specs/2026-10-08-daily-streak-reminder-design.md
// One document per subscribed device under users/{uid}/pushSubs. The hourly job
// (tools/reminder/) reads these and the four fields below; it writes nothing.
const pushSubsCol = uid => collection(firestore, 'users', uid, 'pushSubs');

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// The id a subscription is stored under: the SHA-256 of its endpoint.
export const pushSubIdOf = sub => sha256Hex(sub.endpoint);

// The four fields go in ONE write so the job never sees a switch that is on
// with no hour. merge:true merges INTO notifPrefs, leaving its other keys alone.
export async function saveReminderPrefs({ remindHourLocal, notifyHourUtc, timeZone, daily }) {
  const user = auth.currentUser;
  if (!user) return;
  await setDoc(doc(firestore, 'users', user.uid),
    { remindHourLocal, notifyHourUtc, timeZone, notifPrefs: { daily } }, { merge: true });
}

// Stores this device's subscription; returns its document id.
// serverTimestamp(), never Date.now(): the rule is `createdAt == request.time`.
export async function savePushSub(sub, platform, lang) {
  const user = auth.currentUser;
  if (!user) return null;
  const j = sub.toJSON();
  const id = await sha256Hex(j.endpoint);
  await setDoc(doc(pushSubsCol(user.uid), id), {
    endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth,
    createdAt: serverTimestamp(), platform, lang,
  });
  return id;
}

export async function deletePushSub(id) {
  const user = auth.currentUser;
  if (!user || !id) return;
  await deleteDoc(doc(pushSubsCol(user.uid), id));
}

// Keeps the `keep` newest subscriptions and deletes the rest. Returns how many
// remain. This is the only clean-up there is: the job cannot delete.
export async function prunePushSubs(keep = 5) {
  const user = auth.currentUser;
  if (!user) return 0;
  const snap = await getDocs(query(pushSubsCol(user.uid), orderBy('createdAt', 'desc')));
  const extra = snap.docs.slice(keep);
  await Promise.all(extra.map(d => deleteDoc(d.ref)));
  return snap.docs.length - extra.length;
}

// Sign-out and account deletion: stop this device receiving the account's
// reminders. Every step is best-effort — it runs right before the login goes
// away and must never block that. A Firestore delete waits forever while
// offline, so it gets a few seconds and no more.
export async function dropThisDevicePush() {
  try {
    const id = await db.kvGet('pushSubId', null);
    if (id) await Promise.race([deletePushSub(id), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
  } catch (e) { console.warn('[remind] delete', e); }
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (e) { console.warn('[remind] unsubscribe', e); }
  await db.kvSet('pushSubId', null);
  await db.kvSet('remindOn', false);
}

onAuthStateChanged(auth, async (user) => {
  for (const k of Object.keys(accountGrow)) delete accountGrow[k];   // another account's numbers
  Auth.user = user;
  Auth.known = true;
  if (user) {
    try { await pullOrBootstrap(user.uid); } catch (e) { console.error('Firestore pull failed', e); }
    try { await checkMyUsername(); } catch (e) { console.error('[username] check', e); }
    adoptWidget().catch(e => console.error('Widget link failed', e));
  }
  Auth.settled = true;
  Auth._notify();
});

// v285: why someone is deleting their account (the second of the three steps,
// js/app.js Profile.deleteAccountFlow). Sent just before the deletion, with no
// uid: a reason from this list, an optional note, the language. The rules
// (/deletionFeedback) let nobody read it back from the app.
export const DELETION_REASONS = ['not_using', 'other_app', 'problems', 'privacy', 'notifications', 'other'];
export async function sendDeletionFeedback({ reason, note = '', lang = 'es' } = {}) {
  if (!auth.currentUser || !DELETION_REASONS.includes(reason)) return;
  const data = { reason, lang: lang === 'en' ? 'en' : 'es', createdAt: serverTimestamp() };
  if (note) data.note = String(note).slice(0, 500);
  await addDoc(collection(firestore, 'deletionFeedback'), data);
}
