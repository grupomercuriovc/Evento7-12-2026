/*
 * serviciAR · costados promocionales del evento
 * Dos rieles configurables (izquierda / derecha) con tarjetas que giran o video.
 * La configuración se publica en Firestore (proyecto evento7-serviciar) y,
 * si la nube no está disponible, se guarda en este navegador.
 */
(function () {
  'use strict';

  var FIREBASE_VERSION = '13.4.0';
  var CDN = 'https://www.gstatic.com/firebasejs/' + FIREBASE_VERSION + '/';
  var LOCAL_KEY = 'evento7-promo-sides-v1';
  var CODE_KEY = 'evento7-promo-code';
  var SIDES = ['left', 'right'];
  var MAX_CARDS = 4;
  var MAX_POPUPS = 3;
  var MAX_IMAGE_CHARS = 90000; // ~65 KB por foto (frente o dorso)
  var MAX_SIDE_CHARS = 850000; // margen bajo el límite de 1 MiB por documento de Firestore

  var DEFAULTS = {
    left: {
      mode: 'cards',
      brand: 'serviciar.info',
      title: 'Encontrá el servicio',
      tagline: '28 rubros reales, contacto directo por WhatsApp.',
      link: 'https://serviciar.info',
      linkLabel: 'Visitar serviciar.info',
      videoUrl: '',
      cards: [
        {
          image: '',
          imageBack: '',
          title: '28 rubros',
          text: 'Plomería, gas, electricidad, belleza y muchas especialidades más.',
          link: 'https://serviciar.info'
        },
        {
          image: '',
          imageBack: '',
          title: 'Contacto directo',
          text: 'Elegís el rubro y hablás con el profesional por WhatsApp, sin intermediarios.',
          link: 'https://serviciar.info'
        },
        {
          image: '',
          imageBack: '',
          title: 'Hecho en la zona',
          text: 'Una solución de Mercurio: tecnología local para problemas de todos los días.',
          link: 'https://serviciar.info'
        }
      ]
    },
    right: {
      mode: 'cards',
      brand: 'canchazo-mercurio.web.app',
      title: 'Reservá tu cancha',
      tagline: 'Fútbol y pádel, sin vueltas.',
      link: 'https://canchazo-mercurio.web.app',
      linkLabel: 'Abrir Canchazo',
      videoUrl: '',
      cards: [
        {
          image: '',
          imageBack: '',
          title: 'Fútbol y pádel',
          text: 'Elegí cancha, día y horario en pocos pasos.',
          link: 'https://canchazo-mercurio.web.app'
        },
        {
          image: '',
          imageBack: '',
          title: 'Organizá el partido',
          text: 'Reservá con tus amigos y dejá de coordinar por mensajes.',
          link: 'https://canchazo-mercurio.web.app'
        },
        {
          image: '',
          imageBack: '',
          title: 'Otra idea de Mercurio',
          text: 'Herramientas digitales simples para el día a día.',
          link: 'https://canchazo-mercurio.web.app'
        }
      ]
    },
    center: {
      mode: 'games', // 'games' | 'video'
      videoUrl: ''
    },
    popups: [
      { combo: '', videoUrl: '' },
      { combo: '', videoUrl: '' },
      { combo: '', videoUrl: '' }
    ]
  };

  var config = {
    left: clone(DEFAULTS.left),
    right: clone(DEFAULTS.right),
    center: clone(DEFAULTS.center),
    popups: clone(DEFAULTS.popups)
  };
  var draft = null;
  var activeSide = 'left';
  var flip = {
    left: { index: 0, flipped: false },
    right: { index: 0, flipped: false }
  };
  var timers = { left: 0, right: 0 };
  var toastTimer = 0;
  var fbContext = null;
  var fbPromise = null;
  var cloudState = 'connecting';

  /* ------------------------------- Utils ------------------------------- */

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function cap(value) {
    return value.charAt(0).toUpperCase() + value.slice(1);
  }

  function railEl(side) {
    return document.getElementById(side === 'left' ? 'promoLeft' : 'promoRight');
  }

  function toast(message) {
    if (typeof window.evento7Toast === 'function') {
      window.evento7Toast(message);
      return;
    }
    var node = document.getElementById('toast');
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { node.hidden = true; }, 2400);
  }

  function safeUrl(value) {
    if (typeof value !== 'string') return null;
    var text = value.trim();
    if (!text) return null;
    if (/^https?:\/\//i.test(text)) return text;
    if (text.indexOf('//') === 0) return 'https:' + text;
    return null;
  }

  /* Para videos también aceptamos archivos del propio sitio (video/foo.mp4). */
  function mediaUrl(value) {
    if (typeof value !== 'string') return null;
    var text = value.trim();
    if (!text) return null;
    var remote = safeUrl(text);
    if (remote) return remote;
    try {
      var url = new URL(text, window.location.href);
      if (url.origin === window.location.origin) return url.href;
    } catch (error) { /* URL inválida */ }
    return null;
  }

  function imageSrc(value) {
    if (typeof value !== 'string') return null;
    if (/^data:image\//i.test(value)) return value;
    return safeUrl(value);
  }

  function initials(text) {
    var words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '★';
    var letters = words.slice(0, 2).map(function (word) { return word.charAt(0); });
    return letters.join('').toUpperCase();
  }

  function youtubeId(url) {
    var match = url.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/i);
    return match ? match[1] : null;
  }

  function vimeoId(url) {
    var match = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    return match ? match[1] : null;
  }

  function isVideoFile(url) {
    return /\.(mp4|webm|ogv|ogg|m4v)(?:[?#].*)?$/i.test(url);
  }

  /* Combinaciones de teclas: se arman desde event.code para que no dependan
     del layout del teclado (Shift+1 sigue siendo Digit1 aunque escriba "!"). */
  var COMBO_CODES = /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|F([1-9]|1[0-2])|Space|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown)$/;

  function keyLabel(code) {
    var match = /^Key([A-Z])$/.exec(code);
    if (match) return match[1];
    match = /^Digit([0-9])$/.exec(code);
    if (match) return match[1];
    match = /^Numpad([0-9])$/.exec(code);
    if (match) return 'Num' + match[1];
    return code;
  }

  function comboFromEvent(event) {
    var code = event.code || '';
    if (!COMBO_CODES.test(code)) return '';
    var mods = [];
    if (event.ctrlKey) mods.push('Ctrl');
    if (event.altKey) mods.push('Alt');
    if (event.shiftKey) mods.push('Shift');
    if (event.metaKey) mods.push('Meta');
    if (!mods.length) return '';
    return mods.join('+') + '+' + keyLabel(code);
  }

  /* ---------------------------- Persistencia ---------------------------- */

  function normalize(raw, fallback) {
    var out = clone(fallback);
    if (!raw || typeof raw !== 'object') return out;

    if (['cards', 'video', 'off'].indexOf(raw.mode) !== -1) out.mode = raw.mode;

    ['brand', 'title', 'tagline', 'link', 'linkLabel', 'videoUrl'].forEach(function (key) {
      if (typeof raw[key] === 'string') out[key] = raw[key];
    });

    if (Array.isArray(raw.cards)) {
      out.cards = raw.cards.slice(0, MAX_CARDS).map(function (card) {
        card = card || {};
        return {
          image: typeof card.image === 'string' ? card.image : '',
          imageBack: typeof card.imageBack === 'string' ? card.imageBack : '',
          title: typeof card.title === 'string' ? card.title : '',
          text: typeof card.text === 'string' ? card.text : '',
          link: typeof card.link === 'string' ? card.link : ''
        };
      });
    }
    return out;
  }

  function normalizeCenter(raw, fallback) {
    var out = clone(fallback);
    if (!raw || typeof raw !== 'object') return out;
    if (raw.mode === 'games' || raw.mode === 'video') out.mode = raw.mode;
    if (typeof raw.videoUrl === 'string') out.videoUrl = raw.videoUrl;
    return out;
  }

  function normalizePopups(raw, fallback) {
    var out = [];
    for (var i = 0; i < MAX_POPUPS; i++) {
      var item = raw && raw[i] && typeof raw[i] === 'object' ? raw[i] : {};
      out.push({
        combo: typeof item.combo === 'string' ? item.combo : '',
        videoUrl: typeof item.videoUrl === 'string' ? item.videoUrl : ''
      });
    }
    if (!raw || !raw.length) return clone(fallback);
    return out;
  }

  function readLocal() {
    try {
      var raw = window.localStorage.getItem(LOCAL_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return {
        left: normalize(parsed.left, DEFAULTS.left),
        right: normalize(parsed.right, DEFAULTS.right),
        center: normalizeCenter(parsed.center, DEFAULTS.center),
        popups: normalizePopups(parsed.popups, DEFAULTS.popups)
      };
    } catch (error) {
      return null;
    }
  }

  function saveLocal(sides) {
    try {
      window.localStorage.setItem(LOCAL_KEY, JSON.stringify(sides));
      return true;
    } catch (error) {
      toast('No se pudo guardar en este equipo (imágenes muy grandes).');
      return false;
    }
  }

  function saveLocalQuiet(sides) {
    try { window.localStorage.setItem(LOCAL_KEY, JSON.stringify(sides)); } catch (error) { /* sin storage */ }
  }

  function readCode() {
    try { return window.localStorage.getItem(CODE_KEY) || ''; } catch (error) { return ''; }
  }

  function rememberCode(code) {
    try { window.localStorage.setItem(CODE_KEY, code); } catch (error) { /* sin storage */ }
  }

  /* ------------------------------- Render ------------------------------- */

  function updateLayout() {
    var grid = document.querySelector('.stage-grid');
    if (!grid) return;
    grid.classList.toggle('no-left', config.left.mode === 'off');
    grid.classList.toggle('no-right', config.right.mode === 'off');
  }

  function buildHead(side, cfg) {
    var head = el('div', 'promo-head');
    head.appendChild(el('span', 'promo-kind', 'Promoción'));

    var link = safeUrl(cfg.link);
    var brand = el(link ? 'a' : 'span', 'promo-brand');
    brand.textContent = cfg.brand || 'Sitio';
    if (link) {
      brand.href = link;
      brand.target = '_blank';
      brand.rel = 'noopener';
      brand.appendChild(el('span', 'promo-brand-arrow', ' ↗'));
    }
    head.appendChild(brand);

    if (cfg.title) head.appendChild(el('p', 'promo-title', cfg.title));
    if (cfg.tagline) head.appendChild(el('p', 'promo-tagline', cfg.tagline));
    return head;
  }

  function buildCta(cfg) {
    var link = safeUrl(cfg.link);
    var node = el(link ? 'a' : 'span', 'btn primary promo-cta');
    node.textContent = cfg.linkLabel || 'Abrir sitio ↗';
    if (link) {
      node.href = link;
      node.target = '_blank';
      node.rel = 'noopener';
    }
    return node;
  }

  function buildEdit(side) {
    var button = el('button', 'promo-edit', '⚙️ Personalizar');
    button.type = 'button';
    button.addEventListener('click', function () { openSettings(side); });
    return button;
  }

  function buildVideoMedia(cfg, emptyText) {
    var src = mediaUrl(cfg.videoUrl);

    if (!src) {
      return el('div', 'promo-empty', emptyText || 'Pegá la URL del video desde ⚙️ Personalizar.');
    }

    var yt = youtubeId(src);
    if (yt) {
      var tube = el('iframe');
      tube.src = 'https://www.youtube-nocookie.com/embed/' + yt +
        '?autoplay=1&mute=1&loop=1&playlist=' + yt + '&playsinline=1&rel=0&modestbranding=1';
      tube.title = 'Video de ' + (cfg.brand || 'promoción');
      tube.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      tube.allowFullscreen = true;
      tube.loading = 'lazy';
      return tube;
    }

    var vimeo = vimeoId(src);
    if (vimeo) {
      var player = el('iframe');
      player.src = 'https://player.vimeo.com/video/' + vimeo + '?background=1&autoplay=1&muted=1&loop=1';
      player.title = 'Video de ' + (cfg.brand || 'promoción');
      player.allow = 'autoplay; fullscreen; picture-in-picture';
      player.allowFullscreen = true;
      player.loading = 'lazy';
      return player;
    }

    if (isVideoFile(src)) {
      var video = el('video');
      video.src = src;
      video.autoplay = true;
      video.muted = true;
      video.loop = true;
      video.controls = true;
      video.playsInline = true;
      video.preload = 'metadata';
      return video;
    }

    var frame = el('iframe');
    frame.src = src;
    frame.title = 'Video de ' + (cfg.brand || 'promoción');
    frame.allow = 'autoplay; fullscreen; picture-in-picture';
    frame.allowFullscreen = true;
    frame.loading = 'lazy';
    return frame;
  }

  function buildVideo(cfg) {
    var stage = el('div', 'promo-stage promo-video');
    stage.appendChild(buildVideoMedia(cfg));
    return stage;
  }

  function buildCenterVideo(cfg) {
    var stage = el('div', 'center-video-stage');
    stage.appendChild(buildVideoMedia(cfg, 'Pegá la URL del video desde ⚙️ Personalizar → Centro.'));
    return stage;
  }

  function buildCarousel(side, cfg) {
    var cards = cfg.cards && cfg.cards.length ? cfg.cards : [{ title: cfg.title || cfg.brand }];
    var current = flip[side];
    if (current.index >= cards.length) current.index = 0;
    var card = cards[current.index] || {};

    var wrapper = el('div', 'promo-carousel');
    var stage = el('div', 'promo-stage promo-cards');

    var flipper = el('div', 'flip-card' + (current.flipped ? ' is-flipped' : ''));
    flipper.tabIndex = 0;
    flipper.setAttribute('role', 'button');
    flipper.setAttribute('aria-label', 'Ver el dorso de la tarjeta ' + (current.index + 1));
    flipper.addEventListener('click', function (event) {
      if (event.target.closest('a')) return;
      toggleFlip(side);
    });
    flipper.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleFlip(side);
      }
    });

    var front = el('div', 'flip-face flip-front');
    var media = el('div', 'flip-media');
    var image = imageSrc(card.image);
    if (image) {
      var img = el('img');
      img.src = image;
      img.alt = '';
      img.loading = 'lazy';
      media.appendChild(img);
    } else {
      media.appendChild(el('span', 'flip-fallback', initials(card.title || cfg.brand)));
    }
    front.appendChild(media);
    front.appendChild(el('span', 'flip-badge', 'Tocá para girar'));

    var back = el('div', 'flip-face flip-back');
    var backImage = imageSrc(card.imageBack);
    if (backImage) {
      back.classList.add('has-media');
      var backImg = el('img', 'flip-back-img');
      backImg.src = backImage;
      backImg.alt = '';
      backImg.loading = 'lazy';
      back.appendChild(backImg);
    }

    var backContent = el('div', 'flip-back-content');
    backContent.appendChild(el('span', 'card-label', 'Dorso · Tarjeta ' + (current.index + 1)));
    backContent.appendChild(el('strong', 'flip-title', card.title || cfg.title || cfg.brand || ''));
    if (card.text) backContent.appendChild(el('span', 'flip-text', card.text));
    var cardLink = safeUrl(card.link);
    if (cardLink) {
      var anchor = el('a', 'flip-link', 'Abrir ↗');
      anchor.href = cardLink;
      anchor.target = '_blank';
      anchor.rel = 'noopener';
      backContent.appendChild(anchor);
    } else {
      backContent.appendChild(el('span', 'flip-hint', 'Tocá para volver al frente'));
    }
    back.appendChild(backContent);

    flipper.appendChild(front);
    flipper.appendChild(back);
    stage.appendChild(flipper);

    var controls = el('div', 'promo-nav');
    var prev = el('button', 'promo-arrow', '‹');
    prev.type = 'button';
    prev.setAttribute('aria-label', 'Tarjeta anterior');
    prev.disabled = cards.length < 2;
    prev.addEventListener('click', function () { stepCard(side, -1); });

    var dots = el('div', 'promo-dots');
    cards.forEach(function (item, index) {
      var dot = el('button', 'promo-dot' + (index === current.index ? ' is-active' : ''));
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Ver tarjeta ' + (index + 1));
      dot.setAttribute('aria-pressed', String(index === current.index));
      dot.addEventListener('click', function () { goToCard(side, index); });
      dots.appendChild(dot);
    });

    var next = el('button', 'promo-arrow', '›');
    next.type = 'button';
    next.setAttribute('aria-label', 'Tarjeta siguiente');
    next.disabled = cards.length < 2;
    next.addEventListener('click', function () { stepCard(side, 1); });

    controls.appendChild(prev);
    controls.appendChild(dots);
    controls.appendChild(next);

    wrapper.appendChild(stage);
    wrapper.appendChild(controls);
    return wrapper;
  }

  function renderSide(side) {
    var root = railEl(side);
    if (!root) return;
    var cfg = config[side];

    root.hidden = false;
    root.dataset.mode = cfg.mode;
    root.innerHTML = '';

    if (cfg.mode === 'off') {
      window.clearTimeout(timers[side]);
      var placeholder = el('div', 'promo-off');
      placeholder.setAttribute('aria-hidden', 'true');
      placeholder.appendChild(el('span', 'promo-off-brand', 'Mercurio'));
      placeholder.appendChild(el('span', 'promo-off-line', 'Tecnología para la zona'));
      root.appendChild(placeholder);
      updateLayout();
      return;
    }

    var card = el('div', 'promo-card');
    card.appendChild(buildHead(side, cfg));
    card.appendChild(cfg.mode === 'video' ? buildVideo(cfg) : buildCarousel(side, cfg));
    card.appendChild(buildCta(cfg));
    card.appendChild(buildEdit(side));
    root.appendChild(card);

    root.onmouseenter = function () { window.clearTimeout(timers[side]); };
    root.onmouseleave = function () { startAuto(side); };
    root.onfocusin = function () { window.clearTimeout(timers[side]); };
    root.onfocusout = function () { startAuto(side); };

    updateLayout();
    startAuto(side);
  }

  function renderCenter() {
    var video = document.getElementById('centerVideo');
    if (!video) return;
    var cfg = config.center;
    var isVideo = cfg.mode === 'video';
    video.hidden = !isVideo;
    video.innerHTML = '';
    if (isVideo) video.appendChild(buildCenterVideo(cfg));
    document.body.classList.toggle('center-video', isVideo);
  }

  function renderAll() {
    renderSide('left');
    renderSide('right');
    renderCenter();
  }

  /* --------------------------- Rotación de tarjetas --------------------------- */

  function schedule(side, delay) {
    window.clearTimeout(timers[side]);
    timers[side] = window.setTimeout(function () { autoStep(side); }, delay);
  }

  function startAuto(side) {
    window.clearTimeout(timers[side]);
    if (config[side].mode !== 'cards') return;
    schedule(side, 5200);
  }

  function autoStep(side) {
    if (config[side].mode !== 'cards') return;
    if (document.hidden) {
      schedule(side, 1500);
      return;
    }
    var state = flip[side];
    if (!state.flipped) {
      state.flipped = true;
      applyFlip(side);
      schedule(side, 5000);
      return;
    }
    state.flipped = false;
    state.index = (state.index + 1) % Math.max(1, config[side].cards.length);
    renderSide(side);
  }

  function applyFlip(side) {
    var root = railEl(side);
    var flipper = root && root.querySelector('.flip-card');
    if (!flipper) return;
    var flipped = flip[side].flipped;
    var number = flip[side].index + 1;
    var duration = parseFloat(getComputedStyle(flipper).transitionDuration) || 0;

    flipper.classList.toggle('is-flipped', flipped);

    // Red de seguridad: si el entorno desactiva las transiciones CSS
    // (reduced motion, equipos con animaciones apagadas), animamos igual.
    if (duration < 0.05 && typeof flipper.animate === 'function') {
      flipper.animate(
        [
          { transform: flipped ? 'rotateY(0deg)' : 'rotateY(180deg)' },
          { transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }
        ],
        { duration: 420, easing: 'cubic-bezier(.2, .75, .25, 1)' }
      );
    }

    flipper.setAttribute(
      'aria-label',
      flipped ? 'Ver el frente de la tarjeta ' + number : 'Ver el dorso de la tarjeta ' + number
    );
  }

  function toggleFlip(side) {
    flip[side].flipped = !flip[side].flipped;
    applyFlip(side);
    startAuto(side);
  }

  function stepCard(side, delta) {
    var total = Math.max(1, config[side].cards.length);
    flip[side].index = (flip[side].index + delta + total) % total;
    flip[side].flipped = false;
    renderSide(side);
  }

  function goToCard(side, index) {
    flip[side].index = index;
    flip[side].flipped = false;
    renderSide(side);
  }

  /* --------------------------- Videos emergentes --------------------------- */

  var popupState = { open: false, player: null, vimeoHandler: null, lastFocus: null };
  var ytApiPromise = null;

  function popupEl() { return document.getElementById('videoPopup'); }
  function popupStageEl() { return document.getElementById('videoPopupStage'); }

  function findPopupByCombo(combo) {
    for (var i = 0; i < config.popups.length; i++) {
      var item = config.popups[i];
      if (item.combo && item.combo === combo && mediaUrl(item.videoUrl)) return item;
    }
    return null;
  }

  function closePopup() {
    var overlay = popupEl();
    var stage = popupStageEl();

    if (popupState.player && typeof popupState.player.destroy === 'function') {
      try { popupState.player.destroy(); } catch (error) { /* ya destruido */ }
    }
    popupState.player = null;

    if (popupState.vimeoHandler) {
      window.removeEventListener('message', popupState.vimeoHandler);
      popupState.vimeoHandler = null;
    }

    if (stage) {
      var media = stage.querySelector('video');
      if (media) { try { media.pause(); } catch (error) { /* nada */ } }
      stage.innerHTML = '';
      stage.style.width = '';
      stage.style.aspectRatio = '';
    }

    popupState.open = false;
    document.body.classList.remove('has-video-popup');
    if (overlay) overlay.hidden = true;
    if (popupState.lastFocus && typeof popupState.lastFocus.focus === 'function') {
      try { popupState.lastFocus.focus(); } catch (error) { /* ya no está */ }
    }
    popupState.lastFocus = null;
  }

  function openPopup(item) {
    if (!item) return;
    var src = mediaUrl(item.videoUrl);
    if (!src) return;

    closePopup();

    var overlay = popupEl();
    var stage = popupStageEl();
    if (!overlay || !stage) return;

    popupState.open = true;
    document.body.classList.add('has-video-popup');
    overlay.hidden = false;
    popupState.lastFocus = document.activeElement;
    var closeButton = document.getElementById('videoPopupClose');
    if (closeButton) {
      try { closeButton.focus({ preventScroll: true }); } catch (error) { /* sin foco */ }
    }

    var yt = youtubeId(src);
    var vimeo = vimeoId(src);

    if (yt) {
      var holder = el('div');
      stage.appendChild(holder);
      loadYouTubeApi().then(function (YT) {
        if (!popupState.open) return;
        popupState.player = new YT.Player(holder, {
          videoId: yt,
          playerVars: {
            autoplay: 1,
            controls: 1,
            rel: 0,
            playsinline: 1,
            modestbranding: 1
          },
          events: {
            onReady: function (event) {
              try { event.target.playVideo(); } catch (error) { /* autoplay bloqueado */ }
            },
            onStateChange: function (event) {
              if (event.data === 0) closePopup();
            }
          }
        });
      }).catch(function () {
        ytApiPromise = null;
        toast('No se pudo cargar el video de YouTube.');
        closePopup();
      });
      return;
    }

    if (vimeo) {
      var frame = el('iframe');
      frame.src = 'https://player.vimeo.com/video/' + vimeo + '?autoplay=1&controls=1&api=1';
      frame.title = 'Video emergente';
      frame.allow = 'autoplay; fullscreen; picture-in-picture';
      frame.allowFullscreen = true;
      stage.appendChild(frame);
      attachVimeoEnd(frame);
      return;
    }

    if (isVideoFile(src)) {
      var video = el('video');
      video.src = src;
      video.autoplay = true;
      video.controls = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.addEventListener('ended', closePopup);
      video.addEventListener('error', function () {
        toast('No se pudo cargar el video.');
        closePopup();
      });
      video.addEventListener('loadedmetadata', function () {
        if (!video.videoWidth || !video.videoHeight) return;
        var ratio = video.videoWidth / video.videoHeight;
        stage.style.aspectRatio = video.videoWidth + ' / ' + video.videoHeight;
        stage.style.width = 'min(100%, calc((100vh - 72px) * ' + ratio.toFixed(4) + '))';
      });
      stage.appendChild(video);
      var started = video.play();
      if (started && started.catch) started.catch(function () { /* requiere un clic */ });
      return;
    }

    var generic = el('iframe');
    generic.src = src;
    generic.title = 'Video emergente';
    generic.allow = 'autoplay; fullscreen; picture-in-picture';
    generic.allowFullscreen = true;
    stage.appendChild(generic);
  }

  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (ytApiPromise) return ytApiPromise;
    ytApiPromise = new Promise(function (resolve, reject) {
      var previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof previous === 'function') previous();
        resolve(window.YT);
      };
      var script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = function () { reject(new Error('youtube api')); };
      document.head.appendChild(script);
    });
    return ytApiPromise;
  }

  function attachVimeoEnd(frame) {
    popupState.vimeoHandler = function (event) {
      if (!event.origin || event.origin.indexOf('vimeo.com') === -1) return;
      var data = event.data;
      if (typeof data === 'string') {
        try { data = JSON.parse(data); } catch (error) { return; }
      }
      if (data && data.event === 'ready') {
        try {
          frame.contentWindow.postMessage(JSON.stringify({ method: 'addEventListener', value: 'ended' }), '*');
        } catch (error) { /* sin postMessage */ }
        return;
      }
      if (data && (data.event === 'ended' || data.event === 'finish')) closePopup();
    };
    window.addEventListener('message', popupState.vimeoHandler);
    frame.addEventListener('load', function () {
      try {
        frame.contentWindow.postMessage(JSON.stringify({ method: 'addEventListener', value: 'ended' }), '*');
      } catch (error) { /* sin postMessage */ }
    });
  }

  function onPopupKeydown(event) {
    var target = event.target;
    var tag = target && target.tagName ? target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'select' || tag === 'textarea' || (target && target.isContentEditable)) return;

    var settings = document.getElementById('promoSettings');
    if (settings && settings.open) return;
    var qr = document.getElementById('qrDialog');
    if (qr && qr.open) return;

    if (popupState.open) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closePopup();
        return;
      }

      var nextCombo = comboFromEvent(event);
      if (nextCombo) {
        var nextItem = findPopupByCombo(nextCombo);
        event.stopPropagation();
        if (nextItem) {
          event.preventDefault();
          openPopup(nextItem);
        }
        return;
      }

      var overlay = popupEl();
      var activating = overlay && target && overlay.contains(target) &&
        (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar');
      if (!activating) event.stopPropagation();
      return;
    }

    var combo = comboFromEvent(event);
    if (!combo) return;
    var item = findPopupByCombo(combo);
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    openPopup(item);
  }

  /* ------------------------------- Firebase ------------------------------- */

  function ensureFirebase() {
    if (fbPromise) return fbPromise;

    fbPromise = Promise.all([
      import(CDN + 'firebase-app.js'),
      import(CDN + 'firebase-firestore.js')
    ]).then(function (modules) {
      var appModule = modules[0];
      var firestore = modules[1];
      var app = appModule.getApps().length
        ? appModule.getApp()
        : appModule.initializeApp(window.EVENTO7_FIREBASE);
      fbContext = {
        app: app,
        db: firestore.getFirestore(app),
        firestore: firestore
      };
      return fbContext;
    }).catch(function (error) {
      fbPromise = null;
      throw error;
    });

    return fbPromise;
  }

  function setCloudState(state, detail) {
    cloudState = state;
    var node = document.getElementById('cloudState');
    if (!node) return;
    node.dataset.state = state;
    if (state === 'ready') {
      node.textContent = 'Nube conectada: al publicar, el cambio se ve en todos los dispositivos.';
    } else if (state === 'error') {
      node.textContent = 'No se pudo conectar con la nube: los cambios quedan solo en este equipo.';
      if (detail) console.warn('evento7: nube no disponible', detail);
    } else if (state === 'local') {
      node.textContent = 'Sin nube: los cambios se guardan solo en este equipo.';
    } else {
      node.textContent = 'Conectando con la nube…';
    }
  }

  function connectCloud() {
    if (!window.EVENTO7_FIREBASE) {
      setCloudState('local');
      return;
    }
    setCloudState('connecting');

    ensureFirebase().then(function (context) {
      SIDES.forEach(function (side) {
        context.firestore.onSnapshot(
          context.firestore.doc(context.db, 'sides', side),
          function (snapshot) {
            if (!snapshot.exists()) {
              setCloudState('ready');
              return;
            }
            var data = snapshot.data();
            config[side] = normalize(data, DEFAULTS[side]);
            // El centro viaja en el documento del costado izquierdo para no
            // tocar las reglas de Firestore ya publicadas.
            if (side === 'left') config.center = normalizeCenter(data.center, DEFAULTS.center);
            if (side === 'left') config.popups = normalizePopups(data.popups, DEFAULTS.popups);
            saveLocalQuiet(config);
            renderSide(side);
            if (side === 'left') renderCenter();
            setCloudState('ready');
          },
          function (error) {
            console.warn('evento7: no se pudo leer el costado', side, error);
            setCloudState('error', error);
          }
        );
      });
    }).catch(function (error) {
      setCloudState('error', error);
    });
  }

  function serializeSide(side) {
    return {
      mode: side.mode,
      brand: side.brand || '',
      title: side.title || '',
      tagline: side.tagline || '',
      link: side.link || '',
      linkLabel: side.linkLabel || '',
      videoUrl: side.videoUrl || '',
      cards: (side.cards || []).slice(0, MAX_CARDS).map(function (card) {
        return {
          image: card.image || '',
          imageBack: card.imageBack || '',
          title: card.title || '',
          text: card.text || '',
          link: card.link || ''
        };
      })
    };
  }

  function serializeCenter(center) {
    return {
      mode: center && center.mode === 'video' ? 'video' : 'games',
      videoUrl: (center && center.videoUrl) || ''
    };
  }

  function serializePopups(popups) {
    return (popups || []).slice(0, MAX_POPUPS).map(function (item) {
      return {
        combo: item && item.combo ? item.combo : '',
        videoUrl: item && item.videoUrl ? item.videoUrl : ''
      };
    });
  }

  function pushCloud(sides, code) {
    return ensureFirebase().then(function (context) {
      var firestore = context.firestore;
      var batch = firestore.writeBatch(context.db);
      SIDES.forEach(function (side) {
        var payload = serializeSide(sides[side]);
        // El centro y los emergentes se guardan junto al costado izquierdo:
        // las reglas actuales sólo permiten escribir los documentos left y right.
        if (side === 'left') {
          payload.center = serializeCenter(sides.center);
          payload.popups = serializePopups(sides.popups);
        }
        batch.set(firestore.doc(context.db, 'sides', side), payload);
      });
      // El guardián prueba que quien escribe conoce el código, y su timestamp
      // demuestra que la escritura es de este mismo commit (no un replay).
      batch.set(firestore.doc(context.db, 'guards', 'edicion'), {
        proof: code,
        at: firestore.serverTimestamp()
      });
      return batch.commit();
    });
  }

  /* ------------------------------- Ajustes ------------------------------- */

  function draftSide() {
    return draft ? draft[activeSide] : null;
  }

  function openSettings(side) {
    var dialog = document.getElementById('promoSettings');
    if (!dialog) return;
    activeSide = side === 'left' || side === 'right' || side === 'center' || side === 'popups' ? side : 'left';
    draft = {
      left: clone(config.left),
      right: clone(config.right),
      center: clone(config.center),
      popups: clone(config.popups)
    };
    document.getElementById('fCode').value = readCode();
    document.getElementById('saveState').textContent = '';
    syncForm();
    if (cloudState === 'error') setCloudState('error');
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }

  function closeSettings() {
    var dialog = document.getElementById('promoSettings');
    if (!dialog) return;
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  var MODE_OPTIONS = {
    side: [
      ['cards', 'Tarjetas que giran'],
      ['video', 'Video'],
      ['off', 'Ocultar este costado']
    ],
    center: [
      ['games', 'Juegos'],
      ['video', 'Video']
    ]
  };

  function fillModeOptions(kind, value) {
    var select = document.getElementById('fMode');
    if (!select) return;
    var list = MODE_OPTIONS[kind];
    select.innerHTML = '';
    list.forEach(function (pair) {
      var option = document.createElement('option');
      option.value = pair[0];
      option.textContent = pair[1];
      select.appendChild(option);
    });
    select.value = value;
    if (!select.value) select.value = list[0][0];
  }

  function syncForm() {
    var isPopups = activeSide === 'popups';
    var isCenter = activeSide === 'center';

    var tabs = document.querySelectorAll('[data-side-tab]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].setAttribute('aria-pressed', String(tabs[i].dataset.sideTab === activeSide));
    }

    document.getElementById('fieldGrid').hidden = isPopups;
    document.getElementById('popupFields').hidden = !isPopups;

    if (isPopups) {
      document.getElementById('videoFields').hidden = true;
      document.getElementById('cardFields').hidden = true;
      document.getElementById('resetSide').textContent = 'Restablecer los emergentes';
      renderPopupsEditor();
      return;
    }

    var side = draftSide();
    if (!side) return;

    fillModeOptions(isCenter ? 'center' : 'side', side.mode);

    var sideOnly = document.querySelectorAll('[data-side-only]');
    for (var j = 0; j < sideOnly.length; j++) sideOnly[j].hidden = isCenter;

    if (!isCenter) {
      document.getElementById('fBrand').value = side.brand || '';
      document.getElementById('fTitle').value = side.title || '';
      document.getElementById('fTagline').value = side.tagline || '';
      document.getElementById('fLink').value = side.link || '';
      document.getElementById('fLinkLabel').value = side.linkLabel || '';
    }
    document.getElementById('fVideoUrl').value = side.videoUrl || '';

    document.getElementById('videoFields').hidden = side.mode !== 'video';
    document.getElementById('cardFields').hidden = isCenter || side.mode !== 'cards';
    document.getElementById('resetSide').textContent = isCenter ? 'Restablecer el centro' : 'Restablecer este costado';

    if (!isCenter) renderCardsEditor();
  }

  function readScalars() {
    if (activeSide === 'popups') return;
    var side = draftSide();
    if (!side) return;
    side.mode = document.getElementById('fMode').value;
    side.videoUrl = document.getElementById('fVideoUrl').value.trim();
    if (activeSide === 'center') return;
    side.brand = document.getElementById('fBrand').value.trim();
    side.title = document.getElementById('fTitle').value.trim();
    side.tagline = document.getElementById('fTagline').value.trim();
    side.link = document.getElementById('fLink').value.trim();
    side.linkLabel = document.getElementById('fLinkLabel').value.trim();
  }

  function switchSide(next) {
    if (next !== 'left' && next !== 'right' && next !== 'center' && next !== 'popups') return;
    readScalars();
    activeSide = next;
    syncForm();
  }

  function renderCardsEditor() {
    var side = draftSide();
    var editor = document.getElementById('cardsEditor');
    if (!side || !editor) return;
    editor.innerHTML = '';

    if (!side.cards.length) {
      editor.appendChild(el('p', 'settings-note', 'Sin tarjetas. Agregá al menos una.'));
    }

    side.cards.forEach(function (card, index) {
      editor.appendChild(buildCardEditor(card, index));
    });

    document.getElementById('cardCount').textContent =
      side.cards.length + ' de ' + MAX_CARDS + ' · ~' + Math.round(JSON.stringify(serializeSide(side)).length / 1024) + ' KB';
    document.getElementById('addCard').disabled = side.cards.length >= MAX_CARDS;
  }

  function renderPopupsEditor() {
    var editor = document.getElementById('popupEditor');
    if (!editor || !draft) return;
    editor.innerHTML = '';

    for (var i = 0; i < MAX_POPUPS; i++) {
      if (!draft.popups[i]) draft.popups[i] = { combo: '', videoUrl: '' };
      editor.appendChild(buildPopupEditor(draft.popups[i], i));
    }
  }

  function buildPopupEditor(item, index) {
    var wrap = el('div', 'popup-edit');

    var comboLabel = el('label', 'field');
    comboLabel.appendChild(el('span', '', 'Combinación ' + (index + 1)));
    var comboInput = el('input', 'combo-input');
    comboInput.type = 'text';
    comboInput.readOnly = true;
    comboInput.placeholder = 'Clic y presioná las teclas';
    comboInput.value = item.combo || '';
    comboInput.title = 'Hacé clic y presioná la combinación (con Ctrl, Alt o Shift).';
    comboInput.addEventListener('keydown', function (event) {
      if (event.key === 'Tab') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape' || event.key === 'Backspace' || event.key === 'Delete') {
        item.combo = '';
        comboInput.value = '';
        return;
      }
      var combo = comboFromEvent(event);
      if (!combo) {
        toast('La combinación necesita Ctrl, Alt o Shift + una letra o número.');
        return;
      }
      item.combo = combo;
      comboInput.value = combo;
    });
    comboLabel.appendChild(comboInput);
    wrap.appendChild(comboLabel);

    var clear = el('button', 'card-remove small popup-edit-clear', 'Borrar');
    clear.type = 'button';
    clear.addEventListener('click', function () {
      item.combo = '';
      item.videoUrl = '';
      renderPopupsEditor();
    });
    wrap.appendChild(clear);

    var urlLabel = el('label', 'field popup-edit-url');
    urlLabel.appendChild(el('span', '', 'URL del video ' + (index + 1)));
    var urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.placeholder = 'https://www.youtube.com/watch?v=... o https://.../video.mp4';
    urlInput.value = item.videoUrl || '';
    urlInput.addEventListener('input', function () { item.videoUrl = urlInput.value.trim(); });
    urlLabel.appendChild(urlInput);
    wrap.appendChild(urlLabel);

    return wrap;
  }

  function buildCardEditor(card, index) {
    var wrap = el('div', 'card-edit');

    var faces = el('div', 'card-edit-faces');
    faces.appendChild(buildFaceEditor(card, 'image', 'Frente'));
    faces.appendChild(buildFaceEditor(card, 'imageBack', 'Dorso'));

    var body = el('div', 'card-edit-body');
    body.appendChild(field('Título', textInput(card.title, 60, function (value) { card.title = value; })));
    body.appendChild(field('Texto', textInput(card.text, 220, function (value) { card.text = value; }, true)));
    body.appendChild(field('Link (opcional)', textInput(card.link, 400, function (value) { card.link = value; }, false, 'url')));

    var remove = el('button', 'card-remove', 'Quitar tarjeta');
    remove.type = 'button';
    remove.addEventListener('click', function () {
      sideFromDraft().cards.splice(index, 1);
      renderCardsEditor();
    });
    body.appendChild(remove);

    wrap.appendChild(faces);
    wrap.appendChild(body);
    return wrap;
  }

  function buildFaceEditor(card, key, labelText) {
    var face = el('div', 'card-face');
    face.appendChild(el('span', 'card-face-label', labelText));

    var media = el('div', 'card-edit-media');
    var value = card[key];
    var preview = imageSrc(value);
    if (preview) {
      var img = el('img');
      img.src = preview;
      img.alt = '';
      media.appendChild(img);
    } else {
      media.appendChild(el('div', 'card-edit-empty', initials(card.title)));
    }

    var actions = el('div', 'card-face-actions');
    var fileLabel = el('label', 'btn light small', 'Subir foto');
    var fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.hidden = true;
    fileInput.addEventListener('change', function () {
      handleImage(fileInput.files && fileInput.files[0], card, key);
    });
    fileLabel.appendChild(fileInput);
    actions.appendChild(fileLabel);

    if (value) {
      var removeImage = el('button', 'card-remove small', 'Quitar');
      removeImage.type = 'button';
      removeImage.addEventListener('click', function () {
        card[key] = '';
        renderCardsEditor();
      });
      actions.appendChild(removeImage);
    }
    media.appendChild(actions);

    var imageUrl = el('input', 'input small');
    imageUrl.type = 'url';
    imageUrl.placeholder = key === 'imageBack' ? 'o URL del dorso' : 'o URL del frente';
    imageUrl.value = value && value.indexOf('data:') !== 0 ? value : '';
    imageUrl.addEventListener('change', function () {
      card[key] = imageUrl.value.trim();
      renderCardsEditor();
    });
    media.appendChild(imageUrl);

    face.appendChild(media);
    return face;
  }

  function sideFromDraft() {
    return draft[activeSide];
  }

  function textInput(value, maxLength, onChange, multiline, type) {
    var input = document.createElement(multiline ? 'textarea' : 'input');
    if (!multiline) input.type = type || 'text';
    if (multiline) input.rows = 2;
    input.maxLength = maxLength;
    input.value = value || '';
    input.addEventListener('input', function () { onChange(input.value); });
    return input;
  }

  function field(label, input) {
    var wrap = el('label', 'card-field');
    wrap.appendChild(el('span', '', label));
    wrap.appendChild(input);
    return wrap;
  }

  // Relación de aspecto real del costado que se está editando.
  // Se limita para no recortar de más con los tamaños extremos.
  function railAspect() {
    var root = railEl(activeSide);
    if (root && root.offsetWidth > 0 && root.offsetHeight > 0) {
      var ratio = root.offsetWidth / root.offsetHeight;
      return Math.min(0.8, Math.max(0.4, ratio));
    }
    return 3 / 4;
  }

  function handleImage(file, card, key) {
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      toast('El archivo no es una imagen.');
      return;
    }
    var field = key === 'imageBack' ? 'imageBack' : 'image';
    var aspect = railAspect();
    toast('Procesando imagen…');
    compressImage(file, aspect).then(function (dataUrl) {
      if (!dataUrl) throw new Error('sin resultado');
      card[field] = dataUrl;
      renderCardsEditor();
      toast('Imagen lista (' + Math.round((dataUrl.length * 0.75) / 1024) + ' KB).');
    }).catch(function () {
      toast('No se pudo procesar la imagen.');
    });
  }

  function compressImage(file, aspect) {
    return new Promise(function (resolve, reject) {
      var objectUrl = URL.createObjectURL(file);
      var image = new Image();
      image.onload = function () {
        URL.revokeObjectURL(objectUrl);
        var attempts = [
          { max: 900, quality: 0.72 },
          { max: 900, quality: 0.64 },
          { max: 820, quality: 0.66 },
          { max: 740, quality: 0.6 },
          { max: 660, quality: 0.54 },
          { max: 560, quality: 0.48 },
          { max: 460, quality: 0.44 }
        ];
        var last = '';
        for (var i = 0; i < attempts.length; i++) {
          last = drawToJpeg(image, attempts[i].max, attempts[i].quality, aspect);
          if (last && last.length <= MAX_IMAGE_CHARS) {
            resolve(last);
            return;
          }
        }
        resolve(last);
      };
      image.onerror = function () {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('imagen inválida'));
      };
      image.src = objectUrl;
    });
  }

  function drawToJpeg(image, maxSize, quality, aspect) {
    var width = image.naturalWidth || image.width;
    var height = image.naturalHeight || image.height;
    if (!width || !height) return '';

    var ratio = aspect && isFinite(aspect) && aspect > 0 ? aspect : width / height;
    var srcRatio = width / height;
    var sw, sh, sx, sy;
    if (srcRatio > ratio) {
      sh = height;
      sw = height * ratio;
      sx = (width - sw) / 2;
      sy = 0;
    } else {
      sw = width;
      sh = width / ratio;
      sx = 0;
      sy = (height - sh) / 2;
    }

    var outW = ratio >= 1 ? maxSize : maxSize * ratio;
    var outH = ratio >= 1 ? maxSize / ratio : maxSize;
    outW = Math.max(1, Math.min(Math.round(outW), Math.round(sw)));
    outH = Math.max(1, Math.min(Math.round(outH), Math.round(sh)));

    var canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    var context = canvas.getContext('2d');
    if (!context) return '';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, outW, outH);
    context.drawImage(image, sx, sy, sw, sh, 0, 0, outW, outH);
    try {
      return canvas.toDataURL('image/jpeg', quality);
    } catch (error) {
      return '';
    }
  }

  function validateSide(side) {
    if (side.link && !safeUrl(side.link)) return 'El link del botón no parece una URL válida.';
    if (side.mode === 'video' && !mediaUrl(side.videoUrl)) return 'Pegá una URL de video válida.';
    if (side.mode === 'cards' && !side.cards.length) return 'Agregá al menos una tarjeta.';
    for (var i = 0; i < (side.cards || []).length; i++) {
      var card = side.cards[i];
      if (card.link && !safeUrl(card.link)) return 'El link de la tarjeta ' + (i + 1) + ' no es válido.';
    }
    var size = JSON.stringify(serializeSide(side)).length;
    if (size > MAX_SIDE_CHARS) {
      return 'Las fotos ocupan ~' + Math.round(size / 1024) + ' KB y el máximo es ~' +
        Math.round(MAX_SIDE_CHARS / 1024) + ' KB. Quitá o achicá alguna.';
    }
    return '';
  }

  function validateCenter(center) {
    if (!center) return 'No se pudo leer la configuración del centro.';
    if (center.mode === 'video' && !mediaUrl(center.videoUrl)) {
      return 'Centro: pegá una URL de video válida.';
    }
    return '';
  }

  function validatePopups(popups) {
    var seen = {};
    for (var i = 0; i < (popups || []).length; i++) {
      var item = popups[i] || {};
      var combo = (item.combo || '').trim();
      var url = (item.videoUrl || '').trim();
      if (!combo && !url) continue;
      var number = i + 1;
      if (!combo) return 'Emergente ' + number + ': definí una combinación de teclas.';
      if (!url) return 'Emergente ' + number + ': pegá la URL del video.';
      if (!mediaUrl(url)) return 'Emergente ' + number + ': la URL del video no es válida.';
      if (seen[combo]) return 'La combinación ' + combo + ' está repetida.';
      seen[combo] = true;
    }
    return '';
  }

  function setSaveState(message, state) {
    var node = document.getElementById('saveState');
    if (!node) return;
    node.textContent = message;
    node.dataset.state = state || '';
  }

  function setSaving(saving) {
    var button = document.getElementById('saveSettings');
    if (!button) return;
    button.disabled = saving;
    button.textContent = saving ? 'Publicando…' : 'Guardar y publicar';
  }

  function publish() {
    if (!draft) return;
    readScalars();

    var error = '';
    SIDES.some(function (side) {
      var problem = validateSide(draft[side]);
      if (!problem) return false;
      error = (side === 'left' ? 'Costado izquierdo: ' : 'Costado derecho: ') + problem;
      return true;
    });
    if (!error) error = validateCenter(draft.center);
    if (!error) error = validatePopups(draft.popups);
    if (error) {
      setSaveState(error, 'error');
      toast(error);
      return;
    }

    var code = document.getElementById('fCode').value.trim();
    setSaving(true);
    setSaveState('');

    if (!code) {
      config = clone(draft);
      saveLocal(config);
      renderAll();
      setSaving(false);
      setSaveState('Guardado en este equipo. Para publicarlo en todos lados, ingresá el código de edición.', 'warn');
      toast('Guardado local. Falta el código para publicar.');
      return;
    }

    pushCloud(draft, code).then(function () {
      rememberCode(code);
      config = clone(draft);
      saveLocal(config);
      renderAll();
      setSaving(false);
      setCloudState('ready');
      setSaveState('Publicado ✓ Se ve en todos los dispositivos.', 'ok');
      toast('Publicado para todos los dispositivos.');
    }).catch(function (failure) {
      setSaving(false);
      var message = 'No se pudo publicar. Revisá el código de edición y la conexión.';
      if (failure && /permission|insufficient/i.test(String(failure.message || failure.code || ''))) {
        message = 'El código de edición no es correcto.';
      }
      setSaveState(message, 'error');
      toast(message);
    });
  }

  function resetSide() {
    if (!draft) return;
    if (activeSide === 'popups') {
      draft.popups = clone(DEFAULTS.popups);
      syncForm();
      setSaveState('Emergentes restablecidos. Guardá para aplicarlo.', 'warn');
      return;
    }
    draft[activeSide] = clone(DEFAULTS[activeSide]);
    syncForm();
    setSaveState(
      activeSide === 'center' ? 'Centro restablecido. Guardá para aplicarlo.' : 'Costado restablecido. Guardá para aplicarlo.',
      'warn'
    );
  }

  /* --------------------------------- Init --------------------------------- */

  function wire() {
    var dialog = document.getElementById('promoSettings');
    var form = document.getElementById('sideForm');

    document.getElementById('openSettings').addEventListener('click', function () { openSettings('left'); });
    document.getElementById('closeSettings').addEventListener('click', closeSettings);
    document.getElementById('closeSettings2').addEventListener('click', closeSettings);

    var popup = document.getElementById('videoPopup');
    var popupClose = document.getElementById('videoPopupClose');
    if (popup && popupClose) {
      popupClose.addEventListener('click', closePopup);
      popup.addEventListener('click', function (event) {
        if (event.target === popup) closePopup();
      });
      document.addEventListener('keydown', onPopupKeydown, true);
    }

    var tabs = document.querySelectorAll('[data-side-tab]');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener('click', function () { switchSide(this.dataset.sideTab); });
    }

    document.getElementById('fMode').addEventListener('change', function () {
      var side = draftSide();
      if (!side) return;
      side.mode = this.value;
      document.getElementById('videoFields').hidden = side.mode !== 'video';
      document.getElementById('cardFields').hidden = activeSide === 'center' || side.mode !== 'cards';
    });

    document.getElementById('addCard').addEventListener('click', function () {
      var side = draftSide();
      if (!side || side.cards.length >= MAX_CARDS) return;
      side.cards.push({ image: '', imageBack: '', title: '', text: '', link: side.link || '' });
      renderCardsEditor();
    });

    document.getElementById('resetSide').addEventListener('click', resetSide);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      publish();
    });

    if (dialog) {
      dialog.addEventListener('close', function () { draft = null; });
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      SIDES.forEach(function (side) { startAuto(side); });
    });
  }

  function init() {
    var local = readLocal();
    if (local) config = local;
    renderAll();
    wire();
    connectCloud();
  }

  init();
})();
