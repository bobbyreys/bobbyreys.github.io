// Image viewer (mock). Replaces the old lightbox in js/shared.js.
// Every expandable image gets keyboard access, and the viewer opens fit to screen with a second step
// to actual size: click or tap to zoom, drag to move around, Esc to close, focus returns to the image.
(function () {
  var TRIGGERS = '.hero-image-container img, .feature-image img, .figure-single img, .figure-frame img, .ba-image img';
  var MAX_ZOOM_WIDTH = 4000;

  function init() {
    if (!document.querySelector('.project-header')) return;

    var items = [];
    document.querySelectorAll(TRIGGERS).forEach(function (img) {
      var src = img.getAttribute('src');
      if (src && src.indexOf('[') === -1) items.push({ el: img, img: img });
    });
    document.querySelectorAll('.design-card').forEach(function (card) {
      var img = card.querySelector('img');
      var src = img && img.getAttribute('src');
      if (src && src.indexOf('[') === -1) items.push({ el: card, img: img });
    });
    if (!items.length) return;

    // ---- the viewer
    var iv = document.createElement('div');
    iv.className = 'iv';
    iv.hidden = true;
    iv.setAttribute('role', 'dialog');
    iv.setAttribute('aria-modal', 'true');
    iv.setAttribute('aria-label', 'Image viewer');
    iv.innerHTML =
      '<div class="iv-bar">' +
        '<p class="iv-caption"></p>' +
        '<span class="iv-hint" aria-hidden="true">Drag to move around</span>' +
        '<div class="iv-actions">' +
          '<button type="button" class="iv-zoom">Zoom in</button>' +
          '<button type="button" class="iv-close" aria-label="Close image viewer">Close</button>' +
        '</div>' +
      '</div>' +
      '<div class="iv-stage" tabindex="0"><img class="iv-img" alt=""></div>';
    document.body.appendChild(iv);

    var stage = iv.querySelector('.iv-stage');
    var big = iv.querySelector('.iv-img');
    var caption = iv.querySelector('.iv-caption');
    var zoomBtn = iv.querySelector('.iv-zoom');
    var closeBtn = iv.querySelector('.iv-close');
    var opener = null, zoomed = false, inerted = [], dragged = false;

    function targetWidth() {
      var w = big.naturalWidth / (window.devicePixelRatio || 1);
      return Math.min(w, MAX_ZOOM_WIDTH);
    }
    function canZoom() {
      var fit = zoomed ? 0 : big.getBoundingClientRect().width;
      return zoomed || targetWidth() > fit + 24;
    }
    function refreshControls() {
      zoomBtn.textContent = zoomed ? 'Fit to screen' : 'Zoom in';
      iv.classList.toggle('is-zoomed', zoomed);
    }

    // zoom in or out, keeping the point under the pointer (or the middle of the screen) where it was
    function setZoom(on, cx, cy) {
      if (on === zoomed) return;
      var r = big.getBoundingClientRect(), s = stage.getBoundingClientRect();
      var fx = cx == null ? 0.5 : Math.min(1, Math.max(0, (cx - r.left) / r.width));
      var fy = cy == null ? 0.5 : Math.min(1, Math.max(0, (cy - r.top) / r.height));
      var tx = cx == null ? s.left + s.width / 2 : cx;
      var ty = cy == null ? s.top + s.height / 2 : cy;
      zoomed = on;
      if (on) { big.style.width = targetWidth() + 'px'; }
      else { big.style.width = ''; }
      refreshControls();
      if (on) {
        var r2 = big.getBoundingClientRect();
        stage.scrollLeft += (r2.left + fx * r2.width) - tx;
        stage.scrollTop += (r2.top + fy * r2.height) - ty;
      } else {
        stage.scrollLeft = 0; stage.scrollTop = 0;
      }
    }

    function open(item) {
      opener = item.el;
      big.removeAttribute('style');
      zoomed = false;
      big.src = item.img.currentSrc || item.img.src;
      big.alt = item.img.alt || 'Project image';
      caption.textContent = item.img.alt || '';
      iv.hidden = false;
      iv.classList.remove('is-zoomed');
      refreshControls();
      // everything behind the viewer is unreachable while it is open
      inerted = [];
      Array.prototype.forEach.call(document.body.children, function (n) {
        if (n !== iv && n.tagName !== 'SCRIPT' && !n.inert) { n.inert = true; inerted.push(n); }
      });
      document.documentElement.style.overflow = 'hidden';
      requestAnimationFrame(function () {
        iv.classList.add('is-open');
        zoomBtn.hidden = !canZoom();
        closeBtn.focus({ preventScroll: true });
      });
      if (!big.complete) big.addEventListener('load', function onload() {
        big.removeEventListener('load', onload);
        zoomBtn.hidden = !canZoom();
      });
    }

    function close() {
      if (iv.hidden) return;
      iv.classList.remove('is-open');
      iv.hidden = true;
      inerted.forEach(function (n) { n.inert = false; });
      inerted = [];
      document.documentElement.style.overflow = '';
      big.removeAttribute('src');
      if (opener) opener.focus({ preventScroll: true });
    }

    // ---- make every expandable image a real, focusable control
    items.forEach(function (item) {
      var el = item.el;
      el.setAttribute('data-expandable', '');
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      el.setAttribute('aria-haspopup', 'dialog');
      el.setAttribute('aria-label', item.img.alt ? 'Expand image: ' + item.img.alt : 'Expand image');
      el.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); open(item); });
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(item); }
      });
    });

    // ---- inside the viewer
    big.addEventListener('click', function (e) {
      e.stopPropagation();
      if (dragged) { dragged = false; return; }
      if (!zoomed && !canZoom()) return;
      setZoom(!zoomed, e.clientX, e.clientY);
    });
    stage.addEventListener('click', function (e) { if (e.target === stage) close(); });
    zoomBtn.addEventListener('click', function () { setZoom(!zoomed); });
    closeBtn.addEventListener('click', close);

    // drag to move around when zoomed (mouse only; touch scrolls natively)
    var drag = null;
    big.addEventListener('pointerdown', function (e) {
      if (!zoomed || e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop };
      dragged = false;
      big.setPointerCapture(e.pointerId);
    });
    big.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!dragged && Math.abs(dx) + Math.abs(dy) < 5) return;
      dragged = true;
      iv.classList.add('is-dragging');
      stage.scrollLeft = drag.sl - dx;
      stage.scrollTop = drag.st - dy;
    });
    function endDrag() { drag = null; iv.classList.remove('is-dragging'); }
    big.addEventListener('pointerup', endDrag);
    big.addEventListener('pointercancel', endDrag);

    document.addEventListener('keydown', function (e) {
      if (iv.hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key === 'Tab') {
        var f = [closeBtn, zoomBtn, stage].filter(function (n) { return !n.hidden; });
        f.sort(function (a, b) { return (a === closeBtn ? 0 : a === zoomBtn ? 1 : 2) - (b === closeBtn ? 0 : b === zoomBtn ? 1 : 2); });
        var i = f.indexOf(document.activeElement);
        var next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i === f.length - 1 ? 0 : i + 1);
        e.preventDefault();
        f[next].focus();
        return;
      }
      if (e.key === '+' || e.key === '=') { if (canZoom()) setZoom(true); }
      else if (e.key === '-' || e.key === '_' || e.key === '0') { setZoom(false); }
      else if (zoomed && e.target !== stage) {
        var step = 80;
        if (e.key === 'ArrowLeft') stage.scrollLeft -= step;
        else if (e.key === 'ArrowRight') stage.scrollLeft += step;
        else if (e.key === 'ArrowUp') stage.scrollTop -= step;
        else if (e.key === 'ArrowDown') stage.scrollTop += step;
        else return;
        e.preventDefault();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
