(function () {
  var status = document.getElementById("status");
  var bookStatus = document.getElementById("book-status");
  var empty = document.getElementById("empty");
  var list = document.getElementById("books");
  var shelfCard = document.getElementById("shelf-card");
  var bookCard = document.getElementById("book-card");
  var bookView = document.getElementById("book-view");
  var lede = document.getElementById("lede");
  var bookHint = document.getElementById("book-hint");
  var trackSwitcher = document.getElementById("track-switcher");
  var current = { payload: null, pageIndex: 0, flags: [] };
  var track = { id: "track-phonics", slug: "phonics", public_label: "Phonics Track", mode: "phonics" };

  function signOut() {
    fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).finally(function () {
      window.location.href = "/login";
    });
  }

  function setBookStatus(kind, text) {
    bookStatus.className = "status" + (kind ? " " + kind : "");
    bookStatus.textContent = text;
  }

  function isSightWord() {
    return track.mode === "sight_word" || (current.payload && current.payload.track && current.payload.track.mode === "sight_word");
  }

  function updateHint() {
    if (!bookHint) return;
    bookHint.textContent = isSightWord()
      ? "Tap a starred sight word to pop it and earn a star."
      : "Tap a missed word once to mark Needs work. Tap again to undo.";
  }

  function paintTrackSwitcher() {
    if (!trackSwitcher) return;
    trackSwitcher.querySelectorAll(".track-tab").forEach(function (btn) {
      var on = btn.getAttribute("data-track-slug") === track.slug;
      btn.setAttribute("aria-selected", on ? "true" : "false");
      var state = btn.querySelector(".track-state");
      if (state) state.textContent = on ? "✓ Selected" : "Not selected";
    });
  }

  function showShelf() {
    current.payload = null;
    current.pageIndex = 0;
    current.flags = [];
    bookCard.hidden = true;
    shelfCard.hidden = false;
    document.getElementById("track-switcher-card").hidden = false;
    document.body.classList.remove("book-open-mode");
    if (window.SPBookView.unmount) window.SPBookView.unmount();
    else if (window.SPBookView.bindPageKeys) window.SPBookView.bindPageKeys(null);
    lede.textContent = "Published books on this shelf.";
    setBookStatus("", "");
  }

  function showBook() {
    shelfCard.hidden = true;
    bookCard.hidden = false;
    document.getElementById("track-switcher-card").hidden = true;
    document.body.classList.add("book-open-mode");
    lede.textContent = "Read one page at a time.";
    updateHint();
    var sight = isSightWord();
    window.SPBookView.renderPage({
      root: bookView,
      payload: current.payload,
      pageIndex: current.pageIndex,
      mode: "reader",
      flags: current.flags,
      onToggleFlag: sight ? undefined : toggleFlag,
      onBoom: sight ? boomWord : undefined,
      onPrev: function () {
        current.pageIndex -= 1;
        showBook();
      },
      onNext: function () {
        current.pageIndex += 1;
        showBook();
      }
    });
  }

  function toggleFlag(token, isFlagged) {
    if (!current.payload || !current.payload.book) return;
    setBookStatus("", "Saving word mark…");
    fetch("/api/books/" + encodeURIComponent(current.payload.book.id) + "/flags", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        page_num: token.page_num,
        word_index: token.word_index,
        undo: Boolean(isFlagged)
      })
    })
      .then(function (res) { return res.json().then(function (data) { return { res: res, data: data }; }); })
      .then(function (out) {
        if (!out.res.ok) {
          setBookStatus("error", out.data.error || "Could not update that word mark.");
          return;
        }
        current.flags = out.data.flags || [];
        if (current.payload) {
          current.payload.flags = current.flags;
          current.payload.session = out.data.session || current.payload.session;
        }
        setBookStatus("", "");
        showBook();
      })
      .catch(function () {
        setBookStatus("error", "Could not update that word mark.");
      });
  }

  function boomWord(token) {
    if (!current.payload || !current.payload.book) return;
    setBookStatus("", "Saving star…");
    fetch("/api/books/" + encodeURIComponent(current.payload.book.id) + "/boom", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        page_num: Number(token.page_num),
        word_index: Number(token.word_index)
      })
    })
      .then(function (res) { return res.json().then(function (data) { return { res: res, data: data }; }); })
      .then(function (out) {
        if (!out.res.ok) {
          setBookStatus("error", out.data.error || "Could not save that star.");
          return;
        }
        if (current.payload) current.payload.stars = out.data.stars || [];
        if (window.SPBookView.markPageSparkle) {
          window.SPBookView.markPageSparkle(Boolean(out.data.page_complete));
        }
        setBookStatus("", out.data.book_complete ? "Star Unlock! Every sight word is popped." : "");
        showBook();
      })
      .catch(function () {
        setBookStatus("error", "Could not save that star.");
      });
  }

  function openBook(book) {
    status.className = "status";
    status.textContent = "Opening book…";
    fetch("/api/books/" + encodeURIComponent(book.id), { credentials: "same-origin" })
      .then(function (res) { return res.json().then(function (data) { return { res: res, data: data }; }); })
      .then(function (out) {
        if (!out.res.ok) {
          status.className = "status error";
          status.textContent = "Could not open that book.";
          return;
        }
        current.payload = out.data;
        current.pageIndex = 0;
        current.flags = out.data.flags || [];
        status.textContent = "";
        setBookStatus("", "");
        showBook();
      })
      .catch(function () {
        status.className = "status error";
        status.textContent = "Could not open that book.";
      });
  }

  function loadShelf() {
    status.className = "status";
    status.textContent = "Loading…";
    empty.hidden = true;
    list.innerHTML = "";
    fetch("/api/tracks/" + encodeURIComponent(track.slug) + "/books", { credentials: "same-origin" })
      .then(function (res) { return res.json(); })
      .then(function (bookData) {
        var books = bookData.books || [];
        status.textContent = "";
        if (!books.length) {
          empty.hidden = false;
          return;
        }
        window.SPBookView.renderShelf(list, books, openBook);
      })
      .catch(function () {
        status.className = "status error";
        status.textContent = "Could not load books.";
      });
  }

  function selectTrack(next) {
    track = next;
    paintTrackSwitcher();
    showShelf();
    loadShelf();
  }

  if (trackSwitcher) {
    trackSwitcher.querySelectorAll(".track-tab").forEach(function (btn) {
      btn.addEventListener("click", function () {
        selectTrack({
          id: btn.getAttribute("data-track-id"),
          slug: btn.getAttribute("data-track-slug"),
          public_label: btn.querySelector(".track-name").textContent,
          mode: btn.getAttribute("data-track-slug") === "sight-word" ? "sight_word" : "phonics"
        });
      });
    });
  }

  document.getElementById("sign-out").addEventListener("click", signOut);
  document.getElementById("back-shelf").addEventListener("click", showShelf);

  fetch("/api/auth/session", { credentials: "same-origin" })
    .then(function (res) { return res.json(); })
    .then(function (session) {
      if (!session.authenticated) {
        window.location.href = "/login";
        return null;
      }
      return fetch("/api/tracks", { credentials: "same-origin" }).then(function (res) { return res.json(); });
    })
    .then(function (data) {
      if (!data) return;
      var tracks = data.tracks || [];
      if (!tracks.length) {
        status.textContent = "";
        empty.hidden = false;
        return;
      }
      var phonics = tracks.filter(function (row) { return row.slug === "phonics"; })[0] || tracks[0];
      track = phonics;
      paintTrackSwitcher();
      loadShelf();
    })
    .catch(function () {
      status.className = "status error";
      status.textContent = "Could not load books.";
    });
})();
