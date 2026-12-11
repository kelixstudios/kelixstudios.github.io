// Hopnik "attract mode": the game playing itself behind the home page hero.
// Drawn at 1/3 resolution and scaled up with hard edges, like the game's pixel view.
// The autopilot launches when the tangent grazes the next planet's gold ring; a click or
// tap on the hero launches right away instead, so visitors can try the real mechanic.
(() => {
  const canvas = document.getElementById("attract");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("hud-score");
  const bestEl = document.getElementById("hud-best");
  const hintEl = document.getElementById("hud-hint");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const LIGHT = ["#3fd3c4", "#b79cff", "#ffc857", "#ff8fb1", "#7fb7ff"];
  const DARK = ["#16807a", "#5f45b8", "#b8781a", "#b7476f", "#3566b8"];
  const GOLD = "#ffe08a";
  const CRASH = "#ff6b4a";
  const SPEED = 46;           // art px per second
  const PX = 3;               // screen px per art pixel
  const HANDS_OFF = 6;        // seconds after a tap before the autopilot takes over again

  let W = 0, H = 0, wide = false;
  let planets = [], stars = [], trail = [], popups = [];
  let rocket, camY = 0, score = 0, best = 0, planetCount = 0;
  let manualUntil = 0, clock = 0, lostAt = 0;

  const rand = (a, b) => a + Math.random() * (b - a);

  function makePlanet(y) {
    const prev = planets[planets.length - 1];
    const lo = wide ? W * 0.55 : W * 0.22, hi = wide ? W * 0.9 : W * 0.78;
    let x = rand(lo, hi);
    for (let i = 0; prev && i < 8 && Math.abs(x - prev.x) < 26; i++) x = rand(lo, hi);
    const body = rand(7, 11);
    const crash = body + 3;
    const capture = crash + rand(17, 21);
    planets.push({ x, y, body, crash, capture, ideal: (crash + capture) / 2, index: planetCount++, flash: 0 });
  }

  function newRocket() {
    const p = planets[0];
    return { mode: "orbit", planet: 0, angle: Math.PI * 0.8, r: p.ideal, dir: 1, t: 0,
             x: 0, y: 0, vx: 0, vy: 0, heading: 0, flame: 0, lastDist: Infinity,
             lastGap: null, aim: 0, passed: false };
  }

  function reset() {
    const rect = canvas.getBoundingClientRect();
    wide = rect.width >= 900;
    W = Math.max(120, Math.ceil(rect.width / PX));
    H = Math.max(160, Math.ceil(rect.height / PX));
    canvas.width = W;
    canvas.height = H;
    planets = [];
    planetCount = 0;
    let y = H * (wide ? 0.8 : 0.66);
    for (let i = 0; i < 8; i++) { makePlanet(y); y -= rand(68, 84); }
    stars = Array.from({ length: Math.round(W * H / 340) }, () => ({
      x: Math.random() * W, y: Math.random() * H, depth: rand(0.1, 0.45), tw: Math.random() * 6.28,
      c: Math.random() < 0.06 ? GOLD : (Math.random() < 0.5 ? "#6f67a8" : "#d8d3ff"),
    }));
    rocket = newRocket();
    camY = targetCam();
    trail = [];
    popups = [];
    score = 0;
    lostAt = 0;
    showScore();
  }

  function showScore() {
    if (scoreEl) scoreEl.textContent = String(score);
    if (bestEl) bestEl.textContent = String(best);
  }

  function targetCam() {
    const y = rocket.mode === "orbit" ? planets[rocket.planet].y : rocket.y;
    return y - H * (wide ? 0.62 : 0.55);
  }

  function launch() {
    const r = rocket;
    if (r.mode !== "orbit") return;
    r.mode = "fly";
    r.vx = -Math.sin(r.angle) * r.dir * SPEED;
    r.vy = Math.cos(r.angle) * r.dir * SPEED;
    r.flame = 1;
    r.lastDist = Infinity;
    r.passed = false;
  }

  function lose(text) {
    rocket.mode = "lost";
    lostAt = clock;
    popups.push({ x: W / 2, y: rocket.y, text, color: CRASH, t: 0, big: true });
  }

  function step(dt) {
    clock += dt;
    const r = rocket;
    if (r.mode === "orbit") {
      const p = planets[r.planet];
      r.t += dt;
      r.angle += (SPEED / r.r) * r.dir * dt;
      r.x = p.x + Math.cos(r.angle) * r.r;
      r.y = p.y + Math.sin(r.angle) * r.r;
      const tx = -Math.sin(r.angle) * r.dir, ty = Math.cos(r.angle) * r.dir;
      r.heading = Math.atan2(ty, tx);
      // Autopilot: launch when the tangent line passes the next planet at (roughly) its gold ring.
      const next = planets[r.planet + 1];
      const dx = next.x - r.x, dy = next.y - r.y;
      const gap = Math.abs(dx * ty - dy * tx) - (next.ideal + r.aim);
      const ahead = dx * tx + dy * ty > 0;
      if (clock > manualUntil && r.t > 1.1 && ahead && r.lastGap !== null && Math.sign(gap) !== Math.sign(r.lastGap)) launch();
      r.lastGap = ahead ? gap : null;
    } else {
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      if (r.mode === "fly") {
        const next = planets[r.planet + 1];
        const d = Math.hypot(r.x - next.x, r.y - next.y);
        if (d < next.crash) {
          lose("CRASHED");
        } else if (d > r.lastDist && !r.passed) {
          r.passed = true;                       // closest pass: inside the ring means caught
          if (r.lastDist < next.capture) capture(next, r.lastDist);
          else lose("LOST IN SPACE");
        }
        if (r.mode === "fly") r.lastDist = d;
      } else if (clock - lostAt > 1.8) {
        best = Math.max(best, score);
        reset();
        return;
      }
    }
    r.flame = Math.max(0, r.flame - dt * 2.2);
    trail.push([r.x, r.y]);
    if (trail.length > 30) trail.shift();
    for (const p of planets) p.flash = Math.max(0, p.flash - dt * 1.5);
    for (const u of popups) u.t += dt;
    popups = popups.filter((u) => u.t < 1.4);
    if (rocket.mode !== "lost") camY += (targetCam() - camY) * Math.min(1, dt * 2.4);
  }

  function capture(p, d) {
    const r = rocket;
    r.mode = "orbit";
    r.planet += 1;
    r.r = d;
    r.angle = Math.atan2(r.y - p.y, r.x - p.x);
    r.dir = (r.x - p.x) * r.vy - (r.y - p.y) * r.vx >= 0 ? 1 : -1;
    r.t = 0;
    r.lastGap = null;
    r.aim = Math.random() < 0.7 ? 0 : rand(-6, 6);
    p.flash = 1;
    const perfect = Math.abs(d - p.ideal) < 3;
    score += perfect ? 3 : 1;
    if (perfect) popups.push({ x: p.x, y: p.y - p.capture - 4, text: "PERFECT", color: GOLD, t: 0 });
    showScore();
    while (planets.length - r.planet < 7) makePlanet(planets[planets.length - 1].y - rand(68, 84));
    if (r.planet > 2) { planets.shift(); r.planet -= 1; }
  }

  function circle(x, y, rad, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
  }

  function drawPlanet(p) {
    const x = p.x, y = p.y - camY;
    if (y < -70 || y > H + 70) return;
    const light = LIGHT[p.index % LIGHT.length], dark = DARK[p.index % DARK.length];
    ctx.globalAlpha = 0.07; circle(x, y, p.capture, light);
    ctx.globalAlpha = 0.28 + p.flash * 0.5;
    ctx.strokeStyle = light; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(x, y, p.capture, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.1 + p.flash * 0.15;
    ctx.strokeStyle = GOLD; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(x, y, p.ideal, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.4 + p.flash * 0.6; ctx.lineWidth = 1;
    const dashes = 28;
    for (let i = 0; i < dashes; i++) {
      const a = (i / dashes) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(x, y, p.ideal, a, a + (Math.PI * 2 / dashes) * 0.42); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    circle(x, y, p.body, dark);
    circle(x - p.body * 0.18, y - p.body * 0.18, p.body * 0.78, light);
    ctx.globalAlpha = 0.5; ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x, y, p.body - 1.6, -2.6, -1.4); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawRocket() {
    const r = rocket;
    if (r.mode === "lost" && Math.floor(clock * 8) % 2) return;
    ctx.save();
    ctx.translate(r.x, r.y - camY);
    ctx.rotate(r.heading);
    ctx.scale(0.42, 0.42);
    if (r.flame > 0.05) {
      const len = 8 + 12 * r.flame + Math.random() * 4;
      ctx.fillStyle = CRASH;
      ctx.beginPath(); ctx.moveTo(-12, -4); ctx.lineTo(-12 - len, 0); ctx.lineTo(-12, 4); ctx.fill();
      ctx.fillStyle = "#ffc857";
      ctx.beginPath(); ctx.moveTo(-12, -2.5); ctx.lineTo(-12 - len * 0.6, 0); ctx.lineTo(-12, 2.5); ctx.fill();
    }
    ctx.fillStyle = CRASH;
    ctx.beginPath(); ctx.moveTo(-9, -9); ctx.lineTo(-3, -5); ctx.lineTo(-9, -5); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-9, 9); ctx.lineTo(-3, 5); ctx.lineTo(-9, 5); ctx.fill();
    ctx.fillStyle = "#7d7399"; ctx.fillRect(-12, -3, 3, 6);
    ctx.fillStyle = "#ece8ff"; ctx.fillRect(-9, -5, 15, 10);
    ctx.fillStyle = CRASH;
    ctx.beginPath(); ctx.moveTo(6, -5); ctx.lineTo(14, 0); ctx.lineTo(6, 5); ctx.fill();
    circle(1, 0, 2.6, "#3fd3c4");
    ctx.restore();
  }

  function draw() {
    ctx.fillStyle = "#07051a";
    ctx.fillRect(0, 0, W, H);
    for (const s of stars) {
      const y = ((s.y - camY * s.depth) % H + H) % H;
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(clock * 1.1 + s.tw)) * (s.depth + 0.5);
      ctx.fillStyle = s.c;
      ctx.fillRect(Math.round(s.x), Math.round(y), 1, 1);
    }
    ctx.globalAlpha = 1;
    for (const p of planets) drawPlanet(p);
    for (let i = 0; i < trail.length; i++) {
      ctx.globalAlpha = (i / trail.length) * 0.55;
      ctx.fillStyle = "#ffc857";
      ctx.fillRect(Math.round(trail[i][0]), Math.round(trail[i][1] - camY), 1, 1);
    }
    ctx.globalAlpha = 1;
    drawRocket();
    ctx.font = '8px "Press Start 2P"';
    ctx.textAlign = "center";
    for (const u of popups) {
      ctx.globalAlpha = Math.min(1, 2.8 - u.t * 2);
      ctx.fillStyle = "#07051a";
      const y = Math.round(u.y - camY - u.t * (u.big ? 0 : 10));
      ctx.fillText(u.text, Math.round(u.x) + 1, y + 1);
      ctx.fillStyle = u.color;
      ctx.fillText(u.text, Math.round(u.x), y);
    }
    ctx.globalAlpha = 1;
  }

  reset();
  if (reduceMotion) {                              // one still frame a few hops in
    for (let i = 0; i < 60 * 10; i++) step(1 / 60);
    popups = [];
    document.fonts.ready.then(draw);
    return;
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    manualUntil = clock + HANDS_OFF;
    if (hintEl) hintEl.classList.add("used");
    launch();
  });

  let last = 0, running = true;
  function frame(time) {
    const dt = Math.min(0.05, (time - (last || time)) / 1000);
    last = time;
    if (running && !document.hidden) { step(dt); draw(); }
    requestAnimationFrame(frame);
  }
  new IntersectionObserver(([e]) => { running = e.isIntersecting; last = 0; }).observe(canvas);
  let resizeTimer, lastWidth = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === lastWidth) return;   // ignore mobile URL-bar height changes
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(reset, 200);
  });
  requestAnimationFrame(frame);
})();
