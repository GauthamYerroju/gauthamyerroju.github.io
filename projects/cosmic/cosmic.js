// The working model at the top of the page: a wall of files read four at a time, in one of two
// orders. It is a simplified model of Cosmic's scheduler, written for this page, not its code.
(() => {
  const FILES = 480;
  const PICTURES = 120; // pictures in img/wall.webp, 12 across and 10 down
  const SLOTS = 4; // files read at once from a hard drive
  const READ_MS = 180; // a short job's measured average on the USB hard drive

  const wall = document.getElementById('wall');
  const list = wall.querySelector('ol');
  const map = document.getElementById('map');
  const pen = map.getContext('2d');
  const out = {
    waiting: document.getElementById('waiting'),
    read: document.getElementById('read'),
    filled: document.getElementById('filled'),
  };
  const buttons = {
    screen: document.getElementById('order-screen'),
    added: document.getElementById('order-added'),
    jump: document.getElementById('jump'),
    pause: document.getElementById('pause'),
    again: document.getElementById('again'),
  };

  const tiles = Array.from({ length: FILES }, (_, i) => {
    const tile = document.createElement('li');
    const picture = (i * 53) % PICTURES;
    tile.style.backgroundPosition = `${((picture % 12) / 11) * 100}% ${(Math.floor(picture / 12) / 9) * 100}%`;
    list.append(tile);
    return tile;
  });

  let state; // per file: 0 waiting, 1 being read, 2 read
  let running; // files being read, each with the time its read ends
  let readCount;
  let order = 'screen';
  let paused = true;
  let inView = true;
  let screen = [0, 0]; // first file on screen, and the one after the last
  let direction = 1;
  let clock = 0; // the model's own time, which stops while paused
  let last = 0;
  let screenSince = 0;
  let screenFilled = false;

  function measureScreen() {
    const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
    const row = tiles[0].offsetHeight + 4;
    const first = Math.max(0, Math.floor(wall.scrollTop / row)) * columns;
    const end = Math.ceil((wall.scrollTop + wall.clientHeight) / row) * columns;
    const next = [Math.min(first, FILES - 1), Math.min(FILES, end)];
    if (next[0] !== screen[0] || next[1] !== screen[1]) {
      if (next[0] !== screen[0]) direction = next[0] > screen[0] ? 1 : -1;
      screen = next;
      screenSince = clock;
      screenFilled = false;
    }
  }

  // The file to read next: on screen first, then outward from the screen, the scroll's way first.
  function nextFile() {
    if (order === 'added') return state.indexOf(0);
    for (let i = screen[0]; i < screen[1]; i++) if (state[i] === 0) return i;
    for (let step = 0; step < FILES; step++) {
      const below = screen[1] + step;
      const above = screen[0] - 1 - step;
      const pair = direction > 0 ? [below, above] : [above, below];
      for (const i of pair) if (i >= 0 && i < FILES && state[i] === 0) return i;
    }
    return -1;
  }

  function advance() {
    running = running.filter(({ file, ends }) => {
      if (ends > clock) return true;
      state[file] = 2;
      readCount++;
      tiles[file].className = 'done';
      return false;
    });
    while (running.length < SLOTS) {
      const file = nextFile();
      if (file < 0) break;
      state[file] = 1;
      tiles[file].className = 'reading';
      running.push({ file, ends: clock + READ_MS * (0.5 + Math.random()) });
    }
  }

  function report() {
    let waiting = 0;
    for (let i = screen[0]; i < screen[1]; i++) if (state[i] !== 2) waiting++;
    if (!waiting && !screenFilled) {
      screenFilled = true;
      out.filled.textContent = `${((clock - screenSince) / 1000).toFixed(1)} s`;
    } else if (waiting && !screenFilled) {
      out.filled.textContent = 'not yet';
    }
    out.waiting.textContent = waiting;
    out.read.textContent = readCount;
  }

  function drawMap() {
    const ratio = window.devicePixelRatio || 1;
    const width = map.clientWidth * ratio;
    const height = map.clientHeight * ratio;
    if (map.width !== width) map.width = width;
    if (map.height !== height) map.height = height;
    pen.clearRect(0, 0, width, height);
    const cell = width / FILES;
    for (let i = 0; i < FILES; i++) {
      pen.fillStyle = state[i] === 2 ? '#dda3e4' : state[i] === 1 ? '#ffffff' : '#3d434b';
      pen.fillRect(i * cell, 6 * ratio, Math.max(1, cell - ratio * 0.5), height - 12 * ratio);
    }
    pen.strokeStyle = '#ffffff';
    pen.lineWidth = 2 * ratio;
    pen.strokeRect(
      screen[0] * cell + ratio,
      2 * ratio,
      (screen[1] - screen[0]) * cell - 2 * ratio,
      height - 4 * ratio,
    );
  }

  function draw() {
    measureScreen();
    report();
    drawMap();
  }

  function frame(now) {
    if (paused || !inView) return;
    clock += Math.min(100, now - last);
    last = now;
    measureScreen();
    advance();
    report();
    drawMap();
    if (readCount < FILES) requestAnimationFrame(frame);
    else setPaused(true);
  }

  function setPaused(value) {
    paused = value;
    const finished = readCount === FILES;
    buttons.pause.textContent = finished ? 'All read' : !value ? 'Pause' : clock ? 'Continue' : 'Start reading';
    buttons.pause.disabled = finished;
    if (!value) resume();
  }

  function resume() {
    last = performance.now();
    requestAnimationFrame(frame);
  }

  function restart() {
    state = new Array(FILES).fill(0);
    running = [];
    readCount = 0;
    clock = 0;
    screenSince = 0;
    screenFilled = false;
    for (const tile of tiles) tile.className = '';
  }

  function setOrder(value) {
    order = value;
    buttons.screen.setAttribute('aria-pressed', String(value === 'screen'));
    buttons.added.setAttribute('aria-pressed', String(value === 'added'));
    // A comparison is only fair from an empty wall.
    const stopped = paused;
    restart();
    wall.scrollTop = 0;
    draw();
    if (stopped) setPaused(false);
  }

  buttons.screen.addEventListener('click', () => setOrder('screen'));
  buttons.added.addEventListener('click', () => setOrder('added'));
  buttons.pause.addEventListener('click', () => setPaused(!paused));
  buttons.again.addEventListener('click', () => {
    const stopped = paused;
    restart();
    draw();
    if (stopped) setPaused(false);
  });
  buttons.jump.addEventListener('click', () => {
    // To the largest run of the wall not read yet, as far from here as it goes.
    const end = wall.scrollHeight - wall.clientHeight;
    wall.scrollTop = wall.scrollTop > end / 2 ? 0 : end;
    draw();
  });
  wall.addEventListener('scroll', () => paused && draw(), { passive: true });
  window.addEventListener('resize', draw);

  restart();
  draw();
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  setPaused(still);
  new IntersectionObserver(([entry]) => {
    const was = inView;
    inView = entry.isIntersecting;
    if (inView && !was && !paused) resume();
  }).observe(wall);
})();

// Marks the section being read in the contents list.
(() => {
  const links = new Map(
    [...document.querySelectorAll('.contents a')].map((a) => [a.getAttribute('href').slice(1), a]),
  );
  const parts = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  let current;
  const mark = () => {
    let here = null;
    for (const part of parts) if (part.getBoundingClientRect().top < innerHeight * 0.35) here = part;
    const link = here && links.get(here.id);
    if (link === current) return;
    current?.removeAttribute('aria-current');
    link?.setAttribute('aria-current', 'location');
    current = link;
  };
  let queued = false;
  addEventListener(
    'scroll',
    () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        mark();
      });
    },
    { passive: true },
  );
  mark();
})();
