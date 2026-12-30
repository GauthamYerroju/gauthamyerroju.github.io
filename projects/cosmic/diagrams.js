// The interactive parts of the Cosmic pages, apart from the wall (wall.js). Each works on markup
// that reads as plain lists and tables without JavaScript. The colours are set in cosmic.css.

const stillMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

function makeButton(label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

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
  const arrow = (name) =>
    `<marker id="${diagram.id}-${name}" class="${name}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10z"/></marker>`;
  svg.innerHTML = `<defs>${arrow('sent')}${arrow('lost')}</defs>`;
  // One faint line per pair of boxes that any flow uses. Only the chosen flow's lines are shown.
  const lineOf = new Map();
  for (const { steps } of flows) {
    for (const { from, to } of steps) {
      const key = [from, to].sort().join(' ');
      if (!lineOf.has(key)) lineOf.set(key, svg.appendChild(document.createElementNS(SVG, 'line')));
    }
  }
  const active = svg.appendChild(document.createElementNS(SVG, 'line'));
  const dot = svg.appendChild(document.createElementNS(SVG, 'circle'));
  dot.setAttribute('r', '6');
  map.prepend(svg);

  const choice = document.createElement('div');
  choice.className = 'cosmic-controls';
  choice.setAttribute('role', 'radiogroup');
  choice.setAttribute('aria-label', 'What happens');
  flows.forEach((flow, i) => {
    const label = document.createElement('label');
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = `flow-${diagram.id}`;
    radio.checked = i === 0;
    radio.addEventListener('change', () => show(i, 0));
    label.append(radio, flow.name);
    choice.append(label);
  });
  map.before(choice);

  const numbers = document.createElement('ol');
  numbers.className = 'diagram-steps';
  const text = document.createElement('p');
  text.className = 'diagram-step';
  text.setAttribute('aria-live', 'polite');
  const controls = document.createElement('div');
  controls.className = 'cosmic-controls';
  const back = makeButton('Back', () => show(flowIndex, step - 1));
  const next = makeButton('Next', () => show(flowIndex, step + 1));
  const play = makeButton('Play', () => (timer ? stop() : start()));
  controls.append(back, next, play);
  map.after(numbers, text, controls);

  let flowIndex = -1;
  let step = 0;
  let timer = 0;

  const centre = (name) => {
    const box = boxes.get(name);
    return [box.offsetLeft + box.offsetWidth / 2, box.offsetTop + box.offsetHeight / 2];
  };
  // Where the line from one box's centre to another's leaves the first box, with a small gap.
  const edge = (name, toward) => {
    const box = boxes.get(name);
    const [x, y] = centre(name);
    const [dx, dy] = [toward[0] - x, toward[1] - y];
    const scale = Math.min(
      (box.offsetWidth / 2 + 5) / Math.abs(dx || 1e-6),
      (box.offsetHeight / 2 + 5) / Math.abs(dy || 1e-6),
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
    const { steps } = flows[flowIndex];
    const shown = new Set(steps.map(({ from, to }) => [from, to].sort().join(' ')));
    for (const [key, line] of lineOf) {
      line.style.display = shown.has(key) ? '' : 'none';
      if (shown.has(key)) place(line, ...key.split(' '));
    }
    const { from, to, lost } = steps[step];
    const [a, b] = place(active, from, to);
    // A lost message stops halfway.
    const end = lost ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : b;
    active.setAttribute('x2', end[0]);
    active.setAttribute('y2', end[1]);
    active.setAttribute('class', lost ? 'active lost' : 'active');
    active.setAttribute('marker-end', `url(#${diagram.id}-${lost ? 'lost' : 'sent'})`);
    dot.setAttribute('class', lost ? 'lost' : '');
    dot.setAttribute('cx', end[0]);
    dot.setAttribute('cy', end[1]);
    for (const [name, box] of boxes) {
      box.classList.toggle('from', name === from);
      box.classList.toggle('to', name === to);
    }
    if (!animate || stillMotion) return;
    dot.animate(
      [{ transform: `translate(${a[0] - end[0]}px, ${a[1] - end[1]}px)` }, { transform: 'none' }],
      { duration: 800, easing: 'ease-in-out' },
    );
  }

  function show(newFlow, newStep) {
    if (newFlow !== flowIndex) {
      stop();
      flowIndex = newFlow;
      numbers.replaceChildren(
        ...flows[flowIndex].steps.map((_, i) => {
          const item = document.createElement('li');
          const button = makeButton(String(i + 1), () => show(flowIndex, i));
          button.setAttribute('aria-label', `Step ${i + 1}`);
          item.append(button);
          return item;
        }),
      );
    }
    step = newStep;
    const { steps } = flows[flowIndex];
    [...numbers.children].forEach((item, i) => {
      const button = item.firstChild;
      button.classList.toggle('done', i < step);
      if (i === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    });
    text.innerHTML = steps[step].text;
    back.disabled = step === 0;
    next.disabled = step === steps.length - 1;
    if (timer && next.disabled) stop();
    draw(true);
  }
  function start() {
    play.textContent = 'Pause';
    timer = setInterval(() => show(flowIndex, step + 1), 3200);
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
  const status = document.getElementById('queue-status');

  let files;
  let running;
  let paused = true;
  let started = false;
  let inView = false;
  let looping = false;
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
  function say(message) {
    if (status.textContent !== message) status.textContent = message;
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
      const name = file ? `${file.long ? 'Full read of' : 'Thumbnail of'} file ${file.number}` : 'Free';
      if (slot.dataset.name !== name) {
        slot.dataset.name = name;
        slot.className = file ? (file.long ? 'long' : 'short') : '';
        slot.innerHTML = file ? `${name}<progress max="1" aria-label="${name}"></progress>` : name;
      }
      if (file) slot.querySelector('progress').value = file.spent / (file.long ? LONG_MS : SHORT_MS);
    });
    if (started && files.every((file) => file.done)) say('Everything is read.');
  }
  function frame(now) {
    if (paused || !inView) return (looping = false);
    advance(Math.min(100, now - last));
    last = now;
    draw();
    requestAnimationFrame(frame);
  }
  function loop() {
    if (looping || paused || !inView) return;
    looping = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  function setPaused(value) {
    paused = value;
    started ||= !value;
    pause.textContent = value ? (started ? 'Continue' : 'Start reading') : 'Pause';
    loop();
  }
  function restart() {
    files = [];
    running = new Array(SLOTS).fill(null);
    add(8, 'screen');
    add(12, 'view');
    add(12, 'rest');
    say('Files 1 to 8 are on screen, 9 to 20 are further down the open folder, and the rest are elsewhere.');
    draw();
  }

  pause.addEventListener('click', () => setPaused(!paused));
  document.getElementById('queue-open').addEventListener('click', () => {
    // The last waiting video, so the effect is easy to see.
    const picked = waiting().findLast((file) => file.video && file.shown !== 'viewer') ?? waiting().at(-1);
    if (!picked) return say('Nothing is waiting. Add files or start again.');
    for (const file of files) if (file.shown === 'viewer') file.shown = 'screen';
    picked.shown = 'viewer';
    say(`File ${picked.number} is open in the viewer, so all of its work goes first.`);
    draw();
  });
  document.getElementById('queue-scroll').addEventListener('click', () => {
    const coming = waiting().filter((file) => file.shown === 'view').slice(-8);
    if (!coming.length) return say('Nothing further down the folder is waiting.');
    for (const file of files) if (file.shown === 'screen') file.shown = 'view';
    for (const file of coming) file.shown = 'screen';
    say(`Files ${coming[0].number} to ${coming.at(-1).number} are on screen now. Nothing was written to the database.`);
    draw();
  });
  document.getElementById('queue-add').addEventListener('click', () => {
    add(12, 'rest');
    say('A scan found 12 more files. They wait behind everything in the open folder.');
    draw();
  });
  document.getElementById('queue-again').addEventListener('click', restart);

  restart();
  new IntersectionObserver(
    ([entry]) => {
      inView = entry.isIntersecting;
      // It starts by itself the first time it is seen, unless motion should be kept down.
      if (inView && !started && !stillMotion) setPaused(false);
      else loop();
    },
    { threshold: 0.3 },
  ).observe(queue);
})();

// Blocking: the same work on the page's own thread, then in a worker. The bar is moved by the
// page's thread, so it freezes whenever that thread is busy.
(() => {
  const demo = document.getElementById('block-demo');
  if (!demo) return;
  const WORK_MS = 2000;
  const work = `const end = performance.now() + ${WORK_MS}; let x = 0; while (performance.now() < end) x += Math.sqrt(x + 1);`;
  const bar = demo.querySelector('progress');
  const buttons = [...demo.querySelectorAll('button')];

  function run(where) {
    const out = demo.querySelector(`[data-result="${where}"]`);
    for (const button of buttons) button.disabled = true;
    out.className = '';
    out.textContent = 'working';
    const start = performance.now();
    let last = start;
    let longest = 0;
    let finished = false;
    const frame = (now) => {
      longest = Math.max(longest, now - last);
      last = now;
      if (!stillMotion) bar.value = ((now - start) % 1000) / 1000;
      if (!finished) return requestAnimationFrame(frame);
      const froze = longest > 200;
      out.textContent = `${Math.round(longest).toLocaleString('en')} ms. ${froze ? 'The page froze, and a click would have waited that long.' : 'The page stayed responsive.'}`;
      out.className = froze ? 'bad' : 'good';
      bar.value = 0;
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
        worker.onerror = () => {
          longest = NaN;
          out.textContent = "This browser didn't allow a worker here.";
          for (const button of buttons) button.disabled = false;
        };
      }
    }, 400);
  }
  for (const button of buttons) button.addEventListener('click', () => run(button.dataset.where));
})();

// Files at once per drive: a chart of the measured levels, read from the table below it.
(() => {
  const demo = document.getElementById('slots-demo');
  if (!demo) return;
  const rows = [...demo.querySelectorAll('#slots-data tr')].slice(1).map((row) => [...row.cells].map((cell) => Number(cell.textContent)));
  const drives = [
    { id: 'hdd', name: 'USB hard drive', rate: 1, time: 2, used: 4, alone: 'the drive sits idle while each picture is decoded' },
    { id: 'nvme', name: 'NVMe drive', rate: 3, time: 4, used: 8, alone: 'only one processor core is busy' },
  ];
  const level = document.getElementById('slots-level');
  const chart = document.getElementById('slots-chart');
  const HEIGHT = 250;
  const TOP = 16;
  const BOTTOM = 44;
  const LEFT = 40;
  const TICKS = [0, 50, 100, 150];
  const Y_MAX = 160;

  function draw() {
    const width = chart.clientWidth;
    if (!width) return;
    const narrow = width < 480;
    const right = narrow ? 16 : 118; // room for each line's name at its end
    const x = (i) => LEFT + ((width - LEFT - right) * i) / (rows.length - 1);
    const y = (value) => TOP + (HEIGHT - TOP - BOTTOM) * (1 - value / Y_MAX);
    const picked = Number(level.value);
    const drive = drives.find(({ id }) => id === demo.querySelector('input[name="slots-drive"]:checked').value);
    let svg = `<svg viewBox="0 0 ${width} ${HEIGHT}" width="${width}" height="${HEIGHT}" role="img" aria-label="Images finished each second at each number of files read at once, for both drives. The table below holds the numbers.">`;
    for (const tick of TICKS)
      svg += `<line class="grid" x1="${LEFT}" x2="${width - right}" y1="${y(tick)}" y2="${y(tick)}"/><text class="tick" x="${LEFT - 8}" y="${y(tick) + 4}" text-anchor="end">${tick}</text>`;
    svg += `<line class="guide" x1="${x(picked)}" x2="${x(picked)}" y1="${TOP}" y2="${HEIGHT - BOTTOM}"/>`;
    rows.forEach((row, i) => {
      svg += `<text class="tick${i === picked ? ' picked' : ''}" x="${x(i)}" y="${HEIGHT - BOTTOM + 18}" text-anchor="middle">${row[0]}</text>`;
    });
    svg += `<text class="axis" x="${(LEFT + width - right) / 2}" y="${HEIGHT - 6}" text-anchor="middle">Files read at once</text>`;
    for (const each of drives) {
      const points = rows.map((row, i) => [x(i), y(row[each.rate])]);
      svg += `<polyline class="series ${each.id}" points="${points.map((point) => point.join(',')).join(' ')}"/>`;
      points.forEach(([px, py], i) => {
        if (rows[i][0] === each.used) svg += `<circle class="limit ${each.id}" cx="${px}" cy="${py}" r="10"/>`;
        svg += `<circle class="point ${each.id}" cx="${px}" cy="${py}" r="${i === picked ? 6 : 4}"/>`;
      });
      const [px, py] = points[picked];
      // The hard drive's value goes below its point, to stay clear of the other line.
      const anchor = picked === rows.length - 1 && narrow ? 'end' : picked === 0 ? 'start' : 'middle';
      svg += `<text class="value" x="${px}" y="${py + (each.id === 'hdd' ? 24 : -13)}" text-anchor="${anchor}">${rows[picked][each.rate]}</text>`;
      const [ex, ey] = points.at(-1);
      if (!narrow) svg += `<text class="name" x="${ex + 14}" y="${ey + 4}">${each.name}</text>`;
    }
    rows.forEach((_, i) => {
      const half = (x(1) - x(0)) / 2;
      svg += `<rect class="hit" data-level="${i}" x="${x(i) - half}" y="0" width="${half * 2}" height="${HEIGHT}"/>`;
    });
    chart.innerHTML = `${svg}</svg>`;

    const row = rows[picked];
    const before = rows[picked - 1];
    document.getElementById('slots-count').textContent = row[0];
    const change = (column) => Math.round((row[column] / before[column] - 1) * 100);
    const word = (percent, more, less) => (percent === 0 ? 'no change' : `${Math.abs(percent)}% ${percent > 0 ? more : less}`);
    let text = before
      ? `Going from ${before[0]} to ${row[0]} at once on the ${drive.name}: ${word(change(drive.rate), 'more', 'fewer')} images a second, and each one takes ${row[drive.time]} ms, ${word(change(drive.time), 'longer', 'shorter')}.`
      : `One at a time on the ${drive.name}, ${drive.alone}. Each image takes ${row[drive.time]} ms.`;
    if (row[0] === drive.used) text += ` This is the limit Cosmic uses${drive.used === 8 ? ': one per core of this 8-core processor' : ''}.`;
    else if (row[0] > drive.used) text += ' That is past the limit Cosmic uses.';
    document.getElementById('slots-verdict').textContent = text;
  }
  demo.addEventListener('input', draw);
  chart.addEventListener('click', (event) => {
    const hit = event.target.closest('.hit');
    if (!hit) return;
    level.value = hit.dataset.level;
    draw();
  });
  new ResizeObserver(draw).observe(chart);
  draw();
})();

// Throttling: every scroll event is counted, and a report goes out at once, then at most every
// 150 ms, and once more where the scrolling stops. The two strips show the last few seconds.
(() => {
  const demo = document.getElementById('throttle-demo');
  if (!demo) return;
  const INTERVAL_MS = 150; // the interval Cosmic's screen reports use
  const SHOWN_MS = 4000;
  const strip = (name) => ({
    out: document.getElementById(`throttle-${name}`),
    canvas: demo.querySelector(`[data-strip="${name}"]`),
    times: [],
    count: 0,
  });
  const strips = { events: strip('events'), sent: strip('sent') };
  let lastSent = -Infinity;
  let timer = 0;
  let drawing = false;

  function mark({ out, times }, counted) {
    out.textContent = counted;
    times.push(performance.now());
    if (!drawing) requestAnimationFrame(draw);
    drawing = true;
  }
  function draw(now) {
    let busy = false;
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
      for (const time of times)
        pen.fillRect(Math.round(width * (1 - (now - time) / SHOWN_MS)), 0, Math.max(2, Math.round(2 * ratio)), height);
      busy ||= times.length > 0;
    }
    drawing = busy;
    if (busy) requestAnimationFrame(draw);
  }
  const send = () => {
    lastSent = performance.now();
    timer = 0;
    mark(strips.sent, ++strips.sent.count);
  };
  demo.querySelector('.throttle-box').addEventListener(
    'scroll',
    () => {
      mark(strips.events, ++strips.events.count);
      if (timer) return;
      const wait = lastSent + INTERVAL_MS - performance.now();
      if (wait <= 0) send();
      else timer = setTimeout(send, wait);
    },
    { passive: true },
  );
})();
