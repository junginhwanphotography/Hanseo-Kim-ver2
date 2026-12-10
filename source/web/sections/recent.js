(function () {
  /** Folder `영월_2019` → year + title. No year suffix → title only. Never invent a year. */
  function partsFromId(id) {
    const raw = String(id || "").normalize("NFC").trim();
    const plain = raw.startsWith("_") ? raw.slice(1) : raw;
    let match = plain.match(/^(.+)_(\d{4}(?:\s*[-–—]\s*\d{4})?)$/u);
    if (match && !/^\d{4}(?:\s*[-–—]\s*\d{4})?$/.test(match[1].trim())) {
      return {
        year: match[2].replace(/\s*[-–—]\s*/g, "-"),
        title: match[1].trim() || plain,
      };
    }
    // Legacy `2019_영월`
    match = plain.match(/^(\d{4}(?:\s*[-–—]\s*\d{4})?)_(.+)$/u);
    if (match) {
      return {
        year: match[1].replace(/\s*[-–—]\s*/g, "-"),
        title: match[2].trim() || plain,
      };
    }
    return { year: "", title: plain };
  }

  function list(root, projects) {
    root.replaceChildren();
    if (!projects.length) {
      const empty = document.createElement("p");
      empty.className = "site-message";
      empty.textContent = "No pictures yet.";
      root.appendChild(empty);
      return { destroy() {} };
    }
    const listEl = document.createElement("div");
    listEl.className = "recent-list";
    const preview = document.createElement("div");
    preview.className = "recent-preview";
    preview.setAttribute("aria-hidden", "true");
    const frame = document.createElement("div");
    frame.className = "recent-preview-frame";
    const previewImg = document.createElement("img");
    previewImg.alt = "";
    previewImg.addEventListener("load", () => {
      previewImg.classList.toggle("is-landscape", previewImg.naturalWidth > previewImg.naturalHeight);
    });
    frame.appendChild(previewImg);
    preview.appendChild(frame);
    const canHover = window.matchMedia("(hover: hover)").matches;

    function showPreview(src) {
      if (!canHover || !src) return;
      if (previewImg.getAttribute("src") !== src) previewImg.src = src;
      preview.classList.remove("is-on");
      void preview.offsetWidth;
      preview.classList.add("is-on");
    }

    function hidePreview() {
      preview.classList.remove("is-on");
    }

    let sawLayoutTest = false;
    projects.forEach((project) => {
      const id = String(project.id || "").normalize("NFC");
      const parts = partsFromId(id);
      const isLayoutTest = /^레이아웃 테스트\d/.test(parts.title);
      const row = document.createElement("a");
      row.className = "recent-row";
      if (parts.year) row.classList.add("has-year");
      if (isLayoutTest && !sawLayoutTest) {
        row.classList.add("is-spaced-top");
        sawLayoutTest = true;
      }
      if (parts.title === "레이아웃 테스트4" || id === "레이아웃 테스트4") {
        row.classList.add("is-spaced-top");
      }
      row.href = "#photographs/" + encodeURIComponent(project.id);

      const year = document.createElement("span");
      year.className = "recent-year";
      if (parts.year) year.textContent = parts.year;

      const main = document.createElement("span");
      main.className = "recent-main";
      const title = document.createElement("span");
      title.className = "recent-title";
      title.textContent = parts.title || id;
      main.appendChild(title);
      if (project.text) {
        const text = document.createElement("span");
        text.className = "recent-text";
        text.textContent = project.text;
        main.appendChild(text);
      }
      const label = [parts.year, parts.title || id].filter(Boolean).join(" ");
      if (label) row.setAttribute("aria-label", label);
      row.append(year, main);

      const dark = document.documentElement.classList.contains("is-dark");
      const themed =
        (dark ? project.imagesDark : project.imagesLight) ||
        project.images ||
        [];
      const fallback = project.images || [];
      const coverPool = themed.length ? themed : fallback;
      const thumb =
        window.HanseoTags && window.HanseoTags.coverFromImages
          ? window.HanseoTags.coverFromImages(coverPool) ||
            window.HanseoTags.coverFromImages(fallback)
          : coverPool[0] || (fallback && fallback[0]);
      if (thumb) {
        row.addEventListener("mouseenter", () => showPreview(thumb));
        row.addEventListener("mouseleave", hidePreview);
      }
      listEl.appendChild(row);
    });
    root.append(listEl, preview);
    return {
      destroy() {
        hidePreview();
      },
    };
  }

  window.HanseoRecent = { list };
})();
