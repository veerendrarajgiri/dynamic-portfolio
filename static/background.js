/* ==========================================================================
   Full Interactive Space Background — HTML5 Canvas
   Features:
     1. 3D twinkling starfield (~120–180 stars) with depth parallax
     2. Cursor star glow + live mini-constellation lines (2–3 closest stars)
     3. Slow orbiting crescent moon along a wide elliptical arc
     4. Occasional diagonal shooting stars (every 20–40s)
     5. Minimalist vector rocket launch (15s after load, then every 120s)
     6. Accumulating rocky asteroids (every 180s, max 15) with zero-G cursor repel
     7. Click-to-ping radar ripple on empty background areas
   ========================================================================== */

(function () {
  "use strict";

  const canvas = document.getElementById("bg-canvas");
  if (!canvas || !canvas.getContext) return;

  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;

  const prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const MAX_DPR = 2;
  const GLOW_RADIUS = 120;
  const MAX_CONSTELLATION_LINES = 3;
  const ASTEROID_MAX = 15;
  const ASTEROID_REPEL_RADIUS = 115;

  // Timings (seconds)
  const SHOOTING_STAR_MIN_INTERVAL = 20;
  const SHOOTING_STAR_MAX_INTERVAL = 40;
  const ROCKET_INITIAL_DELAY = 15;
  const ROCKET_INTERVAL = 120;
  const ASTEROID_INTERVAL = 180;

  // Crisp white & cool-blue star palette
  const STAR_PALETTE = [
    { r: 237, g: 242, b: 255 },
    { r: 226, g: 232, b: 240 },
    { r: 191, g: 219, b: 254 },
    { r: 165, g: 210, b: 255 },
    { r: 248, g: 250, b: 252 },
  ];

  // Subtle lunar craters (normalized offsets relative to moon radius)
  const MOON_CRATERS = [
    { dx: -0.28, dy: -0.18, r: 0.14, a: 0.18 },
    { dx: -0.05, dy: 0.22, r: 0.11, a: 0.14 },
    { dx: 0.18, dy: -0.28, r: 0.08, a: 0.12 },
    { dx: -0.36, dy: 0.14, r: 0.07, a: 0.15 },
    { dx: 0.08, dy: 0.04, r: 0.16, a: 0.09 },
  ];

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = null;
  let lastTimestamp = 0;

  // In-memory state only (resets cleanly on reload/close)
  let stars = [];
  let shootingStars = [];
  let asteroids = [];
  let ripples = [];
  let activeRocket = null;

  // Event countdown timers (seconds)
  let nextShootingStarIn = randomRange(
    SHOOTING_STAR_MIN_INTERVAL,
    SHOOTING_STAR_MAX_INTERVAL
  );
  let nextRocketIn = ROCKET_INITIAL_DELAY;
  let nextAsteroidIn = ASTEROID_INTERVAL;

  // Moon orbit state (right edge -> top sky -> left edge -> continuous loop)
  let moonAngle = -0.35;
  const MOON_SPEED = (Math.PI * 2) / 95;

  // Cursor state
  const mouse = {
    x: -9999,
    y: -9999,
    active: false,
    normX: 0,
    normY: 0,
    smoothX: 0,
    smoothY: 0,
  };

  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  /* ==========================================================================
     Viewport & DPR Resize
     ========================================================================== */

  function computeStarCount(w, h) {
    const scaled = Math.round((w * h) / 9000);
    return Math.max(120, Math.min(180, scaled));
  }

  function createStar(w, h) {
    const depth = 0.2 + Math.random() * 0.8;
    const color = STAR_PALETTE[Math.floor(Math.random() * STAR_PALETTE.length)];
    const baseRadius = 0.55 + depth * 1.15 + Math.random() * 0.35;
    const baseOpacity = Math.min(0.82, 0.22 + depth * 0.42 + Math.random() * 0.14);

    return {
      nx: -0.04 + Math.random() * 1.08,
      ny: -0.04 + Math.random() * 1.08,
      depth,
      color,
      baseRadius,
      baseOpacity,
      twinkleSpeed: 0.6 + Math.random() * 1.4,
      twinklePhase: Math.random() * Math.PI * 2,
      driftX: (Math.random() - 0.5) * 0.0022 * depth,
      driftY: (Math.random() - 0.5) * 0.0014 * depth,
      glow: 0,
      screenX: Math.random() * w,
      screenY: Math.random() * h,
    };
  }

  function syncStarsCount() {
    const targetCount = computeStarCount(width, height);
    if (stars.length < targetCount) {
      const toAdd = targetCount - stars.length;
      for (let i = 0; i < toAdd; i += 1) {
        stars.push(createStar(width, height));
      }
    } else if (stars.length > targetCount) {
      stars.length = targetCount;
    }
  }

  function resize() {
    const prevW = width || window.innerWidth || 1280;
    const prevH = height || window.innerHeight || 720;

    width = window.innerWidth || document.documentElement.clientWidth || 1280;
    height = window.innerHeight || document.documentElement.clientHeight || 720;
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    syncStarsCount();

    // Scale existing asteroids proportionally inside new bounds
    if (asteroids.length > 0 && prevW > 0 && prevH > 0) {
      const sx = width / prevW;
      const sy = height / prevH;
      for (let i = 0; i < asteroids.length; i += 1) {
        const a = asteroids[i];
        a.x = Math.max(a.radius, Math.min(width - a.radius, a.x * sx));
        a.y = Math.max(a.radius, Math.min(height - a.radius, a.y * sy));
      }
    }
  }

  /* ==========================================================================
     1 & 2. Stars + Cursor Glow + Constellation Lines
     ========================================================================== */

  function drawStarsAndConstellation(dt, elapsedSec) {
    const maxParallaxX = 28;
    const maxParallaxY = 20;
    const maxDistSq = GLOW_RADIUS * GLOW_RADIUS;
    const nearby = [];

    for (let i = 0; i < stars.length; i += 1) {
      const s = stars[i];

      if (!prefersReducedMotion) {
        s.nx += s.driftX * dt;
        s.ny += s.driftY * dt;
        if (s.nx < -0.04) s.nx = 1.04;
        else if (s.nx > 1.04) s.nx = -0.04;
        if (s.ny < -0.04) s.ny = 1.04;
        else if (s.ny > 1.04) s.ny = -0.04;
      }

      const x = s.nx * width - mouse.smoothX * maxParallaxX * s.depth;
      const y = s.ny * height - mouse.smoothY * maxParallaxY * s.depth;
      s.screenX = x;
      s.screenY = y;

      let targetGlow = 0;
      if (mouse.active) {
        const dx = x - mouse.x;
        const dy = y - mouse.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < maxDistSq) {
          const dist = Math.sqrt(distSq);
          const proximity = 1 - dist / GLOW_RADIUS;
          targetGlow = proximity * proximity;
          nearby.push({ x, y, dist, proximity });
        }
      }

      const fadeRate = targetGlow > s.glow ? 10 : 4.2;
      s.glow += (targetGlow - s.glow) * Math.min(1, dt * fadeRate);
      if (s.glow < 0.002) s.glow = 0;
    }

    // Draw ultra-thin constellation lines first (no shadowBlur for crisp 60fps)
    if (mouse.active && nearby.length > 0) {
      nearby.sort((a, b) => a.dist - b.dist);
      const count = Math.min(MAX_CONSTELLATION_LINES, nearby.length);

      ctx.save();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 0.7;

      for (let i = 0; i < count; i += 1) {
        const pt = nearby[i];
        const lineAlpha = pt.proximity * 0.28;
        ctx.strokeStyle = `rgba(16, 185, 129, ${lineAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(mouse.x, mouse.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw stars (shadowBlur strictly on hovered stars)
    for (let i = 0; i < stars.length; i += 1) {
      const s = stars[i];
      const twinkle = prefersReducedMotion
        ? 1
        : 0.84 + Math.sin(elapsedSec * s.twinkleSpeed + s.twinklePhase) * 0.16;

      const radius = s.baseRadius + s.glow * 1.95;
      const alpha = Math.min(1, s.baseOpacity * twinkle + s.glow * 0.62);
      const { r, g, b } = s.color;

      ctx.beginPath();
      ctx.arc(s.screenX, s.screenY, radius, 0, Math.PI * 2);

      if (s.glow > 0.03) {
        ctx.shadowColor = `rgba(${r}, ${g}, ${b}, ${Math.min(0.95, 0.35 + s.glow * 0.6)})`;
        ctx.shadowBlur = 4 + s.glow * 15;
        ctx.fillStyle = `rgba(${Math.min(255, r + 15)}, ${Math.min(255, g + 15)}, 255, ${alpha})`;
      } else {
        ctx.shadowBlur = 0;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }

      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
  }

  /* ==========================================================================
     3. Orbiting Small Moon
     ========================================================================== */

  function drawMoon(elapsedSec) {
    const cx = width * 0.5;
    const cy = height * 0.52;
    const rx = Math.max(width * 0.44, 180);
    const ry = Math.max(height * 0.36, 150);

    const mx = cx + Math.cos(moonAngle) * rx - mouse.smoothX * 14;
    const my = cy + Math.sin(moonAngle) * ry - mouse.smoothY * 10;
    const radius = Math.max(15, Math.min(24, Math.min(width, height) * 0.026));
    const alphaPulse = 0.72 + Math.sin(elapsedSec * 0.5) * 0.04;

    ctx.save();
    ctx.globalAlpha = alphaPulse;

    // Soft outer atmospheric halo
    const halo = ctx.createRadialGradient(mx, my, radius * 0.7, mx, my, radius * 3.8);
    halo.addColorStop(0, "rgba(219, 234, 254, 0.20)");
    halo.addColorStop(0.45, "rgba(186, 214, 255, 0.07)");
    halo.addColorStop(1, "rgba(186, 214, 255, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, radius * 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Clipped lunar disc
    ctx.beginPath();
    ctx.arc(mx, my, radius, 0, Math.PI * 2);
    ctx.clip();

    const surface = ctx.createRadialGradient(
      mx - radius * 0.35,
      my - radius * 0.3,
      radius * 0.1,
      mx,
      my,
      radius * 1.15
    );
    surface.addColorStop(0, "#F8FAFC");
    surface.addColorStop(0.55, "#CBD5E1");
    surface.addColorStop(1, "#64748B");
    ctx.fillStyle = surface;
    ctx.fillRect(mx - radius, my - radius, radius * 2, radius * 2);

    // Faint craters
    for (let i = 0; i < MOON_CRATERS.length; i += 1) {
      const c = MOON_CRATERS[i];
      ctx.fillStyle = `rgba(51, 65, 85, ${c.a})`;
      ctx.beginPath();
      ctx.arc(mx + c.dx * radius, my + c.dy * radius, c.r * radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle crescent shadow
    const shadow = ctx.createRadialGradient(
      mx + radius * 0.62,
      my + radius * 0.18,
      radius * 0.12,
      mx + radius * 0.56,
      my + radius * 0.12,
      radius * 1.18
    );
    shadow.addColorStop(0, "rgba(10, 12, 18, 0.88)");
    shadow.addColorStop(0.58, "rgba(10, 12, 18, 0.52)");
    shadow.addColorStop(1, "rgba(10, 12, 18, 0)");
    ctx.fillStyle = shadow;
    ctx.fillRect(mx - radius, my - radius, radius * 2, radius * 2);

    ctx.restore();

    // Crisp rim highlight
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(mx, my, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /* ==========================================================================
     4. Shooting Stars (every 20–40 seconds)
     ========================================================================== */

  function spawnShootingStar() {
    const startX = randomRange(width * 0.08, width * 0.85);
    const startY = randomRange(height * 0.04, height * 0.38);
    const goingLeft = Math.random() < 0.35;
    const angle = goingLeft
      ? randomRange(Math.PI * 0.68, Math.PI * 0.82)
      : randomRange(Math.PI * 0.16, Math.PI * 0.3);
    const speed = randomRange(580, 820);

    shootingStars.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      length: randomRange(75, 130),
      age: 0,
      duration: randomRange(0.55, 0.8),
    });
  }

  function updateAndDrawShootingStars(dt) {
    if (!prefersReducedMotion) {
      nextShootingStarIn -= dt;
      if (nextShootingStarIn <= 0) {
        spawnShootingStar();
        nextShootingStarIn = randomRange(
          SHOOTING_STAR_MIN_INTERVAL,
          SHOOTING_STAR_MAX_INTERVAL
        );
      }
    }

    for (let i = shootingStars.length - 1; i >= 0; i -= 1) {
      const s = shootingStars[i];
      s.age += dt;
      if (s.age >= s.duration) {
        shootingStars.splice(i, 1);
        continue;
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;

      const t = s.age / s.duration;
      const alpha = Math.sin(t * Math.PI) * 0.85;
      const mag = Math.hypot(s.vx, s.vy) || 1;
      const tailX = s.x - (s.vx / mag) * s.length;
      const tailY = s.y - (s.vy / mag) * s.length;

      const grad = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
      grad.addColorStop(0, `rgba(248, 250, 252, ${alpha.toFixed(3)})`);
      grad.addColorStop(0.35, `rgba(186, 230, 253, ${(alpha * 0.5).toFixed(3)})`);
      grad.addColorStop(1, "rgba(186, 230, 253, 0)");

      ctx.save();
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();

      // Tiny bright head dot
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  /* ==========================================================================
     5. Minimalist Vector Rocket Launch (15s after load, then every 120s)
     ========================================================================== */

  function spawnRocket() {
    activeRocket = {
      t: 0,
      duration: 6.8,
      p0: { x: -45, y: height + 45 },
      p1: { x: width * 0.42, y: height * 0.28 },
      p2: { x: width + 55, y: -55 },
      trail: [],
    };
  }

  function quadPoint(p0, p1, p2, t) {
    const u = 1 - t;
    return {
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    };
  }

  function quadTangent(p0, p1, p2, t) {
    const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
    const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
    return Math.atan2(dy, dx);
  }

  function updateAndDrawRocket(dt) {
    if (!prefersReducedMotion) {
      nextRocketIn -= dt;
      if (nextRocketIn <= 0) {
        spawnRocket();
        nextRocketIn = ROCKET_INTERVAL;
      }
    }

    if (!activeRocket) return;

    const r = activeRocket;
    r.t += dt / r.duration;
    if (r.t >= 1) {
      activeRocket = null;
      return;
    }

    // Subtle ease-in-out progress for natural launch feel
    const eased = r.t * r.t * (3 - 2 * r.t);
    const pos = quadPoint(r.p0, r.p1, r.p2, eased);
    const angle = quadTangent(r.p0, r.p1, r.p2, eased);

    // Push exhaust trail segment
    r.trail.push({
      x: pos.x - Math.cos(angle) * 14,
      y: pos.y - Math.sin(angle) * 14,
      age: 0,
      maxAge: 0.9,
    });

    // Draw fading exhaust plume
    for (let i = r.trail.length - 1; i >= 0; i -= 1) {
      const p = r.trail[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        r.trail.splice(i, 1);
        continue;
      }
      const life = 1 - p.age / p.maxAge;
      const radius = 1.6 + (1 - life) * 5.2;
      ctx.fillStyle =
        life > 0.65
          ? `rgba(16, 185, 129, ${(life * 0.42).toFixed(3)})`
          : `rgba(186, 214, 255, ${(life * 0.22).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw minimalist vector rocket oriented along tangent
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.85;

    // Engine flame glow (subtle shadowBlur only on flame)
    const flameLen = 8 + Math.random() * 5;
    ctx.shadowColor = "rgba(16, 185, 129, 0.7)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "rgba(16, 185, 129, 0.85)";
    ctx.beginPath();
    ctx.moveTo(-11, -2.5);
    ctx.lineTo(-11 - flameLen, 0);
    ctx.lineTo(-11, 2.5);
    ctx.closePath();
    ctx.fill();

    // Fins
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#64748B";
    ctx.beginPath();
    ctx.moveTo(-10, -4);
    ctx.lineTo(-13.5, -8.5);
    ctx.lineTo(-4.5, -4);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-10, 4);
    ctx.lineTo(-13.5, 8.5);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();

    // Sleek fuselage
    ctx.fillStyle = "#E2E8F0";
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.quadraticCurveTo(6, -5, -10.5, -4.2);
    ctx.lineTo(-10.5, 4.2);
    ctx.quadraticCurveTo(6, 5, 13, 0);
    ctx.closePath();
    ctx.fill();

    // Nose accent
    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.quadraticCurveTo(9, -2.6, 5.5, -3.1);
    ctx.lineTo(5.5, 3.1);
    ctx.quadraticCurveTo(9, 2.6, 13, 0);
    ctx.closePath();
    ctx.fill();

    // Tiny porthole
    ctx.fillStyle = "#0A0A0A";
    ctx.beginPath();
    ctx.arc(0.5, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /* ==========================================================================
     6. Accumulating Asteroids with Zero-G Cursor Repel (every 180s, max 15)
     ========================================================================== */

  function createAsteroidShape(radius) {
    const sides = 7 + Math.floor(Math.random() * 4);
    const vertices = [];
    for (let i = 0; i < sides; i += 1) {
      const angle = (i / sides) * Math.PI * 2;
      const dist = radius * randomRange(0.76, 1.12);
      vertices.push({ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist });
    }
    return vertices;
  }

  function spawnAsteroid() {
    if (asteroids.length >= ASTEROID_MAX) return;

    const radius = randomRange(7, 13);
    const edge = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    let vx = 0;
    let vy = 0;

    if (edge === 0) {
      // top
      x = randomRange(radius, Math.max(radius + 10, width - radius));
      y = -radius;
      vx = randomRange(-18, 18);
      vy = randomRange(10, 24);
    } else if (edge === 1) {
      // right
      x = width + radius;
      y = randomRange(radius, Math.max(radius + 10, height - radius));
      vx = randomRange(-24, -10);
      vy = randomRange(-18, 18);
    } else if (edge === 2) {
      // bottom
      x = randomRange(radius, Math.max(radius + 10, width - radius));
      y = height + radius;
      vx = randomRange(-18, 18);
      vy = randomRange(-24, -10);
    } else {
      // left
      x = -radius;
      y = randomRange(radius, Math.max(radius + 10, height - radius));
      vx = randomRange(10, 24);
      vy = randomRange(-18, 18);
    }

    asteroids.push({
      x,
      y,
      vx,
      vy,
      radius,
      angle: randomRange(0, Math.PI * 2),
      spin: randomRange(-0.35, 0.35),
      vertices: createAsteroidShape(radius),
      opacity: randomRange(0.32, 0.5),
    });
  }

  function updateAndDrawAsteroids(dt) {
    if (!prefersReducedMotion) {
      nextAsteroidIn -= dt;
      if (nextAsteroidIn <= 0) {
        const count = Math.random() < 0.5 ? 1 : 2;
        for (let i = 0; i < count; i += 1) {
          spawnAsteroid();
        }
        nextAsteroidIn = ASTEROID_INTERVAL;
      }
    }

    for (let i = 0; i < asteroids.length; i += 1) {
      const a = asteroids[i];

      // Zero-G cursor repel
      if (mouse.active) {
        const dx = a.x - mouse.x;
        const dy = a.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01 && dist < ASTEROID_REPEL_RADIUS) {
          const force = (1 - dist / ASTEROID_REPEL_RADIUS) * 90;
          a.vx += (dx / dist) * force * dt;
          a.vy += (dy / dist) * force * dt;
        }
      }

      // Gentle speed clamp so zero-G motion stays calm
      const speed = Math.hypot(a.vx, a.vy);
      if (speed > 65) {
        a.vx = (a.vx / speed) * 65;
        a.vy = (a.vy / speed) * 65;
      }

      if (!prefersReducedMotion) {
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.angle += a.spin * dt;
      }

      // Gently bounce off viewport edges once inside
      if (a.x - a.radius < 0 && a.vx < 0) {
        a.x = a.radius;
        a.vx = Math.abs(a.vx) * 0.9;
      } else if (a.x + a.radius > width && a.vx > 0) {
        a.x = width - a.radius;
        a.vx = -Math.abs(a.vx) * 0.9;
      }

      if (a.y - a.radius < 0 && a.vy < 0) {
        a.y = a.radius;
        a.vy = Math.abs(a.vy) * 0.9;
      } else if (a.y + a.radius > height && a.vy > 0) {
        a.y = height - a.radius;
        a.vy = -Math.abs(a.vy) * 0.9;
      }

      // Draw stylized rocky polygon (no shadowBlur for performance)
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.globalAlpha = a.opacity;

      ctx.beginPath();
      for (let v = 0; v < a.vertices.length; v += 1) {
        const pt = a.vertices[v];
        if (v === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.closePath();

      ctx.fillStyle = "#27272A";
      ctx.fill();
      ctx.strokeStyle = "#71717A";
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Tiny rocky facet highlight
      ctx.fillStyle = "rgba(161, 161, 170, 0.25)";
      ctx.beginPath();
      ctx.arc(-a.radius * 0.22, -a.radius * 0.2, a.radius * 0.22, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  /* ==========================================================================
     7. Click-to-Ping Ripple (empty background areas only)
     ========================================================================== */

  function spawnRipple(x, y) {
    ripples.push({
      x,
      y,
      age: 0,
      duration: 1.05,
      maxRadius: 96,
    });
  }

  function updateAndDrawRipples(dt) {
    for (let i = ripples.length - 1; i >= 0; i -= 1) {
      const rp = ripples[i];
      rp.age += dt;
      if (rp.age >= rp.duration) {
        ripples.splice(i, 1);
        continue;
      }

      const t = rp.age / rp.duration;
      const eased = 1 - Math.pow(1 - t, 3);
      const radius = 6 + eased * rp.maxRadius;
      const alpha = (1 - t) * 0.42;

      ctx.save();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = `rgba(16, 185, 129, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (t > 0.12) {
        const innerRadius = 4 + Math.max(0, eased - 0.18) * rp.maxRadius * 0.72;
        ctx.strokeStyle = `rgba(226, 232, 240, ${(alpha * 0.45).toFixed(3)})`;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, innerRadius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ==========================================================================
     Main Animation Loop
     ========================================================================== */

  function renderFrame(dt, elapsedSec) {
    ctx.clearRect(0, 0, width, height);

    const parallaxEase = Math.min(1, dt * 4.5);
    mouse.smoothX += (mouse.normX - mouse.smoothX) * parallaxEase;
    mouse.smoothY += (mouse.normY - mouse.smoothY) * parallaxEase;

    if (!prefersReducedMotion) {
      moonAngle -= MOON_SPEED * dt;
      if (moonAngle < -Math.PI * 2) moonAngle += Math.PI * 2;
    }

    drawMoon(elapsedSec);
    drawStarsAndConstellation(dt, elapsedSec);
    updateAndDrawShootingStars(dt);
    updateAndDrawAsteroids(dt);
    updateAndDrawRocket(dt);
    updateAndDrawRipples(dt);
  }

  function loop(timestamp) {
    if (document.hidden) {
      rafId = null;
      return;
    }
    if (!lastTimestamp) lastTimestamp = timestamp;
    const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
    lastTimestamp = timestamp;

    renderFrame(dt, timestamp / 1000);
    rafId = window.requestAnimationFrame(loop);
  }

  function start() {
    if (rafId !== null) return;
    lastTimestamp = 0;
    rafId = window.requestAnimationFrame(loop);
  }

  /* ==========================================================================
     Event Listeners
     ========================================================================== */

  function onMouseMove(event) {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    mouse.active = true;
    mouse.normX = (event.clientX / Math.max(1, width) - 0.5) * 2;
    mouse.normY = (event.clientY / Math.max(1, height) - 0.5) * 2;
  }

  function onMouseLeave() {
    mouse.active = false;
    mouse.x = -9999;
    mouse.y = -9999;
    mouse.normX = 0;
    mouse.normY = 0;
  }

  function onBackgroundClick(event) {
    const target = event.target;
    if (
      target &&
      target.closest &&
      target.closest(
        "a, button, input, textarea, select, label, form, .card, .navbar, .tabs-bar, .footer, .feedback-banner, .inline-note"
      )
    ) {
      return;
    }
    spawnRipple(event.clientX, event.clientY);
  }

  function onVisibilityChange() {
    if (!document.hidden) {
      start();
    } else if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  let resizeTimer = null;
  function onResize() {
    if (resizeTimer) window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(resize, 60);
  }

  // Initialize
  resize();
  renderFrame(0, 0);

  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("mousemove", onMouseMove, { passive: true });
  document.addEventListener("click", onBackgroundClick, { passive: true });
  document.addEventListener("mouseleave", onMouseLeave, { passive: true });
  window.addEventListener("blur", onMouseLeave, { passive: true });
  document.addEventListener("visibilitychange", onVisibilityChange);

  start();
})();
