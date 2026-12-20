(function (global) {
  var keyHandler = null;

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

  function renderPage(options) {
    var root = options.root;
    var payload = options.payload;
    var pageIndex = options.pageIndex;
    var mode = options.mode === "admin" ? "admin" : "reader";
    var flags = options.flags || [];
    var pages = payload.pages || [];
    var page = pages[pageIndex];
    root.innerHTML = "";
    if (!page) {
      var empty = document.createElement("p");
      empty.className = "status";
      empty.textContent = "This book has no pages yet.";
      root.appendChild(empty);
      bindPageKeys(null);
      return;
    }

    var heading = document.createElement("h2");
    heading.textContent = payload.book.title;
    root.appendChild(heading);

    var pageLabel = document.createElement("p");
    pageLabel.className = "page-label";
    pageLabel.textContent = "Page " + (pageIndex + 1) + " of " + pages.length;
    root.appendChild(pageLabel);

    var spread = document.createElement("article");
    spread.className = page.image_url ? "book-spread book-spread-illustrated" : "book-spread book-spread-text";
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
    tokensForPage(payload.tokens, page.page_num).forEach(function (token, idx, all) {
      if (token.kind === "word" && mode === "admin") {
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
    root.appendChild(spread);

    if (typeof options.onAdminImage === "function") {
      root.appendChild(renderAdminImageTools(page, options));
    }

    if (payload.book.pdf_drive_url) {
      var pdf = document.createElement("p");
      var link = document.createElement("a");
      link.href = payload.book.pdf_drive_url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.className = "pdf-link";
      link.textContent = "Open PDF";
      pdf.appendChild(link);
      root.appendChild(pdf);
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
    bindPageKeys: bindPageKeys
  };
})(window);
