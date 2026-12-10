/**
 * Filename helpers for gallery photos.
 * Example: thumbnail_4_sex.jpg → cover marker + number 4 + tag sex
 *
 * Collection folders may be named `2025_Title` or `2022-2025_Title`.
 * A leading `_` still pins the collection; it is not part of the year.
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

/** Parse `년도_컬렉션` folder names into { year, title }. */
function parseCollectionFolderName(id) {
  const raw = String(id || "").normalize("NFC").trim();
  const plain = raw.startsWith("_") ? raw.slice(1) : raw;
  const match = raw.match(/^_?(\d{4}(?:\s*[-–—]\s*\d{4})?)_(.+)$/u);
  if (!match) return { year: "", title: plain };
  return {
    year: match[1].replace(/\s*[-–—]\s*/g, "-"),
    title: match[2].trim() || plain,
  };
}

module.exports = {
  gallerySortName,
  comparePhotoNames,
  isThumbnailName,
  parseCollectionFolderName,
};
