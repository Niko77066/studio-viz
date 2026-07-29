// ══════════════════════════════════════════════════════════════
// Kuleshov 制片厂 · Canvas 绘制层
// 职责：厂区 / 机器 / 传送带 / 镜头 token / 蓝图台 / 事件动效。
// 只做插值与绘制：状态目标值由 app.js 喂入，本层不碰数据层逻辑。
// 零依赖原生 JS（ES2019），浏览器全局 window.KULESHOV_RENDER。
// ══════════════════════════════════════════════════════════════
window.KULESHOV_RENDER = (function () {
  'use strict';

  // ---------------------------------------------------------------- 世界布局常量
  var WORLD_W = 2000, WORLD_H = 1100;
  var ROOM_W_TOP = 320, ROOM_W_BOT = 240, ROOM_H = 190;
  var TOP_Y = 110, BOT_Y = 790;
  var TOP_ROW = ['brief', 'research', 'script', 'hero_frames', 'audio'];
  var BOT_ROW = ['deliver', 'review', 'render', 'compose', 'motion', 'anchors', 'storyboard'];
  var BELT_TOP_Y = 330, BELT_BOT_Y = 760, BELT_DROP_X = 1880;
  var DESK = { x: 860, y: 440, w: 280, h: 130 };      // 蓝图台
  var METER = { x: 1180, y: 440, w: 110, h: 130 };     // 预算电表
  var REJECT_Y = 645;                                  // 红色回炉带高度
  var TOKEN_W = 26, TOKEN_H = 18, SLOT_PITCH = 30;

  // 事件 kind 配色（app.js 时间轴复用）· 浅色底用中高饱和色
  var KIND_COLORS = {
    'stage-enter': '#9aa3ad', decision: '#2563eb', gen: '#7c3aed',
    qc: '#16a34a', gate: '#16a34a', cost: '#d97706',
    judge: '#ea580c', render: '#0891b2', deliver: '#b8860b'
  };
  // 镜头状态配色
  var SHOT_COLORS = {
    planned: '#8fa3b8', generated: '#8b5cf6', sourced: '#06b6d4',
    qc_pass: '#22c55e', qc_fail: '#ef4444', redo: '#ef4444'
  };
  // 每间车间的糖果色屋顶（浅色主题的趣味担当）
  var STAGE_ACCENT = {
    brief: '#f59e0b', research: '#84cc16', script: '#ec4899', hero_frames: '#a855f7',
    audio: '#06b6d4', storyboard: '#6366f1', anchors: '#f97316', motion: '#ef4444',
    compose: '#14b8a6', render: '#64748b', review: '#8b5cf6', deliver: '#eab308'
  };

  // 事件着色：gate/qc 按 verdict 变红/灰
  function kindColor(ev) {
    if (!ev) return '#9aa3ad';
    if ((ev.kind === 'qc' || ev.kind === 'gate') && ev.verdict === 'fail') return '#dc2626';
    if ((ev.kind === 'qc' || ev.kind === 'gate') && ev.verdict === 'info') return '#9aa3ad';
    return KIND_COLORS[ev.kind] || '#9aa3ad';
  }

  // ---------------------------------------------------------------- 房间几何
  var ROOMS = {}; // stageId -> {x,y,w,h,row}
  TOP_ROW.forEach(function (id, i) {
    ROOMS[id] = { x: 60 + i * 370, y: TOP_Y, w: ROOM_W_TOP, h: ROOM_H, row: 'top' };
  });
  BOT_ROW.forEach(function (id, i) {
    ROOMS[id] = { x: 60 + i * 262, y: BOT_Y, w: ROOM_W_BOT, h: ROOM_H, row: 'bot' };
  });

  function roomCenter(id) { var r = ROOMS[id]; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; }
  // 房间出口闸门位置：上行出料向下，下行出料向上
  function gatePos(id) {
    var r = ROOMS[id];
    return r.row === 'top'
      ? { x: r.x + r.w / 2, y: r.y + r.h }
      : { x: r.x + r.w / 2, y: r.y };
  }

  // S 形传送带路径（上行左→右，右端下落，下行右→左）
  var BELT_PATH = [
    [40, BELT_TOP_Y], [BELT_DROP_X, BELT_TOP_Y],
    [BELT_DROP_X, BELT_BOT_Y], [40, BELT_BOT_Y]
  ];
  // 回炉带：review → motion（红色，物理上左→右）
  var REJECT_PATH = [[470, REJECT_Y], [1300, REJECT_Y]];

  // 镜头区位 → 槽位区（x 起止 / 基准 y / 向上堆排）
  function zoneArea(zone) {
    switch (zone) {
      case 'storyboard': return { x0: 1632, x1: 1872, y: 748, dir: -1 };
      case 'motion':     return { x0: 1108, x1: 1348, y: 748, dir: -1 };
      case 'compose':    return { x0: 846,  x1: 1086, y: 748, dir: -1 };
      case 'reject':     return { x0: 520,  x1: 1250, y: REJECT_Y, dir: -1 };
      default: return null;
    }
  }

  // ---------------------------------------------------------------- 模块状态
  var canvas = null, ctx = null, dpr = 1;
  var viewW = 0, viewH = 0;
  var cam = { cx: WORLD_W / 2, cy: WORLD_H / 2, scale: 0.55 };
  var onPick = null;

  var factory = null;     // 最近一次 setFactoryState 的快照
  var tokens = {};        // shotId -> {x,y,tx,ty,status,label}
  var effects = [];       // 动效队列
  var circuit = null;     // 电路视图 {field, reads[], writes[], gates[]}
  var meterPulseT = -1e9; // 电表脉冲时刻
  var rafId = 0, lastFrameT = 0;

  // ---------------------------------------------------------------- 初始化 / 尺寸
  function init(canvasEl, opts) {
    canvas = canvasEl;
    ctx = canvas.getContext('2d');
    onPick = (opts && opts.onPick) || null;
    resize();
    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      new ResizeObserver(resize).observe(canvas.parentElement);
    }
    window.addEventListener('resize', resize);
    bindInput();
    fitView();
    lastFrameT = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function resize() {
    if (!canvas) return;
    var r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    viewW = Math.max(50, r.width);
    viewH = Math.max(50, r.height);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
  }

  function fitView() {
    cam.cx = WORLD_W / 2;
    cam.cy = WORLD_H / 2 + 10;
    cam.scale = Math.min(viewW / (WORLD_W + 60), viewH / (WORLD_H + 40));
  }

  // ---------------------------------------------------------------- 相机与输入
  function applyTransform() {
    ctx.setTransform(
      dpr * cam.scale, 0, 0, dpr * cam.scale,
      dpr * (viewW / 2 - cam.cx * cam.scale),
      dpr * (viewH / 2 - cam.cy * cam.scale)
    );
  }
  function screenToWorld(sx, sy) {
    return {
      x: (sx - viewW / 2) / cam.scale + cam.cx,
      y: (sy - viewH / 2) / cam.scale + cam.cy
    };
  }

  var drag = null; // {sx,sy,cx,cy,moved}
  function bindInput() {
    canvas.addEventListener('mousedown', function (e) {
      drag = { sx: e.clientX, sy: e.clientY, cx: cam.cx, cy: cam.cy, moved: 0 };
      canvas.classList.add('dragging');
    });
    window.addEventListener('mousemove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
      cam.cx = drag.cx - dx / cam.scale;
      cam.cy = drag.cy - dy / cam.scale;
    });
    window.addEventListener('mouseup', function (e) {
      if (!drag) return;
      var wasClick = drag.moved < 6;
      drag = null;
      canvas.classList.remove('dragging');
      if (wasClick && onPick && e.target === canvas) {
        var r = canvas.getBoundingClientRect();
        var w = screenToWorld(e.clientX - r.left, e.clientY - r.top);
        onPick(pick(w.x, w.y));
      }
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      var r = canvas.getBoundingClientRect();
      var mx = e.clientX - r.left, my = e.clientY - r.top;
      var before = screenToWorld(mx, my);
      var f = Math.exp(-e.deltaY * 0.0012);
      cam.scale = Math.min(3, Math.max(0.2, cam.scale * f));
      var after = screenToWorld(mx, my);
      cam.cx += before.x - after.x;
      cam.cy += before.y - after.y;
    }, { passive: false });
    canvas.addEventListener('dblclick', fitView);
  }

  // 命中检测：token > 蓝图台 > 房间
  function pick(wx, wy) {
    var id;
    for (id in tokens) {
      var t = tokens[id];
      if (Math.abs(wx - t.x) < TOKEN_W / 2 + 4 && Math.abs(wy - t.y) < TOKEN_H / 2 + 6) {
        return { type: 'shot', id: id };
      }
    }
    if (wx >= DESK.x && wx <= DESK.x + DESK.w && wy >= DESK.y && wy <= DESK.y + DESK.h) {
      return { type: 'blueprint' };
    }
    for (id in ROOMS) {
      var r = ROOMS[id];
      if (wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h) {
        return { type: 'stage', id: id };
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- 状态喂入
  // st = {stageStatus, curStage, shots:[{id,zone,status}], spent, cap}
  function setFactoryState(st) {
    factory = st;
    // 分zone排槽位
    var byZone = {};
    (st.shots || []).forEach(function (s) {
      if (!s.zone) return;
      (byZone[s.zone] = byZone[s.zone] || []).push(s);
    });
    var seen = {};
    Object.keys(byZone).forEach(function (zone) {
      var area = zoneArea(zone);
      if (!area) return;
      var perRow = Math.max(1, Math.floor((area.x1 - area.x0) / SLOT_PITCH));
      byZone[zone].forEach(function (s, i) {
        var row = Math.floor(i / perRow), col = i % perRow;
        var tx = area.x0 + SLOT_PITCH / 2 + col * SLOT_PITCH;
        var ty = area.y + area.dir * row * (TOKEN_H + 8);
        var tk = tokens[s.id];
        if (!tk) {
          // 新镜头从蓝图台「打印」出厂，滑向首个槽位
          tk = tokens[s.id] = { x: DESK.x + DESK.w / 2, y: DESK.y + DESK.h / 2, tx: tx, ty: ty };
        }
        tk.tx = tx; tk.ty = ty;
        tk.status = s.status;
        tk.label = shortShotLabel(s.id);
        seen[s.id] = true;
      });
    });
    // 消失的 token（回到更早时间点）直接移除
    Object.keys(tokens).forEach(function (id) {
      if (!seen[id]) delete tokens[id];
    });
  }

  function shortShotLabel(id) {
    var m = String(id).match(/^s\d+[a-z]?/);
    return m ? m[0] : String(id).slice(0, 6);
  }

  // ---------------------------------------------------------------- 事件动效
  function flashEvent(ev) {
    if (!ev) return;
    var now = performance.now();
    var room = ROOMS[ev.stage];
    var color = kindColor(ev);
    if (room) {
      var c = roomCenter(ev.stage);
      if (ev.kind === 'gate' || ev.kind === 'judge') {
        var g = gatePos(ev.stage);
        effects.push({ type: 'ring', x: g.x, y: g.y, t0: now, dur: 900, color: color, r1: 60 });
      } else {
        effects.push({ type: 'ring', x: c.x, y: c.y, t0: now, dur: 900, color: color, r1: 130 });
      }
    }
    if (ev.kind === 'cost') {
      meterPulseT = now;
      var amt = ev.cost_usd != null ? ev.cost_usd : 0;
      effects.push({
        type: 'float', x: METER.x + METER.w / 2, y: METER.y - 6, t0: now, dur: 1500,
        color: '#d97706', text: '-$' + amt.toFixed(2)
      });
    }
    if (ev.kind === 'judge' && ev.verdict === 'fail' && ROOMS[ev.stage]) {
      effects.push({ type: 'roomGlow', room: ev.stage, t0: now, dur: 1500, color: '#dc2626' });
    }
    if (ev.kind === 'gate' && ev.verdict === 'fail' && ROOMS[ev.stage]) {
      effects.push({ type: 'roomGlow', room: ev.stage, t0: now, dur: 1200, color: '#dc2626' });
    }
    if (ev.kind === 'deliver' && room) {
      var dc = roomCenter(ev.stage);
      effects.push({ type: 'burst', x: dc.x, y: dc.y - 30, t0: now, dur: 1800, color: '#eab308', seed: now % 997 });
      effects.push({ type: 'roomGlow', room: ev.stage, t0: now, dur: 1800, color: '#eab308' });
    }
    // gen/qc 事件：对应镜头 token 闪一下
    (ev.shot_ids || []).forEach(function (sid) {
      var tk = tokens[sid];
      if (tk) {
        effects.push({ type: 'ring', x: tk.x, y: tk.y, t0: now, dur: 800, color: color, r1: 34, follow: sid });
      }
    });
  }

  function setCircuit(c) { circuit = c; }

  // ---------------------------------------------------------------- 主循环
  function frame(now) {
    var dt = Math.min(0.1, (now - lastFrameT) / 1000);
    lastFrameT = now;
    // token 插值：指数平滑，~0.6s 收敛
    var a = 1 - Math.exp(-dt * 5.5);
    for (var id in tokens) {
      var t = tokens[id];
      t.x += (t.tx - t.x) * a;
      t.y += (t.ty - t.y) * a;
    }
    // 过期动效清理
    effects = effects.filter(function (e) { return now - e.t0 < e.dur; });

    draw(now);
    rafId = requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- 绘制
  function draw(now) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#f6f3ec';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    applyTransform();

    drawGrid();
    drawCircuitLines(now, true); // 底层暗线
    drawBelt(BELT_PATH, '#ddd6c8', '#a89f8d', now, false);
    drawBelt(REJECT_PATH, '#f3d2d2', '#e05252', now, true);
    drawRooms(now);
    drawTokens();
    drawBlueprintDesk(now);
    drawMeter(now);
    drawCircuitLines(now, false); // 高亮线
    drawEffects(now);
  }

  function drawGrid() {
    ctx.fillStyle = '#e7e1d4';
    for (var x = 40; x <= WORLD_W - 20; x += 50) {
      for (var y = 60; y <= WORLD_H - 40; y += 50) {
        ctx.fillRect(x - 1, y - 1, 2, 2);
      }
    }
  }

  // 传送带：底槽 + 沿路径滚动的箭头刻痕
  function drawBelt(path, baseColor, tickColor, now, isReject) {
    var i, p0, p1;
    ctx.lineCap = 'round';
    for (i = 0; i < path.length - 1; i++) {
      p0 = path[i]; p1 = path[i + 1];
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 15;
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
      ctx.strokeStyle = '#f6f3ec';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1] - 7); ctx.lineTo(p1[0], p1[1] - 7); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1] + 7); ctx.lineTo(p1[0], p1[1] + 7); ctx.stroke();
    }
    // 滚动刻痕
    var spacing = 34, speed = isReject ? 26 : 42;
    var offset = (now / 1000 * speed) % spacing;
    ctx.strokeStyle = tickColor;
    ctx.lineWidth = 2;
    for (i = 0; i < path.length - 1; i++) {
      p0 = path[i]; p1 = path[i + 1];
      var dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) continue;
      var ux = dx / len, uy = dy / len;
      for (var d = spacing - offset; d < len - 4; d += spacing) {
        var cx = p0[0] + ux * d, cy = p0[1] + uy * d;
        // 小箭头：沿流向
        ctx.beginPath();
        ctx.moveTo(cx - ux * 4 - uy * 4, cy - uy * 4 + ux * 4);
        ctx.lineTo(cx + ux * 4, cy + uy * 4);
        ctx.lineTo(cx - ux * 4 + uy * 4, cy + uy * 4 - ux * 4);
        ctx.stroke();
      }
    }
  }

  // ---------------------------------------------------------------- 房间
  function drawRooms(now) {
    var stageStatus = factory ? factory.stageStatus : {};
    var M = window.KULESHOV_MODEL;
    for (var id in ROOMS) {
      var st = stageStatus[id] || 'idle';
      drawRoom(id, ROOMS[id], st, M ? M.STAGE_BY_ID[id] : null, now);
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // 矢量图标：icons.js 的 SVG path → Path2D（与 DOM 内联 svg 同一份字形）
  function drawIcon(name, x, y, size, color) {
    var ic = (window.KULESHOV_ICONS || {})[name];
    if (!ic) return;
    var path = new Path2D(ic.d);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 24, size / 24);
    ctx.fillStyle = color;
    if (ic.rule === 'evenodd') ctx.fill(path, 'evenodd'); else ctx.fill(path);
    ctx.restore();
  }

  function drawRoom(id, r, st, def, now) {
    var active = st === 'active', done = st === 'done';
    var accent = STAGE_ACCENT[id] || '#94a3b8';
    // 地基（白卡片 + 浅阴影）
    roundRect(r.x, r.y, r.w, r.h, 10);
    ctx.fillStyle = active ? '#fffdf5' : '#ffffff';
    ctx.fill();
    if (active) {
      var pulse = 0.5 + 0.5 * Math.sin(now / 300);
      ctx.strokeStyle = 'rgba(217,119,6,' + (0.55 + 0.35 * pulse) + ')';
      ctx.lineWidth = 2.5;
      ctx.shadowColor = 'rgba(217,119,6,.45)';
      ctx.shadowBlur = 14 * pulse;
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else {
      ctx.strokeStyle = done ? '#86c99b' : '#e0dacb';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // 糖果色屋顶条（沿房间顶边的圆角色带）
    ctx.save();
    roundRect(r.x, r.y, r.w, r.h, 10);
    ctx.clip();
    ctx.fillStyle = accent;
    ctx.globalAlpha = done || active ? 0.9 : 0.45;
    ctx.fillRect(r.x, r.y, r.w, 9);
    ctx.globalAlpha = 1;
    ctx.restore();

    // 名牌
    var name = def ? def.cn : id;
    var icon = def ? def.icon : 'case';
    var machine = def ? def.machine : '';
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    // 矢量图标：房间色圆角浅底 + 同色字形
    roundRect(r.x + 10, r.y + 13, 26, 26, 7);
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.16;
    ctx.fill();
    ctx.globalAlpha = 1;
    drawIcon(icon, r.x + 15, r.y + 18, 16, accent);
    ctx.font = 'bold 19px sans-serif';
    ctx.fillStyle = active ? '#92610a' : '#2b2f36';
    if (active) { ctx.shadowColor = 'rgba(217,119,6,.5)'; ctx.shadowBlur = 8; }
    ctx.fillText(name, r.x + 44, r.y + 30);
    ctx.shadowBlur = 0;
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(machine, r.x + 44, r.y + 47);

    // 状态灯（右上）
    var lx = r.x + r.w - 20, ly = r.y + 20;
    if (active) {
      var p2 = 0.5 + 0.5 * Math.sin(now / 220);
      ctx.fillStyle = 'rgba(217,119,6,' + (0.55 + 0.45 * p2) + ')';
      ctx.beginPath(); ctx.arc(lx, ly, 6 + 2 * p2, 0, Math.PI * 2); ctx.fill();
      // 运转进度环
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      var a0 = now / 400 % (Math.PI * 2);
      ctx.beginPath(); ctx.arc(lx, ly, 12, a0, a0 + Math.PI * 1.3); ctx.stroke();
    } else if (done) {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.arc(lx, ly, 7, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(lx - 3.4, ly + 0.2); ctx.lineTo(lx - 0.8, ly + 3); ctx.lineTo(lx + 3.8, ly - 3);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#ddd8cc';
      ctx.beginPath(); ctx.arc(lx, ly, 6, 0, Math.PI * 2); ctx.fill();
    }

    // 机身装饰：两条暗线 + 螺丝点
    ctx.strokeStyle = '#ece7db';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(r.x + 10, r.y + 56); ctx.lineTo(r.x + r.w - 10, r.y + 56); ctx.stroke();
    ctx.fillStyle = '#e0dacb';
    [[r.x + 8, r.y + 8], [r.x + r.w - 8, r.y + 8], [r.x + 8, r.y + r.h - 8], [r.x + r.w - 8, r.y + r.h - 8]]
      .forEach(function (pt) { ctx.beginPath(); ctx.arc(pt[0], pt[1], 2, 0, Math.PI * 2); ctx.fill(); });

    // 配方牌：输入 → 输出（简写，底部）
    if (def && def.recipe) {
      var inp = (def.recipe.inputs[0] || '').split('（')[0];
      var outp = (def.recipe.outputs[0] || '').split('（')[0];
      var text = inp + ' → ' + outp;
      ctx.font = '10.5px sans-serif';
      // 按宽度截断
      while (text.length > 4 && ctx.measureText(text).width > r.w - 24) text = text.slice(0, -2);
      if (text !== inp + ' → ' + outp) text += '…';
      ctx.fillStyle = '#8b93a1';
      ctx.textAlign = 'center';
      ctx.fillText(text, r.x + r.w / 2, r.y + r.h - 14);
      ctx.textAlign = 'left';
    }

    // 出口闸门（硬门房间：所有阶段都有 gates）
    var g = gatePos(id);
    var gy = r.row === 'top' ? g.y - 4 : g.y - 10;
    ctx.fillStyle = '#f0ede4';
    ctx.strokeStyle = '#d8d2c2';
    ctx.lineWidth = 1.2;
    ctx.fillRect(g.x - 17, gy, 34, 14);
    ctx.strokeRect(g.x - 17, gy, 34, 14);
    ctx.strokeStyle = '#b8b2a2';
    for (var bx = -9; bx <= 9; bx += 9) {
      ctx.beginPath(); ctx.moveTo(g.x + bx, gy + 2); ctx.lineTo(g.x + bx, gy + 12); ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- 镜头 token
  function drawTokens() {
    for (var id in tokens) {
      var t = tokens[id];
      var color = SHOT_COLORS[t.status] || '#8fa3b8';
      var x = t.x - TOKEN_W / 2, y = t.y - TOKEN_H / 2;
      // 胶片格：米白底 + 状态色描边 + 上下齿孔
      roundRect(x, y, TOKEN_W, TOKEN_H, 3);
      ctx.fillStyle = '#fffdf7';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.85;
      for (var hx = x + 3; hx < x + TOKEN_W - 2; hx += 6) {
        ctx.fillRect(hx, y + 1.5, 2.4, 2.4);
        ctx.fillRect(hx, y + TOKEN_H - 4, 2.4, 2.4);
      }
      ctx.globalAlpha = 1;
      // 标签
      ctx.font = '9px monospace';
      ctx.fillStyle = color;
      ctx.textAlign = 'center';
      ctx.fillText(t.label, t.x, t.y + TOKEN_H / 2 + 9);
      ctx.textAlign = 'left';
    }
  }

  // ---------------------------------------------------------------- 蓝图台与电表
  function drawBlueprintDesk(now) {
    var cx = DESK.x + DESK.w / 2, cy = DESK.y + DESK.h / 2;
    var glow = 0.5 + 0.5 * Math.sin(now / 900);
    // 台座
    roundRect(DESK.x, DESK.y, DESK.w, DESK.h, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = circuit ? '#2563eb' : 'rgba(37,99,235,' + (0.35 + 0.3 * glow) + ')';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(37,99,235,.35)';
    ctx.shadowBlur = circuit ? 22 : 10 + 10 * glow;
    ctx.stroke();
    ctx.shadowBlur = 0;
    // film.json 文档
    var px = cx - 34, py = cy - 40, pw = 68, ph = 84;
    ctx.fillStyle = '#e8e4d8';
    ctx.beginPath();
    ctx.moveTo(px, py); ctx.lineTo(px + pw - 14, py); ctx.lineTo(px + pw, py + 14);
    ctx.lineTo(px + pw, py + ph); ctx.lineTo(px, py + ph); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c9c4b4';
    ctx.beginPath();
    ctx.moveTo(px + pw - 14, py); ctx.lineTo(px + pw, py + 14); ctx.lineTo(px + pw - 14, py + 14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#3a3d46';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('film.json', cx, py + 24);
    ctx.strokeStyle = '#a8a494';
    ctx.lineWidth = 1;
    for (var i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(px + 8, py + 36 + i * 9); ctx.lineTo(px + pw - 8, py + 36 + i * 9); ctx.stroke();
    }
    drawIcon('bolt', px - 24, py - 2, 17, '#d97706');
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#2563eb';
    ctx.fillText('蓝图台 · IR 单一事实源', cx, DESK.y + DESK.h - 10);
    ctx.textAlign = 'left';
  }

  function drawMeter(now) {
    var spent = factory ? factory.spent : 0;
    var cap = factory ? factory.cap : null;
    var frac = cap ? Math.min(1, spent / cap) : (spent > 0 ? 1 : 0);
    var sincePulse = now - meterPulseT;
    var pulsing = sincePulse < 900;
    var p = pulsing ? 1 - sincePulse / 900 : 0;

    roundRect(METER.x, METER.y, METER.w, METER.h, 10);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = pulsing ? 'rgba(217,119,6,' + (0.5 + 0.5 * p) + ')' : '#d8d2c2';
    ctx.lineWidth = pulsing ? 2.5 : 1.5;
    if (pulsing) { ctx.shadowColor = 'rgba(217,119,6,.5)'; ctx.shadowBlur = 14 * p; }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 电池柱
    var bx = METER.x + 38, by = METER.y + 34, bw = 34, bh = 66;
    ctx.strokeStyle = '#b8b2a2';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, bw, bh);
    ctx.fillStyle = '#b8b2a2';
    ctx.fillRect(bx + 10, by - 6, 14, 6);
    var fh = bh * frac;
    if (fh > 0) {
      var grad = ctx.createLinearGradient(0, by + bh, 0, by);
      grad.addColorStop(0, '#22c55e'); grad.addColorStop(0.7, '#d97706'); grad.addColorStop(1, '#dc2626');
      ctx.fillStyle = grad;
      ctx.fillRect(bx + 2, by + bh - fh + 2, bw - 4, Math.max(0, fh - 4));
    }
    ctx.font = 'bold 12px monospace';
    ctx.fillStyle = spent > 0 ? '#d97706' : '#9ca3af';
    ctx.textAlign = 'center';
    ctx.fillText('$' + spent.toFixed(2), METER.x + METER.w / 2, METER.y + 22);
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(cap ? '上限 $' + cap : '预算电表', METER.x + METER.w / 2, METER.y + METER.h - 12);
    ctx.textAlign = 'left';
  }

  // ---------------------------------------------------------------- 电路视图连线
  function drawCircuitLines(now, underlay) {
    var cx = DESK.x + DESK.w / 2, cy = DESK.y + DESK.h / 2;
    for (var id in ROOMS) {
      var c = roomCenter(id);
      var rel = null;
      if (circuit) {
        var isW = circuit.writes.indexOf(id) >= 0;
        var isR = circuit.reads.indexOf(id) >= 0;
        var isG = circuit.gates.indexOf(id) >= 0;
        if (isW) rel = 'write'; else if (isR) rel = 'read';
        if (isG) rel = (rel ? rel : 'gate');
      }
      if (underlay) {
        // 常态暗虚线（电路视图下非相关房间保持暗线）
        if (circuit && rel) continue;
        ctx.strokeStyle = circuit ? 'rgba(100,116,139,.10)' : 'rgba(100,116,139,.22)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 7]);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(c.x, c.y); ctx.stroke();
        ctx.setLineDash([]);
      } else if (circuit && rel) {
        // 高亮：写红 / 读绿 / 门金；读写双全画双线
        var colors = [];
        if (circuit.writes.indexOf(id) >= 0) colors.push('#dc2626');
        if (circuit.reads.indexOf(id) >= 0) colors.push('#16a34a');
        if (!colors.length && circuit.gates.indexOf(id) >= 0) colors.push('#b8860b');
        var n = colors.length;
        colors.forEach(function (col, i) {
          var off = n === 2 ? (i === 0 ? -4 : 4) : 0;
          var dx = c.x - cx, dy = c.y - cy;
          var len = Math.sqrt(dx * dx + dy * dy) || 1;
          var ox = -dy / len * off, oy = dx / len * off;
          ctx.strokeStyle = col;
          ctx.lineWidth = 2.4;
          ctx.shadowColor = col; ctx.shadowBlur = 8;
          ctx.setLineDash([10, 7]);
          ctx.lineDashOffset = -(now / 40) % 17;
          ctx.beginPath(); ctx.moveTo(cx + ox, cy + oy); ctx.lineTo(c.x + ox, c.y + oy); ctx.stroke();
          ctx.setLineDash([]);
          ctx.shadowBlur = 0;
        });
        if (circuit.gates.indexOf(id) >= 0 && colors.length) {
          // 门房间额外金色光圈
          ctx.strokeStyle = 'rgba(184,134,11,.85)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(c.x, c.y, 20 + 4 * Math.sin(now / 250), 0, Math.PI * 2); ctx.stroke();
        }
      }
    }
  }

  // ---------------------------------------------------------------- 动效
  function drawEffects(now) {
    effects.forEach(function (e) {
      var t = (now - e.t0) / e.dur; // 0..1
      if (t < 0 || t > 1) return;
      if (e.type === 'ring') {
        if (e.follow && tokens[e.follow]) { e.x = tokens[e.follow].x; e.y = tokens[e.follow].y; }
        var r = 8 + (e.r1 - 8) * easeOut(t);
        ctx.strokeStyle = hexA(e.color, 1 - t);
        ctx.lineWidth = 3 * (1 - t) + 0.5;
        ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, Math.PI * 2); ctx.stroke();
      } else if (e.type === 'float') {
        ctx.font = 'bold 17px monospace';
        ctx.fillStyle = hexA(e.color, 1 - t * t);
        ctx.textAlign = 'center';
        ctx.fillText(e.text, e.x, e.y - 34 * easeOut(t));
        ctx.textAlign = 'left';
      } else if (e.type === 'roomGlow') {
        var r2 = ROOMS[e.room];
        if (!r2) return;
        var alpha = 0.28 * Math.sin(Math.PI * Math.min(1, t * 1.2));
        roundRect(r2.x, r2.y, r2.w, r2.h, 10);
        ctx.fillStyle = hexA(e.color, Math.max(0, alpha));
        ctx.fill();
      } else if (e.type === 'burst') {
        // 金色粒子雨（deliver）
        var n = 26;
        for (var i = 0; i < n; i++) {
          var ang = (i / n) * Math.PI * 2 + (e.seed % 10);
          var dist = 20 + easeOut(t) * (60 + (i * 37 % 70));
          var px = e.x + Math.cos(ang) * dist;
          var py = e.y + Math.sin(ang) * dist * 0.6 - 20 * t;
          ctx.fillStyle = hexA('#eab308', (1 - t) * 0.9);
          ctx.fillRect(px - 1.6, py - 1.6, 3.2, 3.2);
        }
      }
    });
  }

  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  // #rrggbb → rgba 字符串
  function hexA(hex, a) {
    var r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + Math.max(0, Math.min(1, a)) + ')';
  }

  // ---------------------------------------------------------------- 导出
  return {
    init: init,
    setFactoryState: setFactoryState,
    flashEvent: flashEvent,
    setCircuit: setCircuit,
    fitView: fitView,
    KIND_COLORS: KIND_COLORS,
    SHOT_COLORS: SHOT_COLORS,
    kindColor: kindColor,
    ROOMS: ROOMS
  };
})();
