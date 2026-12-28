
"use strict";
/* ================= 超高质感飞机大战 · 原生 Canvas 2D ================= */
var canvas = document.getElementById("game");
var ctx = canvas.getContext("2d", { alpha: false, desynchronized: true });
var stage = document.getElementById("stage");
var W = 400, H = 700, DPR = 1, SAFE_B = 0;

/* ---- adaptive quality: 0 high / 1 medium / 2 low ----
   DPR is capped at 1.5 (was 2 = 78% more pixels to shade every frame);
   the monitor in frame() steps down fast when frames slip and only
   climbs back after sustained headroom. */
var baseDPR = Math.min(1.5, window.devicePixelRatio || 1);
var QLEVEL = (navigator.hardwareConcurrency || 8) <= 4 ? 1 : 0;
var Q_FX = [1, 0.62, 0.38];            /* particle / ornament density */
var Q_PARTICLES = [280, 180, 115];     /* hard particle cap per tier */
function qFx() { return Q_FX[QLEVEL]; }
function qDPR() { return QLEVEL === 2 ? 1 : QLEVEL === 1 ? Math.min(baseDPR, 1.25) : baseDPR; }
var lastStageW = 0, lastStageH = 0;
function resize() {
  var r = stage.getBoundingClientRect();
  W = Math.max(300, r.width); H = Math.max(420, r.height);
  DPR = qDPR();
  SAFE_B = parseFloat(getComputedStyle(stage).getPropertyValue("--bottom-padding")) || 0;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (Math.abs(W - lastStageW) > 2 || Math.abs(H - lastStageH) > 2) initScenery();
  lastStageW = W; lastStageH = H;
  buildStaticLayers();
  if (typeof previewRectCache !== "undefined") previewRectCache = null;
}
window.addEventListener("resize", resize);

/* ---------- utils ---------- */
function rand(a, b) { return a + Math.random() * (b - a); }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
function easeOutBack(t) { var c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }

/* ---- pre-rendered static layers ----
   Background dim, vignette, mist and screen-edge glow used to be 4-5
   full-screen gradient fills per frame. They are baked once per resize
   into offscreen canvases and blitted. */
var bgTile = null, bgTileH = 0, vignetteSprite = null, mistSprite = null;
var edgeGlowCache = {};
function buildStaticLayers() {
  if (typeof SPR !== "undefined" && SPR.bg) {
    bgTileH = W * SPR.bg.height / SPR.bg.width;
    bgTile = document.createElement("canvas");
    bgTile.width = Math.max(2, Math.round(W * DPR));
    bgTile.height = Math.max(2, Math.round(bgTileH * DPR));
    var bg = bgTile.getContext("2d");
    bg.drawImage(SPR.bg, 0, 0, bgTile.width, bgTile.height);
    bg.fillStyle = "rgba(3,8,16,0.38)"; /* ground pressed below foreground */
    bg.fillRect(0, 0, bgTile.width, bgTile.height);
  }
  vignetteSprite = document.createElement("canvas");
  vignetteSprite.width = Math.max(2, Math.round(W * DPR));
  vignetteSprite.height = Math.max(2, Math.round(H * DPR));
  var vg2 = vignetteSprite.getContext("2d");
  var vgr = vg2.createRadialGradient(vignetteSprite.width / 2, vignetteSprite.height / 2,
    Math.min(vignetteSprite.width, vignetteSprite.height) * 0.42,
    vignetteSprite.width / 2, vignetteSprite.height / 2,
    Math.max(vignetteSprite.width, vignetteSprite.height) * 0.78);
  vgr.addColorStop(0, "rgba(0,0,0,0)"); vgr.addColorStop(1, "rgba(1,5,11,0.55)");
  vg2.fillStyle = vgr; vg2.fillRect(0, 0, vignetteSprite.width, vignetteSprite.height);
  if (!mistSprite) {
    mistSprite = document.createElement("canvas");
    mistSprite.width = 64; mistSprite.height = 68;
    var mg2 = mistSprite.getContext("2d");
    var mgr = mg2.createLinearGradient(0, 0, 0, 68);
    mgr.addColorStop(0, "rgba(170,205,232,0)");
    mgr.addColorStop(0.5, "rgba(170,205,232,1)");
    mgr.addColorStop(1, "rgba(170,205,232,0)");
    mg2.fillStyle = mgr; mg2.fillRect(0, 0, 64, 68);
  }
}
function edgeGlowSprite(rgb) {
  if (edgeGlowCache[rgb]) return edgeGlowCache[rgb];
  var c = document.createElement("canvas"); c.width = c.height = 256;
  var g = c.getContext("2d");
  var gr = g.createRadialGradient(128, 128, 256 * 0.34, 128, 128, 256 * 0.74);
  gr.addColorStop(0, "rgba(" + rgb + ",0)");
  gr.addColorStop(0.78, "rgba(" + rgb + ",0.35)");
  gr.addColorStop(1, "rgba(" + rgb + ",1)");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  edgeGlowCache[rgb] = c;
  return c;
}
/* pre-rendered soft sprites (glow / cloud) — no shadowBlur in hot loop */
function makeGlow(color) {
  var c = document.createElement("canvas"); c.width = c.height = 64;
  var g = c.getContext("2d");
  var gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, color); gr.addColorStop(0.35, color.replace(/[\d.]+\)$/, "0.35)")); gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}
var glowOrange = makeGlow("rgba(255,170,80,0.9)");
var glowCyan = makeGlow("rgba(120,220,255,0.9)");
var glowRed = makeGlow("rgba(255,90,70,0.9)");
var glowCream = makeGlow("rgba(255,240,210,0.95)");
var glowGreen = makeGlow("rgba(110,255,190,0.9)");
var glowGold = makeGlow("rgba(255,215,130,0.95)");
var glowPink = makeGlow("rgba(255,170,210,0.9)");

function makeCloud() {
  var c = document.createElement("canvas"); c.width = 220; c.height = 110;
  var g = c.getContext("2d");
  var blobs = [[60,70,44],[105,52,54],[150,68,46],[85,78,38],[130,80,40]];
  for (var i = 0; i < blobs.length; i++) {
    var b = blobs[i];
    var gr = g.createRadialGradient(b[0], b[1] - 10, 4, b[0], b[1], b[2]);
    gr.addColorStop(0, "rgba(190,212,232,0.62)");
    gr.addColorStop(0.6, "rgba(140,175,205,0.26)");
    gr.addColorStop(1, "rgba(120,155,190,0)");
    g.fillStyle = gr; g.beginPath(); g.arc(b[0], b[1], b[2], 0, 6.2832); g.fill();
  }
  return c;
}
var cloudSprite = makeCloud();
function makeSmoke() {
  var c = document.createElement("canvas"); c.width = c.height = 64;
  var g = c.getContext("2d");
  var gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,0.85)");
  gr.addColorStop(0.55, "rgba(255,255,255,0.38)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}
var smokeSprite = makeSmoke();
var smokeTintCache = {};
function smokeTinted(rgb) {
  if (smokeTintCache[rgb]) return smokeTintCache[rgb];
  var c = document.createElement("canvas"); c.width = c.height = 64;
  var g = c.getContext("2d");
  g.drawImage(smokeSprite, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = "rgb(" + rgb + ")"; g.fillRect(0, 0, 64, 64);
  smokeTintCache[rgb] = c;
  return c;
}

/* ---------- photoreal sprite assets (self-generated, cut out) ---------- */
var SPR = {};           /* tinted / silhouette variants, built on load */
var assetsLoaded = 0, assetsTotal = 0, coreLoaded = 0, CORE_TOTAL = 4;
function makeVariant(img, tint, silhouette, maxW) {
  /* variants are baked near display size: a 512px source drawn at ~100px
     in 14 slices every frame is pure GPU sampling waste */
  var scale = Math.min(1, (maxW || 288) / img.naturalWidth);
  var c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(img.naturalWidth * scale));
  c.height = Math.max(2, Math.round(img.naturalHeight * scale));
  var g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, c.width, c.height);
  if (silhouette) {
    g.globalCompositeOperation = "source-in";
    g.fillStyle = silhouette; g.fillRect(0, 0, c.width, c.height);
  } else if (tint) {
    g.globalCompositeOperation = "multiply";
    g.fillStyle = tint; g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(img, 0, 0, c.width, c.height);
  }
  return c;
}
var SPR_RAW = {};
function loadAsset(key, src, build, isCore) {
  assetsTotal++;
  var img = new Image();
  img.onload = function () { SPR_RAW[key] = img; build(img); assetDone(isCore); if (typeof refreshPreviewLoading === "function") refreshPreviewLoading(); if (typeof scheduleFormStrip === "function") scheduleFormStrip(); };
  img.onerror = function () { assetDone(isCore); }; /* missing file: graceful skip, never a white screen */
  img.src = src;
}
function assetDone(isCore) {
  assetsLoaded++;
  if (isCore) coreLoaded++;
  if (coreLoaded >= CORE_TOTAL) {
    var hint = document.getElementById("loadHint");
    if (hint) hint.classList.add("done");
  }
}
loadAsset("bg", "assets/img-cc3eab3a90.jpg", function (img) { SPR.bg = img; buildStaticLayers(); }, true);
[1, 2, 3].forEach(function (tier) {
  loadAsset("playerT" + tier, "assets/player-t" + tier + ".png", function (img) {
    SPR["playerT" + tier] = makeVariant(img, null, null);
    SPR["playerT" + tier + "Sil"] = makeVariant(img, null, "#01060d");
    SPR["playerT" + tier + "Flash"] = makeVariant(img, null, "#ffffff");
  }, tier === 1);
});
/* ten evolution forms per aircraft; stock airframe maps form1-4/5-9/10 to t1/t2/t3 */
var FORM_NAMES = ["素机出击","翼刃展开","龙翼光环","水晶异翼","刀锋冠冕","双环觉醒","天使僚机","双层翼展","十喷全开","终极神翼"];
var FORM_DESC = ["素机出击 · 双喷口小喷 · 单线直射","长出本机专属翼饰（火焰舌/光羽/花瓣/冰棱…各不同）· 双线",
  "装上机炮吊舱（带本机徽记）· 四喷口大喷 · 三线扇形","本机专属光环成型 · 追踪导弹",
  "第二层专属翼饰展开 · 五线扇形","装上导弹吊舱 · 六喷口全开 · 核心增幅 · 穿透弹",
  "僚机伴飞（各机飞法不同+迷你光环）· 闪电链","第三层专属翼饰展开 · 超级氮气 · 七线散射",
  "专属轨道饰环绕（形状/数量/轨迹各不同）· 领域环成型","终极领域全开（每机几何完全不同）· 九线全开"];
/* body width stays ~constant: evolution = new airframe + components, not growing */
var FORM_W = [86, 96, 104, 102, 104, 106, 106, 106, 104, 110];
function formW() { return FORM_W[clamp(player.weapon, 1, 10) - 1]; }
/* each class plays differently: trait text, body/component tint, preview filter */
var CLASS_TRAITS = {
  stock:   { trait: "原厂青弧 · 电弧游走+马赫环尾焰 · 炸弹充能更快", tint: null, filter: "none" },
  t1:      { trait: "疾风轻型 · 风痕残影+细长针弹 · 射速 +22% 跟手灵敏", tint: "rgb(210,245,255)", filter: "hue-rotate(-8deg) saturate(1.15)" },
  t2:      { trait: "重炮压制 · 冲击波尾焰+粗壳弹 · 主炮伤害 +1", tint: "rgb(255,238,205)", filter: "sepia(.35) saturate(1.3)" },
  t3:      { trait: "旗舰棱镜 · 星屑轨道环绕 · 形态4起金白链击跳敌", tint: "rgb(240,226,255)", filter: "hue-rotate(80deg) saturate(1.35)" },
  crimson: { trait: "火焰系 · 余烬升腾+火鞭翼痕 · 点燃与爆炸溅射", tint: "rgb(255,199,178)", filter: "hue-rotate(155deg) saturate(1.65)" },
  pearl:   { trait: "圣光系 · 光羽飘落+圣环光柱 · 双层护盾拾取回血", tint: "rgb(255,248,228)", filter: "sepia(.45) brightness(1.12) saturate(1.25)" },
  emerald: { trait: "自然系 · 藤蔓生长+孢子环绕 · 再生回血缠绕减速", tint: "rgb(196,255,222)", filter: "hue-rotate(-52deg) saturate(1.5)" },
  sakura:  { trait: "花瓣系 · 樱瓣飘旋+花瓣尾流 · 超宽散射弹幕", tint: "rgb(255,214,236)", filter: "hue-rotate(138deg) saturate(1.4) brightness(1.06)" },
  abyss:   { trait: "深海系 · 气泡水纹+荧光脉冲 · 导弹更早更多更准", tint: "rgb(190,228,255)", filter: "hue-rotate(24deg) saturate(1.6)" },
  solar:   { trait: "熔岩系 · 熔滴热浪+熔炉核心 · 中央激光持续灼烧", tint: "rgb(255,224,186)", filter: "hue-rotate(-150deg) saturate(1.6) brightness(1.05)" },
  frost:   { trait: "冰雪系 · 雪花冰晶+寒气白雾 · 减速冻结精英", tint: "rgb(222,248,255)", filter: "hue-rotate(-10deg) saturate(.85) brightness(1.14)" }
};
function classTrait() { return CLASS_TRAITS[selectedSkin] || CLASS_TRAITS.stock; }
var FORM_NUM = ["一","二","三","四","五","六","七","八","九","十"];
function playerTier() { return player.weapon >= 10 ? 3 : player.weapon >= 5 ? 2 : 1; }
var TIER_NAMES = { 1: "基础型", 2: "进阶型", 3: "旗舰型" };
var TIER_W = { 1: 84, 2: 94, 3: 106 };
/* ten player appearances: evolution line + seven color skins (extensible catalog) */
var SKIN_CATALOG = [
  { id: "stock",   name: "原厂进化", img: "assets/img-5621775a4c.png", glow: "rgba(53,224,255,.42)",
    desc: "均衡全能 · 部件骨骼拼装·逐形态装配 · 标准弹道" },
  { id: "t1",      name: "基础型",   img: "assets/img-a9dd4ff565.png", glow: "rgba(127,231,255,.36)",
    desc: "轻型机动 · 射速快跟手灵 · 部件骨骼拼装" },
  { id: "t2",      name: "进阶型",   img: "assets/img-83e93485b6.png", glow: "rgba(127,231,255,.42)",
    desc: "重炮压制 · 主炮更疼 · 部件骨骼拼装" },
  { id: "t3",      name: "旗舰型",   img: "assets/img-5621775a4c.png", glow: "rgba(255,220,150,.44)",
    desc: "旗舰棱镜 · 星屑轨道+金白链击早解锁 · 部件骨骼拼装" },
  { id: "crimson", name: "猩红金",   img: "assets/img-dcfac0a1f4.png", glow: "rgba(255,110,60,.46)",
    desc: "火焰系 · 燃烧+爆炸溅射 · 余烬火鞭专属特效" },
  { id: "pearl",   name: "珍珠白金", img: "assets/img-5e1bbce170.png", glow: "rgba(255,215,130,.46)",
    desc: "圣光系 · 双层护盾拾取回血 · 光羽圣环专属特效" },
  { id: "emerald", name: "祖母绿",   img: "assets/img-5679ec03a8.png", glow: "rgba(110,255,190,.42)",
    desc: "自然系 · 击杀再生藤蔓减速 · 藤蔓孢子专属特效" },
  { id: "sakura",  name: "樱粉",     img: "assets/img-b8e371194f.png", glow: "rgba(255,170,210,.44)",
    desc: "花瓣系 · 超宽散射花瓣弹 · 樱瓣飘旋专属特效" },
  { id: "abyss",   name: "深海",     img: "assets/img-501a7219af.png", glow: "rgba(77,216,255,.44)",
    desc: "追踪系 · 导弹群 · 气泡水纹专属特效" },
  { id: "solar",   name: "熔金",     img: "assets/img-809eb3c2bc.png", glow: "rgba(255,150,50,.48)",
    desc: "激光系 · 中央激光持续灼烧 · 熔滴热浪专属特效" },
  { id: "frost",   name: "冰霜",     img: "assets/img-0cb945826e.png", glow: "rgba(170,230,255,.44)",
    desc: "冰冻系 · 减速冻结精英 · 雪花冰晶专属特效" }
];
SKIN_CATALOG.forEach(function (entry) {
  if (entry.id === "stock" || entry.id[0] === "t") return;
  loadAsset("skin-" + entry.id, entry.img, function (img) {
    SPR["skin-" + entry.id] = makeVariant(img, null, null);
    SPR["skin-" + entry.id + "Sil"] = makeVariant(img, null, "#01060d");
    SPR["skin-" + entry.id + "Flash"] = makeVariant(img, null, "#ffffff");
  });
});
/* ten real airframes (one per form) + four assembly components; missing = graceful fallback */
for (var fi2 = 1; fi2 <= 10; fi2++) (function (n) {
  loadAsset("form" + n, "assets/form-" + n + ".png", function (img) {
    SPR["form" + n] = makeVariant(img, null, null);
    SPR["form" + n + "Sil"] = makeVariant(img, null, "#01060d");
    SPR["form" + n + "Flash"] = makeVariant(img, null, "#ffffff");
  });
})(fi2);
[["compDrones", "assets/img-d87766ad56.png"]
].forEach(function (pair) {
  loadAsset(pair[0], pair[1], function (img) { SPR[pair[0]] = makeVariant(img, null, null); });
});
/* modeled part-rig pieces: fuselage / wings / tail / pods (transparent, no baked flame) */
[["partFuselage", "assets/img-55fb2f38d1.png"], ["partWingL", "assets/img-9422d255ad.png"],
 ["partWingR", "assets/img-682a45e356.png"], ["partTail", "assets/img-d7426e550a.png"],
 ["partPod1", "assets/img-6dab2279c7.png"], ["partPod2", "assets/img-80643ffac2.png"],
 ["partPod3", "assets/img-fe42a00a6c.png"], ["partPod4", "assets/img-3aad569f92.png"]
].forEach(function (pair) {
  loadAsset(pair[0], pair[1], function (img) {
    SPR[pair[0]] = makeVariant(img, null, null);
    SPR[pair[0] + "Flash"] = makeVariant(img, null, "#ffffff");
  });
});
var tintCache = {};
function tintedSprite(key, tint) {
  if (!tint) return SPR[key] || SPR_RAW[key];
  var ck = key + "|" + tint;
  if (tintCache[ck]) return tintCache[ck];
  var raw = SPR_RAW[key];
  if (!raw) return SPR[key];
  var c = makeVariant(raw, tint, null);
  tintCache[ck] = c;
  return c;
}
/* five bosses rotate per encounter: appearance + core + bullet color per set */
var BOSS_CATALOG = [
  { key: "boss",  file: "assets/img-ea8330f060.png",   name: "空中战舰",   core: "orange", arc: "#ffb03a", w: 0.97,
    bullet: ["rgba(255,246,230,1)", "rgba(255,176,58,0.95)", "rgba(242,90,40,0.7)"] },
  { key: "boss2", file: "assets/img-f7b20c22f6.png", name: "猩红蛛皇",   core: "red",    arc: "#ff6a4d", w: 0.95,
    bullet: ["rgba(255,240,235,1)", "rgba(255,90,70,0.95)", "rgba(200,30,40,0.7)"] },
  { key: "boss3", file: "assets/img-b4085af0a3.png", name: "环形空间站", core: "cyan", arc: "#4dd8c8", w: 0.92,
    bullet: ["rgba(240,255,252,1)", "rgba(77,216,200,0.95)", "rgba(16,120,140,0.7)"] },
  { key: "boss4", file: "assets/img-5cf4eaf08b.png", name: "机械巨龙",   core: "green",  arc: "#6effbe", w: 0.72,
    bullet: ["rgba(240,255,246,1)", "rgba(110,255,190,0.95)", "rgba(20,180,120,0.7)"] },
  { key: "boss5", file: "assets/img-2b94d984d9.png", name: "天使羽翼",   core: "gold",   arc: "#ffd782", w: 0.95,
    bullet: ["rgba(255,250,235,1)", "rgba(255,215,130,0.95)", "rgba(230,160,50,0.7)"] }
];
var bossIndex = 0;
function coreGlowSprite(core) {
  return core === "orange" || core === "red" ? glowOrange
       : core === "green" ? glowGreen
       : core === "gold" || core === "cream" ? glowGold
       : core === "pink" ? glowPink : glowCyan;
}
var selectedSkin = "stock"; /* stock = tier evolution airframes; skins fly the whole run */
function skinEntry(id) {
  for (var i = 0; i < SKIN_CATALOG.length; i++) if (SKIN_CATALOG[i].id === id) return SKIN_CATALOG[i];
  return SKIN_CATALOG[0];
}
/* difficulty: normal is the upscaled baseline (serious dodging required) */
/* difficulty rebalanced to the middle: normal = serious play clears it,
   a few mistakes don't collapse the run; hard keeps real pressure */
var DIFFS = {
  easy:   { label: "简单", hp: 0.55, speed: 0.82, spawn: 1.55, fire: 1.65, bspeed: 0.76, bossHp: 0.52, drop: 1.9,  lives: 5, bombs: 4, energy: 1.6 },
  normal: { label: "普通", hp: 0.68,  speed: 0.92, spawn: 1.28, fire: 1.32, bspeed: 0.82, bossHp: 0.7,  drop: 1.45, lives: 4, bombs: 3, energy: 1.3 },
  hard:   { label: "困难", hp: 1.08, speed: 1.05, spawn: 0.9,  fire: 0.92, bspeed: 1.05, bossHp: 1.1,  drop: 0.85, lives: 3, bombs: 2, energy: 0.92 }
};
var difficultyLevel = "normal";
function diffCfg() { return DIFFS[difficultyLevel]; }
/* ===== per-aircraft signature FX: every airframe owns a different system =====
   kind = ambient particle + signature替代物, tail = exhaust morphology,
   halo = ring style, coreShape, flap = wing rhythm, shape = silhouette proportions,
   bullet = projectile shape. No two aircraft share a combination. */
var FX_PROFILES = {
  stock:   { flame: ["#ffffff", "#7fe7ff", "#1d7fe8"], accent: "#7fe7ff", rgb: "127,231,255", core: "cyan",
             kind: "arc", tail: "mach", halo: "segment", coreShape: "diamond", bullet: "capsule", arcRate: 7,
             flap: { speed: 1, amp: 1, bend: 1 }, shape: { wingW: 1, wingH: 1, fuseW: 1, fuseH: 1, tailW: 1, rootY: 16, blade: 1, pod: 1 } },
  t1:      { flame: ["#ffffff", "#c9f6ff", "#57b8e8"], accent: "#c9f6ff", rgb: "201,246,255", core: "cyan",
             kind: "wind", tail: "wind", halo: "chevron", coreShape: "triangle", bullet: "needle", arcRate: 0,
             flap: { speed: 1.65, amp: 0.62, bend: 0.7 }, shape: { wingW: 0.92, wingH: 0.8, fuseW: 0.8, fuseH: 1.09, tailW: 0.86, rootY: 20, blade: 0.85, pod: 0.82 } },
  t2:      { flame: ["#fff6e6", "#ffc978", "#e86a1c"], accent: "#ffc978", rgb: "255,201,120", core: "orange",
             kind: "pressure", tail: "pressure", halo: "armor", coreShape: "hex", bullet: "shell", arcRate: 0,
             flap: { speed: 0.62, amp: 0.55, bend: 0.45 }, shape: { wingW: 1.04, wingH: 1.12, fuseW: 1.28, fuseH: 0.94, tailW: 1.22, rootY: 12, blade: 0.9, pod: 1.3 } },
  t3:      { flame: ["#ffffff", "#ffe9bd", "#e8a83d"], accent: "#ffe9bd", rgb: "255,233,189", core: "gold",
             kind: "prism", tail: "prism", halo: "orbit", coreShape: "star", bullet: "prism", arcRate: 0,
             flap: { speed: 0.9, amp: 0.85, bend: 0.85 }, shape: { wingW: 1.02, wingH: 0.94, fuseW: 0.92, fuseH: 1.06, tailW: 1.02, rootY: 14, blade: 1.08, pod: 1 } },
  crimson: { flame: ["#fff6e6", "#ffb03a", "#f24d1c"], accent: "#ff9a4d", rgb: "255,154,77", core: "orange",
             kind: "ember", tail: "flame", halo: "flame", coreShape: "teardrop", bullet: "fireball", arcRate: 0,
             flap: { speed: 1.35, amp: 1.1, bend: 1.15 }, shape: { wingW: 1.0, wingH: 0.96, fuseW: 0.96, fuseH: 1.02, tailW: 1.06, rootY: 10, blade: 1.22, pod: 1.05 } },
  pearl:   { flame: ["#ffffff", "#ffe9bd", "#e8c87a"], accent: "#ffd98a", rgb: "255,217,138", core: "cream",
             kind: "feather", tail: "light", halo: "saint", coreShape: "sun", bullet: "orb", arcRate: 0,
             flap: { speed: 0.55, amp: 1.25, bend: 1.3 }, shape: { wingW: 1.1, wingH: 0.86, fuseW: 0.86, fuseH: 1.05, tailW: 0.94, rootY: 14, blade: 0.92, pod: 0.9 } },
  emerald: { flame: ["#ffffff", "#a8ffd8", "#1db87e"], accent: "#6effbe", rgb: "110,255,190", core: "green",
             kind: "leaf", tail: "jade", halo: "vine", coreShape: "seed", bullet: "seed", arcRate: 0,
             flap: { speed: 0.72, amp: 1.15, bend: 1.55 }, shape: { wingW: 1.06, wingH: 1.05, fuseW: 0.94, fuseH: 1.0, tailW: 0.98, rootY: 18, blade: 0.95, pod: 0.88 } },
  sakura:  { flame: ["#ffffff", "#ffd3e8", "#ff7ab8"], accent: "#ffb8d9", rgb: "255,184,217", core: "pink",
             kind: "petal", tail: "petal", halo: "petal", coreShape: "flower", bullet: "petal", arcRate: 0,
             flap: { speed: 1.9, amp: 0.7, bend: 1.2 }, shape: { wingW: 0.96, wingH: 0.9, fuseW: 0.88, fuseH: 1.0, tailW: 0.92, rootY: 16, blade: 0.9, pod: 0.85 } },
  abyss:   { flame: ["#ffffff", "#8ae8ff", "#1d5fd8"], accent: "#4dd8ff", rgb: "77,216,255", core: "cyan",
             kind: "bubble", tail: "water", halo: "ripple", coreShape: "droplet", bullet: "droplet", arcRate: 0,
             flap: { speed: 0.8, amp: 1.2, bend: 1.7 }, shape: { wingW: 1.14, wingH: 1.08, fuseW: 1.02, fuseH: 0.98, tailW: 1.12, rootY: 20, blade: 1.0, pod: 0.95 } },
  solar:   { flame: ["#fff6e6", "#ffb03a", "#d83d0c"], accent: "#ffb03a", rgb: "255,176,58", core: "orange",
             kind: "magma", tail: "magma", halo: "molten", coreShape: "furnace", bullet: "magma", arcRate: 0,
             flap: { speed: 0.68, amp: 0.8, bend: 0.6 }, shape: { wingW: 1.05, wingH: 1.06, fuseW: 1.14, fuseH: 0.97, tailW: 1.18, rootY: 13, blade: 1.05, pod: 1.15 } },
  frost:   { flame: ["#ffffff", "#c9f2ff", "#4da8e8"], accent: "#bdeaff", rgb: "189,234,255", core: "cyan",
             kind: "snow", tail: "frost", halo: "ice", coreShape: "snowflake", bullet: "shard", arcRate: 0,
             flap: { speed: 0.85, amp: 0.42, bend: 0.35 }, shape: { wingW: 1.0, wingH: 0.88, fuseW: 0.9, fuseH: 1.04, tailW: 0.96, rootY: 15, blade: 1.12, pod: 0.92 } }
};
function fxProfile() {
  return FX_PROFILES[selectedSkin] || FX_PROFILES.stock;
}
/* ===== per-form FX ladder 1→10: every form visibly steps up, 8→9→10 jumps =====
   density = particle counts, glow = airframe aura, bullet/flame/halo = sizes,
   ambient = signature motes around the ship, trail = afterglow strength.
   Form 9 = crown fully open (domain ring forms, density ~1.5x of 8);
   Form 10 = ultimate domain (full field, particle storm, afterimages). */
var FORM_FX = {
  density: [0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.55, 1.85],
  glow:    [0.45, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05, 1.15, 1.38, 1.62],
  bullet:  [0.85, 0.9, 0.95, 1.0, 1.04, 1.08, 1.12, 1.16, 1.22, 1.3],
  flame:   [0.8, 0.88, 0.96, 1.04, 1.1, 1.18, 1.26, 1.34, 1.5, 1.68],
  halo:    [0, 0, 0, 0.7, 0.8, 0.9, 1.0, 1.1, 1.28, 1.48],
  ambient: [3, 4, 5, 6, 7, 8, 9, 10, 13, 16],
  trail:   [0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.08, 1.16, 1.3, 1.45]
};
function formFx(form) {
  var i = clamp(Math.round(form || player.weapon), 1, 10) - 1, o = {};
  for (var k in FORM_FX) o[k] = FORM_FX[k][i];
  return o;
}
var DOMAIN_NAMES = { arc: "电弧领域", wind: "疾风领域", pressure: "重炮领域", prism: "棱镜领域",
  ember: "火焰领域", feather: "圣光领域", leaf: "森罗领域", petal: "花瓣领域",
  bubble: "深海领域", magma: "熔岩领域", snow: "冰雪领域" };
function domainName() { return DOMAIN_NAMES[fxProfile().kind] || "终极领域"; }
function playerSpriteKey(tier) {
  if (selectedSkin === "stock") return "playerT" + tier;
  if (selectedSkin[0] === "t") return "playerT" + selectedSkin[1];
  return "skin-" + selectedSkin;
}
loadAsset("enemy", "assets/img-bae8801dd9.png", function (img) {
  SPR.scout  = makeVariant(img, "rgb(238,230,224)", null);
  SPR.weaver = makeVariant(img, "rgb(128,196,190)", null);   /* teal-steel */
  SPR.dart   = makeVariant(img, "rgb(255,158,146)", null);   /* hot crimson */
  SPR.charger = makeVariant(img, "rgb(255,120,110)", null);
  SPR.flanker = makeVariant(img, "rgb(190,170,255)", null);
  SPR.bonus   = makeVariant(img, "rgb(255,230,160)", null);
  SPR.meteor  = makeVariant(img, "rgb(120,112,104)", null);
  SPR.heavy  = makeVariant(img, "rgb(232,188,146)", null);   /* copper gunship */
  SPR.enemyFlash = makeVariant(img, null, "#ffffff");
  SPR.enemySil = makeVariant(img, null, "#01060d");
}, true);
BOSS_CATALOG.forEach(function (def, i) {
  loadAsset(def.key, def.file, function (img) {
    SPR[def.key] = makeVariant(img, "rgb(232,236,244)", null, 640);
    SPR[def.key + "Flash"] = makeVariant(img, null, "#ffffff", 640);
    SPR[def.key + "Sil"] = makeVariant(img, null, "#01060d", 640);
  }, i === 0);
});
/* draw a sprite centered at x,y with display width w; returns display height */
function drawSprite(img, x, y, w, rot, alpha) {
  var h = w * img.height / img.width;
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  if (alpha != null) ctx.globalAlpha *= alpha;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
  return h;
}
/* draw a sprite in vertical slices so wings flex softly: root steady, tips lag behind.
   amp = tip travel px, phase = breath phase, bank tilts outer wing down / inner up. */
function drawSliced(img, w, h, amp, phase, bank) {
  var slices = [14, 10, 7][QLEVEL], sw = img.width / slices, dw = w / slices;
  for (var i = 0; i < slices; i++) {
    var u = (i + 0.5) / slices * 2 - 1; /* -1 left tip .. 1 right tip */
    var flex = Math.sin(phase - Math.abs(u) * 1.25) * amp * Math.pow(Math.abs(u), 1.6);
    var tilt = -(bank || 0) * u * 7;
    ctx.drawImage(img, i * sw, 0, sw + 1, img.height,
                  -w / 2 + i * dw, -h / 2 + flex + tilt, dw + 1, h);
  }
}
/* fallback if an asset failed: sharp dark silhouette, never a white screen */
function drawFallbackJet(x, y, w, rot, accent) {
  var h = w * 1.05;
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
  ctx.fillStyle = "#16222f"; ctx.strokeStyle = accent; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, -h / 2); ctx.lineTo(w * 0.1, -h * 0.1); ctx.lineTo(w / 2, h * 0.32);
  ctx.lineTo(w * 0.18, h * 0.3); ctx.lineTo(w * 0.12, h / 2); ctx.lineTo(-w * 0.12, h / 2);
  ctx.lineTo(-w * 0.18, h * 0.3); ctx.lineTo(-w / 2, h * 0.32); ctx.lineTo(-w * 0.1, -h * 0.1);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  return h;
}

