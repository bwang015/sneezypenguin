(function () {
  var role = "reader";
  var readerBtn = document.getElementById("role-reader");
  var adminBtn = document.getElementById("role-admin");
  var readerState = document.getElementById("reader-state");
  var adminState = document.getElementById("admin-state");
  var status = document.getElementById("status");
  var form = document.getElementById("login-form");

  function setRole(next) {
    role = next;
    var readerOn = next === "reader";
    readerBtn.setAttribute("aria-pressed", readerOn ? "true" : "false");
    adminBtn.setAttribute("aria-pressed", readerOn ? "false" : "true");
    readerState.textContent = readerOn ? "✓ Selected" : "Not selected";
    adminState.textContent = readerOn ? "Not selected" : "✓ Selected";
  }

  readerBtn.addEventListener("click", function () { setRole("reader"); });
  adminBtn.addEventListener("click", function () { setRole("admin"); });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    status.className = "status";
    status.textContent = "Signing in…";
    var passphrase = document.getElementById("passphrase").value;
    fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ role: role, passphrase: passphrase })
    }).then(function (res) {
      return res.json().then(function (data) {
        return { res: res, data: data };
      });
    }).then(function (out) {
      if (!out.res.ok) {
        status.className = "status error";
        status.textContent = out.data.error || "Sign-in failed";
        return;
      }
      status.className = "status ok";
      status.textContent = "Signed in.";
      window.location.href = out.data.role === "admin" ? "/admin" : "/reader";
    }).catch(function () {
      status.className = "status error";
      status.textContent = "Could not sign in. Try again.";
    });
  });
})();
