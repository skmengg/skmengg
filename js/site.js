// SKM Engg — small progressive enhancements. The site works without this file.
(function () {
  'use strict';

  // Menu button on compact widths
  var toggle = document.querySelector('.menu-toggle');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    var setOpen = function (open) {
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.querySelector('.menu-label').textContent = open ? 'Close' : 'Menu';
    };
    toggle.addEventListener('click', function () {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) { setOpen(false); toggle.focus(); }
    });
    nav.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });
  }

  // Banyan roots grow once when the timeline scrolls into view
  var roots = document.querySelector('.roots-list');
  if (roots) {
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) { roots.classList.add('is-visible'); io.disconnect(); }
        });
      }, { threshold: 0.2 });
      io.observe(roots);
    } else {
      roots.classList.add('is-visible');
    }
  }

  // Segmented control: mark the section in view
  var seg = document.querySelectorAll('.segmented a[href^="#"]');
  if (seg.length && 'IntersectionObserver' in window) {
    var byId = {};
    seg.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var so = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          seg.forEach(function (a) { a.classList.remove('is-active'); a.removeAttribute('aria-current'); });
          var a = byId[entry.target.id];
          if (a) { a.classList.add('is-active'); a.setAttribute('aria-current', 'true'); }
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(byId).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) so.observe(el);
    });
  }

  // "About SKM Groups" film: pop-up player on wide screens, YouTube on phones (as on the old site)
  var filmLink = document.querySelector('[data-film]');
  var film = document.querySelector('.film-dialog');
  if (filmLink && film && typeof film.showModal === 'function') {
    var frame = film.querySelector('.film-frame');
    var closeFilm = function () { film.close(); };
    film.addEventListener('close', function () { frame.innerHTML = ''; filmLink.focus(); });
    film.querySelector('.film-close').addEventListener('click', closeFilm);
    film.addEventListener('click', function (e) { if (e.target === film) closeFilm(); });
    filmLink.addEventListener('click', function (e) {
      if (window.innerWidth <= 700) return;
      e.preventDefault();
      var id = filmLink.getAttribute('data-film');
      frame.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + id +
        '?autoplay=1&rel=0" title="About SKM Groups" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>';
      film.showModal();
    });
  }

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Scroll reveal: each [data-reveal] rises into place once
  var reveals = document.querySelectorAll('[data-reveal]');
  if (reveals.length) {
    if ('IntersectionObserver' in window && !reduceMotion) {
      var ro = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) { entry.target.classList.add('in'); ro.unobserve(entry.target); }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
      reveals.forEach(function (el) { ro.observe(el); });
    } else {
      reveals.forEach(function (el) { el.classList.add('in'); });
    }
  }

  // Facts count up once when they come into view; the final number is in the HTML
  var counters = document.querySelectorAll('[data-count]');
  if (counters.length && 'IntersectionObserver' in window && !reduceMotion) {
    var co = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var el = entry.target, end = parseInt(el.getAttribute('data-count'), 10), start = el.hasAttribute('data-from') ? parseInt(el.getAttribute('data-from'), 10) : 0;
        var t0 = null, dur = 1400;
        var step = function (t) {
          if (!t0) t0 = t;
          var p = Math.min((t - t0) / dur, 1), eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(start + (end - start) * eased);
          if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        co.unobserve(el);
      });
    }, { threshold: 0.6 });
    counters.forEach(function (el) {
      if (el.getBoundingClientRect().top > window.innerHeight) el.textContent = el.getAttribute('data-from') || '0';
      co.observe(el);
    });
  }

  // Photo strip arrows
  var strip = document.querySelector('.strip');
  var stripBtns = document.querySelectorAll('[data-strip]');
  if (strip && stripBtns.length) {
    var update = function () {
      var max = strip.scrollWidth - strip.clientWidth - 2;
      stripBtns[0].disabled = strip.scrollLeft <= 2;
      stripBtns[1].disabled = strip.scrollLeft >= max;
    };
    stripBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        var item = strip.querySelector('figure');
        var stepPx = item ? item.getBoundingClientRect().width + 20 : strip.clientWidth * 0.8;
        strip.scrollBy({ left: stepPx * parseInt(b.getAttribute('data-strip'), 10), behavior: reduceMotion ? 'auto' : 'smooth' });
      });
    });
    strip.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  // Current year in the footer
  var year = document.querySelector('[data-year]');
  if (year) year.textContent = new Date().getFullYear();
})();
