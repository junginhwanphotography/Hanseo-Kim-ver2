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
      const gap = width < 680 ? 28 : 36;
      const colWidth = (width - gap * (columns - 1)) / columns;
      const heights = Array(columns).fill(0);
      items.forEach((item) => {
        item.style.width = colWidth + "px";
        const col = heights.indexOf(Math.min.apply(null, heights));
        item.style.left = col * (colWidth + gap) + "px";
        item.style.top = heights[col] + "px";
        heights[col] += item.offsetHeight + gap;
      });
      board.style.height = Math.max.apply(null, heights) - gap + "px";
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
