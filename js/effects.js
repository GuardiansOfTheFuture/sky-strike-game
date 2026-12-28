/* ---------- particles & fx ---------- */
var particlePool = [];
function spawnParticle(p) {
  if (particles.length >= Q_PARTICLES[QLEVEL]) return;
  /* shed decorative particles first when the tier drops / fps slips;
     cores and fireballs (the readable part of an explosion) always land */
  var deco = p.type === "spark" || p.type === "glow" || p.type === "smoke" || p.type === "fx";
  if (deco && QLEVEL === 2 && Math.random() < 0.45) return;
  if (deco && QLEVEL === 1 && Math.random() < 0.2) return;
  if (deco && fpsSmooth < 45 && Math.random() < 0.4) return;
  var pt = particlePool.pop() || {};
  pt.type = p.type; pt.shape = p.shape || null;
  pt.x = p.x; pt.y = p.y; pt.vx = p.vx || 0; pt.vy = p.vy || 0;
  pt.life = p.life; pt.maxLife = p.maxLife || p.life;
  pt.size = p.size || 3; pt.color = p.color || "#ffffff"; pt.color2 = p.color2 || null;
  pt.sprite = p.sprite || null; pt.drag = p.drag || 0; pt.grav = p.grav || 0;
  pt.rot = p.rot != null ? p.rot : null; pt.vr = p.vr || 0;
  pt.sway = p.sway || 0; pt.seed = p.seed || 0;
  particles.push(pt);
}

/* ===== signature particle shapes: one silhouette per aircraft class ===== */
function drawFxShape(g, shape, size, color, color2, rot) {
  g.save(); g.rotate(rot || 0);
  g.fillStyle = color; g.strokeStyle = color; g.lineCap = "round"; g.lineJoin = "round";
  var u = size;
  if (shape === "feather") { /* pearl: light feather with shaft */
    g.beginPath(); g.moveTo(0, -u);
    g.quadraticCurveTo(u * 0.62, -u * 0.3, u * 0.3, u * 0.75);
    g.quadraticCurveTo(u * 0.1, u * 0.95, 0, u);
    g.quadraticCurveTo(-u * 0.42, u * 0.2, -u * 0.3, -u * 0.55);
    g.quadraticCurveTo(-u * 0.18, -u * 0.9, 0, -u); g.fill();
    g.strokeStyle = color2 || "#ffffff"; g.lineWidth = Math.max(0.7, u * 0.12);
    g.beginPath(); g.moveTo(0, -u * 0.92); g.quadraticCurveTo(u * 0.08, 0, 0, u * 1.05); g.stroke();
  } else if (shape === "petal") { /* sakura: notched petal */
    g.beginPath(); g.moveTo(0, u);
    g.quadraticCurveTo(-u * 0.95, u * 0.25, -u * 0.55, -u * 0.72);
    g.quadraticCurveTo(-u * 0.2, -u * 0.38, 0, -u * 0.62);
    g.quadraticCurveTo(u * 0.2, -u * 0.38, u * 0.55, -u * 0.72);
    g.quadraticCurveTo(u * 0.95, u * 0.25, 0, u); g.fill();
    g.strokeStyle = color2 || "#ffffff"; g.lineWidth = Math.max(0.6, u * 0.1);
    g.beginPath(); g.moveTo(0, u * 0.85); g.lineTo(0, -u * 0.4); g.stroke();
  } else if (shape === "leaf" || shape === "seed") { /* emerald leaf / seed */
    g.beginPath(); g.moveTo(0, -u);
    g.quadraticCurveTo(u * 0.85, -u * 0.15, 0, u);
    g.quadraticCurveTo(-u * 0.85, -u * 0.15, 0, -u); g.fill();
    g.strokeStyle = color2 || "#eafff3"; g.lineWidth = Math.max(0.6, u * 0.11);
    g.beginPath(); g.moveTo(0, -u * 0.9); g.quadraticCurveTo(u * 0.12, 0, 0, u * 0.9); g.stroke();
    g.beginPath(); g.moveTo(0, -u * 0.3); g.lineTo(u * 0.42, -u * 0.55);
    g.moveTo(0, u * 0.15); g.lineTo(-u * 0.42, -u * 0.1); g.stroke();
  } else if (shape === "bubble" || shape === "droplet") { /* abyss bubble */
    g.globalAlpha *= 0.32; g.beginPath(); g.arc(0, 0, u, 0, 6.2832); g.fill();
    g.globalAlpha /= 0.32; g.lineWidth = Math.max(0.8, u * 0.16);
    g.beginPath(); g.arc(0, 0, u, 0, 6.2832); g.stroke();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(-u * 0.36, -u * 0.4, u * 0.22, 0, 6.2832); g.fill();
  } else if (shape === "snow") { /* frost dendrite */
    g.lineWidth = Math.max(0.8, u * 0.16);
    for (var i = 0; i < 6; i++) {
      var a = i * Math.PI / 3;
      g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * u, Math.sin(a) * u); g.stroke();
      var bx = Math.cos(a) * u * 0.58, by = Math.sin(a) * u * 0.58;
      [-0.7, 0.7].forEach(function (da) {
        g.beginPath(); g.moveTo(bx, by);
        g.lineTo(bx + Math.cos(a + da) * u * 0.42, by + Math.sin(a + da) * u * 0.42); g.stroke();
      });
    }
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(0, 0, u * 0.2, 0, 6.2832); g.fill();
  } else if (shape === "ember" || shape === "fireball") { /* crimson ember teardrop */
    g.beginPath(); g.moveTo(0, -u * 1.25);
    g.quadraticCurveTo(u * 0.8, -u * 0.1, u * 0.55, u * 0.7);
    g.quadraticCurveTo(u * 0.25, u * 1.05, 0, u * 1.05);
    g.quadraticCurveTo(-u * 0.55, u * 0.75, -u * 0.55, u * 0.1);
    g.quadraticCurveTo(-u * 0.5, -u * 0.55, 0, -u * 1.25); g.fill();
    g.fillStyle = color2 || "#fff6e6";
    g.beginPath(); g.ellipse(0, u * 0.35, u * 0.3, u * 0.48, 0, 0, 6.2832); g.fill();
  } else if (shape === "magma") { /* solar molten blob */
    g.beginPath();
    for (var mi = 0; mi < 7; mi++) {
      var ma = mi / 7 * 6.2832, mr = u * (0.78 + 0.3 * Math.sin(mi * 2.7));
      var mx = Math.cos(ma) * mr, my = Math.sin(ma) * mr * 1.12;
      if (mi === 0) g.moveTo(mx, my); else g.quadraticCurveTo(mx, my, mx, my);
    }
    g.closePath(); g.fill();
    g.fillStyle = color2 || "#fff6e6";
    g.beginPath(); g.arc(-u * 0.15, -u * 0.1, u * 0.38, 0, 6.2832); g.fill();
  } else if (shape === "shard") { /* frost crystal shard */
    g.beginPath(); g.moveTo(0, -u * 1.5); g.lineTo(u * 0.55, -u * 0.2);
    g.lineTo(u * 0.3, u * 1.1); g.lineTo(-u * 0.3, u * 1.1); g.lineTo(-u * 0.55, -u * 0.2);
    g.closePath(); g.fill();
    g.strokeStyle = color2 || "#ffffff"; g.lineWidth = Math.max(0.6, u * 0.12);
    g.beginPath(); g.moveTo(0, -u * 1.5); g.lineTo(0, u * 1.1);
    g.moveTo(-u * 0.55, -u * 0.2); g.lineTo(u * 0.55, -u * 0.2); g.stroke();
  } else if (shape === "prism" || shape === "star") { /* t3 four-point sparkle */
    g.beginPath(); g.moveTo(0, -u * 1.4);
    g.quadraticCurveTo(u * 0.16, -u * 0.16, u * 1.4, 0);
    g.quadraticCurveTo(u * 0.16, u * 0.16, 0, u * 1.4);
    g.quadraticCurveTo(-u * 0.16, u * 0.16, -u * 1.4, 0);
    g.quadraticCurveTo(-u * 0.16, -u * 0.16, 0, -u * 1.4); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(0, 0, u * 0.24, 0, 6.2832); g.fill();
  } else if (shape === "wind") { /* t1 wind streaks */
    g.lineWidth = Math.max(0.9, u * 0.2);
    [-0.55, 0, 0.55].forEach(function (off, i) {
      g.globalAlpha *= i === 1 ? 1 : 0.55;
      g.beginPath(); g.moveTo(off * u, -u * (1.2 - Math.abs(off)));
      g.quadraticCurveTo(off * u * 1.7, 0, off * u, u * (1.2 - Math.abs(off))); g.stroke();
    });
  } else if (shape === "pressure") { /* t2 shock ellipse */
    g.lineWidth = Math.max(1, u * 0.24);
    g.beginPath(); g.ellipse(0, 0, u * 1.25, u * 0.55, 0, 0, 6.2832); g.stroke();
    g.globalAlpha *= 0.55; g.lineWidth = Math.max(0.8, u * 0.15);
    g.beginPath(); g.ellipse(0, 0, u * 0.8, u * 0.34, 0, 0, 6.2832); g.stroke();
  } else if (shape === "arc") { /* stock cyan arc tick */
    g.lineWidth = Math.max(1, u * 0.22);
    g.beginPath(); g.moveTo(-u * 0.3, -u * 1.2); g.lineTo(u * 0.45, -u * 0.25);
    g.lineTo(-u * 0.1, -u * 0.05); g.lineTo(u * 0.35, u * 1.2); g.stroke();
    g.strokeStyle = "#ffffff"; g.lineWidth = Math.max(0.6, u * 0.1); g.stroke();
  } else if (shape === "orb") { /* pearl light orb with rays */
    g.beginPath(); g.arc(0, 0, u * 0.72, 0, 6.2832); g.fill();
    g.lineWidth = Math.max(0.8, u * 0.15);
    for (var oi = 0; oi < 8; oi++) {
      var oa = oi * Math.PI / 4;
      g.beginPath(); g.moveTo(Math.cos(oa) * u * 0.92, Math.sin(oa) * u * 0.92);
      g.lineTo(Math.cos(oa) * u * 1.3, Math.sin(oa) * u * 1.3); g.stroke();
    }
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(0, 0, u * 0.34, 0, 6.2832); g.fill();
  } else if (shape === "shell") { /* t2 chunky shell */
    g.beginPath(); g.moveTo(0, -u * 1.45);
    g.quadraticCurveTo(u * 0.85, -u * 0.7, u * 0.8, u * 0.5);
    g.lineTo(u * 0.55, u * 1.15); g.lineTo(-u * 0.55, u * 1.15); g.lineTo(-u * 0.8, u * 0.5);
    g.quadraticCurveTo(-u * 0.85, -u * 0.7, 0, -u * 1.45); g.fill();
    g.fillStyle = color2 || "#fff6e6"; g.fillRect(-u * 0.8, u * 0.42, u * 1.6, u * 0.3);
  } else if (shape === "needle") { /* t1 slim needle */
    g.beginPath(); g.moveTo(0, -u * 1.9); g.lineTo(u * 0.34, u * 0.9);
    g.lineTo(0, u * 1.25); g.lineTo(-u * 0.34, u * 0.9); g.closePath(); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(0, -u * 0.5, u * 0.13, u * 0.85, 0, 0, 6.2832); g.fill();
  } else { /* capsule (stock) */
    g.beginPath(); g.moveTo(0, -u * 1.6);
    g.quadraticCurveTo(u * 0.62, -u * 0.4, u * 0.5, u * 1.1);
    g.lineTo(-u * 0.5, u * 1.1);
    g.quadraticCurveTo(-u * 0.62, -u * 0.4, 0, -u * 1.6); g.fill();
    g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(0, -u * 0.45, u * 0.22, u * 0.8, 0, 0, 6.2832); g.fill();
  }
  g.restore();
}
var FX_GRAV = { feather: 55, petal: 70, leaf: 45, seed: 45, snow: 60, bubble: -130, droplet: -90,
                ember: -160, fireball: -120, magma: 340, shard: 130, prism: 0, star: 0,
                wind: 0, pressure: 0, arc: 0, orb: -40, shell: 160, needle: 0, capsule: 0 };
/* signature shapes are pre-rendered once per (shape, colors) and blitted:
   a snowflake was 19 strokes, a feather 2 paths -- times ~200/frame */
var _fxSpriteCache = {};
function fxSprite(shape, color, color2) {
  var key = shape + "|" + color + "|" + (color2 || "");
  if (_fxSpriteCache[key]) return _fxSpriteCache[key];
  var c = document.createElement("canvas"); c.width = c.height = 80;
  var g = c.getContext("2d");
  g.translate(40, 40);
  drawFxShape(g, shape, 26, color, color2, 0);
  _fxSpriteCache[key] = c;
  return c;
}
function drawFxShapeFast(g, shape, size, color, color2, rot) {
  var d = size / 26 * 80;
  g.save();
  if (rot) g.rotate(rot);
  g.drawImage(fxSprite(shape, color, color2), -d / 2, -d / 2, d, d);
  g.restore();
}
function spawnClassParticles(x, y, n, speed, life, size, upBias) {
  var prof = fxProfile(), shape = prof.kind;
  n = Math.round(n * formFx().density * qFx()); /* form ladder: 9/10 burst far denser */
  for (var i = 0; i < n; i++) {
    var a = Math.random() * 6.2832, sp = speed * rand(0.35, 1);
    spawnParticle({ type: "fx", shape: shape, x: x + rand(-8, 8), y: y + rand(-8, 8),
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp + (upBias || 0),
      life: life * rand(0.6, 1.15), maxLife: life, size: size * rand(0.65, 1.3),
      color: prof.accent, color2: prof.flame[0], drag: 1.5,
      grav: FX_GRAV[shape] || 0, rot: rand(0, 6.28), vr: rand(-3.4, 3.4),
      sway: (shape === "feather" || shape === "petal" || shape === "leaf" || shape === "snow" || shape === "bubble") ? rand(18, 44) : 0,
      seed: rand(0, 100) });
  }
}
function explode(x, y, scale, palette) {
  /* layered explosion: white core flash -> expanding fireballs -> radial
     streaks + sparks -> rotating debris shards -> two-tone smoke -> embers
     -> double shockwave ring. Size-graded by scale (scout < elite < boss). */
  var sq = Math.sqrt(scale), i;
  spawnParticle({ type: "core", x: x, y: y, vx: 0, vy: 0, life: 0.14, maxLife: 0.14,
                  size: 34 * sq, drag: 0, grav: 0 });
  for (i = 0; i < 3; i++) { /* fireball shells, staggered growth */
    spawnParticle({ type: "fireball", x: x + rand(-10, 10) * sq, y: y + rand(-9, 9) * sq,
      vx: rand(-26, 26), vy: rand(-52, -8), life: rand(0.34, 0.55) + i * 0.09,
      maxLife: 0.64, size: (30 + i * 17) * sq, sprite: i === 2 ? glowOrange : glowCream,
      color: palette[Math.min(i + 1, palette.length - 1)], drag: 1.4, grav: -60 });
  }
  var n = Math.round(18 * scale * qFx());
  for (i = 0; i < n; i++) {
    var a = Math.random() * 6.2832, sp = rand(40, 360) * sq;
    spawnParticle({ type: "spark", x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30,
      life: rand(0.3, 0.9), maxLife: 0.9, size: rand(2, 5.5) * sq,
      color: palette[Math.floor(Math.random() * palette.length)], drag: 2.6, grav: 160 });
  }
  for (i = 0; i < Math.round(9 * scale * qFx()); i++) { /* fast radial streaks */
    var sa = Math.random() * 6.2832, ssp = rand(340, 680) * sq;
    spawnParticle({ type: "spark", x: x, y: y, vx: Math.cos(sa) * ssp, vy: Math.sin(sa) * ssp,
      life: rand(0.13, 0.3), maxLife: 0.3, size: rand(1.6, 3), color: "#fff3df", drag: 1.6, grav: 0 });
  }
  for (i = 0; i < Math.round(6 * scale * qFx()); i++) { /* debris shards, tumbling */
    var a2 = Math.random() * 6.2832, sp2 = rand(90, 320) * sq;
    spawnParticle({ type: "debris", x: x, y: y, vx: Math.cos(a2) * sp2, vy: Math.sin(a2) * sp2 - 90,
      life: rand(0.55, 1.1), maxLife: 1.1, size: rand(3.5, 8) * sq,
      color: palette[palette.length - 1], drag: 0.6, grav: 520, rot: rand(0, 6.28), vr: rand(-14, 14) });
  }
  for (i = 0; i < Math.round(7 * scale * qFx()); i++) { /* two-tone smoke: dark + warm-lit */
    spawnParticle({ type: "smoke", x: x + rand(-16, 16) * scale, y: y + rand(-13, 13) * scale,
      vx: rand(-40, 40), vy: rand(-78, -14), life: rand(0.8, 1.7), maxLife: 1.7,
      size: rand(11, 24) * sq, color: i % 3 ? "38,42,48" : "96,72,58", drag: 1.2, grav: -40 });
  }
  for (i = 0; i < Math.round(6 * scale * qFx()); i++) { /* lingering embers drifting up */
    spawnParticle({ type: "spark", x: x + rand(-20, 20) * sq, y: y + rand(-14, 14) * sq,
      vx: rand(-46, 46), vy: rand(-130, -36), life: rand(0.7, 1.5), maxLife: 1.5,
      size: rand(1.4, 2.8), color: i % 2 ? "#ffb03a" : "#ff7a3d", drag: 0.7, grav: -70 });
  }
  spawnParticle({ type: "glow", x: x, y: y, vx: 0, vy: 0, life: 0.32, maxLife: 0.32, size: 132 * scale, sprite: glowOrange, drag: 0, grav: 0 });
  spawnParticle({ type: "glow", x: x, y: y, vx: 0, vy: 0, life: 0.17, maxLife: 0.17, size: 76 * scale, sprite: glowCream, drag: 0, grav: 0 });
  rings.push({ x: x, y: y, r: 6, vr: 500 * sq, life: 0.46, maxLife: 0.46, width: 6 * sq, color: "255,214,170" });
  rings.push({ x: x, y: y, r: 3, vr: 290 * sq, life: 0.62, maxLife: 0.62, width: 2.8 * sq, color: "255,150,90" });
  if (scale >= 1.6) rings.push({ x: x, y: y, r: 10, vr: 720 * sq, life: 0.55, maxLife: 0.55, width: 3.4 * sq, color: "255,240,214" });
}
/* muzzle: double-layer flash (white core + class glow) + spark jet + casing */
function muzzleFx(x, y, ang, big) {
  var prof = fxProfile(), ff = formFx();
  spawnParticle({ type: "glow", x: x, y: y, vx: Math.sin(ang) * 60, vy: -Math.cos(ang) * 60,
    life: 0.07, maxLife: 0.07, size: (big ? 30 : 21) * ff.bullet, sprite: glowCream, drag: 0, grav: 0 });
  spawnParticle({ type: "glow", x: x, y: y, vx: 0, vy: -30,
    life: 0.09, maxLife: 0.09, size: (big ? 34 : 25) * ff.bullet, sprite: coreGlowSprite(prof.core), drag: 0, grav: 0 });
  if (Math.random() < 0.55) {
    var sp = rand(240, 420);
    spawnParticle({ type: "spark", x: x, y: y, vx: Math.sin(ang) * sp + rand(-50, 50),
      vy: -Math.cos(ang) * sp, life: rand(0.08, 0.16), maxLife: 0.16, size: rand(1.4, 2.4),
      color: prof.accent, drag: 2.2, grav: 0 });
  }
  if (Math.random() < 0.16) { /* ejected shell casing / energy shard, tumbling away */
    var side = Math.random() < 0.5 ? -1 : 1;
    spawnParticle({ type: "casing", x: x, y: y, vx: side * rand(90, 170), vy: rand(-40, 30),
      life: rand(0.45, 0.7), maxLife: 0.7, size: rand(3, 4.6),
      color: prof.accent, drag: 0.5, grav: 640, rot: rand(0, 6.28), vr: rand(-22, 22) });
  }
}
/* hit feedback: radial spark fan + flash + floating damage number */
function hitFx(x, y, dmg, heavy) {
  var prof = fxProfile();
  var n = Math.round((heavy ? 6 : 3) * qFx());
  for (var i = 0; i < n; i++) {
    var a = rand(0, 6.2832), sp = rand(120, 340);
    spawnParticle({ type: "spark", x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40,
      life: rand(0.1, 0.32), maxLife: 0.32, size: rand(1.6, 3.4),
      color: i % 3 ? prof.accent : "#ffffff", drag: 3.2, grav: 140 });
  }
  spawnParticle({ type: "core", x: x, y: y, vx: 0, vy: 0, life: 0.08, maxLife: 0.08,
                  size: heavy ? 20 : 13, drag: 0, grav: 0 });
  /* damage numbers only where they mean something: heavy targets + crits */
  if (dmg >= 3 || Math.random() < (heavy ? 0.3 : 0.12) * qFx()) {
    dmgNums.push({ x: x + rand(-9, 9), y: y - rand(8, 20), txt: String(dmg),
      crit: dmg >= 3, life: 0.62, maxLife: 0.62, vx: rand(-24, 24) });
    var dmgCap = [18, 12, 7][QLEVEL];
    if (dmgNums.length > dmgCap) dmgNums.splice(0, dmgNums.length - dmgCap);
  }
}
/* evolution spectacle, graded by form; 9 = crown burst, 10 = domain eruption */
function evolveFx(x, y, form) {
  var prof = fxProfile(), ff = formFx(form);
  spawnParticle({ type: "pillar", x: x, y: y, vx: 0, vy: 0,
    life: form >= 10 ? 0.95 : form >= 9 ? 0.75 : 0.5, maxLife: form >= 10 ? 0.95 : form >= 9 ? 0.75 : 0.5,
    size: 17 * ff.glow, color: prof.rgb, drag: 0, grav: 0 });
  spawnParticle({ type: "core", x: x, y: y, vx: 0, vy: 0, life: 0.22, maxLife: 0.22,
                  size: 34 * ff.glow, drag: 0, grav: 0 });
  var ringN = form >= 10 ? 4 : form >= 9 ? 3 : 2;
  for (var i = 0; i < ringN; i++) {
    rings.push({ x: x, y: y, r: 12 + i * 9, vr: 340 + i * 190, life: 0.7, maxLife: 0.7,
                 width: Math.max(1.4, 4.6 - i * 0.55), color: prof.rgb, delay: i * 0.055,
                 style: prof.halo, accent: prof.accent, kind: prof.kind });
  }
  for (var j = 0; j < Math.round(14 * ff.density * qFx()); j++) { /* radial light streaks */
    var a = j / Math.max(1, Math.round(14 * ff.density)) * 6.2832 + rand(-0.08, 0.08);
    var sp = rand(300, 560) * (0.7 + ff.glow * 0.22);
    spawnParticle({ type: "spark", x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: rand(0.22, 0.42), maxLife: 0.42, size: rand(1.8, 3.2),
      color: j % 3 ? prof.accent : "#ffffff", drag: 2.4, grav: 0 });
  }
  if (form >= 9) { /* crown / domain: orbiting class shapes erupt outward */
    spawnClassParticles(x, y, form >= 10 ? 26 : 18, form >= 10 ? 380 : 320, 1.1, 7.2, -70);
    rings.push({ x: x, y: y, r: 30, vr: form >= 10 ? 1250 : 920, life: 0.8, maxLife: 0.8,
                 width: form >= 10 ? 9 : 6.5, color: "255,240,214", delay: 0.08,
                 style: prof.halo, accent: prof.accent, kind: prof.kind });
  }
}
function sparks(x, y, n, color) {
  for (var i = 0; i < n; i++) {
    var a = rand(0, 6.2832), sp = rand(60, 260);
    spawnParticle({ type: "spark", x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: rand(0.12, 0.4), maxLife: 0.4, size: rand(1.6, 3.6), color: color, drag: 3, grav: 120 });
  }
}
function addFloater(x, y, txt, color, size) {
  floaters.push({ x: x, y: y, txt: txt, color: color || "#ffe3b8", size: size || 16, life: 0.95, maxLife: 0.95 });
  var flCap = [16, 12, 8][QLEVEL];
  if (floaters.length > flCap) floaters.splice(0, floaters.length - flCap);
}
function addScore(base, x, y) {
  var pts = base * comboMult() * (player.overloadT > 0 ? 2 : 1);
  score += pts;
  addFloater(x, y - 18, "+" + pts, combo >= 6 ? "#7fe7ff" : "#eef4fa", combo >= 12 ? 19 : 14);
}

