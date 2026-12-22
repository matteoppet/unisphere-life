/**
 * Self-hosted, CSP-safe 3D perspective "Vanta Dots" canvas background for the UniSphere Overview page.
 * Renders a tilted 3D undulating lattice of perspective-projected dots and subtle wave hairlines
 * over a transparent backing store so light/dark CSS theme surfaces show cleanly beneath.
 */

const LIGHT_PALETTE = {
  primaryRgb: '37, 99, 235',
  secondaryRgb: '100, 116, 139',
  lineRgb: '71, 85, 105',
  maxDotAlpha: 0.52,
  minDotAlpha: 0.08,
  lineAlpha: 0.095,
};

const DARK_PALETTE = {
  primaryRgb: '96, 165, 250',
  secondaryRgb: '148, 163, 184',
  lineRgb: '96, 165, 250',
  maxDotAlpha: 0.68,
  minDotAlpha: 0.12,
  lineAlpha: 0.12,
};

function resolvePalette(theme) {
  return theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function initVantaDots(canvas, options = {}) {
  const noop = {
    setTheme() {},
    destroy() {},
  };

  if (
    !canvas ||
    typeof canvas.getContext !== 'function' ||
    typeof window === 'undefined' ||
    typeof document === 'undefined'
  ) {
    return noop;
  }

  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return noop;

  let currentTheme = options.theme === 'dark' ? 'dark' : 'light';
  let palette = resolvePalette(currentTheme);

  const cols = options.cols ?? 28;
  const rows = options.rows ?? 22;
  const spacingX = options.spacing ?? 74;
  const spacingZ = options.spacing ?? 74;
  const totalPoints = cols * rows;

  // Reusable projection buffers to avoid per-frame allocations
  const projX = new Float32Array(totalPoints);
  const projY = new Float32Array(totalPoints);
  const projScale = new Float32Array(totalPoints);
  const projAlpha = new Float32Array(totalPoints);
  const projBlend = new Float32Array(totalPoints);

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let destroyed = false;
  let elapsed = 0;
  let lastTimestamp = 0;

  // Smooth pointer parallax (-1..1) and scroll offset
  let targetMouseX = 0;
  let targetMouseY = 0;
  let mouseX = 0;
  let mouseY = 0;
  let targetScroll = 0;
  let scrollDrift = 0;

  const motionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  const readReducedMotion = () =>
    Boolean(
      (motionQuery && motionQuery.matches) ||
        document.documentElement?.getAttribute('data-reduce-motion') === 'true'
    );
  let prefersReducedMotion = readReducedMotion();

  function updateCanvasSize() {
    width = Math.max(window.innerWidth || canvas.clientWidth || 1024, 320);
    height = Math.max(window.innerHeight || canvas.clientHeight || 720, 320);
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    const backingW = Math.round(width * dpr);
    const backingH = Math.round(height * dpr);
    if (canvas.width !== backingW || canvas.height !== backingH) {
      canvas.width = backingW;
      canvas.height = backingH;
    }
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function updateScroll() {
    const sy = typeof window.scrollY === 'number' ? window.scrollY : 0;
    const maxScroll = Math.max(
      (document.documentElement?.scrollHeight || height * 2) - height,
      height
    );
    targetScroll = clamp(sy / maxScroll, 0, 1);
  }

  function renderFrame(timeSec) {
    if (destroyed || width <= 0 || height <= 0) return;

    ctx.clearRect(0, 0, width, height);

    const fov = Math.max(580, Math.min(width, height) * 0.92);
    const cameraPitch = 0.44 + mouseY * 0.055 - scrollDrift * 0.05;
    const cameraYaw = mouseX * 0.075;
    const cosPitch = Math.cos(cameraPitch);
    const sinPitch = Math.sin(cameraPitch);
    const cosYaw = Math.cos(cameraYaw);
    const sinYaw = Math.sin(cameraYaw);

    const cameraHeight = 250 + scrollDrift * 45;
    const zOffset = 760;
    const centerX = width * 0.5;
    const centerY = height * 0.44;

    const halfGridW = ((cols - 1) * spacingX) * 0.5;
    const halfGridD = ((rows - 1) * spacingZ) * 0.5;
    const maxWorldRadius = Math.hypot(halfGridW, halfGridD);

    // 1. Project 3D undulating wave points into 2D viewport coordinates
    for (let r = 0; r < rows; r += 1) {
      const worldZBase = r * spacingZ - halfGridD;
      const rowNorm = r / (rows - 1); // 0 = near edge, 1 = far horizon

      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        const worldXBase = c * spacingX - halfGridW;

        // Multi-harmonic rolling wave surface matching Vanta Dots motion
        const waveA = Math.sin(worldXBase * 0.0052 + timeSec * 0.72) * 38;
        const waveB = Math.cos(worldZBase * 0.0058 - timeSec * 0.56) * 34;
        const waveC = Math.sin((worldXBase + worldZBase) * 0.0036 + timeSec * 0.42) * 20;
        const worldY = waveA + waveB + waveC + cameraHeight;

        // Apply pointer yaw around Y, then camera pitch around X
        const rx = worldXBase * cosYaw - worldZBase * sinYaw;
        const rzYaw = worldXBase * sinYaw + worldZBase * cosYaw;

        const ry = worldY * cosPitch - rzYaw * sinPitch;
        const rz = worldY * sinPitch + rzYaw * cosPitch + zOffset;

        if (rz <= -fov + 40) {
          projAlpha[idx] = 0;
          projScale[idx] = 0;
          continue;
        }

        const scale = fov / (fov + rz);
        const sx = centerX + rx * scale;
        const sy = centerY + ry * scale;

        projX[idx] = sx;
        projY[idx] = sy;
        projScale[idx] = scale;

        // Radial + viewport edge attenuation so dots dissolve cleanly near margins & horizon
        const radialRatio = Math.hypot(worldXBase, worldZBase) / maxWorldRadius;
        const radialFade = clamp(1 - Math.pow(radialRatio, 2.2), 0, 1);
        const depthFade = clamp(1.08 - rowNorm * 0.72, 0.12, 1);
        const edgeX = clamp(1 - Math.abs(sx - centerX) / (width * 0.62), 0, 1);
        const topFade = clamp((sy - height * 0.04) / (height * 0.24), 0, 1);

        projAlpha[idx] = radialFade * depthFade * Math.pow(edgeX, 0.65) * topFade;

        // Elevation mix (0 = slate valley, 1 = cobalt crest)
        const crest = clamp((38 - (waveA + waveB)) / 92 + 0.38, 0, 1);
        projBlend[idx] = crest;
      }
    }

    // 2. Draw delicate Vanta-style connecting wave hairlines along rows & selected depth links
    ctx.lineWidth = 0.85;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        const a0 = projAlpha[idx];
        if (a0 <= 0.04) continue;

        const x0 = projX[idx];
        const y0 = projY[idx];

        // Connect horizontally along wave ribbons
        if (c + 1 < cols) {
          const nextIdx = idx + 1;
          const a1 = projAlpha[nextIdx];
          if (a1 > 0.04) {
            const linkAlpha = Math.min(a0, a1) * palette.lineAlpha;
            if (linkAlpha > 0.008) {
              ctx.strokeStyle = `rgba(${palette.lineRgb}, ${linkAlpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(projX[nextIdx], projY[nextIdx]);
              ctx.stroke();
            }
          }
        }

        // Sparse depth cross-links every 2 columns for organic lattice texture
        if (r + 1 < rows && c % 2 === 0) {
          const depthIdx = (r + 1) * cols + c;
          const a2 = projAlpha[depthIdx];
          if (a2 > 0.06) {
            const linkAlpha = Math.min(a0, a2) * (palette.lineAlpha * 0.68);
            if (linkAlpha > 0.008) {
              ctx.strokeStyle = `rgba(${palette.secondaryRgb}, ${linkAlpha.toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(x0, y0);
              ctx.lineTo(projX[depthIdx], projY[depthIdx]);
              ctx.stroke();
            }
          }
        }
      }
    }

    // 3. Draw perspective-scaled dots (back to front so closer dots layer naturally)
    for (let r = rows - 1; r >= 0; r -= 1) {
      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        const visibility = projAlpha[idx];
        if (visibility <= 0.025) continue;

        const x = projX[idx];
        const y = projY[idx];
        if (x < -16 || x > width + 16 || y < -16 || y > height + 16) continue;

        const scale = projScale[idx];
        const radius = clamp(scale * 4.1, 1.05, 3.25);
        const alpha = lerp(palette.minDotAlpha, palette.maxDotAlpha, visibility);
        const isPrimary = projBlend[idx] > 0.48;
        const rgb = isPrimary ? palette.primaryRgb : palette.secondaryRgb;

        ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function stopLoop() {
    if (rafId && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
    }
    rafId = 0;
    lastTimestamp = 0;
  }

  function tick(timestamp) {
    if (destroyed || prefersReducedMotion || document.hidden) {
      rafId = 0;
      return;
    }

    if (!lastTimestamp) {
      lastTimestamp = timestamp;
    }
    const dt = Math.min((timestamp - lastTimestamp) * 0.001, 0.05);
    lastTimestamp = timestamp;
    elapsed += dt;

    mouseX = lerp(mouseX, targetMouseX, 0.06);
    mouseY = lerp(mouseY, targetMouseY, 0.06);
    scrollDrift = lerp(scrollDrift, targetScroll, 0.08);

    renderFrame(elapsed);
    rafId = window.requestAnimationFrame(tick);
  }

  function startLoop() {
    if (destroyed) return;
    if (prefersReducedMotion || typeof window.requestAnimationFrame !== 'function') {
      renderFrame(elapsed || 1.2);
      return;
    }
    if (!rafId && !document.hidden) {
      lastTimestamp = 0;
      rafId = window.requestAnimationFrame(tick);
    }
  }

  function handleResize() {
    updateCanvasSize();
    renderFrame(elapsed || 1.2);
  }

  function handlePointerMove(event) {
    if (prefersReducedMotion || width <= 0 || height <= 0) return;
    targetMouseX = clamp((event.clientX / width - 0.5) * 2, -1, 1);
    targetMouseY = clamp((event.clientY / height - 0.5) * 2, -1, 1);
  }

  function handlePointerLeave() {
    targetMouseX = 0;
    targetMouseY = 0;
  }

  function handleScroll() {
    updateScroll();
  }

  function handleVisibilityChange() {
    if (document.hidden) {
      stopLoop();
    } else {
      startLoop();
    }
  }

  function handleMotionChange() {
    prefersReducedMotion = readReducedMotion();
    stopLoop();
    if (prefersReducedMotion) {
      renderFrame(elapsed || 1.2);
    } else {
      startLoop();
    }
  }

  let attrObserver = null;
  if (typeof MutationObserver === 'function' && document.documentElement) {
    attrObserver = new MutationObserver(handleMotionChange);
    attrObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-reduce-motion'],
    });
  }

  updateCanvasSize();
  updateScroll();

  window.addEventListener('resize', handleResize, { passive: true });
  window.addEventListener('pointermove', handlePointerMove, { passive: true });
  window.addEventListener('pointerleave', handlePointerLeave, { passive: true });
  window.addEventListener('scroll', handleScroll, { passive: true });
  document.addEventListener('visibilitychange', handleVisibilityChange);
  if (motionQuery && typeof motionQuery.addEventListener === 'function') {
    motionQuery.addEventListener('change', handleMotionChange);
  }

  startLoop();

  return {
    setTheme(theme) {
      currentTheme = theme === 'dark' ? 'dark' : 'light';
      palette = resolvePalette(currentTheme);
      if (prefersReducedMotion || document.hidden || typeof window.requestAnimationFrame !== 'function') {
        renderFrame(elapsed || 1.2);
      }
    },
    destroy() {
      destroyed = true;
      stopLoop();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (motionQuery && typeof motionQuery.removeEventListener === 'function') {
        motionQuery.removeEventListener('change', handleMotionChange);
      }
      if (attrObserver) {
        attrObserver.disconnect();
        attrObserver = null;
      }
    },
  };
}
