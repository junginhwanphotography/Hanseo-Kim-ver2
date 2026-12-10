/**
 * Filename helpers for gallery photos.
 * Example: thumbnail_4_sex.jpg → cover marker + number 4 + tag sex
 *
 * Collection folders: `Title_2025` or `Title_2022-2025`.
 * Legacy `2025_Title` is still parsed so renames keep createdAt.
 * A leading `_` still pins the collection; it is not part of the title.
 */

function gallerySortName(name) {
  return String(name || "").replace(/^thumbnail_/i, "");
}

function comparePhotoNames(a, b) {
  return gallerySortName(a).localeCompare(gallerySortName(b), "en", { numeric: true });
}

function isThumbnailName(name) {
  return /^thumbnail_/i.test(String(name || ""));
}

const YEAR_TOKEN = "(\\d{4}(?:\\s*[-–—]\\s*\\d{4})?)";

/** Parse `컬렉션_년도` (preferred) or legacy `년도_컬렉션` into { year, title }. */
function parseCollectionFolderName(id) {
  const raw = String(id || "").normalize("NFC").trim();
  const plain = raw.startsWith("_") ? raw.slice(1) : raw;

  // Preferred: Title_2025 / Title_2022-2025
  let match = plain.match(new RegExp("^(.+)_" + YEAR_TOKEN + "$", "u"));
  if (match) {
    const title = match[1].trim();
    const year = match[2].replace(/\s*[-–—]\s*/g, "-");
    // Reject legacy-looking "2019_영월" wrongly as title=2019 when year is Hangul — already
    // handled because year token must be digits. But "2019_2020" would be title=2019, year=2020.
    if (title && !new RegExp("^" + YEAR_TOKEN + "$", "u").test(title)) {
      return { year, title: title || plain };
    }
  }

  // Legacy: 2025_Title / 2022-2025_Title
  match = plain.match(new RegExp("^" + YEAR_TOKEN + "_(.+)$", "u"));
  if (match) {
    return {
      year: match[1].replace(/\s*[-–—]\s*/g, "-"),
      title: match[2].trim() || plain,
    };
  }

  return { year: "", title: plain };
}

module.exports = {
  gallerySortName,
  comparePhotoNames,
  isThumbnailName,
  parseCollectionFolderName,
};
