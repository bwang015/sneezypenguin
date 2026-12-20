(function () {
  var status = document.getElementById("status");
  var empty = document.getElementById("empty");
  var list = document.getElementById("books");

  function signOut() {
    fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).finally(function () {
      window.location.href = "/login";
    });
  }

  document.getElementById("sign-out").addEventListener("click", signOut);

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
          books.forEach(function (book) {
            var item = document.createElement("li");
            var title = document.createElement("strong");
            title.textContent = "Book " + book.number + ": " + book.title;
            var meta = document.createElement("div");
            meta.className = "muted";
            meta.textContent = "Published";
            item.appendChild(title);
            item.appendChild(meta);
            list.appendChild(item);
          });
        });
    })
    .catch(function () {
      status.className = "status error";
      status.textContent = "Could not load books.";
    });
})();
