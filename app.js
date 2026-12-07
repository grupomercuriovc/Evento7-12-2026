/*
 * serviciAR · webapp del evento
 * Lógica de los tres juegos y de los dos modos de uso. Sin dependencias.
 */
(function () {
  'use strict';

  var data = window.EVENT_DATA;
  if (!data) {
    console.error('Falta data.js: no se cargó EVENT_DATA.');
    return;
  }

  var $ = function (id) { return document.getElementById(id); };
  var games = ['guess', 'before', 'wheel'];
  var gameVisibility = { guess: true, before: true, wheel: true };

  var state = {
    mode: 'stand',
    game: 'guess',
    guess: {
      index: 0,
      running: false,
      revealed: false,
      startAt: 0,
      raf: 0,
      hits: 0,
      misses: 0
    },
    before: { phase: 'before', startAt: 0, raf: 0 },
    wheel: { rotation: 0, spinning: false }
  };

  var toastTimer = 0;

  function toast(message) {
    var el = $('toast');
    el.textContent = message;
    el.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { el.hidden = true; }, 2200);
  }

  // promo.js usa el mismo toast para no duplicar notificaciones.
  window.evento7Toast = toast;

  function categoryFor(name) {
    for (var i = 0; i < data.categories.length; i++) {
      if (data.categories[i].name === name) return data.categories[i];
    }
    return null;
  }

  function categoryUrl(name) {
    var category = categoryFor(name);
    if (!category) return data.site;
    return data.site + '/categoria/' + encodeURIComponent(category.slug);
  }

  // "Educación" -> "educacion": nombre de archivo estable para las ilustraciones.
  function mediaSlug(name) {
    return name.toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-');
  }

  function setScenarioMedia(scenario) {
    var box = $('scenarioBox');
    var img = $('scenarioImage');

    img.hidden = true;
    box.classList.remove('has-media');
    img.onload = function () {
      img.hidden = false;
      box.classList.add('has-media');
    };
    img.onerror = function () {
      img.hidden = true;
      box.classList.remove('has-media');
    };
    img.alt = 'Escena de la situación: ' + scenario.prompt;
    img.src = 'assets/juego-1/situacion-' + mediaSlug(scenario.category) + '.jpg';
  }

  function setAnswerMedia(scenario) {
    var img = $('answerImage');

    img.hidden = true;
    img.onload = function () {
      img.hidden = false;
    };
    img.onerror = function () {
      img.hidden = true;
    };
    img.alt = 'Profesional de ' + scenario.category;
    img.src = 'assets/juego-1/rubro-' + mediaSlug(scenario.category) + '.jpg';
  }

  // Precarga la próxima situación y el retrato actual para que el cambio sea instantáneo.
  var preloaded = {};
  function preloadMedia(src) {
    if (preloaded[src]) return;
    preloaded[src] = true;
    var img = new Image();
    img.src = src;
  }

  function preloadGuess(index) {
    var current = data.scenarios[index % data.scenarios.length];
    var next = data.scenarios[(index + 1) % data.scenarios.length];
    preloadMedia('assets/juego-1/rubro-' + mediaSlug(current.category) + '.jpg');
    preloadMedia('assets/juego-1/situacion-' + mediaSlug(next.category) + '.jpg');
  }

  /* ------------------------------ Modo ------------------------------ */

  function readMode() {
    var fromUrl = new URLSearchParams(window.location.search).get('mode');
    if (fromUrl === 'stage' || fromUrl === 'stand') return fromUrl;
    var saved = null;
    try { saved = window.localStorage.getItem('evento7-mode'); } catch (e) { /* sin storage */ }
    return saved === 'stage' ? 'stage' : 'stand';
  }

  function applyMode(mode, updateUrl) {
    state.mode = mode;
    document.body.dataset.mode = mode;

    var buttons = document.querySelectorAll('[data-mode-btn]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed', String(buttons[i].dataset.modeBtn === mode));
    }

    try { window.localStorage.setItem('evento7-mode', mode); } catch (e) { /* sin storage */ }

    if (updateUrl) {
      try {
        var url = new URL(window.location.href);
        url.searchParams.set('mode', mode);
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      } catch (e) { /* file:// puede rechazar replaceState */ }
    }
  }

  /* --------------------------- Navegación --------------------------- */

  function selectGame(name, options) {
    if (games.indexOf(name) === -1) return;
    if (gameVisibility[name] === false) return;
    state.game = name;

    games.forEach(function (game) {
      var panel = $('panel-' + game);
      var tab = $('tab-' + game);
      var active = game === name;
      panel.hidden = !active;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    });

    if (!options || !options.noScroll) {
      // En pantalla grande la columna del medio scrollea sola: volvemos arriba
      // para no dejar el panel escondido detrás de la barra flotante.
      var column = document.querySelector('.games-col');
      var wide = window.matchMedia && window.matchMedia('(min-width: 1000px)').matches;
      if (wide && column) {
        column.scrollTop = 0;
      } else {
        try {
          $('panel-' + name).scrollIntoView({
            behavior: state.mode === 'stand' ? 'smooth' : 'auto',
            block: 'start'
          });
        } catch (e) { /* navegador sin scrollIntoView */ }
      }
    }

    try {
      var url = new URL(window.location.href);
      url.hash = name;
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch (e) { /* sin historial */ }
  }

  /* promo.js avisa qué juegos del centro están visibles. Además de ocultar
     pestañas y paneles, movemos la selección si el juego activo se apagó. */
  function applyGameVisibility(next) {
    if (next && typeof next === 'object') {
      games.forEach(function (game) {
        if (typeof next[game] === 'boolean') gameVisibility[game] = next[game];
      });
    }

    var visible = games.filter(function (game) { return gameVisibility[game] !== false; });

    games.forEach(function (game) {
      var tab = $('tab-' + game);
      if (tab) tab.hidden = gameVisibility[game] === false;
    });

    if (!visible.length) {
      games.forEach(function (game) {
        var panel = $('panel-' + game);
        if (panel) panel.hidden = true;
      });
      return;
    }

    if (visible.indexOf(state.game) === -1) {
      selectGame(visible[0], { noScroll: true });
      return;
    }

    // Nos aseguramos de que la pestaña y el panel activos sigan en sync
    // (por ejemplo si todas las pestañas estaban ocultas y volvió la actual).
    selectGame(state.game, { noScroll: true });
  }

  window.evento7SetGameVisibility = applyGameVisibility;

  /* --------------------- Juego 1: adivina el rubro --------------------- */

  function renderScore() {
    $('guessScore').textContent = 'Aciertos ' + state.guess.hits + ' · Errores ' + state.guess.misses;
  }

  function renderGuess() {
    var guess = state.guess;
    var scenario = data.scenarios[guess.index];

    window.cancelAnimationFrame(guess.raf);
    guess.running = false;
    guess.revealed = false;

    var box = $('scenarioBox');
    box.classList.remove('is-answer', 'is-flipping');
    box.style.transition = '';
    box.style.transform = '';
    guess.flipSeq = (guess.flipSeq || 0) + 1;
    $('scenarioText').textContent = scenario.prompt;
    setScenarioMedia(scenario);
    preloadGuess(guess.index);
    $('answerName').textContent = '';
    $('answerImage').hidden = true;
    $('answerImage').removeAttribute('src');
    $('guessAnswer').hidden = true;
    $('timerNum').textContent = String(data.seconds);
    $('timerFill').style.width = '100%';
    $('timerFill').classList.remove('urgent');
    $('guessStart').disabled = false;
    $('guessStart').textContent = 'Empezar (' + data.seconds + ' s)';
    $('guessReveal').disabled = true;
    $('guessVerdict').hidden = true;
  }

  function startGuess() {
    var guess = state.guess;
    if (guess.running || guess.revealed) return;
    guess.running = true;
    guess.startAt = window.performance.now();
    $('guessStart').disabled = true;
    $('guessReveal').disabled = false;
    guess.raf = window.requestAnimationFrame(tickGuess);
  }

  function tickGuess(now) {
    var guess = state.guess;
    if (!guess.running) return;

    var elapsed = (now - guess.startAt) / 1000;
    var remaining = Math.max(0, data.seconds - elapsed);
    var percent = Math.max(0, 100 - (elapsed / data.seconds) * 100);

    $('timerNum').textContent = String(Math.ceil(remaining));
    $('timerFill').style.width = percent + '%';
    $('timerFill').classList.toggle('urgent', remaining <= 5);

    if (remaining <= 0) {
      revealGuess(true);
      return;
    }
    guess.raf = window.requestAnimationFrame(tickGuess);
  }

  function revealGuess(auto) {
    var guess = state.guess;
    if (guess.revealed) return;

    guess.running = false;
    guess.revealed = true;
    window.cancelAnimationFrame(guess.raf);

    var scenario = data.scenarios[guess.index];
    $('answerName').textContent = scenario.category;
    $('answerLink').href = categoryUrl(scenario.category);
    setAnswerMedia(scenario);
    $('guessAnswer').hidden = false;
    $('guessStart').disabled = true;
    $('guessReveal').disabled = true;
    $('guessVerdict').hidden = false;

    // Gira la caja de la situación para mostrar la respuesta con el retrato grande.
    // Media vuelta: al quedar de canto se cambia la cara, así el dorso nunca
    // aparece espejado (el giro completo de 180° dejaba la caja invisible).
    var box = $('scenarioBox');
    flipBoxToAnswer(box, guess.flipSeq || 0);

    if (auto) toast('Tiempo: se reveló la respuesta.');
  }

  function flipBoxToAnswer(box, seq) {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      box.classList.add('is-answer');
      return;
    }

    box.classList.add('is-flipping');
    box.style.transition = 'transform .16s cubic-bezier(.45, .05, .75, .4)';
    box.style.transform = 'rotateY(90deg)';

    window.setTimeout(function () {
      if ((state.guess.flipSeq || 0) !== seq) return;
      box.classList.add('is-answer');
      box.style.transition = 'none';
      box.style.transform = 'rotateY(-90deg)';
      void box.offsetWidth;
      box.style.transition = 'transform .22s cubic-bezier(.25, .1, .35, 1)';
      box.style.transform = 'rotateY(0deg)';
      box.classList.remove('is-flipping');
    }, 165);
  }

  function nextGuess() {
    state.guess.index = (state.guess.index + 1) % data.scenarios.length;
    renderGuess();
  }

  function markGuess(hit) {
    if (!state.guess.revealed) return;
    if (hit) state.guess.hits += 1;
    else state.guess.misses += 1;
    renderScore();
    nextGuess();
  }

  /* ----------------------- Juego 2: antes / después ----------------------- */

  function renderBefore() {
    var select = $('scenarioSelect');

    if (select.options.length === 0) {
      data.scenarios.forEach(function (scenario, index) {
        var option = document.createElement('option');
        option.value = String(index);
        option.textContent = scenario.prompt;
        select.appendChild(option);
      });

      data.beforeSteps.forEach(function (step) {
        var item = document.createElement('li');
        item.textContent = step;
        $('beforeList').appendChild(item);
      });
    }

    var index = Number(select.value || 0);
    var scenario = data.scenarios[index];
    $('afterCategory').textContent = scenario.category;
    $('demoLink').href = categoryUrl(scenario.category);
    setBeforePhase('before');
  }

  function resetDemoTimer() {
    window.cancelAnimationFrame(state.before.raf);
    $('demoNum').textContent = String(data.demoSeconds);
    $('demoFill').style.width = '100%';
    $('demoFill').classList.remove('urgent');
  }

  function startDemoTimer() {
    resetDemoTimer();
    var startAt = window.performance.now();

    function tick(now) {
      if (state.before.phase !== 'after') return;
      var elapsed = (now - startAt) / 1000;
      var remaining = Math.max(0, data.demoSeconds - elapsed);
      $('demoNum').textContent = String(Math.ceil(remaining));
      $('demoFill').style.width = Math.max(0, 100 - (elapsed / data.demoSeconds) * 100) + '%';
      $('demoFill').classList.toggle('urgent', remaining <= 3);
      if (remaining > 0) state.before.raf = window.requestAnimationFrame(tick);
    }
    state.before.raf = window.requestAnimationFrame(tick);
  }

  function setBeforePhase(phase) {
    state.before.phase = phase;
    $('compare').dataset.phase = phase;
    $('demoToggle').textContent = phase === 'before' ? 'Ver el después →' : 'Volver al antes ←';
    if (phase === 'after') startDemoTimer();
    else resetDemoTimer();
  }

  /* ----------------------------- Juego 3: ruleta ----------------------------- */

  function renderWheel() {
    var step = 360 / data.wheel.length;
    var container = $('wheelLabels');

    data.wheel.forEach(function (item, index) {
      var label = document.createElement('span');
      label.className = 'wheel-label';
      label.style.setProperty('--a', (index * step) + 'deg');
      label.textContent = item.label;
      container.appendChild(label);
    });
  }

  function spinWheel() {
    if (state.wheel.spinning) return;
    state.wheel.spinning = true;
    $('spinBtn').disabled = true;
    $('wheelAction').hidden = true;

    var result = $('wheelResult');
    result.innerHTML = '<span class="card-label">Resultado</span><p class="muted">Girando…</p>';

    var winner = Math.floor(Math.random() * data.wheel.length);
    var step = 360 / data.wheel.length;
    var current = state.wheel.rotation;
    var base = Math.ceil((current + 360 * 5) / 360) * 360;
    var target = base - winner * step;
    if (target <= current) target += 360;

    state.wheel.rotation = target;
    $('wheel').style.transform = 'rotate(' + target + 'deg)';

    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      state.wheel.spinning = false;
      $('spinBtn').disabled = false;
      showWheelResult(winner);
    }

    var wheel = $('wheel');
    function onEnd(event) {
      if (event.propertyName !== 'transform') return;
      wheel.removeEventListener('transitionend', onEnd);
      finish();
    }
    wheel.addEventListener('transitionend', onEnd);
    window.setTimeout(finish, 4600); // respaldo con movimiento reducido
  }

  function randomFact() {
    return data.facts[Math.floor(Math.random() * data.facts.length)];
  }

  function setWheelResult(title, text) {
    var result = $('wheelResult');
    result.innerHTML = '<span class="card-label">Resultado</span><strong></strong><p></p>';
    result.querySelector('strong').textContent = title;
    result.querySelector('p').textContent = text;
  }

  function showWheelResult(index) {
    var item = data.wheel[index];
    var text = item.kind === 'fact' ? randomFact() : item.text;
    setWheelResult(item.label, text);

    var button = $('wheelAction');
    button.hidden = false;

    if (item.kind === 'game') {
      button.textContent = 'Ir al juego →';
      button.dataset.action = 'game';
      button.dataset.target = item.target || 'guess';
    } else if (item.kind === 'web') {
      button.textContent = 'Abrir serviciAR ↗';
      button.dataset.action = 'web';
    } else if (item.kind === 'fact') {
      button.textContent = 'Otro dato';
      button.dataset.action = 'fact';
    } else {
      button.hidden = true;
    }
  }

  function wheelAction() {
    var button = $('wheelAction');
    var action = button.dataset.action;

    if (action === 'game') {
      var target = button.dataset.target;
      selectGame(target);
      if (target === 'guess') startGuess();
    } else if (action === 'web') {
      window.open(data.site, '_blank', 'noopener');
    } else if (action === 'fact') {
      var result = $('wheelResult');
      result.querySelector('p').textContent = randomFact();
      toast('Otro dato de Mercurio.');
    }
  }

  /* ------------------------------- QR / link ------------------------------- */

  function openQr() {
    var dialog = $('qrDialog');
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function copyLink() {
    function fallback() {
      var area = document.createElement('textarea');
      area.value = data.site;
      document.body.appendChild(area);
      area.select();
      try { document.execCommand('copy'); toast('Link copiado.'); }
      catch (e) { toast('No se pudo copiar el link.'); }
      document.body.removeChild(area);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(data.site).then(function () {
        toast('Link copiado.');
      }).catch(fallback);
    } else {
      fallback();
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(function () {
        toast('No se pudo activar pantalla completa.');
      });
    } else {
      toast('Pantalla completa no disponible.');
    }
  }

  /* ------------------------------- Atajos ------------------------------- */

  function primaryAction() {
    if (state.game === 'guess') {
      if (state.guess.revealed) nextGuess();
      else if (state.guess.running) revealGuess(false);
      else startGuess();
    } else if (state.game === 'before') {
      setBeforePhase(state.before.phase === 'before' ? 'after' : 'before');
    } else {
      spinWheel();
    }
  }

  function onKeydown(event) {
    if ($('qrDialog').open) return;
    if ($('promoSettings') && $('promoSettings').open) return;

    var target = event.target;
    var tag = (target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || target.isContentEditable) return;

    // Con el centro en video los atajos de los juegos no aplican: los paneles
    // están ocultos y no conviene disparar timers en segundo plano.
    if (document.body.classList.contains('center-video')) {
      if (event.key.toLowerCase() === 'f') toggleFullscreen();
      return;
    }

    if (event.key === '1') selectGame('guess');
    else if (event.key === '2') selectGame('before');
    else if (event.key === '3') selectGame('wheel');
    else if (event.key.toLowerCase() === 'f') toggleFullscreen();
    else if (event.key === ' ' || event.key === 'Spacebar') {
      if (tag === 'button' || tag === 'a') return; // el nativo ya activa el control
      event.preventDefault();
      primaryAction();
    } else if (event.key.toLowerCase() === 'n' && state.game === 'guess') {
      nextGuess();
    }
  }

  /* --------------------------------- Init --------------------------------- */

  function wire() {
    var modeButtons = document.querySelectorAll('[data-mode-btn]');
    for (var i = 0; i < modeButtons.length; i++) {
      modeButtons[i].addEventListener('click', function () {
        applyMode(this.dataset.modeBtn, true);
      });
    }

    games.forEach(function (game) {
      $('tab-' + game).addEventListener('click', function () { selectGame(game); });
    });

    $('guessStart').addEventListener('click', startGuess);
    $('guessReveal').addEventListener('click', function () { revealGuess(false); });
    $('guessNext').addEventListener('click', nextGuess);
    $('guessHit').addEventListener('click', function () { markGuess(true); });
    $('guessMiss').addEventListener('click', function () { markGuess(false); });

    $('scenarioSelect').addEventListener('change', renderBefore);
    $('demoToggle').addEventListener('click', function () {
      setBeforePhase(state.before.phase === 'before' ? 'after' : 'before');
    });

    var compareImgs = document.querySelectorAll('.compare-img');
    for (var c = 0; c < compareImgs.length; c++) {
      (function (img) {
        img.addEventListener('error', function () { img.hidden = true; });
        if (img.complete && img.naturalWidth === 0) img.hidden = true;
      })(compareImgs[c]);
    }

    $('spinBtn').addEventListener('click', spinWheel);
    $('wheelAction').addEventListener('click', wheelAction);

    var qrBtn = $('openQr');
    if (qrBtn) qrBtn.addEventListener('click', openQr);
    var qrTop = $('openQrTop');
    if (qrTop) qrTop.addEventListener('click', openQr);
    $('closeQr').addEventListener('click', function () { $('qrDialog').close(); });
    $('copyLink').addEventListener('click', copyLink);
    $('fullscreenBtn').addEventListener('click', toggleFullscreen);
    document.addEventListener('keydown', onKeydown);
    setupResizers();
  }

  var RAIL_SIZES = {
    balanced: { left: 33.3333, right: 33.3333 },
    wide: { left: 25, right: 25 },
    max: { left: 18, right: 18 },
    slim: { left: 12, right: 12 }
  };
  var RAIL_MIN_PCT = 10;
  var RAIL_MAX_PCT = 45;
  var CENTER_MIN_PX = 340;
  var RAIL_STORE = 'evento7-rails';
  var SIZE_STORE = 'evento7-size';

  function setupResizers() {
    var resizeLeft = $('resizeLeft');
    var resizeRight = $('resizeRight');
    var grid = document.querySelector('.stage-grid');
    var leftRail = $('promoLeft');
    var rightRail = $('promoRight');
    var picker = $('stageSize');

    if (!grid || !leftRail || !rightRail || !resizeLeft || !resizeRight) return;

    var dragging = '';
    var startX = 0;
    var startLeft = 33.3333;
    var startRight = 33.3333;

    function clampRails(leftPct, rightPct) {
      var width = grid.getBoundingClientRect().width || 1;
      var minCenter = (CENTER_MIN_PX / width) * 100;
      var maxLeft = Math.min(RAIL_MAX_PCT, Math.max(RAIL_MIN_PCT, 100 - minCenter - rightPct));
      leftPct = Math.min(maxLeft, Math.max(RAIL_MIN_PCT, leftPct));
      var maxRight = Math.min(RAIL_MAX_PCT, Math.max(RAIL_MIN_PCT, 100 - minCenter - leftPct));
      rightPct = Math.min(maxRight, Math.max(RAIL_MIN_PCT, rightPct));
      return { left: leftPct, right: rightPct };
    }

    function paint(leftPct, rightPct) {
      var rails = clampRails(leftPct, rightPct);
      document.documentElement.style.setProperty('--rail-left', rails.left.toFixed(4) + '%');
      document.documentElement.style.setProperty('--rail-right', rails.right.toFixed(4) + '%');
      resizeLeft.setAttribute('aria-valuenow', Math.round(rails.left));
      resizeRight.setAttribute('aria-valuenow', Math.round(rails.right));
      return rails;
    }

    function store(leftPct, rightPct, preset) {
      try {
        window.localStorage.setItem(RAIL_STORE, JSON.stringify({ left: leftPct, right: rightPct }));
        window.localStorage.setItem(SIZE_STORE, preset);
      } catch (e) { /* sin storage */ }
    }

    function markPreset(preset) {
      if (picker) picker.value = preset;
    }

    function applyPreset(name, save) {
      var size = RAIL_SIZES[name] || RAIL_SIZES.balanced;
      var rails = paint(size.left, size.right);
      markPreset(RAIL_SIZES[name] ? name : 'custom');
      if (save) store(rails.left, rails.right, RAIL_SIZES[name] ? name : 'custom');
    }

    function reset() { applyPreset('wide', true); }

    if (picker) {
      picker.addEventListener('change', function () {
        if (RAIL_SIZES[picker.value]) applyPreset(picker.value, true);
      });
    }

    function beginDrag(side, event) {
      if (event.button !== 0) return;
      event.preventDefault();
      var width = grid.getBoundingClientRect().width || 1;
      dragging = side;
      startX = event.clientX;
      startLeft = leftRail.getBoundingClientRect().width / width * 100;
      startRight = rightRail.getBoundingClientRect().width / width * 100;
      document.body.classList.add('is-resizing');
      var handle = side === 'left' ? resizeLeft : resizeRight;
      if (handle.setPointerCapture) handle.setPointerCapture(event.pointerId);
      handle.focus();
    }

    function moveDrag(event) {
      if (!dragging) return;
      var width = grid.getBoundingClientRect().width || 1;
      var delta = (event.clientX - startX) / width * 100;
      var left = dragging === 'left' ? startLeft + delta : startLeft;
      var right = dragging === 'right' ? startRight - delta : startRight;
      paint(left, right);
      markPreset('custom');
    }

    function endDrag() {
      if (!dragging) return;
      dragging = '';
      document.body.classList.remove('is-resizing');
      var width = grid.getBoundingClientRect().width || 1;
      store(
        leftRail.getBoundingClientRect().width / width * 100,
        rightRail.getBoundingClientRect().width / width * 100,
        'custom'
      );
    }

    function nudge(side, event) {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(event.key) === -1) return;
      event.preventDefault();
      var step = event.shiftKey ? 4 : 1.5;
      var left = parseFloat(document.documentElement.style.getPropertyValue('--rail-left')) || 33.3333;
      var right = parseFloat(document.documentElement.style.getPropertyValue('--rail-right')) || 33.3333;

      if (side === 'left') {
        if (event.key === 'ArrowLeft') left += step;
        else if (event.key === 'ArrowRight') left -= step;
        else if (event.key === 'Home') left = RAIL_MIN_PCT;
        else left = RAIL_MAX_PCT;
      } else {
        if (event.key === 'ArrowLeft') right -= step;
        else if (event.key === 'ArrowRight') right += step;
        else if (event.key === 'Home') right = RAIL_MIN_PCT;
        else right = RAIL_MAX_PCT;
      }

      var rails = paint(left, right);
      markPreset('custom');
      store(rails.left, rails.right, 'custom');
    }

    resizeLeft.addEventListener('pointerdown', function (e) { beginDrag('left', e); });
    resizeRight.addEventListener('pointerdown', function (e) { beginDrag('right', e); });
    resizeLeft.addEventListener('dblclick', reset);
    resizeRight.addEventListener('dblclick', reset);
    resizeLeft.addEventListener('keydown', function (e) { nudge('left', e); });
    resizeRight.addEventListener('keydown', function (e) { nudge('right', e); });

    document.addEventListener('pointermove', moveDrag);
    document.addEventListener('pointerup', endDrag);
    document.addEventListener('pointercancel', endDrag);

    var resizeTimer = 0;
    window.addEventListener('resize', function () {
      if (!window.matchMedia('(min-width: 1000px)').matches) return;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(function () {
        var width = grid.getBoundingClientRect().width || 1;
        paint(
          leftRail.getBoundingClientRect().width / width * 100,
          rightRail.getBoundingClientRect().width / width * 100
        );
      }, 120);
    });

    var saved = null;
    var savedPreset = 'wide';
    try {
      saved = JSON.parse(window.localStorage.getItem(RAIL_STORE) || 'null');
      savedPreset = window.localStorage.getItem(SIZE_STORE) || 'wide';
    } catch (e) { saved = null; }

    if (saved && isFinite(saved.left) && isFinite(saved.right)) {
      paint(saved.left, saved.right);
      markPreset(RAIL_SIZES[savedPreset] ? savedPreset : 'custom');
    } else if (RAIL_SIZES[savedPreset]) {
      applyPreset(savedPreset, false);
    } else {
      applyPreset('wide', false);
    }
  }

  function init() {
    applyMode(readMode(), false);
    renderGuess();
    renderScore();
    renderBefore();
    renderWheel();
    wire();

    var hash = window.location.hash.replace('#', '');
    if (games.indexOf(hash) !== -1) selectGame(hash, { noScroll: true });
  }

  init();
})();
