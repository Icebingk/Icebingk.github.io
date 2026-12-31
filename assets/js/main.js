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

  /* ---- 首页真 3D 交互式立体芯片与全息几何舞台 ---- */
  function initHoloStage() {
    var stage = document.querySelector('[data-holo-stage]');
    if (!stage) return;

    var canvas = document.getElementById('holo-canvas');
    var ctx = canvas ? canvas.getContext('2d') : null;
    var prevBtn = stage.querySelector('[data-holo-prev]');
    var nextBtn = stage.querySelector('[data-holo-next]');
    var dots = Array.prototype.slice.call(stage.querySelectorAll('[data-holo-dot]'));
    var scenes = Array.prototype.slice.call(stage.querySelectorAll('[data-holo-scene]'));
    var rigs = {
      chip: stage.querySelector('[data-holo-rig="chip"]'),
      cube: stage.querySelector('[data-holo-rig="cube"]')
    };
    var chipFile = stage.querySelector('[data-chip-file]');
    var chipLine = stage.querySelector('[data-chip-line]');
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var modeOrder = ['chip', 'cube', 'lattice'];
    var mode = stage.getAttribute('data-mode') || 'chip';
    var CYCLE_MS = 7000;
    var cycleTimer = 0;
    var cycleRemaining = CYCLE_MS;
    var cycleStarted = 0;

    // 3D 芯片顶面全息代码板循环内容
    var chipCodeCycles = [
      { file: 'uart_rx.v',     line: 'rx_temp[cnt] <= rx_r1;' },
      { file: 'mem_ecc.v',     line: 'out[idx] = ~out[idx];' },
      { file: 'FIR.v',         line: 'acc[k] <= acc[k-1] + mult[k];' },
      { file: 'sync_merge.js', line: 'strength(rmt) > strength(loc)' }
    ];
    var chipCycleIdx = 0;
    var lastChipSwap = 0;

    // 3D 空间中公转的真实项目代码节点
    var codeOrbiters = [
      { text: 'always @(posedge sys_clk)', r: 204, theta: 0.2, phi: 1.05, color: '#38bdf8' },
      { text: 'assign rx_nege = ~rx_r1 && rx_r2;', r: 214, theta: 1.25, phi: 1.85, color: '#7dd3fc' },
      { text: 'chkbits_comp = chk_new ^ chk_old;', r: 198, theta: 2.35, phi: 0.95, color: '#a78bfa' },
      { text: 'acc[k] <= acc[k-1] + mult[k];', r: 222, theta: 3.4, phi: 1.65, color: '#34d399' },
      { text: 'tinyriscv_soc_top u_soc(.clk);', r: 208, theta: 4.5, phi: 1.15, color: '#60a5fa' },
      { text: 'h = firwin(n, fc, ("kaiser",b))', r: 212, theta: 5.45, phi: 2.05, color: '#c4b5fd' },
      { text: 'dpram2048x8 u_buf(.clka,.clkb);', r: 202, theta: 0.78, phi: 2.25, color: '#38bdf8' },
      { text: 'sbit_err <= chk[7] & (idx<=71);', r: 218, theta: 2.85, phi: 2.2, color: '#7dd3fc' }
    ].map(function (c) {
      return {
        x: c.r * Math.sin(c.phi) * Math.cos(c.theta),
        y: c.r * Math.sin(c.phi) * Math.sin(c.theta),
        z: c.r * Math.cos(c.phi),
        text: c.text,
        color: c.color
      };
    });

    // 3D 旋转状态（角度 + 拖拽角速度惯性）
    var rotX = 52;
    var rotY = -28;
    var rotZ = 18;
    var velX = 0;
    var velY = 0;
    var dragging = false;
    var lastX = 0;
    var lastY = 0;
    var hoverX = 0;
    var hoverY = 0;
    var isVisible = true;

    function clearCycleTimer() {
      if (cycleTimer) {
        clearTimeout(cycleTimer);
        cycleTimer = 0;
      }
    }

    function scheduleCycle(delay) {
      clearCycleTimer();
      if (dragging || !isVisible || reducedMotion) return;
      cycleStarted = performance.now();
      cycleTimer = setTimeout(function () {
        stepMode(1);
      }, delay);
    }

    function setMode(nextMode) {
      mode = nextMode;
      stage.setAttribute('data-mode', mode);
      dots.forEach(function (dot) {
        dot.classList.toggle('is-active', dot.getAttribute('data-holo-dot') === mode);
      });
      scenes.forEach(function (scene) {
        var show = scene.getAttribute('data-holo-scene') === mode;
        scene.hidden = !show;
        scene.classList.toggle('is-active', show);
      });
      if (mode === 'chip') {
        rotX = 54;
        rotY = -24;
        velX = 0.25;
        velY = 1.4;
      } else if (mode === 'cube') {
        rotX = -22;
        rotY = 36;
        velX = 0.35;
        velY = 1.8;
      } else {
        velX = 0.4;
        velY = 1.6;
      }
      cycleRemaining = CYCLE_MS;
      scheduleCycle(cycleRemaining);
    }

    function stepMode(delta) {
      var curIdx = modeOrder.indexOf(mode);
      var nextIdx = (curIdx + delta + modeOrder.length) % modeOrder.length;
      setMode(modeOrder[nextIdx]);
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        stepMode(-1);
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        stepMode(1);
      });
    }

    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.holo-arrow')) return;
      dragging = true;
      if (cycleTimer) {
        cycleRemaining = Math.max(800, cycleRemaining - (performance.now() - cycleStarted));
        clearCycleTimer();
      }
      lastX = e.clientX;
      lastY = e.clientY;
      velX = 0;
      velY = 0;
      stage.classList.add('is-dragging');
      if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId);
    });

    stage.addEventListener('pointermove', function (e) {
      var rect = stage.getBoundingClientRect();
      hoverX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      hoverY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      if (!dragging) return;
      var dx = e.clientX - lastX;
      var dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      rotY += dx * 0.55;
      rotX -= dy * 0.55;
      velY = dx * 0.22;
      velX = -dy * 0.22;
    });

    function endDrag() {
      if (!dragging) return;
      dragging = false;
      stage.classList.remove('is-dragging');
      scheduleCycle(cycleRemaining);
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('pointerleave', function () {
      hoverX = 0;
      hoverY = 0;
    });

    if ('IntersectionObserver' in window) {
      var visObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          isVisible = entry.isIntersecting;
          if (!isVisible) {
            if (cycleTimer) {
              cycleRemaining = Math.max(800, cycleRemaining - (performance.now() - cycleStarted));
              clearCycleTimer();
            }
          } else {
            scheduleCycle(cycleRemaining);
          }
        });
      }, { threshold: 0.05 });
      visObs.observe(stage);
    }

    // ---- 3D 粒子场 + 硅晶环面 + 正二十面体顶点/边 ----
    var particles = [];
    for (var i = 0; i < 104; i++) {
      var theta = Math.random() * Math.PI * 2;
      var phi = Math.acos(2 * Math.random() - 1);
      var r = 158 + Math.random() * 136;
      particles.push({
        x: r * Math.sin(phi) * Math.cos(theta),
        y: r * Math.sin(phi) * Math.sin(theta),
        z: r * Math.cos(phi),
        size: 1.2 + Math.random() * 2.1,
        hue: i % 3 === 0 ? '#a78bfa' : (i % 5 === 0 ? '#34d399' : '#38bdf8')
      });
    }

    // 生成 3D 硅晶环面网格（Torus）用于 3D 拓扑矩阵模式
    var torusPts = [];
    var torusEdges = [];
    var R_MAJ = 138;
    var R_MIN = 51;
    var SEG_U = 26;
    var SEG_V = 12;
    for (var u = 0; u < SEG_U; u++) {
      var a = (u / SEG_U) * Math.PI * 2;
      for (var v = 0; v < SEG_V; v++) {
        var b = (v / SEG_V) * Math.PI * 2;
        var idx = u * SEG_V + v;
        torusPts.push({
          x: (R_MAJ + R_MIN * Math.cos(b)) * Math.cos(a),
          y: (R_MAJ + R_MIN * Math.cos(b)) * Math.sin(a),
          z: R_MIN * Math.sin(b)
        });
        torusEdges.push([idx, ((u + 1) % SEG_U) * SEG_V + v]);
        torusEdges.push([idx, u * SEG_V + ((v + 1) % SEG_V)]);
      }
    }

    // 正二十面体（核心全息晶格）
    var tPhi = (1 + Math.sqrt(5)) / 2;
    var icoScale = 66;
    var icoVerts = [
      [-1, tPhi, 0], [1, tPhi, 0], [-1, -tPhi, 0], [1, -tPhi, 0],
      [0, -1, tPhi], [0, 1, tPhi], [0, -1, -tPhi], [0, 1, -tPhi],
      [tPhi, 0, -1], [tPhi, 0, 1], [-tPhi, 0, -1], [-tPhi, 0, 1]
    ].map(function (p) { return { x: p[0] * icoScale, y: p[1] * icoScale, z: p[2] * icoScale }; });
    var icoEdges = [
      [0,11],[0,5],[0,1],[0,7],[0,10],[1,5],[5,11],[11,10],[10,7],[7,1],
      [3,9],[3,4],[3,2],[3,6],[3,8],[4,9],[2,4],[6,2],[8,6],[9,8],
      [1,9],[5,4],[11,2],[10,6],[7,8],[9,5],[4,11],[2,10],[6,7],[8,1]
    ];

    var cw = 0;
    var ch = 0;
    function resizeCanvas() {
      if (!canvas || !ctx) return;
      var rect = stage.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = rect.width;
      ch = rect.height;
      canvas.width = Math.max(1, Math.floor(cw * dpr));
      canvas.height = Math.max(1, Math.floor(ch * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    function project(pt, ax, ay, az, cx, cy, fov) {
      var cosY = Math.cos(ay), sinY = Math.sin(ay);
      var x1 = pt.x * cosY - pt.z * sinY;
      var z1 = pt.x * sinY + pt.z * cosY;

      var cosX = Math.cos(ax), sinX = Math.sin(ax);
      var y2 = pt.y * cosX - z1 * sinX;
      var z2 = pt.y * sinX + z1 * cosX;

      var cosZ = Math.cos(az), sinZ = Math.sin(az);
      var x3 = x1 * cosZ - y2 * sinZ;
      var y3 = x1 * sinZ + y2 * cosZ;

      var scale = fov / (fov + z2 + 240);
      return { x: cx + x3 * scale, y: cy + y3 * scale, z: z2, s: scale };
    }

    var startTime = performance.now();
    function tick(now) {
      requestAnimationFrame(tick);
      if (!isVisible) return;

      var elapsed = (now - startTime) * 0.001;

      // 定时更新 3D 芯片顶面全息代码板语句
      if (!reducedMotion && (chipFile || chipLine) && now - lastChipSwap > 2400) {
        lastChipSwap = now;
        var item = chipCodeCycles[chipCycleIdx];
        if (chipFile) chipFile.textContent = item.file;
        if (chipLine) chipLine.textContent = item.line;
        chipCycleIdx = (chipCycleIdx + 1) % chipCodeCycles.length;
      }

      if (!dragging) {
        rotX += velX;
        rotY += velY;
        velX *= 0.94;
        velY *= 0.94;

        if (!reducedMotion) {
          if (mode === 'chip') {
            rotZ += 0.34;
            rotX += (52 + hoverY * 14 - rotX) * 0.03;
            rotY += (-20 + hoverX * 22 - rotY) * 0.03;
          } else if (mode === 'cube') {
            rotY += 0.55;
            rotX += 0.28;
          } else {
            rotY += 0.65;
            rotX += 0.32;
          }
        }
      }

      var rigScale = cw && cw < 420 ? 0.94 : (cw && cw < 540 ? 1.1 : 1.24);
      var canvasFit = cw ? Math.min(1.06, Math.max(0.76, cw / 540)) : 1;

      if (rigs.chip && mode === 'chip') {
        var bob = reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 7;
        rigs.chip.style.transform =
          'translateY(' + bob.toFixed(2) + 'px) scale(' + rigScale + ') rotateX(' + rotX.toFixed(2) + 'deg) rotateY(' + rotY.toFixed(2) + 'deg) rotateZ(' + rotZ.toFixed(2) + 'deg)';
      }
      if (rigs.cube && mode === 'cube') {
        var bobC = reducedMotion ? 0 : Math.sin(elapsed * 1.9) * 6;
        rigs.cube.style.transform =
          'translateY(' + bobC.toFixed(2) + 'px) scale(' + (rigScale * 1.02).toFixed(2) + ') rotateX(' + rotX.toFixed(2) + 'deg) rotateY(' + rotY.toFixed(2) + 'deg)';
      }

      if (!ctx || !cw || !ch) return;
      ctx.clearRect(0, 0, cw, ch);

      var cx = cw * 0.5;
      var cy = ch * 0.49;
      var fov = 460 * canvasFit;
      var radX = rotX * Math.PI / 180;
      var radY = rotY * Math.PI / 180;
      var radZ = rotZ * Math.PI / 180;
      var isDark = html.classList.contains('dark');

      // 1) 深度排序 3D 轨道粒子场 + 邻近连线
      var projP = [];
      for (var p = 0; p < particles.length; p++) {
        var pp = project(particles[p], radX * 0.55 + elapsed * 0.14, radY * 0.65 + elapsed * 0.24, 0, cx, cy, fov);
        pp.size = particles[p].size;
        pp.hue = isDark ? particles[p].hue : (p % 3 === 0 ? '#4f46e5' : (p % 5 === 0 ? '#059669' : '#0284c7'));
        projP.push(pp);
      }

      ctx.save();
      ctx.globalCompositeOperation = isDark ? 'lighter' : 'source-over';

      for (var aIdx = 0; aIdx < projP.length; aIdx++) {
        var pa = projP[aIdx];
        var alpha = Math.max(0.14, Math.min(0.9, (pa.s - 0.55) * 1.6));
        ctx.fillStyle = pa.hue;
        ctx.globalAlpha = alpha * (mode === 'lattice' ? 0.52 : (isDark ? 0.72 : 0.58));
        ctx.beginPath();
        ctx.arc(pa.x, pa.y, Math.max(0.8, pa.size * pa.s), 0, Math.PI * 2);
        ctx.fill();

        if (aIdx % 3 === 0) {
          for (var bIdx = aIdx + 1; bIdx < Math.min(projP.length, aIdx + 10); bIdx++) {
            var pb = projP[bIdx];
            var dist = Math.hypot(pa.x - pb.x, pa.y - pb.y);
            if (dist < 62) {
              ctx.strokeStyle = isDark ? '#38bdf8' : '#2563eb';
              ctx.globalAlpha = (1 - dist / 62) * (isDark ? 0.14 : 0.12);
              ctx.lineWidth = 0.8;
              ctx.beginPath();
              ctx.moveTo(pa.x, pa.y);
              ctx.lineTo(pb.x, pb.y);
              ctx.stroke();
            }
          }
        }
      }

      // 2) 模式 3：全屏 3D 旋转硅晶环面 + 嵌套能量正二十面体 + 边上能量脉冲
      if (mode === 'lattice') {
        var tProj = torusPts.map(function (pt) {
          return project(pt, radX, radY, elapsed * 0.22, cx, cy, 465 * canvasFit);
        });
        ctx.lineWidth = isDark ? 1 : 1.05;
        for (var e = 0; e < torusEdges.length; e++) {
          var p1 = tProj[torusEdges[e][0]];
          var p2 = tProj[torusEdges[e][1]];
          var depthA = Math.max(0.1, Math.min(0.78, ((p1.s + p2.s) * 0.5 - 0.52) * 1.35));
          ctx.strokeStyle = isDark
            ? (e % 2 === 0 ? '#38bdf8' : '#818cf8')
            : (e % 2 === 0 ? '#0284c7' : '#4f46e5');
          ctx.globalAlpha = depthA * (isDark ? 0.52 : 0.44);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }

        // 内部反向高速旋转二十面体晶核
        var iProj = icoVerts.map(function (pt) {
          return project(pt, -radX * 1.25 + elapsed * 0.6, -radY * 1.25 - elapsed * 0.8, elapsed * 0.3, cx, cy, 465 * canvasFit);
        });
        ctx.lineWidth = 1.6;
        for (var ie = 0; ie < icoEdges.length; ie++) {
          var iv1 = iProj[icoEdges[ie][0]];
          var iv2 = iProj[icoEdges[ie][1]];
          ctx.strokeStyle = isDark ? '#7dd3fc' : '#1d4ed8';
          ctx.globalAlpha = isDark ? 0.72 : 0.65;
          ctx.beginPath();
          ctx.moveTo(iv1.x, iv1.y);
          ctx.lineTo(iv2.x, iv2.y);
          ctx.stroke();

          // 边上流动脉冲光点
          var pulseT = (elapsed * 0.9 + ie * 0.17) % 1;
          var px = iv1.x + (iv2.x - iv1.x) * pulseT;
          var py = iv1.y + (iv2.y - iv1.y) * pulseT;
          ctx.fillStyle = isDark ? '#e0f2fe' : '#0284c7';
          ctx.globalAlpha = 0.95;
          ctx.beginPath();
          ctx.arc(px, py, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mode === 'cube') {
        // 立方体模式下在背景绘制淡雅的反向旋转 3D 线框晶格增强立体景深
        var bgIco = icoVerts.map(function (pt) {
          return project({ x: pt.x * 2.25, y: pt.y * 2.25, z: pt.z * 2.25 }, -radX * 0.4 + elapsed * 0.15, -radY * 0.4 - elapsed * 0.2, 0, cx, cy, 460);
        });
        ctx.lineWidth = 1;
        ctx.strokeStyle = isDark ? '#818cf8' : '#4f46e5';
        for (var bi = 0; bi < icoEdges.length; bi++) {
          var b1 = bgIco[icoEdges[bi][0]];
          var b2 = bgIco[icoEdges[bi][1]];
          ctx.globalAlpha = isDark ? 0.18 : 0.14;
          ctx.beginPath();
          ctx.moveTo(b1.x, b1.y);
          ctx.lineTo(b2.x, b2.y);
          ctx.stroke();
        }
      }

      // 3) 3D 景深空间中环绕公转的真实项目代码全息语句（芯片模式 & 拓扑星云模式）
      if (mode === 'chip' || mode === 'lattice') {
        var projCodes = codeOrbiters.map(function (co, idx) {
          var p = project(
            co,
            radX * 0.35 + elapsed * 0.12,
            radY * 0.75 + elapsed * (mode === 'lattice' ? 0.34 : 0.22),
            0,
            cx,
            cy,
            470 * canvasFit
          );
          p.text = co.text;
          p.color = isDark ? co.color : (idx % 3 === 0 ? '#1d4ed8' : (idx % 3 === 1 ? '#4f46e5' : '#0f766e'));
          return p;
        }).sort(function (a, b) { return b.z - a.z; });

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var ci = 0; ci < projCodes.length; ci++) {
          var pc = projCodes[ci];
          var depthRatio = Math.max(0, Math.min(1, (pc.s - 0.52) * 1.55));
          var fontSize = Math.max(10, Math.min(15, 12.6 * pc.s));
          ctx.font = '600 ' + fontSize.toFixed(1) + 'px "SFMono-Regular", Consolas, monospace';
          ctx.fillStyle = pc.color;
          ctx.globalAlpha = (mode === 'lattice' ? 0.85 : 0.58) * (0.28 + depthRatio * 0.72);
          ctx.fillText(pc.text, pc.x, pc.y);
        }
      }

      ctx.restore();
    }

    scheduleCycle(CYCLE_MS);
    requestAnimationFrame(tick);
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

    initHoloStage();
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
