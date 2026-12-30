(() => {
  'use strict';

  const MOVES = ['Rock', 'Paper', 'Scissors'];
  const EMOJI = { Rock: '✊', Paper: '✋', Scissors: '✌️' };
  const BEATS = { Rock: 'Scissors', Paper: 'Rock', Scissors: 'Paper' };
  const CLASS_COLOR = { '0': '#10b981', '1': '#38bdf8', '2': '#f43f5e' };

  // Fallback real samples from rock-paper.ndjson in case server.js isn't running
  const EMBEDDED_SAMPLES = [
    { file: 'zoom_tests_RockPaperScissors-mohamed_mp4-42.jpg', url: 'https://cdn.ul.run/ap/i/03302bf103bdc34cef9cb858a75aee68.jpg?Expires=1799211600&KeyName=key-v1&Signature=B038fsOW_Zp8x0weI_jYRgGgE78', split: 'test', boxes: [[1, 0.74919, 0.76951, 0.27498, 0.46093]] },
    { file: 'youtube-84.jpg', url: 'https://cdn.ul.run/ap/i/051069354103146483cbf758aeb06db7.jpg?Expires=1799211600&KeyName=key-v1&Signature=nX4A1GRWmeh_yOsGnKRaLlZWlNY', split: 'test', boxes: [[1, 0.53046, 0.46949, 0.24527, 0.36873]] },
    { file: 'IMG_5567_mp4-151.jpg', url: 'https://cdn.ul.run/ap/i/068036a1822601e7167caf25d93ec336.jpg?Expires=1799211600&KeyName=key-v1&Signature=f4msR1y98f8se2MzV2TldXypqPc', split: 'test', boxes: [[2, 0.61794, 0.59528, 0.24688, 0.16558]] },
    { file: 'egohands-1623941913075.jpg', url: 'https://cdn.ul.run/ap/i/0b10bba370b823f25ae51b5b668fc289.jpg?Expires=1799211600&KeyName=key-v1&Signature=Lm-eiv7C0FaIaJYDON5IYGFtQI8', split: 'test', boxes: [[0, 0.79918, 0.35312, 0.36402, 0.36873]] },
    { file: 'egohands-1624550293327.jpg', url: 'https://cdn.ul.run/ap/i/0bdce7784232f2336c0187d07bdaaaaa.jpg?Expires=1799211600&KeyName=key-v1&Signature=jfvxnvZZ9exQFb_drOnizjWh9-A', split: 'test', boxes: [[2, 0.35074, 0.82422, 0.50936, 0.35074]] },
    { file: 'zoom_tests_RockPaperScissors-mohamed_mp4-164.jpg', url: 'https://cdn.ul.run/ap/i/0bfeea01be47e965d1ff52c2dbce16d8.jpg?Expires=1799211600&KeyName=key-v1&Signature=MCF0ArKtOvwjXcp0_g-3n2J43fM', split: 'test', boxes: [[0, 0.71637, 0.55702, 0.43355, 0.69293]] },
  ];

  const $ = (id) => document.getElementById(id);

  const state = {
    sourceMode: 'none', // 'server' | 'embedded'
    classNames: { '0': 'Paper', '1': 'Rock', '2': 'Scissors' },
    running: false,
    loopToken: 0,
    scores: { player: 0, cpu: 0 },
    webcam: {
      stream: null,
      handsDetector: null,
      rafId: null,
      processingFrame: false,
      lastMove: null,
      recentMoves: [], // [{ move, ts }]
    },
  };

  // Gentle Web Audio beep cues
  let audioCtx = null;
  function beep(freq, duration = 0.09, type = 'triangle', gainVal = 0.07) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.value = gainVal;
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
      osc.stop(audioCtx.currentTime + duration);
    } catch {
      // ignore if audio blocked
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function setCountdownUI(text, mode = '') {
    const circle = $('countdownCircle');
    circle.className = 'countdown-circle';
    if (mode) {
      void circle.offsetWidth; // retrigger animation each number
      circle.classList.add(mode);
    }
    $('countdownText').textContent = text;
  }

  function setResultBanner(text, kind = '') {
    const el = $('resultBadge');
    el.className = 'result-badge' + (kind ? ` ${kind}` : '');
    el.textContent = text;
  }

  function updateScores() {
    $('playerScore').textContent = String(state.scores.player);
    $('cpuScore').textContent = String(state.scores.cpu);
  }

  function clearRoundHighlights() {
    $('playerScoreBox').classList.remove('scored-you');
    $('cpuScoreBox').classList.remove('scored-robot');
    $('playerFrame').classList.remove('frame-win', 'frame-lose', 'frame-draw');
    $('cpuFrame').classList.remove('frame-win', 'frame-lose', 'frame-draw');
    $('playerRoundPoint').classList.add('hidden');
    $('cpuRoundPoint').classList.add('hidden');
    $('playerPointPop').classList.remove('animate-pop');
    $('cpuPointPop').classList.remove('animate-pop');
  }

  function triggerPointAddedUI(winner) {
    if (winner === 'player') {
      const box = $('playerScoreBox');
      const scoreEl = $('playerScore');
      const pop = $('playerPointPop');
      const pill = $('playerRoundPoint');

      box.classList.add('scored-you');
      $('playerFrame').classList.add('frame-win');
      $('cpuFrame').classList.add('frame-lose');

      // Score number bounce
      scoreEl.classList.remove('score-bump');
      void scoreEl.offsetWidth;
      scoreEl.classList.add('score-bump');

      // Floating +1 badge above YOU score box
      pop.textContent = '+1';
      pop.classList.remove('animate-pop');
      void pop.offsetWidth;
      pop.classList.add('animate-pop');

      // +1 POINT pill right on YOU camera frame
      pill.textContent = '+1 POINT · YOU';
      pill.className = 'round-point-pill you-win-pill';
    } else if (winner === 'cpu') {
      const box = $('cpuScoreBox');
      const scoreEl = $('cpuScore');
      const pop = $('cpuPointPop');
      const pill = $('cpuRoundPoint');

      box.classList.add('scored-robot');
      $('cpuFrame').classList.add('frame-win');
      $('playerFrame').classList.add('frame-lose');

      scoreEl.classList.remove('score-bump');
      void scoreEl.offsetWidth;
      scoreEl.classList.add('score-bump');

      pop.textContent = '+1';
      pop.classList.remove('animate-pop');
      void pop.offsetWidth;
      pop.classList.add('animate-pop');

      pill.textContent = '+1 POINT · ROBOT';
      pill.className = 'round-point-pill robot-win-pill';
    } else if (winner === 'draw') {
      $('playerFrame').classList.add('frame-draw');
      $('cpuFrame').classList.add('frame-draw');
    }
  }

  async function detectDatasetSource() {
    try {
      const res = await fetch('/api/info', { cache: 'no-store' });
      if (!res.ok) throw new Error('no api');
      const data = await res.json();
      if (data.loaded) {
        state.sourceMode = 'server';
        state.classNames = data.classNames || state.classNames;
        return;
      }
    } catch {
      // fallback below
    }
    state.sourceMode = 'embedded';
  }

  async function fetchRobotSample(moveName) {
    if (state.sourceMode === 'server') {
      try {
        const res = await fetch(
          `/api/random?class=${encodeURIComponent(moveName)}&mode=single`,
          { cache: 'no-store' }
        );
        if (res.ok) return await res.json();
      } catch {
        // fallback below
      }
    }
    const targetCls = moveName === 'Paper' ? '0' : moveName === 'Rock' ? '1' : '2';
    const matches = EMBEDDED_SAMPLES.filter((s) => String(s.boxes[0][0]) === targetCls);
    const chosen = matches[Math.floor(Math.random() * matches.length)] || EMBEDDED_SAMPLES[0];
    return {
      ...chosen,
      primaryClassId: String(chosen.boxes[0][0]),
      primaryClassName: state.classNames[String(chosen.boxes[0][0])] || moveName,
    };
  }

  // Preload image during countdown so robot shoots instantaneously at SHOOT!
  function preloadImage(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(null);
      const img = new Image();
      let settled = false;
      const done = (src) => {
        if (settled) return;
        settled = true;
        resolve(src);
      };
      img.onload = () => done(url);
      img.onerror = () => done(null);
      setTimeout(() => done(null), 2600);
      img.src = url;
    });
  }

  async function prepareRobotShot(moveName) {
    const sample = await fetchRobotSample(moveName);
    let loadedUrl = await preloadImage(sample.url);
    if (!loadedUrl && state.sourceMode === 'server' && sample.url) {
      const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(sample.url)}`;
      loadedUrl = await preloadImage(proxyUrl);
    }
    return { ...sample, resolvedUrl: loadedUrl || '' };
  }

  function renderBoundingBoxes(container, boxes) {
    container.innerHTML = '';
    if (!Array.isArray(boxes)) return;
    for (const [cls, xc, yc, w, h] of boxes) {
      const clsId = String(cls);
      const topPct = (yc - h / 2) * 100;
      const rect = document.createElement('div');
      rect.className = `bbox-rect cls-${clsId}`;
      rect.style.left = `${(xc - w / 2) * 100}%`;
      rect.style.top = `${topPct}%`;
      rect.style.width = `${w * 100}%`;
      rect.style.height = `${h * 100}%`;

      const label = document.createElement('div');
      label.className = topPct < 9 ? 'bbox-label bbox-label-inside' : 'bbox-label';
      label.textContent = `${state.classNames[clsId] || clsId}`;
      rect.appendChild(label);
      container.appendChild(rect);
    }
  }

  function showRobotShot(sample) {
    const moveName = sample.primaryClassName;
    const clsId = sample.primaryClassId;

    $('cpuIdle').classList.add('hidden');
    $('cpuSvgFallback').classList.add('hidden');

    const imgWrap = $('cpuImageWrap');
    const img = $('cpuImage');
    const showFallback = () => {
      imgWrap.classList.add('hidden');
      const fb = $('cpuSvgFallback');
      fb.innerHTML = `
        <div class="idle-icon">${EMOJI[moveName] || '🤖'}</div>
        <p style="font-size:1.3rem;font-weight:800;color:${CLASS_COLOR[clsId] || '#fff'}">${moveName}</p>
      `;
      fb.classList.remove('hidden');
    };

    if (sample.resolvedUrl) {
      imgWrap.classList.remove('hidden');
      img.onerror = showFallback;
      img.src = sample.resolvedUrl;
      renderBoundingBoxes($('cpuBboxLayer'), sample.boxes);
    } else {
      showFallback();
    }

    $('cpuMoveChip').textContent = `${EMOJI[moveName] || ''} ${moveName}`;
    const shotBadge = $('cpuShotBadge');
    shotBadge.textContent = `${EMOJI[moveName] || ''} ${moveName}`;
    shotBadge.classList.remove('hidden');
  }

  function resetRobotCard() {
    $('cpuImageWrap').classList.add('hidden');
    $('cpuSvgFallback').classList.add('hidden');
    $('cpuShotBadge').classList.add('hidden');
    $('cpuIdle').classList.remove('hidden');
    $('cpuMoveChip').textContent = state.running ? 'Ready' : 'Ready';
  }

  // -------------------- MEDIAPIPE HANDS --------------------
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) return resolve();
      const s = document.createElement('script');
      s.src = src;
      s.crossOrigin = 'anonymous';
      s.onload = resolve;
      s.onerror = () => reject(new Error('Failed to load hand-tracking AI script'));
      document.head.appendChild(s);
    });
  }

  function classifyHand(lm) {
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const wrist = lm[0];

    // Dual check (tip vs PIP and tip vs MCP) works accurately across hand angles
    const isExtended = (tip, pip, mcp) => {
      const tipD = dist(lm[tip], wrist);
      const pipD = dist(lm[pip], wrist);
      const mcpD = dist(lm[mcp], wrist);
      return tipD > pipD * 1.12 && tipD > mcpD * 1.24;
    };

    const indexUp = isExtended(8, 6, 5);
    const middleUp = isExtended(12, 10, 9);
    const ringUp = isExtended(16, 14, 13);
    const pinkyUp = isExtended(20, 18, 17);
    const upCount = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;

    // Scissors: index + middle clearly up, ring + pinky curled
    if (indexUp && middleUp && !ringUp && !pinkyUp) return 'Scissors';
    // Paper: at least 3 of the 4 fingers extended
    if (upCount >= 3) return 'Paper';
    // Rock: closed fist (0 or 1 finger extended, ring & pinky curled)
    if (upCount <= 1 && !ringUp && !pinkyUp) return 'Rock';
    return null;
  }

  function drawSkeleton(ctx, lm, w, h, move) {
    const pairs = [
      [0,1],[1,2],[2,3],[3,4],
      [0,5],[5,6],[6,7],[7,8],
      [5,9],[9,10],[10,11],[11,12],
      [9,13],[13,14],[14,15],[15,16],
      [13,17],[17,18],[18,19],[19,20],[0,17],
    ];
    ctx.strokeStyle =
      move === 'Paper' ? '#10b981' : move === 'Rock' ? '#38bdf8' : move === 'Scissors' ? '#f43f5e' : '#f59e0b';
    ctx.lineWidth = 3.5;
    for (const [a, b] of pairs) {
      ctx.beginPath();
      ctx.moveTo(lm[a].x * w, lm[a].y * h);
      ctx.lineTo(lm[b].x * w, lm[b].y * h);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    for (const p of lm) {
      ctx.beginPath();
      ctx.arc(p.x * w, p.y * h, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function getStablePlayerMove() {
    const now = performance.now();
    const recent = state.webcam.recentMoves.filter((m) => now - m.ts <= 600);
    if (recent.length === 0) return state.webcam.lastMove;
    const counts = {};
    for (const item of recent) {
      counts[item.move] = (counts[item.move] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
  }

  async function initHandTracker() {
    if (state.webcam.handsDetector) return state.webcam.handsDetector;
    await loadScript('https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js');
    if (typeof window.Hands !== 'function') {
      throw new Error('Hand-tracking model unavailable');
    }
    const hands = new window.Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });
    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.5,
    });
    hands.onResults((results) => {
      const video = $('webcamVideo');
      const canvas = $('webcamCanvas');
      if (!video.videoWidth || !state.running) return;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const now = performance.now();
      state.webcam.recentMoves = state.webcam.recentMoves.filter((m) => now - m.ts <= 750);

      if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const lm = results.multiHandLandmarks[0];
        const move = classifyHand(lm);
        drawSkeleton(ctx, lm, canvas.width, canvas.height, move);
        if (move) {
          state.webcam.lastMove = move;
          state.webcam.recentMoves.push({ move, ts: now });
          $('playerMoveChip').textContent = `${EMOJI[move]} ${move}`;
        } else {
          $('playerMoveChip').textContent = 'Hold Rock / Paper / Scissors';
        }
      } else {
        state.webcam.lastMove = null;
        $('playerMoveChip').textContent = 'Show your hand';
      }
    });
    state.webcam.handsDetector = hands;
    return hands;
  }

  function trackingLoop(token) {
    if (!state.running || state.loopToken !== token) return;
    const video = $('webcamVideo');
    if (
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      state.webcam.handsDetector &&
      !state.webcam.processingFrame
    ) {
      state.webcam.processingFrame = true;
      state.webcam.handsDetector
        .send({ image: video })
        .catch(() => {})
        .finally(() => {
          state.webcam.processingFrame = false;
        });
    }
    state.webcam.rafId = requestAnimationFrame(() => trackingLoop(token));
  }

  // -------------------- AUTO 3-SECOND GAME LOOP --------------------
  async function runLiveGameLoop(token) {
    while (state.running && state.loopToken === token) {
      clearRoundHighlights();
      $('playerShotBadge').classList.add('hidden');
      resetRobotCard();

      // Pick robot move & preload its dataset image DURING the 3-2-1 countdown
      // so both You and the Robot reveal instantaneously at SHOOT!
      const cpuMove = MOVES[Math.floor(Math.random() * MOVES.length)];
      const cpuSamplePromise = prepareRobotShot(cpuMove);

      for (const n of ['3', '2', '1']) {
        if (!state.running || state.loopToken !== token) return;
        setCountdownUI(n, 'counting');
        setResultBanner(`Get ready... ${n}`);
        beep(n === '1' ? 520 : 400, 0.1);
        await sleep(1000);
      }

      if (!state.running || state.loopToken !== token) return;

      // Capture player's hand & get preloaded robot image simultaneously
      const playerMove = getStablePlayerMove();
      const cpuSample = await cpuSamplePromise;
      if (!state.running || state.loopToken !== token) return;

      setCountdownUI('SHOOT!', 'shoot');
      beep(780, 0.16, 'triangle', 0.1);

      showRobotShot(cpuSample);

      const playerShotBadge = $('playerShotBadge');
      if (!playerMove) {
        playerShotBadge.textContent = 'No hand detected';
        playerShotBadge.classList.remove('hidden');
        setResultBanner('No hand detected — No point!', 'draw');
        triggerPointAddedUI('draw');
      } else {
        playerShotBadge.textContent = `${EMOJI[playerMove]} ${playerMove}`;
        playerShotBadge.classList.remove('hidden');

        if (playerMove === cpuMove) {
          setResultBanner(`DRAW! No points (${playerMove} vs ${cpuMove})`, 'draw');
          triggerPointAddedUI('draw');
          beep(440, 0.12, 'sine', 0.08);
        } else if (BEATS[playerMove] === cpuMove) {
          state.scores.player++;
          updateScores();
          triggerPointAddedUI('player');
          setResultBanner(`+1 POINT TO YOU! (${playerMove} beats ${cpuMove})`, 'win');
          beep(523, 0.09);
          setTimeout(() => beep(659, 0.1), 90);
          setTimeout(() => beep(784, 0.18), 180);
        } else {
          state.scores.cpu++;
          updateScores();
          triggerPointAddedUI('cpu');
          setResultBanner(`+1 POINT TO ROBOT! (${cpuMove} beats ${playerMove})`, 'lose');
          beep(300, 0.14, 'sawtooth', 0.05);
          setTimeout(() => beep(220, 0.24, 'sawtooth', 0.05), 120);
        }
      }

      // Pause briefly so player clearly sees both shots and the +1 point animation
      await sleep(2300);
    }
  }

  async function startGame() {
    if (state.running) return;
    $('startBtn').disabled = true;
    $('stopBtn').disabled = false;
    state.running = true;
    const token = ++state.loopToken;

    state.scores = { player: 0, cpu: 0 };
    updateScores();
    clearRoundHighlights();
    state.webcam.recentMoves = [];
    state.webcam.lastMove = null;
    state.webcam.processingFrame = false;

    setResultBanner('Starting camera...');
    setCountdownUI('...', '');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API not available — allow webcam access or use http://localhost:3000.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (!state.running || state.loopToken !== token) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      state.webcam.stream = stream;
      const video = $('webcamVideo');
      video.srcObject = stream;
      await video.play();
      $('playerIdle').classList.add('hidden');

      setResultBanner('Loading hand AI...');
      await initHandTracker();
      if (!state.running || state.loopToken !== token) return;

      trackingLoop(token);
      await sleep(400);
      runLiveGameLoop(token);
    } catch (err) {
      setResultBanner(err.message || 'Camera blocked — allow permission and press Start');
      stopGame(true);
    }
  }

  function stopGame(keepBanner = false) {
    state.running = false;
    state.loopToken++;
    state.webcam.processingFrame = false;

    if (state.webcam.rafId) {
      cancelAnimationFrame(state.webcam.rafId);
      state.webcam.rafId = null;
    }
    if (state.webcam.stream) {
      state.webcam.stream.getTracks().forEach((t) => t.stop());
      state.webcam.stream = null;
    }

    const video = $('webcamVideo');
    video.srcObject = null;
    const canvas = $('webcamCanvas');
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);

    clearRoundHighlights();
    $('playerIdle').classList.remove('hidden');
    $('playerShotBadge').classList.add('hidden');
    $('playerMoveChip').textContent = 'Camera Off';
    resetRobotCard();

    setCountdownUI('VS', '');
    if (!keepBanner) {
      setResultBanner(`Stopped — Final: You ${state.scores.player} · Robot ${state.scores.cpu}`);
    }

    $('startBtn').disabled = false;
    $('stopBtn').disabled = true;
  }

  $('startBtn').addEventListener('click', startGame);
  $('stopBtn').addEventListener('click', () => stopGame(false));

  detectDatasetSource();
})();
