// Students — stages 2–4 of docs/plans/2026-09-29-students.md. One screen, two
// sections: "My teachers" (invites to answer, teachers to end) and "My
// students" (invite a friend, roster cards, withdraw / remove). Also the gold
// dot on the drawer, and WHEN the student's summary is published: on accept
// (acceptTeacher writes it in the same batch), on app open when I have a
// teacher, then at most once per 15 minutes of practice. Stage 4 adds homework:
// my cards with Start / Mark done, the counting behind Puzzles homework mode,
// and on the student page the teacher's list + the Assign sheet.
//
// All the Firestore work is in js/firebase.js (stage 1) and guarded by the
// "Students" block in firestore.rules. Nothing here decides who may see what —
// the rules do. Everything that arrives from Firestore is another user's text,
// so it goes through esc() before it reaches innerHTML, as in js/friends.js.
//
// Imports from js/app.js (cycle) — every app.js binding used here is touched
// inside a function only, never at module top level.
import { emojiHtml } from './name-emoji.js';
import { Fav } from './favorites.js';
import { t, getLang } from './i18n.js';
import { avatarHtml } from './avatars.js';
import * as db from './db.js';
import {
  Auth, MAX_STUDENTS, MAX_TEACHERS, inviteStudent, withdrawInvite, removeStudent,
  fetchMyStudentLinks, fetchMyTeacherLinks, acceptTeacher, declineTeacher,
  endCoaching, publishStudentReport, fetchStudentReports, fetchLeaderboardByUids,
  previewStudentReport,
  MAX_OPEN_HOMEWORK, HW_COUNTS_KEY, assignHomework, fetchHomeworkFor, fetchMyHomework,
  deleteHomework, saveHomeworkProgress,
  fetchFinishedHomework, packResult, unpackResult, MAX_HW_RESULTS, MAX_HW_RESULTS_CHARS,
  MAX_LIST_PUZZLES, packPuzzle, unpackPuzzle, ensureViewer, fetchMyMasterclasses, fetchChapters,
  MAX_MEMBERS as MAX_MEMBERS_MC, MAX_HW_GAME_CHARS,
  // School pilot: groups with a class code (plan 2026-10-16-school-groups).
  MAX_GROUPS, MAX_GROUP_STUDENTS, GROUP_NAME_MAX, GROUP_SCHOOL_MAX, GROUP_CODE_LEN,
  createGroup, fetchMyGroups, renameGroup, setGroupOpen, deleteGroup, fetchGroupLinks,
  fetchReportsFor, joinGroup, fetchGroupsByIds,
  // Session 2: homework to the whole group, the grade table.
  countOpenHomework, assignHomeworkToMany, countDoneThisWeek, WEEK_MS,
  // v296: training schedules.
  fetchSchedulesIGave,
} from './firebase.js';
import { TeacherSchedule } from './teacher-schedule-ui.js';
import { WeekPlan } from './week-plan-ui.js';
import { cleanSchedule, weekStart, dayMinutes } from './week-plan.js';
import { dayStr } from './review-schedule.js';
import {
  $, esc, toast, modal, sheet, askConfirm, showScreen, activeScreen, shareCanvas,
  paintCapCounter, openAuthModal, openEloHistoryModal, segInit, segValue, buildLevelSeg,
  Puzzles, PuzzleLog, Endgame, Play, Setup, Blind,
} from './app.js';
// v273: a teacher's own problems — from a base, played normal / blind /
// sealed, never rated, the engine allowed to answer another good line.
import { gameToPuzzle, isCustom, HW_MODES, MAX_ENGINE_MOVES } from './custom-puzzles.js';
import { CalcUI } from './calc-ui.js';
import { miniBoardHtml } from './board.js';
// An endgame homework names ONE study of the Learn tab by its id.
import { ENDGAMES, ENDGAME_CATEGORIES } from './endgames-data.js';
import { TRACKED_THEMES } from './puzzles.js';
import { Activity, AREAS, sumActive, daysAgo } from './activity.js';
// friends.js does not import this file, and app.js imports it first, so this is
// a plain edge. The invite picker reads Friends.friends — the list the Friends
// tab already fills — rather than running a query of its own.
import { Friends } from './friends.js';
// Stage 5: a chapter homework opens through the Masterclass screen. The
// cycle (masterclass.js imports this file for the "reached the end" call) is
// safe for the same reason as app.js: both sides touch it inside functions.
import { Masterclass } from './masterclass.js';
// Simul: the cards under "My teachers" and the entry under "My students" are
// drawn there; this file only says when the lists changed. A cycle, safe for
// the same reason.
import { SimulUI } from './simul-ui.js';

// Local kv key. Holds the last lists fetched, so the screen can draw offline,
// and doubles as the "has a teacher / has students" flag: a user with no
// links costs no reads at boot. It is keyed to the uid, and sign-out wipes the
// whole kv store anyway (Auth.signOut → db.clearSyncedProfileData).
const CACHE_KEY = 'studentsCache';
// [{name, school}] of the groups I joined with a class code, for the Profile
// badge (js/app.js renderAccount reads it by this same literal key).
export const BADGES_KEY = 'groupBadges';
// Somebody with no links is still asked once in a while whether an invite has
// arrived, so the gold dot can appear without them opening the screen first.
// One query (1 read when empty) per 6 hours, not per boot.
const INVITE_CHECK_MS = 6 * 3600 * 1000;
// Plan: "at most every 15 minutes of practice". A second of practice is one
// js/activity.js counts (on screen, touched in the last 2 minutes, in a
// practice area) — one idle detector for the whole app.
const PUBLISH_EVERY_S = 15 * 60;
const TICK_S = 30;
// Student page: bars for the last 14 days, area totals over the 30 the
// summary carries, the 8 weakest themes before "Show all".
const BAR_DAYS = 14;
const THEMES_SHOWN = 8;
// A theme is a weak spot when it is rated this far under the student's OWN
// puzzle rating — at most WEAK_MAX per student, the lowest ones. The Students
// tab's "hardest topics" block counts students per weak theme and shows the
// HARD_SHOWN themes that the most students share (two students at least).
const WEAK_GAP = 75;
const WEAK_MAX = 3;
const HARD_SHOWN = 5;
// Homework (stage 4). Progress is saved in bundles (plan 3.2): every 5 counted
// puzzles, when leaving Puzzles (or the chapter) or the app, on Exit and on
// completion.
const HW_SAVE_EVERY = 5;
// Stage 6: a teacher is told about finished homework by ONE query at app open
// and again when coming back to the app after this long (the installed app
// can stay alive for days). 1 read when nothing is new. The very first check
// on a phone looks back this many days, not through everything ever finished.
const FIN_CHECK_MS = 15 * 60 * 1000;
const FIN_FIRST_DAYS = 14;
// Assign sheet: the student's weakest themes shown first, the rest behind
// "More themes".
const HW_THEMES_SHOWN = 12;
// How a 'position' game can end (no clock, so no timeout): js/history.js's
// endReasonOf names, and the same list as the homework rule's.
const POSITION_ENDS = ['checkmate', 'resign', 'stalemate', 'repetition', 'insufficient', 'fiftyMove', 'draw'];

// Firestore Timestamps do not survive IndexedDB with their methods, and the
// screen only needs milliseconds. JSON turns them into {seconds, nanoseconds}.
const tsMs = v => typeof v === 'number' ? v
  : (v && typeof v.toMillis === 'function') ? v.toMillis()
  : (v && typeof v.seconds === 'number') ? v.seconds * 1000 : 0;
const plain = v => JSON.parse(JSON.stringify(v ?? null));

// The board is on the last move of the MAIN line: no move after it, and every
// move from the start is the first choice (children[0]). A variation's end
// does not count, and neither does the empty start of a game with no moves.
function atMainLineEnd(tree) {
  let n = tree.current;
  if (!n || !n.parent || n.children.length) return false;
  for (; n.parent; n = n.parent) if (n.parent.children[0] !== n) return false;
  return true;
}

// v354: the drawings on the four kinds of homework (gold, from currentColor).
const SVG = d => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const HW_KIND_ICON = {
  puzzles: SVG('<path d="M9 3h3v2.5a1.5 1.5 0 0 0 3 0V3h6v6h-2.5a1.5 1.5 0 0 0 0 3H21v9h-6v-2.5a1.5 1.5 0 0 0-3 0V21H3v-9h2.5a1.5 1.5 0 0 0 0-3H3V3z"/>'),
  chapter: SVG('<path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5v-15zM4 19.5A1.5 1.5 0 0 0 5.5 21H20M8 7h8M8 11h6"/>'),
  endgame: SVG('<path d="M12 3v3M10.5 4.5h3M8 21h8M9 21l1-8M15 21l-1-8M7.5 13h9M9 13c-2-1.5-2.5-4 0-5.5 1-.6 2-.5 3 .3 1-.8 2-.9 3-.3 2.5 1.5 2 4 0 5.5"/>'),
  position: SVG('<path d="M4 4h16v16H4zM4 9.33h16M4 14.67h16M9.33 4v16M14.67 4v16"/>'),
  // v362: an open book
  opening: SVG('<path d="M12 6.5C10 5 7 4.5 3 5v13c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5zM12 6.5v13"/>'),
};

export const Students = {
  asTeacher: [],      // coaching links where I am the teacher
  asStudent: [],      // coaching links where I am the student
  reports: {},        // studentUid → summary (only students who accepted me)
  people: {},         // uid → public leaderboard row, for names without a summary
  loaded: false,      // lists have arrived at least once (fetched or cached)
  failed: false,      // the last fetch failed
  cachedAt: 0,        // when the lists on screen were fetched
  uid: null,          // whose lists these are
  bootChecked: null,  // uid the boot check already ran for
  practiceS: 0,
  publishing: false,
  homework: [],       // homework assigned to me (student side), all teachers
  hwSeen: [],         // ids of open homework I have already seen (the gold dot)
  doneSeen: {},       // studentUid → hwDone the last time I opened their page
  hwGiven: {},        // studentUid → the homework I gave them, as last fetched
  hwRun: null,        // {id, kind, addDone, addSec, addIds, counted:Set, timer, …} while one runs
  // Stage 5, teacher side: puzzles picked from my puzzle log for one student,
  // kept on this phone until I send them as ONE list homework (Adrian's
  // choice: collect, then send). studentUid → [packed puzzle strings].
  hwDraft: {},
  // uid → the position (FEN) I set up for that student's next 'position'
  // homework. This visit only: the sheet shows it until it is sent.
  hwPos: {},
  // uid → what I had typed and chosen in the sheet when I left for the board
  // editor ({title, note, due, color, level, turn}). Memory only: the sheet
  // puts it back once on the way in (assignSheet), and that is the end of it.
  hwForm: {},
  hwGone: new Set(),  // chapter homework whose class/chapter is gone (plan 3.6)
  // Stage 6, teacher side: homework students finished that I have not opened
  // yet — [{id, studentUid, title, kind, doneMs, seen}], the strip on top of
  // the screen. `seen` = the strip has been on screen (the gold dot goes out;
  // the line stays until it is opened or cleared).
  finNew: [],
  finSeenAt: 0,       // completedAt (ms) of the newest finished homework fetched
  finCheckAt: 0,      // when the check last ran (memory only)
  // School pilot. Teacher: my groups, and which roster is on screen — ''
  // is "Individual" (friends I invited), otherwise a group code. Only ONE
  // roster is loaded at a time, so asTeacher/reports hold just that one:
  // a school group can be hundreds of students.
  groups: [],
  groupSel: '',
  // Student: code → group, for the groups my links point at (the badge).
  myGroups: {},

  init() {
    $('stu-invite').onclick = () => this.invite();
    $('stu-join').onclick = () => this.joinSheet();
    // v271 (design A): the Aprendo / Enseño switch, a roster's way back, and
    // the Masterclass list that moved here from Bases (Bases keeps a link).
    for (const b of document.querySelectorAll('#cls-seg button')) b.onclick = () => this.setSide(b.dataset.side);
    db.kvGet('classSide', null).then(v => { if (v === 'learn' || v === 'teach') this.side ??= v; });
    $('cls-back').onclick = () => { this.view = 'home'; this.render(); $('cls-teach').scrollIntoView?.({ block: 'start' }); };
    $('cls-invite').onclick = () => this.invite();
    $('cls-mc-go').onclick = () => $('cls-mc').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('base-mc-go').onclick = () => { showScreen('students'); $('cls-mc').scrollIntoView({ block: 'start' }); };
    $('stu-signin').onclick = () => openAuthModal();
    $('stu-refresh').onclick = () => this.load();
    Auth.onChange(() => this.onAuth());
    for (const ev of ['online', 'offline']) {
      window.addEventListener(ev, () => {
        if (ev === 'online') { this.bootCheck(); this.checkFinished(); }
        if (activeScreen !== 'students') return;
        if (ev === 'online') this.load(); else this.render();
      });
    }
    setInterval(() => this.tick(), TICK_S * 1000);
    // A swipe-away must not lose the running homework's last bundle.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.hwSave();
      else this.checkFinished();
    });
    window.addEventListener('pagehide', () => this.hwSave());
  },

  // Called by showScreen('students'). The Masterclass list lives here since
  // v271, so it is fetched here (it used to be on entering Bases).
  onEnter() {
    this.render();
    this.load();
    Masterclass.openList();
  },

  // ── v271: the two sides of the Clase tab ──
  // `side` is the player's choice (kv classSide), null until they make one;
  // then a teacher (students, groups or a class of their own) starts on
  // Enseño, everybody else on Aprendo. `view` is Enseño's page: 'home' (the
  // panel) or 'roster' (one group, or Individual).
  side: null,
  view: 'home',
  sideNow() {
    if (this.side) return this.side;
    const teaches = this.asTeacher.length || this.groups.length || Masterclass.owned?.().length;
    return teaches ? 'teach' : 'learn';
  },
  setSide(side) {
    this.side = side;
    db.kvSet('classSide', side);
    this.render();
  },
  openRoster(code) {
    this.view = 'roster';
    if (code !== this.groupSel) this.selectGroup(code); else this.render();
    $('screen-students').scrollIntoView?.({ block: 'start' });
  },

  // The teacher's numbers: what is waiting to be reviewed, the groups, and
  // the Masterclasses I own (blank until their list has come back).
  renderStats() {
    const mc = Masterclass.classesLoaded && !Masterclass.loadFailed ? Masterclass.owned().length : null;
    const tile = (n, key, alert = false) =>
      `<div class="cls-stat${alert ? ' alert' : ''}"><b>${n == null ? '—' : n}</b><span>${esc(t(key))}</span></div>`;
    $('cls-stats').innerHTML = tile(this.finNew.length, 'cls_stat_review', this.finNew.length > 0) +
      tile(this.groups.length, 'cls_stat_groups') + tile(mc, 'cls_stat_mc');
  },

  // A different account (or none) means none of the lists in memory are ours.
  async onAuth() {
    const uid = Auth.user ? Auth.user.uid : null;
    if (uid === this.uid) return;
    this.uid = uid;
    this.asTeacher = []; this.asStudent = []; this.reports = {}; this.people = {};
    this.homework = []; this.hwSeen = []; this.doneSeen = {}; this.hwGiven = {};
    this.hwDraft = {}; this.hwPos = {}; this.hwForm = {}; this.hwGone = new Set();
    this.finNew = []; this.finSeenAt = 0; this.finCheckAt = 0;
    this.groups = []; this.groupSel = ''; this.myGroups = {}; this.scheds = {};
    if (this.hwRun) this.hwDrop();
    this.loaded = false; this.failed = false; this.cachedAt = 0; this.practiceS = 0;
    if (uid) await this.readCache();
    this.paintDot();
    if (activeScreen === 'students') { this.render(); this.load(); }
    this.bootCheck();
    this.checkFinished();
  },

  async readCache() {
    const c = await db.kvGet(CACHE_KEY, null);
    if (!c || c.uid !== this.uid) return null;
    this.asTeacher = c.asTeacher || [];
    this.asStudent = c.asStudent || [];
    this.reports = c.reports || {};
    this.people = c.people || {};
    this.homework = c.homework || [];
    this.hwSeen = c.hwSeen || [];
    this.doneSeen = c.doneSeen || {};
    this.hwGiven = c.hwGiven || {};
    this.hwDraft = c.hwDraft || {};
    this.finNew = c.finNew || [];
    this.finSeenAt = c.finSeenAt || 0;
    this.groups = c.groups || [];
    this.groupSel = c.groupSel || '';
    this.myGroups = c.myGroups || {};
    this.cachedAt = c.at || 0;
    this.loaded = true;
    return c;
  },

  async writeCache(extra = {}) {
    if (!this.uid) return;
    const prev = await db.kvGet(CACHE_KEY, null);
    await db.kvSet(CACHE_KEY, plain({
      uid: this.uid, at: this.cachedAt,
      asTeacher: this.asTeacher, asStudent: this.asStudent,
      reports: this.reports, people: this.people,
      homework: this.homework, hwSeen: this.hwSeen, doneSeen: this.doneSeen,
      hwGiven: this.hwGiven, hwDraft: this.hwDraft,
      finNew: this.finNew, finSeenAt: this.finSeenAt,
      groups: this.groups, groupSel: this.groupSel, myGroups: this.myGroups,
      inviteCheckAt: (prev && prev.uid === this.uid && prev.inviteCheckAt) || 0,
      ...extra,
    }));
  },

  hasTeacher() { return this.asStudent.some(l => l.status === 'active'); },
  hasStudents() { return !!this.uid && this.asTeacher.some(l => l.status === 'active'); },
  // I teach at all: a student on screen, or a group (whose roster may not be
  // the one loaded). The finished-homework check runs for either.
  teaches() { return this.hasStudents() || (!!this.uid && this.groups.length > 0); },

  // ── the list draft (stage 5, teacher) ──
  // "Give to a student" on a puzzle in my log review: pick whose list, and the
  // puzzle joins that student's draft on this phone. Nothing is written to
  // Firestore until the list is sent from their page.
  addToDraft(puzzle) {
    const packed = packPuzzle(puzzle);
    if (!packed) { toast(t('hw_list_bad')); return; }
    const uids = this.asTeacher.filter(l => l.status === 'active').map(l => l.studentUid);
    // The group on screen has its own draft, 'grp:<code>' (session 2), first.
    const g = this.groups.find(x => x.id === this.groupSel);
    if (g && uids.length) uids.unshift('grp:' + g.id);
    const nameOf = u => (u.startsWith('grp:') ? '🎓 ' + g.name : this.who(u).profileName);
    const add = uid => {
      const list = this.hwDraft[uid] || (this.hwDraft[uid] = []);
      const id = packed.split('|')[0];
      if (list.some(x => x.split('|')[0] === id)) { toast(t('hw_list_has')); return; }
      if (list.length >= MAX_LIST_PUZZLES) { toast(t('hw_list_full').replace('{n}', MAX_LIST_PUZZLES)); return; }
      list.push(packed);
      this.writeCache();
      toast(t('hw_list_added').replace('{n}', nameOf(uid))
        .replace('{c}', list.length).replace('{m}', MAX_LIST_PUZZLES), 3500);
    };
    if (uids.length === 1) { add(uids[0]); return; }
    sheet(uids.map(u => {
      const n = (this.hwDraft[u] || []).length;
      return { label: `${nameOf(u)}${n ? ` (${n}/${MAX_LIST_PUZZLES})` : ''}`, action: () => add(u) };
    }));
  },

  // App open. With a teacher: fetch my links (the dot needs them anyway) and
  // publish from those same links. Without: one cheap check every 6 hours for
  // a new invite. Teachers need nothing at boot — the roster loads on open.
  async bootCheck() {
    const uid = this.uid;
    if (!uid || !navigator.onLine || this.bootChecked === uid) return;
    const c = await db.kvGet(CACHE_KEY, null);
    const mine = c && c.uid === uid;
    const due = !mine || Date.now() - (c.inviteCheckAt || 0) > INVITE_CHECK_MS;
    if (!this.hasTeacher() && !due) return;
    this.bootChecked = uid;
    let links;
    try {
      links = await fetchMyTeacherLinks();
    } catch (e) {
      console.error('Checking for teacher invites failed', e);
      this.bootChecked = null;
      return;
    }
    if (this.uid !== uid) return;
    this.asStudent = plain(links);
    await this.refreshMyGroups(links);
    // New homework is how a student finds out at all (no notifications on the
    // free plan) — about one read per homework, only with a teacher.
    if (this.hasTeacher()) await this.loadMyHomework();
    // v296: a schedule a teacher prepared (or changed) — one query.
    if (this.hasTeacher()) WeekPlan.syncTeacher({ force: true }).catch(() => {});
    await this.fillPeople(links.map(l => l.teacherUid));
    await this.writeCache({ inviteCheckAt: Date.now() });
    this.paintDot();
    if (activeScreen === 'students') this.render();
    // Also prunes a teacher who removed me, and deletes the summary when none is
    // left — that is the plan's "on app open when the user has a teacher".
    if (this.hasTeacher() || (mine && (c.asStudent || []).some(l => l.status === 'active'))) {
      this.publish(links);
    }
  },

  // Stage 6 — "a student finished homework", for the teacher. Runs at app open
  // and when the app comes back to the front, at most once per 15 minutes
  // (`force` = the Students screen was opened). Somebody with no accepted
  // student (per the roster saved on this phone) never runs it: 0 reads.
  // Otherwise ONE query: 1 read when nothing is new, 1 per finished homework.
  // What it brings is put into hwGiven, so the results sheet opens from the
  // strip without another read.
  async checkFinished({ force = false } = {}) {
    const uid = this.uid;
    if (!uid || !navigator.onLine || !this.teaches()) return;
    if (!force && Date.now() - this.finCheckAt < FIN_CHECK_MS) return;
    this.finCheckAt = Date.now();
    const since = this.finSeenAt || Date.now() - FIN_FIRST_DAYS * 86400000;
    let list;
    try {
      list = await fetchFinishedHomework(since);
    } catch (e) {
      console.error('Checking for finished homework failed', e);
      this.finCheckAt = 0;
      return;
    }
    if (this.uid !== uid) return;
    // Not filtered by the roster on screen: with groups only one roster is
    // loaded. A homework still existing means the link does too — removing a
    // student or ending deletes that pair's homework in the same batch.
    for (const h of plain(list)) {
      // +1 ms: the next check asks for "later than the newest one I have".
      this.finSeenAt = Math.max(this.finSeenAt, (h.doneMs || 0) + 1);
      const given = this.hwGiven[h.studentUid] || (this.hwGiven[h.studentUid] = []);
      const at = given.findIndex(x => x.id === h.id);
      if (at >= 0) given[at] = h; else given.push(h);
      if (!this.finNew.some(x => x.id === h.id)) {
        this.finNew.push({ id: h.id, studentUid: h.studentUid, title: h.title, kind: h.kind, doneMs: h.doneMs, seen: false });
      }
    }
    if (!this.finSeenAt) this.finSeenAt = since;
    await this.fillPeople(this.finNew.map(x => x.studentUid));
    await this.writeCache();
    this.paintDot();
    if (activeScreen === 'students') this.renderFinished();
  },

  async publish(links = null) {
    if (this.publishing || !Auth.user || !navigator.onLine) return;
    this.publishing = true;
    this.practiceS = 0;
    try {
      // The summary reads activeTime from kv; write the last minute first.
      await Activity.flush(true);
      await publishStudentReport(links);
    } catch (e) {
      console.error('Publishing the training summary failed', e);
    } finally {
      this.publishing = false;
    }
  },

  // Samples js/activity.js every 30 s; publishes after 15 minutes of practice.
  tick() {
    if (!Activity.current()) return;
    this.practiceS += TICK_S;
    if (this.practiceS >= PUBLISH_EVERY_S && this.hasTeacher()) this.publish();
  },

  // Names for uids that have no summary (pending/declined links, and every
  // teacher). Friends.friends first — it is free when already loaded.
  async fillPeople(uids) {
    const missing = [...new Set(uids)].filter(u => u && !this.people[u] && !this.reports[u]);
    for (const u of missing) {
      const f = Friends.friends.find(x => x.uid === u);
      if (f) this.people[u] = { uid: u, profileName: f.profileName, username: f.username, avatarId: f.avatarId, puzzleElo: f.puzzleElo };
    }
    const still = missing.filter(u => !this.people[u]);
    if (!still.length) return;
    try {
      const rows = await fetchLeaderboardByUids(still);
      for (const u of still) if (rows[u]) this.people[u] = plain(rows[u]);
    } catch (e) {
      console.error('Loading names failed', e);
    }
  },

  // Screen open / refresh. Offline, a Firestore read never settles, so the
  // saved lists are drawn instead and the 'online' event retries.
  async load() {
    const uid = this.uid;
    if (!uid) { this.render(); return; }
    if (!navigator.onLine) { this.render(); return; }
    try {
      const sel = this.groupSel;
      const [groups, asStudent, roster] = await Promise.all([
        fetchMyGroups(), fetchMyTeacherLinks(),
        sel ? fetchGroupLinks(sel) : fetchMyStudentLinks()]);
      // The group on screen was deleted (on another phone): back to Individual.
      if (sel && !groups.some(g => g.id === sel)) {
        if (this.uid !== uid) return;
        this.groupSel = '';
        this.groups = plain(groups);
        return this.load();
      }
      const asTeacher = roster;
      // Summaries of THIS roster only, one get each — 0 reads with nobody
      // accepted. (The old array-contains query would fetch every student of
      // every group at once.)
      const active = asTeacher.filter(l => l.status === 'active').map(l => l.studentUid);
      const reports = active.length ? await fetchReportsFor(active) : {};
      // v296: the schedules I gave, for the % on each row (one query).
      const scheds = active.length ? await fetchSchedulesIGave().catch(() => this.scheds || {}) : {};
      await this.refreshMyGroups(asStudent);
      if (this.uid !== uid) return;
      this.groups = plain(groups).sort((a, b) => a.name.localeCompare(b.name));
      this.asTeacher = plain(asTeacher);
      this.asStudent = plain(asStudent);
      if (this.hasTeacher()) await this.loadMyHomework();
      else this.homework = [];
      if (this.uid !== uid) return;
      // The running homework is gone (deleted by the teacher, or I ended
      // that teacher): stop, rather than keep writing to a missing document.
      if (this.hwRun && !this.homework.some(h => h.id === this.hwRun.id)) this.hwDrop();
      this.reports = plain(reports);
      this.scheds = plain(scheds);
      this.people = {};
      await this.fillPeople([...asTeacher.map(l => l.studentUid), ...asStudent.map(l => l.teacherUid)]);
      this.cachedAt = Date.now();
      this.loaded = true;
      this.failed = false;
      await this.writeCache({ inviteCheckAt: Date.now() });
    } catch (e) {
      console.error('Loading Students failed', e);
      this.failed = true;
    }
    if (this.uid === uid) await this.checkFinished({ force: true });
    this.paintDot();
    this.render();
  },

  // The groups my active links point at — one get per group, only for a
  // student who joined with a code. Also written to kv BADGES_KEY, which the
  // Profile reads to draw the badge (it must not import this file).
  async refreshMyGroups(links) {
    const codes = links.filter(l => l.status === 'active' && l.groupId).map(l => l.groupId);
    const got = codes.length ? await fetchGroupsByIds(codes) : {};
    // Offline or a failed get keeps the name we had, rather than a blank badge.
    const next = {};
    for (const c of codes) if (got[c] || this.myGroups[c]) next[c] = got[c] || this.myGroups[c];
    this.myGroups = plain(next);
    await db.kvSet(BADGES_KEY, Object.values(this.myGroups)
      .map(g => ({ name: g.name, school: g.school || '' })));
  },

  // Mine, from every teacher. Keeps the local copy of a homework that is
  // running (its unsaved puzzles are not on the server yet), and writes the
  // open/done counts the summary sends as hwOpen/hwDone.
  async loadMyHomework() {
    let list;
    try {
      list = plain(await fetchMyHomework());
    } catch (e) {
      console.error('Loading my homework failed', e);
      return;
    }
    const run = this.hwRun;
    if (run) {
      const here = list.find(h => h.id === run.id);
      if (here) here.done = Math.min(this.hwTarget(here), (here.done || 0) + run.addDone);
      if (here && run.addIds.length) here.doneIds = [...new Set([...(here.doneIds || []), ...run.addIds])];
      if (here && run.addResults.length) here.results = [...new Set([...(here.results || []), ...run.addResults])];
      if (here && run.addTries) here.tries = (here.tries || 0) + run.addTries;
    }
    this.homework = list;
    await this.saveHwCounts();
  },

  async saveHwCounts() {
    const open = this.homework.filter(h => h.status === 'open').length;
    await db.kvSet(HW_COUNTS_KEY, { open, done: this.homework.length - open });
  },

  hwTarget(h) {
    if (h.kind === 'puzzles') return (h.params && h.params.count) || 1;
    if (h.kind === 'list') return this.hwList(h).length || 1;
    return 1;
  },

  // A list's puzzles, unpacked. Anything that does not unpack is dropped (the
  // rules check the same shape, so that is only ever a damaged document).
  hwList(h) {
    const ps = h.params && Array.isArray(h.params.puzzles) ? h.params.puzzles : [];
    return ps.map(unpackPuzzle).filter(Boolean);
  },

  // The gold dot, on the drawer entry AND on ☰ (the drawer is closed most of
  // the time): an invite waits for my answer, OR a homework I have not seen
  // yet, OR (teacher) a student finished homework: a line in the "Finished
  // homework" strip that has not been on screen (stage 6 — checkFinished()
  // asks at app open), or their summary's hwDone rose since I last opened
  // their page (cached summaries, so that part lights after a Students visit).
  paintDot() {
    const seen = new Set(this.hwSeen);
    const on = this.asStudent.some(l => l.status === 'pending')
      || this.homework.some(h => h.status === 'open' && !seen.has(h.id))
      || this.finNew.some(x => !x.seen)
      || this.newDone().length > 0;
    document.querySelector('#tabbar button[data-screen="students"]')?.classList.toggle('has-dot', on);
    $('tabmenu-btn')?.classList.toggle('has-dot', on);
    // Every change to my homework or to what I have seen ends here, so Home's
    // "Continuar" row is told from here too (Home.init in js/app.js sets it).
    this.onHomework?.();
    // And every change to who my teachers are: the simul invitation listener
    // runs only for somebody who has one.
    SimulUI.links();
  },

  // Students with homework finished since I last opened their page.
  newDone() {
    return this.asTeacher.filter(l => l.status === 'active')
      .map(l => l.studentUid)
      .filter(u => ((this.reports[u] && this.reports[u].hwDone) || 0) > (this.doneSeen[u] || 0));
  },

  // ── rendering ─────────────────────────
  who(uid) {
    const r = this.reports[uid] || this.people[uid] || Friends.friends.find(f => f.uid === uid) || {};
    return { uid, profileName: r.profileName || '?', username: r.username || '', avatarId: r.avatarId };
  },

  nameHtml(p, sub) {
    return avatarHtml(p.avatarId, 36) +
      `<span class="fr-name">${esc(p.profileName)}` +
      `<span class="fr-sub">${esc(sub != null ? sub : p.username)}</span></span>`;
  },

  render() {
    if (!$('screen-students')) return;
    const signedIn = !!this.uid;
    $('stu-signedout').classList.toggle('hidden', signedIn);
    $('stu-body').classList.toggle('hidden', !signedIn);
    const note = $('stu-note');
    const offline = !navigator.onLine;
    const noteText = !signedIn ? ''
      : offline ? (this.loaded ? t('stu_offline_saved') : t('stu_offline_none'))
        : this.failed ? t('stu_failed')
          : !this.loaded ? t('loading') : '';
    note.textContent = noteText;
    note.classList.toggle('hidden', !noteText);
    if (!signedIn) { paintCapCounter('stu-count', null, MAX_STUDENTS); return; }
    const side = this.sideNow();
    for (const b of document.querySelectorAll('#cls-seg button')) {
      const on = b.dataset.side === side;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
    }
    $('cls-learn').classList.toggle('hidden', side !== 'learn');
    $('cls-teach').classList.toggle('hidden', side !== 'teach');
    $('cls-home').classList.toggle('hidden', this.view !== 'home');
    $('cls-roster').classList.toggle('hidden', this.view !== 'roster');
    // One Masterclass list, shown on whichever side is open.
    const slot = $(side === 'learn' ? 'cls-mc-learn' : 'cls-mc-teach');
    if ($('cls-mc').parentElement !== slot) slot.appendChild($('cls-mc'));
    this.renderStats();
    this.renderFinished();
    this.renderHard();
    this.renderTeachers();
    this.renderHomework();
    this.renderStudents();
    SimulUI.paintCards();
  },

  // ── Finished homework (stage 6, I am the teacher) ──
  // One line per homework a student finished that I have not opened: who and
  // what. Tapping opens how it went and takes the line away; "Clear" removes
  // them all. Being on screen is what puts the gold dot out.
  renderFinished() {
    const wrap = $('stu-fin');
    const el = $('stu-fin-list');
    el.innerHTML = '';
    const gone = new Set(this.asTeacher.filter(l => l.status !== 'active').map(l => l.studentUid));
    const items = this.finNew.filter(x => !gone.has(x.studentUid)).sort((a, b) => b.doneMs - a.doneMs);
    wrap.classList.toggle('hidden', !items.length);
    if (!items.length) return;
    for (const x of items) {
      const p = this.who(x.studentUid);
      const row = document.createElement('button');
      row.className = 'fr-row tappable fin-row';
      row.innerHTML = this.nameHtml(p, `${x.title} · ${this.fmtDay(x.doneMs)}`) +
        `<span class="fin-go" aria-hidden="true">›</span>`;
      row.onclick = () => {
        this.finDrop([x]);
        const h = (this.hwGiven[x.studentUid] || []).find(g => g.id === x.id);
        if (h) this.resultsSheet(h, p); else toast(t('hwr_gone'));
      };
      el.appendChild(row);
    }
    $('stu-fin-clear').onclick = () => this.finDrop(items);
    if (activeScreen === 'students' && items.some(x => !x.seen)) {
      for (const x of items) x.seen = true;
      this.writeCache();
      this.paintDot();
    }
  },

  // Lines leave the strip. The roster's "new" chip says the same thing from
  // the summary, so it goes out for those students too.
  finDrop(items) {
    const ids = new Set(items.map(x => x.id));
    this.finNew = this.finNew.filter(x => !ids.has(x.id));
    for (const x of items) {
      const r = this.reports[x.studentUid];
      if (r) this.doneSeen[x.studentUid] = r.hwDone || 0;
    }
    this.writeCache();
    this.paintDot();
    if (activeScreen === 'students') { this.renderFinished(); this.renderStudents(); }
  },

  // ── Hardest topics (I am the teacher) ──
  // The themes that are a weak spot (weakThemes) for the most students. Built
  // only from the per-theme RATINGS the summaries carry: nothing a student
  // shares counts mistakes or attempts per theme. Only students with a puzzle
  // rating and at least one named theme take part; under two of them there is
  // nothing to compare, so the block says so and ranks nothing.
  renderHard() {
    const wrap = $('stu-hard');
    const active = this.asTeacher.filter(l => l.status === 'active').map(l => this.who(l.studentUid));
    wrap.classList.toggle('hidden', !active.length);
    if (!active.length) return;
    const el = $('stu-hard-list');
    const note = $('stu-hard-note');
    el.innerHTML = '';
    const sharing = active.filter(p => {
      const r = this.reports[p.uid];
      return r && typeof r.puzzleElo === 'number' && this.namedThemes(r.puzzleThemeElo).length;
    });
    if (sharing.length < 2) {
      note.textContent = t('stu_hard_few').replace('{n}', sharing.length);
      return;
    }
    const by = {};
    for (const p of sharing) {
      const r = this.reports[p.uid];
      for (const [id, v] of this.weakThemes(r)) {
        const x = by[id] || (by[id] = { id, who: [], gap: 0 });
        x.who.push(p.profileName);
        x.gap += Math.round(r.puzzleElo) - v;
      }
    }
    // Most students first; between equals, the bigger total shortfall.
    const rows = Object.values(by).filter(x => x.who.length >= 2)
      .sort((a, b) => b.who.length - a.who.length || b.gap - a.gap || this.themeName(a.id).localeCompare(this.themeName(b.id)))
      .slice(0, HARD_SHOWN);
    note.textContent = (rows.length ? '' : t('stu_hard_none') + ' ') + t('stu_hard_hint')
      .replace('{g}', WEAK_GAP).replace('{n}', sharing.length).replace('{m}', active.length);
    el.innerHTML = rows.map((x, i) =>
      `<div class="stu-hard-row"><b>${i + 1}. ${esc(this.themeName(x.id))}</b>` +
      `<em>${esc(t('stu_hard_count').replace('{c}', x.who.length).replace('{n}', sharing.length))}</em>` +
      `<i aria-hidden="true"><b style="width:${Math.round(x.who.length / sharing.length * 100)}%"></b></i>` +
      `<span>${esc(x.who.sort((a, b) => a.localeCompare(b)).join(', '))}</span></div>`).join('');
  },

  // [[id, rounded rating]] for the themes the app has a name for.
  // puzzleThemeElo also rates the puzzle set's meta-tags (endgame, short,
  // crushing…), which the app never offers as a theme.
  namedThemes(themes) {
    return Object.entries(themes && typeof themes === 'object' ? themes : {})
      .filter(([k, v]) => typeof v === 'number' && Number.isFinite(v) && t('theme_' + k) !== 'theme_' + k)
      .map(([k, v]) => [k, Math.round(v)]);
  },

  // A student's weak spots, lowest first: [[id, rating]]. Judged against the
  // student's own puzzle rating, on the rounded numbers the page prints, so a
  // 1900 player and a 1000 player are each measured against themselves.
  weakThemes(r) {
    if (!r || typeof r.puzzleElo !== 'number') return [];
    return this.namedThemes(r.puzzleThemeElo)
      .filter(([, v]) => v <= Math.round(r.puzzleElo) - WEAK_GAP)
      .sort((a, b) => a[1] - b[1]).slice(0, WEAK_MAX);
  },

  // "0:42" / "12:05".
  fmtClock(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  },

  // How a homework went: totals, then every attempt in the order it was made
  // — first try or not, the puzzle's rating and themes, the time. A line
  // opens the position in the puzzle-log replay. Everything here was written
  // by the student's phone: entries that are not exactly the stored shape are
  // dropped by unpackResult, and what is left is drawn with esc().
  resultsSheet(h, p) {
    const hasDetail = h.kind === 'puzzles' || h.kind === 'list';
    const rs = hasDetail && Array.isArray(h.results) ? h.results.map(unpackResult).filter(Boolean) : [];
    return modal((box, close) => {
      box.classList.add('hwr-sheet');
      box.innerHTML = `<h3>${esc(t('hwr_title').replace('{n}', p.profileName))}</h3>`;
      const head = document.createElement('div');
      head.className = 'fr-row stack hw-card';
      head.innerHTML = this.hwRowHtml(h, null, true);
      box.appendChild(head);
      const game = this.hwGame(h);
      if (game && game.moves) {
        // A position: its result is on the card above; the game opens on a board.
        const open = document.createElement('button');
        open.className = 'btn btn-wide hw-game';
        open.textContent = t('hw_pos_open_game');
        open.onclick = () => { if (this.hwOpenGame(h, p)) close(null); else toast(t('stu_try_again')); };
        box.appendChild(open);
      } else if (!rs.length) {
        const none = document.createElement('p');
        none.className = 'hint empty-note';
        none.textContent = t(hasDetail ? 'hwr_none' : 'hwr_no_puzzles');
        box.appendChild(none);
      } else {
        const right = rs.filter(r => r.ok).length;
        const secs = rs.reduce((n, r) => n + r.secs, 0);
        const cell = (key, v) => `<div class="stu-stat"><span>${esc(t(key))}</span><b>${esc(v)}</b></div>`;
        const tot = document.createElement('div');
        tot.className = 'stu-stats hwr-totals';
        tot.innerHTML = cell('hwr_right', `✓ ${right}`) + cell('hwr_wrong', `✗ ${rs.length - right}`) +
          cell('hwr_accuracy', `${Math.round(right / rs.length * 100)}%`) +
          cell('hwr_avg', this.fmtClock(secs / rs.length));
        box.appendChild(tot);
        const hint = document.createElement('p');
        hint.className = 'hint';
        hint.textContent = t(h.results.length >= MAX_HW_RESULTS ? 'hwr_capped' : 'hwr_hint').replace('{n}', MAX_HW_RESULTS);
        box.appendChild(hint);
        const list = document.createElement('div');
        list.className = 'list hwr-list';
        rs.forEach((r, i) => {
          const themes = r.puzzle.themes.slice(0, 2).map(x => this.themeName(x)).join(', ');
          const title = t('log_review_title').replace('{n}', i + 1);
          const what = `${t(r.ok ? 'hwr_first_try' : 'hwr_not_first')} · ${t('log_rating').replace('{n}', r.puzzle.rating)} · ⏱ ${this.fmtClock(r.secs)}`;
          const row = document.createElement('button');
          row.className = 'hwr-row ' + (r.ok ? 'ok' : 'miss');
          row.innerHTML = `<b class="hwr-mark" aria-hidden="true">${r.ok ? '✓' : '✗'}</b>` +
            `<span class="fr-name">${esc(title)} · ${esc(r.puzzle.rating)}` +
            `<span class="fr-sub">${esc(themes)}</span></span>` +
            `<span class="hwr-time">${esc(this.fmtClock(r.secs))}</span>`;
          row.setAttribute('aria-label', `${title} — ${what}`);
          row.onclick = () => PuzzleLog.show(r.puzzle, title, what);
          list.appendChild(row);
        });
        box.appendChild(list);
      }
      const ok = document.createElement('button');
      ok.className = 'btn primary big';
      ok.style.marginTop = '10px';
      ok.textContent = t('close');
      ok.onclick = () => close(null);
      box.appendChild(ok);
    });
  },

  // ── My teachers (I am the student) ──
  renderTeachers() {
    const el = $('stu-teacher-list');
    el.innerHTML = '';
    const order = { pending: 0, active: 1, declined: 2 };
    const links = [...this.asStudent].sort((a, b) => order[a.status] - order[b.status]);
    $('stu-teachers').classList.toggle('hidden', !links.length);
    $('stu-foot').classList.toggle('hidden', links.length > 0 || !this.loaded);
    if (this.hasTeacher()) el.appendChild(this.myPracticeRow());
    for (const l of links) {
      const p = this.who(l.teacherUid);
      if (l.status === 'pending') el.appendChild(this.inviteCard(p));
      else if (l.status === 'active') {
        // Joined with a class code: the group (and school) instead of the
        // generic line — the same badge the Profile shows.
        const g = l.groupId && this.myGroups[l.groupId];
        const sub = g ? `🎓 ${g.name}${g.school ? ' · ' + g.school : ''}` : t('stu_your_teacher');
        el.appendChild(this.row(p, sub, [
          { cls: 'btn small danger', key: 'stu_end', on: b => this.end(p, b) },
        ]));
      } else {
        el.appendChild(this.row(p, t('stu_you_declined'), [
          { cls: 'btn small', key: 'stu_clear', on: b => this.clearDecline(p, b) },
        ]));
      }
    }
  },

  // My own minutes this week, from the live counter. Tapping opens the same
  // student page my teachers get, built locally from the summary I would send.
  myPracticeRow() {
    const row = document.createElement('button');
    row.className = 'fr-row stack tappable stu-mine';
    const week = sumActive(Activity.data, 7).total;
    row.innerHTML = `<span class="stu-mine-ico" aria-hidden="true">⏱</span>` +
      `<span class="fr-name">${esc(t('stu_my_practice').replace('{m}', this.fmtMin(week)))}` +
      `<span class="fr-sub">${esc(t('stu_my_practice_sub'))}</span></span>`;
    row.onclick = async () => {
      await Activity.flush(true);
      const r = plain(await previewStudentReport());
      const me = { uid: this.uid, profileName: r.profileName || '?', username: r.username || '', avatarId: r.avatarId };
      this.openPage(me, r, { self: true });
    };
    return row;
  },

  // The consent screen, inline: exactly what the teacher will see, item by
  // item, before Accept. Minutes (stage 3) and homework (stage 4) are listed
  // now because accepting covers the whole life of the link.
  inviteCard(p) {
    const card = document.createElement('div');
    card.className = 'stu-invite';
    const shares = ['stu_share_profile', 'stu_share_ratings', 'stu_share_themes',
      'stu_share_counts', 'stu_share_minutes', 'stu_share_homework'];
    card.innerHTML =
      `<div class="stu-invite-head">${this.nameHtml(p)}</div>` +
      `<p class="stu-invite-lead">${esc(t('stu_invite_lead').replace('{n}', p.profileName))}</p>` +
      `<ul class="stu-share">${shares.map(k => `<li>${esc(t(k))}</li>`).join('')}</ul>` +
      `<p class="stu-never">${esc(t('stu_share_never'))}</p>` +
      `<p class="stu-invite-end">${esc(t('stu_share_end'))}</p>` +
      `<div class="fr-actions"><button class="btn small primary">${esc(t('stu_accept'))}</button>` +
      `<button class="btn small">${esc(t('stu_decline'))}</button></div>`;
    const [ok, no] = card.querySelectorAll('.fr-actions .btn');
    ok.onclick = () => this.accept(p, ok);
    no.onclick = () => this.decline(p, no);
    return card;
  },

  // ── My students (I am the teacher) ──
  renderStudents() {
    const el = $('stu-list');
    el.innerHTML = '';
    const live = this.asTeacher.filter(l => l.status !== 'declined');
    const g = this.groups.find(x => x.id === this.groupSel) || null;
    paintCapCounter('stu-count', this.loaded ? live.length : null, g ? MAX_GROUP_STUDENTS : MAX_STUDENTS);
    $('cls-roster-title').textContent = g ? g.name : t('grp_individual');
    $('cls-invite').classList.toggle('hidden', !!g);
    this.renderGroups(g);
    const active = this.asTeacher.filter(l => l.status === 'active')
      .map(l => this.who(l.studentUid))
      .sort((a, b) => a.profileName.localeCompare(b.profileName));
    for (const p of active) el.appendChild(this.studentCard(p));
    for (const l of this.asTeacher.filter(x => x.status === 'pending')) {
      const p = this.who(l.studentUid);
      el.appendChild(this.row(p, null, [
        { cls: 'btn small', key: 'stu_withdraw', on: b => this.withdraw(p, b) },
      ], t('stu_invite_sent_note')));
    }
    // A decline stays until the student clears it; the rules refuse the
    // teacher deleting it, so there is no button — only the fact.
    for (const l of this.asTeacher.filter(x => x.status === 'declined')) {
      el.appendChild(this.row(this.who(l.studentUid), null, [], t('stu_declined_note')));
    }
    const empty = $('stu-empty');
    empty.textContent = t(g ? 'grp_empty' : 'stu_no_students');
    empty.classList.toggle('hidden', !this.loaded || this.asTeacher.length > 0);
    $('stu-simul-open').classList.toggle('hidden', !this.hasStudents());
  },

  // ── Groups (school pilot, I am the teacher) ──
  // A row of chips: Individual (friends I invited), one per group, ＋ New.
  // Picking one loads ONLY that roster. A group shows its class code big,
  // with Copy, Close/Open and ⋯ (Rename, Delete).
  renderGroups(g) {
    // v271: one card per roster (Individual, each group, ＋ New group); a card
    // opens that roster's page. The selected group's code card is drawn below
    // for its page.
    const bar = $('stu-groups');
    bar.innerHTML = '';
    const HUES = ['navy', 'green', 'purple', 'orange', 'blue'];
    const addCard = (cls, html, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'cls-grp ' + cls; b.innerHTML = html; b.onclick = fn;
      bar.appendChild(b);
    };
    addCard('indiv', `<span class="cls-grp-ic">🙋</span><span class="cls-grp-txt"><b>${esc(t('grp_individual'))}</b>` +
      `<small>${esc(t('cls_individual_sub'))}</small></span><span class="cls-grp-go">›</span>`, () => this.openRoster(''));
    this.groups.forEach((x, i) => addCard('hue-' + HUES[i % HUES.length],
      `<b class="cls-grp-name">${esc(x.name)}</b><small>${esc(x.school || '')}${x.open ? '' : (x.school ? ' · ' : '') + '🔒 ' + esc(t('cls_closed'))}</small>` +
      `<span class="cls-grp-code">${esc(x.id.slice(0, 3) + ' ' + x.id.slice(3))}</span>`, () => this.openRoster(x.id)));
    if (this.groups.length < MAX_GROUPS) addCard('add', esc(t('grp_new')), () => this.newGroup());
    const card = $('stu-group-card');
    card.classList.toggle('hidden', !g);
    if (!g) return;
    const spaced = g.id.slice(0, 3) + ' ' + g.id.slice(3);
    card.innerHTML =
      `<div class="stu-gc-head"><span class="fr-name">${esc(t('cls_code_title'))}` +
      `<span class="fr-sub">${esc(g.school || '')}</span></span>` +
      `<button class="fr-more" aria-label="${esc(t('grp_more'))}">⋯</button></div>` +
      `<div class="stu-gc-code${g.open ? '' : ' closed'}" aria-label="${esc(t('grp_code_aria').replace('{c}', [...g.id].join(' ')))}">${esc(spaced)}</div>` +
      `<p class="hint stu-gc-hint">${esc(t(g.open ? 'grp_code_hint' : 'grp_closed_hint'))}</p>` +
      `<div class="fr-actions"><button class="btn small">${esc(t('grp_copy'))}</button>` +
      `<button class="btn small">${esc(t(g.open ? 'grp_close' : 'grp_open'))}</button></div>` +
      // Session 2: only once somebody in the group is active.
      (this.groupActive(g).length
        ? `<div class="stu-gc-work"><button class="btn small primary">${esc(t('grp_hw_btn'))}</button>` +
          `<button class="btn small">${esc(t('grp_table_btn'))}</button></div>`
        : '');
    const [copy, openBtn] = card.querySelectorAll('.fr-actions .btn');
    const [hwBtn, tblBtn] = card.querySelectorAll('.stu-gc-work .btn');
    if (hwBtn) hwBtn.onclick = () => this.groupHomework(g);
    if (tblBtn) tblBtn.onclick = () => this.gradeTable(g);
    card.querySelector('.fr-more').onclick = () => sheet([
      { label: t('grp_rename'), action: () => this.renameGroupFlow(g) },
      { label: t('grp_delete'), danger: true, action: () => this.deleteGroupFlow(g) },
    ]);
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(g.id); toast(t('grp_copied')); }
      catch (e) { toast(g.id, 4000); }
    };
    openBtn.onclick = () => this.toggleGroupOpen(g, openBtn);
  },

  selectGroup(code) {
    if (code === this.groupSel) return;
    this.groupSel = code;
    // The other roster's lists are not this one's: draw empty + "Loading…".
    this.asTeacher = []; this.reports = {};
    this.loaded = false;
    this.render();
    this.load();
  },

  // The group's students whose link is active right now (the loaded roster is
  // that group's, but a link can still say otherwise after a refresh).
  groupActive(g) {
    return this.asTeacher.filter(l => l.status === 'active' && l.groupId === g.id).map(l => l.studentUid);
  },

  // ── Homework to the whole group (school pilot, session 2) ──
  // The usual assign sheet, then one homework per ACTIVE student, in batches
  // (assignHomeworkToMany). Nobody who joins later gets it. A group has its
  // own list draft and position slot under the key 'grp:<code>'.
  async groupHomework(g, kind0 = 'puzzles') {
    if (!this.online()) return;
    const key = 'grp:' + g.id;
    const uids = this.groupActive(g);
    if (!uids.length) { toast(t('grp_hw_nobody')); return; }
    // The sheet proposes a band around the group's middle puzzle rating.
    const elos = uids.map(u => this.reports[u] && this.reports[u].puzzleElo)
      .filter(n => typeof n === 'number').sort((a, b) => a - b);
    const spec = await this.assignSheet(
      { uid: key, profileName: t('grp_hw_to').replace('{g}', g.name).replace('{n}', uids.length) },
      { puzzleElo: elos.length ? elos[elos.length >> 1] : undefined }, kind0);
    if (!spec) return;
    if (spec.go) { showScreen(spec.go); return; }
    if (spec.setup) {
      this.hwForm[key] = spec.form;
      Setup.open(this.hwPos[key] || undefined, key);
      return;
    }
    const { memberCount, ...task } = spec;
    let box = null;
    modal((b, close) => {
      box = b;
      b.innerHTML = `<h3>${esc(t('grp_hw_title').replace('{g}', g.name))}</h3><p class="grp-hw-status" role="status" aria-live="polite"></p>`;
      const ok = document.createElement('button');
      ok.className = 'btn primary btn-wide'; ok.textContent = t('ok'); ok.disabled = true;
      ok.onclick = () => close(null);
      b.appendChild(ok);
    });
    const status = msg => { const p = box && box.querySelector('.grp-hw-status'); if (p) p.textContent = msg; };
    const names = list => list.map(u => this.who(u).profileName).join(', ');
    status(t('grp_hw_sending').replace('{d}', 0).replace('{n}', uids.length));
    // Advisory cap per student, as on a student's page (no rule can count).
    const open = await countOpenHomework(uids);
    const capped = uids.filter(u => (open[u] || 0) >= MAX_OPEN_HOMEWORK);
    let todo = uids.filter(u => !capped.includes(u));
    const full = [], failed = [];
    if (task.kind === 'chapter') {
      // Only a class member can read the chapter: each one becomes a viewer
      // first, as one student's page does. A full class stops there.
      let count = memberCount;
      const ready = [];
      for (const u of todo) {
        status(t('grp_hw_preparing').replace('{d}', ready.length + full.length + failed.length).replace('{n}', todo.length));
        const res = full.length ? 'full' : await ensureViewer(task.params.mcId, u, count);
        if (res === 'added') count++;
        if (res === 'full') full.push(u);
        else if (res === 'failed') failed.push(u);
        else ready.push(u);
      }
      todo = ready;
    }
    const res = await assignHomeworkToMany(todo, task, (d, n) =>
      status(t('grp_hw_sending').replace('{d}', d).replace('{n}', n)));
    failed.push(...res.failed);
    if (res.sent.length) {
      if (task.kind === 'list' && !task.mine) { delete this.hwDraft[key]; this.writeCache(); }
      if (task.kind === 'position') delete this.hwPos[key];
    }
    const head = t('grp_hw_result').replace('{s}', res.sent.length).replace('{n}', uids.length);
    const lines = [
      capped.length && t('grp_hw_capped').replace('{m}', MAX_OPEN_HOMEWORK).replace('{k}', capped.length).replace('{w}', names(capped)),
      full.length && t('grp_hw_full').replace('{m}', MAX_MEMBERS_MC).replace('{k}', full.length).replace('{w}', names(full)),
      failed.length && t('grp_hw_failed').replace('{k}', failed.length).replace('{w}', names(failed)),
    ].filter(Boolean);
    if (box && box.isConnected) {
      box.querySelector('.grp-hw-status').outerHTML =
        `<p class="grp-hw-head ${res.sent.length === uids.length ? 'ok' : ''}">${res.sent.length ? '✓ ' : ''}${esc(head)}</p>` +
        lines.map(l => `<p class="grp-hw-line">${esc(l)}</p>`).join('') +
        `<p class="hint">${esc(t('grp_hw_later'))}</p>`;
      box.querySelector('.btn').disabled = false;
    } else {
      toast(head + (lines.length ? ' — ' + lines.join(' · ') : ''), 6000);
    }
  },

  // ── Grade table (school pilot, session 2) ──
  // One row per active student of the group: the summaries already loaded
  // with the roster + ONE query (my homework finished in the last 7 days).
  // The rank is fixed — effort, not rating (Adrian, 2026-10-16): homework
  // finished this week, then minutes practised; ties share a rank. Tapping a
  // column only re-orders. Profile names only: a summary carries no email,
  // real name or birth date.
  // The table's rows and its ranking, shared by the table and the class
  // report (session 3) so both always say the same thing. `done` stays null
  // until countDoneThisWeek() fills it.
  gradeRows(g) {
    return this.groupActive(g).map(uid => {
      const r = this.reports[uid];
      return {
        uid, name: this.who(uid).profileName, has: !!r, done: null,
        open: r ? r.hwOpen || 0 : null,
        min: r ? Math.round(sumActive(r.activeTime, 7).total / 60) : null,
        elo: r && typeof r.puzzleElo === 'number' ? Math.round(r.puzzleElo) : null,
        solved: r ? r.puzzlesSolvedCount || 0 : null,
      };
    });
  },

  // Sets x.rank on every row and returns them in rank order.
  rankGradeRows(rows) {
    const v = x => (x == null ? -1 : x);
    const by = [...rows].sort((a, b) => v(b.done) - v(a.done) || v(b.min) - v(a.min));
    by.forEach((x, i) => {
      const prev = by[i - 1];
      x.rank = prev && v(prev.done) === v(x.done) && v(prev.min) === v(x.min) ? prev.rank : i + 1;
    });
    return by;
  },

  gradeTable(g) {
    const rows = this.gradeRows(g);
    const cols = [['rank', 'grp_tbl_rank'], ['name', 'grp_tbl_name'], ['done', 'grp_tbl_done'],
      ['min', 'grp_tbl_min'], ['open', 'grp_tbl_open'], ['elo', 'grp_tbl_elo'], ['solved', 'grp_tbl_solved']];
    let sortKey = 'rank', asc = true, weekFailed = false;
    return modal(async (box, close) => {
      box.classList.add('grp-tbl-box');
      const paint = () => {
        const dir = asc ? 1 : -1;
        const list = [...rows].sort((a, b) => {
          if (sortKey === 'name') return dir * a.name.localeCompare(b.name);
          // A missing value sorts last whichever way.
          if (a[sortKey] == null || b[sortKey] == null) return (a[sortKey] == null) - (b[sortKey] == null);
          return dir * (a[sortKey] - b[sortKey]) || a.rank - b.rank;
        });
        const cell = n => (n == null ? '—' : esc(n.toLocaleString()));
        box.innerHTML =
          `<h3>${esc(t('grp_tbl_title').replace('{g}', g.name))}</h3>` +
          `<p class="hint">${esc(t('grp_tbl_hint'))}</p>` +
          (weekFailed ? `<p class="hint grp-tbl-warn">${esc(t('grp_tbl_week_failed'))}</p>` : '') +
          `<div class="grp-tbl-wrap"><table class="grp-tbl"><thead><tr>` +
          cols.map(([k, key]) => {
            const on = k === sortKey;
            return `<th aria-sort="${on ? (asc ? 'ascending' : 'descending') : 'none'}" class="c-${k}">` +
              `<button type="button" data-k="${k}"${on ? ' class="on"' : ''}>${esc(t(key))}${on ? (asc ? ' ▲' : ' ▼') : ''}</button></th>`;
          }).join('') +
          `</tr></thead><tbody>` +
          list.map(x =>
            `<tr><td class="c-rank${x.rank <= 3 && (x.done || x.min) ? ' top' : ''}"><b class="rk">${x.rank}</b></td>` +
            `<td class="c-name"><span>${esc(x.name)}</span>${x.has ? '' : `<small>${esc(t('grp_tbl_no_summary'))}</small>`}</td>` +
            `<td>${cell(x.done)}</td><td>${cell(x.min)}</td><td>${cell(x.open)}</td>` +
            `<td>${cell(x.elo)}</td><td>${cell(x.solved)}</td></tr>`).join('') +
          `</tbody></table></div>` +
          `<p class="hint">${esc(t('grp_tbl_foot'))}</p>`;
        box.querySelectorAll('th button').forEach(b => b.onclick = () => {
          const k = b.dataset.k;
          if (k === sortKey) asc = !asc;
          // Rank and name read top-down; numbers biggest first.
          else { sortKey = k; asc = k === 'rank' || k === 'name'; }
          paint();
        });
        const share = document.createElement('button');
        share.className = 'btn btn-wide primary grp-tbl-share'; share.textContent = t('grp_rep_btn');
        share.onclick = async () => {
          share.disabled = true;
          try { await this.shareClassReport(g, rows, weekFailed); }
          catch (e) { console.error('Class report failed', e); toast(t('stu_try_again')); }
          share.disabled = false;
        };
        const ok = document.createElement('button');
        ok.className = 'btn btn-wide'; ok.textContent = t('ok');
        ok.onclick = () => close(null);
        box.append(share, ok);
      };
      box.innerHTML = `<h3>${esc(t('grp_tbl_title').replace('{g}', g.name))}</h3><p class="hint">${esc(t('grp_tbl_loading'))}</p>`;
      try {
        const week = await countDoneThisWeek();
        rows.forEach(x => { x.done = week[x.uid] || 0; });
      } catch (e) {
        console.error('Counting this week\'s homework failed', e);
        weekFailed = true;
      }
      this.rankGradeRows(rows);
      paint();
    });
  },

  // ── Class report (school pilot, session 3) ──
  // The grade table as a picture for WhatsApp (Adrian, 2026-10-16): the same
  // rows and ranks, in rank order, 40 rows a page. Profile names only.
  async shareClassReport(g, rows, weekFailed) {
    const ranked = this.rankGradeRows(rows);
    const lang = getLang();
    const now = new Date(), from = new Date(now.getTime() - WEEK_MS);
    const day = d => d.toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' });
    const pages = [];
    for (let i = 0; i < ranked.length || i === 0; i += REPORT_PAGE_ROWS) pages.push(ranked.slice(i, i + REPORT_PAGE_ROWS));
    const canvases = pages.map((list, i) => drawClassReport({
      group: g.name, school: g.school || '', range: `${day(from)} – ${day(now)}`,
      rows: list, weekFailed,
      page: pages.length > 1 ? t('grp_rep_page').replace('{n}', i + 1).replace('{k}', pages.length) : '',
    }));
    const slug = (g.name || 'grupo').normalize('NFD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'grupo';
    await shareCanvas(canvases, `${t('grp_rep_file')}-${slug}-${now.toISOString().slice(0, 10)}.png`);
  },

  // Name (required) and school (optional, remembered on this phone for the
  // next group — a teacher usually has several at one school).
  async askGroup(title, name = '', school = null) {
    const lastSchool = school ?? ((await db.kvGet('groupSchoolLast', '')) || '');
    return modal((box, close) => {
      box.innerHTML = `<h3>${esc(title)}</h3>` +
        `<label class="fld-label">${esc(t('grp_name'))}</label>` +
        `<input class="input" maxlength="${GROUP_NAME_MAX}">` +
        `<p class="hint">${esc(t('grp_name_hint'))}</p>` +
        `<label class="fld-label">${esc(t('grp_school'))}</label>` +
        `<input class="input" maxlength="${GROUP_SCHOOL_MAX}">`;
      const [n, s] = box.querySelectorAll('input');
      n.value = name; s.value = lastSchool;
      const row = document.createElement('div'); row.className = 'row';
      const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('ok');
      const ca = document.createElement('button'); ca.className = 'btn'; ca.textContent = t('cancel');
      ok.onclick = () => { if (n.value.trim()) close({ name: n.value.trim(), school: s.value.trim() }); else n.focus(); };
      ca.onclick = () => close(null);
      row.append(ok, ca);
      box.appendChild(row);
      setTimeout(() => n.focus(), 50);
    });
  },

  async newGroup() {
    if (!this.uid || !this.online()) return;
    if (this.groups.length >= MAX_GROUPS) { toast(t('grp_max').replace('{n}', MAX_GROUPS)); return; }
    const a = await this.askGroup(t('grp_new_title'));
    if (!a) return;
    try {
      const g = await createGroup(a.name, a.school);
      if (!g) return;
      await db.kvSet('groupSchoolLast', a.school);
      this.groups = [...this.groups, plain(g)].sort((x, y) => x.name.localeCompare(y.name));
      toast(t('grp_created').replace('{c}', g.id), 3500);
      this.openRoster(g.id);   // straight to its page, with its code
    } catch (e) {
      console.error('Creating a group failed', e);
      toast(t('stu_try_again'));
    }
  },

  async renameGroupFlow(g) {
    if (!this.online()) return;
    const a = await this.askGroup(t('grp_rename'), g.name, g.school || '');
    if (!a) return;
    await this.run(() => renameGroup(g.id, a.name, a.school));
  },

  async toggleGroupOpen(g, btn) {
    if (!this.online()) return;
    btn.disabled = true;
    await this.run(() => setGroupOpen(g.id, !g.open));
  },

  async deleteGroupFlow(g) {
    if (!this.online()) return;
    const n = this.asTeacher.filter(l => l.groupId === g.id).length;
    if (!await askConfirm(t('grp_delete_confirm').replace('{g}', esc(g.name)).replace('{n}', n))) return;
    this.groupSel = '';
    this.view = 'home';
    await this.run(() => deleteGroup(g.id));
  },

  // ── Joining a class with its code (I am the student) ──
  // Typing the code IS the yes, so the box shows the same promise as an
  // invite card: what the teacher will see, and what never.
  joinSheet() {
    if (!this.uid) { openAuthModal(); return; }
    return modal((box, close) => {
      const shares = ['stu_share_profile', 'stu_share_ratings', 'stu_share_themes',
        'stu_share_counts', 'stu_share_minutes', 'stu_share_homework'];
      box.innerHTML = `<h3>${esc(t('grp_join_title'))}</h3>` +
        `<p class="hint">${esc(t('grp_join_hint'))}</p>` +
        `<input class="input stu-code-input" maxlength="${GROUP_CODE_LEN + 2}" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-label="${esc(t('grp_join_title'))}">` +
        `<p class="stu-invite-lead">${esc(t('grp_join_shares'))}</p>` +
        `<ul class="stu-share">${shares.map(k => `<li>${esc(t(k))}</li>`).join('')}</ul>` +
        `<p class="stu-never">${esc(t('stu_share_never'))}</p>` +
        `<p class="auth-error" role="alert"></p>`;
      const inp = box.querySelector('input');
      const err = box.querySelector('.auth-error');
      const row = document.createElement('div'); row.className = 'row';
      const ok = document.createElement('button'); ok.className = 'btn primary'; ok.textContent = t('grp_join_btn');
      const ca = document.createElement('button'); ca.className = 'btn'; ca.textContent = t('cancel');
      ca.onclick = () => close(null);
      inp.oninput = () => { err.textContent = ''; };
      inp.onkeydown = e => { if (e.key === 'Enter') ok.click(); };
      ok.onclick = async () => {
        if (!this.online()) return;
        ok.disabled = true;
        err.textContent = '';
        try {
          await Activity.flush(true);
          const g = await joinGroup(inp.value);
          this.practiceS = 0;
          close(g);
          toast(t('grp_joined').replace('{g}', g.name), 3500);
          await this.load();
        } catch (e) {
          let msg = {
            'bad-code': 'grp_err_bad', lookalike: 'grp_err_lookalike', 'no-group': 'grp_err_none', closed: 'grp_err_closed',
            'own-group': 'grp_err_own', 'max-teachers': 'stu_max_teachers',
          }[e && e.code];
          // A wrong or closed code is the student's typo, not a fault.
          if (!msg) console.error('Joining a class failed', e);
          msg = msg || 'grp_err_other';
          err.textContent = t(msg).replace('{n}', MAX_TEACHERS).replace('{l}', GROUP_CODE_LEN);
          ok.disabled = false;
        }
      };
      row.append(ok, ca);
      box.appendChild(row);
      setTimeout(() => inp.focus(), 50);
    });
  },

  // Ratings, minutes this week; homework joins in stage 4. Tapping the card
  // opens the student page; ⋯ keeps Remove.
  studentCard(p) {
    // v272: one compact row — face, name, a line of streak · practice ·
    // homework, and the puzzle rating with its week change on the right. The
    // four ratings and the rest are on the student's page (openPage).
    const r = this.reports[p.uid];
    const card = document.createElement('div');
    card.className = 'fr-row stu-card stu-row';
    let sub, right = '';
    if (!r) {
      sub = t('stu_no_summary');
    } else {
      const bits = [`🔥 ${r.streakCount || 0}`, `⏱ ${this.fmtMin(sumActive(r.activeTime, 7).total)}`];
      if (r.hwOpen || r.hwDone) bits.push(`📘 ${r.hwDone || 0}/${(r.hwOpen || 0) + (r.hwDone || 0)}`);
      const sc = this.schedPct(p.uid);
      if (sc) bits.push(`🗓️ ${sc}`);
      sub = bits.join(' · ');
      const d = this.weekChange(r.puzzleEloHistory, r.puzzleElo);
      const delta = d == null || d === 0 ? ''
        : `<small class="stu-delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</small>`;
      const fresh = this.newDone().includes(p.uid) ? `<span class="hw-new">${esc(t('hw_card_new'))}</span>` : '';
      right = `<span class="stu-row-elo">${fresh}<b>${typeof r.puzzleElo === 'number' ? Math.round(r.puzzleElo) : '—'}</b>${delta}</span>`;
    }
    card.innerHTML = this.nameHtml(p, sub) + right + `<button class="fr-more" aria-label="⋯">⋯</button>`;
    card.querySelector('.fr-more').onclick = e => {
      e.stopPropagation();
      sheet([{ label: t('stu_remove'), danger: true, action: () => this.remove(p) }]);
    };
    if (r) {
      card.classList.add('tappable');
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.onclick = () => this.openPage(p, r);
      card.onkeydown = e => { if (e.key === 'Enter' && e.target === card) this.openPage(p, r); };
    }
    return card;
  },

  // v296: "71%" of this week's schedule, "—" not followed yet, '' none.
  schedPct(uid) {
    const x = this.scheds?.[uid];
    if (!x) return '';
    if (!x.following) return t('ts_row_wait');
    const sch = cleanSchedule(x.blocks), total = [0, 1, 2, 3, 4, 5, 6].reduce((a, i) => a + dayMinutes(sch[i]), 0);
    const e = x.progress?.[weekStart(dayStr())];
    return total ? `${Math.round(Math.min(e?.done || 0, total) / total * 100)}%` : '';
  },
  async refreshScheds() {
    try { this.scheds = plain(await fetchSchedulesIGave()); } catch { return; }
    if (activeScreen === 'students') this.renderStudents();
  },

  // "42 min" / "1 h 05 min".
  fmtMin(sec) {
    const m = Math.round((sec || 0) / 60);
    if (m < 60) return t('stu_min').replace('{n}', m);
    return t('stu_h_min').replace('{h}', Math.floor(m / 60)).replace('{m}', String(m % 60).padStart(2, '0'));
  },

  // ── the student page ─────────────────
  // One scrolling modal: ratings (each opens the Profile chart with the
  // student's history), practice time (14-day bars + 30-day areas), puzzle
  // themes weakest first. `self` = the student looking at their own summary.
  // `assign` opens the assign sheet on that kind at once (back from the board
  // editor with a position, hwPositionBack).
  openPage(p, r, { self = false, assign = null } = {}) {
    const num = v => (typeof v === 'number' ? String(Math.round(v)) : '—');
    return modal((box, close) => {
      box.classList.add('stu-page');
      const head = document.createElement('div');
      head.className = 'stu-page-head';
      head.innerHTML = this.nameHtml(p) +
        `<p class="stu-card-foot">${esc(self ? t('stu_self_note')
          : t('stu_updated').replace('{u}', this.ago(tsMs(r.updatedAt))))}</p>`;
      box.appendChild(head);

      // Ratings — the same four tiles as the card, each opening a chart.
      const tiles = document.createElement('div');
      tiles.className = 'stu-stats stu-page-tiles';
      const charts = [
        ['stu_r_puzzles', r.puzzleElo, 'puzzleEloHistory', 'puzzle_elo'],
        ['stu_r_openings', r.openingEloAvg, 'openingEloHistory', 'opening_elo'],
        ['stu_r_endgames', r.endgameEloAvg, 'endgameEloHistory', 'endgame_elo'],
        ['stu_r_blind', r.blindfoldElo, 'blindfoldEloHistory', 'blindfold_elo'],
      ];
      for (const [key, v, hk, tk] of charts) {
        const b = document.createElement('button');
        b.className = 'stu-stat';
        b.innerHTML = `<span>${esc(t(key))}</span><b>${num(v)}</b><i aria-hidden="true">📈</i>`;
        b.onclick = () => openEloHistoryModal(r[hk], tk, { share: false });
        tiles.appendChild(b);
      }
      box.append(this.pageHead('stu_ratings', 'stu_ratings_hint'), tiles);
      const counts = document.createElement('p');
      counts.className = 'stu-card-foot stu-page-counts';
      counts.textContent = t('stu_counts')
        .replace('{s}', r.streakCount || 0).replace('{b}', r.bestStreak || 0)
        .replace('{p}', (r.puzzlesSolvedCount || 0).toLocaleString())
        .replace('{a}', (r.puzzleAttemptCount || 0).toLocaleString());
      box.appendChild(counts);

      box.append(this.pageHead('stu_time'), this.minutesBlock(r.activeTime));
      box.append(this.pageHead('stu_themes', 'stu_themes_hint'), this.themesBlock(r));

      // Teacher only: what I gave this student, and Assign. Opening the page
      // also clears the "finished since last time" dot for this student.
      if (!self) {
        box.append(this.pageHead('hw_title', 'hw_title_hint'), this.teacherHwBlock(p, r, close, assign));
        box.append(this.pageHead('ts_title', 'ts_hint'), TeacherSchedule.section(p, this));
        if ((r.hwDone || 0) !== (this.doneSeen[p.uid] || 0)) {
          this.doneSeen[p.uid] = r.hwDone || 0;
          this.writeCache();
          this.paintDot();
          if (activeScreen === 'students') this.renderStudents();
        }
      }

      const actions = document.createElement('div');
      actions.className = 'stu-page-actions';
      if (!self) {
        const rm = document.createElement('button');
        rm.className = 'btn danger';
        rm.textContent = t('stu_remove');
        rm.onclick = () => { close(null); this.remove(p); };
        actions.appendChild(rm);
      }
      const ok = document.createElement('button');
      ok.className = 'btn primary';
      ok.textContent = t('close');
      ok.onclick = () => close(null);
      actions.appendChild(ok);
      box.appendChild(actions);
    });
  },

  // ── homework: shared pieces ─────────────
  themeName(id) {
    const k = 'theme_' + id;
    return t(k) !== k ? t(k) : id;
  },

  // "10 puzzles · Fork, Pin · rated 1200–1500" / "Task — …".
  hwWhat(h, forTeacher = false) {
    if (h.kind === 'chapter') {
      if (this.hwGone.has(h.id)) return t('hw_chapter_gone');
      const side = this.hwPracticeSide(h);
      if (side) return t(forTeacher ? 'hw_what_chapter_pr_t' : 'hw_what_chapter_pr').replace('{c}', t('hw_pos_' + side));
      return t(forTeacher ? 'hw_what_chapter_t' : 'hw_what_chapter');
    }
    if (h.kind === 'list') return t('hw_what_list').replace('{n}', this.hwTarget(h));
    if (h.kind === 'endgame') {
      const pos = this.hwEndgame(h);
      if (!pos) return t(forTeacher ? 'hw_endgame_gone_t' : 'hw_endgame_gone');
      // Many studies share a name ("Example 1", "Example 2"): the subtitle
      // is what tells them apart.
      const name = pos.name[getLang()] + (pos.subtitle ? ' · ' + pos.subtitle[getLang()] : '');
      return t(forTeacher ? 'hw_what_endgame_t' : 'hw_what_endgame').replace('{n}', name);
    }
    if (h.kind === 'opening' && this.hwOpening(h)) {
      const op = this.hwOpening(h);
      return t(forTeacher ? 'hw_what_opening_t' : 'hw_what_opening')
        .replace('{c}', t('hw_pos_' + op.color)).replace('{l}', t('level_names')[op.level]);
    }
    if (h.kind === 'position' && this.hwPosition(h)) {
      const pos = this.hwPosition(h);
      return t(forTeacher ? 'hw_what_position_t' : 'hw_what_position')
        .replace('{c}', t('hw_pos_' + pos.color)).replace('{l}', t('level_names')[pos.level]);
    }
    if (h.kind !== 'puzzles') return t(forTeacher ? 'hw_what_text_t' : 'hw_what_text');
    const p = h.params || {};
    const themes = Array.isArray(p.themes) && p.themes.length
      ? p.themes.map(x => this.themeName(x)).join(', ') : t('hw_any_theme');
    return t('hw_what_puzzles').replace('{n}', p.count).replace('{t}', themes)
      .replace('{a}', p.minRating).replace('{b}', p.maxRating);
  },

  // 'YYYY-MM-DD' or milliseconds → "7 Oct", in the app's language.
  fmtDay(v) {
    const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
      ? new Date(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10)) : new Date(tsMs(v));
    if (isNaN(d)) return '';
    return d.toLocaleDateString(getLang() === 'es' ? 'es' : 'en', { day: 'numeric', month: 'short' });
  },

  // Bar + "3/10 · ⏱ 12 min". A text task shows Open/Done instead of 0/1.
  hwProgressHtml(h, forTeacher = false) {
    const target = this.hwTarget(h);
    const done = Math.min(target, h.done || 0);
    const pct = h.status === 'done' ? 100 : Math.round(done / target * 100);
    const left = h.kind === 'puzzles' || h.kind === 'list' ? t('hw_progress').replace('{d}', done).replace('{n}', target)
      : t(h.status === 'done' ? 'hw_status_done' : 'hw_status_open');
    return `<div class="hw-prog"><i><b style="width:${pct}%"></b></i>` +
      `<em>${esc(left + this.hwEndgameDetail(h) + (forTeacher ? this.hwPositionDetail(h) : ''))} · ${esc(t('hw_time').replace('{m}', this.fmtMin(h.seconds)))}</em></div>`;
  },

  // A 'position' homework's game, or null unless it is exactly what the app
  // stores ({ fen, color, level }): everything on a homework came off the
  // network, and the card must never start a game from anything else.
  hwPosition(h) {
    const p = h.params;
    if (h.kind !== 'position' || !p || typeof p.fen !== 'string') return null;
    if ((p.color !== 'w' && p.color !== 'b') || !Number.isInteger(p.level) || p.level < 0 || p.level > 7) return null;
    return { fen: p.fen, color: p.color, level: p.level };
  },

  // How a 'position' game ended, as the student's phone reported it:
  // { outcome, end, moves } or null. `moves` is UCI, one space between.
  hwGame(h) {
    const g = h.kind === 'position' && h.status === 'done' ? h.game : null;
    if (!g || !['win', 'loss', 'draw'].includes(g.outcome) || !POSITION_ENDS.includes(g.end)) return null;
    const moves = typeof g.moves === 'string' && /^([a-h][1-8][a-h][1-8][qrbn]?( |$))*$/.test(g.moves) ? g.moves : '';
    return { outcome: g.outcome, end: g.end, moves };
  },

  // " · Won · Checkmate · 34 moves", for the teacher. A draw's reason already
  // says it is one ("Draw by stalemate").
  hwPositionDetail(h) {
    const g = this.hwGame(h);
    if (!g) return '';
    const n = Math.ceil(g.moves.split(' ').filter(Boolean).length / 2);
    return ' · ' + (g.outcome === 'draw' ? '' : t('hw_pos_' + g.outcome) + ' · ') + t('history_end_' + g.end) +
      ' · ' + t(n === 1 ? 'hw_pos_move' : 'hw_pos_moves').replace('{n}', n);
  },

  // "Open game": the student's game on the Analysis board, under both names.
  hwOpenGame(h, p) {
    const pos = this.hwPosition(h), g = this.hwGame(h);
    if (!pos || !g || !g.moves) return false;
    const bot = `Stockfish (${t('level_names')[pos.level]})`;
    const won = g.outcome === 'win' ? pos.color : pos.color === 'w' ? 'b' : 'w';
    return Play.openHomeworkGame({
      fen: pos.fen, moves: g.moves,
      white: pos.color === 'w' ? p.profileName : bot, black: pos.color === 'b' ? p.profileName : bot,
      result: g.outcome === 'draw' ? '1/2-1/2' : won === 'w' ? '1-0' : '0-1',
    });
  },

  // The endgame a homework points at, or null when the app no longer has it
  // (the card then says so and can be ticked off, as a deleted chapter is).
  hwEndgame(h) {
    const id = h.params && h.params.endgameId;
    return ENDGAMES.find(e => e.id === id) || null;
  },

  // " · 3 tries · 1 mistake": practices started, and the wrong moves of the
  // one that solved it. Written by the student's phone, like all progress.
  // A practice-mode chapter reports its mistakes the same way (no tries).
  hwEndgameDetail(h) {
    if (h.kind !== 'endgame' && h.kind !== 'opening' && !this.hwPracticeSide(h)) return '';
    let s = '';
    if (h.tries > 0) s += ' · ' + t(h.tries === 1 ? 'hw_eg_try' : 'hw_eg_tries').replace('{n}', h.tries);
    if (h.status === 'done' && Number.isInteger(h.mistakes)) {
      s += ' · ' + (h.mistakes === 0 ? t('hw_eg_clean')
        : t(h.mistakes === 1 ? 'hw_eg_mistake' : 'hw_eg_mistakes').replace('{n}', h.mistakes));
    }
    return s;
  },

  hwSub(h, who) {
    const bits = [];
    if (who) bits.push(t('hw_from').replace('{n}', who.profileName));
    if (h.status === 'done') { if (h.completedAt) bits.push(t('hw_done_on').replace('{d}', this.fmtDay(h.completedAt))); }
    else if (h.dueDate) bits.push(t('hw_due').replace('{d}', this.fmtDay(h.dueDate)));
    return bits.join(' · ');
  },

  hwRowHtml(h, who, forTeacher) {
    const ico = { puzzles: '🧩', list: '🎯', chapter: '📖', endgame: '♟', position: '🤖', opening: '♘' }[h.kind] || '📝';
    return `<span class="hw-ico" aria-hidden="true">${ico}</span>` +
      `<span class="fr-name">${esc(h.title)}<span class="fr-sub">${esc(this.hwSub(h, who))}</span></span>` +
      `<p class="hw-what">${esc(this.hwWhat(h, forTeacher))}</p>` +
      (h.note ? `<p class="hw-note">${esc(h.note)}</p>` : '') +
      this.hwProgressHtml(h, forTeacher);
  },

  // ── homework: the student's side ────────
  // Open cards (due soonest first) with Start / Mark done; finished ones
  // folded underneath. Shown while I have a teacher or any homework.
  renderHomework() {
    const el = $('stu-hw-list');
    el.innerHTML = '';
    const show = this.hasTeacher() || this.homework.length > 0;
    $('stu-hw').classList.toggle('hidden', !show);
    if (!show) return;
    const key = h => `${h.dueDate || '9999'}|${String(tsMs(h.createdAt)).padStart(15, '0')}`;
    const open = this.homework.filter(h => h.status === 'open').sort((a, b) => key(a).localeCompare(key(b)));
    const done = this.homework.filter(h => h.status !== 'open')
      .sort((a, b) => tsMs(b.completedAt) - tsMs(a.completedAt));
    if (!open.length) {
      const p = document.createElement('p');
      p.className = 'hint empty-note';
      p.textContent = t('hw_none_open');
      el.appendChild(p);
    }
    for (const h of open) el.appendChild(this.hwCard(h));
    if (done.length) {
      const det = document.createElement('details');
      det.className = 'hw-done-list';
      det.innerHTML = `<summary>${esc(t('hw_done_n').replace('{n}', done.length))}</summary>`;
      for (const h of done) {
        const row = document.createElement('div');
        row.className = 'fr-row stack hw-card done';
        row.innerHTML = this.hwRowHtml(h, this.who(h.teacherUid), false);
        det.appendChild(row);
      }
      el.appendChild(det);
    }
    // Seen = on screen. Clears the gold dot for these.
    if (activeScreen === 'students' && open.some(h => !this.hwSeen.includes(h.id))) {
      this.hwSeen = open.map(h => h.id);
      this.writeCache();
      this.paintDot();
    }
  },

  hwCard(h) {
    const card = document.createElement('div');
    card.className = 'fr-row stack hw-card' + (this.hwRun && this.hwRun.id === h.id ? ' running' : '');
    card.innerHTML = this.hwRowHtml(h, this.who(h.teacherUid), false) +
      `<span class="fr-actions"><button class="btn small primary"></button></span>`;
    const btn = card.querySelector('.fr-actions .btn');
    if (h.kind === 'puzzles' || h.kind === 'list') {
      btn.textContent = t(h.done > 0 ? 'hw_continue' : 'hw_start');
      btn.onclick = () => this.hwStart(h);
    } else if (h.kind === 'chapter' && !this.hwGone.has(h.id)) {
      btn.textContent = t('hw_open_chapter');
      btn.onclick = () => this.hwOpenChapter(h, btn);
    } else if (h.kind === 'endgame' && this.hwEndgame(h)) {
      btn.textContent = t('hw_open_chapter');
      btn.onclick = () => this.hwOpenEndgame(h);
    } else if (h.kind === 'opening' && this.hwOpening(h)) {
      btn.textContent = t('hw_op_play');
      btn.onclick = () => this.hwOpenOpening(h);
    } else if (this.hwPosition(h)) {
      btn.textContent = t('hw_pos_play');
      btn.onclick = () => this.hwOpenPosition(h);
    } else {
      // A text task, or a chapter or an endgame that is no longer there (plan
      // 3.6): the student ticks it off, and the confirm says nobody can check it.
      btn.textContent = t('hw_mark_done');
      btn.onclick = () => this.markTextDone(h, btn);
    }
    return card;
  },

  // Start = Puzzles in homework mode (the player's own theme filter and
  // Difficulty are left alone). Seconds are counted here, once a second, while
  // Puzzles is on screen in homework mode and js/activity.js says the player
  // is practising — the same idle rule as the minutes, no second detector.
  hwStart(h) {
    this.hwBegin(h);
    if (h.kind === 'list') {
      // Hand-picked: the puzzles themselves, in the teacher's order, minus the
      // ones already solved. No rating bands to load. v273: in the mode the
      // teacher chose, with the engine's moves they allowed.
      const p = h.params || {};
      const run = {
        id: h.id, title: h.title, list: this.hwList(h),
        doneIds: Array.isArray(h.doneIds) ? [...h.doneIds] : [],
        count: this.hwTarget(h), done: h.done || 0,
        engine: Number.isInteger(p.engine) ? Math.max(0, Math.min(MAX_ENGINE_MOVES, p.engine)) : 0,
      };
      if (p.mode === 'blind') Blind.startHomework(run);
      else if (p.mode === 'sealed') CalcUI.startHomework(run);
      else Puzzles.startHomework(run);
      return;
    }
    const p = h.params || {};
    Puzzles.startHomework({
      id: h.id, title: h.title,
      themes: Array.isArray(p.themes) ? p.themes.filter(x => typeof x === 'string') : [],
      minRating: typeof p.minRating === 'number' ? p.minRating : 0,
      maxRating: typeof p.maxRating === 'number' ? p.maxRating : 4000,
      count: this.hwTarget(h), done: h.done || 0,
    });
  },

  // One run at a time: starting another homework ends the one before.
  hwBegin(h) {
    if (this.hwRun && this.hwRun.id !== h.id) this.hwEnd();
    if (!this.hwRun) {
      this.hwRun = { id: h.id, kind: h.kind, addDone: 0, addSec: 0, addIds: [], counted: new Set(),
        addTries: 0, mistakes: null,              // an endgame's detail
        game: null,                               // a position's finished game
        addResults: [], pzId: null, pzSec: 0,     // stage 6: per-puzzle results + this puzzle's seconds
        timer: setInterval(() => this.hwTick(), 1000) };
    }
    return this.hwRun;
  },

  // Whatever is running, stopped the way it started.
  hwEnd() {
    if (Puzzles.homework) Puzzles.exitHomework();   // → hwStop()
    else if (Blind.homework) Blind.exitHomework();
    else if (CalcUI.homework) CalcUI.exitHomework();
    else this.hwStop();
  },

  // Is the player on the task right now? Puzzles in homework mode, the
  // homework's chapter on the Analysis board, or its endgame open in Learn.
  hwOnTask(run) {
    if (run.kind === 'position') return activeScreen === 'play' && Play.hwId === run.id && !Play.over;
    if (run.kind === 'opening') return activeScreen === 'trainer' && $('screen-trainer').dataset.view === 'study';
    if (run.kind === 'endgame') {
      return activeScreen === 'endgame' && !!Endgame.current && Endgame.current.id === run.endgameId
        && !$('endgame-viewer-view').classList.contains('hidden');
    }
    if (run.kind === 'chapter') {
      const ctx = Masterclass.chapterCtx();
      return activeScreen === 'analysis' && !!ctx && ctx.mcId === run.mcId && ctx.chapterId === run.chapterId;
    }
    return (activeScreen === 'puzzles' && !!Puzzles.homework) || (activeScreen === 'blind' && !!Blind.homework)
      || (activeScreen === 'calc' && !!CalcUI.homework);
  },

  hwTick() {
    const run = this.hwRun;
    if (!run) return;
    if (this.hwOnTask(run)) {
      if (!Activity.current()) return;
      run.addSec++;
      // The same practising second, also on the puzzle on the board (stage 6).
      const cur = activeScreen === 'blind' ? Blind.current : activeScreen === 'calc' ? CalcUI.current : Puzzles.current;
      const id = cur ? cur.id : null;
      if (id !== run.pzId) { run.pzId = id; run.pzSec = 0; }
      run.pzSec++;
    } else if (run.addDone || run.addSec || run.addResults.length || run.addTries) {
      this.hwSave();                      // left the task: save the bundle
    }
  },

  // Stage 6. Puzzles.log() calls this once for every homework puzzle that
  // ENDS — solved first try (ok), or not: solved after a mistake or a hint,
  // solution shown, or left after a wrong move. A puzzle skipped untouched is
  // not an attempt. Wrong ones do not count toward `done` (Adrian's choice);
  // they are only shown to the teacher. Past the caps the detail stops and
  // the count carries on.
  hwResult(puzzle, ok) {
    const run = this.hwRun;
    const h = run && this.homework.find(x => x.id === run.id);
    if (!h || h.status !== 'open' || (h.kind !== 'puzzles' && h.kind !== 'list')) return;
    const secs = run.pzId === puzzle.id ? run.pzSec : 0;
    run.pzSec = 0;
    const s = packResult(puzzle, ok, secs);
    const all = Array.isArray(h.results) ? h.results : (h.results = []);
    if (!s || all.includes(s) || all.length >= MAX_HW_RESULTS) return;
    if (all.reduce((n, x) => n + x.length + 1, 0) + s.length > MAX_HW_RESULTS_CHARS) return;
    all.push(s);
    run.addResults.push(s);
    // A first-try solve goes on to hwSolved(), which saves; a miss saves here.
    if (ok) return;
    if (run.addResults.length >= HW_SAVE_EVERY) this.hwSave();
    else this.writeCache();
  },

  // Called from the Puzzles first-try-solve branch (js/app.js) when the puzzle
  // matches the running homework. Counted at the moment of solving (plan 3.2).
  hwSolved(puzzleId) {
    const run = this.hwRun;
    const h = run && this.homework.find(x => x.id === run.id);
    if (!h || h.status !== 'open' || run.counted.has(puzzleId)) return;
    run.counted.add(puzzleId);
    const target = this.hwTarget(h);
    if ((h.done || 0) >= target) return;
    if (h.kind === 'list') {
      const ids = Array.isArray(h.doneIds) ? h.doneIds : (h.doneIds = []);
      if (ids.includes(puzzleId)) return;
      ids.push(puzzleId);
      run.addIds.push(puzzleId);
    }
    h.done = (h.done || 0) + 1;
    run.addDone++;
    if (Puzzles.homework) {
      Puzzles.homework.done = h.done;
      const pids = Puzzles.homework.doneIds;
      if (pids && !pids.includes(puzzleId)) pids.push(puzzleId);
      Puzzles.paintHomework();
    }
    if (h.done >= target) { this.hwFinish(h); return; }
    if (run.addDone >= HW_SAVE_EVERY || run.addResults.length >= HW_SAVE_EVERY) this.hwSave();
    else this.writeCache();
  },

  // One bundled write. Not awaited: offline, Firestore holds the write and
  // sends it when the connection is back. The counters use increment(), so a
  // bundle can never overwrite another phone's.
  hwSave({ finish = false } = {}) {
    const run = this.hwRun;
    if (!run) return;
    const addDone = run.addDone, addSeconds = run.addSec, addIds = run.addIds, addResults = run.addResults;
    const addTries = run.addTries;
    run.addDone = 0; run.addSec = 0; run.addIds = []; run.addResults = []; run.addTries = 0;
    const h = this.homework.find(x => x.id === run.id);
    if (h) h.seconds = Math.min(360000, (h.seconds || 0) + addSeconds);
    if (!addDone && !addSeconds && !finish && !addResults.length && !addTries) return;
    saveHomeworkProgress(run.id, { addDone, addSeconds, finish, addIds, addResults, addTries, mistakes: run.mistakes, game: run.game })
      .catch(e => console.error('Saving homework progress failed', e));
    this.writeCache();
  },

  hwFinish(h) {
    h.status = 'done';
    h.completedAt = Date.now();
    this.hwSave({ finish: true });
    toast(t('hw_finished').replace('{n}', h.title), 3200);
    // The teacher's roster reads hwDone from the summary: publish now.
    this.saveHwCounts().then(() => { if (this.hasTeacher()) this.publish(); });
    this.hwEnd();
  },

  // Puzzles.exitHomework() calls this: save what is pending, stop the clock.
  hwStop() {
    const run = this.hwRun;
    if (!run) return;
    this.hwSave();
    clearInterval(run.timer);
    this.hwRun = null;
    if (activeScreen === 'students') this.render();
  },

  // Account changed: nothing pending belongs to the new account.
  hwDrop() {
    if (this.hwRun) clearInterval(this.hwRun.timer);
    this.hwRun = null;
    Puzzles.exitHomework();
  },

  // ── chapter homework (stage 5) ──
  // Open = the class's chapter on the Analysis board, rewound to the start.
  // Counted when the board reaches the last move of the MAIN line after that
  // (plan 3.2: "opened from the homework card" + "reached the end"). The app
  // cannot know whether it was understood, and the plan says so.
  //
  // Practice mode (params.practice 'w'|'b'): the student plays that side of
  // the MAIN line from memory instead (Analysis.startPractice). Stepping to
  // the end does not count then; reaching the end of the practice does,
  // whatever the mistakes and 👁 Show me cost — those go to the teacher.
  hwPracticeSide(h) {
    const s = h.kind === 'chapter' && h.params ? h.params.practice : null;
    return s === 'w' || s === 'b' ? s : null;
  },

  async hwOpenChapter(h, btn) {
    if (!this.online()) return;
    const p = h.params || {};
    const side = this.hwPracticeSide(h);
    if (btn) btn.disabled = true;
    const res = await Masterclass.openForHomework(p.mcId, p.chapterId,
      side, side && (misses => this.hwPracticeDone(h.id, misses)));
    if (btn) btn.disabled = false;
    if (res === 'gone') {
      // Deleted class or chapter, or I am no longer in it (plan 3.6).
      this.hwGone.add(h.id);
      toast(t('hw_chapter_gone'));
      this.render();
      return;
    }
    if (res !== 'ok') { toast(t('stu_try_again')); return; }
    const run = this.hwBegin(h);
    run.mcId = p.mcId; run.chapterId = p.chapterId;
    // Armed only now: opening lands on the end of the game (loadTree), and
    // openForHomework() rewinds it — neither board may count. A practice is
    // never armed: only hwPracticeDone() finishes it.
    run.armed = !side;
  },

  // Analysis calls this when a practice of the homework's chapter reaches the
  // end. The run is (re)started here, so it still counts if the student left
  // for something else and came back to the practice still on the board.
  hwPracticeDone(hwId, misses) {
    const h = this.homework.find(x => x.id === hwId);
    if (!h || h.status !== 'open') return;
    const run = this.hwBegin(h);
    run.mcId = h.params.mcId; run.chapterId = h.params.chapterId;
    h.done = 1;
    run.addDone = 1;
    h.mistakes = run.mistakes = Math.max(0, Math.min(999, Math.round(misses) || 0));
    this.hwFinish(h);
  },

  // Masterclass.onBoardChange() calls this on every board change of a
  // chapter (Analysis.refresh() is the one choke point).
  hwChapterStep(mcId, chapterId, tree) {
    const run = this.hwRun;
    if (!run || run.kind !== 'chapter' || !run.armed) return;
    if (run.mcId !== mcId || run.chapterId !== chapterId || !tree) return;
    if (!atMainLineEnd(tree)) return;
    const h = this.homework.find(x => x.id === run.id);
    if (!h || h.status !== 'open') return;
    run.armed = false;
    h.done = 1;
    run.addDone = 1;
    this.hwFinish(h);
  },

  // ── endgame homework ──
  // Open = that study in the Learn tab, as Home's discovery card opens one.
  // Done when a PRACTICE of it ends in success (Endgame.finishPractice, the
  // only place that knows): wrong moves on the way are taken back there and
  // do not stop it counting — they are reported instead. It counts however
  // the student got to the study, from this card or through the Learn tab.
  hwOpenEndgame(h) {
    const pos = this.hwEndgame(h);
    if (!pos) { this.render(); return; }
    const run = this.hwBegin(h);
    run.endgameId = pos.id;
    showScreen('endgame');
    Endgame.category = pos.category;
    Endgame.openPosition(pos);
  },

  hwOpenEndgames(endgameId) {
    return this.homework.filter(h => h.status === 'open' && h.kind === 'endgame'
      && !!h.params && h.params.endgameId === endgameId);
  },

  // Endgame.startPractice() calls this: one more try. The walkthrough never
  // starts a practice, so watching is not a try.
  hwEndgameTry(endgameId) {
    const h = this.hwOpenEndgames(endgameId)[0];
    if (!h) return;
    const run = this.hwBegin(h);
    run.endgameId = endgameId;
    if ((h.tries || 0) >= 999) return;      // the rules stop at 1000
    h.tries = (h.tries || 0) + 1;
    run.addTries++;
    this.writeCache();
  },

  // Endgame.finishPractice() calls this. A failed practice (resigned, or
  // mated after leaving the line) leaves the homework open; its try is saved.
  hwEndgameDone(endgameId, success, mistakes) {
    const open = this.hwOpenEndgames(endgameId);
    if (!open.length) return;
    if (!success) { if (this.hwRun && this.hwRun.kind === 'endgame') this.hwSave(); return; }
    // Two teachers can give the same endgame: one solve finishes both.
    for (const h of open) {
      const run = this.hwBegin(h);
      run.endgameId = endgameId;
      if (!h.tries) { h.tries = 1; run.addTries = 1; }
      h.done = 1;
      run.addDone = 1;
      h.mistakes = run.mistakes = Math.max(0, Math.min(999, Math.round(mistakes) || 0));
      this.hwFinish(h);
    }
  },

  // ── opening homework (v362) ──
  // Played as the Openings tab's Study: the line from memory on the
  // teacher's side, the engine at the teacher's level once it ends. Done the
  // first time the whole line is played without leaving it (Adrian chose
  // "A", 2026-12-15); a try that leaves it is counted and the task stays open.
  hwOpening(h) {
    const p = h.params;
    if (!p || typeof p.line !== 'string' || !p.line || !['w', 'b'].includes(p.color)) return null;
    const level = Number.isInteger(p.level) && p.level >= 0 && p.level <= 7 ? p.level : 2;
    return { line: p.line, color: p.color, level };
  },
  hwOpenOpenings(line, color) {
    return this.homework.filter(h => h.status === 'open' && h.kind === 'opening'
      && !!h.params && h.params.line === line && h.params.color === color);
  },
  async hwOpenOpening(h) {
    const op = this.hwOpening(h);
    if (!op) { this.render(); return; }
    const run = this.hwBegin(h);
    run.line = op.line;
    showScreen('trainer');
    const { OpeningLib } = await import('./opening-lib-ui.js');
    await OpeningLib.startHomework(op);
    toast(t('hw_op_go'), 3500);
  },
  // OpeningLib.startStudy() calls this: one more try.
  hwOpeningTry(line, color) {
    const h = this.hwOpenOpenings(line, color)[0];
    if (!h) return;
    const run = this.hwBegin(h);
    run.line = line;
    if ((h.tries || 0) >= 999) return;      // the rules stop at 1000
    h.tries = (h.tries || 0) + 1;
    run.addTries++;
    this.writeCache();
  },
  // …and this when the game leaves the book: ok = the whole line was played.
  hwOpeningResult(line, color, ok) {
    const open = this.hwOpenOpenings(line, color);
    if (!open.length) return;
    if (!ok) {
      toast(t('hw_op_missed'), 4500);
      if (this.hwRun && this.hwRun.kind === 'opening') this.hwSave();
      return;
    }
    for (const h of open) {
      const run = this.hwBegin(h);
      run.line = line;
      if (!h.tries) { h.tries = 1; run.addTries = 1; }
      h.done = 1;
      run.addDone = 1;
      this.hwFinish(h);
    }
  },

  // ── position homework ──
  // Play = that position against the computer, on the teacher's side and level
  // (Play.startHomework): no clock, no taking back. Done when the game ENDS —
  // mate, draw or resignation, whatever the result (Play.finish, the only
  // place that knows). A game left in the middle does not count: the card
  // starts it again from the position.
  hwOpenPosition(h) {
    const pos = this.hwPosition(h);
    if (!pos) { this.render(); return; }
    this.hwBegin(h);
    Play.startHomework({ id: h.id, ...pos });
  },

  // Play.finish() calls this. The rules take the game once, on the write that
  // finishes the homework; past their bound the moves stay behind and the
  // result still goes.
  hwPositionDone(id, { outcome, end, moves }) {
    const h = this.homework.find(x => x.id === id);
    if (!h || h.status !== 'open' || h.kind !== 'position') return;
    const run = this.hwBegin(h);
    h.done = 1;
    run.addDone = 1;
    h.game = run.game = { outcome, end, moves: moves.length <= MAX_HW_GAME_CHARS ? moves : '' };
    this.hwFinish(h);
  },

  // The board editor's two exits in homework mode (Setup.done / Cancel): back
  // to that student's page with the assign sheet open on Position. `fen` is
  // the position chosen, or null when the editor was cancelled.
  hwPositionBack(uid, fen) {
    if (fen) this.hwPos[uid] = fen;
    showScreen('students');
    // A whole group's position (session 2): back to that group's sheet.
    if (uid.startsWith('grp:')) {
      const g = this.groups.find(x => 'grp:' + x.id === uid);
      if (g && g.id === this.groupSel) this.groupHomework(g, 'position');
      return;
    }
    const r = this.reports[uid];
    const link = this.asTeacher.find(l => l.studentUid === uid && l.status === 'active');
    if (r && link) this.openPage(this.who(uid), r, { assign: 'position' });
  },

  // A text task has no proof — the student ticks it, and the confirm says so.
  async markTextDone(h, btn) {
    if (!this.online()) return;
    if (!await askConfirm(t('hw_mark_done_confirm').replace('{n}', esc(h.title)))) return;
    this.freeze(btn);
    try {
      await saveHomeworkProgress(h.id, { addDone: 1, finish: true });
      h.done = 1; h.status = 'done'; h.completedAt = Date.now();
      await this.saveHwCounts();
      await this.writeCache();
      toast(t('hw_finished').replace('{n}', h.title));
      if (this.hasTeacher()) this.publish();
    } catch (e) {
      console.error('Marking homework done failed', e);
      toast(t('stu_try_again'));
    }
    this.render();
  },

  // ── homework: the teacher's side (on the student page) ──
  // Fetched when the page opens (≤ 1 read per homework), not with the roster.
  // The last list fetched is kept (kv cache), so offline shows it instead of
  // nothing.
  teacherHwBlock(p, r, closePage, assign = null) {
    const wrap = document.createElement('div');
    wrap.className = 'hw-teacher';
    const add = document.createElement('button');
    add.className = 'btn primary btn-wide';
    add.textContent = t('hw_assign');
    // A list collected from my puzzle log, waiting to be sent (stage 5).
    const send = document.createElement('button');
    send.className = 'btn btn-wide hw-send-list';
    const paintSend = () => {
      const n = (this.hwDraft[p.uid] || []).length;
      send.classList.toggle('hidden', !n);
      send.textContent = t('hw_list_ready').replace('{n}', n);
    };
    paintSend();
    const list = document.createElement('div');
    list.className = 'list';
    wrap.append(add, send, list);
    let items = this.hwGiven[p.uid] || null;
    const note = key => {
      list.innerHTML = `<p class="hint">${esc(t(key))}</p>`;
    };
    const draw = () => {
      if (!items) { note(navigator.onLine ? 'hw_loading_list' : 'hw_offline_list'); return; }
      if (!items.length) { note('hw_none_given'); return; }
      list.innerHTML = navigator.onLine ? ''
        : `<p class="hint">${esc(t('stu_offline_saved'))}</p>`;
      const sorted = [...items].sort((a, b) =>
        (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || tsMs(b.createdAt) - tsMs(a.createdAt));
      for (const h of sorted) {
        const row = document.createElement('div');
        row.className = 'fr-row stack hw-card' + (h.status === 'open' ? '' : ' done');
        // Results (stage 6): how each puzzle went. Puzzle kinds only — a
        // task or a chapter has nothing to list.
        const detail = h.kind === 'puzzles' || h.kind === 'list';
        // A finished position: the game itself, on the Analysis board.
        const game = this.hwGame(h);
        row.innerHTML = this.hwRowHtml(h, null, true) +
          `<span class="fr-actions">` +
          (detail ? `<button class="btn small hw-results">${esc(t('hwr_open'))}</button>` : '') +
          (game && game.moves ? `<button class="btn small hw-game">${esc(t('hw_pos_open_game'))}</button>` : '') +
          `<button class="btn small danger">${esc(t('hw_delete'))}</button></span>`;
        if (detail) row.querySelector('.hw-results').onclick = () => this.resultsSheet(h, p);
        if (game && game.moves) {
          row.querySelector('.hw-game').onclick = () => {
            if (this.hwOpenGame(h, p)) closePage(null); else toast(t('stu_try_again'));
          };
        }
        row.querySelector('.fr-actions .btn.danger').onclick = () => this.deleteHw(h, refresh);
        list.appendChild(row);
      }
    };
    const refresh = async () => {
      if (!navigator.onLine || !Auth.user) { draw(); return; }
      try {
        items = plain(await fetchHomeworkFor(p.uid));
        this.hwGiven[p.uid] = items;
        this.writeCache();
      } catch (e) {
        console.error('Loading homework failed', e);
        if (items) draw(); else note('stu_failed');
        return;
      }
      draw();
    };
    const give = async kind0 => {
      if (!this.online()) return;
      // Advisory cap (plan 3.1) — no rule can count.
      if (items && items.filter(h => h.status === 'open').length >= MAX_OPEN_HOMEWORK) {
        toast(t('hw_cap').replace('{n}', MAX_OPEN_HOMEWORK));
        return;
      }
      const spec = await this.assignSheet(p, r, kind0);
      paintSend();                        // the sheet can remove draft puzzles
      if (!spec) return;
      // "Chosen by me" with nothing chosen: off to the Puzzles tab to pick.
      if (spec.go) { closePage(null); showScreen(spec.go); return; }
      // Position: off to the board editor, which comes back here with it
      // (Setup.done → hwPositionBack).
      if (spec.setup) {
        this.hwForm[p.uid] = spec.form;
        closePage(null); Setup.open(this.hwPos[p.uid] || undefined, p.uid);
        return;
      }
      const { memberCount, ...task } = spec;
      try {
        if (task.kind === 'chapter') {
          // Only a class member can read the chapter: add them as a viewer
          // first (they already accepted me as their teacher).
          const res = await ensureViewer(task.params.mcId, p.uid, memberCount);
          if (res === 'full') { toast(t('hw_class_full').replace('{n}', MAX_MEMBERS_MC)); return; }
          if (res === 'failed') { toast(t('stu_try_again')); return; }
        }
        await assignHomework(p.uid, task);
        if (task.kind === 'list' && !task.mine) {
          delete this.hwDraft[p.uid];
          this.writeCache();
          paintSend();
        }
        if (task.kind === 'position') delete this.hwPos[p.uid];
        toast(t('hw_sent'));
      } catch (e) {
        console.error('Assigning homework failed', e);
        toast(t('stu_try_again'));
      }
      refresh();
    };
    add.onclick = () => give('puzzles');
    send.onclick = () => give('list');
    draw();
    refresh();
    if (assign) setTimeout(() => give(assign), 0);   // once the page is up
    return wrap;
  },

  async deleteHw(h, refresh) {
    if (!this.online()) return;
    if (!await askConfirm(t('hw_delete_confirm').replace('{n}', esc(h.title)))) return;
    try {
      await deleteHomework(h.id);
    } catch (e) {
      console.error('Deleting homework failed', e);
      toast(t('stu_try_again'));
    }
    refresh();
  },

  // The assign sheet. Resolves to {kind, title, note, params, dueDate} or
  // null. Bounds match the homework rule exactly (count 1–100, band 0–4000
  // with from ≤ to, ≤ 5 themes, title ≤ 80, note ≤ 500).
  assignSheet(p, r, kind0 = 'puzzles') {
    const base = typeof r.puzzleElo === 'number' ? r.puzzleElo : 1200;
    const lo0 = Math.max(400, Math.min(2700, Math.round((base - 150) / 50) * 50));
    // Themes the app names; the student's weakest first, then the rest.
    const rated = r.puzzleThemeElo && typeof r.puzzleThemeElo === 'object' ? r.puzzleThemeElo : {};
    const themes = TRACKED_THEMES.filter(x => t('theme_' + x) !== 'theme_' + x);
    const weak = themes.filter(x => typeof rated[x] === 'number').sort((a, b) => rated[a] - rated[b]);
    const ordered = [...weak, ...themes.filter(x => !weak.includes(x))];
    // Four buttons on top; Puzzles holds both "by theme and level" and "chosen
    // by me". The stored kinds do not change: the second one is still 'list'.
    if (!['chapter', 'list', 'endgame', 'position', 'opening'].includes(kind0)) kind0 = 'puzzles';
    const top0 = kind0 === 'list' ? 'puzzles' : kind0;
    const lang = getLang();
    let mode = kind0 === 'list' ? 'list' : 'puzzles';
    const ENGINE_DEFAULT = 3;
    return modal((box, close) => {
      box.classList.add('hw-sheet');
      box.innerHTML =
        `<h3>${esc(t('hw_assign_to').replace('{n}', p.profileName))}</h3>` +
        `<p class="hw-lead">${esc(t('hw_lead'))}</p>` +
        // v354: the four kinds as cards with a gold drawing each (the labels'
        // own emoji are dropped here: the robot one is blue).
        `<div class="seg hw-kind">` +
        ['puzzles', 'chapter', 'endgame', 'opening', 'position'].map(k =>
          `<button type="button" data-v="${k}"${k === top0 ? ' class="on"' : ''}><i aria-hidden="true">${HW_KIND_ICON[k]}</i>` +
          `<span>${esc(t('hw_kind_' + k).replace(/^\S+\s+/u, ''))}</span></button>`).join('') +
        `</div>` +
        `<div class="seg hw-mode">` +
        [['puzzles', 'hw_mode_theme'], ['list', 'hw_mode_list'], ['mine', 'hw_mode_mine']].map(([k, key]) =>
          `<button data-v="${k}"${k === mode ? ' class="on"' : ''}>${esc(t(key))}</button>`).join('') +
        `</div>` +
        `<div class="hw-ch hidden">` +
        `<label class="hw-label">${esc(t('hw_f_class'))}<select class="input hw-mc"></select></label>` +
        `<label class="hw-label">${esc(t('hw_f_chapter'))}<select class="input hw-chs"></select></label>` +
        `<p class="hint hw-ch-note"></p>` +
        `<label class="trainer-one hw-pr-tick"><input type="checkbox" class="hw-pr"><span>${esc(t('hw_f_practice'))}</span></label>` +
        `<div class="hw-pr-opts hidden">` +
        `<p class="hint">${esc(t('hw_f_practice_hint'))}</p>` +
        `<div class="hw-label">${esc(t('hw_f_pos_color'))}<div class="seg hw-ps-color hw-pr-color">` +
        ['w', 'b'].map(c => `<button type="button" data-v="${c}">${esc(t(c === 'w' ? 'white' : 'black'))}</button>`).join('') +
        `</div></div></div>` +
        `</div>` +
        `<div class="hw-eg hidden">` +
        `<label class="hw-label">${esc(t('hw_f_eg_cat'))}<select class="input hw-egc"></select></label>` +
        `<label class="hw-label">${esc(t('hw_f_eg'))}<select class="input hw-egs"></select></label>` +
        `</div>` +
        // v362: one line of the Openings library, my starred openings first.
        `<div class="hw-op hidden">` +
        `<label class="hw-label">${esc(t('hw_f_op'))}<select class="input hw-opo"><option>${esc(t('loading'))}</option></select></label>` +
        `<label class="hw-label">${esc(t('hw_f_op_line'))}<select class="input hw-opl"></select></label>` +
        `<p class="hint hw-op-moves"></p>` +
        `<div class="hw-label">${esc(t('hw_f_pos_color'))}<div class="seg hw-op-color">` +
        ['w', 'b'].map(c => `<button type="button" data-v="${c}">${esc(t(c === 'w' ? 'white' : 'black'))}</button>`).join('') +
        `</div></div>` +
        `<label class="hw-label">${esc(t('hw_f_op_level'))}<select class="input hw-op-lv">` +
        t('level_names').map((n, i) => `<option value="${i}"${i === 2 ? ' selected' : ''}>${i + 1} · ${esc(n)}</option>`).join('') +
        `</select></label>` +
        `<p class="hint">${esc(t('hw_op_hint'))}</p>` +
        `</div>` +
        `<div class="hw-ps hidden">` +
        `<span class="mini-board hw-ps-board"></span>` +
        `<p class="hint hw-ps-hint">${esc(t('hw_pos_hint'))}</p>` +
        `<button type="button" class="btn btn-wide hw-ps-set"></button>` +
        `<div class="hw-ps-opts">` +
        `<div class="hw-label">${esc(t('hw_f_pos_color'))}<div class="seg hw-ps-color">` +
        ['w', 'b'].map(c => `<button type="button" data-v="${c}">${esc(t(c === 'w' ? 'white' : 'black'))}</button>`).join('') +
        `</div></div>` +
        `<label class="hw-label">${esc(t('hw_f_pos_level'))}<select class="input hw-ps-lv">` +
        t('level_names').map((n, i) => `<option value="${i}"${i === 2 ? ' selected' : ''}>${i + 1} · ${esc(n)}</option>`).join('') +
        `</select></label>` +
        `</div></div>` +
        `<div class="hw-ls hidden"><div class="hw-label hw-ls-head"></div><div class="hw-ls-rows"></div></div>` +
        // v273: my own problems — a base, its problems to tick, how they are
        // played, and the engine's moves.
        `<div class="hw-cu hidden">` +
        `<label class="hw-label">${esc(t('hw_cu_base'))}<select class="input hw-cu-base"></select></label>` +
        `<p class="hint hw-cu-note"></p>` +
        `<div class="hw-label hw-cu-head"></div><div class="hw-cu-rows"></div>` +
        `<div class="hw-label">${esc(t('hw_cu_mode'))}<div class="seg hw-cu-mode">` +
        HW_MODES.map((m, i) => `<button type="button" data-v="${m}"${i ? '' : ' class="on"'}>${esc(t('hw_cu_mode_' + m))}</button>`).join('') +
        `</div></div>` +
        `<label class="trainer-one hw-cu-eng-tick"><input type="checkbox" class="hw-cu-eng"><span>${esc(t('hw_cu_engine'))}</span></label>` +
        `<label class="hw-label hw-cu-eng-n hidden">${esc(t('hw_cu_engine_n'))}` +
        `<input class="input hw-cu-n" type="number" inputmode="numeric" min="1" max="${MAX_ENGINE_MOVES}" value="${ENGINE_DEFAULT}"></label>` +
        `<p class="hint hw-cu-eng-hint"></p>` +
        `</div>` +
        `<div class="hw-pz">` +
        `<div class="hw-label">${esc(t('hw_f_count'))}<div class="hw-step">` +
        `<button type="button" class="hw-step-b" data-d="-1" aria-label="−">−</button>` +
        `<input class="input hw-count" type="number" inputmode="numeric" min="1" max="100" value="10" aria-label="${esc(t('hw_f_count'))}">` +
        `<button type="button" class="hw-step-b" data-d="1" aria-label="+">+</button></div></div>` +
        `<div class="hw-label">${esc(t('hw_f_band'))}` +
        (typeof r.puzzleElo === 'number' ? `<span class="hw-sub">${esc(t('hw_f_band_level').replace('{n}', p.profileName).replace('{v}', Math.round(r.puzzleElo)))}</span>` : '') +
        `<div class="hw-band">` +
        `<label>${esc(t('hw_f_from'))}<input class="input hw-min" type="number" inputmode="numeric" min="0" max="4000" step="50" value="${lo0}"></label>` +
        `<label>${esc(t('hw_f_to'))}<input class="input hw-max" type="number" inputmode="numeric" min="0" max="4000" step="50" value="${lo0 + 300}"></label>` +
        `</div></div>` +
        `<div class="hw-label">${esc(t('hw_f_themes'))}<span class="hw-sub">${esc(t('hw_f_themes_hint'))}</span>` +
        `<div class="hw-chips"></div></div>` +
        `</div>` +
        `<div class="hw-details"><div class="hw-sec">${esc(t('hw_details'))}</div>` +
        `<label class="hw-label"><span class="hw-title-lab">${esc(t('hw_f_title_auto'))}</span><input class="input hw-title" maxlength="80"></label>` +
        `<label class="hw-label">${esc(t('hw_f_note'))}<textarea class="input hw-note-in" maxlength="500" rows="2"></textarea></label>` +
        `<label class="hw-label">${esc(t('hw_f_due'))}<input class="input hw-due" type="date"></label></div>`;
      // − / + beside the number of puzzles, kept inside 1–100.
      box.querySelectorAll('.hw-step-b').forEach(b => b.onclick = () => {
        const inp = box.querySelector('.hw-count');
        inp.value = Math.max(1, Math.min(100, (parseInt(inp.value, 10) || 0) + +b.dataset.d));
      });
      const $$ = sel => box.querySelector(sel);
      let kind = kind0;
      const showKind = v => {
        kind = v;
        const inPuzzles = v === 'puzzles' || v === 'list' || v === 'mine';
        if (inPuzzles) mode = v;
        $$('.hw-mode').classList.toggle('hidden', !inPuzzles);
        $$('.hw-pz').classList.toggle('hidden', v !== 'puzzles');
        $$('.hw-ch').classList.toggle('hidden', v !== 'chapter');
        $$('.hw-eg').classList.toggle('hidden', v !== 'endgame');
        $$('.hw-ls').classList.toggle('hidden', v !== 'list');
        $$('.hw-cu').classList.toggle('hidden', v !== 'mine');
        if (v === 'mine') loadBases();
        $$('.hw-ps').classList.toggle('hidden', v !== 'position');
        $$('.hw-op').classList.toggle('hidden', v !== 'opening');
        if (v === 'opening') loadOpenings();
        if (v === 'chapter') loadClasses();
        if (v === 'list') drawList();
      };
      segInit($$('.hw-kind'), v => showKind(v === 'puzzles' ? mode : v));
      segInit($$('.hw-mode'), showKind);

      // ── Position: set up in the board editor (another screen: the sheet
      // closes with { setup } and hwPositionBack reopens it), then the
      // student's side — the side to move unless I say otherwise — and the
      // computer's level. Until there is a position, only the way to the editor.
      const posFen = this.hwPos[p.uid] || '';
      const posTurn = !posFen ? '' : posFen.split(' ')[1] === 'b' ? 'b' : 'w';
      // Back from the editor (the only way in on Position): what I had typed
      // is put back. Any other way in starts clean.
      const kept = kind0 === 'position' ? this.hwForm[p.uid] : null;
      delete this.hwForm[p.uid];
      $$('.hw-ps-board').classList.toggle('hidden', !posFen);
      $$('.hw-ps-hint').classList.toggle('hidden', !!posFen);
      $$('.hw-ps-opts').classList.toggle('hidden', !posFen);
      $$('.hw-ps-set').textContent = t(posFen ? 'hw_pos_change' : 'hw_pos_set');
      $$('.hw-ps-set').onclick = () => close({ setup: true, form: {
        title: $$('.hw-title').value, note: $$('.hw-note-in').value, due: $$('.hw-due').value,
        color: segValue($$('.hw-ps-color')), level: $$('.hw-ps-lv').value, turn: posTurn } });
      segInit($$('.hw-ps-color'), v => {
        $$('.hw-ps-board').innerHTML = miniBoardHtml(posFen.split(' ')[0], { flipped: v === 'b' });
      });
      if (posFen) {
        // The colour I had chosen stays while the side to move is the one it
        // was; a new side to move is proposed, as on a first visit.
        const side = kept && kept.color && kept.turn === posTurn ? kept.color : posTurn;
        $$(`.hw-ps-color [data-v="${side}"]`).classList.add('on');
        $$('.hw-ps-board').innerHTML = miniBoardHtml(posFen.split(' ')[0], { flipped: side === 'b' });
      }
      if (kept) {
        $$('.hw-title').value = kept.title; $$('.hw-note-in').value = kept.note; $$('.hw-due').value = kept.due;
        if (kept.turn) $$('.hw-ps-lv').value = kept.level;
      }

      // ── Endgame: a category of the Learn tab, then ONE of its studies, by
      // name and subtitle as the Learn tab lists them. All of it is in the app.
      const egCat = $$('.hw-egc'), egSel = $$('.hw-egs');
      // v361: my starred endgames as the first "category", when I have any.
      egCat.innerHTML = (Fav.count('endgame') ? `<option value="fav">★ ${esc(t('fav_title'))}</option>` : '') +
        ENDGAME_CATEGORIES.map(c =>
        `<option value="${esc(c)}">${esc(t('cat_' + c))}</option>`).join('');
      const fillEndgames = () => {
        egSel.innerHTML = ENDGAMES.filter(e => egCat.value === 'fav' ? Fav.has('endgame', e.id) : e.category === egCat.value).map(e =>
          `<option value="${esc(e.id)}">${esc(e.name[lang] + (e.subtitle ? ' — ' + e.subtitle[lang] : ''))}</option>`).join('');
      };
      egCat.onchange = fillEndgames;
      fillEndgames();

      // ── Opening (v362): the library is loaded the first time the tab shows.
      let opLines = [], opsLoaded = false;
      const opSel = $$('.hw-opo'), opLine = $$('.hw-opl'), opColor = $$('.hw-op-color');
      segInit(opColor);
      const paintMoves = () => {
        const x = opLines[+opLine.value];
        $$('.hw-op-moves').textContent = x ? x.moves : '';
      };
      const fillLines = async () => {
        const { OpeningLib } = await import('./opening-lib-ui.js');
        const o = +opSel.value;
        opLines = OpeningLib.hwLines(o);
        opLine.innerHTML = opLines.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join('');
        const side = OpeningLib.sideOf(o);
        opColor.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === side));
        paintMoves();
      };
      const loadOpenings = async () => {
        if (opsLoaded) return;
        opsLoaded = true;
        const { OpeningLib } = await import('./opening-lib-ui.js');
        const all = await OpeningLib.hwOpenings();
        if (!all.length) { opSel.innerHTML = `<option>${esc(t('lib_load_failed'))}</option>`; opsLoaded = false; return; }
        const opt = x => `<option value="${x.o}">${esc(x.name)}</option>`;
        const favs = all.filter(x => x.fav), rest = all.filter(x => !x.fav);
        opSel.innerHTML = favs.length
          ? `<optgroup label="★ ${esc(t('fav_title'))}">${favs.map(opt).join('')}</optgroup><optgroup label="${esc(t('hw_op_all'))}">${rest.map(opt).join('')}</optgroup>`
          : rest.map(opt).join('');
        await fillLines();
      };
      opSel.onchange = fillLines;
      opLine.onchange = paintMoves;

      // ── Chapter: my OWN classes (only an owner can add a viewer), then
      // that class's chapters. Fetched when the tab is first shown.
      let classes = null;
      const chapterCache = new Map();
      const mcSel = $$('.hw-mc'), chSel = $$('.hw-chs'), chNote = $$('.hw-ch-note');
      const fillChapters = async () => {
        const mcId = mcSel.value;
        chSel.innerHTML = '';
        if (!mcId) return;
        let rows = chapterCache.get(mcId);
        // The class open on the Masterclass screen already holds its chapters.
        const mcNow = Masterclass.current;
        if (!rows && mcNow && mcNow.id === mcId && Masterclass.chaptersLoaded && !Masterclass.chaptersFailed) {
          rows = Masterclass.chapters;
          chapterCache.set(mcId, rows);
        }
        if (!rows) {
          try { rows = await fetchChapters(mcId); } catch (e) { console.error('Loading chapters failed', e); rows = []; }
          chapterCache.set(mcId, rows);
        }
        if (mcSel.value !== mcId) return;
        chSel.innerHTML = rows.map(c => `<option value="${esc(c.id)}">${esc(c.title || '?')}</option>`).join('');
        prDefault();
      };
      // Practice mode: the student plays one side from memory. The side the
      // chapter was saved facing is proposed; with none saved, nothing is
      // picked and Send asks for it, so the side is never a silent guess.
      const prTick = $$('.hw-pr'), prColor = $$('.hw-pr-color');
      segInit(prColor);
      const prDefault = () => {
        const rows = chapterCache.get(mcSel.value) || [];
        const ch = rows.find(c => c.id === chSel.value);
        const side = ch && (ch.orientation === 'w' || ch.orientation === 'b') ? ch.orientation : null;
        prColor.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === side));
      };
      prTick.onchange = () => $$('.hw-pr-opts').classList.toggle('hidden', !prTick.checked);
      chSel.onchange = prDefault;
      const loadClasses = async () => {
        if (classes) return;
        classes = [];
        chNote.textContent = t('hw_ch_loading');
        try {
          const all = Masterclass.classesLoaded && !Masterclass.loadFailed ? Masterclass.classes : await fetchMyMasterclasses();
          classes = all.filter(c => c.ownerUid === this.uid);
        } catch (e) {
          console.error('Loading Masterclasses failed', e);
          classes = null;
          chNote.textContent = t('hw_ch_failed');
          return;
        }
        mcSel.innerHTML = classes.map(c => `<option value="${esc(c.id)}">${esc(c.name || '?')}</option>`).join('');
        chNote.textContent = t(classes.length ? 'hw_ch_hint' : 'hw_ch_none');
        await fillChapters();
      };
      mcSel.onchange = fillChapters;

      // ── List: the draft collected from my puzzle log, removable here.
      const drawList = () => {
        const draft = this.hwDraft[p.uid] || [];
        $$('.hw-ls-head').textContent = t('hw_list_n').replace('{n}', draft.length).replace('{m}', MAX_LIST_PUZZLES);
        const rows = $$('.hw-ls-rows');
        rows.innerHTML = draft.length ? '' : `<p class="hint">${esc(t('hw_list_empty'))}</p>` +
          `<button type="button" class="btn btn-wide hw-ls-go">${esc(t('hw_list_go'))}</button>`;
        // Nothing chosen yet: the puzzles are picked in the Puzzles tab.
        if (!draft.length) rows.querySelector('.hw-ls-go').onclick = () => close({ go: 'puzzles' });
        draft.forEach((packed, i) => {
          const pz = unpackPuzzle(packed);
          const row = document.createElement('div');
          row.className = 'hw-ls-row';
          row.innerHTML = `<span class="mc-chapter-n">${i + 1}</span>` +
            `<span class="fr-name">${esc(pz ? String(pz.rating) : '?')}` +
            `<span class="fr-sub">${esc(pz ? pz.themes.map(x => this.themeName(x)).join(', ') : '')}</span></span>` +
            `<button type="button" class="btn small">${esc(t('hw_list_remove'))}</button>`;
          row.querySelector('button').onclick = () => {
            draft.splice(i, 1);
            if (!draft.length) delete this.hwDraft[p.uid];
            this.writeCache();
            drawList();
          };
          rows.appendChild(row);
        });
      };

      // ── My problems (v273): the games of one of my bases, each a problem.
      // Up to MAX_LIST_PUZZLES ticked, in the order ticked.
      let bases = null, problems = [];
      const chosen = [];
      const cuSel = $$('.hw-cu-base'), cuRows = $$('.hw-cu-rows'), cuNote = $$('.hw-cu-note');
      const cuHead = () => { $$('.hw-cu-head').textContent = t('hw_list_n').replace('{n}', chosen.length).replace('{m}', MAX_LIST_PUZZLES); };
      const drawProblems = () => {
        cuHead();
        cuRows.innerHTML = problems.length ? '' : `<p class="hint">${esc(t('hw_cu_none'))}</p>`;
        problems.forEach(({ pz, name }) => {
          const turn = pz.fen.split(' ')[1];
          const row = document.createElement('label');
          row.className = 'hw-cu-row';
          row.innerHTML = `<input type="checkbox"${chosen.some(c => c.id === pz.id) ? ' checked' : ''}>` +
            `<span class="mini-board hw-cu-board">${miniBoardHtml(pz.fen.split(' ')[0], { flipped: turn === 'b' })}</span>` +
            `<span class="fr-name">${esc(name)}<span class="fr-sub">${esc(t(turn === 'w' ? 'white' : 'black'))} · ${esc(t('hw_cu_moves').replace('{n}', Math.ceil(pz.moves.length / 2)))}</span></span>`;
          const tick = row.querySelector('input');
          tick.onchange = () => {
            const at = chosen.findIndex(c => c.id === pz.id);
            if (tick.checked && at < 0) {
              if (chosen.length >= MAX_LIST_PUZZLES) { tick.checked = false; toast(t('hw_cu_max').replace('{n}', MAX_LIST_PUZZLES)); return; }
              chosen.push(pz);
            } else if (!tick.checked && at >= 0) chosen.splice(at, 1);
            cuHead();
          };
          cuRows.appendChild(row);
        });
      };
      const fillProblems = async () => {
        const want = cuSel.value;
        const base = (bases || []).find(b => String(b.id) === want);
        problems = [];
        cuNote.textContent = t('hw_cu_hint');
        cuRows.innerHTML = `<p class="hint">${esc(t('loading'))}</p>`;
        let games = [];
        try { games = base ? (await db.listGameSummaries(base.id)).slice(0, 200) : []; } catch { games = []; }
        for (const g of games) {
          const full = await db.getGame(g.id).catch(() => null);
          const pz = full && full.pgn ? gameToPuzzle(full.pgn) : null;
          if (pz) problems.push({ pz, fav: Fav.has('game', g.id), name: (Fav.has('game', g.id) ? '★ ' : '') + ([g.white, g.black].filter(x => x && x !== '?').join(' – ') || g.event || t('hw_cu_problem')) });
        }
        // v361: my starred games first.
        problems.sort((a, b) => b.fav - a.fav);
        if (problems.some(x => x.fav)) cuNote.textContent = t('hw_cu_hint') + ' ' + t('hw_fav_first');
        if (cuSel.value !== want) return;
        drawProblems();
      };
      cuSel.onchange = fillProblems;
      const loadBases = async () => {
        if (bases) return;
        bases = await db.listBases().catch(() => []);
        cuSel.innerHTML = bases.map(b => `<option value="${esc(String(b.id))}">${esc(b.name)}</option>`).join('');
        cuNote.textContent = t(bases.length ? 'hw_cu_hint' : 'hw_cu_no_bases');
        if (bases.length) fillProblems(); else drawProblems();
      };
      const cuMode = $$('.hw-cu-mode'), cuEng = $$('.hw-cu-eng');
      const paintEngine = () => {
        const sealed = segValue(cuMode) === 'sealed';
        $$('.hw-cu-eng-tick').classList.toggle('hidden', sealed);
        $$('.hw-cu-eng-n').classList.toggle('hidden', sealed || !cuEng.checked);
        $$('.hw-cu-eng-hint').textContent = t(sealed ? 'hw_cu_engine_sealed' : 'hw_cu_engine_hint');
      };
      segInit(cuMode, paintEngine);
      cuEng.onchange = paintEngine;
      paintEngine();

      const picked = new Set();
      const chips = $$('.hw-chips');
      const drawChips = n => {
        chips.innerHTML = '';
        for (const x of ordered.slice(0, n)) {
          const c = document.createElement('button');
          c.type = 'button';
          c.className = 'hw-chip' + (picked.has(x) ? ' on' : '');
          c.setAttribute('aria-pressed', String(picked.has(x)));
          c.innerHTML = esc(this.themeName(x)) +
            (typeof rated[x] === 'number' ? ` <small>${Math.round(rated[x])}</small>` : '');
          c.onclick = () => {
            if (picked.has(x)) picked.delete(x);
            else if (picked.size >= 5) { toast(t('hw_max_themes')); return; }
            else picked.add(x);
            c.classList.toggle('on', picked.has(x));
            c.setAttribute('aria-pressed', String(picked.has(x)));
          };
          chips.appendChild(c);
        }
      };
      drawChips(HW_THEMES_SHOWN);
      if (ordered.length > HW_THEMES_SHOWN) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'btn small stu-more';
        more.textContent = t('hw_f_more_themes');
        more.onclick = () => { drawChips(ordered.length); more.remove(); };
        chips.after(more);
      }
      showKind(kind0);

      const actions = document.createElement('div');
      actions.className = 'row hw-actions';
      const ok = document.createElement('button');
      ok.className = 'btn primary hw-send'; ok.textContent = t('hw_send');
      const ca = document.createElement('button');
      ca.className = 'btn'; ca.textContent = t('cancel');
      ca.onclick = () => close(null);
      ok.onclick = () => {
        let title = $$('.hw-title').value.trim().slice(0, 80);
        const note = $$('.hw-note-in').value.trim().slice(0, 500);
        const due = $$('.hw-due').value;
        const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : '';
        if (kind === 'chapter') {
          const mc = (classes || []).find(c => c.id === mcSel.value);
          const ch = mc && (chapterCache.get(mc.id) || []).find(c => c.id === chSel.value);
          if (!ch) { toast(t('hw_pick_chapter')); return; }
          const params = { mcId: mc.id, chapterId: ch.id };
          if (prTick.checked) {
            const side = segValue(prColor);
            if (side !== 'w' && side !== 'b') { toast(t('hw_pick_practice_side')); return; }
            params.practice = side;
          }
          close({ kind, title: (title || ch.title || mc.name || '?').slice(0, 80), note, dueDate,
            params, memberCount: mc.memberCount || 0 });
          return;
        }
        if (kind === 'endgame') {
          const pos = ENDGAMES.find(e => e.id === egSel.value);
          if (!pos) return;
          close({ kind, title: (title || pos.name[lang]).slice(0, 80), note, dueDate,
            params: { endgameId: pos.id } });
          return;
        }
        if (kind === 'opening') {
          const x = opLines[+opLine.value], color = segValue(opColor), level = Number($$('.hw-op-lv').value);
          if (!x || !color) { toast(t('hw_op_pick')); return; }
          close({ kind, title: (title || x.name).slice(0, 80), note, dueDate,
            params: { line: x.line, color, level } });
          return;
        }
        if (kind === 'position') {
          const color = segValue($$('.hw-ps-color')), level = Number($$('.hw-ps-lv').value);
          if (!posFen || !color) { toast(t('hw_pos_none')); return; }
          close({ kind, title: title || t('hw_auto_title_position'), note, dueDate,
            params: { fen: posFen, color, level } });
          return;
        }
        if (kind === 'mine') {
          if (!chosen.length) { toast(t('hw_cu_pick')); return; }
          const puzzles = chosen.map(pz => packPuzzle(pz)).filter(Boolean);
          if (puzzles.length !== chosen.length) { toast(t('hw_cu_bad')); return; }
          const pmode = segValue(cuMode) || 'normal';
          let engineN = 0;
          if (pmode !== 'sealed' && cuEng.checked) {
            engineN = Number($$('.hw-cu-n').value);
            if (!Number.isInteger(engineN) || engineN < 1 || engineN > MAX_ENGINE_MOVES) { toast(t('hw_cu_engine_bad').replace('{n}', MAX_ENGINE_MOVES)); return; }
          }
          const base = (bases || []).find(b => String(b.id) === cuSel.value);
          close({ kind: 'list', mine: true, title: (title || t('hw_cu_title').replace('{n}', puzzles.length).replace('{b}', base ? base.name : '')).slice(0, 80),
            note, dueDate, params: { puzzles, mode: pmode, engine: engineN } });
          return;
        }
        if (kind === 'list') {
          const draft = (this.hwDraft[p.uid] || []).slice(0, MAX_LIST_PUZZLES);
          if (!draft.length) { toast(t('hw_list_empty_toast')); return; }
          close({ kind, title: title || t('hw_auto_title_list').replace('{n}', draft.length), note, dueDate,
            params: { puzzles: draft } });
          return;
        }
        const count = Number($$('.hw-count').value);
        const minRating = Number($$('.hw-min').value);
        const maxRating = Number($$('.hw-max').value);
        if (!Number.isInteger(count) || count < 1 || count > 100) { toast(t('hw_bad_count')); return; }
        if (![minRating, maxRating].every(v => Number.isInteger(v) && v >= 0 && v <= 4000) || minRating > maxRating) {
          toast(t('hw_bad_band'));
          return;
        }
        const list = ordered.filter(x => picked.has(x));
        if (!title) {
          title = (list.length
            ? t('hw_auto_title').replace('{n}', count).replace('{t}', list.map(x => this.themeName(x)).join(', '))
            : t('hw_auto_title_any').replace('{n}', count).replace('{a}', minRating).replace('{b}', maxRating)
          ).slice(0, 80);
        }
        close({ kind, title, note, params: { themes: list, minRating, maxRating, count }, dueDate });
      };
      actions.append(ok, ca);
      box.appendChild(actions);
    });
  },

  pageHead(key, hintKey) {
    const h = document.createElement('div');
    h.className = 'stu-page-sec';
    h.innerHTML = `<h4>${esc(t(key))}</h4>` + (hintKey ? `<span>${esc(t(hintKey))}</span>` : '');
    return h;
  },

  // Minutes per day as bars (the student's own dates), then each area's share
  // of the 30 days the summary carries.
  minutesBlock(map) {
    const wrap = document.createElement('div');
    wrap.className = 'stu-time';
    const week = sumActive(map, 7);
    const month = sumActive(map, 30);
    const days = [];
    for (let i = BAR_DAYS - 1; i >= 0; i--) {
      const d = daysAgo(i);
      const row = (map && map[d]) || {};
      days.push([d, Object.values(row).reduce((a, s) => a + (typeof s === 'number' && s > 0 ? s : 0), 0)]);
    }
    const peak = Math.max(...days.map(([, s]) => s), 60);
    wrap.innerHTML =
      `<div class="stu-time-sum"><div><span>${esc(t('stu_week'))}</span><b>${esc(this.fmtMin(week.total))}</b></div>` +
      `<div><span>${esc(t('stu_30d'))}</span><b>${esc(this.fmtMin(month.total))}</b></div></div>` +
      `<div class="stu-bars" role="img" aria-label="${esc(t('stu_bars_aria').replace('{n}', BAR_DAYS))}">` +
      days.map(([d, s]) => {
        const m = Math.round(s / 60);
        return `<div class="stu-bar" title="${esc(d)} · ${esc(this.fmtMin(s))}">` +
          `<em>${m || ''}</em><i style="height:${s ? Math.max(3, Math.round(s / peak * 80)) : 0}px"></i>` +
          `<span>${+d.slice(8)}</span></div>`;
      }).join('') + `</div>`;
    const areas = AREAS.filter(a => month.byArea[a] > 0);
    if (!areas.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = t('stu_no_time');
      wrap.appendChild(p);
      return wrap;
    }
    const top = Math.max(...areas.map(a => month.byArea[a]));
    const list = document.createElement('div');
    list.className = 'stu-areas';
    list.innerHTML = areas.sort((a, b) => month.byArea[b] - month.byArea[a]).map(a =>
      `<div class="stu-area"><span>${esc(t('act_' + a))}</span>` +
      `<i><b style="width:${Math.max(2, Math.round(month.byArea[a] / top * 100))}%"></b></i>` +
      `<em>${esc(this.fmtMin(month.byArea[a]))}</em></div>`).join('');
    wrap.appendChild(list);
    return wrap;
  },

  // Per-theme puzzle ratings, weakest first — what a teacher would assign.
  // Only named themes show (namedThemes). The student's weak spots
  // (weakThemes) carry a gold edge and a ▼, and a line under the grid says
  // what the mark means.
  themesBlock(r) {
    const wrap = document.createElement('div');
    const rows = this.namedThemes(r.puzzleThemeElo).sort((a, b) => a[1] - b[1]);
    if (!rows.length) {
      wrap.innerHTML = `<p class="hint">${esc(t('stu_no_themes'))}</p>`;
      return wrap;
    }
    const weak = new Set(this.weakThemes(r).map(([k]) => k));
    const mark = `<i role="img" aria-label="${esc(t('stu_weak_mark'))}">▼</i>`;
    const grid = document.createElement('div');
    grid.className = 'stu-themes';
    const draw = n => {
      grid.innerHTML = rows.slice(0, n).map(([k, v]) =>
        `<div class="stu-theme${weak.has(k) ? ' weak' : ''}">${weak.has(k) ? mark : ''}` +
        `<span>${esc(t('theme_' + k))}</span><b>${v}</b></div>`).join('');
    };
    draw(THEMES_SHOWN);
    wrap.appendChild(grid);
    if (typeof r.puzzleElo === 'number') {
      const key = document.createElement('p');
      key.className = 'hint stu-weak-key';
      key.textContent = t(weak.size ? 'stu_weak_key' : 'stu_weak_none')
        .replace('{g}', WEAK_GAP).replace('{e}', Math.round(r.puzzleElo));
      wrap.appendChild(key);
    }
    if (rows.length > THEMES_SHOWN) {
      const more = document.createElement('button');
      more.className = 'btn small stu-more';
      more.textContent = t('stu_show_all').replace('{n}', rows.length);
      more.onclick = () => { draw(rows.length); more.remove(); };
      wrap.appendChild(more);
    }
    return wrap;
  },

  // Puzzle rating now minus the rating a week ago, from the history the
  // summary carries ({date: 'YYYY-MM-DD', value}). With less than a week of
  // history, the change since its first day.
  weekChange(hist, now) {
    if (!Array.isArray(hist) || !hist.length || typeof now !== 'number') return null;
    const cut = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    let base = hist[0];
    for (const h of hist) if (h && h.date <= cut) base = h;
    return typeof base?.value === 'number' ? Math.round(now - base.value) : null;
  },

  ago(ms) {
    if (!ms) return '—';
    const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
    if (m < 60) return t('stu_ago_min').replace('{n}', m);
    const h = Math.round(m / 60);
    if (h < 48) return t('stu_ago_h').replace('{n}', h);
    return t('stu_ago_d').replace('{n}', Math.round(h / 24));
  },

  // Same shape as Friends.personRow(): name over a line of actions.
  row(p, sub, actions, note) {
    const row = document.createElement('div');
    row.className = 'fr-row stack';
    row.innerHTML = this.nameHtml(p, sub) +
      `<span class="fr-actions">` +
      (note ? `<span class="fr-pending">${esc(note)}</span>` : '') +
      actions.map(a => `<button class="${a.cls}">${esc(t(a.key))}</button>`).join('') +
      `</span>`;
    const els = row.querySelectorAll('.fr-actions .btn');
    actions.forEach((a, i) => { els[i].onclick = () => a.on(els[i]); });
    return row;
  },

  freeze(btn) {
    const box = btn && btn.closest('.fr-row, .stu-invite');
    if (box) box.querySelectorAll('.btn').forEach(b => { b.disabled = true; });
  },

  // Every consent change needs the network NOW. Firestore would otherwise
  // queue it and apply it later without the person seeing that happen.
  online() {
    if (navigator.onLine) return true;
    toast(t('stu_needs_network'));
    return false;
  },

  // askConfirm() puts its message into innerHTML, so the remote name is escaped.
  confirmText(key, p) { return t(key).replace('{n}', esc(p.profileName)); },

  // ── actions ───────────────────────────
  async invite() {
    if (!this.uid || !this.online()) return;
    if (!this.loaded || this.failed) await this.load();
    if (this.failed) { toast(t('stu_failed')); return; }
    const taken = new Map(this.asTeacher.map(l => [l.studentUid, l.status]));
    const used = this.asTeacher.filter(l => l.status !== 'declined').length;
    if (used >= MAX_STUDENTS) { toast(t('stu_max_students').replace('{n}', MAX_STUDENTS)); return; }
    if (!Friends.friendsLoaded) await Friends.loadFriends();
    let uids = await this.pickFriends(taken);
    if (!uids || !uids.length) return;
    // Advisory cap: trim rather than refuse, as Masterclass does.
    const room = MAX_STUDENTS - used;
    if (uids.length > room) {
      toast(t('stu_max_students').replace('{n}', MAX_STUDENTS));
      uids = uids.slice(0, room);
    }
    // A permission error means not-friends OR they blocked me. Both look
    // exactly like success — a block must never be revealed. Do not add an
    // error message here.
    for (const u of uids) {
      try { await inviteStudent(u); } catch (e) { console.warn('Invite not written', e.code || e); }
    }
    toast(t('stu_invite_sent'));
    await this.load();
  },

  // Checkboxes + one Invite button, the Masterclass picker's shape. Friends
  // who already have a link show why they cannot be picked.
  pickFriends(taken) {
    const list = Friends.friends;
    const chip = { active: 'stu_chip_student', pending: 'stu_chip_invited', declined: 'stu_chip_declined' };
    return modal((box, close) => {
      box.innerHTML = `<h3>${esc(t('stu_invite_title'))}</h3>` +
        `<p class="hint">${esc(t('stu_invite_hint'))}</p>`;
      if (!list.length) {
        const p = document.createElement('p');
        p.className = 'mc-empty';
        p.textContent = t('stu_no_friends');
        box.appendChild(p);
      }
      const boxes = [];
      for (const f of list) {
        const st = taken.get(f.uid);
        const row = document.createElement('label');
        row.className = 'mc-pick' + (st ? ' taken' : '');
        row.innerHTML =
          (st ? '<span></span>' : '<input type="checkbox">') +
          avatarHtml(f.avatarId, 36) +
          `<span class="fr-name">${esc(f.profileName || '?')}${emojiHtml(f.nameEmoji)}` +
          `<span class="fr-sub">${esc(f.username || '')}</span></span>` +
          (st ? `<span class="mc-role">${esc(t(chip[st]))}</span>` : '');
        const cb = row.querySelector('input');
        if (cb) boxes.push([cb, f.uid]);
        box.appendChild(row);
      }
      const actions = document.createElement('div');
      actions.className = 'row';
      const ca = document.createElement('button');
      ca.className = 'btn'; ca.textContent = t('cancel');
      ca.onclick = () => close(null);
      if (boxes.length) {
        const ok = document.createElement('button');
        ok.className = 'btn primary'; ok.textContent = t('stu_invite_btn');
        ok.onclick = () => close(boxes.filter(([c]) => c.checked).map(([, u]) => u));
        actions.append(ok, ca);
      } else actions.append(ca);
      box.appendChild(actions);
    });
  },

  async withdraw(p, btn) {
    if (!this.online()) return;
    if (!await askConfirm(this.confirmText('stu_withdraw_confirm', p))) return;
    this.freeze(btn);
    await this.run(() => withdrawInvite(p.uid));
  },

  async remove(p) {
    if (!this.online()) return;
    if (!await askConfirm(this.confirmText('stu_remove_confirm', p))) return;
    await this.run(() => removeStudent(p.uid));
  },

  // acceptTeacher() is the ONE batch: link → active + summary naming this
  // teacher. Never split it — the rules check the summary with getAfter().
  async accept(p, btn) {
    if (!this.online()) return;
    this.freeze(btn);
    try {
      await Activity.flush(true);
      await acceptTeacher(p.uid);
      this.practiceS = 0;
      toast(t('stu_accepted').replace('{n}', p.profileName));
    } catch (e) {
      console.error('Accepting a teacher failed', e);
      toast(e && e.code === 'max-teachers'
        ? t('stu_max_teachers').replace('{n}', MAX_TEACHERS) : t('stu_try_again'));
    }
    await this.load();
  },

  async decline(p, btn) {
    if (!this.online()) return;
    if (!await askConfirm(this.confirmText('stu_decline_confirm', p))) return;
    this.freeze(btn);
    await this.run(() => declineTeacher(p.uid));
  },

  // End = delete the link and prune/delete the summary, in one batch.
  async end(p, btn) {
    if (!this.online()) return;
    if (!await askConfirm(this.confirmText('stu_end_confirm', p))) return;
    this.freeze(btn);
    await this.run(() => endCoaching(p.uid));
  },

  // Clearing an old decline is the same delete as End.
  async clearDecline(p, btn) {
    if (!this.online()) return;
    this.freeze(btn);
    await this.run(() => endCoaching(p.uid));
  },

  async run(fn) {
    try {
      await fn();
    } catch (e) {
      console.error('Students action failed', e);
      toast(t('stu_try_again'));
    }
    await this.load();
  },
};

// ── Class report picture (school pilot, session 3) ──
// A paper-like sheet in Kael's light navy/gold, the same whatever the app's
// theme, because it is read in WhatsApp or on paper. 40 rows keeps one page
// readable on a phone once WhatsApp has compressed it.
const REPORT_PAGE_ROWS = 40;

function drawClassReport({ group, school, range, rows, weekFailed, page }) {
  const W = 1200, PAD = 50, ROW = 58, NAVY = '#102a43', GOLD = '#f5b942', INK = '#1d2733', DIM = '#5b6675';
  const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  // [key, label, right edge] — the numbers right-aligned under their heading.
  const nums = [['done', 'grp_tbl_done', 670], ['min', 'grp_tbl_min', 790], ['open', 'grp_tbl_open', 910],
    ['elo', 'grp_tbl_elo', 1030], ['solved', 'grp_tbl_solved', 1150]];
  const NAME_X = 140, NAME_MAX = 400;
  const measure = document.createElement('canvas').getContext('2d');
  const lines = (ctx, text, max) => {
    const out = []; let line = '';
    for (const w of text.split(' ')) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > max && line) { out.push(line); line = w; } else line = test;
    }
    if (line) out.push(line);
    return out;
  };
  const fit = (ctx, s, max) => {
    if (ctx.measureText(s).width <= max) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > max) s = s.slice(0, -1);
    return s + '…';
  };
  measure.font = `26px ${FONT}`;
  const rule = lines(measure, t('grp_rep_rule'), W - 2 * PAD);
  const warn = weekFailed ? lines(measure, t('grp_tbl_week_failed'), W - 2 * PAD) : [];
  measure.font = `22px ${FONT}`;
  const foot = lines(measure, t('grp_rep_foot'), W - 2 * PAD);
  const HEAD = 250, ruleH = (rule.length + warn.length) * 36 + 40;
  const H = HEAD + ruleH + 60 + Math.max(rows.length, 1) * ROW + 40 + foot.length * 30 + 50;

  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';

  // Header band: app, title, school, dates.
  ctx.fillStyle = NAVY; ctx.fillRect(0, 0, W, HEAD);
  ctx.fillStyle = GOLD; ctx.fillRect(0, HEAD - 8, W, 8);
  ctx.textAlign = 'left';
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText('♞ Chess Training Center', PAD, 62);
  if (page) { ctx.textAlign = 'right'; ctx.fillText(page, W - PAD, 62); ctx.textAlign = 'left'; }
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 54px ${FONT}`;
  ctx.fillText(fit(ctx, t('grp_rep_title').replace('{g}', group), W - 2 * PAD), PAD, 140);
  ctx.fillStyle = '#c9d4e3';
  ctx.font = `30px ${FONT}`;
  ctx.fillText(fit(ctx, [school, range].filter(Boolean).join(' · '), W - 2 * PAD), PAD, 200);

  // The effort rule, then the warning if this week's homework could not be counted.
  let y = HEAD + 50;
  ctx.font = `26px ${FONT}`;
  ctx.fillStyle = INK; rule.forEach(l => { ctx.fillText(l, PAD, y); y += 36; });
  ctx.fillStyle = '#b4441c'; warn.forEach(l => { ctx.fillText(l, PAD, y); y += 36; });
  y += 30;

  // Column headings.
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillStyle = NAVY;
  ctx.textAlign = 'center'; ctx.fillText(t('grp_tbl_rank'), 85, y);
  ctx.textAlign = 'left'; ctx.fillText(t('grp_tbl_name'), NAME_X, y);
  ctx.textAlign = 'right'; nums.forEach(([, key, x]) => ctx.fillText(t(key), x, y));
  y += 16;
  ctx.fillStyle = GOLD; ctx.fillRect(PAD, y, W - 2 * PAD, 4);
  y += 4;

  rows.forEach((x, i) => {
    if (i % 2) { ctx.fillStyle = '#f2f4f8'; ctx.fillRect(PAD, y, W - 2 * PAD, ROW); }
    const mid = y + ROW / 2 + 10;
    // Top three by effort get a gold disc — only if they did something.
    if (x.rank <= 3 && (x.done || x.min)) {
      ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(85, y + ROW / 2, 21, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = NAVY; ctx.font = `bold 26px ${FONT}`;
    ctx.textAlign = 'center'; ctx.fillText(String(x.rank), 85, mid);
    ctx.fillStyle = INK; ctx.font = `28px ${FONT}`;
    ctx.textAlign = 'left'; ctx.fillText(fit(ctx, x.name || '—', NAME_MAX), NAME_X, mid);
    ctx.textAlign = 'right'; ctx.font = `26px ${FONT}`;
    nums.forEach(([k, , cx]) => {
      ctx.fillStyle = x[k] == null ? DIM : INK;
      ctx.fillText(x[k] == null ? '—' : x[k].toLocaleString(), cx, mid);
    });
    y += ROW;
  });
  ctx.fillStyle = '#d5dbe4'; ctx.fillRect(PAD, y, W - 2 * PAD, 2);

  // Footer: what "Open" means.
  y += 50;
  ctx.textAlign = 'left'; ctx.fillStyle = DIM; ctx.font = `22px ${FONT}`;
  foot.forEach(l => { ctx.fillText(l, PAD, y); y += 30; });
  return canvas;
}
