(function () {
  var trackId = "track-phonics";
  var trackSlug = "phonics";
  var trackLabel = "Phonics Track";
  var trackMode = "phonics";
  var books = [];
  var current = {
    payload: null,
    pageIndex: 0,
    sessionId: null,
    flags: [],
    mood: null
  };
  var preview = { payload: null, pageIndex: 0, flags: [] };
  var recorder = null;
  var recordedChunks = [];
  var recordedBlob = null;
  var recordStarted = 0;

  function api(path, options) {
    var opts = options || {};
    var headers = opts.headers || {};
    var raw = Boolean(opts.raw);
    if (opts.body && !raw && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    return fetch(path, {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers: headers,
      body: opts.body ? (raw ? opts.body : JSON.stringify(opts.body)) : undefined
    }).then(function (res) {
      return res.json().then(function (data) {
        return { res: res, data: data };
      }).catch(function () {
        return { res: res, data: {} };
      });
    });
  }

  function addRow(dl, label, value) {
    var dt = document.createElement("dt");
    dt.textContent = label;
    var dd = document.createElement("dd");
    dd.textContent = value;
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  function setStatus(id, kind, text) {
    var el = document.getElementById(id);
    el.className = "status" + (kind ? " " + kind : "");
    el.textContent = text;
  }

  document.getElementById("sign-out").addEventListener("click", function () {
    fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).finally(function () {
      window.location.href = "/login";
    });
  });

  function isSightWordTrack() {
    return trackMode === "sight_word";
  }

  function paintTrackSwitchers() {
    ["admin-track-switcher", "preview-track-switcher"].forEach(function (id) {
      var root = document.getElementById(id);
      if (!root) return;
      root.querySelectorAll(".track-tab").forEach(function (btn) {
        var on = btn.getAttribute("data-track-id") === trackId;
        btn.setAttribute("aria-selected", on ? "true" : "false");
        var state = btn.querySelector(".track-state");
        if (state) state.textContent = on ? "✓ Selected" : "Not selected";
      });
    });
  }

  function closeOpenBooks() {
    document.getElementById("admin-reader-card").hidden = true;
    document.getElementById("flag-tray").hidden = true;
    document.getElementById("feedback-card").hidden = true;
    document.getElementById("preview-book-card").hidden = true;
    document.getElementById("preview-shelf-card").hidden = false;
    document.body.classList.remove("book-open-mode");
    if (window.SPBookView.unmount) window.SPBookView.unmount();
    else if (window.SPBookView.bindPageKeys) window.SPBookView.bindPageKeys(null);
    current.payload = null;
    current.sessionId = null;
    preview.payload = null;
  }

  function selectTrack(nextId, nextSlug, nextLabel, nextMode) {
    trackId = nextId;
    trackSlug = nextSlug;
    trackLabel = nextLabel;
    trackMode = nextMode;
    paintTrackSwitchers();
    document.getElementById("preview-banner-label").textContent = "Previewing as Reader — " + trackLabel;
    closeOpenBooks();
    return api("/api/admin/tracks/" + encodeURIComponent(trackId)).then(function (adminOut) {
      if (adminOut.res.ok) fillTrack(adminOut.data);
      return Promise.all([loadGate(), loadWords(), loadBooks()]);
    }).then(function () {
      if (!document.getElementById("preview-root").hidden) loadPreviewShelf();
    });
  }

  function bindTrackSwitcher(id) {
    var root = document.getElementById(id);
    if (!root) return;
    root.querySelectorAll(".track-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectTrack(
          btn.getAttribute("data-track-id"),
          btn.getAttribute("data-track-slug"),
          btn.querySelector(".track-name").textContent,
          btn.getAttribute("data-track-slug") === "sight-word" ? "sight_word" : "phonics"
        );
      });
    });
  }

  function setPreview(on) {
    document.getElementById("preview-banner").hidden = !on;
    document.getElementById("admin-root").hidden = on;
    document.getElementById("preview-root").hidden = !on;
    document.getElementById("preview-banner-label").textContent = "Previewing as Reader — " + trackLabel;
    document.body.classList.toggle("book-open-mode", false);
    if (window.SPBookView.unmount) window.SPBookView.unmount();
    else if (window.SPBookView.bindPageKeys) window.SPBookView.bindPageKeys(null);
    if (on) loadPreviewShelf();
  }

  document.getElementById("view-as").addEventListener("change", function (event) {
    setPreview(event.target.value !== "admin");
  });
  document.getElementById("back-to-admin").addEventListener("click", function () {
    document.getElementById("view-as").value = "admin";
    setPreview(false);
  });

  function loadPreviewShelf() {
    var status = document.getElementById("preview-status");
    var empty = document.getElementById("preview-empty");
    var list = document.getElementById("preview-books");
    document.getElementById("preview-shelf-card").hidden = false;
    document.getElementById("preview-book-card").hidden = true;
    document.getElementById("preview-track-switcher-card").hidden = false;
    document.body.classList.remove("book-open-mode");
    if (window.SPBookView.unmount) window.SPBookView.unmount();
    else if (window.SPBookView.bindPageKeys) window.SPBookView.bindPageKeys(null);
    status.textContent = "Loading…";
    empty.hidden = true;
    api("/api/tracks/" + encodeURIComponent(trackSlug) + "/books").then(function (out) {
      var published = (out.data.books || []).filter(function (book) {
        return book.status === "published";
      });
      status.textContent = "";
      if (!published.length) {
        empty.hidden = false;
        list.innerHTML = "";
        return;
      }
      window.SPBookView.renderShelf(list, published, openPreviewBook);
    });
  }

  function setPreviewBookStatus(kind, text) {
    setStatus("preview-book-status", kind, text);
  }

  function openPreviewBook(book) {
    api("/api/books/" + encodeURIComponent(book.id)).then(function (out) {
      if (!out.res.ok) {
        setStatus("preview-status", "error", "Could not open that book.");
        return;
      }
      preview.payload = out.data;
      preview.pageIndex = 0;
      preview.flags = out.data.flags || [];
      setPreviewBookStatus("", "");
      showPreviewBook();
    });
  }

  function showPreviewBook() {
    document.getElementById("preview-shelf-card").hidden = true;
    document.getElementById("preview-book-card").hidden = false;
    document.getElementById("preview-track-switcher-card").hidden = true;
    document.body.classList.add("book-open-mode");
    document.getElementById("preview-lede").textContent = "Read one page at a time.";
    var sight = preview.payload && preview.payload.track && preview.payload.track.mode === "sight_word";
    var hint = document.getElementById("preview-book-hint");
    if (hint) {
      hint.textContent = sight
        ? "Tap a starred sight word to pop it and earn a star."
        : "Tap a missed word once to mark Needs work. Tap again to undo.";
    }
    window.SPBookView.renderPage({
      root: document.getElementById("preview-book-view"),
      payload: preview.payload,
      pageIndex: preview.pageIndex,
      mode: "reader",
      flags: preview.flags,
      onToggleFlag: sight ? undefined : togglePreviewFlag,
      onBoom: sight ? boomPreviewWord : undefined,
      onPrev: function () {
        preview.pageIndex -= 1;
        showPreviewBook();
      },
      onNext: function () {
        preview.pageIndex += 1;
        showPreviewBook();
      }
    });
  }

  function boomPreviewWord(token) {
    if (!preview.payload || !preview.payload.book) return;
    setPreviewBookStatus("", "Saving star…");
    api("/api/books/" + encodeURIComponent(preview.payload.book.id) + "/boom", {
      method: "POST",
      body: {
        page_num: Number(token.page_num),
        word_index: Number(token.word_index)
      }
    }).then(function (out) {
      if (!out.res.ok) {
        setPreviewBookStatus("error", out.data.error || "Could not save that star.");
        return;
      }
      preview.payload.stars = out.data.stars || [];
      if (window.SPBookView.markPageSparkle) {
        window.SPBookView.markPageSparkle(Boolean(out.data.page_complete));
      }
      setPreviewBookStatus("", out.data.book_complete ? "Star Unlock! Every sight word is popped." : "");
      showPreviewBook();
    });
  }

  function togglePreviewFlag(token, isFlagged) {
    if (!preview.payload || !preview.payload.book) return;
    setPreviewBookStatus("", "Saving word mark…");
    api("/api/books/" + encodeURIComponent(preview.payload.book.id) + "/flags", {
      method: "POST",
      body: {
        page_num: token.page_num,
        word_index: token.word_index,
        undo: Boolean(isFlagged)
      }
    }).then(function (out) {
      if (!out.res.ok) {
        setPreviewBookStatus("error", out.data.error || "Could not update that word mark.");
        return;
      }
      preview.flags = out.data.flags || [];
      if (preview.payload) {
        preview.payload.flags = preview.flags;
        preview.payload.session = out.data.session || preview.payload.session;
      }
      setPreviewBookStatus("", "");
      showPreviewBook();
    });
  }

  document.getElementById("preview-back-shelf").addEventListener("click", function () {
    document.getElementById("preview-lede").textContent = "Published books on this shelf.";
    loadPreviewShelf();
  });

  function fillTrack(adminTrack) {
    var track = adminTrack.track;
    trackId = track.id;
    trackSlug = track.slug;
    trackLabel = track.public_label;
    trackMode = track.mode;
    paintTrackSwitchers();
    document.getElementById("difficulty-level").value = track.difficulty_level;
    document.getElementById("active-patterns").value = (track.active_patterns || []).join(", ");
    document.getElementById("generation-paused").checked = Boolean(track.generation_paused);
    document.getElementById("private-label").value = (adminTrack.admin_meta && adminTrack.admin_meta.private_label) || "";
    document.getElementById("admin-notes").value = (adminTrack.admin_meta && adminTrack.admin_meta.notes) || "";
    var dl = document.getElementById("track-dl");
    dl.innerHTML = "";
    addRow(dl, "Public label", track.public_label);
    addRow(dl, "Mode", track.mode);
    addRow(dl, "Difficulty", String(track.difficulty_level));
    addRow(dl, "Generation", track.generation_paused ? "Paused (label: paused)" : "Open (label: open)");
  }

  function loadGate() {
    return api("/api/admin/tracks/" + encodeURIComponent(trackId) + "/gate").then(function (out) {
      var gate = out.data;
      var gateEl = document.getElementById("gate-status");
      gateEl.className = gate.allowed ? "status ok" : "status error";
      gateEl.textContent = gate.allowed ? "Gate is open." : "Gate is closed.";
      var dl = document.getElementById("gate-dl");
      dl.innerHTML = "";
      addRow(dl, "Local date", gate.local_date || "");
      addRow(dl, "Decision", gate.decision || "");
      addRow(dl, "Reason", gate.reason || "");
    });
  }

  function loadWords() {
    return api("/api/admin/tracks/" + encodeURIComponent(trackId) + "/words").then(function (out) {
      var list = document.getElementById("word-list");
      list.innerHTML = "";
      (out.data.words || []).forEach(function (word) {
        var item = document.createElement("li");
        var title = document.createElement("strong");
        title.textContent = word.word;
        var meta = document.createElement("div");
        meta.className = "muted";
        meta.textContent = "Status: " + word.status + (word.pattern ? " · Pattern: " + word.pattern : "");
        var select = document.createElement("select");
        ["new", "practicing", "mastered"].forEach(function (status) {
          var opt = document.createElement("option");
          opt.value = status;
          opt.textContent = status;
          if (status === word.status) opt.selected = true;
          select.appendChild(opt);
        });
        select.addEventListener("change", function () {
          api("/api/admin/tracks/" + encodeURIComponent(trackId) + "/words", {
            method: "PATCH",
            body: { id: word.id, status: select.value }
          }).then(loadWords);
        });
        item.appendChild(title);
        item.appendChild(meta);
        item.appendChild(select);
        list.appendChild(item);
      });
    });
  }

  function loadBooks() {
    return api("/api/tracks/" + encodeURIComponent(trackSlug) + "/books").then(function (out) {
      books = out.data.books || [];
      var status = document.getElementById("books-status");
      var list = document.getElementById("admin-books");
      status.textContent = books.length ? "" : "No books yet.";
      window.SPBookView.renderShelf(list, books, openAdminBook);
      var nextNumber = 1;
      books.forEach(function (book) {
        if (Number(book.number) >= nextNumber) nextNumber = Number(book.number) + 1;
      });
      document.getElementById("book-number").value = String(nextNumber);
    });
  }

  function openAdminBook(book) {
    setStatus("admin-read-status", "", "Opening book…");
    document.getElementById("admin-reader-card").hidden = false;
    document.body.classList.add("book-open-mode");
    current.sessionId = null;
    api("/api/books/" + encodeURIComponent(book.id)).then(function (out) {
      if (!out.res.ok) {
        setStatus("admin-read-status", "error", "Could not open that book.");
        return null;
      }
      current.payload = out.data;
      current.pageIndex = 0;
      current.flags = out.data.flags || [];
      return api("/api/admin/sessions", { method: "POST", body: { book_id: book.id } });
    }).then(function (sessionOut) {
      if (!sessionOut) return;
      if (sessionOut.res.status === 409) {
        current.sessionId = null;
        setStatus("admin-read-status", "error", "This book already has a submitted session. Flagging is closed.");
        document.getElementById("feedback-card").hidden = true;
        renderAdminPage();
        return;
      }
      if (!sessionOut.res.ok) {
        setStatus("admin-read-status", "error", sessionOut.data.error || "Could not open a reading session.");
        return;
      }
      current.sessionId = sessionOut.data.session.id;
      document.getElementById("feedback-card").hidden = false;
      document.getElementById("flag-tray").hidden = false;
      setStatus("admin-read-status", "ok", "Reading session is open.");
      return refreshSession();
    }).then(function () {
      renderAdminPage();
    });
  }

  function refreshSession() {
    if (!current.sessionId) return Promise.resolve();
    return api("/api/admin/sessions/" + encodeURIComponent(current.sessionId)).then(function (out) {
      current.flags = out.data.flags || [];
      renderFlags();
    });
  }

  function renderAdminPage() {
    if (!current.payload) return;
    var canFlag = Boolean(current.sessionId);
    window.SPBookView.renderPage({
      root: document.getElementById("admin-book-view"),
      payload: current.payload,
      pageIndex: current.pageIndex,
      mode: "admin",
      flags: current.flags,
      onToggleFlag: canFlag ? toggleFlag : undefined,
      onAdminImage: handleAdminImage,
      onPrev: function () {
        current.pageIndex -= 1;
        renderAdminPage();
      },
      onNext: function () {
        current.pageIndex += 1;
        renderAdminPage();
      }
    });
    renderFlags();
  }

  function handleAdminImage(event) {
    if (!current.payload || !current.payload.book) return;
    var bookId = current.payload.book.id;
    var pageNum = event.page.page_num;
    var statusEl = event.statusEl;
    var path = "/api/admin/books/" + encodeURIComponent(bookId) + "/pages/" + encodeURIComponent(String(pageNum)) + "/image";
    if (event.action === "delete") {
      statusEl.className = "status";
      statusEl.textContent = "Removing illustration…";
      api(path, { method: "DELETE" }).then(function (out) {
        if (!out.res.ok) {
          statusEl.className = "status error";
          statusEl.textContent = out.data.error || "Could not remove the illustration.";
          return;
        }
        return reloadAdminBook();
      });
      return;
    }
    var file = event.file;
    if (!file) return;
    statusEl.className = "status";
    statusEl.textContent = "Uploading illustration…";
    api(path, {
      method: "PUT",
      raw: true,
      headers: { "Content-Type": file.type || "application/octet-stream" },
      body: file
    }).then(function (out) {
      if (!out.res.ok) {
        statusEl.className = "status error";
        statusEl.textContent = out.data.error || "Could not upload the illustration.";
        return;
      }
      return reloadAdminBook();
    });
  }

  function reloadAdminBook() {
    if (!current.payload || !current.payload.book) return Promise.resolve();
    var pageIndex = current.pageIndex;
    return api("/api/books/" + encodeURIComponent(current.payload.book.id)).then(function (out) {
      if (!out.res.ok) return;
      current.payload = out.data;
      current.pageIndex = Math.min(pageIndex, Math.max(0, (out.data.pages || []).length - 1));
      current.flags = out.data.flags || current.flags;
      renderAdminPage();
    });
  }

  function toggleFlag(token, isFlagged) {
    if (!current.sessionId) return;
    api("/api/admin/sessions/" + encodeURIComponent(current.sessionId) + "/flags", {
      method: "PUT",
      body: {
        page_num: token.page_num,
        word_index: token.word_index,
        undo: isFlagged
      }
    }).then(function () {
      return refreshSession();
    }).then(renderAdminPage);
  }

  function renderFlags() {
    var tray = document.getElementById("flag-tray");
    var list = document.getElementById("flag-list");
    var active = (current.flags || []).filter(function (flag) { return flag.state === "needs_work"; });
    tray.hidden = !current.payload;
    list.innerHTML = "";
    if (!active.length) {
      var empty = document.createElement("li");
      empty.className = "muted";
      empty.textContent = "No words flagged yet.";
      list.appendChild(empty);
      return;
    }
    active.forEach(function (flag) {
      var item = document.createElement("li");
      item.className = "flag-item";
      var title = document.createElement("strong");
      title.textContent = "✎ " + flag.word + " · Needs work";
      var sentence = document.createElement("p");
      sentence.textContent = flag.sentence_context;
      var label = document.createElement("label");
      label.textContent = "Gap type for " + flag.word;
      var select = document.createElement("select");
      ["unknown", "decoding", "vocab"].forEach(function (gap) {
        var opt = document.createElement("option");
        opt.value = gap;
        opt.textContent = gap;
        if (gap === flag.gap_type) opt.selected = true;
        select.appendChild(opt);
      });
      select.addEventListener("change", function () {
        api("/api/admin/sessions/" + encodeURIComponent(current.sessionId) + "/flags/" + encodeURIComponent(flag.id), {
          method: "PATCH",
          body: { gap_type: select.value }
        }).then(refreshSession);
      });
      item.appendChild(title);
      item.appendChild(sentence);
      item.appendChild(label);
      item.appendChild(select);
      list.appendChild(item);
    });
  }

  document.getElementById("close-admin-book").addEventListener("click", function () {
    document.getElementById("admin-reader-card").hidden = true;
    document.getElementById("flag-tray").hidden = true;
    document.getElementById("feedback-card").hidden = true;
    document.body.classList.remove("book-open-mode");
    if (window.SPBookView.unmount) window.SPBookView.unmount();
    else if (window.SPBookView.bindPageKeys) window.SPBookView.bindPageKeys(null);
    current.payload = null;
    current.sessionId = null;
  });

  document.getElementById("track-form").addEventListener("submit", function (event) {
    event.preventDefault();
    var patterns = document.getElementById("active-patterns").value.split(",").map(function (part) {
      return part.trim();
    }).filter(Boolean);
    api("/api/admin/tracks/" + encodeURIComponent(trackId), {
      method: "PATCH",
      body: {
        difficulty_level: Number(document.getElementById("difficulty-level").value),
        active_patterns: patterns,
        generation_paused: document.getElementById("generation-paused").checked,
        private_label: document.getElementById("private-label").value,
        notes: document.getElementById("admin-notes").value
      }
    }).then(function (out) {
      if (!out.res.ok) {
        setStatus("track-status", "error", out.data.error || "Could not save track settings.");
        return;
      }
      fillTrack(out.data);
      setStatus("track-status", "ok", "Track settings saved.");
      return loadGate();
    });
  });

  document.getElementById("word-form").addEventListener("submit", function (event) {
    event.preventDefault();
    api("/api/admin/tracks/" + encodeURIComponent(trackId) + "/words", {
      method: "POST",
      body: {
        word: document.getElementById("new-word").value,
        pattern: document.getElementById("new-pattern").value
      }
    }).then(function (out) {
      if (!out.res.ok) {
        setStatus("word-status", "error", out.data.error || "Could not add that word.");
        return;
      }
      document.getElementById("new-word").value = "";
      document.getElementById("new-pattern").value = "";
      setStatus("word-status", "ok", "Word added.");
      return loadWords();
    });
  });

  function bookPayloadFromForm() {
    var pages = [];
    var page1 = document.getElementById("book-page-1").value;
    var page2 = document.getElementById("book-page-2").value;
    pages.push({
      page_num: 1,
      text: page1,
      image_url: document.getElementById("book-image").value || null
    });
    if (page2.trim()) pages.push({ page_num: 2, text: page2 });
    var sightTargets = document.getElementById("book-sight-targets").value.split(",").map(function (part) {
      return part.trim();
    }).filter(Boolean);
    var body = {
      track_id: trackId,
      number: Number(document.getElementById("book-number").value),
      title: document.getElementById("book-title").value,
      status: document.getElementById("book-publish").checked ? "published" : "draft",
      pdf_drive_url: document.getElementById("book-pdf").value || null,
      pages: pages
    };
    if (sightTargets.length) body.sight_targets = sightTargets;
    return body;
  }

  function saveBook(body) {
    return api("/api/admin/books", { method: "POST", body: body }).then(function (out) {
      if (!out.res.ok) {
        setStatus("book-status", "error", out.data.error || "Could not save the book.");
        return;
      }
      setStatus("book-status", "ok", "Book saved.");
      return loadBooks();
    });
  }

  document.getElementById("book-form").addEventListener("submit", function (event) {
    event.preventDefault();
    saveBook(bookPayloadFromForm());
  });

  document.getElementById("quick-test-book").addEventListener("click", function () {
    var number = Number(document.getElementById("book-number").value) || 1;
    if (isSightWordTrack()) {
      saveBook({
        track_id: trackId,
        number: number,
        title: "Sample Sight-Word Book " + number,
        status: "published",
        sight_targets: ["I", "see", "the", "we", "can", "go"],
        pages: [
          { page_num: 1, text: "I see the cat." },
          { page_num: 2, text: "We can go." }
        ]
      });
      return;
    }
    saveBook({
      track_id: trackId,
      number: number,
      title: "Sample Book " + number,
      status: "published",
      pages: [
        { page_num: 1, text: "The cat sat. A dog ran!" },
        { page_num: 2, text: "The sun is hot." }
      ]
    });
  });

  function setMood(mood) {
    current.mood = mood;
    document.querySelectorAll(".mood-btn").forEach(function (btn) {
      var on = btn.getAttribute("data-mood") === mood;
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.querySelector(".role-state").textContent = on ? "✓ Selected" : "Not selected";
    });
  }

  document.querySelectorAll(".mood-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      setMood(btn.getAttribute("data-mood"));
    });
  });

  document.getElementById("save-mood").addEventListener("click", function () {
    if (!current.sessionId || !current.mood) {
      setStatus("feedback-status", "error", "Choose a mood first.");
      return;
    }
    api("/api/admin/sessions/" + encodeURIComponent(current.sessionId) + "/mood-taps", {
      method: "POST",
      body: { mood: current.mood, note: document.getElementById("mood-note").value }
    }).then(function (out) {
      if (!out.res.ok) {
        setStatus("feedback-status", "error", out.data.error || "Could not save mood.");
        return;
      }
      setStatus("feedback-status", "ok", "Mood tap saved.");
    });
  });

  document.getElementById("record-memo").addEventListener("click", function () {
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      setStatus("memo-status", "error", "Recording is not available in this browser. Type the transcript instead.");
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      recordedChunks = [];
      recorder = new MediaRecorder(stream);
      recorder.addEventListener("dataavailable", function (event) {
        if (event.data && event.data.size) recordedChunks.push(event.data);
      });
      recorder.addEventListener("stop", function () {
        recordedBlob = new Blob(recordedChunks, { type: recorder.mimeType || "audio/webm" });
        var audio = document.getElementById("memo-playback");
        audio.src = URL.createObjectURL(recordedBlob);
        audio.hidden = false;
        stream.getTracks().forEach(function (track) { track.stop(); });
        setStatus("memo-status", "ok", "Recording stopped. Add or edit the transcript, then save.");
      });
      recordStarted = Date.now();
      recorder.start();
      document.getElementById("stop-memo").disabled = false;
      setStatus("memo-status", "", "Recording…");
    }).catch(function () {
      setStatus("memo-status", "error", "Microphone permission was not granted. Type the transcript instead.");
    });
  });

  document.getElementById("stop-memo").addEventListener("click", function () {
    if (recorder && recorder.state !== "inactive") recorder.stop();
    document.getElementById("stop-memo").disabled = true;
  });

  document.getElementById("dictate-memo").addEventListener("click", function () {
    var Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) {
      setStatus("memo-status", "error", "Speech dictation is not available. Type the transcript instead.");
      return;
    }
    var rec = new Speech();
    rec.lang = "en-US";
    rec.onresult = function (event) {
      var text = event.results[0][0].transcript;
      var box = document.getElementById("memo-transcript");
      box.value = (box.value ? box.value + " " : "") + text;
    };
    rec.start();
    setStatus("memo-status", "", "Listening for the transcript…");
  });

  document.getElementById("save-memo").addEventListener("click", function () {
    if (!current.sessionId) return;
    var transcript = document.getElementById("memo-transcript").value.trim();
    if (!transcript) {
      setStatus("memo-status", "error", "Transcript is required.");
      return;
    }
    var duration = recordStarted ? (Date.now() - recordStarted) / 1000 : null;
    api("/api/admin/sessions/" + encodeURIComponent(current.sessionId) + "/voice-memos", {
      method: "POST",
      body: {
        transcript: transcript,
        audio_ref: recordedBlob ? "browser-recording" : null,
        mime_type: recordedBlob ? recordedBlob.type : null,
        duration_sec: duration
      }
    }).then(function (out) {
      if (!out.res.ok) {
        setStatus("memo-status", "error", out.data.error || "Could not save the memo.");
        return;
      }
      setStatus("memo-status", "ok", "Voice memo saved.");
    });
  });

  document.getElementById("submit-feedback").addEventListener("click", function () {
    if (!current.sessionId) return;
    api("/api/admin/sessions/" + encodeURIComponent(current.sessionId) + "/submit", {
      method: "POST",
      body: { notes: document.getElementById("mood-note").value }
    }).then(function (out) {
      if (!out.res.ok) {
        setStatus("feedback-status", "error", out.data.error || "Could not submit feedback.");
        return;
      }
      var webhook = out.data.webhook && out.data.webhook.status ? out.data.webhook.status : "saved";
      setStatus("feedback-status", "ok", "Feedback submitted. Webhook: " + webhook + ".");
      current.sessionId = null;
      renderAdminPage();
      return loadGate();
    });
  });

  api("/api/auth/session").then(function (out) {
    var session = out.data;
    var sessionEl = document.getElementById("session-status");
    if (!session.authenticated || session.role !== "admin") {
      window.location.href = "/login";
      return null;
    }
    sessionEl.className = "status ok";
    sessionEl.textContent = "Signed in as Admin.";
    return api("/api/tracks");
  }).then(function (out) {
    if (!out) return;
    var tracks = out.data.tracks || [];
    var track = tracks[0];
    if (!track) {
      setStatus("gate-status", "error", "No track found.");
      return;
    }
    var phonics = tracks.filter(function (row) { return row.slug === "phonics"; })[0] || track;
    trackId = phonics.id;
    trackSlug = phonics.slug;
    trackLabel = phonics.public_label;
    trackMode = phonics.mode;
    paintTrackSwitchers();
    bindTrackSwitcher("admin-track-switcher");
    bindTrackSwitcher("preview-track-switcher");
    return api("/api/admin/tracks/" + encodeURIComponent(phonics.id)).then(function (adminOut) {
      fillTrack(adminOut.data);
      return Promise.all([loadGate(), loadWords(), loadBooks()]);
    });
  }).catch(function () {
    setStatus("session-status", "error", "Could not load admin overview.");
  });
})();
