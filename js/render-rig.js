/* ================= drawing ================= */
function roundRectPath(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function drawBackground() {
  ctx.imageSmoothingEnabled = false; /* big soft layers don't need filtering */
  /* far layer: pre-dimmed night-battlefield tile, mirror-tiled, only the
     tiles that actually intersect the screen (was 4 tiles + dim gradient) */
  if (bgTile) {
    var off = bgScroll % bgTileH;
    var flip = Math.floor(bgScroll / bgTileH) % 2 === 1;
    for (var ty = -off; ty < H; ty += bgTileH) {
      if (flip) {
        ctx.save(); ctx.translate(0, ty + bgTileH); ctx.scale(1, -1);
        ctx.drawImage(bgTile, 0, 0, W, bgTileH);
        ctx.restore();
      } else {
        ctx.drawImage(bgTile, 0, ty, W, bgTileH);
      }
      flip = !flip;
    }
  } else {
    ctx.fillStyle = "#0a1a2e"; ctx.fillRect(0, 0, W, H);
  }
  /* parallax ground lights: batched into two paths, one additive pass */
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = 0.34; ctx.fillStyle = "#ffcf96";
  ctx.beginPath();
  groundLights.forEach(function (gl) {
    if (!gl.warm) return;
    ctx.moveTo(gl.x + gl.s, gl.y); ctx.arc(gl.x, gl.y, gl.s, 0, 6.2832);
  });
  ctx.fill();
  ctx.fillStyle = "#9fe4ff";
  ctx.beginPath();
  groundLights.forEach(function (gl) {
    if (gl.warm) return;
    ctx.moveTo(gl.x + gl.s, gl.y); ctx.arc(gl.x, gl.y, gl.s, 0, 6.2832);
  });
  ctx.fill();
  ctx.restore(); ctx.globalAlpha = 1;
  /* form 9/10: domain tint as one scaled glow sprite, not a screen gradient */
  if (state === "playing" && player.weapon >= 9 && !player.dead && QLEVEL < 2) {
    var dprof = fxProfile(), dstr = player.weapon >= 10 ? 0.5 : 0.3;
    var ds = Math.max(W, H) * 1.35;
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = dstr;
    ctx.drawImage(coreGlowSprite(dprof.core), player.x - ds / 2, player.y - ds / 2, ds, ds);
    ctx.restore(); ctx.globalAlpha = 1;
  }
  /* mid layer: slow cloud deck drifting over the ground */
  clouds.forEach(function (c) {
    if (c.s > 1.45 || c.y < -70 * c.s || c.y > H + 70 * c.s) return;
    ctx.globalAlpha = c.a * 0.75;
    ctx.drawImage(cloudSprite, c.x - 110 * c.s, c.y - 55 * c.s, 220 * c.s, 110 * c.s);
  });
  ctx.globalAlpha = 1;
  ctx.imageSmoothingEnabled = true;
}
function drawForegroundClouds() {
  ctx.imageSmoothingEnabled = false;
  if (QLEVEL < 2) clouds.forEach(function (c) {
    if (c.s <= 1.45 || c.y < -70 * c.s || c.y > H + 70 * c.s) return;
    ctx.globalAlpha = c.a;
    ctx.drawImage(cloudSprite, c.x - 110 * c.s, c.y - 55 * c.s, 220 * c.s, 110 * c.s);
  });
  ctx.globalAlpha = 1;
  /* speed lines, one batched stroke */
  var lineCount = state === "playing" ? [4, 9, 16][nitroLevel() - 1] : 4;
  if (QLEVEL === 2) lineCount = Math.ceil(lineCount / 2);
  ctx.strokeStyle = "rgba(190,232,255," + (0.08 + (state === "playing" ? nitroLevel() * 0.055 : 0.03)) + ")";
  ctx.lineWidth = 1.6; ctx.lineCap = "round";
  ctx.beginPath();
  for (var li = 0; li < lineCount && li < speedLines.length; li++) {
    var sl = speedLines[li];
    ctx.moveTo(sl.x, sl.y); ctx.lineTo(sl.x, sl.y + sl.len);
  }
  ctx.stroke();
  /* low mist bands: pre-rendered strip sprite */
  if (mistSprite && QLEVEL < 2) {
    for (var mi2 = 0; mi2 < 3; mi2++) {
      var my2 = ((time * (26 + mi2 * 13) + mi2 * H * 0.37) % (H + 160)) - 80;
      ctx.globalAlpha = 0.05 + mi2 * 0.018;
      ctx.drawImage(mistSprite, 0, my2 - 34, W, 68);
    }
    ctx.globalAlpha = 1;
  }
  /* screen-edge glow: berserk / bomb wave / ultimate domain (cached sprite) */
  var edge = 0, edgeRgb = fxProfile().rgb;
  if (state === "playing" && player.overloadT > 0) edge = Math.max(edge, 0.32 + breath01() * 0.2);
  if (bombFxT > 0) edge = Math.max(edge, bombFxT * 0.85);
  if (state === "playing" && player.weapon >= 10 && !player.dead) edge = Math.max(edge, 0.13 + breath01() * 0.08);
  else if (state === "playing" && player.weapon >= 9 && !player.dead) edge = Math.max(edge, 0.08 + breath01() * 0.05);
  if (edge > 0.01) {
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = Math.min(1, edge);
    ctx.drawImage(edgeGlowSprite(edgeRgb), 0, 0, W, H);
    ctx.restore(); ctx.globalAlpha = 1;
  }
  /* vignette: baked at resize, one blit */
  if (vignetteSprite) ctx.drawImage(vignetteSprite, 0, 0, W, H);
  ctx.imageSmoothingEnabled = true;
}

/* --- aircraft: photoreal sprites, cold player vs warm hostiles --- */
var _flameGrads = {};
function flameGradCache(kind, lenKey, val) {
  var k = kind + "|" + lenKey;
  if (val) _flameGrads[k] = val;
  return _flameGrads[k] || null;
}
function drawFlame(x, y, len, halfSpacing, plumeW, kind) {
  if (len <= 0) return;
  var L = len * (0.85 + Math.random() * 0.35);
  var cols = kind === "enemy"
    ? ["rgba(255,246,230,0.98)", "rgba(255,190,110,0.95)", "rgba(242,110,40,0.75)", "rgba(190,50,18,0)"]
    : ["rgba(255,255,255,0.98)", "rgba(190,240,255,0.95)", "rgba(70,190,255,0.75)", "rgba(30,90,230,0)"];
  [-halfSpacing, halfSpacing].forEach(function (off) {
    var cx = x + off, w = plumeW;
    var g = flameGradCache(kind, Math.round(L));
    if (!g) {
      g = ctx.createLinearGradient(0, 0, 0, Math.round(L));
      g.addColorStop(0, cols[0]); g.addColorStop(0.28, cols[1]); g.addColorStop(0.62, cols[2]); g.addColorStop(1, cols[3]);
      flameGradCache(kind, Math.round(L), g);
    }
    ctx.save(); ctx.translate(cx, y);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w, 0);
    ctx.quadraticCurveTo(-w * 0.45, L * 0.55, 0, L);
    ctx.quadraticCurveTo(w * 0.45, L * 0.55, w, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    [0.22, 0.45].forEach(function (t, i) {
      ctx.beginPath();
      ctx.ellipse(0, L * t, w * (0.36 - i * 0.1), L * 0.05, 0, 0, 6.2832);
      ctx.fill();
    });
    ctx.restore();
  });
}
var ENEMY_W = { scout: 68, weaver: 82, dart: 54, heavy: 172, charger: 60, flanker: 72, bonus: 62, meteor: 104 };
/* ================= part-rig aircraft: modeled bones, not one flat sprite =================
   Every part is its own layer with its own pivot, phase and amplitude:
   fuselage (sliced, breathing + nose sway) / L+R wings (segment-bent flap about
   the root, bank presses the outer wing) / tail block (micro-vibration, lag) /
   cannon pods + missile pods (independent float, fire recoil) / halo (rotating) /
   floating blades + swept fins (halves flap about their roots) / drones
   (independent bob+tilt) / core crystal (rotating, breathing) / crown shards
   (orbiting). Evolution = parts are added/unfolded one layer per form.
   Nitro is fully procedural per nozzle, every frame: flame tongue length/width
   noise, wavy sides, mach rings flowing backward, sparks, lean with movement. */
var rigNozzles = []; /* world-space nozzle mouths from the last player draw (trail emitter) */
function rigAsm(opts, form, unlock) {
  if (!opts.assemble || form !== unlock || !player.assembleT || player.assembleT <= 0)
    return { k: 1, alpha: 1, spread: 1 };
  var t = clamp(1 - player.assembleT / 1.15, 0, 1), e = easeOutBack(t);
  return { k: e, alpha: clamp(t * 2.2, 0, 1), spread: 1 + (1 - e) * 0.32 };
}
/* one half of a paired-parts sheet, drawn about its own root pivot */
function drawPartHalf(g, img, side, cx, cy, w, h, rot, alpha) {
  if (!img) return;
  var sw = img.width / 2, sx = side < 0 ? 0 : sw;
  g.save(); g.translate(cx, cy); g.rotate(rot || 0);
  if (alpha != null) g.globalAlpha *= alpha;
  g.drawImage(img, sx, 0, sw, img.height, side < 0 ? -w : 0, -h / 2, w, h);
  g.restore();
}
/* mechanical wing: 9 segments root->tip, each lagging the flap => the wing bends */
function drawWingBent(g, img, side, rootX, rootY, w, h, flap, bendAmp, phase, alpha) {
  if (!img) return;
  var slices = 9, sw = img.width / slices, dw = w / slices;
  g.save();
  if (alpha != null) g.globalAlpha *= alpha;
  for (var i = 0; i < slices; i++) {
    var u = (i + 0.5) / slices; /* 0 root .. 1 tip */
    var sx = side < 0 ? img.width - (i + 1) * sw : i * sw;
    var cx = rootX + side * u * w;
    var cy = rootY - flap * u * w + Math.sin(phase - u * 1.55) * bendAmp * u * u + u * u * 5;
    var rot = -side * (flap * 0.92 + Math.cos(phase - u * 1.55) * bendAmp * 0.011 * u);
    g.save(); g.translate(cx, cy); g.rotate(rot);
    g.drawImage(img, sx, 0, sw + 1, img.height, -dw / 2 - 0.8, -h / 2, dw + 1.6, h);
    g.restore();
  }
  g.restore();
}
/* fuselage: horizontal slices, chest expands with the breath, nose sways on its own */
function drawFuselageSliced(g, img, flashImg, cx, cy, w, h, form, alpha) {
  if (!img) { drawFallbackJet(cx, cy, w * 2.6, 0, "#57e6ff"); return; }
  var strips = 16, sh = img.height / strips, dh = h / strips;
  var sway = Math.sin(time * 1.7) * 1.1 + Math.sin(breathPhase * 0.5) * 0.5;
  g.save();
  if (alpha != null) g.globalAlpha *= alpha;
  for (var pass = 0; pass < 2; pass++) {
    var src = pass === 0 ? img : flashImg;
    if (!src) continue;
    if (pass === 1) g.globalAlpha *= (form >= 6 ? 0.07 : 0.03) + breath01() * (form >= 6 ? 0.13 : 0.05)
      + (player.evolveT > 0 ? clamp(player.evolveT / 1.15, 0, 1) * 0.5 : 0);
    for (var i = 0; i < strips; i++) {
      var v = (i + 0.5) / strips; /* 0 nose .. 1 tail */
      var chest = Math.sin(v * Math.PI);
      var wf = 1 + 0.03 * Math.sin(breathPhase - v * 1.3) * (0.35 + 0.65 * chest)
             + (form >= 6 ? 0.02 * breath01() * chest : 0);
      var xoff = sway * (1 - v) * (1 - v) - sway * 0.3 * v * v;
      g.drawImage(src, 0, i * sh, src.width, sh + 1,
                  cx + xoff - w * wf / 2, cy - h / 2 + i * dh, w * wf, dh + 1);
    }
  }
  g.restore();
}
/* one procedural exhaust tongue per nozzle: morphology is class-owned —
   stock mach rings / t1 wind chevrons / t2 pressure shocks / t3 prism sparkles /
   crimson inner flame tongues / pearl light orbs (no rings) / emerald leaf spiral /
   sakura petal stream / abyss water vortex+bubbles / solar magma drips / frost shards+mist */
/* exhaust flame is a pre-rendered sprite per class: the old version built
   7 gradients + 7 sampled paths per nozzle per frame (8 nozzles at form 10
   = 56 gradients/frame). Now: 3-5 scaled blits + cheap procedural marks. */
var flameSpriteCache = {};
function flameSprite(prof, coreOnly) {
  var key = (coreOnly ? "core|" : "") + prof.flame.join("|");
  if (flameSpriteCache[key]) return flameSpriteCache[key];
  var c = document.createElement("canvas"); c.width = 96; c.height = 192;
  var g = c.getContext("2d");
  function layer(halfW, len, alpha, stops) {
    var gr = g.createLinearGradient(0, 0, 0, len);
    stops.forEach(function (st) { gr.addColorStop(st[0], st[1]); });
    g.globalAlpha = alpha; g.fillStyle = gr;
    g.beginPath();
    var steps = 14, i, v, hw;
    for (i = 0; i <= steps; i++) {
      v = i / steps;
      hw = halfW * Math.pow(1 - v, 0.78) * (0.62 + 0.38 * Math.cos(v * 2.4));
      if (i === 0) g.moveTo(48 - hw, v * len); else g.lineTo(48 - hw, v * len);
    }
    for (i = steps; i >= 0; i--) {
      v = i / steps;
      hw = halfW * Math.pow(1 - v, 0.78) * (0.62 + 0.38 * Math.cos(v * 2.4));
      g.lineTo(48 + hw, v * len);
    }
    g.closePath(); g.fill();
  }
  if (coreOnly) {
    layer(30, 186, 0.55, [[0, "rgba(255,255,255,0.95)"], [0.55, "rgba(255,255,255,0.42)"], [1, "rgba(255,255,255,0)"]]);
    layer(17, 150, 0.9, [[0, "rgba(255,255,255,1)"], [0.6, "rgba(255,255,255,0.5)"], [1, "rgba(255,255,255,0)"]]);
  } else {
    layer(46, 192, 0.3, [[0, prof.flame[1]], [0.55, prof.flame[2]], [1, "rgba(20,10,40,0)"]]);
    layer(34, 186, 0.62, [[0, prof.flame[0]], [0.3, prof.flame[1]], [0.68, prof.flame[2]], [1, "rgba(20,10,40,0)"]]);
    layer(20, 158, 0.85, [[0, prof.flame[0]], [0.45, prof.flame[1]], [1, "rgba(20,10,40,0)"]]);
  }
  flameSpriteCache[key] = c;
  return c;
}
function nitroTongue(g, x, y, L, Wd, seed, level, prof, lean) {
  var tail = prof.tail;
  var flickAmp = tail === "flame" ? 0.16 : tail === "light" ? 0.05 : tail === "magma" ? 0.09 : 0.11;
  var flick = 1 + flickAmp * Math.sin(time * 43 + seed * 7.3)
            + flickAmp * 0.62 * Math.sin(time * 71 + seed * 13.1)
            + flickAmp * 0.38 * Math.sin(time * 113 + seed * 29.7);
  var lenMul = { wind: 1.28, pressure: 0.72, light: 0.96, magma: 0.8, flame: 1.06, frost: 1.04 }[tail] || 1;
  var widMul = { wind: 0.62, pressure: 1.5, light: 1.35, magma: 1.26, flame: 1.14, water: 1.18, prism: 0.92 }[tail] || 1;
  var len = L * flick * lenMul;
  var wid = Wd * (2 - flick) * (1 + level * 0.12) * widMul;
  function cxAt(v) {
    return x + lean * v * v * len * 0.2
         + Math.sin(time * 24 + seed * 9 - v * 6.2) * wid * 0.3 * v;
  }
  g.save();
  g.globalCompositeOperation = "lighter";
  /* heated nozzle glow */
  var heat = 0.4 + level * 0.16 + 0.14 * Math.sin(time * 31 + seed * 9);
  g.globalAlpha = heat * 0.6;
  g.drawImage(coreGlowSprite(prof.core), x - wid * 1.15, y - wid * 0.9, wid * 2.3, wid * 2.1);
  var flame = flameSprite(prof, false);
  var sway = Math.sin(time * 24 + seed * 9) * wid * 0.16;
  g.save();
  g.translate(x + sway * 0.4, y);
  g.rotate(lean * 0.16 + Math.sin(time * 31 + seed * 7) * 0.03);
  if (QLEVEL < 2) { /* independent side tongues, own phase and length */
    for (var dir = -1; dir <= 1; dir += 2) {
      var tl = len * (0.52 + 0.16 * Math.sin(time * 37 + seed * 6 + dir * 2.4) + level * 0.05);
      g.globalAlpha = tail === "light" ? 0.3 : 0.46;
      g.drawImage(flame, dir * wid * 0.58 - wid * 0.44, 0, wid * 0.88, tl);
    }
  }
  /* main flame + white-hot core */
  g.globalAlpha = tail === "light" ? 0.5 : tail === "water" ? 0.6 : 0.8;
  g.drawImage(flame, -wid, 0, wid * 2, len);
  var coreL = len * (0.52 + 0.07 * Math.sin(time * 57 + seed * 11));
  g.globalAlpha = 0.8;
  g.drawImage(flameSprite(prof, true), -wid * 0.4, 0, wid * 0.8, coreL);
  g.restore();
  /* shock diamonds flowing down the core */
  var diamonds = QLEVEL === 2 ? 2 : level === 1 ? 2 : level === 2 ? 3 : 4;
  for (var di = 0; di < diamonds; di++) {
    var dt2 = (time * (1.7 + level * 0.35) + seed * 0.37 + di / diamonds) % 1;
    if (dt2 > 0.72) continue;
    var dy = y + len * (0.1 + dt2 * 0.62), dx = cxAt(dt2 * 0.8);
    var dw = wid * (0.72 - dt2 * 0.42);
    g.globalAlpha = 0.38 * (1 - dt2);
    g.fillStyle = "#ffffff";
    g.beginPath(); g.ellipse(dx, dy, dw * 0.62, dw * 0.3, 0, 0, 6.2832); g.fill();
    g.globalAlpha = 0.34 * (1 - dt2);
    g.strokeStyle = "rgba(8,18,36,0.9)"; g.lineWidth = 1.3;
    g.beginPath(); g.ellipse(dx, dy + dw * 0.42, dw, dw * 0.36, 0, 0, 6.2832); g.stroke();
  }
  /* class glyphs riding the plume */
  var marksN = QLEVEL === 2 ? 1 : level === 1 ? 1 : level === 2 ? 2 : 3;
  g.lineCap = "round";
  for (var i = 0; i < marksN; i++) {
    var t = (time * (tail === "wind" ? 3.2 : tail === "pressure" ? 1.4 : 2.2) + seed * 0.37 + i / marksN) % 1;
    var my = y + len * 0.14 + t * len * 0.76, mx = cxAt(t), mw = wid * (1.05 - t * 0.72);
    g.globalAlpha = 0.4 * (1 - t * 0.85);
    if (tail === "wind") {
      g.strokeStyle = "#ffffff"; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(mx - mw * 1.1, my - mw * 0.5);
      g.lineTo(mx, my + mw * 0.35); g.lineTo(mx + mw * 1.1, my - mw * 0.5); g.stroke();
    } else if (tail === "pressure") {
      g.strokeStyle = prof.accent; g.lineWidth = 2.4 - t * 1.3;
      g.beginPath(); g.ellipse(mx, my, mw * 1.45, mw * 0.48, 0, 0, 6.2832); g.stroke();
    } else if (tail === "water") {
      g.strokeStyle = "#dff6ff"; g.lineWidth = 1.4;
      var va = time * 9 + seed * 4 + i * 2.1;
      g.beginPath(); g.ellipse(mx, my, mw * 1.2, mw * 0.44, 0, va, va + 3.6); g.stroke();
    } else if (tail === "light") {
      g.save(); g.translate(mx + Math.sin(seed * 7 + i * 2.4) * mw * 0.85, my);
      drawFxShapeFast(g, "orb", 3.2 - t * 1.5, prof.accent, "#ffffff", time + i); g.restore();
    } else if (tail === "jade" || tail === "petal") {
      var sa2 = time * 5.2 + seed * 3 + i * 1.7;
      g.save(); g.translate(mx + Math.cos(sa2) * mw, my);
      drawFxShapeFast(g, tail === "jade" ? "leaf" : "petal", 4.2 - t * 1.9, prof.accent, "#ffffff", sa2);
      g.restore();
    } else if (tail === "magma") {
      g.save(); g.translate(mx + (i % 2 ? 1 : -1) * mw * 0.9, my);
      drawFxShapeFast(g, "magma", 3.6 - t * 1.3, prof.flame[2], "#fff6e6", time * 2 + i); g.restore();
    } else if (tail === "frost") {
      g.save(); g.translate(mx + Math.sin(seed * 5 + i * 2.2) * mw, my);
      drawFxShapeFast(g, "shard", 3.4 - t * 1.4, "#dff6ff", "#ffffff", Math.PI); g.restore();
    } else if (tail === "prism") {
      g.save(); g.translate(mx + Math.sin(seed * 9 + i * 2.6) * mw * 1.05, my);
      drawFxShapeFast(g, "prism", 3.4 - t * 1.5, prof.accent, "#ffffff", time * 2.4 + i); g.restore();
    } else if (tail === "flame") {
      g.fillStyle = i % 2 ? "#ffd98a" : "#ff7a3d";
      g.beginPath(); g.arc(mx + Math.sin(seed * 11 + i * 3.1) * mw * 1.4, my, 1.8 - t * 0.8, 0, 6.2832); g.fill();
    }
  }
  /* pressure ring at the nozzle mouth */
  g.globalAlpha = 0.55 + 0.25 * Math.sin(time * 39 + seed * 17);
  g.strokeStyle = prof.accent; g.lineWidth = 1.6;
  g.beginPath(); g.ellipse(x, y + 1, wid * 1.02, wid * 0.36, 0, 0, 6.2832); g.stroke();
  g.restore();
}

/* ===== class halo: a different ring language per aircraft (form 4+) ===== */
function drawClassHalo(g, prof, form, b01, hs, alphaMul) {
  var R = hs * 0.52, i, a;
  g.save(); g.translate(0, -4); g.scale(1, 0.96);
  g.globalAlpha *= (alphaMul == null ? 1 : alphaMul);
  g.lineCap = "round";
  if (prof.halo === "segment") { /* stock: rotating segmented tech ring */
    g.rotate(time * 0.34);
    g.strokeStyle = prof.accent; g.lineWidth = 2.4;
    for (i = 0; i < 6; i++) {
      g.globalAlpha = (0.35 + b01 * 0.4) * (alphaMul == null ? 1 : alphaMul);
      g.beginPath(); g.arc(0, 0, R, i * 1.047, i * 1.047 + 0.72); g.stroke();
    }
    for (i = 0; i < 6; i++) { a = i * 1.047;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R); g.rotate(a);
      g.globalAlpha = (0.9) * (alphaMul == null ? 1 : alphaMul); g.fillStyle = "#bdf1ff";
      g.beginPath(); g.moveTo(0, -5); g.lineTo(3.4, 0); g.lineTo(0, 5); g.lineTo(-3.4, 0);
      g.closePath(); g.fill(); g.restore(); }
    g.rotate(-time * 0.68); g.lineWidth = 1.2; g.setLineDash([4, 7]);
    g.beginPath(); g.arc(0, 0, R * 0.86, 0, 6.2832); g.stroke(); g.setLineDash([]);
  } else if (prof.halo === "chevron") { /* t1: fast chevron ring */
    g.rotate(time * 1.5); g.strokeStyle = prof.accent; g.lineWidth = 2;
    for (i = 0; i < 10; i++) {
      a = i / 10 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R); g.rotate(a + Math.PI / 2);
      g.globalAlpha = (0.3 + 0.55 * Math.abs(Math.sin(time * 3 + i))) * (alphaMul == null ? 1 : alphaMul);
      g.beginPath(); g.moveTo(-8, 4.6); g.lineTo(0, -4.6); g.lineTo(8, 4.6); g.stroke(); g.restore();
    }
    g.lineWidth = 1.4;
    for (i = 0; i < 3; i++) {
      g.globalAlpha = (0.35) * (alphaMul == null ? 1 : alphaMul);
      g.beginPath(); g.ellipse(0, 0, R * (0.82 + i * 0.12), R * (0.82 + i * 0.12), 0,
        time * 2.2 + i * 2.1, time * 2.2 + i * 2.1 + 1.4); g.stroke(); }
  } else if (prof.halo === "armor") { /* t2: heavy armor blocks, slow */
    g.rotate(time * 0.16);
    for (i = 0; i < 8; i++) {
      a = i / 8 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R); g.rotate(a + Math.PI / 2);
      g.globalAlpha = (0.5 + b01 * 0.35) * (alphaMul == null ? 1 : alphaMul);
      g.fillStyle = "#2a3442"; g.strokeStyle = prof.accent; g.lineWidth = 1.4;
      g.fillRect(-9.5, -3.8, 19, 7.6); g.strokeRect(-9.5, -3.8, 19, 7.6);
      g.fillStyle = prof.accent; g.fillRect(-1.6, -3.4, 3.2, 6.8); g.restore();
    }
  } else if (prof.halo === "orbit") { /* t3: thin orbit + prism pips */
    g.strokeStyle = prof.accent; g.lineWidth = 1.2;
    g.globalAlpha = (0.4 + b01 * 0.3) * (alphaMul == null ? 1 : alphaMul);
    g.beginPath(); g.arc(0, 0, R, 0, 6.2832); g.stroke();
    for (i = 0; i < 5; i++) {
      a = time * 0.9 + i / 5 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R);
      g.globalAlpha = (0.65 + 0.35 * Math.sin(time * 4 + i * 2)) * (alphaMul == null ? 1 : alphaMul);
      drawFxShapeFast(g, "prism", 5.8, prof.accent, "#ffffff", time * 2 + i); g.restore();
    }
  } else if (prof.halo === "flame") { /* crimson: ring of flame tongues */
    for (i = 0; i < 14; i++) {
      a = i / 14 * 6.2832 + Math.sin(time * 2.2 + i) * 0.03;
      var fl = 7.4 + 2.6 * Math.sin(time * 11 + i * 2.3) + b01 * 2;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R); g.rotate(a + Math.PI / 2);
      g.globalAlpha = (0.55 + 0.4 * Math.abs(Math.sin(time * 7 + i * 1.7))) * (alphaMul == null ? 1 : alphaMul);
      g.globalCompositeOperation = "lighter";
      drawFxShapeFast(g, "ember", fl, i % 2 ? prof.flame[2] : prof.accent, "#fff6e6", 0); g.restore();
    }
  } else if (prof.halo === "saint") { /* pearl: double gold ring + rays */
    g.strokeStyle = prof.accent;
    g.globalAlpha = (0.55 + b01 * 0.4) * (alphaMul == null ? 1 : alphaMul); g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, R, 0, 6.2832); g.stroke();
    g.globalAlpha *= 0.6; g.lineWidth = 1.1;
    g.beginPath(); g.arc(0, 0, R * 0.88, 0, 6.2832); g.stroke();
    g.lineWidth = 1.6;
    for (i = 0; i < 12; i++) {
      a = i / 12 * 6.2832 + time * 0.12;
      var rl = 4.5 + 3.5 * (0.5 + 0.5 * Math.sin(time * 2 + i * 1.3));
      g.beginPath();
      g.moveTo(Math.cos(a) * (R + 3), Math.sin(a) * (R + 3));
      g.lineTo(Math.cos(a) * (R + 3 + rl), Math.sin(a) * (R + 3 + rl)); g.stroke();
    }
    for (i = 0; i < 8; i++) { a = time * 0.3 + i / 8 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R * 0.94, Math.sin(a) * R * 0.94);
      g.globalAlpha = (0.9) * (alphaMul == null ? 1 : alphaMul);
      drawFxShapeFast(g, "feather", 7, "#ffe9bd", "#ffffff", a + Math.PI / 2 + 0.5); g.restore(); }
  } else if (prof.halo === "vine") { /* emerald: wavy vine ring with leaves */
    g.strokeStyle = prof.accent; g.lineWidth = 2.2;
    g.globalAlpha = (0.5 + b01 * 0.4) * (alphaMul == null ? 1 : alphaMul);
    g.beginPath();
    for (i = 0; i <= 60; i++) {
      a = i / 60 * 6.2832;
      var vr2 = R + Math.sin(a * 7 + time * 1.6) * 4.5;
      var vx = Math.cos(a) * vr2, vy = Math.sin(a) * vr2;
      if (i === 0) g.moveTo(vx, vy); else g.lineTo(vx, vy);
    }
    g.closePath(); g.stroke();
    for (i = 0; i < 8; i++) {
      a = i / 8 * 6.2832 + time * 0.22;
      g.save(); g.translate(Math.cos(a) * (R + Math.sin(a * 7 + time * 1.6) * 4.5),
                             Math.sin(a) * (R + Math.sin(a * 7 + time * 1.6) * 4.5));
      g.globalAlpha = (0.75 + b01 * 0.25) * (alphaMul == null ? 1 : alphaMul);
      drawFxShapeFast(g, "leaf", 6.2, prof.accent, "#eafff3", a + Math.PI / 2 + Math.sin(time * 2 + i) * 0.4); g.restore();
    }
  } else if (prof.halo === "petal") { /* sakura: petal ring */
    for (i = 0; i < 12; i++) {
      a = i / 12 * 6.2832 + time * 0.3;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R);
      g.globalAlpha = (0.6 + 0.4 * Math.sin(time * 2.4 + i * 1.4)) * (alphaMul == null ? 1 : alphaMul);
      drawFxShapeFast(g, "petal", i % 2 ? 6.4 : 8.6, i % 2 ? prof.accent : "#ffd3e8", "#ffffff", a + Math.PI / 2); g.restore();
    }
  } else if (prof.halo === "ripple") { /* abyss: expanding water ripples */
    g.strokeStyle = prof.accent; g.lineWidth = 1.8;
    for (i = 0; i < 3; i++) {
      var rt = (time * 0.42 + i / 3) % 1;
      g.globalAlpha = (1 - rt) * 0.75 * (alphaMul == null ? 1 : alphaMul);
      g.beginPath(); g.arc(0, 6, R * (0.55 + rt * 0.75), 0, 6.2832); g.stroke();
    }
    for (i = 0; i < 7; i++) { /* bioluminescent nodes on the ring */
      a = i / 7 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R);
      g.globalAlpha = (0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(time * 3.4 - i * 0.9), 2)) * (alphaMul == null ? 1 : alphaMul);
      g.globalCompositeOperation = "lighter";
      g.drawImage(glowCyan, -9, -9, 18, 18); g.restore();
    }
    for (i = 0; i < 9; i++) { a = i / 9 * 6.2832 + time * 0.18;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R + Math.sin(time * 2.2 + i * 2) * 2.5);
      g.globalAlpha = (0.9) * (alphaMul == null ? 1 : alphaMul);
      drawFxShapeFast(g, "bubble", i % 3 === 0 ? 6.4 : 4.2, prof.accent, "#ffffff", 0); g.restore(); }
  } else if (prof.halo === "molten") { /* solar: cracked lava ring + molten blobs */
    g.lineWidth = 3.4;
    for (i = 0; i < 9; i++) { var ma0 = i / 9 * 6.2832 + time * 0.14;
      g.globalAlpha = (0.8) * (alphaMul == null ? 1 : alphaMul);
      g.strokeStyle = i % 2 ? prof.flame[2] : prof.accent;
      g.beginPath(); g.arc(0, 0, R + Math.sin(i * 12.9) * 3, ma0 + 0.05, ma0 + 0.5); g.stroke(); }
    for (i = 0; i < 11; i++) {
      a = i / 11 * 6.2832 + time * 0.14;
      var drip = Math.max(0, Math.sin(time * 1.8 + i * 2.1)) * 7;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R + drip * 0.4);
      g.globalAlpha = (0.65 + 0.35 * Math.sin(time * 5 + i * 2)) * (alphaMul == null ? 1 : alphaMul);
      g.globalCompositeOperation = "lighter";
      drawFxShapeFast(g, "magma", 6.2 + b01 * 1.4, i % 2 ? prof.flame[2] : prof.accent, "#fff6e6", a); g.restore();
    }
  } else if (prof.halo === "ice") { /* frost: hexagon ring + ice shards */
    g.globalAlpha = (0.7) * (alphaMul == null ? 1 : alphaMul);
    g.strokeStyle = prof.accent; g.lineWidth = 1.8;
    g.beginPath();
    for (i = 0; i <= 6; i++) { a = time * 0.08 + i * Math.PI / 3;
      if (i === 0) g.moveTo(Math.cos(a) * R, Math.sin(a) * R);
      else g.lineTo(Math.cos(a) * R, Math.sin(a) * R); }
    g.stroke();
    g.rotate(time * 0.1);
    for (i = 0; i < 12; i++) {
      a = i / 12 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R); g.rotate(a + Math.PI / 2);
      g.globalAlpha = (0.5 + 0.5 * Math.abs(Math.sin(time * 2.6 + i * 1.9))) * (alphaMul == null ? 1 : alphaMul);
      drawFxShapeFast(g, "shard", 6.8 + (i % 3) * 1.4, "#c9f2ff", "#ffffff", 0); g.restore();
    }
  }
  g.restore();
}
/* ===== reactor core: soft breathing glow only, no emblem glyph ===== */
function drawClassCore(g, prof, form, b01) {
  var ffC = formFx(form);
  var cs = Math.min(56, (26 + form * 2.2) * (0.88 + b01 * 0.26) * (0.62 + ffC.glow * 0.26));
  g.save();
  g.globalCompositeOperation = "lighter";
  g.globalAlpha *= Math.min(0.34, 0.08 + (0.35 + b01 * 0.65) * 0.11 * ffC.glow);
  g.drawImage(coreGlowSprite(prof.core), -cs / 2, 2 - cs / 2, cs, cs);
  var hs = 11 + b01 * 5 + Math.min(7, form);
  g.globalAlpha *= 0.75;
  g.drawImage(glowCream, -hs / 2, 2 - hs / 2, hs, hs);
  g.restore();
}
/* ===== ambient signature field around the airframe (behind the parts) ===== */
function drawClassAmbient(g, prof, form) {
  var kind = prof.kind;
  var ffA = formFx(form);
  var N = Math.round(ffA.ambient * qFx()); /* signature motes, tier-scaled */
  g.save();
  for (var i = 0; i < N; i++) {
    var h1 = Math.sin(i * 127.1) * 43758.5453; h1 -= Math.floor(h1);
    var h2 = Math.sin(i * 311.7) * 12543.123; h2 -= Math.floor(h2);
    var speed = kind === "wind" ? 0.85 : kind === "ember" ? 0.55 : kind === "bubble" ? 0.3
              : kind === "pressure" ? 0.5 : 0.16 + h2 * 0.12;
    var cyc = (time * speed * (0.7 + h2 * 0.6) + h1) % 1;
    var spread = form >= 10 ? 1.16 : form >= 9 ? 1.07 : 1;
    var x, y, size = (3.0 + h2 * 3.6) * (0.72 + ffA.glow * 0.26), rot = time * (0.6 + h2 * 1.6) * (i % 2 ? 1 : -1) + h1 * 6.28;
    var alpha = Math.sin(cyc * Math.PI);
    if (kind === "prism") { /* sparkles orbiting the ship */
      var oa = time * (0.5 + h2 * 0.4) + h1 * 6.2832;
      x = Math.cos(oa) * (44 + h2 * 30) * spread; y = Math.sin(oa) * (28 + h2 * 22) * spread - 2;
      alpha = 0.35 + 0.65 * Math.abs(Math.sin(time * 3 + i * 1.7));
    } else if (kind === "bubble" || kind === "ember") { /* rising */
      x = (h1 * 2 - 1) * 66 * spread + Math.sin(time * 2.4 + i * 2.1) * 7;
      y = (72 - cyc * 148) * spread;
    } else if (kind === "magma") { /* dripping down with gravity curve */
      x = (h1 * 2 - 1) * 58 * spread;
      y = (-30 + cyc * cyc * 112) * spread;
    } else if (kind === "wind") { /* streaks streaming past the wings */
      x = (h1 < 0.5 ? -1 : 1) * (36 + h2 * 38) * spread;
      y = (-76 + cyc * 156) * spread;
      rot = 0; size = 6 + h2 * 5;
    } else if (kind === "pressure") { /* shock ellipses pulsing off the tail */
      x = (h1 * 2 - 1) * 30 * spread; y = (40 + cyc * 42) * spread; size = (4.5 + cyc * 6) * spread;
    } else if (kind === "arc") { /* stock arc ticks blinking on the wings */
      x = (i % 2 ? 1 : -1) * (20 + h1 * 40) * spread; y = (-32 + h2 * 60) * spread;
      alpha = Math.max(0, Math.sin(time * 7 + i * 2.39)) * 0.95;
      size = 4.4 + h2 * 3;
    } else { /* feather / petal / snow / leaf drifting down */
      x = (h1 * 2 - 1) * 68 * spread + Math.sin(time * 1.5 + i * 1.9) * 9;
      y = (-74 + cyc * 152) * spread;
    }
    g.save(); g.translate(x, y);
    g.globalAlpha = Math.min(0.85, alpha * (0.42 + ffA.glow * 0.2));
    if (kind === "ember" || kind === "magma" || kind === "prism" || kind === "arc")
      g.globalCompositeOperation = "lighter";
    drawFxShapeFast(g, kind, size, prof.accent, prof.flame[0], rot);
    g.restore();
  }
  g.restore();
}
/* ===== front signature: each class replaces arcs with its own language ===== */
function drawClassSignature(g, prof, form, wingW, bank) {
  var kind = prof.kind, b01 = breath01();
  g.save(); g.lineCap = "round"; g.lineJoin = "round";
  if (kind === "arc") { /* stock: cyan energy flow core -> wingtips */
    g.strokeStyle = prof.accent; g.lineWidth = form >= 6 ? 1.9 : 1.3;
    g.globalAlpha = 0.2 + b01 * 0.45;
    g.setLineDash([7, 6]); g.lineDashOffset = -time * 64;
    [-1, 1].forEach(function (dir) {
      g.beginPath(); g.moveTo(0, 2);
      g.quadraticCurveTo(dir * 26, -2, dir * (wingW * 0.94), -6 - Math.sin(breathPhase) * 3);
      g.stroke();
    });
    g.setLineDash([]);
  } else if (kind === "ember") { /* crimson: flame whips along the wings + tip fire */
    g.globalCompositeOperation = "lighter";
    [-1, 1].forEach(function (dir) {
      for (var wi = 0; wi < 2; wi++) {
        g.strokeStyle = wi ? "#ffb03a" : "#f24d1c";
        g.lineWidth = wi ? 1.6 : 2.6;
        g.globalAlpha = 0.5 + b01 * 0.4;
        g.beginPath(); g.moveTo(0, 4 + wi * 7);
        for (var si = 1; si <= 5; si++) {
          var tt = si / 5;
          g.lineTo(dir * (wingW * 0.98) * tt,
                   2 + wi * 8 - tt * 10 + Math.sin(time * 13 - tt * 7 + dir * 2 + wi * 2) * 4.5 * tt);
        }
        g.stroke();
      }
      g.save(); g.translate(dir * (wingW * 1.0), -4);
      g.globalAlpha = 0.8;
      drawFxShapeFast(g, "ember", 5.5 + b01 * 2.2, "#ff7a3d", "#fff6e6", dir * 1.25 + Math.sin(time * 15) * 0.2);
      g.restore();
    });
  } else if (kind === "feather") { /* pearl: vertical light pillar through the core */
    g.globalCompositeOperation = "lighter";
    var pw = 7 + b01 * 3.5;
    g.globalAlpha = 0.35 + b01 * 0.4;
    g.drawImage(pillarSprite("255,233,189"), -pw, -82, pw * 2, 152);
    g.globalAlpha = 1;
    g.strokeStyle = "rgba(255,244,214,0.75)"; g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(0, -78); g.lineTo(0, 66); g.stroke();
  } else if (kind === "leaf") { /* emerald: vine tendrils curling to the tips */
    [-1, 1].forEach(function (dir) {
      g.strokeStyle = prof.accent; g.lineWidth = 2;
      g.globalAlpha = 0.55 + b01 * 0.4;
      g.beginPath(); g.moveTo(0, 6);
      g.quadraticCurveTo(dir * wingW * 0.5, 14 + Math.sin(time * 2 + dir) * 3,
                         dir * (wingW * 0.94), -2);
      g.stroke();
      var cx2 = dir * (wingW * 0.98), cy2 = -4;
      g.beginPath();
      for (var ci = 0; ci <= 22; ci++) {
        var ct = ci / 22, ca = ct * 7.5 + time * 1.4 * dir, cr = 11 * (1 - ct * 0.72);
        var px = cx2 + Math.cos(ca) * cr * dir, py = cy2 + Math.sin(ca) * cr * 0.8;
        if (ci === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.stroke();
      for (var li = 1; li <= 3; li++) {
        g.save(); g.translate(dir * (wingW * 0.94) * li / 3.4, 8 - li * 3.4);
        g.globalAlpha = 0.9;
        drawFxShapeFast(g, "leaf", 5.4, prof.accent, "#eafff3", dir * 0.9 + Math.sin(time * 2.4 + li * 2) * 0.35);
        g.restore();
      }
    });
  } else if (kind === "petal") { /* sakura: dotted petal swirl */
    g.strokeStyle = prof.accent; g.lineWidth = 2.2;
    g.setLineDash([0.1, 7]); g.lineDashOffset = -time * 34;
    g.globalAlpha = 0.55 + b01 * 0.4;
    [-1, 1].forEach(function (dir) {
      g.beginPath(); g.moveTo(0, 4);
      g.quadraticCurveTo(dir * wingW * 0.55, -16, dir * (wingW * 1.0), 4);
      g.stroke();
    });
    g.setLineDash([]);
  } else if (kind === "bubble") { /* abyss: ripple from core + sequential wing lights */
    g.strokeStyle = prof.accent; g.lineWidth = 1.6;
    for (var ri = 0; ri < 2; ri++) {
      var rt2 = (time * 0.55 + ri * 0.5) % 1;
      g.globalAlpha = (1 - rt2) * 0.65;
      g.beginPath(); g.arc(0, 4, 13 + rt2 * 42, 0, 6.2832); g.stroke();
    }
    [-1, 1].forEach(function (dir) {
      for (var di = 0; di < 5; di++) {
        var dx = dir * (14 + wingW * 0.19 * di), dy = 8 - di * 3.2;
        g.save(); g.translate(dx, dy);
        g.globalAlpha = 0.2 + 0.8 * Math.pow(0.5 + 0.5 * Math.sin(time * 4.4 - di * 1.05 - (dir > 0 ? 0 : 2.6)), 2);
        g.globalCompositeOperation = "lighter";
        g.drawImage(glowCyan, -8, -8, 16, 16); g.restore();
      }
    });
  } else if (kind === "magma") { /* solar: heat-shimmer bands over the wings */
    g.globalCompositeOperation = "lighter";
    for (var hi = 0; hi < 3; hi++) {
      g.strokeStyle = hi === 1 ? "rgba(255,214,150,0.8)" : "rgba(255,150,70,0.65)";
      g.lineWidth = 1.7;
      g.globalAlpha = 0.3 + b01 * 0.45;
      g.beginPath();
      for (var hx = -58; hx <= 58; hx += 6) {
        var hy = -16 - hi * 11 + Math.sin(hx * 0.14 + time * 9 + hi * 2.2) * 3.4
               + Math.abs(hx) * 0.06;
        if (hx === -58) g.moveTo(hx, hy); else g.lineTo(hx, hy);
      }
      g.stroke();
    }
  } else if (kind === "snow") { /* frost: crystals growing at the tips + mist */
    [-1, 1].forEach(function (dir) {
      g.save(); g.translate(dir * (wingW * 1.0), -4);
      g.globalAlpha = 0.75 + b01 * 0.25;
      drawFxShapeFast(g, "snow", 6.5 + b01 * 2.5, "#dff6ff", "#ffffff", time * 0.6 * dir);
      g.restore();
      g.save(); g.translate(dir * wingW * 0.55, 20);
      g.globalAlpha = 0.16 + b01 * 0.12; g.fillStyle = "#c9f2ff";
      g.beginPath(); g.ellipse(0, 0, 25, 8, 0, 0, 6.2832); g.fill(); g.restore();
    });
  } else if (kind === "wind") { /* t1: streamlines hugging the wings */
    g.strokeStyle = prof.accent; g.lineWidth = 1.6;
    g.setLineDash([13, 9]); g.lineDashOffset = -time * 150;
    [-1, 1].forEach(function (dir) {
      for (var wi2 = 0; wi2 < 2; wi2++) {
        g.globalAlpha = 0.35 + b01 * 0.4 - wi2 * 0.14;
        g.beginPath(); g.moveTo(dir * 8, -34 - wi2 * 12);
        g.quadraticCurveTo(dir * (wingW * 0.75), -12 - wi2 * 10, dir * (wingW * 1.04), 22 + wi2 * 9);
        g.stroke();
      }
    });
    g.setLineDash([]);
  } else if (kind === "pressure") { /* t2: shock arcs off nose and pods */
    g.strokeStyle = prof.accent; g.lineWidth = 2.2;
    for (var pi2 = 0; pi2 < 3; pi2++) {
      var pt2 = (time * 0.9 + pi2 / 3) % 1;
      g.globalAlpha = (1 - pt2) * 0.7;
      g.beginPath(); g.ellipse(0, -44 - pt2 * 26, 12 + pt2 * 40, 6 + pt2 * 17, 0, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    }
  } else if (kind === "prism") { /* t3: tilted gold orbit + sparkles */
    g.save(); g.rotate(-0.32 + Math.sin(time * 0.7) * 0.05); g.scale(1, 0.42);
    g.strokeStyle = prof.accent; g.lineWidth = 1.5;
    g.globalAlpha = 0.45 + b01 * 0.4;
    g.setLineDash([16, 8]); g.lineDashOffset = -time * 52;
    g.beginPath(); g.arc(0, 0, 62, 0, 6.2832); g.stroke(); g.setLineDash([]);
    g.restore();
  }
  g.restore();
}
/* ===== form 9 crown domain / form 10 ultimate domain =====
   9: a formed domain ring of orbiting class shapes + rays (clearly beyond 8).
   10: full domain field — double counter-rotating rings, radial aura,
   shape storm, vertical light shaft; unmistakably a different tier. */
function drawDomain(g, prof, form, b01) {
  if (form < 9) return;
  var ult = form >= 10;
  var R = ult ? 80 + b01 * 4 : 68 + b01 * 3;
  var i, a;
  g.save(); g.translate(0, -2);
  g.globalCompositeOperation = "lighter";
  g.strokeStyle = prof.accent; g.fillStyle = prof.accent;
  g.lineCap = "round"; g.lineJoin = "round";
  if (prof.halo === "segment") { /* stock: segmented tech ring + diamond nodes + ticks */
    g.save(); g.rotate(time * 0.3);
    g.lineWidth = ult ? 3.4 : 2.8;
    for (i = 0; i < 6; i++) {
      g.globalAlpha = 0.75;
      g.beginPath(); g.arc(0, 0, R, i * 1.047 + 0.1, i * 1.047 + 0.82); g.stroke();
      a = i * 1.047;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R); g.rotate(a);
      g.globalAlpha = 0.95; g.fillStyle = "#bdf1ff";
      g.beginPath(); g.moveTo(0, -6); g.lineTo(4, 0); g.lineTo(0, 6); g.lineTo(-4, 0);
      g.closePath(); g.fill(); g.restore(); g.fillStyle = prof.accent;
    }
    g.restore();
    g.save(); g.rotate(-time * 0.55); g.lineWidth = 1.3; g.globalAlpha = 0.55;
    g.setLineDash([4, 8]); g.beginPath(); g.arc(0, 0, R * 0.84, 0, 6.2832); g.stroke();
    g.setLineDash([]);
    for (i = 0; i < 12; i++) { a = i / 12 * 6.2832;
      g.beginPath();
      g.moveTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9);
      g.lineTo(Math.cos(a) * R * 0.97, Math.sin(a) * R * 0.97); g.stroke(); }
    g.restore();
  } else if (prof.halo === "chevron") { /* t1: fast chevron ring + speed arcs, no circle */
    g.save(); g.rotate(time * 1.35); g.lineWidth = 2.6;
    for (i = 0; i < 12; i++) { a = i / 12 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R * 0.9); g.rotate(a + Math.PI / 2);
      g.globalAlpha = 0.45 + 0.5 * Math.abs(Math.sin(time * 4 + i * 1.3));
      g.beginPath(); g.moveTo(-8, 5); g.lineTo(0, -5); g.lineTo(8, 5); g.stroke(); g.restore(); }
    g.restore();
    g.lineWidth = 1.6;
    for (i = 0; i < 3; i++) { g.globalAlpha = 0.4;
      g.beginPath(); g.ellipse(0, 0, R * (0.8 + i * 0.13), R * (0.72 + i * 0.12), 0,
        time * 2 + i * 2.1, time * 2 + i * 2.1 + 1.5); g.stroke(); }
  } else if (prof.halo === "armor") { /* t2: trapezoid armor plates + hex ring + rivets */
    g.save(); g.rotate(time * 0.14);
    for (i = 0; i < 8; i++) { a = i / 8 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R * 0.92); g.rotate(a + Math.PI / 2);
      g.globalAlpha = 0.9; g.fillStyle = "#232e3c"; g.strokeStyle = prof.accent; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(-10.5, -4.4); g.lineTo(10.5, -4.4); g.lineTo(7.5, 4.4); g.lineTo(-7.5, 4.4);
      g.closePath(); g.fill(); g.stroke();
      g.fillStyle = prof.accent; g.fillRect(-2, -5, 4, 10);
      g.fillStyle = "#ffe9bd";
      [-8, 8].forEach(function (rx) { g.beginPath(); g.arc(rx, 0, 1.7, 0, 6.2832); g.fill(); });
      g.restore(); }
    g.restore();
    g.globalAlpha = 0.5; g.lineWidth = 1.6; g.strokeStyle = prof.accent;
    g.beginPath();
    for (i = 0; i <= 6; i++) { a = time * -0.1 + i * Math.PI / 3;
      var hx = Math.cos(a) * R * 0.82, hy = Math.sin(a) * R * 0.76;
      if (i === 0) g.moveTo(hx, hy); else g.lineTo(hx, hy); }
    g.stroke();
  } else if (prof.halo === "orbit") { /* t3: two tilted orbits crossing + prism satellites */
    [-0.42, 0.42].forEach(function (tilt, oi) {
      g.save(); g.rotate(tilt + Math.sin(time * 0.6 + oi * 3) * 0.05); g.scale(1, 0.44);
      g.globalAlpha = 0.65; g.lineWidth = 1.8;
      g.setLineDash([18, 9]); g.lineDashOffset = -time * (oi ? -58 : 58);
      g.beginPath(); g.arc(0, 0, R * 1.08, 0, 6.2832); g.stroke(); g.setLineDash([]);
      g.restore();
      for (i = 0; i < 3; i++) { a = time * (oi ? -0.85 : 0.85) + i * 2.09 + oi;
        var ox = Math.cos(a) * R * 1.08, oy = Math.sin(a) * R * 1.08 * 0.44;
        var ca = Math.cos(tilt), sa2 = Math.sin(tilt);
        g.save(); g.translate(ox * ca - oy * sa2, ox * sa2 + oy * ca);
        g.globalAlpha = 0.95;
        drawFxShapeFast(g, "prism", ult ? 7 : 6, prof.accent, "#ffffff", time * 2.4 + i);
        g.restore(); }
    });
  } else if (prof.halo === "flame") { /* crimson: crown of flame tongues, no ring stroke */
    var tongues = ult ? 18 : 14;
    for (i = 0; i < tongues; i++) { a = i / tongues * 6.2832 + Math.sin(time * 2 + i) * 0.025;
      var fl2 = (ult ? 11 : 9.5) + 2.6 * Math.sin(time * 11 + i * 2.3) + b01 * 2;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R * 0.9); g.rotate(a + Math.PI / 2);
      g.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(time * 7 + i * 1.7));
      drawFxShapeFast(g, "ember", fl2, i % 2 ? prof.flame[2] : prof.accent, "#fff6e6", 0);
      g.restore(); }
    if (ult) for (i = 0; i < 10; i++) { a = -time * 0.7 + i / 10 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R * 0.78, Math.sin(a) * R * 0.7); g.rotate(a + Math.PI / 2);
      g.globalAlpha = 0.75;
      drawFxShapeFast(g, "ember", 6.5, "#ffb03a", "#fff6e6", 0); g.restore(); }
  } else if (prof.halo === "saint") { /* pearl: double ring + rays + tangent light feathers */
    g.globalAlpha = 0.8; g.lineWidth = 2.4;
    g.beginPath(); g.arc(0, 0, R, 0, 6.2832); g.stroke();
    g.globalAlpha = 0.5; g.lineWidth = 1.2;
    g.beginPath(); g.arc(0, 0, R * 0.87, 0, 6.2832); g.stroke();
    if (ult) { g.globalAlpha = 0.35;
      g.beginPath(); g.arc(0, 0, R * 1.1, 0, 6.2832); g.stroke(); }
    g.lineWidth = 2;
    for (i = 0; i < 12; i++) { a = i / 12 * 6.2832 + time * 0.1;
      var rl2 = 7 + 5 * (0.5 + 0.5 * Math.sin(time * 2 + i * 1.3));
      g.globalAlpha = 0.75; g.beginPath();
      g.moveTo(Math.cos(a) * (R + 4), Math.sin(a) * (R + 4));
      g.lineTo(Math.cos(a) * (R + 4 + rl2), Math.sin(a) * (R + 4 + rl2)); g.stroke(); }
    for (i = 0; i < 8; i++) { a = time * 0.32 + i / 8 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R * 0.94, Math.sin(a) * R * 0.94);
      g.globalAlpha = 0.9;
      drawFxShapeFast(g, "feather", ult ? 9 : 7.5, "#ffe9bd", "#ffffff", a + Math.PI / 2 + 0.5);
      g.restore(); }
  } else if (prof.halo === "vine") { /* emerald: braided double vine + leaves + buds */
    for (var vi = 0; vi < 2; vi++) {
      g.globalAlpha = vi ? 0.55 : 0.85; g.lineWidth = vi ? 1.8 : 2.8;
      g.beginPath();
      for (i = 0; i <= 72; i++) { a = i / 72 * 6.2832;
        var vr3 = R + Math.sin(a * 7 + time * 1.6 + vi * Math.PI) * 6;
        var vx2 = Math.cos(a) * vr3, vy2 = Math.sin(a) * vr3 * 0.92;
        if (i === 0) g.moveTo(vx2, vy2); else g.lineTo(vx2, vy2); }
      g.closePath(); g.stroke(); }
    for (i = 0; i < 10; i++) { a = i / 10 * 6.2832 + time * 0.2;
      var lr = R + Math.sin(a * 7 + time * 1.6) * 6;
      g.save(); g.translate(Math.cos(a) * lr, Math.sin(a) * lr * 0.92);
      g.globalAlpha = 0.95;
      drawFxShapeFast(g, "leaf", ult ? 8 : 6.8, prof.accent, "#eafff3",
                  a + Math.PI / 2 + Math.sin(time * 2 + i) * 0.4);
      g.restore();
      g.globalAlpha = 0.8; g.fillStyle = "#d8ffe9";
      g.beginPath(); g.arc(Math.cos(a + 0.31) * R * 0.9, Math.sin(a + 0.31) * R * 0.83, 2.2, 0, 6.2832); g.fill();
      g.fillStyle = prof.accent; }
  } else if (prof.halo === "petal") { /* sakura: big petal ring + dotted swirl, no solid ring */
    var petals = ult ? 14 : 12;
    for (i = 0; i < petals; i++) { a = time * 0.28 + i / petals * 6.2832;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R * 0.9);
      g.globalAlpha = 0.65 + 0.35 * Math.sin(time * 2.4 + i * 1.4);
      drawFxShapeFast(g, "petal", (i % 2 ? 8 : 11) * (ult ? 1.15 : 1),
                  i % 2 ? prof.accent : "#ffd3e8", "#ffffff", a + Math.PI / 2);
      g.restore(); }
    g.globalAlpha = 0.6; g.lineWidth = 2.6;
    g.setLineDash([0.1, 9]); g.lineDashOffset = -time * 40;
    g.beginPath(); g.ellipse(0, 0, R * 0.84, R * 0.76, 0, 0, 6.2832); g.stroke();
    g.setLineDash([]);
    if (ult) for (i = 0; i < 8; i++) { a = -time * 0.5 + i / 8 * 6.2832;
      g.save(); g.translate(Math.cos(a) * R * 0.68, Math.sin(a) * R * 0.62);
      g.globalAlpha = 0.85;
      drawFxShapeFast(g, "petal", 7, "#ffb8d9", "#ffffff", a - Math.PI / 2); g.restore(); }
  } else if (prof.halo === "ripple") { /* abyss: expanding ripples + bubble ring */
    g.lineWidth = 2.2;
    for (i = 0; i < 3; i++) { var rt3 = (time * 0.4 + i / 3) % 1;
      g.globalAlpha = (1 - rt3) * 0.8;
      g.beginPath(); g.ellipse(0, 8, R * (0.5 + rt3 * 0.75), R * (0.44 + rt3 * 0.66), 0, 0, 6.2832); g.stroke(); }
    for (i = 0; i < 10; i++) { a = i / 10 * 6.2832 + time * 0.16;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R * 0.9 + Math.sin(time * 2.2 + i * 2) * 3);
      g.globalAlpha = 0.9;
      drawFxShapeFast(g, "bubble", (i % 3 === 0 ? 7.5 : 4.8) * (ult ? 1.2 : 1), prof.accent, "#ffffff", 0);
      g.restore(); }
  } else if (prof.halo === "molten") { /* solar: cracked lava ring + magma blobs + drips */
    g.lineWidth = ult ? 4.6 : 3.8;
    for (i = 0; i < 9; i++) { var a0 = i / 9 * 6.2832 + time * 0.12;
      var jr = R + Math.sin(i * 12.9) * 4;
      g.globalAlpha = 0.85; g.strokeStyle = i % 2 ? prof.flame[2] : prof.accent;
      g.beginPath(); g.arc(0, 0, jr, a0 + 0.05, a0 + 0.52); g.stroke();
      g.globalAlpha = 0.95; g.strokeStyle = "#fff6e6"; g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(Math.cos(a0 + 0.28) * (jr - 7), Math.sin(a0 + 0.28) * (jr - 7) * 0.92);
      g.lineTo(Math.cos(a0 + 0.36) * (jr + 6), Math.sin(a0 + 0.36) * (jr + 6) * 0.92);
      g.stroke(); g.lineWidth = ult ? 4.6 : 3.8; }
    for (i = 0; i < 9; i++) { a = i / 9 * 6.2832 + time * 0.12 + 0.6;
      var drip2 = Math.max(0, Math.sin(time * 1.8 + i * 2.1)) * 9;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R * 0.92 + drip2);
      g.globalAlpha = 0.95;
      drawFxShapeFast(g, "magma", (ult ? 8 : 6.8), i % 2 ? prof.flame[2] : prof.accent, "#fff6e6", a);
      g.restore(); }
  } else if (prof.halo === "ice") { /* frost: hexagon ring + outward prism shards + snowflakes */
    g.globalAlpha = 0.75; g.lineWidth = 2.2;
    for (var hi2 = 0; hi2 < 2; hi2++) {
      var hr = R * (hi2 ? 0.84 : 1), hrot = time * (hi2 ? -0.12 : 0.08);
      g.beginPath();
      for (i = 0; i <= 6; i++) { a = hrot + i * Math.PI / 3;
        var hx2 = Math.cos(a) * hr, hy2 = Math.sin(a) * hr * 0.92;
        if (i === 0) g.moveTo(hx2, hy2); else g.lineTo(hx2, hy2); }
      g.stroke(); }
    for (i = 0; i < 12; i++) { a = i / 12 * 6.2832 + time * 0.08;
      g.save(); g.translate(Math.cos(a) * R, Math.sin(a) * R * 0.92); g.rotate(a + Math.PI / 2);
      g.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(time * 2.6 + i * 1.9));
      drawFxShapeFast(g, "shard", 8 + (i % 3) * 1.6, "#c9f2ff", "#ffffff", 0); g.restore(); }
    for (i = 0; i < 6; i++) { a = time * 0.08 + i * Math.PI / 3;
      g.save(); g.translate(Math.cos(a) * R * 0.84, Math.sin(a) * R * 0.77);
      g.globalAlpha = 0.9;
      drawFxShapeFast(g, "snow", ult ? 7 : 5.6, "#dff6ff", "#ffffff", time * 0.5 + i); g.restore(); }
  }
  g.restore();
}
/* cohesive airframe: the whole-plane sprite is the skeleton (each class and
   each stock form owns a different airframe), components tuck tight against
   it with connector struts so the silhouette reads as ONE aircraft.
   Motion: sliced wing flex on the body, small independent bob/tilt on pods,
   blades and drones, breathing glow, procedural tail flames. */
function baseSpriteKey(form) {
  if (selectedSkin === "stock") return "form" + clamp(form, 1, 10);
  if (selectedSkin[0] === "t") return "playerT" + selectedSkin[1];
  return "skin-" + selectedSkin;
}
function baseSprite(form) {
  var k = baseSpriteKey(form);
  return SPR[k] || SPR_RAW[k] || SPR.form1 || SPR.playerT1 || null;
}
var ghostCache = {};
function ghostSprite(form) {
  var k = baseSpriteKey(form) + "|" + fxProfile().accent;
  if (ghostCache[k]) return ghostCache[k];
  var raw = SPR_RAW[baseSpriteKey(form)];
  if (!raw) return null;
  var c = makeVariant(raw, null, fxProfile().accent);
  ghostCache[k] = c;
  return c;
}
function drawSlicedG(g, img, w, h, amp, phase, bank) {
  var slices = [12, 9, 6][QLEVEL], sw = img.width / slices, dw = w / slices;
  for (var i = 0; i < slices; i++) {
    var u = (i + 0.5) / slices * 2 - 1;
    var flex = Math.sin(phase - Math.abs(u) * 1.2) * amp * Math.pow(Math.abs(u), 1.7);
    var tilt = -(bank || 0) * u * 5;
    g.drawImage(img, i * sw, 0, sw + 1, img.height,
                -w / 2 + i * dw, -h / 2 + flex + tilt, dw + 1, h);
  }
}
/* ===== evolution wing ornaments: NO shared sprite. Each aircraft grows a
   different wing decoration at forms 2 / 5 / 8 (fan of class geometry):
   stock angular tech blades / t1 slim swept fins / t2 armor plates /
   t3 faceted crystal fins / crimson flame tongues / pearl feather fan /
   emerald leaf fan + vine / sakura petal fan / abyss membrane fins /
   solar jagged lava rock / frost ice prism fan. ===== */
var _evoGrads = {};
function evoGrad(g, kind, wid, stops) {
  var k = kind + "|" + Math.round(wid / 4);
  if (_evoGrads[k]) return _evoGrads[k];
  var gr = g.createLinearGradient(0, -wid, 0, wid);
  gr.addColorStop(0, stops[0]); gr.addColorStop(0.5, stops[1]); gr.addColorStop(1, stops[2]);
  _evoGrads[k] = gr;
  return gr;
}
function drawEvoWing(g, prof, dir, rootX, rootY, len, layer, flap, alpha) {
  var kind = prof.kind;
  var fan = 3 + layer; /* 3 -> 4 -> 5 elements per layer */
  var spread = kind === "feather" || kind === "petal" || kind === "leaf" ? 0.34
             : kind === "pressure" ? 0.16 : 0.27;
  g.save();
  g.translate(dir * rootX, rootY);
  g.rotate(-dir * flap);
  g.scale(dir, 1);
  if (alpha != null) g.globalAlpha *= alpha;
  /* root mount: class-shaped hub where the fan bolts to the wing */
  g.save(); g.globalAlpha *= 0.95;
  drawFxShapeFast(g, kind, 5.2, prof.accent, "#ffffff", dir > 0 ? 0.6 : -0.6);
  g.restore();
  for (var i = fan - 1; i >= 0; i--) {
    var t = fan === 1 ? 0 : i / (fan - 1) - 0.5; /* -0.5..0.5 across the fan */
    var ang = t * spread * 2 - 0.1;
    var el = len * (1 - Math.abs(t) * 0.34) * (kind === "wind" ? 1.14 : 1);
    var wid = el * (kind === "wind" ? 0.1 : kind === "pressure" ? 0.24 : 0.2);
    g.save();
    g.rotate(ang + Math.sin(time * 2.2 + i * 1.4 + layer) * 0.018);
    g.globalAlpha *= 0.82 + 0.18 * (1 - Math.abs(t) * 2);
    if (kind === "ember" || kind === "feather" || kind === "leaf" ||
        kind === "petal" || kind === "snow") {
      /* organic fan: stretched class shapes, layered back to front */
      var shape = kind === "snow" ? "shard" : kind;
      var col = kind === "ember" ? (i % 2 ? prof.flame[2] : prof.accent)
              : kind === "feather" ? (i % 2 ? "#ffe9bd" : "#fff6e6")
              : kind === "petal" ? (i % 2 ? prof.accent : "#ffd3e8")
              : kind === "snow" ? "#c9f2ff" : prof.accent;
      if (kind === "ember") g.globalCompositeOperation = "lighter";
      g.save(); g.translate(el * 0.46, 0); g.rotate(Math.PI / 2);
      g.scale(kind === "petal" ? 0.52 : 0.4, 1);
      drawFxShape(g, shape, el * 0.46, col, "#ffffff", 0);
      g.restore();
      if (kind === "leaf") { /* vine stem along the fan */
        g.strokeStyle = prof.accent; g.lineWidth = 1.6; g.globalAlpha *= 0.8;
        g.beginPath(); g.moveTo(0, 0);
        g.quadraticCurveTo(el * 0.5, -wid * 0.7, el * 0.94, 0); g.stroke(); }
    } else if (kind === "bubble") {
      /* translucent membrane fin with ribs + tip bubble */
      g.fillStyle = "rgba(77,216,255,0.3)"; g.strokeStyle = prof.accent; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(0, 0);
      g.quadraticCurveTo(el * 0.45, -wid * 1.7, el, -wid * 0.3);
      g.quadraticCurveTo(el * 0.6, wid * 0.9, 0, wid * 0.7);
      g.closePath(); g.fill(); g.stroke();
      g.globalAlpha *= 0.75; g.lineWidth = 1.1;
      for (var ri = 1; ri <= 3; ri++) {
        g.beginPath(); g.moveTo(2, 0);
        g.quadraticCurveTo(el * 0.4, -wid * (1.2 - ri * 0.3), el * (0.55 + ri * 0.15), -wid * 0.2 + ri * wid * 0.22);
        g.stroke(); }
      g.save(); g.translate(el * 0.96, -wid * 0.4);
      drawFxShapeFast(g, "bubble", 4.4, prof.accent, "#ffffff", 0); g.restore();
    } else if (kind === "magma") {
      /* jagged lava-rock plate with glowing cracks */
      var grad2 = evoGrad(g, "magma", wid, ["#4a3428", "#2a1c16", "#160d0a"]);
      g.fillStyle = grad2; g.strokeStyle = prof.flame[2]; g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(0, -wid * 0.5);
      g.lineTo(el * 0.34, -wid); g.lineTo(el * 0.62, -wid * 0.45);
      g.lineTo(el, 0); g.lineTo(el * 0.66, wid * 0.55);
      g.lineTo(el * 0.3, wid * 0.8); g.lineTo(0, wid * 0.5);
      g.closePath(); g.fill(); g.stroke();
      g.globalCompositeOperation = "lighter";
      g.strokeStyle = "#ffb03a"; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(el * 0.12, -wid * 0.2);
      g.lineTo(el * 0.4, wid * 0.15); g.lineTo(el * 0.68, -wid * 0.1); g.lineTo(el * 0.92, wid * 0.05);
      g.stroke();
      g.strokeStyle = "#fff6e6"; g.lineWidth = 0.8; g.stroke();
    } else {
      /* machined fin: stock blade / t1 slim fin / t2 armor plate / t3 crystal */
      var grad3 = evoGrad(g, kind, wid,
        kind === "prism" ? ["#fff3d8", "#c9a86a", "#6a5326"]
        : kind === "pressure" ? ["#4a4238", "#2c2620", "#171310"]
        : ["#33506b", "#1a2c3f", "#0a1622"]);
      g.fillStyle = grad3; g.strokeStyle = prof.accent; g.lineWidth = 1.4;
      g.beginPath();
      if (kind === "pressure") { /* chunky trapezoid plate */
        g.moveTo(0, -wid); g.lineTo(el * 0.72, -wid * 0.78); g.lineTo(el, 0);
        g.lineTo(el * 0.72, wid * 0.78); g.lineTo(0, wid);
      } else if (kind === "wind") { /* long swept-back slim fin */
        g.moveTo(0, -wid * 0.6);
        g.quadraticCurveTo(el * 0.55, -wid * 1.5, el, wid * 0.9);
        g.quadraticCurveTo(el * 0.5, wid * 0.5, 0, wid * 0.7);
      } else if (kind === "prism") { /* faceted crystal fin */
        g.moveTo(0, -wid * 0.7); g.lineTo(el * 0.45, -wid); g.lineTo(el, 0);
        g.lineTo(el * 0.45, wid); g.lineTo(0, wid * 0.7);
      } else { /* stock angular tech blade with notch */
        g.moveTo(0, -wid * 0.8); g.lineTo(el * 0.55, -wid * 0.55);
        g.lineTo(el * 0.72, -wid * 0.95); g.lineTo(el, 0);
        g.lineTo(el * 0.6, wid * 0.6); g.lineTo(0, wid * 0.8);
      }
      g.closePath(); g.fill(); g.stroke();
      /* facet / panel lines + class node */
      g.globalAlpha *= 0.8; g.lineWidth = 1;
      g.strokeStyle = "rgba(255,255,255,0.65)";
      g.beginPath(); g.moveTo(el * 0.08, -wid * 0.35); g.lineTo(el * 0.88, -wid * 0.05); g.stroke();
      if (kind === "prism") {
        g.beginPath(); g.moveTo(el * 0.45, -wid); g.lineTo(el * 0.45, wid);
        g.moveTo(el * 0.45, 0); g.lineTo(el, 0); g.stroke(); }
      if (kind === "pressure") {
        g.fillStyle = "#ffe9bd";
        [0.22, 0.55].forEach(function (fx) {
          g.beginPath(); g.arc(el * fx, 0, 1.8, 0, 6.2832); g.fill(); });
        g.fillStyle = prof.accent; g.fillRect(el * 0.34, -wid * 0.8, 3.4, wid * 1.6); }
      if (kind === "arc") {
        g.save(); g.translate(el * 0.8, 0); g.rotate(Math.PI / 4);
        g.fillStyle = "#bdf1ff"; g.fillRect(-3, -3, 6, 6); g.restore(); }
      if (kind === "wind") {
        g.strokeStyle = prof.accent; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(el * 0.2, wid * 0.9);
        g.quadraticCurveTo(el * 0.6, wid * 0.4, el * 0.96, wid * 1.15); g.stroke(); }
    }
    g.restore();
  }
  g.restore();
}
function drawShipRig(g, cx, cy, scale, form, opts) {
  opts = opts || {};
  var bank = opts.bank || 0, recoil = opts.recoil || 0;
  var tint = classTrait().tint, prof = fxProfile();
  var b01 = breath01(), breath = Math.sin(breathPhase);
  var level = opts.menu ? (form >= 8 ? 3 : form >= 4 ? 2 : 1) : nitroLevel();
  var lean = opts.menu ? Math.sin(time * 0.9) * 0.18 : clamp(-player.vx * 0.0013, -0.42, 0.42);
  var ffR = formFx(form);
  var img = baseSprite(form);
  var bodyW = (90 + form * 1.7) * (prof.shape.wingW * 0.35 + 0.65);
  var bodyH = img ? bodyW * img.height / img.width : bodyW;
  var flapPhase = breathPhase * prof.flap.speed;

  /* tail nozzles sit inside the body silhouette, flames lick past the tail */
  var nozzleXs = form <= 3 ? [-11, 11] : form <= 8 ? [-20, -7, 7, 20] : [-22, -8, 8, 22];
  var nozzles = nozzleXs.map(function (nx, i) {
    return { x: nx, y: bodyH * 0.43, seed: i * 1.37 + 0.4, s: Math.abs(nx) > 15 ? 0.78 : 1 };
  });
  if (form >= 9) [-1, 1].forEach(function (dir, i) {
    nozzles.push({ x: dir * bodyW * 0.4, y: bodyH * 0.3, seed: 8.2 + i * 2.1, s: 0.55 });
  });
  var dronePos = [];
  if (form >= 7) [-1, 1].forEach(function (dir, i) {
    var da = rigAsm(opts, form, 7);
    /* escort motion is class-owned: wind darts, feather floats, petal orbits,
       bubble bobs, ember jitters, snow hangs still, magma heaves slow... */
    var ph = breathPhase + i * 3.14, dx = 0, dy = Math.sin(ph) * 1.8;
    if (prof.kind === "wind") { dx = Math.sin(time * 5.2 + i * 3) * 3.4; dy = Math.sin(time * 6.4 + i * 3) * 1.4; }
    else if (prof.kind === "feather") { dy = Math.sin(time * 1.1 + i * 3.14) * 4.2; dx = Math.sin(time * 0.7 + i) * 1.6; }
    else if (prof.kind === "petal") { dx = Math.cos(time * 2.4 + i * 3.14) * 3.6; dy = Math.sin(time * 2.4 + i * 3.14) * 3.2; }
    else if (prof.kind === "bubble") { dy = Math.sin(time * 1.7 + i * 3.14) * 3.4; dx = Math.sin(time * 1.2 + i * 2) * 2.4; }
    else if (prof.kind === "ember") { dx = Math.sin(time * 13 + i * 7) * 1.1; dy = Math.sin(time * 11 + i * 5) * 1.6; }
    else if (prof.kind === "snow") { dy = Math.sin(time * 0.8 + i * 3.14) * 0.8; }
    else if (prof.kind === "magma" || prof.kind === "pressure") { dy = Math.sin(time * 1.3 + i * 3.14) * 1.1; }
    else if (prof.kind === "leaf") { dx = Math.sin(time * 1.5 + i * 3.14) * 2.8; dy = Math.sin(time * 1.9 + i * 3.14) * 2.2; }
    else if (prof.kind === "prism") { dx = Math.cos(time * 1.8 + i * 3.14) * 3; dy = Math.sin(time * 1.8 + i * 3.14) * 2; }
    dronePos.push({ dir: dir, i: i, a: da,
      x: dir * (bodyW * 0.57) * da.spread + dx,
      y: 2 + dy });
  });
  dronePos.forEach(function (d) {
    nozzles.push({ x: d.x, y: d.y + 17, seed: 12.4 + d.i * 2.7, s: 0.5 });
  });
  if (opts.record) rigNozzles = nozzles.map(function (n) {
    return { x: cx + n.x * scale, y: cy + n.y * scale, s: n.s };
  });

  g.save();
  g.translate(cx, cy);
  g.rotate(bank * 0.5 + Math.sin(time * 1.9) * 0.008);
  g.scale(scale, scale);
  if (opts.alpha != null) g.globalAlpha *= opts.alpha;

  if (!opts.menu) { /* tight contact shadow under the airframe */
    g.save(); g.globalAlpha *= 0.32;
    g.fillStyle = "#01060d";
    g.beginPath(); g.ellipse(6, bodyH * 0.52, bodyW * 0.52, 11, 0, 0, 6.2832); g.fill();
    g.restore();
  }

  /* restrained aura + tight domain ring behind the body */
  g.save(); g.globalCompositeOperation = "lighter";
  g.globalAlpha = Math.min(0.2, 0.05 + ffR.glow * 0.075) * (0.82 + b01 * 0.3);
  var auraS = bodyW * (1.05 + ffR.glow * 0.22);
  g.drawImage(coreGlowSprite(prof.core), -auraS / 2, -auraS / 2, auraS, auraS);
  g.restore();
  if (!opts.menu || form >= 9) drawDomain(g, prof, form, b01);
  if (form >= 4) {
    var ha = rigAsm(opts, form, 4);
    var hs = bodyW * 1.22 * (0.86 + ffR.halo * 0.14) * (1 + b01 * 0.02);
    drawClassHalo(g, prof, form, b01, hs, ha.alpha * (opts.menu ? 0.85 : 0.9));
  }
  if (!opts.menu) drawClassAmbient(g, prof, form);

  /* tail flames first: the body covers the flame roots */
  var flameLen = [27, 37, 47][level - 1] * (0.8 + ffR.flame * 0.2) + recoil * 5
               + (state === "playing" && player.overloadT > 0 ? 9 : 0);
  nozzles.forEach(function (n) {
    nitroTongue(g, n.x, n.y, flameLen * n.s, 6.3 * n.s * (0.85 + ffR.flame * 0.13), n.seed, level, prof, lean);
  });

  /* layered wing blades tucked under the main wing, roots buried in the body */
  function bladeLayer(unlock, rootX, rootY, w, baseFlap, alpha, layer) {
    if (form < unlock) return;
    var ba = rigAsm(opts, form, unlock);
    [-1, 1].forEach(function (dir, i) {
      var flap = baseFlap + Math.sin(flapPhase - 0.55 + i * 1.9) * 0.035 * prof.flap.amp - bank * dir * 0.16;
      drawEvoWing(g, prof, dir, rootX * ba.spread,
                  rootY + Math.sin(breathPhase + i * 3.14) * 1.1,
                  w * prof.shape.blade, layer, flap, alpha * ba.alpha);
    });
  }
  bladeLayer(8, bodyW * 0.2, -bodyH * 0.16, 40, 0.3, 0.92, 2);
  bladeLayer(5, bodyW * 0.24, bodyH * 0.24, 46, -0.26, 0.85, 1);
  bladeLayer(2, bodyW * 0.26, bodyH * 0.13, 44, 0.06, 0.97, 0);

  /* connector struts: pods and drones read as bolted-on, not floating */
  function strut(x1, y1, x2, y2, alpha) {
    g.save();
    g.strokeStyle = "rgba(" + prof.rgb + "," + alpha + ")";
    g.lineWidth = 2; g.lineCap = "round";
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
    g.fillStyle = prof.accent;
    g.beginPath(); g.arc(x2, y2, 2, 0, 6.2832); g.fill();
    g.restore();
  }
  if (form >= 3) [-1, 1].forEach(function (dir) {
    strut(dir * bodyW * 0.16, 2, dir * bodyW * 0.36, 6, 0.4);
  });
  if (form >= 6) [-1, 1].forEach(function (dir) {
    strut(dir * bodyW * 0.2, 12, dir * bodyW * 0.5, 16, 0.34);
  });
  dronePos.forEach(function (d) {
    strut(d.dir * bodyW * 0.44, 0, d.x - d.dir * 12, d.y + 4, 0.3);
  });

  /* the airframe itself: sliced wing flex, breathing, bank */
  if (img) {
    var sil = SPR[baseSpriteKey(form) + "Sil"];
    if (sil && !opts.menu) {
      g.save(); g.globalAlpha *= 0.3;
      g.drawImage(sil, -bodyW / 2 + 4, -bodyH / 2 + 7, bodyW, bodyH);
      g.restore();
    }
    g.save();
    g.translate(0, breath * 0.8 + recoil * 1.6);
    g.scale(1 + breath * 0.006, 1 - breath * 0.008);
    drawSlicedG(g, img, bodyW, bodyH, 1.5 * prof.flap.amp, flapPhase, bank);
    if (opts.flash > 0) {
      var fl = SPR[baseSpriteKey(form) + "Flash"];
      if (fl) { g.globalAlpha *= opts.flash; g.drawImage(fl, -bodyW / 2, -bodyH / 2, bodyW, bodyH); }
    }
    g.restore();
  } else {
    drawFallbackJet(0, 0, bodyW, 0, prof.accent);
  }

  /* cannon pods overlapping the wing, small bob, recoil kick */
  if (form >= 3) {
    var pa = rigAsm(opts, form, 3);
    [-1, 1].forEach(function (dir, i) {
      var pod = tintedSprite(dir < 0 ? "partPod1" : "partPod2", tint);
      if (!pod) return;
      var podAsp = { pressure: 1.3, wind: 0.78, feather: 0.86, magma: 1.18, bubble: 1.08 }[prof.kind] || 1;
      var pw = 16 * prof.shape.pod * podAsp, ph = pw * pod.height / pod.width / podAsp;
      g.save();
      g.translate(dir * bodyW * 0.37 * pa.spread,
                  4 + Math.sin(breathPhase - 0.6 + i * 3.14) * 1.2 + recoil * 3);
      g.rotate(dir * Math.sin(breathPhase - 0.5 + i * 3.14) * 0.025 + bank * 0.35);
      g.globalAlpha *= pa.alpha;
      g.drawImage(pod, -pw / 2, -ph / 2, pw, ph);
      g.save(); g.translate(0, -ph * 0.3); g.globalAlpha *= 0.95;
      drawFxShapeFast(g, prof.kind, 5.6, prof.accent, "#ffffff", Math.sin(time * 3 + i * 2) * 0.3);
      g.restore();
      if (recoil > 0.4) {
        g.globalAlpha *= recoil * 0.8;
        g.drawImage(glowCream, -9, -ph / 2 - 9, 18, 18);
      }
      g.restore();
    });
  }
  /* missile pods under the outer wing */
  if (form >= 6) {
    var ma = rigAsm(opts, form, 6);
    [-1, 1].forEach(function (dir, i) {
      var pod = tintedSprite(dir < 0 ? "partPod3" : "partPod4", tint);
      if (!pod) return;
      var pw = 18 * prof.shape.pod, ph = pw * pod.height / pod.width;
      g.save();
      g.translate(dir * bodyW * 0.51 * ma.spread,
                  15 + Math.sin(breathPhase - 1.1 + i * 2.4) * 1.3 + recoil * 1.8);
      g.rotate(-dir * 0.03 + bank * 0.3);
      g.globalAlpha *= ma.alpha;
      g.drawImage(pod, -pw / 2, -ph / 2, pw, ph);
      g.save(); g.translate(0, -ph * 0.34); g.globalAlpha *= 0.9;
      drawFxShapeFast(g, prof.kind, 4.6, prof.accent, "#ffffff", -Math.sin(time * 2.6 + i * 2) * 0.3);
      g.restore();
      g.restore();
    });
  }

  drawClassCore(g, prof, form, b01);

  /* escort drones close on the wingtips */
  var drones = tintedSprite("compDrones", tint);
  dronePos.forEach(function (d) {
    g.save(); g.translate(d.x, d.y);
    if (QLEVEL < 2) drawClassHalo(g, prof, form, b01, 42, 0.5 * d.a.alpha); /* mini class halo per escort */
    g.rotate(bank * 0.55 + Math.sin(breathPhase + d.i * 2) * 0.04);
    g.globalAlpha *= 0.98 * d.a.alpha;
    if (drones) {
      var dw = 28, dh = dw * 283 / 241, cw2 = drones.width * 241 / 640;
      if (d.dir < 0) g.drawImage(drones, 0, 0, cw2, drones.height, -dw / 2, -dh / 2, dw, dh);
      else g.drawImage(drones, drones.width * 399 / 640, 0, cw2, drones.height, -dw / 2, -dh / 2, dw, dh);
    } else drawFallbackJet(0, 0, 31, 0, prof.accent);
    g.restore();
  });

  /* orbiting ornaments (form 9+): shape, count, orbit path and speed are
     all class-owned — feathers drift wide and slow, chevrons race tight,
     magma blobs sink, bubbles bob, petals swirl... never the same diamond */
  if (form >= 9) {
    var ORB = {
      arc:      { n: [6, 8],   rx: 0.6,  ry: 0.42, sp: 1.25, size: 5.4, tilt: 0 },
      wind:     { n: [8, 11],  rx: 0.64, ry: 0.34, sp: 2.3,  size: 5.6, tilt: -0.14 },
      pressure: { n: [5, 6],   rx: 0.58, ry: 0.4,  sp: 0.55, size: 5, tilt: 0 },
      prism:    { n: [5, 7],   rx: 0.66, ry: 0.3,  sp: 0.95, size: 6.2, tilt: -0.34 },
      ember:    { n: [7, 10],  rx: 0.6,  ry: 0.44, sp: 1.5,  size: 6,   tilt: 0.08 },
      feather:  { n: [6, 8],   rx: 0.68, ry: 0.46, sp: 0.5,  size: 7.4, tilt: 0.12 },
      leaf:     { n: [6, 9],   rx: 0.62, ry: 0.44, sp: 0.8,  size: 6.4, tilt: -0.08 },
      petal:    { n: [8, 12],  rx: 0.64, ry: 0.42, sp: 1.15, size: 6.6, tilt: 0.18 },
      bubble:   { n: [7, 10],  rx: 0.6,  ry: 0.46, sp: 0.65, size: 5.8, tilt: 0 },
      magma:    { n: [6, 8],   rx: 0.58, ry: 0.4,  sp: 0.6,  size: 6.4, tilt: 0.05 },
      snow:     { n: [6, 9],   rx: 0.62, ry: 0.42, sp: 0.45, size: 6.6, tilt: -0.1 }
    }[prof.kind] || { n: [6, 8], rx: 0.6, ry: 0.42, sp: 1, size: 6, tilt: 0 };
    var orbCount = Math.max(4, Math.round(ORB.n[form >= 10 ? 1 : 0] * qFx()));
    for (var si = 0; si < orbCount; si++) {
      var sa = time * ORB.sp + si * (6.2832 / orbCount);
      var ox2 = Math.cos(sa) * (bodyW * ORB.rx + b01 * 3);
      var oy2 = Math.sin(sa) * (bodyH * ORB.ry + b01 * 2) - 2;
      if (prof.kind === "bubble") oy2 += Math.sin(time * 2.4 + si * 2.1) * 3;
      if (prof.kind === "magma") oy2 += Math.max(0, Math.sin(time * 1.8 + si * 2.1)) * 5;
      if (prof.kind === "feather" || prof.kind === "petal") oy2 += Math.sin(time * 1.6 + si * 1.7) * 2.6;
      var ct2 = Math.cos(ORB.tilt), st2 = Math.sin(ORB.tilt);
      var sx = ox2 * ct2 - oy2 * st2, sy = ox2 * st2 + oy2 * ct2;
      var osz = ORB.size * (prof.kind === "ember" ? 0.85 + 0.3 * Math.abs(Math.sin(time * 9 + si * 2.3)) : 1);
      g.save(); g.translate(sx, sy);
      g.globalAlpha *= 0.92;
      if (prof.kind === "ember" || prof.kind === "prism" || prof.kind === "arc")
        g.globalCompositeOperation = "lighter";
      drawFxShapeFast(g, prof.kind, osz, prof.accent, "#ffffff",
                  sa + Math.PI / 2 + (prof.kind === "snow" ? time * 0.6 : 0));
      g.restore();
    }
  }

  drawClassSignature(g, prof, form, bodyW / 2, bank);

  /* navigation lights at the wingtips */
  [[-bodyW * 0.49, -2, glowRed, 0], [bodyW * 0.49, -2, glowGreen, 2.1]].forEach(function (lt) {
    var la = 0.25 + 0.75 * Math.pow(Math.sin(breathPhase + lt[3]) * 0.5 + 0.5, 2);
    g.save(); g.globalAlpha *= la * 0.7;
    g.drawImage(lt[2], lt[0] - 6, lt[1] - 6, 12, 12);
    g.restore();
  });
  g.restore();
  return nozzles;
}
function drawPlayer() {
  var p = player;
  if (p.dead) return;
  var form = state === "menu" ? 1 : p.weapon;
  var hover = Math.sin(time * 2.6) * 1.1;
  var blinkOff = p.invuln > 0 && state === "playing" && Math.floor(time * 14) % 2 === 0;
  if (blinkOff) ctx.globalAlpha = 0.4;
  var squash = 1 + Math.sin(p.squash * Math.PI) * 0.04;
  var evoPop = p.evolveT > 0 ? 1 + Math.sin(clamp(p.evolveT / 1.15, 0, 1) * Math.PI) * 0.04 : 1;
  var scale = (0.98 + form * 0.012) * squash * evoPop;
  var flashA = p.evolveT > 0.75 ? (p.evolveT - 0.75) / 0.4 * 0.4 : 0;
  drawShipRig(ctx, p.x, p.y + hover + p.recoil * 1.6, scale, form,
              { bank: p.bank, recoil: p.recoil, assemble: true, record: true, flash: flashA });
  ctx.globalAlpha = 1;
  if (p.shield > 0) { /* tight shield ellipse hugging the hull */
    ctx.save(); ctx.translate(p.x, p.y + hover);
    ctx.strokeStyle = "rgba(127,231,255,0.75)"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(0, 0, 60, 54, 0, 0, 6.2832); ctx.stroke();
    if (p.shield > 1) {
      ctx.strokeStyle = "rgba(255,233,189,0.65)";
      ctx.beginPath(); ctx.ellipse(0, 0, 66, 60, 0, 0, 6.2832); ctx.stroke();
    }
    ctx.restore();
  }
  if (state === "playing" && !p.dead) { /* hitbox core marker */
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.drawImage(glowCyan, p.x - 9, p.y + hover - 9, 18, 18);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.arc(p.x, p.y + hover, 2.4, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(p.x, p.y + hover, 6.5, 0, 6.2832); ctx.stroke();
    ctx.restore();
  }
}
function drawArcs() {
  arcs.forEach(function (a) {
    var alpha = clamp(a.life / a.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = a.color; ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.globalAlpha = alpha * 0.5; ctx.lineWidth = 3;
    ctx.beginPath();
    a.pts.forEach(function (pt, i) { if (i === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]); });
    ctx.stroke();
    ctx.globalAlpha = alpha; ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  });
}
function drawBoss(e) {
  var def = e.def || BOSS_CATALOG[0];
  /* each boss grows its own decoration geometry, same language as the player
     classes: warship armor plates / spider-queen flame tongues / station
     bubbles+ripples / dragon leaves+vines / angel feathers+saint ring */
  var bossProf = {
    boss:  { kind: "pressure", halo: "armor",  accent: def.arc, flame: ["#fff6e6", "#ffb03a", "#f24d1c"] },
    boss2: { kind: "ember",    halo: "flame",  accent: def.arc, flame: ["#fff6e6", "#ff7a3d", "#d81c2e"] },
    boss3: { kind: "bubble",   halo: "ripple", accent: def.arc, flame: ["#ffffff", "#8ae8dd", "#12808c"] },
    boss4: { kind: "leaf",     halo: "vine",   accent: def.arc, flame: ["#ffffff", "#a8ffd8", "#1db87e"] },
    boss5: { kind: "feather",  halo: "saint",  accent: def.arc, flame: ["#ffffff", "#ffe9bd", "#e8c87a"] }
  }[def.key] || { kind: "pressure", halo: "armor", accent: def.arc, flame: ["#fff6e6", "#ffb03a", "#f24d1c"] };
  var form = e.form || 1;
  var img = SPR[def.key] || SPR_RAW[def.key];
  var w = Math.min(W * def.w * 0.9, 368) * (1 + Math.sin(time * 6.2832 / 3.6) * 0.01 + form * 0.005);
  var h = img ? w * img.height / img.width : w * 0.85;
  var jx = (form >= 9 ? rand(-1.6, 1.6) : 0) + (e.hitShake || 0) * rand(-2.6, 2.6);
  var jy = (form >= 9 ? rand(-1.2, 1.2) : 0) + (e.hitShake || 0) * rand(-2, 2);
  var sil = SPR[def.key + "Sil"];
  if (sil && QLEVEL < 2) drawSprite(sil, e.x + 11, e.y + 30, w * 0.97, 0, 0.3);
  if (form >= 10) { /* final-form red aura */
    ctx.globalAlpha = 0.24 + Math.sin(time * 5) * 0.08;
    ctx.drawImage(glowRed, e.x - w * 0.62, e.y - w * 0.62, w * 1.24, w * 1.24);
    ctx.globalAlpha = 1;
  }
  var coreCycle = [def.core, "orange", "cyan", "red", "green", "gold", "pink", "cyan", "red", "red"];
  var pulse = 0.45 + (Math.sin(time * 6.2832 / (form >= 8 ? 1.6 : 3.6)) * 0.5 + 0.5) * 0.55;
  ctx.globalAlpha = 0.4 * pulse;
  var gs = w * (0.27 + form * 0.01);
  ctx.drawImage(coreGlowSprite(coreCycle[form - 1]), e.x + jx - gs / 2, e.y + jy - gs / 2, gs, gs);
  ctx.globalAlpha = 1;
  if (img) {
    ctx.save(); ctx.translate(e.x + jx, e.y + jy); ctx.rotate(Math.sin(e.t * 0.7) * 0.02);
    drawSliced(img, w, h, 2.4, time * 6.2832 / 3.6, 0);
    ctx.restore();
  } else drawFallbackJet(e.x, e.y, w, Math.PI, def.arc);
  var flashImg = SPR[def.key + "Flash"];
  if (flashImg && (e.flash > 0 || form >= 4)) {
    var fa = Math.max(e.flash > 0 ? clamp(e.flash * 6, 0, 0.7) : 0, form >= 4 ? 0.05 + pulse * 0.07 : 0);
    drawSprite(flashImg, e.x + jx, e.y + jy, w, 0, fa);
  }
  ctx.save();
  ctx.translate(e.x + jx, e.y + jy);
  /* boss wing ornaments unfold with the form — geometry is boss-owned */
  if (form >= 2) {
    var bossLayer = form >= 8 ? 2 : form >= 5 ? 1 : 0;
    [-1, 1].forEach(function (dir, i) {
      var flap = 0.16 + Math.sin(time * 6.2832 / 3.6 - 0.5 + i * 1.9) * 0.1;
      drawEvoWing(ctx, bossProf, dir, w * 0.24, h * 0.04,
                  w * (0.2 + form * 0.014), bossLayer, flap, 0.9);
    });
  }
  /* rotating core: counter-rotating dashed rings + turning crystal */
  ctx.save();
  ctx.strokeStyle = def.arc; ctx.lineWidth = 2;
  ctx.globalAlpha = 0.55 + pulse * 0.35;
  ctx.setLineDash([14, 9]); ctx.lineDashOffset = -time * (30 + form * 8);
  ctx.beginPath(); ctx.arc(0, 0, w * 0.115, 0, 6.2832); ctx.stroke();
  ctx.setLineDash([8, 7]); ctx.lineDashOffset = time * (44 + form * 9);
  ctx.beginPath(); ctx.arc(0, 0, w * 0.155, 0, 6.2832); ctx.stroke();
  ctx.setLineDash([]);
  ctx.rotate(time * (0.5 + form * 0.09));
  var bcH = w * 0.075 * (0.9 + pulse * 0.25);
  ctx.globalAlpha = 0.95;
  drawFxShapeFast(ctx, bossProf.kind, bcH, def.arc, "#ffffff", 0); /* core glyph is boss-owned */
  ctx.restore();
  /* twin turrets track the player, barrels recoil on the fire beat */
  var aim = Math.atan2(player.y - e.y, player.x - e.x);
  if (e.turretA == null) e.turretA = aim;
  var da2 = aim - e.turretA;
  while (da2 > Math.PI) da2 -= 6.2832;
  while (da2 < -Math.PI) da2 += 6.2832;
  e.turretA += da2 * 0.06;
  [-1, 1].forEach(function (dir) {
    ctx.save();
    ctx.translate(dir * w * 0.3, h * 0.15 + Math.sin(time * 2.2 + dir) * 1.6);
    ctx.rotate(e.turretA);
    var kick = e.fireTimer < 0.22 ? (0.22 - e.fireTimer) * 26 : 0;
    ctx.fillStyle = "#232f3e"; ctx.strokeStyle = def.arc; ctx.lineWidth = 1.6;
    ctx.fillRect(4 - kick, -5, 30, 10); ctx.strokeRect(4 - kick, -5, 30, 10);
    ctx.fillStyle = "#39485c";
    ctx.fillRect(27 - kick, -7, 8, 14);
    if (kick > 2) { ctx.globalAlpha = 0.85; ctx.drawImage(glowOrange, 30 - kick, -15, 30, 30); ctx.globalAlpha = 1; }
    ctx.rotate(-e.turretA);
    if (!drawBoss._tg) {
      drawBoss._tg = ctx.createRadialGradient(-4, -5, 2, 0, 0, 19);
      drawBoss._tg.addColorStop(0, "#5a6d82"); drawBoss._tg.addColorStop(0.6, "#26313f"); drawBoss._tg.addColorStop(1, "#0c141f");
    }
    var tg = drawBoss._tg;
    ctx.fillStyle = tg; ctx.strokeStyle = def.arc; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(0, 0, 18, 0, 6.2832); ctx.fill(); ctx.stroke();
    ctx.fillStyle = def.arc;
    ctx.beginPath(); ctx.arc(0, 0, 4.5 + pulse * 1.6, 0, 6.2832); ctx.fill();
    ctx.restore();
  });
  if (form >= 3) { /* boss halo unfolds — armor/flame/ripple/vine/saint per boss */
    ctx.save(); ctx.scale(1, 0.82);
    drawClassHalo(ctx, bossProf, form, pulse, w * (0.92 + form * 0.012), 0.85);
    ctx.restore();
  }
  if (form >= 4) { /* glowing armor cracks */
    ctx.strokeStyle = "rgba(255,150,70," + (0.35 + pulse * 0.5) + ")";
    ctx.lineWidth = 1.8; ctx.lineCap = "round";
    for (var ci = 0; ci < 6; ci++) {
      var ca = ci * 1.05 + 0.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ca) * w * 0.06, Math.sin(ca) * h * 0.08);
      ctx.lineTo(Math.cos(ca + 0.24) * w * 0.2, Math.sin(ca + 0.24) * h * 0.24);
      ctx.lineTo(Math.cos(ca - 0.12) * w * 0.34, Math.sin(ca - 0.12) * h * 0.36);
      ctx.stroke();
    }
  }
  if (form >= 6) { /* hex energy shield */
    ctx.strokeStyle = def.arc; ctx.globalAlpha = 0.3 + pulse * 0.3;
    ctx.lineWidth = 1.6;
    hexPath(w * 0.5, time * 0.5); ctx.stroke(); ctx.globalAlpha = 1;
  }
  ctx.restore();
  if (form >= 4) { /* orbiting wing blades, more each form */
    var blades = Math.min(6, form - 1);
    for (var bi = 0; bi < blades; bi++) {
      var ba = time * (0.9 + form * 0.07) + bi * 6.2832 / blades;
      var bx = e.x + Math.cos(ba) * w * 0.52, by = e.y + Math.sin(ba) * h * 0.38;
      ctx.save(); ctx.translate(bx, by);
      ctx.globalAlpha = 0.55; ctx.drawImage(glowOrange, -15, -15, 30, 30); ctx.globalAlpha = 1;
      drawFxShapeFast(ctx, bossProf.kind, 11 + form * 0.5, def.arc, "#ffffff", ba + Math.PI / 2);
      ctx.restore();
    }
  }
}
function drawEnemy(e) {
  if (e.type === "boss") { drawBoss(e); return; }
  if (e.type === "orb") {
    var pulse = 0.8 + Math.sin(time * 10 + e.seed) * 0.2;
    ctx.globalAlpha = 0.8; ctx.drawImage(glowOrange, e.x - 26 * pulse, e.y - 26 * pulse, 52 * pulse, 52 * pulse);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff3df"; ctx.beginPath(); ctx.arc(e.x, e.y, 7, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = e.def ? e.def.arc : "#ffb03a"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(e.x, e.y, 12 + Math.sin(time * 6 + e.seed) * 2, 0, 6.2832); ctx.stroke();
    if (e.flash > 0) { ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.beginPath(); ctx.arc(e.x, e.y, 13, 0, 6.2832); ctx.fill(); }
    return;
  }
  var shX = (e.hitShake || 0) * rand(-3.2, 3.2), shY = (e.hitShake || 0) * rand(-2.4, 2.4);
  var w = ENEMY_W[e.type] || 68;
  var img = SPR[e.type];
  var h = img ? w * img.height / img.width : w * 1.02;
  if (SPR.enemySil && QLEVEL < 2) drawSprite(SPR.enemySil, e.x + 6, e.y + 17, w * 0.94, e.rot || 0, 0.26);
  /* engine glow at the tail (top of sprite: nose points down) */
  var flick = 0.8 + Math.sin(time * 22 + e.seed * 7) * 0.2;
  ctx.globalAlpha = 0.4 * flick;
  var gs = w * 0.34;
  ctx.drawImage(glowOrange, e.x - w * 0.16 - gs / 2, e.y - h * 0.42 - gs / 2, gs, gs);
  ctx.drawImage(glowOrange, e.x + w * 0.16 - gs / 2, e.y - h * 0.42 - gs / 2, gs, gs);
  ctx.globalAlpha = 1;
  var bob = 1 + Math.sin(time * 6.2832 / 2.8 + e.seed) * 0.012; /* enemy body breathing */
  if (img) {
    ctx.save(); ctx.translate(e.x + shX, e.y + shY); ctx.rotate(e.rot || 0);
    drawSliced(img, w * bob, h * bob, 1.7, time * 6.2832 / 2.8 + e.seed, 0);
    ctx.restore();
  } else drawFallbackJet(e.x + shX, e.y + shY, w, Math.PI + (e.rot || 0), "#ff8a3d");
  if (SPR.enemyFlash) {
    if (e.flash > 0) drawSprite(SPR.enemyFlash, e.x + shX, e.y + shY, w * bob, e.rot || 0,
               clamp(e.flash * 7, 0, 0.8));
  }
  if (QLEVEL < 2) [[-w * 0.44, 0], [w * 0.44, 2.4]].forEach(function (lt) {
    var la = 0.2 + 0.8 * Math.pow(Math.sin(time * 2.24 + e.seed + lt[1]) * 0.5 + 0.5, 2);
    ctx.globalAlpha = la * 0.8;
    ctx.drawImage(glowRed, e.x + lt[0] - 5, e.y + h * 0.16 - 5, 10, 10);
    ctx.globalAlpha = 1;
  });
  if (e.burnT > 0) {
    ctx.globalAlpha = 0.5 + Math.sin(time * 18 + e.seed) * 0.2;
    ctx.drawImage(glowOrange, e.x - w * 0.5, e.y - w * 0.5, w, w);
    ctx.globalAlpha = 1;
  }
  if (e.slowT > 0 && e.freezeT <= 0) { /* vine / frost drag ring */
    ctx.strokeStyle = e.slowKind === 2 ? "rgba(160,225,255,0.8)" : "rgba(110,255,190,0.8)";
    ctx.lineWidth = 2; ctx.setLineDash([7, 6]); ctx.lineDashOffset = time * 30;
    ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 9, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
  }
  if (e.freezeT > 0) { /* frozen solid */
    ctx.globalAlpha = 0.45; ctx.drawImage(glowCyan, e.x - w * 0.55, e.y - w * 0.55, w * 1.1, w * 1.1);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(205,245,255,0.95)"; ctx.lineWidth = 2.2;
    ctx.save(); ctx.translate(e.x, e.y); hexPath(e.r + 12, time * 0.4); ctx.stroke(); ctx.restore();
  }
  if (e.type === "heavy" && e.hp < e.maxHp) {
    var bw = 72, pct = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = "rgba(255,255,255,0.16)"; ctx.fillRect(e.x - bw / 2, e.y - h / 2 - 14, bw, 3);
    ctx.fillStyle = pct > 0.4 ? "#ffb03a" : "#ff5a3c";
    ctx.fillRect(e.x - bw / 2, e.y - h / 2 - 14, bw * pct, 3);
  }
}
function drawBullets() {
  var prof = fxProfile(), ff = formFx();
  var uBase = 4.3 * ff.bullet * (player.overloadT > 0 ? 1.14 : 1);
  ctx.save(); ctx.lineCap = "round";
  ctx.globalCompositeOperation = "lighter";
  /* ribbon trails: one path for every bullet, not two strokes each */
  ctx.strokeStyle = "rgba(" + prof.rgb + ",0.32)";
  ctx.lineWidth = uBase * 1.15;
  ctx.beginPath();
  bullets.forEach(function (b) {
    ctx.moveTo(b.x - b.vx * 0.05, b.y - b.vy * 0.05); ctx.lineTo(b.x, b.y);
  });
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = uBase * 0.42;
  ctx.beginPath();
  bullets.forEach(function (b) {
    ctx.moveTo(b.x - b.vx * 0.032, b.y - b.vy * 0.032); ctx.lineTo(b.x, b.y);
  });
  ctx.stroke();
  /* soft halos */
  ctx.globalAlpha = 0.5;
  var glow = coreGlowSprite(prof.core);
  bullets.forEach(function (b) {
    var gs = (b.big ? 5.4 : 4.3) * ff.bullet * 4.6;
    ctx.drawImage(glow, b.x - gs / 2, b.y - gs / 2, gs, gs);
  });
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  bullets.forEach(function (b) {
    var u = (b.big ? 5.4 : 4.3) * ff.bullet * (player.overloadT > 0 ? 1.14 : 1);
    ctx.save(); ctx.translate(b.x, b.y);
    var spin = (b.shape === "petal" || b.shape === "seed" || b.shape === "prism" || b.shape === "magma")
      ? b.seed + time * 6 : Math.atan2(b.vx, -b.vy);
    drawFxShapeFast(ctx, b.shape, u, prof.flame[1], "#ffffff", spin);
    ctx.rotate(Math.atan2(b.vx, -b.vy));
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath(); ctx.ellipse(0, -u * 0.3, u * 0.2, u * 0.66, 0, 0, 6.2832); ctx.fill();
    ctx.restore();
  });
  ctx.restore();
  /* enemy bullets: halos in one additive pass */
  ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.4;
  ebullets.forEach(function (b) {
    var pulse = 1 + Math.sin(b.t) * 0.14;
    ctx.drawImage(glowRed, b.x - 15 * pulse, b.y - 15 * pulse, 30 * pulse, 30 * pulse);
  });
  ctx.restore();
  ebullets.forEach(function (b) {
    var pulse = 1 + Math.sin(b.t) * 0.14;
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(Math.atan2(b.vy, b.vx) + Math.PI / 2);
    var bc = b.col || ENEMY_BULLET_COL;
    ctx.fillStyle = bc[1];
    ctx.beginPath();
    ctx.moveTo(0, -10 * pulse);
    ctx.quadraticCurveTo(4.4 * pulse, -2, 3 * pulse, 11);
    ctx.lineTo(-3 * pulse, 11);
    ctx.quadraticCurveTo(-4.4 * pulse, -2, 0, -10 * pulse);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath(); ctx.ellipse(0, -3.6, 1.6, 4.2, 0, 0, 6.2832); ctx.fill();
    ctx.restore();
  });
  missiles.forEach(function (m) {
    ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.45;
    ctx.drawImage(glowCyan, m.x - 12, m.y - 12, 24, 24); ctx.restore();
    ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(Math.atan2(m.vy, m.vx) + Math.PI / 2);
    drawFlame(0, 10, 18, 0, 3.4, "enemy");
    ctx.fillStyle = "#c7d6e2"; ctx.strokeStyle = "#22384a"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(4.6, -4); ctx.lineTo(4.6, 8); ctx.lineTo(-4.6, 8); ctx.lineTo(-4.6, -4);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#57e6ff"; ctx.fillRect(-4.6, -5, 9.2, 2.6);
    [-1, 1].forEach(function (dir) {
      ctx.fillStyle = "#3d4c5c"; ctx.beginPath();
      ctx.moveTo(dir * 4, 2); ctx.lineTo(dir * 10.5, 11); ctx.lineTo(dir * 4, 10); ctx.closePath(); ctx.fill();
    });
    ctx.restore();
  });
}
function hexPath(r, rot) {
  ctx.beginPath();
  for (var i = 0; i < 6; i++) {
    var a = rot + i * Math.PI / 3;
    var x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
function drawPowerups() {
  powerups.forEach(function (pu) {
    var info = POWER_KINDS[pu.kind];
    var s = easeOutBack(clamp(pu.pop, 0, 1)) * (1 + Math.sin(pu.t * 2.2) * 0.05);
    ctx.globalAlpha = 0.4; ctx.drawImage(glowGold, pu.x - 25, pu.y - 25, 50, 50); ctx.globalAlpha = 1;
    ctx.save(); ctx.translate(pu.x, pu.y + Math.sin(pu.t * 1.8) * 3); ctx.scale(s, s);
    /* rotating hairline hex rings */
    ctx.strokeStyle = "rgba(255,201,77,0.85)"; ctx.lineWidth = 1.2;
    hexPath(18, time * 1.6); ctx.stroke();
    ctx.strokeStyle = "rgba(255,201,77,0.32)";
    hexPath(21.5, -time * 1.1); ctx.stroke();
    /* dark machined chip */
    if (!drawPowerups._g) {
      drawPowerups._g = ctx.createLinearGradient(-14, -16, 14, 16);
      drawPowerups._g.addColorStop(0, "#2a3a4a"); drawPowerups._g.addColorStop(0.5, "#101c28"); drawPowerups._g.addColorStop(1, "#060d16");
    }
    var g = drawPowerups._g;
    ctx.fillStyle = g; ctx.strokeStyle = "rgba(200,225,245,0.55)"; ctx.lineWidth = 1.2;
    hexPath(14.5, Math.PI / 6); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.5)"; ctx.lineWidth = 1.1; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-8, -9); ctx.lineTo(1, -11.5); ctx.stroke();
    ctx.fillStyle = "#eaf7ff"; ctx.font = "600 13px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(info.label, 0, 1);
    ctx.restore();
  });
}
var _pillarCache = {};
function pillarSprite(rgb) {
  if (_pillarCache[rgb]) return _pillarCache[rgb];
  var c = document.createElement("canvas"); c.width = 64; c.height = 256;
  var g = c.getContext("2d");
  var gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, "rgba(" + rgb + ",0)");
  gr.addColorStop(0.55, "rgba(" + rgb + ",0.5)");
  gr.addColorStop(0.72, "rgba(255,255,255,0.75)");
  gr.addColorStop(1, "rgba(" + rgb + ",0)");
  g.fillStyle = gr;
  g.beginPath(); /* tapered column, narrow at top */
  g.moveTo(32 - 9.6, 0); g.lineTo(32 + 9.6, 0); g.lineTo(64, 256); g.lineTo(0, 256);
  g.closePath(); g.fill();
  /* feather the side edges */
  g.globalCompositeOperation = "destination-in";
  var side = g.createLinearGradient(0, 0, 64, 0);
  side.addColorStop(0, "rgba(0,0,0,0)"); side.addColorStop(0.3, "rgba(0,0,0,1)");
  side.addColorStop(0.7, "rgba(0,0,0,1)"); side.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = side; g.fillRect(0, 0, 64, 256);
  _pillarCache[rgb] = c;
  return c;
}
function drawParticles() {
  particles.forEach(function (pt) {
    var a = clamp(pt.life / pt.maxLife, 0, 1);
    var fade = a * a * (3 - 2 * a); /* smoothstep alpha curve */
    if (pt.type === "glow") {
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = fade * 0.85;
      var sz = pt.size * (1.7 - a * 0.7);
      ctx.drawImage(pt.sprite, pt.x - sz / 2, pt.y - sz / 2, sz, sz);
      ctx.restore();
    } else if (pt.type === "core") { /* white-hot flash core, expands as it fades */
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = fade;
      ctx.drawImage(glowCream, pt.x - pt.size * (1.6 - a * 0.6), pt.y - pt.size * (1.6 - a * 0.6),
                    pt.size * 2 * (1.6 - a * 0.6), pt.size * 2 * (1.6 - a * 0.6));
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size * 0.42 * (0.5 + (1 - a)), 0, 6.2832); ctx.fill();
      ctx.restore();
    } else if (pt.type === "fireball") { /* expanding fire shell with lit rim */
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      var fr = pt.size * (1.85 - a * 0.85);
      ctx.globalAlpha = fade * 0.8;
      ctx.drawImage(pt.sprite, pt.x - fr, pt.y - fr, fr * 2, fr * 2);
      ctx.globalAlpha = fade * 0.55; ctx.strokeStyle = pt.color; ctx.lineWidth = 2.4 * a + 0.6;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, fr * 0.72, 0, 6.2832); ctx.stroke();
      ctx.restore();
    } else if (pt.type === "pillar") { /* vertical light pillar (evolution / bomb) */
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      var pw2 = pt.size * (0.55 + (1 - a) * 1.5);
      ctx.globalAlpha = fade;
      ctx.drawImage(pillarSprite(pt.color), pt.x - pw2, pt.y - 300, pw2 * 2, 430);
      ctx.restore();
    } else if (pt.type === "casing") { /* tumbling shell casing / energy shard */
      ctx.save(); ctx.translate(pt.x, pt.y); ctx.rotate(pt.rot);
      ctx.globalAlpha = a; ctx.fillStyle = "#e8c87a";
      ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, pt.size / 2);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillRect(-pt.size / 2, -pt.size / 4, pt.size, 1);
      ctx.restore(); ctx.globalAlpha = 1;
    } else if (pt.type === "smoke") {
      ctx.globalAlpha = a * 0.34;
      var sms = pt.size * (2.1 - a * 0.9);
      ctx.drawImage(smokeTinted(pt.color), pt.x - sms, pt.y - sms, sms * 2, sms * 2);
      ctx.globalAlpha = 1;
    } else if (pt.type === "debris") {
      ctx.save(); ctx.translate(pt.x, pt.y); ctx.rotate(pt.rot);
      ctx.globalAlpha = a; ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.moveTo(-pt.size / 2, pt.size / 3); ctx.lineTo(0, -pt.size / 2);
      ctx.lineTo(pt.size / 2, pt.size / 4); ctx.lineTo(pt.size * 0.12, pt.size / 2);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(255,205,150," + (a * 0.7) + ")"; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.restore(); ctx.globalAlpha = 1;
    } else if (pt.type === "fx") { /* signature shaped particle */
      var grow = 0.55 + 0.45 * Math.sin(Math.min(1, (1 - a) * 1.6) * Math.PI * 0.5);
      ctx.save(); ctx.translate(pt.x, pt.y);
      if (pt.shape === "ember" || pt.shape === "magma" || pt.shape === "prism" ||
          pt.shape === "arc" || pt.shape === "orb" || pt.shape === "fireball" || pt.shape === "pressure")
        ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = Math.min(1, fade * 1.35);
      drawFxShapeFast(ctx, pt.shape, pt.size * grow, pt.color, pt.color2, pt.rot);
      ctx.restore();
    } else { /* spark: velocity streak, additive */
      ctx.save(); ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = fade; ctx.strokeStyle = pt.color; ctx.lineCap = "round";
      ctx.lineWidth = Math.max(0.7, pt.size * a);
      ctx.beginPath();
      ctx.moveTo(pt.x - pt.vx * 0.035, pt.y - pt.vy * 0.035);
      ctx.lineTo(pt.x, pt.y); ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(pt.x, pt.y, Math.max(0.6, pt.size * a * 0.45), 0, 6.2832); ctx.fill();
      ctx.restore();
    }
  });
  rings.forEach(function (r) {
    if (r.delay > 0) return;
    var a = clamp(r.life / r.maxLife, 0, 1);
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.translate(r.x, r.y); ctx.lineCap = "round"; ctx.lineJoin = "round";
    var R2 = r.r, i2, a2;
    ctx.strokeStyle = "rgba(" + r.color + "," + (a * 0.3) + ")";
    ctx.lineWidth = Math.max(1.5, r.width * a * 2.6);
    ctx.beginPath(); ctx.arc(0, 0, R2 * 0.97, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = "rgba(" + r.color + "," + (a * 0.95) + ")";
    ctx.fillStyle = "rgba(" + r.color + "," + (a * 0.95) + ")";
    ctx.lineWidth = Math.max(1, r.width * a);
    if (!r.style) { /* explosions keep the plain shockwave */
      ctx.beginPath(); ctx.arc(0, 0, R2, 0, 6.2832); ctx.stroke();
    } else if (r.style === "segment") {
      ctx.save(); ctx.rotate(time * 0.6);
      for (i2 = 0; i2 < 6; i2++) {
        ctx.beginPath(); ctx.arc(0, 0, R2, i2 * 1.047 + 0.1, i2 * 1.047 + 0.82); ctx.stroke();
        a2 = i2 * 1.047;
        ctx.save(); ctx.translate(Math.cos(a2) * R2, Math.sin(a2) * R2); ctx.rotate(a2);
        ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4, 0); ctx.lineTo(0, 6); ctx.lineTo(-4, 0);
        ctx.closePath(); ctx.fill(); ctx.restore(); }
      ctx.restore();
    } else if (r.style === "chevron") {
      ctx.save(); ctx.rotate(time * 1.6);
      for (i2 = 0; i2 < 12; i2++) { a2 = i2 / 12 * 6.2832;
        ctx.save(); ctx.translate(Math.cos(a2) * R2, Math.sin(a2) * R2); ctx.rotate(a2 + Math.PI / 2);
        ctx.beginPath(); ctx.moveTo(-8, 5); ctx.lineTo(0, -5); ctx.lineTo(8, 5); ctx.stroke(); ctx.restore(); }
      ctx.restore();
    } else if (r.style === "armor") {
      ctx.save(); ctx.rotate(time * 0.3);
      for (i2 = 0; i2 < 8; i2++) { a2 = i2 / 8 * 6.2832;
        ctx.save(); ctx.translate(Math.cos(a2) * R2, Math.sin(a2) * R2); ctx.rotate(a2 + Math.PI / 2);
        ctx.strokeRect(-13, -5, 26, 10); ctx.fillRect(-2, -5, 4, 10); ctx.restore(); }
      ctx.restore();
    } else if (r.style === "orbit") {
      [-0.42, 0.42].forEach(function (tilt) {
        ctx.save(); ctx.rotate(tilt); ctx.scale(1, 0.44);
        ctx.setLineDash([18, 9]); ctx.lineDashOffset = -time * 70;
        ctx.beginPath(); ctx.arc(0, 0, R2, 0, 6.2832); ctx.stroke(); ctx.setLineDash([]);
        ctx.restore(); });
      for (i2 = 0; i2 < 5; i2++) { a2 = time * 1.4 + i2 / 5 * 6.2832;
        ctx.save(); ctx.translate(Math.cos(a2) * R2, Math.sin(a2) * R2 * 0.62);
        ctx.globalAlpha = a;
        drawFxShapeFast(ctx, "prism", 6.5, r.accent, "#ffffff", time * 2.4 + i2); ctx.restore(); }
    } else if (r.style === "flame" || r.style === "petal" || r.style === "saint" ||
               r.style === "vine" || r.style === "ripple" || r.style === "molten" || r.style === "ice") {
      if (r.style === "saint") {
        ctx.beginPath(); ctx.arc(0, 0, R2, 0, 6.2832); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, R2 * 0.87, 0, 6.2832); ctx.stroke();
        for (i2 = 0; i2 < 12; i2++) { a2 = i2 / 12 * 6.2832 + time * 0.2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a2) * (R2 + 3), Math.sin(a2) * (R2 + 3));
          ctx.lineTo(Math.cos(a2) * (R2 + 13), Math.sin(a2) * (R2 + 13)); ctx.stroke(); }
      } else if (r.style === "vine") {
        ctx.beginPath();
        for (i2 = 0; i2 <= 40; i2++) { a2 = i2 / 40 * 6.2832;
          var vr4 = R2 + Math.sin(a2 * 7 + time * 2) * Math.min(9, R2 * 0.06);
          if (i2 === 0) ctx.moveTo(Math.cos(a2) * vr4, Math.sin(a2) * vr4);
          else ctx.lineTo(Math.cos(a2) * vr4, Math.sin(a2) * vr4); }
        ctx.closePath(); ctx.stroke();
      } else if (r.style === "ripple") {
        for (i2 = 0; i2 < 3; i2++) {
          ctx.beginPath(); ctx.ellipse(0, 6, R2 * (1 - i2 * 0.16), R2 * (0.9 - i2 * 0.15), 0, 0, 6.2832); ctx.stroke(); }
      } else if (r.style === "molten") {
        for (i2 = 0; i2 < 9; i2++) { var ma1 = i2 / 9 * 6.2832 + time * 0.25;
          ctx.beginPath(); ctx.arc(0, 0, R2 + Math.sin(i2 * 12.9) * 4, ma1 + 0.05, ma1 + 0.52); ctx.stroke(); }
      } else if (r.style === "ice") {
        ctx.beginPath();
        for (i2 = 0; i2 <= 6; i2++) { a2 = time * 0.15 + i2 * Math.PI / 3;
          if (i2 === 0) ctx.moveTo(Math.cos(a2) * R2, Math.sin(a2) * R2);
          else ctx.lineTo(Math.cos(a2) * R2, Math.sin(a2) * R2); }
        ctx.stroke();
      }
      var glyphN = Math.max(5, Math.round((r.style === "flame" ? 14 : r.style === "petal" ? 12 : 9) * qFx()));
      for (i2 = 0; i2 < glyphN; i2++) { a2 = time * 0.5 + i2 / glyphN * 6.2832;
        ctx.save(); ctx.translate(Math.cos(a2) * R2, Math.sin(a2) * R2);
        ctx.globalAlpha = a;
        drawFxShapeFast(ctx, r.kind, r.style === "flame" ? 8.5 : 7, r.accent, "#ffffff", a2 + Math.PI / 2);
        ctx.restore(); }
    } else {
      ctx.beginPath(); ctx.arc(0, 0, R2, 0, 6.2832); ctx.stroke();
    }
    ctx.restore();
  });
  floaters.forEach(function (f) {
    var a = clamp(f.life / f.maxLife, 0, 1);
    var scale = 1 + (1 - a) * 0.1 + Math.max(0, a - 0.82) * 1.4;
    ctx.save(); ctx.translate(f.x, f.y); ctx.scale(scale, scale);
    ctx.globalAlpha = Math.min(1, a * 1.6);
    ctx.font = "600 " + f.size + "px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 3.5; ctx.strokeStyle = "rgba(2,8,16,0.85)";
    ctx.strokeText(f.txt, 0, 0); ctx.fillStyle = f.color; ctx.fillText(f.txt, 0, 0);
    ctx.restore(); ctx.globalAlpha = 1;
  });
  dmgNums.forEach(function (d) { /* floating damage numbers, crits pop gold */
    var a = clamp(d.life / d.maxLife, 0, 1);
    var pop = 1 + Math.max(0, a - 0.78) * (d.crit ? 2.6 : 1.5);
    ctx.save(); ctx.translate(d.x, d.y); ctx.scale(pop, pop);
    ctx.globalAlpha = Math.min(1, a * 1.8);
    ctx.font = "700 " + (d.crit ? 16 : 12) + "px ui-monospace, Consolas, monospace";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    if (QLEVEL < 2 || d.crit) {
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(2,8,16,0.85)";
      ctx.strokeText(d.txt, 0, 0);
    }
    ctx.fillStyle = d.crit ? "#ffd98a" : "#eef6ff";
    ctx.fillText(d.txt, 0, 0);
    ctx.restore(); ctx.globalAlpha = 1;
  });
}
var previewCanvasEl = document.getElementById("previewCanvas");
var previewCtx = previewCanvasEl ? previewCanvasEl.getContext("2d") : null;
var previewRectCache = null, previewFrameParity = 0;
function drawPreviewRig() {
  if (!previewCtx || state !== "menu") return;
  if (QLEVEL >= 1 && (++previewFrameParity & 1)) return; /* 30fps menu rig */
  if (!previewRectCache) previewRectCache = previewCanvasEl.getBoundingClientRect();
  var r = previewRectCache;
  if (r.width < 10) return;
  var dpr = Math.min(1.5, window.devicePixelRatio || 1);
  var cw = Math.round(r.width * dpr), ch = Math.round(r.height * dpr);
  if (previewCanvasEl.width !== cw || previewCanvasEl.height !== ch) {
    previewCanvasEl.width = cw; previewCanvasEl.height = ch;
  }
  previewCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  previewCtx.clearRect(0, 0, r.width, r.height);
  /* original night-base backdrop: starfield, distant ridge, landing pad
     with accent edge lights; the class ambient field comes from the rig */
  var prof = fxProfile();
  previewCtx.save();
  var skyKey = prof.rgb + "|" + Math.round(r.width) + "x" + Math.round(r.height);
  if (drawPreviewRig._skyKey !== skyKey) {
    drawPreviewRig._skyKey = skyKey;
    var sky = previewCtx.createRadialGradient(r.width / 2, r.height * 0.42, 8, r.width / 2, r.height * 0.42, r.width * 0.72);
    sky.addColorStop(0, "rgba(" + prof.rgb + ",0.16)");
    sky.addColorStop(0.55, "rgba(10,24,42,0.32)");
    sky.addColorStop(1, "rgba(4,9,18,0)");
    drawPreviewRig._sky = sky;
  }
  previewCtx.fillStyle = drawPreviewRig._sky;
  previewCtx.fillRect(0, 0, r.width, r.height);
  for (var si = 0; si < 42; si++) { /* stars */
    var sx = (Math.sin(si * 127.1) * 43758.5 % 1 + 1) % 1 * r.width;
    var sy = (Math.sin(si * 311.7) * 12543.1 % 1 + 1) % 1 * r.height * 0.72;
    previewCtx.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(time * 1.6 + si * 1.7));
    previewCtx.fillStyle = si % 5 ? "#cfe6f7" : prof.accent;
    previewCtx.beginPath(); previewCtx.arc(sx, sy, si % 4 ? 0.9 : 1.6, 0, 6.2832); previewCtx.fill();
  }
  previewCtx.globalAlpha = 1;
  /* distant ridge silhouette */
  previewCtx.fillStyle = "rgba(6,14,24,0.42)";
  previewCtx.beginPath(); previewCtx.moveTo(0, r.height * 0.93);
  for (var ri = 0; ri <= 8; ri++)
    previewCtx.lineTo(r.width * ri / 8, r.height * (0.93 - 0.035 * Math.abs(Math.sin(ri * 1.9 + 0.6))));
  previewCtx.lineTo(r.width, r.height); previewCtx.lineTo(0, r.height); previewCtx.closePath(); previewCtx.fill();
  /* landing pad under the ship */
  var padY = r.height * 0.9, padRx = r.width * 0.38, padRy = r.height * 0.065;
  previewCtx.fillStyle = "rgba(10,24,40,0.55)";
  previewCtx.beginPath(); previewCtx.ellipse(r.width / 2, padY, padRx, padRy, 0, 0, 6.2832); previewCtx.fill();
  previewCtx.strokeStyle = "rgba(" + prof.rgb + ",0.75)"; previewCtx.lineWidth = 1.6;
  previewCtx.beginPath(); previewCtx.ellipse(r.width / 2, padY, padRx, padRy, 0, 0, 6.2832); previewCtx.stroke();
  previewCtx.strokeStyle = "rgba(" + prof.rgb + ",0.32)"; previewCtx.lineWidth = 1.1;
  previewCtx.setLineDash([7, 6]); previewCtx.lineDashOffset = -time * 22;
  previewCtx.beginPath(); previewCtx.ellipse(r.width / 2, padY, padRx * 0.78, padRy * 0.72, 0, 0, 6.2832); previewCtx.stroke();
  previewCtx.setLineDash([]);
  for (var li = 0; li < 10; li++) { /* pad edge lights, chasing pulse */
    var la = li / 10 * 6.2832;
    previewCtx.globalAlpha = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(time * 3.2 - li * 0.63), 2);
    previewCtx.fillStyle = prof.accent;
    previewCtx.beginPath();
    previewCtx.arc(r.width / 2 + Math.cos(la) * padRx, padY + Math.sin(la) * padRy, 2, 0, 6.2832);
    previewCtx.fill();
  }
  previewCtx.globalAlpha = 1;
  /* soft reflection glow on the pad */
  previewCtx.globalCompositeOperation = "lighter";
  previewCtx.globalAlpha = 0.3 + breath01() * 0.22;
  previewCtx.drawImage(coreGlowSprite(prof.core), r.width / 2 - padRx * 0.62, padY - padRy * 2.1, padRx * 1.24, padRy * 3.4);
  previewCtx.restore();
  var scale = Math.min(r.width / 188, r.height / 196)
            * (previewForm >= 10 ? 0.94 : previewForm >= 9 ? 0.97 : 1);
  drawShipRig(previewCtx, r.width / 2, r.height * 0.47 + Math.sin(time * 2.6) * 2,
              scale, previewForm, { bank: Math.sin(time * 0.7) * 0.06, menu: true });
}
var _laserSprite = null;
function laserSprite() {
  if (_laserSprite) return _laserSprite;
  var c = document.createElement("canvas"); c.width = 64; c.height = 8;
  var g = c.getContext("2d");
  var gr = g.createLinearGradient(0, 0, 64, 0);
  gr.addColorStop(0, "rgba(255,90,60,0)"); gr.addColorStop(0.5, "rgba(255,240,220,0.95)");
  gr.addColorStop(1, "rgba(255,90,60,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 8);
  _laserSprite = c;
  return c;
}
function render() {
  ctx.save();
  if (trauma > 0.01) {
    var amp = trauma * trauma * 17;
    ctx.translate(rand(-amp, amp), rand(-amp, amp));
  }
  drawBackground();
  drawPowerups();
  enemies.forEach(drawEnemy);
  drawBullets();
  if (state !== "menu") afterimages.forEach(function (ai) { /* silhouette ghosts */
    var aa = clamp(ai.life / ai.maxLife, 0, 1);
    var ghost = ghostSprite(ai.form);
    if (!ghost) return;
    var gw = (90 + ai.form * 1.7) * (0.98 + ai.form * 0.012) * (1 - (1 - aa) * 0.07);
    var gh = gw * ghost.height / ghost.width;
    ctx.save();
    ctx.translate(ai.x, ai.y); ctx.rotate(ai.bank * 0.5);
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = aa * aa * (ai.form >= 10 ? 0.3 : 0.2);
    ctx.drawImage(ghost, -gw / 2, -gh / 2, gw, gh);
    ctx.restore();
  });
  if (state !== "menu") drawPlayer();
  if (laserBeams.length && state === "playing") {
    laserBeams.forEach(function (b) {
      var flick = 0.7 + Math.random() * 0.3;
      ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.lineCap = "round";
      ctx.globalAlpha = 0.16 * flick; ctx.strokeStyle = b.color || "#57e6ff"; ctx.lineWidth = (b.w || 5) * 2.6;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.globalAlpha = 0.42 * flick; ctx.lineWidth = b.w || 5;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.globalAlpha = 0.95 * flick; ctx.strokeStyle = b.core || "#ffffff"; ctx.lineWidth = Math.max(1.6, (b.w || 5) * 0.34);
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      var lgs = (b.w || 5) * 5;
      ctx.globalAlpha = 0.7 * flick;
      ctx.drawImage(coreGlowSprite(fxProfile().core), b.x2 - lgs / 2, b.y2 - lgs / 2, lgs, lgs);
      ctx.restore();
    });
  }
  drawArcs();
  if (bossLaser && boss) {
    ctx.save();
    if (bossLaser.warnT > 0) {
      ctx.globalAlpha = 0.35 + Math.sin(time * 18) * 0.2;
      ctx.strokeStyle = "#ff5a3c"; ctx.lineWidth = 1.6; ctx.setLineDash([8, 8]);
      ctx.beginPath(); ctx.moveTo(bossLaser.x, boss.y + 30); ctx.lineTo(bossLaser.x, H); ctx.stroke();
      ctx.setLineDash([]);
    } else {
      var lw = 15 + Math.random() * 5;
      ctx.drawImage(laserSprite(), bossLaser.x - lw, boss.y + 24, lw * 2, H - boss.y);
      ctx.globalAlpha = 0.7;
      ctx.drawImage(glowOrange, bossLaser.x - 40, boss.y - 16, 80, 80);
    }
    ctx.restore();
  }
  drawParticles();
  drawForegroundClouds();
  ctx.restore();
  drawPreviewRig();
}

