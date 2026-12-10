(function () {
  /** Folder `영월_2019` → title only on the books index (year shows inside the book). */
  function titleFromId(id) {
    const raw = String(id || "").normalize("NFC").trim();
    const plain = raw.startsWith("_") ? raw.slice(1) : raw;
    let match = plain.match(/^(.+)_(\d{4}(?:\s*[-–—]\s*\d{4})?)$/u);
    if (match && !/^\d{4}(?:\s*[-–—]\s*\d{4})?$/.test(match[1].trim())) {
      return match[1].trim() || plain;
    }
    match = plain.match(/^(\d{4}(?:\s*[-–—]\s*\d{4})?)_(.+)$/u);
    if (match) return match[2].trim() || plain;
    return plain;
  }

  function columnsFor(width) {
    if (width < 980) return 2;
    return 4;
  }

  function coverThumbUrl(src) {
    const parts = String(src || "")
      .normalize("NFC")
      .split("/")
      .filter(Boolean);
    if (parts.length < 3) return "";
    let collectionId = parts[1];
    let file = parts[parts.length - 1];
    try {
      collectionId = decodeURIComponent(collectionId);
      file = decodeURIComponent(file);
    } catch (error) {
      // Keep raw path segments when the URL is not encoded.
    }
    const stem = file.replace(/\.[^.]+$/, "");
    if (!collectionId || !stem) return "";
    return (
      "thumbs/books/" +
      encodeURIComponent(collectionId) +
      "/" +
      encodeURIComponent(stem) +
      ".sm.webp?v=8"
    );
  }

  function list(root, projects) {
    root.replaceChildren();
    if (!projects.length) {
      const empty = document.createElement("p");
      empty.className = "site-message";
      empty.textContent = "No books yet.";
      root.appendChild(empty);
      return { destroy() {} };
    }
    const board = document.createElement("div");
    board.className = "books";
    const items = projects.map((project) => {
      const item = document.createElement("article");
      item.className = "book";
      const thumb = document.createElement("a");
      thumb.className = "book-thumb";
      thumb.href = "#books/" + encodeURIComponent(project.id);
      const img = document.createElement("img");
      const cover =
        window.HanseoTags && window.HanseoTags.coverFromImages
          ? window.HanseoTags.coverFromImages(project.images)
          : project.images && project.images[0];
      const preview = coverThumbUrl(cover) || cover || "";
      const displayTitle = titleFromId(project.id) || project.title || project.id;
      img.src = preview;
      img.alt = displayTitle;
      img.decoding = "async";
      img.loading = "lazy";
      if (cover && preview !== cover) {
        img.addEventListener("error", () => {
          if (img.dataset.fellBack) return;
          img.dataset.fellBack = "1";
          img.src = cover;
        });
      }
      thumb.appendChild(img);
      const title = document.createElement("a");
      title.className = "book-title";
      title.href = thumb.href;
      title.textContent = displayTitle;
      item.append(thumb, title);
      board.appendChild(item);
      img.addEventListener("load", layout);
      return item;
    });
    root.appendChild(board);

    function layout() {
      const width = board.clientWidth;
      if (!width) return;
      const columns = columnsFor(width);
      const gap = width < 680 ? "28px" : "36px";
      // Row-major grid so createdAt order reads left→right, top→bottom.
      // (Old masonry packed into the shortest column and scrambled the sequence.)
      board.style.gridTemplateColumns = "repeat(" + columns + ", minmax(0, 1fr))";
      board.style.gap = gap;
      items.forEach((item) => {
        item.style.left = "";
        item.style.top = "";
        item.style.width = "";
      });
      board.style.height = "";
    }

    window.addEventListener("resize", layout);
    layout();
    return {
      destroy() {
        window.removeEventListener("resize", layout);
      },
    };
  }

  window.HanseoBooks = { list };
})();
