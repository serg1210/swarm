export function preview(p) {
  const head = '<h2>' + p.current + '</h2><p>' + p.tryIt + '</p>';
  if (p.art === 0)
    return (
      head +
      '<div class="track"><div class="car"></div></div><button class="primary" data-act="race">Start time trial</button><p role="status" id="lap"></p>'
    );
  if (p.art === 1)
    return (
      head +
      '<div class="village">' +
      Array.from(
        { length: 12 },
        (_, i) => '<button data-act="place" aria-label="Build on lot ' + (i + 1) + '">+</button>'
      ).join('') +
      '</div>'
    );
  if (p.art === 2)
    return (
      head +
      '<div class="pads">' +
      ['Kick', 'Snare', 'Hi-hat', 'Tom']
        .map((s, i) => '<button data-act="drum" data-i="' + i + '">' + s + '</button>')
        .join('') +
      '</div>'
    );
  return (
    head +
    '<div class="tools"><button class="surface" data-act="route" data-i="0">Lake loop</button><button class="surface" data-act="route" data-i="1">Summit trail</button></div><p role="status" id="trail">Choose a route.</p>'
  );
}
let audio;
export function play(root, el, action) {
  if (action === 'place') {
    el.classList.toggle('built');
    el.textContent = el.classList.contains('built') ? '⌂' : '+';
  }
  if (action === 'route')
    root.querySelector('#trail').textContent = +el.dataset.i
      ? 'Summit trail climbs 640 m in 8 km. Allow 4 hours.'
      : 'Lake loop climbs 80 m in 3 km. Allow 50 minutes.';
  if (action === 'race') {
    const lap = root.querySelector('#lap'),
      car = root.querySelector('.car');
    if (el.dataset.started) {
      const t = performance.now() - Number(el.dataset.started);
      lap.textContent =
        'You stopped ' + (Math.abs(t - 3000) / 1000).toFixed(2) + ' seconds ' + (t < 3000 ? 'early.' : 'late.');
      el.removeAttribute('data-started');
      el.textContent = 'Race again';
      car.getAnimations().forEach((a) => a.cancel());
    } else {
      lap.textContent = 'Stop as the car reaches the finish at 3 seconds.';
      el.textContent = 'Stop car';
      el.dataset.started = performance.now();
      car.animate([{ left: '0%' }, { left: '88%' }], { duration: 3000, fill: 'forwards' });
    }
  }
  if (action === 'drum') {
    el.animate(
      [
        { background: '#b7f576', color: '#101316' },
        { background: '#20252d', color: '#b7f576' }
      ],
      { duration: 280 }
    );
    audio ??= new AudioContext();
    audio.resume();
    const t = audio.currentTime,
      i = +el.dataset.i,
      o = audio.createOscillator(),
      g = audio.createGain();
    o.type = ['sine', 'triangle', 'square', 'sine'][i];
    o.frequency.value = [145, 420, 3200, 240][i];
    o.frequency.exponentialRampToValueAtTime([43, 165, 2100, 115][i], t + 0.12);
    g.gain.value = i === 2 ? 0.035 : 0.17;
    g.gain.exponentialRampToValueAtTime(0.0001, t + [0.45, 0.17, 0.065, 0.32][i]);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(t + 0.5);
  }
}
