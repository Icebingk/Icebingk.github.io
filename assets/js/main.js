/**
 * main.js — 主题切换、首页代码预览窗、项目筛选与 IDE 代码块增强
 */
(function () {
  'use strict';

  var html = document.documentElement;
  var toggleBtn = document.getElementById('theme-toggle');
  var STORAGE_KEY = 'theme';

  function getTheme() {
    var stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function applyTheme(theme) {
    html.classList.toggle('dark', theme === 'dark');
  }

  function toggleTheme() {
    var next = html.classList.contains('dark') ? 'light' : 'dark';
    localStorage.setItem(STORAGE_KEY, next);
    applyTheme(next);
  }

  function copyText(text, onDone) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(onDone).catch(function () {});
      return;
    }
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      onDone();
    } catch (e) {}
    document.body.removeChild(ta);
  }

  /* ---- 首页交互式代码展示窗（逐行显影 + 自动轮播 + 悬停暂停） ---- */
  function initCodeShowcase() {
    var stages = document.querySelectorAll('[data-code-showcase]');
    if (!stages.length) return;
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    stages.forEach(function (stage) {
      var tabs = Array.prototype.slice.call(stage.querySelectorAll('[data-stage-tab]'));
      var panels = Array.prototype.slice.call(stage.querySelectorAll('[data-stage-panel]'));
      var autoplayBtn = stage.querySelector('[data-stage-autoplay]');
      var autoplayLabel = stage.querySelector('[data-autoplay-label]');
      var progressBar = stage.querySelector('[data-stage-progress]');
      var DURATION = 6500;
      var activeIndex = 0;
      var autoplayEnabled = !reducedMotion;
      var isHovering = false;
      var isVisible = true;
      var remaining = DURATION;
      var startedAt = 0;
      var timerId = 0;

      stage.style.setProperty('--stage-duration', DURATION + 'ms');

      // 为每个代码面板包裹行号容器与逐行动画序号
      panels.forEach(function (panel) {
        var code = panel.querySelector('.stage-code code');
        if (!code || code.dataset.lined) return;
        var lines = code.innerHTML.replace(/\r\n/g, '\n').split('\n');
        code.innerHTML = lines.map(function (line, idx) {
          return '<span class="code-line" style="--line-i:' + idx + '">' + (line || ' ') + '</span>';
        }).join('');
        code.dataset.lined = '1';
      });

      function triggerPanelAnimation(panel) {
        if (reducedMotion || !panel) return;
        panel.classList.remove('is-animating');
        void panel.offsetWidth;
        panel.classList.add('is-animating');
      }

      function clearTimer() {
        if (timerId) {
          clearTimeout(timerId);
          timerId = 0;
        }
      }

      function resetProgressBar() {
        if (!progressBar) return;
        progressBar.classList.remove('is-running');
        void progressBar.offsetWidth;
        if (autoplayEnabled && !reducedMotion) {
          progressBar.classList.add('is-running');
        }
      }

      function scheduleNext(delay) {
        clearTimer();
        if (!autoplayEnabled || isHovering || !isVisible || reducedMotion) return;
        startedAt = performance.now();
        timerId = setTimeout(function () {
          remaining = DURATION;
          activateTab((activeIndex + 1) % tabs.length, true);
        }, delay);
      }

      function syncAutoplayUi() {
        if (!autoplayBtn) return;
        autoplayBtn.classList.toggle('is-playing', autoplayEnabled);
        autoplayBtn.setAttribute('aria-pressed', autoplayEnabled ? 'true' : 'false');
        if (autoplayLabel) {
          autoplayLabel.textContent = autoplayEnabled ? (isHovering ? '悬停暂停' : '演示中') : '已暂停';
        }
        stage.classList.toggle('is-paused', !autoplayEnabled || isHovering || !isVisible);
      }

      function activateTab(index, restartProgress) {
        activeIndex = index;
        var target = tabs[index].getAttribute('data-stage-tab');
        tabs.forEach(function (item, idx) {
          var active = idx === index;
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        panels.forEach(function (panel) {
          var show = panel.getAttribute('data-stage-panel') === target;
          panel.hidden = !show;
          panel.classList.toggle('is-active', show);
          if (show) triggerPanelAnimation(panel);
        });
        remaining = DURATION;
        if (restartProgress) resetProgressBar();
        syncAutoplayUi();
        scheduleNext(remaining);
      }

      tabs.forEach(function (tab, idx) {
        tab.addEventListener('click', function () {
          activateTab(idx, true);
        });
      });

      if (autoplayBtn) {
        autoplayBtn.addEventListener('click', function () {
          autoplayEnabled = !autoplayEnabled;
          remaining = DURATION;
          clearTimer();
          if (autoplayEnabled) {
            resetProgressBar();
            scheduleNext(remaining);
          } else if (progressBar) {
            progressBar.classList.remove('is-running');
          }
          syncAutoplayUi();
        });
      }

      stage.addEventListener('mouseenter', function () {
        isHovering = true;
        if (timerId) {
          remaining = Math.max(400, remaining - (performance.now() - startedAt));
          clearTimer();
        }
        syncAutoplayUi();
      });

      stage.addEventListener('mouseleave', function () {
        isHovering = false;
        syncAutoplayUi();
        scheduleNext(remaining);
      });

      if ('IntersectionObserver' in window) {
        var stageObserver = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            isVisible = entry.isIntersecting;
            if (!isVisible) {
              if (timerId) {
                remaining = Math.max(400, remaining - (performance.now() - startedAt));
                clearTimer();
              }
            } else {
              scheduleNext(remaining);
            }
            syncAutoplayUi();
          });
        }, { threshold: 0.25 });
        stageObserver.observe(stage);
      }

      stage.querySelectorAll('[data-stage-copy]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var panel = btn.closest('[data-stage-panel]');
          var code = panel ? panel.querySelector('.stage-code code') : null;
          if (!code) return;
          var text = Array.prototype.map.call(code.querySelectorAll('.code-line'), function (el) {
            return el.textContent;
          }).join('\n');
          copyText(text, function () {
            btn.textContent = '已复制 ✓';
            btn.classList.add('is-copied');
            setTimeout(function () {
              btn.textContent = '复制';
              btn.classList.remove('is-copied');
            }, 1600);
          });
        });
      });

      // 首屏首次触发逐行动画与轮播进度
      triggerPanelAnimation(panels[0]);
      if (autoplayEnabled) resetProgressBar();
      syncAutoplayUi();
      scheduleNext(DURATION);
    });
  }

  /* ---- 首页与项目目录分类筛选与搜索 ---- */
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

        if (emptyNotice) emptyNotice.hidden = visibleCount > 0;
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

      if (searchInput) searchInput.addEventListener('input', applyFilter);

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

  /* ---- 全站 IDE 代码块增强（窗口圆点 + 文件名合并 + 一键复制） ---- */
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

      var prev = block.previousElementSibling;
      var fileTitle = '';
      if (prev && prev.classList.contains('code-caption')) {
        fileTitle = prev.textContent.trim();
        prev.classList.add('is-merged');
      }

      var bar = document.createElement('div');
      bar.className = 'code-toolbar';

      var left = document.createElement('div');
      left.className = 'code-toolbar-left';
      left.innerHTML = '<span class="window-dots" aria-hidden="true"><i></i><i></i><i></i></span>';
      if (fileTitle) {
        var titleSpan = document.createElement('span');
        titleSpan.className = 'code-file-title';
        titleSpan.textContent = fileTitle;
        left.appendChild(titleSpan);
      }

      var right = document.createElement('div');
      right.className = 'code-toolbar-right';

      var label = document.createElement('span');
      label.className = 'code-lang';
      label.textContent = displayLang;

      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'code-copy-btn';
      btn.textContent = '复制代码';
      btn.addEventListener('click', function () {
        var text = codeEl.innerText || codeEl.textContent || '';
        copyText(text, function () {
          btn.textContent = '已复制 ✓';
          btn.classList.add('is-copied');
          block.classList.add('just-copied');
          setTimeout(function () {
            btn.textContent = '复制代码';
            btn.classList.remove('is-copied');
            block.classList.remove('just-copied');
          }, 1600);
        });
      });

      right.appendChild(label);
      right.appendChild(btn);
      bar.appendChild(left);
      bar.appendChild(right);
      block.insertBefore(bar, block.firstChild);
    });
  }

  /* ---- 滚动进度条与轻量入场动画 ---- */
  function initMotion() {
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

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    document.documentElement.classList.add('motion-ready');
    var revealItems = Array.prototype.slice.call(
      document.querySelectorAll('.home-section, .home-cta, .contact-banner, .page-intro, .post-item, .archive-section')
    );
    revealItems.forEach(function (item, index) {
      item.classList.add('reveal-item');
      item.style.setProperty('--reveal-delay', Math.min(index % 3, 2) * 60 + 'ms');
    });

    var codeRevealItems = Array.prototype.slice.call(
      document.querySelectorAll('.project-content .highlighter-rouge, .post-content .highlighter-rouge')
    ).filter(function (block) {
      return !block.closest('details');
    });
    codeRevealItems.forEach(function (block) {
      block.classList.add('code-reveal');
    });

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.06, rootMargin: '0px 0px -24px' });

    revealItems.forEach(function (item) { observer.observe(item); });
    codeRevealItems.forEach(function (block) { observer.observe(block); });
  }

  function init() {
    applyTheme(getTheme());
    if (toggleBtn) toggleBtn.addEventListener('click', toggleTheme);

    initCodeShowcase();
    initProjectFilters();
    initCodeBlocks();
    initMotion();

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (!stored || (stored !== 'dark' && stored !== 'light')) {
        applyTheme(e.matches ? 'dark' : 'light');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
