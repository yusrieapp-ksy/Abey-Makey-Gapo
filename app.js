let recipes = [];
let ingredientsCatalog = [];
let swapsMap = {};
let ingredientNameMap = {};
let basicIds = new Set();

let currentMode = 'random'; // 'random' | 'fridge'
const selectedTags = new Set();
const selectedFridge = new Set();
let isSpinning = false;
let currentMissingForCopy = [];

// Audio (Web Audio API cozy chimes + gentle ambient lo-fi pad)
let audioCtx = null;
let musicPlaying = false;
let ambientTimer = null;

function ensureAudio() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (AudioContext) audioCtx = new AudioContext();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

function playTone(freq, duration = 0.14, type = 'sine', volume = 0.08, delay = 0) {
  ensureAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

function playShakeTick(step) {
  playTone(320 + step * 28, 0.06, 'triangle', 0.05);
}

function playRevealFanfare() {
  playTone(523.25, 0.18, 'sine', 0.09, 0);
  playTone(659.25, 0.18, 'sine', 0.09, 0.09);
  playTone(783.99, 0.25, 'sine', 0.1, 0.18);
  playTone(1046.5, 0.42, 'triangle', 0.09, 0.28);
}

function toggleAmbientMusic() {
  ensureAudio();
  const btn = document.getElementById('musicToggle');
  const icon = document.getElementById('musicIcon');
  if (musicPlaying) {
    clearInterval(ambientTimer);
    ambientTimer = null;
    musicPlaying = false;
    btn.classList.remove('playing');
    icon.textContent = '🔇';
    return;
  }
  musicPlaying = true;
  btn.classList.add('playing');
  icon.textContent = '🎵';
  const chords = [
    [261.63, 329.63, 392.0], // C
    [220.0, 261.63, 329.63], // Am
    [174.61, 220.0, 261.63], // F
    [196.0, 246.94, 293.66]  // G
  ];
  let idx = 0;
  const playChord = () => {
    const chord = chords[idx % chords.length];
    chord.forEach((f, i) => playTone(f, 2.2, 'sine', 0.022, i * 0.12));
    idx++;
  };
  playChord();
  ambientTimer = setInterval(playChord, 2800);
}

// Confetti burst
function launchConfetti() {
  const canvas = document.getElementById('confettiCanvas');
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ['#FF9F87', '#7BAE7F', '#F6B93B', '#FFE0B2', '#A8C69F'];
  const pieces = Array.from({ length: 65 }, () => ({
    x: canvas.width / 2,
    y: canvas.height * 0.42,
    vx: (Math.random() - 0.5) * 11,
    vy: -Math.random() * 10 - 3,
    size: Math.random() * 8 + 4,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * 360,
    vrot: (Math.random() - 0.5) * 12,
    life: 1
  }));
  function frame() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    pieces.forEach((p) => {
      if (p.life <= 0) return;
      alive = true;
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.32;
      p.rot += p.vrot;
      p.life -= 0.014;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.65);
      ctx.restore();
    });
    if (alive) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  frame();
}

// Load Data
async function loadAppData() {
  const [recipesRes, ingRes, swapsRes] = await Promise.all([
    fetch('./data/recipes.json'),
    fetch('./data/ingredients.json'),
    fetch('./data/swaps.json')
  ]);
  recipes = await recipesRes.json();
  const ingData = await ingRes.json();
  ingredientsCatalog = ingData.categories;
  swapsMap = await swapsRes.json();

  ingredientsCatalog.forEach((cat) => {
    cat.items.forEach((item) => {
      ingredientNameMap[item.id] = item.name;
      if (item.basic) basicIds.add(item.id);
    });
  });

  renderFridgeChecklist();
}

function renderFridgeChecklist() {
  const wrap = document.getElementById('fridgeCategories');
  wrap.innerHTML = '';
  ingredientsCatalog.forEach((cat) => {
    const group = document.createElement('div');
    const title = document.createElement('p');
    title.className = 'cat-title';
    title.textContent = `${cat.emoji} ${cat.label}`;
    group.appendChild(title);

    const pills = document.createElement('div');
    pills.className = 'pill-group';
    cat.items.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill';
      btn.dataset.id = item.id;
      btn.textContent = item.name;
      btn.addEventListener('click', () => {
        if (selectedFridge.has(item.id)) {
          selectedFridge.delete(item.id);
          btn.classList.remove('selected');
        } else {
          selectedFridge.add(item.id);
          btn.classList.add('selected');
        }
        document.getElementById('selectedCount').textContent = `${selectedFridge.size} item${selectedFridge.size === 1 ? '' : 's'} selected`;
      });
      pills.appendChild(btn);
    });
    group.appendChild(pills);
    wrap.appendChild(group);
  });
}

function getEffectiveOwnedSet() {
  const owned = new Set(selectedFridge);
  if (document.getElementById('assumeBasics').checked) {
    basicIds.forEach((id) => owned.add(id));
  }
  return owned;
}

function pickDish() {
  if (currentMode === 'random') {
    let pool = recipes;
    if (selectedTags.size > 0) {
      pool = recipes.filter((r) => [...selectedTags].some((t) => r.tags.includes(t)));
    }
    if (pool.length === 0) pool = recipes;
    const recipe = pool[Math.floor(Math.random() * pool.length)];
    return { recipe, matchPercent: null, missing: [], matchedCount: 0, fallback: false };
  }

  // Fridge mode (>=80% match prioritized)
  const owned = getEffectiveOwnedSet();
  const scored = recipes.map((r) => {
    const matched = r.ingredients.filter((id) => owned.has(id));
    const missing = r.ingredients.filter((id) => !owned.has(id));
    const pct = Math.round((matched.length / r.ingredients.length) * 100);
    return { recipe: r, matchPercent: pct, missing, matchedCount: matched.length };
  });

  scored.sort((a, b) => b.matchPercent - a.matchPercent);
  const strongMatches = scored.filter((s) => s.matchPercent >= 80);
  if (strongMatches.length > 0) {
    const pick = strongMatches[Math.floor(Math.random() * strongMatches.length)];
    return { ...pick, fallback: false };
  }

  // Fallback to top-scoring options so user is never stuck
  const topScore = scored[0].matchPercent;
  const topPool = scored.filter((s) => s.matchPercent === topScore);
  const pick = topPool[Math.floor(Math.random() * topPool.length)];
  return { ...pick, fallback: true };
}

function renderResult(result) {
  const { recipe, matchPercent, missing, matchedCount, fallback } = result;
  const owned = getEffectiveOwnedSet();
  const missingSet = new Set(missing);
  currentMissingForCopy = missing.map((id) => {
    const name = ingredientNameMap[id] || id;
    const swap = swapsMap[id];
    return swap ? `${name} (Ganti: ${swap})` : name;
  });

  document.getElementById('dishPeek').textContent = recipe.emoji;
  document.getElementById('resultEmoji').textContent = recipe.emoji;
  document.getElementById('resultKicker').textContent =
    currentMode === 'fridge' ? 'Fridge Match Pick' : "Today's Menu Pick";
  document.getElementById('resultTitle').textContent = recipe.name;

  const meta = document.getElementById('resultMeta');
  meta.innerHTML = '';
  const timeChip = document.createElement('span');
  timeChip.className = 'tag-chip';
  timeChip.textContent = `⏱ ${recipe.time}`;
  meta.appendChild(timeChip);
  recipe.tags.slice(0, 3).forEach((t) => {
    const chip = document.createElement('span');
    chip.className = 'tag-chip';
    chip.textContent = t;
    meta.appendChild(chip);
  });

  const matchBox = document.getElementById('matchBox');
  const missingBox = document.getElementById('missingBox');

  if (currentMode === 'fridge') {
    matchBox.classList.remove('hidden');
    document.getElementById('matchTitle').textContent =
      `Ingredient Match (${matchedCount}/${recipe.ingredients.length})`;
    document.getElementById('matchPercent').textContent = `${matchPercent}%`;
    requestAnimationFrame(() => {
      document.getElementById('matchBarFill').style.width = `${matchPercent}%`;
    });
    document.getElementById('matchNote').textContent = fallback
      ? 'No dish reached 80% yet — showing your closest match!'
      : 'Great match! You already have most ingredients.';

    if (missing.length > 0) {
      missingBox.classList.remove('hidden');
      const mList = document.getElementById('missingList');
      mList.innerHTML = '';
      missing.forEach((id) => {
        const li = document.createElement('li');
        li.textContent = ingredientNameMap[id] || id;
        if (swapsMap[id]) {
          const badge = document.createElement('span');
          badge.className = 'swap-badge';
          badge.textContent = `Ganti: ${swapsMap[id]}`;
          li.appendChild(badge);
        }
        mList.appendChild(li);
      });
    } else {
      missingBox.classList.add('hidden');
    }
  } else {
    matchBox.classList.add('hidden');
    missingBox.classList.add('hidden');
  }

  const ingList = document.getElementById('ingredientsList');
  ingList.innerHTML = '';
  recipe.ingredients.forEach((id) => {
    const li = document.createElement('li');
    const dot = document.createElement('span');
    const isMiss = currentMode === 'fridge' && missingSet.has(id);
    dot.className = `ing-dot${isMiss ? ' miss' : ''}`;
    li.appendChild(dot);

    const text = document.createElement('span');
    text.textContent = ingredientNameMap[id] || id;
    li.appendChild(text);

    if (swapsMap[id] && (!owned.has(id) || currentMode === 'random')) {
      const swap = document.createElement('span');
      swap.className = 'swap-badge';
      swap.textContent = `Ganti: ${swapsMap[id]}`;
      li.appendChild(swap);
    }
    ingList.appendChild(li);
  });

  const stepsList = document.getElementById('stepsList');
  stepsList.innerHTML = '';
  recipe.steps.forEach((step) => {
    const li = document.createElement('li');
    li.textContent = step;
    stepsList.appendChild(li);
  });

  const resultSection = document.getElementById('resultSection');
  resultSection.classList.remove('hidden');
  resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function runSpinAnimation() {
  if (isSpinning || recipes.length === 0) return;
  isSpinning = true;

  const spinBtn = document.getElementById('spinBtn');
  const btnText = document.getElementById('spinBtnText');
  const cloche = document.getElementById('clocheWrap');

  spinBtn.disabled = true;
  btnText.textContent = '🤔 Mengira menu...';
  cloche.classList.remove('opened');
  cloche.classList.add('shaking');

  let ticks = 0;
  const tickInterval = setInterval(() => {
    playShakeTick(ticks++);
  }, 150);

  setTimeout(() => {
    clearInterval(tickInterval);
    cloche.classList.remove('shaking');
    cloche.classList.add('opened');
    const chosen = pickDish();
    renderResult(chosen);
    playRevealFanfare();
    launchConfetti();

    btnText.textContent = '✨ Buka Tudung Saji!';
    spinBtn.disabled = false;
    isSpinning = false;
  }, 1150);
}

// Event Wiring
document.addEventListener('DOMContentLoaded', () => {
  loadAppData();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Greeting based on time of day
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Selamat pagi! Jom pilih sarapan / lunch ✨'
    : hr < 18 ? 'Selamat petang! Nak masak apa hari ni? ☀️'
    : 'Selamat malam! Jom cari menu sedap 🌙';
  document.getElementById('greetingText').textContent = greet;

  document.getElementById('musicToggle').addEventListener('click', toggleAmbientMusic);

  document.getElementById('tabRandom').addEventListener('click', () => {
    currentMode = 'random';
    document.getElementById('tabRandom').classList.add('active');
    document.getElementById('tabFridge').classList.remove('active');
    document.getElementById('panelRandom').classList.remove('hidden');
    document.getElementById('panelFridge').classList.add('hidden');
  });

  document.getElementById('tabFridge').addEventListener('click', () => {
    currentMode = 'fridge';
    document.getElementById('tabFridge').classList.add('active');
    document.getElementById('tabRandom').classList.remove('active');
    document.getElementById('panelFridge').classList.remove('hidden');
    document.getElementById('panelRandom').classList.add('hidden');
  });

  document.querySelectorAll('#tagPills .pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tag = btn.dataset.tag;
      if (selectedTags.has(tag)) {
        selectedTags.delete(tag);
        btn.classList.remove('selected');
      } else {
        selectedTags.add(tag);
        btn.classList.add('selected');
      }
    });
  });

  document.getElementById('clearFridge').addEventListener('click', () => {
    selectedFridge.clear();
    document.querySelectorAll('#fridgeCategories .pill').forEach((b) => b.classList.remove('selected'));
    document.getElementById('selectedCount').textContent = '0 items selected';
  });

  document.getElementById('spinBtn').addEventListener('click', runSpinAnimation);
  document.getElementById('rerollBtn').addEventListener('click', runSpinAnimation);

  document.getElementById('copyMissingBtn').addEventListener('click', async () => {
    const text = 'Kena Beli (Abey Makey Gapo?):
- ' + currentMissingForCopy.join('
- ');
    try {
      await navigator.clipboard.writeText(text);
      const b = document.getElementById('copyMissingBtn');
      b.textContent = 'Copied ✓';
      setTimeout(() => (b.textContent = 'Copy List'), 1500);
    } catch {
      alert(text);
    }
  });
});
