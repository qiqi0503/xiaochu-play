/* ============================================================
 * 爆单外卖员 · 核心循环灰盒 V0.9
 * 7×7 三消 + 3 槽订单 + 30 秒保温条 + 备餐库存
 * 单文件 Canvas 2D，设计分辨率 1080×1920
 * ============================================================ */
'use strict';

const W = 1080;
const H = 1920;

const COLS = 7;
const ROWS = 7;
const CELL = 130;
const BOARD_W = COLS * CELL;
const BOARD_H = ROWS * CELL;
const BOARD_X = (W - BOARD_W) / 2; /* 85 */
const BOARD_Y = 450;

const ORDER_Y = 168;
const ORDER_W = 320;
const ORDER_H = 244;
const ORDER_X = [40, 380, 720];

const TIME_MAX = 75;
const HOT_MAX = 30;
const HOT_FIRST = 34; /* 首单教学单保温 */
const HOT_A = 24; /* v0.98.25（36 §4）：Mode A 定稿 needA3+hotA24 */ /* v0.98.17（36 §3.4 定稿）：Mode A 标准单保温 32s（32 是送达/差评的顶点；Mode B 用 LEVELS[].hot） */
const TYPES = 5;
/* 07-V0.9灰盒数值裁定 §4：起手错峰 0/6/12，完成补位 3s，失败补位 5s，全局最小间隔 3s，终场前 15s 停止派单 */
const STAGGER = [0, 6, 12];
const REFILL_DONE = 3.0;
const REFILL_FAIL = 5.0;
const SPAWN_GAP = 3.0;
const SPAWN_STOP_LEFT = 15;
/* 星级：≥9 单且平均保温 ≥45% 才 3★；星星奖励 0/0/10/20 */
const STAR_MIN = [0, 3, 6, 9];
const FRESH_3 = 0.50; /* 12-特殊块规格 §7：全额入库后 3★ 保温门槛 45%→50% */
const STAR_BONUS = [0, 0, 10, 20];
/* 金牌目标（送达单数）：UI 与结算目标行统一引用它，不重复写字面量 9 */
const GOAL_DELIVERED = STAR_MIN[3];
const FONT = "'Microsoft YaHei','PingFang SC','Noto Sans SC',sans-serif";

const C = {
  /* D3 · 霓虹夜街（art/ui-bg-directions.md §2） */
  bgTop: '#0C101C',
  bgBot: '#1E2638',
  boardBg: '#101624',
  cellA: '#232E45',
  cellB: '#1C2539',
  cream: '#FFF8E1',
  ink: '#3A1F16',
  gold: '#FFC107',
  orange: '#FF7043',
  green: '#4CAF50',
  red: '#E53935',
  brown: '#8D4A2B',
  boardRim: '#4A6B8A',
  /* 13-主界面与选关视觉规范 §2.2 新增 4 个 token */
  sub: '#C9D4E6',
  /* 22-主界面可读性修复：文字四档 + 图标 + 图形边 */
  dim: '#A7B4C6', muted: '#7F8B9E', icon: '#E8EEF6', edge: '#66748A',
  vibeEdge: '#8A6A3A', goldText: '#573700', blueText: '#A7B3C6',
  surface: 'rgba(255,248,225,0.10)', surfaceEdge: 'rgba(255,248,225,0.30)',
  goldDeep: '#F09A05',
  blueDeep: '#2E4A63',
  night: '#050A12',
};

/* 13-主界面与选关视觉规范 §3.5/§4/§5：正式三屏入口与热区 */
const BTN_RESTART = { x: W / 2 - 150, y: 1560, w: 300, h: 96 };
const BTN_AGAIN = { x: W / 2 - 120, y: 1608, w: 240, h: 72 };
/* F-01 静音按钮：右下角 64×64，避开「重开」与底部提示 y=1562 */
const BTN_MUTE = { x: 990, y: 1616, w: 64, h: 64 };
const BTN_HOME_DAILY = { x: 40, y: 760, w: 1000, h: 280 };     /* 32 P6：金卡 · 每日高峰（通栏 280000） */
const BTN_HOME_LEVELS = { x: 40, y: 1070, w: 1000, h: 250 };   /* 32 P6：青卡 · 关卡挑战（通栏 250000） */
const BTN_HOME_MUTE = { x: 936, y: 1596, w: 96, h: 96 };       /* 32 §6.1：静音圆钮（右 48） */
const BTN_HOME_BAG = { x: 696, y: 1596, w: 96, h: 96 };        /* 32 §6.1：背包圆钮（星星 672 之后 24） */
const BAG_CARD = { x: 90, y: 470, w: 900, h: 970 };            /* 背包面板卡片（41 §3.1：6 格网格 + 产出条） */
const BAG_BTN = { x: 150, y: 1112, w: 780, h: 84, gap: 14 };    /* 签到 / 广告 / 关闭 三枚同尺寸按钮 */
const BTN_HOME_VIBE = { x: 816, y: 1596, w: 96, h: 96 };       /* 32 §6.1：震动开关（背包 792 之后 24） */
/* v0.98.14（34 §5/§6）：备餐台改「混装池」——单一数组，不分类型，满则丢垃圾桶 */
const INV_MAX = 12;                                            /* 旧口径：仅保留给旧探针数值引用 */

const POOL_CAP_BASE = 10, POOL_CAP_MIN = 10, POOL_CAP_MAX = 18, POOL_PER_LV = 2;
function currentPoolCap() {
  /* v0.98.17（36 §3.4 定稿 / 老大拍板 A）：Mode A 也走站点公式，但下限 14 格
   * lv=2 → 14、lv=4 → 18；不再固定 10（10 格连一单都装不下） */
  if (S.mode === 'rush') {
    const lvA = (STATION && STATION.poolCapLv) || 0;
    const capA = POOL_CAP_BASE + lvA * POOL_PER_LV;
    return Math.max(14, Math.max(POOL_CAP_MIN, Math.min(POOL_CAP_MAX, capA)));
  }
  const lv = (STATION && STATION.poolCapLv) || 0;
  return Math.max(POOL_CAP_MIN, Math.min(POOL_CAP_MAX, POOL_CAP_BASE + lv * POOL_PER_LV + (S.poolBonusTemp || 0)));
}
function poolLen() { return (S.pool || []).length; }
function poolCount(t) { const p = S.pool || []; let c = 0; for (let i = 0; i < p.length; i++) if (p[i] === t) c++; return c; }
/* v0.98.24（老大规则）：消除产物「先问订单要不要」，要就直配那张单，不进池。
 * 多张单都要同一类型时按 life 升序（最紧急先吃），与 checkOrders 的排序口径一致。 */
function firstOrderWanting(t) {
  let best = null, bestLife = Infinity, bestKey = null;
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (!o || o.done || o.failed || o.refused) continue;
    for (let k = 0; k < o.items.length; k++) {
      const it = o.items[k];
      if (it.type !== t || it.got >= it.need) continue;
      if (o.life < bestLife) { bestLife = o.life; best = o; bestKey = it; }
    }
  }
  return best ? { order: best, item: bestKey } : null;
}

/* v0.98.23（老大：玩着玩着订单不涨）：池满死锁修复。
 * 池满时若新类型是「未完成订单缺、且池里 0 份」，挤掉一份「所有未完成订单都不需要」的最旧份，
 * 把新类型放进去；找不到可挤的才丢弃。不动池上限、不动扣单顺序、不动数值。 */
function orderNeedSet() {
  const need = new Set();
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (!o || o.done || o.failed || o.refused) continue;
    for (let k = 0; k < o.items.length; k++) {
      const it = o.items[k];
      if (it.got < it.need) need.add(it.type);
    }
  }
  return need;
}
function poolSwapFx() {
  /* 轻反馈：飘字「腾位 ×1」，不走 toast、不播音效；与满格提示共用 poolFullAt 5 秒限流 */
  if (S.elapsed - S.poolFullAt <= 5) return false;
  S.poolFullAt = S.elapsed;
  S.floats.push({ text: '腾位 ×1', x: W - 132, y: 1320, color: '#FFE082', t: 0 });
  return true;
}
function poolAdd(t) {
  if (S.pool.length < currentPoolCap()) { S.pool.push(t); return true; }
  const need = orderNeedSet();
  /* 只有「订单缺的类型」才允许腾位；无用份换无用份没有意义（会让池子一直满着难以自愈） */
  if (need.has(t)) {
    for (let i = 0; i < S.pool.length; i++) {
      if (!need.has(S.pool[i])) {
        S.pool.splice(i, 1);
        S.pool.push(t);
        poolSwapFx();
        return true;
      }
    }
  }
  return false;
}
function poolHas(t) { return S.pool.indexOf(t) >= 0; }
function poolTake(t) { const i = S.pool.indexOf(t); if (i < 0) return false; S.pool.splice(i, 1); return true; }
function poolView() { const o = new Array(FOOD_N).fill(0); for (let i = 0; i < S.pool.length; i++) o[S.pool[i]] = (o[S.pool[i]] || 0) + 1; return o; }
function syncInvView() {
  /* 防御：主界面/未开局时 S.inv 可能尚未建立，不能让 update 抛错（否则渲染整帧丢失） */
  if (!S.inv || S.inv.length !== FOOD_N) S.inv = new Array(FOOD_N).fill(0);
  for (let t = 0; t < FOOD_N; t++) S.inv[t] = poolCount(t);
}
function poolSlotXY(i) {
  const n = currentPoolCap(), slot = 30, gap = 4;
  const total = n * slot + (n - 1) * gap;
  const x0 = 540 - total / 2;
  return { x: x0 + i * (slot + gap) + slot / 2, y: 1446 };
}
const POOL_SLOT = 30;   /* 每格 30×30（画 22px 迷你餐品） */
const POOL_GAP = 4;
const TRASH_RECT = { x: 1002, y: 1424, w: 44, h: 44 };
const OVER_FX = 0.5;                                           /* R10-D36：结算前红闪过渡（秒） */
const BTN_LV_BACK_TOP = { x: 48, y: 96, w: 88, h: 88 };        /* 选关左上返回 */
const BTN_LV_BACK_BOT = { x: 340, y: 1642, w: 400, h: 96 };    /* 选关底部返回主界面（29 §5-C6，漏改=看得见点不到） */
/* Mode A 结算页新增「返回主界面」（裁定 2）；BTN_RESTART 位置不动，成绩行下移让位 */
const BTN_OVER_HOME = { x: W / 2 - 150, y: 1672, w: 300, h: 72 };
/* Mode B 结算页三按钮：重玩本关 / 下一关（已解锁时）/ 返回关卡（不与 Mode A 的 BTN_RESTART 共用） */
const LV_BTN_REPLAY = { x: W / 2 - 170, y: 1512, w: 340, h: 88 };
const LV_BTN_NEXT = { x: W / 2 - 170, y: 1620, w: 340, h: 88 };
const LV_BTN_BACK = { x: W / 2 - 150, y: 1730, w: 300, h: 64 };
/* 关卡列表 2 列 × 8 行（16 关，29 §5-C1）；y0 300、行距 160，8 行落在 300–1560 */
const LEVEL_CARD = { w: 460, h: 140, gapX: 40, gapY: 44, x0: 60, y0: 300 }; /* 29 §5-C1 卡片尺寸；S4 分页后 5 行/页，行距 44 使 300–1176 铺开 */
/* S4/T10 选关分页：每页 10 关（2 列 × 5 行）共 4 页；翻页按钮视觉 88×88、热区 120×120（≥88 可点） */
const LEVEL_PAGE_SIZE = 10;
const LV_PAGE_BTN = 88;                                   /* 视觉边长 */
const BTN_LV_PREV = { x: 316, y: 1230, w: 120, h: 120 };  /* 中心 (376,1290) */
const BTN_LV_NEXT = { x: 644, y: 1230, w: 120, h: 120 };  /* 中心 (704,1290) */
const LV_PAGE_Y = 1290;                                   /* 页码/按钮的纵向中心 */

/* ---- R4 局内反馈（14-局内视觉反馈总表）常量 ---- */
const ORDER_HOLD = 0.6;    /* C22/C23：送达/凉单卡片终态停留秒数（静止的绿√ / 红×） */
const ENTER_GUARD = 0.3;   /* C28：新单最小展示时间（入场即送达保护） */
const READY_FLASH = 0.12;  /* C20：全需求凑齐后的一帧可送达高亮，再判定完成 */
const CARD_ENTER = 0.25;   /* C18：订单卡入场 0.92→1.0 缩放 */
const INV_FLY = 0.35;      /* B15：消除餐品飞向备餐台的飞行时间（E41 复用同一套） */
const COMBO_T = 0.5;       /* B9：连锁「×N」标识停留时间 */
const VIBE_KEY = 'xiaochu.vibe';           /* A5：震动独立开关（与静音无关） */
const TUT_KEY = 'xiaochu.tutorialDone';    /* D38：教学引导全局只出一次 */
/* R6 特殊块：并行数组 S.sp 的类型枚举（0 无 / 1 火箭横 / 2 火箭竖 / 3 彩虹 / 4 炸弹） */
const SP = { NONE: 0, ROCKET_H: 1, ROCKET_V: 2, RAINBOW: 3, BOMB: 4 };
const SP_MAX_PER_RESOLVE = 2;
/* R6 特殊块皮肤表（换皮只改这张表：名称 / 单字标签 / 颜色 / 形状参数） */
const SPECIAL_SKIN = {
  rocket:  { name: '抄近路', label: '近', shape: 'road',
             color: '#FFF8E1', accent: '#FFD24A', line: 8, arrow: 7,
             gen: '抄近路了！', trig: '整条街清空',
             toast: '连 4 个出「抄近路」：箭头朝哪，清哪条' },
  rainbow: { name: '团购大单', label: '团', shape: 'bag',
             color: '#1C2539', accent: '#FFD24A', badge: '#FFD24A',
             gen: '团购大单！', trig: '同款全打包',
             toast: '连 5 个出「团购大单」：同款全打包' },
  bomb:    { name: '扫楼', label: '扫', shape: 'windows',
             color: '#1C2539', accent: '#FFD24D',
             gen: '扫楼！', trig: '九格扫完',
             toast: 'L/T 形出「扫楼」：3×3 一起送' }
};

/* 首次形态 toast 只出一次（跨局存档）；旧键沿用兼容读取 */
const SP_TOAST_KEY = 'xiaochu.spToast.v2';

 /* 每次结算最多生成 2 个特殊块（防滚雪球） */
const BTN_VIBE = { x: 908, y: 1616, w: 64, h: 64 };
/* R9a 道具条（18 文档 §7.1/§12.1）：y 1700–1840，2 槽 176×140、gap 32、x=348/556 */
const ITEM_BTN = { w: 148, h: 140, gap: 12, y: 1700 };  /* S7b：6 件道具横排（6×148 + 5×12 = 948，居中） */
const ITEM_SLOTS = 6;
const ITEM_DEFS = {
  hotbox:    { name: '保温箱', desc: '目标活单 +8 秒保温', unlock: 0, weight: 35 },
  battery:   { name: '备用电瓶', desc: '本关步数 +1', unlock: 0, weight: 20 },
  detour:    { name: '换条街', desc: '按缺口重排棋盘（耗 1 步）', unlock: 3, weight: 15 },
  reroll:    { name: '改派单', desc: '换掉一张缺口 ≥2 的单', unlock: 5, weight: 15 },
  preview:   { name: '听单器', desc: '预览后续 2 单类型', unlock: 7, weight: 10 },
  headstart: { name: '提前出单', desc: '开局多放 1 个火箭', unlock: 9, weight: 5 },
};
const ITEM_IDS = ['hotbox', 'battery', 'detour', 'reroll', 'preview', 'headstart'];
const ITEM_MAX = 99;
/* B2 临时加单（15 §B2 / 18 §3.2）：池内改急单，不池外加单；与 twin 禁同关。
 * V0.96 首批试点关：L3 雨天爆单 / L5 五单连打（均无 twin 机制）。 */
const B2_LEVELS = [3, 5];
const B2_HOT = 15;          /* 临时加单保温 15s */
const B2_BOOM_AT = [9, 24]; /* 触发时刻随机区间（秒） */
/* R9b A7 主动拒单（18 §3.1①/§7.3）：长按订单卡 0.6s，消耗订单干预额度、不计差评 */
const PRESS_LONG = 0.6; /* A5：体力反馈开关，静音钮左侧 */

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
let viewScale = 1;
const VER = 'v0.99.11'; /* 微信包内水印（网页由 index.html #ver 显示，§3.6-H11 不双水印） */
const AUTO = new URLSearchParams(location.search).get('auto') === '1';

/* ---------------- V0.95 Mode B：输入路由与关卡配置（骨架） ---------------- */
/* ?mode=rush|level（默认 rush = V0.9 Mode A，行为与 v0.9.7 完全一致）；?level=N 指定关卡 1..10。
 * ?mode=level&level=N 直接进关（便于浏览器验收/截图）；只带 ?mode=level 则停在标题页。 */
const QS = new URLSearchParams(location.search);
const MODE = QS.get('mode') === 'level' ? 'level' : 'rush';
/* v0.98.36 候选：?flash=b 用「中心扩散式」白闪做 A/B 对比；默认仍是整屏均匀（A），不改变线上行为 */
const SPFLASH_B = QS.get('flash') === 'b';
/* R6 开关：?special=0 关闭特殊块（回归基线），默认开启 */
const SPECIAL_ON = QS.get('special') !== '0';

/* ---------------- V1.1-1：玩法层级（layers）骨架 ----------------
 * 24-局内玩法层级规划.md §5.1：LEVELS 新增一个 layers 字段承载七层配置。
 * 本刀只让字段存在、可校验、可被 ?layers= 注入；六玩法机制的**效果**下一刀实现。
 * layers = null → 不启用任何新层，行为与 v0.97.15 逐字节一致。 */
/* 层名：`cells` 是 24 文档 §5.1 / layers_curve.json / layers_patch.js 的写法，`cell` 是代码短名，
 * 两者等价——解析与收集一律归一到 `cell`（内部对象只用 cell，外部配置两种都收）。 */
const LAYER_CANON = { cells: 'cell' };
const LAYER_NAMES = ['cell', 'cells', 'route', 'board', 'order', 'event', 'rider', 'goal'];
function canonLayer(k) { return LAYER_CANON[k] || k; }
function normalizeLayers(layers) {
  if (layers == null || typeof layers !== 'object' || Array.isArray(layers)) return layers;
  const out = {}, ks = Object.keys(layers);
  for (let i = 0; i < ks.length; i++) out[canonLayer(ks[i])] = layers[ks[i]];
  return out;
}
/* 机制 kind 白名单（V1.1 六 / V1.2 预留六 / 既有 b2）：不在白名单 = typo 或未实现，一律 throw。
 * visual 是「战斗内效果必须可视」（老大 D5）的落地钩子：第二刀实现机制时填，不许留空。 */
const LAYER_KINDS = {
  freeze: { visual: 'TODO(V1.1-2 冻结)' }, chain: { visual: 'TODO(V1.1-2 锁链)' },
  oneway: { visual: 'TODO(V1.1-2 单行道)' }, portal: { visual: 'TODO(V1.1-2 传送门)' },
  blackout: { visual: 'TODO(V1.1-2 停电)' }, rain: { visual: 'TODO(V1.1-2 暴雨)' },
  box: { visual: 'TODO(V1.2 箱子)' }, glue: { visual: 'TODO(V1.2 胶水)' },
  wall: { visual: 'TODO(V1.2 墙)' }, lane: { visual: 'TODO(V1.2 车道)' },
  crowd: { visual: 'TODO(V1.2 顾客潮)' }, supply: { visual: 'TODO(V1.2 供给)' },
  b2: { visual: 'B2 顾客潮（R25 已实现）' }
};
/* V1.1-2（D5 P0-4）：V1.1 六机制的 visual 从「TODO 字符串」换成**真实绘制钩子引用**；
 * 加载期断言必须是函数（"有字段" ≠ "有视觉"）。V1.2 六项未上线，允许 visual 为 null。
 * 函数声明在模块后段，声明提升保证此处可取到。 */
(function bindVisualHooks() {
  LAYER_KINDS.freeze.visual = drawLayerFreeze;
  LAYER_KINDS.chain.visual = drawLayerChain;
  LAYER_KINDS.oneway.visual = drawLayerOneway;
  LAYER_KINDS.portal.visual = drawLayerPortal;
  LAYER_KINDS.blackout.visual = drawLayerBlackout;
  LAYER_KINDS.rain.visual = drawLayerRain;
  LAYER_KINDS.box.visual = null; LAYER_KINDS.glue.visual = null;
  LAYER_KINDS.wall.visual = null; LAYER_KINDS.lane.visual = null;
  LAYER_KINDS.crowd.visual = null; LAYER_KINDS.supply.visual = null;
})();
(function assertVisualHooks() {
  const ks = Object.keys(LAYER_KINDS);
  const V11 = { freeze: 1, chain: 1, oneway: 1, portal: 1, blackout: 1, rain: 1 };
  for (let i = 0; i < ks.length; i++) {
    const k = ks[i];
    const v = LAYER_KINDS[k] && LAYER_KINDS[k].visual;
    if (V11[k]) {
      if (typeof v !== 'function') throw new Error('LAYER_VISUAL: ' + k + ' 缺真实绘制钩子（D5）');
    } else if (v != null && typeof v !== 'function' && typeof v !== 'string') {
      throw new Error('LAYER_VISUAL: ' + k + ' visual 类型非法');
    }
  }
})();
/* 四组硬互斥（24 §3.4）。注：oil 未入 V1.1/V1.2 白名单（胶水 glue 承担同角色），
 * 故 oneway×oil 实际由「未知机制 oil」先拦；b2 是 B2_LEVELS 关卡开关而非 layers 条目，
 * b2×crowd 需显式在 layers 里写 b2 才触发。 */
const LAYER_EXCLUSIVE = [['rain', 'blackout'], ['oneway', 'oil'], ['glue', 'wall'], ['b2', 'crowd']];
const LAYER_MAX = { layers: 2, kinds: 2, total: 4 }; /* 新增层≤2 / 每层≤2 种 / 总数≤4 */
const LAYER_MIN_ROOM = 0.20; /* 步数余量 ≥20%（24 §3.3-5 可解性） */
/* ?layers= 调试注入（仅 Mode B）：`?layers=cell=freeze,chain;route=oneway`
 * 解析失败 → null（warn 一次，不抛错、不白屏）。 */
const LAYERS_DEBUG = MODE === 'level' ? parseLayersParam(QS.get('layers')) : null;

/* R17 特殊块过程感（21 文档 §2）：单位 ms */
const SPFX = {
  LEAD: 80,
  ROCKET_STEP: 30,
  GIFT_RING: 25,
  GIFT_RING_SAME: 8,
  SWEEP_STEP: 22,
  HOLD: 60,
  IMPACT: 80,
  TRAIL: 60,
  LIT: 90,
  MIN_STEP: 18,
  MAX_WAVE: 450,
  MAX_ROUND: 520,
  OVERLAP: 0.4,
  FREEZE_MAX: 310,
  AOE_STAGGER: 30,
  AOE_STAGGER_MAX: 210,
  SHAKE: { rocket: 8, gift: 4, sweep: 6, rainbowAll: 10 },
  COLOR: { rocket: '#FFD24A', gift: '#FFD24A', sweep: '#FFE082', rainbowAll: '#FFF8E1' },
  SFX: { rocket: 'spRocket', gift: 'spGift', sweep: 'spSweep', rainbowAll: 'spGift' },
};

/* R17-2 机制首次说明卡（21 文档 §3.3）：局内卡 1.8s 自动收 / 点任意处立即收 / 全程暂停 */
const SEEN_KEY = 'xiaochu.seen.';
const CARD_DUR = 1.8, CARD_GAP = 0.6, CARD_MAX_PER_LEVEL = 2;
/* 32 §3.1-B（A1 v0.98.12）：局内说明卡一律手动关——读卡节奏归玩家；局内卡本来冻结游戏时间 */
const CARD_MANUAL = true;
/* v0.98.22（老大：过程中突然不涨）：手动关的卡最坏 10 秒兜底自动关。
 * 老大要的是「不是倒计时自动关」，所以正常仍手动；这条只防「玩家没注意卡 → 时间永久停」。 */
const CARD_HOLD_MAX = 10;
const CARD_DEFS = {
  a7_refuse: { title: '拒单', auto: true,
    lines: ['长按订单 0.6 秒', '不计差评，但少一单', '本局最高 1 星'] },
  b2_extra: { title: '临时加单', auto: true,
    lines: ['又来一单，跑不跑？', '这单金币 ×2', '15 秒内送到'] },
  c1_spike: { title: '尖峰时段', auto: true,
    lines: ['订单变多，金币 ×2', '但餐凉得更快', '撑过 8 秒'] },
  b4_spill: { title: '餐洒了', auto: true,
    lines: ['3 秒内送出任意一单', '就能保住这单', '否则退掉 2 份餐'] },
  sp_first: { title: '特殊块', auto: true,
    lines: ['交换它才引爆', '连 4 清行、连 5 清色', 'L/T 形清 3×3'] },
  item_bar: { title: '道具', auto: true,
    lines: ['背包有就能用', '保温箱救红区单', '电瓶加 1 步'] },
  equip_slot: { title: '背包', auto: false,
    lines: ['道具都在背包里', '局内点开就能用', '不限每局次数'] },
  station: { title: '我的站点', auto: false,
    lines: ['金币升级站点', '升保温、加仓库、提速产线', '道具来源：背包 + 站点生产'] },
  daily_task: { title: '每日任务', auto: false,
    lines: ['每天 3 个任务', '做完领金币', '跨天自动刷新'] },
  /* ===== V1.1-2：L11–L16 六机制首现卡（28 §5，文案逐字照抄） ===== */
  cell_freeze: { title: '冷冻格', auto: true,
    lines: ['冰壳要消两次', '第一次只裂不开', '裂开后才会入库'] },
  cell_chain: { title: '锁链格', auto: true,
    lines: ['锁住的格不能直接消', '先消它旁边一格', '链断了下一手再消它'] },
  route_oneway: { title: '单行道', auto: true,
    lines: ['这一步只能往右下走', '反着拖会弹回来', '看边缘的箭头'] },
  route_portal: { title: '传送门', auto: true,
    lines: ['点一个门，再点另一个', '两格东西直接互换', '不用挨着也能换'] },
  event_blackout: { title: '停电', auto: true,
    lines: ['9 格没电，不能换', '用特殊块炸它，能提前来电', '8 秒后自动恢复'] },
  event_rain: { title: '暴雨', auto: true,
    lines: ['四周看不清，中间清楚', '消掉雨云格，雨会小一点', '12 秒后雨停'] },
  /* v0.98.20（34 §10）：备餐台混装池说明 —— 首局并进教学卡，老玩家单弹一次 */
  pool_first: { title: '备餐台', auto: true,
    lines: ['餐品都进这里，不分种类', '订单一来，自动从这里扣', '放满就扔进右边的垃圾桶'] },
};

function seenCard(id) {
  try { return STORE.get(SEEN_KEY + id) === '1'; } catch (e) { return false; }
}
function markCardSeen(id) {
  try { STORE.set(SEEN_KEY + id, '1'); } catch (e) { /* 静默 */ }
}
function openCard(id) {
  const def = CARD_DEFS[id];
  if (!def || !SPECIAL_ON || AUTO || seenCard(id)) return false;
  if (S.card) { /* 同屏 1 张：排队 */
    if (S.cardQueue.indexOf(id) < 0) S.cardQueue.push(id);
    return false;
  }
  if (S.introT > 0 || (S.tutorial && S.tutorial > 0) || S.cardGap > 0) {
    if (S.cardQueue.indexOf(id) < 0) S.cardQueue.push(id);
    return false;
  }
  if (def.auto && S.cardsThisLevel >= CARD_MAX_PER_LEVEL) return false;
  if (def.auto) S.cardsThisLevel++;
  S.card = { id: id, t: 0, auto: def.auto, hold: CARD_MANUAL && def.auto };
  return true;
}
function closeCard() {
  if (!S.card) return;
  markCardSeen(S.card.id);
  S.card = null;
  S.cardGap = CARD_GAP;
}
function tryNextCard() {
  if (S.card || !S.cardQueue.length) return;
  /* v0.98.22：首局教学卡 / 入场过渡期间不弹说明卡（避免抢走玩家那一次点击） */
  if (S.introT > 0 || (S.tutorial && S.tutorial > 0) || S.cardGap > 0) return;
  const id = S.cardQueue.shift();
  openCard(id);
}

/* ===== 42 §4.2 / T05：首次遇到新套餐的教学条 =====
 * 复用 CARD_DEFS（动态注册 set_<id>）+ seenCard/markCardSeen 的「只弹一次」，
 * 但**不走 openCard 的阻塞卡**：不冻结局时、不拦截棋盘操作，只有点在条上才关闭。
 * 位置 = 顶部 HUD 区域，滑入 0.22s，3.6s 自动收（可点提前关）。 */
const SET_TIP_LIFE = 3.6;
const SET_TIP_X = 40, SET_TIP_Y = 398, SET_TIP_W = 1000, SET_TIP_H = 48;
function setTipRect() { return { x: SET_TIP_X, y: SET_TIP_Y, w: SET_TIP_W, h: SET_TIP_H }; }
function ensureSetCard(sid) {
  const id = 'set_' + sid;
  if (!CARD_DEFS[id]) {
    const def = SET_BY_ID[sid] || SETS[0];
    const cnt = {}, order = [];
    def.items.forEach(function (t) {
      if (cnt[t] == null) { cnt[t] = 1; order.push(t); } else cnt[t]++;
    });
    const recipe = order.map(function (t) {
      return (FOOD_NAMES[t] || ('#' + t)) + (cnt[t] > 1 ? '×' + cnt[t] : '');
    }).join(' + ');
    CARD_DEFS[id] = {
      title: def.name, auto: true, quiet: true,
      lines: [recipe, '每件凑齐 3 份，整套自动送达', '点这条关闭 · 不挡操作'],
    };
  }
  return id;
}
function maybeTeachSet(sid) {
  const id = ensureSetCard(sid);
  if (seenCard(id)) return;
  if (S.setTip && S.setTip.sid === sid) return;
  if (S.setTipPending.indexOf(sid) >= 0) return;
  S.setTipPending.push(sid);
}
function closeSetTip() {
  if (!S.setTip) return;
  markCardSeen(S.setTip.id);
  S.setTip = null;
}
function drawSetTip() {
  const c = S.setTip;
  if (!c) return;
  const def = CARD_DEFS[c.id];
  if (!def) return;
  const p = clamp(c.t / 0.22, 0, 1);
  const e = 1 - Math.pow(1 - p, 3);
  const fade = c.t > SET_TIP_LIFE - 0.35 ? clamp((SET_TIP_LIFE - c.t) / 0.35, 0, 1) : 1;
  /* S4 修遮挡：条下移到「订单卡下沿—棋盘上沿」之间，单行 56 高，不再盖 HUD/订单卡/棋盘 */
  const y = SET_TIP_Y - (1 - e) * (SET_TIP_H + 16);
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 4;
  fillRR(SET_TIP_X, y, SET_TIP_W, SET_TIP_H, 16, 'rgba(14,22,36,0.95)');
  ctx.restore();
  strokeRR(SET_TIP_X, y, SET_TIP_W, SET_TIP_H, 16, 'rgba(255,193,7,0.78)', 2);
  fillRR(SET_TIP_X + 14, y + 10, 84, 28, 14, C.gold);
  txt('新套餐', SET_TIP_X + 56, y + 24, 15, C.brown, 'center', 'bold');
  txt(def.title, SET_TIP_X + 110, y + 31, 22, C.gold, 'left', 'bold');
  txt(def.lines[0], SET_TIP_X + 318, y + 31, 20, C.cream, 'left', 'normal');
  txt('每件凑齐 3 份 · 整套送达', SET_TIP_X + 636, y + 31, 16, 'rgba(255,248,225,0.72)', 'left', 'normal');
  txt('点条关闭', SET_TIP_X + SET_TIP_W - 16, y + 31, 15, 'rgba(255,230,190,0.55)', 'right', 'normal');
  fillRR(SET_TIP_X + 14, y + SET_TIP_H - 6, SET_TIP_W - 28, 3, 2, 'rgba(255,248,225,0.14)');
  fillRR(SET_TIP_X + 14, y + SET_TIP_H - 6, (SET_TIP_W - 28) * clamp(c.t / SET_TIP_LIFE, 0, 1), 3, 2, C.gold);
  ctx.restore();
}
function drawCard() {
  const c = S.card;
  if (!c) return;
  const def = CARD_DEFS[c.id];
  if (!def) return;
  ctx.save();
  fillRR(0, 0, W, H, 0, 'rgba(5,10,18,0.94)');
  /* A4（32 §3.5-A）：面板 470→540 高、正文 28→34 / 行距 58→64、标题 48→52、提示 24→28 */
  fillRR(90, 660, 900, 540, 36, 'rgba(16,24,38,0.97)');
  strokeRR(90, 660, 900, 540, 36, 'rgba(255,193,7,0.5)', 3);
  txt(def.title, W / 2, 738, 52, C.gold);
  for (let i = 0; i < def.lines.length && i < 3; i++) {
    txt(def.lines[i], W / 2, 832 + i * 64, 34, C.cream, 'center', 'normal');
  }
  /* A1：手动关提示带 0.4s 脉冲呼吸（alpha 0.55~0.95），告诉玩家「我在等你点」 */
  const hintA = c.hold ? 0.55 + 0.40 * (0.5 + 0.5 * Math.sin(c.t * (Math.PI * 2 / 0.4))) : 0.75;
  txt(c.auto ? '点任意处继续' : '点任意处关闭', W / 2, 1092, 28, 'rgba(255,230,190,' + hintA.toFixed(2) + ')', 'center', 'normal');
  if (c.auto && !c.hold) {
    fillRR(290, 1130, 500, 8, 4, 'rgba(255,248,225,0.12)');
    fillRR(290, 1130, 500 * clamp(c.t / CARD_DUR, 0, 1), 8, 4, C.gold);
  }
  ctx.restore();
}
const LEVEL_COUNT = 40;   /* S3：L1–L16 老关 + L17–L40 新关（与 LEVELS.length 一致） */
const START_LEVEL = clamp(parseInt(QS.get('level'), 10) || 1, 1, LEVEL_COUNT);

/* Mode B 关卡配置表：数值来自 `11-ModeB关卡规格.md` §2.1（Game Designer 定稿，探针 modeb_v81.json 逐字段全等）。
 * 字段：moves 步数 / orders 单数 / hot 标准保温 / hotFirst 教学首单窗 / t3 3★ 用时上限 /
 * types 种类池（4=挑食）/ typeMin-typeMax 单内种类 / needMin-needMax 每槽需求 /
 * rush 急单概率（rushHot=22s）/ twin 双拼概率 / penalty 凉单罚步。 */
/* ===== 42 号 · 套餐订单（S1 首刀：只有 L1 走新结构，L2–L16 仍走旧 orders 字段） =====
 * 15 种成品单品（type 0–14）：0–4 沿用旧 drawFood 分支，5–14 为 42 §2.1 新增。
 * 14 个套餐（42 §2.2）：items 是单品 id 列表，可重复（如双堡 = 两个汉堡）。 */
const FOOD_N = 15;
const FOOD_NAMES = ['汉堡', '奶茶', '寿司', '披萨', '面', '炸鸡桶', '咖啡', '包子', '烤串',
  '冰淇淋', '薯条', '可乐', '卤肉饭', '卤蛋', '三明治'];
/* 库存小格描边色（drawInventory 用；旧表只有 5 色，新单品补足 15 项） */
const FOOD_TINT = ['#FFC24A', '#8FD3F4', '#F2B98A', '#A5D6A7', '#B59CE0',
  '#E07A5F', '#A1887F', '#FFF3D6', '#BCAAA4', '#F48FB1',
  '#EF5350', '#C62828', '#A1887F', '#8D6E63', '#F5D76E'];

const SETS = [
  { id: 1, name: '经典汉堡套餐', items: [0, 10, 11] },
  { id: 2, name: '双堡分享餐', items: [0, 0, 11] },
  { id: 3, name: '炸鸡桶套餐', items: [5, 10, 11] },
  { id: 4, name: '披萨双人餐', items: [3, 5, 11] },
  { id: 5, name: '卤肉饭套餐', items: [12, 13, 11] },
  { id: 6, name: '卤肉饭加餐', items: [12, 8, 11] },
  { id: 7, name: '包子早餐', items: [7, 7, 1] },
  { id: 8, name: '烤串夜宵', items: [7, 8, 11] },
  { id: 9, name: '三明治套餐', items: [14, 6, 10] },
  { id: 10, name: '咖啡下午茶', items: [6, 9, 14] },
  { id: 11, name: '寿司套餐', items: [2, 4, 1] },
  { id: 12, name: '寿司双人餐', items: [2, 2, 4, 1] },
  { id: 13, name: '面套餐', items: [4, 13, 1] },
  { id: 14, name: '甜品套餐', items: [9, 9, 6] },
];
const SET_BY_ID = {};
SETS.forEach(function (s) { SET_BY_ID[s.id] = s; });

const LEVELS = [
  { no: 1, name: "新手接单", moves: 10, orders: 5, hot: 32, hotFirst: 34, t3: 27, types: 4,
    dishSet: [0, 10, 11, 5], sets: [1, 3], need: 3, typeMin: 2, typeMax: 3, needMin: 4, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, layers: null },
  { no: 2, name: "午间高峰", moves: 9, orders: 5, hot: 28, hotFirst: 30, t3: 24, types: 4,
    dishSet: [0, 10, 11, 5], sets: [1, 3], need: 3, typeMin: 2, typeMax: 3, needMin: 4, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, layers: null },
  { no: 3, name: "雨天爆单", moves: 14, orders: 6, hot: 30, hotFirst: 32, t3: 30, types: 4,
    dishSet: [0, 10, 11, 5], sets: [1, 3], need: 3, typeMin: 2, typeMax: 3, needMin: 4, needMax: 4, rush: 0.2, rushHot: 22, twin: 0, penalty: 0, layers: null },
  { no: 4, name: "保温考验", moves: 19, orders: 6, hot: 35, hotFirst: 37, t3: 60, types: 5,
    dishSet: [0, 10, 11, 3, 5], sets: [1, 4], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0.2, penalty: 0, layers: null },
  { no: 5, name: "五单连打", moves: 12, orders: 6, hot: 33, hotFirst: 35, t3: 29, types: 4,
    dishSet: [12, 13, 11, 8], sets: [5, 6], need: 3, typeMin: 3, typeMax: 4, needMin: 2, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 1, layers: null },
  { no: 6, name: "步数吃紧", moves: 20, orders: 6, hot: 37, hotFirst: 39, t3: 56, types: 5,
    dishSet: [12, 13, 11, 8, 7], sets: [5, 6, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, layers: null },
  { no: 7, name: "多单混送", moves: 19, orders: 7, hot: 31, hotFirst: 33, t3: 74, types: 5,
    dishSet: [12, 13, 11, 8, 7], sets: [5, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0.2, penalty: 1, layers: null },
  { no: 8, name: "压力测试", moves: 18, orders: 7, hot: 30, hotFirst: 28, t3: 63, types: 5,
    dishSet: [2, 4, 1, 9, 6], sets: [11, 12, 14], need: 3, typeMin: 3, typeMax: 4, needMin: 2, needMax: 3, rush: 0, rushHot: 22, twin: 0, penalty: 0, layers: null },
  { no: 9, name: "极限调度", moves: 10, orders: 8, hot: 26, hotFirst: 28, t3: 32, types: 4,
    dishSet: [2, 4, 1, 13], sets: [11, 13], need: 3, typeMin: 3, typeMax: 4, needMin: 2, needMax: 3, rush: 0, rushHot: 22, twin: 0, penalty: 0, layers: null },
  { no: 10, name: "终章挑战", moves: 22, orders: 7, hot: 25, hotFirst: 27, t3: 62, types: 5,
    dishSet: [2, 4, 1, 9, 6], sets: [11, 14], need: 3, typeMin: 3, typeMax: 4, needMin: 2, needMax: 3, rush: 0.2, rushHot: 22, twin: 0, penalty: 0, layers: null },
  { no: 11, name: "冷库", moves: 19, orders: 7, hot: 35, hotFirst: 37, t3: 72, types: 5,
    dishSet: [0, 10, 11, 5, 3], sets: [1, 4], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"cells":{"freeze":[[2,2],[2,4],[4,2],[4,4]]}} },
  { no: 12, name: "铁链仓", moves: 12, orders: 6, hot: 36, hotFirst: 38, t3: 36, types: 4,
    dishSet: [12, 13, 11, 8], sets: [5, 6], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"cells":{"chain":[[1,2],[3,4],[5,2]]}} },
  { no: 13, name: "单行街", moves: 12, orders: 6, hot: 34, hotFirst: 36, t3: 30, types: 4,
    dishSet: [2, 4, 1, 13], sets: [11, 13], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"route":{"oneway":{"path":[[4,1],[5,1],[6,1],[6,2],[6,3],[6,4]]}}} },
  { no: 14, name: "传送站", moves: 11, orders: 7, hot: 34, hotFirst: 36, t3: 40, types: 4,
    dishSet: [14, 6, 9, 10], sets: [9, 10], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"route":{"portal":[[0,0,6,6]]}} },
  { no: 15, name: "停电夜", moves: 23, orders: 8, hot: 37, hotFirst: 39, t3: 80, types: 5,
    dishSet: [0, 10, 11, 5, 3], sets: [1, 3, 4], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"event":{"blackout":{"at":20,"dur":8,"cells":9}}} },
  { no: 16, name: "暴雨终章", moves: 24, orders: 5, hot: 34, hotFirst: 36, t3: 78, types: 5,
    dishSet: [12, 13, 11, 8, 7], sets: [5, 6, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"event":{"rain":{"at":24,"dur":12}},"cells":{"freeze":[[2,2],[2,4],[4,2],[4,4]]}} },
  { no: 17, name: "冷冻复健", moves: 13, orders: 7, hot: 34, hotFirst: 38, t3: 58, types: 4,
    dishSet: [0, 10, 11, 5], sets: [1, 3], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"cells":{"freeze":[[2,2],[2,4],[4,2],[4,4]]}} },
  { no: 18, name: "锁链复健", moves: 19, orders: 7, hot: 37, hotFirst: 39, t3: 58, types: 5,
    dishSet: [12, 13, 11, 7, 8], sets: [5, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"cells":{"chain":[[1,2],[3,4],[5,2]]}} },
  { no: 19, name: "单行复健", moves: 24, orders: 8, hot: 35, hotFirst: 37, t3: 57, types: 5,
    dishSet: [2, 4, 1, 9, 6], sets: [11, 14], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"route":{"oneway":{"path":[[4,1],[5,1],[6,1],[6,2],[6,3],[6,4]]}}} },
  { no: 20, name: "传送复健", moves: 12, orders: 8, hot: 33, hotFirst: 37, t3: 57, types: 4,
    dishSet: [14, 6, 10, 9], sets: [9, 10], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"route":{"portal":[[0,0,6,6]]}} },
  { no: 21, name: "停电复健", moves: 19, orders: 7, hot: 37, hotFirst: 39, t3: 59, types: 5,
    dishSet: [0, 10, 11, 3, 5], sets: [1, 4], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"event":{"blackout":{"at":20,"dur":8,"cells":9}}} },
  { no: 22, name: "暴雨复健", moves: 12, orders: 7, hot: 34, hotFirst: 38, t3: 58, types: 4,
    dishSet: [12, 13, 11, 8], sets: [5, 6], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 9, layers: {"event":{"rain":{"at":24,"dur":12}}} },
  { no: 23, name: "冰链首现", moves: 12, orders: 7, hot: 34, hotFirst: 38, t3: 58, types: 4,
    dishSet: [0, 11, 5, 10], sets: [2, 3], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"cells":{"freeze":[[2,2],[2,4],[4,2],[4,4]],"chain":[[2,3],[4,1]]}} },
  { no: 24, name: "冰链变体", moves: 24, orders: 7, hot: 35, hotFirst: 37, t3: 57, types: 5,
    dishSet: [12, 13, 11, 7, 8], sets: [5, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"cells":{"freeze":[[1,2],[3,3],[3,5],[5,4]],"chain":[[2,5],[4,3]]}} },
  { no: 25, name: "雨冰首现", moves: 12, orders: 9, hot: 33, hotFirst: 37, t3: 57, types: 4,
    dishSet: [2, 4, 1, 13], sets: [11, 13], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"event":{"rain":{"at":24,"dur":12}},"cells":{"freeze":[[2,2],[2,4],[4,2],[4,4]]}} },
  { no: 26, name: "雨冰变体", moves: 12, orders: 8, hot: 32, hotFirst: 36, t3: 57, types: 4,
    dishSet: [14, 6, 10, 9], sets: [9, 14], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"event":{"rain":{"at":24,"dur":12}},"cells":{"freeze":[[1,1],[1,5],[5,1],[5,5]]}} },
  { no: 27, name: "停电链首现", moves: 29, orders: 8, hot: 38, hotFirst: 40, t3: 60, types: 5,
    dishSet: [0, 10, 11, 5, 3], sets: [1, 3, 4], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"event":{"blackout":{"at":20,"dur":8,"cells":9}},"cells":{"chain":[[2,2],[4,4],[6,2]]}} },
  { no: 28, name: "停电链变体", moves: 26, orders: 9, hot: 37, hotFirst: 39, t3: 60, types: 5,
    dishSet: [12, 13, 11, 8, 7], sets: [5, 6, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"event":{"blackout":{"at":20,"dur":8,"cells":9}},"cells":{"chain":[[1,3],[3,5],[5,1]]}} },
  { no: 29, name: "午高峰", moves: 11, orders: 9, hot: 31, hotFirst: 35, t3: 62, types: 4,
    dishSet: [2, 4, 1, 13], sets: [11, 13], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 8, layers: null },
  { no: 30, name: "冰单行首现", moves: 18, orders: 5, hot: 40, hotFirst: 38, t3: 60, types: 4,
    dishSet: [0, 10, 11, 5], sets: [1, 3], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 11, layers: {"cells":{"freeze":[[2,2],[2,4],[4,2],[4,4]]},"route":{"oneway":{"path":[[3,0],[3,1],[3,2],[4,2],[5,2],[5,3]]}}} },
  { no: 31, name: "冰单行变体", moves: 36, orders: 5, hot: 58, hotFirst: 37, t3: 59, types: 5,
    dishSet: [12, 13, 11, 8, 7], sets: [5, 6, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"cells":{"freeze":[[1,1],[1,5],[5,1],[5,5]]},"route":{"oneway":{"path":[[1,3],[1,4],[2,4],[3,4],[3,5],[4,5]]}}} },
  { no: 32, name: "链传送首现", moves: 34, orders: 4, hot: 60, hotFirst: 38, t3: 58, types: 5,
    dishSet: [2, 4, 1, 9, 6], sets: [11, 14], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"cells":{"chain":[[2,1],[3,3],[5,5]]},"route":{"portal":[[1,6,6,0]]}} },
  { no: 33, name: "链传送变体", moves: 13, orders: 8, hot: 33, hotFirst: 37, t3: 58, types: 4,
    dishSet: [14, 6, 10, 9], sets: [9, 10], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 10, layers: {"cells":{"chain":[[1,1],[4,2],[6,4]]},"route":{"portal":[[0,3,3,6]]}} },
  { no: 34, name: "三机制首现", moves: 28, orders: 8, hot: 36, hotFirst: 38, t3: 62, types: 5,
    dishSet: [0, 10, 11, 5, 3], sets: [1, 3, 4], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 11, layers: {"cells":{"freeze":[[2,2],[2,4],[4,2],[4,4]],"chain":[[1,3],[5,3]]},"event":{"rain":{"at":24,"dur":12}}} },
  { no: 35, name: "三机制变体", moves: 26, orders: 8, hot: 36, hotFirst: 38, t3: 62, types: 5,
    dishSet: [12, 13, 11, 8, 7], sets: [5, 6, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 11, layers: {"cells":{"freeze":[[1,1],[3,3],[3,5],[5,5]],"chain":[[2,4],[4,2]]},"event":{"rain":{"at":24,"dur":12}}} },
  { no: 36, name: "暴雨全城", moves: 27, orders: 8, hot: 38, hotFirst: 40, t3: 59, types: 5,
    dishSet: [0, 10, 11, 5, 3], sets: [1, 3, 4], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0.2, rushHot: 22, twin: 0, penalty: 0, estMoves: 11, layers: {"event":{"rain":{"at":20,"dur":14}}} },
  { no: 37, name: "冷库夜", moves: 30, orders: 6, hot: 46, hotFirst: 41, t3: 61, types: 5,
    dishSet: [12, 13, 11, 8, 7], sets: [5, 6, 8], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 11, layers: {"cells":{"freeze":[[1,1],[1,5],[3,3],[5,1],[5,5]],"chain":[[2,2],[4,4],[6,2]]}} },
  { no: 38, name: "锁链雨夜", moves: 28, orders: 8, hot: 38, hotFirst: 40, t3: 61, types: 5,
    dishSet: [2, 4, 1, 9, 6], sets: [11, 14], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 11, layers: {"cells":{"chain":[[1,2],[3,4],[5,2],[6,5]]},"event":{"rain":{"at":24,"dur":12}}} },
  { no: 39, name: "终章前夜", moves: 22, orders: 5, hot: 52, hotFirst: 39, t3: 63, types: 4,
    dishSet: [0, 10, 11, 5], sets: [1, 3], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 11, layers: {"cells":{"freeze":[[2,2],[2,4],[4,2],[4,4]],"chain":[[3,3],[5,3]]},"route":{"oneway":{"path":[[3,0],[3,1],[3,2],[4,2],[5,2],[5,3]]}}} },
  { no: 40, name: "全城爆单", moves: 32, orders: 8, hot: 37, hotFirst: 39, t3: 65, types: 5,
    dishSet: [0, 10, 11, 5, 3], sets: [1, 3, 4], need: 3, typeMin: 3, typeMax: 4, needMin: 3, needMax: 4, rush: 0, rushHot: 22, twin: 0, penalty: 0, estMoves: 11, layers: {"cells":{"freeze":[[1,1],[3,3],[5,5],[1,5]],"chain":[[2,2],[4,4]]},"event":{"rain":{"at":20,"dur":12}}} }
];

/* 占位默认值（待规格）：数量参考 10-约束模型与结算条件 §3.2 第 1 章 6 单 / 18 步；
 * 保温、种类、单类需求上限沿用 Mode A（30s / 5 种 / 4 个），仅保证骨架可跑。
 * L1–L3 的 types/needMax 先按裁定「2–3 种 × 2–3 个」做结构占位，具体值等规格表。 */
/* 兜底默认值：仅当 LEVELS 某字段缺失（== null）时使用；正式 10 关数值来自 11-ModeB关卡规格.md §2.1。 */
const LEVEL_FALLBACK = {
  moves: 18,
  orders: 6,
  hot: HOT_MAX,
  hotFirst: HOT_MAX + 4,
  types: TYPES,
  typeMin: 2,
  typeMax: 3,
  needMin: 2,
  needMax: 4,
  /* 42 号套餐字段：null = 该关走旧 orders 结构（L2–L16），只 L1 配了 dishSet/sets */
  dishSet: null,
  sets: null,
  need: 3,
  rush: 0,
  rushHot: 22,
  twin: 0,
  penalty: 0,
  t3: null, /* 3★ 用时上限（秒）：null = 3★ 暂不可达 */
  estMoves: null, /* V1.1-2：可解性估算步数（28 §0）；null = 按需求折算 */
  layers: null, /* V1.1-1：无新层（24 §5.1） */
};
/* 评星阈值全关同值（11 文档 §2.2/§5.1）：首通 ≥70%，3★ 保温 ≥55% */
const LEVEL_PASS_RATE = 0.7;
const LEVEL_Q3 = 0.55;
/* Mode B：3 槽并行开槽错峰（不用 Mode A 的 STAGGER [0,6,12]）；补位复用 REFILL_DONE/REFILL_FAIL */
const LEVEL_STAGGER = [0, 4, 8];
/* Mode B 教学首单：2 种 × 2 个、保温窗 = 该关 hot + 4s（每关都有） */
const LEVEL_TUTORIAL_HOT_BONUS = 4;

/* R13-C1 尖峰（20 §6）：仅 Mode B 的 L2/L10，每局必出 1 次，8 秒收益窗口 */
const SPIKE_LEVELS = [2, 10];
const SPIKE_DUR = 8.0;
const SPIKE_DECAY = 1.25;   /* 在途订单保温衰减倍率（30s 等效 24s） */
const SPIKE_COIN_X = 2;     /* 送达金币 ×2：8→16，B2 双倍单 16→32 */
const SPIKE_WARN = 2.0;     /* 预告秒数 */

/* R14-B4 餐洒了（20 §5）：仅 Mode B 的 L6(1 次)/L9(2 次，间隔≥12s)；不新增 LEVELS 字段 */
const B4_LEVELS = [{ lv: 6, times: 1 }, { lv: 9, times: 2 }];
const B4_WARN = 3.0;        /* 预兆秒数 */
const B4_PENALTY = 2;       /* 已备进度 / 备餐台各 −2（不低于 0） */
const B4_MIN_ELAPSED = 8.0;
const B4_COOLDOWN = 6.0;    /* 两次预兆间隔 ≥6s（L9 文档要求 ≥12s，由 B4_SECOND_GAP 保证） */
const B4_SECOND_AT = 26.0;  /* L9 第二次的最早局时 */
const B4_SECOND_GAP = 12.0; /* L9 两次之间 ≥12s */
const B4_AGE_RATIO = 0.6;   /* 目标单：生成后 ≥ 保温窗 60% 仍未送达 */
const B4_SPIKE_GAP = 2.0;   /* 尖峰结束后 2s 才允许触发 */
const B4_SHAKE_AMP = 4;     /* 棋盘轻晃幅度（px，20 §5.4 ±4px@8Hz） */
const B4_SHAKE_HZ = 8;

/* ---------------- 状态 ---------------- */
const S = {
  phase: 'title',
  grid: [],
  vis: [],
  inv: new Array(FOOD_N).fill(0),
  orders: [],
  time: TIME_MAX,
  coins: 0,
  delivered: 0,
  bad: 0,
  freshSum: 0, /* 每单送达时 life/hot 比例之和 → 平均保温 */
  stars: 0,
  avgFresh: 0,
  elapsed: 0, /* 局时（秒） */
  lastSpawn: -99, /* 上一张单进场时刻，用于全局最小间隔 */
  nextAt: [0, 0, 0], /* 每槽的下一次派单时刻（每槽预约条） */
  drag: null,
  pops: {}, /* F-03：落位过冲计时，key = r*COLS+c，value = 剩余比例 1→0（不 delete，赋 0） */
  floats: [],
  deliveries: [], /* F-05：送达链路队列（最多 3 条，替代原 S.rider 单槽） */
  coinPop: 0,     /* F-05：HUD 金币数字 pop 剩余秒 */
  shake: 0,
  busy: false,
  orderNo: 0,
  gen: 0, /* 局号：重开时自增，用来让旧局残留的 async 流程安全退出 */
  warned: {},      /* F-04：{ [orderNo]: true } 每单红区只告警一次；startGame 必须清空 */
  layerWarn: null, /* V1.1-1：C2/C3 启动校验失败记录 { reason, at }；null = 盘面正常 */
  lastTickSec: -1, /* F-04：上次心跳的 ceil(S.time)；startGame 重置为 -1 */
  cleared: 0,      /* 探针埋点：本局累计消除格数（金币改 8/单后不能再反推） */
  goalHit: 0,      /* 金牌目标（9 单）首次达成的标记；startGame 重置 */
  /* ---- V0.95 Mode B ---- */
  mode: MODE,          /* 'rush'（Mode A，默认）| 'level'（Mode B） */
  level: START_LEVEL,  /* Mode B 当前关卡 1..LEVEL_COUNT */
  levelPage: 0,        /* S4/T10：选关页当前页（0..levelPageCount()-1）；进页时定位到推荐关所在页 */
  levelCfg: null,      /* 当前关配置（levelCfg() 解析后的副本） */
  foodPool: [0, 1, 2, 3, 4], /* 42 号：本关棋盘可用单品（dishSet 优先；旧关 = 0..types-1） */
  lastSetId: 0,        /* 42 号：上一张套餐单的套餐 id（同关不连续重复） */
  moves: 0,            /* Mode B 剩余步数；Mode A 不显示（startGame 置 Infinity） */
  levelSpawned: 0,     /* Mode B 已派出的订单数（有限池；首单 = 1 时是教学单） */
  levelEndReason: '',  /* Mode B 结算原因：orders 全部结算 | moves 步数耗尽 */
  introT: 0,           /* 关卡入场过渡剩余秒（1.3s）：>0 时冻结局时/订单/连锁（裁定 3） */
  /* ---- R4 反馈状态 ---- */
  invFly: [],          /* B15：消除餐品 → 备餐台槽位的飞行队列（E41 复用） */
  invPop: {},          /* B15：入库落地脉冲 {type: 1→0} */
  combo: 0,            /* B9：当前连锁次数（chain≥2 才显示） */
  comboT: 0,           /* B9：连锁标识剩余秒 */
  toasts: [],          /* 极简 toast 队列（E42 / B17 复用） */
  tutorial: 0,         /* D38：1 = 首局教学引导显示中 */
  /* ---- R6 特殊块（并行数组，不改 S.grid 语义）---- */
  sp: [],              /* S.sp[r][c] = SP.*（0 无）；不变式：sp≠0 ⟹ grid>=0 */
  spMeta: [],          /* S.spMeta[r][c] = { born: elapsed } 生成动画用 */
  spK: 0,              /* 本局 AOE 入库总份数（结算页「共炸出 K 份」） */
  spFlash: 0,          /* 触发白闪剩余秒（0.12s） */
  spAoe: 0,            /* 本局 AOE 触发次数（探针/验收用） */
  spGen: 0,            /* 本局生成的特殊块数（探针/验收用） */
  spFx: null,          /* R17-1：本轮特殊块过程感播放表 */
  spFxFreeze: 0,       /* R17-1：额外冻结毫秒（游戏时间成本仍 210ms） */
  spFxDur: 0,          /* R17-1：本轮总时长（探针用） */
  card: null,          /* R17-2：当前说明卡 */
  cardQueue: [],       /* R17-2：说明卡队列 */
  cardsThisLevel: 0,   /* R17-2：本局已弹局内卡数（≤2） */
  cardGap: 0,          /* R17-2：两张卡最小间隔 */
  /* 42 §4.2 / T05：首次遇新套餐的非阻塞教学条（不冻结局时、不吃棋盘操作） */
  setTip: null,        /* { id, sid, t }：当前显示中的套餐教学条 */
  setTipPending: [],   /* 待弹的套餐 id 队列（同屏最多 1 条） */
  /* S7b：道具改为「背包有就能用」——不再有局前装备，也不再限单局次数 */
  overFx: 0,                      /* R10-D36：结算红闪剩余秒 */
  itemUsed: {},
  previewShow: null,              /* T20 听单器：{ ids:[套餐id,套餐id], t:剩余秒 } */
  gamesPlayed: 0,
  stationOpen: false,
  stationTab: 0,
  orderOpLeft: 1,
  refused: 0,
  itemPick: null,
  itemFx: 0,
  itemLog: [],
  bagOpen: false,
  adT: 0,
  adTotal: 2,
  /* B2 临时加单 */
  forceRush: false,
  b2At: -1,
  b2WarnAt: -1,
  b2Fired: false,
  b2Flash: 0,          /* 15.B2：加单落地全板脉冲剩余秒（D5 触发过程） */
  spikeFlash: 0,       /* 20.C1：尖峰开始全板脉冲剩余秒 */
  press: null,          /* A7 长按拒单：{i, t} */
  spCnt: { rocket: 0, rainbow: 0, bomb: 0 }, /* 本局各形态触发次数（结算统计行） */
  comboName: '',       /* B9：连锁后缀（×2 抄近路） */
};


/* ================= V1.1-2 第二刀：六玩法层（冷冻/锁链/单行道/传送门/停电/暴雨）=================
 * 规格：28-ModeB-L11-L16数值规格.md §3（逻辑）/ §4（视觉三件套）/ §5（说明卡）。
 * D5 硬要求：每个机制必须有 ①状态持续可辨识 ②触发过程逐格 ③结果/失败反馈。
 * 隔离：layers == null 时 LY.on = false，所有钩子第一行即返回 → L1–L10 行为逐字节不变（24 §5.4 C6）。 */
const REDUCE_FX = QS.get('reduceFx') === '1'; /* 28 §4.8：性能兜底（关雨帘/斜纹/灯闪，保留状态层） */
const LY_SPOT_FREEZE = [[2, 2], [2, 4], [4, 2], [4, 4]]; /* 28 §3.1 坐标：落中区，不压首单必经列 */
const LY = {
  on: false, layers: null, card: null,
  cell: {},          /* key -> { tag:'freeze'|'chain', hp } */
  fixed: {},         /* key -> true：破冰前 / 未解链，不参与塌陷 */
  hasFixed: false,
  oneway: null,      /* v0.98.27：{ path: [[r,c],...] }（24 §3.5 局部路径；旧字符串形态已废弃） */
  portals: [],       /* [[r1,c1,r2,c2]] */
  sel: -1,           /* 传送门已选中的格 key；-1 = 未选 */
  ev: null,          /* { kind:'blackout'|'rain', at, dur, cells, left, fired, next, black:{}, cloud:{}, batch } */
  fx: [],            /* 过程层波：{ kind, cells:[[r,c]], t, dur, ph } */
  t: 0,              /* 机制动画时钟（秒），驱动呼吸/流动/雨帘 */
  hits: { freeze: 0, chain: 0, portal: 0, blackAoe: 0, cloud: 0 },
  stat: { blockOneway: 0, blockBlack: 0, chainBlock: 0, chainHit: 0, freezeBreak: 0, freezeClear: 0, unlock: 0, portal: 0, portalFail: 0, blackStart: 0, rainStart: 0, blackAoe: 0 },
  warnT: 0,          /* 停电预警剩余秒 */
  blackFlash: 0,     /* 停电拉闸全屏闪 */
  rainA: 0,          /* 雨帘/雾 alpha（400ms 渐入渐出） */
  rainFade: 0,       /* 雨势减弱计时（消雨云后 600ms） */
};
/* ---------------- 工具 ---------------- */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function randInt(n) { return Math.floor(rngNow() * n); }
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function lerp(a, b, t) { return a + (b - a) * t; }
function easeOutQuad(t) { return 1 - (1 - t) * (1 - t); }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOutQuad(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/* 全局时钟（秒）：周期动画一律用它，不用 S.time（会暂停/归零）。
 * 探针 vm 沙箱没有 performance → 兜底 Date.now，避免 ReferenceError。 */
function now() {
  if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') {
    return performance.now() / 1000;
  }
  return Date.now() / 1000;
}

/* 音效调用一律走包装：_probe/v09_*.js 用 vm 只加载 game.js，沙箱里没有 SFX */
function sfx(name) { if (typeof SFX !== 'undefined' && SFX) SFX.play(name); }
function sfxClear(n, chain) { if (typeof SFX !== 'undefined' && SFX) SFX.clear(n, chain); }
function sfxUnlock() { if (typeof SFX !== 'undefined' && SFX) SFX.unlock(); }
function sfxReset() { if (typeof SFX !== 'undefined' && SFX && SFX.resetPitch) SFX.resetPitch(); }

function rr(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function fillRR(x, y, w, h, r, color) { rr(x, y, w, h, r); ctx.fillStyle = color; ctx.fill(); }
function strokeRR(x, y, w, h, r, color, lw) { rr(x, y, w, h, r); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.stroke(); }
function fk(size, weight) { return (weight || 'bold') + ' ' + size + 'px ' + FONT; }
function txtOut(s, x, y, size, color, align, weight, ow, oc) {
  /* R27-P0.5 §5：暗底亮字加暗描边（同色系更深，不用纯黑） */
  ctx.font = fk(size, weight);
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round'; ctx.miterLimit = 2;
  ctx.lineWidth = ow || 2; ctx.strokeStyle = oc || 'rgba(6,10,18,0.55)';
  ctx.strokeText(s, x, y);
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
function txt(s, x, y, size, color, align, weight) {
  ctx.font = fk(size, weight);
  ctx.fillStyle = color;
  ctx.textAlign = align || 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
/* S2 / T06：套餐名适配 —— 先逐级缩号，仍超宽再截断加「…」。
 * measureText 在 Node 桩里可能返回非数值（Proxy 兜底），此时按字数估算。 */
function textW(s, size, weight) {
  ctx.font = fk(size, weight);
  let w = null;
  try {
    const m = ctx.measureText ? ctx.measureText(s) : null;
    if (m && typeof m.width === 'number' && isFinite(m.width)) w = m.width;
  } catch (e) { /* 桩无 measureText */ }
  return w != null ? w : s.length * size * 0.95;
}
function fitTextWidth(s, maxW, size, weight) {
  let sz = size;
  while (sz > 15 && textW(s, sz, weight) > maxW) sz -= 2;
  let out = s;
  if (textW(out, sz, weight) > maxW) {
    while (out.length > 1 && textW(out + '…', sz, weight) > maxW) out = out.slice(0, -1);
    out += '…';
  }
  return { text: out, size: sz };
}
function hit(b, x, y) { return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }

/* ---------------- V0.95 Mode B：关卡配置 / 评星 / 存档 ---------------- */
/* 解析关卡配置：null / 0 字段回落到占位值（待 11-ModeB关卡规格.md 填写） */
let levelFallbackWarned = {};
/* ---------------- V1.1-1：layers 校验工具 ---------------- */

/* layers 支持三种写法，统一归一化为 [{ kind, meta }]（meta 原样透传给后续视觉实现）：
 *   ['freeze','chain']                          ← 纯机制名
 *   ['freeze', { type: 'chain', hp: 2 }]        ← 元素带附加字段（hp/tint/at/dur…）
 *   { freeze: [[2,3]], chain: [[1,1]] }         ← 层=机制名→参数（24 §5.1 示例形态）
 * 校验只认 kind 与数量，附加字段一律透传、不报错（老大：战斗内效果不能缺视觉）。 */
function layerKindsOf(v) {
  if (Array.isArray(v)) {
    return v.map(function (x) {
      if (typeof x === 'string') {
        if (!x.trim()) throw new Error('LAYERS: 机制名不能为空');
        return { kind: x.trim(), meta: null };
      }
      if (x && typeof x === 'object') {
        /* 无 type / type 非字符串 → throw（不再 String(x) 兜底成 [object Object]） */
        if (typeof x.type !== 'string' || !x.type.trim()) throw new Error('LAYERS: 机制条目缺 type');
        return { kind: x.type.trim(), meta: x };
      }
      throw new Error('LAYERS: 机制条目类型非法 ' + typeof x);
    });
  }
  if (typeof v === 'string') return v.trim() ? [{ kind: v.trim(), meta: null }] : [];
  if (v && typeof v === 'object') {
    return Object.keys(v).map(function (k) { return { kind: k, meta: v[k] }; });
  }
  /* V1.1-3 P0-2：层值必须是 数组 / 映射 / 字符串。数字、布尔、null 一律 LAYER_SHAPE —— 
   * 旧实现 `return []` 会把 {cells:5} 静默当成"无机制"，bad config 变成假绿灯。 */
  throw new Error('LAYER_SHAPE: 层值必须是数组/映射/字符串，收到 ' + (v === null ? 'null' : typeof v));
}

/* 归一化为 [{ layer, kind, meta }]；未知层名直接报错 */
function collectLayerMechanisms(layers) {
  if (layers == null) return [];
  if (typeof layers !== 'object' || Array.isArray(layers)) throw new Error('LAYERS: 必须是对象或 null');
  const out = [];
  const ks = Object.keys(layers);
  for (let i = 0; i < ks.length; i++) {
    const k = ks[i];
    if (LAYER_NAMES.indexOf(k) < 0) throw new Error('LAYERS: 未知层 ' + k);
    const layer = canonLayer(k);
    const items = layerKindsOf(layers[k]);
    for (let j = 0; j < items.length; j++) {
      const kind = items[j].kind;
      if (!Object.prototype.hasOwnProperty.call(LAYER_KINDS, kind)) {
        throw new Error('LAYER_KIND: 未知机制 ' + kind);
      }
      out.push({ layer: layer, kind: kind, meta: items[j].meta });
    }
  }
  return out;
}

/* 最优步数**下界**估算（不是最优解，只回答「至少几步」）：
 *   ① 目标总份数 D = orders × typeMax × needMax
 *      （每单 3..4 种 × 每槽 3..4 份，取上界 → D 偏大 → est 偏大，朝保守方向偏差，不会漏杀）
 *   ② 单步乐观消除上限 ELIM_MAX = 10（一次交换 + 连消/特殊块爆开的理论上限）
 *   ③ est = ceil(D / ELIM_MAX)
 * 假设：不同订单的需求不共用同一次消除（实际会共用 → 真实步数更省，故 est 仍是下界）。
 * 返回整数；cfg 缺需求字段（如老用例只给 moves/orders）→ null，由调用方跳过 room 校验。
 * C4（22 步可清）由 designer 在 layers_curve 给，本函数只供其调用。 */
const ELIM_MAX = 10;
/* V1.1-2：可解性估算步数。
 * 口径（28 §0/§1.5）：优先读关卡自带的 estMoves（设计师按实测定稿：L11–L14=9、L15=10、L16=9），
 * 避免「模型口径 vs 实测口径」打架；缺省回落到「需求份数 / 7.0」（ηP90 保守下限）。
 * V1.1-3 起 estMoves 已从 levelCfg.keys 挪出单独赋值（可选字段，L1–L10 不配），本注释口径作废。 */
function estOptimalMoves(cfg) {
  if (!cfg) return null;
  if (typeof cfg.estMoves === 'number' && cfg.estMoves > 0) return cfg.estMoves;
  const orders = Math.max(0, cfg.orders | 0);
  if (!orders) return null;
  /* 28 §1.5：首单固定 2 种 × 2 份（=4），标准单 E[typeN×need] = 12.25；ηP90 保守下限取 7.0 份/步。
   * 与 _probe/layers_patch.js 的 estOptimalMoves 同式（探针即规格）。 */
  const demand = 4 + (orders - 1) * 12.25;
  return Math.ceil(demand / 7.0);
}

/* walls：{ 'r,c': true }；来源 layers.route.wall（[[r,c],...] 或 {coords:[[r,c],...]}） */
function wallCellsOf(layers) {
  const out = {};
  if (!layers || !layers.route) return out;
  const w = layers.route.wall;
  const arr = Array.isArray(w) ? w : (w && Array.isArray(w.coords) ? w.coords : []);
  for (let i = 0; i < arr.length; i++) {
    const p = arr[i];
    if (Array.isArray(p) && p.length >= 2) out[(p[0] | 0) + ',' + (p[1] | 0)] = true;
  }
  return out;
}

/* 盘面是否已存在任意三连（独立于 S.grid，便于纯函数校验） */
function gridHasMatch(g) {
  for (let r = 0; r < ROWS; r++) {
    let run = 1;
    for (let c = 1; c < COLS; c++) {
      if (g[r][c] === g[r][c - 1]) { run++; if (run >= 3) return true; } else run = 1;
    }
  }
  for (let c = 0; c < COLS; c++) {
    let run = 1;
    for (let r = 1; r < ROWS; r++) {
      if (g[r][c] === g[r - 1][c]) { run++; if (run >= 3) return true; } else run = 1;
    }
  }
  return false;
}

/* C2：去掉墙后最大连通块 / 非墙格数（24 §5.4）。无墙 → 1.0 */
function boardConnectivity(grid, walls) {
  if (!grid || !grid.length) return 1;
  const n = ROWS * COLS;
  const open = new Array(n);
  let total = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const k = r * COLS + c;
      if (walls && walls[r + ',' + c]) { open[k] = false; } else { open[k] = true; total++; }
    }
  }
  if (!total) return 0;
  const seen = new Array(n).fill(false);
  let best = 0;
  for (let s = 0; s < n; s++) {
    if (!open[s] || seen[s]) continue;
    let size = 0;
    const st = [s];
    seen[s] = true;
    while (st.length) {
      const j = st.pop();
      size++;
      const r = (j / COLS) | 0, c = j % COLS;
      const nb = [[r + 1, c], [r - 1, c], [r, c + 1], [r, c - 1]];
      for (let q = 0; q < 4; q++) {
        const nr = nb[q][0], nc = nb[q][1];
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
        const nj = nr * COLS + nc;
        if (!open[nj] || seen[nj]) continue;
        seen[nj] = true;
        st.push(nj);
      }
    }
    if (size > best) best = size;
  }
  return best / total;
}

/* C3：开局合法交换数（相邻两格交换后产生三连即算一次；墙格不参与） */
function legalSwapCount(grid, walls) {
  if (!grid || !grid.length) return 0;
  let cnt = 0;
  const blocked = function (r, c) { return !!(walls && walls[r + ',' + c]); };
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (blocked(r, c)) continue;
      if (c + 1 < COLS && !blocked(r, c + 1)) {
        const a = grid[r][c], b = grid[r][c + 1];
        grid[r][c] = b; grid[r][c + 1] = a;
        const ok = gridHasMatch(grid);
        grid[r][c] = a; grid[r][c + 1] = b;
        if (ok) cnt++;
      }
      if (r + 1 < ROWS && !blocked(r + 1, c)) {
        const a = grid[r][c], b = grid[r + 1][c];
        grid[r][c] = b; grid[r + 1][c] = a;
        const ok = gridHasMatch(grid);
        grid[r][c] = a; grid[r + 1][c] = b;
        if (ok) cnt++;
      }
    }
  }
  return cnt;
}

/* 阶段一：关卡配置校验（24 §5.1 / §5.4 C1/C5）：不依赖棋盘，levelCfg 末尾调用。
 * 含 层/数量/互斥/room；失败 throw（配置错误 = 开发期 bug，应尽早炸）。 */
/* 42 §3/§7：套餐配置静态校验（C2/C3 扩展）。
 * - 配了 sets 必须有 dishSet；sets 2–3 个；need 固定 3；
 * - 每个套餐 id 存在，且每件单品 ⊆ dishSet（配方可完成）。
 * 违规 throw：startGame 里 try/catch 降级为告警（不白屏），探针直接调用拿红。 */
function assertSetConfig(level) {
  if (!level || level.sets == null) return true;
  if (!Array.isArray(level.sets) || level.sets.length < 2 || level.sets.length > 3) {
    throw new Error('SET_SCHEMA: sets 数量 ' + (level.sets && level.sets.length));
  }
  if (!Array.isArray(level.dishSet) || !level.dishSet.length) throw new Error('SET_SCHEMA: 配了 sets 却缺 dishSet');
  if (level.need != null && level.need !== 3) throw new Error('SET_NEED: need 必须 3（当前 ' + level.need + '）');
  for (let i = 0; i < level.sets.length; i++) {
    const sid = level.sets[i];
    const def = SET_BY_ID[sid];
    if (!def) throw new Error('SET_ID: 未知套餐 ' + sid);
    for (let j = 0; j < def.items.length; j++) {
      if (level.dishSet.indexOf(def.items[j]) < 0) {
        throw new Error('SET_DISH: 套餐 ' + sid + ' 的单品 ' + def.items[j] + ' 不在 dishSet');
      }
    }
  }
  return true;
}

function assertLevelConfig(level) {
  assertSetConfig(level);
  const layers = level && level.layers;
  if (layers == null) return true;
  const ms = collectLayerMechanisms(layers);
  const per = {};
  ms.forEach(function (m) { per[m.layer] = (per[m.layer] || 0) + 1; });
  const used = Object.keys(per);
  /* 先查总数再查层数：三者中总数最严格，报错语义更准 */
  if (ms.length > LAYER_MAX.total) {
    throw new Error('LAYER_LIMIT: 机制 ' + ms.length + ' > ' + LAYER_MAX.total);
  }
  if (used.length > LAYER_MAX.layers) {
    throw new Error('LAYER_LIMIT: 新增层 ' + used.length + ' > ' + LAYER_MAX.layers);
  }
  for (let i = 0; i < used.length; i++) {
    if (per[used[i]] > LAYER_MAX.kinds) {
      throw new Error('LAYER_LIMIT: ' + used[i] + ' 层 ' + per[used[i]] + ' 种 > ' + LAYER_MAX.kinds);
    }
  }
  const kinds = ms.map(function (m) { return m.kind; });
  for (let i = 0; i < LAYER_EXCLUSIVE.length; i++) {
    const p = LAYER_EXCLUSIVE[i];
    if (kinds.indexOf(p[0]) >= 0 && kinds.indexOf(p[1]) >= 0) {
      throw new Error('LAYER_EXCLUSIVE: ' + p[0] + 'x' + p[1]);
    }
  }
  /* 视觉必需性：LAYER_KINDS 每个 kind 的 visual 非空——由模块加载时的 assertVisualHooks 保证（D5）。 */
  /* C5：步数余量 ≥20%（est 是下界 → moves 至少 1.2×est） */
  const est = estOptimalMoves(level);
  if (est != null && level.moves > 0 && level.moves < est * (1 + LAYER_MIN_ROOM)) {
    throw new Error('LAYER_ROOM: 步数 ' + level.moves + ' < 1.2×' + est + '（余量 < 20%）');
  }
  return true;
}

/* 阶段二：盘面可解性（24 §5.4 C2/C3）：依赖开局棋盘 → 只能在 newGrid 之后调用。
 * layers=null 或盘面未生成 → 直接 true（L1–L10 行为零变化）。
 * 注意：本函数**会 throw**，调用方（startGame）负责 try/catch 降级为告警。 */
function assertBoardSolvable(grid, cfg) {
  const layers = cfg && cfg.layers;
  if (layers == null) return true;
  if (!grid || grid.length !== ROWS || !grid[0] || grid[0].length !== COLS) return true;
  const walls = wallCellsOf(layers);
  const conn = boardConnectivity(grid, walls);
  if (conn < 0.70) throw new Error('LAYER_C2: 连通块 ' + (conn * 100).toFixed(0) + '% < 70%');
  const sw = legalSwapCount(grid, walls);
  if (sw < 3) throw new Error('LAYER_C3: 开局合法交换 ' + sw + ' < 3');
  return true;
}

/* 兼容别名：v0.98.1 之前的调用点/探针仍可用（等同阶段一） */
function assertLevelSolvable(level) { return assertLevelConfig(level); }

/* ?layers= 解析：`cell=freeze,chain:hp=2;route=oneway`
 * 元素语法 `type[:k=v[:k=v]]`：附加字段（hp/tint/at/dur…）原样透传，未知字段不丢弃。
 * 失败回退 null（不抛错、不白屏）。 */
const NUM_STR = /^-?\d+(\.\d+)?$/;
/* 数值字段统一 Number()：URL 参数是字符串，LEVELS 里是数字，第二刀做算术不能拼接 */
function numify(v) { return (typeof v === 'string' && NUM_STR.test(v)) ? Number(v) : v; }
function parseLayerItem(s) {
  const parts = String(s).split(':');
  const type = parts.shift().trim();
  if (!type) throw new Error('机制名不能为空');
  if (!parts.length) return type;
  const o = { type: type };
  parts.forEach(function (p) {
    const eq = p.indexOf('=');
    if (eq > 0) {
      const k = p.slice(0, eq).trim();
      if (k === 'type') throw new Error('type 是保留键（用 `机制:k=v` 写法）');
      let v = p.slice(eq + 1).trim();
      try { v = decodeURIComponent(v); } catch (e) { /* 保留原串 */ }
      o[k] = numify(v);
    } else if (p.trim()) {
      const k = p.trim();
      if (k === 'type') throw new Error('type 是保留键');
      o[k] = true;
    }
  });
  return o;
}

function parseLayersParam(raw) {
  if (raw == null || raw === '' || raw === 'none' || raw === 'null') return null;
  try {
    const out = {};
    const groups = String(raw).split(';');
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i].trim();
      if (!g) continue;
      const eq = g.indexOf('=');
      if (eq < 0) throw new Error('缺 = : ' + g);
      const name = g.slice(0, eq).trim();
      const items = g.slice(eq + 1).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      if (LAYER_NAMES.indexOf(name) < 0) throw new Error('未知层 ' + name);
      if (items.length === 0) throw new Error('层 ' + name + ' 无机制');
      out[canonLayer(name)] = items.map(parseLayerItem);
    }
    return Object.keys(out).length ? out : null;
  } catch (e) {
    if (typeof console !== 'undefined' && console.warn) console.warn('[layers] 参数解析失败，已回退 null：' + e.message);
    return null;
  }
}

function levelCfg(n) {
  const base = LEVELS[clamp(n, 1, LEVEL_COUNT) - 1] || LEVELS[0];
  const out = { no: base.no, name: base.name, passRate: LEVEL_PASS_RATE, q3: LEVEL_Q3 };
  const keys = ['moves', 'orders', 'hot', 'hotFirst', 't3', 'types', 'typeMin', 'typeMax',
    'needMin', 'needMax', 'rush', 'rushHot', 'twin', 'penalty'];
  for (let k = 0; k < keys.length; k++) {
    const f = keys[k];
    const v = base[f];
    if (v == null) {              /* 不要用 ||：penalty:0 / twin:0 / t3:null 语义不同 */
      out[f] = LEVEL_FALLBACK[f];
      if (!levelFallbackWarned[f]) {
        levelFallbackWarned[f] = true;
        if (typeof console !== 'undefined' && console.warn) console.warn('[LevelCfg] 第 ' + base.no + ' 关缺字段 ' + f + '，回落兜底值');
      }
    } else out[f] = v;
  }
  /* V1.1-1：layers 不走 fallback 循环——null 本身就是合法值（无新层），
   * 走循环会被误判为「缺字段」并打 warn。 */
  /* estMoves 是可选字段（L1–L10 不配），缺席合法 → 不走 fallback 循环免得刷 warn */
  out.estMoves = base.estMoves != null ? base.estMoves : LEVEL_FALLBACK.estMoves;
  /* 42 号：dishSet / sets 缺席 = 该关走旧结构（L2–L16），是合法值，不能走 fallback 循环刷 warn。
   * 只 L1 配了这三项；拷贝一份防止运行时被改到 LEVELS 原表。 */
  out.dishSet = base.dishSet != null ? base.dishSet.slice() : null;
  out.sets = base.sets != null ? base.sets.slice() : null;
  out.need = base.need != null ? base.need : LEVEL_FALLBACK.need;
  out.layers = normalizeLayers(base.layers != null ? base.layers : LEVEL_FALLBACK.layers);
  /* V1.1-1：?layers= 调试注入（仅 Mode B），覆盖关卡自带 layers。
   * V1.1-3 P0-3：调试参数非法不能把 boot 打成白屏 —— 注入项单独 try/catch，
   * 失败 console.error + 回退 null（与"解析失败→null"同口径）；关卡自带 layers 非法仍 throw（真数据错误）。 */
  const injected = S.mode === 'level' && LAYERS_DEBUG != null;
  if (injected) out.layers = LAYERS_DEBUG;
  if (out.layers != null) {
    if (injected) {
      try { assertLevelConfig(out); } catch (e3) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('[layers] ?layers= 非法，已回退为 null：' + String((e3 && e3.message) || e3));
        }
        out.layers = null;
      }
    } else {
      assertLevelConfig(out);
    }
  }
  return out;
}

/* ---------------- 三层 STORE（微信 wx → localStorage → 内存）----------------
 * 裁定 6 / 规范 §7.1-7.2：星级、累计金币、今日最佳都走同一套；所有读写 try/catch 静默。 */
const STORE = {
  mem: {},
  get: function (key) {
    try {
      if (typeof wx !== 'undefined' && wx && typeof wx.getStorageSync === 'function') {
        const v = wx.getStorageSync(key);
        if (v != null && v !== '') return v;
      }
    } catch (e) { /* 微信存储不可用：继续试 localStorage */ }
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        const v = localStorage.getItem(key);
        if (v != null && v !== '') return v;
      }
    } catch (e) { /* localStorage 不可用：退化为内存 */ }
    return Object.prototype.hasOwnProperty.call(STORE.mem, key) ? STORE.mem[key] : null;
  },
  set: function (key, value) {
    const s = String(value);
    STORE.mem[key] = s;
    try {
      if (typeof wx !== 'undefined' && wx && typeof wx.setStorageSync === 'function') wx.setStorageSync(key, s);
    } catch (e) { /* 微信落盘失败：仍保留在内存 */ }
    try {
      if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(key, s);
    } catch (e) { /* 浏览器落盘失败：本次成绩仍保留在内存里 */ }
  },
};

/* R8-3：静音跨端持久化 —— 微信无 localStorage，sfx.js 通过 __XCH_STORE 读同一套三层 STORE */
try { if (typeof window !== 'undefined' && window) window.__XCH_STORE = STORE; } catch (e) {}
try { if (typeof globalThis !== 'undefined' && globalThis) globalThis.__XCH_STORE = STORE; } catch (e) {}
const SFX_MUTE_KEY = 'xiaochu.muted';
function setSfxMuted(v) {
  try { if (typeof SFX !== 'undefined' && SFX && SFX.isMuted() !== !!v) SFX.toggleMute(); } catch (e) {}
  STORE.set(SFX_MUTE_KEY, v ? '1' : '0');
}
function applySfxMuteFromStore() {
  const on = STORE.get(SFX_MUTE_KEY) === '1';
  try { if (typeof SFX !== 'undefined' && SFX && SFX.isMuted() !== on) SFX.toggleMute(); } catch (e) {}
}

/* 关卡星级存档：key 固定 xiaochu.levelStars，value = {"1":3,...}；只升不降 */
const LEVEL_STARS_KEY = 'xiaochu.levelStars';
const LEVEL_STARS = { map: {} };

function starsParse(raw) {
  if (raw == null || raw === '') return null;
  const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return obj && typeof obj === 'object' ? obj : null;
}
function starsApply(obj) {
  for (const k in obj) {
    if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
    const n = parseInt(k, 10);
    const v = parseInt(obj[k], 10);
    if (n >= 1 && n <= LEVEL_COUNT && v > 0) LEVEL_STARS.map[n] = clamp(v, 1, 3);
  }
}
function loadLevelStars() {
  try {
    const obj = starsParse(STORE.get(LEVEL_STARS_KEY));
    if (obj) starsApply(obj);
  } catch (e) { /* 脏数据：忽略，不影响启动 */ }
}
function saveLevelStars(n, stars) {
  const old = LEVEL_STARS.map[n] || 0;
  if (stars <= old) return; /* 只升不降：重玩打低不覆盖最佳成绩 */
  LEVEL_STARS.map[n] = stars;
  STORE.set(LEVEL_STARS_KEY, JSON.stringify(LEVEL_STARS.map));
  /* S5/T14：关卡榜单独一键（与冲分/无尽榜隔离） */
  boardPush(BOARD_LEVEL_KEY, { no: n, stars: stars, score: stars, at: Date.now() });
}
function starsOf(n) { return LEVEL_STARS.map[n] || 0; }
function starTotal() {
  let n = 0;
  for (let i = 1; i <= LEVEL_COUNT; i++) n += starsOf(i);
  return n;
}
/* 解锁规则（裁定）：第 1 关常开；第 N 关需第 N-1 关拿到 ≥1★ */
function levelUnlocked(n) { return n <= 1 || starsOf(n - 1) >= 1; }
function clearedLevels() {
  let n = 0;
  for (let i = 1; i <= LEVEL_COUNT; i++) if (starsOf(i) > 0) n++;
  return n;
}
/* 第一张「已解锁未通关」的关 = 列表里打「下一关」推荐标的那张（规范 §4.4 / §7.5，不用 clearedLevels 当索引） */
function recommendLevel() {
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    if (levelUnlocked(n) && starsOf(n) === 0) return n;
  }
  return 0;
}

/* 累计金币 / 今日最佳（裁定 1）：xiaochu.coins（只增）、xiaochu.dailyBest={date,best}（本地日期跨天清零） */
const COINS_KEY = 'xiaochu.coins';
const ITEMS_KEY = 'xiaochu.items';        /* R9d：道具库存 {"vault":n,"battery":n} */
const SIGN_KEY = 'xiaochu.lastSign';      /* R9d：最近签到周（"2026-W49"） */
const VIDEO_KEY = 'xiaochu.videoDate';    /* R9d：最近领视频奖励的本地日期 */
let AD_UNIT_ID = '';                      /* R9d：留空 = 走 2s 模拟广告；填真实 adUnitId 才接 wx 激励视频（R11：let 便于探针注入） */
let AD_INSTANCE = null;                   /* R9e-B5：wx 激励视频单例（存在即复用） */
let AD_CLOSE = null;                      /* R11-A1：模块级 onClose 回调引用，offClose 必须移同一个函数 */
const DAILY_KEY = 'xiaochu.dailyBest';
let COINS = 0;
let DAILY = { date: '', best: 0 };
/* R4：震动开关（默认开，与静音独立）与教学引导完成标记 */
let VIBE_ON = true;
let TUT_DONE = false;
let SP_TOAST_DONE = {};

/* A5：震动封装。微信走 wx.vibrateShort（type 只认 heavy/medium/light），浏览器降级 navigator.vibrate。
 * 静音不影响震动；开关关闭时整段静默。探针沙箱没有 wx/navigator → try/catch 兜底。 */
function vibe(kind) {
  if (!VIBE_ON) return;
  try {
    if (typeof wx !== 'undefined' && wx && typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: kind === 'heavy' ? 'heavy' : kind === 'medium' ? 'medium' : 'light' });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'heavy' ? 45 : kind === 'medium' ? 25 : 12);
    }
  } catch (e) { /* 震动失败不影响玩法 */ }
}

/* 极简 toast：底部半透明黑底白字，3s 渐隐（E42「炸到的餐进备餐台」、B17「备餐台满」共用） */
function toast(text, color) {
  S.toasts.push({ text: text, color: color || '#FFF8E1', t: 0, dur: 3 });
  if (S.toasts.length > 3) S.toasts.shift();
}

function todayStr() {
  const d = new Date();
  const m = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}

/* ================= S5 / T12–T14：每日冲分（Daily Score Attack）+ 三榜隔离 =================
 * 规则见 39 号 §4：日种子、限步 30、8 单、3 次/天取最佳、只发金币、不计通关/不计星。
 * 榜：冲分 / 无尽 / 关卡 三个 localStorage 键完全分开（D11），互不写入。 */
const DAILY_RUN_KEY = 'xiaochu.daily';          /* 当日：{date, seed, runs, best, bestSteps, bestCombo, claimedMax} */
const BOARD_SCORE_KEY = 'xiaochu.board.score';  /* 冲分榜 */
const BOARD_ENDLESS_KEY = 'xiaochu.board.endless'; /* 无尽榜（S6 用，先建键） */
const BOARD_LEVEL_KEY = 'xiaochu.board.level';  /* 关卡榜 */
const DAILY_MAX_RUNS = 3;
const DAILY_MOVES = 30;
const DAILY_ORDERS = 8;
/* 经典五样 + 两个经典套餐（汉堡套餐 / 双堡分享餐），need 3，窗 30s，无 t3 */
const DAILY_CFG = {
  dishSet: [0, 10, 11], sets: [1, 2], need: 3,
  orders: DAILY_ORDERS, moves: DAILY_MOVES, hot: 30, hotFirst: 34,
  typeMin: 3, typeMax: 4, needMin: 3, needMax: 4,
  twin: 0, rush: 0, penalty: 0, layers: null, t3: null,
};
let dailyRngFn = null; /* 冲分局注入；非冲分恒 null，行为与 v0.99.4 逐字节一致 */
function rngNow() { return dailyRngFn ? dailyRngFn() : Math.random(); }
function dailyDateStr() {
  const d = new Date();
  const m = d.getMonth() + 1, day = d.getDate();
  return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
}
function dailySeedStr() { return 'daily-' + dailyDateStr().replace(/-/g, '') + '-v1'; }
function dailyHash(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function dailyState() {
  const def = { date: dailyDateStr(), seed: dailySeedStr(), runs: 0, best: 0, bestSteps: 0, bestCombo: 0, claimedMax: 0 };
  let o = null;
  try {
    const raw = STORE.get(DAILY_RUN_KEY);
    o = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null;
  } catch (e) { o = null; }
  if (!o || typeof o !== 'object' || o.date !== dailyDateStr()) return def;
  return {
    date: o.date, seed: dailySeedStr(),
    runs: Math.max(0, Math.floor(o.runs || 0)),
    best: Math.max(0, Math.floor(o.best || 0)),
    bestSteps: Math.max(0, Math.floor(o.bestSteps || 0)),
    bestCombo: Math.max(0, Math.floor(o.bestCombo || 0)),
    claimedMax: Math.max(0, Math.floor(o.claimedMax || 0)),
  };
}
function dailySaveState(st) { STORE.set(DAILY_RUN_KEY, JSON.stringify(st)); }
function dailyRunsLeft() { return Math.max(0, DAILY_MAX_RUNS - dailyState().runs); }
function dailyConsumeRun() {
  const st = dailyState();
  st.runs += 1;
  dailySaveState(st);
  return st.runs;
}
function boardLoad(key) {
  try {
    const raw = STORE.get(key);
    const a = raw ? JSON.parse(raw) : [];
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}
function boardSave(key, arr) { STORE.set(key, JSON.stringify(arr.slice(0, 10))); }
function boardPush(key, entry) {
  const a = boardLoad(key);
  a.push(entry);
  a.sort(function (x, y) { return ((y.score || 0) - (x.score || 0)) || ((x.at || 0) - (y.at || 0)); });
  boardSave(key, a);
  return a;
}
function dailyScoreOf() {
  const sp = S.spCnt ? (S.spCnt.rocket + S.spCnt.rainbow + S.spCnt.bomb) : 0;
  const fresh = Math.max(0, S.freshSum || 0);
  const combo = S.maxCombo || 0;
  const movesLeft = Math.max(0, Math.floor(S.moves || 0));
  return Math.round((S.delivered || 0) * 120 + fresh * 60 + sp * 30 + combo * 20 + movesLeft * 10);
}
function dailyRewardTier(score) {
  return score >= 1500 ? 150 : score >= 1200 ? 100 : score >= 900 ? 60 : score >= 600 ? 30 : 10;
}

function loadProgress() {
  try {
    const c = parseInt(STORE.get(COINS_KEY), 10);
    COINS = c > 0 ? c : 0;
  } catch (e) { COINS = 0; }
  try {
    const raw = STORE.get(DAILY_KEY);
    const obj = raw ? (typeof raw === 'string' ? JSON.parse(raw) : raw) : null;
    if (obj && typeof obj === 'object' && obj.date === todayStr() && obj.best > 0) {
      DAILY = { date: obj.date, best: Math.floor(obj.best) };
    } else {
      DAILY = { date: todayStr(), best: 0 };
    }
  } catch (e) { DAILY = { date: todayStr(), best: 0 }; }
  /* R4：震动开关 / 教学引导标记（坏档一律回落默认值，静默） */
  try {
    const v = STORE.get(VIBE_KEY);
    VIBE_ON = !(v === '0' || v === 0 || v === false || v === 'false');
  } catch (e) { VIBE_ON = true; }
  try {
    const t = STORE.get(TUT_KEY);
    TUT_DONE = !!(t === '1' || t === 1 || t === true || t === 'true');
  } catch (e) { TUT_DONE = false; }
  try {
    const st = STORE.get(SP_TOAST_KEY);
    SP_TOAST_DONE = {};
    if (st) { const o = JSON.parse(st); if (o && typeof o === 'object') SP_TOAST_DONE = o; }
  } catch (e) { SP_TOAST_DONE = {}; }
}
function toggleVibe() {
  VIBE_ON = !VIBE_ON;
  saveVibe();
  if (VIBE_ON) vibe('light');
  toast(VIBE_ON ? '震动已开' : '震动已关', '#FFE082');
}

function saveVibe() {
  try { STORE.set(VIBE_KEY, VIBE_ON ? '1' : '0'); } catch (e) { /* 静默 */ }
}
function saveSpecialToast() {
  try { STORE.set(SP_TOAST_KEY, JSON.stringify(SP_TOAST_DONE)); } catch (e) { /* 静默 */ }
}

function saveTutorialDone() {
  try { STORE.set(TUT_KEY, '1'); } catch (e) { /* 静默 */ }
}
function addCoins(n) {
  if (!(n > 0)) return;
  COINS += n;
  STORE.set(COINS_KEY, String(COINS));
}

/* ===== R9d：道具库存（18 文档 §6 获取与携带 / §7 背包入口） =====
 * 41 号 T18：库存通用化为 6 键；`vault` 保留为 hotbox 的别名（旧代码/旧探针直接读 INV.vault）。 */
let INV = { hotbox: 2, battery: 2, detour: 0, reroll: 0, preview: 0, headstart: 0 };
Object.defineProperty(INV, 'vault', {
  get: function () { return this.hotbox; },
  set: function (v) { this.hotbox = v; },
  enumerable: false, configurable: true,
});
const ITEMS_V2_KEY = 'xiaochu.items.v2';

function itemsNorm(o) {
  /* 41 §9.2-3：坏字段（非数/负/字符串）回退 0；hotbox/battery 首次回退 2（保 r9d_check 旧断言） */
  const out = {};
  for (let i = 0; i < ITEM_IDS.length; i++) {
    const id = ITEM_IDS[i];
    const v = o ? o[id] : null;
    let n = (v == null || v === '' || (typeof v !== 'number' && typeof v !== 'string')) ? (id === 'hotbox' || id === 'battery' ? 2 : 0) : Number(v);
    if (!isFinite(n) || n < 0) n = (id === 'hotbox' || id === 'battery') ? 2 : 0;
    out[id] = Math.min(ITEM_MAX, Math.floor(n));
  }
  return out;
}

function loadVault() {
  let raw = null, old = null;
  try { raw = STORE.get(ITEMS_V2_KEY); } catch (e) { raw = null; }
  try { old = STORE.get(ITEMS_KEY); } catch (e) { old = null; }
  let o = null, migrated = false;
  if (raw) {
    try {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') o = (p.items && typeof p.items === 'object') ? p.items : p;
    } catch (e) { o = null; }
  }
  if (!o && old) {
    /* 41 §9.2-1：旧档 {vault,battery} → hotbox=vault、battery=battery，其余 0；立即写 v2，不清旧键 */
    try {
      const q = JSON.parse(old);
      if (q && typeof q === 'object') { o = { hotbox: q.vault, battery: q.battery }; migrated = true; }
    } catch (e) { o = null; }
  }
  const next = itemsNorm(o);
  for (let i = 0; i < ITEM_IDS.length; i++) INV[ITEM_IDS[i]] = next[ITEM_IDS[i]];
  if (migrated) saveVault();   /* 41 §9.2-1：迁移后立即写 v2（旧键保留） */
}

function saveVault() {
  try {
    const items = {};
    for (let i = 0; i < ITEM_IDS.length; i++) items[ITEM_IDS[i]] = INV[ITEM_IDS[i]] | 0;
    STORE.set(ITEMS_V2_KEY, JSON.stringify({ v: 2, items: items }));
  } catch (e) {}
}

/* 41 §4：6 键直取；'vault' 仍可查（老调用点/探针） */
function stockKeyOf(id) {
  if (id === 'vault') return 'hotbox';
  return ITEM_IDS.indexOf(id) >= 0 ? id : null;
}
function stockOf(id) { const k = stockKeyOf(id); return k ? (INV[k] | 0) : 0; }

function bagTotal() {
  let n = 0;
  for (let i = 0; i < ITEM_IDS.length; i++) n += stockOf(ITEM_IDS[i]);
  return n;
}

/* ISO 周（"2026-W49"）—— 周签到的跨周判定 */
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const year = t.getUTCFullYear();
  const dayOfYear = Math.floor((t - Date.UTC(year, 0, 0)) / 86400000);
  return year + '-W' + String(Math.ceil(dayOfYear / 7)).padStart(2, '0');
}
function weekKey() { return isoWeek(new Date()); }

function signDone() { try { return STORE.get(SIGN_KEY) === weekKey(); } catch (e) { return false; } }
function videoDone() { try { return STORE.get(VIDEO_KEY) === todayStr(); } catch (e) { return false; } }

/* 41 §4：通用发放（单件）—— 站点收菜、签到、广告、任务都用它 */
function grantItem(id, n, msg, color) {
  const k = stockKeyOf(id);
  if (!k) return 0;
  const before = INV[k] | 0;
  INV[k] = Math.min(ITEM_MAX, before + (n || 0));
  const got = INV[k] - before;
  saveVault();
  if (msg) toast(msg, color || '#66BB6A');
  vibe('light');
  return got;
}

/* 旧签名保留（保温箱 +N / 电瓶 +N 两件一起发）：内部转 grantItem，避免旧调用点漏改 */
function grantItems(vaultN, batteryN, msg, color) {
  if (vaultN) grantItem('hotbox', vaultN);
  if (batteryN) grantItem('battery', batteryN);
  if (msg) toast(msg, color || '#66BB6A');
}

/* 41 §5.6：「随机 1 件」按权重抽取（广告/任务/冲分用） */
function grantRandomItem(msg, color, onlyUnlocked) {
  const pool = [];
  let total = 0;
  for (let i = 0; i < ITEM_IDS.length; i++) {
    const d = ITEM_DEFS[ITEM_IDS[i]];
    const need = d.unlock || 1;          /* unlock=0 表示 Lv1 即解锁 */
    if (onlyUnlocked && STATION.lv < need) continue;
    total += d.weight;
    pool.push({ id: ITEM_IDS[i], w: d.weight });
  }
  if (!pool.length) return '';
  let r = Math.random() * total, pick = pool[0].id;
  for (let i = 0; i < pool.length; i++) { r -= pool[i].w; if (r <= 0) { pick = pool[i].id; break; } }
  const got = grantItem(pick, 1);
  if (msg) toast(msg + '（' + (ITEM_DEFS[pick].name) + ' ×' + got + '）', color || '#66BB6A');
  return pick;
}

function grantSign() {
  if (signDone()) { toast('本周已经签过了，下周再来', '#FFE082'); return false; }
  STORE.set(SIGN_KEY, weekKey());
  grantItem('hotbox', 1, '签到 +1 保温箱');   /* 41 §5.6：周签到改「保温箱 ×1」单件 */
  return true;
}

function grantVideo() {
  if (videoDone()) { toast('今天的广告奖励领过了，明天再来', '#FFE082'); return false; }
  STORE.set(VIDEO_KEY, todayStr());
  grantRandomItem('广告奖励 +1', '#66BB6A', true);   /* 41 §5.6：原 +2 件 → +1 件随机 */
  return true;
}
function recordDailyBest(n) {
  if (!(n > 0)) return;
  if (DAILY.date !== todayStr()) DAILY = { date: todayStr(), best: 0 };
  if (n <= DAILY.best) return;
  DAILY.best = Math.floor(n);
  STORE.set(DAILY_KEY, JSON.stringify(DAILY));
}

/* ---------------- 画布与自适应 ---------------- */
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  viewScale = s;
  cv.style.width = Math.round(W * s) + 'px';
  cv.style.height = Math.round(H * s) + 'px';
  cv.width = Math.round(W * s * dpr);
  cv.height = Math.round(H * s * dpr);
  ctx.setTransform(s * dpr, 0, 0, s * dpr, 0, 0);
}
window.addEventListener('resize', resize);

/* ---------------- 五种餐品（全部代码绘制） ---------------- */
function drawFood(type, cx, cy, size) {
  const s = size;
  ctx.save();
  ctx.translate(cx, cy);

  /* 底盘阴影 */
  ctx.beginPath();
  ctx.ellipse(0, s * 0.38, s * 0.3, s * 0.07, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fill();

  if (type === 0) { /* 汉堡 */
    fillRR(-0.36 * s, -0.02 * s, 0.72 * s, 0.26 * s, 0.1 * s, '#E8A33D');
    fillRR(-0.33 * s, -0.13 * s, 0.66 * s, 0.12 * s, 0.04 * s, '#7A3B22');
    fillRR(-0.39 * s, -0.2 * s, 0.78 * s, 0.09 * s, 0.04 * s, '#6BAF3C');
    ctx.beginPath();
    ctx.ellipse(0, -0.16 * s, 0.36 * s, 0.24 * s, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#F2B04A';
    ctx.fill();
    ctx.fillStyle = '#FFF3D6';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc((-0.15 + 0.15 * i) * s, -0.27 * s, 0.024 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 1) { /* 奶茶 */
    fillRR(-0.3 * s, -0.32 * s, 0.6 * s, 0.1 * s, 0.04 * s, '#EAD9B6');
    ctx.beginPath();
    ctx.moveTo(-0.26 * s, -0.22 * s);
    ctx.lineTo(0.26 * s, -0.22 * s);
    ctx.lineTo(0.19 * s, 0.3 * s);
    ctx.lineTo(-0.19 * s, 0.3 * s);
    ctx.closePath();
    ctx.fillStyle = '#F6E7C9';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-0.23 * s, -0.1 * s);
    ctx.lineTo(0.23 * s, -0.1 * s);
    ctx.lineTo(0.175 * s, 0.27 * s);
    ctx.lineTo(-0.175 * s, 0.27 * s);
    ctx.closePath();
    ctx.fillStyle = '#C98A5B';
    ctx.fill();
    ctx.fillStyle = '#3A2620';
    [[-0.07, 0.18], [0.03, 0.22], [0.11, 0.16]].forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p[0] * s, p[1] * s, 0.035 * s, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.strokeStyle = '#E53935';
    ctx.lineWidth = 0.06 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.07 * s, -0.3 * s);
    ctx.lineTo(0.15 * s, -0.52 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else if (type === 2) { /* 寿司 */
    fillRR(-0.31 * s, -0.06 * s, 0.62 * s, 0.36 * s, 0.13 * s, '#FBF7EE');
    fillRR(-0.34 * s, -0.28 * s, 0.68 * s, 0.24 * s, 0.09 * s, '#F08050');
    fillRR(-0.06 * s, -0.32 * s, 0.12 * s, 0.6 * s, 0.03 * s, '#2F3A34');
  } else if (type === 3) { /* 披萨 */
    ctx.beginPath();
    ctx.moveTo(0, -0.34 * s);
    ctx.lineTo(0.37 * s, 0.28 * s);
    ctx.lineTo(-0.37 * s, 0.28 * s);
    ctx.closePath();
    ctx.fillStyle = '#EF9F27';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, -0.26 * s);
    ctx.lineTo(0.3 * s, 0.22 * s);
    ctx.lineTo(-0.3 * s, 0.22 * s);
    ctx.closePath();
    ctx.fillStyle = '#FFD24D';
    ctx.fill();
    ctx.fillStyle = '#E53935';
    [[0, -0.04], [-0.12, 0.1], [0.1, 0.08]].forEach(function (p) {
      ctx.beginPath();
      ctx.arc(p[0] * s, p[1] * s, 0.045 * s, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (type === 4) { /* 面 */
    ctx.beginPath();
    ctx.arc(0, 0, 0.34 * s, 0, Math.PI);
    ctx.fillStyle = '#E8503A';
    ctx.fill();
    fillRR(-0.37 * s, -0.05 * s, 0.74 * s, 0.1 * s, 0.05 * s, '#D84315');
    ctx.strokeStyle = '#F5D76E';
    ctx.lineWidth = 0.05 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.2 * s, -0.08 * s);
    ctx.bezierCurveTo(-0.1 * s, -0.26 * s, 0.02 * s, -0.02 * s, 0.12 * s, -0.2 * s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0.02 * s, -0.08 * s);
    ctx.bezierCurveTo(0.1 * s, -0.3 * s, 0.2 * s, -0.06 * s, 0.26 * s, -0.24 * s);
    ctx.stroke();
    ctx.strokeStyle = '#8D4A2B';
    ctx.lineWidth = 0.04 * s;
    ctx.beginPath();
    ctx.moveTo(-0.06 * s, -0.32 * s);
    ctx.lineTo(-0.22 * s, -0.12 * s);
    ctx.moveTo(0, -0.34 * s);
    ctx.lineTo(-0.14 * s, -0.14 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else if (type === 5) { /* 炸鸡桶：梯形桶 + 白条纹（42 §2.1） */
    ctx.beginPath();
    ctx.moveTo(-0.3 * s, -0.24 * s);
    ctx.lineTo(0.3 * s, -0.24 * s);
    ctx.lineTo(0.22 * s, 0.3 * s);
    ctx.lineTo(-0.22 * s, 0.3 * s);
    ctx.closePath();
    ctx.fillStyle = '#C0392B';
    ctx.fill();
    fillRR(-0.32 * s, -0.34 * s, 0.64 * s, 0.13 * s, 0.05 * s, '#E74C3C');
    ctx.fillStyle = '#FFF3D6';
    ctx.fillRect(-0.13 * s, -0.12 * s, 0.08 * s, 0.33 * s);
    ctx.fillRect(0.05 * s, -0.12 * s, 0.08 * s, 0.33 * s);
    ctx.fillStyle = '#D9A441';
    ctx.beginPath(); ctx.arc(-0.13 * s, -0.35 * s, 0.1 * s, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0.09 * s, -0.37 * s, 0.09 * s, 0, Math.PI * 2); ctx.fill();
  } else if (type === 6) { /* 咖啡：高杯 + 杯盖（42 §2.1） */
    ctx.beginPath();
    ctx.moveTo(-0.24 * s, -0.18 * s);
    ctx.lineTo(0.24 * s, -0.18 * s);
    ctx.lineTo(0.17 * s, 0.3 * s);
    ctx.lineTo(-0.17 * s, 0.3 * s);
    ctx.closePath();
    ctx.fillStyle = '#6D4C41';
    ctx.fill();
    fillRR(-0.27 * s, -0.3 * s, 0.54 * s, 0.12 * s, 0.04 * s, '#3E2723');
    fillRR(-0.2 * s, -0.04 * s, 0.4 * s, 0.14 * s, 0.03 * s, '#A1887F');
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 0.03 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.08 * s, -0.38 * s);
    ctx.quadraticCurveTo(-0.15 * s, -0.46 * s, -0.06 * s, -0.54 * s);
    ctx.moveTo(0.09 * s, -0.38 * s);
    ctx.quadraticCurveTo(0.02 * s, -0.46 * s, 0.11 * s, -0.54 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else if (type === 7) { /* 包子：圆球 + 顶部褶（42 §2.1） */
    ctx.beginPath();
    ctx.arc(0, 0.04 * s, 0.3 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#FFF8E7';
    ctx.fill();
    ctx.strokeStyle = '#E8DCC0';
    ctx.lineWidth = 0.03 * s;
    ctx.stroke();
    ctx.strokeStyle = '#D9C9A5';
    ctx.lineWidth = 0.035 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -0.24 * s); ctx.lineTo(0, -0.06 * s);
    ctx.moveTo(-0.02 * s, -0.2 * s); ctx.lineTo(-0.17 * s, -0.04 * s);
    ctx.moveTo(0.02 * s, -0.2 * s); ctx.lineTo(0.17 * s, -0.04 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else if (type === 8) { /* 烤串：长签斜穿 + 方块（42 §2.1） */
    ctx.strokeStyle = '#C8A165';
    ctx.lineWidth = 0.05 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.28 * s, 0.34 * s);
    ctx.lineTo(0.3 * s, -0.34 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
    const chunks = [[-0.13, 0.12], [0.01, -0.02], [0.15, -0.16]];
    for (let i = 0; i < chunks.length; i++) {
      fillRR(chunks[i][0] * s - 0.1 * s, chunks[i][1] * s - 0.1 * s, 0.2 * s, 0.2 * s, 0.04 * s,
        i === 1 ? '#8D6E63' : '#A0522D');
    }
    ctx.beginPath(); ctx.arc(-0.28 * s, 0.34 * s, 0.045 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#6D4C41'; ctx.fill();
  } else if (type === 9) { /* 冰淇淋：锥 + 粉球（42 §2.1） */
    ctx.beginPath();
    ctx.moveTo(-0.2 * s, -0.02 * s);
    ctx.lineTo(0.2 * s, -0.02 * s);
    ctx.lineTo(0, 0.34 * s);
    ctx.closePath();
    ctx.fillStyle = '#E8C98A';
    ctx.fill();
    ctx.strokeStyle = '#C9A45C';
    ctx.lineWidth = 0.025 * s;
    ctx.beginPath();
    ctx.moveTo(-0.08 * s, 0.08 * s); ctx.lineTo(0.06 * s, 0.2 * s);
    ctx.moveTo(0.01 * s, 0.04 * s); ctx.lineTo(-0.02 * s, 0.27 * s);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -0.12 * s, 0.22 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#F48FB1'; ctx.fill();
    ctx.beginPath(); ctx.arc(-0.02 * s, -0.14 * s, 0.09 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#F8BBD0'; ctx.fill();
    ctx.beginPath(); ctx.arc(0, -0.34 * s, 0.06 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#E53935'; ctx.fill();
  } else if (type === 10) { /* 薯条：红盒 + 竖条（42 §2.1） */
    const fr = ['#F5D76E', '#F7E08A', '#F2C94C', '#F5D76E'];
    for (let i = 0; i < 4; i++) {
      fillRR((-0.2 + i * 0.11) * s, (-0.36 + (i % 2) * 0.05) * s, 0.07 * s, 0.34 * s, 0.02 * s, fr[i]);
    }
    ctx.beginPath();
    ctx.moveTo(-0.26 * s, -0.02 * s);
    ctx.lineTo(0.26 * s, -0.02 * s);
    ctx.lineTo(0.2 * s, 0.32 * s);
    ctx.lineTo(-0.2 * s, 0.32 * s);
    ctx.closePath();
    ctx.fillStyle = '#D32F2F';
    ctx.fill();
    fillRR(-0.27 * s, -0.07 * s, 0.54 * s, 0.09 * s, 0.03 * s, '#E53935');
    ctx.fillStyle = '#FFF3D6';
    ctx.beginPath();
    ctx.moveTo(-0.16 * s, 0.24 * s);
    ctx.lineTo(-0.08 * s, 0.06 * s);
    ctx.lineTo(0, 0.2 * s);
    ctx.lineTo(0.08 * s, 0.06 * s);
    ctx.lineTo(0.16 * s, 0.24 * s);
    ctx.lineTo(0.12 * s, 0.28 * s);
    ctx.lineTo(0.06 * s, 0.16 * s);
    ctx.lineTo(0, 0.28 * s);
    ctx.lineTo(-0.06 * s, 0.16 * s);
    ctx.lineTo(-0.12 * s, 0.28 * s);
    ctx.closePath();
    ctx.fill();
  } else if (type === 11) { /* 可乐：米白纸杯 + 深褐液 + 白吸管 + 细红环带（42 §2.1 改色：与薯条红盒区分） */
    /* 杯身：一次性米白纸杯 */
    ctx.beginPath();
    ctx.moveTo(-0.24 * s, -0.22 * s);
    ctx.lineTo(0.24 * s, -0.22 * s);
    ctx.lineTo(0.18 * s, 0.32 * s);
    ctx.lineTo(-0.18 * s, 0.32 * s);
    ctx.closePath();
    ctx.fillStyle = '#D9D2C4';
    ctx.fill();
    /* 杯口略深一档 */
    ctx.beginPath();
    ctx.moveTo(-0.24 * s, -0.22 * s);
    ctx.lineTo(0.24 * s, -0.22 * s);
    ctx.lineTo(0.232 * s, -0.15 * s);
    ctx.lineTo(-0.232 * s, -0.15 * s);
    ctx.closePath();
    ctx.fillStyle = '#C9C1B2';
    ctx.fill();
    /* 杯内可乐液：深褐，顶部平液面 */
    ctx.beginPath();
    ctx.moveTo(-0.223 * s, -0.1 * s);
    ctx.lineTo(0.223 * s, -0.1 * s);
    ctx.lineTo(0.172 * s, 0.29 * s);
    ctx.lineTo(-0.172 * s, 0.29 * s);
    ctx.closePath();
    ctx.fillStyle = '#3E2723';
    ctx.fill();
    /* 细红环带（保留可乐品牌感，面积小） */
    ctx.beginPath();
    ctx.moveTo(-0.207 * s, 0.105 * s);
    ctx.lineTo(0.207 * s, 0.105 * s);
    ctx.lineTo(0.199 * s, 0.15 * s);
    ctx.lineTo(-0.199 * s, 0.15 * s);
    ctx.closePath();
    ctx.fillStyle = '#D32F2F';
    ctx.fill();
    /* 白色吸管（先描浅灰边，保证米白杯身上可见） */
    ctx.strokeStyle = '#B9B1A3';
    ctx.lineWidth = 0.12 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0.09 * s, -0.18 * s);
    ctx.lineTo(0.03 * s, -0.5 * s);
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 0.085 * s;
    ctx.beginPath();
    ctx.moveTo(0.09 * s, -0.18 * s);
    ctx.lineTo(0.03 * s, -0.5 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
    /* 气泡 2–3 个白点 */
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    [[-0.08, 0.02], [0.05, 0.16], [-0.02, 0.24]].forEach(function (p) {
      ctx.beginPath(); ctx.arc(p[0] * s, p[1] * s, 0.022 * s, 0, Math.PI * 2); ctx.fill();
    });
  } else if (type === 12) { /* 卤肉饭：碗 + 深色浇头 + 半边卤蛋（42 §2.1） */
    ctx.beginPath();
    ctx.arc(0, 0.02 * s, 0.32 * s, 0, Math.PI);
    ctx.fillStyle = '#FBF7EE';
    ctx.fill();
    fillRR(-0.34 * s, -0.03 * s, 0.68 * s, 0.08 * s, 0.03 * s, '#E0D6C2');
    ctx.beginPath();
    ctx.arc(0, 0.02 * s, 0.26 * s, Math.PI, Math.PI * 2);
    ctx.fillStyle = '#6D4C41';
    ctx.fill();
    ctx.fillStyle = '#4E342E';
    [[-0.1, -0.07], [0.06, -0.05], [0, -0.15]].forEach(function (p) {
      ctx.beginPath(); ctx.arc(p[0] * s, p[1] * s, 0.045 * s, 0, Math.PI * 2); ctx.fill();
    });
    ctx.beginPath(); ctx.arc(-0.12 * s, -0.16 * s, 0.08 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#FFF8E7'; ctx.fill();
    ctx.beginPath(); ctx.arc(-0.12 * s, -0.16 * s, 0.04 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#F4A62A'; ctx.fill();
    ctx.strokeStyle = '#2E6FA8';
    ctx.lineWidth = 0.045 * s;
    ctx.beginPath();
    ctx.arc(0, 0.02 * s, 0.32 * s, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  } else if (type === 13) { /* 卤蛋：深棕椭圆 + 十字切口（42 §2.1） */
    ctx.beginPath();
    ctx.ellipse(0, 0.04 * s, 0.26 * s, 0.32 * s, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#4E342E';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-0.06 * s, -0.1 * s, 0.1 * s, 0.13 * s, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    ctx.strokeStyle = '#D7CCC8';
    ctx.lineWidth = 0.04 * s;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -0.22 * s); ctx.lineTo(0, 0.24 * s);
    ctx.moveTo(-0.18 * s, 0.02 * s); ctx.lineTo(0.18 * s, 0.02 * s);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else { /* 14 三明治：三角双层 + 牙签（42 §2.1） */
    ctx.beginPath();
    ctx.moveTo(0, -0.34 * s);
    ctx.lineTo(0.36 * s, 0.26 * s);
    ctx.lineTo(-0.36 * s, 0.26 * s);
    ctx.closePath();
    ctx.fillStyle = '#F5D76E';
    ctx.fill();
    ctx.save();
    ctx.clip();
    fillRR(-0.34 * s, -0.02 * s, 0.68 * s, 0.07 * s, 0.02 * s, '#7CB342');
    fillRR(-0.34 * s, 0.07 * s, 0.68 * s, 0.07 * s, 0.02 * s, '#E53935');
    fillRR(-0.34 * s, 0.16 * s, 0.68 * s, 0.06 * s, 0.02 * s, '#F8BBD0');
    ctx.restore();
    ctx.strokeStyle = '#D4A93C';
    ctx.lineWidth = 0.035 * s;
    ctx.beginPath();
    ctx.moveTo(0, -0.34 * s);
    ctx.lineTo(0.36 * s, 0.26 * s);
    ctx.lineTo(-0.36 * s, 0.26 * s);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#8D6E63';
    ctx.lineWidth = 0.03 * s;
    ctx.beginPath();
    ctx.moveTo(0, -0.34 * s);
    ctx.lineTo(0, -0.48 * s);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -0.5 * s, 0.045 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#E53935'; ctx.fill();
  }
  ctx.restore();
}

/* ---------------- 猫骑手（代码绘制） ---------------- */
function drawCatRider(cx, cy, k) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);

  /* 影子 */
  ctx.beginPath();
  ctx.ellipse(0, 60, 64, 12, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fill();

  /* 外卖箱 */
  fillRR(-88, -50, 44, 50, 8, '#FF7043');
  txt('爆', -66, -34, 22, '#7A1B0B');
  txt('单', -66, -10, 22, '#7A1B0B');

  /* 后轮 */
  ctx.beginPath(); ctx.arc(-42, 36, 22, 0, Math.PI * 2); ctx.fillStyle = '#1B1B1B'; ctx.fill();
  ctx.beginPath(); ctx.arc(-42, 36, 9, 0, Math.PI * 2); ctx.fillStyle = '#9AA0A6'; ctx.fill();
  /* 前轮 */
  ctx.beginPath(); ctx.arc(42, 36, 22, 0, Math.PI * 2); ctx.fillStyle = '#1B1B1B'; ctx.fill();
  ctx.beginPath(); ctx.arc(42, 36, 9, 0, Math.PI * 2); ctx.fillStyle = '#9AA0A6'; ctx.fill();

  /* 车架 */
  fillRR(-46, 10, 92, 20, 9, '#2E3A40');
  /* 车把 */
  ctx.strokeStyle = '#2E3A40';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(40, 12); ctx.lineTo(50, -28); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(50, -28); ctx.lineTo(30, -32); ctx.stroke();
  ctx.lineCap = 'butt';
  /* 前灯 */
  ctx.beginPath(); ctx.arc(52, -28, 7, 0, Math.PI * 2); ctx.fillStyle = '#FFE082'; ctx.fill();

  /* 猫身体 */
  ctx.beginPath(); ctx.arc(-14, -8, 30, 0, Math.PI * 2); ctx.fillStyle = '#FF9800'; ctx.fill();
  /* 围巾 */
  ctx.beginPath();
  ctx.moveTo(-2, -22);
  ctx.lineTo(16, -16);
  ctx.lineTo(-2, -6);
  ctx.closePath();
  ctx.fillStyle = '#E53935';
  ctx.fill();

  /* 猫头 */
  ctx.beginPath(); ctx.arc(2, -44, 27, 0, Math.PI * 2); ctx.fillStyle = '#FFA726'; ctx.fill();
  /* 耳朵 */
  ctx.beginPath(); ctx.moveTo(-18, -62); ctx.lineTo(-8, -82); ctx.lineTo(-2, -62); ctx.closePath(); ctx.fillStyle = '#FFA726'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(22, -62); ctx.lineTo(12, -82); ctx.lineTo(6, -62); ctx.closePath(); ctx.fillStyle = '#FFA726'; ctx.fill();
  /* 头盔 */
  ctx.beginPath();
  ctx.ellipse(2, -58, 28, 22, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = '#FFC107';
  ctx.fill();
  fillRR(-27, -60, 58, 9, 4, '#F5A623');
  /* 眼睛 */
  ctx.fillStyle = '#2B1A10';
  ctx.beginPath(); ctx.arc(-7, -44, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(11, -44, 4, 0, Math.PI * 2); ctx.fill();
  /* 鼻子 */
  ctx.beginPath(); ctx.arc(2, -36, 3, 0, Math.PI * 2); ctx.fillStyle = '#E57373'; ctx.fill();
  /* 胡须 */
  ctx.strokeStyle = 'rgba(60,30,10,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-14, -34); ctx.lineTo(-24, -32); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-14, -36); ctx.lineTo(-24, -38); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(18, -34); ctx.lineTo(28, -32); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(18, -36); ctx.lineTo(28, -38); ctx.stroke();

  ctx.restore();
}

/* ---------------- F-05 送达链路：小绘制件（全部代码绘制） ---------------- */
/* 外卖餐盒：圆角方盒 + 深色描边 + 红色封条；以中心画，size 为边长 */
function drawBox(x, y, size) {
  const h = size / 2;
  fillRR(x - h, y - h, size, size, size * 0.22, '#FFE0B2');
  strokeRR(x - h, y - h, size, size, size * 0.22, '#B26A00', Math.max(2, size * 0.08));
  fillRR(x - size * 0.09, y - h, size * 0.18, size, size * 0.06, '#E53935'); /* 封条 */
  fillRR(x - h, y - size * 0.1, size, size * 0.06, 2, 'rgba(122,59,34,0.55)'); /* 盖子横线 */
}

/* 顾客头像：圆底 + 头发 + 眼 + 笑 + 「好评」气泡；p 只控制气泡透明度 */
function drawCustomer(x, y, r, p) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#FFCC80';
  ctx.fill();
  ctx.strokeStyle = '#8D5A2B';
  ctx.lineWidth = Math.max(2, r * 0.08);
  ctx.stroke();
  /* 头发：上半个圆弧 */
  ctx.beginPath();
  ctx.arc(x, y, r, Math.PI * 1.02, Math.PI * 1.98);
  ctx.strokeStyle = '#5A3A22';
  ctx.lineWidth = Math.max(4, r * 0.22);
  ctx.stroke();
  /* 眼睛 */
  ctx.fillStyle = '#2B1A10';
  ctx.beginPath(); ctx.arc(x - r * 0.34, y - r * 0.08, r * 0.1, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + r * 0.34, y - r * 0.08, r * 0.1, 0, Math.PI * 2); ctx.fill();
  /* 笑 */
  ctx.beginPath();
  ctx.arc(x, y + r * 0.12, r * 0.38, Math.PI * 0.18, Math.PI * 0.82);
  ctx.strokeStyle = '#2B1A10';
  ctx.lineWidth = Math.max(2, r * 0.09);
  ctx.stroke();
  ctx.restore();

  /* 「好评」气泡 */
  const ba = clamp((p - 0.35) / 0.65, 0, 1);
  if (ba > 0) {
    ctx.save();
    ctx.globalAlpha = ba;
    const bw = r * 1.6, bh = r * 0.66;
    fillRR(x - bw / 2, y - r - bh - 8, bw, bh, bh * 0.4, 'rgba(255,248,225,0.95)');
    txt('好评', x, y - r - bh / 2 - 8, Math.max(16, r * 0.5), '#8D4A2B');
    ctx.restore();
  }
}

/* 金币：金色圆片 + 内圈 + 「¥」；以中心画 */
function drawCoin(x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#FFC107';
  ctx.fill();
  ctx.strokeStyle = '#B26A00';
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(178,106,0,0.75)';
  ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.stroke();
  txt('¥', x, y + r * 0.04, Math.max(12, r * 1.05), '#8D4A00');
}

/* 送达链路绘制：基于 d.t 的时间轴状态机（1.2s），不设 S.busy、不阻塞拖动。
 * 硬约束：所有贴订单卡的元素必须 < 1.0s 结束（tickOrders 在 doneT<=0 时换新单）。 */
function drawDeliveries() {
  for (let k = 0; k < S.deliveries.length; k++) {
    const d = S.deliveries[k];
    const i = d.i;
    const cardX = ORDER_X[i], cardY = ORDER_Y + 66;
    const t = d.t;

    /* --- 阶段 1：餐盒起飞 0 ~ 0.42s，从备餐台对应槽位飞向订单卡左侧 --- */
    if (t < 0.42) {
      d.slots.forEach(function (type, b) {
        const pb = clamp((t - b * 0.06) / 0.42, 0, 1); /* 3 个错峰 60ms */
        if (pb <= 0) return;
        const pe = easeOutCubic(pb);
        const sx = 122 + 208 * type, sy = 1444;
        const ex = cardX - 130, ey = cardY;
        const mx = (sx + ex) / 2, my = (sy + ey) / 2 - 80; /* 控制点在中点上方 80px */
        const x = (1 - pe) * (1 - pe) * sx + 2 * (1 - pe) * pe * mx + pe * pe * ex;
        const y = (1 - pe) * (1 - pe) * sy + 2 * (1 - pe) * pe * my + pe * pe * ey;
        drawBox(x, y, 28);
      });
    }

    /* --- 阶段 2：骑手 0.42 ~ 1.12s（抛物线保留，压到 0.7s） --- */
    const p2 = clamp((t - 0.42) / 0.7, 0, 1);
    if (p2 > 0 && t < 1.12) {
      const pe = easeInOutQuad(p2);
      const x = cardX - 130 + pe * (ORDER_W + 260);
      const y = cardY + Math.sin(p2 * Math.PI) * -46;
      drawCatRider(x, y, 0.72);
    }

    /* --- 阶段 3：顾客头像 0.47 ~ 0.73s（< 1.0s） --- */
    const p3 = clamp((t - 0.47) / 0.26, 0, 1);
    if (p3 > 0 && p3 < 1) {
      const sc = Math.min(easeOutBack(p3), 1.15);
      drawCustomer(cardX + 160, cardY, 40 * sc, p3);
    }

    /* --- 阶段 4：好评飘字 0.52 ~ 0.92s（< 1.0s） --- */
    const p4 = clamp((t - 0.52) / 0.4, 0, 1);
    if (p4 > 0 && p4 < 1) {
      ctx.save();
      ctx.globalAlpha = 1 - p4;
      txt('好评 +1', cardX + 160, cardY - 30 - 60 * p4, 36, C.gold);
      ctx.restore();
    }

    /* --- 阶段 5：金币 0.88 ~ 1.18s，飞向 HUD 金币数字 (1036,116) --- */
    const p5 = clamp((t - 0.88) / 0.3, 0, 1);
    if (p5 > 0) {
      for (let c = 0; c < 3; c++) {
        const pc = clamp((p5 - c * 0.06) / 0.3, 0, 1);
        if (pc <= 0) continue;
        const pe = easeInOutQuad(pc);
        const sx = cardX + ORDER_W - 60, sy = cardY;
        const x = sx + (1036 - sx) * pe;
        const y = sy + (116 - sy) * pe - Math.sin(pc * Math.PI) * 40;
        drawCoin(x, y, 18);
      }
    }
  }
}

/* ---------------- F-02 消除爆开（粒子池 + 白环，预分配禁止 new） ---------------- */
/* 餐品粒子配色（直接搬 07-局内反馈清单 附录 B）：主色 70% + 辅色 30% */
const FX_COLORS = [
  ['#F2B04A', '#7A3B22', '#6BAF3C'], /* 0 汉堡 */
  ['#F6E7C9', '#C98A5B', '#3A2620'], /* 1 奶茶 */
  ['#FBF7EE', '#F08050', '#2F3A34'], /* 2 寿司 */
  ['#FFD24D', '#EF9F27', '#E53935'], /* 3 披萨 */
  ['#E8503A', '#F5D76E', '#8D4A2B'], /* 4 面 */
];

const FX = {
  MAX: 240,   /* 粒子池上限（低端机减半） */
  RMAX: 48,   /* 白环池上限（同时最多 3 单 × 若干格） */
  parts: [],
  rings: [],
  _pi: 0,     /* 粒子游标 */
  _ri: 0,     /* 环游标 */
  lowEnd: false,
};

(function initFx() {
  /* 低端判定：启动时算一次；navigator 在 _probe/vm 沙箱里不存在 → typeof 守卫 */
  try {
    if (typeof navigator !== 'undefined' && navigator && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) {
      FX.lowEnd = true;
    }
    if (typeof window !== 'undefined' && window && (window.devicePixelRatio || 1) * W * H > 1080 * 1920 * 4) {
      FX.lowEnd = true;
    }
  } catch (e) { /* 忽略：判定失败按高端处理 */ }
  const n = FX.lowEnd ? 120 : FX.MAX;
  for (let k = 0; k < n; k++) {
    FX.parts.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 8, color: '#FFF8E1', rot: 0, vr: 0 });
  }
  for (let k = 0; k < FX.RMAX; k++) {
    FX.rings.push({ active: false, x: 0, y: 0, r0: 10, r1: 70, life: 0, maxLife: 0.18 });
  }
})();

FX.reset = function () {
  for (let k = 0; k < FX.parts.length; k++) FX.parts[k].active = false;
  for (let k = 0; k < FX.rings.length; k++) FX.rings[k].active = false;
  FX._pi = 0;
  FX._ri = 0;
};

function fxColor(type) {
  const pal = FX_COLORS[type] || FX_COLORS[0];
  const r = Math.random();
  return r < 0.7 ? pal[0] : r < 0.85 ? pal[1] : pal[2];
}

/* 在 (r,c) 格爆开：n 个粒子 + 1 个白环。必须在 S.grid 置 -1 之前调用。 */
FX.burst = function (r, c, type) {
  const cx = BOARD_X + c * CELL + CELL / 2;
  const cy = BOARD_Y + r * CELL + CELL / 2;
  const n = FX.lowEnd ? 3 : 6;
  const pool = FX.parts;
  for (let i = 0; i < n; i++) {
    const p = pool[FX._pi++ % pool.length]; /* 超出覆盖最老（环形游标） */
    const ang = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.7; /* 角度均分 ±20° 抖动 */
    const spd = 140 + Math.random() * 160;
    p.active = true;
    p.x = cx;
    p.y = cy;
    p.vx = Math.cos(ang) * spd;
    p.vy = Math.sin(ang) * spd - 90; /* 整体向上飘一点 */
    p.life = p.maxLife = 0.26 + Math.random() * 0.16;
    p.size = 6 + Math.random() * 6;
    p.color = fxColor(type);
    p.rot = Math.random() * Math.PI * 2;
    p.vr = (Math.random() - 0.5) * 16; /* ±8 rad/s */
  }
  const ring = FX.rings[FX._ri++ % FX.rings.length];
  ring.active = true;
  ring.x = cx;
  ring.y = cy;
  ring.r0 = 10;
  ring.r1 = 70;
  ring.life = ring.maxLife = 0.18;
};

function updateFx(dt) {
  for (let k = 0; k < FX.parts.length; k++) {
    const p = FX.parts[k];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) { p.active = false; continue; }
    p.vy += 980 * dt;         /* 重力 */
    p.vx *= Math.pow(0.15, dt); /* 横向阻尼 */
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rot += p.vr * dt;
  }
  for (let k = 0; k < FX.rings.length; k++) {
    const r = FX.rings[k];
    if (!r.active) continue;
    r.life -= dt;
    if (r.life <= 0) r.active = false;
  }
}

/* 画在 drawBoard 末尾（棋盘格子之上）。性能红线：禁止 shadowBlur —— 240 个会掉到 20fps。 */
function drawFx() {
  for (let k = 0; k < FX.parts.length; k++) {
    const p = FX.parts[k];
    if (!p.active) continue;
    ctx.globalAlpha = Math.min(1, p.life / (p.maxLife * 0.4)); /* 后 40% 淡出 */
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    rr(-p.size / 2, -p.size / 2, p.size, p.size, p.size * 0.4);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.restore();
  }
  for (let k = 0; k < FX.rings.length; k++) {
    const r = FX.rings[k];
    if (!r.active) continue;
    const a = clamp(r.life / r.maxLife, 0, 1);
    const rad = lerp(r.r1, r.r0, easeOutQuad(a));
    ctx.globalAlpha = a;
    ctx.strokeStyle = 'rgba(255,248,225,0.9)';
    ctx.lineWidth = 6 * a;
    ctx.beginPath();
    ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1; /* 必须还原 */
}

/* ---------------- 棋盘与匹配 ---------------- */
/* ---------------- R6 特殊块：匹配分层（scanRuns → classifyGroups → findMatches 薄包装） ---------------- */
function keyOf(r, c) { return r * COLS + c; }
function keyRC(k) { return [Math.floor(k / COLS), k % COLS]; }

/* 段扫描：跳过空位与彩虹（彩虹不参与普通匹配，§3.6-1）；返回所有 len>=3 的同色段 */
function scanRuns() {
  const runs = [];
  for (let r = 0; r < ROWS; r++) {
    let c = 0;
    while (c < COLS) {
      const t = S.grid[r][c];
      if (t < 0 || (S.sp[r] && S.sp[r][c] === SP.RAINBOW)) { c++; continue; }
      let e = c + 1;
      while (e < COLS && S.grid[r][e] === t && !(S.sp[r] && S.sp[r][e] === SP.RAINBOW)) e++;
      const len = e - c;
      if (len >= 3) {
        const cells = [];
        for (let k = c; k < e; k++) cells.push(keyOf(r, k));
        runs.push({ orient: 'h', color: t, cells: cells, len: len });
      }
      c = e;
    }
  }
  for (let c = 0; c < COLS; c++) {
    let r = 0;
    while (r < ROWS) {
      const t = S.grid[r][c];
      if (t < 0 || (S.sp[r] && S.sp[r][c] === SP.RAINBOW)) { r++; continue; }
      let e = r + 1;
      while (e < ROWS && S.grid[e][c] === t && !(S.sp[e] && S.sp[e][c] === SP.RAINBOW)) e++;
      const len = e - r;
      if (len >= 3) {
        const cells = [];
        for (let k = r; k < e; k++) cells.push(keyOf(k, c));
        runs.push({ orient: 'v', color: t, cells: cells, len: len });
      }
      r = e;
    }
  }
  return runs;
}

/* 归属格：交换目的地 → 交换起点 → 形态偏好格 → 离中心最近；已有特殊块的格跳过（§2.3） */
function chooseAnchor(cells, pref, swap, used) {
  const order = [];
  if (swap && swap.to) order.push(keyOf(swap.to[0], swap.to[1]));
  if (swap && swap.from) order.push(keyOf(swap.from[0], swap.from[1]));
  if (pref != null) order.push(pref);
  const sorted = cells.slice().sort(function (a, b) {
    const ra = keyRC(a), rb = keyRC(b);
    const da = Math.abs(ra[0] - 3) + Math.abs(ra[1] - 3);
    const db = Math.abs(rb[0] - 3) + Math.abs(rb[1] - 3);
    return da - db;
  });
  for (let i = 0; i < sorted.length; i++) order.push(sorted[i]);
  for (let i = 0; i < order.length; i++) {
    const k = order[i];
    const rc = keyRC(k);
    if (cells.indexOf(k) < 0) continue;
    if (S.sp[rc[0]][rc[1]] !== SP.NONE) continue; /* 已有特殊块的格跳过（B-4） */
    if (used && used[k]) continue;                 /* 同轮已占用的 anchor 不顺延（B-2） */
    return k;
  }
  return null;
}

/* 形态判定：L/T(5) → 炸弹；≥5 直线 → 彩虹；恰好 4 直线 → 火箭；3 连只消除 */
function classifyGroups(swap) {
  const runs = scanRuns();
  const used = new Array(runs.length).fill(false);
  const all = new Set();
  for (let i = 0; i < runs.length; i++) {
    for (let k = 0; k < runs[i].cells.length; k++) all.add(runs[i].cells[k]);
  }
  let longest = 0;
  for (let i = 0; i < runs.length; i++) if (runs[i].len > longest) longest = runs[i].len;

  const groups = [];
  /* ① L / T 形 5 格：横竖两段同色相交，并集恰 5 格 */
  for (let i = 0; i < runs.length; i++) {
    if (used[i] || runs[i].orient !== 'h') continue;
    for (let j = 0; j < runs.length; j++) {
      if (used[j] || used[i] || runs[j].orient !== 'v' || runs[j].color !== runs[i].color) continue;
      let inter = -1;
      for (let a = 0; a < runs[i].cells.length; a++) {
        if (runs[j].cells.indexOf(runs[i].cells[a]) >= 0) { inter = runs[i].cells[a]; break; }
      }
      if (inter < 0) continue;
      const union = runs[i].cells.concat(runs[j].cells.filter(function (k) { return runs[i].cells.indexOf(k) < 0; }));
      if (union.length !== 5) continue;
      used[i] = used[j] = true;
      groups.push({ form: 'bomb', color: runs[i].color, cells: union, anchor: null, pref: inter });
      break;
    }
  }
  /* ② ≥5 连直线 → 彩虹；③ 恰好 4 连 → 火箭 */
  for (let i = 0; i < runs.length; i++) {
    if (used[i]) continue;
    if (runs[i].len >= 5) {
      groups.push({ form: 'rainbow', color: runs[i].color, cells: runs[i].cells.slice(), anchor: null, pref: runs[i].cells[Math.floor(runs[i].cells.length / 2)] });
      used[i] = true;
    } else if (runs[i].len === 4) {
      groups.push({ form: 'rocket', dir: runs[i].orient, color: runs[i].color, cells: runs[i].cells.slice(), anchor: null, pref: runs[i].cells[2] });
      used[i] = true;
    }
  }
  /* 每轮最多 2 个（§2.2）；多余形态只按普通消除 */
  const capped = SPECIAL_ON ? groups.slice(0, SP_MAX_PER_RESOLVE) : [];
  const usedAnchor = {};
  for (let i = 0; i < capped.length; i++) {
    capped[i].anchor = chooseAnchor(capped[i].cells, capped[i].pref, swap, usedAnchor);
    if (capped[i].anchor != null) usedAnchor[capped[i].anchor] = true;
  }
  return { groups: capped, all: all, longestRun: longest };
}

/* 薄包装：hasMove / findHint 只读 .length，语义不变 */
function findMatches() {
  const res = classifyGroups(null);
  const out = [];
  res.all.forEach(function (k) { out.push(keyRC(k)); });
  return out;
}

/* 单体效果格（§1.1）：火箭整行/列、炸弹 3×3（贴边截断）、彩虹全同色 */
function effectCells(type, r, c) {
  const out = [];
  if (type === SP.ROCKET_H) {
    for (let k = 0; k < COLS; k++) out.push(keyOf(r, k));
  } else if (type === SP.ROCKET_V) {
    for (let k = 0; k < ROWS; k++) out.push(keyOf(k, c));
  } else if (type === SP.BOMB) {
    for (let rr = Math.max(0, r - 1); rr <= Math.min(ROWS - 1, r + 1); rr++) {
      for (let cc = Math.max(0, c - 1); cc <= Math.min(COLS - 1, c + 1); cc++) out.push(keyOf(rr, cc));
    }
  } else if (type === SP.RAINBOW) {
    const t = mostColor();
    for (let rr = 0; rr < ROWS; rr++) {
      for (let cc = 0; cc < COLS; cc++) {
        if (S.grid[rr][cc] >= 0 && (t < 0 || S.grid[rr][cc] === t)) out.push(keyOf(rr, cc));
      }
    }
  }
  return out;
}

/* 棋盘上数量最多的颜色（彩虹清色目标，§3.6-2）；空盘返回 -1 */
function mostColor() {
  const cnt = new Array(FOOD_N).fill(0);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const t = S.grid[r][c];
      if (t >= 0 && t < FOOD_N) cnt[t]++;
    }
  }
  let best = -1, bestN = 0;
  for (let t = 0; t < FOOD_N; t++) if (cnt[t] > bestN) { bestN = cnt[t]; best = t; }
  return bestN > 0 ? best : -1;
}

/* AOE 递归（§3.3）：visited 去重 + 300 上限；就地扩展 clearSet；返回新增格数与触发数 */
function expandClear(clearSet, skipRainbow) {
  const base = clearSet.size;
  const queue = [];
  const visited = {};
  const types = {};
  let triggered = 0;
  clearSet.forEach(function (k) {
    const rc = keyRC(k);
    if (S.sp[rc[0]][rc[1]] !== SP.NONE) queue.push(k);
  });
  while (queue.length && triggered < 300) {
    const k = queue.pop();
    if (visited[k]) continue;
    visited[k] = true;
    const rc = keyRC(k), r = rc[0], c = rc[1];
    const type = S.sp[r][c];
    if (!type) continue;
    if (skipRainbow && skipRainbow[k] && type === SP.RAINBOW) continue;
    const cells = effectCells(type, r, c);
    triggered++;
    const sk = type === SP.RAINBOW ? 'rainbow' : type === SP.BOMB ? 'bomb' : 'rocket';
    types[sk] = (types[sk] || 0) + 1;
    for (let i = 0; i < cells.length; i++) {
      const ck = cells[i];
      clearSet.add(ck);
      const q = keyRC(ck);
      if (S.sp[q[0]][q[1]] !== SP.NONE && !visited[ck]) queue.push(ck);
    }
  }
  return { added: clearSet.size - base, triggered: triggered, types: types };
}

/* 结算：全额入库（每格各自颜色）→ 置空 → 生成特殊块（§6.3 顺序：先入库/清零，再回写 anchor） */
function applyClear(clearSet, groups) {
  /* V1.1-2 兜底：resolve 已在视觉播出前过滤；此处幂等再拦一次，防其它调用路径漏网。 */
  if (LY.on) lyBeforeClear(clearSet, groups);
  const cells = [];
  let capped = false;
  clearSet.forEach(function (k) { cells.push(k); });
  for (let i = 0; i < cells.length; i++) {
    const rc = keyRC(cells[i]), r = rc[0], c = rc[1];
    const t = S.grid[r][c];
    if (t >= 0 && t < FOOD_N) {
      /* R10-B17：单项 12 份封顶，满了只提示、不扣步、不报错 */
      /* v0.98.24（老大规则）：订单需要的类型 → 直接进订单，不进备餐台、不受池上限影响。
       * 视觉沿用 flyInv 的「飞向最需要该类型的订单卡」终点，不另画一套。 */
      const want = firstOrderWanting(t);
      if (want) {
        want.item.got++;
        flyInv(t, r, c, (i % 8) * 0.03);
        continue;
      }
      /* 订单都不需要 → 走 poolAdd（池满会尝试置换腾位），返回 false 才是真溢出 */
      if (!poolAdd(t)) { capped = true; flyTrash(t, r, c, (i % 8) * 0.03); continue; }
      flyInv(t, r, c, (i % 8) * 0.03, S.pool.length - 1); /* AOE 全额入库：每格一个飞行图标（1:1） */
    }
  }
  /* v0.98.22（老大：满了的提示太吵）：满格后 5 秒内最多一条 toast；
   * 持续满格不再刷，飘字用同一个 poolFullAt 限流，不另起计时器。 */
  if (capped && S.elapsed - S.poolFullAt > 5) {
    S.poolFullAt = S.elapsed;
    toast('备餐台满了', '#FFE082');
  }
  for (let i = 0; i < cells.length; i++) {
    const rc = keyRC(cells[i]), r = rc[0], c = rc[1];
    S.grid[r][c] = -1;
    S.sp[r][c] = SP.NONE;
    S.spMeta[r][c] = null;
    S.vis[r][c] = { dx: 0, dy: 0, s: 1, sTarget: 1 };
  }
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    if (g.anchor == null) continue;
    const rc = keyRC(g.anchor);
    if (!S.grid[rc[0]] || S.grid[rc[0]][rc[1]] >= 0) continue;
    S.grid[rc[0]][rc[1]] = g.color;
    S.sp[rc[0]][rc[1]] = g.form === 'bomb' ? SP.BOMB
      : g.form === 'rainbow' ? SP.RAINBOW
      : g.dir === 'h' ? SP.ROCKET_H : SP.ROCKET_V;
    S.spMeta[rc[0]][rc[1]] = { born: S.elapsed, seed: randInt(97) };
    S.spGen++;
    const skin = SPECIAL_SKIN[g.form];
    if (skin) {
      /* v0.98.34：五连成型当帧给生成音（老大报「凑出五连没被告知」）。
       * 复用已有 spRocket/spGift/spSweep（音符表见 sfx.js play()），不新增音色；
       * dedupe 60ms 会自然合并同一帧多组生成的重复音。 */
      sfx(g.form === 'rainbow' ? 'spGift' : g.form === 'bomb' ? 'spSweep' : 'spRocket');
      S.floats.push({
        x: BOARD_X + rc[1] * CELL + CELL / 2, y: BOARD_Y + rc[0] * CELL + CELL / 2 - 26,
        text: skin.gen, color: skin.accent, t: 0, big: true,
      });
      if (!SP_TOAST_DONE[g.form]) {
        SP_TOAST_DONE[g.form] = true; saveSpecialToast();
        toast(skin.toast, skin.accent);
      }
    }
  }
  return cells.length;
}

/* 特殊块被交换时的首轮清场（§3.2/§3.4）：交换后拖拽块在 (r2,c2) */
function specialSwapClear(r1, c1, r2, c2) {
  const swap = { from: [r1, c1], to: [r2, c2] };
  const set = new Set();
  const skip = {};
  set.add(keyOf(r1, c1));
  set.add(keyOf(r2, c2));
  const spA = S.sp[r2][c2], spB = S.sp[r1][c1];
  if (spA === SP.RAINBOW && spB === SP.RAINBOW) {
    skip[keyOf(r2, c2)] = true; skip[keyOf(r1, c1)] = true;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) set.add(keyOf(r, c)); /* 双彩虹 → 全盘 */
  } else if (spA === SP.RAINBOW || spB === SP.RAINBOW) {
    const rbKey = spA === SP.RAINBOW ? keyOf(r2, c2) : keyOf(r1, c1);
    const okKey = spA === SP.RAINBOW ? keyOf(r1, c1) : keyOf(r2, c2);
    skip[rbKey] = true; /* 彩虹自身不再按 mostColor 二次清色 */
    const ok = keyRC(okKey);
    const t = S.grid[ok[0]][ok[1]];
    if (t >= 0) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) if (S.grid[r][c] === t) set.add(keyOf(r, c));
      }
    } else {
      /* 目标格为空（理论上不会发生）：退化为 mostColor 清色 */
      const cells = effectCells(SP.RAINBOW, ok[0], ok[1]);
      for (let i = 0; i < cells.length; i++) set.add(cells[i]);
    }
  } else {
    const a = effectCells(spA, r2, c2);
    const b = effectCells(spB, r1, c1);
    for (let i = 0; i < a.length; i++) set.add(a[i]);
    for (let i = 0; i < b.length; i++) set.add(b[i]);
  }
  return { set: set, skip: skip, swap: swap };
}
function hasMove() {
  const g = S.grid;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c < COLS - 1) {
        const t = g[r][c]; g[r][c] = g[r][c + 1]; g[r][c + 1] = t;
        const ok = findMatches().length > 0;
        const t2 = g[r][c]; g[r][c] = g[r][c + 1]; g[r][c + 1] = t2;
        if (ok) return true;
      }
      if (r < ROWS - 1) {
        const t = g[r][c]; g[r][c] = g[r + 1][c]; g[r + 1][c] = t;
        const ok = findMatches().length > 0;
        const t2 = g[r][c]; g[r][c] = g[r + 1][c]; g[r + 1][c] = t2;
        if (ok) return true;
      }
    }
  }
  return false;
}

function findHint() {
  const g = S.grid;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c < COLS - 1) {
        const t = g[r][c]; g[r][c] = g[r][c + 1]; g[r][c + 1] = t;
        const ok = findMatches().length > 0;
        const t2 = g[r][c]; g[r][c] = g[r][c + 1]; g[r][c + 1] = t2;
        if (ok) return [r, c, r, c + 1];
      }
      if (r < ROWS - 1) {
        const t = g[r][c]; g[r][c] = g[r + 1][c]; g[r + 1][c] = t;
        const ok = findMatches().length > 0;
        const t2 = g[r][c]; g[r][c] = g[r + 1][c]; g[r + 1][c] = t2;
        if (ok) return [r, c, r + 1, c];
      }
    }
  }
  return null;
}

/* 42 号：本关棋盘可用单品池。dishSet 优先（当前只有 L1 配）；否则沿用旧口径 0..types-1。
 * 旧 L2–L16 的 types 都是 5 → 返回 [0,1,2,3,4]，与旧 randInt(TYPES) 完全一致，行为零变化。 */
function levelPoolTypes() {
  if ((S.mode === 'level' || S.mode === 'daily' || S.mode === 'endless') && S.levelCfg && S.levelCfg.dishSet && S.levelCfg.dishSet.length) {
    return S.levelCfg.dishSet;
  }
  const lv = S.levelCfg;
  const n = clamp(lv && lv.types != null ? lv.types : TYPES, 1, TYPES);
  const out = [];
  for (let t = 0; t < n; t++) out.push(t);
  return out;
}
function randPoolType() {
  const p = (S.foodPool && S.foodPool.length) ? S.foodPool : [0, 1, 2, 3, 4];
  return p[randInt(p.length)];
}

function newGrid() {
  let g;
  /* R6：先在循环前建好 S.sp（hasMove/findMatches 会在下面被调用） */
  S.sp = [];
  S.spMeta = [];
  for (let r = 0; r < ROWS; r++) {
    S.sp[r] = new Array(COLS).fill(SP.NONE);
    S.spMeta[r] = new Array(COLS).fill(null);
  }
  do {
    g = [];
    for (let r = 0; r < ROWS; r++) {
      g[r] = [];
      for (let c = 0; c < COLS; c++) {
        let t;
        do {
          t = randPoolType();
        } while (
          (c >= 2 && g[r][c - 1] === t && g[r][c - 2] === t) ||
          (r >= 2 && g[r - 1][c] === t && g[r - 2][c] === t)
        );
        g[r][c] = t;
      }
    }
    S.grid = g;
  } while (findMatches().length > 0 || !hasMove());
  S.grid = g;
}

function fillVis() {
  S.vis = [];
  for (let r = 0; r < ROWS; r++) {
    S.vis[r] = [];
    for (let c = 0; c < COLS; c++) S.vis[r][c] = { dx: 0, dy: 0, s: 1, sTarget: 1 };
  }
}

/* ---------------- 交换与消除 ---------------- */
function swapCells(r1, c1, r2, c2) {
  const g = S.grid, v = S.vis;
  let t = g[r1][c1]; g[r1][c1] = g[r2][c2]; g[r2][c2] = t;
  /* R6：特殊块随格子一起交换（B-8） */
  if (S.sp && S.sp[r1] && S.sp[r2]) {
    let st = S.sp[r1][c1]; S.sp[r1][c1] = S.sp[r2][c2]; S.sp[r2][c2] = st;
    let sm = S.spMeta[r1][c1]; S.spMeta[r1][c1] = S.spMeta[r2][c2]; S.spMeta[r2][c2] = sm;
  }
  const a = v[r1][c1], b = v[r2][c2];
  v[r1][c1] = b;
  v[r2][c2] = a;
  b.dx = (c2 - c1) * CELL;
  b.dy = (r2 - r1) * CELL;
  b.s = 1; b.sTarget = 1;
  a.dx = (c1 - c2) * CELL;
  a.dy = (r1 - r2) * CELL;
  a.s = 1; a.sTarget = 1;

  /* v0.98.30：老大——冻的是食材不是格子。冻结/锁链标记随食材一起换格（回弹时会原样换回）。 */
  if (typeof LY !== 'undefined' && LY.on) {
    const ka = keyOf(r1, c1), kb = keyOf(r2, c2);
    const ca = LY.cell[ka], cb = LY.cell[kb];
    if (cb) LY.cell[ka] = cb; else delete LY.cell[ka];
    if (ca) LY.cell[kb] = ca; else delete LY.cell[kb];
    const fa = LY.fixed[ka], fb = LY.fixed[kb];
    if (fb) LY.fixed[ka] = fb; else delete LY.fixed[ka];
    if (fa) LY.fixed[kb] = fa; else delete LY.fixed[kb];
  }
  /* F-03：落位过冲脉冲 —— 交换与无效回退都会走本函数，所以两格都会弹一下 */
  S.pops[r1 * COLS + c1] = 1;
  S.pops[r2 * COLS + c2] = 1;
}

async function trySwap(r1, c1, r2, c2) {
  if (S.busy || S.phase !== 'playing') return;
  if (isMasking()) return; /* v0.98.22：遮罩期交换不生效（elapsed 也不涨，消了等于白消） */
  const gen = S.gen;
  /* V1.1-2：层门禁先于交换（单行道反向 / 停电格）。被挡也要有视觉，不能「点了没反应」。 */
  const gate = lySwapGate(r1, c1, r2, c2);
  if (!gate.ok) {
    S.busy = true;
    const gr = gate.at ? gate.at[0] : r1, gc = gate.at ? gate.at[1] : c1;
    lyBlockFx(gate.reason, gr, gc);
    await sleep(260);
    if (gen === S.gen) S.busy = false;
    return;
  }
  S.busy = true;
  swapCells(r1, c1, r2, c2);
  S.drag = null;
  if (LY.on && LY.oneway && Array.isArray(LY.oneway.path)) lyPushFx('onewayOk', [[r1, c1], [r2, c2]], 120);
  /* R6：特殊块参与的交换一律视为有效（§3.2）；彩虹/火箭/炸弹被拖动即可触发 */
  const spSwap = S.sp[r2][c2] !== SP.NONE || S.sp[r1][c1] !== SP.NONE;
  if (findMatches().length === 0 && !spSwap) {
    S.shake = 12;
    sfx('invalid'); /* F-01：无效交换低闷下滑，不震 */
    vibe('heavy'); /* A5：无效交换的触感反馈（与音效/屏抖同一事件） */
    await sleep(170);
    if (gen !== S.gen) return; /* 回弹期间被重开：不对新棋盘回退 */
    swapCells(r1, c1, r2, c2);
    S.shake = 0;
    S.busy = false;
    return;
  }
  if (S.mode === 'level' || S.mode === 'daily') S.moves = Math.max(0, S.moves - 1); /* Mode B / 每日冲分：仅有效交换扣步 */
  sfx('swap'); /* F-01：有效交换轻「嗒」 */
  vibe('light'); /* A5：交换成功轻震动 */
  /* 方案 A：本次消除序列从基础音 C5 重新起阶梯 —— 上一次交换连锁升到的高音绝不带进这一次
   * （旧 bug：跨序列 lastPitch 钳制让后续普通消除永远回不到基础音）。 */
  sfxReset();
  await resolve({ from: [r1, c1], to: [r2, c2] }, spSwap);
  S.busy = false;
}

function dropAndFill() {
  /* V1.1-2：有固定格（破冰前 / 未解链）时按列分段塌陷；否则原函数逐字节不变。 */
  if (LY.hasFixed) { lyDropFill(); return; }
  const g = S.grid, v = S.vis;
  for (let c = 0; c < COLS; c++) {
    let write = ROWS - 1;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (g[r][c] === -1) continue;
      if (write !== r) {
        g[write][c] = g[r][c];
        g[r][c] = -1;
        v[write][c] = v[r][c];
        v[r][c] = { dx: 0, dy: 0, s: 1, sTarget: 1 };
        v[write][c].dy = (r - write) * CELL;
        /* R6：特殊块随餐品下落（B-7） */
        if (S.sp && S.sp[r]) {
          S.sp[write][c] = S.sp[r][c]; S.sp[r][c] = SP.NONE;
          S.spMeta[write][c] = S.spMeta[r][c]; S.spMeta[r][c] = null;
        }
      }
      write--;
    }
    for (let r2 = write; r2 >= 0; r2--) {
      g[r2][c] = randPoolType();
      v[r2][c] = { dx: 0, dy: -(r2 + 1) * CELL, s: 1, sTarget: 1 };
      if (S.sp) { S.sp[r2][c] = SP.NONE; S.spMeta[r2][c] = null; }
    }
  }
}

/* F-01：本轮「最长连续段」长度（横/竖分别扫连续格，取最大值）。
 * findMatches() 返回的是去重后的格列表 [[r,c],...]，不是段列表 —— 不能拿总格数当连击长度，
 * 否则「同一轮两条 3 连（6 格）」会被 min 成 5 判成 5 连，音高跳到 G 再落回 C，听感乱跳。 */
function longestRun(cells) {
  const on = {};
  for (let k = 0; k < cells.length; k++) on[cells[k][0] * COLS + cells[k][1]] = true;
  let best = 0;
  for (let r = 0; r < ROWS; r++) {
    let run = 0;
    for (let c = 0; c < COLS; c++) {
      if (on[r * COLS + c]) { run++; if (run > best) best = run; } else run = 0;
    }
  }
  for (let c = 0; c < COLS; c++) {
    let run = 0;
    for (let r = 0; r < ROWS; r++) {
      if (on[r * COLS + c]) { run++; if (run > best) best = run; } else run = 0;
    }
  }
  return best;
}

/* ---------------- R4 反馈层：入库飞行 / 连锁 / 终态 ---------------- */
/* B15：一份餐从消除格飞向备餐台槽位（type 0..4）；delay 用于同批错峰。
 * 这套飞行独立成函数，E41（特殊块炸出的餐品）直接复用同一队列。 */
function flyInv(type, r, c, delay, slotIdx) {
  const x0 = BOARD_X + c * CELL + CELL / 2;
  const y0 = BOARD_Y + r * CELL + CELL / 2;
  /* A6（32 §4.4 / §5-A6）：终点优先「最需要该类型的未完成订单卡」中心；都满了才回备餐台槽位。
   * 逻辑零改动——底层仍是「先进 inv 再自动扣」，这里只改动画终点。 */
  let tx = 122 + type * 208, ty = 1444, targetOrder = -1, bestNeed = 0;
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (!o || o.done || o.failed || o.refused) continue;
    for (let k = 0; k < o.items.length; k++) {
      const it = o.items[k];
      if (it.type !== type) continue;
      const need = it.need - it.got;
      if (need > 0 && need > bestNeed) { bestNeed = need; targetOrder = i; }
    }
  }
  if (targetOrder >= 0) {
    /* 42 号：套餐卡的配方格在 y+52..+118，飞行终点对齐配方格行中心；旧卡仍是图标中心 y+104 */
    tx = ORDER_X[targetOrder] + ORDER_W / 2;
    ty = ORDER_Y + (S.orders[targetOrder].setId ? 84 : 104);
  }
  /* v0.98.14：混装池 —— 有明确槽位就飞向池子第 slotIdx 格 */
  if (slotIdx != null) {
    const sp = poolSlotXY(slotIdx);
    tx = sp.x; ty = sp.y; targetOrder = -2;
  }
  S.invFly.push({
    type: type,
    x0: x0,
    y0: y0,
    x1: tx,
    y1: ty,
    targetOrder: targetOrder,
    slotIdx: (slotIdx == null ? -1 : slotIdx),
    t: -(delay || 0),
    dur: INV_FLY,
  });
}

/* v0.98.14：池满 → 这份飞向常驻垃圾桶（丢掉的浪费要看得见） */
function flyTrash(type, r, c, delay) {
  const x0 = BOARD_X + c * CELL + CELL / 2;
  const y0 = BOARD_Y + r * CELL + CELL / 2;
  S.invFly.push({
    type: type, x0: x0, y0: y0,
    x1: TRASH_RECT.x + TRASH_RECT.w / 2, y1: TRASH_RECT.y + TRASH_RECT.h / 2,
    targetOrder: -3, slotIdx: -1, t: -(delay || 0), dur: INV_FLY,
  });
}

function updateInvFly(dt) {
  /* 先衰减上一帧的落地脉冲，再处理本帧落地 —— 否则同一帧刚置 1 就被自己衰减掉 */
  for (const key in S.invPop) {
    S.invPop[key] -= dt / 0.25;
    if (S.invPop[key] < 0) S.invPop[key] = 0;
  }
  for (let k = S.invFly.length - 1; k >= 0; k--) {
    const f = S.invFly[k];
    f.t += dt;
    if (f.t >= f.dur) {
      S.invFly.splice(k, 1);
      if (f.targetOrder === -3) {
        /* 飞进垃圾桶：桶抖 ±2px×2 + 弹「×1」（这两样是「浪费看得见」，不吵，保留） */
        S.trashT = 0.12; S.trashPop = 1;
        /* v0.98.22（老大：提示太吵）：飘字与 toast 共用 poolFullAt，5 秒内只飘一条；
         * 满格音效直接不播（垃圾桶视觉已足够，且 sfx('fail') 与差评音混淆）。 */
        if (S.elapsed - S.poolFullAt > 5) {
          S.poolFullAt = S.elapsed;
          S.floats.push({ text: '备餐台满了', x: W - 132, y: 1320, color: '#FF8A3D', t: 0 });
        }
      } else if (f.targetOrder === -2) {
        S.invPop[f.type] = 1; /* 落进池子格：弹一下 */
      } else if (f.targetOrder < 0) S.invPop[f.type] = 1;
    }
  }
}

function drawInvFly() {
  for (let k = 0; k < S.invFly.length; k++) {
    const f = S.invFly[k];
    if (f.t < 0) continue;
    const p = clamp(f.t / f.dur, 0, 1);
    const e = easeOutQuad(p);
    const cx = (f.x0 + f.x1) / 2;
    const cy = Math.min(f.y0, f.y1) - 150; /* 抛物线控制点：先上抛再下落 */
    const x = (1 - e) * (1 - e) * f.x0 + 2 * (1 - e) * e * cx + e * e * f.x1;
    const y = (1 - e) * (1 - e) * f.y0 + 2 * (1 - e) * e * cy + e * e * f.y1;
    const s = 62 - 10 * e;
    ctx.save();
    ctx.globalAlpha = 0.95;
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 10;
    drawFood(f.type, x, y, s);
    ctx.restore();
  }
}

/* B9：连锁 ×N 大字（棋盘上方，0.5s 缩放淡出；与音高同轮同步） */
function drawCombo() {
  if (S.comboT <= 0 || S.combo < 2) return;
  const p = 1 - S.comboT / COMBO_T;
  const s = 1 + 0.5 * easeOutBack(Math.min(1, p * 3));
  const alpha = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.translate(W / 2, BOARD_Y + 96);
  ctx.scale(s, s);
  ctx.font = fk(112);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(60,30,0,0.55)';
  ctx.strokeText('×' + S.combo, 0, 0);
  ctx.fillStyle = C.gold;
  ctx.fillText('×' + S.combo, 0, 0);
  if (S.comboName) {
    ctx.font = fk(54);
    ctx.lineWidth = 8;
    ctx.strokeText(S.comboName, 0, 78);
    ctx.fillStyle = '#FFF8E1';
    ctx.fillText(S.comboName, 0, 78);
  }
  ctx.restore();
}

/* 极简 toast 层：底部一行半透明黑底白字，3s 渐隐（E42 / B17 共用接口） */
function drawToasts() {
  for (let k = 0; k < S.toasts.length; k++) {
    const t = S.toasts[k];
    const a = t.t < 2.4 ? 1 : Math.max(0, 1 - (t.t - 2.4) / 0.6);
    const y = 1556 - k * 58; /* 底部一行：压在底部提示文案上，不挡棋盘/备餐台 */
    ctx.save();
    ctx.globalAlpha = a;
    const w = Math.min(880, Math.max(380, t.text.length * 24 + 90));
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 16;
    fillRR(W / 2 - w / 2, y - 27, w, 54, 27, 'rgba(5,10,18,0.92)');
    ctx.shadowBlur = 0;
    strokeRR(W / 2 - w / 2, y - 27, w, 54, 27, 'rgba(255,193,7,0.35)', 2);
    txt(t.text, W / 2, y, 26, t.color, 'center', 'normal');
    ctx.restore();
  }
}

/* D38：首局教学引导（全局只出一次）。玩家任意点击即消失并落盘。 */
function drawTutorial() {
  if (!S.tutorial || S.phase !== 'playing' || S.introT > 0) return;
  ctx.save();
  fillRR(0, 0, W, H, 0, 'rgba(5,10,18,0.62)');
  fillRR(90, 660, 900, 470, 36, 'rgba(16,24,38,0.97)');
  strokeRR(90, 660, 900, 470, 36, 'rgba(255,193,7,0.5)', 3);
  txt('怎么送单', W / 2, 736, 48, C.gold);
  txt('① 拖动相邻两格交换，三个相同即消除', W / 2, 826, 28, C.cream, 'center', 'normal');
  txt('② 餐品进备餐台不分种类，凑满订单送达；满格扔桶', W / 2, 884, 28, C.cream, 'center', 'normal');
  txt('③ 订单有保温条，凉透会记差评', W / 2, 942, 28, C.cream, 'center', 'normal');
  /* 脉动引导环画在棋盘上方第一行（卡片不遮它）：环 + 左右箭头，说明「拖」 */
  const cx = BOARD_X + 3 * CELL + CELL / 2;
  const cy = BOARD_Y + CELL / 2;
  const pulse = 1 + 0.12 * Math.sin(2 * Math.PI * 1.2 * frameNow);
  ctx.beginPath();
  ctx.arc(cx, cy, 48 * pulse, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,193,7,0.16)';
  ctx.fill();
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 22, cy); ctx.lineTo(cx - 6, cy);
  ctx.moveTo(cx - 14, cy - 8); ctx.lineTo(cx - 22, cy); ctx.lineTo(cx - 14, cy + 8);
  ctx.moveTo(cx + 22, cy); ctx.lineTo(cx + 6, cy);
  ctx.moveTo(cx + 14, cy - 8); ctx.lineTo(cx + 22, cy); ctx.lineTo(cx + 14, cy + 8);
  ctx.stroke();
  txt('点任意处开始', W / 2, 1052, 24, 'rgba(255,230,190,0.75)', 'center', 'normal');
  ctx.restore();
}


/* ---------------- R17-1 特殊块过程感（21 §2） ---------------- */
/* 构建播放表：扫 clearSet 里仍带 S.sp 的格（此刻 applyClear 还没清），按到交换点曼哈顿距离升序 */
function buildSpFxWaves(clearSet, swap) {
  const o = swap ? swap.to : [3, 3];
  const srcs = [];
  clearSet.forEach(function (k) {
    const rc = keyRC(k);
    const t = S.sp[rc[0]][rc[1]];
    if (SPECIAL_ON && t !== SP.NONE) srcs.push({ r: rc[0], c: rc[1], t: t });
  });
  if (!srcs.length) return null;
  const md = function (r, c) { return Math.abs(r - o[0]) + Math.abs(c - o[1]); };
  srcs.sort(function (a, b) { return md(a.r, a.c) - md(b.r, b.c); });
  /* 双彩虹：两个彩虹互换 → 全盘三刷 */
  if (srcs.length >= 2 && srcs[0].t === SP.RAINBOW && srcs[1].t === SP.RAINBOW) {
    const all = [];
    clearSet.forEach(function (k) { all.push(keyRC(k)); });
    return {
      t: 0,
      /* v0.98.36：白闪 0.06s 退场后再开始点亮（start 80→110），并给「亮完再炸」留窗口（总时长 340→420） */
      dur: SPFX.LEAD + 30 + 120 + SPFX.HOLD + 130,
      waves: [{ kind: 'rainbowAll', origin: [srcs[0].r, srcs[0].c], cells: all, start: SPFX.LEAD + 30, step: 0, clearAt: SPFX.LEAD + 30 + 120 + SPFX.HOLD }],
    };
  }
  const waves = [];
  for (let si = 0; si < srcs.length; si++) {
    const src = srcs[si];
    let cells = [], step = SPFX.ROCKET_STEP, kind = 'rocket';
    if (src.t === SP.ROCKET_H || src.t === SP.ROCKET_V) {
      kind = 'rocket';
      step = SPFX.ROCKET_STEP;
      const line = [];
      for (let i = 0; i < (src.t === SP.ROCKET_H ? COLS : ROWS); i++) {
        const r = src.t === SP.ROCKET_H ? src.r : i;
        const c = src.t === SP.ROCKET_H ? i : src.c;
        if (S.grid[r][c] >= 0) line.push([r, c]);
      }
      const dist = function (cell) { return Math.abs(cell[0] - src.r) + Math.abs(cell[1] - src.c); };
      const originCell = [src.r, src.c];
      cells = [originCell].concat(line.filter(function (cell) { return !(cell[0] === src.r && cell[1] === src.c); })
        .sort(function (a, b) { return dist(a) - dist(b) || a[1] - b[1] || a[0] - b[0]; }));
    } else if (src.t === SP.BOMB) {
      kind = 'sweep';
      step = SPFX.SWEEP_STEP;
      /* 蛇形：3×3 左上→右上→下一行左→… */
      const serp = [[0, 0], [0, 1], [0, 2], [1, 2], [1, 1], [1, 0], [2, 0], [2, 1], [2, 2]];
      for (let i = 0; i < serp.length; i++) {
        const r = src.r - 1 + serp[i][0], c = src.c - 1 + serp[i][1];
        if (r >= 0 && r < ROWS && c >= 0 && c < COLS && S.grid[r][c] >= 0) cells.push([r, c]);
      }
    } else { /* 彩虹 → 团购：同色全部，按曼哈顿环由内到外 */
      kind = 'gift';
      /* 彩虹清的是「被交换那格的颜色」：优先取清场集合里第一个非彩虹格的颜色 */
      let col = -1;
      clearSet.forEach(function (k) {
        if (col >= 0) return;
        const rc = keyRC(k);
        if (S.grid[rc[0]][rc[1]] >= 0 && S.sp[rc[0]][rc[1]] !== SP.RAINBOW) col = S.grid[rc[0]][rc[1]];
      });
      if (col < 0) col = mostColor();
      clearSet.forEach(function (k) {
        const rc = keyRC(k);
        if (S.grid[rc[0]][rc[1]] === col) cells.push(rc);
      });
      cells.sort(function (a, b) {
        const da = md(a[0], a[1]), db = md(b[0], b[1]);
        if (da !== db) return da - db;
        return Math.atan2(a[0] - o[0], a[1] - o[1]) - Math.atan2(b[0] - o[0], b[1] - o[1]);
      });
      step = 0; /* 团购按环计时，逐格时间另算 */
    }
    if (!cells.length) continue;
    const start = waves.length === 0 ? SPFX.LEAD
      : Math.round(waves[waves.length - 1].dur * SPFX.OVERLAP);
    let per = [];
    if (kind === 'gift') {
      let ringPrev = -1, ringIdx = -1, sameIdx = 0, lastAt = start;
      for (let i = 0; i < cells.length; i++) {
        const ring = md(cells[i][0], cells[i][1]);
        if (ring !== ringPrev) { ringPrev = ring; ringIdx++; sameIdx = 0; }
        let at = start + ringIdx * SPFX.GIFT_RING + Math.min(sameIdx, 5) * SPFX.GIFT_RING_SAME;
        sameIdx++;
        if (at < lastAt) at = lastAt;
        lastAt = at;
        per.push(at);
      }
    } else {
      for (let i = 0; i < cells.length; i++) per.push(start + i * step);
    }
    const lastLit = per.length ? per[per.length - 1] : start;
    const clearAt = lastLit + SPFX.HOLD;
    /* 收尾尾巴对齐规格：火箭 350 / 团购 265 / 扫楼 338 */
    const tail = kind === 'rocket' ? 30 : (kind === 'gift' ? 25 : 22);
    const dur = clearAt + tail;
    waves.push({ kind: kind, origin: [src.r, src.c], cells: cells, start: start, step: step, clearAt: clearAt, dur: dur, per: per });
  }
  if (!waves.length) return null;
  /* 单轮封顶 520ms：超了按比例压 step 与 LEAD（下限 18ms） */
  let total = 0;
  for (let wi = 0; wi < waves.length; wi++) total = Math.max(total, waves[wi].start + waves[wi].dur);
  if (total > SPFX.MAX_ROUND) {
    const k = SPFX.MAX_ROUND / total;
    for (let wi = 0; wi < waves.length; wi++) {
      const w = waves[wi];
      const lead = Math.max(40, Math.round(w.start * k));
      const st = Math.max(SPFX.MIN_STEP, Math.round(w.step * k));
      for (let i = 0; i < w.per.length; i++) w.per[i] = lead + i * st;
      w.start = lead; w.step = st;
      w.clearAt = w.per.length ? w.per[w.per.length - 1] + SPFX.HOLD : lead;
      w.dur = w.clearAt + SPFX.IMPACT;
    }
  }
  /* 单波上限 450 */
  for (let wi = 0; wi < waves.length; wi++) {
    const w = waves[wi];
    if (w.dur > SPFX.MAX_WAVE) {
      const k = SPFX.MAX_WAVE / w.dur;
      for (let i = 0; i < w.per.length; i++) w.per[i] = Math.round(w.per[i] * k);
      w.clearAt = w.per.length ? w.per[w.per.length - 1] + SPFX.HOLD : w.clearAt;
      w.dur = w.clearAt + 22;
    }
  }
  let roundDur = 0;
  for (let wi = 0; wi < waves.length; wi++) roundDur = Math.max(roundDur, waves[wi].dur);
  const cap = waves.length >= 2 ? 470 : SPFX.MAX_WAVE;
  if (roundDur > cap) {
    const k = cap / roundDur;
    for (let wi = 0; wi < waves.length; wi++) {
      const w2 = waves[wi];
      for (let i = 0; i < w2.per.length; i++) w2.per[i] = Math.round(w2.per[i] * k);
      w2.start = Math.round(w2.start * k);
      w2.step = Math.max(SPFX.MIN_STEP, Math.round(w2.step * k));
      w2.clearAt = w2.per.length ? w2.per[w2.per.length - 1] + SPFX.HOLD : Math.round(w2.clearAt * k);
      w2.dur = w2.clearAt + 22;
    }
  }
  let finalDur = 0;
  for (let wi = 0; wi < waves.length; wi++) finalDur = Math.max(finalDur, waves[wi].dur);
  return { t: 0, dur: Math.min(SPFX.MAX_ROUND, finalDur), waves: waves };
}

/* 每格点亮进度（0=未亮 1=完全亮）；用于 drawSpFx 与断言 */
function spFxLitAt(w, i, t) {
  const at = w.per ? w.per[i] : (w.start + i * w.step);
  if (t < at) return 0;
  return clamp((t - at) / SPFX.LIT, 0, 1);
}

/* 绘制：高亮格 + 轨迹（不遮餐品；无 shadowBlur/filter） */
function drawSpFx() {
  const fx = S.spFx;
  if (!fx) return;
  const t = fx.t;
  for (let wi = 0; wi < fx.waves.length; wi++) {
    const w = fx.waves[wi];
    const col = SPFX.COLOR[w.kind] || '#FFD24A';
    /* 蓄力：origin 格放大 */
    if (t < w.start + SPFX.LIT) {
      const a = 1 - clamp(t / Math.max(1, w.start + SPFX.LIT), 0, 1);
      fillRR(BOARD_X + (w.origin[1] + 0.14) * CELL, BOARD_Y + (w.origin[0] + 0.14) * CELL,
        CELL * 0.72, CELL * 0.72, 14, 'rgba(255,210,74,' + (0.10 * a).toFixed(3) + ')');
    }
    /* 已点亮格 */
    for (let i = 0; i < w.cells.length; i++) {
      const lit = spFxLitAt(w, i, t);
      if (lit <= 0) continue;
      const r = w.cells[i][0], c = w.cells[i][1];
      const x = BOARD_X + c * CELL, y = BOARD_Y + r * CELL;
      const sc = 1.15 - 0.15 * lit;
      ctx.save();
      ctx.translate(x + CELL / 2, y + CELL / 2);
      ctx.scale(sc, sc);
      /* v0.98.38（修正版）：点亮格改叠加混合——normal alpha 是「向目标色插值」，
       * 无论白还是金都会降低饱和度（拉面碗变粉、汤色被冲淡）。改用 lighter（加法混合）
       * 只提亮不洗色：橙红更亮更艳，色相保留。 */
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.28 * lit;
      fillRR(-CELL / 2 + 3, -CELL / 2 + 3, CELL - 6, CELL - 6, 12, '#FFE9B0');
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      strokeRR(-CELL / 2 + 3, -CELL / 2 + 3, CELL - 6, CELL - 6, 12, 'rgba(255,210,74,' + (0.95 * lit).toFixed(3) + ')', 4);
      ctx.restore();
    }
    /* 轨迹/范围提示 */
    if (w.kind === 'rocket') {
      const grow = clamp(t / Math.max(1, w.start), 0, 1);
      if (grow > 0) {
        const horiz = S.sp[w.origin[0]][w.origin[1]] === SP.ROCKET_H;
        const cx = BOARD_X + (w.origin[1] + 0.5) * CELL, cy = BOARD_Y + (w.origin[0] + 0.5) * CELL;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,210,74,' + (0.55 * grow).toFixed(3) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath();
        if (horiz) { ctx.moveTo(BOARD_X + grow * 6, cy); ctx.lineTo(BOARD_X + (COLS - (1 - grow) * 6) * CELL, cy); }
        else { ctx.moveTo(cx, BOARD_Y + grow * 6); ctx.lineTo(cx, BOARD_Y + (ROWS - (1 - grow) * 6) * CELL); }
        ctx.stroke();
        ctx.restore();
      }
    } else if (w.kind === 'sweep' && t >= w.start && t < w.clearAt + 40) {
      ctx.save();
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(255,224,130,0.55)';
      ctx.lineWidth = 3;
      ctx.strokeRect(BOARD_X + (w.origin[1] - 1) * CELL + 4, BOARD_Y + (w.origin[0] - 1) * CELL + 4, CELL * 3 - 8, CELL * 3 - 8);
      ctx.setLineDash([]);
      ctx.restore();
    } else if (w.kind === 'gift') {
      const ring = 1 + clamp(t / Math.max(1, w.clearAt), 0, 1) * 5;
      ctx.save();
      /* v0.98.35：主环 0.35→0.75、3→6；外圈更大更淡 */
      ctx.strokeStyle = 'rgba(255,210,74,0.75)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(BOARD_X + (w.origin[1] + 0.5) * CELL, BOARD_Y + (w.origin[0] + 0.5) * CELL, CELL * ring, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,210,74,0.35)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(BOARD_X + (w.origin[1] + 0.5) * CELL, BOARD_Y + (w.origin[0] + 0.5) * CELL, CELL * ring * 1.35, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (w.kind === 'rainbowAll') {
      const a = clamp(t / Math.max(1, w.clearAt), 0, 1);
      fillRR(BOARD_X, BOARD_Y, CELL * COLS, CELL * ROWS, 20, 'rgba(255,248,225,' + (0.35 * a).toFixed(3) + ')');
      /* v0.98.35：中心扩散白环（不用阴影模糊） */
      const rr2 = CELL * 2 + a * (CELL * COLS - CELL * 2);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.5 * (1 - a)).toFixed(3) + ')';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(BOARD_X + CELL * COLS / 2, BOARD_Y + CELL * ROWS / 2, rr2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}

async function resolve(swap, spSwap) {
  const gen = S.gen;
  S.phase = 'resolving';
  let chain = 0;
  let first = true;
  while (true) {
    if (S.phase === 'over' || gen !== S.gen) return;
    let clearSet = null, groups = [], skip = null, runLen = 0;
    if (first && spSwap && swap) {
      /* 特殊块被交换：先按 §3.4 组合决定清场范围（首轮唯一入口） */
      const r = specialSwapClear(swap.from[0], swap.from[1], swap.to[0], swap.to[1]);
      clearSet = r.set; skip = r.skip; runLen = 1;
      spSwap = false;
    } else {
      const res = classifyGroups(first ? swap : null);
      groups = res.groups;
      clearSet = res.all;
      runLen = res.longestRun;
    }
    if (!clearSet || clearSet.size === 0) break;
    chain++;
    const exp = expandClear(clearSet, skip);
    /* v0.98.33/35：判据从「expandClear 计到过特殊块」改为「清场集合里存在特殊块」——
     * 主动交换彩虹时 specialSwapClear 会把彩虹自身写进 skip，expandClear 不再计数，
     * 老判据 exp.triggered===0 让单彩虹/双彩虹整场无波形（火箭/扫楼不受影响）。
     * buildSpFxWaves 内部自扫 srcs、无特殊块时返回 null，普通三连不会因此多出波形。 */
    let hasSpCell = false;
    if (SPECIAL_ON) {
      clearSet.forEach(function (k) {
        if (hasSpCell) return;
        const hrc = keyRC(k);
        if (S.sp[hrc[0]][hrc[1]] !== SP.NONE) hasSpCell = true;
      });
    }
    if (exp.added > 0) {
      S.spK += exp.added;   /* 结算页「共炸出 K 份」= AOE 波及入库份数 */
      S.spAoe++;
    }
    if (exp.triggered > 0 || hasSpCell) { /* v0.98.35：单/双彩虹也要全屏白闪+屏抖+震动 */
      S.spFlash = 0.06; S.shake = 8; vibe('medium'); /* v0.98.36：0.12→0.06，别盖住点亮 */
      const names = ['rocket', 'rainbow', 'bomb'];
      for (let ni = 0; ni < names.length; ni++) {
        const key = names[ni];
        if (!exp.types[key]) continue;
        S.spCnt[key] += exp.types[key];
        const skin = SPECIAL_SKIN[key];
        clearSet.forEach(function (k) {
          const rc2 = keyRC(k);
          if (S.sp[rc2[0]][rc2[1]] !== SP.NONE) return;
        });
        S.floats.push({
          x: W / 2, y: BOARD_Y + BOARD_H / 2 - 40,
          text: skin.trig, color: skin.accent, t: 0, big: true,
        });
        S.comboName = skin.name;
      }
    }
    /* V1.1-2：冷冻/锁链拦截必须在视觉播出之前（否则 keep 格会被缩小并爆粒子） */
    if (LY.on) lyBeforeClear(clearSet, groups);
    if (clearSet.size === 0) { await sleep(280); first = false; break; }
    const cells = [];
    clearSet.forEach(function (k) { cells.push(keyRC(k)); });
    S.cleared += cells.length; /* U-8：S.cleared 计入 AOE 扩展格 */
    sfxClear(runLen || longestRun(cells), chain);
    if (chain >= 2) { S.combo = chain; S.comboT = COMBO_T; if (chain > (S.maxCombo || 0)) S.maxCombo = chain; }
    /* R17-1：有特殊块触发时走波形过程感；额外时长用 spFxFreeze 冻结，游戏时间成本仍 210ms */
    const fx = hasSpCell ? buildSpFxWaves(clearSet, swap) : null;
    if (fx) {
      S.spFx = fx;
      S.spFxDur = fx.dur;
      S.spFxFreeze = Math.min(SPFX.FREEZE_MAX, Math.max(0, fx.dur - 210));
      fx.waves.forEach(function (w) {
        const nm = SPFX.SFX[w.kind] || 'clear';
        sfx(nm);
      });
      let waited = 0;
      for (let wi = 0; wi < fx.waves.length; wi++) {
        const w = fx.waves[wi];
        const wait = Math.max(0, w.clearAt - waited);
        if (wait > 0) await sleep(wait);
        waited = w.clearAt;
        if (S.phase === 'over' || gen !== S.gen) return;
        for (let ci = 0; ci < w.cells.length; ci++) {
          const r2 = w.cells[ci][0], c2 = w.cells[ci][1];
          if (S.grid[r2][c2] >= 0) FX.burst(r2, c2, S.grid[r2][c2]);
        }
        S.shake = Math.max(S.shake, SPFX.SHAKE[w.kind] || 6);
        vibe('medium');
      }
      const rest = Math.max(0, fx.dur - waited);
      if (rest > 0) await sleep(rest);
      S.spFx = null;
    } else {
      cells.forEach(function (m) {
        S.vis[m[0]][m[1]].sTarget = 0;
        FX.burst(m[0], m[1], S.grid[m[0]][m[1]]);
      });
      await sleep(210);
    }
    if (S.phase === 'over' || gen !== S.gen) return;
    applyClear(clearSet, groups);
    S.floats.push({
      x: W / 2, y: BOARD_Y + BOARD_H / 2,
      text: '餐品 +' + cells.length, color: '#9FC6E8', t: 0,
    });
    dropAndFill();
    await sleep(320);
    if (S.phase === 'over' || gen !== S.gen) return;
    checkOrders();
    first = false;
  }
  if (S.phase !== 'over' && gen === S.gen) {
    S.phase = 'playing';
    if (S.spGen > 0) openCard('sp_first');
    if (!hasMove()) reshuffle();
    checkGameEnd();
  }
}
/* V1.1-3 P0-1：洗牌必须同样过 C2/C3（墙/单行道下洗牌也可能死局）。
 * 失败重生成最多 20 次；仍失败只 console.error（不 throw、不白屏），并保留最后一次盘面。 */
function reshuffle(opts) {
  const needCheck = S.mode === 'level' && S.levelCfg && S.levelCfg.layers != null;
  let ok = false, lastErr = null;
  for (let i = 0; i < 20; i++) {
    newGrid();
    if (!needCheck) { ok = true; break; }
    try { assertBoardSolvable(S.grid, S.levelCfg); ok = true; break; } catch (e) { lastErr = e; }
  }
  if (!ok && lastErr) {
    if (typeof console !== 'undefined' && console.error) {
      console.error('[layers] 洗牌 20 次仍不可解：' + String((lastErr && lastErr.message) || lastErr));
    }
    S.layerWarn = { reason: String((lastErr && lastErr.message) || lastErr), at: S.elapsed };
  }
  lyRebuildCells(); /* v0.98.30：洗牌后标记跟着新盘面重布，避免「新食材落地被冻」 */
  fillVis();
  S.floats.push({ x: W / 2, y: BOARD_Y + 200, text: (opts && opts.text) || '重新洗牌', color: '#FFE082', t: 0 });
}

/* ---------------- 订单 ---------------- */
/* 订单记录：Mode A / Mode B 共用同一结构（字段顺序与原 newOrder 返回一致） */
function orderRecord(items, hot, rush) {
  return {
    no: S.orderNo,
    rush: !!rush,      /* 急单：保温窗更短（rushHot），卡面加红色「急」角标 */
    items: items,
    life: hot + (S.mode === 'level' ? stationLifeB() : 0),
    hot: hot,
    enterAt: 0, /* 进场时刻（局时秒）；开局第 2/3 单由 startGame 设成 6/12 */
    entered: false,
    done: false,
    failed: false,
    doneT: 0,
    gainAt: -99, /* 最近一次被备餐台喂食的时刻，用于「进货中」高亮 */
    /* R4 反馈：入场动画起点 / 入场保护截止 / 可送达瞬态时刻（-99 = 未触发） */
    bornAt: -99,
    readyAt: 0,
    readyFlash: -99,
  };
}

/* Mode B 订单（11-ModeB关卡规格.md §2.2/§5.3）：
 * ① 教学首单（每关第 1 单）：固定 2 种 × 2 个、保温窗 hotFirst，不吃 rush/twin；
 * ② 标准单：typeN ∈ [typeMin,typeMax]，每槽 need ∈ [needMin,needMax]，从 cfg.types 种里抽；
 * ③ rush 概率 → 保温窗 rushHot（不进红区双响以外的新逻辑）；
 * ④ twin 概率 → 双拼 2 种 × 2 槽 × need（4 槽 12 元素），与 rush 可同命中，形态以 twin 为准。 */
/* 42 §3.1：套餐单。首单用 sets[0] 的教学版（件数不变、hotFirst）；
 * 后续从 sets 抽且同关不连续重复同一套餐。rush / B2 仍作用在整张卡上（急单 = 整卡窗变短）。
 * S2 / T25：twin 改为「4 件双人套餐」——命中时优先抽本关 4 件套餐（如 set 12）；
 * 本关没有 4 件套餐（L4/L7 等）则把当前 3 件套餐复制首项成 4 格（双人份），
 * 保持「4 槽 × 12 份」的旧 twin 压力，且配方仍 ⊆ dishSet。 */
function newSetOrder(lv, first) {
  const ids = lv.sets;
  const four = ids.filter(function (id) {
    const d = SET_BY_ID[id];
    return d && d.items.length >= 4;
  });
  const twin = !first && rngNow() < (lv.twin || 0);
  let sid;
  if (twin && four.length) {
    const pool = four.filter(function (id) { return id !== S.lastSetId; });
    const from = pool.length ? pool : four;
    sid = from[randInt(from.length)];
  } else if (first) {
    sid = ids[0];
  } else {
    const pool = ids.filter(function (id) { return id !== S.lastSetId; });
    const from = pool.length ? pool : ids;
    sid = from[randInt(from.length)];
  }
  S.lastSetId = sid;
  const def = SET_BY_ID[sid] || SETS[0];
  const need = lv.need != null ? lv.need : 3;
  let items = def.items.map(function (t) { return { type: t, need: need, got: 0 }; });
  let oname = def.name;
  if (twin && items.length < 4) {
    /* 双人份：首项复制一格（仍是该套餐单品，配方不越 dishSet） */
    items = items.concat([{ type: items[0].type, need: need, got: 0 }]);
    oname = def.name + '·双人';
  }
  maybeTeachSet(def.id);
  /* B2 强制急单：下一张补位单 15s 窗 + 金币×2（沿用旧语义，只在非首单生效） */
  if (!first && S.forceRush && !S.b2Fired) {
    S.forceRush = false;
    S.b2Fired = true;
    const bo = orderRecord(items, B2_HOT, true);
    bo.b2 = true; bo.goldX2 = true; bo.setId = def.id; bo.name = oname;
    if (twin) bo.twin = true;
    S.b2Flash = 0.9;
    return bo;
  }
  const rush = !first && rngNow() < (lv.rush || 0);
  const o = orderRecord(items, first ? lv.hotFirst : (rush ? lv.rushHot : lv.hot), rush);
  o.setId = def.id;
  o.name = oname;
  if (twin) o.twin = true;
  return o;
}

function newLevelOrder() {
  const lv = S.levelCfg || levelCfg(S.level);
  const first = S.levelSpawned === 1; /* 调用方先 ++ 再建单：首单 = 1 */
  /* 42 号 S1：配了 sets 的关走套餐结构（当前只有 L1）；L2–L16 无 sets，继续走下面旧逻辑 */
  if (lv.sets && lv.sets.length) return newSetOrder(lv, first);
  if (first) {
    /* v0.98.29 Bug1：首单不再写死「汉堡+奶茶」，从本关可用类型随机取 2 种（need 仍 2） */
    const fpool = [];
    for (let t = 0; t < clamp(lv.types, 1, TYPES); t++) fpool.push(t);
    for (let i = fpool.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      const t = fpool[i]; fpool[i] = fpool[j]; fpool[j] = t;
    }
    fpool.length = Math.min(2, fpool.length);   /* 先洗全池再取前 2 种（types=1 时退化为 1 种） */
    const fitems = fpool.map(function (t) { return { type: t, need: 2, got: 0 }; });
    return orderRecord(fitems, lv.hotFirst);
  }
  const pool = [];
  for (let t = 0; t < clamp(lv.types, 1, TYPES); t++) pool.push(t);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  const typeN = clamp(lv.typeMin + randInt(lv.typeMax - lv.typeMin + 1), 1, pool.length);
  const need = clamp(lv.needMin + randInt(lv.needMax - lv.needMin + 1), 1, 6);
  let items;
  if (Math.random() < lv.twin) {
    /* 双拼：2 种 × 2 槽（同菜重复占两槽） */
    const t1 = pool[0];
    const t2 = pool[1];
    items = [
      { type: t1, need: need, got: 0 }, { type: t1, need: need, got: 0 },
      { type: t2, need: need, got: 0 }, { type: t2, need: need, got: 0 },
    ];
  } else {
    items = pool.slice(0, typeN).map(function (t) {
      return { type: t, need: need, got: 0 };
    });
  }
  if (!first && S.forceRush && !S.b2Fired) {
    /* B2：下一次补位强制 15s 急单 + 金币×2（池内改单，不额外加单） */
    S.forceRush = false;
    S.b2Fired = true;
    const bo = orderRecord(items, B2_HOT, true);
    bo.b2 = true;
    S.b2Flash = 0.9; /* D5：加单落地 → 全板橙脉冲（28 §8 补） */
    bo.goldX2 = true;
    return bo;
  }
  const rush = Math.random() < lv.rush;
  return orderRecord(items, rush ? lv.rushHot : lv.hot, rush);
}
function newOrder() {
  S.orderNo++;
  if (S.mode === 'level' || S.mode === 'daily' || S.mode === 'endless') return newLevelOrder();
  /* ① 首单教学单：2 种 × 2 个、保温 34s；标准单 3/4 种 ×（3 + 0/1） */
  const first = S.orderNo === 1;
  const n = first ? 2 : 3 + (Math.random() < 0.35 ? 1 : 0);
  const pool = [0, 1, 2, 3, 4];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  const items = pool.slice(0, n).map(function (t) {
    /* ② 每种需求 3 + 0/1（期望 3.6，上限 4）→ 单均 ≈12.1 元素 */
    /* v0.98.17（36 §3.4 定稿）：每单 2 份 —— need4 时 12–16 份塞不进 14 格池，是 Mode A 掉单的根因 */
    const need = first ? 2 : 3; /* v0.98.25（36 §4）：标准单每类型 3 份 */
    return { type: t, need: need, got: 0 };
  });
  const hot = first ? HOT_FIRST : HOT_A; /* R24-E：Mode A 订单保温 30→28s（首单教学仍 34） */
  return orderRecord(items, hot);
}

function checkOrders() {
  /* ⑤ 分配改按 life 升序：越紧急越先吃，不再按槽位下标 0→1→2 分配 */
  const live = [];
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (o && !o.done && S.elapsed >= o.enterAt && S.elapsed >= o.readyAt) live.push(i);
  }
  live.sort(function (a, b) { return S.orders[a].life - S.orders[b].life; });

  for (let q = 0; q < live.length; q++) {
    const i = live[q];
    const o = S.orders[i];
    let ok = true, ate = false;
    for (let k = 0; k < o.items.length; k++) {
      const it = o.items[k];
      while (it.got < it.need && poolHas(it.type)) {
        poolTake(it.type);
        it.got++;
        ate = true;
      }
      if (it.got < it.need) ok = false;
    }
    if (ate) o.gainAt = S.elapsed; /* 本手喂给了它 → 卡面「进货中」高亮 */
    if (ok) {
      /* C20：全需求凑齐的瞬态 —— 先亮一帧金边（READY_FLASH ≥0.12s），下一帧才判定送达，
       * 让玩家把「备餐台够了」和「骑手出发」连成因果。 */
      if (o.readyFlash < 0) { o.readyFlash = S.elapsed; continue; }
      if (S.elapsed - o.readyFlash < READY_FLASH) continue;
      /* C22：送达终态可见 —— 先停留 0.6s 绿底 √（不立刻置 null），再由 tickOrders 清槽补位 */
      S.delivered++;
      b4OnDelivered();   /* R14：预兆期内送达任意一单 → 取消洒餐 */
      trackTask('deliver', 1);
      trackMaxDeliver(S.delivered);
      /* R13-C1：尖峰内送达金币 ×2（B2 双倍单 16→32） */
      const gain = o.goldX2 ? 16 : 8;
      S.coins += gain * (S.spike && S.spike.left > 0 ? SPIKE_COIN_X : 1);
      S.freshSum += clamp(o.life / o.hot, 0, 1);
      o.done = true;
      o.doneT = ORDER_HOLD;
      S.nextAt[i] = S.elapsed + ORDER_HOLD + REFILL_DONE;
      vibe('medium'); /* A5：送达中等震动 */
      /* F-05：送达链路队列（上限 3，同槽覆盖最老）。
       * slots = 订单所需餐品的**类型快照**（新数组），不存订单对象引用 ——
       * 订单卡 1.0s 后会被 tickOrders 换成新单，存引用会画错内容。 */
      for (let k = S.deliveries.length - 1; k >= 0; k--) {
        if (S.deliveries[k].i === i) S.deliveries.splice(k, 1);
      }
      if (S.deliveries.length >= 3) S.deliveries.shift();
      S.deliveries.push({
        i: i,
        t: 0,
        dur: 1.2,
        order: o.no,
        slots: o.items.map(function (it) { return it.type; }),
      });
      S.floats.push({
        x: ORDER_X[i] + ORDER_W / 2,
        y: ORDER_Y - 4,
        text: '+8 送达',
        color: C.gold,
        t: 0,
      });
      /* 目标可见：首次达 9 单（金牌线）→ 高光飘字 + 上行高光音，只触发一次 */
      if (S.delivered >= GOAL_DELIVERED && !S.goalHit) {
        S.goalHit = 1;
        S.floats.push({
          x: W / 2,
          y: BOARD_Y - 60,
          text: '目标达成 · ' + GOAL_DELIVERED + ' 单金牌',
          color: C.gold,
          t: 0,
        });
        sfx('goal');
        vibe('medium'); /* A5：金牌达成 */
      }
    }
  }
  /* Mode B：有限池全部结算（送达或凉透）→ 本关结束；最后一张卡的 0.6s 终态停留也要看得见 */
  if ((S.mode === 'level' || S.mode === 'daily') && S.delivered + S.bad + S.refused >= S.levelCfg.orders) {
    let holding = false;
    for (let i = 0; i < S.orders.length; i++) {
      if (S.orders[i] && S.orders[i].done) holding = true;
    }
    if (!holding) endGame('orders');
  }
}

function tickOrders(dt) {
  /* ① 每槽预约条：空槽到点按本槽倒计时派单（Mode A 逻辑原样保留）。 */
  if (S.mode === 'endless') {
    /* S6：本波派满 waveTotal 单为止；槽错峰 nextAt 由 endlessStartWave 设为 0/1.2/2.4s */
    for (let i = 0; i < S.orders.length; i++) {
      if (S.orders[i]) continue;
      if (S.waveSpawned >= S.waveTotal) continue;
      if (S.elapsed < S.nextAt[i]) continue;
      if (S.elapsed < S.lastSpawn + 0.8) continue;
      S.levelSpawned++;
      S.orders[i] = newOrder();
      S.orders[i].bornAt = S.elapsed;
      S.orders[i].readyAt = S.elapsed + ENTER_GUARD;
      S.lastSpawn = S.elapsed;
      S.waveSpawned++;
    }
  } else if (S.mode === 'level' || S.mode === 'daily') {
    /* Mode B：3 槽并行 + 有限订单池。开槽错峰 LEVEL_STAGGER [0,4,8]；
     * 送达补位 3s、凉单补位 5s（checkOrders / 凉单分支写 nextAt，复用 REFILL_DONE/REFILL_FAIL）；
     * 派满 N 单不再派（无终场停派）。 */
    const activeAtStart = S.orders.filter(function (o) {
      return o && !o.done && !o.failed && !o.refused;
    }).length;
    let spawnedAny = false;
    for (let i = 0; i < S.orders.length; i++) {
      if (S.orders[i]) continue;
      if (S.levelSpawned >= S.levelCfg.orders) continue;
      /* v0.98.31：三槽全空（场上在途单 0）时**连 nextAt 一起豁免** —— 否则凉单/补位的
       * 预约时间挡在豁免前面，玩家面对三张「派单中」只能干等（老大两次报的核心问题）。
       * 只豁免本 tick 的这 1 单；第 2/3 单回到 nextAt + SPAWN_GAP 的正常规则。 */
      const relax = (activeAtStart === 0 && !spawnedAny);
      if (!relax && S.elapsed < S.nextAt[i]) continue;
      /* v0.98.29 Bug2：与 Mode A 同口径 —— 场上在途单为 0 时本 tick 无条件补 1 单 */
      if (!relax) {
        if (S.elapsed < S.lastSpawn + SPAWN_GAP) continue;
      }
      S.levelSpawned++; /* 先 ++ 再建单：newLevelOrder 用 ===1 判教学首单 */
      S.orders[i] = newOrder();
      S.orders[i].bornAt = S.elapsed;                 /* C18：入场动画起点 */
      S.orders[i].readyAt = S.elapsed + ENTER_GUARD;  /* C28：0.3s 内不参与送达判定 */
      S.lastSpawn = S.elapsed;
      spawnedAny = true;
    }
  } else {
    /* R17-A：本帧开始前场上在途数（0 = 三槽全空，本帧不限 3s 间隔） */
    const activeAtStart = S.orders.filter(function (o) {
      return o && !o.done && !o.failed && !o.refused;
    }).length;
    let spawnedAny = false;
    for (let i = 0; i < S.orders.length; i++) {
      if (S.orders[i]) continue;
      /* v0.98.32：与 Mode B 同口径 —— 三槽全空时连 nextAt 一起豁免（老大：Mode A 也不该停派单）。
       * 只豁免本 tick 第 1 单；有单可做时 REFILL_FAIL 5s 照旧生效。 */
      const relaxA = (activeAtStart === 0 && !spawnedAny);
      if (!relaxA && S.elapsed < S.nextAt[i]) continue;
      /* 全局最小间隔：既要离上一张已进场的单 ≥3s，也要给开局已预约的第 2/3 单（6s/12s）
       * 让出 3s，否则补位单会贴着预约单进场（实测 5.5s 补位 vs 6s 第 2 单，间隔 0.5s）。 */
      /* R17-A：只有「场上还有在途单」时才吃 3s 全局间隔；三槽全空 → 立刻补满 */
      /* R17-A 拍板：三槽全空时本 tick 先无条件补 1 单；第 2/3 单回到正常 SPAWN_GAP 规则 */
      if (!relaxA) {
        let hold = S.lastSpawn + SPAWN_GAP;
        for (let k = 0; k < S.orders.length; k++) {
          const q = S.orders[k];
          if (q && !q.entered && q.enterAt + SPAWN_GAP > hold) hold = q.enterAt + SPAWN_GAP;
        }
        if (S.elapsed < hold) continue;
      }
      S.orders[i] = newOrder();
      S.orders[i].bornAt = S.elapsed;                 /* C18：入场动画起点 */
      S.orders[i].readyAt = S.elapsed + ENTER_GUARD;  /* C28：补位单最小展示 0.3s */
      S.lastSpawn = S.elapsed;
      spawnedAny = true;
    }
  }

  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (!o) continue;
    if (o.done) {
      o.doneT -= dt;
      if (o.doneT <= 0) {
        const wasRefused = !!o.refused;
        S.orders[i] = null; /* 终态停留结束才清槽（C22/C23） */
        if (wasRefused) S.nextAt[i] = Infinity;   /* N1：拒单槽永不补位 */
        else if (S.nextAt[i] < S.elapsed) S.nextAt[i] = S.elapsed; /* R17-A：送达立刻补位，不再等 3s */
        if (S.mode === 'level' || S.mode === 'daily') checkGameEnd(); /* 最后一张卡的终态停留跑完再结算 */
      }
      continue;
    }
    if (S.elapsed < o.enterAt) continue; /* 未进场：不扣保温、不参与分配 */
    if (!o.entered) {
      o.entered = true;
      S.lastSpawn = S.elapsed;
    }
    /* R13-C1：尖峰内在途订单保温衰减 ×1.25 */
    o.life -= dt * (S.spike && S.spike.left > 0 ? SPIKE_DECAY : 1);
    /* F-04：首次进红区（剩余 ≤ 25% 保温窗口）→ 播一次双响。
     * 用 S.warned[o.no] 旁路，不往 newOrder() 返回对象加字段（那是数值改动的地盘）。 */
    if (!o.failed && !S.warned[o.no] && o.life / o.hot <= 0.25) {
      S.warned[o.no] = true;
      sfx('warn');
    }
    if (o.life <= 0) {
      o.life = 0;
      o.failed = true;
      o.done = true;
      S.bad++;
      sfx('fail'); /* F-01：凉单下坠 */
      if (S.mode === 'endless') {
        S.miss = (S.miss || 0) + 1;
        toast('漏单 ' + S.miss + ' / ' + ENDLESS_MAX_MISS, '#FF5252');
        if (S.miss >= ENDLESS_MAX_MISS) { endGame('miss'); return; }
      }
      /* ③B 凉单退还 50% 已投餐品（向下取整），损失量在卡位飘 -N */
      let lost = 0;
      for (let k = 0; k < o.items.length; k++) {
        const it = o.items[k];
        const back = Math.floor(it.got * 0.5);
        for (let b = 0; b < back; b++) poolAdd(it.type);
        lost += it.got - back;
      }
      S.orders[i] = o; /* C23：保留对象，走 0.6s 红底 × 终态，再由 tickOrders 清槽 */
      o.done = true;
      o.doneT = ORDER_HOLD;
      S.nextAt[i] = S.elapsed + ORDER_HOLD + REFILL_FAIL;
      vibe('heavy'); /* A5：凉单重度震动 */
      /* 11 文档 §2.4-4：凉单罚步（L5/7/9/10）。罚步让「凉了」从少一单升级为少一单且少步，
       * 是 Mode B 唯一会雪崩的机制；扣到 0 由 checkGameEnd 直接算败。 */
      let pen = 0;
      if (S.mode === 'level' && S.levelCfg && S.levelCfg.penalty > 0) {
        pen = Math.min(S.moves, S.levelCfg.penalty);
        S.moves = Math.max(0, S.moves - pen);
        /* R8-2：罚步归零必须立刻结算 —— 否则 0.6s 终态窗口内还能免费交换一次 */
        if (S.moves <= 0) checkGameEnd();
        toast('凉单 · 另扣 ' + pen + ' 步', '#FF5252');
        vibe('heavy');
      }
      S.floats.push({
        x: ORDER_X[i] + ORDER_W / 2,
        y: ORDER_Y - 4,
        text: (lost > 0 ? '凉了！差评 -' + lost : '凉了！差评') + (pen > 0 ? ' · 步数 -' + pen : ''),
        color: '#FF5252',
        t: 0,
      });
    }
  }
}

/* ---------------- F-05 送达链路（时间轴状态机） ---------------- */
function updateDeliveries(dt) {
  for (let k = S.deliveries.length - 1; k >= 0; k--) {
    const d = S.deliveries[k];
    d.t += dt;
    /* 音效只播一次：d.t 首次跨过 0.42（骑手出发瞬间），不在 checkOrders 里播（会早 0.42s） */
    if (!d._snd && d.t >= 0.42) {
      d._snd = true;
      sfx('deliver');
    }
    /* HUD 金币 pop：金币起飞时刻（T+0.88）触发一次 */
    if (!d._pop && d.t >= 0.88) {
      d._pop = true;
      S.coinPop = 0.22;
    }
    if (d.t >= d.dur) S.deliveries.splice(k, 1);
  }
}

/* ---------------- 流程 ---------------- */
/* Mode A（V0.9 主线）：时间唯一硬约束 —— 步数上限已删除，交换不再扣步、也不触发结算。
 * Mode B（V0.95）：步数唯一硬约束 —— 订单全部结算（送达或凉）或步数耗尽即结束；无时间约束。 */
function checkGameEnd() {
  if (S.phase !== 'playing') return;
  if (S.mode === 'level' || S.mode === 'daily') {
    if (S.delivered + S.bad + S.refused >= S.levelCfg.orders) { endGame('orders'); return; }
    if (S.moves <= 0) { endGame('moves'); return; }
    return;
  }
  if (S.time <= 0) endGame();
}

function endGame(reason) {
  if (S.phase === 'over') return;
  S.phase = 'over';
  S.overFx = OVER_FX;   /* R10-D36：结算前 0.5s 红闪渐变（不阻塞幂等） */
  S.drag = null;
  S.busy = false;
  sfx('over'); /* F-01：结算下行两音 */
  if (S.mode === 'endless') {
    /* S6/T16：无尽结算（分数 / 波数 / 复活资格 / 金币），不写星/通关 */
    endEndless(reason);
    return;
  }
  if (S.mode === 'daily') {
    /* S5/T13：冲分结算 —— 只发金币，不写星 / 不写通关 / 不写进度 */
    endDaily();
    return;
  }
  if (S.mode === 'level') {
    endLevelMode(reason);
    S.coins = Math.floor(S.coins * (1 + stationCoinPct())); /* 19 §7.4：只乘结算，不进 freshSum */
    addCoins(S.coins); /* 裁定 1：累计金币落盘（只增） */
    trackTask('runs', 1);
    /* R15-B1：star3 只在 endLevelMode() 计一次（此处原为双计数，a1/t3 掩盖） */
    if (S.coins >= 60) trackTask('coins60', 1);
    trackMaxDeliver(S.delivered);
    checkAchv();
    return;
  } /* Mode B 独立结算分支，Mode A 代码原样保留 */
  /* ③ 星级 9/6/3 + 平均保温 ≥45% 才 3★；④ 星奖 0/0/10/20 计入本局金币 */
  S.avgFresh = S.delivered > 0 ? S.freshSum / S.delivered : 0;
  S.stars = 0;
  if (S.delivered >= STAR_MIN[3] && S.avgFresh >= FRESH_3) S.stars = 3;
  else if (S.delivered >= STAR_MIN[2]) S.stars = 2;
  else if (S.delivered >= STAR_MIN[1]) S.stars = 1;
  S.coins += STAR_BONUS[S.stars];
  S.coins = Math.floor(S.coins * (1 + stationCoinPct())); /* 19 §7.4：结算金币倍率（封顶 +15%） */
  addCoins(S.coins);            /* 裁定 1：累计金币（只增，落 xiaochu.coins） */
  recordDailyBest(S.delivered); /* 裁定 1：今日最佳送达数（Mode A 结算） */
  trackTask('runs', 1);
  if (S.stars >= 3) trackTask('star3', 1);
  if (S.coins >= 60) trackTask('coins60', 1);
  trackMaxDeliver(S.delivered);
  checkAchv();
}

/* Mode B 结算（裁定 1 的唯一判定顺序）：
 * ① 全送达 && 平均保温 ≥55% && 用时 ≤ T3 → 3★
 * ② 全送达 → 2★
 * ③ 送达率 ≥70% → 1★（步数耗尽走这条也算过关，只是文案是「险过」）
 * ④ 否则 0★ = 未过关
 * T3 逐关给（LEVELS[i].t3，待规格；null = 3★ 暂不可达）。 */
/* ===== S5：每日冲分结算（T13 计分 + 奖励；T14 冲分榜） =====
 * 只写：冲分榜 BOARD_SCORE_KEY、当日记录 DAILY_RUN_KEY、金币。
 * 不写：LEVEL_STARS / 关卡榜 / 通关数 / 星级 / 无尽榜。 */
function endDaily() {
  const score = dailyScoreOf();
  const sp = S.spCnt ? (S.spCnt.rocket + S.spCnt.rainbow + S.spCnt.bomb) : 0;
  const combo = S.maxCombo || 0;
  const movesLeft = Math.max(0, Math.floor(S.moves || 0));
  const st = dailyState();
  const prevBest = st.best;
  if (score > st.best) {
    st.best = score;
    st.bestSteps = movesLeft;
    st.bestCombo = combo;
  }
  const tier = dailyRewardTier(score);
  const reward = Math.max(0, tier - st.claimedMax);
  st.claimedMax = Math.max(st.claimedMax, tier);
  dailySaveState(st);
  /* 冲分榜：只进 BOARD_SCORE_KEY（三榜隔离） */
  boardPush(BOARD_SCORE_KEY, { date: st.date, score: score, steps: movesLeft, combo: combo, at: Date.now() });
  if (S.coins > 0) addCoins(Math.floor(S.coins)); /* 局内送达金币照发 */
  if (reward > 0) addCoins(reward);               /* 档位奖励（每天累计档差） */
  S.dailyScore = score;
  S.dailyReward = reward;
  S.dailyBest = st.best;
  S.dailyPrevBest = prevBest;
  S.dailyTier = tier;
  S.dailyMovesLeft = movesLeft;
  S.dailyCombo = combo;
  S.dailySp = sp;
  S.dailyFresh = S.delivered > 0 ? S.freshSum / S.delivered : 0;
  S.setTip = null;
  S.setTipPending = [];
}

/* ================= S6：无尽挑战（T15 波次 / T16 结束与复活 / T17 榜） =================
 * 规则见 39 号 §5：每波 30s，W1–W3 三单；W4–W6 四单 28s；W7–W9 四单 26s + 双拼 0.2；
 * W10–W12 五单 24s；W13–W15 五单 22s；W16+ 每 3 波 +1 单（封顶 6）/ −1s（下限 18s）。
 * 失败：累计 3 次漏单（订单超时未送达 = 凉单）；每局 1 次复活（消耗 1 件保温箱）。
 * 只写无尽榜 BOARD_ENDLESS_KEY，不写关卡进度 / 星 / 冲分数据。 */
const ENDLESS_MAX_MISS = 3;
const ENDLESS_WAVE_SEC = 30;
const ENDLESS_REVIVE = { x: W / 2 - 220, y: 1120, w: 440, h: 96 };
const ENDLESS_HOME = { x: W / 2 - 150, y: 1400, w: 300, h: 72 };
const ENDLESS_CFG = {
  dishSet: [0, 10, 11], sets: [1, 2], need: 3,
  orders: 99, hot: 30, hotFirst: 30,
  typeMin: 3, typeMax: 4, needMin: 3, needMax: 4,
  twin: 0, rush: 0, penalty: 0, layers: null, t3: null,
};
function endlessWaveCfg(w) {
  if (w <= 3) return { orders: 3, hot: 30, twin: 0 };
  if (w <= 6) return { orders: 4, hot: 28, twin: 0 };
  if (w <= 9) return { orders: 4, hot: 26, twin: 0.2 };
  if (w <= 12) return { orders: 5, hot: 24, twin: 0.2 };
  if (w <= 15) return { orders: 5, hot: 22, twin: 0.25 };
  const k = Math.floor((w - 16) / 3);            /* W16 起每 3 波一档 */
  return { orders: Math.min(6, 6 + k), hot: Math.max(18, 21 - k), twin: 0.25 };
}
function endlessBestScore() {
  const b = boardLoad(BOARD_ENDLESS_KEY);
  return b.length ? (b[0].score || 0) : 0;
}
function endlessStartWave(w) {
  S.wave = w;
  const c = endlessWaveCfg(w);
  S.waveTotal = c.orders;
  S.waveT = ENDLESS_WAVE_SEC;
  S.waveSpawned = 0;
  S.waveBaseD = S.delivered;
  S.waveBaseB = S.bad;
  S.waveBanner = 1.4;
  ENDLESS_CFG.hot = c.hot;
  ENDLESS_CFG.hotFirst = c.hot;
  ENDLESS_CFG.twin = c.twin;
  const now = S.elapsed;
  for (let i = 0; i < S.orders.length; i++) {
    S.orders[i] = null;
    S.nextAt[i] = now + i * 1.2;                  /* 3 槽错峰 0 / 1.2 / 2.4s */
  }
  S.lastSpawn = now - SPAWN_GAP;
  /* S6.1：波次反馈只保留棋盘中央横幅 + 音效/震动；底部 toast 会压住操作提示行，删掉 */
  vibe('medium');
  sfx('deliver');
}
function endlessNextWave() {
  if (S.miss >= ENDLESS_MAX_MISS) { endGame('miss'); return; }
  endlessStartWave(S.wave + 1);
}
function endlessTick(dt) {
  if (S.mode !== 'endless' || S.phase === 'over') return;
  if (S.waveBanner > 0) S.waveBanner = Math.max(0, S.waveBanner - dt);
  S.waveT -= dt;
  const done = (S.delivered - S.waveBaseD) + (S.bad - S.waveBaseB) + (S.refused - (S.waveBaseR || 0));
  S.waveDone = done;
  if (done >= S.waveTotal) { endlessNextWave(); return; }
  if (S.waveT <= 0) {
    const remain = Math.max(0, S.waveTotal - done);
    S.miss += remain;
    for (let i = 0; i < S.orders.length; i++) S.orders[i] = null;
    toast('第 ' + S.wave + ' 波超时 · 漏 ' + remain + ' 单', '#FF5252');
    if (S.miss >= ENDLESS_MAX_MISS) { endGame('miss'); return; }
    endlessStartWave(S.wave + 1);
  }
}
function endEndless(reason) {
  const score = (S.delivered || 0) * 10 + (S.wave || 1) * 100 + (S.maxCombo || 0) * 5;
  const prevBest = endlessBestScore();
  boardPush(BOARD_ENDLESS_KEY, {
    score: score, wave: S.wave || 1, delivered: S.delivered || 0, at: Date.now(),
  });
  S.endlessScore = score;
  S.endlessBest = Math.max(prevBest, score);
  S.endlessPrevBest = prevBest;
  S.endlessWave = S.wave || 1;
  S.endlessDelivered = S.delivered || 0;
  S.endlessCanRevive = !S.revived && INV.vault > 0;
  /* 39 §5.4：送达 × 8 金币（局内已累在 S.coins），单局上限 200 */
  S.endlessCoin = Math.min(200, Math.floor(S.coins || 0));
  if (S.endlessCoin > 0) addCoins(S.endlessCoin);
  S.setTip = null;
  S.setTipPending = [];
}
function reviveEndless() {
  if (!S.endlessCanRevive || S.revived) return false;
  if (INV.vault <= 0) { toast('保温箱用完了，不能复活', '#FFE082'); return false; }
  INV.vault -= 1;
  saveVault();
  S.revived = true;
  S.miss = 0;
  S.phase = 'playing';
  S.drag = null;
  S.busy = false;
  S.overFx = 0;
  S.endlessCanRevive = false;
  toast('复活成功 · 保温箱 -1', '#66BB6A');
  endlessStartWave((S.wave || 1) + 1);
  return true;
}

function endLevelMode(reason) {
  const cfg = S.levelCfg;
  const total = cfg.orders;
  S.avgFresh = S.delivered > 0 ? S.freshSum / S.delivered : 0;
  S.levelEndReason = reason || (S.delivered >= total ? 'orders' : 'moves');
  const rate = total > 0 ? S.delivered / total : 0;
  const allIn = total > 0 && S.delivered >= total;
  const t3 = cfg.t3;
  const q3 = cfg.q3 != null ? cfg.q3 : LEVEL_Q3;
  const passRate = cfg.passRate != null ? cfg.passRate : LEVEL_PASS_RATE;
  let stars = 0;
  if (allIn && S.avgFresh >= q3 && t3 != null && S.elapsed <= t3) stars = 3;
  else if (allIn) stars = 2;
  else if (rate >= passRate) stars = 1;
  S.stars = stars;
  S.coins += STAR_BONUS[stars];
  const prevBest = starsOf(S.level);
  if (stars > 0) saveLevelStars(S.level, stars);
  /* 老周：首通（历史 0★ 的第一次 ≥1★）一次性独立奖励，不乘站点/阿强倍率 */
  if (stars > 0 && prevBest === 0 && staffFirstPct() > 0) {
    addCoins(Math.max(1, Math.floor(STAR_BONUS[stars] * staffFirstPct())));
  }
  if (stars >= 3) trackTask('levelStar3', 1);
  if (stars >= 3) trackTask('star3', 1);
  checkAchv();
}

function startGame(levelArg) {
  /* S5：每日冲分次数闸门（入口已拦，这里双保险；重开也走这里） */
  if (S.mode === 'daily' && dailyRunsLeft() <= 0) {
    S.phase = 'title';
    S.mode = 'rush';
    toast('今日次数已用完 · 明天再来', '#FFE082');
    return;
  }
  S.gen++; /* 让上一局还在 await 里的 resolve / trySwap 自行退出 */
  sfxReset(); /* F-01：新局重置连消音高阶梯，避免上一局的最高音延续过来 */
  /* V0.95 Mode B：从关卡列表进入时按参数切关；重开沿用当前关 */
  if (S.mode === 'level' && levelArg) S.level = clamp(levelArg, 1, LEVEL_COUNT);
  if (S.mode === 'daily') {
    /* S5/T12：日种子只影响本模式（盘面 + 订单 RNG），同日多次开局完全一致 */
    dailyRngFn = mulberry32(dailyHash(dailySeedStr()));
    S.maxCombo = 0;
    S.dailyScore = 0;
    dailyConsumeRun();
  } else {
    dailyRngFn = null;
  }
  S.levelCfg = S.mode === 'level' ? levelCfg(S.level)
    : (S.mode === 'daily' ? DAILY_CFG : (S.mode === 'endless' ? ENDLESS_CFG : null));
  /* 42 号：棋盘可用单品池（必须在 newGrid 之前定好）+ 套餐单「不连续重复」记录 */
  S.foodPool = levelPoolTypes();
  S.lastSetId = 0;
  S.setTip = null;
  S.setTipPending = [];
  S.orderNo = 0;
  S.grid = [];
  S.vis = [];
  newGrid();
  /* V1.1-1 阶段二：盘面已生成 → C2/C3 校验。失败只告警（玩家继续能玩），不 throw、不白屏。
   * S2 / T25：assertSetConfig 对所有关无条件跑（配方 ⊆ dishSet），不依赖 layers。
   * S2：套餐换色后 C3「开局合法交换 ≥3」偶尔不足（L11/L13 实测），给层关最多 20 次重生成，
   * 仍失败才告警——不改变无层关的行为。 */
  if (S.mode === 'level' && S.levelCfg) {
    let cfgOk = true;
    let cfgErr = null;
    try { assertSetConfig(S.levelCfg); } catch (e0) { cfgOk = false; cfgErr = e0; }
    if (cfgOk && S.levelCfg.layers != null) {
      let solvable = false;
      for (let attempt = 0; attempt < 20; attempt++) {
        try {
          assertBoardSolvable(S.grid, S.levelCfg);
          solvable = true;
          break;
        } catch (e1) {
          cfgErr = e1;
          if (attempt < 19) newGrid();
        }
      }
      cfgOk = solvable;
    }
    if (cfgOk) {
      S.layerWarn = null;
    } else {
      S.layerWarn = { reason: String((cfgErr && cfgErr.message) || cfgErr), at: 0 };
      if (typeof console !== 'undefined' && console.error) console.error('[layers] 关卡不可解：' + S.layerWarn.reason);
    }
  } else {
    S.layerWarn = null;
  }
  fillVis();
  /* V1.1-2：按本关 layers 建机制状态（layers=null → LY.on=false，零影响） */
  lyInstall(S.levelCfg ? S.levelCfg.layers : null);
  S.pool = [];
  S.poolBonusTemp = 0;
  S.inv = new Array(FOOD_N).fill(0);
  S.trashT = 0; S.trashPop = 0;
  S.poolFullAt = -99; /* v0.98.22：满格提示 5 秒限流（toast 与飘字同源） */
  if (S.mode === 'level' || S.mode === 'daily' || S.mode === 'endless') {
    /* Mode B / 每日冲分 / 无尽挑战：3 槽并行 + 有限订单池。开槽错峰 [0,4,8]（LEVEL_STAGGER），
     * 首单由 tickOrders 在 elapsed=0 派（newLevelOrder 用 levelSpawned===1 判教学单）。 */
    S.orders = [null, null, null];
    S.levelSpawned = 0;
    S.nextAt = [LEVEL_STAGGER[0], LEVEL_STAGGER[1], LEVEL_STAGGER[2]];
    S.lastSpawn = -99;
    /* v0.98.21：首单立刻派 —— 教学卡 masking 期间不跑 tickOrders，等不到 elapsed=0 那一刻，
     * 玩家进局看到的是三个「派单中」空槽。这里先 ++（newLevelOrder 用 levelSpawned===1 判教学单）
     * 再建单，bornAt/readyAt 与 tickOrders 同口径；第 2/3 槽仍按 LEVEL_STAGGER [4,8] 错峰。 */
    if (S.mode === 'endless') {
      /* S6：无尽由 endlessStartWave(1) 统一建波（在 startGame 末尾、elapsed=0 之后） */
      S.wave = 1; S.miss = 0; S.revived = false; S.waveDone = 0; S.waveBaseR = 0;
      S.maxCombo = 0; S.waveBanner = 0;
      S.nextAt = [0, 1.2, 2.4];
    } else {
      S.levelSpawned++;
      S.orders[0] = newOrder();
      S.orders[0].bornAt = 0;
      S.orders[0].readyAt = 0 + ENTER_GUARD;
      S.lastSpawn = 0;
      S.nextAt[0] = 0;
    }
  } else {
    /* ① 起手错峰：首单 0s 立即进场（教学单），第 2/3 单 6s / 12s 进场 */
    S.orders = [newOrder(), newOrder(), newOrder()];
    S.orders[0].enterAt = STAGGER[0];
    S.orders[1].enterAt = STAGGER[1];
    S.orders[2].enterAt = STAGGER[2];
    S.nextAt = [STAGGER[0], STAGGER[1], STAGGER[2]];
    S.levelSpawned = 0;
    S.lastSpawn = -99;
  }
  S.elapsed = 0;
  /* Mode B 无时间约束：S.time 恒 0 且不递减、不参与判定/绘制；Mode A 仍是 TIME_MAX */
  S.time = S.mode === 'level' ? 0 : (S.mode === 'daily' || S.mode === 'endless' ? Infinity : TIME_MAX);
  S.moves = S.mode === 'level' ? S.levelCfg.moves : (S.mode === 'daily' ? DAILY_MOVES : Infinity);
  S.coins = 0;
  S.delivered = 0;
  S.bad = 0;
  S.freshSum = 0;
  S.stars = 0;
  S.avgFresh = 0;
  S.drag = null;
  S.pops = {}; /* F-03：重开清空落位过冲 */
  S.floats = [];
  S.deliveries = []; /* F-05：重开清空送达链路，避免上局骑手残留 */
  S.coinPop = 0;
  S.warned = {};      /* F-04：不清空 → 重开后新订单不再告警（易漏） */
  S.lastTickSec = -1;
  S.cleared = 0;      /* 探针埋点：新局从 0 开始累计 */
  S.goalHit = 0;      /* 目标高光只在本局首次达成时触发 */
  S.levelEndReason = '';
  /* S7b：局内道具条直接读背包（INV 6 件），不再按局前装备生成槽位 */
  S.overFx = 0;
  S.itemUsed = {};
  S.previewShow = null;
  S.gamesPlayed = (S.gamesPlayed || 0) + 1;
  S.stationOpen = false;
  S.orderOpLeft = 1;
  S.refused = 0;
  S.itemPick = null;
  S.itemFx = 0;
  S.itemLog = [];
  S.press = null;       /* R9b：拒单长按状态 */
  /* B2：仅试点关、每局随机时刻触发一次 */
  S.forceRush = false;
  S.b2Fired = false;
  S.b2At = -1;
  S.b2WarnAt = -1;
  if (S.mode === 'level' && B2_LEVELS.indexOf(S.level) >= 0) {
    const at = B2_BOOM_AT[0] + Math.random() * (B2_BOOM_AT[1] - B2_BOOM_AT[0]);
    S.b2At = at;
    S.b2WarnAt = at - 3;
  } /* Mode B：清空上一关的结算原因 */
  /* R13-C1：L2/L10 每局必出 1 次尖峰；L2 12–16s，L10 12–20s（20 §6.1） */
  S.spike = { at: -1, left: 0, fired: 0, warned: false, endedAt: -1 };
  if (S.mode === 'level' && SPIKE_LEVELS.indexOf(S.level) >= 0) {
    S.spike.at = 12 + Math.random() * (S.level === 10 ? 8 : 4);
  }
  /* R14-B4：仅 L6/L9；left=剩余可触发次数，count=已触发，avoid=被取消/躲掉 */
  S.b4 = { left: 0, warnT: 0, target: -1, count: 0, lastAt: -99, avoid: 0 };
  if (S.mode === 'level') {
    for (let bi = 0; bi < B4_LEVELS.length; bi++) {
      if (B4_LEVELS[bi].lv === S.level) S.b4.left = B4_LEVELS[bi].times;
    }
  }
  S.spK = 0;             /* R6：本局特殊块炸出份数 */
  S.spFlash = 0;
  S.spAoe = 0;
  S.spGen = 0;
  S.spFx = null;
  S.spFxFreeze = 0;
  S.spFxDur = 0;
  S.card = null;
  S.cardQueue = [];
  S.cardsThisLevel = 0;
  S.cardGap = 0;
  S.spCnt = { rocket: 0, rainbow: 0, bomb: 0 };
  S.comboName = '';
  S.shake = 0;
  FX.reset(); /* F-02：重开清空粒子/白环，不串局 */
  if (S.mode === 'endless') endlessStartWave(1); /* S6：开局即第 1 波 */
  S.busy = false;
  S.phase = 'playing';
  /* 裁定 3：入场过渡 1.3s；期间 update 早退，局时/订单保温/连锁全部冻结，不白走 1.3 秒 */
  S.introT = 1.3;
  /* R17-2：首进 Mode B 任一关 → 拒单卡；第二局起且道具条可用 → 道具卡（都排队等入场卡结束）
   * V1.1-2：机制卡排最前（28 §5「机制卡优先」），否则会被 CARD_MAX_PER_LEVEL=2 挤掉。 */
  if (S.mode === 'level' && LY.card) openCard(LY.card);
  if (S.mode === 'level') openCard('a7_refuse');
  if ((S.gamesPlayed || 0) >= 1) openCard('item_bar');
  /* v0.98.20：老玩家（已完成首局教学）单弹一次备餐台说明；首局已由教学卡覆盖 */
  if (TUT_DONE) openCard('pool_first');
  /* R4：清空反馈层；教学引导全局只出一次（AUTO 演示与已完成玩家不弹） */
  S.invFly = [];
  S.invPop = {};
  S.combo = 0;
  S.comboT = 0;
  S.toasts = [];
  S.tutorial = TUT_DONE || AUTO ? 0 : 1;
  for (let i = 0; i < S.orders.length; i++) {
    const so = S.orders[i];
    if (so) so.bornAt = S.elapsed + so.enterAt; /* C18：起手单在各自进场时刻播入场动画 */
  }
}

/* v0.98.22：遮罩判定的唯一来源（update / onDown / trySwap 共用，避免三处口径漂移） */
function isMasking() {
  return (S.phase === 'playing' || S.phase === 'resolving') &&
    (S.introT > 0 || (S.tutorial && S.tutorial > 0) || S.spFxFreeze > 0 || !!S.card);
}

/* ---------------- 更新 ---------------- */
function update(dt) {
  /* R17-P0B：说明类遮罩（入场卡 / 首局教学卡）打开期间冻结游戏时间。
   * 只推进动画（粒子/闪烁/飘字/toast/进度环），不推进 elapsed、不跑订单/尖峰/餐洒计时、不接受棋盘操作。
   * 关闭后从暂停点继续（introT 自己在遮罩期递减，到 0 即恢复）。 */
  /* R17-1：特殊块过程感冻结（先无条件递减，再参与 masking 判定） */
  if (S.spFxFreeze > 0) S.spFxFreeze = Math.max(0, S.spFxFreeze - dt * 1000);
  /* R17-2：说明卡计时（局内卡 1.8s 自动收）、队列间隔 */
  if (S.card) {
    S.card.t += dt;
    if (S.card.auto && !S.card.hold && S.card.t >= CARD_DUR) closeCard();
    else if (S.card.hold && S.card.t >= CARD_HOLD_MAX) closeCard(); /* v0.98.22：兜底，防遮罩永久卡死 */
  } else {
    if (S.cardGap > 0) S.cardGap = Math.max(0, S.cardGap - dt);
    tryNextCard();
  }
  /* S2 / T05：套餐教学条 —— 不冻结、不阻塞；遮罩清空后才从队列取出一张 */
  if (S.setTip) {
    S.setTip.t += dt;
    if (S.setTip.t >= SET_TIP_LIFE) closeSetTip();
  } else if (S.setTipPending.length && S.introT <= 0 && !(S.tutorial > 0) && !S.card && !(S.spFxFreeze > 0)) {
    const sid = S.setTipPending.shift();
    S.setTip = { id: 'set_' + sid, sid: sid, t: 0 };
  }
  const masking = isMasking();
  if (S.introT > 0) S.introT = Math.max(0, S.introT - dt);
  if (S.spFx) S.spFx.t += dt * 1000; /* 真实时间推进，供高亮动画 */
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const v = S.vis[r][c];
      if (!v) continue;
      const k = Math.min(1, dt * 12);
      v.dx += (0 - v.dx) * k;
      v.dy += (0 - v.dy) * k;
      v.s += (v.sTarget - v.s) * Math.min(1, dt * 16);
      if (Math.abs(v.dx) < 0.5) v.dx = 0;
      if (Math.abs(v.dy) < 0.5) v.dy = 0;
    }
  }
  updateFx(dt); /* F-02：粒子/白环推进 */
  /* R4：入库飞行 / 连锁标识 / toast 计时（与 phase 无关，结算瞬间也自然跑完） */
  updateInvFly(dt);
  /* v0.98.14：池子状态同步（供旧探针只读 S.inv）+ 垃圾桶抖动/弹出衰减 */
  syncInvView();
  if (S.trashT > 0) S.trashT = Math.max(0, S.trashT - dt);
  if (S.trashPop > 0) S.trashPop = Math.max(0, S.trashPop - dt / 0.35);
  if (!masking) {
    tickItemFx(dt); /* R9a：道具动画 + B2 预兆/触发 */
    tickSpike(dt);  /* R13-C1：尖峰预告/进行/结束 */
    if (S.b2Flash > 0) S.b2Flash = Math.max(0, S.b2Flash - dt);
    if (S.spikeFlash > 0) S.spikeFlash = Math.max(0, S.spikeFlash - dt);
    tickB4(dt);     /* R14-B4：餐洒了 预兆/取消/惩罚 */
    lyTick(dt);     /* V1.1-2：停电/暴雨事件推进（masking 期间冻结，与局时同口径） */
  }
  tickBagAd(dt);  /* R9d：背包模拟广告 2s 计时 */
  if (S.overFx > 0) S.overFx = Math.max(0, S.overFx - dt); /* R10-D36：结算红闪倒计时 */
  if (S.comboT > 0) S.comboT = Math.max(0, S.comboT - dt);
  if (S.spFlash > 0) S.spFlash = Math.max(0, S.spFlash - dt);
  for (let ti = S.toasts.length - 1; ti >= 0; ti--) {
    const tt = S.toasts[ti];
    tt.t += dt;
    if (tt.t > tt.dur) S.toasts.splice(ti, 1);
  }
  /* F-03：拿起计时 + 落位过冲推进。不要 delete 对象键（改变形状不友好），赋 0 即可。 */
  if (S.drag) S.drag.t += dt;
  for (const popKey in S.pops) {
    S.pops[popKey] -= dt / 0.18;
    if (S.pops[popKey] < 0) S.pops[popKey] = 0;
  }
  for (let i = S.floats.length - 1; i >= 0; i--) {
    const f = S.floats[i];
    f.t += dt;
    f.y -= 52 * dt;
    if (f.t > 0.9) S.floats.splice(i, 1);
  }
  /* F-05：送达动画推进必须放在 playing/resolving 块之外：
   * 结算瞬间（endGame 后）正在飞的餐盒/骑手才能自然跑完，不会永久卡住。 */
  updateDeliveries(dt);
  if (S.coinPop > 0) S.coinPop -= dt;
  S.shake *= Math.pow(0.0005, dt);
  if (hint && hint.t > 0) hint.t -= dt;

  if (!masking && (S.phase === 'playing' || S.phase === 'resolving')) {
    S.elapsed += dt; /* 局时：订单派单/补位倒计时、Mode B 3★ 用时都用它当绝对时钟 */
    if (S.mode !== 'level' && S.mode !== 'daily') {
      /* Mode A 时间唯一硬约束：倒计时 + 最后 10 秒心跳；Mode B / 每日冲分无时间，整段跳过 */
      S.time -= dt;
      if (S.time <= 0) {
        S.time = 0;
        endGame('time');
        return;
      }
      /* F-04：最后 10 秒每秒一次 C3 心跳（整秒跨越检测，不逐帧播） */
      const sec = Math.ceil(S.time);
      if (S.time <= 10 && sec !== S.lastTickSec) {
        S.lastTickSec = sec;
        sfx('tick');
      }
    }
    updatePress(dt); /* R9b：长按 0.6s 判拒单 */
    tickOrders(dt);
    checkOrders();
    endlessTick(dt);
  }
  if (AUTO && !masking) autoStep(dt);
}

let autoT = 0;
function autoStep(dt) {
  if (S.phase !== 'playing' || S.busy || S.drag) return; /* 用户正在拖动时 auto 不抢动作 */
  autoT += dt;
  if (autoT < 0.55) return;
  autoT = 0;
  const h = findHint();
  if (h) trySwap(h[0], h[1], h[2], h[3]);
}

/* ---------------- 绘制 ---------------- */
let frameNow = 0; /* F-04：每帧只取一次全局时钟，drawHud / drawOrderCard 共用（单帧 1 次） */

/* 最后 10 秒的四边泛红：4 条 60px 渐变条，不用 ctx.filter / 大离屏 canvas */
function drawVignette(a) {
  if (a <= 0) return;
  const top = 'rgba(229,57,53,' + a.toFixed(3) + ')';
  const end = 'rgba(229,57,53,0)';
  let g = ctx.createLinearGradient(0, 0, 0, 60);
  g.addColorStop(0, top); g.addColorStop(1, end);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 60);
  g = ctx.createLinearGradient(0, H, 0, H - 60);
  g.addColorStop(0, top); g.addColorStop(1, end);
  ctx.fillStyle = g; ctx.fillRect(0, H - 60, W, 60);
  g = ctx.createLinearGradient(0, 0, 60, 0);
  g.addColorStop(0, top); g.addColorStop(1, end);
  ctx.fillStyle = g; ctx.fillRect(0, 0, 60, H);
  g = ctx.createLinearGradient(W, 0, W - 60, 0);
  g.addColorStop(0, top); g.addColorStop(1, end);
  ctx.fillStyle = g; ctx.fillRect(W - 60, 0, 60, H);
}

function drawHud() {
  /* Mode B 无时间约束：走独立 HUD（订单进度条 + 步数 + 送达 X/Y + 金币） */
  if (S.mode === 'level' || S.mode === 'daily' || S.mode === 'endless') { drawHudLevel(); return; }
  const last10 = S.time <= 10;
  /* 最后 10 秒四边泛红（alpha 随剩余时间增大；画在 HUD 之下，不遮内容） */
  if (last10) drawVignette(clamp((10 - S.time) / 10, 0, 1) * 0.25);
  /* 进度条：最后 10 秒每秒脉冲一次（前 12% 从 1.4 衰减回 1.0） */
  let barPulse = 1;
  if (last10) {
    const ph = frameNow % 1;
    if (ph < 0.12) barPulse = 1 + 0.4 * (1 - ph / 0.12);
  }
  fillRR(40, 44, 1000, 26, 13, 'rgba(0,10,20,0.55)');
  strokeRR(40.5, 44.5, 999, 25, 12.5, 'rgba(255,255,255,0.10)', 1); /* R27-P0.6 §7.6① */
  const p = clamp(S.time / TIME_MAX, 0, 1);
  if (p > 0.005) {
    const col = p > 0.5 ? '#7CB342' : p > 0.25 ? C.gold : C.red;
    ctx.save();
    ctx.translate(540, 57);
    ctx.scale(1, barPulse);
    ctx.translate(-540, -57);
    fillRR(40, 44, Math.max(26, 1000 * p), 26, 13, col);
    if (p > 0.02) fillRR(40, 46, Math.max(26, 1000 * p), 2, 1, 'rgba(255,255,255,0.25)'); /* R27-P0.6 §7.6② */
    ctx.restore();
  }
  /* 秒数：最后 10 秒放大到 26px 并变红 */
  txtOut(Math.ceil(S.time) + ' 秒', 540, 58, last10 ? 26 : 18, last10 ? C.red : '#FFFFFF',
    'center', undefined, last10 ? 2 : 1.5, last10 ? 'rgba(6,10,18,0.55)' : 'rgba(6,10,18,0.45)'); /* R27-P0.6 §5.1 */
  /* 左栏（Mode A）：删掉步数上限后显示累计差评（凉透单数），暖白 → 有差评变红 */
  txt('差评 ' + S.bad, 44, 116, 30, S.bad > 0 ? C.red : '#FFE7B8', 'left');
  /* F-05：金币数字 pop（金币起飞 T+0.88 时 updateDeliveries 置 S.coinPop=0.22） */
  if (S.coinPop > 0) {
    const k = 1 - S.coinPop / 0.22;
    const sc = 1 + 0.18 * Math.sin(Math.PI * k);
    ctx.save();
    ctx.translate(1036, 116);
    ctx.scale(sc, sc);
    ctx.translate(-1036, -116);
    txtOut('金币 ' + S.coins, 1036, 116, 30, '#FFE7B8', 'right', undefined, 2, 'rgba(6,10,18,0.55)');
    ctx.restore();
  } else {
    txtOut('金币 ' + S.coins, 1036, 116, 30, '#FFE7B8', 'right', undefined, 2, 'rgba(6,10,18,0.55)');
  }
  /* 中栏（Mode A）：「送达 X/9 · 金牌 +N」 */
  const goalDone = S.delivered >= GOAL_DELIVERED;
  const overN = S.delivered - GOAL_DELIVERED;
  txt('送达 ' + S.delivered + '/' + GOAL_DELIVERED + (goalDone ? ' · 金牌' + (overN > 0 ? ' +' + overN : '') : ''),
    540, 116, 28, goalDone ? C.gold : '#DCE6F2', 'center');
  /* R17-A：不停派，收尾冲刺提示一并移除（常量保留备查） */
  if (false) {
    ctx.save();
    ctx.globalAlpha = 0.62 + 0.38 * Math.sin(2 * Math.PI * frameNow * 1.2);
    txt('停止派单 · 收尾冲刺', 540, 156, 24, C.gold, 'center');
    ctx.restore();
  }
}

/* Mode B HUD（无时间约束）：顶部订单进度条「送达 X/N」+ 左步数 + 中送达 + 右金币 */
/* R13-C1：尖峰状态机（预告 2s → 8s 进行 → 结束 toast） */
function tickSpike(dt) {
  const sp = S.spike;
  if (!sp || sp.at < 0) return;
  if (S.mode !== 'level') return;
  if (!sp.fired) {
    if (!sp.warned && S.elapsed >= sp.at - SPIKE_WARN) {
      sp.warned = true;
      toast('前方爆单区 2s', '#FFD24A');
      sfx('warn');
    }
    if (S.elapsed >= sp.at) {
      sp.fired = 1;
      openCard('c1_spike'); /* R17-2：L2/L10 首次尖峰开始 */
      sp.left = SPIKE_DUR;
      S.spikeFlash = 0.8; /* D5：尖峰开始 → 全板金描边脉冲（28 §8 补） */
      toast('尖峰开始 · 金币×2', '#FFD24A');
      vibe('medium');
    }
    return;
  }
  if (sp.left > 0) {
    sp.left = Math.max(0, sp.left - dt);
    if (sp.left <= 0) {
      sp.endedAt = S.elapsed;
      toast('尖峰结束', '#C9D4E6');
      sfx('tick');
    }
  }
}

function drawSpikeBanner() {
  const sp = S.spike;
  if (!sp || sp.at < 0 || !S.levelCfg) return;
  let text = '', hot = false, t = 0;
  if (sp.left > 0) {
    text = '尖峰 ' + sp.left.toFixed(1) + 's · 金币×2';
    hot = sp.left <= 2;
  } else if (!sp.fired && S.elapsed >= sp.at - SPIKE_WARN) {
    text = '前方爆单区 · ' + Math.max(1, Math.ceil(sp.at - S.elapsed)) + 's';
    hot = true;
  } else return;
  const blink = hot && Math.floor(frameNow * 4) % 2 === 0;
  fillRR(40, 134, 1000, 26, 13, hot ? (blink ? 'rgba(198,40,48,0.92)' : 'rgba(198,40,48,0.55)') : 'rgba(255,210,74,0.92)');
  txt(text, 540, 152, 18, hot ? '#FFFFFF' : '#20180A', 'center', 'bold');
}

/* R14-B4：状态机 */
function b4CfgLeft() { return S.b4 ? S.b4.left : 0; }

function b4TargetReady() {
  const b4 = S.b4;
  /* 已在场上、未结算、非拒单、非 B2 双倍单、且已过保温窗 60% 的最老单 */
  let best = -1, bestAge = -1;
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (!o || !o.entered || o.done || o.failed || o.refused) continue;
    if (o.goldX2 || o.b2) continue;             /* B2 强制加单不挨打 */
    const age = S.elapsed - (o.bornAt >= 0 ? o.bornAt : 0);
    if (age < o.hot * B4_AGE_RATIO) continue;
    if (age > bestAge) { bestAge = age; best = i; }
  }
  return best;
}

function b4ActiveCount() {
  let n = 0;
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (o && o.entered && !o.done && !o.failed && !o.refused) n++;
  }
  return n;
}

function b4Clear(avoided) {
  if (!S.b4) return;
  S.b4.warnT = 0;
  S.b4.target = -1;
  if (avoided) S.b4.avoid++;
}

function b4OnDelivered() {
  if (S.b4 && S.b4.warnT > 0) {
    b4Clear(true);
    toast('稳住了！', '#7EE0A1');
    sfx('deliver');
  }
}
function b4OnRefused() {
  if (S.b4 && S.b4.warnT > 0) {
    b4Clear(true);
    toast('这单不接了 · 躲过洒餐', '#FFE082');
  }
}

function b4Apply() {
  const b4 = S.b4;
  const i = b4.target;
  const o = i >= 0 ? S.orders[i] : null;
  b4Clear(false);
  if (!o || o.done || o.failed) return;
  /* ① 目标单已备进度 −2（不低于 0） */
  let left = B4_PENALTY;
  while (left > 0) {
    let pick = -1, max = 0;
    for (let k = 0; k < o.items.length; k++) {
      if (o.items[k].got > max) { max = o.items[k].got; pick = k; }
    }
    if (pick < 0 || max <= 0) break;
    o.items[pick].got -= 1; left--;
  }
  /* ② 备餐台按「池内最多的那种」逐份扣到 B4_PENALTY 或扣光（35 §7，v0.98.15） */
  let lostInv = 0;
  const order = [];
  for (let t = 0; t < FOOD_N; t++) if (poolCount(t) > 0) order.push(t);
  order.sort(function (a, b) { return poolCount(b) - poolCount(a); });
  for (let k = 0; k < order.length && lostInv < B4_PENALTY; k++) {
    const t = order[k];
    const take = Math.min(B4_PENALTY - lostInv, poolCount(t));
    for (let b = 0; b < take; b++) poolTake(t);
    lostInv += take;
  }
  S.floats.push({
    x: ORDER_X[i] + ORDER_W / 2, y: ORDER_Y + ORDER_H / 2,
    text: '洒了 −' + B4_PENALTY, color: '#E5484D', t: 0,
  });
  toast('餐洒了！备餐和进度各 −' + B4_PENALTY + (lostInv ? '（台面 −' + lostInv + '）' : ''), '#FFB4A2');
  vibe('heavy');
  sfx('fail');
}

function tickB4(dt) {
  const b4 = S.b4;
  if (!b4 || S.mode !== 'level') return;
  if (b4.warnT > 0) {
    /* 目标单被清槽/拒单 → 视为躲过；否则倒计时结束惩罚 */
    const o = b4.target >= 0 ? S.orders[b4.target] : null;
    if (!o || o.done || o.failed || o.refused) { b4Clear(true); return; }
    b4.warnT = Math.max(0, b4.warnT - dt);
    if (b4.warnT <= 0) b4Apply();
    return;
  }
  if (b4.left <= 0) return;
  if (S.phase !== 'playing' && S.phase !== 'resolving') return;
  if (S.elapsed < B4_MIN_ELAPSED) return;
  if (S.elapsed - b4.lastAt < B4_COOLDOWN) return;
  if (S.spike && S.spike.left > 0) return;
  if (S.spike && S.spike.endedAt >= 0 && S.elapsed < S.spike.endedAt + B4_SPIKE_GAP) return;
  if (b4.count >= 1 && S.elapsed < B4_SECOND_AT) return;
  if (b4.count >= 1 && S.elapsed - b4.lastAt < B4_SECOND_GAP) return;
  if (b4ActiveCount() < 2) return;
  const ti = b4TargetReady();
  if (ti < 0) return;
  b4.left--; b4.count++; b4.lastAt = S.elapsed; b4.target = ti; b4.warnT = B4_WARN;
    openCard('b4_spill'); /* R17-2：L6 首次餐洒预兆 */
  toast('颠了一下！3 秒内送达任意一单就没事', '#FFD24A');
  sfx('warn');
}

function drawB4Warn(i) {
  if (!S.b4 || S.b4.warnT <= 0 || S.b4.target !== i) return;
  const x = ORDER_X[i], y = ORDER_Y;
  ctx.save();
  ctx.shadowColor = 'rgba(229,72,77,0.9)';
  ctx.shadowBlur = 26;
  strokeRR(x, y, ORDER_W, ORDER_H, 24, '#E5484D', 7);
  ctx.restore();
  const w = (ORDER_W - 40) * clamp(S.b4.warnT / B4_WARN, 0, 1);
  fillRR(x + 20, y + ORDER_H - 30, ORDER_W - 40, 14, 7, 'rgba(90,20,24,0.55)');
  fillRR(x + 20, y + ORDER_H - 30, w, 14, 7, '#E5484D');
  txt('洒餐 ' + S.b4.warnT.toFixed(1) + 's', x + ORDER_W / 2, y + ORDER_H - 50, 20, '#E5484D', 'center', 'bold');
}

function drawB4Banner() {
  if (!S.b4 || S.b4.warnT <= 0) return;
  const blink = Math.floor(frameNow * 5) % 2 === 0;
  fillRR(40, 134, 1000, 26, 13, blink ? 'rgba(229,72,77,0.95)' : 'rgba(229,72,77,0.6)');
  txt('颠了一下 ' + S.b4.warnT.toFixed(1) + 's · 3 秒内送掉任意一单', 540, 152, 18, '#FFFFFF', 'center', 'bold');
}

/* S6：无尽挑战 HUD —— 波次进度、漏单计数、波次倒计时、波次横幅 */
function drawEndlessHud() {
  const total = S.waveTotal || 0;
  const done = Math.min(total, S.waveDone || 0);
  const p = total > 0 ? clamp(done / total, 0, 1) : 0;
  fillRR(40, 44, 1000, 26, 13, 'rgba(0,10,20,0.55)');
  strokeRR(40.5, 44.5, 999, 25, 12.5, 'rgba(255,255,255,0.10)', 1);
  if (p > 0.005) fillRR(40, 44, Math.max(26, 1000 * p), 26, 13, '#FF7043');
  txtOut('第 ' + S.wave + ' 波 · 本波 ' + done + ' / ' + total + ' 单', 540, 58, 18, '#FFFFFF', 'center', undefined, 1.5, 'rgba(6,10,18,0.45)');
  txt('第 ' + S.wave + ' 波', 44, 116, 30, '#FFE7B8', 'left');
  const miss = S.miss || 0;
  txtOut('漏单 ' + miss + ' / ' + ENDLESS_MAX_MISS, 540, 116, 26, miss >= 2 ? C.red : '#DCE6F2', 'center', undefined, 2, 'rgba(6,10,18,0.55)');
  txtOut('送达 ' + S.delivered, 1036, 116, 28, '#FFE7B8', 'right', undefined, 2, 'rgba(6,10,18,0.55)');
  /* 波次倒计时条（棋盘上方） */
  const bw = 460, bx = (W - bw) / 2, by = 470;
  fillRR(bx, by, bw, 10, 5, 'rgba(0,10,20,0.45)');
  const wp = clamp((S.waveT || 0) / ENDLESS_WAVE_SEC, 0, 1);
  fillRR(bx, by, Math.max(4, bw * wp), 10, 5, wp <= 0.25 ? C.red : '#FFD24A');
}

/* S6：波次横幅必须画在棋盘之后（否则被 drawBoard 覆盖）；切换时 1.4s 明显反馈 */
function drawEndlessBanner() {
  if (!(S.waveBanner > 0)) return;
  const a = clamp(S.waveBanner / 1.4, 0, 1);
  ctx.save();
  ctx.globalAlpha = Math.min(1, a * 1.6);
  fillRR(240, 840, 600, 132, 26, 'rgba(8,14,24,0.86)');
  strokeRR(240, 840, 600, 132, 26, 'rgba(255,210,74,0.75)', 3);
  txt('第 ' + S.wave + ' 波', 540, 906, 54, C.gold, 'center', 'bold');
  txt('漏 3 单结束 · 复活 1 次', 540, 950, 22, 'rgba(255,240,200,0.8)', 'center');
  ctx.restore();
}

function drawHudLevel() {
  if (S.mode === 'endless') { drawEndlessHud(); return; }
  const total = S.levelCfg ? S.levelCfg.orders : 0;
  /* N3：进度条口径 = 已结算（送达 + 凉单 + 拒单），与结算判定一致 */
  const settled = total > 0 ? Math.min(total, S.delivered + S.bad + S.refused) : 0;
  const p = total > 0 ? clamp(settled / total, 0, 1) : 0;
  fillRR(40, 44, 1000, 26, 13, 'rgba(0,10,20,0.55)');
  strokeRR(40.5, 44.5, 999, 25, 12.5, 'rgba(255,255,255,0.10)', 1); /* R27-P0.6 §7.6① */
  if (p > 0.005) fillRR(40, 44, Math.max(26, 1000 * p), 26, 13, '#4DD0E1');
  if (p > 0.02) fillRR(40, 46, Math.max(26, 1000 * p), 2, 1, 'rgba(255,255,255,0.25)'); /* R27-P0.6 §7.6② */
  txtOut('送达 ' + S.delivered + ' / ' + total + ' 单', 540, 58, 18, '#FFFFFF', 'center', undefined, 1.5, 'rgba(6,10,18,0.45)'); /* R27-P0.6 §8.1#29 */

  /* 左栏：步数是主约束，≤3 变红 + 每秒脉冲 */
  if (S.moves <= 3) {
    const ms = 1 + 0.15 * Math.sin(2 * Math.PI * frameNow);
    ctx.save();
    ctx.translate(44, 116);
    ctx.scale(ms, ms);
    ctx.translate(-44, -116);
    txt('步数 ' + S.moves, 44, 116, 30, C.red, 'left');
    ctx.restore();
  } else {
    txt('步数 ' + S.moves, 44, 116, 30, '#FFE7B8', 'left');
  }
  /* 中栏：送达 X/Y（全送达变金色） */
  const lvDone = total > 0 && S.delivered >= total;
  txtOut('送达 ' + S.delivered + '/' + total, 540, 116, 28, lvDone ? C.gold : '#DCE6F2', 'center', undefined, 2, 'rgba(6,10,18,0.55)');
  /* 右栏：金币（pop 与 Mode A 同口径） */
  if (S.coinPop > 0) {
    const k = 1 - S.coinPop / 0.22;
    const sc = 1 + 0.18 * Math.sin(Math.PI * k);
    ctx.save();
    ctx.translate(1036, 116);
    ctx.scale(sc, sc);
    ctx.translate(-1036, -116);
    txtOut('金币 ' + S.coins, 1036, 116, 30, '#FFE7B8', 'right', undefined, 2, 'rgba(6,10,18,0.55)');
    ctx.restore();
  } else {
    txtOut('金币 ' + S.coins, 1036, 116, 30, '#FFE7B8', 'right', undefined, 2, 'rgba(6,10,18,0.55)');
  }
  drawSpikeBanner();
  drawB4Banner();
  lyDrawBanner(); /* V1.1-2：停电 / 暴雨剩余时间（28 §4.5/§4.6 顶部横幅） */
}

function drawOrderCard(o, i) {
  const x = ORDER_X[i], y = ORDER_Y;
  /* R9b：已拒终态 —— 灰底、卡面「已拒」、不显示秒数（0.6s 后释放槽位） */
  if (o.refused) {
    fillRR(x, y, ORDER_W, ORDER_H, 24, 'rgba(40,46,56,0.92)');
    strokeRR(x, y, ORDER_W, ORDER_H, 24, 'rgba(120,130,145,0.85)', 3);
    txt('已拒', x + ORDER_W / 2, y + ORDER_H / 2 - 6, 44, '#C9D4E6', 'center', 'bold');
    txt('不计差评 · 名额 -1', x + ORDER_W / 2, y + ORDER_H / 2 + 40, 20, 'rgba(201,212,230,0.7)', 'center', 'normal');
    return;
  }
  /* R27-P0.7 §3.3/§7.7：三态底各建竖直渐变（上亮下暗），必须按分支新建、不在函数顶部共用 */
  let bg, border = 'rgba(80,40,20,0.23)'; /* W1 参数各降约 8%（边框墨量实际 −15%） */
  if (o.done && !o.failed) {
    bg = ctx.createLinearGradient(0, y, 0, y + ORDER_H);
    bg.addColorStop(0, '#EAF7EC'); bg.addColorStop(1, '#D7EFDB');
    border = C.green;
  } else if (o.failed) {
    bg = ctx.createLinearGradient(0, y, 0, y + ORDER_H);
    bg.addColorStop(0, '#FFEDEF'); bg.addColorStop(1, '#FFD9DE');
    border = C.red;
  } else {
    bg = ctx.createLinearGradient(0, y, 0, y + ORDER_H);
    bg.addColorStop(0, '#FFFDF8'); bg.addColorStop(1, '#F7EDD6');
  }
  /* ⑤ 当前正在进货的订单卡高亮：最近 0.7s 内被备餐台喂过 */
  const feeding = !o.done && S.elapsed - o.gainAt < 0.7;
  /* F-04：红区 = 剩余保温 ≤25%（用该单自己的窗口 o.hot，与保温条 ratio 同口径） */
  const red = !o.done && !o.failed && o.life / o.hot <= 0.25;
  /* C18：入场 0.92→1.0 缩放（bornAt 为进场时刻）；C20：可送达瞬态金边 */
  const born = o.bornAt >= 0 ? o.bornAt : o.enterAt;
  const ep = clamp((S.elapsed - born) / CARD_ENTER, 0, 1);
  const es = 0.92 + 0.08 * easeOutBack(ep);
  const ready = !o.done && !o.failed && o.readyFlash >= 0 && S.elapsed - o.readyFlash < 0.2;

  ctx.save();
  if (ep < 1) {
    ctx.translate(x + ORDER_W / 2, y + ORDER_H / 2);
    ctx.scale(es, es);
    ctx.translate(-(x + ORDER_W / 2), -(y + ORDER_H / 2));
  }
  if (red) ctx.translate(0, Math.sin(14 * frameNow) * 1.5); /* 红区微抖 ≤1.5px，只抖卡片 */

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 13;
  ctx.shadowOffsetY = 6;
  fillRR(x, y, ORDER_W, ORDER_H, 24, bg);
  ctx.restore();
  if (ready) {
    /* C20：全需求凑齐的一瞬 —— 金色厚边 + 发光，先于「送达」判定出现 */
    ctx.save();
    ctx.shadowColor = 'rgba(255,193,7,0.95)';
    ctx.shadowBlur = 30;
    strokeRR(x, y, ORDER_W, ORDER_H, 24, C.gold, 9);
    ctx.restore();
  } else if (feeding && !red) {
    ctx.save();
    ctx.shadowColor = 'rgba(255,193,7,0.55)';
    ctx.shadowBlur = 22;
    strokeRR(x, y, ORDER_W, ORDER_H, 24, C.gold, 5);
    ctx.restore();
  } else if (red) {
    /* 每 2 秒只闪 3 下（每下 100ms 亮 / 100ms 暗），避免持续眩晕 */
    const flashOn = (frameNow % 2) < 0.6 && Math.floor(frameNow * 10) % 2 === 0;
    strokeRR(x, y, ORDER_W, ORDER_H, 24, C.red, flashOn ? 6 : 3);
  } else {
    strokeRR(x, y, ORDER_W, ORDER_H, 24, border, 3.7);
  }

  if (!o.setId) txt('订单 ' + (o.no < 10 ? '0' : '') + o.no, x + 22, y + 34, 24, o.failed ? C.red : C.brown, 'left');
  const sec = Math.max(0, Math.ceil(o.life));
  if (o.done && !o.failed) txt('√', x + ORDER_W - 28, y + 34, 30, C.green, 'right');
  else if (o.failed) txt('×', x + ORDER_W - 28, y + 34, 30, C.red, 'right');
  else if (ready) txt('✓', x + ORDER_W - 22, y + 34, 30, C.gold, 'right');
  else {
    /* A2（32 §3.3-A）：秒数换 5 格分格条（每格 = 1/5 保温窗口，随 life 逐格灭）；≤10s 整条红脉冲 */
    const segN = 5, segW = 17, segGap = 3, segY = y + 26, segH = 10;
    const segX0 = x + ORDER_W - 22 - (segN * segW + (segN - 1) * segGap);
    const litN = Math.ceil(clamp(o.life / o.hot, 0, 1) * segN);
    const segColor = litN >= 4 ? C.green : litN >= 3 ? '#E9A23B' : C.red;
    const segRed = litN <= 2;
    for (let k = 0; k < segN; k++) {
      const sx = segX0 + k * (segW + segGap);
      const on = k < litN;
      if (segRed && on) {
        const pulse = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(2 * Math.PI * 1.2 * frameNow));
        ctx.globalAlpha = pulse;
      }
      fillRR(sx, segY, segW, segH, 3, on ? segColor : 'rgba(120,80,40,0.18)');
      ctx.globalAlpha = 1;
    }
  }
  /* 11 文档 §2.4-2：急单角标（保温窗 = rushHot，明显短于标准窗）。
   * 42 号：套餐卡的标题行留给套餐名，角标下移到保温条上方右侧，避免与 6 字套餐名叠字。 */
  if (o.rush && !o.done) {
    if (o.setId) {
      fillRR(x + ORDER_W - 78, y + 132, 58, 26, 13, '#FF5252');
      txt('急', x + ORDER_W - 49, y + 145, 18, '#FFF8E1', 'center', 'bold');
    } else {
      fillRR(x + 108, y + 12, 52, 26, 13, '#FF5252');
      txt('急', x + 134, y + 25, 18, '#FFF8E1', 'center', 'bold');
    }
  }
  /* C22/C23：终态文字（绿底√ / 红底× 之外再给一眼可读的结论）。套餐卡避开配方格。 */
  if (o.done && !o.failed) txt('送达 +8', x + ORDER_W / 2, y + (o.setId ? 154 : 70), 22, C.green);
  else if (o.failed) txt('差评', x + ORDER_W / 2, y + (o.setId ? 154 : 70), 22, C.red);
  if (feeding) {
    if (o.setId) {
      fillRR(x + 18, y + 136, 76, 28, 14, 'rgba(255,193,7,0.95)');
      txt('进货中', x + 56, y + 150, 18, '#5A3400', 'center');
    } else {
      fillRR(x + ORDER_W - 96, y + 56, 76, 28, 14, 'rgba(255,193,7,0.95)');
      txt('进货中', x + ORDER_W - 58, y + 70, 18, '#5A3400', 'center');
    }
  }

  if (o.setId) {
    /* 42 §4.1 套餐卡：套餐名 + 3–4 个配方格（图标 + got/need 进度），保温条保持整卡一条。
     * T06：长名缩号/截断；4 件套餐改用 62px 格 + 8px 间距，1080 宽不溢出（4×62+3×8=272 < 284）。 */
    const fit = fitTextWidth(o.name || '套餐', ORDER_W - 40, 21, 'bold');
    txt(fit.text, x + 20, y + 32, fit.size, o.failed ? C.red : C.brown, 'left', 'bold');
    const nS = o.items.length;
    const cellS = nS >= 4 ? 62 : 66;
    const gapS = nS >= 4 ? 8 : 14;
    const totalW = nS * cellS + (nS - 1) * gapS;
    const sx0 = x + (ORDER_W - totalW) / 2;
    o.items.forEach(function (it, k) {
      const gx = sx0 + k * (cellS + gapS), gy = y + 52;
      fillRR(gx, gy, cellS, cellS, 12, 'rgba(255,255,255,0.62)');
      strokeRR(gx, gy, cellS, cellS, 12, 'rgba(120,80,40,0.22)', 1.6);
      drawFood(it.type, gx + cellS / 2, gy + cellS / 2 - 7, cellS - 16);
      const dn = it.got >= it.need;
      txt(it.got + '/' + it.need, gx + cellS / 2, gy + cellS - 11, 16, dn ? C.green : '#7A4A2A', 'center', 'bold');
    });
  } else {
    const n = o.items.length;
    const slotW = (ORDER_W - 36) / n;
    o.items.forEach(function (it, k) {
      const cx = x + 18 + slotW * k + slotW / 2;
      drawFood(it.type, cx, y + 104, 62);
      const done = it.got >= it.need;
      txt(it.got + '/' + it.need, cx, y + 152, 22, done ? C.green : '#7A4A2A');
    });
  }

  const bx = x + 20, by = y + 184, bw = ORDER_W - 40;
  /* 保温比例按该单自己的窗口算（首单教学单 34s，标准单 30s） */
  const ratio = clamp(o.life / o.hot, 0, 1);
  const barColor = ratio > 0.5 ? C.green : ratio > 0.25 ? C.gold : C.red;
  if (red) {
    /* 红区：保温条呼吸（以条中心为原点 scale(1,pulse)，只缩放不改逻辑宽度） */
    const pulse = 1 + 0.35 * Math.sin(2 * Math.PI * 1.2 * frameNow);
    ctx.save();
    ctx.translate(0, by + 9);
    ctx.scale(1, pulse);
    ctx.translate(0, -(by + 9));
    fillRR(bx, by, bw, 18, 9, '#E6D9C3');
    if (ratio > 0.01) fillRR(bx, by, bw * ratio, 18, 9, barColor);
    /* A2：保温条 5 等分刻度线 */
    for (let k = 1; k < 5; k++) { ctx.fillStyle = 'rgba(255,255,255,0.34)'; ctx.fillRect(bx + bw * k / 5 - 1, by + 3, 2, 12); }
    ctx.restore();
    /* 右端白色高光球：「只剩这一点」 */
    ctx.beginPath();
    ctx.arc(bx + bw * ratio, by + 9, 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fill();
    /* 文案改口径：百分比抽象，秒数具体 */
    /* P0-2：红区保留「快凉了」提示，不带数字 */
    txt('快凉了', x + ORDER_W / 2, y + 226, 20, C.red, 'center', 'bold');
  } else {
    fillRR(bx, by, bw, 18, 9, '#E6D9C3');
    if (ratio > 0.01) fillRR(bx, by, bw * ratio, 18, 9, barColor);
    /* A2：保温条 5 等分刻度线 */
    for (let k = 1; k < 5; k++) { ctx.fillStyle = 'rgba(255,255,255,0.34)'; ctx.fillRect(bx + bw * k / 5 - 1, by + 3, 2, 12); }
    /* P0-2（v0.98.13）：不再显示百分比数字——保温条 + 5 等分刻度已是它的表达，只留标签。
     * S2 / T06：套餐卡标签改「整套保温」，明确一条条管整套（不是每格一条）。 */
    txt(o.setId ? '整套保温' : '保温', x + ORDER_W / 2, y + 226, 18, '#7A5A3A', 'center', 'normal');
  }

  ctx.restore(); /* 红区微抖 */
}

/* ① 空槽 / 未进场槽：虚线框 +「派单中 3-2-1」倒计时（只在补位窗口出现，不是永久空置） */
function drawSlotWaiting(i, left) {
  const x = ORDER_X[i], y = ORDER_Y;
  /* N1：拒单槽（nextAt = Infinity）画专用空态，不把 1e6 当倒计时 */
  if (!isFinite(left) || left > 1e5) {
    ctx.save();
    ctx.setLineDash([16, 12]);
    strokeRR(x, y, ORDER_W, ORDER_H, 24, 'rgba(120,130,145,0.5)', 4);
    ctx.restore();
    fillRR(x + 14, y + 14, ORDER_W - 28, ORDER_H - 28, 18, 'rgba(10,18,32,0.45)');
    txt('已拒', x + ORDER_W / 2, y + 104, 34, '#8A97A8');
    txt('不补位', x + ORDER_W / 2, y + 152, 20, 'rgba(160,195,235,0.65)', 'center', 'normal');
    return;
  }
  ctx.save();
  ctx.setLineDash([16, 12]);
  strokeRR(x, y, ORDER_W, ORDER_H, 24, 'rgba(140,180,235,0.4)', 4);
  ctx.restore();
  fillRR(x + 14, y + 14, ORDER_W - 28, ORDER_H - 28, 18, 'rgba(10,18,32,0.45)');

  /* 收尾停派只属于 Mode A；Mode B 没有终场停派，空槽只可能是补位倒计时 */
  const over = false; /* R17-A：75 秒内一直派单，不再有停派空槽文案 */
  if (over) {
    txt('收尾中', x + ORDER_W / 2, y + 104, 34, '#8FB7E0');
    txt('不再派单', x + ORDER_W / 2, y + 152, 20, 'rgba(160,195,235,0.75)', 'center', 'normal');
    return;
  }
  txt('派单中', x + ORDER_W / 2, y + 84, 26, '#8FB7E0');
  if (left > 0) {
    txt(String(Math.ceil(left)), x + ORDER_W / 2, y + 152, 64, C.gold);
  } else {
    txt('即将', x + ORDER_W / 2, y + 152, 34, C.gold);
  }
}

/* R6 特殊块外观（纯代码，§6.4）：火箭箭头+尾焰 / 炸弹圆+引线 / 彩虹五色环；不遮餐品底色 */
function drawSpecial(type, cx, cy, size, meta) {
  const born = meta ? (S.elapsed - meta.born) : 9;
  const pop = born < 1.3 ? 1 + 0.22 * (1 - born / 1.3) : 1;
  const half = (size * 0.5) * pop;
  let skin;
  if (type === SP.ROCKET_H || type === SP.ROCKET_V) skin = SPECIAL_SKIN.rocket;
  else if (type === SP.BOMB) skin = SPECIAL_SKIN.bomb;
  else skin = SPECIAL_SKIN.rainbow;
  ctx.save();
  ctx.translate(cx, cy);
  if (born < 0.12) {
    ctx.globalAlpha = 0.65 * (1 - born / 0.12);
    ctx.strokeStyle = skin.accent;
    ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(0, 0, half + 6, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  if (skin.shape === 'road') {
    const vert = type === SP.ROCKET_V;
    /* 左侧 3 条楼层短横线（不随道路旋转） */
    ctx.strokeStyle = 'rgba(255,248,225,0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(-half * 0.92, -half * 0.30 + i * half * 0.30);
      ctx.lineTo(-half * 0.62, -half * 0.30 + i * half * 0.30);
      ctx.stroke();
    }
    ctx.save();
    if (vert) ctx.rotate(Math.PI / 2);
    /* 道路带（白 8px）+ 金描边 2px，横贯方块，不遮餐品主体 */
    const grow = Math.min(1, born / 0.3);
    const L = half * (1.0 * grow + 0.15);
    ctx.fillStyle = skin.color;
    fillRR(-L, -4, L * 2, 8, 4);
    ctx.strokeStyle = skin.accent;
    ctx.lineWidth = 2;
    strokeRR(-L, -4, L * 2, 8, 4);
    /* 两端 7px 三角箭头（朝外，表示整行/列清空） */
    ctx.fillStyle = skin.color;
    [[1, 1], [-1, -1]].forEach(function (d) {
      const x0 = L * d[0];
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 - 7 * d[0], -7);
      ctx.lineTo(x0 - 7 * d[0], 7);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = skin.accent; ctx.lineWidth = 2; ctx.stroke();
    });
    ctx.restore();
  } else if (skin.shape === 'bag') {
    const B = half;
    /* 深蓝外卖袋（半透明，餐品仍可辨认） */
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = skin.color;
    fillRR(-B * 0.58, -B * 0.16, B * 1.16, B * 0.90, 10);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = skin.accent; ctx.lineWidth = 2;
    strokeRR(-B * 0.58, -B * 0.16, B * 1.16, B * 0.90, 10);
    /* 顶部双提手圆弧 */
    ctx.strokeStyle = '#F4E6C8'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-B * 0.24, -B * 0.16, B * 0.18, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(B * 0.24, -B * 0.16, B * 0.18, Math.PI, 0); ctx.stroke();
    /* 下半 5 条竖条纹（5 餐品色） */
    const stripe = ['#FF7043', '#FFD24A', '#FFE9C7', '#66D37E', '#FF5A5F'];
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = stripe[i];
      ctx.globalAlpha = 0.85;
      fillRR(-B * 0.46 + i * B * 0.195, B * 0.30, B * 0.13, B * 0.34, 3);
    }
    ctx.globalAlpha = 1;
    /* 右下 ×5 角标 */
    ctx.fillStyle = skin.badge;
    fillRR(B * 0.20, B * 0.50, B * 0.34, B * 0.24, 6);
    ctx.fillStyle = '#3A2600';
    ctx.font = 'bold ' + Math.round(B * 0.18) + 'px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('×5', B * 0.37, B * 0.62);
  } else {
    /* 扫楼：3×3 窗格点阵 + 底部门牌横线；随机 3–4 格亮（按坐标稳定 + 慢闪） */
    const gap = half * 0.34, sz = half * 0.20;
    const seed = (meta && meta.seed) || 7;
    for (let rr = 0; rr < 3; rr++) {
      for (let cc = 0; cc < 3; cc++) {
        const idx = rr * 3 + cc;
        const lit = ((seed + idx * 37) % 9) < 4;
        const pulse = 0.55 + 0.45 * Math.abs(Math.sin(S.elapsed * 1.6 + idx * 1.3));
        ctx.globalAlpha = lit ? pulse : 0.22;
        ctx.fillStyle = skin.accent;
        fillRR(-gap + cc * gap - sz / 2, -gap + rr * gap - sz / 2, sz, sz, 2);
      }
    }
    ctx.globalAlpha = 1;
    /* 底部门牌横线 */
    ctx.strokeStyle = 'rgba(255,248,225,0.75)';
    ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-half * 0.52, half * 0.74); ctx.lineTo(half * 0.52, half * 0.74);
    ctx.stroke();
  }
  ctx.restore();
}


/* ================= V1.1-2 六机制：逻辑 + 视觉 ================= */

/* 把 layers.cells.freeze 的三种写法归一为坐标数组：
 *   [[2,2],[4,4]] / [{r:2,c:2}] / { count:4 }（28 §3.1 定稿坐标表按数量截取） */
function lyCellCoords(v) {
  const out = [];
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (!x) continue;
      if (Array.isArray(x)) out.push([x[0] | 0, x[1] | 0]);
      else if (typeof x === 'object') out.push([x.r | 0, x.c | 0]);
    }
    return out;
  }
  if (v && typeof v === 'object') {
    if (Array.isArray(v.spots)) return lyCellCoords(v.spots);
    const n = Math.max(0, v.count | 0);
    for (let i = 0; i < n && i < LY_SPOT_FREEZE.length; i++) out.push(LY_SPOT_FREEZE[i].slice());
    return out;
  }
  return out;
}

/* 本关首现机制对应哪张说明卡（28 §5 触发时机：L11–L14 入场卡结束后；L15/L16 事件开始帧） */
function lyCardOf(layers) {
  if (!layers) return null;
  if (layers.event) {
    if (layers.event.blackout) return 'event_blackout';
    if (layers.event.rain) return 'event_rain';
  }
  if (layers.route) {
    if (layers.route.oneway) return 'route_oneway';
    if (layers.route.portal || layers.route.portals) return 'route_portal';
  }
  if (layers.cell) {
    if (layers.cell.freeze) return 'cell_freeze';
    if (layers.cell.chain) return 'cell_chain';
  }
  return null;
}

/* v0.98.30：重排/洗牌后按 layers 重布 cell 层标记（冻的是食材——洗牌后旧位置的罩必须清掉） */
function lyRebuildCells() {
  if (!LY.on) return;
  LY.cell = {}; LY.fixed = {};
  const CL = LY.layers && LY.layers.cell;
  if (CL) {
    const fr = lyCellCoords(CL.freeze);
    for (let i = 0; i < fr.length; i++) {
      const k = keyOf(fr[i][0], fr[i][1]);
      LY.cell[k] = { tag: 'freeze', hp: 2 }; LY.fixed[k] = true;
    }
    const ch = lyCellCoords(CL.chain);
    for (let i = 0; i < ch.length; i++) {
      const k = keyOf(ch[i][0], ch[i][1]);
      LY.cell[k] = { tag: 'chain', hp: 1 }; LY.fixed[k] = true;
    }
  }
  LY.hasFixed = Object.keys(LY.fixed).length > 0;
}

function lyInstall(layers) {
  LY.on = false; LY.layers = layers || null; LY.card = lyCardOf(layers);
  LY.cell = {}; LY.fixed = {}; LY.hasFixed = false;
  LY.oneway = null; LY.portals = []; LY.sel = -1; LY.ev = null;
  LY.fx = []; LY.t = 0; LY.warnT = 0; LY.blackFlash = 0; LY.rainA = 0; LY.rainFade = 0;
  LY.hits = { freeze: 0, chain: 0, portal: 0, blackAoe: 0, cloud: 0 };
  LY.stat = { blockOneway: 0, blockBlack: 0, chainBlock: 0, chainHit: 0, freezeBreak: 0, freezeClear: 0, unlock: 0, portal: 0, portalFail: 0, blackStart: 0, rainStart: 0, blackAoe: 0 };
  if (!layers) return;
  LY.on = true;
  const CL = layers.cell;
  if (CL) {
    const fr = lyCellCoords(CL.freeze);
    for (let i = 0; i < fr.length; i++) {
      const k = keyOf(fr[i][0], fr[i][1]);
      LY.cell[k] = { tag: 'freeze', hp: 2 };
      LY.fixed[k] = true;
    }
    const ch = lyCellCoords(CL.chain);
    for (let i = 0; i < ch.length; i++) {
      const k = keyOf(ch[i][0], ch[i][1]);
      LY.cell[k] = { tag: 'chain', hp: 1 };
      LY.fixed[k] = true;
    }
  }
  LY.hasFixed = Object.keys(LY.fixed).length > 0;
  if (layers.route) {
    if (layers.route.oneway) {
      const ow = layers.route.oneway;
      if (!ow || typeof ow !== 'object' || !Array.isArray(ow.path)) {
        throw new Error('ONEWAY_PATH: route.oneway 必须是 { path: [[r,c],...] }（旧形态已废弃）');
      }
      validOnewayPath(ow.path);
      LY.oneway = { path: ow.path.map(function (p) { return [p[0], p[1]]; }) };
    }
    const pt = layers.route.portal || layers.route.portals;
    if (Array.isArray(pt)) LY.portals = pt.slice();
  }
  if (layers.event) {
    const bo = layers.event.blackout, ra = layers.event.rain;
    if (bo) {
      LY.ev = { kind: 'blackout', at: Math.max(0, bo.at == null ? 20 : +bo.at), dur: Math.max(1, bo.dur == null ? 8 : +bo.dur),
        cells: Math.max(1, bo.cells == null ? 9 : +bo.cells), left: 0, fired: 0, next: 0, black: {}, cloud: {}, batch: 0 };
    } else if (ra) {
      LY.ev = { kind: 'rain', at: Math.max(0, ra.at == null ? 24 : +ra.at), dur: Math.max(1, ra.dur == null ? 12 : +ra.dur),
        cells: 6, left: 0, fired: 0, next: 0, black: {}, cloud: {}, batch: 0 };
    }
  }
}

function lyRecalcFixed() {
  LY.hasFixed = Object.keys(LY.fixed).length > 0;
}

/* 停电格：当前批次内 → 不可交换 */
/* v0.98.27（24 §3.5）：单行道路径校验 —— 长度>=3、四连通、不重复。非法抛错，不降级。 */
function validOnewayPath(path) {
  if (!Array.isArray(path) || path.length < 3) throw new Error('ONEWAY_PATH: 路径至少要 3 格');
  const seen = {};
  for (let i = 0; i < path.length; i++) {
    const c = path[i];
    if (!Array.isArray(c) || c.length !== 2 ||
        !Number.isInteger(c[0]) || !Number.isInteger(c[1])) {
      throw new Error('ONEWAY_PATH: 第 ' + i + ' 格不是 [r,c] 整数对');
    }
    if (c[0] < 0 || c[0] >= ROWS || c[1] < 0 || c[1] >= COLS) {
      throw new Error('ONEWAY_PATH: 第 ' + i + ' 格越界 (' + c[0] + ',' + c[1] + ')');
    }
    const k = c[0] + ',' + c[1];
    if (seen[k]) throw new Error('ONEWAY_PATH: 第 ' + i + ' 格重复 (' + k + ')');
    seen[k] = 1;
    if (i > 0) {
      const d = Math.abs(c[0] - path[i - 1][0]) + Math.abs(c[1] - path[i - 1][1]);
      if (d !== 1) throw new Error('ONEWAY_PATH: 第 ' + i + ' 格与前一格不四连通');
    }
  }
  return true;
}

/* 路径内索引（不在路径返回 -1） */
function lyPathIndex(r, c) {
  const p = LY.oneway && LY.oneway.path;
  if (!Array.isArray(p)) return -1;
  for (let i = 0; i < p.length; i++) if (p[i][0] === r && p[i][1] === c) return i;
  return -1;
}
function lyIsBlack(r, c) {
  return !!(LY.ev && LY.ev.kind === 'blackout' && LY.ev.left > 0 && LY.ev.black[keyOf(r, c)]);
}
function lyIsPortal(r, c) {
  const k = keyOf(r, c);
  for (let i = 0; i < LY.portals.length; i++) {
    const p = LY.portals[i];
    if (keyOf(p[0], p[1]) === k || keyOf(p[2], p[3]) === k) return true;
  }
  return false;
}
function lyPortalPair(r, c) {
  const k = keyOf(r, c);
  for (let i = 0; i < LY.portals.length; i++) {
    const p = LY.portals[i];
    if (keyOf(p[0], p[1]) === k) return { a: [p[0], p[1]], b: [p[2], p[3]] };
    if (keyOf(p[2], p[3]) === k) return { a: [p[2], p[3]], b: [p[0], p[1]] };
  }
  return null;
}

/* 交换前置门禁：单行道方向 / 停电格。返回 { ok, reason } */
function lySwapGate(r1, c1, r2, c2) {
  if (!LY.on) return { ok: true };
  if (lyIsBlack(r1, c1) || lyIsBlack(r2, c2)) { LY.stat.blockBlack++; return { ok: false, reason: 'blackout' }; }
  /* 28 §4.2③：链格自身不能被拖动交换（要消它的邻居解链）
     28 §4.1③：冷冻格本身可以交换 —— LY.cell 同时装着 freeze 与 chain，必须按 tag 分流 */
  const ky1 = LY.cell[keyOf(r1, c1)], ky2 = LY.cell[keyOf(r2, c2)];
  if ((ky1 && ky1.tag === 'chain') || (ky2 && ky2.tag === 'chain')) {
    const at = ky1 && ky1.tag === 'chain' ? [r1, c1] : [r2, c2];
    return { ok: false, reason: 'chain', at: at };
  }
  if (LY.oneway && Array.isArray(LY.oneway.path)) {
    const op = LY.oneway.path, last = op.length - 1;
    const i1 = lyPathIndex(r1, c1), i2 = lyPathIndex(r2, c2);
    let ok = true;
    if (i1 >= 0 && i2 >= 0) {
      ok = (i2 === i1 + 1);
    } else if (i1 >= 0) {
      /* v0.98.28：两端（入口 P[0] / 出口 P[last]）都双向；中间格仍禁出路径 */
      ok = (i1 === 0 || i1 === last);
    } else if (i2 >= 0) {
      ok = (i2 === 0 || i2 === last);
    }
    if (!ok) return { ok: false, reason: 'oneway' };
  }
  return { ok: true };
}

/* 被阻挡反馈（D5 ③：不能「点了没反应」）：单行道红脉冲 + 回弹；停电格红闪 + 图标抖 */
function lyBlockFx(reason, r, c) {
  if (reason === 'oneway') {
    LY.stat.blockOneway++;
    const op = (LY.oneway && LY.oneway.path) ? LY.oneway.path : [[r, c]];
    lyPushFx('onewayBlock', op.map(function (p) { return [p[0], p[1]]; }), 200);
    lyPushFx('cellRed', [[r, c]], 80);
    S.shake = Math.max(S.shake, 6);
    sfx('invalid');
    vibe('light');
    if (LY.stat.blockOneway <= 3) lyFloat('跟着箭头走', r, c, '#FF6B6B');
  } else if (reason === 'blackout') {
    LY.stat.blockBlack++;
    lyPushFx('blackBlock', [[r, c]], 240);
    sfx('invalid');
    if (LY.stat.blockBlack <= 3) lyFloat('这格没电', r, c, '#FFB4A2');
  } else if (reason === 'chain') {
    LY.stat.chainBlock++;
    lyPushFx('chainBlock', [[r, c]], 260);
    S.shake = Math.max(S.shake, 5);
    sfx('invalid');
    vibe('light');
    if (LY.stat.chainBlock <= 3) lyFloat('链锁住了', r, c, '#FF6B6B');
  }
}

function lyFloat(text, r, c, color, dy) {
  S.floats.push({
    x: BOARD_X + c * CELL + CELL / 2,
    y: BOARD_Y + r * CELL + CELL / 2 - 10 + (dy || 0),
    text: text, color: color || '#FFE082', t: 0, big: false,
  });
}

function lyPushFx(kind, cells, dur, meta) {
  LY.fx.push({ kind: kind, cells: cells || [], t: 0, dur: (dur || 300) / 1000, meta: meta || null });
}

/* 停电格 key → [r, c] 列表（供批次视觉使用） */
function lyBlackCells(map) {
  const out = [];
  for (const k in map) out.push([Math.floor(+k / COLS), +k % COLS]);
  return out;
}

/* ---- 传送门：点击 A 门 → 点击 B 门（28 §4.4） ---- */
function lyTapCell(r, c) {
  if (!LY.on || !LY.portals.length) return false;
  const pair = lyPortalPair(r, c);
  if (!pair) { LY.sel = -1; return false; }
  const k = keyOf(r, c);
  if (!pair) return false;
  if (LY.sel === k) { LY.sel = -1; return true; } /* 再点同一门 = 取消 */
  if (LY.sel >= 0) {
    const selRC = keyRC(LY.sel);
    const prev = lyPortalPair(selRC[0], selRC[1]);
    LY.sel = -1;
    if (prev && keyOf(prev.b[0], prev.b[1]) === k) { lyPortalSwap(prev.a, prev.b); return true; }
    if (prev && keyOf(prev.a[0], prev.a[1]) === k) { lyPortalSwap(prev.b, prev.a); return true; }
    LY.sel = k;
    return true;
  }
  LY.sel = k;
  sfx('swap');
  return true;
}

async function lyPortalSwap(a, b) {
  if (S.busy || S.phase !== 'playing') return;
  const gen = S.gen;
  S.busy = true;
  swapCells(a[0], a[1], b[0], b[1]);
  lyPushFx('portalSwap', [[a[0], a[1]], [b[0], b[1]]], 300);
  sfx('swap');
  S.shake = Math.max(S.shake, 4);
  await sleep(300);
  if (gen !== S.gen) { S.busy = false; return; }
  if (findMatches().length === 0) {
    /* 失败：回弹 + 两门暗 + 飘字（不扣步） */
    swapCells(a[0], a[1], b[0], b[1]);
    LY.stat.portalFail++;
    lyPushFx('portalFail', [[a[0], a[1]], [b[0], b[1]]], 300);
    sfx('invalid');
    if (LY.stat.portalFail <= 3) lyFloat('没凑成', a[0], a[1], '#FFB4A2');
    await sleep(170);
    if (gen === S.gen) S.busy = false;
    return;
  }
  LY.stat.portal++;
  LY.hits.portal++;
  S.moves = Math.max(0, S.moves - 1);
  sfxReset();
  await resolve({ from: [a[0], a[1]], to: [b[0], b[1]] }, false);
  if (gen === S.gen) S.busy = false;
}

/* ---- 消除拦截（冷冻破冰 / 锁链解链）----
 * 在 resolve 里、视觉播出之前调用：把「本帧不清」的格摘出 clearSet 并返回 keep，
 * 保证 vis.sTarget=0 与 FX.burst 不会误伤仍要留存的格。原地改 clearSet / groups。 */
function lyBeforeClear(clearSet, groups) {
  const keep = {};
  if (!LY.on || !clearSet || clearSet.size === 0) return keep;

  /* 事件层反制（28 §4.5/§4.6 可操作空间）：AOE 清到停电格 −0.5s、雨云格 −1.5s */
  if (LY.ev && LY.ev.left > 0) {
    clearSet.forEach(function (k) {
      if (LY.ev.kind === 'blackout' && LY.ev.black[k]) {
        LY.hits.blackAoe++;
        LY.stat.blackAoe++;
        delete LY.ev.black[k];
        LY.ev.left = Math.max(0, LY.ev.left - 0.5);
        lyPushFx('blackAoe', [keyRC(k)], 300);
        lyFloat('-0.5s', keyRC(k)[0], keyRC(k)[1], '#FFD24A');
      } else if (LY.ev.kind === 'rain' && LY.ev.cloud[k]) {
        LY.hits.cloud++;
        delete LY.ev.cloud[k];
        LY.ev.left = Math.max(0, LY.ev.left - 1.5);
        LY.rainFade = 0.6;
        lyPushFx('cloudClear', [keyRC(k)], 420);
        lyFloat('雨小了 -1.5s', keyRC(k)[0], keyRC(k)[1], '#9FE3FF');
      }
    });
  }

  let touched = false;
  clearSet.forEach(function (k) {
    const st = LY.cell[k];
    if (!st) return;
    touched = true;
    const rc = keyRC(k);
    if (st.tag === 'freeze') {
      if (st.hp > 1) {
        st.hp--;
        keep[k] = true;
        LY.stat.freezeBreak++;
        LY.hits.freeze++;
        lyPushFx('freezeBreak', [[rc[0], rc[1]]], 380);
        sfx('ice');
        if (LY.stat.freezeBreak <= 3) lyFloat('还要再消一次', rc[0], rc[1], '#BFE9FF');
        else lyFloat('冰裂了', rc[0], rc[1], '#BFE9FF');
      } else {
        delete LY.cell[k];
        delete LY.fixed[k];
        lyRecalcFixed();
        LY.stat.freezeClear++;
        LY.hits.freeze++;
        lyPushFx('freezeClear', [[rc[0], rc[1]]], 380);
        S.shake = Math.max(S.shake, 4);
      }
    } else if (st.tag === 'chain') {
      /* 相邻普通格本帧被清 → 解链；当帧链格自身仍不清（下一轮才能消） */
      let adj = false;
      const nb = [[rc[0] - 1, rc[1]], [rc[0] + 1, rc[1]], [rc[0], rc[1] - 1], [rc[0], rc[1] + 1]];
      for (let i = 0; i < nb.length; i++) {
        const r = nb[i][0], c = nb[i][1];
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
        const nk = keyOf(r, c);
        if (clearSet.has(nk) && !LY.cell[nk]) { adj = true; break; }
      }
      keep[k] = true;
      if (adj) {
        delete LY.cell[k];
        delete LY.fixed[k];
        lyRecalcFixed();
        LY.stat.unlock++;
        LY.hits.chain++;
        lyPushFx('chainBreak', [[rc[0], rc[1]]], 240);
        lyFloat('链断了', rc[0], rc[1], '#C8CED8');
        sfx('chain');
      } else {
        LY.stat.chainHit++;
        lyPushFx('chainBlock', [[rc[0], rc[1]]], 260);
        sfx('invalid');
        if (LY.stat.chainHit <= 2) lyFloat('先消旁边', rc[0], rc[1], '#FF6B6B');
      }
    }
  });
  /* 第二遍（28 §4.2②）：链格自身没被本轮匹配，但 4 邻有"本帧确实会被清除的普通格" → 解链。
   * 第一遍只处理「链格自己出现在 clearSet」的情形；玩家消旁边一格同样是有效解链手段。 */
  if (LY.hasFixed) {
    const cks = Object.keys(LY.cell);
    for (let ci = 0; ci < cks.length; ci++) {
      const ck = Number(cks[ci]);
      const st2 = LY.cell[ck];
      if (!st2 || st2.tag !== 'chain' || keep[ck]) continue;
      const rc2 = keyRC(ck);
      const nb2 = [[rc2[0] - 1, rc2[1]], [rc2[0] + 1, rc2[1]], [rc2[0], rc2[1] - 1], [rc2[0], rc2[1] + 1]];
      let adj2 = false;
      for (let ni = 0; ni < nb2.length; ni++) {
        const r2 = nb2[ni][0], c2 = nb2[ni][1];
        if (r2 < 0 || r2 >= ROWS || c2 < 0 || c2 >= COLS) continue;
        const nk2 = keyOf(r2, c2);
        if (clearSet.has(nk2) && !LY.cell[nk2] && !keep[nk2]) { adj2 = true; break; }
      }
      if (adj2) {
        delete LY.cell[ck];
        delete LY.fixed[ck];
        lyRecalcFixed();
        LY.stat.unlock++;
        LY.hits.chain++;
        lyPushFx('chainBreak', [[rc2[0], rc2[1]]], 240);
        lyFloat('链断了', rc2[0], rc2[1], '#C8CED8');
        sfx('chain');
      }
    }
  }
  if (touched) {
    for (const sk in keep) clearSet.delete(Number(sk));
    if (groups && groups.length) {
      for (let i = groups.length - 1; i >= 0; i--) {
        const g = groups[i];
        if (g && g.anchor != null && (keep[g.anchor] || keep[String(g.anchor)])) groups.splice(i, 1);
      }
    }
  }
  return keep;
}

/* ---- 塌陷：固定格把列切成若干段（28 §3.1：破冰前该列被切两段）---- */
function lyDropFill() {
  const g = S.grid, v = S.vis, fixed = LY.fixed;
  for (let c = 0; c < COLS; c++) {
    let seg = 0;
    for (let r = 0; r <= ROWS; r++) {
      const isFix = r < ROWS && fixed[keyOf(r, c)];
      if (!isFix && r !== ROWS) continue;
      let write = r - 1;
      for (let rr = r - 1; rr >= seg; rr--) {
        if (g[rr][c] === -1) continue;
        if (write !== rr) {
          g[write][c] = g[rr][c];
          g[rr][c] = -1;
          v[write][c] = v[rr][c];
          v[rr][c] = { dx: 0, dy: 0, s: 1, sTarget: 1 };
          v[write][c].dy = (rr - write) * CELL;
          /* v0.98.30：标记随食材下落 */
          const kw = keyOf(write, c), kr = keyOf(rr, c);
          if (LY.cell[kr]) { LY.cell[kw] = LY.cell[kr]; delete LY.cell[kr]; }
          if (LY.fixed[kr]) { LY.fixed[kw] = LY.fixed[kr]; delete LY.fixed[kr]; }
          if (S.sp && S.sp[rr]) {
            S.sp[write][c] = S.sp[rr][c]; S.sp[rr][c] = SP.NONE;
            S.spMeta[write][c] = S.spMeta[rr][c]; S.spMeta[rr][c] = null;
          }
        }
        write--;
      }
      for (let rr = write; rr >= seg; rr--) {
        if (fixed[keyOf(rr, c)]) continue;
        g[rr][c] = randPoolType();
        delete LY.cell[keyOf(rr, c)]; delete LY.fixed[keyOf(rr, c)]; /* v0.98.30：新食材不继承冻结 */
        v[rr][c] = { dx: 0, dy: -(rr + 1) * CELL, s: 1, sTarget: 1 };
        if (S.sp) { S.sp[rr][c] = SP.NONE; S.spMeta[rr][c] = null; }
      }
      seg = r + 1;
    }
  }
}

/* ---- 事件推进（停电 / 暴雨）---- */
function lyBlackBatch(quiet) {
  const ev = LY.ev;
  if (!ev) return;
  const oldCells = lyBlackCells(ev.black);
  const pool = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const k = keyOf(r, c);
      if (LY.fixed[k] && LY.cell[k]) continue;   /* 固定格不压暗（避免双重不可消） */
      if (lyIsPortal(r, c)) continue;
      if (ev.black[k]) continue;
      pool.push([r, c]);
    }
  }
  /* 洗牌后取前 N 格（同一批内不重复） */
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
  }
  ev.black = {};
  const n = Math.min(ev.cells, pool.length);
  for (let i = 0; i < n; i++) ev.black[keyOf(pool[i][0], pool[i][1])] = true;
  ev.batch++;
  if (!quiet) lyPushFx('blackBatch', pool.slice(0, n), 520, { old: oldCells });
}

function lyRainCloud() {
  const ev = LY.ev;
  if (!ev) return;
  const cnt = Object.keys(ev.cloud).length;
  if (cnt >= 6) return;
  const pool = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const k = keyOf(r, c);
      if (ev.cloud[k]) continue;
      if (LY.fixed[k] && LY.cell[k]) continue; /* 28 §3.6：雨云不落冷冻格 */
      pool.push([r, c]);
    }
  }
  if (!pool.length) return;
  const p = pool[randInt(pool.length)];
  ev.cloud[keyOf(p[0], p[1])] = true;
  lyPushFx('cloudIn', [[p[0], p[1]]], 240);
}

function lyTick(dt) {
  if (!LY.on) return;
  LY.t += dt * 1000;
  for (let i = LY.fx.length - 1; i >= 0; i--) {
    LY.fx[i].t += dt;
    if (LY.fx[i].t >= LY.fx[i].dur) LY.fx.splice(i, 1);
  }
  if (LY.blackFlash > 0) LY.blackFlash = Math.max(0, LY.blackFlash - dt);
  if (LY.rainFade > 0) LY.rainFade = Math.max(0, LY.rainFade - dt);
  const ev = LY.ev;
  if (!ev) { LY.rainA = 0; return; }
  /* 开始前 2s 预警（停电专属，28 §4.5②） */
  if (ev.kind === 'blackout' && !ev.fired && !ev.warned && S.elapsed >= ev.at - 2) {
    ev.warned = true;
    LY.warnT = 2.0;
    sfx('warn');
    toast('线路不稳 2s', '#FFB4A2');
  }
  if (ev.warnT > 0) ev.warnT = Math.max(0, ev.warnT - dt);
  if (!ev.fired && S.elapsed >= ev.at) {
    ev.fired = 1;
    ev.left = ev.dur;
    ev.next = 2; /* v0.98.5：首派后隔 2s 再换批（写 0 会在同一帧再派一批 → 两批 18 格叠画） */
    if (ev.kind === 'blackout') {
      LY.stat.blackStart++;
      LY.blackFlash = 0.4;
      lyBlackBatch(true);                              /* 首批 9 格（不另推 blackBatch） */
      lyPushFx('blackStart', lyBlackCells(ev.black), 520);
      sfx('breaker');
      openCard('event_blackout'); /* 28 §5：首次停电开始那一帧 */
    } else {
      LY.stat.rainStart++;
      LY.rainA = 0;
      lyPushFx('rainStart', [], 400);
      sfx('rain');
      openCard('event_rain');
    }
  }
  if (!ev.fired) { LY.rainA = 0; return; }
  if (ev.left <= 0) {
    if (ev.kind === 'rain') LY.rainA = Math.max(0, LY.rainA - dt * 2.5);
    return;
  }
  const wasLeft = ev.left;
  ev.left = Math.max(0, ev.left - dt);
  if (wasLeft > 0 && ev.left <= 0) {
    /* 结束 */
    const endCells = ev.kind === 'blackout' ? lyBlackCells(ev.black) : [];
    ev.black = {}; ev.cloud = {};
    lyPushFx(ev.kind === 'blackout' ? 'blackEnd' : 'rainEnd', endCells, 520);
    if (ev.kind === 'blackout') { toast('来电了', '#FFD24A'); sfx('power'); }
    else { toast('雨停了', '#9FE3FF'); sfx('clear'); }
  }
  if (ev.left <= 0) return;
  if (ev.kind === 'blackout') {
    ev.next -= dt;
    if (ev.next <= 0) { ev.next = 2; lyBlackBatch(); }
  } else {
    ev.next -= dt;
    if (ev.next <= 0) { ev.next = 3; lyRainCloud(); }
    /* 雨帘/雾渐入（400ms） */
    LY.rainA = Math.min(1, LY.rainA + dt * 2.5);
  }
}

/* ==== 视觉：状态层（画在格子里）==== */
function lyTileX(c) { return BOARD_X + c * CELL; }
function lyTileY(r) { return BOARD_Y + r * CELL; }

/* 传送门门洞：画在餐品之下（底衬），选择高亮画在餐品之上 */
function lyDrawUnder(r, c, x, y) {
  if (!LY.on || !lyIsPortal(r, c)) return;
  const cx = x + CELL / 2, cy = y + CELL / 2;
  const R = CELL * 0.30;
  ctx.save();
  ctx.globalAlpha = 0.9;
  const g = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
  g.addColorStop(0, '#10162A');
  g.addColorStop(0.72, '#2A2050');
  g.addColorStop(1, 'rgba(124,77,255,0.85)');
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
  /* 外圈渐变环（2s 一圈） */
  const a0 = (LY.t / 2000) * Math.PI * 2;
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#7C4DFF';
  ctx.beginPath(); ctx.arc(cx, cy, R, a0, a0 + Math.PI * 0.9); ctx.stroke();
  ctx.strokeStyle = '#40E0D0';
  ctx.beginPath(); ctx.arc(cx, cy, R, a0 + Math.PI, a0 + Math.PI * 1.9); ctx.stroke();
  /* 内旋涡 2 圈 */
  const sw = (LY.t / 1000) * (Math.PI / 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(64,224,208,0.55)';
  for (let i = 0; i < 2; i++) {
    ctx.beginPath();
    ctx.arc(cx, cy, R * (0.42 + i * 0.16), sw + i * Math.PI, sw + i * Math.PI + Math.PI * 1.15);
    ctx.stroke();
  }
  /* 3 颗吸入微粒：沿半径向内收（1.6s 一轮，相位错开） */
  ctx.fillStyle = '#B9F6FF';
  for (let i = 0; i < 3; i++) {
    const ph = ((LY.t / 1600) + i / 3) % 1;
    const ang = i * Math.PI * 2 / 3 + LY.t / 900;
    const rr = R * (1.15 - ph * 0.8);
    ctx.globalAlpha = 0.35 + 0.5 * ph;
    ctx.beginPath(); ctx.arc(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  /* 四角小三角：指向门心的方向提示（2s 呼吸） */
  const triA = 0.35 + 0.25 * Math.sin(LY.t / 500 * Math.PI * 2);
  ctx.fillStyle = 'rgba(160,120,255,' + triA.toFixed(3) + ')';
  const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (let i = 0; i < 4; i++) {
    const dx = corners[i][0], dy = corners[i][1];
    const px = cx + dx * R * 1.18, py = cy + dy * R * 1.18;
    ctx.beginPath();
    ctx.moveTo(px - dx * 6, py - dy * 6);
    ctx.lineTo(px - dx * 6 - dy * 5, py - dy * 6 + dx * 5);
    ctx.lineTo(px - dx * 6 + dy * 5, py - dy * 6 - dx * 5);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

/* 冷冻冰壳 / 锁链 / 停电暗罩 / 雨云：画在餐品之上 */
function lyDrawOver(r, c, x, y) {
  if (!LY.on) return;
  const k = keyOf(r, c);
  const st = LY.cell[k];
  if (st && st.tag === 'freeze') drawLayerFreeze(r, c, x, y, st);
  if (st && st.tag === 'chain') drawLayerChain(r, c, x, y, st);
  if (lyIsBlack(r, c)) drawLayerBlackout(r, c, x, y);
  if (LY.ev && LY.ev.kind === 'rain' && LY.ev.cloud[k]) drawLayerRain(r, c, x, y);
  /* 传送门选中高亮（画在餐品上，指示"已选 A 门"） */
  if (LY.sel === k) {
    ctx.save();
    ctx.strokeStyle = '#40E0D0';
    ctx.lineWidth = 5;
    ctx.setLineDash([10, 6]);
    ctx.lineDashOffset = -(LY.t / 60) % 16;
    const R = CELL * 0.30;
    ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, R + 5, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

/* D5 钩子：冷冻 —— 冰壳 + 雪花角标；剩 1 次裂成 4 块 + 虚线 + 角标闪 */
function drawLayerFreeze(r, c, x, y, st) {
  const x0 = x + 6, y0 = y + 6, SZ = CELL - 12;
  const last = st.hp <= 1;
  ctx.save();
  if (!last) {
    fillRR(x0, y0, SZ, SZ, 16, 'rgba(180,225,255,0.38)');
    strokeRR(x0 + 1, y0 + 1, SZ - 2, SZ - 2, 15, '#9FE3FF', 2);
    /* 冰面斜高光 */
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#E8F7FF';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0 + 22, y0 + SZ - 26); ctx.lineTo(x0 + SZ - 30, y0 + 22); ctx.stroke();
    ctx.globalAlpha = 1;
  } else {
    /* 4 块 + 1px 暗缝，整体 alpha 0.22 */
    const gap = 2, w2 = (SZ - gap * 3) / 2;
    ctx.globalAlpha = 0.22;
    fillRR(x0, y0, w2, w2, 8, 'rgba(180,225,255,0.9)');
    fillRR(x0 + w2 + gap, y0, w2, w2, 8, 'rgba(180,225,255,0.9)');
    fillRR(x0, y0 + w2 + gap, w2, w2, 8, 'rgba(180,225,255,0.9)');
    fillRR(x0 + w2 + gap, y0 + w2 + gap, w2, w2, 8, 'rgba(180,225,255,0.9)');
    ctx.globalAlpha = 1;
    ctx.setLineDash([6, 4]);
    strokeRR(x0 + 1, y0 + 1, SZ - 2, SZ - 2, 15, 'rgba(159,227,255,0.85)', 2);
    ctx.setLineDash([]);
  }
  /* 右上角雪花 24×24：白→淡蓝，6°/s 自转；剩 1 次时 0.5Hz 闪 */
  const cx = x + CELL - 30, cy = y + 30;
  ctx.globalAlpha = last ? (0.55 + 0.45 * Math.abs(Math.sin(LY.t / 2000 * Math.PI))) : 0.92;
  ctx.translate(cx, cy);
  ctx.rotate((LY.t / 1000) * (Math.PI / 30));
  ctx.strokeStyle = last ? '#BFE9FF' : '#FFFFFF';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0); ctx.lineTo(0, -11);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-3.5, -7.5); ctx.lineTo(0, -11); ctx.lineTo(3.5, -7.5);
    ctx.stroke();
    ctx.rotate(Math.PI / 3);
  }
  ctx.restore();
  /* 真破冰（第二次消除）：12 颗碎冰 120ms 蓝白爆点 */
  lyFxOn(r, c, 'freezeClear', function (t) {
    const p = Math.min(1, t / 0.12);
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.9;
    fillRR(x + 6, y + 6, CELL - 12, CELL - 12, 16, 'rgba(255,255,255,0.75)');
    ctx.fillStyle = '#DFF6FF';
    for (let i = 0; i < 12; i++) {
      const ang = i * Math.PI / 6 + 0.3;
      const d = (10 + (i % 4) * 8) * (0.4 + p);
      ctx.fillRect(x + CELL / 2 + Math.cos(ang) * d - 3, y + CELL / 2 + Math.sin(ang) * d - 3, 6, 6);
    }
    ctx.restore();
  });
  /* 触发波：白闪 → 碎块外弹 + 白雾 */
  lyFxOn(r, c, 'freezeBreak', function (t) {
    ctx.save();
    if (t < 0.25) {
      ctx.globalAlpha = 1 - t / 0.25;
      fillRR(x0, y0, SZ, SZ, 16, '#FFFFFF');
    } else {
      const p = Math.min(1, (t - 0.25) / 0.55);
      /* 破冰后仍剩 1 次：0.25 倍「锁」图标淡入，提示还没真破 */
      ctx.globalAlpha = 0.25 * p;
      const lx = x + CELL / 2, ly2 = y + CELL / 2;
      ctx.strokeStyle = '#BFE9FF';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(lx, ly2 - 6, 5, Math.PI * 0.15, Math.PI * 0.85, true); ctx.stroke();
      fillRR(lx - 8, ly2 - 4, 16, 13, 3, 'rgba(191,233,255,0.55)');
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.fillStyle = '#DFF6FF';
      for (let i = 0; i < 4; i++) {
        const ang = Math.PI / 4 + i * Math.PI / 2;
        const dx = Math.cos(ang) * 12 * p, dy = Math.sin(ang) * 12 * p;
        ctx.fillRect(x + CELL / 2 + dx - 7, y + CELL / 2 + dy - 7, 14, 14);
      }
      ctx.globalAlpha = (1 - p) * 0.30;
      ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2, CELL * 0.4 * (0.6 + p * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = '#FFFFFF'; ctx.fill();
    }
    ctx.restore();
  });
}

/* D5 钩子：锁链 —— 双 45° 链环 + 中心锁扣；未解链时轻微抖 */
function drawLayerChain(r, c, x, y, st) {
  const cx = x + CELL / 2, cy = y + CELL / 2;
  const jit = Math.sin(LY.t / 1000 * Math.PI * 0.6 + r + c) * 1.0;
  ctx.save();
  ctx.translate(jit, 0);
  /* 两条对角链：每条 5 个环、环径 18px（28 §4.2「每条 5 环、环径 18px」） */
  ctx.globalAlpha = 0.60;
  ctx.strokeStyle = '#8A8F98';
  ctx.lineWidth = 4;
  const ax1 = x + 16, ay1 = y + 16, ax2 = x + CELL - 16, ay2 = y + CELL - 16;
  for (let k = 0; k < 5; k++) {
    const t = (k + 0.5) / 5;
    ctx.beginPath(); ctx.arc(ax1 + (ax2 - ax1) * t, ay1 + (ay2 - ay1) * t, 9, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(ax1 + (ax2 - ax1) * (1 - t), ay1 + (ay2 - ay1) * t, 9, 0, Math.PI * 2); ctx.stroke();
  }
  /* 高光（1.2s 流过一次，用相位错开表示"活链"） */
  const ph = ((LY.t / 1200) + (r * 0.3 + c * 0.17)) % 1;
  ctx.globalAlpha = 0.55 * (1 - Math.abs(ph - 0.5) * 2);
  ctx.strokeStyle = '#C8CED8';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x + 16, y + 16); ctx.lineTo(x + CELL - 16, y + CELL - 16); ctx.stroke();
  ctx.globalAlpha = 1;
  /* 中心锁扣环（细环 + 半透明内芯，不糊住餐品） */
  ctx.globalAlpha = 0.78;
  ctx.beginPath(); ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.lineWidth = 4; ctx.strokeStyle = '#5C636E'; ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(10,14,22,0.30)';
  ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  /* 解链波：碎片外飞 + 火星 */
  lyFxOn(r, c, 'chainBreak', function (t) {
    const p = Math.min(1, t / 0.24);
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.strokeStyle = '#C8CED8';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI / 2 + 0.4;
      const d = 6 + 18 * p;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d);
      ctx.lineTo(cx + Math.cos(ang) * (d + 6), cy + Math.sin(ang) * (d + 6));
      ctx.stroke();
    }
    ctx.fillStyle = '#FFD24A';
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI / 2 + 0.9;
      const d = 8 + 20 * p;
      ctx.fillRect(cx + Math.cos(ang) * d - 1.5, cy + Math.sin(ang) * d - 1.5, 3, 3);
    }
    ctx.restore();
  });
  /* 自身被匹配（无相邻清除）：红闪 + 抖 */
  lyFxOn(r, c, 'chainBlock', function (t) {
    const p = Math.min(1, t / 0.26);
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.35;
    fillRR(x + 6, y + 6, CELL - 12, CELL - 12, 16, '#FF6B6B');
    ctx.restore();
  });
}

/* D5 钩子：停电 —— 压暗 40% + 45° 红斜纹 + 闪电带叉图标 */
function drawLayerBlackout(r, c, x, y) {
  ctx.save();
  fillRR(x + 5, y + 5, CELL - 10, CELL - 10, 14, 'rgba(0,0,0,0.45)');
  if (!REDUCE_FX) {
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#E5484D';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.rect(x, y, CELL, CELL); ctx.clip(); /* v0.98.5：斜纹不许溢出邻格 */
    for (let i = 0; i <= CELL * 2; i += 8) {
      ctx.moveTo(x + i, y);
      ctx.lineTo(x + i - CELL, y + CELL);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  /* 闪电带叉 16×16，0.8Hz 呼吸 */
  const cx = x + CELL / 2, cy = y + CELL / 2;
  ctx.globalAlpha = 0.55 + 0.30 * Math.abs(Math.sin(LY.t / 1250 * Math.PI));
  ctx.strokeStyle = '#FFB4A2';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - 3, cy - 12); ctx.lineTo(cx + 3, cy - 2); ctx.lineTo(cx - 3, cy - 2); ctx.lineTo(cx + 3, cy + 10);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 9, cy - 9); ctx.lineTo(cx + 9, cy + 9);
  ctx.moveTo(cx + 9, cy - 9); ctx.lineTo(cx - 9, cy + 9);
  ctx.stroke();
  ctx.restore();
  /* 被阻挡：红闪 + 图标抖 */
  lyFxOn(r, c, 'blackBlock', function (t) {
    const p = Math.min(1, t / 0.24);
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.45;
    fillRR(x + 5, y + 5, CELL - 10, CELL - 10, 14, '#E5484D');
    ctx.restore();
  });
  /* AOE 清到：白闪 + 金边 */
  lyFxOn(r, c, 'blackAoe', function (t) {
    const p = Math.min(1, t / 0.3);
    ctx.save();
    ctx.globalAlpha = 1 - p;
    fillRR(x + 5, y + 5, CELL - 10, CELL - 10, 14, 'rgba(255,255,255,0.7)');
    strokeRR(x + 7, y + 7, CELL - 14, CELL - 14, 12, '#FFD24A', 3);
    ctx.restore();
  });
}

/* D5 钩子：雨云格 —— 3 个云斑 + 2 颗雨滴 */
function drawLayerRain(r, c, x, y) {
  const cx = x + CELL / 2, cy = y + CELL / 2;
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = '#5C7CFA';
  const bob = Math.sin(LY.t / 800 + r + c) * 2;
  ctx.beginPath(); ctx.arc(cx - 18, cy - 10 + bob, 20, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 4, cy - 18 + bob, 24, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cx + 24, cy - 6 + bob, 16, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  /* 2 颗雨滴（1.2s 循环） */
  ctx.strokeStyle = 'rgba(180,220,255,0.9)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 2; i++) {
    const ph = ((LY.t / 1200) + i * 0.5) % 1;
    const dy = -20 + ph * 46;
    const dx = cx - 8 + i * 16 + ph * 4;
    ctx.beginPath(); ctx.moveTo(dx, cy + dy); ctx.lineTo(dx - 2, cy + dy + 10); ctx.stroke();
  }
  ctx.restore();
  /* 云散波 */
  lyFxOn(r, c, 'cloudClear', function (t) {
    const p = Math.min(1, t / 0.42);
    ctx.save();
    ctx.globalAlpha = 1 - p;
    ctx.fillStyle = '#BFD8FF';
    for (let i = 0; i < 10; i++) {
      const ang = i / 10 * Math.PI * 2;
      const d = 10 + 34 * p;
      ctx.beginPath(); ctx.arc(cx + Math.cos(ang) * d, cy + Math.sin(ang) * d, 3.5 * (1 - p) + 1, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  });
}

/* D5 钩子：单行道（局部路径，v0.98.27 / 24 §3.5）
 * 只画路径格：折线 2px 金 + 每格箭头指向下一格 + 拐角金圆点 + 末格出口符号。非路径格不画。 */
function drawLayerOneway() {
  const op = LY.oneway && LY.oneway.path;
  if (!LY.on || !Array.isArray(op)) return;
  const cx = [], cy = [];
  for (let i = 0; i < op.length; i++) {
    cx.push(lyTileX(op[i][1]) + CELL / 2);
    cy.push(lyTileY(op[i][0]) + CELL / 2);
  }
  ctx.save();
  ctx.globalAlpha = 0.8;            /* v0.98.28：线让位给箭头 */
  ctx.strokeStyle = '#FFC107';
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(cx[0], cy[0]);
  for (let i = 1; i < op.length; i++) ctx.lineTo(cx[i], cy[i]);
  ctx.stroke();
  for (let i = 0; i < op.length; i++) {
    const x = cx[i], y = cy[i];
    if (i === op.length - 1) {
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = '#FFD24A';
      ctx.beginPath();
      ctx.moveTo(x - 8, y - 5); ctx.lineTo(x - 8, y + 5); ctx.lineTo(x + 1, y);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = '#FFC107'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x + 3, y - 8); ctx.lineTo(x + 3, y + 8); ctx.stroke();
      continue;
    }
    const ang = Math.atan2(cy[i + 1] - y, cx[i + 1] - x);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    /* v0.98.28：箭头 16×16、#FFD24A、alpha 0.9、1px 深色描边 */
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#FFD24A';
    ctx.strokeStyle = 'rgba(26,18,8,0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(9, 0); ctx.lineTo(-6, -7); ctx.lineTo(-6, 7);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    if (i > 0) {
      const a1v = Math.atan2(y - cy[i - 1], x - cx[i - 1]);
      const a2v = Math.atan2(cy[i + 1] - y, cx[i + 1] - x);
      if (Math.abs(a1v - a2v) > 0.01) {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#FFC107';
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.restore();
  /* 反向拖动：整条路径红脉冲 200ms */
  for (let i = 0; i < LY.fx.length; i++) {
    const f = LY.fx[i];
    if (f.kind !== 'onewayBlock') continue;
    const p = Math.min(1, f.t / f.dur);
    ctx.save();
    ctx.globalAlpha = (1 - p) * 0.8;
    ctx.strokeStyle = '#FF6B6B';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let j = 0; j < f.cells.length; j++) {
      const x2 = lyTileX(f.cells[j][1]) + CELL / 2;
      const y2 = lyTileY(f.cells[j][0]) + CELL / 2;
      if (j === 0) ctx.moveTo(x2, y2); else ctx.lineTo(x2, y2);
    }
    ctx.stroke();
    ctx.restore();
  }
  /* 合法交换：路径内两格金箭头亮 120ms */
  for (let i = 0; i < LY.fx.length; i++) {
    const f = LY.fx[i];
    if (f.kind !== 'onewayOk') continue;
    const p = Math.min(1, f.t / f.dur);
    for (let j = 0; j < f.cells.length; j++) {
      const x3 = lyTileX(f.cells[j][1]) + CELL / 2;
      const y3 = lyTileY(f.cells[j][0]) + CELL / 2;
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.strokeStyle = '#FFD24A';
      ctx.lineWidth = 4;
      const off = p * 26;
      ctx.beginPath();
      ctx.moveTo(x3 - 10 + off, y3 - 10 + off);
      ctx.lineTo(x3 + 8 + off, y3 + 8 + off);
      ctx.stroke();
      ctx.restore();
    }
  }
}

/* D5 钩子：传送门（棋盘级）—— 两门之间极淡虚线只在前 2.5s 显示 */
function drawLayerPortal() {
  if (!LY.on || !LY.portals.length) return;
  if (S.elapsed > 2.5) return;
  for (let i = 0; i < LY.portals.length; i++) {
    const p = LY.portals[i];
    const x1 = lyTileX(p[1]) + CELL / 2, y1 = lyTileY(p[0]) + CELL / 2;
    const x2 = lyTileX(p[3]) + CELL / 2, y2 = lyTileY(p[2]) + CELL / 2;
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = '#7C4DFF';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

/* D5 钩子：暴雨（棋盘级）—— 雨帘 60 条 + 四周雾化；reduceFx 只留压暗 + 云标记 */
function drawLayerRainScreen() {
  if (!LY.on || !LY.ev || LY.ev.kind !== 'rain' || LY.rainA <= 0.01) return;
  const a = LY.rainA;
  ctx.save();
  /* 四周雾化：中心 5×5 清晰，边缘 alpha 0.55→0.15（径向渐变，不用 filter） */
  const cx = BOARD_X + BOARD_W / 2, cy = BOARD_Y + BOARD_H / 2;
  const fog = REDUCE_FX ? 0.15 : 0.55;
  const g = ctx.createRadialGradient(cx, cy, CELL * 2.2, cx, cy, BOARD_W * 0.78);
  g.addColorStop(0, 'rgba(20,30,60,0)');
  g.addColorStop(1, 'rgba(20,30,60,' + (fog * a).toFixed(3) + ')');
  ctx.fillStyle = g;
  ctx.fillRect(BOARD_X - 10, BOARD_Y - 10, BOARD_W + 20, BOARD_H + 20);
  if (!REDUCE_FX) {
    /* 雨帘 60 条：1px 斜线，右上→左下，900px/s，确定性相位 */
    ctx.strokeStyle = 'rgba(200,220,255,' + (0.18 * a).toFixed(3) + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 60; i++) {
      const seed = i * 37.13;
      const px = BOARD_X + ((seed * 7.7) % (BOARD_W + 120)) - 60;
      const travel = ((LY.t / 1000) * 900 + seed * 13) % (BOARD_H + 160);
      const py = BOARD_Y - 80 + travel;
      ctx.moveTo(px, py);
      ctx.lineTo(px - 34, py + 46);
    }
    ctx.stroke();
  }
  /* 右上角「雨」icon + 剩余时间环（28 §4.6「右侧倒计时环」） */
  const ix = BOARD_X + BOARD_W + 34, iy = BOARD_Y + 44;
  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = '#9FE3FF';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(ix, iy, 22, 0, Math.PI * 2); ctx.stroke();
  const ratio = clamp(LY.ev.left / LY.ev.dur, 0, 1);
  ctx.strokeStyle = '#40A0FF';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(ix, iy, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio); ctx.stroke();
  ctx.fillStyle = '#B9F6FF';
  for (let i = 0; i < 3; i++) {
    const dy = -6 + i * 7;
    ctx.beginPath();
    ctx.moveTo(ix - 7 + i * 2, iy + dy);
    ctx.lineTo(ix - 3 + i * 2, iy + dy + 6);
    ctx.lineTo(ix + 1 + i * 2, iy + dy);
    ctx.strokeStyle = '#B9F6FF';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

function lyDrawOverlay() {
  if (!LY.on) return;
  drawLayerOneway();
  drawLayerPortal();
  drawLayerRainScreen();
  /* 停电：棋盘整体极淡红晕 + 拉闸全屏闪（reduceFx 只保留红晕） */
  if (LY.ev && LY.ev.kind === 'blackout' && LY.ev.left > 0) {
    fillRR(BOARD_X - 14, BOARD_Y - 14, BOARD_W + 28, BOARD_H + 28, 30, 'rgba(229,72,77,0.06)');
  }
  if (LY.blackFlash > 0 && !REDUCE_FX) {
    ctx.save();
    ctx.globalAlpha = (LY.blackFlash / 0.4) * 0.5;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(-30, -30, W + 60, H + 60);
    ctx.restore();
  }
}

/* 顶部横幅：停电 / 暴雨剩余时间（y=136，元素进度条会明显跳短） */
function lyDrawBanner() {
  if (!LY.on || !LY.ev || !LY.ev.fired || LY.ev.left <= 0) return;
  const ev = LY.ev;
  const left = ev.left;
  const isBlack = ev.kind === 'blackout';
  const label = (isBlack ? '停电' : '暴雨') + ' · 还剩 ' + left.toFixed(1) + 's';
  const color = isBlack ? '#FFB4A2' : '#9FE3FF';
  const ratio = clamp(left / ev.dur, 0, 1);
  ctx.save();
  fillRR(370, 132, 340, 26, 13, 'rgba(0,8,16,0.62)');
  fillRR(373, 135, 334 * ratio, 20, 10, isBlack ? 'rgba(229,72,77,0.75)' : 'rgba(64,160,255,0.72)');
  txt(label, 540, 150, 17, color, 'center');
  ctx.restore();
}

/* 过程波：统一按"格"查找本帧的 fx 并回调（逐格演出，不瞬切） */
function lyFxOn(r, c, kind, fn) {
  const k = keyOf(r, c);
  for (let i = 0; i < LY.fx.length; i++) {
    const f = LY.fx[i];
    if (f.kind !== kind) continue;
    let hitCell = false;
    for (let j = 0; j < f.cells.length; j++) {
      const cell = f.cells[j];
      if (keyOf(cell[0], cell[1]) === k) {
        /* 逐格错峰：同批第 j 格晚 70ms 起步（28 §4.0 时间轴模板） */
        const local = f.t - j * 0.07;
        if (local >= 0) { hitCell = true; fn(local, f); }
        break;
      }
    }
    if (hitCell) return;
  }
}

/* 传送门交换：两门吸入/爆出 + 抛物线粒子 */
function lyDrawPortalFx() {
  if (!LY.on) return;
  for (let i = 0; i < LY.fx.length; i++) {
    const f = LY.fx[i];
    if (f.kind !== 'portalSwap' && f.kind !== 'portalFail') continue;
    const p = Math.min(1, f.t / f.dur);
    for (let j = 0; j < f.cells.length; j++) {
      const cell = f.cells[j];
      const x = lyTileX(cell[1]), y = lyTileY(cell[0]);
      const cx = x + CELL / 2, cy = y + CELL / 2;
      ctx.save();
      if (f.kind === 'portalFail') {
        ctx.globalAlpha = (1 - p) * 0.5;
        fillRR(x + 6, y + 6, CELL - 12, CELL - 12, 14, '#000000');
      } else {
        /* A 端吸入（j=0 收缩）+ B 端爆出（j=1 扩散）；8 颗抛物线粒子 */
        const isIn = j === 0;
        const rr = isIn ? CELL * 0.42 * (1 - p) + 6 : CELL * 0.22 + p * CELL * 0.42;
        ctx.globalAlpha = isIn ? (0.9 * (1 - p * 0.4)) : (1 - p);
        ctx.strokeStyle = isIn ? '#B9F6FF' : '#40E0D0';
        ctx.lineWidth = isIn ? 5 : 4;
        ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
        if (!isIn) {
          ctx.fillStyle = '#B9F6FF';
          for (let k = 0; k < 8; k++) {
            const ang = k * Math.PI / 4;
            const sp2 = 0.5 + (k % 3) * 0.22;
            const px = cx + Math.cos(ang) * CELL * 0.5 * p * sp2;
            const py = cy + Math.sin(ang) * CELL * 0.5 * p * sp2 + 26 * p * p;
            ctx.globalAlpha = (1 - p) * 0.85;
            ctx.beginPath(); ctx.arc(px, py, 2.4, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
      ctx.restore();
    }
  }
}

/* 停电批次切换：旧批亮起 / 新批熄灭（批量渐变，格间错峰 20ms） */
function lyDrawBlackBatchFx() {
  if (!LY.on) return;
  for (let i = 0; i < LY.fx.length; i++) {
    const f = LY.fx[i];
    if (f.kind !== 'blackBatch' && f.kind !== 'blackStart' && f.kind !== 'blackEnd') continue;
    /* 28 §4.5② 口径 (b)（v0.98.5 定稿）：9 格同帧变暗/恢复；旧批仍批量衰 120ms；
     * 演出由本函数的 160ms 批次闪光（黑→红框、恢复→金黄）承担，不做格间错峰。 */
    if (f.kind === 'blackStart' || f.kind === 'blackBatch') {
      const old = (f.meta && f.meta.old) || [];
      for (let j = 0; j < old.length; j++) {
        const local = f.t - j * 0.02;
        if (local < 0 || local > 0.12) continue;
        const x = lyTileX(old[j][1]), y = lyTileY(old[j][0]);
        ctx.save();
        ctx.globalAlpha = 0.42 * (1 - local / 0.12);
        fillRR(x + 5, y + 5, CELL - 10, CELL - 10, 14, '#FFE7A0');
        ctx.restore();
      }
      for (let j = 0; j < f.cells.length; j++) {
        const local = f.t; /* 28 §4.5② 口径 (b)：同帧，不做格间 40ms 错峰 */
        if (local < 0) continue;
        const q = Math.min(1, local / 0.16);
        const x = lyTileX(f.cells[j][1]), y = lyTileY(f.cells[j][0]);
        ctx.save();
        ctx.globalAlpha = 0.60 * (1 - q);
        fillRR(x + 5, y + 5, CELL - 10, CELL - 10, 14, '#000000');
        if (q < 1) {
          ctx.globalAlpha = 0.55 * (1 - q);
          strokeRR(x + 7, y + 7, CELL - 14, CELL - 14, 12, '#E5484D', 2);
        }
        ctx.restore();
      }
    } else {
      for (let j = 0; j < f.cells.length; j++) {
        const local = f.t; /* 28 §4.5② 口径 (b)：同帧，不做格间 40ms 错峰 */
        if (local < 0) continue;
        const q = Math.min(1, local / 0.16);
        const x = lyTileX(f.cells[j][1]), y = lyTileY(f.cells[j][0]);
        ctx.save();
        ctx.globalAlpha = 0.50 * (1 - q);
        fillRR(x + 5, y + 5, CELL - 10, CELL - 10, 14, '#FFF4C2');
        ctx.restore();
      }
    }
  }
}

/* 预警：屏幕四角暗角脉冲（28 §4.5②） */
function lyDrawWarn() {
  if (!LY.on || !LY.ev || LY.ev.warnT <= 0) return;
  const p = Math.sin((2.0 - LY.ev.warnT) / 2.0 * Math.PI * 2);
  const a = Math.max(0, p) * 0.25;
  ctx.save();
  ctx.fillStyle = 'rgba(229,72,77,' + a.toFixed(3) + ')';
  ctx.fillRect(-30, -30, W + 60, 60);
  ctx.fillRect(-30, H - 30, W + 60, 60);
  ctx.fillRect(-30, -30, 60, H + 60);
  ctx.fillRect(W - 30, -30, 60, H + 60);
  ctx.restore();
}

function drawBoard() {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 24;
  fillRR(BOARD_X - 14, BOARD_Y - 14, BOARD_W + 28, BOARD_H + 28, 30, C.boardBg);
  ctx.restore();
  /* D3：背景/棋盘/格子同一冷蓝色相，只靠明度分层，硬边由冷蓝边框顶住 */
  strokeRR(BOARD_X - 14, BOARD_Y - 14, BOARD_W + 28, BOARD_H + 28, 30, C.boardRim, 2);

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const x = BOARD_X + c * CELL, y = BOARD_Y + r * CELL;
      fillRR(x + 5, y + 5, CELL - 10, CELL - 10, 14, (r + c) % 2 === 0 ? C.cellA : C.cellB);
      lyDrawUnder(r, c, x, y); /* V1.1-2：传送门门洞（餐品之下） */
      /* 拖动起始格：金色高亮 + 外发光（拖动中食物跟手走，环留在原格） */
      if (S.drag && S.drag.r === r && S.drag.c === c) {
        fillRR(x + 5, y + 5, CELL - 10, CELL - 10, 14, 'rgba(255,193,7,0.12)');
        ctx.save();
        ctx.shadowColor = 'rgba(255,193,7,0.6)';
        ctx.shadowBlur = 20;
        strokeRR(x + 7, y + 7, CELL - 14, CELL - 14, 12, C.gold, 5);
        ctx.restore();
      }
      const v = S.vis[r][c];
      const t = S.grid[r][c];
      if (t >= 0 && v && v.s > 0.02) {
        /* 拖动中的起始格跟手偏移，限制在半格内 */
        let ox = 0, oy = 0;
        const isDrag = S.drag && S.drag.r === r && S.drag.c === c;
        if (isDrag) {
          ox = clamp(S.drag.dx, -CELL * 0.5, CELL * 0.5);
          oy = clamp(S.drag.dy, -CELL * 0.5, CELL * 0.5);
        }
        /* F-03：落位过冲（1 → 1.08 → 1 的钟形，180ms；用 S.pops 旁路，不改 vis 结构） */
        let sc = Math.min(v.s, 1.15);
        const pop = S.pops[r * COLS + c] || 0;
        if (pop > 0) sc *= 1 + 0.08 * Math.sin(Math.PI * (1 - pop));
        if (isDrag) {
          /* F-03：拿起放大 1.12（easeOutBack 120ms）+ 投影；不重做金色高亮，只放大内部食物 */
          const k = Math.min(1, S.drag.t / 0.12);
          sc *= 1 + 0.12 * easeOutBack(k);
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 8;
          drawFood(t, x + CELL / 2 + v.dx + ox, y + CELL / 2 + v.dy + oy, (CELL - 26) * sc);
          ctx.restore();
        } else {
          drawFood(t, x + CELL / 2 + v.dx, y + CELL / 2 + v.dy, (CELL - 26) * sc);
        }
        /* R6：特殊块覆盖层画在餐品之上（不遮底色），拖动时跟手 */
        const spT = S.sp[r] ? S.sp[r][c] : SP.NONE;
        if (spT) {
          drawSpecial(spT, x + CELL / 2 + v.dx + (isDrag ? ox : 0), y + CELL / 2 + v.dy + (isDrag ? oy : 0),
            (CELL - 26) * sc, S.spMeta[r] ? S.spMeta[r][c] : null);
        }
      }
      lyDrawOver(r, c, x, y); /* V1.1-2：冰壳/锁链/停电暗罩/雨云（餐品之上） */
    }
  }
  lyDrawOverlay();   /* V1.1-2：单行道边带/传送门连线/雨帘雾/停电红晕 */
  lyDrawBlackBatchFx();
  lyDrawPortalFx();
  lyDrawWarn();
  /* D5 补（28 §8）：B2 加单 / C1 尖峰的事件脉冲——全板描边一帧起亮、渐隐，不需要新粒子系统 */
  if (S.b2Flash > 0 || S.spikeFlash > 0) {
    const isB2 = S.b2Flash > 0;
    const fp = isB2 ? Math.min(1, S.b2Flash / 0.9) : Math.min(1, S.spikeFlash / 0.8);
    ctx.save();
    ctx.globalAlpha = 0.50 * fp;
    strokeRR(BOARD_X - 6, BOARD_Y - 6, BOARD_W + 12, BOARD_H + 12, 24, isB2 ? '#FF8A3D' : '#FFD24A', 5);
    ctx.globalAlpha = 0.22 * fp;
    strokeRR(BOARD_X - 12, BOARD_Y - 12, BOARD_W + 24, BOARD_H + 24, 28, isB2 ? '#FF8A3D' : '#FFD24A', 2);
    ctx.restore();
  }
  drawSpFx(); /* R17-1：特殊块高亮/轨迹在粒子之下 */
  drawFx(); /* F-02：粒子/白环画在棋盘格子之上（订单卡在更早的绘制层，不会被糊到） */
}

/* ===== R9a 道具条 + 保温箱/电瓶 + B2 临时加单（18 §7/§12） ===== */
function itemBarRect(i) {
  /* S7b：6 件道具等宽横排（1080 宽：6×148 + 5×12 = 948，居中 x0 = 66） */
  const n = ITEM_IDS.length;
  const x0 = (W - (n * ITEM_BTN.w + (n - 1) * ITEM_BTN.gap)) / 2;
  return { x: x0 + i * (ITEM_BTN.w + ITEM_BTN.gap), y: ITEM_BTN.y, w: ITEM_BTN.w, h: ITEM_BTN.h };
}

function itemHit(x, y) {
  for (let i = 0; i < ITEM_IDS.length; i++) {
    if (hit(itemBarRect(i), x, y)) return i;
  }
  return -1;
}

/* 保温箱目标：剩余最少、还能救（红区 ≤4s）的活单；没有则 null */
function hotboxTarget() {
  let best = null;
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (!o || !o.entered || o.done || o.failed) continue;
    if (o.life > 4) continue;
    if (!best || o.life < best.o.life) best = { o: o, i: i };
  }
  return best;
}

/* T20 换条街：整盘重排（复用 reshuffle 的 C2/C3 校验），耗 1 步 */
function detourBoard() {
  reshuffle({ text: '换条街' });
  if (S.mode === 'level' || S.mode === 'daily') S.moves -= 1;
  S.itemFx = 0.8;
  toast('整条街重新排了一遍，耗 1 步。', '#FFD24A');
  checkGameEnd();
}

/* T20 改派单目标：缺口 ≥2 份的活单（-1 = 没有） */
function rerollTarget() {
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (!o || o.done || o.failed || o.refused) continue;
    if (S.elapsed < (o.enterAt || 0)) continue;   /* 还没进场的单不换 */
    let left = 0;
    for (let k = 0; k < o.items.length; k++) left += Math.max(0, o.items[k].need - o.items[k].got);
    if (left >= 2) return i;
  }
  return -1;
}

/* T20 改派单：把第 i 张换成该关另一个套餐（不换成场上已有的） */
function rerollOrder(i) {
  const o = S.orders[i];
  if (!o) return false;
  const cfg = S.levelCfg || {};
  const sets = (cfg.sets && cfg.sets.length) ? cfg.sets : [];
  if (!sets.length) return false;
  const used = {};
  for (let k = 0; k < S.orders.length; k++) if (S.orders[k] && S.orders[k].setId) used[S.orders[k].setId] = 1;
  const dishSet = (cfg.dishSet && cfg.dishSet.length) ? cfg.dishSet : null;
  function canMake(id) {
    const d = SET_BY_ID[id];
    if (!d) return false;
    if (!dishSet) return true;
    for (let k = 0; k < d.items.length; k++) if (dishSet.indexOf(d.items[k]) < 0) return false;
    return true;
  }
  let cand = sets.filter(function (id) { return !used[id] && canMake(id); });
  if (!cand.length) cand = sets.filter(function (id) { return id !== o.setId && canMake(id); });
  if (!cand.length) cand = sets.filter(canMake);
  if (!cand.length) cand = sets;
  const sid = cand[randInt(cand.length)];
  const def = SET_BY_ID[sid] || SETS[0];
  const need = cfg.need != null ? cfg.need : 3;
  o.setId = def.id;
  o.name = def.name;
  o.items = def.items.map(function (t) { return { type: t, need: need, got: 0 }; });
  o.life = Math.max(o.life, (o.hot || 1) * 0.6); /* 换单后至少给半窗，避免一换就凉 */
  o.readyFlash = -99;
  S.lastSetId = def.id;
  maybeTeachSet(def.id);
  return true;
}

/* T20 听单器：预测接下来两张套餐（排除场上已有，尽量不重复） */
function previewSets() {
  const cfg = S.levelCfg || {};
  const sets = (cfg.sets && cfg.sets.length) ? cfg.sets : [];
  if (!sets.length) return [];
  const used = {};
  for (let k = 0; k < S.orders.length; k++) if (S.orders[k] && S.orders[k].setId) used[S.orders[k].setId] = 1;
  let pool = sets.filter(function (id) { return !used[id]; });
  if (!pool.length) pool = sets.slice();
  const out = [];
  for (let k = 0; k < 2; k++) {
    if (!pool.length) pool = sets.slice();   /* 本关套餐少（如 L1 两套）时允许重复补足 2 张 */
    const j = randInt(pool.length);
    out.push(pool[j]);
    pool.splice(j, 1);
  }
  return out;
}

/* T20 提前出单：立刻把一个空槽派满（不改变本关总单量上限） */
function headstartOrder() {
  for (let i = 0; i < S.orders.length; i++) {
    if (S.orders[i]) continue;
    if (S.mode === 'level' || S.mode === 'daily') {
      if (S.levelSpawned >= (S.levelCfg ? S.levelCfg.orders : 0)) return false;
    } else if (S.mode === 'endless') {
      if (S.waveSpawned >= S.waveTotal) return false;
    }
    S.levelSpawned++;
    S.orders[i] = newOrder();
    S.orders[i].bornAt = S.elapsed;
    S.orders[i].readyAt = S.elapsed + ENTER_GUARD;
    S.lastSpawn = S.elapsed;
    if (S.mode === 'endless') S.waveSpawned++;
    S.nextAt[i] = S.elapsed;
    return true;
  }
  return false;
}

/* 返回 {ok, used, why}；why 为不可用文案（18 §7.5）
 * S7b：不再有单局次数上限，也不再被尖峰锁定 —— 只看库存与该道具此刻用不用得上。 */
function itemState(id) {
  if (stockOf(id) <= 0) return { ok: false, used: false, noStock: true, why: '背包已空' };
  if (id === 'hotbox') {
    return hotboxTarget() ? { ok: true, used: false, why: '' } : { ok: false, used: false, why: '没有要凉的单' };
  }
  /* P0-2（v0.99.10）：电瓶不再看时机 —— 它就是步数 +1，任何模式随时可用（旧「快跑不动才让用」是装备时代残留）。 */
  if (id === 'battery') return { ok: true, used: false, why: '' };
  if (id === 'detour') return S.phase === 'playing' ? { ok: true, used: false, why: '' } : { ok: false, used: false, why: '等这轮消除结束' };
  if (id === 'reroll') {
    return rerollTarget() >= 0 ? { ok: true, used: false, why: '' } : { ok: false, used: false, why: '没有能换的订单' };
  }
  if (id === 'preview') return { ok: true, used: false, why: '' };
  if (id === 'headstart') {
    let free = false;
    for (let i = 0; i < S.orders.length; i++) if (!S.orders[i]) { free = true; break; }
    if (!free) return { ok: false, used: false, why: '订单槽都满了' };
    if ((S.mode === 'level' || S.mode === 'daily') && S.levelSpawned >= (S.levelCfg ? S.levelCfg.orders : 0)) {
      return { ok: false, used: false, why: '本关的单都派完了' };
    }
    return { ok: true, used: false, why: '' };
  }
  return { ok: false, used: false, why: '这个道具还没上线' };
}

function useItem(id) {
  if (S.phase !== 'playing' && S.phase !== 'resolving') return false;
  const st = itemState(id);
  if (!st.ok) { toast(st.why, '#FFE082'); return false; }
  if (id === 'hotbox') {
    const t = hotboxTarget();
    if (!t) { toast('没有要凉的单', '#FFE082'); return false; }
    t.o.life += 8;                 /* 18 §2.1：只加 life，不加 hot */
    t.o.heatFlash = 0.5;
    S.itemFx = 0.8;
    S.floats.push({ x: ORDER_X[t.i] + ORDER_W / 2, y: ORDER_Y + ORDER_H + 18, text: '保温箱 +8s', color: '#66BB6A', t: 0 });
    toast('这单加个暖宝宝。', '#66BB6A');
  } else if (id === 'battery') {
    /* P0-2：所有模式统一 +1 步（daily 限步 30 也能+1；无尽无步数上限，用了不亏）。 */
    S.moves += 1;
    S.floats.push({ x: W / 2, y: 150, text: '+1 步', color: '#4DD0E1', t: 0 });
    toast('换块电瓶，步数 +1。', '#4DD0E1');
    S.itemFx = 0.8;
  } else if (id === 'detour') {
    detourBoard();
  } else if (id === 'reroll') {
    const ri = rerollTarget();
    if (ri < 0) { toast('没有能换的订单', '#FFE082'); return false; }
    if (!rerollOrder(ri)) { toast('这单换不了', '#FFE082'); return false; }
    S.itemFx = 0.8;
    S.floats.push({ x: ORDER_X[ri] + ORDER_W / 2, y: ORDER_Y + ORDER_H + 18, text: '换单 ' + (S.orders[ri].name || ''), color: '#B388FF', t: 0 });
    toast('给这单换了个套餐。', '#B388FF');
  } else if (id === 'preview') {
    const pids = previewSets();
    if (!pids.length) { toast('没有后续派单', '#FFE082'); return false; }
    S.previewShow = { ids: pids, t: 6 };
    S.itemFx = 0.8;
    toast('听单器：看下两单要做什么。', '#4DD0E1');
  } else if (id === 'headstart') {
    if (!headstartOrder()) { toast('订单槽都满了', '#FFE082'); return false; }
    S.itemFx = 0.8;
    toast('提前出单，马上再来一单。', '#FF9800');
  } else {
    return false;
  }
  const sk = stockKeyOf(id);
  if (sk) { INV[sk] = Math.max(0, INV[sk] - 1); saveVault(); }
  S.itemUsed[id] = (S.itemUsed[id] || 0) + 1;
  S.itemLog.push(id);
  trackTask('item', 1);
  vibe('light');
  return true;
}

function drawItemIcon(id, cx, cy, s0, gray) {
  const k = s0 / 96;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.globalAlpha = 1; /* R22：灰态不压暗图标，用角标 0 表达 */
  if (id === 'hotbox') {
    ctx.fillStyle = '#2E7D9A';
    rr(-44, -28, 88, 66, 12); ctx.fill();
    ctx.fillStyle = '#4DD0E1';
    rr(-44, -40, 88, 18, 9); ctx.fill();
    ctx.fillStyle = '#263238';
    rr(-10, -44, 20, 16, 4); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    rr(-26, 2, 26, 26, 7); ctx.fill();
    ctx.fillStyle = '#FF8A65';
    rr(-26, 16, 26, 12, 6); ctx.fill();
  } else if (id === 'battery') {
    ctx.fillStyle = '#2E7D32';
    rr(-36, -30, 72, 62, 8); ctx.fill();
    ctx.fillStyle = '#66BB6A';
    rr(-36, -30, 72, 12, 6); ctx.fill();
    ctx.fillStyle = '#263238';
    rr(-24, -40, 12, 12, 3); ctx.fill();
    rr(12, -40, 12, 12, 3); ctx.fill();
    ctx.fillStyle = '#FFF59D';
    ctx.beginPath();
    ctx.moveTo(2, -14); ctx.lineTo(-16, 12); ctx.lineTo(-2, 12);
    ctx.lineTo(-8, 30); ctx.lineTo(18, 0); ctx.lineTo(3, 0); ctx.closePath();
    ctx.fill();
  } else if (id === 'detour') {
    /* 换条街：路牌 + 右转箭头 */
    ctx.fillStyle = '#1E5B4F';
    rr(-40, -26, 80, 56, 10); ctx.fill();
    ctx.fillStyle = '#4DB6AC';
    rr(-40, -34, 80, 14, 7); ctx.fill();
    ctx.strokeStyle = '#B2DFDB'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-22, 12); ctx.lineTo(-22, -2); ctx.lineTo(16, -2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -16); ctx.lineTo(22, -2); ctx.lineTo(6, 12); ctx.stroke();
    ctx.lineCap = 'butt';
  } else if (id === 'reroll') {
    /* 改派单：循环箭头 */
    ctx.strokeStyle = '#B39DDB'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(0, 2, 30, Math.PI * 0.15, Math.PI * 1.05); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 2, 30, Math.PI * 1.15, Math.PI * 2.05); ctx.stroke();
    ctx.fillStyle = '#7E57C2';
    ctx.beginPath(); ctx.moveTo(30, -22); ctx.lineTo(16, -2); ctx.lineTo(38, -2); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-30, 26); ctx.lineTo(-16, 6); ctx.lineTo(-38, 6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#EDE7F6';
    rr(-10, -6, 20, 16, 4); ctx.fill();
  } else if (id === 'preview') {
    /* 听单器：耳机 + 声波 */
    ctx.strokeStyle = '#FFD54F'; ctx.lineWidth = 8; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, -2, 28, Math.PI * 0.95, Math.PI * 2.05); ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#FFB300';
    rr(-38, 0, 18, 26, 8); ctx.fill();
    rr(20, 0, 18, 26, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(255,213,79,0.75)'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, -2, 42, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  } else {
    /* headstart 提前出单：火箭 */
    ctx.fillStyle = '#E64A19';
    ctx.beginPath();
    ctx.moveTo(0, -42); ctx.quadraticCurveTo(22, -14, 18, 16); ctx.lineTo(-18, 16);
    ctx.quadraticCurveTo(-22, -14, 0, -42); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#FFCC80';
    ctx.beginPath(); ctx.arc(0, -14, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FF7043';
    ctx.beginPath(); ctx.moveTo(-16, 8); ctx.lineTo(-30, 28); ctx.lineTo(-10, 22); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(16, 8); ctx.lineTo(30, 28); ctx.lineTo(10, 22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#FFD54F';
    ctx.beginPath(); ctx.moveTo(-10, 18); ctx.lineTo(0, 40); ctx.lineTo(10, 18); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawItemBar() {
  if (S.phase !== 'playing' && S.phase !== 'resolving') return;
  ctx.save(); ctx.globalAlpha = 0.80; /* R27-W2：先判阶段再 save，避免提前 return 漏 restore */
  for (let i = 0; i < ITEM_IDS.length; i++) {
    const id = ITEM_IDS[i];
    const def = ITEM_DEFS[id] || {};
    const b = itemBarRect(i);
    const st = itemState(id);
    const gray = !st.ok;
    const stock = stockOf(id);
    const unlocked = STATION.lv >= (def.unlock || 0);
    const pulse = S.itemPick === id ? 0.6 + 0.4 * Math.sin(frameNow * 7) : 0;
    const pop = S.itemUsed[id] ? Math.max(0, 1 - S.itemFx * 2) : 0;
    ctx.save();
    if (pop > 0) {
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.scale(1 + pop * 0.08, 1 + pop * 0.08);
      ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
    }
    if (gray) {
      fillRR(b.x, b.y, b.w, b.h, 18, 'rgba(255,248,225,0.05)');
    } else {
      const gIt = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
      gIt.addColorStop(0, 'rgba(255,248,225,0.16)'); gIt.addColorStop(1, 'rgba(255,248,225,0.09)');
      fillRR(b.x, b.y, b.w, b.h, 18, gIt);
      fillRR(b.x + 14, b.y + 5, b.w - 28, 3, 1.5, 'rgba(255,255,255,0.18)'); /* R27-P0.6 §7.8② */
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = pulse > 0.2 ? 'rgba(255,210,74,' + (0.6 + pulse * 0.4) + ')' : (gray ? C.edge : C.gold);
    rr(b.x, b.y, b.w, b.h, 18); ctx.stroke();
    drawItemIcon(id, b.x + b.w / 2, b.y + 50, 76, gray);
    txt(def.name || id, b.x + b.w / 2, b.y + 106, 19, gray ? '#9FB0C6' : C.cream, 'center', 'bold');
    /* S7b：库存 0 时才提示 —— 未解锁写解锁级数，已解锁写「背包已空」（旧档未解锁库存仍可用） */
    if (stock <= 0) {
      txt(unlocked ? '背包已空' : ('站点 Lv' + (def.unlock || 1) + '解锁'),
        b.x + b.w / 2, b.y + 129, 13, 'rgba(160,185,210,0.72)', 'center', 'normal');
    }
    /* 角标 = 库存数 */
    const badgeOn = stock > 0;
    ctx.beginPath();
    ctx.arc(b.x + b.w - 22, b.y + 22, 16, 0, Math.PI * 2);
    ctx.fillStyle = badgeOn ? C.gold : '#3E4A5C';
    ctx.fill();
    txt(String(stock), b.x + b.w - 22, b.y + 22, badgeOn ? 19 : 17, badgeOn ? '#1A1206' : C.icon, 'center', 'bold');
    ctx.restore();
  }
  /* R11-A3：道具条上沿文字；S7b 口径 = 背包有就能用，不再限每局次数 */
  txt('每局不限次数 · 用完为止', W / 2, ITEM_BTN.y - 12, 16, 'rgba(255,246,226,0.62)', 'center', 'normal');
  ctx.restore(); /* R27-W2 恢复 */
}

/* ===== R9d：背包面板（主界面入口 + 周签到 + 激励视频） ===== */
function bagBtnRect(i) {
  const y = BAG_BTN.y + i * (BAG_BTN.h + BAG_BTN.gap);
  return { x: BAG_BTN.x, y: y, w: BAG_BTN.w, h: BAG_BTN.h };
}

function drawBagIcon(cx, cy, s0) {
  /* 外卖箱轮廓：箱体 + 盖缝 + 提手 + 小徽 */
  const w = s0 * 1.15, h = s0 * 0.95;
  fillRR(cx - w / 2, cy - h / 2 + s0 * 0.12, w, h * 0.82, s0 * 0.16, 'rgba(77,208,225,0.26)');
  strokeRR(cx - w / 2, cy - h / 2 + s0 * 0.12, w, h * 0.82, s0 * 0.16, '#4DD0E1', Math.max(2, s0 * 0.075));
  ctx.beginPath();
  ctx.moveTo(cx - w / 2 + s0 * 0.1, cy - h * 0.06);
  ctx.lineTo(cx + w / 2 - s0 * 0.1, cy - h * 0.06);
  ctx.strokeStyle = '#4DD0E1'; ctx.lineWidth = Math.max(2, s0 * 0.06); ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - h / 2 + s0 * 0.06, s0 * 0.24, Math.PI, 0);
  ctx.strokeStyle = '#4DD0E1'; ctx.lineWidth = Math.max(2, s0 * 0.06); ctx.stroke();
  fillRR(cx - s0 * 0.12, cy + h * 0.12, s0 * 0.24, s0 * 0.28, s0 * 0.05, C.gold);
}

function bagRowIcon(id, cx, cy) { drawItemIcon(id, cx, cy, 76, stockOf(id) <= 0); }

function drawBagButton(i, label, sub, enabled) {
  const b = bagBtnRect(i);
  fillRR(b.x, b.y, b.w, b.h, 18, enabled ? 'rgba(255,210,74,0.16)' : 'rgba(255,248,225,0.05)');
  strokeRR(b.x, b.y, b.w, b.h, 18, enabled ? 'rgba(255,210,74,0.85)' : 'rgba(140,160,185,0.35)', 2);
  txt(label, b.x + b.w / 2, b.y + b.h / 2 + (sub ? -12 : 8), 28, enabled ? C.cream : '#8A97A8', 'center', 'bold');
  if (sub) txt(sub, b.x + b.w / 2, b.y + b.h / 2 + 28, 18, enabled ? 'rgba(255,232,170,0.8)' : 'rgba(138,151,168,0.9)', 'center', 'normal');
}

/* 41 §3.1：背包页 6 格（2 行 × 3 列）+ 站点产出条 */
const BAG_GRID = { x: 150, y: 628, w: 244, h: 156, gapX: 24, gapY: 18 };
const BAG_PROD = { x: 150, y: 984, w: 780, h: 84 };
const BAG_TAKE_BTN = { x: 736, y: 994, w: 170, h: 64 };
function bagCellRect(i) {
  const col = i % 3, row = Math.floor(i / 3);
  return {
    x: BAG_GRID.x + col * (BAG_GRID.w + BAG_GRID.gapX),
    y: BAG_GRID.y + row * (BAG_GRID.h + BAG_GRID.gapY),
    w: BAG_GRID.w, h: BAG_GRID.h,
  };
}

function drawBagCell(i) {
  const id = ITEM_IDS[i], d = ITEM_DEFS[id], b = bagCellRect(i);
  const stock = stockOf(id);
  const unl = STATION.lv >= (d.unlock || 1);
  const grey = stock <= 0;
  fillRR(b.x, b.y, b.w, b.h, 20, grey ? 'rgba(255,248,225,0.04)' : 'rgba(255,248,225,0.08)');
  strokeRR(b.x, b.y, b.w, b.h, 20,
    unl ? (stock > 0 ? 'rgba(255,193,7,0.45)' : 'rgba(201,212,230,0.22)') : 'rgba(201,212,230,0.13)', 2);
  drawItemIcon(id, b.x + b.w / 2, b.y + 50, 62, grey);
  txt(d.name, b.x + b.w / 2, b.y + 100, 21, grey ? '#9FB0C6' : C.cream, 'center', 'bold');
  txt(d.desc, b.x + b.w / 2, b.y + 126, 15, 'rgba(201,212,230,0.58)', 'center', 'normal');
  if (!unl) txt('站点 Lv' + (d.unlock || 1) + ' 解锁', b.x + b.w / 2, b.y + 147, 13, 'rgba(150,165,190,0.75)', 'center', 'normal');
  ctx.beginPath(); ctx.arc(b.x + b.w - 28, b.y + 26, 20, 0, Math.PI * 2);
  ctx.fillStyle = (stock > 0 && unl) ? C.gold : '#3E4A5C'; ctx.fill();
  txt('×' + stock, b.x + b.w - 28, b.y + 33, 17, (stock > 0 && unl) ? '#1A1206' : '#C9D4E6', 'center', 'bold');
}

function drawBagProdBar() {
  const b = BAG_PROD, st = stationProdStatus();
  fillRR(b.x, b.y, b.w, b.h, 18, st.full ? 'rgba(255,82,82,0.12)' : 'rgba(77,208,225,0.10)');
  strokeRR(b.x, b.y, b.w, b.h, 18, st.full ? 'rgba(255,82,82,0.55)' : 'rgba(77,208,225,0.35)', 2);
  txt('站点产出 · 本店在产「' + st.name + '」', b.x + 24, b.y + 32, 17, 'rgba(201,212,230,0.68)', 'left', 'normal');
  txt(st.text, b.x + 24, b.y + 62, 23, st.full ? '#FF8A80' : C.cream, 'left', 'bold');
  const btn = BAG_TAKE_BTN;
  const cap99 = stockOf(st.id) >= ITEM_MAX;          /* 41 §5.5：库存 99 时收菜按钮禁用 */
  const can = st.stock > 0 && !cap99;
  fillRR(btn.x, btn.y, btn.w, btn.h, 16, can ? C.gold : 'rgba(90,104,120,0.6)');
  txt(can ? '收下 ' + st.stock : (cap99 && st.stock > 0 ? '背包已满' : '暂无可收'),
    btn.x + btn.w / 2, btn.y + 41, 24, can ? '#1A1206' : '#C9D4E6', 'center', 'bold');
}

function drawBag() {
  ctx.fillStyle = 'rgba(5,10,18,0.86)';
  ctx.fillRect(-40, -40, W + 80, H + 80);
  const c = BAG_CARD;
  fillRR(c.x, c.y, c.w, c.h, 28, 'rgba(16,24,38,0.97)');
  strokeRR(c.x, c.y, c.w, c.h, 28, 'rgba(201,212,230,0.18)', 2);
  txt('我的背包', W / 2, 542, 44, C.cream, 'center', 'bold');
  txt('道具只从站点生产与签到/看广告获得 · 局内不限次数', W / 2, 586, 19, 'rgba(201,212,230,0.6)', 'center', 'normal');
  hairline(610, c.x + 60, c.w - 120);

  for (let i = 0; i < ITEM_IDS.length; i++) drawBagCell(i);
  drawBagProdBar();

  /* 三按钮（41 §5.6：签到 +1 保温箱、广告 +1 随机件） */
  const sign = signDone();
  drawBagButton(0, sign ? '本周签到（已领）' : '本周签到 +1', sign ? '下周再来' : '保温箱 ×1', !sign);
  if (S.adT > 0) {
    const b = bagBtnRect(1);
    fillRR(b.x, b.y, b.w, b.h, 18, 'rgba(255,210,74,0.16)');
    strokeRR(b.x, b.y, b.w, b.h, 18, 'rgba(255,210,74,0.85)', 2);
    txt('模拟广告播放中…', b.x + b.w / 2, b.y + 32, 24, C.cream, 'center', 'bold');
    const p = clamp(1 - S.adT / Math.max(0.01, S.adTotal), 0, 1);
    fillRR(b.x + 60, b.y + 54, b.w - 120, 10, 5, 'rgba(0,0,0,0.35)');
    fillRR(b.x + 60, b.y + 54, (b.w - 120) * p, 10, 5, C.gold);
  } else {
    const vd = videoDone();
    drawBagButton(1, vd ? '看广告 +1（已领）' : '看广告 +1', vd ? '明天再来' : '随机 1 件 · 2 秒模拟', !vd);
  }
  drawBagButton(2, '关闭', '', true);
}

function startVideo() {
  if (videoDone()) { toast('今天的广告奖励领过了，明天再来', '#FFE082'); return; }
  if (S.adT > 0) return;
  const wxAd = (typeof wx !== 'undefined') && wx && typeof wx.createRewardedVideoAd === 'function' && AD_UNIT_ID;
  if (wxAd) {
    try {
      /* R9e-B5：单例缓存，避免每次点击新建实例导致 onClose 回调叠加 */
      if (!AD_INSTANCE) AD_INSTANCE = wx.createRewardedVideoAd({ adUnitId: AD_UNIT_ID });
      const ad = AD_INSTANCE;
      /* R11-A1：只注册一个模块级回调；每次先 offClose(AD_CLOSE) 再 onClose(AD_CLOSE) */
      if (!AD_CLOSE) {
        AD_CLOSE = function (res) {
          /* 旧版回调可能不带 res：只有明确 isEnded 才算完播 */
          if (res && res.isEnded) grantVideo();
          else toast('广告没看完，奖励没发', '#FFE082');
        };
      }
      if (typeof ad.offClose === 'function') { try { ad.offClose(AD_CLOSE); } catch (e) {} }
      ad.onClose(AD_CLOSE);
      ad.show().catch(function () { ad.load().then(function () { ad.show(); }).catch(function () { toast('广告暂时拉不到', '#FFE082'); }); });
      return;
    } catch (e) { /* 落到模拟 */ }
  }
  S.adT = 2; S.adTotal = 2;
  toast('模拟广告 · 开发期不接真实广告', '#4DD0E1');
}

function tickBagAd(dt) {
  if (!(S.adT > 0)) return;
  S.adT = Math.max(0, S.adT - dt);
  if (S.adT <= 0) grantVideo(); /* 2s 后发放并写 videoDate（当天不能再领） */
}

function handleBagTap(x, y) {
  if (hit(BAG_TAKE_BTN, x, y)) { tickStation(); stationTake(); return; }
  if (hit(bagBtnRect(2), x, y)) { S.bagOpen = false; S.adT = 0; return; }
  if (hit(bagBtnRect(0), x, y)) { grantSign(); return; }
  if (hit(bagBtnRect(1), x, y)) { startVideo(); return; }
  if (!hit(BAG_CARD, x, y)) { S.bagOpen = false; S.adT = 0; } /* 点面板外关闭 */
}

/* B2「爆」角标 + 保温箱目标卡绿边（18 §11.2-2：卡内右上角 56×44） */
function drawOrderBadges() {
  S.orders.forEach(function (o, i) {
    if (!o) return;
    const x = ORDER_X[i], y = ORDER_Y;
    if (o.b2 && !o.done && !o.failed) {
      /* 18 §11.2-2：卡内右上角；左移 68px 避开右上角剩余秒数 */
      fillRR(x + ORDER_W - 132, y + 14, 56, 44, 10, C.red);
      txt('爆', x + ORDER_W - 104, y + 28, 26, '#FFFFFF', 'center', 'bold');
      txt('金币×2', x + ORDER_W - 104, y + 64, 16, C.red, 'center', 'bold');
    }
    if (o.heatFlash > 0) {
      strokeRR(x - 2, y - 2, ORDER_W + 4, ORDER_H + 4, 24, 'rgba(102,187,106,' + Math.min(1, o.heatFlash * 2).toFixed(2) + ')', 5);
    }
  });  /* R9b：长按中 → 卡面金边 + 顶部进度环 */
  if (S.press) {
    const bx = ORDER_X[S.press.i], by = ORDER_Y;
    const p = Math.min(1, S.press.t / PRESS_LONG);
    strokeRR(bx - 3, by - 3, ORDER_W + 6, ORDER_H + 6, 25, 'rgba(255,210,74,0.95)', 4);
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx + ORDER_W / 2, by + 26, 18, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
    ctx.lineWidth = 6;
    ctx.strokeStyle = C.gold;
    ctx.stroke();
    ctx.restore();
  }
}

/* T20 听单器：订单区顶部悬浮提示（只读：不扣步、不改订单） */
function drawPreviewTip() {
  if (!S.previewShow || S.previewShow.t <= 0) return;
  const ids = S.previewShow.ids || [];
  if (!ids.length) return;
  const a = clamp(S.previewShow.t / 0.6, 0, 1);
  const names = [];
  for (let i = 0; i < ids.length; i++) names.push((SET_BY_ID[ids[i]] || {}).name || '');
  ctx.save();
  ctx.globalAlpha = a;
  fillRR(150, 118, 780, 44, 14, 'rgba(8,20,34,0.90)');
  strokeRR(150, 118, 780, 44, 14, 'rgba(77,208,225,0.75)', 2);
  txt('听单器 · 接下来：' + names.join(' / '), 540, 145, 18, '#B3E5FC', 'center', 'bold');
  ctx.restore();
}

function tickItemFx(dt) {
  if (S.previewShow && S.previewShow.t > 0) S.previewShow.t = Math.max(0, S.previewShow.t - dt);
  if (S.itemFx > 0) S.itemFx = Math.max(0, S.itemFx - dt);
  for (let i = 0; i < S.orders.length; i++) {
    const o = S.orders[i];
    if (o && o.heatFlash > 0) o.heatFlash = Math.max(0, o.heatFlash - dt);
  }
  if (S.mode !== 'level' || S.phase !== 'playing' || S.b2Fired) return;
  if (S.b2WarnAt > 0 && S.elapsed >= S.b2WarnAt) {
    S.b2WarnAt = -1;
    toast('又来一单，跑不跑？', '#FF5252');
    vibe('medium');
  }
  if (S.b2At > 0 && S.elapsed >= S.b2At) {
    S.b2At = -1;
    S.forceRush = true;
    openCard('b2_extra'); /* R17-2：L3/L5 首次 B2 → 临时加单卡 */
  }
}

/* ===== R9b A7 主动拒单（18 §3.1①/§7.3/§12） ===== */
function orderCardHit(x, y) {
  for (let i = 0; i < S.orders.length; i++) {
    if (hit({ x: ORDER_X[i], y: ORDER_Y, w: ORDER_W, h: ORDER_H }, x, y)) return i;
  }
  return -1;
}

/* 按下点落在订单卡 → 开始 0.6s 长按计时（棋盘拖动不会进这里） */
function beginOrderPress(x, y) {
  if (S.phase !== 'playing' || S.mode !== 'level') return false;
  if (S.itemPick || S.press) return false;
  const i = orderCardHit(x, y);
  if (i < 0) return false;
  const o = S.orders[i];
  if (!o || !o.entered || o.done || o.failed) return false;
  if (S.orderOpLeft <= 0) { toast('本局已经用过订单干预', '#FFE082'); return false; }
  S.press = { i: i, t: 0, x: x, y: y };
  return true;
}

function updatePress(dt) {
  if (!S.press) return;
  if (S.phase !== 'playing' || S.itemPick) { S.press = null; return; }
  const i = S.press.i;
  const o = S.orders[i];
  if (!o || o.done || o.failed) { S.press = null; return; }
  S.press.t += dt;
  if (S.press.t >= PRESS_LONG) {
    S.press = null;
    refuseOrder(i);
  }
}

/* 拒单：消耗订单干预额度、不计差评、不补位（N 不变，但该单计入 refused） */
function refuseOrder(i) {
  const o = S.orders[i];
  if (!o || o.done || o.failed || o.refused) return false;
  if (S.orderOpLeft <= 0) return false;
  S.orderOpLeft -= 1;
  S.refused += 1;
  if (S.b4 && S.b4.warnT > 0 && S.b4.target === i) b4OnRefused();
  o.refused = true;
  o.done = true;              /* 复用 0.6s 终态停留，但不补位 */
  o.doneT = ORDER_HOLD;
  S.nextAt[i] = Infinity;   /* N1：拒单不补位，用 Infinity 让「elapsed >= nextAt」永假、空槽也不出大数字 */
  vibe('light');
  toast('这单不接了', '#FFE082');
  S.floats.push({
    x: ORDER_X[i] + ORDER_W / 2,
    y: ORDER_Y + ORDER_H / 2,
    text: '已拒 · 不计差评',
    color: '#C9D4E6',
    t: 0,
  });
  return true;
}

function drawInventory() {
  ctx.save(); ctx.globalAlpha = 0.80; /* R27-W2 */
  /* v0.98.14（34 §6.1）：备餐台改「混装池」——一排 10–18 小格 + 常驻垃圾桶 */
  const y = 1446;
  const cap = currentPoolCap();
  const n = S.pool.length;
  const full = n >= cap;
  txt('备餐台 ' + n + '/' + cap, 46, y - 48, 26, full ? '#FF8A3D' : '#FFDCA8', 'left');
  txt('餐品自动进，订单自动扣，满格扔桶', 962, y - 56, 18, 'rgba(255,230,190,0.7)', 'right', 'normal');
  const slot = 30, gap = 4;
  const totalW = cap * slot + (cap - 1) * gap;
  const x0 = 540 - totalW / 2;
  for (let i = 0; i < cap; i++) {
    const gx = x0 + i * (slot + gap), gy = y - slot / 2;
    const t = S.pool[i];
    if (t == null) {
      ctx.save();
      ctx.setLineDash([5, 5]);
      strokeRR(gx, gy, slot, slot, 8, full ? '#FF8A3D' : 'rgba(150,166,196,0.85)', full ? 2 : 1.6);
      ctx.restore();
    } else {
      fillRR(gx, gy, slot, slot, 8, 'rgba(0,0,0,0.24)');
      strokeRR(gx, gy, slot, slot, 8, full ? '#FF8A3D' : (FOOD_TINT[t] || '#FFD24A'), 1);
      drawFood(t, gx + slot / 2, gy + slot / 2, 24);
    }
  }
  drawTrash(full);
  if ((S.gamesPlayed || 0) < 3) txt('拖动相邻两格交换 · 三个相同即消除 · 订单 30 秒凉透', W / 2, 1562, 22, 'rgba(255,230,190,0.8)', 'center', 'normal');
  ctx.restore();
}

/* 常驻垃圾桶：满了会飞进来（34 §6.2） */
function drawTrash(full) {
  const r = TRASH_RECT;
  const shake = S.trashT > 0 ? Math.sin(S.trashT * 90) * 2 : 0;
  const x = r.x + shake, y = r.y;
  /* v0.98.15：常驻态不再几乎看不见 —— 桶身 #2C3A52 + 描边 rgba(160,178,206,.75)，满态才转橙 */
  /* v0.98.16：不满态也要一眼看出是垃圾桶 —— 桶身 #3A4C68 + 2px 描边 + 桶盖亮线 #8FA3BF */
  fillRR(x + 4, y + 10, r.w - 8, r.h - 12, 6, full ? '#6A5236' : '#3A4C68');
  strokeRR(x + 4, y + 10, r.w - 8, r.h - 12, 6, full ? '#FF8A3D' : 'rgba(201,212,230,0.55)', 2);
  fillRR(x + 2, y + 4, r.w - 4, 8, 3, full ? '#9A7A4A' : '#55647E');
  fillRR(x + 4, y + 5, r.w - 8, 2, 1, full ? '#FFB26B' : '#8FA3BF');
  fillRR(x + 14, y + 2, 4, 3, 1, full ? '#9A7A4A' : '#55647E');
  fillRR(x + 26, y + 2, 4, 3, 1, full ? '#9A7A4A' : '#55647E');
  if (full) strokeRR(x, y, r.w, r.h, 8, '#FF8A3D', 2);
  if (S.trashPop > 0) {
    txt('×1', x + r.w / 2, y - 14 - 10 * (1 - S.trashPop), 22 + Math.round(8 * (1 - S.trashPop)), '#FF8A3D', 'center', 'bold');
  }
}

/* R10-D34：震动图标抽成独立绘制（局内钮 + 主界面钮共用同一状态与画法） */
function drawVibeIcon(cx, cy) {
  fillRR(cx - 9, cy - 17, 18, 34, 4, C.vibeEdge);
  fillRR(cx - 5, cy - 12, 10, 18, 2, 'rgba(255,240,210,0.9)');
  if (!VIBE_ON) {
    ctx.strokeStyle = '#FF8A80';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 15, cy - 15); ctx.lineTo(cx + 15, cy + 15);
    ctx.moveTo(cx + 15, cy - 15); ctx.lineTo(cx - 15, cy + 15);
    ctx.stroke();
    ctx.lineCap = 'butt';
    return;
  }
  ctx.strokeStyle = C.vibeEdge;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx - 13, cy, 6, -0.9, 0.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx - 13, cy, 12, -0.8, 0.8); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx + 13, cy, 6, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx + 13, cy, 12, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke();
  ctx.lineCap = 'butt';
}

/* A5 震动开关：与静音独立的小圆角钮（震动开的图标 / 关闭时红叉） */
function drawVibeBtn() {
  const b = BTN_VIBE;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  fillRR(b.x, b.y, b.w, b.h, 16, 'rgba(255,240,210,0.62)'); /* R27-W3 */
  ctx.restore();
  strokeRR(b.x, b.y, b.w, b.h, 16, 'rgba(120,50,10,0.5)', 3);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  /* 手机 + 两侧震动波：关掉时画红叉 */
  fillRR(cx - 9, cy - 17, 18, 34, 4, C.vibeEdge);
  fillRR(cx - 5, cy - 12, 10, 18, 2, 'rgba(255,240,210,0.9)');
  if (!VIBE_ON) {
    ctx.strokeStyle = '#FF8A80';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 15, cy - 15); ctx.lineTo(cx + 15, cy + 15);
    ctx.moveTo(cx + 15, cy - 15); ctx.lineTo(cx - 15, cy + 15);
    ctx.stroke();
    ctx.lineCap = 'butt';
    return;
  }
  ctx.strokeStyle = C.vibeEdge;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx - 13, cy, 6, -0.9, 0.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx - 13, cy, 12, -0.8, 0.8); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx + 13, cy, 6, Math.PI - 0.9, Math.PI + 0.9); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx + 13, cy, 12, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke();
  ctx.lineCap = 'butt';
}

function drawButton(b, label, mode) {
  /* R27-B1：第 3 参改 'gold' | 'ghost'（改签名，6 处调用已同步） */
  const gold = mode !== 'ghost';
  ctx.save();
  ctx.shadowColor = gold ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.30)';
  ctx.shadowBlur = gold ? 26 : 14;
  ctx.shadowOffsetY = gold ? 10 : 6;
  if (gold) {
    const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, '#FFD24A'); g.addColorStop(1, '#F09A05');
    fillRR(b.x, b.y, b.w, b.h, 28, g);
  } else {
    fillRR(b.x, b.y, b.w, b.h, 28, 'rgba(255,248,225,0.10)');
  }
  ctx.restore();
  if (gold) {
    strokeRR(b.x, b.y, b.w, b.h, 28, '#FFE7A0', 4);
    fillRR(b.x + 14, b.y + 5, b.w - 28, 3, 1.5, 'rgba(255,255,255,0.22)');
    txtOut(label, b.x + b.w / 2, b.y + b.h / 2 + 2, 46, '#4A1E08', 'center', undefined, 1.5, 'rgba(255,255,255,0.28)'); /* R27-P0.6 §8.1#37 */
  } else {
    strokeRR(b.x, b.y, b.w, b.h, 28, C.surfaceEdge, 3);
    txt(label, b.x + b.w / 2, b.y + b.h / 2 + 2, 42, C.cream);
  }
}

/* F-01 静音按钮：同款圆角底 + 代码画喇叭（静音时喇叭旁画红叉） */
function drawMute() {
  const b = BTN_MUTE;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  fillRR(b.x, b.y, b.w, b.h, 16, 'rgba(255,240,210,0.62)'); /* R27-W3 */
  ctx.restore();
  strokeRR(b.x, b.y, b.w, b.h, 16, 'rgba(120,50,10,0.5)', 3);

  const muted = (typeof SFX !== 'undefined' && SFX && SFX.isMuted) ? SFX.isMuted() : false;
  const cx = b.x + 18, cy = b.y + b.h / 2;
  /* 喇叭：方底 + 三角 */
  fillRR(cx - 8, cy - 7, 9, 14, 2, '#5A3400');
  ctx.beginPath();
  ctx.moveTo(cx + 1, cy - 7);
  ctx.lineTo(cx + 10, cy - 14);
  ctx.lineTo(cx + 10, cy + 14);
  ctx.lineTo(cx + 1, cy + 7);
  ctx.closePath();
  ctx.fillStyle = '#5A3400';
  ctx.fill();
  ctx.lineCap = 'round';
  if (muted) {
    ctx.strokeStyle = '#C62828';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx + 15, cy - 9); ctx.lineTo(cx + 27, cy + 9);
    ctx.moveTo(cx + 27, cy - 9); ctx.lineTo(cx + 15, cy + 9);
    ctx.stroke();
  } else {
    ctx.strokeStyle = '#5A3400';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx + 10, cy, 7, -0.9, 0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + 10, cy, 13, -0.8, 0.8); ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function drawStar(cx, cy, r, filled, outline) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + i * Math.PI / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const x = cx + Math.cos(ang) * rad;
    const y = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = C.gold;
    ctx.fill();
    ctx.strokeStyle = '#B26A00';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (outline) {
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fill();
  }
}

function drawFloats() {
  S.floats.forEach(function (f) {
    /* A3（32 §3.4-A）：胶囊底 + 44px + 停留 1.3s + 上浮 18px + 关键跳字图标前缀 */
    const p = clamp(f.t / 1.3, 0, 1);
    const a = p < 0.72 ? 1 : 1 - (p - 0.72) / 0.28;
    const pre = /金币/.test(f.text) ? '\u25CE ' : /秒/.test(f.text) ? '\u25F7 ' : /\+\d/.test(f.text) ? '\u25C6 ' : '';
    const label = pre + f.text;
    const cy = f.y - 18 * p;
    const w = Math.max(140, label.length * 27 + 52);
    ctx.save();
    ctx.globalAlpha = clamp(a, 0, 1);
    fillRR(f.x - w / 2, cy - 26, w, 52, 26, 'rgba(5,10,18,0.80)');
    strokeRR(f.x - w / 2, cy - 26, w, 52, 26, 'rgba(255,193,7,0.22)', 1.5);
    txt(label, f.x, cy, 44, f.color);
    ctx.restore();
  });
}

/* ---------------- V0.95 Mode B：关卡列表 / 结算 UI ---------------- */
/* S4/T10：i 是「当前页页内索引」0..9（2 列 × 5 行），全局关号 = S.levelPage*10 + i + 1 */
function levelCellRect(i) {
  const col = i % 2, row = Math.floor(i / 2);
  return {
    x: LEVEL_CARD.x0 + col * (LEVEL_CARD.w + LEVEL_CARD.gapX),
    y: LEVEL_CARD.y0 + row * (LEVEL_CARD.h + LEVEL_CARD.gapY),
    w: LEVEL_CARD.w,
    h: LEVEL_CARD.h,
  };
}

/* S4/T10：分页分页换算 + 进页定位（推荐关所在页） */
function levelPageCount() { return Math.max(1, Math.ceil(LEVELS.length / LEVEL_PAGE_SIZE)); }
function levelPageOf(no) { return clamp(Math.floor((clamp(no, 1, LEVEL_COUNT) - 1) / LEVEL_PAGE_SIZE), 0, levelPageCount() - 1); }
function levelsEnterPage() {
  S.levelPage = levelPageOf(recommendLevel());
  S.phase = 'levels';
}

/* 锁：圆角锁体 + 锁梁（代码绘制，不依赖 emoji） */
function drawLock(cx, cy, k) {
  fillRR(cx - 18 * k, cy - 2 * k, 36 * k, 28 * k, 7 * k, 'rgba(190,200,215,0.55)');
  ctx.beginPath();
  ctx.arc(cx, cy - 2 * k, 13 * k, Math.PI, 0);
  ctx.strokeStyle = 'rgba(190,200,215,0.55)';
  ctx.lineWidth = 5 * k;
  ctx.stroke();
}

/* ---------------- 三屏（主界面/选关/入场卡）：夜景背景层 ----------------
 * 规范 §3.1 B1–B9 / §4.1 L1–L1b：全部代码几何，确定性随机（雨线/楼窗不闪）。
 * 只在主界面与选关使用；局内 D3 配色与背景一行不动。 */

/* 固定种子伪随机：同样的雨线与窗点每帧一致，不会闪 */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const NIGHT = (function () {
  const rnd = mulberry32(20261201);
  const buildings = [];
  let x = -40;
  while (x < 1120) {
    const w = 96 + Math.round(rnd() * 94);
    const h = 210 + Math.round(rnd() * 350); /* 210–560，楼顶不高于 1240 */
    buildings.push({ x: x, y: 1920 - Math.min(h, 680), w: w, h: Math.min(h, 680) });
    x += w + 8 + Math.round(rnd() * 26);
  }
  const windows = [];
  buildings.forEach(function (b) {
    for (let wy = b.y + 18; wy < 1908; wy += 46) {
      for (let wx = b.x + 14; wx < b.x + b.w - 20; wx += 34) {
        if (rnd() < 0.26) windows.push({ x: wx, y: wy, c: rnd() < 0.62 ? C.gold : C.boardRim, a: 0.07 + rnd() * 0.08 });
      }
    }
  });
  const rain = [];
  for (let i = 0; i < 110; i++) {
    rain.push({ x: -60 + rnd() * 1200, y: -80 + rnd() * 1480, len: 46 + Math.round(rnd() * 74), a: 0.04 + rnd() * 0.05 });
  }
  return { buildings: buildings, windows: windows, rain: rain };
})();

/* 竖向招牌：主界面 §3.1-B7 / 选关 §4.1-L1b（坐标不同，字色 36px @30%） */
const SIGNS_HOME = [
  { x: 100, y: 1424, w: 68, h: 132, color: C.orange, text: ['夜', '宵'] },
  { x: 912, y: 1424, w: 68, h: 132, color: C.boardRim, text: ['外', '卖'] },
  /* 32 P3：金装饰牌已删（70×208、C.gold 无字，与槽 0 重叠 22×120，是「假空槽」元凶） */
];
/* 29 §5-C9：选关页三块装饰竖牌已删（16 关卡片会完整盖住它们，等于白画） */
const SIGNS_LEVELS = [];

/* 椭圆光斑（Canvas 原生只支持正圆，用 scale 变形） */
function glowSpot(cx, cy, rx, ry, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawNightBackdrop(signs) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, C.bgTop);
  g.addColorStop(1, C.bgBot);
  ctx.fillStyle = g;
  ctx.fillRect(-30, -30, W + 60, H + 60);

  /* B2 顶部光污染：28 段橙色线性衰减 */
  for (let i = 0; i < 28; i++) {
    const t = i / 27;
    ctx.fillStyle = 'rgba(255,112,67,' + (0.075 * (1 - t)).toFixed(4) + ')';
    ctx.fillRect(0, i * 10, W, 10.5);
  }
  /* B3/B4 暖冷光斑 */
  glowSpot(210, 560, 420, 380, 'rgba(255,193,7,0.05)');
  glowSpot(900, 760, 340, 300, 'rgba(74,107,138,0.07)');

  /* B5/B6 天际线与窗点 */
  NIGHT.buildings.forEach(function (b) {
    ctx.fillStyle = 'rgba(16,22,36,0.55)';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = 'rgba(74,107,138,0.10)';
    ctx.fillRect(b.x, b.y, b.w, 2);
  });
  NIGHT.windows.forEach(function (w) {
    ctx.globalAlpha = w.a;
    ctx.fillStyle = w.c;
    ctx.fillRect(w.x, w.y, 12, 14);
  });
  ctx.globalAlpha = 1;

  /* B7 霓虹竖招牌 */
  signs.forEach(function (s) {
    ctx.save();
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 16;
    ctx.globalAlpha = 0.28;
    strokeRR(s.x, s.y, s.w, s.h, 10, s.color, 3);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.12;
    fillRR(s.x, s.y, s.w, s.h, 10, s.color);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.42;
    strokeRR(s.x, s.y, s.w, s.h, 10, s.color, 3);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.52;
    for (let i = 0; i < s.text.length; i++) txt(s.text[i], s.x + s.w / 2, s.y + 46 + i * 46, 36, C.cream);
    ctx.restore();
  });

  /* B8 雨线 */
  ctx.lineWidth = 2;
  NIGHT.rain.forEach(function (r) {
    ctx.strokeStyle = 'rgba(196,218,248,' + r.a.toFixed(3) + ')';
    ctx.beginPath();
    ctx.moveTo(r.x, r.y);
    ctx.lineTo(r.x - r.len * 0.19, r.y + r.len);
    ctx.stroke();
  });

  /* B9 底边压暗 */
  const d = ctx.createLinearGradient(0, 1600, 0, 1920);
  d.addColorStop(0, 'rgba(5,10,18,0)');
  d.addColorStop(1, 'rgba(5,10,18,0.25)');
  ctx.fillStyle = d;
  ctx.fillRect(0, 1600, W, 320);
}

/* 逐字绘制（Canvas 无 letterSpacing），整串以 cx 居中 */
function drawSpaced(s, cx, y, size, color, spacing, weight) {
  ctx.font = fk(size, weight || 'bold');
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  let total = 0;
  for (let i = 0; i < s.length; i++) total += ctx.measureText(s[i]).width + (i ? spacing : 0);
  let x = cx - total / 2;
  for (let i = 0; i < s.length; i++) {
    ctx.fillText(s[i], x, y);
    x += ctx.measureText(s[i]).width + spacing;
  }
}

/* H3/C5 细分隔线：26 段，中段 32% 两端 0 */
function hairline(y, x0, x1) {
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = 0.32 * Math.sin(Math.PI * i / (n - 1));
    ctx.fillStyle = 'rgba(255,193,7,' + a.toFixed(3) + ')';
    ctx.fillRect(x0 + i * (x1 - x0) / n, y, (x1 - x0) / n + 1, 2);
  }
}

/* 金卡图标：秒表（§3.5 H6） */
function drawStopwatch(cx, cy) {
  ctx.strokeStyle = '#1A1206';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, 30, 0, Math.PI * 2); ctx.stroke();
  fillRR(cx - 12, cy - 44, 24, 14, 4, '#1A1206');
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 17); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + 14, cy + 3); ctx.stroke();
  ctx.lineCap = 'butt';
}

/* 青卡图标：三级台阶 + 小旗（§3.5 H7） */
function drawStairs(cx, cy) {
  ctx.globalAlpha = 0.95;
  fillRR(cx - 40, cy + 12, 22, 40, 4, C.cream);
  fillRR(cx - 12, cy - 4, 22, 56, 4, C.cream);
  fillRR(cx + 16, cy - 20, 22, 72, 4, C.cream);
  ctx.fillStyle = C.cream;
  ctx.fillRect(cx + 24, cy - 64, 4, 46);
  ctx.beginPath();
  ctx.moveTo(cx + 28, cy - 64);
  ctx.lineTo(cx + 54, cy - 54);
  ctx.lineTo(cx + 28, cy - 44);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

/* 主界面 dock 静音图标（喇叭 + 声波 / 斜叉），s=26 */
function drawMuteIcon(cx, cy, s, muted) {
  const k = s / 26;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(k, k);
  ctx.fillStyle = C.icon;
  ctx.beginPath();
  ctx.moveTo(-20, -6); ctx.lineTo(-10, -6); ctx.lineTo(2, -16);
  ctx.lineTo(2, 16); ctx.lineTo(-10, 6); ctx.lineTo(-20, 6);
  ctx.closePath();
  ctx.fill();
  if (muted) {
    ctx.strokeStyle = '#FF8A80';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(10, -9); ctx.lineTo(24, 9);
    ctx.moveTo(24, -9); ctx.lineTo(10, 9);
    ctx.stroke();
    ctx.lineCap = 'butt';
  } else {
    ctx.strokeStyle = C.icon;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(4, 0, 8, -0.9, 0.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(4, 0, 14, -0.9, 0.9); ctx.stroke();
  }
  ctx.restore();
}

/* ---------------- A · 主界面（drawHome 替代旧 drawTitle） ---------------- */
/* 32 P6–P9：两入口卡改通栏（金 1000×280 / 青 1000×250），图标左 · 文字中 · 圆钮右 */
function drawHomeCardDaily(b) {
  const g = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  g.addColorStop(0, '#FFD24A');
  g.addColorStop(1, C.goldDeep);
  /* R27-P0.6 §8.1#2：阴影拆两层 —— 黑阴影做「沉下去」，金发光做「亮起来」 */
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.42)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  fillRR(b.x, b.y, b.w, b.h, 32, g);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = 'rgba(255,193,7,0.22)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 0;
  fillRR(b.x, b.y, b.w, b.h, 32, g);
  ctx.restore();
  fillRR(b.x + 14, b.y + 5, b.w - 28, 3, 1.5, 'rgba(255,255,255,0.22)'); /* R27 金卡高光 */
  strokeRR(b.x, b.y, b.w, b.h, 32, '#FFE7A0', 3);
  strokeRR(b.x + 5, b.y + 5, b.w - 10, b.h - 10, 27, 'rgba(179,106,0,0.30)', 2);

  drawStopwatch(150, 900);
  txtOut('无尽挑战', 210, 888, 52, '#1A1206', 'left', undefined, 1.5, 'rgba(255,255,255,0.30)');
  const ebest = endlessBestScore();
  txt('历史最高 ' + ebest + ' 分', 210, 946, 24, '#583A01', 'left');
  txt('30 秒一波 · 漏 3 单结束', 210, 992, 20, C.goldText, 'left', 'bold');
  /* P9 右侧圆钮：只提示可点，不新增热区（整卡仍是热区） */
  ctx.beginPath(); ctx.arc(944, 900, 44, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(90,58,0,0.16)'; ctx.fill();
  ctx.strokeStyle = 'rgba(90,58,0,0.9)'; ctx.lineWidth = 2; ctx.stroke();
  txt('›', 944, 900, 44, '#5A3A00', 'center', 'bold');
}

function drawHomeCardLevels(b) {
  const gBlue = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  gBlue.addColorStop(0, '#33507A'); gBlue.addColorStop(1, '#243449');
  /* R27-P0.6 §8.1#5：黑阴影 + 蓝发光分两层（shadow 只能同时生效一组） */
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.38)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;
  fillRR(b.x, b.y, b.w, b.h, 32, gBlue);
  ctx.restore();
  ctx.save();
  ctx.shadowColor = 'rgba(74,107,138,0.28)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 0;
  fillRR(b.x, b.y, b.w, b.h, 32, gBlue);
  ctx.restore();
  /* R27-P0.6：顶部高光只画一次（0.14 规范值，删掉复制粘贴来的 0.22） */
  fillRR(b.x + 14, b.y + 5, b.w - 28, 3, 1.5, 'rgba(255,255,255,0.14)');
  strokeRR(b.x, b.y, b.w, b.h, 32, C.boardRim, 3);
  strokeRR(b.x + 5, b.y + 5, b.w - 10, b.h - 10, 27, 'rgba(201,212,230,0.20)', 2);

  drawStairs(140, 1195);
  txtOut('关卡挑战', 210, 1160, 44, C.cream, 'left', undefined, 2.5, 'rgba(8,12,20,0.55)');
  /* 32 P7：两行合一，顺带消掉过期文案，全部走 LEVEL_COUNT */
  txt('已通关 ' + clearedLevels() + ' / ' + LEVEL_COUNT + ' · ' + LEVEL_COUNT + ' 关 · 步数挑战', 210, 1216, 24, 'rgba(201,212,230,0.90)', 'left');
  ctx.beginPath(); ctx.arc(944, 1200, 44, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(201,212,230,0.10)'; ctx.fill();
  ctx.strokeStyle = 'rgba(201,212,230,0.65)'; ctx.lineWidth = 2; ctx.stroke();
  txt('›', 944, 1200, 40, C.blueText, 'center', 'bold');
}

function drawHome() {
  drawNightBackdrop(SIGNS_HOME);
  /* H4b 骑手身后暖光 */
  glowSpot(540, 492, 300, 250, 'rgba(255,193,7,0.045)');

  /* H1 品牌名（字距 6 + 金色发光 26） */
  ctx.save();
  ctx.shadowColor = 'rgba(255,193,7,0.45)';
  ctx.shadowBlur = 26;
  drawSpaced('爆单外卖员', W / 2, 246, 96, C.gold, 6);
  ctx.restore();
  /* H2 英文副标（字距 11，72%） */
  drawSpaced('RUSH ORDER', W / 2, 302, 26, 'rgba(201,212,230,0.88)', 11);
  /* H3 细分隔线 */
  hairline(330, 350, 730);

  /* H4 骑手（1:1 复用 drawCatRider） */
  drawCatRider(540, 500, 1.70);
  /* H5 标语 */
  txt('今晚，也要准时送达', W / 2, 716, 24, 'rgba(201,212,230,0.84)', 'center', 'normal');

  /* H6/H7 两张并列主入口卡 */
  drawHomeCardDaily(BTN_HOME_DAILY);
  drawHomeCardLevels(BTN_HOME_LEVELS);

  /* H8 金币胶囊 */
  fillRR(48, 1600, 300, 88, 44, C.surface);
  strokeRR(48, 1600, 300, 88, 44, C.surfaceEdge, 2);
  ctx.beginPath(); ctx.arc(96, 1644, 21, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
  ctx.beginPath(); ctx.arc(96, 1644, 13, 0, Math.PI * 2); ctx.strokeStyle = '#5A3A00'; ctx.lineWidth = 3; ctx.stroke();
  txtOut(String(COINS), 134, 1644, 30, C.cream, 'left', undefined, 2, 'rgba(6,10,18,0.55)');
  /* H9 星星胶囊 */
  fillRR(372, 1600, 300, 88, 44, C.surface);
  strokeRR(372, 1600, 300, 88, 44, C.surfaceEdge, 2);
  drawStar(420, 1644, 20, true);
  txtOut(starTotal() + ' / ' + (LEVEL_COUNT * 3), 458, 1644, 30, C.cream, 'left', undefined, 2, 'rgba(6,10,18,0.55)');
  /* H10 静音圆钮 */
  fillRR(BTN_HOME_MUTE.x, BTN_HOME_MUTE.y, 96, 96, 48, C.surface);
  strokeRR(BTN_HOME_MUTE.x, BTN_HOME_MUTE.y, 96, 96, 48, C.surfaceEdge, 2);
  const muted = (typeof SFX !== 'undefined' && SFX && SFX.isMuted) ? SFX.isMuted() : false;
  drawMuteIcon(BTN_HOME_MUTE.x + 48, BTN_HOME_MUTE.y + 48, 26, muted);
  /* H10b 背包圆钮（R9d）：外卖箱轮廓 + 库存总数角标 */
  fillRR(BTN_HOME_BAG.x, BTN_HOME_BAG.y, BTN_HOME_BAG.w, BTN_HOME_BAG.h, 48, C.surface);
  strokeRR(BTN_HOME_BAG.x, BTN_HOME_BAG.y, BTN_HOME_BAG.w, BTN_HOME_BAG.h, 48, C.surfaceEdge, 2);
  drawBagIcon(BTN_HOME_BAG.x + BTN_HOME_BAG.w / 2, BTN_HOME_BAG.y + BTN_HOME_BAG.h / 2, 30);
  if (bagTotal() > 0) {
    ctx.beginPath();
    ctx.arc(BTN_HOME_BAG.x + BTN_HOME_BAG.w - 6, BTN_HOME_BAG.y + 10, 22, 0, Math.PI * 2);
    ctx.fillStyle = C.gold; ctx.fill();
    txt(String(bagTotal()), BTN_HOME_BAG.x + BTN_HOME_BAG.w - 6, BTN_HOME_BAG.y + 10, 22, '#1A1206', 'center', 'bold');
  }
  /* S7b：局前装备已取消 —— 道具都在背包里，局内点开就用 */
  txt('道具在背包里 · 局内随时可用', W / 2, 1416, 22, 'rgba(201,212,230,0.55)', 'center', 'normal');
  /* R10-D34：主界面震动开关（与局内同一存储键 xiaochu.vibe） */
  fillRR(BTN_HOME_VIBE.x, BTN_HOME_VIBE.y, BTN_HOME_VIBE.w, BTN_HOME_VIBE.h, 48, C.surface);
  strokeRR(BTN_HOME_VIBE.x, BTN_HOME_VIBE.y, BTN_HOME_VIBE.w, BTN_HOME_VIBE.h, 48, C.surfaceEdge, 2);
  drawVibeIcon(BTN_HOME_VIBE.x + BTN_HOME_VIBE.w / 2, BTN_HOME_VIBE.y + BTN_HOME_VIBE.h / 2);

  drawStationEntry();   /* R12：底部站点招牌条 */
  /* H11 版本水印：仅微信包内需要（网页已有 DOM 水印，不重复画） */
  if (typeof wx !== 'undefined') txt(VER, 1040, 1884, 17, 'rgba(201,212,230,0.30)', 'right', 'normal');
}

/* ---------------- C · 关卡入场过渡卡（1.3s，可点击跳过；裁定 3） ---------------- */
function drawIntro() {
  const p = clamp(1 - S.introT / 1.3, 0, 1);
  let a = 1;
  if (p < 0.14) a = p / 0.14;
  else if (p > 0.84) a = Math.max(0, (1 - p) / 0.16);
  a = easeOutQuad(clamp(a, 0, 1));
  const dy = (1 - easeOutQuad(clamp(p / 0.14, 0, 1))) * 16;
  const levelMode = S.mode === 'level';
  const lv = S.levelCfg || levelCfg(S.level);

  ctx.save();
  ctx.globalAlpha = 0.94 * a;
  ctx.fillStyle = C.night;
  ctx.fillRect(-30, -30, W + 60, H + 60);
  ctx.globalAlpha = a;
  ctx.translate(0, dy);

  /* C1 巨型底号（4.5%） */
  ctx.save();
  ctx.globalAlpha = a * 0.045;
  txt(levelMode ? (S.level < 10 ? '0' + S.level : String(S.level)) : '75', W / 2, 458, 300, C.cream);
  ctx.restore();

  /* C2 序号（字距 12） */
  drawSpaced(levelMode ? 'LEVEL ' + (S.level < 10 ? '0' + S.level : String(S.level)) : 'DAILY PEAK',
    W / 2, 700, 28, 'rgba(255,193,7,0.88)', 12);
  /* C3 关卡名 */
  ctx.save();
  ctx.shadowColor = 'rgba(255,248,225,0.35)';
  ctx.shadowBlur = 22;
  txt(levelMode ? lv.name : '每日高峰', W / 2, 792, 80, C.cream);
  ctx.restore();
  /* C4 参数 */
  txt(levelMode ? (lv.orders + ' 单 · ' + lv.moves + ' 步 · 保温 ' + lv.hot + ' 秒') : '75 秒 · 9 单金牌',
    W / 2, 872, 28, 'rgba(201,212,230,0.75)', 'center', 'normal');
  /* C5 细线 */
  hairline(920, 340, 740);
  /* C6 状态词 */
  txt('准备出发', W / 2, 968, 24, C.orange);
  /* C7 目标行 */
  txt(levelMode ? '目标：送达率 ≥ ' + Math.round((lv.passRate != null ? lv.passRate : LEVEL_PASS_RATE) * 100) + '% 得三星' : '目标：75 秒内送达越多越好',
    W / 2, 1014, 22, 'rgba(201,212,230,0.56)', 'center', 'normal');
  /* C8 进度线（0.18–1.08s 走完） */
  fillRR(290, 1058, 500, 8, 4, 'rgba(255,248,225,0.12)');
  const pp = clamp((p - 0.14) / 0.69, 0, 1);
  if (pp > 0) fillRR(290, 1058, 500 * pp, 8, 4, C.gold);
  /* C9 本关餐品（仅关卡；每日高峰没有「本关」概念） */
  if (levelMode) {
    txt('本关餐品', W / 2, 1130, 20, 'rgba(201,212,230,0.42)', 'center', 'normal');
    /* 42 号：配了 dishSet 的关（当前 L1）按实际单品画；旧关仍画前 kinds 个 0–4 */
    const dishPool = (lv.dishSet && lv.dishSet.length) ? lv.dishSet : null;
    const kinds = dishPool ? dishPool.length : clamp(lv.types != null ? lv.types : TYPES, 1, TYPES);
    for (let i = 0; i < 5; i++) {
      const x = 186 + i * 144;
      const type = dishPool ? (dishPool[i] != null ? dishPool[i] : -1) : i;
      const on = type >= 0 && i < kinds;
      ctx.save();
      if (!on) ctx.globalAlpha = 0.18; /* 变暗 = 本关不会出现（底与图标一起变暗） */
      /* R17-P0A 修订：去掉同色系彩色块，改深色小底（与棋盘格同色 #1C2539），让餐品本身成为主体 */
      fillRR(x, 1170, 96, 96, 22, '#1C2539');
      strokeRR(x, 1170, 96, 96, 22, 'rgba(255,248,225,0.14)', 2);
      if (type >= 0) drawFood(type, x + 48, 1170 + 48, 0.72 * 96); /* drawFood 的 size 是像素边长，不是缩放比 */
      ctx.restore();
      txt(type >= 0 ? FOOD_NAMES[type] : '', x + 48, 1292, 19, on ? 'rgba(201,212,230,0.50)' : 'rgba(201,212,230,0.22)', 'center', 'normal');
    }
  }
  /* C10 跳过提示 */
  txt('点击任意处跳过', W / 2, 1760, 18, 'rgba(201,212,230,0.55)', 'center', 'normal');
  ctx.restore();
}

function drawLevelCells() {
  const rec = recommendLevel();
  const start = S.levelPage * LEVEL_PAGE_SIZE;
  for (let k = 0; k < LEVEL_PAGE_SIZE; k++) {
    const i = start + k;
    if (i >= LEVELS.length) break;
    const b = levelCellRect(k);
    const no = i + 1;
    const unlocked = levelUnlocked(no);
    const stars = starsOf(no);
    const done = stars > 0;
    const isRec = no === rec;
    ctx.save();
    if (isRec) {
      /* 当前推荐：7→1.012 脉动（1.6s 往复），以卡心为原点 */
      const pulse = 1 + 0.012 * Math.sin((frameNow % 1.6) / 1.6 * Math.PI * 2);
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.scale(pulse, pulse);
      ctx.translate(-(b.x + b.w / 2), -(b.y + b.h / 2));
    }
    /* §4.4 三态配色 */
    if (done) {
      const gDone = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    gDone.addColorStop(0, 'rgba(255,193,7,0.12)'); gDone.addColorStop(1, 'rgba(255,193,7,0.05)');
    fillRR(b.x, b.y, b.w, b.h, 24, gDone);
    fillRR(b.x + 14, b.y + 5, b.w - 28, 3, 1.5, 'rgba(255,193,7,0.22)'); /* R27-P0.6 §7.3② */
      strokeRR(b.x, b.y, b.w, b.h, 24, C.gold, 2);
    } else if (unlocked) {
      const gUn = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    gUn.addColorStop(0, 'rgba(255,248,225,0.10)'); gUn.addColorStop(1, 'rgba(255,248,225,0.045)');
    fillRR(b.x, b.y, b.w, b.h, 24, gUn);
    strokeRR(b.x + 1, b.y + 1, b.w - 2, b.h - 2, 23, 'rgba(255,248,225,0.14)', 1); /* R27-P0.6 §7.3④ */
      strokeRR(b.x, b.y, b.w, b.h, 24, 'rgba(255,193,7,0.50)', 2);
    } else {
      const gLock = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
    gLock.addColorStop(0, 'rgba(255,255,255,0.045)'); gLock.addColorStop(1, 'rgba(255,255,255,0.018)');
    fillRR(b.x, b.y, b.w, b.h, 24, gLock);
      strokeRR(b.x, b.y, b.w, b.h, 24, 'rgba(150,165,190,0.20)', 2);
    }
    if (isRec) strokeRR(b.x - 3, b.y - 3, b.w + 6, b.h + 6, 27, C.orange, 3); /* R27-P0.6 §7.3⑤ */

    const cNum = done ? C.gold : unlocked ? C.cream : 'rgba(201,212,230,0.40)';
    const cName = done ? C.cream : unlocked ? 'rgba(201,212,230,0.92)' : 'rgba(201,212,230,0.36)';
    const cStat = done ? 'rgba(255,193,7,0.90)' : unlocked ? 'rgba(201,212,230,0.58)' : 'rgba(201,212,230,0.34)';
    txtOut(no < 10 ? '0' + no : String(no), b.x + 28, b.y + 54, 38, cNum, 'left', undefined, 3, 'rgba(6,10,18,0.50)');
    txt(LEVELS[i].name, b.x + 96, b.y + 54, 26, cName, 'left');
    txt(done ? '最佳 ' + stars + '★' : unlocked ? '未挑战' : '未解锁', b.x + 28, b.y + 112, 20, cStat, 'left', 'normal');
    /* R5：真实数值（单数 / 步数），全部读 LEVELS，不写死 */
    txt(LEVELS[i].orders + ' 单 · ' + LEVELS[i].moves + ' 步', b.x + b.w - (isRec ? 130 : 24), b.y + 112, 19,
      done ? 'rgba(255,193,7,0.62)' : unlocked ? 'rgba(201,212,230,0.42)' : 'rgba(201,212,230,0.28)', 'right', 'normal');

    if (unlocked) {
      for (let k = 0; k < 3; k++) drawStar(b.x + b.w - 148 + k * 42, b.y + 56, 17, k < stars, 'rgba(201,212,230,0.30)');
    } else {
      drawLock(b.x + b.w - 56, b.y + 56, 1.1);
    }
    /* L7f 「下一关」橙标 */
    if (isRec) {
      fillRR(b.x + b.w - 116, b.y + 90, 96, 34, 17, C.orange);
      txt('下一关', b.x + b.w - 68, b.y + 107, 19, '#1A1206', 'center', 'bold');
    }
    ctx.restore();
  }
}

/* S4/T10：翻页按钮（底衬 88×88 + 三角箭头；禁用态降透明、点击不响应） */
function drawPageBtn(btn, dir, enabled) {
  const cx = btn.x + btn.w / 2, cy = btn.y + btn.h / 2, s = LV_PAGE_BTN;
  ctx.save();
  ctx.globalAlpha = enabled ? 1 : 0.28;
  fillRR(cx - s / 2, cy - s / 2, s, s, 26, 'rgba(255,248,225,0.10)');
  strokeRR(cx - s / 2, cy - s / 2, s, s, 26, enabled ? 'rgba(255,193,7,0.55)' : 'rgba(201,212,230,0.24)', 2);
  ctx.fillStyle = enabled ? C.cream : 'rgba(201,212,230,0.55)';
  ctx.beginPath();
  ctx.moveTo(cx - dir * 9, cy - 16);
  ctx.lineTo(cx + dir * 9, cy);
  ctx.lineTo(cx - dir * 9, cy + 16);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLevels() {
  /* S4/T10：页码越界兜底（存档未载入 / 关卡数变化时），定位到推荐关所在页 */
  if (!(S.levelPage >= 0 && S.levelPage < levelPageCount())) S.levelPage = levelPageOf(recommendLevel());
  drawNightBackdrop(SIGNS_LEVELS);
  /* L1 整体压暗 */
  ctx.fillStyle = 'rgba(5,10,18,0.52)';
  ctx.fillRect(-30, -30, W + 60, H + 60);

  /* L2 左上返回主界面 */
  fillRR(48, 96, 88, 88, 26, 'rgba(255,248,225,0.10)');
  strokeRR(48, 96, 88, 88, 26, 'rgba(201,212,230,0.30)', 2);
  ctx.strokeStyle = C.cream;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(100, 140); ctx.lineTo(84, 140); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(84, 140); ctx.lineTo(94, 130); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(84, 140); ctx.lineTo(94, 150); ctx.stroke();
  ctx.lineCap = 'butt';

  /* L3 标题 */
  ctx.save();
  ctx.shadowColor = 'rgba(255,193,7,0.40)';
  ctx.shadowBlur = 18;
  txt('关卡挑战', W / 2, 140, 48, C.gold);
  ctx.restore();

  /* L4 累计星星 */
  drawStar(946, 140, 13, true);
  txt(starTotal() + ' / ' + (LEVEL_COUNT * 3), 1032, 140, 24, 'rgba(201,212,230,0.86)', 'right');

  /* L5 通关进度条（已通关数，不是星数） */
  fillRR(120, 206, 840, 12, 6, 'rgba(255,248,225,0.10)');
  const cleared = clearedLevels();
  if (cleared > 0) fillRR(120, 206, 840 * cleared / LEVEL_COUNT, 12, 6, C.gold);

  /* L6 规则说明 */
  txt('通关上一关（≥1★）解锁下一关', W / 2, 252, 20, 'rgba(201,212,230,0.62)', 'center', 'normal');

  drawLevelCells();

  /* S4/T10 翻页：页码 + 左右按钮（首页禁左、末页禁右；统计行仍为全局） */
  const pc = levelPageCount(), pg = S.levelPage;
  drawPageBtn(BTN_LV_PREV, -1, pg > 0);
  drawPageBtn(BTN_LV_NEXT, 1, pg < pc - 1);
  txt((pg + 1) + ' / ' + pc, W / 2, 1302, 34, C.cream, 'center', 'bold');

  /* L8 统计行 */
  txt('已通关 ' + cleared + '/' + LEVEL_COUNT + ' · 累计星星 ' + starTotal() + '/' + (LEVEL_COUNT * 3),
    W / 2, 1596, 22, 'rgba(201,212,230,0.70)', 'center', 'normal');

  /* L9 底部返回主界面 */
  fillRR(340, 1642, 400, 96, 28, 'rgba(255,248,225,0.10)');
  strokeRR(340, 1642, 400, 96, 28, 'rgba(255,248,225,0.24)', 2);
  txt('返回主界面', 540, 1690, 32, C.cream);
}


/* R27-P0.6 §7.5③：结算按钮区底衬四边羽化 —— 外侧 5 圈递减 alpha 描边，中心不透明度不变 */
function softPanel(x, y, w, h, r, alpha) {
  const ring = [[4, 0.62], [12, 0.46], [20, 0.30], [28, 0.18], [36, 0.08]];
  for (let i = 0; i < ring.length; i++) {
    ctx.save();
    ctx.globalAlpha = alpha * ring[i][1];
    strokeRR(x - ring[i][0], y - ring[i][0], w + ring[i][0] * 2, h + ring[i][0] * 2,
      r + ring[i][0], '#06090F', 8);
    ctx.restore();
  }
  fillRR(x, y, w, h, r, 'rgba(6,9,15,' + alpha + ')');
}

/* S5：每日冲分结算页（不显示星级/通关，只显示分数与奖励） */
/* S6：无尽挑战结算页（分数 / 波数 / 送达 / 复活） */
function drawEndlessOver() {
  ctx.fillStyle = 'rgba(6,11,20,0.94)';
  ctx.fillRect(-30, -30, W + 60, H + 60);
  const score = S.endlessScore || 0;
  const best = S.endlessBest || 0;
  txt('无尽挑战', W / 2, 360, 56, C.gold);
  txt(String(score), W / 2, 520, 120, '#FFE082');
  txt('分', W / 2, 612, 30, 'rgba(255,220,150,0.85)');
  txt('历史最高 ' + best + ' 分', W / 2, 690, 28, '#FFF0C0');
  const rows = [
    '到达第 ' + (S.endlessWave || 1) + ' 波',
    '送达 ' + (S.endlessDelivered || 0) + ' 单 · 最高连击 ' + (S.maxCombo || 0),
    '金币 +' + (S.endlessCoin || 0) + (S.endlessCoin >= 200 ? '（单局上限）' : ''),
  ];
  for (let i = 0; i < rows.length; i++) txt(rows[i], W / 2, 770 + i * 62, 30, '#FFF0D0');
  if (S.endlessCanRevive) {
    fillRR(ENDLESS_REVIVE.x, ENDLESS_REVIVE.y, ENDLESS_REVIVE.w, ENDLESS_REVIVE.h, 26, 'rgba(102,187,106,0.22)');
    strokeRR(ENDLESS_REVIVE.x, ENDLESS_REVIVE.y, ENDLESS_REVIVE.w, ENDLESS_REVIVE.h, 26, 'rgba(102,187,106,0.85)', 3);
    txt('复活 · 消耗保温箱 ×1（现有 ' + INV.vault + '）', ENDLESS_REVIVE.x + ENDLESS_REVIVE.w / 2, ENDLESS_REVIVE.y + 60, 30, '#B9F6CA');
    txt('复活后从第 ' + ((S.endlessWave || 1) + 1) + ' 波继续', W / 2, ENDLESS_REVIVE.y + 120, 22, 'rgba(200,255,210,0.7)');
  } else {
    txt(S.revived ? '本局复活已用过' : '保温箱不足，不能复活', W / 2, 1160, 26, 'rgba(255,180,160,0.8)');
  }
  fillRR(ENDLESS_HOME.x, ENDLESS_HOME.y, ENDLESS_HOME.w, ENDLESS_HOME.h, 26, 'rgba(255,255,255,0.10)');
  strokeRR(ENDLESS_HOME.x, ENDLESS_HOME.y, ENDLESS_HOME.w, ENDLESS_HOME.h, 26, 'rgba(255,255,255,0.28)', 2);
  txt('回主界面', ENDLESS_HOME.x + ENDLESS_HOME.w / 2, ENDLESS_HOME.y + 46, 30, '#FFF0D0');
}

function drawDailyOver() {
  /* 结算页压暗整屏（含 HUD 下方的棋盘），避免订单卡/教学条透出 */
  ctx.fillStyle = 'rgba(6,11,20,0.94)';
  ctx.fillRect(-30, -30, W + 60, H + 60);
  const score = S.dailyScore || 0;
  const board = boardLoad(BOARD_SCORE_KEY);
  const hist = board.length ? (board[0].score || 0) : 0;
  txt('每日冲分', W / 2, 330, 56, C.gold);
  txt(String(score), W / 2, 470, 120, '#FFE082');
  txt('分', W / 2, 560, 30, 'rgba(255,220,150,0.85)');
  txt('今日最佳 ' + (S.dailyBest || 0) + ' · 历史最高 ' + hist, W / 2, 640, 26, '#FFF0C0');
  const fresh = Math.round((S.dailyFresh || 0) * 100);
  const rows = [
    '送达 ' + (S.delivered || 0) + ' / ' + DAILY_ORDERS + ' 单',
    '平均保温 ' + fresh + '%',
    '特殊块 ' + (S.dailySp || 0) + ' 次 · 最高连锁 ' + (S.dailyCombo || 0),
    '剩余步数 ' + (S.dailyMovesLeft || 0) + ' 步',
  ];
  for (let i = 0; i < rows.length; i++) {
    txt(rows[i], W / 2, 740 + i * 66, 30, '#FFF0D0');
  }
  if (S.dailyReward > 0) {
    fillRR(W / 2 - 260, 1010, 520, 92, 46, 'rgba(255,193,7,0.16)');
    strokeRR(W / 2 - 260, 1010, 520, 92, 46, 'rgba(255,193,7,0.55)', 2);
    txt('奖励 +' + S.dailyReward + ' 金币', W / 2, 1066, 36, C.gold);
  } else {
    txt('本档奖励今日已领', W / 2, 1056, 24, 'rgba(255,220,170,0.6)');
  }
  const left = dailyRunsLeft();
  txt(left > 0 ? '今日剩余 ' + left + ' 次' : '今日次数已用完', W / 2, 1170, 24,
    left > 0 ? 'rgba(255,220,170,0.7)' : '#FF8A80');
  if (left > 0) drawButton(BTN_RESTART, '再来一局', 'gold');
  else fillRR(BTN_RESTART.x, BTN_RESTART.y, BTN_RESTART.w, BTN_RESTART.h, 26, 'rgba(120,120,120,0.35)');
  fillRR(BTN_OVER_HOME.x, BTN_OVER_HOME.y, BTN_OVER_HOME.w, BTN_OVER_HOME.h, 26, 'rgba(255,255,255,0.10)');
  strokeRR(BTN_OVER_HOME.x, BTN_OVER_HOME.y, BTN_OVER_HOME.w, BTN_OVER_HOME.h, 26, 'rgba(255,255,255,0.28)', 2);
  txt('回主界面', BTN_OVER_HOME.x + BTN_OVER_HOME.w / 2, BTN_OVER_HOME.y + 60, 32, '#FFF0D0');
}

function drawOver() {
  ctx.fillStyle = 'rgba(6,11,20,0.88)'; /* R27-P0.6 §8.1#20 */
  ctx.fillRect(-30, -30, W + 60, H + 60);
  if (S.mode === 'level') { drawLevelOver(); return; }
  if (S.mode === 'daily') { drawDailyOver(); return; }
  if (S.mode === 'endless') { drawEndlessOver(); return; }
  const stars = S.stars;
  /* 结算标题按星级换 */
  const title = stars >= 3 ? '金牌骑手 · 目标达成'
    : stars === 2 ? '达标骑手'
    : stars === 1 ? '新手上路'
    : '再接再厉';
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 10;
  txt(title, W / 2, 356, 64, C.gold);
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    if (i < stars) { /* R27-P0.6 §8.1#22：只给点亮星加发光 */
      ctx.save();
      ctx.shadowColor = 'rgba(255,193,7,0.35)';
      ctx.shadowBlur = 18;
      drawStar(W / 2 - 130 + i * 130, 520, 52, true);
      ctx.restore();
    } else drawStar(W / 2 - 130 + i * 130, 520, 52, false);
  }
  const fresh = Math.round(S.avgFresh * 100);
  const need = Math.max(0, GOAL_DELIVERED - S.delivered);
  txt('完成订单 ' + S.delivered + ' 单 · 目标 ' + GOAL_DELIVERED + ' 单', W / 2, 690, 34, '#FFF0D0', 'center', 'normal');
  /* 目标达成状态：已达成金色 / 未达成写明还差几单 */
  txt(need === 0 ? '目标已达成 · 金牌线 OK' : '目标未达成 · 还差 ' + need + ' 单', W / 2, 736, 26,
    need === 0 ? C.gold : '#9FB0C8', 'center', 'normal');
  /* Mode A：超过金牌线后新增「超金牌 N 单」行（金色）；下面四行整体下移 52px 让位 */
  const over = S.delivered - GOAL_DELIVERED;
  const dy = over > 0 ? 52 : 0;
  if (over > 0) txt('超金牌 ' + over + ' 单', W / 2, 782, 30, C.gold, 'center', 'normal');
  txt('平均保温 ' + fresh + '%', W / 2, 790 + dy, 34, fresh >= 45 ? '#FFF0D0' : '#FFCC80', 'center', 'normal');
  txt('差评 ' + S.bad + ' 单', W / 2, 844 + dy, 34, S.bad > 0 ? '#FF8A80' : '#FFF0D0', 'center', 'normal');
  /* R6：特殊块贡献行（K = 本局 AOE 入库份数）；有则后续行整体下移 54px */
  const spTotal = S.spCnt.rocket + S.spCnt.rainbow + S.spCnt.bomb;
  const dk = (S.spK > 0 || spTotal > 0) ? 108 : 0;
  if (spTotal > 0) txt('抄近路 ' + S.spCnt.rocket + ' 次 · 团购 ' + S.spCnt.rainbow + ' 次 · 扫楼 ' + S.spCnt.bomb + ' 次', W / 2, 898 + dy, 26, '#FFF0C0', 'center', 'normal');
  if (S.spK > 0) txt('特殊块炸出 ' + S.spK + ' 份', W / 2, 938 + dy, 24, '#FFE082', 'center', 'normal');
  txt('金币 ' + S.coins + '（星级奖励 +' + STAR_BONUS[stars] + '）', W / 2, 898 + dy + dk, 34, '#FFE7B8', 'center', 'normal');
  const why = stars < 3 && S.delivered >= STAR_MIN[3] && S.avgFresh < FRESH_3
    ? '三星差平均保温：要 ≥' + Math.round(FRESH_3 * 100) + '%，这局 ' + fresh + '%'
    : '';
  if (why) txt(why, W / 2, 946 + dy + dk, 24, '#FFCC80', 'center', 'normal');
  const msg = stars >= 3 ? '爆单王者，站长都看呆了'
    : stars === 2 ? '还不错，再来一单？'
    : stars === 1 ? '保温条再快一点'
    : '先熟悉一下棋盘吧';
  txt(msg, W / 2, (why ? 992 : 960) + dy + dk, 26, 'rgba(255,220,170,0.75)', 'center', 'normal');
  softPanel(90, 1528, 900, 236, 40, 0.92); /* R27-P0.6：P0.5 底衬 + 四边羽化 */
  drawButton(BTN_RESTART, '再来一局', 'gold');
  /* 裁定 2：Mode A 结算页补「返回主界面」，否则玩完只能刷新页面 */
  drawButton(BTN_OVER_HOME, '返回主界面', 'ghost');
  txt('成绩：' + S.delivered + ' 单送达 / ' + fresh + '% 平均保温 / ' + S.bad + ' 单差评', W / 2, 1782, 24, 'rgba(255,220,170,0.6)', 'center', 'normal');
}

/* Mode B 结算：裁定 1 的判定顺序 → 标题/星/文案；三按钮：重玩本关 / 下一关（已解锁）/ 返回关卡 */
function drawLevelOver() {
  const stars = S.stars;
  const lv = S.levelCfg;
  const fresh = Math.round(S.avgFresh * 100);
  const total = lv.orders;
  const rate = total > 0 ? Math.round(S.delivered / total * 100) : 0;
  const movesOut = S.levelEndReason === 'moves';
  const title = stars >= 3 ? '完美通关' : stars === 2 ? '关卡完成' : stars === 1 ? '险过' : '未过关';

  /* P0-1（v0.98.13）：关卡名上移、80px 标题下移，两行之间留 ≥12px */
  txt('第 ' + S.level + ' 关 · ' + lv.name, W / 2, 282, 32, '#FFD9A8', 'center', 'normal');
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 10;
  txt(title, W / 2, 410, 80, stars > 0 ? C.gold : '#FF8A80');
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    if (i < stars) { /* R27-P0.6 §8.1#22：只给点亮星加发光 */
      ctx.save();
      ctx.shadowColor = 'rgba(255,193,7,0.35)';
      ctx.shadowBlur = 18;
      drawStar(W / 2 - 130 + i * 130, 520, 50, true);
      ctx.restore();
    } else drawStar(W / 2 - 130 + i * 130, 520, 50, false);
  }
  txt('已送达 ' + S.delivered + ' / ' + total + ' 单（' + rate + '%）', W / 2, 648, 44, '#FFF0D0');

  /* 1★ 若因步数耗尽（裁定 1 第③条）→ 黄标文案；其余按星级给一句话 */
  let msg, msgColor;
  if (stars >= 3) { msg = '全部送达 · 保温达标 · 用时达标'; msgColor = C.gold; }
  else if (stars === 2) { msg = '全部订单送达'; msgColor = 'rgba(255,220,170,0.8)'; }
  else if (stars === 1) {
    msg = movesOut
      ? '险过 · 步数用完 · 还有 ' + Math.max(0, total - S.delivered - S.refused) + ' 单没送完'
        + (S.refused > 0 ? '（含拒单 ' + S.refused + '）' : '')
      : '险过 · 送达率 ≥ ' + Math.round((lv.passRate != null ? lv.passRate : LEVEL_PASS_RATE) * 100) + '%';
    msgColor = '#FFD54F';
  } else {
    msg = '未过关：送达率需 ≥ ' + Math.round((lv.passRate != null ? lv.passRate : LEVEL_PASS_RATE) * 100) + '%（这次 ' + rate + '%）';
    msgColor = '#FFCC80';
  }
  txt(msg, W / 2, 700, 26, msgColor, 'center', 'normal');

  /* A5（32 §3.6-A）：结算三段式——①主结论（标题 80 / 送达率 44 / 金币 36）
   * ②次级两行小字 24px（用时+步数+保温 / 差评+特殊块）③按钮区不动 */
  const t3 = lv.t3;
  const spTot = S.spCnt.rocket + S.spCnt.rainbow + S.spCnt.bomb;
  const line1 = '用时 ' + S.elapsed.toFixed(1) + 's'
    + (t3 != null ? '（3★ 需 ≤ ' + t3 + 's）' : '')
    + ' · 剩余步数 ' + S.moves + ' · 平均保温 ' + fresh + '%';
  const line2 = '差评 ' + S.bad + ' 单'
    + (spTot > 0 ? ' · 抄近路 ' + S.spCnt.rocket + ' · 团购 ' + S.spCnt.rainbow + ' · 扫楼 ' + S.spCnt.bomb : '')
    + (S.spK > 0 ? ' · 特殊块炸出 ' + S.spK + ' 份' : '');
  txt(line1, W / 2, 760, 24, 'rgba(210,225,245,0.78)', 'center', 'normal');
  txt(line2, W / 2, 798, 24, S.bad > 0 ? '#FF8A80' : 'rgba(210,225,245,0.78)', 'center', 'normal');
  ctx.save();
  ctx.shadowColor = 'rgba(255,193,7,0.30)';
  ctx.shadowBlur = 14;
  txt('金币 ' + S.coins + '（星级奖励 +' + STAR_BONUS[stars] + '）', W / 2, 856, 36, '#FFE7B8', 'center', 'normal');
  ctx.restore();
  const bestHist = starsOf(S.level); /* R8-5：0★ 但历史已解锁时，不能再说「未过关 · 再来一次」 */
  txt(stars > 0 ? '解锁：第 ' + Math.min(LEVEL_COUNT, S.level + 1) + ' 关'
    : (bestHist > 0 ? '本局未过 · 历史最好 ' + bestHist + '★' : '未过关 · 重玩本关再试一次'),
    W / 2, 908, 24, stars > 0 ? 'rgba(150,230,240,0.9)' : 'rgba(255,220,170,0.7)', 'center', 'normal');
  /* N2：拒单行 */
  if (S.refused > 0) txt('本局有拒单 ×' + S.refused + ' · 最高 1★', W / 2, 950, 22, '#FFB74D', 'center', 'normal');
  /* v0.98.15（35 §5.3）：失败卡兜底引导 —— 未过关时告诉玩家「存不下」是可升级的 */
  if (stars === 0) {
    txt('站点升级能多存几份（当前 ' + currentPoolCap() + '/' + POOL_CAP_MAX + ' 格）',
      W / 2, 982, 22, 'rgba(255,210,150,0.85)', 'center', 'normal');
  }
  /* v0.98.16：结算页不再重复画「备餐台 N/cap」（局内横带已有；失败卡兜底引导仍保留） */

  softPanel(90, 1484, 900, 320, 40, 0.92); /* R27-P0.6：P0.5 底衬 + 四边羽化 */
  drawButton(LV_BTN_REPLAY, '重玩本关', stars > 0 ? 'ghost' : 'gold');
  /* R4 裁定：「下一关」按常驻存档（starsOf >= 1），不按本局成绩 —— 已解锁的关不该因为
   * 本局 0★ 而被藏起来（与 11-ModeB关卡规格.md 一致） */
  if (starsOf(S.level) >= 1 && S.level < LEVEL_COUNT) drawButton(LV_BTN_NEXT, '下一关', 'gold');
  drawButton(LV_BTN_BACK, '返回关卡', 'ghost');
}

let hint = null;
window.addEventListener('keydown', function (e) {
  if (e.key === 'h' || e.key === 'H') {
    if (S.phase === 'playing' && !S.busy) {
      hint = findHint();
      if (hint) hint.t = 3;
    }
  }
});


/* ==================================================================== *
 * R12：19 局外站点经营 P0（存档 / 升级扣费 / 入口 / 面板 / 任务 / 成就）
 * 平衡红线：Mode A lifeB 恒 0；Mode B lifeB 上限 1.5s；金币倍率封顶 +15%；
 *           S7b 起道具条固定 6 件、与槽位无关：Lv5 的实际增量是仓库 2→3 格、产速 10.5→10h。
 * ==================================================================== */
const STATION_KEY = 'xiaochu.station';
const TASKS_KEY = 'xiaochu.tasks';
const ACHV_KEY = 'xiaochu.achv';
const STATION_UP = [0, 150, 250, 400, 600, 850, 1150, 1500, 1900, 2400];
const STATION_CUM = [0, 150, 400, 800, 1400, 2250, 3400, 4900, 6800, 9200];
const STATION_BUFF = [
  { lv: 1, coin: 0.00, lifeB: 0.0, slot: 2, task: 0.00, note: '开业' },
  { lv: 2, coin: 0.02, lifeB: 0.0, slot: 2, task: 0.00, note: '金币 +2%' },
  { lv: 3, coin: 0.02, lifeB: 0.5, slot: 2, task: 0.00, note: '关卡保温 +0.5s' },
  { lv: 4, coin: 0.04, lifeB: 0.5, slot: 2, task: 0.00, note: '金币 +4%' },
  { lv: 5, coin: 0.04, lifeB: 0.5, slot: 3, task: 0.00, note: '仓库 +1 · 产速 10h/件' },
  { lv: 6, coin: 0.04, lifeB: 1.0, slot: 3, task: 0.00, note: '关卡保温 +1.0s' },
  { lv: 7, coin: 0.06, lifeB: 1.0, slot: 3, task: 0.00, note: '金币 +6%' },
  { lv: 8, coin: 0.06, lifeB: 1.0, slot: 3, task: 0.10, note: '任务金币 +10%' },
  { lv: 9, coin: 0.06, lifeB: 1.5, slot: 3, task: 0.10, note: '关卡保温 +1.5s' },
  { lv: 10, coin: 0.10, lifeB: 1.5, slot: 3, task: 0.10, note: '满级' }
];
const STAFF_DEFS = {
  aq: { name: '阿强', hire: 600, up: [400, 700], coin: [0.02, 0.03, 0.05], desc: '每局金币 +2/3/5%' },
  xy: { name: '小雨', hire: 900, up: [500, 900], task: [0.10, 0.20, 0.30], desc: '每日任务金币 +10/20/30%' },
  lz: { name: '老周', hire: 1200, up: [600, 1000], first: [0.05, 0.10, 0.15], desc: '关卡首通金币 +5/10/15%' }
};
const TASK_POOL = [
  { id: 't1', desc: '累计送达 8 单', target: 8, reward: 50, kind: 'deliver' },
  { id: 't2', desc: '完成 3 局', target: 3, reward: 40, kind: 'runs' },
  { id: 't3', desc: '完成 1 局 3★', target: 1, reward: 80, kind: 'star3' },
  { id: 't4', desc: '使用 1 次道具', target: 1, reward: 50, kind: 'item' },
  { id: 't5', desc: '累计送达 15 单', target: 15, reward: 70, kind: 'deliver' },
  { id: 't6', desc: '单局金币 ≥60', target: 1, reward: 50, kind: 'coins60' }
];
const ACHV_DEFS = [
  { id: 'a1', desc: '首次 3★', target: 1, reward: 100, kind: 'star3once' },
  { id: 'a2', desc: '累计送达 100 单', target: 100, reward: 200, kind: 'deliver' },
  { id: 'a3', desc: '单局送达 12 单', target: 12, reward: 150, kind: 'maxDeliver' },
  { id: 'a4', desc: '通关 10 关', target: 10, reward: 150, kind: 'cleared' },
  { id: 'a5', desc: '首次关卡 3★', target: 1, reward: 120, kind: 'levelStar3' },
  { id: 'a6', desc: '累计送达 500 单', target: 500, reward: 300, kind: 'deliver' },
  { id: 'a7', desc: '站点升到 Lv5', target: 5, reward: 100, kind: 'stationLv' },
  { id: 'a8', desc: '累计使用道具 20 次', target: 20, reward: 120, kind: 'itemUse' }
];
const BTN_STATION = { x: 40, y: 1740, w: 1000, h: 140 };  /* 32 P4：离底 40 */
const STATION_BACK = { x: 48, y: 96, w: 88, h: 88 };
const STATION_UP_BTN = { x: 700, y: 492, w: 280, h: 92 };
const STATION_CARD = { x: 40, y: 480, w: 1000, h: 120 }; /* R23-B：Lv 卡移到场景下方，场景 150–470 完整可见 */

let STATION = { v: 1, lv: 1, staff: { aq: 0, xy: 0, lz: 0 }, decor: [] };
let TASKS = { v: 1, date: '', ids: [], prog: {}, claimed: [], runs: 0 };
let ACHV = { v: 1, ids: [], prog: {} };

function numOr(v, def, lo, hi) {
  const n = Number(v);
  if (!isFinite(n)) return def;
  return clamp(Math.floor(n), lo, hi);
}
function stationBuf() { return STATION_BUFF[clamp(STATION.lv, 1, 10) - 1]; }
function stationLifeB() { return S.mode === 'level' ? stationBuf().lifeB : 0; } /* Mode A 恒 0 */
function staffCoinPct() { const s = STATION.staff.aq | 0; return s > 0 ? STAFF_DEFS.aq.coin[s - 1] : 0; }
function staffTaskPct() { const s = STATION.staff.xy | 0; return s > 0 ? STAFF_DEFS.xy.task[s - 1] : 0; }
function staffFirstPct() { const s = STATION.staff.lz | 0; return s > 0 ? STAFF_DEFS.lz.first[s - 1] : 0; }
function stationCoinPct() { return Math.min(0.15, stationBuf().coin + staffCoinPct()); }
function stationTaskPct() { return stationBuf().task + staffTaskPct(); }

function loadStation() {
  /* R15-B4：原地重置（不重新赋值 STATION），避免外部缓存的旧引用失效 */
  STATION.v = 1;
  STATION.lv = 1;
  if (!STATION.staff || typeof STATION.staff !== 'object') STATION.staff = { aq: 0, xy: 0, lz: 0 };
  STATION.staff.aq = 0; STATION.staff.xy = 0; STATION.staff.lz = 0;
  STATION.poolCapLv = 0; /* v0.98.14：混装池容量升级等级（0..4），旧档默认 0 */
  if (!Array.isArray(STATION.decor)) STATION.decor = [];
  STATION.decor.length = 0;
  /* 41 §9.1：产线三字段（旧档无 lastTick → 0，首次 tick 设为 now，不补发离线产出） */
  STATION.lastTick = 0; STATION.stock = 0; STATION.stockId = '';
  let raw = null;
  try { raw = STORE.get(STATION_KEY); } catch (e) { raw = null; }
  if (!raw) {
    /* v0.98.15：新玩家首次进站点 —— 备餐台已升 1 级（14 格），避免开局只有 10 格（35 §5.1） */
    STATION.poolCapLv = 2;
    return;
  }
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return;
    STATION.lv = numOr(o.lv, 1, 1, 10);
    /* v0.98.19：poolCapLv 改为「只由站点等级推导」的派生值 —— 无条件按 lv 重算，
     * 存档里若残留旧字段也一律忽略（单一真源 = STATION.lv） */
    STATION.poolCapLv = clamp(2 + Math.floor((STATION.lv - 1) / 3), 2, 4);
    const st = (o.staff && typeof o.staff === 'object') ? o.staff : {};
    ['aq', 'xy', 'lz'].forEach(function (id) { STATION.staff[id] = numOr(st[id], 0, 0, 3); });
    if (Array.isArray(o.decor)) o.decor.forEach(function (d) {
      if (typeof d === 'string' && STATION.decor.indexOf(d) < 0) STATION.decor.push(d);
    });
    const lt = Number(o.lastTick);
    STATION.lastTick = (isFinite(lt) && lt > 0) ? Math.floor(lt) : 0;
    const sq = Number(o.stock);
    STATION.stock = (isFinite(sq) && sq >= 0) ? Math.min(prodCap(STATION.lv), Math.floor(sq)) : 0;
    STATION.stockId = (typeof o.stockId === 'string' && ITEM_IDS.indexOf(o.stockId) >= 0) ? o.stockId : '';
  } catch (e) { /* 坏档已在上方重置为默认 */ }
}
function saveStation() {
  try {
    /* v0.98.19：poolCapLv 是派生值，不落盘（旧档残留字段读时已被忽略） */
    const o = Object.assign({}, STATION);
    delete o.poolCapLv;
    STORE.set(STATION_KEY, JSON.stringify(o));
  } catch (e) {}
}

/* ===== 41 号 T19：站点按时间生产（挂机产出） =====
 * 红线：金币不买道具；道具唯一来源 = 站点产出 + 签到/广告/任务等小额补充。
 * 关键防作弊点：dt clamp 到「空仓→满仓」时长，改系统时钟最多拿满仓那一批。 */
const HOUR_MS = 3600000;
const STATION_PROD_T = [12, 11.5, 11, 10.5, 10, 9.5, 9, 8.5, 8, 8];   /* 小时/件（41 §5.3） */
const STATION_PROD_CAP = [2, 2, 2, 2, 3, 3, 3, 3, 3, 4];               /* 仓库容量（41 §5.3） */
function prodMs(lv) { return STATION_PROD_T[clamp(lv, 1, 10) - 1] * HOUR_MS; }
function prodCap(lv) { return STATION_PROD_CAP[clamp(lv, 1, 10) - 1]; }
function stationStock() { return STATION.stock | 0; }
function stationProdPool() {
  const out = [];
  for (let i = 0; i < ITEM_IDS.length; i++) {
    const d = ITEM_DEFS[ITEM_IDS[i]];
    if (STATION.lv >= (d.unlock || 1)) out.push({ id: ITEM_IDS[i], w: d.weight });
  }
  return out;
}
function pickStockId() {
  const pool = stationProdPool();
  let total = 0;
  for (let i = 0; i < pool.length; i++) total += pool[i].w;
  if (!total) return 'hotbox';
  let r = Math.random() * total;
  for (let i = 0; i < pool.length; i++) { r -= pool[i].w; if (r <= 0) return pool[i].id; }
  return pool[0].id;
}
/* 离线结算：进游戏 / 打开站点面板 / 打开背包 / 主界面每帧兜底各跑一次（幂等） */
function tickStation(now) {
  now = (now == null) ? Date.now() : now;
  const T = prodMs(STATION.lv), CAP = prodCap(STATION.lv);
  if (!(STATION.lastTick > 0)) { STATION.lastTick = now; return 0; }
  if (stationStock() >= CAP) { STATION.lastTick = now; return 0; }   /* 满仓停产，刷新基准 */
  const dt = Math.min(Math.max(0, now - STATION.lastTick), T * CAP); /* clamp 防改时钟 */
  const n = Math.floor(dt / T);
  if (n <= 0) return 0;
  const before = stationStock();
  if (!STATION.stockId) STATION.stockId = pickStockId();
  STATION.stock = Math.min(CAP, before + n);
  STATION.lastTick += n * T;
  if (stationStock() >= CAP) STATION.lastTick = now;    /* 满了不再累积 */
  if (stationStock() !== before) saveStation();
  return stationStock() - before;
}
/* 收菜：优先收当前批次，背包满则拒收（不转金币）。返回实际收下件数，-1 = 拒收 */
function stationTake() {
  const n = stationStock();
  if (n <= 0) return 0;
  const id = (ITEM_IDS.indexOf(STATION.stockId) >= 0) ? STATION.stockId : pickStockId();
  STATION.stockId = id;
  const before = INV[id] | 0;
  if (before >= ITEM_MAX) { toast('背包已满，先用几件再来收', '#FFE082'); return -1; }
  const got = Math.min(n, ITEM_MAX - before);
  INV[id] = before + got;
  saveVault();
  STATION.stock = n - got;
  STATION.lastTick = Date.now();
  if (stationStock() <= 0) { STATION.stock = 0; STATION.stockId = pickStockId(); }
  saveStation();
  if (got > 0) {
    toast('本店新到 ' + got + ' 件「' + (ITEM_DEFS[id].name) + '」', '#66BB6A');
    vibe('light');
  }
  return got;
}
/* 状态条文案（41 §5.5） */
function stationProdStatus(now) {
  now = (now == null) ? Date.now() : now;
  const lv = STATION.lv, cap = prodCap(lv), T = prodMs(lv), st = stationStock();
  const id = ITEM_IDS.indexOf(STATION.stockId) >= 0 ? STATION.stockId : pickStockId();
  const name = (ITEM_DEFS[id] || {}).name || '保温箱';
  if (st >= cap) return { full: true, id: id, text: '仓库已满 ' + st + '/' + cap + ' · 停产', name: name, cap: cap, stock: st };
  const left = Math.max(0, T - Math.max(0, now - (STATION.lastTick || now)));
  const hh = Math.floor(left / HOUR_MS), mm = Math.floor((left % HOUR_MS) / 60000);
  return {
    full: false, text: '生产中 ' + st + '/' + cap + ' · 下一件 ' + (hh < 10 ? '0' + hh : hh) + ':' + (mm < 10 ? '0' + mm : mm),
    id: id, name: name, cap: cap, stock: st,
  };
}

function dailyTaskIds(dateStr) {
  let h = 0;
  for (let i = 0; i < dateStr.length; i++) h = (h * 31 + dateStr.charCodeAt(i)) >>> 0;
  const pick = [];
  for (let i = 0; i < 3; i++) {
    let k = (h + i * 2654435761) % TASK_POOL.length;
    while (pick.indexOf(TASK_POOL[k].id) >= 0) k = (k + 1) % TASK_POOL.length;
    pick.push(TASK_POOL[k].id);
  }
  return pick;
}
function taskDef(id) { for (let i = 0; i < TASK_POOL.length; i++) if (TASK_POOL[i].id === id) return TASK_POOL[i]; return null; }
function loadTasks() {
  /* R15-B4：原地重置（数组清空 + prog 逐键删），保持 TASKS 对象身份 */
  TASKS.v = 1;
  TASKS.date = '';
  if (!Array.isArray(TASKS.ids)) TASKS.ids = [];
  TASKS.ids.length = 0;
  if (!TASKS.prog || typeof TASKS.prog !== 'object') TASKS.prog = {};
  for (const k in TASKS.prog) delete TASKS.prog[k];
  if (!Array.isArray(TASKS.claimed)) TASKS.claimed = [];
  TASKS.claimed.length = 0;
  TASKS.runs = 0;
  let raw = null;
  try { raw = STORE.get(TASKS_KEY); } catch (e) { raw = null; }
  if (raw) {
    try {
      const o = JSON.parse(raw);
      if (o && typeof o === 'object') {
        TASKS.date = typeof o.date === 'string' ? o.date : '';
        if (Array.isArray(o.ids)) o.ids.forEach(function (id) { if (taskDef(id) && TASKS.ids.indexOf(id) < 0) TASKS.ids.push(id); });
        if (o.prog && typeof o.prog === 'object') {
          TASKS.ids.forEach(function (id) { TASKS.prog[id] = numOr(o.prog[id], 0, 0, taskDef(id).target); });
        }
        if (Array.isArray(o.claimed)) o.claimed.forEach(function (id) { if (TASKS.ids.indexOf(id) >= 0 && TASKS.claimed.indexOf(id) < 0) TASKS.claimed.push(id); });
        TASKS.runs = numOr(o.runs, 0, 0, 9999);
      }
    } catch (e) { /* 逐字段坏档回退：保持空 tasks，下面按日期重摇 */ }
  }
  const today = todayStr();
  if (TASKS.date !== today) {
    TASKS.date = today;
    TASKS.ids.length = 0;
    dailyTaskIds(today).forEach(function (id) { TASKS.ids.push(id); });
    for (const pk in TASKS.prog) delete TASKS.prog[pk];
    TASKS.claimed.length = 0;
    TASKS.runs = 0;
    TASKS.ids.forEach(function (id) { TASKS.prog[id] = 0; });
    saveTasks();
    return;
  }
  /* 同日补抽（ids 不足 3 条时） */
  const all = dailyTaskIds(today);
  all.forEach(function (id) { if (TASKS.ids.length < 3 && TASKS.ids.indexOf(id) < 0) { TASKS.ids.push(id); TASKS.prog[id] = TASKS.prog[id] || 0; } });
  TASKS.ids.forEach(function (id) { if (TASKS.prog[id] == null) TASKS.prog[id] = 0; });
}
function saveTasks() { try { STORE.set(TASKS_KEY, JSON.stringify(TASKS)); } catch (e) {} }

function loadAchv() {
  /* R15-B4：原地重置，保持 ACHV 对象身份 */
  ACHV.v = 1;
  if (!Array.isArray(ACHV.ids)) ACHV.ids = [];
  ACHV.ids.length = 0;
  if (!ACHV.prog || typeof ACHV.prog !== 'object') ACHV.prog = {};
  for (const k in ACHV.prog) delete ACHV.prog[k];
  let raw = null;
  try { raw = STORE.get(ACHV_KEY); } catch (e) { raw = null; }
  if (!raw) return;
  try {
    const o = JSON.parse(raw);
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o.ids)) o.ids.forEach(function (id) {
      if (ACHV_DEFS.some(function (d) { return d.id === id; }) && ACHV.ids.indexOf(id) < 0) ACHV.ids.push(id);
    });
    if (o.prog && typeof o.prog === 'object') {
      ['deliver', 'maxDeliver', 'itemUse', 'star3once', 'levelStar3'].forEach(function (k) {
        ACHV.prog[k] = numOr(o.prog[k], 0, 0, 99999);
      });
    }
  } catch (e) { /* 坏档 → 空成就 */ }
}
function saveAchv() { try { STORE.set(ACHV_KEY, JSON.stringify(ACHV)); } catch (e) {} }

/* 金币唯一递减点（addCoins 保持只增） */
function spendCoins(n) {
  if (!(n > 0) || COINS < n) return false;
  COINS -= n;
  try { STORE.set(COINS_KEY, String(COINS)); } catch (e) {}
  return true;
}

function stationName(lv) { return STATION_BUFF[clamp(lv, 1, 10) - 1].note; }
function upgradeStation() {
  if (STATION.lv >= 10) { toast('站点已经满级', '#FFE082'); return false; }
  const price = STATION_UP[STATION.lv];
  if (!spendCoins(price)) { toast('金币不够', '#FFE082'); return false; }
  STATION.lv++;
  /* v0.98.18：备餐台格数随站点等级成长（Lv1–3→2 档 14 格 / Lv4–6→3 档 16 格 / Lv7–10→4 档 18 格） */
  STATION.poolCapLv = clamp(2 + Math.floor((STATION.lv - 1) / 3), 2, 4);
  saveStation();
  checkAchv();
  toast('站点升到 Lv' + STATION.lv + ' · ' + stationName(STATION.lv), '#66BB6A');
  return true;
}
function staffPrice(id) {
  const d = STAFF_DEFS[id];
  const lv = STATION.staff[id] | 0;
  if (!d) return 0;
  if (lv <= 0) return d.hire;
  if (lv >= 3) return 0;
  return d.up[lv - 1];
}
function upgradeStaff(id) {
  const d = STAFF_DEFS[id];
  if (!d) return false;
  const lv = STATION.staff[id] | 0;
  if (lv >= 3) { toast('已经满星', '#FFE082'); return false; }
  const price = staffPrice(id);
  if (!spendCoins(price)) { toast('金币不够', '#FFE082'); return false; }
  STATION.staff[id] = lv + 1;
  saveStation();
  toast(d.name + (lv === 0 ? ' 加入了站点！' : ' 升到 ' + (lv + 1) + ' 星'), '#66BB6A');
  return true;
}

/* 任务 / 成就进度 */
function trackTask(kind, n) {
  /* R15-B2：显式 0/负数不再被 || 变成 +1 */
  n = (typeof n === 'number') ? Math.max(0, n) : 0; /* R16-B2：非数字入参严格不加 */
  if (kind === 'deliver') ACHV.prog.deliver = Math.min(99999, (ACHV.prog.deliver || 0) + n);
  if (kind === 'item') ACHV.prog.itemUse = Math.min(99999, (ACHV.prog.itemUse || 0) + n);
  if (kind === 'star3') ACHV.prog.star3once = Math.min(99999, (ACHV.prog.star3once || 0) + n);
  if (kind === 'levelStar3') ACHV.prog.levelStar3 = Math.min(99999, (ACHV.prog.levelStar3 || 0) + n);
  let changed = false;
  TASKS.ids.forEach(function (id) {
    const d = taskDef(id);
    if (!d || d.kind !== kind) return;
    const cur = TASKS.prog[id] || 0;
    const nx = Math.min(d.target, cur + n);
    if (nx !== cur) { TASKS.prog[id] = nx; changed = true; }
  });
  if (kind === 'runs') { TASKS.runs = (TASKS.runs || 0) + n; changed = true; }
  if (changed) saveTasks();
  checkAchv();
}
function trackMaxDeliver(n) {
  if ((ACHV.prog.maxDeliver || 0) < n) { ACHV.prog.maxDeliver = n; saveAchv(); }
}
function achvValue(kind) {
  if (kind === 'deliver') return ACHV.prog.deliver || 0;
  if (kind === 'maxDeliver') return ACHV.prog.maxDeliver || 0;
  if (kind === 'itemUse') return ACHV.prog.itemUse || 0;
  if (kind === 'star3once') return ACHV.prog.star3once || 0;
  if (kind === 'levelStar3') return ACHV.prog.levelStar3 || 0;
  if (kind === 'cleared') return clearedLevels();
  if (kind === 'stationLv') return STATION.lv;
  return 0;
}
function checkAchv() {
  let changed = false;
  ACHV_DEFS.forEach(function (d) {
    if (ACHV.ids.indexOf(d.id) >= 0) return;
    if (achvValue(d.kind) >= d.target) {
      ACHV.ids.push(d.id);
      addCoins(d.reward);
      changed = true;
      toast('成就达成：' + d.desc + ' · +' + d.reward, '#FFD24A');
    }
  });
  if (changed) saveAchv();
}
function taskReward(d) { return Math.max(1, Math.floor(d.reward * (1 + stationTaskPct()))); }
function taskDone(id) { const d = taskDef(id); return !!d && (TASKS.prog[id] || 0) >= d.target; }
function claimTask(id) {
  const d = taskDef(id);
  if (!d || TASKS.claimed.indexOf(id) >= 0) return false;
  if (!taskDone(id)) { toast('还没完成', '#FFE082'); return false; }
  TASKS.claimed.push(id);
  saveTasks();
  addCoins(taskReward(d));
  toast('任务奖励 +' + taskReward(d), '#66BB6A');
  return true;
}
function claimAchv(id) {
  const d = ACHV_DEFS.filter(function (x) { return x.id === id; })[0];
  if (!d || ACHV.ids.indexOf(id) < 0) return false; /* 解锁时已发奖，这里只做查询 */
  return true;
}

/* ---------- 主界面入口 ---------- */
function stationClaimable() {
  for (let i = 0; i < TASKS.ids.length; i++) {
    const id = TASKS.ids[i];
    if (TASKS.claimed.indexOf(id) < 0 && taskDone(id)) return true;
  }
  return STATION.lv < 10 && COINS >= STATION_UP[STATION.lv];
}
function drawStationEntry() {
  tickStation();   /* 41 T19：主界面每帧惰性结算（幂等；有产出才落盘） */
  const b = BTN_STATION;
  const next = STATION.lv < 10 ? STATION_CUM[STATION.lv] : STATION_CUM[9];
  const prev = STATION_CUM[STATION.lv - 1];
  const p = next > prev ? clamp((COINS - prev) / (next - prev), 0, 1) : 1;
  const pw = Math.max(8, 420 * p); /* R22：0% 也给 8px 最小可见宽，条不能消失 */
  fillRR(b.x, b.y, b.w, b.h, 26, 'rgba(20,28,42,0.92)');
  strokeRR(b.x, b.y, b.w, b.h, 26, 'rgba(255,210,74,0.62)', 2);
  drawStoreIcon(b.x + 64, b.y + 70, 56);
  txt('我的站点', b.x + 116, b.y + 46, 32, C.cream, 'left', 'bold');
  txt('Lv.' + STATION.lv + ' · ' + stationName(STATION.lv), b.x + 250, b.y + 46, 20, 'rgba(201,212,230,0.92)', 'left', 'normal');
  fillRR(b.x + 116, b.y + 78, 420, 10, 5, 'rgba(255,255,255,0.22)');
  fillRR(b.x + 116, b.y + 78, pw, 10, 5, C.gold);
  txt('进度 ' + Math.round(p * 100) + '%', b.x + 552, b.y + 88, 18, C.dim, 'left', 'normal');
  txt('进入 ›', b.x + b.w - 42, b.y + 78, 30, C.gold, 'right', 'bold');
  if (stationClaimable() || stationStock() > 0) {
    const r = 12 + Math.sin(frameNow * 5) * 2;
    ctx.beginPath(); ctx.arc(b.x + b.w - 24, b.y + 24, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,210,74,0.9)'; ctx.fill();
  }
}
function drawStoreIcon(cx, cy, size) {
  const k = size / 56;
  fillRR(cx - 28 * k, cy - 8 * k, 56 * k, 30 * k, 6 * k, '#2E4A63');
  strokeRR(cx - 28 * k, cy - 8 * k, 56 * k, 30 * k, 6 * k, 'rgba(255,210,74,0.8)', 2 * k);
  txt('站点', cx, cy + 6 * k, 18 * k, C.gold, 'center', 'bold');
}

/* 金币胶囊（面板头复用主界面样式） */
function drawCoinPill(x, y, w, h, value) {
  fillRR(x, y, w, h, h / 2, 'rgba(255,248,225,0.06)');
  strokeRR(x, y, w, h, h / 2, 'rgba(255,248,225,0.16)', 2);
  const cy = y + h / 2;
  ctx.beginPath(); ctx.arc(x + 48, cy, 21, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
  ctx.beginPath(); ctx.arc(x + 48, cy, 13, 0, Math.PI * 2); ctx.strokeStyle = '#5A3A00'; ctx.lineWidth = 3; ctx.stroke();
  txt(String(value), x + 86, cy, 30, C.cream, 'left');
}

/* ---------- 站点面板 ---------- */
/* R23 站点场景 P1（23 文档 §2.3）：只读 STATION.lv/staff，不写任何数值、不新增热区 */
const SCENE_RECT = { x: 40, y: 150, w: 1000, h: 320 };
function stationSceneTags(lv) {
  const t = ['rain', 'storefront', 'windows', 'sign', 'bike', 'box'];
  if (lv >= 2) t.push('staff1');
  if (lv >= 3) t.push('awning', 'doorLamp');
  if (lv >= 4) t.push('menuBoard');
  if (lv >= 5) t.push('sortTable');
  if (lv >= 6) t.push('warmer');
  if (lv >= 7) t.push('staff2');
  if (lv >= 8) t.push('plants');
  if (lv >= 9) t.push('dispatchScreen');
  if (lv >= 10) t.push('goldSign', 'crown');
  if (lv >= 11) t.push('starTrim');
  return t;
}
/* 30 号文档 P1：站点场景重绘（v0.98.9）
 * 色值 1:1 取 30 §2.1；发光用「外扩递减 alpha 圆角矩形」（30 §2.2，不用 shadowBlur）
 * 编号口径：SC-1..SC-8 按 23 号文档 D1–D8 语义，避免与旧 D1–D8 撞号（30 §4.1）
 *   SC-1 招牌呼吸 / SC-2 窗芯微闪 / SC-3 门头灯呼吸 / SC-4 雨丝滚动
 *   SC-5 员工剪影轻摆 / SC-6 保温柜灯带 / SC-7 调度屏点闪 / SC-8 箱灯呼吸
 * 绘制预算：L5 ≤44 次 fill/stroke（30 §2.5）；雨丝/远景楼/窗点/车轮已合批 */
const SCENE_C = {
  sky: '#0B1220', farBlock: '#161F2E', farDot: '#FFD24A', ground: '#0F1728',
  wall: '#2A3C58', eave: '#3A5172', plinth: '#1C2942',
  door: '#080D16', doorFrame: '#E0A93A',
  winCore: '#FFE7A0', winGlow: '#FFD24A',
  signBg: '#1B2637', signTxt: '#FFF8E1',
  awningBlue: '#1A2438', awningGold: '#FFD24A',
  staff: '#1B2436', counter: '#7E5A38',
  bike: '#2F4058', wheel: '#050A12', box: '#2E7D9A',
  lampCore: '#FFF3D0', lampGlow: '#FFE096', lantern: '#E8503A'
};
/* 发光件：由外到内画 N 层光晕，最后画不透明芯（30 §2.2） */
function sceneGlow(x, y, w, h, r, glowColor, outs, alphas, core) {
  for (let i = outs.length - 1; i >= 0; i--) {
    const o = outs[i];
    ctx.globalAlpha = alphas[i];
    fillRR(x - o, y - o, w + o * 2, h + o * 2, r + o, glowColor);
  }
  ctx.globalAlpha = 1;
  fillRR(x, y, w, h, r, core);
}
/* 31 号文档 P1.5 几何修正（v0.98.10）：27 条坐标表 G01–G27
 * 只改坐标/尺寸，色彩体系（SCENE_C）与发光参数不动 */
const SCENE_GEO = {
  window1: { x: 130, y: 330, w: 190, h: 96 },
  window2: { x: 620, y: 330, w: 190, h: 96 },
  menuBoard: { x: 150, y: 300, w: 140, h: 20 },
  counter: { x: 332, y: 386, w: 152, h: 40 },          /* G10 */
  counterPaper: [{ x: 342, y: 378, w: 52, h: 11 }, { x: 408, y: 374, w: 52, h: 11 }], /* G11 */
  counterSill: { x: 332, y: 426, w: 152, h: 6 },        /* G12 */
  door: { x: 496, y: 306, w: 108, h: 148 },             /* G01 */
  doorHandle: { x: 585, y: 372, w: 5, h: 24 },          /* G02 */
  doorStep: { x: 482, y: 454, w: 136, h: 8 },           /* G03 */
  doorGlass: { x: 502, y: 312, w: 26, h: 128 },         /* G04 */
  doorPool: { x: 494, y: 460, w: 112, h: 12 },          /* G05（椭圆 cx550 cy466 rx56 ry6） */
  sign: { x: 360, y: 202, w: 300, h: 52 },              /* G06 */
  signTxtY: 244,                                        /* G07 */
  crown: { x: 500, y: 176, w: 48, h: 26 },              /* G08 */
  awning: { x: 120, y: 260, w: 700, h: 40 },            /* G15 */
  awningShadow: { x: 120, y: 296, w: 700, h: 8 },       /* G17 */
  lampBand: { x: 470, y: 288, w: 120, h: 6 },           /* G09（v0.98.11：只照门头，不洗整面墙） */
  screen: { x: 826, y: 300, w: 90, h: 56 },             /* G18 */
  warmer: { x: 826, y: 362, w: 90, h: 98 },             /* G19 */
  warmerLamp: { x: 836, y: 374, w: 70, h: 8 },          /* G20 */
  plants: [{ x: 96, y: 428, w: 28, h: 32 }],            /* G21 */
  lanterns: [{ x: 88, y: 258, w: 32, h: 40 }, { x: 824, y: 258, w: 32, h: 40 }], /* G22 */
  lanternRods: [{ x: 80, y: 262, w: 8, h: 4 }, { x: 820, y: 262, w: 8, h: 4 }],  /* G23 */
  bike: { x: 690, y: 414, w: 120, h: 40 },              /* G24 */
  wheels: [{ cx: 712, cy: 456, r: 15 }, { cx: 790, cy: 456, r: 15 }], /* G25 */
  box: { x: 750, y: 400, w: 46, h: 30 },                /* G26 */
  boxLamp: { x: 756, y: 406, w: 34, h: 7 }              /* G27 */
};
function drawStationScene() {
  const R = SCENE_RECT, lv = STATION.lv, G = SCENE_GEO;
  const tags = stationSceneTags(lv);
  const has = function (k) { return tags.indexOf(k) >= 0; };
  const t = S.elapsed || 0;
  /* ---- 远景：天空 → 远楼 → 窗点 → 地面 ---- */
  fillRR(R.x, R.y, R.w, R.h, 26, SCENE_C.sky);
  ctx.fillStyle = SCENE_C.farBlock;
  ctx.beginPath();
  ctx.rect(80, 168, 150, 42); ctx.rect(300, 158, 180, 52); ctx.rect(700, 172, 220, 38);
  ctx.fill();
  ctx.globalAlpha = 0.30; ctx.fillStyle = SCENE_C.farDot;
  ctx.beginPath();
  const DOTS = [[104, 180], [150, 192], [204, 176], [330, 172], [386, 186], [440, 174], [742, 184], [820, 190]];
  for (let i = 0; i < DOTS.length; i++) ctx.rect(DOTS[i][0], DOTS[i][1], 12, 14);
  ctx.fill(); ctx.globalAlpha = 1;
  fillRR(40, 454, 1000, 16, 0, SCENE_C.ground);
  /* ---- SC-4 雨丝：合批 1 次 stroke ---- */
  ctx.strokeStyle = 'rgba(190,210,235,0.18)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 14; i++) {
    const x = R.x + 40 + (i * 137) % (R.w - 60);
    const y = R.y + 30 + ((i * 53 + t * 260) % 280);
    ctx.moveTo(x, y); ctx.lineTo(x - 8, y + 26);
  }
  ctx.stroke();
  /* ---- 中景：墙体三层明度阶梯 ---- */
  fillRR(80, 210, 840, 250, 18, SCENE_C.wall);
  fillRR(80, 210, 840, 16, 4, SCENE_C.eave);
  fillRR(80, 438, 840, 22, 0, SCENE_C.plinth);
  /* ---- 雨棚（L3，G15–G17）---- */
  if (has('awning')) {
    fillRR(G.awning.x, G.awning.y, G.awning.w, G.awning.h, 6, SCENE_C.awningBlue);
    ctx.fillStyle = SCENE_C.awningGold;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) ctx.rect(G.awning.x + i * 200, G.awning.y, 100, G.awning.h);
    ctx.fill();
    fillRR(G.awningShadow.x, G.awningShadow.y, G.awningShadow.w, G.awningShadow.h, 4, 'rgba(0,0,0,0.30)');
  }
  /* ---- SC-1 招牌（G06–G08）：底 + 2 层光晕 + 金框 + 店名 ---- */
  const glow = 0.72 + 0.18 * Math.sin(t * 3.1);
  sceneGlow(G.sign.x, G.sign.y, G.sign.w, G.sign.h, 12, SCENE_C.winGlow, [16, 28],
    [has('goldSign') ? 0.20 : 0.26, 0.10],
    has('goldSign') ? '#FFE7A0' : SCENE_C.signBg);
  strokeRR(G.sign.x, G.sign.y, G.sign.w, G.sign.h, 12, has('goldSign') ? '#FFD24A' : 'rgba(255,210,74,' + glow.toFixed(2) + ')', has('goldSign') ? 4 : 2);
  txt('爆单外卖员', 510, G.signTxtY, 28, has('goldSign') ? '#3A2A10' : SCENE_C.signTxt, 'center', 'bold');
  if (has('crown')) {
    ctx.fillStyle = '#FFD24A';
    ctx.beginPath(); ctx.moveTo(500, G.crown.y); ctx.lineTo(512, G.crown.y + 22); ctx.lineTo(524, G.crown.y + 6); ctx.lineTo(536, G.crown.y + 22); ctx.lineTo(548, G.crown.y); ctx.lineTo(540, G.crown.y + 26); ctx.lineTo(508, G.crown.y + 26); ctx.closePath(); ctx.fill();
  }
  /* ---- SC-3 门头灯带（L3，G09）：雨棚下沿洗墙灯 ---- */
  if (has('doorLamp')) {
    const la = 0.55 + 0.25 * Math.sin(t * 2.2);
    sceneGlow(G.lampBand.x, G.lampBand.y, G.lampBand.w, G.lampBand.h, 3, SCENE_C.lampGlow, [8], [0.24 * la + 0.12], SCENE_C.lampCore);
  }
  /* ---- 门（G01–G04）：压深 + 门框 + 玻璃高光 + 把手 + 台阶 ---- */
  fillRR(G.door.x, G.door.y, G.door.w, G.door.h, 10, SCENE_C.door);
  strokeRR(G.door.x, G.door.y, G.door.w, G.door.h, 10, SCENE_C.doorFrame, 2.0);
  fillRR(G.doorGlass.x, G.doorGlass.y, G.doorGlass.w, G.doorGlass.h, 6, 'rgba(255,231,160,0.05)');
  fillRR(G.doorHandle.x, G.doorHandle.y, G.doorHandle.w, G.doorHandle.h, 2.5, SCENE_C.doorFrame);
  fillRR(G.doorStep.x, G.doorStep.y, G.doorStep.w, G.doorStep.h, 2, SCENE_C.plinth);
  /* ---- 暖窗 ×2：2 层光晕 + 不透明暖芯 ---- */
  const w1 = Math.floor(t * 0.28) % 3, w2 = Math.floor(t * 0.28 + 1.8) % 3;
  const wb1 = [1.00, 0.86, 0.72][w1], wb2 = [1.00, 0.86, 0.72][w2];
  sceneGlow(G.window1.x, G.window1.y, G.window1.w, G.window1.h, 10, SCENE_C.winGlow, [20, 34], [0.10 + 0.12 * wb1, 0.04], SCENE_C.winCore);
  sceneGlow(G.window2.x, G.window2.y, G.window2.w, G.window2.h, 10, SCENE_C.winGlow, [20, 34], [0.10 + 0.12 * wb2, 0.04], SCENE_C.winCore);
  /* ---- SC-5 员工剪影（G13/G14）：头 + 肩 + 身三形 ---- */
  const swing = Math.sin(t * 1.6) * 2;
  if (has('staff1')) {
    ctx.fillStyle = SCENE_C.staff;
    ctx.beginPath();
    ctx.arc(703, 350 + swing, 9, 0, Math.PI * 2);
    ctx.ellipse(691, 356 + swing, 22, 11, 0, 0, Math.PI * 2);
    ctx.rect(694, 362 + swing, 18, 40);
    ctx.fill();
  }
  if (has('staff2')) {
    ctx.fillStyle = SCENE_C.staff;
    ctx.beginPath();
    ctx.arc(749, 358 + swing, 8, 0, Math.PI * 2);
    ctx.ellipse(739, 364 + swing, 22, 10, 0, 0, Math.PI * 2);
    ctx.rect(741, 370 + swing, 16, 34);
    ctx.fill();
  }
  /* ---- 菜单板（L4）/ 分拣台（L5，G10–G12）---- */
  if (has('menuBoard')) fillRR(G.menuBoard.x, G.menuBoard.y, G.menuBoard.w, G.menuBoard.h, 6, 'rgba(201,212,230,0.14)');
  if (has('sortTable')) {
    fillRR(G.counter.x, G.counter.y, G.counter.w, G.counter.h, 10, SCENE_C.counter);
    fillRR(G.counterPaper[0].x, G.counterPaper[0].y, G.counterPaper[0].w, G.counterPaper[0].h, 3, 'rgba(255,248,225,0.65)');
    fillRR(G.counterPaper[1].x, G.counterPaper[1].y, G.counterPaper[1].w, G.counterPaper[1].h, 3, 'rgba(255,248,225,0.45)');
    fillRR(G.counterSill.x, G.counterSill.y, G.counterSill.w, G.counterSill.h, 2, '#1C2942');
  }
  /* ---- SC-6 保温柜（L6，G19/G20）---- */
  if (has('warmer')) {
    fillRR(G.warmer.x, G.warmer.y, G.warmer.w, G.warmer.h, 12, '#22314A');
    strokeRR(G.warmer.x, G.warmer.y, G.warmer.w, G.warmer.h, 12, 'rgba(201,212,230,0.35)', 2);
    sceneGlow(G.warmerLamp.x, G.warmerLamp.y, G.warmerLamp.w, G.warmerLamp.h, 4, '#FFD24A', [10], [0.28], SCENE_C.winCore);
  }
  /* ---- SC-7 调度屏（L9，G18）---- */
  if (has('dispatchScreen')) {
    fillRR(G.screen.x, G.screen.y, G.screen.w, G.screen.h, 8, '#16283A');
    strokeRR(G.screen.x, G.screen.y, G.screen.w, G.screen.h, 8, 'rgba(77,208,225,0.6)', 2);
    fillRR(G.screen.x + 12 + (t * 20) % 46, G.screen.y + 20, 8, 8, 4, 'rgba(77,208,225,' + (0.5 + 0.4 * Math.sin(t * 4)).toFixed(2) + ')');
  }
  /* ---- L8 绿植 + 灯笼成对（G21–G23）---- */
  if (has('plants')) {
    ctx.fillStyle = '#2E5A3A';
    ctx.beginPath();
    for (let i = 0; i < G.plants.length; i++) ctx.rect(G.plants[i].x, G.plants[i].y, G.plants[i].w, G.plants[i].h);
    ctx.fill();
    const ls = Math.sin(t * 1.3) * 2;
    for (let i = 0; i < G.lanterns.length; i++) {
      const L = G.lanterns[i], RD = G.lanternRods[i];
      fillRR(RD.x, RD.y, RD.w, RD.h, 2, '#E0A93A');
      fillRR(L.x, L.y + ls, L.w, L.h, 16, SCENE_C.lantern); /* 31 附录 B：预算超限先砍灯笼光晕，元素保留 */
    }
  }
  /* ---- 电动车 + 外卖箱（G24–G27）---- */
  fillRR(G.bike.x, G.bike.y, G.bike.w, G.bike.h, 14, SCENE_C.bike);
  strokeRR(G.bike.x, G.bike.y, G.bike.w, G.bike.h, 14, 'rgba(201,212,230,0.28)', 1.5);
  ctx.fillStyle = SCENE_C.wheel;
  ctx.beginPath();
  for (let i = 0; i < G.wheels.length; i++) { ctx.moveTo(G.wheels[i].cx + G.wheels[i].r, G.wheels[i].cy); ctx.arc(G.wheels[i].cx, G.wheels[i].cy, G.wheels[i].r, 0, Math.PI * 2); }
  ctx.fill();
  fillRR(G.box.x, G.box.y, G.box.w, G.box.h, 8, SCENE_C.box);
  sceneGlow(G.boxLamp.x, G.boxLamp.y, G.boxLamp.w, G.boxLamp.h, 3, '#FFF8E1', [10], [0.24], '#FFF8E1');
  /* ---- 近景光：窗光下溢 + 门口光斑（G05）---- */
  fillRR(G.window1.x, G.window1.y + G.window1.h, G.window1.w, 12, 0, 'rgba(255,231,160,0.10)');
  fillRR(G.window2.x, G.window2.y + G.window2.h, G.window2.w, 12, 0, 'rgba(255,231,160,0.10)');
  ctx.globalAlpha = 0.10; ctx.fillStyle = '#FFE7A0';
  ctx.beginPath(); ctx.ellipse(G.doorPool.x + G.doorPool.w / 2, G.doorPool.y + G.doorPool.h / 2, 56, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  /* ---- 场景金边 ---- */
  strokeRR(R.x, R.y, R.w, R.h, 26, 'rgba(255,210,74,0.55)', 2);
}
function drawStationPanel() {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, C.bgTop); g.addColorStop(1, C.bgBot);
  ctx.fillStyle = g; ctx.fillRect(-20, -20, W + 40, H + 40);
  drawNightBackdrop(SIGNS_HOME);
  ctx.fillStyle = 'rgba(5,10,18,0.55)'; ctx.fillRect(0, 0, W, H);
  /* 头部 */
  txt('我的站点', W / 2, 116, 48, C.gold, 'center', 'bold'); /* R23-B：场景占 150–470，标题上移避免被盖 */
  drawCoinPill(720, 64, 300, 88, COINS);
  /* 等级卡 */
  const buf = stationBuf();
  drawStationScene(); /* R23：1000×320 站点场景（只读 lv，不加热区） */
  /* R27-P0.8：场景卡上边 y=150 会盖住返回钮（y 96..184）下沿 34px，故改到场景之后绘制；
   * 只调顺序，按钮坐标/尺寸/热区不变 */
  drawBackArrow(STATION_BACK);
  const gLv = ctx.createLinearGradient(0, STATION_CARD.y, 0, STATION_CARD.y + STATION_CARD.h);
  gLv.addColorStop(0, 'rgba(30,42,60,0.96)'); gLv.addColorStop(1, 'rgba(22,31,45,0.98)');
  fillRR(STATION_CARD.x, STATION_CARD.y, STATION_CARD.w, STATION_CARD.h, 24, gLv);
  fillRR(STATION_CARD.x + 14, STATION_CARD.y + 5, STATION_CARD.w - 28, 3, 1.5, 'rgba(255,255,255,0.14)');
  strokeRR(STATION_CARD.x, STATION_CARD.y, STATION_CARD.w, STATION_CARD.h, 24, 'rgba(255,210,74,0.62)', 2.5);
  txt('Lv.' + STATION.lv + ' · ' + stationName(STATION.lv), 76, 522, 38, C.cream, 'left', 'bold');
  txt('金币 +' + Math.round(buf.coin * 100) + '% · 关卡保温 +' + buf.lifeB.toFixed(1) + 's · 仓库 ' + prodCap(STATION.lv) + ' 格 · 产速 ' + STATION_PROD_T[STATION.lv - 1] + 'h/件', 76, 562, 22, 'rgba(201,212,230,0.8)', 'left', 'normal');
  if (STATION.lv < 10) {
    txt('下一级：' + stationName(STATION.lv + 1) + ' · 累计 ' + STATION_CUM[STATION.lv] + ' 金币', 76, 592, 20, 'rgba(201,212,230,0.6)', 'left', 'normal');
    const can = COINS >= STATION_UP[STATION.lv];
    fillRR(STATION_UP_BTN.x, STATION_UP_BTN.y, STATION_UP_BTN.w, STATION_UP_BTN.h, 20, can ? C.gold : 'rgba(90,104,120,0.6)');
    txt('升级 ' + STATION_UP[STATION.lv], STATION_UP_BTN.x + STATION_UP_BTN.w / 2, STATION_UP_BTN.y + 60, 28, can ? '#1A1206' : '#C9D4E6', 'center', 'bold');
  } else {
    txt('已达 10 级 · 金牌站点', 76, 592, 22, C.gold, 'left', 'bold');
  }
  /* Tab */
  const names = ['升级', '员工', '任务', '成就'];
  for (let i = 0; i < 4; i++) {
    const x = 40 + i * 240;
    fillRR(x, 610, 240, 84, 18, S.stationTab === i ? 'rgba(255,210,74,0.18)' : 'rgba(16,23,35,0.9)');
    if (S.stationTab === i) fillRR(x + 14, 615, 212, 3, 1.5, 'rgba(255,255,255,0.14)'); /* R27-P0.6 选中高光 */
    txt(names[i], x + 120, 662, 30, S.stationTab === i ? C.gold : C.dim, 'center', S.stationTab === i ? 'bold' : 'normal');
    if (S.stationTab === i) fillRR(x + 60, 682, 120, 6, 3, C.gold);
  }
  ctx.save(); ctx.translate(0, 130); /* R23-B：场景完整显示，四页内容整体下移 */
  if (S.stationTab === 0) drawStationUp();
  else if (S.stationTab === 1) drawStationStaff();
  else if (S.stationTab === 2) drawStationTasks();
  else drawStationAchv();
  ctx.restore();
  ctx.fillStyle = 'rgba(5,10,18,0.35)'; ctx.fillRect(0, 1720, W, 200); /* 底部安全区留白 */
  drawStationProdBar();   /* 41 §5.5：本店在产 + 收菜 */
}

/* 41 §5.5 站点产出条（放底部安全区上方：场景 150–470 / 等级卡 480–600 / Tab 610–694 已满，顶部无空间） */
const STATION_PROD_BAR = { x: 40, y: 1728, w: 1000, h: 156 };
const STATION_TAKE = { x: 800, y: 1762, w: 208, h: 92 };
function drawStationProdBar() {
  const b = STATION_PROD_BAR, st = stationProdStatus();
  fillRR(b.x, b.y, b.w, b.h, 22, st.full ? 'rgba(255,82,82,0.16)' : 'rgba(20,28,42,0.96)');
  strokeRR(b.x, b.y, b.w, b.h, 22, st.full ? 'rgba(255,82,82,0.62)' : 'rgba(77,208,225,0.5)', 2);
  txt('本店在产 · ' + st.name + ' · 仓库 ' + st.stock + '/' + st.cap, b.x + 28, b.y + 42, 22, 'rgba(201,212,230,0.72)', 'left', 'normal');
  txt(st.text, b.x + 28, b.y + 90, 30, st.full ? '#FF8A80' : C.cream, 'left', 'bold');
  txt('站点 Lv' + STATION.lv + ' · 产速 ' + (prodMs(STATION.lv) / HOUR_MS) + 'h/件 · 升级可提速/扩容',
    b.x + 28, b.y + 126, 17, 'rgba(201,212,230,0.5)', 'left', 'normal');
  const cap99 = stockOf(st.id) >= ITEM_MAX;          /* 41 §5.5：库存 99 时收菜按钮禁用 */
  const can = st.stock > 0 && !cap99;
  fillRR(STATION_TAKE.x, STATION_TAKE.y, STATION_TAKE.w, STATION_TAKE.h, 20, can ? C.gold : 'rgba(90,104,120,0.6)');
  txt(can ? '收下 ' + st.stock : (cap99 && st.stock > 0 ? '背包已满' : '暂无产出'),
    STATION_TAKE.x + STATION_TAKE.w / 2, STATION_TAKE.y + 58, 26, can ? '#1A1206' : '#C9D4E6', 'center', 'bold');
}
function drawBackArrow(r) {
  fillRR(r.x, r.y, r.w, r.h, 22, 'rgba(20,28,42,0.9)');
  strokeRR(r.x, r.y, r.w, r.h, 22, 'rgba(201,212,230,0.35)', 2);
  txt('‹', r.x + r.w / 2, r.y + r.h / 2 + 12, 56, C.cream, 'center', 'normal');
}
function drawStationUp() {
  const buf = stationBuf();
  txt('当前增益', 40, 640, 26, C.gold, 'left', 'bold');
  const lines = [
    '结算金币 +' + Math.round(stationCoinPct() * 100) + '%（站点 +' + Math.round(buf.coin * 100) + '% · 员工 +' + Math.round(staffCoinPct() * 100) + '%，封顶 15%）',
    'Mode B 订单初始保温 +' + stationBuf().lifeB.toFixed(1) + 's（Mode A 恒 0，平衡红线）',
    '背包道具每局不限次数 · 用完为止',
    '任务金币加成 +' + Math.round(stationTaskPct() * 100) + '%（Lv8 + 小雨）',
    /* v0.99.11（P0-1 后续）：Lv5 的真实收益必须出现在「当前增益」——仓库 +1 格、产速 10h/件 */
    '仓库 ' + prodCap(STATION.lv) + ' 格（站点 Lv' + STATION.lv + ' · 上限 ' + STATION_PROD_CAP[9] + ' 格）',
    '产线 ' + STATION_PROD_T[STATION.lv - 1] + 'h/件（站点 Lv' + STATION.lv + ' · 升级可提速）',
    /* v0.98.18：让玩家看得见「升级涨格子」（Lv1–3 14 格 / Lv4–6 16 格 / Lv7–10 18 格） */
    '备餐台 ' + currentPoolCap() + ' 格（站点 Lv' + STATION.lv + ' · 上限 ' + POOL_CAP_MAX + ' 格）'
  ];
  lines.forEach(function (t, i) { txt('· ' + t, 56, 700 + i * 52, 24, 'rgba(201,212,230,0.85)', 'left', 'normal'); });
  /* 7 行后 700+6*52=1012，累计投入顺延到 1075 避免压字（行距保持 52，不删行） */
  txt('累计投入 ' + STATION_CUM[STATION.lv - 1] + ' / 9200 金币', 40, 1075, 24, 'rgba(201,212,230,0.6)', 'left', 'normal');
}
function drawStationStaff() {
  ['aq', 'xy', 'lz'].forEach(function (id, i) {
    const d = STAFF_DEFS[id];
    const lv = STATION.staff[id] | 0;
    const x = 40 + i * 340;
    fillRR(x, 590, 320, 300, 24, 'rgba(26,36,51,0.96)');
    strokeRR(x, 590, 320, 300, 24, lv > 0 ? 'rgba(255,210,74,0.55)' : 'rgba(90,104,120,0.5)', 2);
    txt(d.name, x + 28, 654, 34, C.cream, 'left', 'bold');
    txt(lv > 0 ? ('★'.repeat(lv) + '☆'.repeat(3 - lv)) : '未招募', x + 28, 700, 26, lv > 0 ? C.gold : 'rgba(201,212,230,0.55)', 'left', 'normal');
    txt(d.desc, x + 28, 752, 20, 'rgba(201,212,230,0.75)', 'left', 'normal');
    const price = staffPrice(id);
    const can = price > 0 && COINS >= price;
    fillRR(x + 28, 812, 264, 68, 18, price === 0 ? 'rgba(90,104,120,0.5)' : (can ? C.gold : 'rgba(90,104,120,0.6)'));
    txt(price === 0 ? '已满星' : (lv === 0 ? '招募 ' + price : '升星 ' + price), x + 160, 856, 24, price > 0 && can ? '#1A1206' : '#C9D4E6', 'center', 'bold');
  });
  txt('员工只加经济，不改棋盘/步数/保温', 40, 960, 22, 'rgba(201,212,230,0.55)', 'left', 'normal');
}
function drawStationTasks() {
  if (!TASKS.ids.length) { txt('今天还没有任务', 40, 640, 26, C.cream); return; }
  TASKS.ids.forEach(function (id, i) {
    const d = taskDef(id);
    if (!d) return;
    const y = 590 + i * 160;
    const prog = TASKS.prog[id] || 0;
    const claimed = TASKS.claimed.indexOf(id) >= 0;
    const done = prog >= d.target;
    fillRR(40, y, 1000, 140, 22, 'rgba(26,36,51,0.96)');
    strokeRR(40, y, 1000, 140, 22, done && !claimed ? 'rgba(255,210,74,0.6)' : 'rgba(90,104,120,0.4)', 2);
    txt(d.desc, 68, y + 52, 28, C.cream, 'left', 'bold');
    txt('进度 ' + Math.min(prog, d.target) + ' / ' + d.target + ' · 奖励 ' + taskReward(d) + ' 金币', 68, y + 100, 22, 'rgba(201,212,230,0.7)', 'left', 'normal');
    fillRR(700, y + 38, 300, 64, 18, claimed ? 'rgba(90,104,120,0.5)' : (done ? C.gold : 'rgba(90,104,120,0.55)'));
    txt(claimed ? '已领取' : (done ? '领取' : '未完成'), 850, y + 80, 24, claimed ? '#C9D4E6' : (done ? '#1A1206' : '#8A97A8'), 'center', 'bold');
  });
  txt('每天 0 点刷新 · 跨模式都能完成', 40, 1100, 22, 'rgba(201,212,230,0.55)', 'left', 'normal');
}
function drawStationAchv() {
  ACHV_DEFS.forEach(function (d, i) {
    const col = i % 2, row = (i / 2) | 0;
    const x = 40 + col * 520, y = 590 + row * 150;
    const got = ACHV.ids.indexOf(d.id) >= 0;
    fillRR(x, y, 480, 130, 20, 'rgba(26,36,51,0.96)');
    strokeRR(x, y, 480, 130, 20, got ? 'rgba(255,210,74,0.6)' : 'rgba(90,104,120,0.4)', 2);
    txt((got ? '✓ ' : '· ') + d.desc, x + 24, y + 48, 24, got ? C.gold : C.cream, 'left', 'bold');
    txt('奖励 ' + d.reward + ' 金币' + (got ? ' · 已发放' : ''), x + 24, y + 92, 20, 'rgba(201,212,230,0.7)', 'left', 'normal');
  });
  txt('图鉴', 40, 1290, 26, C.gold, 'left', 'bold');
  txt('道具 5 · 特殊块 3 · 员工 3（已解锁/剪影，不发奖）', 40, 1340, 20, 'rgba(201,212,230,0.6)', 'left', 'normal');
}

function onStationDown(x, y) {
  if (hit(STATION_BACK, x, y)) { S.stationOpen = false; return true; }
  if (hit(STATION_TAKE, x, y)) { tickStation(); stationTake(); return true; }   /* 41 T19 收菜 */
  const ly = y - 130; /* R23-B：内容区整体下移后的局部坐标 */
  for (let i = 0; i < 4; i++) if (hit({ x: 40 + i * 240, y: 610, w: 240, h: 84 }, x, y)) {
    S.stationTab = i;
    if (i === 2) openCard('daily_task'); /* R17-2：首次切任务页 */
    return true;
  }
  if (S.stationTab === 0 && STATION.lv < 10 && hit(STATION_UP_BTN, x, y)) { upgradeStation(); return true; }
  if (S.stationTab === 1) {
    const ids = ['aq', 'xy', 'lz'];
    for (let i = 0; i < 3; i++) {
      const bx = 40 + i * 340;
      if (hit({ x: bx + 28, y: 812, w: 264, h: 68 }, x, ly)) { upgradeStaff(ids[i]); return true; }
    }
    return true;
  }
  if (S.stationTab === 2) {
    for (let i = 0; i < TASKS.ids.length; i++) {
      if (hit({ x: 700, y: 590 + i * 160 + 38, w: 300, h: 64 }, x, ly)) { claimTask(TASKS.ids[i]); return true; }
    }
    return true;
  }
  return true;
}

function draw() {
  frameNow = now(); /* F-04：单帧只取一次全局时钟，订单卡/HUD 共用 */
  ctx.save();
  /* 主界面/选关是完整独立屏：自己画夜景背景，不叠底层棋盘/HUD（规范 §6-3） */
  if (S.phase === 'title') {
    if (S.stationOpen) { drawStationPanel(); ctx.restore(); return; }
    drawHome();
    if (S.bagOpen) drawBag();
    ctx.restore(); return;
  }
  if (S.phase === 'levels') { drawLevels(); ctx.restore(); return; }
  if (S.shake > 0.5) {
    ctx.translate((Math.random() - 0.5) * S.shake, (Math.random() - 0.5) * S.shake);
  }

  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, C.bgTop);
  g.addColorStop(1, C.bgBot);
  ctx.fillStyle = g;
  ctx.fillRect(-30, -30, W + 60, H + 60);

  /* 冷蓝夜色光斑（D3 霓虹夜街：暖色只留给餐品与金按钮） */
  ctx.fillStyle = 'rgba(110,150,230,0.05)';
  ctx.beginPath(); ctx.arc(200, 300, 260, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(900, 820, 340, 0, Math.PI * 2); ctx.fill();

  drawHud();
  S.orders.forEach(function (o, i) {
    if (!o) {
      /* 空槽倒计时：Mode A / Mode B 同一语义（每槽 nextAt） */
      drawSlotWaiting(i, S.nextAt[i] - S.elapsed);
      return;
    }
    if (S.elapsed < o.enterAt) { drawSlotWaiting(i, o.enterAt - S.elapsed); return; }
    drawOrderCard(o, i);
  });
  drawOrderBadges(); /* R9a：B2「爆」角标 + 保温箱目标绿边 */
  drawPreviewTip();  /* T20 听单器：订单区顶部悬浮「接下来两单」 */
  /* R14-B4：预兆期棋盘整体轻晃 ±4px@8Hz（只晃棋盘，不晃 UI） */
  if (S.b4 && S.b4.warnT > 0) {
    ctx.save();
    ctx.translate(Math.sin(frameNow * Math.PI * 2 * B4_SHAKE_HZ) * B4_SHAKE_AMP, 0);
    drawBoard();
    ctx.restore();
  } else {
    drawBoard();
  }
  for (let i = 0; i < S.orders.length; i++) if (S.orders[i]) drawB4Warn(i);
  if (S.mode === 'endless') drawEndlessBanner();
  drawCombo();
  drawInventory();
  drawItemBar(); /* R9a：道具条（§12.4-4） */
  drawInvFly();
  /* 重开按钮只在 playing 绘制：resolving 期间它的点击会被忽略，画了就是「可见不可点」 */
  if (S.phase === 'playing') drawButton(BTN_AGAIN, '重开', 'ghost');
  /* F-01：静音按钮常驻（playing + resolving）—— 消除动画 1-2 秒内也能静音 */
  if (S.phase === 'playing' || S.phase === 'resolving') {
    drawMute();
    drawVibeBtn();
  }
  drawFloats();
  drawToasts();
  /* F-05：送达链路（餐盒 → 骑手 → 顾客 → 好评 → 金币）画在最上层 */
  drawDeliveries();
  /* R6：特殊块触发瞬间全屏白闪（120ms，alpha 0.35） */
  if (S.spFlash > 0) {
    const fa = S.spFlash / 0.06; /* v0.98.36：时长改了分母同步 */
    if (SPFLASH_B) {
      /* B：中心扩散 —— 中心 0.55 → 60% 处 0.12 → 边缘 0（屏幕边缘保持暗，对比度不降反升） */
      const fcx = BOARD_X + BOARD_W / 2, fcy = BOARD_Y + BOARD_H / 2;
      const frg = ctx.createRadialGradient(fcx, fcy, 0, fcx, fcy, BOARD_W * 0.72);
      frg.addColorStop(0, 'rgba(255,250,235,' + (0.55 * fa).toFixed(3) + ')');
      frg.addColorStop(0.6, 'rgba(255,245,220,' + (0.12 * fa).toFixed(3) + ')');
      frg.addColorStop(1, 'rgba(255,245,220,0)');
      ctx.fillStyle = frg;
    } else {
      /* A：现状，整屏均匀 0.35 */
      ctx.fillStyle = 'rgba(255,255,255,' + (0.28 * fa).toFixed(3) + ')'; /* v0.98.36：0.35→0.28 */
    }
    ctx.fillRect(-30, -30, W + 60, H + 60);
  }

  if (hint && hint.t > 0) {
    [[hint[0], hint[1]], [hint[2], hint[3]]].forEach(function (rc) {
      strokeRR(BOARD_X + rc[1] * CELL + 7, BOARD_Y + rc[0] * CELL + 7, CELL - 14, CELL - 14, 12, '#4DD0E1', 5);
    });
  }

  if (S.phase === 'over') drawOver();
  /* R10-D36：结算前 0.5s 红闪渐变（画在结算层之上，淡出即揭示结算） */
  if (S.overFx > 0) {
    ctx.fillStyle = 'rgba(198,40,48,' + (0.55 * Math.min(1, S.overFx / OVER_FX)).toFixed(3) + ')';
    ctx.fillRect(-30, -30, W + 60, H + 60);
  }
  /* 入场过渡画在最上层（§5）：期间 update 早退，局时/订单/连锁全部冻结 */
  if (S.introT > 0 && (S.phase === 'playing' || S.phase === 'resolving')) drawIntro();
  drawTutorial(); /* D38：首局引导最上层，点任意处消失 */
  drawSetTip(); /* S2 / T05：新套餐教学条（非阻塞，画在说明卡之下） */
  drawCard(); /* R17-2：机制说明卡在最上层 */

  ctx.restore();
}

/* ---------------- 输入（拖动交换，单击不再选中） ---------------- */
const DRAG_THRESHOLD = CELL * 0.28; /* 约 36 设计像素 */

function pointerPoint(e) {
  const rect = cv.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / viewScale,
    y: (e.clientY - rect.top) / viewScale,
  };
}

function boardCellAt(x, y) {
  const c = Math.floor((x - BOARD_X) / CELL);
  const r = Math.floor((y - BOARD_Y) / CELL);
  if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return null;
  return { r: r, c: c };
}

/* 拖动归属判定：多指时只有发起拖动的那个 pointerId 能继续；pointerId 缺失则退化放行 */
function dragByPointer(e) {
  const d = S.drag;
  if (!d) return null;
  if (e && e.pointerId !== undefined && d.pointerId !== undefined && e.pointerId !== d.pointerId) return null;
  return d;
}

function onDown(e) {
  e.preventDefault();
  sfxUnlock(); /* F-01：首次指针按下创建/恢复 AudioContext；幂等，不参与拖动判定 */
  const p = pointerPoint(e);
  if (S.stationOpen) { onStationDown(p.x, p.y); return; }
  if (S.card) { closeCard(); return; } /* R17-2：点任意处立即收 */
  /* S2 / T05：点套餐教学条 = 跳过；只有点在条上才吃掉这次点击，其他区域照常操作 */
  if (S.setTip) {
    const r = setTipRect();
    if (p.x >= r.x && p.x <= r.x + r.w && p.y >= 0 && p.y <= r.y + r.h) { closeSetTip(); return; }
  }

  /* v0.98.22：入场过渡 + 首局教学卡合并成「一次点击全清」，避免新域名首局要连点 4–5 次。
   * 清完后给说明卡 0.8s 缓冲（否则同帧 tryNextCard 立刻弹 a7_refuse，玩家又动不了）。 */
  if ((S.introT > 0 || (S.tutorial && S.tutorial > 0)) &&
      (S.phase === 'playing' || S.phase === 'resolving')) {
    S.introT = 0;
    if (S.tutorial && S.tutorial > 0) {
      S.tutorial = 0;
      markCardSeen('pool_first');
      if (!TUT_DONE) { TUT_DONE = true; saveTutorialDone(); }
      toast('拖动相邻两格交换，凑满订单自动送达', '#FFE082');
    }
    S.cardGap = Math.max(S.cardGap || 0, 0.8);
    return;
  }

  if (S.phase === 'title') {
    /* R12：站点招牌条（热区不与其他元素重叠） */
    if (hit(BTN_STATION, p.x, p.y)) { tickStation(); S.stationOpen = true; openCard('station'); return; }
    /* R9d：背包面板打开时，输入先归面板（关闭按钮 / 三枚动作键 / 点面板外关闭） */
    if (S.bagOpen) { handleBagTap(p.x, p.y); return; }

    /* R10-D34：主界面震动开关（与局内同一状态/存储） */
    if (hit(BTN_HOME_VIBE, p.x, p.y)) { toggleVibe(); return; }
    if (hit(BTN_HOME_BAG, p.x, p.y)) { tickStation(); S.bagOpen = true; S.adT = 0; return; }
    /* 主界面双入口：金卡进 Mode A，青蓝卡进选关；两张卡的热区就是卡矩形本身（规范 §3.5） */
    if (hit(BTN_HOME_DAILY, p.x, p.y)) {
      /* S5/T12：入口改「每日冲分」；次数用完置灰不响应 */
      S.mode = 'endless';
      startGame();
      return;
    }
    if (hit(BTN_HOME_LEVELS, p.x, p.y)) { levelsEnterPage(); return; }
    if (hit(BTN_HOME_MUTE, p.x, p.y)) {
      if (typeof SFX !== 'undefined' && SFX) setSfxMuted(!SFX.isMuted());
      return;
    }
    return;
  }
  if (S.phase === 'levels') {
    if (hit(BTN_LV_BACK_TOP, p.x, p.y) || hit(BTN_LV_BACK_BOT, p.x, p.y)) { S.phase = 'title'; return; }
    /* S4/T10：翻页（首页/末页对应方向不响应） */
    if (hit(BTN_LV_PREV, p.x, p.y)) { if (S.levelPage > 0) S.levelPage--; return; }
    if (hit(BTN_LV_NEXT, p.x, p.y)) { if (S.levelPage < levelPageCount() - 1) S.levelPage++; return; }
    const start = S.levelPage * LEVEL_PAGE_SIZE;
    for (let k = 0; k < LEVEL_PAGE_SIZE; k++) {
      const i = start + k;
      if (i >= LEVELS.length) break;
      if (!hit(levelCellRect(k), p.x, p.y)) continue;
      const no = i + 1;
      if (!levelUnlocked(no)) return; /* 锁定态点了不响应（不改 phase） */
      S.mode = 'level';
      startGame(no);
      return;
    }
    return;
  }
  if (S.phase === 'over') {
    if (S.mode === 'endless') {
      if (S.endlessCanRevive && hit(ENDLESS_REVIVE, p.x, p.y)) { reviveEndless(); return; }
      if (hit(ENDLESS_HOME, p.x, p.y)) { S.phase = 'title'; S.mode = 'rush'; return; }
      return;
    }
    if (S.mode === 'level') {
      if (hit(LV_BTN_REPLAY, p.x, p.y)) { startGame(S.level); return; }
      if (starsOf(S.level) >= 1 && S.level < LEVEL_COUNT && hit(LV_BTN_NEXT, p.x, p.y)) { startGame(S.level + 1); return; }
      if (hit(LV_BTN_BACK, p.x, p.y)) { levelsEnterPage(); return; }
      return;
    }
    if (hit(BTN_RESTART, p.x, p.y)) startGame();
    if (hit(BTN_OVER_HOME, p.x, p.y)) {
      S.phase = 'title'; S.mode = 'rush';
      openCard('equip_slot'); /* R17-2：打完一局回主界面 */
      return;
    }
    return;
  }
  /* 「重开」只在 playing 绘制；判定排在 busy 拦截之前，避免回弹 170ms 内按钮可见却点不动 */
  /* ② R9a 手动目标模式（P0 不进入，保留接口；点击 = 取消） */
  if (S.itemPick && (S.phase === 'playing' || S.phase === 'resolving')) {
    S.itemPick = null;
    return;
  }
  /* ③ R9a 道具条：排在重开/静音/震动之前（§7.3）；busy 时忽略并提示 */
  if (S.phase === 'playing' || S.phase === 'resolving') {
    const ii = itemHit(p.x, p.y);
    if (ii >= 0) {
      if (S.busy) { toast('等消除结束', '#FFE082'); return; }
      useItem(ITEM_IDS[ii]);
      return;
    }
  }
  if (S.phase === 'playing' && hit(BTN_AGAIN, p.x, p.y)) { startGame(); return; }
  /* F-01 静音按钮：playing/resolving 都可点（排在 busy 拦截之前），消除动画中也能静音 */
  if ((S.phase === 'playing' || S.phase === 'resolving') && hit(BTN_MUTE, p.x, p.y)) {
    if (typeof SFX !== 'undefined' && SFX) setSfxMuted(!SFX.isMuted());
    return;
  }
  /* A5 震动开关：与静音独立，落盘后下次启动仍生效 */
  if ((S.phase === 'playing' || S.phase === 'resolving') && hit(BTN_VIBE, p.x, p.y)) {
    toggleVibe();
    return;
  }
  if (S.phase !== 'playing') return;
  if (S.busy) return;
  /* v0.98.22：遮罩期（入场/教学/说明卡/特殊块冻结）不吃棋盘操作 —— 否则玩家「消了白消」 */
  if (isMasking()) return;
  if (S.drag) return; /* 已有一根手指在拖，忽略后来者 */

  /* ⑦ A7 主动拒单：按下点落在订单卡 → 起 0.6s 长按（棋盘拖动不受影响） */
  if (beginOrderPress(p.x, p.y)) return;
  const cell = boardCellAt(p.x, p.y);
  if (!cell) return;
  hint = null;
  /* 只记录拖动起点，不再进入「选中」状态；带 pointerId 防止多指串扰。
   * F-03：t = 拿起时长（秒），由 update 推进，用于拿起放大动画。 */
  S.drag = { pointerId: e.pointerId, r: cell.r, c: cell.c, x0: p.x, y0: p.y, dx: 0, dy: 0, t: 0 };
}

function onMove(e) {
  /* R9b：长按期间拖出卡面（含 24px 余量）→ 取消 */
  if (S.press) {
    const pp = pointerPoint(e);
    /* R10-A6：按下后位移 >12px 视为拖动开始，立刻取消长按（防拖动误拒） */
    if (Math.max(Math.abs(pp.x - S.press.x), Math.abs(pp.y - S.press.y)) > 12) S.press = null;
    else {
      const bb = { x: ORDER_X[S.press.i], y: ORDER_Y, w: ORDER_W, h: ORDER_H };
      if (pp.x < bb.x - 24 || pp.x > bb.x + bb.w + 24 || pp.y < bb.y - 24 || pp.y > bb.y + bb.h + 24) S.press = null;
    }
  }
  const d = dragByPointer(e);
  if (!d) return;
  e.preventDefault();
  const p = pointerPoint(e);
  d.dx = p.x - d.x0;
  d.dy = p.y - d.y0;
  if (Math.max(Math.abs(d.dx), Math.abs(d.dy)) < DRAG_THRESHOLD) return;
  if (S.busy || S.phase !== 'playing') { S.drag = null; return; }

  /* 主方向：取位移更大的轴 */
  let dr = 0, dc = 0;
  if (Math.abs(d.dx) >= Math.abs(d.dy)) dc = d.dx > 0 ? 1 : -1;
  else dr = d.dy > 0 ? 1 : -1;

  const r1 = d.r + dr, c1 = d.c + dc;
  /* 拖向棋盘外：不触发，允许拖回内侧后再判定 */
  if (r1 < 0 || r1 >= ROWS || c1 < 0 || c1 >= COLS) return;

  const r0 = d.r, c0 = d.c;
  S.drag = null; /* 触发即结束本次拖动，避免连发 */
  trySwap(r0, c0, r1, c1);
}

function onUp(e) {
  S.press = null; /* R9b：松手即取消长按 */
  const d = dragByPointer(e);
  if (!d) return;
  if (e && e.cancelable) e.preventDefault();
  /* V1.1-2：传送门 —— 拖动位移 < 半格视为"点击"，点 A 门再点 B 门直接换（不要求相邻） */
  if (LY.on && LY.portals.length && Math.max(Math.abs(d.dx), Math.abs(d.dy)) < DRAG_THRESHOLD * 0.5) {
    lyTapCell(d.r, d.c);
    S.drag = null;
    return;
  }
  /* F-03 C3：没触发交换就松手（半格 / 拖出界）→ 把当前偏移交给 vis，让元素从半格处平滑滑回原位。
   * 触发交换时 onMove 已把 S.drag 置空，dragByPointer 在这里返回 null 直接 return，
   * 所以不会干扰 swapCells 的交换/回退动画。 */
  const v = S.vis[d.r] && S.vis[d.r][d.c];
  if (v) {
    v.dx = clamp(d.dx, -CELL * 0.5, CELL * 0.5);
    v.dy = clamp(d.dy, -CELL * 0.5, CELL * 0.5);
  }
  S.drag = null;
}

function onCancel(e) { S.press = null; if (dragByPointer(e)) S.drag = null; }
function onLeave(e) { S.press = null; if (dragByPointer(e)) S.drag = null; }

/* ---------------- 主循环 ---------------- */
let lastT = 0;
function loop(t) {
  if (!lastT) lastT = t;
  const dt = Math.min(0.05, (t - lastT) / 1000);
  lastT = t;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

/* ---------------- 启动 ---------------- */
function boot() {
  resize();
  loadLevelStars();
  loadProgress(); /* 裁定 1：累计金币 + 今日最佳（跨天清零） */
  loadStation();  /* R12：站点等级/员工/装饰 */
  loadTasks();    /* R12：每日任务（跨天重摇） */
  loadAchv();     /* R12：成就 */
  loadVault();    /* R9d：道具库存（默认 2/2） */
  tickStation();  /* 41 T19：进游戏先结算离线产出（旧档无 lastTick → 只设基准，不补发） */
  applySfxMuteFromStore(); /* R8-3：微信端把 STORE 里的静音状态同步给 sfx */
  S.grid = [];
  S.vis = [];
  newGrid();
  fillVis();
  if (S.mode === 'level') {
    /* Mode B：标题/列表背景也用 3 槽并行订单（此处的 3 单只作背景，不消耗关卡池） */
    S.levelCfg = levelCfg(S.level);
    S.orders = [newOrder(), newOrder(), newOrder()];
    S.levelSpawned = 3;
    S.nextAt = [0, 0, 0];
  } else {
    S.orders = [newOrder(), newOrder(), newOrder()];
  }
  requestAnimationFrame(loop);
  /* 路由：auto=1 直接开局；?mode=level&level=N 直接进关；?mode=level 直接进关卡列表；其余标题页 */
  if (AUTO) startGame();
  else if (MODE === 'level') {
    if (QS.has('level')) startGame(START_LEVEL);
    else levelsEnterPage();
  }
}

cv.addEventListener('pointerdown', onDown, { passive: false });
cv.addEventListener('pointermove', onMove, { passive: false });
cv.addEventListener('pointerup', onUp, { passive: false });
cv.addEventListener('pointercancel', onCancel, { passive: false });
cv.addEventListener('pointerleave', onLeave, { passive: false });
cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
boot();
