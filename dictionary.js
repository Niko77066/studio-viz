// Kuleshov 字段辞典 —— studio-viz 的内容核心。
// 点击 UI 中任何字段名，回答四个问题：这是什么 → 做什么 → 谁写谁读 → 改它牵动什么。
// 释义以 film-ir/src/film_ir/models.py（schema）、gates.py（门）、DESIGN.md（设计理由）、
// .claude/skills/produce/SKILL.md（十阶段 SOP）、CLAUDE.md（铁律与宪法）为准。
// 格式契约：对象是合法 JSON（机器解析，注释只能写在对象外）。
// 覆盖校验：python3 studio-viz/extract.py --check-dict（新增 schema 字段必须同步补条目）。
var KULESHOV_DICT = {
  "fields": {
    "meta": {
      "cn": "元数据段",
      "what": "片子的档案卡：片名、片型、风格包、交付承诺、预算、工艺版本和当前进度全在这一个对象里。",
      "does": "管三类事：身份（title/slug/format/style_pack）、承诺与资源（commitment/aspect/budget）、流程状态（status/pipeline_version）。kuleshov-ir validate 按 meta.status 决定「验到哪一阶段为止」，风格合同按 meta.style_pack 加载，m0 降级执法按 meta.pipeline_version 判定。",
      "writes": "brief 阶段由 EP 建项目时写入（kuleshov-ir new / patch），此后各阶段按门控规则更新个别字段。",
      "reads": "kuleshov-ir validate（门套件范围）、film_ir.contract（合同加载）、EP 续跑与汇报、extract.py（studio-viz 事件流）。",
      "gates": [
        "schema",
        "budget",
        "style.contract.plan",
        "legacy.exemption"
      ],
      "constraints": "commitment.* / format / style_pack / aspect / pipeline_version / budget.cap_usd 是门控字段，改必须带 revision 走正式修订。",
      "impact": "meta 是全片闸门总开关：status 填错会让 validate 少跑门（等于静默跳检）；style_pack 指向无合同的包会让全部 style.contract.* 门静默跳过；pipeline_version 手写 m0 而没有 legacy_exemption 署名申报，会直接吃 legacy.exemption error（fail-closed 设计，两字符换不来免检）。"
    },
    "audio": {
      "cn": "音频段",
      "what": "全片的声音底座：旁白音轨（voiceover）、背景音乐（music）、强制对齐时间轴（timeline）三块。",
      "does": "铁律 3「音频是全片时钟」的数据形状。audio 阶段先把这条段定稿，此后一切视觉区间（shots[].t）都绑定 timeline 的真实时间戳，禁止按剧本字数估时。字幕、画面 cue、镜头挂载全部由 timeline 派生。",
      "writes": "audio 阶段：TTS 生成旁白（kuleshov-ir execute tts / MiniMax 客户端），强制对齐产出 timeline_fa.json 后回填。",
      "reads": "timeline.coverage / timeline.commitment / groups.arithmetic / style.contract.* 诸门、compose（镜头挂载与字幕）、make-vtt.py、extract.py。",
      "gates": [
        "timeline.commitment",
        "timeline.coverage",
        "style.contract.audio"
      ],
      "constraints": "分镜（shots[] 非空）落地后，audio.timeline 整体升格为门控字段——时钟不许静默改，改必须带 revision。",
      "impact": "timeline 一旦定稿就是全片的引力中心：改 duration_s 会连锁触发 coverage 对齐、承诺符合度、合同全部份额分母、镜头组算术的重算。先拍画面后配音的作法在这里没有数据形状——timeline 为空时 coverage 门直接不适用，等于时钟不存在。"
    },
    "anchors": {
      "cn": "锚点数组",
      "what": "全片的视觉一致性资产清单：角色表、产品图、风格帧、关键帧、数字人形象、logo、道具、截屏等。",
      "does": "锚点是「同一个角色/产品在 N 个镜头里长得一样」的解决机制：先在便宜的图像阶段把形象钉死（N 选 1 迭代也在这），视频生成时以 refs 喂给引擎。hero-frames 品味门的 3 张样帧也落在 anchors/hero/。",
      "writes": "anchors 阶段（SKILL ⑥）EP 按需产出；hero_frames 门（③b）产 hero 样帧；N 选 1 的选择与理由记 ledger.decisions。",
      "reads": "refs 门（shots[].anchor_refs 的解析目标）、shot 生成时的 refs 参数、合同 craft 条款（requires_anchor_refs）、gen.trace 门、G2 评委证据包。",
      "gates": [
        "refs",
        "gen.trace"
      ],
      "constraints": "id 全数组唯一；角色/产品类镜头必须挂锚点（seedance 通路与合同 craft 都有要求）。",
      "impact": "锚点是跨镜头一致性的物理凭据：删一个被引用的锚点，refs 门立刻 error；锚点没锁定就进 motion，角色变脸会在 review 被 G2 抓——牺牲顺序里「宁可重做一个镜头，也不放过角色变脸」说的就是这里欠的债。"
    },
    "shot_groups": {
      "cn": "镜头组数组",
      "what": "Seedance 通路的生成调度单元：把相邻几个镜头打包成一次生成（≤15 秒、≤5 镜），并声明组与组之间怎么接缝。",
      "does": "Seedance 单次生成上限 15 秒，长片必须分段；分组不只是技术限制，还是叙事单元——组内是连续时空，组间要靠接缝契约（A 尾帧接力 / B 硬切 / C 转场）说明白。定点重做时，Seedance 通路的最小重做单元是组不是镜。",
      "writes": "storyboard 阶段（SKILL ⑤）划分，走 Seedance 的镜头同时归组并声明 seam_out。",
      "reads": "groups.arithmetic 门、refs 门（shots[].group_ref 与 groups[].shots 双向解析）、motion 阶段 seedance.py 的生成计划。",
      "gates": [
        "refs",
        "groups.arithmetic"
      ],
      "constraints": "每个 seedance 镜头恰好属于一个组；组 ≤15s、≤5 镜；duration_s 与成员镜头时长之和容差 0.25s。",
      "impact": "分组算术是确定性校验，不赌模型细心：漏归组、一组超 15s、声明时长与成员之和对不上，全是 error 挡在花钱之前。改组成员就是改生成计划，牵连 seedance 任务拆分与接缝设计。"
    },
    "shots": {
      "cn": "镜头数组",
      "what": "全片的主干：每个镜头一条，含时间区间、意图、景别、运镜、来源路由、生成留痕与质检结果。",
      "does": "镜头是 IR 里被引用最多的实体：叠加层按 id 区间挂上来，锚点被 anchor_refs 引用，镜头组收编它，音频分节被 voice_ref 指向。一条镜头从 planned 走到 qc_pass 的全过程（路由→生成→QC→可能重做）就是生产管线本身的缩影。",
      "writes": "storyboard 阶段（SKILL ⑤）规划写入全部规划字段；motion 阶段（⑦）回填 gen/qc 并推进 status；定点重做（§5）把单镜置 redo。",
      "reads": "几乎全部 G1 门（coverage/slides/groups/framing/motion/baked）、style.contract.plan（声部与份额计数）、compose（挂载与翻译）、extract.py、G2 证据包 manifest。",
      "gates": [
        "schema",
        "refs",
        "timeline.coverage",
        "slides.risk",
        "groups.arithmetic",
        "visual.change",
        "framing.repeat",
        "intent.motion",
        "baked.evidence",
        "style.contract.plan",
        "style.contract.render"
      ],
      "constraints": "id 全片唯一；t 区间终点必须大于起点；一切交叉引用靠 id（禁止下标与路径散落）。",
      "impact": "shots 是门密度最高的字段簇：改一个 t 会牵连缝隙/重叠/首尾对齐三处检查；改 provider 会改变它参与哪些合同份额的计数；误标 static_class 是 hf-breach 事故的核心手法——自报字段可以被绕过，所以 review 阶段有 measure-render.py 从成片反测兜底，矛盾时以实测为准。"
    },
    "overlays": {
      "cn": "叠加层数组",
      "what": "压在画面之上的引擎无关声明层：字幕、角标、logo、数据条、全片水印等，按镜头 id 区间定位。",
      "does": "叠加层与镜头分离，是为了让「这层字在哪些镜上」成为可校验的引用关系（refs 门）而不是散落在 composition 里的坐标。compose 阶段才把声明翻译成具体组件。",
      "writes": "storyboard 阶段规划（类型、定位、文本意图），compose 阶段落地为组件并回填细节。",
      "reads": "refs 门（shot_range/shot_refs 解析 + 定位性检查）、style.contract.compose（类型白名单、字幕标点）、kuleshov-lint.py（字幕外挂与标点）。",
      "gates": [
        "refs",
        "style.contract.compose"
      ],
      "constraints": "shot_range（连续区间）与 shot_refs（非连续列表）二选一；scope=global 表示全片层，免定位；id 唯一。",
      "impact": "无定位又非 global 的叠加层是 refs 门的 warn（漂着的层没法验）；字幕类文本句末带标点直接吃 style.contract.compose error——专业视频字幕不加标点，这是 2026-07-27 用户拍板的宪法级条款。"
    },
    "edit": {
      "cn": "剪辑段",
      "what": "全片剪辑决策：转场词汇、统一 LUT、共享颗粒、响度目标、BGM 闪避规则。",
      "does": "这段是「多源素材缝成同一个世界」的声明层：LUT 与颗粒负责视觉缝合，响度与闪避负责听觉缝合，转场词汇表是剪辑语法的承诺。compose 阶段照此执行，review 阶段复验。",
      "writes": "compose 阶段（SKILL ⑧）写入；保留矢量转场等大手笔要进 ledger.decisions。",
      "reads": "edit.transitions 门、style.contract.plan（包级转场上限）、style.contract.compose（no_effects 禁令）、review L0（响度复验）、compose-contract。",
      "gates": [
        "edit.transitions",
        "style.contract.plan",
        "style.contract.compose"
      ],
      "constraints": "转场词汇种数 ≤4（数种数不数行数，括号里的用法注记不算新词汇）；响度默认 -14 LUFS。",
      "impact": "转场词汇超编是 G1 error（「转场遮丑是心虚」）；assembly-only 风格的包里，transitions/lut/grain 任何非空都是违约。改这段不改片是自欺——review 的 L0 与 G2 会对成片复核。"
    },
    "ledger": {
      "cn": "台账段",
      "what": "全片的账本与档案馆：决策日志（decisions）、成本台账（costs）、门与自查记录（gates）三个数组。",
      "does": "铁律 2「留痕与动作同时发生」的落脚点。三个数组 append-only：只许追加，改写或删除既有条目会被写入层拒绝（LEDGER_IMMUTABLE）；修正历史的唯一方式是追加新条目并 supersedes 旧 id。归因时能回答「这个镜头为什么长这样、这片为什么花这么多」。",
      "writes": "全程各阶段：EP 决策时 append decisions；execute 框架花钱后自动 append costs；各阶段自查与门结果 append gates；patch 带 revision 时自动 append 修订决策。",
      "reads": "deliver 阶段成本小结、review 归因、/video-triage、extract.py（studio-viz 事件流的主要来源）、G2 校准语料。",
      "gates": [
        "schema"
      ],
      "constraints": "条目只强制 id + date，其余可选（过度必填会逼出假数据）；id 数组内唯一；append-only 由 patch 层强制。",
      "impact": "ledger 是「可追溯、可复跑」承诺的实体：它被掏空，整条片就只剩结果没有过程，铁律 2 名存实亡。事后补造留痕比没留痕更糟——schema 不追认历史，完整性靠写入方纪律保证。"
    },
    "meta.title": {
      "cn": "片名",
      "what": "片子的内部标题，建项目时的第一身份。",
      "does": "标识用，不参与任何门计算；真实项目里它是人和系统共用的称呼（汇报、日志、ledger 语境）。",
      "writes": "brief 阶段（kuleshov-ir new）。",
      "reads": "extract.py（viz 标题回退链 title → title_display → slug）、EP 汇报。",
      "gates": [
        "schema"
      ],
      "constraints": "非空字符串（schema 必填项）。",
      "impact": "改它基本无技术牵连，但它出现在一片一提交的纪律语境里——交付后改名会让 git 历史与 review.md 的指称漂移。"
    },
    "meta.title_display": {
      "cn": "展示片名",
      "what": "对外展示用的正式标题（可带书名号、副标题等排版形式），与内部标题分列。",
      "does": "收编自真实片库的方言字段（三片成片里就有）。只在展示层使用，生产逻辑不读它。",
      "writes": "brief 阶段可选写入。",
      "reads": "extract.py（viz 标题回退）。",
      "gates": [],
      "constraints": "可空（null 时回退 title）。",
      "impact": "纯展示字段，改它不影响任何门；但成片物料（封面、发布文案）引用它时要同步。"
    },
    "meta.slug": {
      "cn": "项目 slug",
      "what": "项目的机器名，也是目录名：projects/<slug>/。",
      "does": "slug 是文件系统与 IR 之间的关节：kuleshov-ir 的命令行第一参数就是它，一切产物路径（audio/、shots/、compose/、out/）都挂在它下面。",
      "writes": "brief 阶段建项目时定（目录创建）。",
      "reads": "全部工具链的路径解析（render-remote.sh、make-vtt.py、measure-render.py、judge 三件套、extract.py）。",
      "gates": [],
      "constraints": "可空（缺省与目录名一致）；改名等于移动整个项目目录。",
      "impact": "改 slug 是高危动作：所有工具的相对路径、ledger 证据路径、golden-set 引用全部跟着断。定了就不动。"
    },
    "meta.format": {
      "cn": "片型",
      "what": "片子的类型承诺，如 faceless_news_recap（资讯速览）、faceless_explainer（知识讲解）。",
      "does": "片型决定观众预期与部分自查口径（如静态占比承诺按片型定）。M0 优先这两种，其它片型属超纲试验要提醒用户。",
      "writes": "brief 阶段（开拍提问第 2 问）。",
      "reads": "slides.risk 的占比口径、路由特征的上下文、EP 阶段判断。",
      "gates": [
        "schema"
      ],
      "constraints": "门控字段：改必须带 revision（自动记 ledger.decisions）；开放词汇暂不闭集。",
      "impact": "片型是承诺的一部分：中途把 news_recap 改成 explainer 而不走 revision，等于静默改承诺——门控字段机制就是为这种手准备的（GATED_FIELD 拒改，提示走 revision 或另立项目）。"
    },
    "meta.style_pack": {
      "cn": "风格包",
      "what": "本片选用的风格包 id（case-file / pixel-chronicle / anchor-desk / whiteboard-generalist）。",
      "does": "风格包是视觉承诺的载体：选定后该包的 contract.json 成为本片的机器硬门，playbook 成为导演依据。选包必须走 route-style.py 三层路由（按理解方式路由，不按题材），路由结果原样进 ledger.decisions。",
      "writes": "brief 阶段，由路由器 Top 1 结果写入；置信 low 一律落 whiteboard-generalist 兜底。",
      "reads": "film_ir.contract（按它定位 styles/<pack>/contract.json）、style.contract.* 全部门、hero-frames 门的 Golden 解析、G2 评委上下文。",
      "gates": [
        "style.contract.plan",
        "style.contract.audio",
        "style.contract.compose",
        "style.contract.render",
        "style.contract.schema",
        "style.contract.amend"
      ],
      "constraints": "门控字段：改必须带 revision。不许改路由输入特征去凑一个专用包（铁律 10）。",
      "impact": "改 style_pack = 换整套视觉承诺与门套件，是项目级决策；指向不存在或无合同的包，合同门会整体静默跳过——这不是豁免，是门不存在，视觉承诺随之蒸发（hf-breach 的教训之一就是让品味验证「合法蒸发」）。"
    },
    "meta.commitment": {
      "cn": "交付承诺",
      "what": "对这条片「要交付成什么样」的承诺对象：承诺类型、承诺时长、公差。",
      "does": "承诺是门可计算的验收基准：timeline.commitment 门拿 duration_s ± tolerance_pct 算出允许区间，音频总长必须落进去。规划期它是估值（时长不设硬锁），一旦写定就成为可校验承诺。",
      "writes": "brief 阶段（开拍提问第 4 问，时长目标估值）。",
      "reads": "timeline.commitment 门（音频阶段起生效）。",
      "gates": [
        "timeline.commitment"
      ],
      "constraints": "整个 commitment.* 是门控字段，改动走 revision；duration_s 默认 60，tolerance_pct 默认 5。",
      "impact": "改承诺时长而不重录音频，audio 阶段的 timeline.commitment 必红；反过来音频自然定长后与承诺不符，只能走 revision 修承诺（留痕）或重做音频——不许靠改字段让门变绿。"
    },
    "meta.commitment.type": {
      "cn": "承诺类型",
      "what": "承诺的词汇标记（承诺的是什么形态的内容），M0 演化中暂不闭集。",
      "does": "目前主要承担人读语义：这条片承诺的是时长型交付还是其它形态。因为没闭集，门不读它。",
      "writes": "brief 阶段。",
      "reads": "人读（review / 汇报）。",
      "gates": [],
      "constraints": "门控字段（随 commitment 整体），默认空串。",
      "impact": "暂无机器消费方，改它牵动的是承诺的人读语义；闭集化之后可能成为门输入。"
    },
    "meta.commitment.duration_s": {
      "cn": "承诺时长（秒）",
      "what": "答应观众/甲方的片子长度，默认 60 秒。",
      "does": "timeline.commitment 门的基准值：允许区间 = duration_s × (1 ± tolerance_pct/100)。它是「宁可短不可水」的量化表达——内容装不下就砍，不为凑时长掺水，所以它是承诺而非目标锁。",
      "writes": "brief 阶段估值写入。",
      "reads": "timeline.commitment 门。",
      "gates": [
        "timeline.commitment"
      ],
      "constraints": "门控字段；正数。",
      "impact": "直接决定音频总长的合法区间。改它 1 秒，整个区间平移；audio 定稿后改它必须走 revision，否则时钟与承诺静默脱钩。"
    },
    "meta.commitment.tolerance_pct": {
      "cn": "承诺公差（%）",
      "what": "承诺时长允许的上下浮动百分比，默认 5。",
      "does": "与 duration_s 配合算出允许区间。5% 的含义：60s 承诺允许 57–63s 的实际音频。",
      "writes": "brief 阶段（通常用默认值）。",
      "reads": "timeline.commitment 门。",
      "gates": [
        "timeline.commitment"
      ],
      "constraints": "门控字段；非负。",
      "impact": "放宽公差 = 放宽验收，属承诺变更，走 revision 留痕；拿它当「让门变绿」的旋钮会被 ledger 里的修订记录当场示众。"
    },
    "meta.aspect": {
      "cn": "画幅",
      "what": "片子宽高比，默认 16:9；竖屏片为 9:16。",
      "does": "画幅影响版式设计、锚点构图（形象锚点按目标画幅构图）与合同检查：合同有 required_aspect 的固定预设包会硬性比对。铁律 12：画幅是适配项不是准入门槛——偏离包的原生格式只扣分并产出施工说明，但带动的合同阈值要走带宽内调整或单片标定。",
      "writes": "brief 阶段（开拍提问与路由特征之一）。",
      "reads": "style.contract.plan（required_aspect 比对）、路由器（适配计算）、锚点生成、broll 画幅几何。",
      "gates": [
        "style.contract.plan"
      ],
      "constraints": "门控字段；常见取值 16:9 / 9:16。",
      "impact": "改画幅牵连整条视觉链：版式安全区、锚点重新构图、静帧尺寸、渲染分辨率。换了画幅还假装合同按原生格式标定的带宽成立，是铁律 12 点名的违规形态。"
    },
    "meta.audience": {
      "cn": "受众",
      "what": "这条片拍给谁看（人读描述）。",
      "does": "路由三层特征的第三层输入之一（受众与素材条件），影响语气与表达密度判断；本身不进任何门。",
      "writes": "brief 阶段（开拍提问）。",
      "reads": "route-style.py（特征输入）、EP 写作语境。",
      "gates": [],
      "constraints": "可空。",
      "impact": "纯语境字段；但它参与的路由结果（style_pack）是门控的——改受众重跑路由得出不同包，那才是要 revision 的动作。"
    },
    "meta.budget": {
      "cn": "预算",
      "what": "成本上限与已花金额的对象：cap_usd（上限，可空）+ spent_usd（已花）。",
      "does": "只记账不熔断是默认：cap_usd 为 null 时 budget 门不生效。显式设了上限，spent 超过即 error（熔断口径，铁律 6 语境下的止损机制）。预算不影响选源——五种来源全量可用，成本只记账不进路由权重（铁律 7）。",
      "writes": "brief 阶段设上限（可选）；spent_usd 由 execute 框架与 EP 按 ledger.costs 同步更新。",
      "reads": "budget 门（brief 起生效）、deliver 成本小结、EP 熔断判断。",
      "gates": [
        "budget"
      ],
      "constraints": "cap_usd 是门控字段；spent_usd > cap_usd 时 budget 门报 error。",
      "impact": "越过 cap 的不可逆大额花费是「唯三必须停下问用户」的情形之一。把 cap 调大来消化超支是承诺变更，走 revision；spent 与 ledger.costs 汇总数对不上就是台账失真。"
    },
    "meta.budget.cap_usd": {
      "cn": "成本上限（美元）",
      "what": "这条片允许花的钱的上限；null = 未设上限，只记账不熔断。",
      "does": "budget 门的触发条件：非空才比对。它是唯一被允许「停整条管线」的资源阀门——止损规则明确：仅当 brief 显式设了上限，成本熔断才生效。",
      "writes": "brief 阶段（可选）。",
      "reads": "budget 门、EP 停点判断（唯三停点之一）。",
      "gates": [
        "budget"
      ],
      "constraints": "门控字段；null 或非负数。",
      "impact": "从 null 改成有值 = 给在产项目加闸；超支后调大它消化 = 静默改承诺。两者都走 revision，门控机制无 revision 直接拒改。"
    },
    "meta.budget.spent_usd": {
      "cn": "已花金额（美元）",
      "what": "到当前为止这条片实际花掉的生成/检索/渲染费用的汇总。",
      "does": "budget 门的另一个输入；也是 deliver 阶段成本汇报的口径。它应与 ledger.costs 的 cost_usd 汇总一致——一个是读数，一个是流水。",
      "writes": "execute 框架 writeback 与 EP 阶段性 reconcile（M1 只 reconcile 记账，不做 estimate→reserve 预留）。",
      "reads": "budget 门、deliver 汇报、extract.py。",
      "gates": [
        "budget"
      ],
      "constraints": "非负。",
      "impact": "漏记会让熔断失效（该停不停）；与 ledger.costs 对不上说明留痕链断了一环——成本留痕（gen.cost_usd + ledger.costs + spent 三处）是互相印证的关系。"
    },
    "meta.pipeline_version": {
      "cn": "生产工艺版本",
      "what": "这条片按哪套生产工艺生产的版本号（当前 m1-v2），与数据格式版本 schema_version 分列。",
      "does": "它是 m0 降级执法的开关：以 m0 开头的片子只追溯适用 M0_RETROACTIVE_GATES（目前仅 slides.risk），其余 error 降 warn。默认值必须是当前工艺版本——缺省若是 m0，「不写这个字段」就等于免检，门失守要靠 fail-closed 不靠人记得填。",
      "writes": "brief 阶段按当时工艺钉版；历史片收编时由 ir migrate 标记。",
      "reads": "run_gates（降级逻辑判定）、validate 报告。",
      "gates": [
        "legacy.exemption"
      ],
      "constraints": "门控字段；声称 m0 必须同时有 meta.legacy_exemption 署名申报，否则 error。",
      "impact": "这是全仓最典型的 fail-closed 设计：两字符改成 m0 换不来免检，反而触发 legacy.exemption error 并把「这次未遂的降级」摆进报告。新片拿 m0 躲门 = 自我举报。"
    },
    "meta.schema_version": {
      "cn": "数据格式版本",
      "what": "film.json 这份数据本身遵循的 schema 版本（当前 m1-v1）。",
      "does": "与 pipeline_version 分离：前者是数据格式，后者是生产工艺。ir migrate 靠它识别无版本号的旧片（m0 手写 JSON）并触发方言收编。",
      "writes": "ir new 初始化；ir migrate 收编旧片时写入。",
      "reads": "ir migrate（迁移判定）、schema 校验语境。",
      "gates": [
        "schema"
      ],
      "constraints": "当前固定 m1-v1。",
      "impact": "升 schema 版本是仓库级动作（models.py 变更 + 迁移路径），单片手改它只会让 migrate 误判该片已被收编。"
    },
    "meta.status": {
      "cn": "当前阶段",
      "what": "片子推进到十阶段的哪一步：brief → research → blueprint → script → audio → storyboard → anchors → motion → compose → review → deliver，终态 delivered。",
      "does": "状态机活在文件里不在对话里（铁律 4）：开工、续跑、重做、汇报都先读它。它还是 validate 的门范围开关——validate 默认「验到当前阶段该满足的一切」，某门声明从哪个阶段起生效，靠它比对。",
      "writes": "每阶段完成即由 EP 经 patch 更新（SKILL §3：每阶段完成即更新 meta.status）。",
      "reads": "kuleshov-ir validate（门范围）、EP 续跑、extract.py（阶段事件流骨架）、止损规则。",
      "gates": [
        "schema"
      ],
      "constraints": "枚举：十阶段名 + delivered。",
      "impact": "两个高危用法：① 往后跳填会让 validate 少跑门（静默跳检）；② 带未清 style.contract.* error 的片只能停 review 带 contract_violation 标记，置 delivered 是明文禁止（禁合 main）——status 是出厂封印，不是进度感觉。"
    },
    "meta.legacy_exemption": {
      "cn": "历史片豁免申报",
      "what": "m0 历史片申请降级执法的显式申报对象：申报日期、申报人、理由，三项署名缺一不可。",
      "does": "m0 片子是上一套 harness 下验收的，IR 从未建模当年不存在的概念，照新门报 error 多数是误伤；但「pipeline_version: m0-v1」两字符声明不该能兑换整片免检——豁免必须是一次署名、有日期、说得出理由的动作，和它换来的东西对等（这条本身就是铁律 2 的应用）。",
      "writes": "收编/申报时由作者或 EP 一次性写入（带署名）。",
      "reads": "run_gates（降级执法判定）、validate 报告（豁免信息原样展示）。",
      "gates": [
        "legacy.exemption"
      ],
      "constraints": "三个子字段全必填；只与 m0 系 pipeline_version 配套使用。",
      "impact": "有了它，m0 片的非追溯门 error 降 warn 且报告必须展示 legacy_downgraded 数字（降级后与真干净的片长得一样是另一种静默降级）；没有它，m0 声明本身即 error。slides.risk 不在豁免范围——hf-breach 的教训让它对旧片追溯适用。"
    },
    "meta.legacy_exemption.declared": {
      "cn": "豁免申报日期",
      "what": "这次豁免是哪一天申报的（YYYY-MM-DD）。",
      "does": "把豁免锚定在时间轴上：申报之前产的片按申报时点的门判断，防止「事后追认」无限回溯。",
      "writes": "申报时写入。",
      "reads": "validate 报告的 legacy_exemption 展示段。",
      "gates": [],
      "constraints": "必填，日期格式。",
      "impact": "缺它整个豁免不成立（schema 必填）；日期造假属于伪造留痕，比没申报更糟。"
    },
    "meta.legacy_exemption.by": {
      "cn": "豁免申报人",
      "what": "谁申报的这次豁免（user / ep / 具体人名）。",
      "does": "署名是豁免与「手滑可达的免检」之间的分界线：有人为这次降级负责，它才是一次动作而不是一个默认值。",
      "writes": "申报时写入。",
      "reads": "validate 报告展示。",
      "gates": [],
      "constraints": "必填。",
      "impact": "EP 代决申报必须写 by:ep——把 EP 代决写成「用户已批准」是 SKILL 明文禁止的留痕造假形态（与 approval_policy 同一条纪律）。"
    },
    "meta.legacy_exemption.reason": {
      "cn": "豁免理由",
      "what": "为什么这条片不参与当前门禁（说得出原因的豁免才是豁免）。",
      "does": "理由进 validate 报告原样展示，给日后翻案留上下文：是「m0 时代没建模这些字段」还是「本片另有验收口径」。",
      "writes": "申报时写入。",
      "reads": "validate 报告、复盘。",
      "gates": [],
      "constraints": "必填。",
      "impact": "空理由或套话理由等于没豁免——评审与复盘时它就是唯一的判别材料。"
    },
    "meta.contract_amendments": {
      "cn": "合同带宽内调整",
      "what": "本片对风格合同数值的调整表：{合同 dotted 路径: 新数值}，只允许在各自 amend 带宽内动。",
      "does": "这是调整合同阈值的唯一合法通道：ir patch 写入并自动记 ledger（评委与用户看片时可见）。带宽内调整生效并降 warn 提示可见性；越出带宽 = 违约，style.contract.amend 报 error 且越界值不生效。生产期直改合同文件被守卫钩拦截，写段理由自我豁免同样违规。",
      "writes": "storyboard 阶段起，合同确实不合身时由 EP 经 ir patch 写入（SKILL ⑤.9）；格式适配（画幅/时长偏离原生）带动的阈值调整也走这里。",
      "reads": "style.contract.amend 门（越界与未知键检查）、全部 _eff 取值点（生效值 = 原值被带宽内调整覆盖）。",
      "gates": [
        "style.contract.amend",
        "style.contract.plan",
        "style.contract.render"
      ],
      "constraints": "键必须是合同里存在且可调的阈值条目；值必须落在该条目 amend 带宽内。",
      "impact": "它是「禁静默降级」与「合同是硬门」之间的减压阀：调整合法化、留痕化、可见化。指向不存在条目的键直接 error；越界值不生效——别指望写了就算数。带宽内调整应有对应的 ledger 修订理由，孤立的 amendments 是评审红灯。"
    },
    "meta.approval_policy": {
      "cn": "授权策略",
      "what": "用户把哪些决策委托给 EP 代决的显式留痕，如 {mode: autonomous, stop_on: [taste_constitution, budget_cap, contract_violation]}。",
      "does": "端到端自主是默认，但停点清单必须落在文件里：哪些事 EP 直接拍板（记 ledger.decisions），哪些必须停（宪法裁决 / 超预算大额花费 / 合同违约）。它防止「EP 代决」在汇报里被写成「用户已批准」。",
      "writes": "brief 阶段（用户与 EP 对齐授权范围时）。",
      "reads": "EP 停点判断、review 复盘、ledger 决策的合法性语境。",
      "gates": [],
      "constraints": "可空（空 = 按 SKILL 默认三停点执行）。",
      "impact": "没有它，EP 代决的每笔决策都缺授权凭据；有它，停点之外的事 EP 再问选择题反而是违反 SOP。它是自主模式的刹车说明书。"
    },
    "audio.voiceover": {
      "cn": "旁白音轨",
      "what": "全片旁白的音轨对象：音频文件、音色档、TTS 输入指针、授权引用与生成留痕。",
      "does": "旁白是全片时钟的声源——先出这条音轨，才有强制对齐时间轴，才有后续一切视觉区间。TTS 走 MiniMax speech-2.8-hd 固定音色 single-pass + 声纹 gate（火山 seed-audio 方案已弃），分节生成便于重做单节。",
      "writes": "audio 阶段（SKILL ④）：TTS 生成后回填 file 与 gen；voice_profile / authorization_ref 在定音色方案时写入。",
      "reads": "style.contract.audio 门（voice_profile 后缀 / 必填字段 / gen.model 前缀）、强制对齐（输入）、回转写自查、extract.py。",
      "gates": [
        "style.contract.audio"
      ],
      "constraints": "合同 audio.voiceover 段存在时，voice_profile 后缀、required_fields、TTS 模型前缀都是硬门（当前四包均未启用该段）。",
      "impact": "旁白一换，timeline 全部时间戳作废重对齐，shots[].t 连锁失配——audio 阶段定稿后动它，等于给全片换一次时钟电池，必须走 revision 级别对待。"
    },
    "audio.voiceover.file": {
      "cn": "旁白音频文件",
      "what": "生成的旁白音频路径（项目目录相对，约定 audio/voiceover.wav）。",
      "does": "强制对齐的输入文件；compose 挂载全片音轨的素材；G2 音频门真听的对象。",
      "writes": "audio 阶段 TTS 生成落地后回填。",
      "reads": "forced-alignment 对齐流程、compose、judge 证据包（audio.mp3 来源）、review L0。",
      "gates": [],
      "constraints": null,
      "impact": "文件换了但 timeline 没重建，时间戳与新音频错位——字幕、镜头挂载、剪辑点全部漂移。改文件必须连带重对齐。"
    },
    "audio.voiceover.status": {
      "cn": "音轨状态",
      "what": "旁白生产的进度标记（自由文本，如分节生成进度或定稿标记）。",
      "does": "人读的流程状态，不进任何门；多分节生成时用来标记哪些节已产出。",
      "writes": "audio 阶段 EP 随手维护。",
      "reads": "EP 续跑（判断 audio 阶段做到哪了）。",
      "gates": [],
      "constraints": null,
      "impact": "纯进度字段；真正的验收证据是 file + timeline + gen 三件套，status 写得再好听也不算数。"
    },
    "audio.voiceover.text_prompt_file": {
      "cn": "TTS 输入文本指针",
      "what": "喂给 TTS 的旁白文本文件路径（约定 audio/narration.txt，与剧本 1:1）。",
      "does": "TTS adapter 的输入指针；也是 make-vtt.py 字幕文本的 same-source 来源——字幕文本取剧本不取 ASR 转写，这条指针链保证了「说的=写的=字幕」三者同源。",
      "writes": "audio 阶段（script 定稿后导出 narration）。",
      "reads": "TTS adapter、make-vtt.py、回转写比对（对齐准确率 ≥95% 自查）。",
      "gates": [],
      "constraints": null,
      "impact": "文本与剧本脱钩（手改 narration 不回剧本），字幕和回转写校验会抓到不一致——同源纪律的断点通常在这里。"
    },
    "audio.voiceover.voice_profile": {
      "cn": "音色档",
      "what": "旁白使用的固定音色标识（哪个声音在念这条片）。",
      "does": "固定音色是栏目级资产（anchor-desk 的人设锁定条款就锁它）；声纹 gate（minimax-voice-ecapa.py）验证各分节音色一致，合同可用 voice_profile_suffix 硬性锁定后缀。",
      "writes": "audio 阶段定音色方案时写入。",
      "reads": "style.contract.audio 门（后缀比对）、声纹 gate、anchor_persona_locked 条款（playbook+Judge 执法）。",
      "gates": [
        "style.contract.audio"
      ],
      "constraints": "合同锁定后缀时必须匹配。",
      "impact": "换音色 = 换人设，跨片跨期不换是栏目资产纪律；改了它，声纹留痕与该片的听觉识别都要重立。"
    },
    "audio.voiceover.authorization_ref": {
      "cn": "声音授权引用",
      "what": "项目级的声音使用/复刻授权引用（这个声音凭什么能用）。",
      "does": "合规留痕：复刻或购买音色的授权凭据指向，尤其涉及真人声纹时。不进门，但缺它在合规审查时说不圆。",
      "writes": "audio 阶段定音色时（有授权动作就写）。",
      "reads": "合规审查、复盘。",
      "gates": [],
      "constraints": null,
      "impact": "真人声纹无授权引用是发布级风险；它不影响门，但影响这条片能不能发。"
    },
    "audio.voiceover.gen": {
      "cn": "TTS 生成留痕",
      "what": "旁白这一次 TTS 生成的 GenRecord（模型/prompt/成本/耗时等，子字段见 gen.* 词条）。",
      "does": "铁律 2 在音频阶段的落点：用了哪个模型、花了多少钱、什么时候生成的，全部可查。合同可锁 gen.model 前缀（必须是指定 TTS 档）。",
      "writes": "audio 阶段，execute 框架 writeback 或 EP 回填。",
      "reads": "style.contract.audio（model 前缀比对）、gen 留痕自查、成本 reconcile、extract.py（gen 事件）。",
      "gates": [
        "style.contract.audio"
      ],
      "constraints": null,
      "impact": "缺留痕的旁白无法复跑（重做单节要同模型同音色同参数）；成本对账也会断一环。"
    },
    "audio.music": {
      "cn": "背景音乐（BGM）",
      "what": "全片音乐床对象：曲目、选曲方法、器乐/循环标记、授权与混音说明。",
      "does": "解说片的氛围垫底：床要纹理不要旋律，压旁白下 18–22 LU。合同可把 BGM 锁死（fixed_track_id / selection_method / instrumental_required / loop_required）——风格包的听觉识别靠它。",
      "writes": "audio 阶段（SKILL ④.4：有音乐需求时选曲并记 BPM/段落结构）。",
      "reads": "style.contract.audio 门（六组比对）、compose 混音、review 响度复验。",
      "gates": [
        "style.contract.audio"
      ],
      "constraints": "合同 music.required 时缺席即 error。",
      "impact": "换曲子不换混音参数，响度与闪避平衡就破；合同锁了 fixed_track_id 的包，换曲直接是违约。"
    },
    "audio.music.file": {
      "cn": "音乐文件",
      "what": "BGM 音频文件路径（项目目录相对）。",
      "does": "compose 混音的素材输入；响度与闪避处理的作用对象。",
      "writes": "audio 阶段选曲下载/生成后写入。",
      "reads": "compose、review L0。",
      "gates": [],
      "constraints": null,
      "impact": "换文件不换 track_id 等元数据，留痕与实物脱节——成本与授权都查不下去。"
    },
    "audio.music.provider": {
      "cn": "音乐来源",
      "what": "BGM 从哪来的（如 fal minimax-music/v2.6，或曲库名）。",
      "does": "来源留痕，决定授权口径与复跑路径。",
      "writes": "audio 阶段。",
      "reads": "成本/授权复盘。",
      "gates": [],
      "constraints": null,
      "impact": "不同来源授权条款不同；改来源不重审授权，发布时可能踩版权。"
    },
    "audio.music.track_id": {
      "cn": "曲目 id",
      "what": "选中曲目的来源方 id。",
      "does": "合同 fixed_track_id 的比对对象——锚定栏目听觉识别的包（如固定片头曲）靠它锁死全片 BGM。",
      "writes": "audio 阶段选曲结果。",
      "reads": "style.contract.audio 门。",
      "gates": [
        "style.contract.audio"
      ],
      "constraints": "合同 fixed_track_id 存在时必须等值。",
      "impact": "锁了固定曲的包换 track_id 即违约；没锁的包换曲是品味决策，进 ledger.decisions。"
    },
    "audio.music.title": {
      "cn": "曲名",
      "what": "选中曲目的人读名称。",
      "does": "留痕与汇报用，不进任何门。",
      "writes": "audio 阶段。",
      "reads": "review / 汇报。",
      "gates": [],
      "constraints": null,
      "impact": "纯人读字段。"
    },
    "audio.music.selection_method": {
      "cn": "选曲方法",
      "what": "这首 BGM 是怎么被选出来的（如按 BPM 与段落结构匹配、随机种子选取等）。",
      "does": "合同可锁定选曲方法（selection_method 比对）：风格包要求「必须按某方法选并记录结果」时，这是验收凭据。可复跑性的组成部分。",
      "writes": "audio 阶段选曲时。",
      "reads": "style.contract.audio 门。",
      "gates": [
        "style.contract.audio"
      ],
      "constraints": "合同锁定时必须等值。",
      "impact": "方法与结果对不上（写按 BPM 选实际是随手挑）是留痕失真；合同锁定时直接违约。"
    },
    "audio.music.selection_seed": {
      "cn": "选曲随机种子",
      "what": "选曲过程用到随机性时的种子。",
      "does": "让「随机选曲」可复跑：同种子同曲库得同一首。与 gen.seed 同一种留痕哲学。",
      "writes": "audio 阶段（若选曲用了随机）。",
      "reads": "复跑 / 复盘。",
      "gates": [],
      "constraints": null,
      "impact": "缺它，带随机性的选曲无法复现，review 质疑「为什么偏偏是这首」时只能凭记忆回答。"
    },
    "audio.music.instrumental": {
      "cn": "纯器乐标记",
      "what": "BGM 是否为无歌词纯器乐（true/false）。",
      "does": "解说片 BGM 要纹理不要旋律，带歌词会抢旁白；合同 instrumental_required 时此值必须为 true。",
      "writes": "audio 阶段。",
      "reads": "style.contract.audio 门。",
      "gates": [
        "style.contract.audio"
      ],
      "constraints": "合同要求时不可为 false 或缺省。",
      "impact": "标 true 实有歌词，门会放过去但观众的耳朵不会——这是自报字段，review 真听环节兜底。"
    },
    "audio.music.loop": {
      "cn": "循环标记",
      "what": "BGM 是否声明循环播放（true/false）。",
      "does": "短曲铺长片的常规手段；合同 loop_required 时必须为 true——有些风格包要求音乐床无缝循环，避免曲目结构干扰叙事节奏。",
      "writes": "audio 阶段。",
      "reads": "style.contract.audio 门、compose 混音。",
      "gates": [
        "style.contract.audio"
      ],
      "constraints": "合同要求时不可为 false 或缺省。",
      "impact": "声明循环但曲目首尾不接，成片会出现可闻接缝——review 真听兜底。"
    },
    "audio.music.license_ref": {
      "cn": "音乐授权引用",
      "what": "BGM 的授权凭据指向（曲库授权、购买记录等）。",
      "does": "发布合规留痕；与 voiceover.authorization_ref 同职责，对象换成音乐。",
      "writes": "audio 阶段。",
      "reads": "合规审查。",
      "gates": [],
      "constraints": null,
      "impact": "无授权引用的 BGM 是发布级风险，不挡门但挡发布。"
    },
    "audio.music.role": {
      "cn": "音乐角色",
      "what": "这条音乐在全片里承担什么（氛围垫底/章节闸门/片尾升华等）。",
      "does": "人读的导演意图声明，帮助 review 判断音乐使用是否兑现意图。",
      "writes": "audio 阶段。",
      "reads": "review / G2 音频门语境。",
      "gates": [],
      "constraints": null,
      "impact": "无意图的音乐就是配乐填充——角色写不出来本身就是 G2 评委 D 类维度会扣的信号。"
    },
    "audio.music.type": {
      "cn": "音乐类型标记",
      "what": "音乐的分类标记（自由文本，如 ambient / corporate）。",
      "does": "留痕维度之一，辅助复盘时按类型归因。",
      "writes": "audio 阶段。",
      "reads": "复盘。",
      "gates": [],
      "constraints": null,
      "impact": "纯留痕字段。"
    },
    "audio.music.mix": {
      "cn": "混音说明",
      "what": "BGM 的混音处理声明（如压旁白下 18–22 LU、闪避联动方式）。",
      "does": "与 edit.ducking、edit.loudness_lufs 共同构成听觉缝合层；review 响度复验时对照检查。",
      "writes": "audio / compose 阶段定混音方案时。",
      "reads": "compose 混音执行、review L0。",
      "gates": [],
      "constraints": null,
      "impact": "声明与实际混音不符会被响度复验抓到（实测 -14 LUFS 口径）；它是对混音结果的承诺，写了就要兑现。"
    },
    "audio.music.gen": {
      "cn": "BGM 生成留痕",
      "what": "若 BGM 是生成来的（如 fal minimax-music），这里记它的 GenRecord（子字段见 gen.* 词条）。",
      "does": "生成型音乐的成本与参数留痕，与镜头生成同一套纪律。",
      "writes": "audio 阶段生成后回填。",
      "reads": "成本 reconcile、复跑。",
      "gates": [],
      "constraints": null,
      "impact": "缺它，生成型 BGM 的成本不进账，预算熔断口径就漏一块。"
    },
    "audio.timeline": {
      "cn": "强制对齐时间轴",
      "what": "旁白音频的逐字/分节时间戳表：剧本文本与真实声音逐字对齐的产物——全片时钟本体。",
      "does": "由强制对齐产出（audio/timeline_fa.json，剧本 1:1 对齐；禁 whisper 转写比例映射）。此后一切视觉时长以它为准：shots[].t 绑它的区间，字幕由它派生，合同一切份额以它的 duration_s 为分母。",
      "writes": "audio 阶段（SKILL ④.2）：对齐产物回填 file/duration_s/sections/words_count。",
      "reads": "timeline.coverage / timeline.commitment / refs（voice_ref 解析）/ groups.arithmetic / style.contract.*（分母）/ make-vtt.py / compose / extract.py。",
      "gates": [
        "timeline.commitment",
        "timeline.coverage",
        "refs"
      ],
      "constraints": "分镜落地后（shots[] 非空）整体升格为门控字段——改必须带 revision，时钟不许静默改。",
      "impact": "它是全仓被读最多的字段簇之一：coverage 门拿它对齐镜头首尾与缝隙，合同四门拿它当分母，字幕和挂载从它派生。改 duration_s 一秒，coverage、commitment、组算术、全部份额、证据时效判断全部重算——这就是「音频先行」的写入层化身。"
    },
    "audio.timeline.file": {
      "cn": "对齐产物文件",
      "what": "强制对齐的原始产物路径（约定 audio/timeline_fa.json，逐字时间戳全量数据）。",
      "does": "IR 里的 sections/words_count 是它的摘要；字幕生成、逐字级 cue 等需要全量数据时回读这个文件。",
      "writes": "audio 阶段对齐产出后回填。",
      "reads": "make-vtt.py（字戳来源）、compose 逐字动画、音画同步自查。",
      "gates": [],
      "constraints": null,
      "impact": "文件丢失或指向错文件，字幕与逐字级功能断粮；uk-argentina 片的校准事故之一就是 voice_ref 指向的分节活在外部对齐文件里而 IR 内 sections 为空——外部文件是一等公民，但 IR 必须如实指向它。"
    },
    "audio.timeline.source": {
      "cn": "对齐方法来源",
      "what": "这个时间轴是用什么方法产出的（如 seed-audio subtitle / whisperx / 强制对齐工具名）。",
      "does": "留痕对齐工艺：不同方法的字戳质量不同，审查音画同步问题时先查这里。纪律是剧本 1:1 强制对齐，whisper 转写按比例映射是禁用路径（字戳漂）。",
      "writes": "audio 阶段回填。",
      "reads": "音画同步自查、复盘。",
      "gates": [],
      "constraints": null,
      "impact": "方法写强制对齐实际是转写比例映射，字戳误差会在成片字幕上现形——音画同步是评委 D5/D6 必查的观感痛点。"
    },
    "audio.timeline.duration_s": {
      "cn": "音频总长（秒）",
      "what": "旁白音轨的真实总时长，从音频文件实测/对齐得出，不是估算。",
      "does": "全片时钟的读数：timeline.commitment 门拿它验承诺符合度；timeline.coverage 门要求末镜头止于它（±0.5s）；groups.arithmetic 的组时长语义对齐它；合同一切份额（provider/trait/声部）以它为分母；render 门拿它判断实测证据是否过期。",
      "writes": "audio 阶段强制对齐产出后回填。",
      "reads": "timeline.commitment / timeline.coverage / style.contract.* 全部门 / groups 算术语境 / extract.py。",
      "gates": [
        "timeline.commitment",
        "timeline.coverage",
        "style.contract.plan",
        "style.contract.render"
      ],
      "constraints": "分镜落地后是门控字段（audio.timeline 整体受护）；正数。",
      "impact": "改它一秒，连锁反应是全片级的：镜头覆盖对齐、承诺区间、组算术、四个合同的份额分母、VTT 字幕末端全变。它是「禁按剧本字数估时」的反面——必须是测出来的，不是算出来的。"
    },
    "audio.timeline.sections": {
      "cn": "音频分节数组",
      "what": "把旁白按剧本文本切成若干节，每节 {id, t, text}——镜头与音频对接的引用单元。",
      "does": "分节是 voice_ref 的解析目标：每个镜头声明自己配哪一节旁白（shots[].voice_ref → sections[].id），refs 门校验引用可解析。分节也是 VTT 字幕切句、分节 TTS 重做的单元。",
      "writes": "audio 阶段强制对齐产出后回填。",
      "reads": "refs 门、storyboard（分镜按节绑区间）、make-vtt.py、extract.py（分节数展示）。",
      "gates": [
        "refs"
      ],
      "constraints": "每节 t 终点必须大于起点（schema 校验）。",
      "impact": "分节为空而 shots 填了 voice_ref，refs 门批量 error（uk-argentina 片 25 处实证——真实时间戳活在外部对齐文件里，IR 内没回填）。分节重切会废掉全部 voice_ref 引用，等于分镜与音频的关系重签。"
    },
    "audio.timeline.sections[].id": {
      "cn": "分节 id",
      "what": "这一节旁白的标识（约定 sec01、sec02……）。",
      "does": "shots[].voice_ref 的引用键；一切引用靠 id 的铁律在音频段的体现。",
      "writes": "audio 阶段回填。",
      "reads": "refs 门（存在性解析）、storyboard。",
      "gates": [
        "refs"
      ],
      "constraints": "数组内唯一。",
      "impact": "改 id 不断引用 = refs error；它是镜头-音频绑定关系的栓。"
    },
    "audio.timeline.sections[].t": {
      "cn": "分节区间",
      "what": "本节旁白在音轨上的起止秒数 [start, end]。",
      "does": "镜头绑区间的参照：shots[].t 通常落在某节区间内或跨节对齐，J-cut/L-cut 的剪辑点计算以节边界为句读依据。",
      "writes": "audio 阶段回填。",
      "reads": "storyboard（分镜绑区间）、compose（剪辑点落句读）、字幕切句。",
      "gates": [
        "schema"
      ],
      "constraints": "终点必须大于起点（schema 硬校验）。",
      "impact": "区间错一秒，该节上所有镜头的意图-声音对位就偏——音画同步问题最常见的小数级元凶。"
    },
    "audio.timeline.sections[].text": {
      "cn": "分节旁白文本",
      "what": "这一节念的剧本文本（same-source：与剧本 1:1，不是 ASR 转写）。",
      "does": "字幕文本的源头（make-vtt.py 从 narration 取文本、从对齐取时间）；回转写自查（准确率 ≥95%）拿它与声音比对。",
      "writes": "audio 阶段回填（来自剧本文本）。",
      "reads": "make-vtt.py、回转写自查、G2 音频门。",
      "gates": [],
      "constraints": null,
      "impact": "文本与声音不符，字幕就成片级错字——ASR 文本禁当字幕就是为了堵这个，中文数字与同音字会漂。"
    },
    "audio.timeline.words": {
      "cn": "逐字时间戳（内联）",
      "what": "逐字级时间戳数组的内联形态（小片子可以直接放 IR 里）。",
      "does": "逐字 cue（卡拉 OK 式字幕、逐字动画）的数据源；大数组时置 null 走 words_file 外置，避免 film.json 膨胀。",
      "writes": "audio 阶段（可选内联）。",
      "reads": "compose 逐字动画、字幕工具。",
      "gates": [],
      "constraints": "与 words_file 二选一（或都空，仅节级精度）。",
      "impact": "内联大数组会让 film.json 难读难 diff——一片一提交的纪律下，外置是默认美德。"
    },
    "audio.timeline.words_file": {
      "cn": "逐字时间戳文件",
      "what": "逐字时间戳的外置文件指针（全量字戳放这里，IR 里只留指针）。",
      "does": "与 words 互补的外置形态；make-vtt.py 与逐字动画从该文件读字戳。",
      "writes": "audio 阶段回填。",
      "reads": "make-vtt.py、compose。",
      "gates": [],
      "constraints": null,
      "impact": "指针断了（文件移动没同步），字幕与逐字功能静默失效——外链字段的通病，IR 只能指，不能替你看着文件。"
    },
    "audio.timeline.words_count": {
      "cn": "总字数",
      "what": "全片旁白的字数统计（对齐口径）。",
      "does": "回转写自查与剧本字数预算的交叉验证点：剧本 60s ≈ 220–260 字的预算纪律，对齐后拿它复核有没有超写。",
      "writes": "audio 阶段回填。",
      "reads": "audio 自查、extract.py 展示。",
      "gates": [],
      "constraints": null,
      "impact": "字数与剧本预算严重不符，是「掺水凑时长」或「砍过头」的早期信号——在 audio 阶段发现比在 review 发现便宜得多。"
    },
    "anchors[].id": {
      "cn": "锚点 id",
      "what": "这个锚点的唯一标识，全片引用它都靠这个 id。",
      "does": "被引用的关节：shots[].anchor_refs 指它，gen.refs 记它，used_by 反向登记它。一切引用靠 ID（铁律），禁止文件路径散落在各镜头里。",
      "writes": "anchors 阶段创建锚点时定（语义命名，如 char_raccoon_01）。",
      "reads": "refs 门（存在性解析）、生成时的 refs 装配。",
      "gates": [
        "refs",
        "schema"
      ],
      "constraints": "anchors 数组内唯一（schema 硬校验）。",
      "impact": "改名或删除被引用的锚点 id，refs 门立刻 error；id 重复连 schema 都过不了。"
    },
    "anchors[].type": {
      "cn": "锚点类型",
      "what": "锚点的种类，开放词表：character_sheet（角色表）/ product / style_frame（风格帧）/ keyframe（关键帧）/ avatar_portrait（数字人形象）/ logo / prop / screen_capture 等。",
      "does": "类型决定锚点的用法：角色表喂一致性引用，风格帧定 LUT 基准，数字人形象按目标画幅构图。开放词表是因为锚点形态还在演化，不闭集。",
      "writes": "anchors 阶段创建时声明。",
      "reads": "生成装配（按类型决定怎么当参考喂给引擎）、review 复盘。",
      "gates": [],
      "constraints": "开放词表，自由文本但建议沿用既有词。",
      "impact": "类型标错（把风格帧标成角色表），引用它的生成会拿错参考用法——一致性没建立还自以为建立了。"
    },
    "anchors[].intent": {
      "cn": "锚点意图",
      "what": "这个锚点要解决什么问题（统一谁的形象？定哪种画风？锁哪个产品外观？）。",
      "does": "收编自三星片的 need 字段——先写意图再做资产，防止「为做而做」。N 选 1 评审时，评委按意图判断候选是否合格。",
      "writes": "anchors 阶段。",
      "reads": "G2 N 选 1 评审、extract.py（锚点事件详情）。",
      "gates": [],
      "constraints": null,
      "impact": "意图缺席的锚点，评审和复跑都无从判断它达标没有——资产存在的理由先于资产本身。"
    },
    "anchors[].status": {
      "cn": "锚点状态",
      "what": "锚点的生命周期：planned → generated / acquired → selected → locked，或 rejected。",
      "does": "N 选 1 流程的状态机：高方差锚点并行出 2-3 候选（generated），G2 评委或 rubric 选优（selected），定稿锁定（locked）后引用它的镜头才准进 motion；落选的是 rejected（留档不删，翻案材料）。acquired 覆盖非生成来源（实拍/检索来的锚点）。",
      "writes": "anchors 阶段推进；选择与理由记 ledger.decisions。",
      "reads": "motion 前置检查（锚点未锁不生视频）、refs 语境、extract.py。",
      "gates": [],
      "constraints": "枚举：planned / generated / acquired / selected / locked / rejected。",
      "impact": "角色一致性在便宜的图像阶段解决（N 选 1 也在这），拖到贵的视频阶段返工是纪律事故；锚点没 locked 就开生成，变脸风险自担。"
    },
    "anchors[].file": {
      "cn": "锚点文件",
      "what": "锚点图像/素材的文件路径（项目目录相对）。",
      "does": "锚点的实体；生成引用、contact sheet、Golden 并排都读它。",
      "writes": "anchors 阶段产出后回填。",
      "reads": "gpt-image.py（edits 参考）、seedance 首尾帧装配、judge 证据包。",
      "gates": [],
      "constraints": null,
      "impact": "文件丢了而 IR 还指着它，下游所有引用它的生成任务拿空参考——IR 只能指，不能替你看着文件，产物归档是交付纪律的一部分。"
    },
    "anchors[].cdn_url": {
      "cn": "锚点公网 URL",
      "what": "锚点上传到 CDN 后的公网地址（oss-upload.sh 产出）。",
      "does": "云端引擎只认 URL 不认本地路径：Seedance 的 @ref、数字人参考图、远端渲染机的素材都打 CDN 走。render-remote.sh 也要求素材走 CDN 不打进 tar。",
      "writes": "anchors/motion/compose 阶段，oss-upload.sh 上传后回填。",
      "reads": "seedance.py（首尾帧引用）、avatar 生成、render-remote.sh。",
      "gates": [],
      "constraints": "kuleshov 资产一律传 kuleshov/ 命名空间。",
      "impact": "缺它而直接喂本地路径给云引擎，任务会以素材 404 失败；URL 失效（清理 CDN）会让复跑断链。"
    },
    "anchors[].aspect": {
      "cn": "锚点画幅",
      "what": "锚点图像自身的宽高比（生成时按目标画幅构图的记录）。",
      "does": "形象锚点要按目标画幅构图（数字人 16:9 半身像 vs 竖屏 9:16 完全不同构图）；记录它是为了镜头画幅与锚点画幅不匹配时能定位拉伸/裁切问题的来源。",
      "writes": "anchors 阶段生成时。",
      "reads": "生成装配、compose 版式。",
      "gates": [],
      "constraints": null,
      "impact": "画幅不匹配的锚点硬塞进镜头，角色构图（头顶空间、半身裁切点）会错——meta.aspect 变更时，这里是最早需要重做的资产清单。"
    },
    "anchors[].used_by": {
      "cn": "被哪些镜头使用",
      "what": "引用本锚点的镜头 id 列表（反向索引）。",
      "does": "与 shots[].anchor_refs 互为正反：改锚点影响哪些镜头，查它一眼就知道；重做锚点时的影响面清单。",
      "writes": "anchors / storyboard 阶段，引用关系建立时登记。",
      "reads": "定点重做影响面分析、refs 交叉核对、extract.py。",
      "gates": [],
      "constraints": "应为 shots[].anchor_refs 的镜像（漂移靠人维护，refs 门只查正向）。",
      "impact": "它漂移（镜头已引用但没登记）不会触发门，但会让重做锚点的人漏改镜头——反向索引的价值正在于影响面不遗漏。"
    },
    "anchors[].candidates": {
      "cn": "候选列表",
      "what": "N 选 1 流程中并行产出的候选资产数组，每条 {file}。",
      "does": "图便宜，多轮迭代在此：高方差锚点一次出 2-3 个候选，G2 评委或 rubric 选优。候选全留档——落选方案是日后翻案的物证。",
      "writes": "anchors 阶段（N 选 1 生成批次）。",
      "reads": "G2 N 选 1 评审、ledger.decisions 的选择理由。",
      "gates": [],
      "constraints": null,
      "impact": "候选被删只剩中标的，评审过程就不可考了——「为什么是这张」会变成没有物证的口头历史。"
    },
    "anchors[].candidates[].file": {
      "cn": "候选文件",
      "what": "一份候选锚点资产的文件路径。",
      "does": "N 选 1 评审的物证单元，评委 contact sheet 的输入。",
      "writes": "anchors 阶段候选批次产出。",
      "reads": "G2 评审证据。",
      "gates": [],
      "constraints": null,
      "impact": "同 anchors[].file——指针在文件就得在。"
    },
    "anchors[].gen": {
      "cn": "锚点生成留痕",
      "what": "这个锚点生成过程的 GenRecord（模型/prompt/seed/成本等，子字段见 gen.* 词条）。",
      "does": "铁律 2 在 anchors 阶段的落点；落选候选的 gen 也保留（picked_from 类信息收编进 gen.note）。重做锚点时锁 seed 改 prompt 就从这里出发。",
      "writes": "anchors 阶段生成后回填。",
      "reads": "gen.trace 门（缺 model 名 warn）、成本 reconcile、重做时的参数起点。",
      "gates": [
        "gen.trace"
      ],
      "constraints": null,
      "impact": "缺留痕的锚点不可复跑——角色形象这种全片级资产没法复现，等于把一致性押在一张孤本图上。"
    },
    "anchors[].note": {
      "cn": "锚点备注",
      "what": "一致性备注与杂项说明（人读）。",
      "does": "记录跨镜头使用时的注意事项（如「夜间场景用 B 版配色」）。与 gen.note 分工：note 说怎么用，gen.note 说怎么来的。",
      "writes": "anchors 阶段。",
      "reads": "motion 生成装配、review。",
      "gates": [],
      "constraints": null,
      "impact": "纯人读；但关键使用约束只写在对话里不写在这里，下次续跑的人（或 agent）必然踩雷。"
    },
    "shot_groups[].id": {
      "cn": "镜头组 id",
      "what": "这个生成调度单元的标识（如 g01、g02）。",
      "does": "被引用的关节：shots[].group_ref 指它，seedance 生成计划按它组织，定点重做按它定位最小单元。",
      "writes": "storyboard 阶段划组时定。",
      "reads": "refs 门、groups.arithmetic 门、motion 生成计划。",
      "gates": [
        "refs",
        "groups.arithmetic"
      ],
      "constraints": "shot_groups 数组内唯一。",
      "impact": "改 id 不更新引用它的 group_ref，refs 门 error；组是 Seedance 通路的最小重做单元，id 是手术刀落点的坐标。"
    },
    "shot_groups[].shots": {
      "cn": "组成员镜头",
      "what": "本组包含的镜头 id 列表（按时间顺序）。",
      "does": "分组的实体内容。groups.arithmetic 门的三条硬检查都落在它上面：每个 seedance 镜头恰属一组（漏归/多属都 error）、组内 ≤5 镜、成员时长之和决定组时长。",
      "writes": "storyboard 阶段划组时填。",
      "reads": "groups.arithmetic 门、refs 门（镜头 id 存在性）、seedance 任务拆分。",
      "gates": [
        "groups.arithmetic",
        "refs"
      ],
      "constraints": "≤5 镜；成员必须是存在的 seedance 镜头 id；每镜全片恰属一组。",
      "impact": "镜头改名而组列表没跟上，refs 门抓到「镜头引用不存在」（estee 片校准实证）；加第 6 镜直接 error——拆分意味着另起一组、另设计一条接缝。"
    },
    "shot_groups[].provider": {
      "cn": "组 provider",
      "what": "本组走哪个生成引擎，默认 seedance。",
      "does": "目前分组语义为 Seedance 通路设计（单次 ≤15s 的引擎约束是它存在的原因）；预留给未来其它有同样调度约束的引擎。",
      "writes": "storyboard 阶段（默认 seedance）。",
      "reads": "motion 生成计划。",
      "gates": [],
      "constraints": "默认 seedance。",
      "impact": "改它等于换生成通路，组的算术约束（≤15s）是否还成立要重议——不同引擎的单次上限不同。"
    },
    "shot_groups[].duration_s": {
      "cn": "组时长（秒）",
      "what": "本组的声明总时长，通常等于成员镜头时长之和。",
      "does": "Seedance 单次生成上限 15s 的校验对象：超 15.25s（含 0.25s 容差）error。与成员之和不符（>0.25s）也 error——声明与算术必须自洽，不赌模型细心。",
      "writes": "storyboard 阶段按成员区间算出；motion 生成后如有实测修正可更新。",
      "reads": "groups.arithmetic 门。",
      "gates": [
        "groups.arithmetic"
      ],
      "constraints": "≤15s（+0.25s 容差）；与成员时长之和差 ≤0.25s。",
      "impact": "填小了引擎会在 15s 处截断动作（死尾/动作没完成的元凶之一）；填大了直接过不了门。它必须是从镜头区间算出来的，不是估出来的。"
    },
    "shot_groups[].duration_planned_s": {
      "cn": "组规划时长（秒）",
      "what": "storyboard 阶段计划的组时长，与实际 duration_s 分列。",
      "does": "规划与实际的分离让偏差可追踪：计划 12s 实产 10s，差值就是时长调和（裁切/变速/重做）的工程量。",
      "writes": "storyboard 阶段。",
      "reads": "motion 时长调和、review 复盘。",
      "gates": [],
      "constraints": null,
      "impact": "只记一边就没法回答「这条片哪里按计划走、哪里偏了」——偏差数据是校准路由与承诺的基础语料。"
    },
    "shot_groups[].seam_internal": {
      "cn": "组内接缝说明",
      "what": "组内镜头之间怎么衔接的自由文本说明（组内是连续时空，接缝通常由引擎连续生成保证）。",
      "does": "人读的工艺备注：组内多镜一次生成，镜头边界靠 prompt 设计（动作连贯/运镜接续），这里记设计意图。",
      "writes": "storyboard 阶段。",
      "reads": "motion prompt 设计、review。",
      "gates": [],
      "constraints": null,
      "impact": "组内接缝是 prompt 级问题，写在这里的意图是生成失败后排查的第一手资料。"
    },
    "shot_groups[].seam_out": {
      "cn": "组间接缝契约",
      "what": "本组与下一组之间怎么接：tail_relay（A 尾帧接力）/ hard_cut（B 硬切）/ transition（C 转场）/ none。",
      "does": "A/B/C 接缝契约的机读名：尾帧接力 = 拿本组末帧当下组首帧（时空连续）；硬切 = 叙事跳切；转场 = 有设计的过渡。接缝是 Seedance 片最容易穿帮的地方，所以它是声明级字段不是临时决定。",
      "writes": "storyboard 阶段声明；compose 按它执行。",
      "reads": "compose（接缝实现）、motion-continuity 知识包、review。",
      "gates": [],
      "constraints": "枚举：tail_relay / hard_cut / transition / none。",
      "impact": "声明 tail_relay 但没拿末帧当 references，接缝必穿帮——契约写了就要执行；改契约类型等于改该处的剪辑语法，牵连 edit.transitions 的词汇计数。"
    },
    "shot_groups[].seam_note": {
      "cn": "接缝意图备注",
      "what": "人读的接缝设计意图（为什么这里接力、为什么这里硬切），迁移时保留原文。",
      "does": "seam_out 是机读类型，seam_note 是它的人文注解——评审判断接缝是否服务叙事时读这里。",
      "writes": "storyboard 阶段。",
      "reads": "review / G2 评委语境。",
      "gates": [],
      "constraints": null,
      "impact": "纯人读；接缝穿得帮不帮，先比 note 的意图与成片的实际。"
    },
    "shot_groups[].note": {
      "cn": "组备注",
      "what": "本组的杂项说明（人读）。",
      "does": "调度备注、特殊约束、重做历史语境等。",
      "writes": "storyboard / motion 阶段。",
      "reads": "EP 续跑、review。",
      "gates": [],
      "constraints": null,
      "impact": "纯人读字段。"
    },
    "shots[].id": {
      "cn": "镜头 id",
      "what": "镜头的唯一标识，语义命名（如 s03_top1_card——序号 + 内容词）。",
      "does": "全 IR 被引用最多的键：anchor_refs、group_ref、voice_ref、overlay 的 shot_range/shot_refs、补丁寻址（shots[s03] 而非下标）、G2 评委扣分的引用锚，全靠它。一切引用靠 ID 是铁律——数组下标会随增删漂移，id 不会。",
      "writes": "storyboard 阶段创建镜头时定。",
      "reads": "refs 门（全局唯一性 + 各引用解析）、patch 寻址、ledger、评委报告引用校验、extract.py。",
      "gates": [
        "refs",
        "schema"
      ],
      "constraints": "shots 数组内唯一（schema 硬校验）；建议语义命名。",
      "impact": "改 id 是破坏性操作：所有指向它的引用（锚点、组、叠加层、ledger 决策语境）同步断。estee 片校准抓到 shot_groups 引用两个已改名镜头——手写 JSON 必然漂移，这正是写入层校验存在的理由。"
    },
    "shots[].t": {
      "cn": "镜头时间区间",
      "what": "镜头在全片的起止秒数 [start_s, end_s]，绑定 audio.timeline 的真实时间戳。",
      "does": "音频先行铁律的执行单位：区间从 timeline 来，不按剧本字数估。coverage 门要求全片镜头无缝隙（>0.06s 即 error）、无重叠、首镜从 0 开始、末镜止于音频总长（±0.5s）；visual.change 门盯单镜 >10.5s 无变化。",
      "writes": "storyboard 阶段按 timeline 分节绑定。",
      "reads": "timeline.coverage / visual.change / groups.arithmetic（时长求和）/ style.contract.plan（份额按时长计）/ compose 挂载 / extract.py。",
      "gates": [
        "timeline.coverage",
        "visual.change",
        "groups.arithmetic",
        "style.contract.plan"
      ],
      "constraints": "终点必须大于起点（schema 硬校验）。",
      "impact": "改一个 t，前后两镜的缝隙/重叠关系、所属组时长、provider 份额全部重算；为凑时长拉伸区间是铁律 3 明文禁止的形态（时长由音频自然定长，不为凑预设拉 content）。"
    },
    "shots[].voice_ref": {
      "cn": "音频分节引用",
      "what": "本镜头配哪一节旁白：指向 audio.timeline.sections 的某个 id（如 sec02）。",
      "does": "镜头与声音的绑定声明：它让「这 5 秒画面配这段话」成为可校验的引用关系，也是音画同步审查的锚点（评委 D5/D6 必查项）。",
      "writes": "storyboard 阶段绑区间时写。",
      "reads": "refs 门（sections 非空时强校验存在性）、compose 音画对位、G2 评委。",
      "gates": [
        "refs"
      ],
      "constraints": "必须指向存在的分节 id（timeline.sections 非空时）。",
      "impact": "指向不存在的分节，refs 门 error；uk-argentina 片的 25 处 refs error 就是这个字段指向的分节没回填进 IR——真实时间戳在外部对齐文件里不算数，IR 是唯一真相源。"
    },
    "shots[].intent": {
      "cn": "镜头意图",
      "what": "这个镜头要让观众知道什么、感到什么——一句话导演阐述。",
      "does": "来源路由的第一判据（铁律 7：意图优先，逐镜问哪种来源最能兑现它）；QC 语义自查的验收标准（生成结果兑现 intent 没有）；G2 评委证据包 manifest 里镜头事实的核心字段。",
      "writes": "storyboard 阶段。",
      "reads": "路由决策（ledger.decisions 理由）、shots[].qc.semantic 自查、G2 评委、extract.py。",
      "gates": [],
      "constraints": "schema 必填。",
      "impact": "intent 写空话（「展示信息」），路由就失去依据，QC 就没有标尺——「可以随意换题的模板味」这条宪法红线的检测起点，就是 intent 是否具体到换题不成立。"
    },
    "shots[].framing": {
      "cn": "景别/版式",
      "what": "镜头的取景与版式描述（全屏版式卡 / 特写 / 中景 / 数据面板……）。",
      "does": "framing.repeat 门的输入：连续 >2 镜同 framing 报 warn（视觉节奏单调的可码判投影）。也是 compose 版式实现的指令。",
      "writes": "storyboard 阶段。",
      "reads": "framing.repeat 门、compose、storyboard 自查第 3 项。",
      "gates": [
        "framing.repeat"
      ],
      "constraints": null,
      "impact": "全片一种版式连排，warn 会提醒但真正的裁判是 G2——版式节奏是品味问题，码判只能抓「连续相同」这个最低形态。"
    },
    "shots[].motion": {
      "cn": "运镜词",
      "what": "本镜头的镜头运动描述（推/拉/摇/移/跟/固定……），seedance 镜头必填。",
      "does": "「每镜一个主动作 + 一个运镜」纪律的可码判部分：seedance 镜头缺运镜词，intent.motion 门报 warn。无意图的运镜是宪法拒绝项——每个运动都要能回答「它让观众看见或感受到什么」。",
      "writes": "storyboard 阶段。",
      "reads": "intent.motion 门、seedance prompt 组装、storyboard 自查第 8 项。",
      "gates": [
        "intent.motion"
      ],
      "constraints": "seedance 镜头必填（缺了 warn 不是 error——语义质量交人/评委）。",
      "impact": "缺运镜词丢给引擎自由发挥，结果是不可复跑的随机运动；「静态场景描述」式镜头（无动作无运镜）是自查第 8 项的点名反模式。"
    },
    "shots[].source": {
      "cn": "镜头来源",
      "what": "本镜头的生产来源对象：provider（走哪条通路）+ template（声明型模板）+ params（方言参数）。",
      "does": "来源路由的落点：五源平权（MG 动画 / AI 视频 / 数字人 / 图片动效 / 实拍检索）逐镜选择，路由理由与备选记 ledger.decisions。声明型（hyperframes/image_motion）直接进 compose 不烘焙；烘焙型（seedance/avatar/footage）在 motion 阶段先产出实体文件。",
      "writes": "storyboard 阶段路由决策时写入。",
      "reads": "groups.arithmetic / intent.motion / baked.evidence / style.contract.*（声部、份额、图形连续段全按它计）/ execute（Rule Zero 分发）/ compose 翻译。",
      "gates": [
        "groups.arithmetic",
        "intent.motion",
        "baked.evidence",
        "style.contract.plan",
        "style.contract.compose"
      ],
      "constraints": "provider 枚举：hyperframes / seedance / image_motion / avatar / footage / tts / collage_broll。",
      "impact": "provider 决定这个镜头参与哪些门：选 seedance 就要归组、要运镜词、要烘焙证据；选声明型就进图形连续段与静态口径计数。要真运动的镜头路由到声明型是工艺欺骗（task_fit 归零）——路由错配是最贵的 storyboard 级错误。"
    },
    "shots[].source.provider": {
      "cn": "来源通路",
      "what": "七选一的生产通路：hyperframes（MG 动画）/ seedance（AI 视频）/ image_motion（图片动效）/ avatar（数字人）/ footage（实拍检索）/ tts / collage_broll（拼贴混合通路）。",
      "does": "门的分流键：seedance 镜受 groups.arithmetic + intent.motion + baked.evidence 管；avatar/seedance 的 qc_pass 要烘焙证据；hyperframes/image_motion 计入声明型图形连续段与静态口径；collage_broll 单列是因为映射成 seedance 会被组算术误伤（openai-78m 片校准实证）。",
      "writes": "storyboard 阶段。",
      "reads": "上述全部分流门 + execute 的 adapter 分发（Rule Zero：provider 未路由即拒绝执行）。",
      "gates": [
        "groups.arithmetic",
        "intent.motion",
        "baked.evidence",
        "style.contract.plan",
        "style.contract.compose"
      ],
      "constraints": "闭集枚举（schema Literal）。",
      "impact": "改 provider = 改生产工艺：归组要求、QC 证据要求、合同份额计数、静态口径全部跟着变。它是单镜头上牵动门最多的一个值。"
    },
    "shots[].source.template": {
      "cn": "声明型模板名",
      "what": "声明型镜头（hyperframes/image_motion）使用的版式模板标识（如 list-item-card）。",
      "does": "声明型镜头不烘焙，compose 阶段按模板名翻译成一个组件；模板是风格包版式资产的复用单元。",
      "writes": "storyboard 阶段（声明型镜头）。",
      "reads": "compose（组件翻译）、风格包版式库。",
      "gates": [],
      "constraints": null,
      "impact": "指向不存在的模板，compose 阶段才发现——storyboard 的自查越早覆盖它越便宜。"
    },
    "shots[].source.params": {
      "cn": "来源方言参数",
      "what": "该镜头的引擎/合同方言参数袋：voice（声部声明）/ pixel_narrative / ai_stylized / channel_url / 分辨率比例等，extra 允许。",
      "does": "合同门的主要读取点：声部在场性按 params.voice 计数（共享 provider 的声部靠它区分）；pixel-chronicle 的 pixel_narrative / ai_stylized trait 份额按它计；授权素材镜头的 channel_url 等可追溯字段按合同 required_params 查；no_effects 包禁的视觉效果参数也在这里查。",
      "writes": "storyboard 阶段声明（m1-v2 起 voice 必填）；motion 阶段引擎参数回填。",
      "reads": "style.contract.plan（声部/trait/素材可追溯/转场之外的全部参数检查）、style.contract.compose（forbidden_source_params）。",
      "gates": [
        "style.contract.plan",
        "style.contract.compose"
      ],
      "constraints": "合同有 footage_source.required_params 时，列出的键缺一不可。",
      "impact": "它是合同与 IR 之间的方言通道：不声明 voice，声部在场性校验降级为 warn（在场性失守）；乱标 trait 标记直接污染份额计算。schema 不没收长尾（方言是宝贵留痕），但合同认的键写错了就是违约。"
    },
    "shots[].anchor_refs": {
      "cn": "锚点引用",
      "what": "本镜头使用的锚点 id 列表（角色/产品/风格帧等一致性资产）。",
      "does": "角色/产品镜头必须挂锚点（seedance 通路硬要求）：生成时这些锚点作为 refs 喂给引擎，保证跨镜头同一张脸。whiteboard-generalist 的 craft 条款要求生成镜 ≥1 静帧锚。",
      "writes": "storyboard 阶段声明锚点需求；anchors 阶段锚点产出后确认。",
      "reads": "refs 门（存在性解析）、seedance 任务组装（refs 参数）、合同 craft 条款。",
      "gates": [
        "refs"
      ],
      "constraints": "每个 id 必须存在于 anchors[]。",
      "impact": "挂空引用 = refs error；该挂不挂，角色变脸在 review 被 G2 抓——「宁可重做一个镜头，也不放过角色变脸」的牺牲顺序说的就是这里省的事会在后面加倍还。"
    },
    "shots[].group_ref": {
      "cn": "所属镜头组",
      "what": "本镜头归属的 shot_groups id（Seedance 通路专属）。",
      "does": "与 shot_groups[].shots 互为正反的归组声明。groups.arithmetic 门以组列表为准校验「每镜恰属一组」，本字段是镜头侧的人读索引与 refs 校验对象。",
      "writes": "storyboard 阶段划组时。",
      "reads": "refs 门、motion 生成计划、extract.py。",
      "gates": [
        "refs",
        "groups.arithmetic"
      ],
      "constraints": "必须指向存在的组 id。",
      "impact": "与组列表不一致（镜说属 g01，g01 里没有它）是漂移而不是门 error——以组列表为准；但两侧都维护是迁移与手改时最先断的地方。"
    },
    "shots[].static_class": {
      "cn": "静态镜头标记",
      "what": "本镜头是否属「静态类」（HTML/图片动效等幻灯片语法来源 = true），是幻灯片风险口径的自报字段。",
      "does": "slides.risk 门的唯一输入：静态类连续 >2 镜 = 幻灯片化，error。它是自报字段，可能被无意或有意误标绕过——hf-breach 事故的核心争议正是「版式卡属本征静态所以不算幻灯片」的自我豁免。所以 review 阶段 measure-render.py 从成片反测静态持有，自报 false 实测判静 ≥3 镜即升 error，以实测为准。",
      "writes": "storyboard 阶段按来源性质标（声明型 = true）；review 发现误标时改片不改字段。",
      "reads": "slides.risk 门、style.contract.render 门（自报 vs 实测比对）、extract.py。",
      "gates": [
        "slides.risk",
        "style.contract.render"
      ],
      "constraints": "布尔；与实测矛盾时以实测为准（合同 inviolable 条款）。",
      "impact": "误标它是全仓教训最重的字段操作：13 个幻灯片镜头全标 false 就能绕过全部 IR 门（Codex 翻车片实证）。它是 slides.risk 对 m0 历史片都追溯适用的原因——标它不是分类杂务，是诚实性声明，实测层在背后盯着。"
    },
    "shots[].candidates": {
      "cn": "候选数",
      "what": "本镜头产出过的候选数量记录（整数）。",
      "does": "迭代强度的留痕：候选 3 说明这镜做过 N 选 1/多轮重试；归因时辅助判断质量波动来自哪里。",
      "writes": "motion 阶段（多候选生成后）。",
      "reads": "复盘、归因。",
      "gates": [],
      "constraints": null,
      "impact": "纯留痕字段。"
    },
    "shots[].status": {
      "cn": "镜头状态",
      "what": "镜头生命周期：planned（已规划）→ sourced（素材已检索）/ generated（已生成）→ qc_pass / qc_fail → redo（定点重做）。",
      "does": "状态机由 patch 写入层强制：新镜头只能 planned/sourced 入场；qc_pass 不许直接回 planned；redo 可从任意已生成态进入（定点重做入口）；置 generated 前必须先有 gen 留痕、置 qc_pass/fail 前必须先有 qc 结果——留痕不可事后补，状态先于证据是伪造留痕。",
      "writes": "storyboard 置 planned；motion 阶段随生成/QC 推进；定点重做置 redo（决策记 ledger.decisions）。",
      "reads": "patch 层转移校验（ILLEGAL_TRANSITION）、baked.evidence 门（qc_pass 查证据）、EP 续跑、extract.py（事件流）。",
      "gates": [
        "baked.evidence",
        "style.contract.render"
      ],
      "constraints": "枚举六值；非法转移被写入层拒绝（如 qc_pass → planned）。",
      "impact": "它是镜头级的进度真相：整片进度汇报、重做影响面、交付完整性都从它聚合。手改 status 跳过 QC（直接 qc_pass）没有 qc 块会被写入层拒；绕过写入层直改文件，等于回到手写 JSON 必然漂移的旧世界。"
    },
    "shots[].gen": {
      "cn": "镜头生成留痕",
      "what": "本镜头生成/检索过程的 GenRecord：模型、prompt、seed、参考、成本、耗时、实测时长、产物路径（子字段见 gen.* 词条）。",
      "does": "铁律 2 的核心载体：任何资产可复现的凭据。baked.evidence 门规定烘焙型镜头（seedance/avatar）qc_pass 必须有 gen.file（产物路径）和 duration_actual_s（ffprobe 实测，缺了 warn）。execute 框架生成后统一回填。",
      "writes": "motion 阶段，execute 框架 writeback（或 EP 经 patch 回填，置 generated 的前置）。",
      "reads": "baked.evidence 门、gen.trace 门、成本 reconcile、定点重做（锁 seed 改 prompt 的参数起点）、extract.py。",
      "gates": [
        "baked.evidence",
        "gen.trace"
      ],
      "constraints": "烘焙型 qc_pass 时 gen.file 必填。",
      "impact": "缺 gen 的镜头不可复跑、成本不可查、时长调和没依据——「我生成过了」不算数，出示证据才算（铁律 2）。estee 片 4 个 qc_pass 镜头缺 gen.file 就是手写时代的典型漂移。"
    },
    "shots[].qc": {
      "cn": "镜头质检结果",
      "what": "镜头级 QC 的记录对象：technical（技术检查）+ semantic（语义自查）。",
      "does": "每段烘焙落地即做镜头级 QC：技术检查（实际时长/黑帧/分辨率）+ 语义自查（是否兑现 intent/有无畸变/角色对得上锚点）。不合格重试 ≤2 次（锁 seed 改 prompt），仍败带 DEBT 停 review——禁静默降级换路。置 qc_pass/qc_fail 前必须先写 qc（写入层强制）。",
      "writes": "motion 阶段每条生成落地后。",
      "reads": "patch 层留痕前置校验、review、extract.py（QC 事件）、clip-qa.py 结果回填。",
      "gates": [],
      "constraints": "qc_pass/qc_fail 状态的前置条件（patch 层 ILLEGAL_TRANSITION 拦截空 qc）。",
      "impact": "QC 写「看着没问题」等于没 QC——technical 要有 ffprobe 级证据，semantic 要对着 intent 逐条答。它是单镜防线的留痕，防线之后的 G2 评委才会看到一部每镜都有人负责过的片子。"
    },
    "shots[].qc.technical": {
      "cn": "技术质检",
      "what": "技术维度检查结论：实际时长、黑帧、分辨率、死尾等客观项。",
      "does": "clip-qa.py 的码判结果（规格/死尾/接触表）与 ffprobe 实测落在这里；死尾判据是宪法红线「禁冻结帧补时长」的码判投影（尾段运动量相对判据）。",
      "writes": "motion 阶段 QC 时（clip-qa.py 结果 + ffprobe）。",
      "reads": "review、定点重做定位。",
      "gates": [],
      "constraints": null,
      "impact": "技术项是码判能兜底的——这里写的东西应该能被 clip-qa 重跑复现，写不出证据的结论不算检查。"
    },
    "shots[].qc.semantic": {
      "cn": "语义质检",
      "what": "语义维度自查结论：是否兑现 intent、有无畸变、角色是否对得上锚点。",
      "does": "码判判不了的部分由生成者自查（是否兑现意图是语义判断）；但它是对着 intent 逐条回答的结构化自查，不是感觉。",
      "writes": "motion 阶段 QC 时。",
      "reads": "review、G2 评委的对照材料。",
      "gates": [],
      "constraints": null,
      "impact": "语义自查放水的镜头会在 G2 成片门被隔离评委重新抓出——那时修复成本已经乘了compose 与渲染的系数。"
    },
    "edit.transitions": {
      "cn": "转场词汇表",
      "what": "全片允许使用的转场种类清单（如 hard_cut、tail_relay、fade）。",
      "does": "分镜阶段在 edit 段声明本片用哪几种转场。宪法口径是「转场词汇保持克制且有语义」：种类越多越像模板拼贴，所以 G1 直接数种类。",
      "writes": "storyboard 阶段由 EP 写入（kuleshov-ir patch）。",
      "reads": "compose 按清单执行；edit.transitions 门、style.contract.plan（包级 transitions_max 上限）复验。",
      "gates": [
        "edit.transitions",
        "style.contract.plan",
        "style.contract.compose"
      ],
      "constraints": "全片转场 ≤ 4 种（G1 硬门）；风格包可在合同里压到更低。",
      "impact": "加第 5 种转场 → edit.transitions 门直接 error，compose 被拦在渲染前。历史豁免案例：samsung 片 6 种转场，是用户裁决接受的历史豁免，不是通例。"
    },
    "edit.lut": {
      "cn": "全片统一调色（LUT）",
      "what": "一条应用到全片的色彩查找表，把多源素材拉进同一个色彩世界。",
      "does": "MG 动画、AI 视频、检索实拍本来色相各异，LUT 是「未经缝合的 AI 塑料感」的解药之一（与 grain、构图、节奏并列）。compose 阶段统一施加。",
      "writes": "storyboard/compose 阶段按风格包 playbook 选定。",
      "reads": "compose 合成；style.contract.compose 门校验是否按合同施加。",
      "gates": [
        "style.contract.compose"
      ],
      "constraints": "纸感做旧这类风格只许活在 compose 层 LUT，不进生成提示词（pixel-chronicle 包的明确纪律）。",
      "impact": "换掉或去掉 LUT → 多源素材色彩漂移，review 阶段 palette_drift_max 实测可能超标；等于拆掉了缝合层。"
    },
    "edit.grain": {
      "cn": "颗粒层",
      "what": "叠加在全片上的胶片颗粒/噪点纹理。",
      "does": "与 LUT 并列的缝合手段：给过于干净的 AI 画面加一层统一的物理质感，压塑料感。",
      "writes": "storyboard/compose 阶段。",
      "reads": "compose 合成；style.contract.compose 门。",
      "gates": [
        "style.contract.compose"
      ],
      "constraints": null,
      "impact": "去掉颗粒 → AI 素材与实拍的质感差重新暴露，属「未经缝合的 AI 塑料感」反模式，G2 评委会扣分。"
    },
    "edit.loudness_lufs": {
      "cn": "响度目标（LUFS）",
      "what": "全片混音的响度标准值，默认 −14 LUFS（平台交付口径）。",
      "does": "compose 混音按此目标调平；review 的 L0 仪器用 loudness 实测复验，不是自报就算数。",
      "writes": "storyboard 阶段（通常沿用默认 −14）。",
      "reads": "compose 混音；review L0 响度实测。",
      "gates": [
        "style.contract.render"
      ],
      "constraints": "默认 −14 LUFS；改动属于交付口径变化，要进 ledger.decisions。",
      "impact": "改这个目标 → 整条混音返工；实测响度与新目标不符 → review L0 拦下。"
    },
    "edit.ducking": {
      "cn": "音乐闪避参数",
      "what": "配音出现时自动压低 BGM 音量的规则（侧链压缩思路）。",
      "does": "保证 narration 永远清晰可懂：人声起、音乐退，人声停、音乐回。参数含压多少、起止速度。",
      "writes": "storyboard/compose 阶段。",
      "reads": "compose 混音。",
      "gates": [],
      "constraints": null,
      "impact": "关掉 ducking → BGM 盖人声，review 听感项（G2 D 维度）掉分；这是「真实音频的呼吸」的一部分。"
    },
    "ledger.decisions": {
      "cn": "决策台账",
      "what": "全片所有选源、重做、降级、删改决策的只增流水账。",
      "does": "每条 {id, date, decision, stage, why, supersedes}。选风格包的路由结果、改门控字段的 revision、合同带宽内调整（contract_amendments）都自动落在这里。它是「禁静默降级」的物证：评委与用户能看到每一次转向及理由。",
      "writes": "kuleshov-ir patch 自动追加（门控字段 revision、amendments），EP 按 SOP 追加。",
      "reads": "review 复盘、G2 评委背景、续跑时的决策溯源。",
      "gates": [],
      "constraints": "append-only：set/remove 已有条目一律被写入层拒绝（LEDGER_IMMUTABLE）；修正历史 = 追加一条带 supersedes 指向旧 id 的新条目。",
      "impact": "想「改」一条旧决策 → 只能追加新条目，历史永远可查；事后补造留痕在写入层就是不可能的（铁律 2）。"
    },
    "ledger.costs": {
      "cn": "成本台账",
      "what": "每一笔真金白银的生成花费流水。",
      "does": "每条 {id, date, stage, item, model, request_id, cost_usd, note}。request_id 是向 provider 反查账单的凭据。budget_guard 门拿合计对 meta.budget.cap_usd。",
      "writes": "execute 适配器在生成成功后自动追加；手工链路按 SOP 补记。",
      "reads": "budget_guard 门、review 成本总结、out/COSTS.md。",
      "gates": [
        "budget"
      ],
      "constraints": "append-only，同 ledger.decisions。",
      "impact": "漏记一笔 → 留痕不全（铁律 2 违规），预算口径失真；成本只记账，不许自动把「更便宜」当「更合适」（铁律 7）。"
    },
    "ledger.gates": {
      "cn": "质量门记录",
      "what": "每一次质量门执行的结果留痕，过不过都记。",
      "does": "每条 {id, date, stage, check, result, evidence}。result 是自由文本（pass / 证据摘要 / 拦截原因），evidence 指向证据文件。G2 评委的各轮 verdict 也以 judge-report 形式归档。",
      "writes": "各阶段门执行后由 EP/工具写入。",
      "reads": "review 判定能否交付、复盘事故、G2 校准。",
      "gates": [],
      "constraints": "append-only；跳门本身就是降级（铁律 5 明列 hero-frame 门/评委门被跳过属降级）。",
      "impact": "少一条门记录 = 少一份证据，delivered 的前置条件「零未决违约」无法自证——片子停在 review。"
    },
    "overlays[].id": {
      "cn": "叠加层标识",
      "what": "一个叠加层（数据卡、角标、字幕条等）的全局唯一 id。",
      "does": "IR 铁律「一切引用靠 ID」在叠加层上的投影；patch 寻址 overlays[oid] 靠它。",
      "writes": "storyboard 阶段。",
      "reads": "kuleshov-ir patch/validate。",
      "gates": [
        "refs"
      ],
      "constraints": "全局唯一（schema 校验）。",
      "impact": "改 id → 指向它的 patch 选择器全部落空。"
    },
    "overlays[].type": {
      "cn": "叠加层类型",
      "what": "叠加层的种类（数据卡/角标/字幕/脚注等）。",
      "does": "compose 按类型选版式工艺；style.contract.compose 门按类型核对合同要求（如角标级信息豁免底板禁令的范围）。",
      "writes": "storyboard 阶段。",
      "reads": "compose；style.contract.compose 门。",
      "gates": [
        "style.contract.compose"
      ],
      "constraints": "底板禁令：数据卡/字幕一律不许带深色底框，唯一豁免是角标级信息（lint ④）。",
      "impact": "把一个数据卡标成角标类型 → 可能骗过底板豁免，lint ④ 的语义边界被侵蚀——类型是机器判豁免的依据，标错即违规。"
    },
    "overlays[].intent": {
      "cn": "叠加层意图",
      "what": "这个叠加层要让观众看见/理解什么。",
      "does": "与镜头 intent 同构：一屏只讲一个重点，文字要被设计。G2 评委按 intent 兑现度扣分。",
      "writes": "storyboard 阶段。",
      "reads": "compose 版式设计、G2 评审。",
      "gates": [],
      "constraints": null,
      "impact": "意图空泛 → 版式失去裁决依据，模板味（宪法拒绝项）从这开始。"
    },
    "overlays[].text": {
      "cn": "叠加层文本",
      "what": "叠加层实际显示的文字内容。",
      "does": "compose 渲染的文本源；字幕类文本受「禁标点」纪律约束（句中停顿用全角空格），lint ⑤⑦ 机器判。",
      "writes": "storyboard/compose 阶段。",
      "reads": "compose；kuleshov-lint ⑤；style.contract.compose 门。",
      "gates": [
        "style.contract.compose"
      ],
      "constraints": "字幕不带标点（用户拍板，无例外）；时间敏感词受 lint ②约束。",
      "impact": "文本里加标点 → lint ⑤ 直接 error 拦渲染；改文本 → footnote-border 重叠风险（lint ③）需复验。"
    },
    "overlays[].shot_range": {
      "cn": "叠加层镜头区间",
      "what": "叠加层生效的连续镜头区间 [起始镜头id, 结束镜头id]。",
      "does": "compose 按它在时间轴上挂载/卸载叠加层；与 shot_refs 二选一（连续区间用它）。",
      "writes": "storyboard 阶段。",
      "reads": "compose 挂载；refs 门校验引用完整性。",
      "gates": [
        "refs"
      ],
      "constraints": "引用的镜头 id 必须存在（G1 refs 硬门）。",
      "impact": "删掉区间内的某个镜头 → refs 门 error；调整镜头顺序 → 区间语义漂移，叠加层可能挂错位置。"
    },
    "overlays[].shot_refs": {
      "cn": "叠加层镜头引用列表",
      "what": "叠加层生效的非连续多镜头引用（与 shot_range 二选一）。",
      "does": "给「跨章节重复出现」的叠加层（如回收母题）用的稀疏挂载方式。",
      "writes": "storyboard 阶段。",
      "reads": "compose 挂载；refs 门。",
      "gates": [
        "refs"
      ],
      "constraints": "与 shot_range 互斥；引用 id 必须可解析。",
      "impact": "同 shot_range：镜头改名/删除直接触发 refs error。"
    },
    "overlays[].scope": {
      "cn": "叠加层作用域",
      "what": "标 \"global\" 表示全片常驻层（如台标），否则由 shot_range/shot_refs 定位。",
      "does": "区分「全片层」与「局部层」；全片层参与 compose 的全局版式避让。",
      "writes": "storyboard 阶段。",
      "reads": "compose。",
      "gates": [],
      "constraints": null,
      "impact": "把局部层标成 global → 全片版式都要给它让位，可能压出 footnote-border 重叠（lint ③）。"
    },
    "overlays[].source": {
      "cn": "叠加层来源",
      "what": "生成这个叠加层素材的 provider 名。",
      "does": "声明型叠加层同样需要来源留痕（字体/图形系统或图像生成）。",
      "writes": "storyboard 阶段。",
      "reads": "compose、留痕审计。",
      "gates": [],
      "constraints": null,
      "impact": "换 provider 不改这里 → 留痕与实际生产不符（铁律 2）。"
    },
    "overlays[].status": {
      "cn": "叠加层状态",
      "what": "叠加层的生产状态标记。",
      "does": "与镜头状态机同思路的轻量版：跟踪这层是计划中还是已落地。",
      "writes": "storyboard/compose 阶段。",
      "reads": "续跑判断、review。",
      "gates": [],
      "constraints": null,
      "impact": "状态与实际产物不符 → 续跑会误判哪些层还要做。"
    },
    "overlays[].note": {
      "cn": "叠加层备注",
      "what": "自由文本补充（版式特殊处理、豁免理由等）。",
      "does": "底板豁免等例外必须留痕的地方之一（另一个是 CSS 里的 lint-allow-panel 注释）。",
      "writes": "storyboard/compose 阶段。",
      "reads": "review、G2。",
      "gates": [],
      "constraints": null,
      "impact": "豁免只写在这里不写 CSS 注释 → lint ④ 照样拦；两处置痕缺一不可。"
    },
    "gen.model": {
      "cn": "生成模型名（留痕）",
      "what": "这次生成实际用的模型/通路全名（含网关方言，如 fal 队列、neodrop 等）。",
      "does": "GenRecord 的必填锚点：没有它，这条生成不可复跑、成本不可反查。schema 宽容允许 extra 方言字段共存，但 model 不许缺。",
      "writes": "execute 适配器/生成工具在生成成功后回填。",
      "reads": "gen.trace 门、review 复盘、复跑时的工艺还原。",
      "gates": [
        "gen.trace"
      ],
      "constraints": "必填；留痕与动作同时发生（铁律 2），不许事后补造。",
      "impact": "缺 model → gen.trace 门 warn；换模型不改这里 = 假留痕，复跑会得到完全不同的东西。"
    },
    "gen.prompt": {
      "cn": "完整生成提示词",
      "what": "这次生成实际提交的完整 prompt 文本（长 prompt 用 prompt_file 落盘，二选一）。",
      "does": "可复跑的核心：镜头出问题做定点手术时，改的就是这里。它必须与实际提交一字不差。",
      "writes": "生成工具回填。",
      "reads": "重做时的最小改动单元、review、G2 证据包。",
      "gates": [
        "gen.trace"
      ],
      "constraints": "与 prompt_file 二选一；风格纪律（如像素包「做旧不进提示词」）在 prompt 层执行。",
      "impact": "prompt 与实际提交不符 = 留痕造假；改 prompt 重做镜头是最便宜的定点修复路径（铁律 8）。"
    },
    "gen.prompt_file": {
      "cn": "提示词文件指针",
      "what": "长 prompt 落盘后的项目相对路径（与 gen.prompt 二选一）。",
      "does": "超长提示词不塞进 JSON，保持 film.json 可读；内容同样算留痕。",
      "writes": "生成工具回填。",
      "reads": "复跑、review。",
      "gates": [
        "gen.trace"
      ],
      "constraints": "与 gen.prompt 二选一。",
      "impact": "指针悬空（文件丢失）→ 该镜头无法原样复跑。"
    },
    "gen.seed": {
      "cn": "随机种子",
      "what": "本次生成的随机种子。",
      "does": "复跑一致性的关键变量：同 prompt 同 seed 才能谈「重跑出一样的候选」。",
      "writes": "生成工具回填。",
      "reads": "复跑、N-of-1 候选对比。",
      "gates": [],
      "constraints": null,
      "impact": "缺 seed → 每次复跑都是新抽签，定点手术变成重新赌博。"
    },
    "gen.params": {
      "cn": "引擎参数包",
      "what": "resolution/ratio/quality/duration 等引擎方言参数（schema 收编常见键，允许 extra 长尾）。",
      "does": "生成规格留痕。style.contract.plan/compose 门会抽查其中的合同相关键（如 channel_url、比例）。宽容设计是有意的：引擎方言是宝贵留痕，不被没收。",
      "writes": "生成工具回填。",
      "reads": "style.contract.plan/compose 门、复跑。",
      "gates": [
        "style.contract.plan",
        "style.contract.compose"
      ],
      "constraints": "Seedance 三条易错契约已固化进 seedance.py：duration 必须在 metadata 内、ratio 不许省略、越界时长本地拦截。",
      "impact": "改 ratio/resolution → 画幅承诺（meta.aspect）与版式避让全部要重核；provider 参数被悄悄改掉属禁静默降级（铁律 5）。"
    },
    "gen.refs": {
      "cn": "参考资产引用",
      "what": "本次生成引用的锚点/参考的 IR id 列表。",
      "does": "角色一致性的证据链：这个镜头用了哪几张锚点图，写在 refs 里才能回溯「变脸」事故的责任环。",
      "writes": "生成工具回填。",
      "reads": "refs 门、review 事故定位。",
      "gates": [
        "refs",
        "gen.trace"
      ],
      "constraints": "引用必须可解析（refs 硬门）。",
      "impact": "锚点重做换 id → 所有 refs 指向旧 id 的镜头要重核；refs 缺失 = 一致性证据链断裂。"
    },
    "gen.request_id": {
      "cn": "请求凭据号",
      "what": "provider 返回的请求 id（Seedance x-oneapi-request-id、TTS 等）。",
      "does": "成本反查与故障申诉的凭据：账单对不上、生成异常，都拿它找 provider。seedance.py 逐条落盘可断点续提也靠它。",
      "writes": "生成工具回填。",
      "reads": "成本对账、故障排查。",
      "gates": [],
      "constraints": null,
      "impact": "缺 request_id → 这笔花费成了无凭据支出，成本台账失去审计性。"
    },
    "gen.task_id": {
      "cn": "任务号",
      "what": "异步生成平台（队列型）的任务 id。",
      "does": "submit/poll/下载三段式链路的续提凭据：进程断了也能按 task_id 把已提交的任务收回来。",
      "writes": "生成工具回填。",
      "reads": "断点续提、故障排查。",
      "gates": [],
      "constraints": null,
      "impact": "缺 task_id → 中断只能重提重花钱，断点续提失效。"
    },
    "gen.date": {
      "cn": "生成日期",
      "what": "本次生成发生的日期（ISO）。",
      "does": "留痕的时间锚：事件流重建、工艺版本（pipeline_version）对应、成本按日对账都靠它。",
      "writes": "生成工具回填。",
      "reads": "事件流排序、review 复盘。",
      "gates": [],
      "constraints": "天粒度（ledger 全仓统一）。",
      "impact": "缺日期 → 该生成在生产时间线上「失踪」，复盘断档。"
    },
    "gen.cost_usd": {
      "cn": "单次生成成本",
      "what": "这一次生成的美元成本。",
      "does": "预算电表的原子单位；与 ledger.costs 的台账条目互证。网关未回单价时按公开价估算并在 note 里说明。",
      "writes": "生成工具/适配器回填。",
      "reads": "budget_guard 门、成本总结。",
      "gates": [
        "budget"
      ],
      "constraints": "花了就必须记（铁律 2）；估算要注明口径。",
      "impact": "漏记 → budget_guard 口径失真，「先写 IR 再花钱」的资源闭环破裂。"
    },
    "gen.wallclock_s": {
      "cn": "墙钟耗时",
      "what": "本次生成实际等待的秒数。",
      "does": "产能与排期依据：哪种通路慢、慢多少，排产时按这个而不是按想象。",
      "writes": "生成工具回填。",
      "reads": "排期复盘、通路选型参考。",
      "gates": [],
      "constraints": null,
      "impact": "纯留痕字段，不影响门；缺失只让排期失去实测依据。"
    },
    "gen.duration_actual_s": {
      "cn": "实测时长",
      "what": "烘焙型产物（视频/音频）用 ffprobe 实测出来的真实时长。",
      "does": "「自报字段与实测冲突以实测为准」的落脚点：申请 5s 给了 4.6s 是常态，时间轴挂载必须按实测值。烘焙型镜头必填。",
      "writes": "生成后由 QC/工具实测回填。",
      "reads": "compose 挂载点计算、timeline.coverage 门、clip-qa 死尾判据。",
      "gates": [
        "baked.evidence",
        "timeline.coverage"
      ],
      "constraints": "烘焙型必填（ffprobe 实测，不许用申请值冒充）。",
      "impact": "用申请时长当实测 → 镜头区间算错，timeline.coverage 缝隙/重叠，全片时钟错位。"
    },
    "gen.file": {
      "cn": "产物路径",
      "what": "生成产物文件的项目相对路径（如 shots/s05.mp4）。",
      "does": "产物与留痕的连接点；compose 按它挂载，baked.evidence 门按它验「烘焙型镜头有文件、有实测」。",
      "writes": "生成工具回填。",
      "reads": "compose、baked.evidence 门、clip-qa。",
      "gates": [
        "baked.evidence"
      ],
      "constraints": "项目目录相对路径。",
      "impact": "qc_pass 但缺 gen.file 是真实抓到过的事故（estee 片）——门过不了，镜头等于没交付。"
    },
    "gen.note": {
      "cn": "生成备注",
      "what": "自由文本补充：候选选拔过程、估算口径、异常说明。",
      "does": "留痕的人性层：为什么这条候选赢了、成本是估算的还是实报的，写在这里。",
      "writes": "生成工具/EP。",
      "reads": "review、复盘。",
      "gates": [],
      "constraints": null,
      "impact": "纯留痕；缺的代价是复盘时丢上下文。"
    }
  },
  "contracts": {
    "contract.schema": {
      "cn": "合同格式版本",
      "what": "style-contract@1 这类格式标识。",
      "does": "style.contract.schema 门按它判断合同形状是否可解析。",
      "writes": "风格包作者（生产期对生产 agent 只读，守卫钩拦截）。",
      "reads": "style.contract.schema 门。",
      "gates": [
        "style.contract.schema"
      ],
      "constraints": "生产期只读。",
      "impact": "格式漂移 → 合同整份不可解析，所有 contract 门失效。"
    },
    "contract.style_pack": {
      "cn": "合同所属风格包",
      "what": "本合同绑定的风格包名。",
      "does": "与项目 meta.style_pack 对上才加载这份合同。",
      "writes": "风格包作者。",
      "reads": "kuleshov-ir validate（按 meta.style_pack 选合同）。",
      "gates": [
        "style.contract.schema"
      ],
      "constraints": "与 meta.style_pack 必须一致。",
      "impact": "名实不符 → 合同加载错包，阈值全部张冠李戴。"
    },
    "contract.source": {
      "cn": "合同来源说明",
      "what": "这份合同从哪来（playbook 散文→机器合同的编译记录、对应事故/升级计划）。",
      "does": "合同不是天降数字：每个阈值背后有出处（事故复盘、实测标定）。",
      "writes": "风格包作者。",
      "reads": "合同维护者、评委。",
      "gates": [],
      "constraints": null,
      "impact": "纯文档字段；它存在本身提醒改阈值的人：数字有出处，不许拍脑袋。"
    },
    "contract.denominators": {
      "cn": "份额分母口径",
      "what": "一切声部份额的分母 = audio.timeline.duration_s（真实音频总长）的声明。",
      "does": "统一度量衡：provider 份额按镜头区间时长分区求和（每镜恰一 provider 互斥），trait 份额按镜头标记求和（可重叠）。没有统一分母，份额阈值就是橡皮尺。",
      "writes": "风格包作者。",
      "reads": "style.contract.plan/render 门的计算。",
      "gates": [
        "style.contract.plan",
        "style.contract.render"
      ],
      "constraints": "分母锚定真实音频时钟（铁律 3 的合同投影）。",
      "impact": "音频改时长 → 所有份额重算；分母口径一改，全合同阈值等比漂移。"
    },
    "contract.amend_policy": {
      "cn": "修订纪律",
      "what": "合同数值只可在各自 amend 带宽内调整的规则声明。",
      "does": "调整走 meta.contract_amendments（自动记 ledger，评委可见）；声部不可删除；越出带宽 = 合同违约，只能改片或带 contract_violation 停在 review，禁 delivered。",
      "writes": "风格包作者。",
      "reads": "style.contract.amend 门、EP。",
      "gates": [
        "style.contract.amend"
      ],
      "constraints": "agent 不能改合同给自己放行（铁律 5）。",
      "impact": "越带宽调整 → contract_violation，片子钉死在 review；这是「机器验事实」对「自我解释」的封堵。"
    },
    "contract.plan": {
      "cn": "计划段（分镜期门槛）",
      "what": "storyboard 阶段要过的合同预检集合：声部份额、trait 份额、时长类上限。",
      "does": "在花钱之前用镜头计划算账：每个必需视觉声部的时长份额是否达标、被禁声部是否混入。kuleshov-ir validate 的 style.contract.plan 门执行，零 error 才放行。",
      "writes": "风格包作者。",
      "reads": "style.contract.plan 门。",
      "gates": [
        "style.contract.plan"
      ],
      "constraints": "调整后必须仍在 amend 带宽内。",
      "impact": "删一个必需声部 → plan 门 error 直接拦在 storyboard，一分钱都还没花——这正是它的设计目的。"
    },
    "contract.plan.provider_share": {
      "cn": "provider 时长份额",
      "what": "各来源通路（seedance/footage/hyperframes…）占全片时长的份额上下限。",
      "does": "防止「全片套一种低成本模板」：真运动声部有下限，便宜声部有上限。份额按镜头区间时长求和，分母是真实音频总长。",
      "writes": "风格包作者。",
      "reads": "style.contract.plan 门。",
      "gates": [
        "style.contract.plan"
      ],
      "constraints": "每镜恰属一个 provider（互斥求和）。",
      "impact": "把镜头从 seedance 改路由到 footage → 两类份额同时变化，可能顶破上限或击穿下限。"
    },
    "contract.plan.voices": {
      "cn": "视觉声部定义",
      "what": "本包必需的视觉声部清单（角色定位 + 绑定的 providers + 份额）。",
      "does": "「让多种素材成为同一种导演语言」的合同形态：声部是角色，provider 是演员。case-file 等包按声部组织（如「隐喻间奏」）。",
      "writes": "风格包作者。",
      "reads": "style.contract.plan 门、storyboard 路由。",
      "gates": [
        "style.contract.plan"
      ],
      "constraints": "声部不可删除（amend_policy 明列）。",
      "impact": "删掉一个声部 = 违约，无带宽可谈；三声部压单声部事故（hf-breach 复盘）正是这份合同的诞生原因。"
    },
    "contract.plan.traits": {
      "cn": "trait 份额",
      "what": "跨 provider 的叙事特质份额（如 pixel_narrative 像素叙事的占比下限）。",
      "does": "trait 按镜头标记求和，可跨 provider 重叠——它管的是「叙事身份」而非「来源」。像素包的立身之本就是 pixel_narrative 份额下限。",
      "writes": "风格包作者。",
      "reads": "style.contract.plan 门。",
      "gates": [
        "style.contract.plan"
      ],
      "constraints": "inviolable 明列 trait 下限不可击穿带宽。",
      "impact": "把像素镜头换成实拍 → trait 份额击穿下限，即违约：像素是叙事主体不是皮肤。"
    },
    "contract.plan.graphics_run_max_s": {
      "cn": "图形段最长连续秒数",
      "what": "连续图形/MG 段的最长允许时长。",
      "does": "防止长时间单质画面：超过就要换声部，落实「每 8–10 秒一次有意义的视觉变化」。",
      "writes": "风格包作者。",
      "reads": "style.contract.plan 门。",
      "gates": [
        "style.contract.plan"
      ],
      "constraints": null,
      "impact": "排一段超长 MG → plan 门拦下，必须插其他声部切开。"
    },
    "contract.plan.transitions_max": {
      "cn": "转场种类包级上限",
      "what": "本风格包允许的最大转场种类数（≤ 全仓硬上限 4）。",
      "does": "包级口味收紧：全仓 G1 给 4，包可以更低。",
      "writes": "风格包作者。",
      "reads": "style.contract.plan 门。",
      "gates": [
        "style.contract.plan"
      ],
      "constraints": "不得高于全仓 edit.transitions 门的 4。",
      "impact": "转场数超过包级上限 → plan 门 error，即使没过全仓 4 的红线。"
    },
    "contract.render": {
      "cn": "渲染复验段",
      "what": "review 阶段用终渲实测数据复验的阈值集合。",
      "does": "计划阶段的承诺，渲染后用 measure-render.py 的实测（render-metrics.json）兑现复验——自报字段与实测冲突以实测为准。",
      "writes": "风格包作者。",
      "reads": "style.contract.render 门。",
      "gates": [
        "style.contract.render"
      ],
      "constraints": "证据只认 evidence/render-metrics.json。",
      "impact": "storyboard 勉强过 plan 门但执行走样 → render 门在终渲后抓回，回责任阶段手术。"
    },
    "contract.render.static_hold_ratio_max": {
      "cn": "静态持有占比上限",
      "what": "单镜/全片静止画面占比的实测上限。",
      "does": "「幻灯片伪装成视频」的码判投影：Ken Burns 慢推不算运动，实测静止超线即违约。china 片 s06 就是实测 0.755 被评委点名的案例。",
      "writes": "风格包作者。",
      "reads": "style.contract.render 门（数据来自 render-metrics.json）。",
      "gates": [
        "style.contract.render"
      ],
      "constraints": null,
      "impact": "静态占比超标 → render 门 error，回 motion/compose 重做该镜。"
    },
    "contract.render.min_video_elements": {
      "cn": "最少真视频元素数",
      "what": "终渲里真实运动素材（视频元素）的数量下限。",
      "does": "防「全片静帧」的最后防线：真运动声部必须在成片里数得出来。",
      "writes": "风格包作者。",
      "reads": "style.contract.render 门。",
      "gates": [
        "style.contract.render"
      ],
      "constraints": null,
      "impact": "真视频元素不足 → 说明真运动被入场动画冒充（铁律 5 明列的降级），回 storyboard 重路由。"
    },
    "contract.render.palette_drift_max": {
      "cn": "跨镜头主色漂移上限",
      "what": "相邻镜头主色调允许的最大漂移量。",
      "does": "「多源素材缝合同一世界」的实测判据：LUT/颗粒没统一好，主色就会跳。",
      "writes": "风格包作者。",
      "reads": "style.contract.render 门。",
      "gates": [
        "style.contract.render"
      ],
      "constraints": null,
      "impact": "漂移超标 → 多半是 LUT/颗粒缝合失效，回 compose 重做统一层。"
    },
    "contract.inviolable": {
      "cn": "不可违条款",
      "what": "本包没有带宽、不可修订的红线条文列表。",
      "does": "与 amend 带宽对称：带宽内可调，inviolable 无例外（如「反模式一票否决清单不可由 agent 解释豁免」「实测优先于自报」）。",
      "writes": "风格包作者。",
      "reads": "EP、评委。",
      "gates": [
        "style.contract.amend"
      ],
      "constraints": "无带宽、无例外。",
      "impact": "违反 inviolable = contract_violation，只能改片；任何解释都不能豁免——这是合同对「话术」的最后封堵。"
    }
  },
  "tools": {
    "kuleshov-ir": {
      "cn": "Film IR CLI",
      "what": "film.json 的唯一合法写入口：read/patch/validate/execute 四动词 + new/migrate。原子写、文件锁、乐观锁 revision、ledger 只增、G1 门套件全在这里。",
      "stage": "全程",
      "reads_writes": "读写 film.json 全部字段；validate 只读不改文件。"
    },
    "tools/route-style.py": {
      "cn": "风格路由器",
      "what": "三层选包：硬规则排除 → 能力卡打分 → 置信兜底，出 Top3 + 理由 + 排除原因；--check 跑路由回归考卷。",
      "stage": "brief",
      "reads_writes": "读 routing.json 特征与 styles/ 能力卡；结果原样进 ledger.decisions。"
    },
    "tools/preflight.sh": {
      "cn": "能力预检",
      "what": "开工前摸清 provider 能力（TTS/检索/评委/渲染/ffmpeg/IR CLI），写 capabilities.json；missing 的通路 storyboard 不许路由。",
      "stage": "brief",
      "reads_writes": "写 capabilities.json。"
    },
    "tools/route-style.py --check": {
      "cn": "路由回归",
      "what": "用 styles/routing-cases.json 考卷验证路由层没漂移。",
      "stage": "brief",
      "reads_writes": "读 routing-cases.json。"
    },
    "tools/kuleshov-lint.py": {
      "cn": "合成硬 lint ①–⑦",
      "what": "compose 层七条机器门：woff2 字体/时间敏感词/脚注边框重叠/组件底板禁令/字幕标点/GSAP 供应/字幕外挂 sidecar。error 拦渲染。",
      "stage": "compose/review",
      "reads_writes": "读 compose/；宪法拒绝项（底板、标点字幕）的码判投影。"
    },
    "tools/measure-render.py": {
      "cn": "终渲反测",
      "what": "从 final.mp4 反向实测静态持有、媒体使用、响度、跨镜头主色漂移，写 evidence/render-metrics.json。",
      "stage": "review",
      "reads_writes": "读 out/final.mp4；写 evidence/render-metrics.json（render 合同门的唯一证据源）。"
    },
    "tools/make-vtt.py": {
      "cn": "外挂字幕生成",
      "what": "same-source 字幕：剧本文本 + 强制对齐字戳 → out/final.vtt，剥光标点。禁 ASR 文本、禁手写。",
      "stage": "compose",
      "reads_writes": "读 script/audio 对齐；写 out/final.vtt。"
    },
    "tools/judge/build_evidence_pack.py": {
      "cn": "评委证据包",
      "what": "为 G2 隔离评委打包纯证据（contact sheet、逐镜中帧、音频、manifest），零创作理由——评委不读解释。",
      "stage": "hero_frames/review",
      "reads_writes": "读 shots/compose/out；写 evidence/judge-pack*/。"
    },
    "tools/judge/judge.py": {
      "cn": "G2 评审执行",
      "what": "出题（--task）→ 隔离子代理按 D1–D9 评分 → --finalize 确定性裁决，出 judge-report-*.json。",
      "stage": "hero_frames/review",
      "reads_writes": "读证据包；写 scores/judge-report。"
    },
    "tools/judge/calibrate.py": {
      "cn": "评委校准",
      "what": "Spearman 相关校准评委打分与人判的一致性，防评委漂。",
      "stage": "review",
      "reads_writes": "读历史 scores。"
    },
    "tools/gpt-image.py": {
      "cn": "GPT-Image 静帧客户端",
      "what": "批量出静帧；带 ref 的 job 走 /v1/images/edits——角色一致性在便宜的图像阶段解决。",
      "stage": "anchors/hero_frames",
      "reads_writes": "写 anchors/ 静帧；回填 gen 留痕。"
    },
    "tools/seedance.py": {
      "cn": "Seedance 视频客户端",
      "what": "首尾帧视频批量 submit/poll/下载，request-id 逐条落盘可断点续提；三条易错契约固化成会报错的形状。",
      "stage": "motion",
      "reads_writes": "读锚点；写 shots/*.mp4 与 submit/payload 留痕。"
    },
    "tools/broll-profile.py": {
      "cn": "b-roll 材质引擎",
      "what": "八套生成型 b-roll 材质语言的 registry/引擎：list/status/show/vars/render/plan/lint/route/selftest。状态唯一出处是各 profile 的 status。",
      "stage": "motion",
      "reads_writes": "读 .claude/skills/broll-studio/ profiles；出提示词与 lint。"
    },
    "tools/clip-qa.py": {
      "cn": "镜头码判 QC",
      "what": "生成型 clip 通用判据：规格/死尾（相对运动量，「禁冻结帧补时长」的码判）/contact sheet。八套材质语言共用一份。",
      "stage": "motion",
      "reads_writes": "读 shots/*.mp4；结果进 shots[].qc。"
    },
    "tools/clip-batch-sheets.py": {
      "cn": "批次总览三图",
      "what": "批次级三张图：逐条组装进程/全部实际首帧/确认静帧‖视频末帧——逐条 QA 看不见的批次级问题在这里现形。",
      "stage": "motion",
      "reads_writes": "读 shots/anchors；写批次图。"
    },
    "tools/make-palette.py": {
      "cn": "片级主调色板",
      "what": "pixel profile 专属：提取全片主调色板，作为像素片的片级颜色闸门。",
      "stage": "motion(pixel)",
      "reads_writes": "写调色板产物。"
    },
    "tools/pixelize.py": {
      "cn": "像素归一层",
      "what": "面积降采样+量化+最近邻整数倍放大，把生成图归一到真像素网格。",
      "stage": "motion(pixel)",
      "reads_writes": "读生成图；写归一图。"
    },
    "tools/verify.py": {
      "cn": "像素码判",
      "what": "栅格与锁色校验：归一后的图是否真落在像素网格与调色板上。",
      "stage": "motion(pixel)",
      "reads_writes": "读归一图；出判据。"
    },
    "tools/render-remote.sh": {
      "cn": "远端渲染客户端",
      "what": "compose/ 打包 tar.gz → oss 上传 → POST $RENDER_URL，拿回 final.mp4。地址由 RENDER_URL 注入，不假设本机。",
      "stage": "render",
      "reads_writes": "读 compose/；写 out/final.mp4。"
    },
    "tools/oss-upload.sh": {
      "cn": "S3 上传",
      "what": "资产上传 S3 换 CDN URL（kuleshov/assets/...），锚点与渲染包都走它。",
      "stage": "anchors/render",
      "reads_writes": "写 CDN URL 回留痕。"
    },
    "tools/check-media-setup.sh": {
      "cn": "生成链路自检",
      "what": "生成型镜头开工前自检：ffmpeg/Pillow/.env 凭据/oss-upload 就位才许动手。",
      "stage": "motion",
      "reads_writes": "只读环境。"
    },
    "tools/minimax-voice-ecapa.py": {
      "cn": "声纹门",
      "what": "ECAPA 声纹比对：TTS 各节是不是同一个固定嗓音，防多节音色漂移。",
      "stage": "audio",
      "reads_writes": "读 audio/；结果进门留痕。"
    },
    "tools/gsap-shim.js": {
      "cn": "GSAP 兜底",
      "what": "compose 里 GSAP 缺失时的兜底供应（lint ⑥ 检查 GSAP 供应）。",
      "stage": "compose",
      "reads_writes": "compose/assets。"
    }
  },
  "concepts": {
    "Film IR": {
      "cn": "一条片的唯一真相源",
      "what": "projects/<slug>/film.json：元数据、音频时钟、锚点、镜头、叠加层、剪辑规则、台账同处一份。状态活在文件里，不在对话记忆里（铁律 4）；所有合法修改经 kuleshov-ir，带乐观锁与自动留痕。"
    },
    "G1 硬门": {
      "cn": "机器验事实",
      "what": "确定性、零 LLM 的质量门：schema、引用完整性、时间轴覆盖、分组算术、幻灯片风险、转场上限、合同四门、lint ①–⑦。kuleshov-ir validate 一键跑。"
    },
    "G2 隔离评委": {
      "cn": "评委验观感",
      "what": "独立子代理只看证据包与 Golden 对照，不读创作理由；D1–D9 评分，扣分必须落到具体镜头或时间码。hero_frames 与 final 两个节点。"
    },
    "门控字段与 revision": {
      "cn": "改关键字段要走正式修订",
      "what": "meta.commitment/budget.cap_usd/format/style_pack/aspect/pipeline_version，以及 shots 非空后的 audio.timeline：改它们必须带 revision{reason}，API 自动记 ledger.decisions；无 revision 拒改（GATED_FIELD）。"
    },
    "ledger append-only": {
      "cn": "台账只增不改",
      "what": "decisions/costs/gates 三数组只许 append；修正历史 = 追加带 supersedes 的新条目。留痕不可事后补造由写入层保证（铁律 2）。"
    },
    "Rule Zero": {
      "cn": "先写 IR 再花钱",
      "what": "任何出图/TTS/视频/检索/渲染，必须对应 film.json 里已存在的资产或镜头；查无条目，执行层直接拒绝（RULE_ZERO）。storyboard 过门后才允许花钱。"
    },
    "音频是全片时钟": {
      "cn": "铁律 3",
      "what": "audio.timeline 定稿后所有视觉区间绑定真实时间戳；禁止按剧本字数估时，也禁止为凑预设时长拉伸内容。分镜落地后改时钟必须走 revision。"
    },
    "禁静默降级": {
      "cn": "铁律 5",
      "what": "工具不可用、provider 参数变更、渲染环境切换、必需声部删除、真运动被入场动画冒充、门被跳过，都算降级。带宽内调整写 contract_amendments；带宽外违约标 contract_violation 停在 review，禁置 delivered。"
    },
    "定点重做": {
      "cn": "拒绝整片式返工",
      "what": "单镜问题定位到 prompt/锚点/路由/剪辑/合同，重跑最小受影响单元（shots[].status = redo 是入口）。重做一镜可以很便宜，重做一条片不该是默认动作。"
    },
    "字幕外挂 sidecar": {
      "cn": "交付两件套",
      "what": "out/final.mp4 + out/final.vtt，字幕不烧进画面、不设烧录变体；文本取剧本、时间取强制对齐；字幕不带标点。lint ⑦ 机器判。"
    },
    "hero-frames 品味门": {
      "cn": "无条件 G2 节点",
      "what": "script 后必做：用真实工艺出钩子/核心隐喻/结尾三张关键帧，隔离评委对照 Golden 打分；不过禁止进入 storyboard。"
    },
    "Golden 样片基准": {
      "cn": "品味的外部锚",
      "what": "styles/golden-set.json 登记的基准成片（实测规格 + known_defects），评委对照它打分，品味不因对话漂移。"
    },
    "风格三层路由": {
      "cn": "按理解方式选包",
      "what": "硬规则排除 → 能力卡打分 → 置信兜底（whiteboard-generalist）。问的是「要让观众如何理解」，不是「这是什么题材」；不许改特征去凑专用包（铁律 10）。"
    },
    "画幅时长是适配项": {
      "cn": "铁律 12",
      "what": "横竖屏与时长按需求动态调，偏离原生格式只扣分并产施工说明；但适配进 ledger，被带动的合同阈值走 amendments 或单片标定，不许假装原带宽成立。"
    },
    "来源平权意图优先": {
      "cn": "铁律 7",
      "what": "MG/AI 视频/数字人/图片动效/实拍/检索都是表达语言，逐镜头选最能兑现 intent 的来源；成本只记账，不自动把便宜当合适。"
    },
    "牺牲顺序": {
      "cn": "取舍裁决",
      "what": "宁可短不可水；宁可降一档信息密度也要保住节奏；宁可重做一个镜头也不放过变脸碎裂；宁可 TTS 平实也不要表演腔。"
    },
    "能力预检": {
      "cn": "preflight",
      "what": "brief 阶段摸清各 provider 凭据与工具是否 ready，写 capabilities.json；missing 的通路在 storyboard 路由时直接排除——先知道机器缺什么，再排产。"
    },
    "一片一提交": {
      "cn": "历史即 git",
      "what": "每条片交付对应一次提交；不留 .bak，不做快照目录，版本史就是 git 史。"
    }
  }
};
if (typeof window !== 'undefined') { window.KULESHOV_DICT = KULESHOV_DICT; }
if (typeof module !== 'undefined') { module.exports = KULESHOV_DICT; }
