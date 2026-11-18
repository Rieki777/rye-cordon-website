/*
 * The Studio's overlay engine (WP 1.5), from the October engine
 * (design/exploration-2026-10-15/templates/shared/engine.js): the same one
 * soft ease and the same rule that initial state lives in the DOM, never in a
 * zero-length set at time 0 (the renderer's seeks undo it). Unlike October's,
 * it schedules nothing itself: every box, size and time comes from the
 * layout items vars.ts wrote (captions are shared/edl.ts captionCues()), so
 * layout.json is exactly what is drawn.
 */
(function (root) {
  'use strict';

  function cubicBezier(p1x, p1y, p2x, p2y) {
    var cx = 3 * p1x, bx = 3 * (p2x - p1x) - cx, ax = 1 - cx - bx;
    var cy = 3 * p1y, by = 3 * (p2y - p1y) - cy, ay = 1 - cy - by;
    function sx(t) { return ((ax * t + bx) * t + cx) * t; }
    function sy(t) { return ((ay * t + by) * t + cy) * t; }
    function dx(t) { return (3 * ax * t + 2 * bx) * t + cx; }
    function solve(x) {
      var t = x, i, d, x2;
      for (i = 0; i < 8; i++) { x2 = sx(t) - x; d = dx(t); if (Math.abs(x2) < 1e-7) return t; if (Math.abs(d) < 1e-6) break; t -= x2 / d; }
      var lo = 0, hi = 1; t = x;
      for (i = 0; i < 40; i++) { x2 = sx(t); if (Math.abs(x2 - x) < 1e-7) break; if (x > x2) lo = t; else hi = t; t = (lo + hi) / 2; }
      return t;
    }
    return function (x) { return x <= 0 ? 0 : x >= 1 ? 1 : sy(solve(x)); };
  }
  var EASE = cubicBezier(0.22, 1, 0.36, 1);

  // How each motion preset enters; the exit runs the same way back, half the travel. Presets past the kit's
  // tone ceiling never reach here (Check C13); anything unknown fades.
  var FROM = {
    fade: {}, cut: {}, draw: {},
    rise: { y: 16 }, settle: { scale: 0.98 }, grow: { scale: 0.94 }, slide: { x: 24 }, pop: { scale: 0.9 },
  };

  function list(v) { if (Array.isArray(v)) return v; if (!v) return []; try { return JSON.parse(v); } catch (e) { return []; } }

  function mount(v, gsap, doc) {
    var rootEl = doc.querySelector('[data-composition-id]');
    var fps = Number(rootEl.getAttribute('data-fps')) || 30;
    var duration = Number(rootEl.getAttribute('data-duration')) || 1;
    var items = list(v.items);
    var tl = gsap.timeline({ paused: true });
    function show(el) { el.style.visibility = 'inherit'; el.style.opacity = '1'; }

    items.forEach(function (it) {
      var box = doc.createElement('div');
      box.className = 'item k-' + it.kind;
      box.id = it.id;
      box.style.left = it.box.x + 'px'; box.style.top = it.box.y + 'px';
      box.style.width = it.box.w + 'px'; box.style.height = it.box.h + 'px';
      box.style.fontSize = it.px + 'px';
      if (it.kind === 'signature') {
        box.innerHTML = '<svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46" pathLength="1" /></svg>' +
          (it.html ? '<p class="text">' + it.html + '</p>' : '');
      } else {
        box.innerHTML = '<p class="text">' + it.html + '</p>' + (it.sub ? '<p class="sub" style="font-size:' + it.sub.px + 'px">' + it.sub.html + '</p>' : '');
      }
      var el = box;
      if (it.card) {
        var card = doc.createElement('div');
        card.className = 'card c-' + it.kind;
        card.id = it.id + '-card';
        card.appendChild(box);
        el = card;
      }
      rootEl.appendChild(el);

      var start = Math.max(0, it.start), end = Math.min(duration, it.end);
      var from = FROM[it.motion] || {};
      if (start <= 0 && !(it.enter > 0)) show(el);
      else if (!(it.enter > 0) || it.motion === 'cut') tl.set(el, { autoAlpha: 1 }, Math.max(start, 1 / fps));
      else {
        var a = { autoAlpha: 0 }, b = { autoAlpha: 1, duration: it.enter, ease: EASE };
        for (var k in from) { a[k] = from[k]; b[k] = k === 'scale' ? 1 : 0; }
        tl.fromTo(el, a, b, start);
        if (it.kind === 'signature') {
          var ring = el.querySelector('circle');
          if (ring) tl.fromTo(ring, { attr: { 'stroke-dashoffset': 1 } }, { attr: { 'stroke-dashoffset': 0 }, duration: it.enter, ease: EASE }, start);
        }
      }
      if (end < duration - 1e-6) {
        if (it.exit > 0) {
          var outTo = { autoAlpha: 0, duration: it.exit, ease: EASE, immediateRender: false };
          for (var j in from) outTo[j] = j === 'scale' ? 1 - (1 - from[j]) / 2 : from[j] / 2;
          var outFrom = { autoAlpha: 1 };
          for (var m in from) outFrom[m] = m === 'scale' ? 1 : 0;
          tl.fromTo(el, outFrom, outTo, Math.max(start, end - it.exit));
        } else tl.set(el, { autoAlpha: 0 }, end);
      }
    });
    tl.set({}, {}, duration);   // pin the timeline to the composition length
    root.__studioItems = items;
    return tl;
  }

  var API = { EASE: EASE, mount: mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.StudioOverlay = API;
})(typeof window !== 'undefined' ? window : globalThis);
