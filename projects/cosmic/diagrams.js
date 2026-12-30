// The interactive parts of the engineering notes. Each works on markup that reads as plain
// lists without JavaScript.

// Diagrams: every .diagram holds boxes ([data-box]) and one or more flows ([data-flow]), whose
// list items name the two boxes a step runs between.
for (const diagram of document.querySelectorAll('.diagram')) {
  const SVG = 'http://www.w3.org/2000/svg';
  const map = diagram.querySelector('.diagram-map');
  const boxes = new Map([...map.children].map((box) => [box.dataset.box, box]));
  const flows = [...diagram.querySelectorAll('[data-flow]')].map((list) => ({
    name: list.dataset.flow,
    steps: [...list.children].map((item) => ({
      from: item.dataset.from,
      to: item.dataset.to,
      lost: 'lost' in item.dataset,
      text: item.innerHTML,
    })),
  }));
  diagram.querySelector('.diagram-flows').remove();

  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const lineNames = new Set();
  for (const { steps } of flows)
    for (const { from, to } of steps) lineNames.add([from, to].sort().join(' '));
  const lines = [...lineNames].map((name) => {
    const line = svg.appendChild(document.createElementNS(SVG, 'line'));
    return { ends: name.split(' '), line };
  });
  const active = svg.appendChild(document.createElementNS(SVG, 'line'));
  const dot = svg.appendChild(document.createElementNS(SVG, 'circle'));
  dot.setAttribute('r', '7');
  map.prepend(svg);

  const choice = document.createElement('div');
  choice.className = 'cosmic-controls';
  choice.setAttribute('role', 'radiogroup');
  choice.setAttribute('aria-label', 'What happens');
  const group = `flow-${diagram.id}`;
  flows.forEach((flow, i) => {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = group;
    radio.checked = i === 0;
    radio.addEventListener('change', () => show(i, 0));
    label.append(radio, ` ${flow.name}`);
    choice.append(label);
  });
  map.before(choice);

  const text = document.createElement('p');
  text.className = 'diagram-step';
  text.setAttribute('aria-live', 'polite');
  const controls = document.createElement('div');
  controls.className = 'cosmic-controls';
  const button = (label, onClick) => {
    const made = document.createElement('button');
    made.type = 'button';
    made.textContent = label;
    made.addEventListener('click', onClick);
    controls.append(made);
    return made;
  };
  const back = button('Back', () => show(flowIndex, step - 1));
  const next = button('Next', () => show(flowIndex, step + 1));
  const play = button('Play', () => (timer ? stop() : start()));
  map.after(text, controls);

  let flowIndex = 0;
  let step = 0;
  let timer = 0;

  const centre = (name) => {
    const box = boxes.get(name);
    return [box.offsetLeft + box.offsetWidth / 2, box.offsetTop + box.offsetHeight / 2];
  };
  // Where the line from one box's centre to another's leaves the first box.
  const edge = (name, toward) => {
    const box = boxes.get(name);
    const [x, y] = centre(name);
    const [dx, dy] = [toward[0] - x, toward[1] - y];
    const scale = Math.min(
      box.offsetWidth / 2 / Math.abs(dx || 1e-6),
      box.offsetHeight / 2 / Math.abs(dy || 1e-6),
    );
    return [x + dx * scale, y + dy * scale];
  };
  const place = (line, from, to) => {
    const a = edge(from, centre(to));
    const b = edge(to, centre(from));
    line.setAttribute('x1', a[0]);
    line.setAttribute('y1', a[1]);
    line.setAttribute('x2', b[0]);
    line.setAttribute('y2', b[1]);
    return [a, b];
  };

  function draw(animate) {
    for (const { ends, line } of lines) place(line, ends[0], ends[1]);
    const { from, to, lost } = flows[flowIndex].steps[step];
    const [a, b] = place(active, from, to);
    active.setAttribute('class', lost ? 'active lost' : 'active');
    dot.setAttribute('class', lost ? 'lost' : '');
    const end = lost ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : b;
    dot.setAttribute('cx', end[0]);
    dot.setAttribute('cy', end[1]);
    for (const [name, box] of boxes) box.classList.toggle('active', name === from || name === to);
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    dot.animate(
      [{ transform: `translate(${a[0] - end[0]}px, ${a[1] - end[1]}px)` }, { transform: 'none' }],
      { duration: 900, easing: 'ease-in-out' },
    );
  }

  function show(newFlow, newStep) {
    if (newFlow !== flowIndex) stop();
    flowIndex = newFlow;
    step = newStep;
    const { steps } = flows[flowIndex];
    text.innerHTML = `<strong>Step ${step + 1} of ${steps.length}.</strong> ${steps[step].text}`;
    back.disabled = step === 0;
    next.disabled = step === steps.length - 1;
    if (timer && next.disabled) stop();
    draw(true);
  }
  function start() {
    play.textContent = 'Pause';
    timer = setInterval(() => show(flowIndex, step + 1), 3500);
    show(flowIndex, next.disabled ? 0 : step + 1);
  }
  function stop() {
    clearInterval(timer);
    timer = 0;
    play.textContent = 'Play';
  }

  show(0, 0);
  new ResizeObserver(() => draw(false)).observe(map);
}

// The reading queue: a simplified model of Cosmic's scheduler for one hard drive.
(() => {
  const queue = document.getElementById('queue-model');
  if (!queue) return;
  const SLOTS = 4;
  const LONG_AT_ONCE = 3; // long work may fill every slot but one
  const SHORT_MS = 900; // slowed down from about 180 ms
  const LONG_MS = 5000; // shortened: a long read really takes as long as about 13 short ones

  // The taking order. A file's place on screen and the length of its work are ranked together.
  const ORDER = [
    (file) => file.shown === 'viewer',
    (file) => file.shown === 'screen' && !file.long,
    (file) => file.shown === 'view' && !file.long,
    (file) => file.shown === 'screen',
    (file) => file.shown === 'rest' && !file.long,
    (file) => file.shown === 'view',
    () => true,
  ];
  const rows = [...queue.querySelectorAll('ol > li')].map((row) => {
    const files = document.createElement('div');
    files.className = 'queue-files';
    row.append(files);
    return files;
  });
  const slots = Array.from({ length: SLOTS }, () => {
    const slot = document.createElement('div');
    queue.querySelector('.queue-slots').append(slot);
    return slot;
  });
  const pause = document.getElementById('queue-pause');

  let files;
  let running;
  let paused = true;
  let inView = false;
  let last = 0;

  const add = (count, shown) => {
    for (let i = 0; i < count; i++)
      files.push({ number: files.length + 1, shown, video: i % 4 === 3, long: false, done: false });
  };
  const waiting = () => files.filter((file) => !file.done && !running.includes(file));
  const rank = (file) => ORDER.findIndex((holds) => holds(file));

  function fill() {
    const sorted = waiting().sort((a, b) => rank(a) - rank(b) || a.number - b.number);
    for (const file of sorted) {
      if (running.filter(Boolean).length >= SLOTS) return;
      const long = running.filter((other) => other?.long).length;
      if (file.long && long >= LONG_AT_ONCE) continue;
      file.spent = 0;
      running[running.findIndex((slot) => !slot)] = file;
    }
  }
  function advance(ms) {
    running.forEach((file, i) => {
      if (!file) return;
      file.spent += ms;
      if (file.spent < (file.long ? LONG_MS : SHORT_MS)) return;
      running[i] = null;
      // A big video is sampled first. Its full read then waits as long work.
      if (file.video && !file.long) file.long = true;
      else file.done = true;
    });
    fill();
  }
  function draw() {
    const listed = rows.map(() => []);
    for (const file of waiting()) listed[rank(file)].push(file);
    rows.forEach((row, i) => {
      const html = listed[i]
        .map((file) => `<i${file.long ? ' class="long"' : ''}>${file.number}</i>`)
        .join('');
      if (row.innerHTML !== html) row.innerHTML = html;
    });
    slots.forEach((slot, i) => {
      const file = running[i];
      const name = file ? `${file.long ? 'Full read' : 'File'} ${file.number}` : 'Free';
      if (slot.dataset.name !== name) {
        slot.dataset.name = name;
        slot.innerHTML = file ? `${name}<br><progress max="1" aria-label="${name}"></progress>` : name;
      }
      if (file) slot.querySelector('progress').value = file.spent / (file.long ? LONG_MS : SHORT_MS);
    });
  }
  function frame(now) {
    if (paused || !inView) return;
    advance(Math.min(100, now - last));
    last = now;
    draw();
    requestAnimationFrame(frame);
  }
  function setPaused(value) {
    paused = value;
    pause.textContent = value ? 'Start reading' : 'Pause';
    last = performance.now();
    if (!value) requestAnimationFrame(frame);
  }
  function restart() {
    files = [];
    running = new Array(SLOTS).fill(null);
    add(8, 'screen');
    add(12, 'view');
    add(12, 'rest');
    draw();
  }

  pause.addEventListener('click', () => setPaused(!paused));
  document.getElementById('queue-open').addEventListener('click', () => {
    for (const file of files) if (file.shown === 'viewer') file.shown = 'screen';
    // The last waiting video, so the effect is easy to see.
    const picked = waiting().findLast((file) => file.video) ?? waiting().at(-1);
    if (picked) picked.shown = 'viewer';
    draw();
  });
  document.getElementById('queue-scroll').addEventListener('click', () => {
    const coming = waiting().filter((file) => file.shown === 'view').slice(-8);
    for (const file of files) if (file.shown === 'screen') file.shown = 'view';
    for (const file of coming) file.shown = 'screen';
    draw();
  });
  document.getElementById('queue-add').addEventListener('click', () => {
    add(12, 'rest');
    draw();
  });
  document.getElementById('queue-again').addEventListener('click', restart);

  queue.hidden = false;
  restart();
  new IntersectionObserver(([entry]) => {
    const was = inView;
    inView = entry.isIntersecting;
    if (inView && !was && !paused) setPaused(false);
  }).observe(queue);
})();

// Blocking: the same work on the page's own thread, then in a worker. The bar is moved by the
// page's thread, so it freezes whenever that thread is busy.
(() => {
  const demo = document.getElementById('block-demo');
  if (!demo) return;
  const WORK_MS = 2000;
  const work = `const end = performance.now() + ${WORK_MS}; let x = 0; while (performance.now() < end) x += Math.sqrt(x + 1);`;
  const bar = demo.querySelector('progress');
  const out = demo.querySelector('strong');
  const buttons = [...demo.querySelectorAll('button')];
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function run(where) {
    for (const button of buttons) button.disabled = true;
    out.textContent = 'working';
    const start = performance.now();
    let last = start;
    let longest = 0;
    let finished = false;
    const frame = (now) => {
      longest = Math.max(longest, now - last);
      last = now;
      if (!still) bar.value = ((now - start) % 1000) / 1000;
      if (!finished) return requestAnimationFrame(frame);
      const froze = longest > 200;
      out.textContent = `${Math.round(longest).toLocaleString('en')} ms. ${froze ? 'The page froze, and a click would have waited that long.' : 'The page stayed responsive.'}`;
      for (const button of buttons) button.disabled = false;
    };
    requestAnimationFrame(frame);
    const end = () => setTimeout(() => (finished = true), 400);
    setTimeout(() => {
      if (where === 'page') {
        new Function(work)();
        end();
      } else {
        const worker = new Worker(URL.createObjectURL(new Blob([`${work} postMessage(0);`])));
        worker.onmessage = () => {
          worker.terminate();
          end();
        };
      }
    }, 400);
  }
  for (const button of buttons) button.addEventListener('click', () => run(button.dataset.where));
})();

// Files at once per drive: the measured levels, read from the table below the controls.
(() => {
  const demo = document.getElementById('slots-demo');
  if (!demo) return;
  const rows = [...demo.querySelectorAll('#slots-data tr')].slice(1).map((row) => [...row.cells].map((cell) => Number(cell.textContent)));
  const drives = {
    hdd: { name: 'hard drive', rate: 1, time: 2, used: 4, alone: 'the drive sits idle while each picture is decoded' },
    nvme: { name: 'NVMe drive', rate: 3, time: 4, used: 8, alone: 'only one processor core is busy' },
  };
  const level = document.getElementById('slots-level');
  const set = (id, value, max, text) => {
    const bar = document.getElementById(id);
    bar.style.setProperty('--w', `${(value / max) * 100}%`);
    bar.querySelector('b').textContent = text;
  };
  function draw() {
    const drive = drives[demo.querySelector('input[name="slots-drive"]:checked').value];
    const row = rows[level.value];
    const before = rows[level.value - 1];
    document.getElementById('slots-count').textContent = row[0];
    set('slots-rate', row[drive.rate], Math.max(...rows.map((r) => r[drive.rate])), `${row[drive.rate]} a second`);
    set('slots-time', row[drive.time], Math.max(...rows.map((r) => r[drive.time])), `${row[drive.time]} ms`);
    const change = (column) => Math.round((row[column] / before[column] - 1) * 100);
    const word = (percent, more, less) => (percent === 0 ? 'no change' : `${Math.abs(percent)}% ${percent > 0 ? more : less}`);
    let text = before
      ? `Going from ${before[0]} to ${row[0]} at once on the ${drive.name}: ${word(change(drive.rate), 'more', 'fewer')} images a second, and ${word(change(drive.time), 'longer', 'shorter')} for each one.`
      : `One at a time on the ${drive.name}, ${drive.alone}.`;
    if (row[0] === drive.used) text += ` This is the limit Cosmic uses${drive.used === 8 ? ': one per core of this 8-core processor' : ''}.`;
    document.getElementById('slots-verdict').textContent = text;
  }
  demo.addEventListener('input', draw);
  draw();
})();

// Throttling: every scroll event is counted, and a report goes out at once, then at most every
// 150 ms, and once more where the scrolling stops.
(() => {
  const demo = document.getElementById('throttle-demo');
  if (!demo) return;
  const INTERVAL_MS = 150; // the interval Cosmic's screen reports use
  const events = document.getElementById('throttle-events');
  const sent = document.getElementById('throttle-sent');
  let eventCount = 0;
  let sentCount = 0;
  let lastSent = -Infinity;
  let timer = 0;
  const send = () => {
    lastSent = performance.now();
    timer = 0;
    sent.textContent = ++sentCount;
  };
  demo.querySelector('.throttle-box').addEventListener(
    'scroll',
    () => {
      events.textContent = ++eventCount;
      if (timer) return;
      const wait = lastSent + INTERVAL_MS - performance.now();
      if (wait <= 0) send();
      else timer = setTimeout(send, wait);
    },
    { passive: true },
  );
})();
