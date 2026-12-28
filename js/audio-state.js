/* ---------- scenery ---------- */
var clouds = [], speedLines = [], groundLights = [], bgScroll = 0;
function initScenery() {
  clouds = []; speedLines = []; groundLights = [];
  var i;
  for (i = 0; i < 7; i++) clouds.push({ x: rand(-80, W), y: rand(-80, H), s: rand(0.7, 1.9), sp: rand(30, 120), a: rand(0.1, 0.3) });
  for (i = 0; i < 22; i++) speedLines.push({ x: (i % 2 ? rand(0, W * 0.16) : rand(W * 0.84, W)), y: Math.random() * H, len: rand(30, 96), sp: rand(560, 980) });
  /* parallax ground lights / city glow flowing under the battle */
  for (i = 0; i < 24; i++) groundLights.push({ x: Math.random() * W, y: Math.random() * H,
    s: rand(0.7, 2.6), sp: rand(46, 150), warm: Math.random() < 0.62, tw: rand(0, 6.28) });
}

/* ---------- audio (WebAudio synth, no files) ---------- */
var AC = null, masterGain = null, muted = false, lastShootSnd = 0, lastGrazeSnd = 0;
function initAudio() {
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = AC.createGain(); masterGain.gain.value = 0.5; masterGain.connect(AC.destination);
  } catch (e) { AC = null; }
}
function tone(freq, dur, type, vol, slideTo) {
  if (!AC || muted) return;
  var t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(masterGain); o.start(t); o.stop(t + dur + 0.02);
}
var noiseBufCache = null;
function noiseBurst(dur, vol, lowpass) {
  if (!AC || muted) return;
  var t = AC.currentTime;
  if (!noiseBufCache) { /* one shared noise buffer, no per-explosion alloc */
    noiseBufCache = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    var d = noiseBufCache.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  }
  var src = AC.createBufferSource(); src.buffer = noiseBufCache;
  var f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lowpass || 900;
  var g = AC.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(masterGain); src.start(t);
}
var sfx = {
  shoot: function () { var n = performance.now(); if (n - lastShootSnd < 70) return; lastShootSnd = n; tone(rand(880, 980), 0.07, "square", 0.045, 320); },
  boom: function (big) { noiseBurst(big ? 0.7 : 0.35, big ? 0.5 : 0.28, big ? 500 : 800); tone(big ? 90 : 130, big ? 0.6 : 0.3, "sine", 0.35, 38); },
  hurt: function () { tone(220, 0.25, "sawtooth", 0.22, 70); noiseBurst(0.25, 0.3, 700); },
  pickup: function () { tone(660, 0.09, "sine", 0.16); setTimeout(function(){ tone(990, 0.12, "sine", 0.16); }, 70); setTimeout(function(){ tone(1320, 0.16, "sine", 0.14); }, 140); },
  bomb: function () { noiseBurst(1.0, 0.55, 420); tone(70, 0.9, "sine", 0.45, 30); },
  evolve: function () { [523, 784, 1046, 1568].forEach(function (f, i) {
    setTimeout(function () { tone(f, 0.34, "sine", 0.16); }, i * 85); }); },
  alarm: function () { tone(520, 0.22, "square", 0.12); setTimeout(function(){ tone(520, 0.22, "square", 0.12); }, 300); },
  graze: function () { var n = performance.now(); if (n - lastGrazeSnd < 90) return; lastGrazeSnd = n; tone(rand(2100, 2500), 0.05, "sine", 0.035, 1600); }
};

/* ---------- game state ---------- */
var state = "menu"; /* menu | playing | paused | dying | over */
var time = 0, playTime = 0, score = 0, best = 0, combo = 0, comboTimer = 0, kills = 0;
var wave = 1, spawnTimer = 0, bossTimer = 45, boss = null, breather = 0;
var trauma = 0, hitStop = 0, slowmo = 0, firstDropDone = false, starBank = 0, runStars = 0;
var bullets = [], ebullets = [], enemies = [], particles = [], floaters = [], powerups = [], missiles = [], rings = [], arcs = [];
var dmgNums = [], pendingFx = [], afterimages = [], bombFxT = 0, afterimageT = 0, lastComboPop = -9;

var breathPhase = 0; /* body breathing: ~2.4s cruise, faster in combat / berserk */
function breath01() { return Math.sin(breathPhase) * 0.5 + 0.5; }
function nitroLevel() { return (player.overloadT > 0 || player.weapon >= 8) ? 3 : player.weapon >= 4 ? 2 : 1; }
var player = null;
function newPlayer() {
  return { x: W / 2, y: H - 130 - SAFE_B, tx: W / 2, ty: H - 130 - SAFE_B, vx: 0, vy: 0, bank: 0,
           r: 17, lives: diffCfg().lives, weapon: 1, shield: 0, bombs: diffCfg().bombs, invuln: 0, breathShake: 0,
           fireTimer: 0, missileTimer: 0, recoil: 0, squash: 0, dead: false, evolveT: 0, assembleT: 0,
           overloadT: 0, chainTimer: 1.2, energy: 0, shieldT: 0, killRegen: 0, pickupCount: 0 };
}
player = newPlayer();
function applyClassStart() { /* pearl starts shielded, stock starts with an extra bomb */
  if (selectedSkin === "pearl") { player.shield = 1; player.shieldT = 14; }
  if (selectedSkin === "stock") player.bombs = Math.min(5, player.bombs + 1);
}

function resetGame() {
  score = 0; combo = 0; comboTimer = 0; kills = 0; playTime = 0; wave = 1;
  spawnTimer = 0.4; bossTimer = 9999; boss = null; breather = 0; directorFlags = {};
  trauma = 0; hitStop = 0; slowmo = 0; firstDropDone = false; runStars = 0;
  bullets = []; ebullets = []; enemies = []; particles = []; floaters = []; powerups = []; missiles = []; rings = []; arcs = [];
  dmgNums = []; pendingFx = []; afterimages = []; bombFxT = 0;
  player = newPlayer();
  applyClassStart();
  updateHUD(true);
  showBanner("WAVE 01 · " + diffCfg().label, false);
}

/* ---------- HUD ---------- */
var el = {};
["score","best","combo","lives","waveTag","fpsTag","bossBar","bossFill","weaponPips","weaponLv","bombCount","bombBtn","energyFill",
 "menuOverlay","overOverlay","pauseOverlay","finalScore","recordLine","newRecord","banner","flashRed","flashWhite","muteBtn"]
 .forEach(function (id) { el[id] = document.getElementById(id); });
var hudCache = {};
function setText(node, key, txt) { if (hudCache[key] !== txt) { hudCache[key] = txt; node.textContent = txt; } }
function updateHUD(force) {
  setText(el.score, "s", String(Math.floor(score)));
  setText(el.best, "b", "最高 " + Math.floor(best));
  setText(el.combo, "c", combo >= 3 ? (combo + " 连击 ×" + comboMult()) : "");
  var hearts = ""; for (var i = 0; i < Math.max(0, player.lives); i++) hearts += "▰";
  if (player.shield > 0) hearts += " S";
  setText(el.lives, "l", hearts);
  setText(el.waveTag, "w", boss ? "BOSS" : ("WAVE " + (wave < 10 ? "0" : "") + wave));
  var pips = ""; for (var j = 1; j <= 10; j++) pips += (j <= player.weapon ? "▰" : "▱");
  setText(el.weaponPips, "wp", pips);
  setText(el.weaponLv, "wl", "形态 " + player.weapon + "/10 " + FORM_NAMES[player.weapon - 1] + (player.overloadT > 0 ? " · 暴走" : ""));
  var comboCol = combo >= 12 ? "#ffd98a" : "#7fe7ff";
  if (hudCache.cc !== comboCol) { hudCache.cc = comboCol; el.combo.style.color = comboCol; }
  setText(el.bombCount, "bc", "× " + player.bombs);
  var bombEmpty = player.bombs <= 0;
  if (hudCache.be !== bombEmpty) { hudCache.be = bombEmpty; el.bombBtn.classList.toggle("empty", bombEmpty); }
  var ew = Math.round(clamp(player.energy, 0, 100));
  if (hudCache.ew !== ew) { hudCache.ew = ew; el.energyFill.style.width = ew + "%"; }
  var bossOn = !!boss;
  if (hudCache.bb !== bossOn) { hudCache.bb = bossOn; el.bossBar.style.display = bossOn ? "block" : "none"; }
  if (boss) {
    var bw2 = Math.round(clamp(boss.hp / boss.maxHp * 100, 0, 100) * 2) / 2;
    if (hudCache.bw !== bw2) { hudCache.bw = bw2; el.bossFill.style.width = bw2 + "%"; }
  }
}
function comboMult() { return combo >= 20 ? 4 : combo >= 12 ? 3 : combo >= 6 ? 2 : 1; }
function showBanner(txt, warn, kind) {
  el.banner.textContent = txt;
  el.banner.className = kind || (warn ? "warn" : "");
  void el.banner.offsetWidth;
  el.banner.classList.add("show");
}
function flash(node, opacity) {
  node.style.transition = "none"; node.style.opacity = opacity;
  requestAnimationFrame(function () { node.style.transition = "opacity .45s ease"; node.style.opacity = 0; });
}

