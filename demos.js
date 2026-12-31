(() => {
  'use strict';

  // Use a separate top-layer dialog so an open exercise picker keeps its selection and focus.
  const dialog = document.createElement('dialog');
  dialog.id = 'demoDialog';
  dialog.setAttribute('aria-labelledby', 'demoTitle');
  const icon = (name, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"
    stroke-linejoin="round" aria-hidden="true">${window.Glyphs[name]}</svg>`;
  dialog.innerHTML = `
    <div class="modalHead">
      <h2 id="demoTitle"></h2>
      <button type="button" class="icon" aria-label="Close demo" autofocus>${icon('X', 22)}</button>
    </div>
    <div class="demoPlayer"></div>
    <div class="demoOffline" role="status" hidden>
      ${icon('WifiOff', 24)}<span>You're offline. Reconnect to watch the demo.</span>
    </div>
    <p class="demoCue"></p>
    <div class="demoSource">
      <small></small>
      <a target="_blank" rel="noopener noreferrer">Open in YouTube ${icon('ExternalLink', 16)}</a>
    </div>`;
  document.body.append(dialog);
  const player = dialog.querySelector('.demoPlayer');
  const offline = dialog.querySelector('.demoOffline');
  const link = dialog.querySelector('a');
  let exercise;

  function updatePlayer() {
    if (!dialog.open) return;
    player.hidden = link.hidden = !navigator.onLine;
    offline.hidden = navigator.onLine;
    if (!navigator.onLine) {
      player.replaceChildren();
      return;
    }
    if (player.firstChild) return;
    const frame = document.createElement('iframe');
    frame.title = `${exercise.name} demonstration by ${exercise.channel}`;
    // YouTube requires the site's origin. Never send the current workout URL.
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.src = `https://www.youtube-nocookie.com/embed/${exercise.video}?playsinline=1&rel=0`;
    player.append(frame);
  }

  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-video]');
    if (!trigger || dialog.open) return;
    const move = window.Program.exercises[trigger.dataset.video];
    if (!move || !/^[\w-]{11}$/.test(move.video)) return;
    event.preventDefault();
    exercise = move;
    dialog.querySelector('h2').textContent = move.name;
    dialog.querySelector('.demoCue').textContent = move.cue;
    dialog.querySelector('small').textContent = move.channel;
    link.href = `https://www.youtube.com/watch?v=${move.video}`;
    player.replaceChildren();
    dialog.showModal();
    dialog.scrollTop = 0;
    updatePlayer();
  });

  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const { left, right, top, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right ||
        event.clientY < top || event.clientY > bottom) dialog.close();
  });
  // Native dialog dismissal includes Escape. Removing the iframe stops playback.
  dialog.addEventListener('close', () => {
    if (!dialog.open) player.replaceChildren();
  });
  window.addEventListener('online', updatePlayer);
  window.addEventListener('offline', updatePlayer);
})();
