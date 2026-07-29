#!/usr/bin/env python3
"""Kuleshov 制片厂 · 数据抽取器

扫描 projects/*/ 的真实生产数据（film.json / capabilities.json / evidence/），
重建带字段级 diff 的事件流，并静态扫描 film-ir 的 gates.py 抽取 field→gate 映射，
全部写入 studio-viz/data.js（window.KULESHOV_DATA，file:// 可直接打开）。

用法：
    python3 studio-viz/extract.py              # 生成 data.js
    python3 studio-viz/extract.py --check-dict # 校验 dictionary.js 字段覆盖

只读仓库数据，不修改任何现有文件。纯 stdlib。
"""
from __future__ import annotations

import json
import re
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROJECTS = ROOT / "projects"
GATES_PY = ROOT / "film-ir" / "src" / "film_ir" / "gates.py"
MODELS_PY = ROOT / "film-ir" / "src" / "film_ir" / "models.py"
STYLES = ROOT / "styles"
OUT = Path(__file__).resolve().parent / "data.js"

# 管线 canonical 顺序（hero_frames 是 script 后的 G2 门；render 归入 review 前的机器位）
STAGE_ORDER = [
    "brief", "research", "script", "hero_frames", "audio",
    "storyboard", "anchors", "motion", "compose", "render", "review", "deliver",
]
STAGE_IDX = {s: i for i, s in enumerate(STAGE_ORDER)}


def stage_idx(stage: str) -> int:
    """排序用阶段序；复合值（如 motion/compose）取已知部分的最大序。"""
    if stage in STAGE_IDX:
        return STAGE_IDX[stage]
    parts = [STAGE_IDX[p] for p in re.split(r"[/|,]", stage or "") if p in STAGE_IDX]
    return max(parts) if parts else 99

# 事件类型在同一 (date, stage) 内的先后
KIND_ORDER = {
    "stage-enter": 0, "decision": 1, "gen": 2, "qc": 3, "cost": 4,
    "gate": 5, "judge": 6, "render": 7, "deliver": 8,
}

# 各阶段的产物文件探测点（path 相对项目目录；dir=True 列目录内容）
ARTIFACT_PROBES = {
    "brief": ["brief.md", "routing.json", "capabilities.json"],
    "research": ["research.md"],
    "script": ["script.md"],
    "hero_frames": ["anchors/hero", "evidence/judge-pack-hero"],
    "audio": ["audio/voiceover.wav", "audio/timeline_fa.json", "audio/sections.json", "audio/narration.txt"],
    "storyboard": ["storyboard.md", "footage/manifest.json"],
    "anchors": ["anchors"],
    "motion": ["shots"],
    "compose": ["compose/index.html", "compose/package.json"],
    "render": ["out/final.mp4", "out/final.vtt"],
    "review": ["review.md", "evidence/render-metrics.json", "evidence/judge-pack"],
    "deliver": ["out/COSTS.md", "out/RUNLOG.md", "out/publish"],
}


def load_json(p: Path):
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except Exception:
        return None


def day(dt: str | None) -> str:
    """ISO 日期/时间 → 天粒度日期串（ledger 只有天粒度，对齐排序键）。"""
    if not dt:
        return "9999-99-99"
    return str(dt)[:10]


def short(text: str | None, n: int = 42) -> str:
    t = (text or "").strip().replace("\n", " ")
    return t if len(t) <= n else t[: n - 1] + "…"


# ---------------------------------------------------------------- events

def build_events(slug: str, proj: Path, ir: dict) -> list[dict]:
    events: list[dict] = []
    ledger = ir.get("ledger", {})
    shots_by_id = {s["id"]: s for s in ir.get("shots", [])}

    for d in ledger.get("decisions", []):
        events.append({
            "date": day(d.get("date")), "stage": d.get("stage") or "brief",
            "kind": "decision", "id": d.get("id", ""),
            "title": short(d.get("decision")),
            "detail": (d.get("decision") or "") + (("\n\n为什么：" + d["why"]) if d.get("why") else ""),
            "patches": [{"p": "ledger.decisions", "push": d.get("id", "")}],
        })

    for g in ledger.get("gates", []):
        result = g.get("result") or ""
        low = result.lower()
        verdict = "fail" if re.search(r"fail|不通过|拦截|violation|error(?!.*0 error)", low) else (
            "pass" if re.search(r"pass|ready|通过|0 error|全绿", low) else "info")
        events.append({
            "date": day(g.get("date")), "stage": g.get("stage") or "review",
            "kind": "gate", "id": g.get("id", ""),
            "title": f"门 · {g.get('check', '?')}",
            "detail": result + (f"\n\n证据：{g['evidence']}" if g.get("evidence") else ""),
            "verdict": verdict,
            "patches": [{"p": "ledger.gates", "push": g.get("id", "")}],
        })

    for c in ledger.get("costs", []):
        usd = c.get("cost_usd") or 0
        events.append({
            "date": day(c.get("date")), "stage": c.get("stage") or "motion",
            "kind": "cost", "id": c.get("id", ""),
            "title": f"花费 · {c.get('item', '?')} -${usd:.2f}",
            "detail": f"模型：{c.get('model', '?')}\n{c.get('note', '')}".strip(),
            "cost_usd": usd,
            "patches": [{"p": "meta.budget.spent_usd", "add": usd},
                        {"p": "ledger.costs", "push": c.get("id", "")}],
        })

    # TTS 配音生成
    vo = (ir.get("audio") or {}).get("voiceover") or {}
    vog = vo.get("gen") or {}
    if vog.get("date") or vog.get("model"):
        events.append({
            "date": day(vog.get("date")), "stage": "audio", "kind": "gen", "id": "gen-voiceover",
            "title": "生成 · TTS 配音（全片时钟）",
            "detail": f"模型：{vog.get('model', '?')}\n{vog.get('note') or ''}".strip(),
            "patches": [{"p": "audio.voiceover.gen.model", "v": vog.get("model", "")}],
        })
    tl = (ir.get("audio") or {}).get("timeline") or {}
    if tl.get("duration_s"):
        events.append({
            "date": day(vog.get("date")), "stage": "audio", "kind": "gen", "id": "gen-timeline",
            "title": f"强制对齐时间轴 · {tl.get('duration_s')}s / {len(tl.get('sections') or [])} 节 / {tl.get('words_count')} 字",
            "detail": f"来源：{tl.get('source', '?')}；文件 {tl.get('file', '?')}。此后所有视觉区间绑定真实时间戳。",
            "patches": [{"p": "audio.timeline.duration_s", "v": tl.get("duration_s")}],
        })

    # 锚点生成
    for a in ir.get("anchors", []):
        ag = a.get("gen") or {}
        if ag.get("date") or ag.get("model"):
            events.append({
                "date": day(ag.get("date")), "stage": "anchors", "kind": "gen",
                "id": f"gen-{a['id']}",
                "title": f"生成锚点 · {a['id']}",
                "detail": f"意图：{a.get('intent', '')}\n模型：{ag.get('model', '?')}".strip(),
                "patches": [{"p": f"anchors[{a['id']}].status", "v": a.get("status", "generated")}],
            })

    # 镜头生成 + QC（无 gen 留痕/无日期的镜头也入账，日期随后回填；QC 无独立时间戳紧随 gen，均属已知近似）
    for s in ir.get("shots", []):
        g = s.get("gen") or {}
        st = s.get("status", "planned")
        sid = s["id"]
        if st != "planned":
            verb = "检索素材" if st == "sourced" else "生成镜头"
            events.append({
                "date": day(g.get("date")), "stage": "motion", "kind": "gen", "id": f"gen-{sid}",
                "title": f"{verb} · {sid}（{s.get('source', {}).get('provider', '?')}）",
                "detail": (f"意图：{s.get('intent', '')}\n模型：{g.get('model') or '（无留痕）'}"
                           + (f"\n耗时 {g.get('wallclock_s')}s" if g.get("wallclock_s") else "")
                           + (f" / 成本 ${g.get('cost_usd')}" if g.get("cost_usd") else "")),
                "shot_ids": [sid],
                "patches": [{"p": f"shots[{sid}].status", "v": "sourced" if st == "sourced" else "generated"}],
            })
        if st in ("qc_pass", "qc_fail"):
            qc = s.get("qc") or {}
            events.append({
                "date": day(g.get("date")), "stage": "motion", "kind": "qc", "id": f"qc-{sid}",
                "title": f"QC {'通过' if st == 'qc_pass' else '不通过'} · {sid}",
                "detail": (qc.get("technical") or "") + (("\n" + qc["semantic"]) if qc.get("semantic") else ""),
                "shot_ids": [sid], "verdict": "pass" if st == "qc_pass" else "fail",
                "patches": [{"p": f"shots[{sid}].status", "v": st}],
            })
        if st == "redo":
            events.append({
                "date": day(g.get("date")), "stage": "motion", "kind": "qc", "id": f"redo-{sid}",
                "title": f"定点重做 · {sid}", "detail": "单镜回炉，不整片返工。",
                "shot_ids": [sid], "verdict": "fail",
                "patches": [{"p": f"shots[{sid}].status", "v": "redo"}],
            })

    # G2 隔离评委（evidence/judge-pack*/judge-report-*.json）
    judge_events: list[dict] = []
    for pack in sorted((proj / "evidence").glob("judge-pack*")) if (proj / "evidence").is_dir() else []:
        for rep in sorted(pack.glob("judge-report-*.json")):
            r = load_json(rep)
            if not r:
                continue
            m = re.match(r"judge-report-(.+)\.json", rep.name)
            node = m.group(1) if m else rep.stem
            stage = "hero_frames" if "hero" in node else ("audio" if node == "audio" else "review")
            verdict = str(r.get("verdict", ""))
            vlow = verdict.lower()
            vv = "fail" if re.search(r"fail|不通过|reject|redo", vlow) else (
                "pass" if re.search(r"pass|通过|ship", vlow) else "info")
            overall = r.get("overall")
            score_txt = f"{overall} 分 · " if overall is not None else ""
            judge_events.append({
                "date": day(r.get("generated_at") or r.get("date")), "stage": stage,
                "kind": "judge", "id": f"judge-{node}",
                "title": f"G2 评委 · {node} · {score_txt}{verdict}",
                "detail": (f"{r.get('one_line', '')}\n\n反模式命中："
                           + "；".join(r.get("antipatterns") or ["无"])),
                "verdict": vv, "overall": overall, "scores": r.get("scores"),
                "patches": [{"p": "ledger.gates", "push": f"judge-{node}"}],
            })

    # 终渲实测
    rm = load_json(proj / "evidence" / "render-metrics.json")
    if rm:
        events.append({
            "date": day(rm.get("generated_at")), "stage": "review", "kind": "render",
            "id": "render-metrics",
            "title": f"终渲反测 · 响度 {rm.get('loudness_i_lufs')} LUFS",
            "detail": json.dumps({k: rm.get(k) for k in ("video", "static", "providers_declared_share")}, ensure_ascii=False, indent=1),
            "patches": [{"p": "evidence.render_metrics", "v": "render-metrics.json"}],
        })

    # 无时间字段的事件（judge-report、无 gen 留痕的镜头）回填为同阶段其他事件的最大日期
    events.extend(judge_events)
    stage_max: dict[str, str] = {}
    for e in events:
        if e["date"] != "9999-99-99":
            stage_max[e["stage"]] = max(stage_max.get(e["stage"], ""), e["date"])
    global_max = max(stage_max.values()) if stage_max else "9999-99-99"
    for e in events:
        if e["date"] == "9999-99-99":
            e["date"] = stage_max.get(e["stage"], global_max)

    # 排序：(date, 阶段序, 事件类型序, id)
    def key(e):
        return (e["date"], stage_idx(e["stage"]), KIND_ORDER.get(e["kind"], 50), e["id"])

    events.sort(key=key)

    # 插入 stage-enter：仅当某阶段首个事件出现、且阶段序单调前进时才插入
    # （避免 review 期一条 stage=deliver 的决策伪造"进入交付"；deliver 只由 delivered 终态事件进入）
    with_enter: list[dict] = []
    seen: set[str] = set()
    max_idx = -1
    for e in events:
        st = e["stage"]
        if st in STAGE_IDX and st not in seen and STAGE_IDX[st] > max_idx and st != "deliver":
            seen.add(st)
            max_idx = STAGE_IDX[st]
            with_enter.append({
                "date": e["date"], "stage": st, "kind": "stage-enter", "id": f"enter-{st}",
                "title": f"进入阶段 · {st}", "detail": "",
                "patches": [{"p": "meta.status", "v": st}],
            })
        with_enter.append(e)

    # delivered 终态
    if ir.get("meta", {}).get("status") == "delivered":
        last_date = with_enter[-1]["date"] if with_enter else "9999-99-99"
        with_enter.append({
            "date": last_date, "stage": "deliver", "kind": "deliver", "id": "delivered",
            "title": "交付 · final.mp4 + final.vtt + film.json + review.md",
            "detail": "零未决合同违约，一片一提交。",
            "patches": [{"p": "meta.status", "v": "delivered"}],
        })

    for i, e in enumerate(with_enter):
        e["seq"] = i
    return with_enter


# ---------------------------------------------------------------- static model

def probe_artifacts(proj: Path) -> dict:
    out: dict[str, list[dict]] = {}
    for stage, probes in ARTIFACT_PROBES.items():
        items = []
        for rel in probes:
            p = proj / rel
            if p.is_dir():
                files = sorted(x.name for x in p.iterdir() if x.is_file())
                items.append({"path": rel + "/", "exists": bool(files), "files": files[:24]})
            else:
                items.append({"path": rel, "exists": p.exists()})
        out[stage] = items
    return out


def build_project(slug: str, proj: Path) -> dict | None:
    ir = load_json(proj / "film.json")
    if not ir:
        return None
    meta = ir.get("meta", {})
    audio = ir.get("audio") or {}
    tl = audio.get("timeline") or {}
    shots = [{
        "id": s["id"], "t": s.get("t"), "intent": s.get("intent", ""),
        "provider": (s.get("source") or {}).get("provider", "?"),
        "framing": s.get("framing"), "motion": s.get("motion"),
        "static_class": s.get("static_class"), "status": s.get("status", "planned"),
        "group_ref": s.get("group_ref"), "anchor_refs": s.get("anchor_refs") or [],
        "voice_ref": s.get("voice_ref"),
        "gen": {k: (s.get("gen") or {}).get(k) for k in
                ("model", "date", "cost_usd", "file", "wallclock_s", "duration_actual_s", "seed", "request_id")},
        "qc": bool(s.get("qc")),
    } for s in ir.get("shots", [])]
    return {
        "slug": slug,
        "title": meta.get("title") or meta.get("title_display") or slug,
        "style_pack": meta.get("style_pack"), "aspect": meta.get("aspect"),
        "format": meta.get("format"), "status_final": meta.get("status"),
        "commitment": meta.get("commitment"),
        "budget": meta.get("budget") or {},
        "capabilities": load_json(proj / "capabilities.json"),
        "audio": {"duration_s": tl.get("duration_s"), "sections": len(tl.get("sections") or []),
                  "words_count": tl.get("words_count"),
                  "voiceover_model": ((audio.get("voiceover") or {}).get("gen") or {}).get("model")},
        "shots": shots,
        "shot_groups": ir.get("shot_groups") or [],
        "anchors": [{"id": a["id"], "intent": a.get("intent", ""), "status": a.get("status"),
                     "used_by": a.get("used_by") or []} for a in ir.get("anchors", [])],
        "overlays": ir.get("overlays") or [],
        "edit": ir.get("edit") or {},
        "artifacts": probe_artifacts(proj),
        "events": build_events(slug, proj, ir),
    }


# ---------------------------------------------------------------- gates.py 静态扫描

def scan_gates() -> dict:
    """从 gates.py 抽取 gate 名 → 它可能打标的字段路径前缀（field→gate 影响图的代码证据）。"""
    src = GATES_PY.read_text(encoding="utf-8")
    gate_map: dict[str, set[str]] = {}
    # 按函数切分
    for m in re.finditer(r"def (\w+)\(ir[^)]*\)[^:]*:(.*?)(?=\ndef |\Z)", src, re.S):
        body = m.group(2)
        for call in re.finditer(r'_e(?:rr|arn)\(\s*"([^"]+)"\s*,\s*f?"([^"]*)"', body):
            gate, path = call.group(1), call.group(2)
            # 规整路径：先去 f-string 插值 {s.id}，再 shots[s03].t → shots[].t
            path = re.sub(r"\{[^}]*\}", "", path)
            path = re.sub(r"\[[^\]]*\]", "[]", path)
            if path:
                gate_map.setdefault(gate, set()).add(path)
    # contract 门里 _eff 读取的合同键
    for m in re.finditer(r'_eff\(\s*\w+\s*,\s*"([^"]+)"', src):
        gate_map.setdefault("style.contract.*", set()).add("contract." + m.group(1))
    return {g: sorted(ps) for g, ps in sorted(gate_map.items())}


# ---------------------------------------------------------------- dictionary 覆盖校验

def schema_fields() -> set[str]:
    """正则走查 models.py：类名 → 字段名集合，展开为点路径（一层嵌套）。"""
    src = MODELS_PY.read_text(encoding="utf-8")
    fields: set[str] = set()
    class_fields: dict[str, list[str]] = {}
    for m in re.finditer(r"class (\w+)\(IRModel\):(.*?)(?=\nclass |\Z)", src, re.S):
        name, body = m.group(1), m.group(2)
        fs = re.findall(r"^    (\w+):\s*", body, re.M)
        class_fields[name] = fs
    root = class_fields.get("FilmIR", [])
    type_map = {"Meta": "meta", "Audio": "audio", "Edit": "edit", "Ledger": "ledger"}
    for f in root:
        fields.add(f)
    for cls, prefix in type_map.items():
        for f in class_fields.get(cls, []):
            fields.add(f"{prefix}.{f}")
    for cls, prefix in (("Shot", "shots[]"), ("Anchor", "anchors[]"),
                        ("ShotGroup", "shot_groups[]"), ("Overlay", "overlays[]"),
                        ("GenRecord", "gen")):
        for f in class_fields.get(cls, []):
            fields.add(f"{prefix}.{f}")
    return fields


def check_dict() -> int:
    ns = {}
    dict_file = Path(__file__).resolve().parent / "dictionary.js"
    if not dict_file.exists():
        print("✗ dictionary.js 不存在")
        return 1
    text = dict_file.read_text(encoding="utf-8")
    m = re.search(r"(?:window\.)?KULESHOV_DICT\s*=\s*(\{.*?\});\s*(?:if\s*\(typeof|$)", text, re.S)
    if not m:
        print("✗ dictionary.js 里找不到 KULESHOV_DICT 对象")
        return 1
    data = json.loads(m.group(1))
    have = set(data.get("fields", {}))
    # 通配：以 ".*" 结尾的条目覆盖同前缀家族（如 gen.* 覆盖 gen.model 等）
    have_wc = {h[:-2] for h in have if h.endswith(".*")}
    missing = sorted(f for f in schema_fields()
                     if f not in have
                     and not any(f.startswith(w + ".") or f == w for w in have_wc))
    if missing:
        print(f"✗ 辞典缺 {len(missing)} 个字段：")
        for f in missing:
            print("   -", f)
        return 1
    print(f"✓ 辞典覆盖全部 {len(schema_fields())} 个 schema 字段")
    return 0


# ---------------------------------------------------------------- main

def main() -> int:
    if "--check-dict" in sys.argv:
        return check_dict()

    projects: dict[str, dict] = {}
    for proj in sorted(PROJECTS.iterdir()):
        if not proj.is_dir() or proj.name.startswith("_"):
            continue
        built = build_project(proj.name, proj)
        if built:
            projects[proj.name] = built
            print(f"  {proj.name}: {len(built['events'])} 事件, "
                  f"{len(built['shots'])} 镜头, 终态 {built['status_final']}")

    payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "stage_order": STAGE_ORDER,
        "gate_field_map": scan_gates(),
        "projects": projects,
    }
    js = ("// 由 studio-viz/extract.py 生成，请勿手改；重新生成：python3 studio-viz/extract.py\n"
          "var KULESHOV_DATA = " + json.dumps(payload, ensure_ascii=False) + ";\n"
          "if (typeof window !== 'undefined') { window.KULESHOV_DATA = KULESHOV_DATA; }\n"
          "if (typeof module !== 'undefined') { module.exports = KULESHOV_DATA; }\n")
    OUT.write_text(js, encoding="utf-8")
    total = sum(len(p["events"]) for p in projects.values())
    print(f"✓ {OUT.name}: {len(projects)} 个项目, 共 {total} 个事件, "
          f"{len(payload['gate_field_map'])} 个门的字段映射")
    return 0


if __name__ == "__main__":
    sys.exit(main())
