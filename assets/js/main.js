/**
 * main.js — 深色/浅色主题切换
 * 策略：
 *   1. 默认跟随系统 prefers-color-scheme
 *   2. 手动切换后写入 localStorage 持久化
 *   3. 页面加载时先读 localStorage，无记录则回退系统偏好
 */

(function () {
  'use strict';

  var html = document.documentElement;
  var toggleBtn = document.getElementById('theme-toggle');
  var STORAGE_KEY = 'theme';

  /* ================================================================
   * 获取当前生效主题
   * ============================================================ */
  function getTheme() {
    var stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') {
      return stored;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  /* ================================================================
   * 应用主题到 <html>
   * ============================================================ */
  function applyTheme(theme) {
    if (theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }

  /* ================================================================
   * 持久化保存
   * ============================================================ */
  function saveTheme(theme) {
    localStorage.setItem(STORAGE_KEY, theme);
  }

  /* ================================================================
   * 切换逻辑
   * ============================================================ */
  function toggleTheme() {
    var current = html.classList.contains('dark') ? 'dark' : 'light';
    var next    = current === 'dark' ? 'light' : 'dark';
    saveTheme(next);
    applyTheme(next);
  }

  /* ================================================================
   * 初始化
   * ============================================================ */
  function initMotion() {
    var ambient = document.createElement('div');
    ambient.className = 'ambient-motion';
    ambient.setAttribute('aria-hidden', 'true');
    ambient.innerHTML = '<span></span><span></span><span></span>';
    document.body.prepend(ambient);

    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var progress = document.createElement('div');
    progress.className = 'scroll-progress';
    progress.setAttribute('aria-hidden', 'true');
    document.body.appendChild(progress);

    var updateProgress = function () {
      var distance = document.documentElement.scrollHeight - window.innerHeight;
      var ratio = distance > 0 ? Math.min(1, window.scrollY / distance) : 0;
      progress.style.transform = 'scaleX(' + ratio + ')';
    };
    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true });
    if (reducedMotion) return;

    document.documentElement.classList.add('motion-ready');
    var revealItems = Array.prototype.slice.call(document.querySelectorAll('.home-section, .proof-strip, .home-cta, .contact-banner, .page-intro, .about-highlights, .post-item, .archive-section'));
    revealItems.forEach(function (item, index) {
      item.classList.add('reveal-item');
      item.style.setProperty('--reveal-delay', Math.min(index % 4, 3) * 70 + 'ms');
    });
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px' });
    revealItems.forEach(function (item) { revealObserver.observe(item); });

    var finePointer = window.matchMedia('(pointer: fine)').matches;
    var hero = document.querySelector('.home-hero');
    if (hero && finePointer) {
      hero.addEventListener('pointermove', function (event) {
        var rect = hero.getBoundingClientRect();
        hero.style.setProperty('--pointer-x', ((event.clientX - rect.left) / rect.width * 100).toFixed(1) + '%');
        hero.style.setProperty('--pointer-y', ((event.clientY - rect.top) / rect.height * 100).toFixed(1) + '%');
      });
    }

    if (finePointer) {
      document.querySelectorAll('.profile-card, .capability-card, .project-card-rich').forEach(function (card) {
        card.classList.add('motion-tilt');
        card.addEventListener('pointermove', function (event) {
          var rect = card.getBoundingClientRect();
          var x = (event.clientX - rect.left) / rect.width;
          var y = (event.clientY - rect.top) / rect.height;
          card.style.setProperty('--tilt-x', ((.5 - y) * 5).toFixed(2) + 'deg');
          card.style.setProperty('--tilt-y', ((x - .5) * 6).toFixed(2) + 'deg');
          card.style.setProperty('--spot-x', (x * 100).toFixed(1) + '%');
          card.style.setProperty('--spot-y', (y * 100).toFixed(1) + '%');
        });
        card.addEventListener('pointerleave', function () {
          card.style.setProperty('--tilt-x', '0deg');
          card.style.setProperty('--tilt-y', '0deg');
        });
      });
    }

    var counters = document.querySelectorAll('[data-count]');
    var counterObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var element = entry.target;
        var target = Number(element.dataset.count);
        var decimals = Number(element.dataset.decimals || 0);
        var suffix = element.dataset.suffix || '';
        var start = performance.now();
        var duration = 900;
        var tick = function (now) {
          var value = Math.min(1, (now - start) / duration);
          var eased = 1 - Math.pow(1 - value, 3);
          element.textContent = (target * eased).toFixed(decimals) + suffix;
          if (value < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        counterObserver.unobserve(element);
      });
    }, { threshold: .65 });
    counters.forEach(function (counter) { counterObserver.observe(counter); });
  }

  function initProjectFilters() {
    var roots = document.querySelectorAll('[data-project-filter-root]');
    if (!roots.length) return;

    roots.forEach(function (root) {
      var buttons = Array.prototype.slice.call(root.querySelectorAll('[data-filter]'));
      var cards = Array.prototype.slice.call(root.querySelectorAll('[data-project-card]'));
      var searchInput = root.querySelector('[data-project-search]');
      var summary = root.querySelector('[data-filter-summary]');
      var emptyNotice = root.querySelector('[data-filter-empty]');
      var activeFilter = root.getAttribute('data-default-filter') || 'all';

      function applyFilter() {
        var keyword = searchInput ? searchInput.value.trim().toLowerCase() : '';
        var visibleCount = 0;

        cards.forEach(function (card) {
          var category = card.getAttribute('data-category') || '';
          var isFeatured = card.getAttribute('data-featured') === 'true';
          var searchBlob = card.getAttribute('data-search') || '';

          var matchesCategory =
            activeFilter === 'all' ||
            (activeFilter === 'featured' ? isFeatured : category === activeFilter);
          var matchesSearch = !keyword || searchBlob.indexOf(keyword) !== -1;
          var show = matchesCategory && matchesSearch;

          card.hidden = !show;
          if (show) visibleCount += 1;
        });

        if (summary) {
          if (keyword) {
            summary.textContent = '搜索 "' + searchInput.value.trim() + '" 找到 ' + visibleCount + ' 个项目';
          } else if (activeFilter === 'all') {
            summary.textContent = '共显示 ' + visibleCount + ' 个核心项目';
          } else {
            summary.textContent = activeFilter + ' 方向 · 共 ' + visibleCount + ' 个项目';
          }
        }

        if (emptyNotice) {
          emptyNotice.hidden = visibleCount > 0;
        }
      }

      function setActiveFilter(nextFilter) {
        activeFilter = nextFilter;
        buttons.forEach(function (btn) {
          var isActive = btn.getAttribute('data-filter') === activeFilter;
          btn.classList.toggle('is-active', isActive);
          btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        });
        applyFilter();
      }

      buttons.forEach(function (btn) {
        btn.addEventListener('click', function () {
          setActiveFilter(btn.getAttribute('data-filter') || 'all');
        });
      });

      if (searchInput) {
        searchInput.addEventListener('input', applyFilter);
      }

      document.querySelectorAll('[data-jump-filter]').forEach(function (trigger) {
        trigger.addEventListener('click', function () {
          var targetFilter = trigger.getAttribute('data-jump-filter');
          if (targetFilter && buttons.some(function (b) { return b.getAttribute('data-filter') === targetFilter; })) {
            setActiveFilter(targetFilter);
          }
        });
      });

      applyFilter();
    });
  }

  function initCodeBlocks() {
    var langMap = {
      verilog: 'Verilog',
      systemverilog: 'SystemVerilog',
      vhdl: 'VHDL',
      c: 'C',
      cpp: 'C++',
      python: 'Python',
      py: 'Python',
      javascript: 'JavaScript',
      js: 'JavaScript',
      html: 'HTML',
      css: 'CSS',
      liquid: 'Liquid',
      tcl: 'Tcl',
      bash: 'Shell',
      sh: 'Shell',
      sql: 'SQL',
      json: 'JSON'
    };

    document.querySelectorAll('.project-content .highlighter-rouge, .post-content .highlighter-rouge').forEach(function (block) {
      if (block.querySelector('.code-toolbar')) return;
      var codeEl = block.querySelector('pre code') || block.querySelector('pre');
      if (!codeEl) return;

      var langMatch = block.className.match(/language-([a-z0-9_+-]+)/i);
      var rawLang = langMatch ? langMatch[1].toLowerCase() : 'code';
      var displayLang = langMap[rawLang] || rawLang.toUpperCase();

      var bar = document.createElement('div');
      bar.className = 'code-toolbar';

      var label = document.createElement('span');
      label.className = 'code-lang';
      label.textContent = displayLang;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-copy-btn';
      btn.textContent = '复制代码';
      btn.addEventListener('click', function () {
        var text = codeEl.innerText || codeEl.textContent || '';
        var finish = function () {
          btn.textContent = '已复制 ✓';
          btn.classList.add('is-copied');
          setTimeout(function () {
            btn.textContent = '复制代码';
            btn.classList.remove('is-copied');
          }, 1600);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(finish).catch(function () {});
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); finish(); } catch (e) {}
          document.body.removeChild(ta);
        }
      });

      bar.appendChild(label);
      bar.appendChild(btn);
      block.insertBefore(bar, block.firstChild);
    });
  }

  function init() {
    applyTheme(getTheme());

    if (toggleBtn) {
      toggleBtn.addEventListener('click', toggleTheme);
    }

    initProjectFilters();
    initCodeBlocks();
    initMotion();

    /* 监听系统主题变化（当用户未手动设置时自动跟随） */
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (!stored || (stored !== 'dark' && stored !== 'light')) {
        applyTheme(e.matches ? 'dark' : 'light');
      }
    });
  }

  /* 页面加载完成后初始化 */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
