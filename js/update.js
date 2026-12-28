/* ---------- update ---------- */
var keys = {};
function update(dt) {
  time += dt;
  /* scenery always drifts (menu attract mode too) */
  var scrollBoost = state === "playing" ? 1 : 0.42;
  var nitroBoost = state === "playing" ? [1, 1.35, 1.8][nitroLevel() - 1] : 1;
  var breathPeriod = state === "menu" ? 2.4 : player.overloadT > 0 ? 1.1 : player.weapon >= 5 ? 1.45 : 1.9;
  breathPhase += dt * 6.2832 / breathPeriod;
  bgScroll += 62 * scrollBoost * nitroBoost * dt;
  clouds.forEach(function (c) { c.y += c.sp * (0.55 + scrollBoost) * dt; c.x += Math.sin(time * 0.3 + c.y * 0.01) * 4 * dt;
    if (c.y - 90 * c.s > H) { c.y = -90 * c.s; c.x = rand(-60, W); } });
  speedLines.forEach(function (s) { s.y += s.sp * scrollBoost * nitroBoost * dt; if (s.y - s.len > H) { s.y = -s.len; s.x = Math.random() * W; } });
  groundLights.forEach(function (gl) { gl.y += gl.sp * scrollBoost * nitroBoost * dt;
    if (gl.y > H + 8) { gl.y = -8; gl.x = Math.random() * W; } });

  updateParticles(dt);
  updateArcs(dt);
  if (state === "menu") {
    player.x = W / 2 + Math.sin(time * 0.9) * 34;
    player.y = H * 0.8 + Math.sin(time * 1.7) * 8;
    player.bank = Math.cos(time * 0.9) * 0.22;
    enemies.forEach(function (e) {
      e.t += dt; e.y += 34 * dt;
      e.x = e.baseX + Math.sin(e.t * 1.8 + e.seed) * 22;
      if (e.y > H * 0.19) { e.y = -50; e.baseX = Math.random() < 0.5 ? rand(36, W * 0.2) : rand(W * 0.8, W - 36); }
    });
    return;
  }
  if (state !== "playing") laserBeams = [];
  if (state !== "playing" && state !== "dying") return;

  if (state === "playing") {
    playTime += dt;
    var newWave = Math.floor(playTime / 20) + 1;
    if (newWave !== wave) { wave = newWave; if (!boss) showBanner("WAVE " + (wave < 10 ? "0" : "") + wave, false); updateHUD(); }
    /* boss arrival is driven by the wave director timeline */
    spawnWaveLogic(dt);
    if (comboTimer > 0) { comboTimer -= dt; if (comboTimer <= 0) { combo = 0; updateHUD(); } }
  }

  /* --- player movement: inertial follow / keys --- */
  var p = player;
  if (!p.dead) {
    var kx = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    var ky = (keys.ArrowDown || keys.KeyS ? 1 : 0) - (keys.ArrowUp || keys.KeyW ? 1 : 0);
    if (kx || ky) { p.tx = clamp(p.tx + kx * 460 * dt, 26, W - 26); p.ty = clamp(p.ty + ky * 460 * dt, 90, H - 56 - SAFE_B); }
    var prevX = p.x;
    var follow = 1 - Math.pow(selectedSkin === "t1" ? 0.00000008 : 0.0000015, dt); /* snappy but smooth */
    p.x = lerp(p.x, p.tx, follow);
    p.y = lerp(p.y, p.ty, follow);
    p.vx = dt > 0 ? (p.x - prevX) / dt : 0;
    p.bank = lerp(p.bank, clamp(p.vx / 900, -0.55, 0.55), 1 - Math.pow(0.001, dt));
    p.invuln = Math.max(0, p.invuln - dt);
    p.recoil = Math.max(0, p.recoil - dt * 9);
    p.squash = Math.max(0, p.squash - dt * 3.2);
    p.evolveT = Math.max(0, p.evolveT - dt);
    p.assembleT = Math.max(0, (p.assembleT || 0) - dt);
    p.overloadT = Math.max(0, p.overloadT - dt);
    p.shieldT = Math.max(0, p.shieldT - dt);
    p.breathShake = Math.max(0, (p.breathShake || 0) - dt);
    if (p.shieldT <= 0 && p.shield > 0 && state === "playing") { p.shield = 0; updateHUD(); }
    emitTrail(dt);
    bombFxT = Math.max(0, bombFxT - dt);
    if (state === "playing" && p.weapon >= 9 && QLEVEL < 2) { /* silhouette ghosts, sparse */
      afterimageT -= dt;
      if (afterimageT <= 0 && Math.abs(p.vx) > 26) {
        afterimageT = (p.weapon >= 10 ? 0.09 : 0.13) * (QLEVEL === 1 ? 1.6 : 1);
        afterimages.push({ x: p.x, y: p.y, bank: p.bank, form: p.weapon,
                           life: p.weapon >= 10 ? 0.3 : 0.22, maxLife: p.weapon >= 10 ? 0.3 : 0.22 });
        var aiCap = QLEVEL === 1 ? 3 : 5;
        if (afterimages.length > aiCap) afterimages.splice(0, afterimages.length - aiCap);
      }
    }
    compactInPlace(afterimages, function (ai) { ai.life -= dt; return ai.life > 0; });
    if (state === "playing") {
      p.fireTimer -= dt;
      var interval = FIRE_INTERVAL[p.weapon] * (p.overloadT > 0 ? 0.66 : 1)
        * (selectedSkin === "t1" ? 0.82 : selectedSkin === "t2" ? 1.16 : selectedSkin === "sakura" ? 1.05 : 1);
      while (p.fireTimer <= 0) { firePlayer(); p.fireTimer += interval; }
      if (p.weapon >= (selectedSkin === "abyss" ? 3 : 4)) {
        p.missileTimer -= dt;
        if (p.missileTimer <= 0) {
          fireMissiles();
          p.missileTimer = Math.max(0.72, 1.28 - p.weapon * 0.055) * (selectedSkin === "abyss" ? 1.12 : 1);
        }
      }
      updateWingmanWeapons(dt); /* solar laser / drone lasers / chain, gated inside */
    }
  }

  /* --- bullets --- */
  bullets = bullets.filter(function (b) {
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (Math.random() < dt * 9 * formFx().trail * qFx()) { /* sparse afterglow grains */
      spawnParticle({ type: "glow", x: b.x - b.vx * 0.016, y: b.y - b.vy * 0.016,
        vx: -b.vx * 0.04, vy: -b.vy * 0.04 + 46,
        life: 0.13, maxLife: 0.13, size: (b.big ? 15 : 11) * formFx().bullet,
        sprite: coreGlowSprite(fxProfile().core), drag: 0, grav: 0 });
    }
    return b.y > -30 && b.x > -30 && b.x < W + 30;
  });
  ebullets = ebullets.filter(function (b) {
    b.x += b.vx * dt; b.y += b.vy * dt; b.t += dt * 6;
    if (!p.dead && state === "playing" && dist2(b.x, b.y, p.x, p.y) < Math.pow(b.r + 4.5, 2)) { /* hitbox = central core only */
      hurtPlayer(); return false;
    }
    if (!p.dead && state === "playing" && !b.grazed) { /* graze: near-miss spark + reward */
      var gd = dist2(b.x, b.y, p.x, p.y);
      if (gd < 36 * 36 && gd > 15 * 15) {
        b.grazed = true; score += 25;
        player.energy = Math.min(100, player.energy + 0.8);
        sparks((b.x + p.x) / 2, (b.y + p.y) / 2, 4, "#bdf1ff");
        sfx.graze();
      }
    }
    return b.y < H + 30 && b.y > -40 && b.x > -30 && b.x < W + 30;
  });
  missiles = missiles.filter(function (m) {
    m.t += dt;
    var target = null, bestD = 1e12;
    enemies.forEach(function (e) { var d = dist2(m.x, m.y, e.x, e.y); if (d < bestD) { bestD = d; target = e; } });
    if (target) {
      var want = Math.atan2(target.y - m.y, target.x - m.x);
      var cur = Math.atan2(m.vy, m.vx);
      var diff = want - cur;
      while (diff > Math.PI) diff -= 6.2832; while (diff < -Math.PI) diff += 6.2832;
      var turn = selectedSkin === "abyss" ? 7.8 : 5.2;
      cur += clamp(diff, -turn * dt, turn * dt);
      var sp = Math.min(selectedSkin === "abyss" ? 650 : 560, Math.hypot(m.vx, m.vy) + 900 * dt);
      m.vx = Math.cos(cur) * sp; m.vy = Math.sin(cur) * sp;
    }
    m.x += m.vx * dt; m.y += m.vy * dt;
    if (Math.random() < dt * 34 * qFx())
      spawnParticle({ type: "smoke", x: m.x, y: m.y + 6, vx: rand(-12, 12), vy: rand(20, 60),
        life: 0.4, maxLife: 0.4, size: 6, color: "200,215,228", drag: 1, grav: 0 });
    if (target && bestD < Math.pow(target.r + 10, 2)) {
      damageEnemy(target, 3, m.x, m.y);
      explode(m.x, m.y, 0.55, ["#fff3df", "#ffb25e", "#f2762e", "#7a3b2e"]);
      return false;
    }
    return m.t < 3.2 && m.y > -50 && m.y < H + 50;
  });

  /* --- enemies --- */
  enemies.forEach(function (e) {
    e.t += dt; e.flash = Math.max(0, e.flash - dt);
    e.hitShake = Math.max(0, (e.hitShake || 0) - dt * 7);
    if (e.burnT > 0 && !e.dead) { /* crimson burn DoT */
      e.burnT -= dt;
      e.burnAcc = (e.burnAcc || 0) + dt * (e.burnDps || 2);
      if (Math.random() < dt * 26) spawnParticle({ type: "glow", x: e.x + rand(-e.r, e.r) * 0.7,
        y: e.y + rand(-e.r, e.r) * 0.7, vx: 0, vy: -46, life: 0.3, maxLife: 0.3, size: 22, sprite: glowOrange, drag: 0, grav: 0 });
      if (e.burnAcc >= 1) { e.burnAcc -= 1; damageEnemy(e, 1, e.x, e.y); if (e.dead) return; }
    }
    e.freezeT = Math.max(0, (e.freezeT || 0) - dt);
    e.slowT = Math.max(0, (e.slowT || 0) - dt);
    var frozen = e.freezeT > 0 && e.type !== "boss";
    var prevEX = e.x, prevEY = e.y;
    if (e.type === "scout") { e.y += e.speed * dt; e.x = e.baseX + Math.sin(e.t * 2.2 + e.seed) * 10; }
    else if (e.type === "charger") {
      e.stateT += dt;
      if (e.state2 === "enter") { e.y += e.speed * dt; if (e.y > H * 0.22) { e.state2 = "aim"; e.stateT = 0; } }
      else if (e.state2 === "aim") {
        e.flash = Math.max(e.flash, 0.05); /* red warning blink */
        if (e.stateT > 0.45) {
          var ca = Math.atan2(player.y - e.y, player.x - e.x);
          var dive = 412 * diffCfg().speed;
          e.vx = Math.cos(ca) * dive; e.vy = Math.sin(ca) * dive;
          e.rot = ca + Math.PI / 2; e.state2 = "dive";
        }
      } else { e.x += e.vx * dt; e.y += e.vy * dt; }
    }
    else if (e.type === "flanker" || e.type === "bonus") {
      e.x += e.vx * dt; e.y += Math.sin(e.t * 2.4 + e.seed) * 26 * dt + 14 * dt;
      e.rot = e.vx > 0 ? -0.5 : 0.5;
    }
    else if (e.type === "meteor") { e.y += e.speed * dt; e.x = e.baseX + Math.sin(e.t * 0.5 + e.seed) * 8; e.rot += dt * 0.35; }
    else if (e.type === "dart") { e.y += e.speed * dt; e.x += Math.sin(e.t * 3 + e.seed) * 26 * dt; }
    else if (e.type === "weaver") {
      e.y += e.speed * dt;
      e.x = clamp(e.baseX + Math.sin(e.t * 2.6 + e.seed) * Math.min(95, W * 0.24), 28, W - 28);
      e.rot = Math.cos(e.t * 2.6 + e.seed) * 0.35;
    }
    else if (e.type === "heavy") {
      if (e.y < H * 0.24) e.y += e.speed * dt;
      else { e.y += Math.sin(e.t * 0.9) * 14 * dt; e.x = clamp(e.baseX + Math.sin(e.t * 0.55 + e.seed) * 55, 52, W - 52); }
    }
    else if (e.type === "orb") {
      var oa = Math.atan2(player.y - e.y, player.x - e.x);
      e.vx += Math.cos(oa) * 255 * dt; e.vy += Math.sin(oa) * 255 * dt;
      var osp = Math.hypot(e.vx, e.vy), omax = 168 * diffCfg().speed;
      if (osp > omax) { e.vx *= omax / osp; e.vy *= omax / osp; }
      e.x += e.vx * dt; e.y += e.vy * dt;
      if (Math.random() < dt * 24) spawnParticle({ type: "glow", x: e.x, y: e.y, vx: 0, vy: 0,
        life: 0.25, maxLife: 0.25, size: 26, sprite: glowOrange, drag: 0, grav: 0 });
    }
    else if (e.type === "boss") updateBoss(e, dt);
    if (frozen) { e.x = prevEX; e.y = prevEY; } /* frost: elite frozen solid */
    else if (e.slowT > 0 && e.type !== "boss") {
      e.y -= (e.speed || 110) * (e.slowKind === 2 ? 0.5 : 0.38) * dt; /* vine / frost drag */
      e.fireTimer += dt * 0.45;
    }

    /* enemy fire */
    if (state === "playing" && !p.dead && !frozen && e.y > 10 && e.y < H * 0.75) {
      var d = difficulty();
      var fm = diffCfg().fire;
      if (e.type === "weaver") {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          var wa = aimedAngle(e);
          if (playTime > 95 && difficultyLevel === "hard") [-0.15, 0.15].forEach(function (off) { enemyShoot(e, wa + off, 198 + d * 62); });
          else enemyShoot(e, wa, 198 + d * 62);
          e.fireTimer = (rand(1.9, 2.7) - d * 0.4) * fm;
        }
      } else if (e.type === "heavy") {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          var a = aimedAngle(e);
          [-0.42, -0.21, 0, 0.21, 0.42].forEach(function (off) { enemyShoot(e, a + off, 182 + d * 48); });
          e.fireTimer = (rand(1.85, 2.45) - d * 0.34) * fm;
        }
      } else if (e.type === "flanker") {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          var fa = aimedAngle(e);
          [-0.22, 0, 0.22].forEach(function (off) { enemyShoot(e, fa + off, 190); });
          e.fireTimer = rand(1.95, 2.6) * fm;
        }
      } else if (e.type === "scout" && playTime > 35 && Math.random() < dt * 0.12 / fm) {
        enemyShoot(e, Math.PI / 2 + rand(-0.24, 0.24), 205);
      }
    }
    /* collide with player */
    if (state === "playing" && !p.dead && dist2(e.x, e.y, p.x, p.y) < Math.pow(e.r * 0.62 + 6, 2)) {
      if (e.type !== "boss") killEnemy(e, false);
      hurtPlayer();
    }
  });
  enemies = enemies.filter(function (e) { return !e.dead && e.y < H + 90 && e.x > -110 && e.x < W + 110; });
  if (boss && boss.dead) boss = null;

  /* --- bullet vs enemy --- */
  bullets = bullets.filter(function (b) {
    for (var i = 0; i < enemies.length; i++) {
      var e = enemies[i];
      if (e.dead || e === b.lastHit) continue;
      var rr = e.type === "boss" ? e.r * 0.92 : e.r;
      if (dist2(b.x, b.y, e.x, e.y) < Math.pow(rr + b.r, 2)) {
        if (b.burn) { e.burnT = 2.2; e.burnDps = 2 + player.weapon * 0.4; }
        if (b.slow) {
          e.slowT = b.slow === 2 ? 1.7 : 1.3; e.slowKind = b.slow;
          if (b.slow === 2 && (e.type === "heavy" || e.type === "weaver") && Math.random() < 0.16) {
            e.freezeT = 0.95; addFloater(e.x, e.y - e.r - 8, "冻结", "#bdeaff", 14);
            sparks(e.x, e.y, 10, "#bdeaff");
          }
        }
        damageEnemy(e, b.dmg, b.x, b.y);
        if (b.pierce > 0) { b.pierce--; b.lastHit = e; }
        else return false;
      }
    }
    return true;
  });
  enemies = enemies.filter(function (e) { return !e.dead; });
  if (boss && boss.dead) boss = null;

  /* --- powerups --- */
  powerups = powerups.filter(function (pu) {
    pu.t += dt * 3; pu.pop = Math.min(1, pu.pop + dt * 3.4);
    var d2 = dist2(pu.x, pu.y, p.x, p.y);
    if (!p.dead && d2 < 130 * 130) { /* magnet */
      var a = Math.atan2(p.y - pu.y, p.x - pu.x), pull = 420 * (1 - Math.sqrt(d2) / 140) + 120;
      pu.x += Math.cos(a) * pull * dt; pu.y += Math.sin(a) * pull * dt;
    } else {
      pu.y += pu.vy * dt; pu.x += Math.sin(pu.t * 1.4) * 22 * dt;
    }
    if (!p.dead && state === "playing" && d2 < 34 * 34) { applyPowerup(pu); return false; }
    return pu.y < H + 40;
  });

  /* survival score trickle */
  if (state === "playing") score += dt * 6;
  trauma = Math.max(0, trauma - dt * 1.6);
  updateHUD();
}
function damageEnemy(e, dmg, x, y) {
  if (e.dead) return;
  e.hp -= dmg; e.flash = 0.11;
  e.hitShake = Math.min(1, (e.hitShake || 0) + (e.type === "boss" ? 0.35 : 0.8));
  hitFx(x, y, dmg, e.type === "heavy" || e.type === "boss");
  if (Math.random() < 0.35) spawnClassParticles(x, y, 2, 140, 0.55, 4.6, -20);
  spawnParticle({ type: "glow", x: x, y: y, vx: 0, vy: 0, life: 0.12, maxLife: 0.12,
                  size: 38, sprite: glowCream, drag: 0, grav: 0 });
  if (e.hp <= 0) killEnemy(e, false);
  else if (e.type === "boss") updateHUD();
}
var bossLaser = null; /* {x, warnT, fireT} sweeping beam in phase 3 */
function bossBullet(e, ang, speed, ox, oy) {
  speed *= diffCfg().bspeed;
  ebullets.push({ x: e.x + (ox || 0), y: e.y + (oy == null ? 10 : oy),
                  vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
                  r: 6, t: rand(0, 6.28), col: e.def.bullet });
}
function updateBoss(e, dt) {
  var defImg = e.def ? SPR[e.def.key] : null;
  var dispW = Math.min(W * (e.def ? e.def.w : 0.97), 446);
  var dispH = defImg ? dispW * defImg.height / defImg.width : dispW * 0.85;
  var homeY = clamp(dispH / 2 - 36, H * 0.17, H * 0.3);
  if (!e.entered) {
    e.y += 62 * dt;
    if (e.y >= homeY) { e.entered = true; e.fireTimer = 0.8; e.form = 1; e.phase = 1; }
    return;
  }
  /* ten forms: every 10% of the health bar is a new form */
  var newForm = clamp(1 + Math.floor((1 - e.hp / e.maxHp) * 10), 1, 10);
  if (newForm > e.form) {
    e.form = newForm; e.phase = newForm;
    document.getElementById("bossName").textContent =
      e.def.name + " · 形态 " + newForm + "/10 " + BOSS_FORMS[newForm - 1];
    explode(e.x, e.y, 1.15 + newForm * 0.09, ["#fff3df", "#ffb25e", "#f2762e", "#5a4632"]);
    rings.push({ x: e.x, y: e.y, r: 20, vr: 560, life: 0.55, maxLife: 0.55, width: 6, color: "255,120,70" });
    addFloater(e.x, e.y + 86, "形态 " + newForm + " · " + BOSS_FORMS[newForm - 1], "#ff9a80", 17);
    showBanner("形态 " + newForm + " · " + BOSS_FORMS[newForm - 1], true);
    trauma = Math.min(1, trauma + 0.42);
    sfx.boom(true); sfx.alarm();
    if (newForm === 4 || newForm === 7) {
      /* armor-break breather (twice only): clear bullets into score, drop supplies */
      ebullets.forEach(function (b) { sparks(b.x, b.y, 2, "#ffd98a"); score += 10; });
      ebullets = [];
      dropPowerup(e.x - 44, e.y + 70, "shield");
      dropPowerup(e.x + 44, e.y + 70, "weapon");
    }
  }
  var form = e.form;
  e.x = W / 2 + Math.sin(e.t * (0.36 + form * 0.045)) * Math.min(W * 0.3, 130);
  e.y = homeY + Math.sin(e.t * 0.8) * 14;
  if (form >= 4 && Math.random() < dt * 14) {
    spawnParticle({ type: "smoke", x: e.x + rand(-110, 110), y: e.y + rand(-40, 50),
      vx: rand(-16, 16), vy: rand(-90, -40), life: rand(0.8, 1.6), maxLife: 1.6,
      size: rand(14, 26), color: "26,28,32", drag: 0.8, grav: -30 });
  }
  if (form >= 8 && Math.random() < dt * 22) {
    spawnParticle({ type: "glow", x: e.x + rand(-90, 90), y: e.y + rand(-30, 60),
      vx: 0, vy: rand(-40, -10), life: rand(0.25, 0.5), maxLife: 0.5,
      size: rand(36, 70), sprite: glowOrange, drag: 0, grav: 0 });
  }
  if (state !== "playing" || player.dead) return;
  var fm = diffCfg().fire;
  /* form 1+: aimed fan, wider and denser each form */
  e.fireTimer -= dt;
  if (e.fireTimer <= 0) {
    var a = aimedAngle(e);
    var fanCount = Math.min(6, 3 + Math.floor(form / 2));
    var spread = 0.3 + form * 0.03;
    for (var fi = 0; fi < fanCount; fi++) {
      var off = fanCount === 1 ? 0 : -spread + (2 * spread) * fi / (fanCount - 1);
      enemyShoot(e, a + off, 186 + form * 6);
    }
    e.fireTimer = Math.max(1.25, 2.1 - form * 0.08) * fm;
  }
  /* form 2+: aimed burst train */
  if (form >= 2 && form < 6) {
    e.burstTimer = (e.burstTimer || 1.2) - dt;
    if (e.burstTimer <= 0) {
      var ba = aimedAngle(e), shots = form >= 8 ? 4 : 3;
      for (var bi = 0; bi < shots; bi++) (function (bi) {
        setTimeout(function () { if (boss === e && state === "playing" && !e.dead) enemyShoot(e, ba, 222 + form * 5); }, bi * 120);
      })(bi);
      e.burstTimer = Math.max(1.7, 2.8 - form * 0.11) * fm;
    }
  }
  /* form 3+: spiral arms (2 -> 3 -> 4) */
  if (form >= 3) {
    e.spiralTimer = (e.spiralTimer || 0) - dt;
    if (e.spiralTimer <= 0) {
      e.spiralTimer = (form >= 9 ? 0.2 : 0.26) * fm;
      e.spiralAng = (e.spiralAng || 0) + 0.7;
      var arms = form >= 10 ? 3 : 2;
      for (var ai = 0; ai < arms; ai++) bossBullet(e, e.spiralAng + ai * 6.2832 / arms, 128 + form * 3);
    }
  }
  /* form 5+: homing orbs + summons */
  if (form >= 5) {
    e.homingTimer = (e.homingTimer || 2) - dt;
    if (e.homingTimer <= 0) {
      e.homingTimer = Math.max(3.2, 5.0 - form * 0.16) * fm;
      var orbOffs = form >= 9 ? [-84, 0, 84] : [-70, 70];
      orbOffs.forEach(function (off) {
        enemies.push({ type: "orb", x: e.x + off, y: e.y + 50, baseX: e.x + off, t: 0,
          hp: 4, maxHp: 4, r: 14, speed: 130, vx: off * 1.4, vy: 60,
          fireTimer: 9, flash: 0, rot: 0, seed: rand(0, 100), def: e.def });
      });
    }
    e.summonTimer -= dt;
    if (e.summonTimer <= 0) {
      var summons = form >= 8 ? 3 : 2;
      for (var si = 0; si < summons; si++)
        spawnEnemy(si % 2 ? "weaver" : "scout", clamp(e.x - 120 + si * 80, 36, W - 36)).y = e.y + 70;
      e.summonTimer = 10.5;
    }
  }
  /* form 6+: crossing barrage (two diagonal curtains + center) */
  if (form >= 6) {
    e.crossTimer = (e.crossTimer || 2.4) - dt;
    if (e.crossTimer <= 0) {
      e.crossTimer = Math.max(2.9, 4.3 - form * 0.14) * fm;
      [-1, 1].forEach(function (dir) {
        for (var ci = 0; ci < 3; ci++)
          bossBullet(e, Math.PI / 2 + dir * (0.28 + ci * 0.17), 172, dir * ci * 26, 24 + ci * 8);
      });
      bossBullet(e, aimedAngle(e), 205);
      sfx.alarm();
    }
  }
  /* form 7+: sweeping laser */
  if (form >= 7) {
    e.laserTimer = (e.laserTimer || 3.2) - dt;
    if (e.laserTimer <= 0 && !bossLaser) {
      bossLaser = { x: e.x, warnT: 1.25, fireT: 1.0, dir: player.x > e.x ? 1 : -1, speed: 104 + form * 6 };
      e.laserTimer = Math.max(5.2, 7.4 - form * 0.2) * fm;
    }
  }
  /* form 9+: radial ring, form 10 denser + faster */
  if (form >= 9) {
    e.radialTimer -= dt;
    if (e.radialTimer <= 0) {
      var count = form >= 10 ? 18 : 13, roff = rand(0, 6.28);
      for (var ri = 0; ri < count; ri++)
        bossBullet(e, roff + ri / count * 6.2832, form >= 10 ? 146 : 136);
      e.radialTimer = (form >= 10 ? 3.1 : 3.9) * fm;
      sfx.alarm();
    }
  }
  if (bossLaser) {
    if (bossLaser.warnT > 0) { bossLaser.warnT -= dt; bossLaser.x = e.x; }
    else {
      bossLaser.fireT -= dt;
      bossLaser.x += bossLaser.dir * (bossLaser.speed || 160) * dt;
      if (Math.abs(player.x - bossLaser.x) < 14 && player.y > e.y) hurtPlayer();
      if (Math.random() < dt * 40 * qFx()) sparks(bossLaser.x + rand(-8, 8), H - rand(0, 60), 2, "#ffd98a");
      if (bossLaser.fireT <= 0) bossLaser = null;
    }
  }
}
function emitTrail(dt) {
  var p = player;
  if (particles.length > Q_PARTICLES[QLEVEL] * 0.82 || !rigNozzles.length) return;
  var prof = fxProfile(), level = nitroLevel(), ffT = formFx();
  var nz = rigNozzles[Math.floor(Math.random() * rigNozzles.length)];
  /* exhaust particles in the class silhouette, from the real nozzle mouths;
     attempts scale with the form ladder (9 = double, 10 = triple storm) */
  var attempts = 1;
  for (var att = 0; att < attempts; att++) {
  nz = rigNozzles[Math.floor(Math.random() * rigNozzles.length)];
  if (Math.random() < 0.34 + level * 0.14) {
    spawnParticle({ type: "fx", shape: prof.kind, x: nz.x + rand(-3, 3), y: nz.y + rand(6, 30),
      vx: -p.vx * 0.1 + rand(-34, 34), vy: rand(170, 320) * (0.75 + level * 0.3),
      life: rand(0.4, 0.85), maxLife: 0.85, size: rand(2.8, 5.0) * nz.s,
      color: prof.accent, color2: prof.flame[0], drag: 0.7, grav: (FX_GRAV[prof.kind] || 0) * 0.55,
      rot: rand(0, 6.28), vr: rand(-4, 4), sway: 22, seed: rand(0, 100) });
  }
  /* ambient signature around the airframe (menu shows it via the rig; combat adds drift) */
  var ambRate = { feather: 7, petal: 9, snow: 10, leaf: 7, bubble: 8, ember: 10, magma: 6, prism: 6, wind: 8, pressure: 3, arc: 0, orb: 5 }[prof.kind] || 5;
  if (Math.random() < dt * ambRate * 0.55 * (0.7 + level * 0.3) * ffT.density) {
    var side = Math.random() < 0.5 ? -1 : 1;
    var ambSpread = p.weapon >= 10 ? 1.18 : p.weapon >= 9 ? 1.08 : 1;
    var ax = p.x + side * rand(24, 62) * ambSpread, ay = p.y + rand(-52, 38) * ambSpread;
    var avy = prof.kind === "bubble" || prof.kind === "ember" ? rand(-95, -45)
            : prof.kind === "magma" ? rand(60, 130)
            : prof.kind === "wind" ? rand(190, 300) : rand(24, 74);
    spawnParticle({ type: "fx", shape: prof.kind, x: ax, y: ay,
      vx: rand(-16, 16) - p.vx * 0.06, vy: avy,
      life: rand(0.9, 1.6), maxLife: 1.6, size: rand(3.4, 6.2),
      color: prof.accent, color2: prof.flame[0], drag: 0.35, grav: (FX_GRAV[prof.kind] || 0) * 0.6,
      rot: rand(0, 6.28), vr: rand(-2.6, 2.6), sway: 34, seed: rand(0, 100) });
  }
  if (prof.kind === "frost" && Math.random() < dt * 7) { /* cold mist */
    spawnParticle({ type: "smoke", x: p.x + rand(-52, 52), y: p.y + rand(6, 52),
      vx: rand(-14, 14), vy: rand(26, 60), life: rand(0.7, 1.2), maxLife: 1.2,
      size: rand(13, 22), color: "196,228,246", drag: 1, grav: 0 });
  }
  if (prof.kind === "magma" && Math.random() < dt * 9) { /* heat spark spray */
    sparks(p.x + rand(-40, 40), p.y + rand(18, 48), 2, "#ffb03a");
  }
  /* nozzle glow grains keep the plume dense */
  if (Math.random() < 0.26 + level * 0.16) {
    spawnParticle({ type: "glow", x: nz.x + rand(-2, 2), y: nz.y + rand(2, 16),
      vx: -p.vx * 0.12 + rand(-16, 16), vy: rand(230, 370) * (0.8 + level * 0.28) * (0.8 + ffT.flame * 0.22),
      life: rand(0.16, 0.34), maxLife: 0.34, size: (rand(9, 15) + level * 3) * nz.s * (0.8 + ffT.flame * 0.16),
      sprite: coreGlowSprite(prof.core), drag: 0, grav: 0 });
  }
  /* heat shimmer grains riding the plume */
  if (Math.random() < dt * 14 * ffT.density) {
    spawnParticle({ type: "spark", x: nz.x + rand(-5, 5), y: nz.y + rand(14, 44),
      vx: rand(-24, 24) - p.vx * 0.08, vy: rand(190, 330),
      life: rand(0.14, 0.3), maxLife: 0.3, size: rand(1.2, 2.2),
      color: prof.accent, drag: 0.8, grav: 0 });
  }
  } /* attempts */
}
function spawnArc(x, y, spread, color) {
  if (arcs.length > 26) return;
  var pts = [], px = x + rand(-spread, spread), py = y + rand(-spread * 0.7, spread * 0.7);
  var ang = rand(0, 6.2832), segs = 3 + Math.floor(Math.random() * 3);
  for (var i = 0; i <= segs; i++) {
    pts.push([px, py]);
    px += Math.cos(ang + rand(-0.9, 0.9)) * rand(7, 16);
    py += Math.sin(ang + rand(-0.9, 0.9)) * rand(7, 16);
  }
  arcs.push({ pts: pts, color: color, life: rand(0.07, 0.16), maxLife: 0.16 });
}
function updateArcs(dt) {
  compactInPlace(arcs, function (a) { a.life -= dt; return a.life > 0; });
  /* wandering electric arcs belong to the stock airframe only;
     every other class carries its own signature instead */
  if (state === "playing" && !player.dead && selectedSkin === "stock") {
    var prof = fxProfile();
    if (Math.random() < dt * prof.arcRate * (0.55 + player.weapon * 0.17)) {
      var w = formW();
      spawnArc(player.x + (Math.random() < 0.5 ? -1 : 1) * w * rand(0.18, 0.42),
               player.y + rand(-w * 0.3, w * 0.25), 12, prof.accent);
    }
  }
  if (boss && Math.random() < dt * 5) {
    spawnArc(boss.x + rand(-120, 120), boss.y + rand(-50, 60), 18, boss.def ? boss.def.arc : "#ffb03a");
  }
}
function compactInPlace(arr, keep) {
  var w = 0;
  for (var i = 0; i < arr.length; i++) if (keep(arr[i])) arr[w++] = arr[i];
  arr.length = w;
}
function updateParticles(dt) {
  var w = 0;
  for (var i = 0; i < particles.length; i++) {
    var pt = particles[i];
    pt.life -= dt;
    if (pt.life <= 0) { if (particlePool.length < 320) particlePool.push(pt); continue; }
    var dragF = Math.max(0, 1 - pt.drag * dt);
    pt.vx *= dragF; pt.vy = pt.vy * dragF + pt.grav * dt;
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    if (pt.sway) pt.x += Math.sin(time * 3.1 + pt.seed) * pt.sway * dt;
    if (pt.rot != null) pt.rot += pt.vr * dt;
    particles[w++] = pt;
  }
  particles.length = w;
  compactInPlace(rings, function (r) {
    if (r.delay > 0) { r.delay -= dt; return true; }
    r.life -= dt; r.r += r.vr * dt; return r.life > 0;
  });
  compactInPlace(floaters, function (f) { f.life -= dt; f.y -= 52 * dt; return f.life > 0; });
  compactInPlace(dmgNums, function (d) {
    d.life -= dt; d.y -= 74 * dt; d.x += d.vx * dt; d.vx *= Math.max(0, 1 - 3 * dt);
    return d.life > 0;
  });
  compactInPlace(pendingFx, function (pf) { /* delayed chain explosions */
    pf.t -= dt;
    if (pf.t <= 0) { explode(pf.x, pf.y, pf.scale, ["#fff3df", "#ffb25e", "#f2762e", "#7a3b2e"]); return false; }
    return true;
  });
}

