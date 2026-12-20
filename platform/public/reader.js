(function () {
  var status = document.getElementById("status");
  var empty = document.getElementById("empty");
  var list = document.getElementById("books");
  var shelfCard = document.getElementById("shelf-card");
  var bookCard = document.getElementById("book-card");
  var bookView = document.getElementById("book-view");
  var lede = document.getElementById("lede");
  var current = { payload: null, pageIndex: 0 };

  function signOut() {
    fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).finally(function () {
      window.location.href = "/login";
    });
  }

  function showShelf() {
    current.payload = null;
    current.pageIndex = 0;
    bookCard.hidden = true;
    shelfCard.hidden = false;
    document.body.classList.remove("book-open-mode");
    if (window.SPBookView.bindPageKeys) window.SPBookView.bindPageKeys(null);
    lede.textContent = "Published books on this shelf.";
  }

  function showBook() {
    shelfCard.hidden = true;
    bookCard.hidden = false;
    document.body.classList.add("book-open-mode");
    lede.textContent = "Read one page at a time.";
    window.SPBookView.renderPage({
      root: bookView,
      payload: current.payload,
      pageIndex: current.pageIndex,
      mode: "reader",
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
        status.textContent = "";
        showBook();
      })
      .catch(function () {
        status.className = "status error";
        status.textContent = "Could not open that book.";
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
      return fetch("/api/tracks/" + encodeURIComponent(tracks[0].slug) + "/books", { credentials: "same-origin" })
        .then(function (res) { return res.json(); })
        .then(function (bookData) {
          var books = bookData.books || [];
          status.textContent = "";
          if (!books.length) {
            empty.hidden = false;
            return;
          }
          window.SPBookView.renderShelf(list, books, openBook);
        });
    })
    .catch(function () {
      status.className = "status error";
      status.textContent = "Could not load books.";
    });
})();
