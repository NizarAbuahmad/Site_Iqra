/* The Academy walkthrough: the steps are in the HTML as a list (what a crawler and a
 * no-JS visitor see); this turns the list into a one-step-at-a-time player.
 * Classic script; the pure core is exported for node --test (tests/academy.test.mjs).
 *
 * DOM contract: <section data-walkthrough> holding <ol class="walk-steps"> of
 * <li class="walk-step" data-x data-y data-w data-h> (the four data-* absent when the
 * step has no hotspot), each with <figure><img><figcaption>; an optional <a class="try-link">
 * anywhere on the page. The player appends itself to the section and hides the list. */
(function () {
  'use strict';
  var DIGITS = '٠١٢٣٤٥٦٧٨٩';
  var core = {
    toArabicDigits: function (n) { return String(n).replace(/\d/g, function (d) { return DIGITS[+d]; }); },
    clampIndex: function (i, n) { return Math.max(0, Math.min(n - 1, i)); },
    hotspotStyle: function (h) { return 'left:' + h.x + '%;top:' + h.y + '%;width:' + h.w + '%;height:' + h.h + '%'; },
    stepLabel: function (i, n) { return 'الخطوة ' + core.toArabicDigits(i + 1) + ' من ' + core.toArabicDigits(n); },
    // Arrows follow the reading direction: in RTL, left is forward. +1 forward, -1 back, 0 not ours.
    arrowDelta: function (key, rtl) {
      if (key !== 'ArrowLeft' && key !== 'ArrowRight') return 0;
      return (key === 'ArrowLeft') === !!rtl ? 1 : -1;
    },
  };
  if (typeof module === 'object' && module.exports) { module.exports = core; return; }

  function readHotspot(li) {
    if (!li.hasAttribute('data-x')) return null;
    var h = { x: +li.dataset.x, y: +li.dataset.y, w: +li.dataset.w, h: +li.dataset.h };
    // A malformed attribute means "no hotspot", never a ring at NaN%.
    return [h.x, h.y, h.w, h.h].every(isFinite) ? h : null;
  }

  function mount(root) {
    var list = root.querySelector('.walk-steps');
    var items = Array.prototype.slice.call(root.querySelectorAll('.walk-step'));
    var steps = [];
    items.forEach(function (li) {
      var img = li.querySelector('img');
      var fig = li.querySelector('figcaption');
      if (!img || !fig) return;
      steps.push({
        src: img.getAttribute('src'), alt: img.getAttribute('alt') || '',
        caption: fig.textContent.trim(), hot: readHotspot(li),
      });
    });
    if (!list || !steps.length) return;
    var tryLink = document.querySelector('.try-link');
    var rtl = window.getComputedStyle(root).direction === 'rtl';
    var i = 0;

    var player = document.createElement('div');
    player.className = 'walk-player';
    player.setAttribute('role', 'group');
    player.setAttribute('aria-label', 'شرح خطوة بخطوة');
    player.innerHTML =
      '<div class="walk-status" aria-live="polite" aria-atomic="true">' +
      '<p class="walk-count"></p>' +
      '<p class="walk-caption"></p>' +
      '</div>' +
      '<div class="walk-frame"><img class="walk-img" width="780" height="1688" alt=""><button type="button" class="walk-hot"></button></div>' +
      '<div class="walk-controls">' +
      '<button type="button" class="walk-next btn-sm btn-sm-primary">التالي</button>' +
      '<button type="button" class="walk-prev btn-sm">السابق</button>' +
      '<button type="button" class="walk-restart btn-sm">من البداية</button>' +
      '</div>';
    var img = player.querySelector('.walk-img');
    var hot = player.querySelector('.walk-hot');
    var status = player.querySelector('.walk-status');
    var cap = player.querySelector('.walk-caption');
    var count = player.querySelector('.walk-count');
    var next = player.querySelector('.walk-next');
    var prev = player.querySelector('.walk-prev');
    var restart = player.querySelector('.walk-restart');

    function render() {
      var s = steps[i];
      img.src = s.src;
      img.alt = s.alt;
      cap.textContent = s.caption;
      count.textContent = core.stepLabel(i, steps.length);
      var last = i === steps.length - 1;
      // The live region carries the full caption; the ring only says what pressing it does.
      // On the last step with nowhere to go the ring would be a focusable button that does nothing.
      hot.hidden = !s.hot || (last && !tryLink);
      if (!hot.hidden) {
        hot.setAttribute('style', core.hotspotStyle(s.hot));
        hot.setAttribute('aria-label', last ? 'جرّبها الآن' : 'اضغط للمتابعة');
      } else {
        hot.removeAttribute('style');
        hot.removeAttribute('aria-label');
      }
      prev.disabled = i === 0;
      restart.disabled = i === 0;
      // On a step with a hotspot the ring is the way on, so the button steps aside;
      // the arrow keys and the hotspot (a real button) still reach the next step.
      next.hidden = !!s.hot && !last;
      next.textContent = last ? (tryLink ? 'جرّبها الآن' : 'انتهت الخطوات') : 'التالي';
      next.disabled = last && !tryLink;
      // Warm the next screenshot so the tap does not wait on the network.
      if (!last) { var pre = new Image(); pre.src = steps[i + 1].src; }
    }
    // A control the visitor was on may have just been hidden or disabled; keep
    // keyboard focus inside the player instead of dropping it to <body>.
    function keepFocus(was) {
      if (!was || !player.contains(was) || (!was.hidden && !was.disabled)) return;
      var to = !hot.hidden ? hot : (!next.hidden && !next.disabled ? next : (!prev.disabled ? prev : restart));
      to.focus({ preventScroll: true }); // a focus() scroll would jump to the new ring
    }
    // The ring a visitor just pressed may be far down the frame, so the page is scrolled well
    // below the step count and caption; bring them back, clear of the sticky header
    // (manhaj.css's html scroll-padding-top: 100px), but only when they are not already in view.
    function showStatus() {
      var r = status.getBoundingClientRect();
      if (r.top < 96 || r.bottom > window.innerHeight) status.scrollIntoView({ block: 'start' });
    }
    function go(n) {
      var to = core.clampIndex(n, steps.length);
      if (to === i) return; // nothing changed: no re-render, no second announcement
      var was = document.activeElement;
      i = to;
      render();
      keepFocus(was);
      showStatus();
    }
    function advance() {
      if (i === steps.length - 1) { if (tryLink) window.location.href = tryLink.href; return; }
      go(i + 1);
    }
    hot.addEventListener('click', advance);
    next.addEventListener('click', advance);
    prev.addEventListener('click', function () { go(i - 1); });
    restart.addEventListener('click', function () { go(0); });
    // Arrows follow the reading direction: in RTL, left is forward. Only while focus
    // is inside the player, so the page's own scrolling is never taken over.
    player.addEventListener('keydown', function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      var d = core.arrowDelta(e.key, rtl);
      if (d) { e.preventDefault(); go(i + d); }
    });

    list.hidden = true;
    root.appendChild(player);
    render();
  }

  function init() {
    var roots = document.querySelectorAll('[data-walkthrough]');
    for (var k = 0; k < roots.length; k++) mount(roots[k]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
