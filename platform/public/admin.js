(function () {
  function addRow(dl, label, value) {
    var dt = document.createElement("dt");
    dt.textContent = label;
    var dd = document.createElement("dd");
    dd.textContent = value;
    dl.appendChild(dt);
    dl.appendChild(dd);
  }

  document.getElementById("sign-out").addEventListener("click", function () {
    fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).finally(function () {
      window.location.href = "/login";
    });
  });

  fetch("/api/health").then(function (res) { return res.json(); }).then(function (data) {
    var el = document.getElementById("api-status");
    if (data && data.ok) {
      el.className = "status ok";
      el.textContent = "API is up.";
    } else {
      el.className = "status error";
      el.textContent = "API did not answer.";
    }
  }).catch(function () {
    var el = document.getElementById("api-status");
    el.className = "status error";
    el.textContent = "API did not answer.";
  });

  fetch("/api/auth/session", { credentials: "same-origin" })
    .then(function (res) { return res.json(); })
    .then(function (session) {
      var sessionEl = document.getElementById("session-status");
      if (!session.authenticated || session.role !== "admin") {
        window.location.href = "/login";
        return;
      }
      sessionEl.className = "status ok";
      sessionEl.textContent = "Signed in as Admin.";
      return fetch("/api/tracks", { credentials: "same-origin" }).then(function (res) { return res.json(); });
    })
    .then(function (data) {
      if (!data) return;
      var track = (data.tracks || [])[0];
      if (!track) {
        document.getElementById("gate-status").textContent = "No track found.";
        return;
      }
      return fetch("/api/admin/tracks/" + encodeURIComponent(track.id), { credentials: "same-origin" })
        .then(function (res) { return res.json(); })
        .then(function (adminTrack) {
          var dl = document.getElementById("track-dl");
          addRow(dl, "Public label", adminTrack.track.public_label);
          addRow(dl, "Mode", adminTrack.track.mode);
          addRow(dl, "Difficulty", String(adminTrack.track.difficulty_level));
          addRow(dl, "Generation", adminTrack.track.generation_paused ? "Paused (label: paused)" : "Open (label: open)");
          return fetch("/api/admin/tracks/" + encodeURIComponent(track.id) + "/gate", { credentials: "same-origin" });
        })
        .then(function (res) { return res.json(); })
        .then(function (gate) {
          var gateEl = document.getElementById("gate-status");
          gateEl.className = gate.allowed ? "status ok" : "status error";
          gateEl.textContent = gate.allowed ? "Gate is open." : "Gate is closed.";
          var dl = document.getElementById("gate-dl");
          addRow(dl, "Local date", gate.local_date || "");
          addRow(dl, "Decision", gate.decision || "");
          addRow(dl, "Reason", gate.reason || "");
        });
    })
    .catch(function () {
      var sessionEl = document.getElementById("session-status");
      sessionEl.className = "status error";
      sessionEl.textContent = "Could not load admin overview.";
    });
})();
