// The interactive parts of the Cosmic pages, apart from the wall (wall.js). Each is a simplified
// model with pretend data. None starts by itself: each waits at step 0 for its Start button.
// The colours are set in cosmic.css.

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

function el(tag, className, html) {
  const made = document.createElement(tag);
  if (className) made.className = className;
  if (html != null) made.innerHTML = html;
  return made;
}
function button(label, onClick, className) {
  const made = el('button', className, label);
  made.type = 'button';
  made.addEventListener('click', onClick);
  return made;
}
// A row of choices, of which one is picked.
function choice(name, labels, onPick) {
  const row = el('div', 'cosmic-controls');
  row.setAttribute('role', 'radiogroup');
  labels.forEach((text, i) => {
    const label = el('label');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = name;
    radio.checked = i === 0;
    radio.addEventListener('change', () => onPick(i));
    label.append(radio, text);
    row.append(label);
  });
  return row;
}
// Controls for something that goes step by step: Start, Back, Next, Restart and a numbered row
// that begins at 0, the state before anything has happened.
function stepper(show) {
  const bar = el('div', 'cosmic-controls');
  const numbers = el('ol', 'steps');
  let count = 1;
  let at = 0;
  let timer = 0;
  const start = button('Start', () => (timer ? stop() : play()), 'primary');
  const back = button('Back', () => go(at - 1, false));
  const next = button('Next', () => go(at + 1, true));
  const restart = button('Restart', () => go(0, false));
  bar.append(start, back, next, restart, numbers);
  function go(to, forward) {
    if (!forward) stop();
    at = Math.max(0, Math.min(count - 1, to));
    [...numbers.children].forEach((item, i) => {
      item.firstChild.classList.toggle('done', i < at);
      if (i === at) item.firstChild.setAttribute('aria-current', 'step');
      else item.firstChild.removeAttribute('aria-current');
    });
    back.disabled = at === 0;
    next.disabled = at === count - 1;
    if (timer && next.disabled) stop();
    show(at, forward);
  }
  function play() {
    start.classList.remove('primary');
    start.textContent = 'Pause';
    if (at === count - 1) go(0, false);
    timer = setInterval(() => go(at + 1, true), 2800);
    go(at + 1, true);
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
    start.textContent = 'Start';
  }
  return {
    bar,
    // Sets how many steps there are, counting step 0, and goes back to it.
    set(steps) {
      stop();
      count = steps;
      numbers.replaceChildren(
        ...Array.from({ length: steps }, (_, i) => {
          const item = el('li');
          item.append(button(String(i), () => go(i, false)));
          return item;
        }),
      );
      go(0, false);
    },
  };
}
// Runs tick(milliseconds) once a frame while isOn() holds.
function frames(isOn, tick) {
  let last = performance.now();
  const frame = (now) => {
    if (!isOn()) return;
    tick(Math.min(100, now - last));
    last = now;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// Architecture diagrams: every .diagram holds boxes ([data-box]) and one or more flows
// ([data-flow]), whose list items name the two boxes a step runs between.
for (const diagram of document.querySelectorAll('.diagram')) {
  const SVG = 'http://www.w3.org/2000/svg';
  const map = diagram.querySelector('.diagram-map');
  const boxes = new Map([...map.querySelectorAll('[data-box]')].map((box) => [box.dataset.box, box]));
  const flows = [...diagram.querySelectorAll('[data-flow]')].map((list) => ({
    name: list.dataset.flow,
    intro: list.dataset.intro,
    steps: [...list.children].map((item) => ({
      from: item.dataset.from,
      to: item.dataset.to,
      kind: 'lost' in item.dataset ? 'lost' : (item.dataset.kind ?? 'sent'),
      text: item.innerHTML,
    })),
  }));
  diagram.querySelector('.diagram-flows').remove();

  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<defs>${['sent', 'lost', 'http', 'socket']
    .map((name) => `<marker id="${diagram.id}-${name}" class="${name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z"/></marker>`)
    .join('')}</defs>`;
  const lineOf = new Map();
  for (const { steps } of flows)
    for (const { from, to } of steps) {
      const key = [from, to].sort().join(' ');
      if (!lineOf.has(key)) lineOf.set(key, svg.appendChild(document.createElementNS(SVG, 'line')));
    }
  const active = svg.appendChild(document.createElementNS(SVG, 'line'));
  const dot = svg.appendChild(document.createElementNS(SVG, 'circle'));
  dot.setAttribute('r', '6');
  map.prepend(svg);

  let flow = flows[0];
  let step = 0;
  const text = el('p', 'diagram-step');
  text.setAttribute('aria-live', 'polite');
  const steps = stepper((at, forward) => {
    step = at;
    text.innerHTML = at ? flow.steps[at - 1].text : `${flow.intro} Press Start, or Next to go one step at a time.`;
    draw(forward);
  });
  const flowChoice = choice(`flow-${diagram.id}`, flows.map(({ name }) => name), (i) => {
    flow = flows[i];
    steps.set(flow.steps.length + 1);
  });
  flowChoice.setAttribute('aria-label', 'What happens');
  diagram.prepend(flowChoice, steps.bar, text);

  const centre = (name) => {
    const box = boxes.get(name);
    return [box.offsetLeft + box.offsetWidth / 2, box.offsetTop + box.offsetHeight / 2];
  };
  // Where the line from one box's centre to another's leaves the first box, with a small gap.
  const edge = (name, toward) => {
    const box = boxes.get(name);
    const [x, y] = centre(name);
    const [dx, dy] = [toward[0] - x, toward[1] - y];
    const scale = Math.min((box.offsetWidth / 2 + 5) / Math.abs(dx || 1e-6), (box.offsetHeight / 2 + 5) / Math.abs(dy || 1e-6));
    return [x + dx * scale, y + dy * scale];
  };
  const place = (line, from, to) => {
    const a = edge(from, centre(to));
    const b = edge(to, centre(from));
    for (const [name, value] of [['x1', a[0]], ['y1', a[1]], ['x2', b[0]], ['y2', b[1]]]) line.setAttribute(name, value);
    return [a, b];
  };
  function draw(animate) {
    const shown = new Set(flow.steps.map(({ from, to }) => [from, to].sort().join(' ')));
    for (const [key, line] of lineOf) {
      line.style.display = shown.has(key) ? '' : 'none';
      if (shown.has(key)) place(line, ...key.split(' '));
    }
    const now = flow.steps[step - 1];
    active.style.display = dot.style.display = now ? '' : 'none';
    for (const [name, box] of boxes) {
      box.classList.toggle('from', name === now?.from);
      box.classList.toggle('to', name === now?.to);
    }
    if (!now) return;
    const [a, b] = place(active, now.from, now.to);
    // A lost message stops halfway.
    const end = now.kind === 'lost' ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : b;
    active.setAttribute('x2', end[0]);
    active.setAttribute('y2', end[1]);
    active.setAttribute('class', `active ${now.kind}`);
    active.setAttribute('marker-end', `url(#${diagram.id}-${now.kind})`);
    dot.setAttribute('class', now.kind);
    dot.setAttribute('cx', end[0]);
    dot.setAttribute('cy', end[1]);
    if (animate && !still)
      dot.animate([{ transform: `translate(${a[0] - end[0]}px, ${a[1] - end[1]}px)` }, { transform: 'none' }], { duration: 800, easing: 'ease-in-out' });
  }
  steps.set(flow.steps.length + 1);
  new ResizeObserver(() => draw(false)).observe(map);
}

// Nothing blocks: clicks keep arriving while one video is decoded, on the main thread or in a
// worker. Time is simulated, so the picture can keep moving while the "thread" is busy.
(() => {
  const demo = document.getElementById('block-demo');
  if (!demo) return;
  const RUN_MS = 5200;
  const CLICK_EVERY_MS = 260;
  const DECODE_AT_MS = 900;
  const DECODE_MS = 2600;
  const ANSWER_MS = 40;
  demo.replaceChildren();
  let inWorker = false;
  let running = false;
  let clock;
  let waiting;
  let answered;
  let nextClick;
  let mainFreeAt;
  let longest;
  const modes = choice('block-mode', ['Decode on the main thread', 'Decode in a worker'], (i) => {
    inWorker = i === 1;
    reset();
  });
  const bar = el('div', 'cosmic-controls');
  const start = button('Start', () => (running ? pause() : run()), 'primary');
  bar.append(start, button('Restart', reset));
  const status = el('p', 'panel-status');
  status.setAttribute('aria-live', 'polite');
  const stage = el(
    'div',
    'block-stage',
    '<div class="block-row"><span>Clicks waiting</span><div class="block-dots" data-part="waiting"></div></div>' +
      '<div class="block-row"><span>Main thread</span><div class="block-lane" data-part="main"><b></b><i></i></div></div>' +
      '<div class="block-row"><span>Worker process</span><div class="block-lane" data-part="worker"><b></b><i></i></div></div>' +
      '<div class="block-row"><span>Clicks answered</span><div class="block-dots" data-part="answered"></div></div>',
  );
  demo.append(modes, bar, status, stage);
  const part = (name) => stage.querySelector(`[data-part="${name}"]`);

  function lane(name, label, share) {
    const row = part(name);
    row.classList.toggle('busy', share > 0);
    row.querySelector('b').textContent = label;
    row.querySelector('i').style.width = `${share * 100}%`;
  }
  function draw() {
    const decoding = clock >= DECODE_AT_MS && clock < DECODE_AT_MS + DECODE_MS;
    const share = decoding ? (clock - DECODE_AT_MS) / DECODE_MS : 0;
    const done = clock >= DECODE_AT_MS + DECODE_MS;
    const video = decoding ? 'Decoding a video' : done ? 'Video decoded' : '';
    lane('main', decoding && !inWorker ? video : 'Answering clicks', inWorker ? 0 : share);
    lane('worker', inWorker ? video || 'Idle' : 'Idle', inWorker ? share : 0);
    part('waiting').replaceChildren(...waiting.map(() => el('i')));
    part('answered').replaceChildren(...answered.slice(-40).map((wait) => el('i', wait > 150 ? 'bad' : 'good')));
    if (clock === 0)
      status.textContent = `Step 0: nothing is running. Clicks will arrive about four times a second, and one video needs ${DECODE_MS / 1000} seconds of decoding ${inWorker ? 'in a worker process' : 'on the main thread'}.`;
    else
      status.textContent = `Clicks answered: ${answered.length}. Longest wait for an answer: ${Math.round(longest).toLocaleString('en')} ms.${
        clock >= RUN_MS ? (longest > 150 ? ' While the main thread decoded, every click had to wait.' : ' The main thread stayed free, so no click waited.') : ''
      }`;
  }
  function tick(ms) {
    clock = Math.min(RUN_MS, clock + ms);
    while (nextClick <= clock && nextClick < RUN_MS - 300) {
      waiting.push(nextClick);
      nextClick += CLICK_EVERY_MS;
    }
    const busyUntil = inWorker ? 0 : DECODE_AT_MS + DECODE_MS;
    while (waiting.length) {
      const startAt = Math.max(waiting[0], mainFreeAt, waiting[0] >= DECODE_AT_MS || mainFreeAt > DECODE_AT_MS ? busyUntil : 0);
      if (startAt + ANSWER_MS > clock) break;
      const wait = startAt + ANSWER_MS - waiting.shift();
      mainFreeAt = startAt + ANSWER_MS;
      longest = Math.max(longest, wait);
      answered.push(wait);
    }
    draw();
    if (clock >= RUN_MS) pause();
  }
  function run() {
    if (clock >= RUN_MS) reset();
    running = true;
    start.classList.remove('primary');
    start.textContent = 'Pause';
    frames(() => running, tick);
  }
  function pause() {
    running = false;
    start.textContent = clock >= RUN_MS ? 'Start' : 'Continue';
  }
  function reset() {
    running = false;
    start.textContent = 'Start';
    clock = 0;
    waiting = [];
    answered = [];
    nextClick = 200;
    mainFreeAt = 0;
    longest = 0;
    draw();
  }
  reset();
})();

// Identity by contents: files on the left, the pictures the catalog knows on the right.
(() => {
  const demo = document.getElementById('identity-demo');
  if (!demo) return;
  const COLOURS = ['#4f9bd9', '#d9883a', '#86cf97', '#dda3e4', '#e0c35c', '#f08a8a', '#8f98aa'];
  const NEW_NAMES = ['holiday.jpg', 'DSC_2291.jpg', 'final-v2.jpg', 'untitled.jpg', 'export (3).jpg'];
  const log = document.getElementById('identity-log');
  // A made-up hash: the same contents always give the same six characters.
  const hashOf = (contents) => (Math.imul(contents + 11, 2654435761) >>> 0).toString(16).padStart(8, '0').slice(0, 6);
  let files;
  let nextContents;
  let renames;

  function render(changed) {
    const swatch = (contents) => `<i style="background:${COLOURS[contents % COLOURS.length]}"></i>`;
    demo.querySelector('.identity-files').innerHTML = files
      .map(
        (file, i) =>
          `<li${file === changed ? ' class="changed"' : ''}>${swatch(file.contents)}<span><b>${file.name}</b><code>${hashOf(file.contents)}</code></span><span class="cosmic-controls"><button type="button" data-do="rename" data-file="${i}">Rename</button><button type="button" data-do="copy" data-file="${i}">Copy</button><button type="button" data-do="edit" data-file="${i}">Edit</button></span></li>`,
      )
      .join('');
    const pictures = new Map();
    for (const file of files) pictures.set(file.contents, (pictures.get(file.contents) ?? 0) + 1);
    demo.querySelector('.identity-pictures').innerHTML = [...pictures]
      .map(
        ([contents, copies]) =>
          `<li${contents === changed?.contents ? ' class="changed"' : ''}>${swatch(contents)}<span><code>${hashOf(contents)}</code>${copies === 1 ? 'one file' : `${copies} copies`}</span></li>`,
      )
      .join('');
    demo.querySelector('.identity-count').textContent = `${files.length} files, ${pictures.size} ${pictures.size === 1 ? 'picture' : 'pictures'}`;
  }
  function reset() {
    files = [
      { name: 'IMG_0412.jpg', contents: 0 },
      { name: 'Downloads/photo (1).jpg', contents: 0 },
      { name: 'scan-07.png', contents: 1 },
    ];
    nextContents = 2;
    renames = 0;
    log.textContent = 'Step 0: three files, and two of them hold the same picture. Rename, copy or edit one.';
    render();
  }
  demo.addEventListener('click', (event) => {
    const { do: action, file: index } = event.target.dataset ?? {};
    if (action === 'restart') return reset();
    const file = files[index];
    if (!file) return;
    let changed = file;
    if (action === 'rename') {
      const old = file.name;
      file.name = NEW_NAMES[renames++ % NEW_NAMES.length];
      log.textContent = `${old} is now ${file.name}. Its contents are the same, so its hash is the same, and the catalog still knows the picture.`;
    } else if (action === 'copy') {
      if (files.length >= 7) return (log.textContent = 'That is enough files for this model. Restart to begin again.');
      changed = { name: `Copy of ${file.name}`, contents: file.contents };
      files.splice(Number(index) + 1, 0, changed);
      log.textContent = 'A copy has the same contents, so it is the same picture with one more copy. No second thumbnail is made.';
    } else if (action === 'edit') {
      file.contents = nextContents++;
      log.textContent = `${file.name} was changed, so its hash changed. To the catalog it is a different picture now.`;
    }
    render(changed);
  });
  reset();
})();

// The reading queue: a folder with a screen on it, everything else, and one hard drive that
// reads four files at a time.
(() => {
  const demo = document.getElementById('queue-model');
  if (!demo) return;
  const SLOTS = 4;
  const LONG_AT_ONCE = 3; // long work may fill every slot but one
  const SHORT_MS = 900; // slowed down from about 180 ms
  const LONG_MS = 5000; // shortened: a long read really takes as long as about 13 short ones
  const FOLDER = 20;
  const SCREEN = 8;
  // The taking order. A file's place on screen and the length of its work are ranked together.
  const ORDER = [
    (file) => file.viewed,
    (file) => onScreen(file) && !file.long,
    (file) => file.inFolder && !file.long,
    (file) => onScreen(file),
    (file) => !file.long,
    (file) => file.inFolder,
    () => true,
  ];
  demo.replaceChildren();
  const bar = el('div', 'cosmic-controls');
  const start = button('Start', () => setRunning(!running), 'primary');
  bar.append(
    start,
    button('Restart', reset),
    button('Open a video in the viewer', openVideo),
    button('Scroll to another screen', scroll),
    button('Add 12 files', addFiles),
  );
  const status = el('p', 'panel-status');
  status.setAttribute('aria-live', 'polite');
  const slotRow = el('div', 'queue-slots');
  const folder = el('div', 'queue-tiles');
  const rest = el('div', 'queue-tiles');
  demo.append(
    bar,
    status,
    el('p', 'queue-label', 'One hard drive reads four files at a time'),
    slotRow,
    el('p', 'queue-label', 'The open folder. The outlined files are on screen.'),
    folder,
    el('p', 'queue-label', 'Everything else in the collection'),
    rest,
    el(
      'p',
      'panel-note queue-key',
      '<i class="s-wait"></i>waiting <i class="s-run"></i>being read <i class="s-thumb"></i>has a thumbnail <i class="s-thumb video"></i>video, full read still to come <i class="s-done"></i>finished',
    ),
  );
  const slots = Array.from({ length: SLOTS }, () => slotRow.appendChild(el('div')));
  let files;
  let running = false;
  let screenAt;
  let slotFiles;

  function onScreen(file) {
    return file.inFolder && file.place >= screenAt && file.place < screenAt + SCREEN;
  }
  const rank = (file) => ORDER.findIndex((holds) => holds(file));
  const waiting = () => files.filter((file) => !file.done && !slotFiles.includes(file));
  function add(count, inFolder) {
    for (let i = 0; i < count; i++) {
      const place = files.filter((file) => file.inFolder === inFolder).length;
      const tile = (inFolder ? folder : rest).appendChild(el('i'));
      files.push({ number: files.length + 1, inFolder, place, video: place % 4 === 3, long: false, done: false, thumb: false, viewed: false, tile });
    }
  }
  function fill() {
    const sorted = waiting().sort((a, b) => rank(a) - rank(b) || a.number - b.number);
    for (const file of sorted) {
      const free = slotFiles.indexOf(null);
      if (free < 0) return;
      if (file.long && slotFiles.filter((other) => other?.long).length >= LONG_AT_ONCE) continue;
      file.spent = 0;
      slotFiles[free] = file;
    }
  }
  function tick(ms) {
    slotFiles.forEach((file, i) => {
      if (!file) return;
      file.spent += ms;
      if (file.spent < (file.long ? LONG_MS : SHORT_MS)) return;
      slotFiles[i] = null;
      file.thumb = true;
      // A big video is sampled first. Its full read then waits as long work.
      if (file.video && !file.long) file.long = true;
      else file.done = true;
    });
    fill();
    draw();
    if (files.every((file) => file.done)) {
      setRunning(false);
      say('Everything is read. Restart to see it again.');
    }
  }
  function draw() {
    for (const file of files) {
      const state = slotFiles.includes(file) ? 's-run' : file.done ? 's-done' : file.thumb ? 's-thumb' : 's-wait';
      const name = `${state}${file.video ? ' video' : ''}${onScreen(file) ? ' on-screen' : ''}${file.viewed ? ' viewed' : ''}`;
      if (file.tile.className !== name) file.tile.className = name;
      const label = `${file.number}`;
      if (file.tile.textContent !== label) file.tile.textContent = label;
    }
    slots.forEach((slot, i) => {
      const file = slotFiles[i];
      const name = file ? `File ${file.number}: ${file.long ? 'full read' : 'thumbnail'}` : 'Free';
      if (slot.dataset.name !== name) {
        slot.dataset.name = name;
        slot.className = file ? (file.long ? 'long' : 'short') : '';
        slot.innerHTML = file ? `${name}<progress max="1" aria-label="${name}"></progress>` : name;
      }
      if (file) slot.querySelector('progress').value = file.spent / (file.long ? LONG_MS : SHORT_MS);
    });
  }
  const say = (message) => (status.textContent = message);
  function setRunning(on) {
    running = on;
    start.classList.remove('primary');
    start.textContent = on ? 'Pause' : 'Continue';
    if (on) frames(() => running, tick);
  }
  function reset() {
    running = false;
    start.textContent = 'Start';
    folder.replaceChildren();
    rest.replaceChildren();
    files = [];
    slotFiles = new Array(SLOTS).fill(null);
    screenAt = 0;
    add(FOLDER, true);
    add(12, false);
    say('Step 0: nothing has been read. Files 1 to 8 are on screen, and every fourth file is a big video. Press Start.');
    draw();
  }
  function openVideo() {
    const picked = waiting().findLast((file) => file.video && !file.viewed) ?? waiting().at(-1);
    if (!picked) return say('Nothing is waiting. Add files or restart.');
    for (const file of files) file.viewed = false;
    picked.viewed = true;
    say(`File ${picked.number} is open in the viewer, so all of its work goes first: thumbnail, then full read.`);
    draw();
  }
  function scroll() {
    screenAt = screenAt + SCREEN > FOLDER - SCREEN ? (screenAt === FOLDER - SCREEN ? 0 : FOLDER - SCREEN) : screenAt + SCREEN;
    say(`The screen now shows files ${screenAt + 1} to ${screenAt + SCREEN}. They go first, and nothing was written to the database.`);
    draw();
  }
  function addFiles() {
    if (files.length >= 68) return say('That is enough files for this model.');
    add(12, false);
    say('A scan found 12 more files. Their thumbnails wait behind the open folder, and their full reads come last.');
    draw();
  }
  reset();
})();

// Files at once per drive: the measured levels as a chart, with one statement per drive.
// The numbers are from Cosmic's jobs-per-drive analysis: 3,296 images, 659 at each level.
(() => {
  const demo = document.getElementById('slots-demo');
  if (!demo) return;
  const LEVELS = [1, 2, 4, 8, 15];
  const drives = [
    { id: 'hdd', name: 'A hard drive', rate: [14.3, 25.4, 37.9, 39.8, 40.6], time: [46, 52, 75, 111, 245], used: 4, why: 'The read head is the limit: past four files at once, the total rises by at most 7%, and each file takes longer.' },
    { id: 'nvme', name: 'An NVMe drive', rate: [21.2, 41.2, 83.8, 148.8, 144.5], time: [31, 30, 29, 33, 61], used: 8, why: 'The processor is the limit: it scales until every core is busy, 8 on this PC.' },
  ];
  const level = document.getElementById('slots-level');
  const chart = document.getElementById('slots-chart');
  const HEIGHT = 250;
  const TOP = 16;
  const BOTTOM = 44;
  const LEFT = 40;
  const Y_MAX = 160;

  function draw() {
    const width = chart.clientWidth;
    if (!width) return;
    const narrow = width < 480;
    const right = narrow ? 16 : 110; // room for each line's name at its end
    const x = (i) => LEFT + ((width - LEFT - right) * i) / (LEVELS.length - 1);
    const y = (value) => TOP + (HEIGHT - TOP - BOTTOM) * (1 - value / Y_MAX);
    const picked = Number(level.value);
    let svg = `<svg viewBox="0 0 ${width} ${HEIGHT}" width="${width}" height="${HEIGHT}" role="img" aria-label="Images finished each second at each number of files read at once, for a hard drive and an NVMe drive.">`;
    for (const tick of [0, 50, 100, 150])
      svg += `<line class="grid" x1="${LEFT}" x2="${width - right}" y1="${y(tick)}" y2="${y(tick)}"/><text class="tick" x="${LEFT - 8}" y="${y(tick) + 4}" text-anchor="end">${tick}</text>`;
    svg += `<line class="guide" x1="${x(picked)}" x2="${x(picked)}" y1="${TOP}" y2="${HEIGHT - BOTTOM}"/>`;
    LEVELS.forEach((count, i) => {
      svg += `<text class="tick${i === picked ? ' picked' : ''}" x="${x(i)}" y="${HEIGHT - BOTTOM + 18}" text-anchor="middle">${count}</text>`;
    });
    svg += `<text class="axis" x="${(LEFT + width - right) / 2}" y="${HEIGHT - 6}" text-anchor="middle">Files read at once</text>`;
    for (const drive of drives) {
      const points = drive.rate.map((rate, i) => [x(i), y(rate)]);
      svg += `<polyline class="series ${drive.id}" points="${points.map((point) => point.join(',')).join(' ')}"/>`;
      points.forEach(([px, py], i) => {
        if (LEVELS[i] === drive.used) svg += `<circle class="limit ${drive.id}" cx="${px}" cy="${py}" r="10"/>`;
        svg += `<circle class="point ${drive.id}" cx="${px}" cy="${py}" r="${i === picked ? 6 : 4}"/>`;
      });
      const [px, py] = points[picked];
      const anchor = picked === LEVELS.length - 1 && narrow ? 'end' : picked === 0 ? 'start' : 'middle';
      svg += `<text class="value" x="${px}" y="${py + (drive.id === 'hdd' ? 24 : -13)}" text-anchor="${anchor}">${drive.rate[picked]}</text>`;
      if (!narrow) svg += `<text class="name" x="${points.at(-1)[0] + 14}" y="${points.at(-1)[1] + 4}">${drive.name.slice(2)}</text>`;
    }
    LEVELS.forEach((_, i) => {
      const half = (x(1) - x(0)) / 2;
      svg += `<rect class="hit" data-level="${i}" x="${x(i) - half}" y="0" width="${half * 2}" height="${HEIGHT}"/>`;
    });
    chart.innerHTML = `${svg}</svg>`;
    document.getElementById('slots-count').textContent = LEVELS[picked];
    document.getElementById('slots-facts').innerHTML = drives
      .map((drive) => {
        const verdict = LEVELS[picked] === drive.used ? ' <b>This is the limit Cosmic uses.</b>' : LEVELS[picked] > drive.used ? ' That is past the limit Cosmic uses.' : '';
        return `<li><strong>${drive.name}</strong> at ${LEVELS[picked]} at once: ${drive.rate[picked]} images a second, ${drive.time[picked]} ms for each.${verdict} ${drive.why}</li>`;
      })
      .join('');
  }
  level.addEventListener('input', draw);
  chart.addEventListener('click', (event) => {
    const hit = event.target.closest('.hit');
    if (!hit) return;
    level.value = hit.dataset.level;
    draw();
  });
  new ResizeObserver(draw).observe(chart);
  draw();
})();

// Failures: one flowchart with a branch for each cause, followed step by step.
(() => {
  const demo = document.getElementById('retry-demo');
  if (!demo) return;
  // Each node: its look, its label, and what happens there.
  const BRANCHES = [
    ['The worker crashes', [['bad', 'Worker dies', 'The worker process dies in the decoder. The server is unharmed, and the job goes back to waiting.'], ['alone', 'One more try, alone', 'It runs again with nothing else running, in case the crash was a shortage of memory.'], ['end bad', 'Reported: decoder crashed', 'If it crashes again with nothing else running, the file is to blame. It is set aside and never retried on its own.']]],
    ['The disk gives an error', [['bad', 'Read fails', 'A read fails. Drives and network shares often recover.'], ['wait', 'Wait 30 s, 2 min, 10 min', 'The job is tried again after each wait, and the waits grow: retry with backoff.'], ['end bad', 'Reported: disk error', 'If the last try fails too, it is reported, with a Retry button.']]],
    ['The drive is unplugged', [['bad', 'Folder gone', "The folder can't be reached. Nothing is wrong with the file."], ['wait', 'Check every minute', 'The job simply keeps waiting, and counts no failure.'], ['end good', 'Read when it returns', 'Once the drive is back, the work carries on.']]],
    ['The file is damaged', [['bad', "Can't be decoded", 'The file is read without trouble, but no decoder can draw it.'], ['end bad', 'Reported at once', 'The same bytes would give the same answer, so there is no retry. The decoder’s own message is kept.']]],
    ['The worker goes silent', [['bad', 'Silent for 6 minutes', 'Nothing is heard from the worker for 6 minutes.'], ['end bad', 'Stopped and reported', 'The worker is stopped. A second try could tie up one of the drive’s reads for another six minutes.']]],
    ['The file changes meanwhile', [['bad', 'Result dropped', 'A scan found that the file changed while it was being read, so the old result is dropped.'], ['end good', 'New version read', 'The new version is read like any new file.']]],
  ];
  demo.replaceChildren();
  let branch = 0;
  const text = el('p', 'panel-status');
  text.setAttribute('aria-live', 'polite');
  const flow = el('div', 'flow');
  const startNode = flow.appendChild(el('div', 'flow-start', '<b>A worker reads the file</b>'));
  const rows = BRANCHES.map(([name, nodes], i) => {
    const row = flow.appendChild(el('div', 'flow-branch'));
    const pick = button(name, () => choose(i), 'flow-cause');
    row.append(pick, ...nodes.map(([look, label]) => el('span', `flow-node ${look}`, `<b>${label}</b>`)));
    return row;
  });
  const steps = stepper((at) => {
    startNode.classList.toggle('now', at === 0);
    rows.forEach((row, i) => {
      row.classList.toggle('picked', i === branch);
      [...row.children].forEach((node, k) => {
        node.classList.toggle('on', i === branch && k <= at && at > 0);
        node.classList.toggle('now', i === branch && k === at && at > 0);
      });
    });
    text.textContent = at
      ? BRANCHES[branch][1][at - 1][2]
      : `Step 0: every job starts the same way. What happens next depends on what goes wrong. The picked cause is "${BRANCHES[branch][0]}". Click another to change it, then press Start.`;
  });
  function choose(i) {
    branch = i;
    steps.set(BRANCHES[i][1].length + 1);
  }
  demo.append(steps.bar, text, flow);
  choose(0);
})();

// Signalling: two tabs and the server, and four scenarios to step through. Every state is worked
// out from the start, so going back is as exact as going forward.
(() => {
  const demo = document.getElementById('signal-demo');
  if (!demo) return;
  const TRIP_MS = 900;
  const NAMES = { folders: 'Folders', settings: 'Settings', picture: 'Picture 7' };
  const keys = Object.keys(NAMES);
  const LINKS = { ok: 'connected', cut: "cut off, and doesn't know yet", knows: 'knows it is cut off, and keeps trying' };
  const makeTab = () => ({ link: 'ok', cache: Object.fromEntries(keys.map((key) => [key, [1, 'fresh']])) });
  const initial = () => ({ server: { folders: 1, settings: 1, picture: 1 }, a: makeTab(), b: makeTab() });
  // A message: [tab, lane, to the server?, label, lost?]. A step: [text, messages, change to the state].
  const SCENARIOS = [
    ['A tab makes a change', 'Both tabs show the same folders, version 1.', [
      ['Tab A sends the change over HTTP, because a change needs an answer or an error.', [['a', 'http', true, 'add']], (s) => (s.server.folders = 2)],
      ['The answer goes back to the tab that asked. Tab A reads its list again and is up to date.', [['a', 'http', false, 'done']], (s) => (s.a.cache.folders = [2, 'fresh'])],
      ['The server tells the other tab over the socket. The push only says: the folders changed, read them again.', [['b', 'socket', false, 'changed']], (s) => (s.b.cache.folders = [1, 'stale'])],
      ['Tab B asks for the folders over HTTP.', [['b', 'http', true, 'read']], (s) => (s.b.cache.folders = [1, 'fetching'])],
      ['Both tabs now show version 2. Had the push been lost, Tab B would be behind, but never wrong for good.', [['b', 'http', false, 'v2']], (s) => (s.b.cache.folders = [2, 'fresh'])],
    ]],
    ['A thumbnail finishes', 'A worker has just finished the thumbnail of picture 7.', [
      ['The server saves the new thumbnail as version 2.', [], (s) => (s.server.picture = 2)],
      ['A small change travels inside the push itself, so both tabs get the new state without asking.', [['a', 'socket', false, 'v2'], ['b', 'socket', false, 'v2']], (s) => (s.a.cache.picture = s.b.cache.picture = [2, 'fresh'])],
    ]],
    ['A connection dies', 'Tab B is on a phone that is about to change networks.', [
      ["Tab B's connection is dead, and neither side has been told.", [], (s) => (s.b.link = 'cut')],
      ['Tab A adds a folder, as before.', [['a', 'http', true, 'add']], (s) => { s.server.folders = 2; s.a.cache.folders = [2, 'fresh']; }],
      ['The push to Tab B is lost. Tab B still shows version 1, and believes it is up to date.', [['b', 'socket', false, 'changed', true]], () => {}],
      ["The server sends a small heartbeat every 15 seconds. Tab A hears it, and Tab B doesn't.", [['a', 'socket', false, ''], ['b', 'socket', false, '', true]], () => {}],
      ['After two missed heartbeats, Tab B knows its connection is dead and starts trying again.', [['b', 'socket', false, '', true]], (s) => (s.b.link = 'knows')],
      ['The network is back. Tab B reconnects, and treats everything it shows as out of date.', [['b', 'socket', true, 'hello']], (s) => { s.b.link = 'ok'; for (const key of keys) s.b.cache[key][1] = 'stale'; }],
      ['It reads everything again over HTTP. Missed messages are never replayed: only the latest state matters.', [['b', 'http', true, 'read'], ['b', 'http', false, 'v2']], (s) => { for (const key of keys) s.b.cache[key] = [s.server[key], 'fresh']; }],
    ]],
    ['An old answer arrives late', "Tab A is about to ask for picture 7's details.", [
      ['Tab A asks over HTTP. The answer is slow to come.', [['a', 'http', true, 'read']], (s) => (s.a.cache.picture = [1, 'fetching'])],
      ['Meanwhile the thumbnail is finished, and the push arrives first, with version 2.', [['a', 'socket', false, 'v2']], (s) => { s.server.picture = 2; s.a.cache.picture = [2, 'fresh']; }],
      ['The old answer arrives last, carrying version 1. Tab A compares the counters and keeps version 2.', [['a', 'http', false, 'v1']], () => {}],
    ]],
  ];
  const log = document.getElementById('signal-log');
  let scenario = SCENARIOS[0];
  let pending = 0;

  function render(at) {
    const state = initial();
    for (const [, , change] of scenario[2].slice(0, at)) change(state);
    demo.querySelector('[data-node="server"] ul').innerHTML = keys.map((key) => `<li>${NAMES[key]} <b>v${state.server[key]}</b></li>`).join('');
    for (const id of ['a', 'b']) {
      const node = demo.querySelector(`[data-node="${id}"]`);
      node.querySelector('ul').innerHTML = keys
        .map((key) => `<li><i class="${state[id].cache[key][1]}"></i>${NAMES[key]} <b>v${state[id].cache[key][0]}</b></li>`)
        .join('');
      node.classList.toggle('cut', state[id].link !== 'ok');
      node.querySelector('small').textContent = LINKS[state[id].link];
    }
  }
  function send([tab, lane, toServer, label, lost]) {
    const track = demo.querySelector(`[data-lanes="${tab}"] [data-lane="${lane}"]`);
    const fromLeft = (tab === 'a') === toServer;
    const [from, to] = fromLeft ? [0, 100] : [100, 0];
    const dot = el('i', lost ? 'lost' : '');
    dot.textContent = label;
    track.append(dot);
    dot
      .animate([{ left: `${from}%` }, { left: `${lost ? 50 : to}%` }], { duration: lost ? TRIP_MS / 2 : TRIP_MS, fill: 'forwards' })
      .finished.then(() => (lost ? dot.animate([{ opacity: 1 }, { opacity: 0 }], 500).finished : null))
      .then(() => dot.remove());
  }
  const steps = stepper((at, forward) => {
    clearTimeout(pending);
    for (const dot of demo.querySelectorAll('.signal-lanes i')) dot.remove();
    log.textContent = at ? scenario[2][at - 1][0] : `Step 0: ${scenario[1]} Press Start, or Next to go one step at a time.`;
    const messages = at ? scenario[2][at - 1][1] : [];
    if (!forward || still || !messages.length) return render(at);
    // The messages travel first, and the state changes when they arrive.
    render(at - 1);
    messages.forEach(send);
    pending = setTimeout(() => render(at), TRIP_MS);
  });
  const scenarios = choice('signal-scenario', SCENARIOS.map(([name]) => name), (i) => {
    scenario = SCENARIOS[i];
    steps.set(scenario[2].length + 1);
  });
  scenarios.setAttribute('aria-label', 'Scenario');
  demo.prepend(scenarios, steps.bar, log);
  steps.set(scenario[2].length + 1);
})();

// The grid: a tall folder seen from further back than the screen. Boxes exist only on the screen
// and a margin around it, they are reused, and the screen is reported to the server while it moves.
(() => {
  const demo = document.getElementById('grid-demo');
  if (!demo) return;
  const COUNT = 50000;
  const CELL = 30;
  const SCREEN_ROWS = 4;
  const MARGIN_ROWS = 3; // 0.75 of a screen, above and below, as in Cosmic's grid
  const REPORT_EVERY_MS = 150; // the interval Cosmic's screen reports use
  const DEBOUNCE_MS = 300;
  const ARRIVES_MS = 250;
  const SHOWN_MS = 4000;
  const stage = demo.querySelector('.grid-stage');
  const sheet = stage.querySelector('.grid-sheet');
  const screenBox = stage.querySelector('.grid-screen');
  const marginBox = stage.querySelector('.grid-margin');
  const reuse = document.getElementById('grid-reuse');
  const status = document.getElementById('grid-status');
  const out = Object.fromEntries(['boxes', 'made', 'reused', 'events', 'reports'].map((name) => [name, document.getElementById(`grid-${name}`)]));
  const strips = Object.fromEntries(['events', 'reports'].map((name) => [name, { canvas: demo.querySelector(`[data-strip="${name}"]`), times: [] }]));
  const start = demo.querySelector('[data-do="start"]');
  const drawn = new Map(); // picture number -> its box
  let parked = [];
  let loaded = new Set();
  let asked = new Set();
  let counts;
  let columns = 1;
  let debounced = false;
  let scrolling = false;
  let queued = false;
  let lastReport = -Infinity;
  let reportTimer = 0;
  let stripsBusy = false;

  const screenTop = () => (stage.clientHeight - SCREEN_ROWS * CELL) / 2;
  const rowsAt = (top, height) => [Math.max(0, Math.floor(top / CELL)), Math.ceil((top + height) / CELL)];
  function place(tile, index, fly) {
    tile.classList.toggle('fly', fly && !still);
    tile.style.transform = `translate(${(index % columns) * CELL}px, ${Math.floor(index / columns) * CELL}px)`;
    paint(tile, index);
  }
  function paint(tile, index) {
    tile.className = `${tile.classList.contains('fly') ? 'fly ' : ''}${loaded.has(index) ? 'loaded' : ''}`;
    tile.style.backgroundColor = loaded.has(index) ? `hsl(${(index * 47) % 360} 35% 42%)` : '';
  }
  function draw() {
    queued = false;
    columns = Math.max(1, Math.floor(sheet.clientWidth / CELL));
    sheet.style.height = `${Math.ceil(COUNT / columns) * CELL}px`;
    // The folder starts level with the screen's frame, so its first rows are on the screen.
    sheet.style.margin = `${screenTop()}px 0`;
    const top = stage.scrollTop;
    screenBox.style.top = `${screenTop()}px`;
    screenBox.style.height = `${SCREEN_ROWS * CELL}px`;
    marginBox.style.top = `${screenTop() - MARGIN_ROWS * CELL}px`;
    marginBox.style.height = `${(SCREEN_ROWS + 2 * MARGIN_ROWS) * CELL}px`;
    const [firstRow, endRow] = rowsAt(top - MARGIN_ROWS * CELL, (SCREEN_ROWS + 2 * MARGIN_ROWS) * CELL);
    const first = firstRow * columns;
    const end = Math.min(COUNT, endRow * columns);
    for (const [index, tile] of drawn) {
      if (index >= first && index < end) continue;
      drawn.delete(index);
      // A box that leaves is parked where it is, until a picture that comes in takes it.
      if (reuse.checked) {
        tile.classList.add('parked');
        parked.push(tile);
      } else tile.remove();
    }
    for (let index = first; index < end; index++) {
      if (drawn.has(index)) continue;
      let tile = reuse.checked ? parked.shift() : undefined;
      const isReused = Boolean(tile);
      if (isReused) counts.reused++;
      else {
        tile = sheet.appendChild(el('i'));
        counts.made++;
      }
      place(tile, index, isReused);
      drawn.set(index, tile);
    }
    out.boxes.textContent = sheet.childElementCount;
    for (const name of ['made', 'reused', 'events', 'reports']) out[name].textContent = counts[name].toLocaleString('en');
  }
  const redraw = () => {
    if (!queued) requestAnimationFrame(draw);
    queued = true;
  };
  // Tells the "server" which pictures are on the screen. Their thumbnails arrive a little later.
  function report() {
    lastReport = performance.now();
    reportTimer = 0;
    counts.reports++;
    mark('reports');
    const [firstRow, endRow] = rowsAt(stage.scrollTop, SCREEN_ROWS * CELL);
    const wanted = [];
    for (let index = firstRow * columns; index < Math.min(COUNT, endRow * columns); index++)
      if (!asked.has(index)) {
        asked.add(index);
        wanted.push(index);
      }
    const run = asked;
    setTimeout(() => {
      if (run !== asked) return; // restarted meanwhile
      for (const index of wanted) {
        loaded.add(index);
        if (drawn.has(index)) paint(drawn.get(index), index);
      }
    }, ARRIVES_MS);
    redraw();
  }
  function mark(name) {
    strips[name].times.push(performance.now());
    if (!stripsBusy) requestAnimationFrame(drawStrips);
    stripsBusy = true;
  }
  function drawStrips(now) {
    stripsBusy = false;
    for (const { canvas, times } of Object.values(strips)) {
      const ratio = window.devicePixelRatio || 1;
      const width = Math.round(canvas.clientWidth * ratio);
      const height = Math.round(canvas.clientHeight * ratio);
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
      const pen = canvas.getContext('2d');
      pen.clearRect(0, 0, width, height);
      pen.fillStyle = getComputedStyle(canvas).color;
      while (times.length && now - times[0] > SHOWN_MS) times.shift();
      for (const time of times) pen.fillRect(Math.round(width * (1 - (now - time) / SHOWN_MS)), 0, Math.max(2, Math.round(2 * ratio)), height);
      stripsBusy ||= times.length > 0;
    }
    if (stripsBusy) requestAnimationFrame(drawStrips);
  }
  stage.addEventListener(
    'scroll',
    () => {
      counts.events++;
      mark('events');
      redraw();
      if (debounced) {
        // The first version: wait until the scrolling has stopped.
        clearTimeout(reportTimer);
        reportTimer = setTimeout(report, DEBOUNCE_MS);
      } else if (!reportTimer) {
        const wait = lastReport + REPORT_EVERY_MS - performance.now();
        if (wait <= 0) report();
        else reportTimer = setTimeout(report, wait);
      }
    },
    { passive: true },
  );
  function setScrolling(on) {
    scrolling = on;
    start.classList.remove('primary');
    start.textContent = on ? 'Pause' : 'Continue';
    describe();
    if (on)
      frames(
        () => scrolling,
        (ms) => {
          stage.scrollTop += ms * 0.07; // about two rows a second
          if (stage.scrollTop >= stage.scrollHeight - stage.clientHeight - 1) setScrolling(false);
        },
      );
  }
  function describe() {
    status.textContent = debounced
      ? 'Reports are debounced, as in the first version: nothing is sent while the scrolling goes on, so pictures arrive only after it stops.'
      : 'Reports are throttled: one at once, then at most one every 150 ms, so pictures arrive while the scrolling goes on.';
  }
  function reset() {
    scrolling = false;
    clearTimeout(reportTimer);
    reportTimer = 0;
    lastReport = -Infinity;
    start.textContent = 'Start scrolling';
    sheet.replaceChildren();
    drawn.clear();
    parked = [];
    loaded = new Set();
    asked = new Set();
    counts = { made: 0, reused: 0, events: 0, reports: 0 };
    for (const strip of Object.values(strips)) strip.times.length = 0;
    stage.scrollTop = 0;
    draw();
    status.textContent = 'Step 0: a folder of 50,000 pictures. The solid frame is the screen. Boxes exist only inside the dashed frame, and none has its picture yet. Press Start, or scroll the canvas yourself.';
  }
  demo.addEventListener('click', (event) => {
    const action = event.target.dataset?.do;
    if (action === 'start') setScrolling(!scrolling);
    else if (action === 'restart') reset();
  });
  demo.addEventListener('change', (event) => {
    if (event.target.name === 'grid-report') {
      debounced = event.target.value === 'debounce';
      describe();
    }
    if (event.target === reuse && !reuse.checked) {
      for (const tile of parked) tile.remove();
      parked = [];
    }
    redraw();
  });
  new ResizeObserver(redraw).observe(stage);
  reset();
})();

// The pinned index: marks the section being read.
(() => {
  const links = new Map([...document.querySelectorAll('.page-index a[href^="#"]')].map((link) => [link.getAttribute('href').slice(1), link]));
  const parts = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
  if (!parts.length) return;
  let current;
  let queued = false;
  const mark = () => {
    queued = false;
    let here = parts[0];
    for (const part of parts) if (part.getBoundingClientRect().top < innerHeight * 0.3) here = part;
    const link = links.get(here.id);
    if (link === current) return;
    current?.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
    current = link;
  };
  addEventListener(
    'scroll',
    () => {
      if (!queued) requestAnimationFrame(mark);
      queued = true;
    },
    { passive: true },
  );
  mark();
})();
