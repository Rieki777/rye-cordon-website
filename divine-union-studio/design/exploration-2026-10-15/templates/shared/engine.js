/*
 * The Most Divine Union: overlay engine shared by both directions.
 *
 * One composition per direction (index.html) declares the variables and the markup; this file turns the
 * variables into a schedule (pure data, runnable in Node for rule checks) and the schedule into one paused
 * GSAP timeline. No per-clip code: everything a clip changes is a variable.
 *
 * Motion grammar (from the brief): one soft ease-out, cubic-bezier(0.22, 1, 0.36, 1); entrances 0.35 / 0.7 /
 * 1.4 s; exits 60 % of their entrance; travel < 24 px; scale only 0.98 -> 1.0; one thing moves at a time;
 * everything lands and holds. Captions: 4-6 word phrases, one at a time, fixed position, fade starting at
 * most 2 frames before the first word; a punch word always starts a new caption on its own onset.
 */
(function (root) {
  'use strict';

  var ENTER = [0.35, 0.7, 1.4];
  var EXIT_RATIO = 0.6;
  var TRAVEL = 16;          // px, entrance rise for text blocks (< 24)
  var CAP_TRAVEL = 10;      // px, caption rise during its fade-in
  var EXIT_DRIFT = 8;       // px, exits move half the way back

  // ---- the one ease: cubic-bezier(0.22, 1, 0.36, 1), solved like CSS does -------------------------------
  function cubicBezier(p1x, p1y, p2x, p2y) {
    var cx = 3 * p1x, bx = 3 * (p2x - p1x) - cx, ax = 1 - cx - bx;
    var cy = 3 * p1y, by = 3 * (p2y - p1y) - cy, ay = 1 - cy - by;
    function sx(t) { return ((ax * t + bx) * t + cx) * t; }
    function sy(t) { return ((ay * t + by) * t + cy) * t; }
    function dx(t) { return (3 * ax * t + 2 * bx) * t + cx; }
    function solve(x) {
      var t = x, i, d, x2;
      for (i = 0; i < 8; i++) {
        x2 = sx(t) - x; d = dx(t);
        if (Math.abs(x2) < 1e-7) return t;
        if (Math.abs(d) < 1e-6) break;
        t -= x2 / d;
      }
      var lo = 0, hi = 1; t = x;
      for (i = 0; i < 40; i++) { x2 = sx(t); if (Math.abs(x2 - x) < 1e-7) break; if (x > x2) lo = t; else hi = t; t = (lo + hi) / 2; }
      return t;
    }
    return function (x) { return x <= 0 ? 0 : x >= 1 ? 1 : sy(solve(x)); };
  }
  var EASE = cubicBezier(0.22, 1, 0.36, 1);

  // ---- small helpers -------------------------------------------------------------------------------------
  function num(v, d) { var n = Number(v); return (v === '' || v === null || v === undefined || isNaN(n)) ? d : n; }
  function bool(v, d) { if (v === undefined || v === null || v === '') return d; return v === true || v === 'true' || v === 1 || v === '1'; }
  function list(v) { if (Array.isArray(v)) return v; if (!v) return []; try { return JSON.parse(v); } catch (e) { return []; } }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  // *word* -> <em>word</em> (italic emphasis in the serif); nothing else is interpreted.
  function md(s) { return esc(s || '').replace(/\*([^*]+)\*/g, '<em>$1</em>'); }
  function snapEnter(d) {           // entrances must come from the set
    var best = ENTER[0];
    ENTER.forEach(function (e) { if (Math.abs(e - d) < Math.abs(best - d)) best = e; });
    return best;
  }
  function r3(x) { return Math.round(x * 1000) / 1000; }
  function fmtCount(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  // ---- captions: words -> calm phrases --------------------------------------------------------------------
  // Breaks: sentence end, a pause >= 0.15 s, the max word count, an explicit br:true, and always before a
  // punch word. A sentence of max+1 words that fits one 42-character line stays whole rather than leaving
  // a 3-word orphan (noted in the report as the one place the 4-6 rule bends).
  function groupCaptions(words, o) {
    var minW = o.minWords, maxW = o.maxWords, out = [], cur = [];
    function flush() { if (cur.length) out.push(cur); cur = []; }
    // first pass: sentences / pauses / punch
    var sentences = [], s = [];
    words.forEach(function (w, i) {
      var prev = words[i - 1];
      var pause = prev ? (w.s - prev.e) : 0;
      if (s.length && (w.punch || w.br || pause >= 0.15 || /[.!?]["')\]]?$/.test(prev.w))) { sentences.push(s); s = []; }
      s.push(w);
    });
    if (s.length) sentences.push(s);
    sentences.forEach(function (sent) {
      var chars = sent.map(function (w) { return w.w; }).join(' ').length;
      if (sent.length <= maxW || (sent.length === maxW + 1 && chars <= 42)) { cur = sent.slice(); flush(); return; }
      var n = Math.ceil(sent.length / maxW), size = Math.ceil(sent.length / n);
      for (var i = 0; i < sent.length; i += size) { cur = sent.slice(i, i + size); flush(); }
    });
    return out.map(function (ws) {
      return { words: ws, s: ws[0].s, e: ws[ws.length - 1].e, punch: !!ws[0].punch,
               text: ws.map(function (w) { return w.w; }).join(' '),
               html: ws.map(function (w) { return w.em ? '<em>' + esc(w.w) + '</em>' : esc(w.w); }).join(' ') };
    });
  }

  // ---- the schedule: pure data ----------------------------------------------------------------------------
  function schedule(v, fps, duration) {
    var S = { motions: [], captions: [], notes: [], duration: duration, fps: fps };
    function motion(id, kind, t, d, extra) {
      var m = { id: id, kind: kind, t: r3(t), d: r3(d) };
      for (var k in extra) m[k] = extra[k];
      S.motions.push(m); return m;
    }
    var covers = [];   // opaque cards: [{t: fully opaque time}]

    // opaque cards first, so anything under them can be retired without moving
    ['chapter', 'end'].forEach(function (c) {
      if (!bool(v[c + '_show'], false)) return;
      var tin = num(v[c + '_in'], 0), din = snapEnter(num(v[c + '_enter'], 1.4));
      var tout = num(v[c + '_out'], -1);
      if (tin < 0) { motion('#' + c, 'set-in', 0, 0, {}); }
      else motion('#' + c, 'in', tin, din, { style: 'card' });
      covers.push({ from: Math.max(0, tin), opaque: Math.max(0, tin + din), until: tout > 0 ? tout : Infinity });
      if (tout > 0) motion('#' + c, 'out', tout, din * EXIT_RATIO, { style: 'card' });
    });
    covers.sort(function (a, b) { return a.from - b.from; });
    function coveredAt(t) {
      for (var i = 0; i < covers.length; i++) if (t >= covers[i].from && t < covers[i].until) return covers[i];
      return null;
    }
    // a block that would exit while (or after) a card starts covering it just stays, and is hidden under it
    function blockExit(id, tout, dexit, style) {
      var c = coveredAt(tout) || coveredAt(tout + dexit);
      if (c) { motion(id, 'set-out', c.opaque, 0, {}); S.notes.push(id + ' retired under a card at ' + r3(c.opaque)); return; }
      motion(id, 'out', tout, dexit, { style: style });
    }
    // a block with no exit is retired (without moving) under the first opaque card that lands after it appears
    function retireUnder(id, since) {
      for (var i = 0; i < covers.length; i++) {
        if (covers[i].from >= since) { motion(id, 'set-out', covers[i].opaque, 0, {}); S.notes.push(id + ' retired under a card at ' + r3(covers[i].opaque)); return; }
      }
    }

    // hook
    if (bool(v.hook_show, true)) {
      var hin = num(v.hook_in, -1), hd = snapEnter(num(v.hook_enter, 1.4)), hout = num(v.hook_out, -1);
      if (hin < 0) motion('#hook', 'set-in', 0, 0, {}); else motion('#hook', 'in', hin, hd, { style: 'block' });
      if (hout > 0) blockExit('#hook', hout, hd * EXIT_RATIO, 'block'); else retireUnder('#hook', Math.max(0, hin));
    }
    // lower third
    if (bool(v.lt_show, true)) {
      var lin = num(v.lt_in, 0), ld = snapEnter(num(v.lt_enter, 0.7)), lout = num(v.lt_out, -1);
      motion('#lt', 'in', lin, ld, { style: 'block' });
      if (lout > 0) blockExit('#lt', lout, ld * EXIT_RATIO, 'block'); else retireUnder('#lt', lin);
    }
    // signature
    if (bool(v.sig_show, true)) {
      var sin = num(v.sig_in, 0), sd = snapEnter(num(v.sig_enter, 1.4)), sout = num(v.sig_out, -1);
      var kind = v.sig_kind || 'halo';
      if (kind === 'halo') {
        motion('#halo', 'draw', sin, sd, {});
        if (sout > 0) blockExit('#halo', sout, sd * EXIT_RATIO, 'fade'); else retireUnder('#halo', sin);
      } else {
        var place = v.sig_place || 'lower-third';
        if (place !== 'lower-third') motion('#counter', 'in', sin, 0.7, { style: 'block' });
        var cstart = place !== 'lower-third' ? sin + 0.7 : sin;
        motion(place === 'lower-third' ? '#lt .count' : '#counter .count', 'count', cstart, sd,
               { from: num(v.count_from, 11000), to: num(v.count_to, 11111) });
        if (place !== 'lower-third') { if (sout > 0) blockExit('#counter', sout, 0.7 * EXIT_RATIO, 'block'); else retireUnder('#counter', sin); }
      }
    }
    // captions
    var words = list(v.cap_words).map(function (w) {
      return { w: String(w.w), s: num(w.s, 0), e: num(w.e, 0), em: !!w.em, punch: !!w.punch, br: !!w.br };
    });
    var lead = num(v.cap_lead_frames, 2) / fps, hold = num(v.cap_hold, 0.9);
    var cIn = snapEnter(num(v.cap_enter, 0.35)), cOut = cIn * EXIT_RATIO;
    var phrases = groupCaptions(words, { minWords: num(v.cap_min_words, 4), maxWords: num(v.cap_max_words, 6) });
    phrases.forEach(function (p, i) {
      var next = phrases[i + 1];
      p.id = 'cap' + i;
      // start on the first output frame that is no more than `lead` before the first word (never earlier);
      // a punch caption gets no lead at all: its fade starts on the first frame at or after the punch word
      var plead = p.punch ? 0 : lead;
      p.tin = r3(Math.max(0, Math.ceil((p.s - plead) * fps - 1e-6) / fps));
      var floor = p.tin + cIn + Math.max(0.7, 0.25 + p.text.length / 17);     // legible hold, reading floor
      var want = Math.max(floor, p.e + hold);
      if (next) want = Math.min(want, next.s - lead - cOut - 0.02);
      p.tout = r3(want);
      S.captions.push(p);
      motion('#' + p.id, 'in', p.tin, cIn, { style: 'caption', punch: p.punch, firstWord: p.s });
      blockExit('#' + p.id, p.tout, cOut, 'caption');
    });
    return S;
  }

  // ---- rule check (Node or browser): returns a list of human-readable violations ---------------------------
  function check(S) {
    var bad = [];
    var moving = S.motions.filter(function (m) { return m.d > 0; }).sort(function (a, b) { return a.t - b.t; });
    for (var i = 0; i < moving.length; i++) {
      var m = moving[i];
      if (m.kind === 'in' || m.kind === 'draw' || m.kind === 'count') {
        if (ENTER.indexOf(m.d) < 0) bad.push(m.id + ' ' + m.kind + ' duration ' + m.d + ' not in {0.35, 0.7, 1.4}');
      }
      for (var j = i + 1; j < moving.length; j++) {
        var n = moving[j];
        if (n.t < m.t + m.d - 1e-6) bad.push('overlap: ' + m.id + ' ' + m.kind + ' [' + m.t + ', ' + r3(m.t + m.d) + '] with ' + n.id + ' ' + n.kind + ' [' + n.t + ', ' + r3(n.t + n.d) + ']');
      }
      if (m.t + m.d > S.duration + 1e-6) bad.push(m.id + ' still moving at the end (' + r3(m.t + m.d) + ' > ' + S.duration + ')');
    }
    S.captions.forEach(function (p) {
      var leadF = (p.s - p.tin) * S.fps;
      if (leadF > 2.0001) bad.push(p.id + ' fades in ' + leadF.toFixed(2) + ' frames before its first word');
      if (p.punch && p.tin < p.s - 1e-6) bad.push(p.id + ' (punch) starts fading in before the punch word is spoken');
      if (p.words.length < 4 || p.words.length > 6) S.notes.push(p.id + ' has ' + p.words.length + ' words: "' + p.text + '"' + (p.punch ? ' (punch line, stands alone by rule)' : ''));
    });
    return bad;
  }

  // ---- DOM + GSAP -----------------------------------------------------------------------------------------
  function mount(v, gsap, doc) {
    var rootEl = doc.querySelector('[data-composition-id]');
    var fps = num(rootEl.getAttribute('data-fps'), 30);
    var duration = num(rootEl.getAttribute('data-duration'), 12);
    function $(sel) { return doc.querySelector(sel); }
    function setHTML(sel, html) { var el = $(sel); if (el) el.innerHTML = html; }

    // content
    setHTML('#hook .kicker', md(v.hook_kicker));
    setHTML('#hook .title', md(v.hook_title));
    setHTML('#lt .name', md(v.lt_name));
    var ltTitle = md(v.lt_title), countTo = fmtCount(num(v.count_to, 11111));
    if ((v.sig_kind || 'halo') === 'counter' && (v.sig_place || 'lower-third') === 'lower-third' && ltTitle.indexOf(countTo) >= 0)
      ltTitle = ltTitle.replace(countTo, '<span class="count">' + countTo + '</span>');
    setHTML('#lt .title', ltTitle);
    setHTML('#chapter .numeral', md(v.chapter_numeral));
    setHTML('#chapter .title', md(v.chapter_title));
    setHTML('#end .kicker', md(v.end_kicker));
    setHTML('#end .title', md(v.end_title));
    setHTML('#end .detail', md(v.end_detail));
    setHTML('#end .tell', md(v.end_tell));
    setHTML('#end .wordmark', md(v.end_wordmark));
    setHTML('#counter .count', fmtCount(num(v.count_to, 11111)));
    setHTML('#counter .label', md(v.sig_label));
    var ring = $('#halo-ring');
    if (ring) {
      var cx = num(v.halo_cx, 540), cy = num(v.halo_cy, 680);
      ring.setAttribute('cx', cx); ring.setAttribute('cy', cy);
      // rotated -90 deg so the stroke starts at 12 o'clock and runs clockwise; the rotation swaps the radii
      ring.setAttribute('rx', num(v.halo_ry, 210)); ring.setAttribute('ry', num(v.halo_rx, 210));
      ring.setAttribute('transform', 'rotate(-90 ' + cx + ' ' + cy + ')');
    }

    var S = schedule(v, fps, duration);
    var capBox = $('#captions');
    S.captions.forEach(function (p) {
      var d = doc.createElement('div');
      d.className = 'cap'; d.id = p.id; d.innerHTML = p.html;
      capBox.appendChild(d);
    });
    var bad = check(S);
    root.__duSchedule = S; root.__duViolations = bad;

    var tl = gsap.timeline({ paused: true });
    // Initial state lives in the DOM/CSS (.layer starts hidden), never in a GSAP set at time 0: in testing, a
    // zero-length set at the very start was undone by the renderer's seeks and the frame-0 hook vanished.
    // Exits use immediateRender:false so they never paint their "from" state ahead of time.
    function show(el) { el.style.visibility = 'inherit'; el.style.opacity = '1'; }
    S.motions.forEach(function (m) {
      var el = $(m.id); if (!el) return;
      if (m.kind === 'set-in') { show(el); return; }
      if (m.kind === 'set-out') { tl.set(el, { autoAlpha: 0 }, Math.max(m.t, 1 / fps)); return; }
      if (m.kind === 'in') {
        var rise = m.style === 'caption' ? CAP_TRAVEL : m.style === 'card' ? 0 : TRAVEL;
        var fromS = m.style === 'card' ? 0.98 : 1;
        if (m.style === 'card') {
          tl.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: m.d, ease: EASE }, m.t);
          var inner = el.querySelector('.inner');
          if (inner) tl.fromTo(inner, { scale: fromS }, { scale: 1, duration: m.d, ease: EASE }, m.t);
        } else {
          tl.fromTo(el, { autoAlpha: 0, y: rise }, { autoAlpha: 1, y: 0, duration: m.d, ease: EASE }, m.t);
        }
        return;
      }
      if (m.kind === 'out') {
        var drift = m.style === 'card' || m.style === 'fade' || m.style === 'caption' ? 0 : EXIT_DRIFT;
        tl.fromTo(el, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: drift, duration: m.d, ease: EASE, immediateRender: false }, m.t);
        return;
      }
      if (m.kind === 'draw') {
        if (m.t <= 0) show($('#halo')); else tl.set('#halo', { autoAlpha: 1 }, m.t);
        tl.fromTo(ring, { attr: { 'stroke-dashoffset': 1 } }, { attr: { 'stroke-dashoffset': 0 }, duration: m.d, ease: EASE }, m.t);
        return;
      }
      if (m.kind === 'count') {
        // frame-quantised: one text set per output frame, so seeking (which suppresses callbacks) is exact
        var n = Math.max(1, Math.round(m.d * fps));
        el.textContent = fmtCount(m.from);              // starting value in the DOM, not a set at t = 0
        for (var k = 1; k <= n; k++) {
          var val = m.from + (m.to - m.from) * EASE(k / n);
          tl.set(el, { textContent: fmtCount(val) }, r3(m.t + k / fps));
        }
        return;
      }
    });
    tl.set({}, {}, duration);   // pin the timeline to the composition length
    return tl;
  }

  var DU = { EASE: EASE, ENTER: ENTER, EXIT_RATIO: EXIT_RATIO, groupCaptions: groupCaptions,
             schedule: schedule, check: check, mount: mount, fmtCount: fmtCount, md: md };
  if (typeof module !== 'undefined' && module.exports) module.exports = DU;
  else root.DivineUnion = DU;
})(typeof window !== 'undefined' ? window : globalThis);
