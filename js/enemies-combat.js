/* ---------- enemies ---------- */
var ENEMY_TYPES = {
  scout:   { hp: 3,  r: 17, speed: 128, score: 90,   fireEvery: 0 },
  weaver:  { hp: 6,  r: 20, speed: 104, score: 120,  fireEvery: 2.0 },
  heavy:   { hp: 40, r: 36, speed: 50,  score: 1000, fireEvery: 1.7 },
  dart:    { hp: 2,  r: 13, speed: 288, score: 100,  fireEvery: 0 },
  charger: { hp: 3,  r: 15, speed: 142, score: 100,  fireEvery: 0 },
  flanker: { hp: 5,  r: 18, speed: 182, score: 150,  fireEvery: 1.9 },
  bonus:   { hp: 1,  r: 15, speed: 255, score: 50,   fireEvery: 0 },
  meteor:  { hp: 24, r: 30, speed: 68,  score: 60,   fireEvery: 0 }
};
function difficulty() { return clamp(playTime / 150, 0, 1); } /* 0→1 over 2.5 min */
function spawnEnemy(type, x) {
  var t = ENEMY_TYPES[type], d = difficulty();
  var hpScale = (1 + d * 0.85 + (wave - 1) * 0.09) * diffCfg().hp
              * (1 + Math.max(0, player.weapon - 5) * 0.03);
  var sideEntry = type === "flanker" || type === "bonus";
  var fromLeft = Math.random() < 0.5;
  enemies.push({
    type: type,
    x: sideEntry ? (fromLeft ? -50 : W + 50) : (x != null ? x : rand(36, W - 36)),
    y: sideEntry ? rand(H * 0.12, H * 0.42) : -50,
    vx: sideEntry ? (fromLeft ? 1 : -1) * t.speed : 0, vy: 0, state2: "enter", stateT: 0,
    baseX: 0, t: rand(0, 6.28), hp: Math.round(t.hp * hpScale), maxHp: Math.round(t.hp * hpScale),
    r: t.r, speed: t.speed * rand(0.88, 1.14) * (1 + d * 0.28) * diffCfg().speed,
    fireTimer: rand(0.9, 2.2), flash: 0, rot: 0, seed: rand(0, 100)
  });
  var e = enemies[enemies.length - 1]; e.baseX = e.x;
  return e;
}
var directorFlags = {};
function runPhase() {
  var t = playTime % 150;
  if (boss) return "boss";
  if (t < 12) return "warmup";
  if (t < 34) return "climb";
  if (t < 46) return "elite1";
  if (t < 58) return "breather"; /* longer exhale before the pressure push */
  if (t < 78) return "pressure";
  if (t < 90) return "elite2";
  return "warning";
}
function spawnWaveLogic(dt) {
  if (boss) return;
  var phase = runPhase();
  var cycle = Math.floor(playTime / 150);
  function once(key, fn) {
    var k = cycle + ":" + key;
    if (!directorFlags[k]) { directorFlags[k] = 1; fn(); }
  }
  if (phase === "elite1") once("elite1", function () { spawnEnemy("heavy", W / 2); spawnEnemy("flanker"); showBanner("ELITE · 精英接近", true); });
  if (phase === "elite2") once("elite2", function () { spawnEnemy("heavy", W * 0.3); spawnEnemy("heavy", W * 0.72); spawnEnemy("charger", W / 2); showBanner("ELITE · 双精英接近", true); });
  if (phase === "breather") once("bonus", function () {
    for (var i = 0; i < 5; i++) { var b = spawnEnemy("bonus"); b.x = -50 - i * 64; b.vx = Math.abs(b.vx); b.y = H * 0.16 + i * 16; }
  });
  if (phase === "warning") {
    once("warn", function () { showBanner("WARNING", true); sfx.alarm(); });
    if (playTime % 150 > 96) once("boss", function () { spawnBoss(); });
    return;
  }
  spawnTimer -= dt;
  if (spawnTimer > 0) return;
  var d = difficulty();
  var interval = { warmup: 1.45, climb: 0.95, elite1: 1.25, breather: 2.8, pressure: 0.68, elite2: 0.88 }[phase] || 1;
  spawnTimer = interval * rand(0.82, 1.22) * (1 - d * 0.18) * diffCfg().spawn;
  var roll = Math.random();
  if (phase === "warmup") {
    var cx = rand(80, W - 80);
    for (var i = -1; i <= 2; i++) { var e0 = spawnEnemy("scout", cx + i * 52); e0.y = -50 - Math.abs(i) * 8; }
  } else if (phase === "breather") {
    if (roll < 0.6) spawnEnemy("bonus"); else spawnEnemy("scout");
  } else if (phase === "pressure") {
    if (roll < 0.26) { spawnEnemy("charger", rand(40, W * 0.3)); spawnEnemy("charger", rand(W * 0.7, W - 40)); }
    else if (roll < 0.52) spawnEnemy("weaver");
    else if (roll < 0.7) spawnEnemy("flanker");
    else if (roll < 0.8) spawnEnemy("meteor");
    else if (roll < 0.88) { spawnEnemy("dart", rand(40, W * 0.4)); spawnEnemy("dart", rand(W * 0.6, W - 40)); }
    else spawnEnemy("scout");
  } else if (phase === "elite1" || phase === "elite2") {
    if (roll < 0.4) spawnEnemy("scout");
    else if (roll < 0.65) spawnEnemy("weaver");
    else if (roll < 0.85) spawnEnemy("flanker");
    else spawnEnemy("charger");
  } else { /* climb */
    if (roll < 0.42) spawnEnemy("weaver");
    else if (roll < 0.62) spawnEnemy("scout");
    else if (roll < 0.78) spawnEnemy("flanker");
    else if (roll < 0.9) spawnEnemy("charger");
    else spawnEnemy("meteor");
  }
}
var BOSS_FORMS = ["巡航压制","扇形展开","螺旋弹幕","装甲开裂","召唤僚机","交叉火力","激光扫射","追踪猎杀","环形全屏","最终狂暴"];
function spawnBoss() {
  var hp = Math.round((1180 + wave * 255) * diffCfg().bossHp
                     * (1 + Math.max(0, player.weapon - 5) * 0.045));
  var def = BOSS_CATALOG[bossIndex % BOSS_CATALOG.length];
  bossIndex++;
  boss = { type: "boss", def: def, x: W / 2, y: -160, baseX: W / 2, t: 0, hp: hp, maxHp: hp, r: 74,
           speed: 55, fireTimer: 1.6, radialTimer: 3.2, summonTimer: 6, flash: 0, entered: false, phase: 1, form: 1 };
  enemies.push(boss);
  document.getElementById("bossName").textContent = def.name + " · 形态 1/10";
  showBanner("WARNING · " + def.name + "接近", true);
  sfx.alarm();
  trauma = Math.min(1, trauma + 0.35);
}

/* ---------- powerups ---------- */
var POWER_KINDS = {
  weapon: { label: "P", name: "火力升级" },
  shield: { label: "S", name: "能量护盾" },
  bomb:   { label: "B", name: "炸弹 +1" },
  life:   { label: "+", name: "机体修复 +1" }
};
function dropPowerup(x, y, forceKind) {
  var kind = forceKind;
  if (!kind) {
    var roll = Math.random();
    if (player.weapon < 10 && roll < 0.58) kind = "weapon";
    else if (roll < 0.74) kind = "shield";
    else if (roll < 0.92) kind = "bomb";
    else kind = player.lives < 4 ? "life" : "weapon";
  }
  powerups.push({ kind: kind, x: x, y: y, vy: 95, t: rand(0, 6.28), pop: 0 });
}
function applyPowerup(p) {
  var info = POWER_KINDS[p.kind];
  var formBefore = player.weapon;
  if (p.kind === "weapon" && player.weapon >= 10) {
    player.overloadT = Math.min(15, player.overloadT + 10);
    addFloater(player.x, player.y - 84, "暴走 · 得分×2", fxProfile().accent, 19);
    showBanner("BERSERK · 暴走", false, "gold");
    rings.push({ x: player.x, y: player.y, r: 14, vr: 620, life: 0.5, maxLife: 0.5, width: 6, color: fxProfile().rgb });
    spawnClassParticles(player.x, player.y, 30, 300, 0.9, 7, -40);
  }
  if (p.kind === "weapon") player.weapon = Math.min(10, player.weapon + 1);
  else if (p.kind === "shield") {
    player.shield = selectedSkin === "pearl" ? 2 : 1;
    player.shieldT = selectedSkin === "pearl" ? 14 : 9;
    if (selectedSkin === "pearl" && player.lives < 5) {
      player.lives++; addFloater(player.x, player.y - 70, "圣光修复 +1", "#ffe9bd", 16);
    }
  }
  else if (p.kind === "bomb") player.bombs = Math.min(5, player.bombs + 1);
  else if (p.kind === "life") player.lives = Math.min(5, player.lives + 1);
  player.pickupCount++;
  if (selectedSkin === "pearl") player.energy = Math.min(100, player.energy + 14);
  player.squash = 1;
  addFloater(player.x, player.y - 52, info.name, "#bdf1ff", 16);
  rings.push({ x: player.x, y: player.y, r: 10, vr: 260, life: 0.4, maxLife: 0.4, width: 4, color: fxProfile().rgb });
  spawnClassParticles(player.x, player.y, 16, 170, 0.75, 5.6, -30);
  sfx.pickup();
  if (player.weapon > formBefore) {
    /* every form-up: deep breath burst, pressure ring, form name */
    var form = player.weapon;
    player.evolveT = 1.15; player.assembleT = 1.15; /* new component flies in and locks on */
    hitStop = Math.max(hitStop, form >= 10 ? 0.16 : form >= 9 ? 0.1 : 0.045);
    if (form >= 10) slowmo = Math.max(slowmo, 0.55); /* ultimate: brief slow-motion eruption */
    trauma = Math.min(1, trauma + (form >= 9 ? 0.34 : 0.16));
    flash(el.flashWhite, form >= 10 ? 0.38 : form >= 9 ? 0.28 : 0.15);
    evolveFx(player.x, player.y, form);
    var eprof = fxProfile();
    [220, 320, 430].forEach(function (vr, i) {
      rings.push({ x: player.x, y: player.y, r: 12 + i * 10, vr: vr, life: 0.5, maxLife: 0.5,
                   width: 2.5 - i * 0.6, color: eprof.rgb });
    });
    spawnParticle({ type: "glow", x: player.x, y: player.y, vx: 0, vy: 0, life: 0.45, maxLife: 0.45,
                    size: 210, sprite: coreGlowSprite(eprof.core), drag: 0, grav: 0 });
    /* evolution burst in the class silhouette: feathers/petals/snow/embers... */
    spawnClassParticles(player.x, player.y, form >= 10 ? 30 : 20, 270, 0.95, 6.6, -50);
    sparks(player.x, player.y, 18, eprof.accent);
    addFloater(player.x, player.y - 96, "形态·" + FORM_NUM[form - 1] + " " + FORM_NAMES[form - 1],
               eprof.accent, 23);
    addFloater(player.x, player.y + 86, FORM_DESC[form - 1], "#bdf1ff", 13);
    showBanner(form >= 10 ? "终极形态 · " + domainName() + "展开"
             : form >= 9 ? "形态·九 " + domainName() + "成型"
             : "形态·" + FORM_NUM[form - 1] + " " + FORM_NAMES[form - 1], false, "gold");
    sfx.evolve();
    if (navigator.vibrate) navigator.vibrate([30, 40, 60]);
  }
  updateHUD();
}

/* ---------- combat ---------- */
var FIRE_INTERVAL = { 1: 0.17, 2: 0.15, 3: 0.14, 4: 0.132, 5: 0.124, 6: 0.118, 7: 0.112, 8: 0.106, 9: 0.1, 10: 0.094 };
function firePlayer() {
  var p = player, lv = p.weapon;
  var spreadMul = selectedSkin === "sakura" ? 1.55 : 1;      /* sakura: much wider fan */
  var offMul = selectedSkin === "sakura" ? 1.3 : 1;
  function bullet(x, y, angleDeg, speed, dmg, big, pierce) {
    var a = angleDeg * spreadMul * Math.PI / 180;
    var d = (dmg || 1) + (selectedSkin === "t2" && big ? 1 : 0); /* t2 heavy cannon */
    muzzleFx(x, y, a, big);
    bullets.push({ x: x, y: y, vx: Math.sin(a) * speed, vy: -Math.cos(a) * speed,
                   dmg: d, r: big ? 7 : 5, big: !!big, pierce: pierce || 0, lastHit: null,
                   shape: fxProfile().bullet, seed: rand(0, 100),
                   burn: selectedSkin === "crimson", petal: selectedSkin === "sakura",
                   slow: selectedSkin === "frost" ? 2 : selectedSkin === "emerald" ? 1 : 0 });
  }
  var noseY = p.y - 44;
  if (lv === 1) {
    bullet(p.x, noseY, 0, 680);                                            /* 1 单线 */
  } else if (lv === 2) {
    bullet(p.x - 15 * offMul, p.y - 28, 0, 680); bullet(p.x + 15 * offMul, p.y - 28, 0, 680); /* 2 双线 */
  } else if (lv === 3) {
    bullet(p.x, noseY, 0, 710, 1, true);
    bullet(p.x - 17 * offMul, p.y - 25, -13, 670); bullet(p.x + 17 * offMul, p.y - 25, 13, 670); /* 3 三线 */
  } else if (lv === 4) {
    bullet(p.x, noseY, 0, 720, 1, true);
    bullet(p.x - 17 * offMul, p.y - 25, -13, 680); bullet(p.x + 17 * offMul, p.y - 25, 13, 680); /* 4 三线+导弹 */
  } else if (lv === 5) {
    bullet(p.x, noseY, 0, 740, 2, true, 1);
    bullet(p.x - 16 * offMul, p.y - 27, -11, 710, 1, true); bullet(p.x + 16 * offMul, p.y - 27, 11, 710, 1, true);
    bullet(p.x - 28 * offMul, p.y - 15, -24, 660); bullet(p.x + 28 * offMul, p.y - 15, 24, 660); /* 5 五线 */
  } else if (lv === 6) {
    bullet(p.x, noseY, 0, 760, 2, true, 3);
    bullet(p.x - 16 * offMul, p.y - 27, -11, 720, 1, true); bullet(p.x + 16 * offMul, p.y - 27, 11, 720, 1, true);
    bullet(p.x - 28 * offMul, p.y - 15, -24, 670); bullet(p.x + 28 * offMul, p.y - 15, 24, 670);
    bullet(p.x - 34 * offMul, p.y - 4, -3, 700); bullet(p.x + 34 * offMul, p.y - 4, 3, 700);     /* 6 五线+翼炮+穿透 */
  } else if (lv === 7) {
    bullet(p.x, noseY, 0, 770, 2, true, 3);
    bullet(p.x - 16 * offMul, p.y - 27, -11, 730, 1, true); bullet(p.x + 16 * offMul, p.y - 27, 11, 730, 1, true);
    bullet(p.x - 28 * offMul, p.y - 15, -24, 680); bullet(p.x + 28 * offMul, p.y - 15, 24, 680);
    bullet(p.x - 34 * offMul, p.y - 4, -3, 710); bullet(p.x + 34 * offMul, p.y - 4, 3, 710);     /* 7 +僚机激光+闪电链 */
  } else if (lv === 8) {
    bullet(p.x, noseY, 0, 780, 2, true, 3);
    bullet(p.x - 15 * offMul, p.y - 28, -10, 740, 1, true); bullet(p.x + 15 * offMul, p.y - 28, 10, 740, 1, true);
    bullet(p.x - 26 * offMul, p.y - 17, -20, 700); bullet(p.x + 26 * offMul, p.y - 17, 20, 700);
    bullet(p.x - 34 * offMul, p.y - 7, -31, 650); bullet(p.x + 34 * offMul, p.y - 7, 31, 650); /* 8 七线 */
  } else if (lv === 9) {
    bullet(p.x, noseY, 0, 800, 3, true, 4);
    bullet(p.x - 15 * offMul, p.y - 28, -10, 750, 1, true); bullet(p.x + 15 * offMul, p.y - 28, 10, 750, 1, true);
    bullet(p.x - 26 * offMul, p.y - 17, -20, 710); bullet(p.x + 26 * offMul, p.y - 17, 20, 710);
    bullet(p.x - 34 * offMul, p.y - 7, -31, 660); bullet(p.x + 34 * offMul, p.y - 7, 31, 660);
    bullet(p.x - 40 * offMul, p.y + 2, -42, 620); bullet(p.x + 40 * offMul, p.y + 2, 42, 620); /* 9 九线雏形 */
  } else {
    bullet(p.x, noseY, 0, 820, 3, true, 99);
    bullet(p.x - 14 * offMul, p.y - 30, -8, 770, 2, true); bullet(p.x + 14 * offMul, p.y - 30, 8, 770, 2, true);
    bullet(p.x - 24 * offMul, p.y - 19, -17, 730, 1, true); bullet(p.x + 24 * offMul, p.y - 19, 17, 730, 1, true);
    bullet(p.x - 33 * offMul, p.y - 8, -27, 690); bullet(p.x + 33 * offMul, p.y - 8, 27, 690);
    bullet(p.x - 41 * offMul, p.y + 2, -38, 640); bullet(p.x + 41 * offMul, p.y + 2, 38, 640); /* 10 九线全开 */
  }
  p.recoil = 1;
  sfx.shoot();
}
function fireMissiles() {
  var offsets = player.weapon >= 9 ? [-52, -26, 26, 52] : player.weapon >= 8 ? [-46, 0, 46] : [-34, 34];
  if (selectedSkin === "abyss") offsets = player.weapon >= 8 ? [-56, -28, 0, 28, 56] : [-44, -15, 15, 44];
  offsets.forEach(function (off) {
    missiles.push({ x: player.x + off, y: player.y + 12, vx: off * 2.4, vy: -150, t: 0, r: 8 });
    spawnParticle({ type: "smoke", x: player.x + off, y: player.y + 18, vx: off * 0.6, vy: 60,
      life: 0.5, maxLife: 0.5, size: 9, color: "120,110,100", drag: 1.4, grav: 0 });
  });
}
var ENEMY_BULLET_COL = ["rgba(255,250,240,1)", "rgba(255,170,90,0.95)", "rgba(240,70,40,0.7)"];
var laserBeams = []; /* {x1,y1,x2,y2} rebuilt each frame at Lv5 */
function nearestEnemy(x, y, exclude) {
  var best = null, bestD = 1e12;
  enemies.forEach(function (e) {
    if (e.dead || (exclude && exclude.indexOf(e) >= 0)) return;
    var d = dist2(x, y, e.x, e.y);
    if (d < bestD) { bestD = d; best = e; }
  });
  return best;
}
function updateWingmanWeapons(dt) {
  var p = player;
  laserBeams = [];
  if (selectedSkin === "solar") { /* central molten laser, continuous burn */
    var st = nearestEnemy(p.x, p.y - 60);
    var tx = st && st.y < p.y - 20 ? st.x : p.x, ty = st && st.y < p.y - 20 ? st.y : -10;
    laserBeams.push({ x1: p.x, y1: p.y - 46, x2: tx, y2: ty, w: 5 + p.weapon * 0.9, color: "#ffb03a", core: "#fff6e6" });
    if (st && st.y < p.y - 20) {
      st.laserDmg = (st.laserDmg || 0) + dt * (1.6 + p.weapon * 0.75);
      if (st.laserDmg >= 1) { st.laserDmg -= 1; damageEnemy(st, 1, st.x, st.y); }
      if (Math.random() < dt * 36) sparks(st.x, st.y, 2, "#ffb03a");
    }
  }
  if (p.weapon >= 7) { /* escort drones fire their own lasers */
    [-86, 86].forEach(function (off) {
      var wx = p.x + off, wy = p.y + 12;
      var target = nearestEnemy(wx, wy);
      if (target && target.y < p.y + 30) {
        laserBeams.push({ x1: wx, y1: wy, x2: target.x, y2: target.y, w: 5, color: fxProfile().accent, core: "#ffffff" });
        target.laserDmg = (target.laserDmg || 0) + dt * (2.6 + player.weapon * 0.35);
        if (target.laserDmg >= 1) { target.laserDmg -= 1; damageEnemy(target, 1, target.x, target.y); }
        if (Math.random() < dt * 30) sparks(target.x, target.y, 2, "#bdf1ff");
      }
    });
  }
  var chainOn = p.weapon >= 7 || (selectedSkin === "t3" && p.weapon >= 4) || (selectedSkin === "abyss" && p.weapon >= 5);
  if (!chainOn) return;
  p.chainTimer -= dt;
  if (p.chainTimer <= 0) {
    p.chainTimer = p.weapon >= 10 ? 1.3 : selectedSkin === "abyss" ? 1.55 : 1.9;
    var from = { x: p.x, y: p.y - 30 }, hit = [];
    for (var i = 0; i < (p.weapon >= 10 ? 4 : 3); i++) {
      var next = nearestEnemy(from.x, from.y, hit);
      if (!next || dist2(from.x, from.y, next.x, next.y) > 340 * 340) break;
      hit.push(next);
      var pts = [], segs = 6;
      for (var j = 0; j <= segs; j++) {
        var t = j / segs;
        pts.push([lerp(from.x, next.x, t) + (j > 0 && j < segs ? rand(-14, 14) : 0),
                  lerp(from.y, next.y, t) + (j > 0 && j < segs ? rand(-10, 10) : 0)]);
      }
      arcs.push({ pts: pts, color: fxProfile().accent, life: 0.22, maxLife: 0.22 });
      sparks(next.x, next.y, 6, "#bdf1ff");
      damageEnemy(next, p.weapon >= 10 ? 3 : 2, next.x, next.y);
      from = next;
    }
    if (hit.length) tone(1400, 0.16, "sawtooth", 0.06, 300);
  }
}
function enemyShoot(e, angle, speed) {
  speed *= diffCfg().bspeed;
  ebullets.push({ x: e.x, y: e.y + e.r * 0.6, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                  r: 6, t: rand(0, 6.28), col: e.def ? e.def.bullet : ENEMY_BULLET_COL });
}
function aimedAngle(e) { return Math.atan2(player.y - e.y, player.x - e.x); }

var splashDepth = 0;
function killEnemy(e, byBomb) {
  e.dead = true; kills++;
  if (selectedSkin === "crimson" && !byBomb && e.type !== "boss" && splashDepth === 0) {
    splashDepth++;
    rings.push({ x: e.x, y: e.y, r: 8, vr: 380, life: 0.32, maxLife: 0.32, width: 5, color: "255,130,60" });
    enemies.slice().forEach(function (o) {
      if (!o.dead && o !== e && dist2(o.x, o.y, e.x, e.y) < 78 * 78) damageEnemy(o, 2, o.x, o.y);
    });
    splashDepth--;
  }
  if (selectedSkin === "emerald" && e.type !== "bonus") {
    player.killRegen++;
    if (player.killRegen >= 18) {
      player.killRegen = 0;
      if (player.lives < 5) { player.lives++; addFloater(player.x, player.y - 72, "藤蔓再生 +1", "#6effbe", 16); }
    }
  }
  combo++; comboTimer = 2.6;
  if (combo >= 3 && time - lastComboPop > 0.35) { lastComboPop = time;
    el.combo.classList.remove("pop"); void el.combo.offsetWidth; el.combo.classList.add("pop"); }
  var base = e.type === "boss" ? 5000 : e.type === "orb" ? 150 : ENEMY_TYPES[e.type].score;
  addScore(base, e.x, e.y);
  var scale = e.type === "boss" ? 3.2 : e.type === "heavy" ? 1.9 : e.type === "weaver" ? 1.15 : 0.85;
  var palette = e.type === "weaver" ? ["#ffe9bd", "#7fe0c3", "#2e9f7e", "#14524a"]
              : e.type === "heavy" || e.type === "boss" ? ["#fff3df", "#ffb25e", "#f2762e", "#7a3b2e"]
              : ["#fff3df", "#ffc978", "#ff7a4d", "#8c3b2a"];
  explode(e.x, e.y, scale, palette);
  sfx.boom(e.type === "heavy" || e.type === "boss");
  if (e.type === "boss") {
    boss = null; bossLaser = null; hitStop = Math.max(hitStop, 0.12); trauma = Math.min(1, trauma + 0.7);
    slowmo = Math.max(slowmo, 0.85); /* boss death plays in slow motion */
    flash(el.flashWhite, 0.7);
    for (var bi2 = 0; bi2 < 8; bi2++) { /* chain explosions walking across the hull */
      pendingFx.push({ t: 0.09 * bi2 + rand(0, 0.05), x: e.x + rand(-130, 130),
                       y: e.y + rand(-52, 62), scale: rand(0.9, 1.7) });
    }
    pendingFx.push({ t: 0.78, x: e.x, y: e.y, scale: 3.4 });
    rings.push({ x: e.x, y: e.y, r: 24, vr: 980, life: 0.85, maxLife: 0.85, width: 10, color: "255,214,170", delay: 0.1 });
    rings.push({ x: e.x, y: e.y, r: 12, vr: 620, life: 1.0, maxLife: 1.0, width: 5, color: fxProfile().rgb, delay: 0.24 });
    showBanner("TARGET DOWN", false);
    dropPowerup(e.x - 40, e.y, "weapon"); dropPowerup(e.x + 40, e.y, "life");
    ebullets.forEach(function (b) { sparks(b.x, b.y, 3, "#ffd98a"); score += 10; });
    ebullets = [];
  } else if (e.type === "heavy") {
    hitStop = Math.max(hitStop, 0.05); trauma = Math.min(1, trauma + 0.26);
    rings.push({ x: e.x, y: e.y, r: 14, vr: 560, life: 0.5, maxLife: 0.5, width: 5, color: "255,190,120" });
    if (!byBomb) dropPowerup(e.x, e.y, Math.random() < 0.5 ? "shield" : "weapon");
  } else if (e.type === "bonus") {
    runStars += 5; starBank += 5;
    addFloater(e.x, e.y - 20, "★ +5", "#ffd98a", 16);
    player.energy = Math.min(100, player.energy + 10 * diffCfg().energy);
  } else {
    trauma = Math.min(1, trauma + 0.035);
    if (!byBomb && !firstDropDone && e.type === "scout") {
      firstDropDone = true; dropPowerup(e.x, e.y, "weapon"); /* first wave always upgrades */
    } else if (!byBomb && Math.random() < 0.16 * diffCfg().drop) dropPowerup(e.x, e.y);
  }
  /* kills charge the bomb energy bar */
  if (e.type !== "boss") {
    player.energy += (e.type === "heavy" ? 26 : 4.2) * diffCfg().energy * (selectedSkin === "stock" ? 1.4 : 1);
    if (player.energy >= 100) {
      player.energy -= 100;
      player.bombs = Math.min(5, player.bombs + 1);
      addFloater(player.x, player.y - 70, "炸弹充能完成", "#7fe7ff", 15);
    }
  }
  updateHUD();
}
function hurtPlayer() {
  var p = player;
  if (p.invuln > 0 || p.dead || state !== "playing") return;
  if (p.shield > 0) {
    p.shield--; if (p.shield <= 0) p.shieldT = 0;
    p.invuln = 1.8; /* each shield charge absorbs one hit (pearl carries two) */
    rings.push({ x: p.x, y: p.y, r: 16, vr: 340, life: 0.4, maxLife: 0.4, width: 5, color: "140,225,255" });
    sparks(p.x, p.y, 18, fxProfile().accent); spawnClassParticles(p.x, p.y, 14, 220, 0.8, 6, -40);
    addFloater(p.x, p.y - 50, "护盾抵挡" + (p.shield > 0 ? " · 剩 " + p.shield + " 层" : ""), "#aee6ff", 15);
    trauma = Math.min(1, trauma + 0.35); sfx.hurt(); updateHUD();
    return;
  }
  p.lives--; combo = 0; p.weapon = Math.max(1, p.weapon - 1); p.breathShake = 0.7;
  explode(p.x, p.y, 1.1, ["#fff3df", "#ffc978", "#ff7a4d", "#5a6b7a"]);
  flash(el.flashRed, 0.9);
  trauma = Math.min(1, trauma + 0.65); hitStop = Math.max(hitStop, 0.06);
  sfx.hurt(); sfx.boom(false);
  if (navigator.vibrate) navigator.vibrate(60);
  if (p.lives <= 0) {
    p.dead = true; state = "dying"; slowmo = 1.1;
    explode(p.x, p.y, 2.4, ["#fff3df", "#ffb25e", "#f2762e", "#5a6b7a"]);
    setTimeout(showGameOver, 1150);
  } else {
    p.invuln = 2.8;
    addFloater(p.x, p.y - 52, "机体受损 · 剩余 " + p.lives, "#ff9a80", 15);
  }
  updateHUD();
}
function useBomb() {
  if (state !== "playing" || player.bombs <= 0 || player.dead) return;
  player.bombs--;
  flash(el.flashWhite, 0.85);
  bombFxT = 0.65; /* screen-edge energy glow while the wave expands */
  var bprof = fxProfile();
  rings.push({ x: player.x, y: player.y, r: 20, vr: 1650, life: 0.7, maxLife: 0.7, width: 18, color: bprof.rgb, style: bprof.halo, accent: bprof.accent, kind: bprof.kind });
  rings.push({ x: player.x, y: player.y, r: 8, vr: 1180, life: 0.85, maxLife: 0.85, width: 9, color: "255,220,170", delay: 0.06 });
  rings.push({ x: player.x, y: player.y, r: 4, vr: 820, life: 1.0, maxLife: 1.0, width: 5, color: bprof.rgb, delay: 0.14 });
  spawnParticle({ type: "pillar", x: player.x, y: player.y, vx: 0, vy: 0, life: 0.55, maxLife: 0.55,
                  size: 54, color: bprof.rgb, drag: 0, grav: 0 });
  spawnClassParticles(player.x, player.y, 26, 500, 1.05, 7.4, -60);
  trauma = Math.min(1, trauma + 0.5); hitStop = Math.max(hitStop, 0.08);
  ebullets.forEach(function (b) { /* cleared bullets dissolve into class particles */
    spawnParticle({ type: "fx", shape: bprof.kind, x: b.x, y: b.y,
      vx: rand(-70, 70), vy: rand(-90, 10), life: rand(0.4, 0.8), maxLife: 0.8,
      size: rand(4, 7), color: bprof.accent, color2: "#ffffff", drag: 1.6,
      grav: FX_GRAV[bprof.kind] || 0, rot: rand(0, 6.28), vr: rand(-4, 4), seed: rand(0, 100) });
    sparks(b.x, b.y, 2, "#ffd98a"); score += 5;
  });
  ebullets = [];
  enemies.slice().forEach(function (e) {
    if (e.type === "boss") { e.hp -= 90; e.flash = 0.15; e.hitShake = 1; if (e.hp <= 0) killEnemy(e, true); }
    else killEnemy(e, true);
  });
  sfx.bomb();
  if (navigator.vibrate) navigator.vibrate(80);
  updateHUD();
}

