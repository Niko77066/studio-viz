// Node 冒烟：重建末态应与真实 film.json 的 tracked 字段收敛。
// 运行：node studio-viz/smoke.js
'use strict';
const DATA = require('./data.js');
const M = require('./model.js');

let failures = 0;
function check(name, cond, extra) {
  if (cond) { console.log('  ✓', name); }
  else { failures++; console.log('  ✗', name, extra ?? ''); }
}

for (const [slug, proj] of Object.entries(DATA.projects)) {
  console.log(`\n■ ${slug}（${proj.events.length} 事件）`);
  const run = M.buildRun(proj);
  const end = M.stateAt(run, proj.events.length - 1);

  check('末态 spent = ledger.costs 合计',
    Math.abs(end.spent - proj.events.filter(e => e.kind === 'cost').reduce((a, e) => a + (e.cost_usd || 0), 0)) < 1e-6,
    `spent=${end.spent}`);
  check('末态 ledger 计数正确',
    end.ledgerCounts.decisions === proj.events.filter(e => e.kind === 'decision').length &&
    end.ledgerCounts.costs === proj.events.filter(e => e.kind === 'cost').length,
    JSON.stringify(end.ledgerCounts));
  if (proj.status_final === 'delivered') {
    check('末态 meta.status = delivered', end.ir.meta.status === 'delivered', end.ir.meta.status);
  } else {
    check(`末态 meta.status = ${proj.status_final}`, end.ir.meta.status === proj.status_final, end.ir.meta.status);
  }
  // shots 状态分布收敛
  const want = {};
  for (const s of proj.shots) want[s.status] = (want[s.status] || 0) + 1;
  const got = {};
  for (const s of proj.shots) {
    const st = end.shotStatus[s.id] ?? 'planned';
    got[st] = (got[st] || 0) + 1;
  }
  check('shots 状态分布收敛', JSON.stringify(want) === JSON.stringify(got),
    `want ${JSON.stringify(want)} got ${JSON.stringify(got)}`);
  // 每个事件都有 diff（stage-enter/decision/cost 等全部带 patch）
  const noDiff = run.steps.filter(s => s.diffs.length === 0).length;
  check('每个事件都产生字段级 diff', noDiff === 0, `${noDiff} 个事件无 diff`);
  // 门→字段映射非空
  check('gate_field_map 可用', Object.keys(DATA.gate_field_map).length >= 10);
}

// shotZone 逻辑抽查（china：qc_pass 镜头应落在 compose 区）
{
  const proj = DATA.projects['china-h1-2026-econ'];
  const run = M.buildRun(proj);
  const end = M.stateAt(run, proj.events.length - 1);
  const s = proj.shots.find(x => x.status === 'qc_pass');
  if (s) check('china qc_pass 镜头区位 = compose', M.shotZone(s, end.shotStatus, end.stageStatus) === 'compose');
}

console.log(failures === 0 ? '\n全部通过' : `\n${failures} 项失败`);
process.exit(failures === 0 ? 0 : 1);
