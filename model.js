// Kuleshov 制片厂 · 纯逻辑核（无 DOM，浏览器 / Node 双栖）
// 职责：十阶段配方定义、事件流 → 任意第 k 步的全厂状态重建（IR-lite + 字段级 diff）。
var KULESHOV_MODEL = (function () {
  'use strict';

  // ---------------------------------------------------------------- 十阶段配方（SOP 卡 + 机器皮肤）
  // 依据 .claude/skills/produce/SKILL.md 与 CLAUDE.md；rework = 失败回炉路径。
  var STAGES = [
    {
      id: 'brief', cn: '制片办公室', icon: 'case', machine: '制片办公桌',
      recipe: { inputs: ['选题 / brief 文本'], outputs: ['brief.md', 'film.json 骨架', 'routing.json', 'capabilities.json'] },
      tools: ['route-style.py', 'preflight.sh'],
      gates: ['capabilities preflight', 'refs（起步即开）', 'budget_guard（起步即开）'],
      rework: '选题/风格包重来：改 routing.json 特征重跑 route-style.py，结果原样进 ledger.decisions',
      sop: 'EP 立项：把选题变成片型承诺（commitment）与预算上限，跑风格三层路由选包，preflight 摸清 provider 能力。此后一切花钱动作都以这间办公室写下的 IR 条目为前提。'
    },
    {
      id: 'research', cn: '资料室', icon: 'archive', machine: '档案柜阵列',
      recipe: { inputs: ['brief.md'], outputs: ['research.md（F01… 带源事实）'] },
      tools: ['WebSearch / 用户材料'],
      gates: ['事实可回链（每条事实带 source URL + 抓取日期）'],
      rework: '事实存疑 → 回炉补查；宁可少说，不拿未核实信息换密度',
      sop: '调研：5–10 条编号事实（F01…），每条带来源 URL。剧本里的每个事实主张都要能回链到这里。'
    },
    {
      id: 'script', cn: '编剧室', icon: 'pen', machine: '打字机阵列',
      recipe: { inputs: ['research.md', 'narration-voice.md 知识包'], outputs: ['script.md（ narration + 表演指令 + 视觉提示 + 事实回链）'] },
      tools: ['字数硬预算自查（~220–260 字/60s 中文）'],
      gates: ['narration 五步自查（记 ledger.gates）'],
      rework: '叙事链断裂 → 重写 But/Therefore 链；字数超限 → 砍内容不撑时长',
      sop: '剧本：But/Therefore 叙事链，分节写 narration、TTS 表演指令、视觉提示与 F01 回链。'
    },
    {
      id: 'hero_frames', cn: '试镜评审间', icon: 'frame', machine: '试镜灯箱 ×3',
      recipe: { inputs: ['script.md', 'Golden 样片基准'], outputs: ['anchors/hero/ 三张关键帧', 'judge-pack-hero/ 评分'] },
      tools: ['judge/build_evidence_pack.py', 'judge/judge.py --node hero_frames'],
      gates: ['G2 品味门（无条件执行）：钩子女 / 核心隐喻 / 结尾三帧对照 Golden'],
      rework: '不过 → 禁止进入 storyboard，重做 hero frames 直到过',
      sop: '全片品味的第一次机器+评委裁决：用真实工艺做三张关键帧，隔离评委对照 Golden 打分。'
    },
    {
      id: 'audio', cn: '录音棚', icon: 'mic', machine: '调音台',
      recipe: { inputs: ['script.md'], outputs: ['audio/voiceover.wav', 'audio/timeline_fa.json（逐字时间戳）', 'audio/sections.json'] },
      tools: ['MiniMax TTS', 'wav2vec2-zh 强制对齐', 'minimax-voice-ecapa.py（声纹门）'],
      gates: ['G1：重转写准确率 ≥ 95%', 'timeline.commitment（总长 ± 公差）'],
      rework: '声纹不符或重转写不达标 → 重录该节；timeline 定稿后改它必须走 revision',
      sop: '音频是全片时钟：先出真实配音与逐字时间轴，此后所有视觉区间绑定真实时间戳，禁止按字数估时。'
    },
    {
      id: 'storyboard', cn: '分镜台', icon: 'clapper', machine: '分镜绘图台',
      recipe: { inputs: ['audio/timeline_fa.json', '风格合同 contract.json', '来源路由表'], outputs: ['film.json shots[]/shot_groups[]/overlays[]/edit', 'storyboard.md'] },
      tools: ['kuleshov-ir validate（style.contract.plan 零 error）'],
      gates: ['分镜 8–9 项自查', 'timeline.coverage', 'groups.arithmetic', 'slides.risk', 'framing.repeat(warn)', 'motion_word(warn)'],
      rework: '合同预检不过 → 只许在 amend 带宽内调 meta.contract_amendments，不许改合同放行',
      sop: '把剧本翻译成镜头计划：每镜 intent/framing/motion/provider/锚点引用，全片时间区间无缝覆盖音频时钟。通过此门才允许花钱（先写 IR 再花钱）。'
    },
    {
      id: 'anchors', cn: '道具间', icon: 'box', machine: '锚点制作台',
      recipe: { inputs: ['需要一致性的镜头（角色/风格帧/关键帧）'], outputs: ['anchors/ 资产 + CDN URL', 'anchors[] 状态机推进'] },
      tools: ['gpt-image.py', 'oss-upload.sh'],
      gates: ['N-of-1 候选选拔（G2 或评分细则）'],
      rework: '候选全废 → 改 prompt/参考重出；角色一致性在便宜的图像阶段解决',
      sop: '为 AI 视频/图片动效镜头制备一致性锚点：角色设定图、风格帧、首尾帧。'
    },
    {
      id: 'motion', cn: '摄影棚', icon: 'camera', machine: 'Stage 1 摄影棚',
      recipe: { inputs: ['shot_groups[] + 锚点', 'seedance/avatar/footage 合同'], outputs: ['shots/*.mp4', '逐镜 gen 留痕 + qc'] },
      tools: ['seedance.py', 'gpt-image.py', 'clip-qa.py', 'clip-batch-sheets.py', 'broll-profile.py'],
      gates: ['逐镜 QC（规格/死尾/抽帧目检）', 'baked.evidence'],
      rework: 'qc_fail → 单镜 redo（改 prompt/锚点/路由重跑最小单元），禁止整片返工',
      sop: '把分镜变成真实镜头素材：AI 生成、数字人、检索素材按意图平权路由，逐镜留痕（模型/prompt/seed/成本/耗时）。'
    },
    {
      id: 'compose', cn: '剪辑室', icon: 'film', machine: '剪辑台多屏',
      recipe: { inputs: ['全量 IR + shots/*.mp4', 'compose-contract.md'], outputs: ['compose/（HTML/CSS/JS + GSAP + woff2）', 'out/final.vtt'] },
      tools: ['make-vtt.py', 'kuleshov-lint.py ①–⑦', 'npx hyperframes check'],
      gates: ['kuleshov-lint（字体/时间词/底板/标点/GSAP/字幕外挂）', 'edit.transitions ≤4', 'style.contract.compose'],
      rework: 'lint 报错 → 改 compose 不过禁渲染；字幕只做 sidecar 不烧录',
      sop: 'IR 翻译成 HyperFrames 合成：烘焙镜头按 t 挂载，统一 LUT+颗粒，字幕外挂 sidecar。'
    },
    {
      id: 'render', cn: '渲染机房', icon: 'server', machine: '服务器机架',
      recipe: { inputs: ['compose/ tar.gz', 'hyperframes 版本 pin'], outputs: ['out/final.mp4'] },
      tools: ['render-remote.sh（RENDER_URL）/ hyperframes render --docker'],
      gates: ['版本 pin 是渲染证据，delivered/review 项目不许 bump（铁律 11）'],
      rework: '503 busy 退避重试；422 = 合成失败回剪辑室',
      sop: '远端/本地渲染农场：打包 compose 上传，同一渲染核心出成片。'
    },
    {
      id: 'review', cn: '放映厅', icon: 'screen', machine: '银幕 + 评委席',
      recipe: { inputs: ['out/final.mp4', 'film.json'], outputs: ['review.md', 'evidence/render-metrics.json', 'judge-report-final-*.json'] },
      tools: ['measure-render.py', 'kuleshov-lint.py', 'ffprobe/blackdetect/响度', 'judge/judge.py --node final'],
      gates: ['L0 仪器（黑帧/冻结/响度 −14 LUFS/重转写）', 'style.contract.render（实测复验）', 'G2 终评 D1–D9'],
      rework: '不过 → 回责任阶段定点手术；止损上限后带 DEBT/contract_violation 停在 review，禁止伪装 delivered',
      sop: '交付前验片：机器验事实，隔离评委验观感（只看证据包，不读创作理由）。'
    },
    {
      id: 'deliver', cn: '发行部', icon: 'flag', machine: '红毯出口',
      recipe: { inputs: ['final.mp4 + final.vtt + film.json + review.md + 成本总结'], outputs: ['out/ 交付包', '一片一提交'] },
      tools: ['git commit（宿主）'],
      gates: ['零未决合同违约才许置 delivered'],
      rework: '有违约 → 回放映厅挂 contract_violation，不出厂',
      sop: '封印交付：两件成片（mp4+vtt）+ IR + 证据，成本与决策全留痕。'
    }
  ];
  var STAGE_BY_ID = {};
  STAGES.forEach(function (s) { STAGE_BY_ID[s.id] = s; });

  // 蓝图台电路视图：每阶段读/写 film.json 的字段（高亮用；释义细节在 dictionary.js）
  var STAGE_FIELD_MAP = {
    brief: { writes: ['meta.title', 'meta.commitment', 'meta.budget', 'meta.style_pack', 'meta.format', 'meta.aspect', 'ledger.decisions', 'ledger.gates'], reads: [] },
    research: { writes: ['ledger.decisions'], reads: ['meta.commitment'] },
    script: { writes: ['ledger.gates'], reads: ['meta.style_pack', 'meta.commitment'] },
    hero_frames: { writes: ['anchors[]', 'ledger.gates', 'ledger.costs'], reads: ['meta.style_pack'] },
    audio: { writes: ['audio.voiceover', 'audio.timeline', 'audio.music', 'ledger.costs', 'ledger.gates'], reads: ['meta.commitment'] },
    storyboard: { writes: ['shots[]', 'shot_groups[]', 'overlays[]', 'edit', 'meta.contract_amendments'], reads: ['audio.timeline', 'meta.style_pack', 'capabilities'] },
    anchors: { writes: ['anchors[]', 'ledger.costs', 'ledger.decisions'], reads: ['shots[].anchor_refs'] },
    motion: { writes: ['shots[].gen', 'shots[].status', 'shots[].qc', 'ledger.costs'], reads: ['shot_groups[]', 'anchors[]', 'shots[]'] },
    compose: { writes: ['edit', 'ledger.decisions'], reads: ['shots[]', 'audio.timeline', 'overlays[]', 'edit'] },
    render: { writes: ['ledger.decisions'], reads: ['compose/*'] },
    review: { writes: ['ledger.gates', 'shots[].qc', 'evidence'], reads: ['全部 IR', 'evidence/render-metrics.json'] },
    deliver: { writes: ['meta.status'], reads: ['ledger.*'] }
  };

  // ---------------------------------------------------------------- 路径求值（patch 词汇刻意小）
  // 支持：meta.status / meta.budget.spent_usd / audio.* / evidence.* /
  //       shots[s03].status / anchors[a01].status / ledger.decisions|gates|costs
  function parsePath(p) {
    var m = p.match(/^(\w+)\[([^\]]+)\]\.(\w+)$/);
    if (m) return { coll: m[1], id: m[2], key: m[3] };
    return { dotted: p.split('.') };
  }

  function ensure(ir, p) {
    // 按需建容器：shots/anchors 用 id 映射
    var seg = parsePath(p);
    if (seg.coll) {
      if (!ir[seg.coll]) ir[seg.coll] = {};
      if (!ir[seg.coll][seg.id]) ir[seg.coll][seg.id] = {};
      return ir[seg.coll][seg.id];
    }
    var node = ir;
    for (var i = 0; i < seg.dotted.length - 1; i++) {
      if (node[seg.dotted[i]] == null) node[seg.dotted[i]] = {};
      node = node[seg.dotted[i]];
    }
    return node;
  }

  function valueAt(ir, p) {
    var seg = parsePath(p);
    if (seg.coll) {
      var c = (ir[seg.coll] || {})[seg.id];
      return c ? c[seg.key] : undefined;
    }
    var node = ir;
    for (var i = 0; i < seg.dotted.length; i++) {
      if (node == null) return undefined;
      node = node[seg.dotted[i]];
    }
    return node;
  }

  // 应用单个 patch，返回 diff 描述 {path, from, to}
  function applyPatch(ir, patch) {
    var p = patch.p, from, to;
    if (patch.push !== undefined) {
      var arr = valueAt(ir, p);
      if (!Array.isArray(arr)) {
        // 建数组
        var seg = parsePath(p);
        var node = ensure(ir, p + '._'); // 触发父链创建
        node = ir;
        var parts = p.split('.');
        for (var i = 0; i < parts.length - 1; i++) node = node[parts[i]];
        node[parts[parts.length - 1]] = [];
        arr = node[parts[parts.length - 1]];
      }
      from = arr.length + ' 条';
      arr.push(patch.push);
      to = arr.length + ' 条';
      return { path: p, from: from, to: to, pushed: patch.push };
    }
    var parent = ensure(ir, p);
    var key = parsePath(p).coll ? parsePath(p).key : p.split('.').pop();
    from = parent[key];
    if (patch.add !== undefined) {
      to = Math.round(((from || 0) + patch.add) * 10000) / 10000;
    } else {
      to = patch.v;
    }
    parent[key] = to;
    return { path: p, from: from === undefined ? '（空）' : from, to: to };
  }

  function emptyIR(project) {
    return {
      meta: { status: null, budget: { spent_usd: 0, cap_usd: (project.budget || {}).cap_usd } },
      audio: {}, shots: {}, anchors: {}, evidence: {},
      ledger: { decisions: [], gates: [], costs: [] }
    };
  }

  // ---------------------------------------------------------------- 状态重建
  // buildRun：走一遍事件流，缓存每步之后的累积状态（diff 在应用前取值）。
  function buildRun(project) {
    var events = project.events || [];
    var steps = new Array(events.length);
    var ir = emptyIR(project);
    var judges = [];
    var curStage = null;
    var entered = {};
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      var diffs = [];
      (e.patches || []).forEach(function (patch) {
        diffs.push(applyPatch(ir, patch));
      });
      if (e.kind === 'stage-enter') { curStage = e.stage; entered[e.stage] = true; }
      if (e.kind === 'judge') judges.push({ node: e.id.replace(/^judge-/, ''), overall: e.overall, verdict: e.verdict, stage: e.stage });
      var stageStatus = {};
      STAGES.forEach(function (s) {
        stageStatus[s.id] = entered[s.id] ? (s.id === curStage ? 'active' : 'done') : 'idle';
      });
      steps[i] = {
        idx: i,
        event: e,
        diffs: diffs,
        ir: JSON.parse(JSON.stringify(ir)),
        curStage: curStage,
        stageStatus: stageStatus,
        spent: ir.meta.budget.spent_usd,
        judges: judges.slice(),
        ledgerCounts: {
          decisions: ir.ledger.decisions.length,
          gates: ir.ledger.gates.length,
          costs: ir.ledger.costs.length
        },
        shotStatus: JSON.parse(JSON.stringify(
          Object.keys(ir.shots).reduce(function (acc, id) { acc[id] = ir.shots[id].status; return acc; }, {})
        ))
      };
    }
    return { project: project, steps: steps };
  }

  // 第 k 步的全厂状态；k=-1 为开工前
  function stateAt(run, k) {
    if (k < 0 || run.steps.length === 0) {
      var stageStatus = {};
      STAGES.forEach(function (s) { stageStatus[s.id] = 'idle'; });
      return {
        idx: -1, event: null, diffs: [], ir: emptyIR(run.project), curStage: null,
        stageStatus: stageStatus, spent: 0, judges: [],
        ledgerCounts: { decisions: 0, gates: 0, costs: 0 }, shotStatus: {}
      };
    }
    return run.steps[Math.min(k, run.steps.length - 1)];
  }

  // 镜头在厂区传送带上的逻辑区位（渲染层据此插值动画）
  function shotZone(shot, shotStatus, stageStatus) {
    var st = shotStatus[shot.id];
    if (!st) {
      // 未在事件流出现：storyboard 进入后以 planned 出现，否则不存在
      return stageStatus.storyboard && stageStatus.storyboard !== 'idle' ? 'storyboard' : null;
    }
    switch (st) {
      case 'planned': return 'storyboard';
      case 'generated': case 'sourced': return 'motion';
      case 'qc_pass': return 'compose';
      case 'qc_fail': case 'redo': return 'reject'; // 红色回炉带
      default: return 'motion';
    }
  }

  return {
    STAGES: STAGES, STAGE_BY_ID: STAGE_BY_ID, STAGE_FIELD_MAP: STAGE_FIELD_MAP,
    buildRun: buildRun, stateAt: stateAt, shotZone: shotZone, valueAt: valueAt
  };
})();
if (typeof module !== 'undefined') { module.exports = KULESHOV_MODEL; }
