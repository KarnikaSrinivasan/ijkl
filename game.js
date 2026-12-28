// G0249: Broken Doll - Single-Screen 2D Survival Horror
(() => {
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const startScreen = document.getElementById('startScreen');
  const gameOverScreen = document.getElementById('gameOverScreen');
  const victoryScreen = document.getElementById('victoryScreen');
  const deathReasonEl = document.getElementById('deathReason');
  const victoryStatsEl = document.getElementById('victoryStats');

  document.getElementById('startBtn').addEventListener('click', startGame);
  document.getElementById('retryBtn').addEventListener('click', startGame);
  document.getElementById('playAgainBtn').addEventListener('click', startGame);

  const W = canvas.width;
  const H = canvas.height;

  // --- Web Audio API (Procedural Horror Soundscape) ---
  let audioCtx = null;
  function initAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function playTone(freq, type, duration, vol = 0.1) {
    if (!audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(vol, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  function playPickupSound() {
    playTone(660, 'sine', 0.15, 0.12);
    setTimeout(() => playTone(880, 'sine', 0.25, 0.12), 80);
  }

  function playScareSound() {
    playTone(110, 'sawtooth', 0.4, 0.18);
    playTone(117, 'square', 0.4, 0.12);
  }

  function playWinSound() {
    playTone(440, 'triangle', 0.2, 0.12);
    setTimeout(() => playTone(554, 'triangle', 0.2, 0.12), 120);
    setTimeout(() => playTone(659, 'triangle', 0.4, 0.14), 240);
  }

  // --- Input State ---
  const keys = {};
  const mouse = { x: W / 2, y: H / 2 };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (!keys[k]) {
      keys[k] = true;
      if (gameState === 'playing') {
        if (k === 'f') {
          if (player.battery > 0) {
            player.flashlightOn = !player.flashlightOn;
            playTone(320, 'square', 0.05, 0.05);
          }
        } else if (k === 'e') {
          handleInteract();
        }
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * W;
    mouse.y = ((e.clientY - rect.top) / rect.height) * H;
  });

  // --- Map & Level Layout (Single-Screen Manor) ---
  // Walls: { x, y, w, h }
  const walls = [
    // Outer boundary
    { x: 0, y: 0, w: W, h: 24 },
    { x: 0, y: H - 24, w: W, h: 24 },
    { x: 0, y: 0, w: 24, h: H },
    { x: W - 24, y: 0, w: 24, h: H },

    // Top-left Nursery
    { x: 240, y: 24, w: 20, h: 160 },
    { x: 24, y: 230, w: 150, h: 20 },

    // Top-right Dollmaker Workshop
    { x: 640, y: 24, w: 20, h: 180 },
    { x: 740, y: 200, w: 196, h: 20 },

    // Center Grand Hall pillars & dividers
    { x: 380, y: 180, w: 200, h: 20 },
    { x: 470, y: 200, w: 20, h: 110 },

    // Bottom-left Study
    { x: 220, y: 400, w: 20, h: 216 },
    { x: 24, y: 400, w: 130, h: 20 },

    // Bottom-right Cellar / Storage
    { x: 660, y: 390, w: 20, h: 150 },
    { x: 740, y: 390, w: 196, h: 20 },

    // Center-bottom obstacles
    { x: 380, y: 430, w: 180, h: 20 },
  ];

  // Wardrobes (Hiding spots)
  const wardrobes = [
    { x: 40, y: 40, w: 36, h: 48 },
    { x: 884, y: 40, w: 36, h: 48 },
    { x: 40, y: 550, w: 36, h: 48 },
    { x: 884, y: 550, w: 36, h: 48 },
    { x: 462, y: 325, w: 36, h: 36 },
  ];

  // Exit Gate (Top center)
  const exitGate = { x: 440, y: 24, w: 80, h: 18 };

  // --- Game Entities ---
  let gameState = 'menu'; // 'menu' | 'playing' | 'gameover' | 'victory'
  let startTime = 0;
  let elapsedTime = 0;
  let lastFrame = 0;
  let statusMessage = '';
  let statusTimer = 0;

  let player = {};
  let brassKeys = [];
  let batteries = [];
  let dolls = [];
  let dustMotes = [];

  function resetEntities() {
    player = {
      x: 480,
      y: 560,
      r: 12,
      speed: 145,
      sprintSpeed: 225,
      angle: -Math.PI / 2,
      stamina: 100,
      battery: 100,
      flashlightOn: true,
      hiding: false,
      keysCollected: 0,
      noiseLevel: 0,
    };

    brassKeys = [
      { x: 95, y: 95, collected: false },
      { x: 860, y: 110, collected: false },
      { x: 100, y: 520, collected: false },
    ];

    batteries = [
      { x: 860, y: 500, collected: false },
      { x: 480, y: 120, collected: false },
    ];

    dolls = [
      // The Porcelain Matriarch (chases by sight & sound, never freezes)
      {
        name: 'Matriarch',
        x: 480,
        y: 110,
        r: 14,
        speed: 82,
        chaseSpeed: 132,
        isMatriarch: true,
        state: 'patrol', // 'patrol' | 'chase' | 'frozen'
        waypoints: [
          { x: 320, y: 110 },
          { x: 600, y: 110 },
          { x: 600, y: 340 },
          { x: 320, y: 340 },
        ],
        wpIndex: 0,
        alertTimer: 0,
      },
      // Broken Doll 1 (Freezes in flashlight beam!)
      {
        name: 'Porcelain Doll',
        x: 130,
        y: 310,
        r: 12,
        speed: 75,
        chaseSpeed: 140,
        isMatriarch: false,
        state: 'patrol',
        waypoints: [
          { x: 130, y: 310 },
          { x: 320, y: 310 },
          { x: 320, y: 520 },
          { x: 130, y: 520 },
        ],
        wpIndex: 1,
        alertTimer: 0,
      },
      // Broken Doll 2 (Freezes in flashlight beam!)
      {
        name: 'Porcelain Doll',
        x: 820,
        y: 300,
        r: 12,
        speed: 78,
        chaseSpeed: 142,
        isMatriarch: false,
        state: 'patrol',
        waypoints: [
          { x: 820, y: 270 },
          { x: 610, y: 270 },
          { x: 610, y: 520 },
          { x: 820, y: 520 },
        ],
        wpIndex: 1,
        alertTimer: 0,
      },
    ];

    dustMotes = Array.from({ length: 45 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      vx: (Math.random() - 0.5) * 12,
      vy: (Math.random() - 0.5) * 12,
      size: Math.random() * 2 + 0.5,
      alpha: Math.random() * 0.35 + 0.1,
    }));

    statusMessage = 'Find 3 Brass Keys and reach the North Gate.';
    statusTimer = 4;
  }

  function showStatus(msg, duration = 2.5) {
    statusMessage = msg;
    statusTimer = duration;
  }

  function startGame() {
    initAudio();
    resetEntities();
    startScreen.classList.remove('active');
    gameOverScreen.classList.remove('active');
    victoryScreen.classList.remove('active');
    gameState = 'playing';
    startTime = performance.now();
    lastFrame = startTime;
    requestAnimationFrame(loop);
  }

  function triggerGameOver(reason) {
    gameState = 'gameover';
    playScareSound();
    deathReasonEl.textContent = reason;
    gameOverScreen.classList.add('active');
  }

  function triggerVictory() {
    gameState = 'victory';
    playWinSound();
    const secs = Math.floor(elapsedTime);
    victoryStatsEl.textContent = `You unlocked the Main Gate in ${secs}s and escaped the manor.`;
    victoryScreen.classList.add('active');
  }

  // --- Collision Helpers ---
  function circleRectCollide(cx, cy, cr, rect) {
    const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return dx * dx + dy * dy < cr * cr;
  }

  function moveWithCollisions(entity, dx, dy) {
    entity.x += dx;
    for (const w of walls) {
      if (circleRectCollide(entity.x, entity.y, entity.r, w)) {
        entity.x -= dx;
        break;
      }
    }
    entity.y += dy;
    for (const w of walls) {
      if (circleRectCollide(entity.x, entity.y, entity.r, w)) {
        entity.y -= dy;
        break;
      }
    }
  }

  function hasLineOfSight(x1, y1, x2, y2) {
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 14);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      for (const w of walls) {
        if (px >= w.x && px <= w.x + w.w && py >= w.y && py <= w.y + w.h) {
          return false;
        }
      }
    }
    return true;
  }

  function isInFlashlight(tx, ty) {
    if (!player.flashlightOn || player.hiding || player.battery <= 0) return false;
    const dx = tx - player.x;
    const dy = ty - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 260) return false;
    const angleToTarget = Math.atan2(dy, dx);
    let diff = angleToTarget - player.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 0.42) return false;
    return hasLineOfSight(player.x, player.y, tx, ty);
  }

  function handleInteract() {
    if (player.hiding) {
      player.hiding = false;
      showStatus('Stepped out of the wardrobe.', 1.5);
      return;
    }
    for (const wb of wardrobes) {
      const cx = wb.x + wb.w / 2;
      const cy = wb.y + wb.h / 2;
      if (Math.hypot(player.x - cx, player.y - cy) < 48) {
        player.hiding = true;
        player.flashlightOn = false;
        showStatus('Hiding in wardrobe. Press E to exit.', 2.5);
        return;
      }
    }
  }

  // --- Update Loop ---
  function update(dt) {
    elapsedTime = (performance.now() - startTime) / 1000;
    if (statusTimer > 0) statusTimer -= dt;

    // Dust motes
    for (const m of dustMotes) {
      m.x = (m.x + m.vx * dt + W) % W;
      m.y = (m.y + m.vy * dt + H) % H;
    }

    // Player aim
    player.angle = Math.atan2(mouse.y - player.y, mouse.x - player.x);

    // Player movement
    let mx = 0;
    let my = 0;
    if (!player.hiding) {
      if (keys['w'] || keys['arrowup']) my -= 1;
      if (keys['s'] || keys['arrowdown']) my += 1;
      if (keys['a'] || keys['arrowleft']) mx -= 1;
      if (keys['d'] || keys['arrowright']) mx += 1;
    }

    const moving = mx !== 0 || my !== 0;
    const sprinting = moving && keys['shift'] && player.stamina > 5;

    if (sprinting) {
      player.stamina = Math.max(0, player.stamina - 28 * dt);
      player.noiseLevel = 220;
    } else {
      player.stamina = Math.min(100, player.stamina + 16 * dt);
      player.noiseLevel = moving ? 85 : 0;
    }

    if (moving) {
      const len = Math.hypot(mx, my);
      const spd = sprinting ? player.sprintSpeed : player.speed;
      moveWithCollisions(player, (mx / len) * spd * dt, (my / len) * spd * dt);
    }

    // Flashlight battery
    if (player.flashlightOn && !player.hiding) {
      player.battery = Math.max(0, player.battery - 2.6 * dt);
      if (player.battery <= 0) {
        player.flashlightOn = false;
        showStatus('Flashlight battery depleted!', 2.5);
      }
    }

    // Collect Brass Keys
    for (const k of brassKeys) {
      if (!k.collected && Math.hypot(player.x - k.x, player.y - k.y) < player.r + 14) {
        k.collected = true;
        player.keysCollected++;
        playPickupSound();
        if (player.keysCollected >= 3) {
          showStatus('All 3 Brass Keys found! Escape through the North Gate!', 4);
        } else {
          showStatus(`Brass Key collected (${player.keysCollected}/3)`, 2.5);
        }
      }
    }

    // Collect Batteries
    for (const b of batteries) {
      if (!b.collected && Math.hypot(player.x - b.x, player.y - b.y) < player.r + 12) {
        b.collected = true;
        player.battery = Math.min(100, player.battery + 45);
        playPickupSound();
        showStatus('Battery recharged (+45%)', 2);
      }
    }

    // Check Exit Gate
    if (
      player.keysCollected >= 3 &&
      circleRectCollide(player.x, player.y, player.r + 4, exitGate)
    ) {
      triggerVictory();
      return;
    }

    // Update Dolls
    for (const d of dolls) {
      const distToPlayer = Math.hypot(player.x - d.x, player.y - d.y);
      const inBeam = isInFlashlight(d.x, d.y);

      if (!d.isMatriarch && inBeam) {
        d.state = 'frozen';
        continue;
      }

      const canSeePlayer =
        !player.hiding &&
        distToPlayer < (player.flashlightOn ? 270 : 145) &&
        hasLineOfSight(d.x, d.y, player.x, player.y);

      const canHearPlayer = !player.hiding && distToPlayer < player.noiseLevel;

      if (canSeePlayer || canHearPlayer) {
        if (d.state !== 'chase') {
          playTone(150, 'sawtooth', 0.15, 0.08);
        }
        d.state = 'chase';
        d.alertTimer = 2.2;
      } else if (d.alertTimer > 0) {
        d.alertTimer -= dt;
      } else {
        d.state = 'patrol';
      }

      let targetX, targetY, spd;
      if (d.state === 'chase' && !player.hiding) {
        targetX = player.x;
        targetY = player.y;
        spd = d.chaseSpeed;
      } else {
        const wp = d.waypoints[d.wpIndex];
        targetX = wp.x;
        targetY = wp.y;
        spd = d.speed;
        if (Math.hypot(targetX - d.x, targetY - d.y) < 12) {
          d.wpIndex = (d.wpIndex + 1) % d.waypoints.length;
        }
      }

      const angle = Math.atan2(targetY - d.y, targetX - d.x);
      moveWithCollisions(d, Math.cos(angle) * spd * dt, Math.sin(angle) * spd * dt);

      // Catch player
      if (!player.hiding && distToPlayer < player.r + d.r - 2) {
        triggerGameOver(
          d.isMatriarch
            ? 'The Porcelain Matriarch caught you in the dark.'
            : 'A Broken Doll crept up behind you.'
        );
        return;
      }
    }
  }

  // --- Render Loop ---
  function draw() {
    // Floor
    ctx.fillStyle = '#0d0c10';
    ctx.fillRect(0, 0, W, H);

    // Subtle floorboards grid
    ctx.strokeStyle = 'rgba(255,255,255,0.025)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Exit Gate
    ctx.fillStyle = player.keysCollected >= 3 ? '#d4af37' : '#4a2328';
    ctx.fillRect(exitGate.x, exitGate.y, exitGate.w, exitGate.h);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      player.keysCollected >= 3 ? 'EXIT OPEN' : 'LOCKED GATE',
      exitGate.x + exitGate.w / 2,
      exitGate.y + 13
    );

    // Wardrobes
    for (const wb of wardrobes) {
      ctx.fillStyle = '#2b201b';
      ctx.fillRect(wb.x, wb.y, wb.w, wb.h);
      ctx.strokeStyle = '#4e3b31';
      ctx.lineWidth = 2;
      ctx.strokeRect(wb.x, wb.y, wb.w, wb.h);
    }

    // Brass Keys
    for (const k of brassKeys) {
      if (k.collected) continue;
      ctx.save();
      ctx.fillStyle = '#d4af37';
      ctx.shadowColor = '#d4af37';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(k.x, k.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Batteries
    for (const b of batteries) {
      if (b.collected) continue;
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(b.x - 5, b.y - 8, 10, 16);
      ctx.fillStyle = '#bbf7d0';
      ctx.fillRect(b.x - 3, b.y - 10, 6, 2);
    }

    // Walls
    ctx.fillStyle = '#1b1820';
    ctx.strokeStyle = '#2e2936';
    ctx.lineWidth = 2;
    for (const w of walls) {
      ctx.fillRect(w.x, w.y, w.w, w.h);
      ctx.strokeRect(w.x, w.y, w.w, w.h);
    }

    // Dolls
    for (const d of dolls) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fillStyle = d.isMatriarch ? '#8f1d2c' : '#d8cfc8';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = d.state === 'frozen' ? '#60a5fa' : '#2a1f24';
      ctx.stroke();

      // Glowing eyes when chasing
      if (d.state === 'chase') {
        ctx.fillStyle = '#ff2a44';
        ctx.shadowColor = '#ff2a44';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(d.x - 4, d.y - 2, 2.2, 0, Math.PI * 2);
        ctx.arc(d.x + 4, d.y - 2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Player
    if (!player.hiding) {
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(0, 0, player.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(4, -3, 10, 6);
      ctx.restore();
    }

    // Darkness & Flashlight Mask
    ctx.save();
    ctx.fillStyle = 'rgba(3, 3, 6, 0.92)';
    ctx.beginPath();
    ctx.rect(0, 0, W, H);

    // Subtle ambient aura around player
    ctx.moveTo(player.x, player.y);
    ctx.arc(player.x, player.y, player.hiding ? 32 : 52, 0, Math.PI * 2, true);

    // Flashlight cone
    if (player.flashlightOn && !player.hiding && player.battery > 0) {
      ctx.moveTo(player.x, player.y);
      ctx.arc(
        player.x,
        player.y,
        260,
        player.angle - 0.42,
        player.angle + 0.42,
        false
      );
      ctx.lineTo(player.x, player.y);
    }
    ctx.fill('evenodd');
    ctx.restore();

    // Dust motes
    for (const m of dustMotes) {
      ctx.fillStyle = `rgba(220, 215, 225, ${m.alpha})`;
      ctx.fillRect(m.x, m.y, m.size, m.size);
    }

    // --- In-Canvas HUD ---
    drawHUD();
  }

  function drawHUD() {
    ctx.save();
    // Top-left Keys
    ctx.fillStyle = 'rgba(10, 10, 14, 0.78)';
    ctx.fillRect(34, 34, 150, 32);
    ctx.strokeStyle = '#38323e';
    ctx.strokeRect(34, 34, 150, 32);
    ctx.fillStyle = '#d4af37';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`KEYS: ${player.keysCollected} / 3`, 46, 54);

    // Top-right Stamina & Battery
    ctx.fillStyle = 'rgba(10, 10, 14, 0.78)';
    ctx.fillRect(W - 214, 34, 180, 52);
    ctx.strokeStyle = '#38323e';
    ctx.strokeRect(W - 214, 34, 180, 52);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '11px monospace';
    ctx.fillText('STAMINA', W - 204, 50);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(W - 140, 41, 96, 10);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(W - 140, 41, (96 * player.stamina) / 100, 10);

    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('BATTERY', W - 204, 72);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(W - 140, 63, 96, 10);
    ctx.fillStyle = player.battery > 25 ? '#4ade80' : '#ef4444';
    ctx.fillRect(W - 140, 63, (96 * player.battery) / 100, 10);

    // Status message
    if (statusTimer > 0 && statusMessage) {
      ctx.fillStyle = 'rgba(10, 10, 14, 0.82)';
      ctx.fillRect(W / 2 - 220, H - 64, 440, 28);
      ctx.fillStyle = '#f1f5f9';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(statusMessage, W / 2, H - 46);
    }
    ctx.restore();
  }

  function loop(now) {
    if (gameState !== 'playing') return;
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }
})();
