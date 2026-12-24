// "Informe de tus partidas" (v287, Adrian's premium list item 2): the screen.
// Two sources: the games played in this app (Play's history, from Profile and
// Play), and any base — "Who are you?" once (kv reportNames, this phone), then
// "Which games?" (a tournament by its Event, from a date, all, or ticked).
// The report: results, openings, the slips found by rules (offline), and
// "Train this". Optional deep analysis with the phone's engine: accuracy,
// blunders / mistakes / inaccuracies, the worst moves (open in Analysis), and
// "Turn my mistakes into puzzles" — they join the spaced review (v284).
// Rules: js/game-report.js. Imports from js/app.js (cycle): inside functions.
import { t, tn, getLang } from './i18n.js';
import * as db from './db.js';
import { $, esc, toast, modal, showScreen, setMenuArea, Analysis, Puzzles, engine } from './app.js';
import { OpeningLib } from './opening-lib-ui.js';
import { openingNameEs } from './opening-names-es.js';
import { namesFor } from './history.js';
import { parsePgn } from './tree.js';
import { Chess } from '../vendor/chess.js';
import { uciLineToSan } from './engine.js';
import { blindSanLocal } from './blind-list.js';
import { playerNames, colorOf, analyzeGame, buildReport, mainLine, moveLoss, classify, accuracy, forSide, normName } from './game-report.js';
import { scheduleMiss, dayStr } from './review-schedule.js';

const DEEP_MAX = 20;       // games the engine goes through at once
const DEEP_MS = 120;       // per position
const BASE_MAX = 300;      // games read by the rules at once
const PUZZLES_MAX = 30;    // mistakes turned into puzzles at once
const pct = x => Math.round(x * 100);
const tick = () => new Promise(r => setTimeout(r, 0));
const opName = n => (getLang() === 'es' ? openingNameEs(n) : n);
const dateOf = d => (/^\d{4}[.-]\d{2}[.-]\d{2}$/.test(d || '') ? d.replace(/\./g, '-') : '');
const hash = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

export const Report = {
  from: 'home',
  token: 0,

  init() {
    $('report-back').onclick = () => { this.token++; showScreen(this.from); };
    $('profile-report').onclick = () => this.openPlay('profile');
    $('play-report').onclick = () => this.openPlay('play');
  },

  // ── sources ──
  async openPlay(from) {
    const all = await loadPlayGames(50);
    this.from = from;
    this.src = { kind: 'play', label: t('report_src_play') };
    this.show(all.slice(0, 25), all.slice(25, 50));
  },

  async openBase(baseId, { ask = false } = {}) {
    const [base, games] = await Promise.all([db.getBase(baseId), db.listGames(baseId)]);
    if (!games.length) { toast(t('report_base_empty')); return; }
    let names = (await db.kvGet('reportNames', [])) || [];
    if (ask || !games.some(g => colorOf(g, names))) {
      names = await this.askWho(games, names);
      if (!names) return;
    }
    const mine = games.filter(g => colorOf(g, names));
    if (!mine.length) { toast(t('report_not_found')); return; }
    const pick = await this.askWhich(mine);
    if (!pick || !pick.games.length) return;
    this.from = 'base';
    this.src = { kind: 'base', baseId, label: `${base?.name || ''} · ${pick.label}` };
    const sorted = pick.games.sort((a, b) => dateOf(a.date).localeCompare(dateOf(b.date))).slice(-BASE_MAX);
    this.show(sorted.map(g => {
      const color = colorOf(g, names);
      return { pgn: g.pgn, color, result: g.result, foe: color === 'w' ? g.black : g.white, event: g.event, date: g.date, baseId, gameId: g.id };
    }), null);
  },

  // "Who are you?" — the names in the base, most games first; several can be
  // ticked (the same player spelt two ways). → the names saved, or null.
  askWho(games, names) {
    const list = playerNames(games).slice(0, 12);
    const mine = new Set(names.map(normName));
    if (!list.some(p => mine.has(normName(p.name))) && list[0]) mine.add(normName(list[0].name));
    return modal((box, close) => {
      box.innerHTML = `<h3>${esc(t('report_who'))}</h3><p class="hint">${esc(t('report_who_hint'))}</p>`
        + `<div class="rp-who">${list.map((p, i) => `<label class="rp-chip"><input type="checkbox" data-i="${i}" ${mine.has(normName(p.name)) ? 'checked' : ''}>`
        + `<span>${esc(p.name)} <small>${esc(tn('report_n_games', p.n))}</small></span></label>`).join('')}</div>`
        + `<div class="row rp-btns"><button class="btn" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('report_continue'))}</button></div>`;
      box.querySelector('[data-x]').onclick = () => close(null);
      box.querySelector('[data-ok]').onclick = async () => {
        const ticked = new Set([...box.querySelectorAll('input:checked')].map(i => normName(list[+i.dataset.i].name)));
        if (!ticked.size) { toast(t('report_who_none')); return; }
        // Names of other bases stay; this base's are what is ticked now.
        const here = new Set(list.map(p => normName(p.name)));
        const keep = names.filter(n => !here.has(normName(n)));
        const next = [...keep, ...list.filter(p => ticked.has(normName(p.name))).map(p => p.name)];
        await db.kvSet('reportNames', next);
        close(next);
      };
    });
  },

  // "Which games?" → {games, label} or null.
  askWhich(mine) {
    const events = new Map();
    for (const g of mine) {
      const e = (g.event || '').trim();
      if (!e || e === '?') continue;
      const v = events.get(e) || { name: e, games: [], last: '' };
      v.games.push(g); v.last = [v.last, dateOf(g.date)].sort().pop();
      events.set(e, v);
    }
    const evs = [...events.values()].sort((a, b) => b.last.localeCompare(a.last) || b.games.length - a.games.length);
    const first = evs.length ? 'event' : 'all';
    const row = (v, title, body) => `<label class="rp-opt"><input type="radio" name="rp-src" value="${v}" ${v === first ? 'checked' : ''}><span><b>${esc(title)}</b>${body}</span></label>`;
    return modal((box, close) => {
      box.innerHTML = `<h3>${esc(t('report_which'))}</h3>`
        + (evs.length ? row('event', t('report_by_event'), `<select class="input" id="rp-event">${evs.map((v, i) => `<option value="${i}">${esc(v.name)} · ${esc(tn('report_n_games', v.games.length))}</option>`).join('')}</select>`) : '')
        + row('date', t('report_by_date'), `<input type="date" class="input" id="rp-date">`)
        + row('all', t('report_all'), `<small>${esc(tn('report_n_games', mine.length))}</small>`)
        + row('pick', t('report_pick'), '')
        + `<div id="rp-list" class="rp-list hidden">${mine.map((g, i) => `<label><input type="checkbox" data-i="${i}"><span>${esc(g.white)} – ${esc(g.black)} <small>${esc([g.result, g.event, g.date].filter(x => x && x !== '?' && x !== '*').join(' · '))}</small></span></label>`).join('')}</div>`
        + `<div class="row rp-btns"><button class="btn" data-x>${esc(t('cancel'))}</button><button class="btn primary" data-ok>${esc(t('report_see'))}</button></div>`;
      const choice = () => box.querySelector('input[name="rp-src"]:checked').value;
      box.querySelectorAll('input[name="rp-src"]').forEach(r => { r.onchange = () => box.querySelector('#rp-list').classList.toggle('hidden', choice() !== 'pick'); });
      // Touching a field picks its option.
      box.querySelector('#rp-event')?.addEventListener('focus', () => { box.querySelector('input[value="event"]').checked = true; });
      box.querySelector('#rp-date').addEventListener('focus', () => { box.querySelector('input[value="date"]').checked = true; box.querySelector('#rp-list').classList.add('hidden'); });
      box.querySelector('[data-x]').onclick = () => close(null);
      box.querySelector('[data-ok]').onclick = () => {
        const c = choice();
        if (c === 'event') { const v = evs[+box.querySelector('#rp-event').value]; close({ games: v.games, label: v.name }); return; }
        if (c === 'date') {
          const d = box.querySelector('#rp-date').value;
          if (!d) { toast(t('report_date_none')); return; }
          const games = mine.filter(g => dateOf(g.date) >= d);
          if (!games.length) { toast(t('report_none_since')); return; }
          close({ games, label: t('report_since').replace('{d}', d.split('-').reverse().join('/')) });
          return;
        }
        if (c === 'pick') {
          const games = [...box.querySelectorAll('#rp-list input:checked')].map(i => mine[+i.dataset.i]);
          if (!games.length) { toast(t('report_pick_none')); return; }
          close({ games, label: t('report_picked').replace('{n}', games.length) });
          return;
        }
        close({ games: mine, label: t('report_all') });
      };
    });
  },

  // ── the report ──
  async show(games, prev) {
    const token = ++this.token;
    this.games = games; this.deep = null; this.deepRun = 0;
    setMenuArea('report', this.from);
    showScreen('report');
    window.scrollTo(0, 0);
    const body = $('report-body');
    if (games.length < (this.src.kind === 'play' ? 5 : 1)) {
      body.innerHTML = `<div class="rp-card rp-empty"><img src="icons/kael/kael-idea.png" alt=""><p>${esc(t('report_few').replace('{n}', games.length))}</p>`
        + `<button class="btn primary" id="rp-play">${esc(t('report_play'))}</button></div>`;
      $('rp-play').onclick = () => showScreen('play');
      return;
    }
    body.innerHTML = `<p class="hint rp-wait">${esc(t('report_reading').replace('{n}', games.length))}</p>`;
    const run = async list => {
      const out = [];
      for (let i = 0; i < list.length; i++) {
        try { out.push(analyzeGame(list[i])); } catch { /* a broken PGN is left out */ }
        if (i % 4 === 3) { await tick(); if (token !== this.token) return null; }
      }
      return out;
    };
    const a = await run(games);
    if (!a) return;
    this.analyses = a;
    this.report = buildReport(a);
    this.prev = prev && prev.length >= 5 ? buildReport((await run(prev)) || []) : null;
    if (token !== this.token) return;
    this.render();
  },

  render() {
    const r = this.report, p = this.prev;
    const w = pct(r.n ? r.w / r.n : 0), d = pct(r.n ? r.d / r.n : 0);
    const trend = p && p.n ? (r.pct > p.pct + 0.02 ? 'up' : r.pct < p.pct - 0.02 ? 'down' : 'same') : null;
    const chip = (sym, label, x) => (x.n ? `<span class="rp-chip2">${sym} ${esc(label)} <b>${pct(x.pct)}%</b> <small>(${x.n})</small></span>` : '');
    let h = `<div class="rp-hero"><div class="rp-src"><span>${esc(this.src.label)}</span>`
      + (this.src.kind === 'base' ? `<button class="rp-link" id="rp-who">${esc(t('report_change'))}</button>` : '') + `</div>`
      + `<div class="rp-top"><div class="rp-ring" style="--w:${w}%;--d:${w + d}%"><div><b>${pct(r.pct)}%</b><small>${esc(t('report_score'))}</small></div></div>`
      + `<div class="rp-tops"><small>${esc(tn('report_last', r.n))}</small><div class="rp-wdl">`
      + `<div><b>${r.w}</b>${esc(t('report_wins'))}</div><div><b>${r.d}</b>${esc(t('report_draws'))}</div><div><b>${r.l}</b>${esc(t('report_losses'))}</div></div>`
      + (trend ? `<div class="rp-trend">${trend === 'up' ? '▲' : trend === 'down' ? '▼' : '='} ${esc(t('report_trend_' + trend).replace('{p}', pct(p.pct)))}</div>` : '')
      + `</div></div><div class="rp-chips">${chip('♔', t('white'), r.byColor.w)}${chip('♚', t('black'), r.byColor.b)}</div></div>`;
    if (r.openings.length) {
      h += `<h3 class="rp-h">${esc(t('report_openings'))}</h3>` + r.openings.map(o => `<div class="rp-card rp-orow"><div class="rp-oh"><b>${esc(opName(o.name))}</b><span>${esc(tn('report_n_games', o.n))} · ${pct(o.pct)}%</span></div>`
        + `<div class="rp-bar"><i class="w" style="width:${pct(o.w / o.n)}%"></i><i class="d" style="width:${pct(o.d / o.n)}%"></i><i class="l" style="width:${pct(o.l / o.n)}%"></i></div></div>`).join('');
    }
    h += `<h3 class="rp-h">${esc(t('report_errors'))}</h3>`;
    const errs = [];
    if (r.hangsTotal) errs.push(`<div class="rp-card rp-err"><span class="rp-n" style="background:#e04848">${r.hangsTotal}</span><div><b>${esc(t('report_hangs'))}</b>`
      + `<span>${esc(t('report_hangs_text').replace('{g}', r.hangGames).replace('{n}', r.n))}</span><div class="rp-phase">`
      + ['opening', 'middle', 'end'].map(k => `<div><b>${r.hangs[k]}</b>${esc(t('report_phase_' + k))}</div>`).join('') + `</div></div></div>`);
    if (r.mates) errs.push(`<div class="rp-card rp-err"><span class="rp-n" style="background:#f07b2a">${r.mates}</span><div><b>${esc(t('report_mates'))}</b><span>${esc(t('report_mates_text'))}</span></div></div>`);
    if (r.timeouts) errs.push(`<div class="rp-card rp-err"><span class="rp-n" style="background:#8b5cf6">${r.timeouts}</span><div><b>${esc(t('report_time'))}</b><span>${esc(t('report_time_text'))}</span></div></div>`);
    h += errs.join('') || `<div class="rp-card rp-err"><span class="rp-n" style="background:#1fa774">✓</span><div><b>${esc(t('report_clean'))}</b><span>${esc(t('report_clean_text'))}</span></div></div>`;
    h += `<p class="hint rp-note">${esc(t('report_rules_note'))}</p>`;
    if (r.recs.length) {
      h += `<h3 class="rp-h">${esc(t('report_train'))}</h3>` + r.recs.map((x, i) => {
        const [ic, title, sub] = x.k === 'opening' ? ['📖', t('report_rec_opening').replace('{o}', opName(x.name)), t('report_rec_opening_sub').replace('{l}', x.l).replace('{n}', x.n)]
          : x.k === 'clock' ? ['⏱️', t('report_rec_clock'), t('report_rec_clock_sub').replace('{n}', x.n)]
          : x.theme === 'mateIn1' ? ['👑', t('report_rec_mate'), t('report_rec_mate_sub')]
          : x.theme === 'hangingPiece' ? ['🧩', t('report_rec_hang'), t('report_rec_hang_sub')]
          : ['🧩', t('report_rec_theme'), ''];
        return `<div class="rp-rec"><span class="rp-ic">${ic}</span><div><b>${esc(title)}</b><span>${esc(sub)}</span></div><button class="btn primary" data-rec="${i}">${esc(t('report_go'))}</button></div>`;
      }).join('');
    }
    h += `<h3 class="rp-h">${esc(t('report_deep'))}</h3><div id="rp-deep" class="rp-card rp-deep"></div>`;
    const body = $('report-body');
    body.innerHTML = h;
    body.querySelectorAll('[data-rec]').forEach(b => { b.onclick = () => this.go(r.recs[+b.dataset.rec]); });
    $('rp-who')?.addEventListener('click', () => this.openBase(this.src.baseId, { ask: true }));
    this.paintDeep();
  },

  async go(rec) {
    if (rec.k === 'clock') { showScreen('play'); return; }
    if (rec.k === 'opening') {
      showScreen('trainer');
      OpeningLib.setView('library');
      await OpeningLib.ensure(); await OpeningLib.loading;
      const lib = OpeningLib.lib || [];
      const o = lib.findIndex(x => x.name === rec.name);
      const near = o >= 0 ? o : lib.findIndex(x => rec.name.startsWith(x.name) || x.name.startsWith(rec.name.split(':')[0]));
      if (near >= 0) OpeningLib.openOpening(near);
      return;
    }
    if (!Puzzles.loaded) await Puzzles.ensureLoaded();
    if (Puzzles.review) Puzzles.exitReview();
    Puzzles.themeFilter = new Set([rec.theme]);
    showScreen('puzzles');
    Puzzles.nextPuzzle();
  },

  // ── the deep analysis ──
  deepGames() { return this.games.slice(this.src.kind === 'play' ? 0 : -DEEP_MAX).slice(0, DEEP_MAX); },

  paintDeep() {
    const el = $('rp-deep');
    if (!el) return;
    if (this.deep) { this.paintDeepResult(el); return; }
    const games = this.deepGames();
    const plies = games.reduce((n, g) => { try { return n + mainLine(g.pgn).sans.length + 1; } catch { return n; } }, 0);
    const min = Math.max(1, Math.round(plies * (DEEP_MS + 30) / 60000));
    el.innerHTML = `<div class="rp-deep-head"><span class="rp-ic">🔬</span><div><b>${esc(t('report_deep_title'))}</b><span>${esc(t('report_deep_text'))}</span></div></div>`
      + (this.games.length > DEEP_MAX ? `<p class="hint">${esc(t('report_deep_max').replace('{n}', DEEP_MAX))}</p>` : '')
      + `<button class="btn primary big" id="rp-deep-go">${esc(t('report_deep_go').replace('{n}', games.length).replace('{m}', min))}</button>`;
    $('rp-deep-go').onclick = () => this.runDeep();
  },

  async runDeep() {
    const run = ++this.deepRun, token = this.token;
    const games = this.deepGames();
    const el = $('rp-deep');
    const lines = games.map(g => { try { return mainLine(g.pgn); } catch { return { startFen: null, sans: [] }; } });
    const total = lines.reduce((n, l) => n + l.sans.length + 1, 0);
    let done = 0;
    el.innerHTML = `<div class="rp-deep-head"><span class="rp-ic">🔬</span><div><b>${esc(t('report_deep_running'))}</b><span id="rp-deep-at"></span></div></div>`
      + `<div class="rp-prog"><i id="rp-deep-bar"></i></div><button class="btn" id="rp-deep-stop">${esc(t('cancel'))}</button>`;
    $('rp-deep-stop').onclick = () => { this.deepRun++; this.paintDeep(); };
    const alive = () => run === this.deepRun && token === this.token && !$('screen-report').classList.contains('hidden');
    const out = [];
    for (let gi = 0; gi < games.length; gi++) {
      const g = games[gi], { startFen, sans } = lines[gi];
      $('rp-deep-at') && ($('rp-deep-at').textContent = t('report_deep_at').replace('{i}', gi + 1).replace('{n}', games.length));
      if (!startFen) continue;
      const chess = new Chess(startFen), fens = [chess.fen()], ucis = [];
      for (const s of sans) { let m; try { m = chess.move(s); } catch { break; } fens.push(chess.fen()); ucis.push(m.from + m.to + (m.promotion || '')); }
      const ev = [];
      for (const f of fens) {
        let r; try { r = await engine.evaluateBest(f, DEEP_MS); } catch { r = { ok: false }; }
        if (!alive()) { if (run === this.deepRun) this.deepRun++; return; }
        ev.push(r); done++;
        const bar = $('rp-deep-bar'); if (bar) bar.style.width = `${Math.round(done / total * 100)}%`;
      }
      let sum = 0, n = 0;
      const counts = { blunder: 0, mistake: 0, inaccuracy: 0 }, bad = [];
      for (let i = 0; i < ucis.length; i++) {
        if (fens[i].split(' ')[1] !== g.color || !ev[i]?.ok || !ev[i + 1]?.ok) continue;
        const loss = Math.min(1000, moveLoss(ev[i].score, ev[i + 1].score, g.color));
        sum += loss; n++;
        const c = classify(loss);
        if (c !== 'ok') counts[c]++;
        // A move that cost the game something real: not a winning side
        // going from +9 to +6, and the engine had a different move.
        if ((c === 'blunder' || c === 'mistake') && forSide(ev[i + 1].score, g.color) < 200 && ev[i].best && ev[i].best !== ucis[i]) {
          bad.push({ g, fen: fens[i], san: sans[i], best: ev[i].best, loss, moveNo: +fens[i].split(' ')[5], color: g.color,
            before: forSide(ev[i].score, g.color), after: forSide(ev[i + 1].score, g.color) });
        }
      }
      out.push({ g, acc: n ? accuracy(sum / n) : null, counts, bad });
    }
    this.deep = out;
    this.paintDeep();
  },

  paintDeepResult(el) {
    const lang = getLang(), loc = s => blindSanLocal(s, lang);
    const accs = this.deep.map(r => r.acc).filter(a => a != null);
    const avg = accs.length ? Math.round(accs.reduce((a, b) => a + b, 0) / accs.length) : 0;
    const sum = k => this.deep.reduce((n, r) => n + r.counts[k], 0);
    const bad = this.deep.flatMap(r => r.bad);
    const worst = [...bad].sort((a, b) => b.loss - a.loss).slice(0, 5);
    const pawns = s => (Math.abs(s) >= 1000 ? (s > 0 ? '+M' : '−M') : (s >= 0 ? '+' : '−') + (Math.abs(s) / 100).toFixed(1));
    const moveTxt = b => `${b.moveNo}${b.color === 'w' ? '.' : '…'}${loc(b.san)}`;
    let h = `<div class="rp-acc"><div class="rp-accn"><b>${avg}%</b><small>${esc(t('report_accuracy'))}</small></div><div class="rp-cls">`
      + `<span><b>${sum('blunder')}</b>?? ${esc(t('report_blunders'))}</span><span><b>${sum('mistake')}</b>? ${esc(t('report_mistakes'))}</span><span><b>${sum('inaccuracy')}</b>?! ${esc(t('report_inaccuracies'))}</span></div></div>`;
    h += `<div class="rp-games">${this.deep.map(r => `<div class="rp-grow"><span>${esc(t('report_vs').replace('{p}', r.g.foe || '?'))}</span><b>${r.acc == null ? '–' : Math.round(r.acc) + '%'}</b>`
      + `<small>${r.counts.blunder}?? · ${r.counts.mistake}? · ${r.counts.inaccuracy}?!</small></div>`).join('')}</div>`;
    if (worst.length) {
      h += `<h4 class="rp-h4">${esc(t('report_worst'))}</h4>` + worst.map((b, i) => {
        let best = b.best; try { best = loc(uciLineToSan(b.fen, [b.best])[0]); } catch { /* engine notation */ }
        return `<div class="rp-bad"><div><b>${esc(moveTxt(b))}</b> <span class="rp-loss">${pawns(b.before)} → ${pawns(b.after)}</span>`
          + `<small>${esc(t('report_vs').replace('{p}', b.g.foe || '?'))} · ${esc(t('report_better').replace('{m}', best))}</small></div>`
          + `<button class="btn" data-see="${i}">${esc(t('report_see_move'))}</button></div>`;
      }).join('');
      h += `<button class="btn primary big" id="rp-puzzles">🧩 ${esc(t('report_to_puzzles').replace('{n}', Math.min(bad.length, PUZZLES_MAX)))}</button>`
        + `<p class="hint">${esc(t('report_to_puzzles_hint'))}</p>`;
    } else h += `<p class="hint">${esc(t('report_no_bad'))}</p>`;
    el.innerHTML = h;
    el.querySelectorAll('[data-see]').forEach(b => { b.onclick = () => {
      const w = worst[+b.dataset.see], g = w.g;
      let tree; try { tree = parsePgn(g.pgn); } catch { return; }
      Analysis.loadTree(tree, { baseId: g.baseId || null, gameId: g.gameId || null }, w.fen);
    }; });
    if ($('rp-puzzles')) $('rp-puzzles').onclick = () => this.toPuzzles(bad);
  },

  // The mistakes as puzzles ("find the move you should have played"), due
  // today, in the spaced review: 1, 3, 7, 21 days after that.
  async toPuzzles(bad) {
    if (!Puzzles.loaded) await Puzzles.ensureLoaded();
    const list = Puzzles.mistakes;
    const today = dayStr();
    let added = 0;
    for (const b of [...bad].sort((x, y) => y.loss - x.loss).slice(0, PUZZLES_MAX)) {
      const id = 'c_my_' + hash(b.fen + b.best);
      if (list.some(x => x.id === id)) continue;
      list.push({ ...scheduleMiss({ id, fen: b.fen, moves: [b.best], rating: 0, themes: [], mine: true }, today), due: today });
      added++;
    }
    if (list.length > 300) list.splice(0, list.length - 300);
    await db.kvSet('puzzleMistakes', list);
    const btn = $('rp-puzzles');
    if (!added) { toast(t('report_puzzles_already')); }
    if (btn) {
      btn.textContent = `▶ ${t('report_start_review')}`;
      btn.onclick = () => Puzzles.startReview();
    }
    if (added) toast(t('report_puzzles_added').replace('{n}', added), 3500);
  },
};

// The finished games played in the app, newest first, read whole (the
// history list is kept without the moves). Also for "Mi árbol" (v288).
export async function loadPlayGames(count = 50) {
  const page = await db.pageHistory({ count }).catch(() => ({ items: [] }));
  // v434: Chess960 games are left out: their openings are not openings.
  const ids = (page.items || []).filter(r => r.outcome && r.outcome !== 'unfinished' && r.variant !== 'chess960').map(r => r.id);
  const all = (await Promise.all(ids.map(id => db.getHistoryGame(id).catch(() => null)))).filter(r => r && r.pgn);
  return all.map(r => {
    const { white, black } = namesFor(r);
    return { pgn: r.pgn, color: r.playerColor, outcome: r.outcome, endReason: r.endReason, opening: r.opening,
      foe: r.playerColor === 'w' ? black : white, date: r.playedAt ? dayStr(new Date(r.playedAt)) : '' };
  });
}
