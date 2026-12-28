/* ================= main loop ================= */
var lastTs = 0, fpsSmooth = 60;
var perfStats = { frames: 0, frameMsSum: 0, frameMsWorst: 0, cpuMsSum: 0, slowFrames: 0 };
var qWindowFrames = 0, qWindowMs = 0, qWindowCpu = 0, qGoodWindows = 0, qCooldown = 0;
function setQuality(level) {
  level = clamp(level, 0, 2);
  if (level === QLEVEL) return;
  var dprBefore = DPR;
  QLEVEL = level;
  qGoodWindows = 0; qCooldown = 90; /* let the new tier settle before judging */
  if (particles.length > Q_PARTICLES[QLEVEL])
    particles.splice(0, particles.length - Q_PARTICLES[QLEVEL]);
  if (QLEVEL === 2) afterimages.length = 0;
  if (Math.abs(qDPR() - dprBefore) > 0.01) resize();
}
function frame(ts) {
  requestAnimationFrame(frame);
  if (!lastTs) lastTs = ts;
  var rawMs = ts - lastTs;
  var rawDt = Math.min(0.05, rawMs / 1000);
  lastTs = ts;
  if (rawDt > 0) fpsSmooth = lerp(fpsSmooth, 1 / rawDt, 0.05);
  var dt = rawDt;
  if (hitStop > 0) { hitStop -= rawDt; dt = rawDt * 0.06; }
  else if (slowmo > 0) { slowmo -= rawDt; dt = rawDt * 0.35; }
  var cpu0 = performance.now();
  if (state !== "paused") update(dt);
  render();
  var cpuMs = performance.now() - cpu0;
  /* perf stats + adaptive quality: judge on 40-frame windows of both
     frame interval (GPU-bound) and JS/canvas CPU time. Degrade fast,
     recover only after ~5s of clear headroom. */
  if (rawMs > 0 && rawMs < 250) {
    perfStats.frames++; perfStats.frameMsSum += rawMs; perfStats.cpuMsSum += cpuMs;
    if (rawMs > perfStats.frameMsWorst) perfStats.frameMsWorst = rawMs;
    if (rawMs > 25) perfStats.slowFrames++;
    qWindowFrames++; qWindowMs += rawMs; qWindowCpu += cpuMs;
    if (qCooldown > 0) qCooldown--;
    if (perfStats.frames % 30 === 0 && el.fpsTag) {
      var fpsTxt = Math.round(fpsSmooth) + " FPS";
      if (hudCache.fps !== fpsTxt) { hudCache.fps = fpsTxt; el.fpsTag.textContent = fpsTxt; }
    }
    if (qWindowFrames >= 40) {
      var avgMs = qWindowMs / qWindowFrames, avgCpu = qWindowCpu / qWindowFrames;
      qWindowFrames = 0; qWindowMs = 0; qWindowCpu = 0;
      if (qCooldown <= 0 && state !== "paused") {
        if ((avgMs > 19 || avgCpu > 11) && QLEVEL < 2) setQuality(QLEVEL + 1);
        else if (avgMs < 17.4 && avgCpu < 5.5 && QLEVEL > 0) {
          if (++qGoodWindows >= 8) setQuality(QLEVEL - 1);
        } else qGoodWindows = 0;
      }
    }
  }
}

/* ================= input ================= */
var dragging = false, dragOffX = 0, dragOffY = 0, lastTapTime = 0, downX = 0, downY = 0;
function pointerPos(ev) {
  var r = canvas.getBoundingClientRect();
  return { x: ev.clientX - r.left, y: ev.clientY - r.top };
}
var activePointers = {};
canvas.addEventListener("pointerdown", function (ev) {
  initAudio();
  var pos = pointerPos(ev);
  var now = performance.now();
  if (dragging && state === "playing") { useBomb(); return; } /* second finger = bomb */
  if (state === "playing" && now - lastTapTime < 320 && Math.hypot(pos.x - downX, pos.y - downY) < 60) {
    useBomb(); lastTapTime = 0;
  } else lastTapTime = now;
  downX = pos.x; downY = pos.y;
  dragging = true;
  activePointers[ev.pointerId] = pos;
  canvas.setPointerCapture(ev.pointerId);
  ev.preventDefault();
});
canvas.addEventListener("pointermove", function (ev) {
  if (!dragging || !activePointers[ev.pointerId]) return;
  var pos = pointerPos(ev);
  var prev = activePointers[ev.pointerId];
  /* relative drag with 1.15 gain: finger never covers the ship */
  player.tx = clamp(player.tx + (pos.x - prev.x) * 1.15, 24, W - 24);
  player.ty = clamp(player.ty + (pos.y - prev.y) * 1.15, 80, H - 48 - SAFE_B);
  activePointers[ev.pointerId] = pos;
  ev.preventDefault();
});
["pointerup", "pointercancel"].forEach(function (name) {
  canvas.addEventListener(name, function (ev) {
    delete activePointers[ev.pointerId];
    if (!Object.keys(activePointers).length) dragging = false;
  });
});
document.addEventListener("touchmove", function (ev) {
  if (ev.target && ev.target.closest && ev.target.closest(".skin-strip, #menuOverlay")) return;
  ev.preventDefault();
}, { passive: false });
document.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });

window.addEventListener("keydown", function (ev) {
  keys[ev.code] = true;
  if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","Space"].indexOf(ev.code) >= 0) ev.preventDefault();
  initAudio();
  if (ev.code === "Space" || ev.code === "KeyB") useBomb();
  if (ev.code === "KeyP" || ev.code === "Escape") togglePause();
  if (ev.code === "KeyM") toggleMute();
  if (ev.code === "Enter") {
    if (state === "menu" || state === "over") startGame();
    else if (state === "paused") togglePause();
  }
});
window.addEventListener("keyup", function (ev) { keys[ev.code] = false; });

/* ================= flow ================= */
function startGame() {
  initAudio();
  resetGame();
  state = "playing";
  document.getElementById("hud").style.display = "block";
  el.menuOverlay.classList.add("hidden");
  el.overOverlay.classList.add("hidden");
  el.pauseOverlay.classList.add("hidden");
  document.getElementById("pauseBtn").textContent = "❚❚";
}
var settleTimers = [];
function showGameOver() {
  state = "over";
  var isRecord = score > best;
  if (isRecord) best = Math.floor(score);
  var rating = score >= 12000 ? "S" : score >= 6000 ? "A" : score >= 2400 ? "B" : "C";
  var starCount = rating === "S" ? 3 : rating === "A" ? 2 : rating === "B" ? 1 : 0;
  var badge = document.getElementById("ratingBadge");
  badge.textContent = rating;
  badge.style.borderColor = rating === "S" ? "#ffd98a" : rating === "A" ? "#7fe7ff" : "#aebfd0";
  badge.style.color = badge.style.borderColor;
  var stars = document.querySelectorAll("#starsRow .star");
  stars.forEach(function (st) { st.classList.remove("on", "pop"); });
  el.recordLine.innerHTML =
    "评级 <b>" + rating + "</b> · " + diffCfg().label + "难度 · 击坠 <b>" + kills + "</b> 架 · 第 <b>" + wave + "</b> 波<br>" +
    "本局星星 <b>★ " + runStars + "</b> · 星星银行 <b>★ " + starBank + "</b>" +
    (isRecord ? "<br>新纪录！" : "<br>还差 <b>" + Math.max(0, Math.floor(best - score) + 1) + "</b> 分破纪录，再来一局！");
  el.newRecord.style.display = "none";
  el.recordLine.classList.remove("in");
  document.getElementById("settleBtns").classList.remove("in");
  el.overOverlay.classList.remove("hidden");
  settleTimers.forEach(clearTimeout); settleTimers = [];
  var finalScore = Math.floor(score), done = false;
  function finish() {
    if (done) return; done = true;
    settleTimers.forEach(clearTimeout); settleTimers = [];
    badge.classList.add("slam");
    stars.forEach(function (st, i) { if (i < starCount) st.classList.add("on"); });
    el.finalScore.textContent = finalScore;
    if (isRecord && score > 0) el.newRecord.style.display = "block";
    el.recordLine.classList.add("in");
    document.getElementById("settleBtns").classList.add("in");
  }
  el.overOverlay.onclick = function (ev) { if (!ev.target.closest("button")) finish(); };
  /* reward timing: badge -> stars one by one -> score roll -> rewards -> buttons */
  badge.classList.remove("slam"); void badge.offsetWidth;
  settleTimers.push(setTimeout(function () {
    badge.classList.add("slam"); sfx.boom(false);
    if (navigator.vibrate) navigator.vibrate(35);
  }, 160));
  for (var i = 0; i < starCount; i++) (function (i) {
    settleTimers.push(setTimeout(function () {
      stars[i].classList.add("on", "pop"); tone(880 + i * 220, 0.18, "sine", 0.14);
    }, 620 + i * 210));
  })(i);
  var rollStart = 620 + starCount * 210 + 120;
  settleTimers.push(setTimeout(function () {
    var t0 = performance.now();
    (function roll(now) {
      if (done) return;
      var t = clamp((now - t0) / 780, 0, 1);
      el.finalScore.textContent = Math.floor(finalScore * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(roll);
      else {
        if (isRecord && score > 0) el.newRecord.style.display = "block";
        el.recordLine.classList.add("in");
        settleTimers.push(setTimeout(function () {
          document.getElementById("settleBtns").classList.add("in"); done = true;
        }, 260));
      }
    })(t0);
  }, rollStart));
  updateHUD();
}
function togglePause() {
  if (state === "playing") {
    state = "paused";
    el.pauseOverlay.classList.remove("hidden");
    document.getElementById("pauseBtn").textContent = "▶";
  } else if (state === "paused") {
    state = "playing";
    el.pauseOverlay.classList.add("hidden");
    document.getElementById("pauseBtn").textContent = "❚❚";
  }
}
function toggleMute() {
  muted = !muted;
  el.muteBtn.textContent = muted ? "✕" : "♪";
  if (masterGain) masterGain.gain.value = muted ? 0 : 0.5;
}
var previewForm = 7;
var formStripTimer = 0;
function scheduleFormStrip() { /* coalesce the burst of asset-load redraws */
  if (formStripTimer) return;
  formStripTimer = setTimeout(function () { formStripTimer = 0; refreshFormStrip(); }, 140);
}
function refreshFormStrip() {
  var entry = skinEntry(selectedSkin);
  document.querySelectorAll(".form-cell").forEach(function (cell) {
    var f = parseInt(cell.getAttribute("data-form"), 10);
    var cv = cell.querySelector("canvas");
    if (cv) { /* live mini rig: this class, this form, its own decorations */
      var g2 = cv.getContext("2d");
      g2.clearRect(0, 0, cv.width, cv.height);
      drawShipRig(g2, cv.width / 2, cv.height * 0.52, 0.5, f, { menu: true, bank: 0 });
    }
    cell.classList.toggle("selected", f === previewForm);
    cell.setAttribute("aria-pressed", f === previewForm ? "true" : "false");
  });
  var pc = document.getElementById("previewCanvas");
  if (pc) pc.setAttribute("aria-label",
    entry.name + " · 形态" + previewForm + " " + FORM_NAMES[previewForm - 1] + " 部件动画预览");
}
function refreshPreviewLoading() {
  var ready = !!baseSprite(previewForm);
  var node = document.getElementById("previewLoading");
  if (node) node.textContent = ready ? "" : "模型加载中 · 可先选，加载完自动上机";
}
function selectSkin(id, scroll) {
  selectedSkin = id;
  var entry = skinEntry(id);
  document.getElementById("previewName").textContent = entry.name;
  document.getElementById("previewDesc").textContent = classTrait().trait;
  document.querySelector(".showcase").style.setProperty("--skinGlow", entry.glow);
  document.querySelectorAll(".skin-btn").forEach(function (b) {
    var on = b.getAttribute("data-skin") === id;
    b.classList.toggle("selected", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    if (on && scroll) b.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  });
  refreshPreviewLoading();
  refreshFormStrip();
}
(function buildSkinPicker() {
  var formStrip = document.getElementById("formStrip");
  FORM_NAMES.forEach(function (name, i) {
    var cell = document.createElement("button");
    cell.type = "button"; cell.className = "form-cell";
    cell.setAttribute("data-form", String(i + 1));
    cell.setAttribute("aria-label", "形态" + (i + 1) + " " + name);
    var im = document.createElement("canvas");
    im.width = 104; im.height = 104; im.setAttribute("role", "img");
    im.setAttribute("aria-label", name);
    var lab = document.createElement("span"); lab.textContent = (i + 1) + " " + name;
    cell.appendChild(im); cell.appendChild(lab);
    cell.addEventListener("click", function () {
      initAudio();
      previewForm = i + 1;
      refreshFormStrip();
      document.getElementById("previewDesc").textContent =
        "形态·" + FORM_NUM[i] + " " + name + " · " + FORM_DESC[i];
      cell.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      tone(720 + i * 60, 0.1, "sine", 0.1, 1080 + i * 60);
    });
    formStrip.appendChild(cell);
  });
  var grid = document.getElementById("skinGrid");
  SKIN_CATALOG.forEach(function (entry) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "skin-btn" + (entry.id === selectedSkin ? " selected" : "");
    btn.setAttribute("data-skin", entry.id);
    btn.setAttribute("aria-pressed", entry.id === selectedSkin ? "true" : "false");
    btn.setAttribute("aria-label", "选择模型 " + entry.name);
    var img = document.createElement("img");
    img.src = entry.img; img.alt = entry.name; img.width = 48; img.height = 48; img.draggable = false;
    if (entry.id === "stock") img.style.filter = "hue-rotate(-52deg) saturate(1.3)";
    if (entry.id === "t3") img.style.filter = "sepia(0.85) hue-rotate(-12deg) saturate(2.1) brightness(1.06)";
    var label = document.createElement("span");
    label.textContent = entry.name;
    btn.appendChild(img); btn.appendChild(label);
    btn.addEventListener("click", function () {
      initAudio();
      selectSkin(entry.id, true);
      tone(880, 0.12, "sine", 0.12, 1320);
    });
    grid.appendChild(btn);
  });
  function step(dir) {
    var idx = 0;
    SKIN_CATALOG.forEach(function (e, i) { if (e.id === selectedSkin) idx = i; });
    var next = SKIN_CATALOG[(idx + dir + SKIN_CATALOG.length) % SKIN_CATALOG.length];
    initAudio(); selectSkin(next.id, true); tone(760, 0.1, "sine", 0.1, 1140);
  }
  document.getElementById("prevSkin").addEventListener("click", function () { step(-1); });
  document.getElementById("nextSkin").addEventListener("click", function () { step(1); });
  selectSkin(selectedSkin, false);
  document.querySelectorAll(".diff-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      initAudio();
      difficultyLevel = btn.getAttribute("data-diff");
      document.querySelectorAll(".diff-btn").forEach(function (b) {
        var on = b === btn;
        b.classList.toggle("selected", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      player = newPlayer(); updateHUD(true);
      tone(660, 0.1, "sine", 0.1, 990);
    });
  });
})();
function backToMenu() {
  state = "menu"; boss = null; bossLaser = null;
  bullets = []; ebullets = []; powerups = []; missiles = []; laserBeams = [];
  player = newPlayer();
  seedMenuScene();
  document.getElementById("hud").style.display = "none";
  el.overOverlay.classList.add("hidden");
  el.pauseOverlay.classList.add("hidden");
  el.menuOverlay.classList.remove("hidden");
  selectSkin(selectedSkin, true);
  updateHUD(true);
}
document.getElementById("startBtn").addEventListener("click", startGame);
document.getElementById("retryBtn").addEventListener("click", startGame);
document.getElementById("restartBtn").addEventListener("click", startGame);
document.getElementById("resumeBtn").addEventListener("click", togglePause);
document.getElementById("changeSkinBtn").addEventListener("click", backToMenu);
document.getElementById("pauseMenuBtn").addEventListener("click", backToMenu);
document.getElementById("pauseBtn").addEventListener("click", function () { initAudio(); togglePause(); });
el.muteBtn.addEventListener("click", function () { initAudio(); toggleMute(); });
el.bombBtn.addEventListener("pointerdown", function (ev) { ev.preventDefault(); initAudio(); useBomb(); });

document.addEventListener("visibilitychange", function () {
  if (document.hidden && state === "playing") togglePause();
});

/* menu attract: a few drifting enemies behind the title */
function seedMenuScene() {
  enemies = [];
  spawnEnemy("scout", W * 0.14).y = H * 0.1;
  spawnEnemy("weaver", W * 0.86).y = H * 0.16;
  spawnEnemy("scout", W * 0.5).y = H * 0.04;
  enemies.forEach(function (e) { e.baseX = e.x; });
}

resize();
seedMenuScene();
updateHUD(true);
requestAnimationFrame(frame);

/* debug / playtest hook (invisible) */
window.__skyGame = {
  get state() { return state; },
  get score() { return Math.floor(score); },
  get fps() { return Math.round(fpsSmooth); },
  get enemies() { return enemies.length; },
  get weapon() { return player.weapon; },
  get lives() { return player.lives; },
  get skin() { return selectedSkin; },
  get difficulty() { return difficultyLevel; },
  get bossForm() { return boss ? boss.form : 0; },
  get form() { return player.weapon; },
  get rigNozzles() { return rigNozzles.length; },
  get particles() { return particles.length; },
  get quality() { return QLEVEL; },
  get dpr() { return DPR; },
  get perf() {
    var n = Math.max(1, perfStats.frames);
    return { frames: perfStats.frames,
             avgFrameMs: Math.round(perfStats.frameMsSum / n * 100) / 100,
             avgFps: Math.round(1000 / (perfStats.frameMsSum / n) * 10) / 10,
             worstFrameMs: Math.round(perfStats.frameMsWorst * 10) / 10,
             avgCpuMs: Math.round(perfStats.cpuMsSum / n * 100) / 100,
             slowFrames: perfStats.slowFrames, quality: QLEVEL, dpr: DPR };
  },
  resetPerf: function () {
    perfStats = { frames: 0, frameMsSum: 0, frameMsWorst: 0, cpuMsSum: 0, slowFrames: 0 };
  },
  setQuality: function (n) { setQuality(n); },
  get bullets() { return bullets.length; },
  get partsLoaded() { return ["partFuselage","partWingL","partWingR","partTail",
    "partPod1","partPod2","partPod3","partPod4"].filter(function (k) { return !!SPR_RAW[k]; }).length; },
  setForm: function (n) { player.weapon = clamp(Math.round(n), 1, 10); player.assembleT = 0; player.evolveT = 0; updateHUD(true); },
  assemble: function () { player.assembleT = 1.15; player.evolveT = 1.15; },
  selectSkin: function (id) { selectSkin(id, true); },
  setDifficulty: function (d) { if (DIFFS[d]) difficultyLevel = d; },
  start: startGame, bomb: useBomb,
  givePowerup: function () { dropPowerup(player.x, player.y - 90, "weapon"); },
  spawnBossNow: function () { if (!boss) spawnBoss(); },
  hurt: function () { player.invuln = 0; player.shield = 0; hurtPlayer(); }
};
