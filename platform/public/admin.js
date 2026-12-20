(function () {
  var trackId = "track-phonics";
  var trackLabel = "Phonics Track";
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
    document.body.classList.remove("book-open-mode");
    if (window.SPBookView.unmount) window.SPBookView.unmount();
    else if (window.SPBookView.bindPageKeys) window.SPBookView.bindPageKeys(null);
    status.textContent = "Loading…";
    empty.hidden = true;
    api("/api/tracks/phonics/books").then(function (out) {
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
    return api("/api/tracks/phonics/books").then(function (out) {
      books = out.data.books || [];
      var status = document.getElementById("books-status");
      var list = document.getElementById("admin-books");
      status.textContent = books.length ? "" : "No books yet.";
      window.SPBookView.renderShelf(list, books, openAdminBook);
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
      select.setAttribute("aria-label", "Gap type for " + flag.word);
      var selectedGap = flag.gap_type || "unknown";
      [
        ["unknown", "Unknown"],
        ["reminder", "Needed a reminder"],
        ["decoding", "Sounding out"],
        ["guessed", "Guessed / swapped"],
        ["sight_word", "Sight word"],
        ["vocab", "Vocab / meaning"]
      ].forEach(function (pair) {
        var opt = document.createElement("option");
        opt.value = pair[0];
        opt.textContent = pair[1];
        if (pair[0] === selectedGap) opt.selected = true;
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
    var phonics = tracks.filter(function (row) { return row.slug === "phonics" || row.id === "track-phonics"; })[0];
    if (!phonics) {
      setStatus("session-status", "error", "No track found.");
      return;
    }
    trackId = phonics.id;
    trackLabel = phonics.public_label;
    return Promise.all([loadWords(), loadBooks()]);
  }).catch(function () {
    setStatus("session-status", "error", "Could not load admin overview.");
  });
})();
