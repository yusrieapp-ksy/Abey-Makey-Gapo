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

const ICONS = {ayam:'🍗',telur:'🥚',daging:'🥩',udang:'🦐',sotong:'🦑',ikan_bilis:'🐟',tauhu:'⬜',sosej:'🌭',bawang_merah:'🧅',bawang_besar:'🧅',bawang_putih:'🧄',cili_padi:'🌶️',cili_kisar:'🥫',halia:'🫚',kobis:'🥬',sawi:'🥬',lobak:'🥕',tomato:'🍅',kentang:'🥔',daun_limau:'🍃',serai:'🌿',nasi:'🍚',mee_maggi:'🍜',kicap_manis:'🍶',sos_tiram:'🦪',sos_cili:'🌶️',pes_tomyam:'🍲',kunyit:'🟡',lada_hitam:'⚫',limau:'🍋',minyak:'🛢️',garam:'🧂',gula:'🍬'};
const PROTEINS = ['chicken', 'beef', 'seafood', 'egg'];
let lastId = null;

function say(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(say.t);
  say.t = setTimeout(() => el.classList.remove('show'), 4000);
}

function choose(list, idOf) {
  const fresh = list.filter((x) => idOf(x) !== lastId);
  const from = fresh.length ? fresh : list;
  const pick = from[Math.floor(Math.random() * from.length)];
  lastId = idOf(pick);
  return pick;
}

// Load Data
// Reads from data/ first, then the main folder
async function getJson(name) {
  for (const path of [`./data/${name}`, `./${name}`]) {
    const res = await fetch(path);
    if (res.ok) return res.json();
  }
  throw new Error(`Missing ${name}`);
}

async function loadAppData() {
  const [recipeData, ingData, swapData] = await Promise.all(
    ['recipes.json', 'ingredients.json', 'swaps.json'].map(getJson));
  recipes = recipeData;
  ingredientsCatalog = ingData.categories;
  swapsMap = swapData;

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
      btn.textContent = `${ICONS[item.id] || ''} ${item.name}`;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        if (selectedFridge.has(item.id)) {
          selectedFridge.delete(item.id);
          btn.classList.remove('selected');
        } else {
          selectedFridge.add(item.id);
          btn.classList.add('selected');
        }
        btn.setAttribute('aria-pressed', selectedFridge.has(item.id));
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

// Proteins widen the choice (any of them); moods narrow it (all of them)
function tagPool() {
  const picked = [...selectedTags];
  const prot = picked.filter((t) => PROTEINS.includes(t));
  const mood = picked.filter((t) => !PROTEINS.includes(t));
  return recipes.filter((r) =>
    (!prot.length || prot.some((t) => r.tags.includes(t))) && mood.every((t) => r.tags.includes(t)));
}

function pickDish() {
  if (currentMode === 'random') {
    const recipe = choose(tagPool(), (r) => r.id);
    return { recipe, matchPercent: null, missing: [], matchedCount: 0, fallback: false };
  }
  const owned = getEffectiveOwnedSet();
  // Only dishes that use something you actually tapped
  const scored = recipes
    .filter((r) => r.ingredients.some((id) => selectedFridge.has(id)))
    .map((r) => {
      const missing = r.ingredients.filter((id) => !owned.has(id));
      const matchedCount = r.ingredients.length - missing.length;
      return { recipe: r, missing, matchedCount, matchPercent: Math.round((matchedCount / r.ingredients.length) * 100) };
    });
  // The first ingredient in each recipe is the main one; prefer dishes where you have it
  const withMain = scored.filter((s) => owned.has(s.recipe.ingredients[0]));
  const candidates = withMain.length ? withMain : scored;
  let pool = withMain.filter((s) => s.matchPercent >= 80);
  const fallback = !pool.length;
  if (fallback) {
    const top = Math.max(...candidates.map((s) => s.matchPercent));
    pool = candidates.filter((s) => s.matchPercent === top);
  }
  return { ...choose(pool, (s) => s.recipe.id), fallback };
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
      document.getElementById('matchRing').style.setProperty('--pct', matchPercent);
    });
    document.getElementById('matchNote').textContent = fallback
      ? 'No dish reached 80% yet — showing your closest match!'
      : missing.length ? 'Great match! Just a few things short.' : 'You have everything. Jom masak!';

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
    text.textContent = `${ICONS[id] || ''} ${ingredientNameMap[id] || id}`;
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
    li.tabIndex = 0;
    const toggle = () => { li.classList.toggle('done'); updateSteps(); };
    li.addEventListener('click', toggle);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') toggle(); });
    stepsList.appendChild(li);
  });

  updateSteps();
  const resultSection = document.getElementById('resultSection');
  resultSection.classList.remove('hidden');
  resultSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function updateSteps() {
  const all = document.querySelectorAll('#stepsList li').length;
  const done = document.querySelectorAll('#stepsList li.done').length;
  document.getElementById('stepFill').style.width = `${all ? (done / all) * 100 : 0}%`;
  document.getElementById('stepCount').textContent = done === all ? 'Siap! Selamat makan 🎉' : `${done} of ${all} steps done`;
}

function runSpinAnimation() {
  if (isSpinning) return;
  if (!recipes.length) return say('Menu is not loaded yet. Refresh and try again.');
  if (currentMode === 'random' && !tagPool().length) return say('No dish has all those moods. Remove one.');
  if (currentMode === 'fridge' && !recipes.some((r) => r.ingredients.some((id) => selectedFridge.has(id))))
    return say('Tap at least one main ingredient you have.');
  isSpinning = true;

  const spinBtn = document.getElementById('spinBtn');
  const btnText = document.getElementById('spinBtnText');
  const cloche = document.getElementById('clocheWrap');

  spinBtn.disabled = true;
  btnText.textContent = '🤔 Mengira menu...';
  cloche.classList.remove('opened');
  cloche.classList.add('shaking');

  const peek = document.getElementById('dishPeek');
  document.getElementById('resultSection').classList.add('hidden');
  const modeAtStart = currentMode;
  let ticks = 0;
  const tickInterval = setInterval(() => {
    playShakeTick(ticks++);
    peek.textContent = recipes[ticks % recipes.length].emoji;
  }, 150);
  cloche.classList.add('reeling');

  setTimeout(() => {
    clearInterval(tickInterval);
    cloche.classList.remove('shaking');
    cloche.classList.remove('reeling');
    cloche.classList.add('opened');
    currentMode = modeAtStart;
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
  loadAppData().catch(() => say('Menu could not load. Check that the .json files were uploaded, then refresh.'));

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Greeting based on time of day
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'Selamat pagi! Jom pilih sarapan / lunch ✨'
    : hr < 14 ? 'Selamat tengah hari! Lunch apa hari ni? 🍚'
    : hr < 19 ? 'Selamat petang! Nak masak apa hari ni? ☀️'
    : 'Selamat malam! Jom cari menu sedap 🌙';
  document.getElementById('greetingText').textContent = greet;

  document.getElementById('musicToggle').addEventListener('click', toggleAmbientMusic);

  document.getElementById('tabRandom').addEventListener('click', () => {
    if (isSpinning) return;
    currentMode = 'random';
    document.getElementById('resultSection').classList.add('hidden');
    document.getElementById('clocheWrap').classList.remove('opened');
    document.getElementById('tabRandom').classList.add('active');
    document.getElementById('tabFridge').classList.remove('active');
    document.getElementById('panelRandom').classList.remove('hidden');
    document.getElementById('panelFridge').classList.add('hidden');
  });

  document.getElementById('tabFridge').addEventListener('click', () => {
    if (isSpinning) return;
    currentMode = 'fridge';
    document.getElementById('resultSection').classList.add('hidden');
    document.getElementById('clocheWrap').classList.remove('opened');
    document.getElementById('tabFridge').classList.add('active');
    document.getElementById('tabRandom').classList.remove('active');
    document.getElementById('panelFridge').classList.remove('hidden');
    document.getElementById('panelRandom').classList.add('hidden');
  });

  document.querySelectorAll('#tagPills .pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.setAttribute('aria-pressed', !selectedTags.has(btn.dataset.tag));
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
    document.querySelectorAll('#fridgeCategories .pill').forEach((b) => { b.classList.remove('selected'); b.setAttribute('aria-pressed', 'false'); });
    document.getElementById('selectedCount').textContent = '0 items selected';
  });

  document.getElementById('clocheWrap').addEventListener('click', runSpinAnimation);
  document.addEventListener('visibilitychange', () => { if (document.hidden && musicPlaying) toggleAmbientMusic(); });
  document.getElementById('spinBtn').addEventListener('click', runSpinAnimation);
  document.getElementById('rerollBtn').addEventListener('click', runSpinAnimation);

  document.getElementById('copyMissingBtn').addEventListener('click', async () => {
    const text = 'Kena Beli (Abey Makey Gapo?):\n- ' + currentMissingForCopy.join('\n- ');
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
