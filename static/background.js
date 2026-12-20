/* ==========================================================================
   Theme-Aware Interactive Background Canvas
   Dark Mode (Night):
     - 3D twinkling starfield (~120–180 stars) with depth parallax
     - Cursor star glow + live mini-constellation lines (2–3 closest stars)
     - Slow orbiting crescent moon along a wide elliptical arc
     - Occasional diagonal shooting stars (every 20–40s)
     - Minimalist vector rocket launch (15s after load, then every 120s)
     - Accumulating rocky asteroids (every 180s, max 15) with zero-G cursor repel
   Light Mode (Daytime Sky):
     - Soft airy gradient (#DCEEFF -> #F0F7FF -> #FFFFFF)
     - Slow-moving warm glowing sun (right -> left) with diagonal 3D light rays
     - Dense layered multi-puff white clouds that gently part around the cursor
     - Minimalist silhouette bird flocks (2–5) with gentle flapping wings
   Transition:
     - Smooth ~1.2s Sunrise / Sunset cross-fade with horizon glow, setting/rising
       celestial bodies, and damped opacity easing.
   Shared:
     - Click-to-ping ripple on empty background areas.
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
  const CLOUD_REPEL_RADIUS = 175;
  const TRANSITION_DURATION = 1.2; // seconds for smooth sunrise/sunset

  // Night event timings (seconds)
  const SHOOTING_STAR_MIN_INTERVAL = 20;
  const SHOOTING_STAR_MAX_INTERVAL = 40;
  const ROCKET_INITIAL_DELAY = 15;
  const ROCKET_INTERVAL = 120;
  const ASTEROID_INTERVAL = 180;

  // Daytime event timings (seconds)
  const BIRD_MIN_INTERVAL = 10;
  const BIRD_MAX_INTERVAL = 22;

  const STAR_PALETTE = [
    { r: 237, g: 242, b: 255 },
    { r: 226, g: 232, b: 240 },
    { r: 191, g: 219, b: 254 },
    { r: 165, g: 210, b: 255 },
    { r: 248, g: 250, b: 252 },
  ];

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

  // Smooth Sunrise / Sunset factor: 0 = full Night, 1 = full Day
  const initialIsLight =
    document.documentElement.getAttribute("data-theme") === "light";
  let targetDay = initialIsLight ? 1 : 0;
  let dayFactor = targetDay;
  let transitionStartDay = targetDay;
  let transitionProgress = 1;

  // In-memory state (resets cleanly on reload)
  let stars = [];
  let shootingStars = [];
  let asteroids = [];
  let ripples = [];
  let activeRocket = null;

  let clouds = [];
  let birdFlocks = [];

  // Event countdown timers
  let nextShootingStarIn = randomRange(
    SHOOTING_STAR_MIN_INTERVAL,
    SHOOTING_STAR_MAX_INTERVAL
  );
  let nextRocketIn = ROCKET_INITIAL_DELAY;
  let nextAsteroidIn = ASTEROID_INTERVAL;
  let nextBirdFlockIn = 2.5;

  // Celestial orbit progress
  let moonAngle = -0.35;
  const MOON_SPEED = (Math.PI * 2) / 95;

  // Sun moves slowly across upper arc from right (0.0) to left (1.0)
  let sunProgress = 0.22;
  const SUN_SPEED = 1 / 140; // ~140 seconds per full sky crossing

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

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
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
      for (let i = 0; i < targetCount - stars.length; i += 1) {
        stars.push(createStar(width, height));
      }
    } else if (stars.length > targetCount) {
      stars.length = targetCount;
    }
  }

  /* ==========================================================================
     Daytime Clouds (dense, multi-puff, layered with cursor parting)
     ========================================================================== */

  function createCloud(nx) {
    const depth = randomRange(0.32, 1.0); // higher = closer, larger, faster
    const scale = lerp(0.62, 1.38, depth);
    const puffCount = 5 + Math.floor(Math.random() * 4);
    const puffs = [];

    // Wide organic horizontal distribution of soft overlapping puffs
    const baseSpan = 95 * scale;
    for (let i = 0; i < puffCount; i += 1) {
      const frac = puffCount > 1 ? i / (puffCount - 1) - 0.5 : 0;
      const arch = 1 - Math.abs(frac) * 1.45; // taller puffs in middle
      const rx = (28 + Math.random() * 24) * scale;
      const ry = (18 + Math.max(0.25, arch) * 20 + Math.random() * 8) * scale;
      puffs.push({
        ox: frac * baseSpan + randomRange(-12, 12) * scale,
        oy: -Math.max(0, arch) * 14 * scale + randomRange(-5, 7) * scale,
        rx,
        ry,
      });
    }

    return {
      x: nx * width,
      y: randomRange(height * 0.06, height * 0.78),
      depth,
      scale,
      speed: lerp(6, 20, depth) * randomRange(0.85, 1.15),
      opacity: lerp(0.45, 0.84, depth),
      puffs,
      // Cursor parting offset (smooth spring return)
      pushX: 0,
      pushY: 0,
    };
  }

  function ensureClouds() {
    const targetClouds = Math.max(13, Math.min(18, Math.round(width / 95)));
    if (clouds.length === 0) {
      for (let i = 0; i < targetClouds; i += 1) {
        clouds.push(createCloud(randomRange(-0.15, 1.15)));
      }
      // Sort back-to-front so closer clouds overlap distant ones cleanly
      clouds.sort((a, b) => a.depth - b.depth);
    } else if (clouds.length < targetClouds) {
      for (let i = 0; i < targetClouds - clouds.length; i += 1) {
        clouds.push(createCloud(randomRange(-0.15, 1.15)));
      }
      clouds.sort((a, b) => a.depth - b.depth);
    } else if (clouds.length > targetClouds) {
      clouds.length = targetClouds;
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
    ensureClouds();

    if (prevW > 0 && prevH > 0) {
      const sx = width / prevW;
      const sy = height / prevH;
      for (let i = 0; i < clouds.length; i += 1) {
        clouds[i].x *= sx;
        clouds[i].y *= sy;
      }
      for (let i = 0; i < asteroids.length; i += 1) {
        const a = asteroids[i];
        a.x = Math.max(a.radius, Math.min(width - a.radius, a.x * sx));
        a.y = Math.max(a.radius, Math.min(height - a.radius, a.y * sy));
      }
    }
  }

  /* ==========================================================================
     Sky Gradient & Smooth Sunrise / Sunset Wash
     ========================================================================== */

  function drawSkyBackground(day) {
    // Interpolate top, mid, and bottom sky colors smoothly between night (#0A0A0A) and day (#DCEEFF -> #F0F7FF -> #FFFFFF)
    const topR = Math.round(lerp(10, 212, day));
    const topG = Math.round(lerp(10, 232, day));
    const topB = Math.round(lerp(10, 255, day));

    const midR = Math.round(lerp(10, 240, day));
    const midG = Math.round(lerp(10, 247, day));
    const midB = Math.round(lerp(10, 255, day));

    const botR = Math.round(lerp(10, 255, day));
    const botG = Math.round(lerp(10, 255, day));
    const botB = Math.round(lerp(10, 255, day));

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, `rgb(${topR}, ${topG}, ${topB})`);
    grad.addColorStop(0.55, `rgb(${midR}, ${midG}, ${midB})`);
    grad.addColorStop(1, `rgb(${botR}, ${botG}, ${botB})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Warm golden sunrise/sunset horizon glow peaking halfway through the transition (day ~ 0.5)
    const horizonBell = Math.sin(day * Math.PI);
    if (horizonBell > 0.01) {
      const glowAlpha = horizonBell * 0.42;
      const horizonY = height * lerp(0.95, 0.72, day);
      const warm = ctx.createRadialGradient(
        width * 0.5,
        horizonY,
        10,
        width * 0.5,
        horizonY,
        Math.max(width, height) * 0.85
      );
      warm.addColorStop(0, `rgba(255, 204, 128, ${glowAlpha.toFixed(3)})`);
      warm.addColorStop(0.45, `rgba(251, 166, 118, ${(glowAlpha * 0.45).toFixed(3)})`);
      warm.addColorStop(1, "rgba(251, 146, 60, 0)");
      ctx.fillStyle = warm;
      ctx.fillRect(0, 0, width, height);
    }
  }

  /* ==========================================================================
     Daytime: Slow-Moving Sun & Volumetric 3D Light Rays
     ========================================================================== */

  function drawSunAndRays(dt, elapsedSec, dayAlpha) {
    if (dayAlpha <= 0.01) return;

    if (!prefersReducedMotion && targetDay > 0.5) {
      sunProgress += SUN_SPEED * dt;
      if (sunProgress > 1.08) sunProgress = -0.08;
    }

    // Arc across upper sky from right (sunProgress=0) to left (sunProgress=1)
    const sxBase = width * (0.94 - sunProgress * 0.88);
    const arcLift = Math.sin(Math.max(0, Math.min(1, sunProgress)) * Math.PI);
    const syBase = height * (0.28 - arcLift * 0.14);

    // Smooth sunrise / sunset vertical travel (drops below horizon at night)
    const riseOffset = (1 - dayAlpha) * (height * 0.72);
    const sx = sxBase - mouse.smoothX * 16;
    const sy = syBase + riseOffset - mouse.smoothY * 10;
    const radius = Math.max(24, Math.min(38, Math.min(width, height) * 0.042));

    ctx.save();
    ctx.globalAlpha = dayAlpha;

    // 1. Soft diagonal volumetric 3D light rays extending down-left
    const rayCount = 6;
    for (let i = 0; i < rayCount; i += 1) {
      const spread = (i - (rayCount - 1) / 2) * 0.15;
      const sway = prefersReducedMotion ? 0 : Math.sin(elapsedSec * 0.25 + i * 1.3) * 0.025;
      const angle = Math.PI * 0.68 + spread + sway;
      const length = Math.max(width, height) * 1.05;
      const halfWidthStart = radius * 0.65;
      const halfWidthEnd = radius * (3.6 + (i % 2) * 1.5);

      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      const px = -dy;
      const py = dx;

      const x1 = sx + dx * length;
      const y1 = sy + dy * length;

      const rayAlpha = (0.045 + (i % 2) * 0.022) * dayAlpha;
      const rayGrad = ctx.createLinearGradient(sx, sy, x1, y1);
      rayGrad.addColorStop(0, `rgba(255, 244, 214, ${(rayAlpha * 1.9).toFixed(3)})`);
      rayGrad.addColorStop(0.45, `rgba(255, 248, 225, ${rayAlpha.toFixed(3)})`);
      rayGrad.addColorStop(1, "rgba(255, 255, 255, 0)");

      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(sx + px * halfWidthStart, sy + py * halfWidthStart);
      ctx.lineTo(x1 + px * halfWidthEnd, y1 + py * halfWidthEnd);
      ctx.lineTo(x1 - px * halfWidthEnd, y1 - py * halfWidthEnd);
      ctx.lineTo(sx - px * halfWidthStart, sy - py * halfWidthStart);
      ctx.closePath();
      ctx.fill();
    }

    // 2. Wide warm atmospheric halo around sun
    const halo = ctx.createRadialGradient(sx, sy, radius * 0.4, sx, sy, radius * 5.2);
    halo.addColorStop(0, "rgba(254, 240, 199, 0.72)");
    halo.addColorStop(0.28, "rgba(253, 224, 152, 0.28)");
    halo.addColorStop(0.65, "rgba(255, 237, 213, 0.08)");
    halo.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sx, sy, radius * 5.2, 0, Math.PI * 2);
    ctx.fill();

    // 3. Crisp glowing sun disc
    const disc = ctx.createRadialGradient(
      sx - radius * 0.18,
      sy - radius * 0.18,
      radius * 0.1,
      sx,
      sy,
      radius
    );
    disc.addColorStop(0, "#FFFFFF");
    disc.addColorStop(0.55, "#FEF3C7");
    disc.addColorStop(1, "#FCD34D");
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /* ==========================================================================
     Daytime: Dense Interactive Multi-Puff Clouds (part smoothly on cursor hover)
     ========================================================================== */

  function updateAndDrawClouds(dt, dayAlpha) {
    if (dayAlpha <= 0.01) return;

    for (let i = 0; i < clouds.length; i += 1) {
      const c = clouds[i];

      if (!prefersReducedMotion) {
        c.x += c.speed * dt;
        const wrapMargin = 180 * c.scale;
        if (c.x - wrapMargin > width) {
          c.x = -wrapMargin;
          c.y = randomRange(height * 0.06, height * 0.78);
        }
      }

      // Base parallax position
      const drawBaseX = c.x - mouse.smoothX * 26 * c.depth;
      const drawBaseY = c.y - mouse.smoothY * 14 * c.depth;

      // Gentle cursor parting physics (push away when cursor nears, spring back smoothly)
      let targetPushX = 0;
      let targetPushY = 0;
      if (mouse.active && dayAlpha > 0.35) {
        const dx = drawBaseX + c.pushX - mouse.x;
        const dy = drawBaseY + c.pushY - mouse.y;
        const dist = Math.hypot(dx, dy);
        const radius = CLOUD_REPEL_RADIUS * (0.85 + c.depth * 0.3);
        if (dist > 0.01 && dist < radius) {
          const strength = Math.pow(1 - dist / radius, 1.5);
          const maxShift = 68 * c.depth;
          targetPushX = (dx / dist) * maxShift * strength;
          targetPushY = (dy / dist) * (maxShift * 0.65) * strength;
        }
      }

      c.pushX += (targetPushX - c.pushX) * Math.min(1, dt * (targetPushX !== 0 ? 5.2 : 1.9));
      c.pushY += (targetPushY - c.pushY) * Math.min(1, dt * (targetPushY !== 0 ? 5.2 : 1.9));

      const cx = drawBaseX + c.pushX;
      const cy = drawBaseY + c.pushY + (1 - dayAlpha) * 28;

      ctx.save();
      ctx.globalAlpha = c.opacity * dayAlpha;

      // Subtle cool sky underside shadow for 3D puff volume
      ctx.fillStyle = "rgba(219, 234, 254, 0.55)";
      ctx.beginPath();
      for (let p = 0; p < c.puffs.length; p += 1) {
        const pf = c.puffs[p];
        ctx.moveTo(cx + pf.ox + pf.rx, cy + pf.oy + 5 * c.scale);
        ctx.ellipse(
          cx + pf.ox,
          cy + pf.oy + 5 * c.scale,
          pf.rx * 0.96,
          pf.ry * 0.88,
          0,
          0,
          Math.PI * 2
        );
      }
      ctx.fill();

      // Soft sunlit white cloud puffs
      ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
      ctx.beginPath();
      for (let p = 0; p < c.puffs.length; p += 1) {
        const pf = c.puffs[p];
        ctx.moveTo(cx + pf.ox + pf.rx, cy + pf.oy);
        ctx.ellipse(cx + pf.ox, cy + pf.oy, pf.rx, pf.ry, 0, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.restore();
    }
  }

  /* ==========================================================================
     Daytime: Periodic Minimalist Flocks of Birds (2–5 birds)
     ========================================================================== */

  function spawnBirdFlock() {
    const count = 2 + Math.floor(Math.random() * 4); // 2–5 birds
    const goingRight = Math.random() < 0.65;
    const baseY = randomRange(height * 0.12, height * 0.45);
    const startX = goingRight ? -50 : width + 50;
    const baseSpeed = randomRange(52, 82) * (goingRight ? 1 : -1);

    const birds = [];
    for (let i = 0; i < count; i += 1) {
      birds.push({
        x: startX + randomRange(-48, 48),
        y: baseY + randomRange(-26, 26),
        vx: baseSpeed * randomRange(0.92, 1.08),
        vy: randomRange(-6, 6),
        size: randomRange(4.8, 7.8),
        flapSpeed: randomRange(5.2, 7.2),
        flapPhase: Math.random() * Math.PI * 2,
      });
    }

    birdFlocks.push({ birds });
  }

  function updateAndDrawBirds(dt, elapsedSec, dayAlpha) {
    if (dayAlpha > 0.45 && !prefersReducedMotion) {
      nextBirdFlockIn -= dt;
      if (nextBirdFlockIn <= 0) {
        spawnBirdFlock();
        nextBirdFlockIn = randomRange(BIRD_MIN_INTERVAL, BIRD_MAX_INTERVAL);
      }
    }

    if (dayAlpha <= 0.01 || birdFlocks.length === 0) return;

    ctx.save();
    ctx.strokeStyle = `rgba(51, 65, 85, ${(0.52 * dayAlpha).toFixed(3)})`;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    for (let f = birdFlocks.length - 1; f >= 0; f -= 1) {
      const flock = birdFlocks[f];
      let alive = 0;

      for (let i = 0; i < flock.birds.length; i += 1) {
        const b = flock.birds[i];
        if (!prefersReducedMotion) {
          b.x += b.vx * dt;
          b.y += b.vy * dt + Math.sin(elapsedSec * 1.4 + b.flapPhase) * 0.12;
        }

        if (b.x > -110 && b.x < width + 110 && b.y > -80 && b.y < height + 80) {
          alive += 1;
        }

        const flap = prefersReducedMotion
          ? 0.3
          : Math.sin(elapsedSec * b.flapSpeed + b.flapPhase);
        const wingY = -flap * b.size * 0.72;
        const tipX = b.size;

        ctx.lineWidth = Math.max(1.1, b.size * 0.18);
        ctx.beginPath();
        ctx.moveTo(b.x - tipX, b.y + wingY);
        ctx.quadraticCurveTo(b.x - tipX * 0.45, b.y - b.size * 0.25, b.x, b.y);
        ctx.quadraticCurveTo(b.x + tipX * 0.45, b.y - b.size * 0.25, b.x + tipX, b.y + wingY);
        ctx.stroke();
      }

      if (alive === 0) {
        birdFlocks.splice(f, 1);
      }
    }

    ctx.restore();
  }

  /* ==========================================================================
     Nighttime: Stars + Cursor Glow + Constellation Lines
     ========================================================================== */

  function drawStarsAndConstellation(dt, elapsedSec, nightAlpha) {
    if (nightAlpha <= 0.01) return;

    const maxParallaxX = 28;
    const maxParallaxY = 20;
    const maxDistSq = GLOW_RADIUS * GLOW_RADIUS;
    const nearby = [];
    const setDrop = (1 - nightAlpha) * (height * 0.22);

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
      const y = s.ny * height - mouse.smoothY * maxParallaxY * s.depth + setDrop * s.depth;
      s.screenX = x;
      s.screenY = y;

      let targetGlow = 0;
      if (mouse.active && nightAlpha > 0.35) {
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

    if (mouse.active && nearby.length > 0 && nightAlpha > 0.35) {
      nearby.sort((a, b) => a.dist - b.dist);
      const count = Math.min(MAX_CONSTELLATION_LINES, nearby.length);

      ctx.save();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 0.7;

      for (let i = 0; i < count; i += 1) {
        const pt = nearby[i];
        const lineAlpha = pt.proximity * 0.28 * nightAlpha;
        ctx.strokeStyle = `rgba(16, 185, 129, ${lineAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(mouse.x, mouse.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = 0; i < stars.length; i += 1) {
      const s = stars[i];
      const twinkle = prefersReducedMotion
        ? 1
        : 0.84 + Math.sin(elapsedSec * s.twinkleSpeed + s.twinklePhase) * 0.16;

      const radius = s.baseRadius + s.glow * 1.95;
      const alpha = Math.min(1, (s.baseOpacity * twinkle + s.glow * 0.62) * nightAlpha);
      const { r, g, b } = s.color;

      ctx.beginPath();
      ctx.arc(s.screenX, s.screenY, radius, 0, Math.PI * 2);

      if (s.glow > 0.03 && nightAlpha > 0.35) {
        ctx.shadowColor = `rgba(${r}, ${g}, ${b}, ${(Math.min(0.95, 0.35 + s.glow * 0.6) * nightAlpha).toFixed(3)})`;
        ctx.shadowBlur = 4 + s.glow * 15;
        ctx.fillStyle = `rgba(${Math.min(255, r + 15)}, ${Math.min(255, g + 15)}, 255, ${alpha.toFixed(3)})`;
      } else {
        ctx.shadowBlur = 0;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
      }

      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.shadowColor = "transparent";
  }

  /* ==========================================================================
     Nighttime: Orbiting Small Moon (drops smoothly below horizon on sunrise)
     ========================================================================== */

  function drawMoon(elapsedSec, nightAlpha) {
    if (nightAlpha <= 0.01) return;

    const cx = width * 0.5;
    const cy = height * 0.52;
    const rx = Math.max(width * 0.44, 180);
    const ry = Math.max(height * 0.36, 150);

    const dropOffset = (1 - nightAlpha) * (height * 0.68);
    const mx = cx + Math.cos(moonAngle) * rx - mouse.smoothX * 14;
    const my = cy + Math.sin(moonAngle) * ry - mouse.smoothY * 10 + dropOffset;
    const radius = Math.max(15, Math.min(24, Math.min(width, height) * 0.026));
    const alphaPulse = (0.72 + Math.sin(elapsedSec * 0.5) * 0.04) * nightAlpha;

    ctx.save();
    ctx.globalAlpha = alphaPulse;

    const halo = ctx.createRadialGradient(mx, my, radius * 0.7, mx, my, radius * 3.8);
    halo.addColorStop(0, "rgba(219, 234, 254, 0.20)");
    halo.addColorStop(0.45, "rgba(186, 214, 255, 0.07)");
    halo.addColorStop(1, "rgba(186, 214, 255, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mx, my, radius * 3.8, 0, Math.PI * 2);
    ctx.fill();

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

    for (let i = 0; i < MOON_CRATERS.length; i += 1) {
      const c = MOON_CRATERS[i];
      ctx.fillStyle = `rgba(51, 65, 85, ${c.a})`;
      ctx.beginPath();
      ctx.arc(mx + c.dx * radius, my + c.dy * radius, c.r * radius, 0, Math.PI * 2);
      ctx.fill();
    }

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

    ctx.save();
    ctx.globalAlpha = 0.24 * nightAlpha;
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(mx, my, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /* ==========================================================================
     Nighttime: Shooting Stars, Rocket & Asteroids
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

  function updateAndDrawShootingStars(dt, nightAlpha) {
    if (nightAlpha > 0.5 && !prefersReducedMotion) {
      nextShootingStarIn -= dt;
      if (nextShootingStarIn <= 0) {
        spawnShootingStar();
        nextShootingStarIn = randomRange(
          SHOOTING_STAR_MIN_INTERVAL,
          SHOOTING_STAR_MAX_INTERVAL
        );
      }
    }

    if (nightAlpha <= 0.01) return;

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
      const alpha = Math.sin(t * Math.PI) * 0.85 * nightAlpha;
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

      ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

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

  function updateAndDrawRocket(dt, nightAlpha) {
    if (nightAlpha > 0.5 && !prefersReducedMotion) {
      nextRocketIn -= dt;
      if (nextRocketIn <= 0) {
        spawnRocket();
        nextRocketIn = ROCKET_INTERVAL;
      }
    }

    if (!activeRocket || nightAlpha <= 0.01) return;

    const r = activeRocket;
    r.t += dt / r.duration;
    if (r.t >= 1) {
      activeRocket = null;
      return;
    }

    const eased = r.t * r.t * (3 - 2 * r.t);
    const pos = quadPoint(r.p0, r.p1, r.p2, eased);
    const angle = quadTangent(r.p0, r.p1, r.p2, eased);

    r.trail.push({
      x: pos.x - Math.cos(angle) * 14,
      y: pos.y - Math.sin(angle) * 14,
      age: 0,
      maxAge: 0.9,
    });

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
          ? `rgba(16, 185, 129, ${(life * 0.42 * nightAlpha).toFixed(3)})`
          : `rgba(186, 214, 255, ${(life * 0.22 * nightAlpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.85 * nightAlpha;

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

    ctx.fillStyle = "#E2E8F0";
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.quadraticCurveTo(6, -5, -10.5, -4.2);
    ctx.lineTo(-10.5, 4.2);
    ctx.quadraticCurveTo(6, 5, 13, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#10B981";
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.quadraticCurveTo(9, -2.6, 5.5, -3.1);
    ctx.lineTo(5.5, 3.1);
    ctx.quadraticCurveTo(9, 2.6, 13, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#0A0A0A";
    ctx.beginPath();
    ctx.arc(0.5, 0, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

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
      x = randomRange(radius, Math.max(radius + 10, width - radius));
      y = -radius;
      vx = randomRange(-18, 18);
      vy = randomRange(10, 24);
    } else if (edge === 1) {
      x = width + radius;
      y = randomRange(radius, Math.max(radius + 10, height - radius));
      vx = randomRange(-24, -10);
      vy = randomRange(-18, 18);
    } else if (edge === 2) {
      x = randomRange(radius, Math.max(radius + 10, width - radius));
      y = height + radius;
      vx = randomRange(-18, 18);
      vy = randomRange(-24, -10);
    } else {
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

  function updateAndDrawAsteroids(dt, nightAlpha) {
    if (nightAlpha > 0.5 && !prefersReducedMotion) {
      nextAsteroidIn -= dt;
      if (nextAsteroidIn <= 0) {
        const count = Math.random() < 0.5 ? 1 : 2;
        for (let i = 0; i < count; i += 1) {
          spawnAsteroid();
        }
        nextAsteroidIn = ASTEROID_INTERVAL;
      }
    }

    if (nightAlpha <= 0.01) return;

    for (let i = 0; i < asteroids.length; i += 1) {
      const a = asteroids[i];

      if (mouse.active && nightAlpha > 0.35) {
        const dx = a.x - mouse.x;
        const dy = a.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.01 && dist < ASTEROID_REPEL_RADIUS) {
          const force = (1 - dist / ASTEROID_REPEL_RADIUS) * 90;
          a.vx += (dx / dist) * force * dt;
          a.vy += (dy / dist) * force * dt;
        }
      }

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

      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.globalAlpha = a.opacity * nightAlpha;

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

      ctx.fillStyle = "rgba(161, 161, 170, 0.25)";
      ctx.beginPath();
      ctx.arc(-a.radius * 0.22, -a.radius * 0.2, a.radius * 0.22, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  /* ==========================================================================
     Shared: Click-to-Ping Ripple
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

  function updateAndDrawRipples(dt, day) {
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
      const alpha = (1 - t) * lerp(0.42, 0.34, day);

      ctx.save();
      ctx.lineWidth = 1.15;
      ctx.strokeStyle =
        day > 0.5
          ? `rgba(5, 150, 105, ${alpha.toFixed(3)})`
          : `rgba(16, 185, 129, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      if (t > 0.12) {
        const innerRadius = 4 + Math.max(0, eased - 0.18) * rp.maxRadius * 0.72;
        ctx.strokeStyle =
          day > 0.5
            ? `rgba(100, 116, 139, ${(alpha * 0.45).toFixed(3)})`
            : `rgba(226, 232, 240, ${(alpha * 0.45).toFixed(3)})`;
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
    // Advance smooth ~1.2s sunrise/sunset transition
    if (transitionProgress < 1) {
      if (prefersReducedMotion) {
        transitionProgress = 1;
        dayFactor = targetDay;
      } else {
        transitionProgress = Math.min(1, transitionProgress + dt / TRANSITION_DURATION);
        dayFactor = lerp(transitionStartDay, targetDay, easeInOutCubic(transitionProgress));
      }
    }

    const dayAlpha = dayFactor;
    const nightAlpha = 1 - dayFactor;

    const parallaxEase = Math.min(1, dt * 4.5);
    mouse.smoothX += (mouse.normX - mouse.smoothX) * parallaxEase;
    mouse.smoothY += (mouse.normY - mouse.smoothY) * parallaxEase;

    if (!prefersReducedMotion) {
      moonAngle -= MOON_SPEED * dt;
      if (moonAngle < -Math.PI * 2) moonAngle += Math.PI * 2;
    }

    // 1. Sky backdrop + sunrise/sunset horizon wash
    drawSkyBackground(dayFactor);

    // 2. Night layer (smoothly fades and sets downward on sunrise)
    if (nightAlpha > 0.01) {
      drawMoon(elapsedSec, nightAlpha);
      drawStarsAndConstellation(dt, elapsedSec, nightAlpha);
      updateAndDrawShootingStars(dt, nightAlpha);
      updateAndDrawAsteroids(dt, nightAlpha);
      updateAndDrawRocket(dt, nightAlpha);
    }

    // 3. Day layer (smoothly rises and blooms on sunrise)
    if (dayAlpha > 0.01) {
      drawSunAndRays(dt, elapsedSec, dayAlpha);
      updateAndDrawClouds(dt, dayAlpha);
      updateAndDrawBirds(dt, elapsedSec, dayAlpha);
    }

    // 4. Shared click-to-ping ripple
    updateAndDrawRipples(dt, dayFactor);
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

  function onThemeChange(event) {
    const next = event && event.detail && event.detail.theme;
    const nextTarget = next === "light" ? 1 : 0;
    if (nextTarget === targetDay) return;

    targetDay = nextTarget;
    transitionStartDay = dayFactor;
    transitionProgress = prefersReducedMotion ? 1 : 0;

    if (prefersReducedMotion) {
      dayFactor = targetDay;
    }

    // Schedule a bird flock shortly after sunrise so daytime feels alive right away
    if (targetDay === 1 && birdFlocks.length === 0) {
      nextBirdFlockIn = 1.6;
    }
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

  resize();
  if (initialIsLight) {
    spawnBirdFlock();
  }
  renderFrame(0, 0);

  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("mousemove", onMouseMove, { passive: true });
  window.addEventListener("themechange", onThemeChange);
  document.addEventListener("click", onBackgroundClick, { passive: true });
  document.addEventListener("mouseleave", onMouseLeave, { passive: true });
  window.addEventListener("blur", onMouseLeave, { passive: true });
  document.addEventListener("visibilitychange", onVisibilityChange);

  start();
})();
