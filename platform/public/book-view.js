(function (global) {
  var keyHandler = null;
  var fullscreenActive = false;
  var fullscreenRoot = null;
  var lastRender = null;
  var nativeSyncBound = false;
  var swipeState = null;
  var suppressClick = false;
  var soundOn = true;
  var audioCtx = null;
  var lastBoomKey = null;
  var lastPageSparkle = false;

  function tokensForPage(tokens, pageNum) {
    return (tokens || []).filter(function (token) {
      return Number(token.page_num) === Number(pageNum);
    });
  }

  function flagKey(pageNum, wordIndex) {
    return String(pageNum) + ":" + String(wordIndex);
  }

  function activeFlagMap(flags) {
    var map = {};
    (flags || []).forEach(function (flag) {
      if (flag.state === "needs_work") {
        map[flagKey(flag.page_num, flag.word_index)] = flag;
      }
    });
    return map;
  }

  function starMap(stars) {
    var map = {};
    (stars || []).forEach(function (star) {
      map[flagKey(star.page_num, star.word_index)] = star;
    });
    return map;
  }

  function isSightWordMode(payload, mode) {
    return mode !== "admin" && payload && payload.track && payload.track.mode === "sight_word";
  }

  function prefersReducedMotion() {
    try {
      return Boolean(global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch (err) {
      return false;
    }
  }

  function classNames(el) {
    return String((el && el.className) || "").split(/\s+/).filter(Boolean);
  }

  function hasClass(el, name) {
    if (!el) return false;
    if (el.classList && typeof el.classList.contains === "function") {
      return el.classList.contains(name);
    }
    return classNames(el).indexOf(name) !== -1;
  }

  function addClass(el, name) {
    if (!el || hasClass(el, name)) return;
    if (el.classList && typeof el.classList.add === "function") {
      el.classList.add(name);
      return;
    }
    el.className = classNames(el).concat([name]).join(" ");
  }

  function removeClass(el, name) {
    if (!el) return;
    if (el.classList && typeof el.classList.remove === "function") {
      el.classList.remove(name);
      return;
    }
    el.className = classNames(el).filter(function (part) {
      return part !== name;
    }).join(" ");
  }

  function bodyEl() {
    return global.document && document.body ? document.body : null;
  }

  function closestCard(el) {
    var node = el;
    while (node) {
      if (hasClass(node, "book-card")) return node;
      node = node.parentNode;
    }
    return null;
  }

  function nativeFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }

  function requestNativeFullscreen(el) {
    if (!el) return;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (typeof req !== "function") return;
    try {
      var result = req.call(el);
      if (result && typeof result.catch === "function") {
        result.catch(function () {});
      }
    } catch (err) {
      // iPad Safari and some embedded browsers reject native fullscreen.
    }
  }

  function exitNativeFullscreen() {
    if (!nativeFullscreenElement()) return;
    var exit = document.exitFullscreen || document.webkitExitFullscreen;
    if (typeof exit !== "function") return;
    try {
      var result = exit.call(document);
      if (result && typeof result.catch === "function") {
        result.catch(function () {});
      }
    } catch (err) {
      // Ignore unsupported or already-exited native fullscreen.
    }
  }

  function applyFullscreenChrome(on) {
    var body = bodyEl();
    if (on) {
      addClass(body, "book-fullscreen-mode");
      addClass(fullscreenRoot, "book-fullscreen");
      addClass(closestCard(fullscreenRoot), "book-fullscreen");
    } else {
      removeClass(body, "book-fullscreen-mode");
      removeClass(fullscreenRoot, "book-fullscreen");
      removeClass(closestCard(fullscreenRoot), "book-fullscreen");
    }
  }

  function bindNativeSync() {
    if (nativeSyncBound || !document.addEventListener) return;
    nativeSyncBound = true;
    function onNativeChange() {
      if (fullscreenActive && !nativeFullscreenElement()) {
        exitFullscreen({ skipNative: true });
      }
    }
    document.addEventListener("fullscreenchange", onNativeChange);
    document.addEventListener("webkitfullscreenchange", onNativeChange);
  }

  function enterFullscreen(root) {
    fullscreenRoot = root || fullscreenRoot || (lastRender && lastRender.root) || null;
    fullscreenActive = true;
    applyFullscreenChrome(true);
    bindNativeSync();
    requestNativeFullscreen(fullscreenRoot);
    if (lastRender) renderPage(lastRender);
  }

  function exitFullscreen(options) {
    var opts = options || {};
    var wasActive = fullscreenActive;
    fullscreenActive = false;
    applyFullscreenChrome(false);
    if (!opts.skipNative) exitNativeFullscreen();
    fullscreenRoot = null;
    if (wasActive && lastRender && !opts.skipRender) renderPage(lastRender);
  }

  function unmount() {
    lastRender = null;
    lastBoomKey = null;
    lastPageSparkle = false;
    exitFullscreen({ skipRender: true });
    bindPageKeys(null);
  }

  function isFullscreen() {
    return fullscreenActive;
  }

  function isSoundOn() {
    return soundOn;
  }

  function setSoundOn(on) {
    soundOn = Boolean(on);
  }

  function playBoomSound() {
    if (!soundOn) return;
    try {
      var Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended" && typeof audioCtx.resume === "function") {
        audioCtx.resume();
      }
      var now = audioCtx.currentTime || 0;
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(180, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.22);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.34);
    } catch (err) {
      // Audio is optional; keep reading even if Web Audio is blocked.
    }
  }

  function renderShelf(listEl, books, onOpen) {
    listEl.innerHTML = "";
    (books || []).forEach(function (book) {
      var item = document.createElement("li");
      var button = document.createElement("button");
      button.type = "button";
      button.className = "book-open";
      button.setAttribute("data-book-id", book.id);
      var title = document.createElement("strong");
      title.textContent = "Book " + book.number + ": " + book.title;
      var meta = document.createElement("div");
      meta.className = "muted";
      meta.textContent = book.status === "published" ? "Published · Open book" : (book.status || "Open book");
      button.appendChild(title);
      button.appendChild(meta);
      button.addEventListener("click", function () {
        onOpen(book);
      });
      item.appendChild(button);
      listEl.appendChild(item);
    });
  }

  function isTypingTarget(target) {
    if (!target) return false;
    var tag = String(target.tagName || "").toLowerCase();
    return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
  }

  function bindPageKeys(handlers) {
    if (keyHandler) {
      document.removeEventListener("keydown", keyHandler);
      keyHandler = null;
    }
    if (!handlers) return;
    keyHandler = function (event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isTypingTarget(event.target)) return;
      if (event.key === "Escape" && fullscreenActive) {
        event.preventDefault();
        exitFullscreen();
        return;
      }
      if (event.key === "ArrowLeft" && typeof handlers.onPrev === "function" && handlers.canPrev) {
        event.preventDefault();
        handlers.onPrev();
      } else if (event.key === "ArrowRight" && typeof handlers.onNext === "function" && handlers.canNext) {
        event.preventDefault();
        handlers.onNext();
      }
    };
    document.addEventListener("keydown", keyHandler);
  }

  function bindSwipe(spread, options, pageIndex, pageCount) {
    if (!spread || !spread.addEventListener) return;
    function point(event) {
      if (event.changedTouches && event.changedTouches[0]) return event.changedTouches[0];
      if (event.touches && event.touches[0]) return event.touches[0];
      return event;
    }
    function onStart(event) {
      var p = point(event);
      swipeState = {
        x: p.clientX,
        y: p.clientY,
        moved: false
      };
    }
    function onMove(event) {
      if (!swipeState) return;
      var p = point(event);
      if (Math.abs(p.clientX - swipeState.x) > 12 || Math.abs(p.clientY - swipeState.y) > 12) {
        swipeState.moved = true;
      }
    }
    function onEnd(event) {
      if (!swipeState) return;
      var p = point(event);
      var dx = p.clientX - swipeState.x;
      var dy = p.clientY - swipeState.y;
      var swiped = Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2;
      swipeState = null;
      if (!swiped) return;
      suppressClick = true;
      if (event.preventDefault) event.preventDefault();
      if (dx < 0 && pageIndex < pageCount - 1 && typeof options.onNext === "function") {
        options.onNext();
      } else if (dx > 0 && pageIndex > 0 && typeof options.onPrev === "function") {
        options.onPrev();
      }
    }
    spread.addEventListener("pointerdown", onStart);
    spread.addEventListener("pointermove", onMove);
    spread.addEventListener("pointerup", onEnd);
    spread.addEventListener("touchstart", onStart);
    spread.addEventListener("touchmove", onMove);
    spread.addEventListener("touchend", onEnd);
    spread.addEventListener("click", function (event) {
      if (!suppressClick) return;
      suppressClick = false;
      if (event.preventDefault) event.preventDefault();
      if (event.stopPropagation) event.stopPropagation();
    }, true);
  }

  function sightCounts(payload) {
    var tokens = payload.tokens || [];
    var stars = starMap(payload.stars || []);
    var total = 0;
    var earned = 0;
    tokens.forEach(function (token) {
      if (token.kind === "word" && Number(token.is_sight_target) === 1) {
        total += 1;
        if (stars[flagKey(token.page_num, token.word_index)]) earned += 1;
      }
    });
    return { earned: earned, total: total };
  }

  function renderToolbar(options, sightMode) {
    var bar = document.createElement("div");
    bar.className = "book-toolbar";

    if (sightMode) {
      var counts = sightCounts(options.payload || {});
      var counter = document.createElement("p");
      counter.className = "star-counter";
      counter.setAttribute("aria-live", "polite");
      counter.textContent = "★ " + counts.earned + " / " + counts.total;
      bar.appendChild(counter);

      var sound = document.createElement("button");
      sound.type = "button";
      sound.className = "btn sound-toggle";
      sound.setAttribute("aria-pressed", soundOn ? "true" : "false");
      sound.setAttribute("aria-label", soundOn ? "Sound On" : "Sound Off");
      var soundIcon = document.createElement("span");
      soundIcon.className = "sound-icon";
      soundIcon.setAttribute("aria-hidden", "true");
      soundIcon.textContent = soundOn ? "🔊" : "🔇";
      var soundLabel = document.createElement("span");
      soundLabel.className = "sound-label";
      soundLabel.textContent = soundOn ? "Sound On" : "Sound Off";
      sound.appendChild(soundIcon);
      sound.appendChild(document.createTextNode(" "));
      sound.appendChild(soundLabel);
      sound.addEventListener("click", function () {
        soundOn = !soundOn;
        if (typeof options.onToggleSound === "function") options.onToggleSound(soundOn);
        if (lastRender) renderPage(lastRender);
      });
      bar.appendChild(sound);
    }

    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "btn fullscreen-toggle";
    toggle.setAttribute("aria-pressed", fullscreenActive ? "true" : "false");
    toggle.setAttribute("aria-label", fullscreenActive ? "Exit Full Screen" : "Full Screen");
    var icon = document.createElement("span");
    icon.className = "fullscreen-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = fullscreenActive ? "↙" : "⛶";
    var label = document.createElement("span");
    label.className = "fullscreen-label";
    label.textContent = fullscreenActive ? "Exit Full Screen" : "Full Screen";
    toggle.appendChild(icon);
    toggle.appendChild(document.createTextNode(" "));
    toggle.appendChild(label);
    toggle.addEventListener("click", function () {
      if (fullscreenActive) exitFullscreen();
      else enterFullscreen(lastRender && lastRender.root);
    });
    bar.appendChild(toggle);
    return bar;
  }

  function appendBurst(parent) {
    if (prefersReducedMotion()) return;
    var burst = document.createElement("span");
    burst.className = "word-boom-burst";
    burst.setAttribute("aria-hidden", "true");
    for (var i = 0; i < 8; i += 1) {
      var particle = document.createElement("span");
      particle.className = "word-boom-particle word-boom-particle-" + i;
      particle.textContent = i % 2 === 0 ? "★" : "✦";
      burst.appendChild(particle);
    }
    parent.appendChild(burst);
  }

  function renderSightWordToken(token, popped, options) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "token token-word token-boom" + (popped ? " token-boom-popped" : "");
    if (lastBoomKey === flagKey(token.page_num, token.word_index) && !prefersReducedMotion()) {
      btn.className += " token-boom-bursting";
    }
    btn.setAttribute("data-page-num", String(token.page_num));
    btn.setAttribute("data-word-index", String(token.word_index));
    btn.setAttribute("aria-pressed", popped ? "true" : "false");
    btn.setAttribute(
      "aria-label",
      popped
        ? token.token + ", star earned"
        : token.token + ", sight word, tap to pop"
    );
    var badge = document.createElement("span");
    badge.className = "token-star";
    badge.setAttribute("aria-hidden", "true");
    badge.textContent = popped ? "★" : "☆";
    var word = document.createElement("span");
    word.className = "token-text";
    word.textContent = token.token;
    btn.appendChild(badge);
    btn.appendChild(word);
    if (lastBoomKey === flagKey(token.page_num, token.word_index)) {
      appendBurst(btn);
    }
    btn.addEventListener("click", function () {
      lastBoomKey = flagKey(token.page_num, token.word_index);
      playBoomSound();
      if (typeof options.onBoom === "function") {
        options.onBoom(token, Boolean(popped));
      }
    });
    return btn;
  }

  function renderPage(options) {
    lastRender = options;
    var root = options.root;
    var payload = options.payload;
    var pageIndex = options.pageIndex;
    var mode = options.mode === "admin" ? "admin" : "reader";
    var flags = options.flags || [];
    var pages = payload.pages || [];
    var page = pages[pageIndex];
    var sightMode = isSightWordMode(payload, mode);
    if (fullscreenActive) {
      fullscreenRoot = root;
      applyFullscreenChrome(true);
    }
    root.innerHTML = "";
    if (!page) {
      root.appendChild(renderToolbar(options, sightMode));
      var empty = document.createElement("p");
      empty.className = "status";
      empty.textContent = "This book has no pages yet.";
      root.appendChild(empty);
      bindPageKeys({ canPrev: false, canNext: false });
      return;
    }

    root.appendChild(renderToolbar(options, sightMode));

    var heading = document.createElement("h2");
    heading.textContent = payload.book.title;
    root.appendChild(heading);

    var pageLabel = document.createElement("p");
    pageLabel.className = "page-label";
    pageLabel.textContent = "Page " + (pageIndex + 1) + " of " + pages.length;
    root.appendChild(pageLabel);

    var counts = sightCounts(payload);
    if (sightMode && counts.total > 0 && counts.earned >= counts.total) {
      var unlock = document.createElement("div");
      unlock.className = "star-unlock";
      unlock.setAttribute("role", "status");
      var unlockTitle = document.createElement("strong");
      unlockTitle.textContent = "★ Star Unlock";
      var unlockText = document.createElement("p");
      unlockText.textContent = "You earned " + counts.earned + " stars. Every sight word in this book is popped.";
      unlock.appendChild(unlockTitle);
      unlock.appendChild(unlockText);
      root.appendChild(unlock);
    }

    var spread = document.createElement("article");
    spread.className = page.image_url ? "book-spread book-spread-illustrated" : "book-spread book-spread-text";
    if (sightMode) spread.className += " book-spread-sight";
    if (sightMode && lastPageSparkle && !prefersReducedMotion()) {
      spread.className += " page-sparkle";
    }
    spread.setAttribute("aria-label", "Page " + (pageIndex + 1) + " of " + pages.length);

    if (page.image_url) {
      var stage = document.createElement("figure");
      stage.className = "spread-stage";
      var img = document.createElement("img");
      img.className = "page-illustration";
      img.src = page.image_url;
      img.alt = "Illustration for page " + page.page_num;
      stage.appendChild(img);
      spread.appendChild(stage);
    }

    var text = document.createElement("p");
    text.className = "page-text";
    text.setAttribute("aria-label", "Page text");
    var flagMap = activeFlagMap(flags);
    var poppedMap = starMap(payload.stars || options.stars || []);
    var canFlag = typeof options.onToggleFlag === "function" && !sightMode;
    tokensForPage(payload.tokens, page.page_num).forEach(function (token, idx, all) {
      if (sightMode && token.kind === "word" && Number(token.is_sight_target) === 1) {
        text.appendChild(renderSightWordToken(token, Boolean(poppedMap[flagKey(token.page_num, token.word_index)]), options));
      } else if (token.kind === "word" && canFlag) {
        var flagged = flagMap[flagKey(token.page_num, token.word_index)];
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "token token-word" + (flagged ? " token-flagged" : "");
        btn.setAttribute("data-page-num", String(token.page_num));
        btn.setAttribute("data-word-index", String(token.word_index));
        btn.setAttribute("aria-pressed", flagged ? "true" : "false");
        btn.setAttribute(
          "aria-label",
          flagged
            ? token.token + ", needs work, tap to undo"
            : token.token + ", known, tap to flag"
        );
        var word = document.createElement("span");
        word.className = "token-text";
        word.textContent = token.token;
        btn.appendChild(word);
        if (flagged) {
          var mark = document.createElement("span");
          mark.className = "token-mark";
          mark.setAttribute("aria-hidden", "true");
          mark.textContent = "✎";
          var badge = document.createElement("span");
          badge.className = "token-badge";
          badge.textContent = "Needs work";
          btn.appendChild(mark);
          btn.appendChild(badge);
        }
        btn.addEventListener("click", function () {
          if (typeof options.onToggleFlag === "function") {
            options.onToggleFlag(token, Boolean(flagged), flagged || null);
          }
        });
        text.appendChild(btn);
      } else {
        var span = document.createElement("span");
        span.className = token.kind === "word" ? "token token-static" : "token token-punct";
        span.textContent = token.token;
        text.appendChild(span);
      }
      var next = all[idx + 1];
      if (next && next.kind === "word") {
        text.appendChild(document.createTextNode(" "));
      } else if (token.kind === "word" && next && next.kind === "punct") {
        // punctuation follows immediately
      } else if (next) {
        text.appendChild(document.createTextNode(" "));
      }
    });
    spread.appendChild(text);
    bindSwipe(spread, options, pageIndex, pages.length);
    root.appendChild(spread);

    if (mode === "admin" && typeof options.onAdminImage === "function") {
      root.appendChild(renderAdminImageTools(page, options));
    }

    var nav = document.createElement("div");
    nav.className = "page-nav";
    var prev = document.createElement("button");
    prev.type = "button";
    prev.className = "btn page-turn";
    prev.textContent = "← Previous page";
    prev.setAttribute("aria-label", "Previous page");
    prev.disabled = pageIndex <= 0;
    prev.addEventListener("click", function () {
      if (typeof options.onPrev === "function") options.onPrev();
    });
    var nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn page-turn";
    nextBtn.textContent = "Next page →";
    nextBtn.setAttribute("aria-label", "Next page");
    nextBtn.disabled = pageIndex >= pages.length - 1;
    nextBtn.addEventListener("click", function () {
      if (typeof options.onNext === "function") options.onNext();
    });
    nav.appendChild(prev);
    nav.appendChild(nextBtn);
    root.appendChild(nav);

    bindPageKeys({
      canPrev: pageIndex > 0,
      canNext: pageIndex < pages.length - 1,
      onPrev: options.onPrev,
      onNext: options.onNext
    });
  }

  function markPageSparkle(on) {
    lastPageSparkle = Boolean(on);
  }

  function renderAdminImageTools(page, options) {
    var box = document.createElement("div");
    box.className = "admin-image-tools";
    var title = document.createElement("p");
    title.className = "admin-image-label";
    title.textContent = page.has_image || page.image_url
      ? "Page illustration: present. Choose a new WebP, PNG, or JPEG to replace it."
      : "Page illustration: none yet. Choose a WebP, PNG, or JPEG file.";
    var label = document.createElement("label");
    var inputId = "page-image-" + page.page_num;
    label.setAttribute("for", inputId);
    label.textContent = "Upload illustration for page " + page.page_num;
    var input = document.createElement("input");
    input.type = "file";
    input.id = inputId;
    input.accept = "image/webp,image/png,image/jpeg";
    var status = document.createElement("p");
    status.className = "status";
    status.setAttribute("role", "status");
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      if (!file) return;
      options.onAdminImage({ action: "upload", page: page, file: file, statusEl: status });
    });
    box.appendChild(title);
    box.appendChild(label);
    box.appendChild(input);
    if (page.image_key) {
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn";
      remove.textContent = "Remove illustration";
      remove.addEventListener("click", function () {
        options.onAdminImage({ action: "delete", page: page, statusEl: status });
      });
      box.appendChild(remove);
    }
    box.appendChild(status);
    return box;
  }

  global.SPBookView = {
    renderShelf: renderShelf,
    renderPage: renderPage,
    activeFlagMap: activeFlagMap,
    flagKey: flagKey,
    bindPageKeys: bindPageKeys,
    enterFullscreen: enterFullscreen,
    exitFullscreen: exitFullscreen,
    isFullscreen: isFullscreen,
    unmount: unmount,
    isSoundOn: isSoundOn,
    setSoundOn: setSoundOn,
    markPageSparkle: markPageSparkle,
    playBoomSound: playBoomSound
  };
})(window);
