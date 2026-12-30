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
    var modeBtns = Array.prototype.slice.call(stage.querySelectorAll('[data-holo-mode]'));
    var scenes = Array.prototype.slice.call(stage.querySelectorAll('[data-holo-scene]'));
    var rigs = {
      chip: stage.querySelector('[data-holo-rig="chip"]'),
      cube: stage.querySelector('[data-holo-rig="cube"]')
    };
    var hudFile = stage.querySelector('[data-hch-file]');
    var hudLang = stage.querySelector('[data-hch-lang]');
    var hudCode = stage.querySelector('[data-hch-code]');
    var chipFile = stage.querySelector('[data-chip-file]');
    var chipLine = stage.querySelector('[data-chip-line]');
    var playBtn = stage.querySelector('[data-holo-autoplay]');
    var cycleBar = stage.querySelector('[data-holo-cycle-bar]');
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var modeOrder = ['chip', 'cube', 'lattice'];
    var mode = stage.getAttribute('data-mode') || 'chip';
    var CYCLE_MS = 7500;
    var autoCycle = !reducedMotion;
    var isHoveringStage = false;
    var cycleTimer = 0;
    var cycleRemaining = CYCLE_MS;
    var cycleStarted = 0;

    stage.style.setProperty('--holo-cycle-ms', CYCLE_MS + 'ms');

    // 实时代码流 HUD 片段（同时同步驱动 3D 芯片顶面全息代码板）
    var streamSnippets = [
      {
        file: 'uart / src / uart_rx.v',
        shortFile: 'uart_rx.v',
        shortLine: 'rx_temp[cnt] <= rx_r1;',
        lang: 'Verilog',
        text: 'assign rx_nege = ~rx_r1 && rx_r2;\nelse if (cnt_baud == (MAX_1bit >> 1))\n    rx_temp[cnt_bit] <= rx_r1;'
      },
      {
        file: 'sram_ctrl / mem_ecc_check_o_new.v',
        shortFile: 'mem_ecc.v',
        shortLine: 'out[idx] = ~out[idx];',
        lang: 'Verilog',
        text: 'chkbits_comp = chkbits_new ^ chkbits_old;\nif (chkbits_comp[7] && chkbits_comp[6:0] <= 71)\n    out[idx] = ~out[idx]; // SEC-DED'
      },
      {
        file: 'FPGA / DSP / FIR.v',
        shortFile: 'FIR.v',
        shortLine: 'acc[k] <= acc[k-1] + mult[k];',
        lang: 'Verilog',
        text: 'if (enable && valid_pipe[k + 3])\n    acc_pipe[k] <= acc_pipe[k-1] + mult_result[k];\ndata_out <= acc_pipe[TAPS-1][43:30];'
      },
      {
        file: 'nowcoder-quiz / index.html',
        shortFile: 'sync_merge.js',
        shortLine: 'strength(rmt) > strength(loc)',
        lang: 'JS',
        text: 'const strength = v => v?.submitted ? 2 : 1;\nreturn strength(remote) > strength(local)\n    ? remote : local;'
      }
    ];
    var streamIdx = 0;
    var streamChar = 0;
    var streamHold = 0;
    var lastTypeTick = 0;

    // 3D 空间中公转的真实项目代码节点
    var codeOrbiters = [
      { text: 'always @(posedge sys_clk)', r: 168, theta: 0.2, phi: 1.05, color: '#38bdf8' },
      { text: 'assign rx_nege = ~rx_r1 && rx_r2;', r: 178, theta: 1.25, phi: 1.85, color: '#7dd3fc' },
      { text: 'chkbits_comp = chk_new ^ chk_old;', r: 164, theta: 2.35, phi: 0.95, color: '#a78bfa' },
      { text: 'acc[k] <= acc[k-1] + mult[k];', r: 184, theta: 3.4, phi: 1.65, color: '#34d399' },
      { text: 'tinyriscv_soc_top u_soc(.clk);', r: 172, theta: 4.5, phi: 1.15, color: '#60a5fa' },
      { text: 'h = firwin(n, fc, ("kaiser",b))', r: 176, theta: 5.45, phi: 2.05, color: '#c4b5fd' },
      { text: 'dpram2048x8 u_buf(.clka,.clkb);', r: 166, theta: 0.78, phi: 2.25, color: '#38bdf8' },
      { text: 'sbit_err <= chk[7] & (idx<=71);', r: 182, theta: 2.85, phi: 2.2, color: '#7dd3fc' }
    ].map(function (c) {
      return {
        x: c.r * Math.sin(c.phi) * Math.cos(c.theta),
        y: c.r * Math.sin(c.phi) * Math.sin(c.theta),
        z: c.r * Math.cos(c.phi),
        text: c.text,
        color: c.color
      };
    });

    if (hudCode && reducedMotion) {
      hudFile.textContent = streamSnippets[0].file;
      hudLang.textContent = streamSnippets[0].lang;
      hudCode.textContent = streamSnippets[0].text;
    }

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

    function resetCycleBar() {
      if (!cycleBar) return;
      cycleBar.classList.remove('is-running');
      void cycleBar.offsetWidth;
      if (autoCycle && !reducedMotion) cycleBar.classList.add('is-running');
    }

    function syncCycleUi() {
      if (playBtn) {
        playBtn.classList.toggle('is-playing', autoCycle);
        playBtn.setAttribute('aria-pressed', autoCycle ? 'true' : 'false');
        playBtn.textContent = autoCycle ? '⏸' : '▶';
      }
      stage.classList.toggle('is-cycle-paused', !autoCycle || isHoveringStage || dragging || !isVisible);
    }

    function scheduleCycle(delay) {
      clearCycleTimer();
      if (!autoCycle || isHoveringStage || dragging || !isVisible || reducedMotion) return;
      cycleStarted = performance.now();
      cycleTimer = setTimeout(function () {
        var nextIdx = (modeOrder.indexOf(mode) + 1) % modeOrder.length;
        setMode(modeOrder[nextIdx], true);
      }, delay);
    }

    function setMode(nextMode, restartCycle) {
      mode = nextMode;
      stage.setAttribute('data-mode', mode);
      modeBtns.forEach(function (btn) {
        var active = btn.getAttribute('data-holo-mode') === mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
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
      if (restartCycle) resetCycleBar();
      syncCycleUi();
      scheduleCycle(cycleRemaining);
    }

    modeBtns.forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        setMode(btn.getAttribute('data-holo-mode') || 'chip', true);
      });
    });

    if (playBtn) {
      playBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        autoCycle = !autoCycle;
        cycleRemaining = CYCLE_MS;
        clearCycleTimer();
        if (autoCycle) {
          resetCycleBar();
          scheduleCycle(cycleRemaining);
        } else if (cycleBar) {
          cycleBar.classList.remove('is-running');
        }
        syncCycleUi();
      });
    }

    stage.addEventListener('mouseenter', function () {
      isHoveringStage = true;
      if (cycleTimer) {
        cycleRemaining = Math.max(500, cycleRemaining - (performance.now() - cycleStarted));
        clearCycleTimer();
      }
      syncCycleUi();
    });

    stage.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.holo-controls')) return;
      dragging = true;
      if (cycleTimer) {
        cycleRemaining = Math.max(500, cycleRemaining - (performance.now() - cycleStarted));
        clearCycleTimer();
      }
      lastX = e.clientX;
      lastY = e.clientY;
      velX = 0;
      velY = 0;
      stage.classList.add('is-dragging');
      syncCycleUi();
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
      syncCycleUi();
      scheduleCycle(cycleRemaining);
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('pointerleave', function () {
      hoverX = 0;
      hoverY = 0;
      isHoveringStage = false;
      syncCycleUi();
      scheduleCycle(cycleRemaining);
    });

    if ('IntersectionObserver' in window) {
      var visObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          isVisible = entry.isIntersecting;
          if (!isVisible) {
            if (cycleTimer) {
              cycleRemaining = Math.max(500, cycleRemaining - (performance.now() - cycleStarted));
              clearCycleTimer();
            }
          } else {
            scheduleCycle(cycleRemaining);
          }
          syncCycleUi();
        });
      }, { threshold: 0.05 });
      visObs.observe(stage);
    }

    // ---- 3D 粒子场 + 硅晶环面 + 正二十面体顶点/边 ----
    var particles = [];
    for (var i = 0; i < 96; i++) {
      var theta = Math.random() * Math.PI * 2;
      var phi = Math.acos(2 * Math.random() - 1);
      var r = 135 + Math.random() * 115;
      particles.push({
        x: r * Math.sin(phi) * Math.cos(theta),
        y: r * Math.sin(phi) * Math.sin(theta),
        z: r * Math.cos(phi),
        size: 1.1 + Math.random() * 1.9,
        hue: i % 3 === 0 ? '#a78bfa' : (i % 5 === 0 ? '#34d399' : '#38bdf8')
      });
    }

    // 生成 3D 硅晶环面网格（Torus）用于 3D 拓扑矩阵模式
    var torusPts = [];
    var torusEdges = [];
    var R_MAJ = 112;
    var R_MIN = 42;
    var SEG_U = 24;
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
    var icoScale = 54;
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
      if (autoCycle) resetCycleBar();
    syncCycleUi();
    scheduleCycle(CYCLE_MS);
    requestAnimationFrame(tick);
      if (!isVisible) return;

      var elapsed = (now - startTime) * 0.001;

      // 更新底部全息实时代码打字流 HUD
      if (hudCode && !reducedMotion && now - lastTypeTick > 38) {
        lastTypeTick = now;
        var curSnap = streamSnippets[streamIdx];
        if (streamChar === 0) {
          if (hudFile) hudFile.textContent = curSnap.file;
          if (hudLang) hudLang.textContent = curSnap.lang;
          if (chipFile) chipFile.textContent = curSnap.shortFile;
          if (chipLine) chipLine.textContent = curSnap.shortLine;
        }
        if (streamChar < curSnap.text.length) {
          streamChar += 2;
          hudCode.textContent = curSnap.text.slice(0, streamChar);
        } else {
          streamHold += 1;
          if (streamHold > 78) {
            streamHold = 0;
            streamChar = 0;
            streamIdx = (streamIdx + 1) % streamSnippets.length;
          }
        }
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

      if (rigs.chip && mode === 'chip') {
        var bob = reducedMotion ? 0 : Math.sin(elapsed * 2.1) * 7;
        rigs.chip.style.transform =
          'translateY(' + bob.toFixed(2) + 'px) rotateX(' + rotX.toFixed(2) + 'deg) rotateY(' + rotY.toFixed(2) + 'deg) rotateZ(' + rotZ.toFixed(2) + 'deg)';
      }
      if (rigs.cube && mode === 'cube') {
        var bobC = reducedMotion ? 0 : Math.sin(elapsed * 1.9) * 6;
        rigs.cube.style.transform =
          'translateY(' + bobC.toFixed(2) + 'px) rotateX(' + rotX.toFixed(2) + 'deg) rotateY(' + rotY.toFixed(2) + 'deg)';
      }

      if (!ctx || !cw || !ch) return;
      ctx.clearRect(0, 0, cw, ch);

      var cx = cw * 0.5;
      var cy = ch * 0.49;
      var fov = 420;
      var radX = rotX * Math.PI / 180;
      var radY = rotY * Math.PI / 180;
      var radZ = rotZ * Math.PI / 180;

      // 1) 深度排序 3D 轨道粒子场 + 邻近连线
      var projP = [];
      for (var p = 0; p < particles.length; p++) {
        var pp = project(particles[p], radX * 0.55 + elapsed * 0.14, radY * 0.65 + elapsed * 0.24, 0, cx, cy, fov);
        pp.size = particles[p].size;
        pp.hue = particles[p].hue;
        projP.push(pp);
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (var aIdx = 0; aIdx < projP.length; aIdx++) {
        var pa = projP[aIdx];
        var alpha = Math.max(0.12, Math.min(0.9, (pa.s - 0.55) * 1.6));
        ctx.fillStyle = pa.hue;
        ctx.globalAlpha = alpha * (mode === 'lattice' ? 0.55 : 0.72);
        ctx.beginPath();
        ctx.arc(pa.x, pa.y, Math.max(0.8, pa.size * pa.s), 0, Math.PI * 2);
        ctx.fill();

        if (aIdx % 3 === 0) {
          for (var bIdx = aIdx + 1; bIdx < Math.min(projP.length, aIdx + 10); bIdx++) {
            var pb = projP[bIdx];
            var dist = Math.hypot(pa.x - pb.x, pa.y - pb.y);
            if (dist < 62) {
              ctx.strokeStyle = '#38bdf8';
              ctx.globalAlpha = (1 - dist / 62) * 0.14;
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
          return project(pt, radX, radY, elapsed * 0.22, cx, cy, 430);
        });
        ctx.lineWidth = 1;
        for (var e = 0; e < torusEdges.length; e++) {
          var p1 = tProj[torusEdges[e][0]];
          var p2 = tProj[torusEdges[e][1]];
          var depthA = Math.max(0.08, Math.min(0.75, ((p1.s + p2.s) * 0.5 - 0.52) * 1.35));
          ctx.strokeStyle = e % 2 === 0 ? '#38bdf8' : '#818cf8';
          ctx.globalAlpha = depthA * 0.52;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }

        // 内部反向高速旋转二十面体晶核
        var iProj = icoVerts.map(function (pt) {
          return project(pt, -radX * 1.25 + elapsed * 0.6, -radY * 1.25 - elapsed * 0.8, elapsed * 0.3, cx, cy, 430);
        });
        ctx.lineWidth = 1.6;
        for (var ie = 0; ie < icoEdges.length; ie++) {
          var iv1 = iProj[icoEdges[ie][0]];
          var iv2 = iProj[icoEdges[ie][1]];
          ctx.strokeStyle = '#7dd3fc';
          ctx.globalAlpha = 0.72;
          ctx.beginPath();
          ctx.moveTo(iv1.x, iv1.y);
          ctx.lineTo(iv2.x, iv2.y);
          ctx.stroke();

          // 边上流动脉冲光点
          var pulseT = (elapsed * 0.9 + ie * 0.17) % 1;
          var px = iv1.x + (iv2.x - iv1.x) * pulseT;
          var py = iv1.y + (iv2.y - iv1.y) * pulseT;
          ctx.fillStyle = '#e0f2fe';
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
        ctx.strokeStyle = '#818cf8';
        for (var bi = 0; bi < icoEdges.length; bi++) {
          var b1 = bgIco[icoEdges[bi][0]];
          var b2 = bgIco[icoEdges[bi][1]];
          ctx.globalAlpha = 0.18;
          ctx.beginPath();
          ctx.moveTo(b1.x, b1.y);
          ctx.lineTo(b2.x, b2.y);
          ctx.stroke();
        }
      }

      // 3) 3D 景深空间中环绕公转的真实项目代码全息语句（芯片模式 & 拓扑星云模式）
      if (mode === 'chip' || mode === 'lattice') {
        var projCodes = codeOrbiters.map(function (co) {
          var p = project(
            co,
            radX * 0.35 + elapsed * 0.12,
            radY * 0.75 + elapsed * (mode === 'lattice' ? 0.34 : 0.22),
            0,
            cx,
            cy,
            440
          );
          p.text = co.text;
          p.color = co.color;
          return p;
        }).sort(function (a, b) { return b.z - a.z; });

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (var ci = 0; ci < projCodes.length; ci++) {
          var pc = projCodes[ci];
          var depthRatio = Math.max(0, Math.min(1, (pc.s - 0.52) * 1.55));
          var fontSize = Math.max(9, Math.min(13, 11.2 * pc.s));
          ctx.font = '600 ' + fontSize.toFixed(1) + 'px "SFMono-Regular", Consolas, monospace';
          ctx.fillStyle = pc.color;
          ctx.globalAlpha = (mode === 'lattice' ? 0.85 : 0.52) * (0.25 + depthRatio * 0.75);
          ctx.fillText(pc.text, pc.x, pc.y);
        }
      }

      ctx.restore();
    }

    if (autoCycle) resetCycleBar();
    syncCycleUi();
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
