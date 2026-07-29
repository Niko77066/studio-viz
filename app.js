// ══════════════════════════════════════════════════════════════
// Kuleshov 制片厂 · 交互层
// 时间轴走带 / 点选命中 / 详情面板 / IR 浏览器 / 电路视图。
// 数据：KULESHOV_DATA（extract.py 生成）、KULESHOV_DICT（辞典，可缺席）、
// 逻辑：KULESHOV_MODEL；绘制：KULESHOV_RENDER。
// ══════════════════════════════════════════════════════════════
(function () {
  'use strict';
  var D = window.KULESHOV_DATA, M = window.KULESHOV_MODEL, R = window.KULESHOV_RENDER;
  var DICT = (typeof window.KULESHOV_DICT !== 'undefined') ? window.KULESHOV_DICT : null;

  // 门 → 主场阶段（电路视图门牌高亮；依据 DESIGN.md §3 与 gates.py 注册表）
  var GATE_STAGE = {
    'refs': ['brief', 'storyboard'], 'budget': ['brief'], 'gen.trace': ['motion'],
    'timeline.coverage': ['storyboard'], 'timeline.commitment': ['audio', 'storyboard'],
    'groups.arithmetic': ['storyboard'], 'slides.risk': ['storyboard'],
    'framing.repeat': ['storyboard'], 'motion_word': ['storyboard'],
    'edit.transitions': ['compose'], 'baked.evidence': ['motion'],
    'style.contract.plan': ['storyboard'], 'style.contract.audio': ['audio'],
    'style.contract.compose': ['compose'], 'style.contract.render': ['review'],
    'style.contract.schema': ['storyboard'], 'style.contract.amend': ['storyboard'],
    'judge': ['hero_frames', 'review']
  };

  // ---------------------------------------------------------------- 小工具
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function normField(p) { return String(p).replace(/\[[^\]]*\]/g, '[]'); }
  function fmtVal(v) {
    if (v == null) return '（空）';
    if (typeof v === 'number') return String(Math.round(v * 10000) / 10000);
    var s = String(v);
    return s.length > 60 ? s.slice(0, 59) + '…' : s;
  }
  function fieldChip(path, label) {
    return '<span class="chip" data-field="' + esc(path) + '">' + esc(label || path) + '</span>';
  }
  var ICONS = window.KULESHOV_ICONS || {};
  function iconSvg(name, cls) {
    var ic = ICONS[name];
    if (!ic) return '';
    return '<svg class="' + (cls || 'ic') + '" viewBox="0 0 24 24"><path d="' + ic.d + '"' +
      (ic.rule === 'evenodd' ? ' fill-rule="evenodd"' : '') + '></path></svg>';
  }

  // ---------------------------------------------------------------- 模块状态
  var project = null, run = null, k = -1, speed = 1, playTimer = 0;
  var view = { kind: 'overview' };   // 当前面板视图
  var els = {};

  // ---------------------------------------------------------------- 初始化
  var DEFAULT_PROJECT = 'china-h1-2026-econ'; // 只留一条片把流程讲清楚

  function init() {
    ['hudBudgetFill', 'hudBudgetText', 'hudStage', 'hudCounter', 'hudDate',
      'narrTitle', 'narrDetail', 'narrDiffs', 'btnStart', 'btnPrev', 'btnPlay', 'btnNext',
      'speedGroup', 'timeline', 'timelineTip', 'stageJumps', 'panelBody',
      'circuitBadge', 'circuitFieldChip', 'circuitClose', 'factory',
      'panel', 'panelToggle', 'panelClose'
    ].forEach(function (id) { els[id] = $(id); });

    R.init(els.factory, { onPick: onPick });
    buildStageJumps();
    bindTransport();
    bindTimeline();
    bindPanel();
    els.circuitClose.addEventListener('click', closeCircuit);
    els.panelToggle.addEventListener('click', function () {
      els.panel.classList.contains('collapsed') ? openPanel() : closePanel();
    });
    els.panelClose.addEventListener('click', closePanel);
    selectProject(D.projects[DEFAULT_PROJECT] ? DEFAULT_PROJECT : Object.keys(D.projects)[0]);
    // 深链：#k=N 直接跳到第 N 个事件（便于分享/调试）
    var hm = (location.hash || '').match(/^#k=(\d+)$/);
    if (hm) seek(parseInt(hm[1], 10));
  }

  function openPanel() {
    els.panel.classList.remove('collapsed');
    els.panelToggle.classList.add('on');
  }
  function closePanel() {
    els.panel.classList.add('collapsed');
    els.panelToggle.classList.remove('on');
  }

  function selectProject(slug) {
    project = D.projects[slug];
    run = M.buildRun(project);
    k = -1;
    stopPlay();
    closeCircuit();
    apply();
    showOverview();
  }

  // ---------------------------------------------------------------- 状态应用
  function apply() {
    var st = M.stateAt(run, k);
    var shots = [];
    project.shots.forEach(function (s) {
      var zone = M.shotZone(s, st.shotStatus, st.stageStatus);
      if (zone) shots.push({ id: s.id, zone: zone, status: st.shotStatus[s.id] || 'planned' });
    });
    R.setFactoryState({
      stageStatus: st.stageStatus, curStage: st.curStage,
      shots: shots, spent: st.spent, cap: (project.budget || {}).cap_usd
    });
    if (st.event) R.flashEvent(st.event);
    updateHUD(st);
    updateNarration(st);
    drawTimeline();
    markStageJumps(st);
    refreshPanel(st);
  }

  function seek(nk) {
    k = Math.max(-1, Math.min(project.events.length - 1, nk));
    apply();
  }

  // ---------------------------------------------------------------- HUD / 解说条
  function updateHUD(st) {
    var cap = (project.budget || {}).cap_usd;
    els.hudBudgetText.textContent = '$' + st.spent.toFixed(2) + (cap ? ' / $' + cap : '');
    els.hudBudgetFill.style.width = cap ? Math.min(100, st.spent / cap * 100) + '%' : '0%';
    els.hudBudgetFill.parentElement.parentElement.classList.toggle('over', !!(cap && st.spent > cap));
    var stg = st.curStage ? M.STAGE_BY_ID[st.curStage] : null;
    if (stg) { els.hudStage.innerHTML = iconSvg(stg.icon) + ' ' + esc(stg.cn); }
    else { els.hudStage.textContent = '（未开工）'; }
    els.hudCounter.textContent = (k + 1) + ' / ' + project.events.length;
    els.hudDate.textContent = st.event ? st.event.date : '—';
  }

  function updateNarration(st) {
    if (!st.event) {
      els.narrTitle.textContent = '拖时间轴或按 ▶ 开始回放这条片的生产历史';
      els.narrDetail.textContent = project.title + ' · ' + project.style_pack + ' · ' +
        project.shots.length + ' 个镜头 · 终态 ' + project.status_final;
      els.narrDiffs.innerHTML = '';
      return;
    }
    var e = st.event;
    els.narrTitle.textContent = '#' + e.seq + ' ' + e.title;
    els.narrDetail.textContent = e.detail || '';
    els.narrDiffs.innerHTML = st.diffs.map(function (d) {
      return '<div class="diff-item">' + fieldChip(d.path) +
        '<span class="from">' + esc(fmtVal(d.from)) + '</span>' +
        '<span class="arrow">→</span>' +
        '<span class="to">' + esc(fmtVal(d.to)) + '</span>' +
        (d.pushed ? '<span class="pushed">+' + esc(d.pushed) + '</span>' : '') +
        '</div>';
    }).join('');
  }

  // ---------------------------------------------------------------- 走带控制
  function bindTransport() {
    els.btnStart.addEventListener('click', function () { stopPlay(); seek(-1); });
    els.btnPrev.addEventListener('click', function () { stopPlay(); seek(k - 1); });
    els.btnNext.addEventListener('click', function () { stopPlay(); seek(k + 1); });
    els.btnPlay.addEventListener('click', togglePlay);
    els.speedGroup.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        speed = parseFloat(b.dataset.speed);
        els.speedGroup.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        if (playTimer) { stopPlay(); startPlay(); }
      });
    });
    window.addEventListener('keydown', function (e) {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowLeft') { stopPlay(); seek(k - 1); }
      else if (e.key === 'ArrowRight') { stopPlay(); seek(k + 1); }
    });
  }
  function togglePlay() { playTimer ? stopPlay() : startPlay(); }
  function startPlay() {
    if (k >= project.events.length - 1) k = -1;
    els.btnPlay.textContent = '⏸';
    playTimer = setInterval(function () {
      if (k >= project.events.length - 1) { stopPlay(); return; }
      seek(k + 1);
    }, 1200 / speed);
  }
  function stopPlay() {
    clearInterval(playTimer); playTimer = 0;
    els.btnPlay.textContent = '▶';
  }

  function buildStageJumps() {
    M.STAGES.forEach(function (s) {
      var b = document.createElement('button');
      b.innerHTML = iconSvg(s.icon, 'ic si') + esc(s.cn);
      b.title = '跳到「' + s.cn + '」阶段入口';
      b.dataset.stage = s.id;
      b.addEventListener('click', function () {
        var ev = project.events.find(function (e) { return e.kind === 'stage-enter' && e.stage === s.id; });
        if (ev) { stopPlay(); seek(ev.seq); }
      });
      els.stageJumps.appendChild(b);
    });
  }
  function markStageJumps(st) {
    els.stageJumps.querySelectorAll('button').forEach(function (b) {
      var s = st.stageStatus[b.dataset.stage];
      b.classList.toggle('done', s === 'done');
      b.classList.toggle('active', s === 'active');
    });
  }

  // ---------------------------------------------------------------- 时间轴
  var tlCtx = null;
  function bindTimeline() {
    tlCtx = els.timeline.getContext('2d');
    window.addEventListener('resize', drawTimeline);
    var scrub = function (e) {
      var r = els.timeline.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width;
      seek(Math.round(x * (project.events.length - 1)));
    };
    var down = false;
    els.timeline.addEventListener('mousedown', function (e) { down = true; stopPlay(); scrub(e); });
    window.addEventListener('mousemove', function (e) {
      if (down) { scrub(e); return; }
      // 悬浮提示
      var r = els.timeline.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) {
        els.timelineTip.classList.add('hidden'); return;
      }
      var i = Math.round((e.clientX - r.left) / r.width * (project.events.length - 1));
      var ev = project.events[i];
      if (!ev) { els.timelineTip.classList.add('hidden'); return; }
      els.timelineTip.innerHTML = '<div class="tt-head">#' + ev.seq + ' · ' + ev.date + ' · ' + ev.kind + '</div>' +
        '<div class="tt-title">' + esc(ev.title) + '</div>';
      els.timelineTip.classList.remove('hidden');
    });
    window.addEventListener('mouseup', function () { down = false; });
    els.timeline.addEventListener('mouseleave', function () { els.timelineTip.classList.add('hidden'); });
  }

  function drawTimeline() {
    if (!project) return;
    var c = els.timeline, r = c.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
    var ctx = tlCtx; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var W = r.width, H = r.height, n = project.events.length;
    ctx.clearRect(0, 0, W, H);
    // 日期刻度（稀疏）
    ctx.font = '10px sans-serif'; ctx.fillStyle = '#9ca3af'; ctx.textAlign = 'left';
    var lastDate = '', lastX = -80;
    project.events.forEach(function (e, i) {
      var x = n <= 1 ? W / 2 : i / (n - 1) * (W - 16) + 8;
      if (e.date !== lastDate && x - lastX > 90) {
        ctx.fillText(e.date.slice(5), x - 12, H - 4);
        lastDate = e.date; lastX = x;
      }
    });
    // 事件刻度
    project.events.forEach(function (e, i) {
      var x = n <= 1 ? W / 2 : i / (n - 1) * (W - 16) + 8;
      var h = e.kind === 'stage-enter' ? H - 22 : (e.kind === 'judge' || e.kind === 'deliver') ? H - 28 : H - 34;
      ctx.fillStyle = R.kindColor(e);
      ctx.fillRect(x - 1, 8, 2, h);
    });
    // 游标
    if (k >= 0) {
      var cx = n <= 1 ? W / 2 : k / (n - 1) * (W - 16) + 8;
      ctx.strokeStyle = '#2b2f36'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, 2); ctx.lineTo(cx, H - 14); ctx.stroke();
      ctx.fillStyle = '#2b2f36';
      ctx.beginPath(); ctx.moveTo(cx - 5, 2); ctx.lineTo(cx + 5, 2); ctx.lineTo(cx, 9); ctx.fill();
    }
  }

  // ---------------------------------------------------------------- 点选
  function onPick(hit) {
    if (!hit) return;
    if (hit.type === 'stage') showStage(hit.id);
    else if (hit.type === 'shot') showShot(hit.id);
    else if (hit.type === 'blueprint') showIR();
  }

  function bindPanel() {
    els.panelBody.addEventListener('click', function (e) {
      var chip = e.target.closest('.chip[data-field]');
      if (chip) { showField(chip.dataset.field); return; }
      var row = e.target.closest('.ev-row[data-seq]');
      if (row) { stopPlay(); seek(parseInt(row.dataset.seq, 10)); return; }
      var back = e.target.closest('.panel-back');
      if (back) { showOverview(); return; }
      var node = e.target.closest('.ir-node[data-path]');
      if (node) {
        els.panelBody.querySelectorAll('.ir-node.sel').forEach(function (x) { x.classList.remove('sel'); });
        node.classList.add('sel');
        showField(node.dataset.path, true);
      }
    });
  }

  // ---------------------------------------------------------------- 面板视图
  function refreshPanel(st) {
    // 状态变化时让打开中的视图保持鲜活
    if (view.kind === 'ir') renderIRTree(st);
    else if (view.kind === 'shot') renderShotBody(st);
    else if (view.kind === 'stage') markCurrentEventRows();
  }

  function showOverview() {
    view = { kind: 'overview' };
    var p = project;
    var caps = p.capabilities || {};
    var capRows = Object.keys(caps).filter(function (x) { return x !== 'schema' && x !== 'checked_at'; })
      .map(function (x) {
        var ok = caps[x] === 'ready';
        return '<div class="kv"><span class="k">' + esc(x) + '</span><span class="v">' +
          (ok ? '<span class="mk ok">' + iconSvg('check') + '</span>'
              : '<span class="mk no">' + iconSvg('cross') + '</span> ' + esc(caps[x])) + '</span></div>';
      }).join('');
    els.panelBody.innerHTML =
      '<div class="panel-title">' + esc(p.title) + '</div>' +
      '<div class="panel-sub">' + esc(p.slug) + ' · 终态 <b>' + esc(p.status_final) + '</b></div>' +
      '<div class="panel-section"><h4>这条片</h4>' +
      '<div class="kv"><span class="k">风格包</span><span class="v">' + fieldChip('meta.style_pack', p.style_pack) + '</span></div>' +
      '<div class="kv"><span class="k">片型/画幅</span><span class="v">' + esc(p.format || '—') + ' / ' + esc(p.aspect || '—') + '</span></div>' +
      '<div class="kv"><span class="k">承诺时长</span><span class="v">' + esc(p.commitment ? p.commitment.duration_s + 's ±' + p.commitment.tolerance_pct + '%' : '—') + '</span></div>' +
      '<div class="kv"><span class="k">音频时钟</span><span class="v">' + esc(p.audio.duration_s ? p.audio.duration_s + 's / ' + p.audio.sections + ' 节 / ' + p.audio.words_count + ' 字' : '—') + '</span></div>' +
      '<div class="kv"><span class="k">镜头</span><span class="v">' + p.shots.length + ' 个 · ' + p.shot_groups.length + ' 组 · ' + p.anchors.length + ' 锚点</span></div>' +
      '<div class="kv"><span class="k">预算</span><span class="v">$' + esc(p.budget.spent_usd || 0) + (p.budget.cap_usd ? ' / $' + p.budget.cap_usd : '（无上限）') + '</span></div>' +
      '<div class="kv"><span class="k">事件</span><span class="v">' + p.events.length + ' 个生产事件</span></div></div>' +
      '<div class="panel-section"><h4>怎么玩</h4><p>底部时间轴拖动/播放，看这台机器逐步运转；' +
      '点<b>房间</b>看阶段配方与质量门；点<b>胶片格</b>看单个镜头；点中央<b>蓝图台</b>打开 film.json 字段浏览器——' +
      '任何字段名都可以点，看它的释义与「改它牵动什么」。</p></div>' +
      (capRows ? '<div class="panel-section"><h4>能力预检（preflight）</h4>' + capRows + '</div>' : '');
  }

  function showStage(id) {
    view = { kind: 'stage', id: id };
    openPanel();
    var s = M.STAGE_BY_ID[id];
    var arts = (project.artifacts || {})[id] || [];
    var evs = project.events.filter(function (e) { return e.stage === id; });
    var artRows = arts.map(function (a) {
      return '<div class="artifact ' + (a.exists ? 'ok' : 'miss') + '"><span class="mark">' + (a.exists ? '✓' : '✗') + '</span> ' +
        '<span class="path">' + esc(a.path) + '</span>' +
        (a.files && a.files.length ? '<div class="files">' + esc(a.files.slice(0, 8).join('，')) + (a.files.length > 8 ? '…' : '') + '</div>' : '') +
        '</div>';
    }).join('');
    var evRows = evs.map(function (e) {
      return '<div class="ev-row" data-seq="' + e.seq + '"><span class="dot" style="background:' + R.kindColor(e) + '"></span>' +
        '<span class="seq">#' + e.seq + '</span><span class="t">' + esc(e.title) + '</span>' +
        (e.verdict ? '<span class="vd ' + e.verdict + '">' + e.verdict + '</span>' : '') + '</div>';
    }).join('');
    var fm = M.STAGE_FIELD_MAP[id] || { writes: [], reads: [] };
    els.panelBody.innerHTML =
      '<div class="panel-title">' + iconSvg(s.icon) + ' ' + esc(s.cn) + '</div>' +
      '<div class="panel-sub">' + esc(s.machine) + ' · 阶段 ' + esc(id) + '</div>' +
      '<div class="panel-section"><h4>这个阶段干什么</h4><p>' + esc(s.sop) + '</p></div>' +
      '<div class="panel-section"><h4>配方</h4>' +
      '<div class="kv"><span class="k">输入</span><span class="v">' + esc(s.recipe.inputs.join('、')) + '</span></div>' +
      '<div class="kv"><span class="k">输出</span><span class="v">' + esc(s.recipe.outputs.join('、')) + '</span></div></div>' +
      '<div class="panel-section"><h4>工具</h4><p>' + s.tools.map(function (t) { return '<span class="chip static">' + esc(t) + '</span>'; }).join(' ') + '</p></div>' +
      '<div class="panel-section"><h4>质量门</h4><ul>' + s.gates.map(function (g) { return '<li>' + esc(g) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="panel-section"><h4>失败回炉路径</h4><p>' + esc(s.rework) + '</p></div>' +
      '<div class="panel-section"><h4>读写 film.json</h4>' +
      '<div class="kv"><span class="k">写</span><span class="v">' + (fm.writes.map(function (f) { return fieldChip(f); }).join(' ') || '—') + '</span></div>' +
      '<div class="kv"><span class="k">读</span><span class="v">' + (fm.reads.map(function (f) { return fieldChip(f); }).join(' ') || '—') + '</span></div></div>' +
      (artRows ? '<div class="panel-section"><h4>本项目的真实产物</h4>' + artRows + '</div>' : '') +
      (evRows ? '<div class="panel-section"><h4>本阶段的真实事件（' + evs.length + '）</h4>' + evRows + '</div>' : '');
    markCurrentEventRows();
  }

  function markCurrentEventRows() {
    els.panelBody.querySelectorAll('.ev-row').forEach(function (r) {
      r.classList.toggle('current', parseInt(r.dataset.seq, 10) === k);
    });
  }

  function showShot(id) {
    view = { kind: 'shot', id: id };
    openPanel();
    renderShotBody(M.stateAt(run, k));
  }

  function renderShotBody(st) {
    var s = project.shots.find(function (x) { return x.id === view.id; });
    if (!s) { showOverview(); return; }
    var cur = st.shotStatus[s.id] || 'planned';
    var g = s.gen || {};
    var genRows = ['model', 'date', 'cost_usd', 'wallclock_s', 'duration_actual_s', 'seed', 'request_id', 'file']
      .filter(function (x) { return g[x] != null; })
      .map(function (x) {
        return '<div class="kv"><span class="k">' + fieldChip('gen.' + x, 'gen.' + x) + '</span>' +
          '<span class="v mono">' + esc(fmtVal(g[x])) + '</span></div>';
      }).join('');
    els.panelBody.innerHTML =
      '<div class="panel-title">' + iconSvg('film') + ' 镜头 ' + esc(s.id) + ' <span class="badge ' + esc(cur) + '">' + esc(cur) + '</span></div>' +
      '<div class="panel-sub">' + esc(s.provider) + ' · ' + (s.t ? s.t[0] + 's – ' + s.t[1] + 's' : '未定时') + '</div>' +
      '<div class="panel-section"><h4>意图</h4><p>' + esc(s.intent || '—') + '</p></div>' +
      '<div class="panel-section"><h4>字段</h4>' +
      '<div class="kv"><span class="k">' + fieldChip('shots[].framing', 'framing') + '</span><span class="v">' + esc(s.framing || '—') + '</span></div>' +
      '<div class="kv"><span class="k">' + fieldChip('shots[].motion', 'motion') + '</span><span class="v">' + esc(s.motion || '—') + '</span></div>' +
      '<div class="kv"><span class="k">' + fieldChip('shots[].static_class', 'static_class') + '</span><span class="v">' + esc(String(s.static_class)) + '</span></div>' +
      '<div class="kv"><span class="k">' + fieldChip('shots[].voice_ref', 'voice_ref') + '</span><span class="v mono">' + esc(s.voice_ref || '—') + '</span></div>' +
      '<div class="kv"><span class="k">' + fieldChip('shots[].group_ref', 'group_ref') + '</span><span class="v mono">' + esc(s.group_ref || '—') + '</span></div>' +
      '<div class="kv"><span class="k">' + fieldChip('shots[].anchor_refs', 'anchor_refs') + '</span><span class="v mono">' + esc((s.anchor_refs || []).join(', ') || '—') + '</span></div>' +
      '<div class="kv"><span class="k">' + fieldChip('shots[].qc', 'qc') + '</span><span class="v">' + (s.qc ? '已留痕（见事件详情）' : '—') + '</span></div></div>' +
      (genRows ? '<div class="panel-section"><h4>生成留痕（GenRecord）</h4>' + genRows + '</div>' : '') +
      '<div class="panel-section"><h4>相关事件</h4>' +
      project.events.filter(function (e) { return (e.shot_ids || []).indexOf(s.id) >= 0; })
        .map(function (e) {
          return '<div class="ev-row" data-seq="' + e.seq + '"><span class="dot" style="background:' + R.kindColor(e) + '"></span>' +
            '<span class="seq">#' + e.seq + '</span><span class="t">' + esc(e.title) + '</span></div>';
        }).join('') + '</div>';
    markCurrentEventRows();
  }

  // ---------------------------------------------------------------- IR 浏览器（蓝图台）
  function showIR() {
    view = { kind: 'ir' };
    openPanel();
    renderIRTree(M.stateAt(run, k));
  }

  function irChildren(obj, path, depth) {
    var html = '';
    Object.keys(obj).forEach(function (key) {
      var v = obj[key], p = path ? path + '.' + key : key;
      var isArr = Array.isArray(v);
      var isObj = v !== null && typeof v === 'object';
      if (isObj && !isArr) {
        html += '<div class="ir-group-label">' + esc(key) + '</div><div class="ir-children">' + irChildren(v, p, depth + 1) + '</div>';
      } else if (isArr) {
        if (typeof v[0] === 'string' || v.length <= 3) {
          html += '<div class="ir-node" data-path="' + esc(p) + '"><span class="irk">' + esc(key) + '</span>' +
            '<span class="irv leaf-str">' + esc(fmtVal(v.length + ' 条')) + '</span></div>';
        } else {
          html += '<div class="ir-group-label">' + esc(key) + '（' + v.length + '）</div><div class="ir-children">' +
            v.map(function (item, i) {
              var ip = p + '[' + (typeof item === 'object' && item.id ? item.id : i) + ']';
              return '<div class="ir-node" data-path="' + esc(ip) + '"><span class="irk">' + esc(typeof item === 'object' ? (item.id || i) : item) + '</span></div>';
            }).join('') + '</div>';
        }
      } else {
        var cls = typeof v === 'number' ? 'leaf-num' : 'leaf-str';
        html += '<div class="ir-node" data-path="' + esc(p) + '"><span class="irk">' + esc(key) + '</span>' +
          '<span class="irv ' + cls + '">' + esc(fmtVal(v)) + '</span></div>';
      }
    });
    return html;
  }

  function renderIRTree(st) {
    if (view.kind !== 'ir') return;
    var sel = els.panelBody.querySelector('.ir-node.sel');
    var selPath = sel ? sel.dataset.path : (view.selPath || null);
    els.panelBody.innerHTML =
      '<div class="panel-title">' + iconSvg('desk') + ' 蓝图台 · film.json</div>' +
      '<div class="panel-sub">事件 #' + (k + 1) + ' 时刻的重建值 · 点字段看释义与影响</div>' +
      '<div class="ir-tree">' + irChildren(st.ir, '', 0) + '</div>';
    if (selPath) {
      var n = els.panelBody.querySelector('.ir-node[data-path="' + CSS.escape(selPath) + '"]');
      if (n) n.classList.add('sel');
    }
  }

  // ---------------------------------------------------------------- 字段辞典卡 + 电路视图
  function dictEntry(norm) {
    if (!DICT) return null;
    if (DICT.fields && DICT.fields[norm]) return { entry: DICT.fields[norm], from: 'fields' };
    if (DICT.contracts && DICT.contracts[norm]) return { entry: DICT.contracts[norm], from: 'contracts' };
    // 通配：gen.xxx → 找 'gen.*' 或前缀条目
    var groups = [DICT.fields || {}, DICT.contracts || {}];
    for (var gi = 0; gi < groups.length; gi++) {
      var g = groups[gi];
      var keys = Object.keys(g);
      for (var i = 0; i < keys.length; i++) {
        var kk = keys[i];
        if (kk.endsWith('.*') && norm.startsWith(kk.slice(0, -1))) return { entry: g[kk], from: 'wildcard', key: kk };
        if (kk.endsWith('[]') && norm.startsWith(kk)) return { entry: g[kk], from: 'wildcard', key: kk };
      }
    }
    return null;
  }

  // 字段 → 读/写它的阶段（STAGE_FIELD_MAP 前缀匹配）
  function fieldStages(norm) {
    var reads = [], writes = [];
    var match = function (f) {
      return f === norm || norm.startsWith(f + '.') || norm.startsWith(f.replace(/\[\]$/, '[]') + '.') ||
        (f.endsWith('[]') && norm.startsWith(f)) || f === norm.replace(/\[\]$/, '');
    };
    Object.keys(M.STAGE_FIELD_MAP).forEach(function (stg) {
      var fm = M.STAGE_FIELD_MAP[stg];
      if ((fm.reads || []).some(match)) reads.push(stg);
      if ((fm.writes || []).some(match)) writes.push(stg);
    });
    return { reads: reads, writes: writes };
  }

  function showField(rawPath, keepIR) {
    var norm = normField(rawPath);
    openPanel();
    if (!keepIR) view = { kind: 'field', path: rawPath }; else view.selPath = rawPath;
    var hit = dictEntry(norm);
    var fs = fieldStages(norm);
    // 门：辞典声明 + gate_field_map 反查
    var gates = {};
    if (hit && hit.entry.gates) hit.entry.gates.forEach(function (g) { gates[g] = 1; });
    Object.keys(D.gate_field_map).forEach(function (g) {
      D.gate_field_map[g].forEach(function (p) {
        var pn = p.replace(/^contract\./, '');
        if (pn === norm || norm.startsWith(pn + '.') || pn.startsWith(norm + '.')) gates[g] = 1;
      });
    });
    var gateList = Object.keys(gates);
    // 电路视图：门所在阶段也亮
    var gateStages = {};
    gateList.forEach(function (g) {
      (GATE_STAGE[g] || []).forEach(function (s) { gateStages[s] = 1; });
    });
    R.setCircuit({
      field: norm, reads: fs.reads, writes: fs.writes, gates: Object.keys(gateStages)
    });
    els.circuitFieldChip.textContent = norm;
    els.circuitBadge.classList.remove('hidden');

    var e = hit ? hit.entry : null;
    var html = '<div class="dict-card">' +
      '<div class="dict-cn">' + (e ? esc(e.cn || norm) : iconSvg('search') + ' ' + esc(norm)) + '</div>' +
      '<div class="dict-key">' + esc(rawPath) + (hit && hit.key ? '（匹配 ' + esc(hit.key) + '）' : '') + '</div>' +
      (e
        ? '<div class="panel-section"><h4>这是什么</h4><p>' + esc(e.what || '—') + '</p></div>' +
          '<div class="panel-section"><h4>它做什么</h4><p>' + esc(e.does || '—') + '</p></div>' +
          '<div class="panel-section"><h4>谁写 / 谁读</h4>' +
          '<div class="kv"><span class="k">写</span><span class="v">' + esc(e.writes || '—') + '</span></div>' +
          '<div class="kv"><span class="k">读</span><span class="v">' + esc(e.reads || '—') + '</span></div></div>' +
          (e.constraints ? '<div class="panel-section"><h4>硬约束</h4><p>' + esc(e.constraints) + '</p></div>' : '') +
          '<div class="panel-section"><h4>改它牵动什么</h4><p>' + esc(e.impact || '—') + '</p></div>'
        : '<div class="dict-missing">辞典条目撰写中——先看下面的机器证据。</div>') +
      '<div class="panel-section"><h4>机器证据</h4>' +
      '<div class="kv"><span class="k">写的房间</span><span class="v">' + (fs.writes.map(stageChip).join(' ') || '—') + '</span></div>' +
      '<div class="kv"><span class="k">读的房间</span><span class="v">' + (fs.reads.map(stageChip).join(' ') || '—') + '</span></div>' +
      '<div class="kv"><span class="k">质量门</span><span class="v">' + (gateList.map(function (g) { return '<span class="chip static">' + esc(g) + '</span>'; }).join(' ') || '—') + '</span></div></div>' +
      '<div class="circuit-legend">电路视图：<span class="sw" style="background:#e05252"></span>写 · ' +
      '<span class="sw" style="background:#3fb96f"></span>读 · <span class="sw" style="background:#d4af37"></span>门</div>' +
      '<button class="panel-back">← 返回项目总览</button></div>';

    if (keepIR) {
      // IR 浏览器里内联显示：树保留，辞典卡放树上方
      var treeHtml = els.panelBody.innerHTML;
      els.panelBody.innerHTML = html + treeHtml;
    } else {
      els.panelBody.innerHTML = html;
    }
  }

  function stageChip(stg) {
    var s = M.STAGE_BY_ID[stg];
    return '<span class="chip static">' + (s ? s.icon + ' ' + esc(s.cn) : esc(stg)) + '</span>';
  }

  function closeCircuit() {
    R.setCircuit(null);
    els.circuitBadge.classList.add('hidden');
  }

  init();
})();
