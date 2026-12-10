/**
 * collections 변경 감지 → images.json·collections.json 갱신만 (Git/서버 없음)
 * 폴더 이름이 _ 로 시작하면 "맨 위 + 간격" 컬렉션으로 표시됩니다.
 */

const fs = require("fs").promises;
const path = require("path");
const { execSync } = require("child_process");
const { generateSitemap } = require("./generate-sitemap.js");

const {
  PROJECT: ROOT,
  WEB,
  RECENT_LIGHT_DIR,
  RECENT_DARK_DIR,
  BOOKS_DIR,
  BOOKS_JSON,
  COLLECTIONS_URL_LIGHT,
  COLLECTIONS_URL_DARK,
} = require("./paths");

const THEME_ROOTS = [
  { dir: RECENT_LIGHT_DIR, url: COLLECTIONS_URL_LIGHT },
  { dir: RECENT_DARK_DIR, url: COLLECTIONS_URL_DARK },
];
const {
  optimizeCollectionPhotos,
  summarize,
  loadOptCache,
  saveOptCache,
} = require("./optimize-photos");
const { buildAllWall } = require("./build-all-wall");
const { buildGridThumbs } = require("./build-grid-thumbs");
const { comparePhotoNames, parseCollectionFolderName } = require("./photo-name");
const IMAGE_EXT = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"];
/** 맨 위에 간격을 두는 컬렉션: 폴더 이름이 이 문자로 시작 */
const TOP_COLLECTION_PREFIX = "_";
/** Non-test collections always use the home scatter format. */
const COLLECTION_LAYOUT = "scatter";

function isLayoutTestCollection(id) {
  const title = parseCollectionFolderName(canon(id)).title;
  return /^레이아웃 테스트[1-6]$/.test(title);
}

/** Stable seed so each collection's scatter pack differs; set once, never re-roll on file edits. */
function hashLayoutSeed(id, createdAt) {
  const text = String(id || "") + "|" + String(createdAt || "");
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 1;
}

function readLayoutSeed(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n >>> 0;
}

function isImage(name) {
  return IMAGE_EXT.includes(path.extname(name).toLowerCase());
}

/** 파일명 stem이 background(오타 bsckground 포함)면 페이지 배경용 */
function isBackgroundFile(name) {
  const stem = path.parse(name).name.toLowerCase();
  return stem === "background" || stem === "bsckground";
}

/** bg- 접두사 씬 에셋(기차·랜드 등)은 갤러리에서 제외 */
function isSceneAssetFile(name) {
  const stem = path.parse(name).name.toLowerCase();
  return stem.startsWith("bg-");
}

function isGalleryExcludedFile(name) {
  return isBackgroundFile(name) || isSceneAssetFile(name);
}

/** bsckground.* → background.* 로 통일 (확장자 유지) */
async function normalizeBackgroundFilename(dir) {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const bgLike = entries.filter(
      (e) => e.isFile() && isImage(e.name) && isBackgroundFile(e.name)
    );
    if (!bgLike.length) return null;
    const canonical = bgLike.find(
      (e) => path.parse(e.name).name.toLowerCase() === "background"
    );
    const typo = bgLike.find(
      (e) => path.parse(e.name).name.toLowerCase() === "bsckground"
    );
    if (typo && !canonical) {
      const ext = path.extname(typo.name);
      const dest = path.join(dir, `background${ext}`);
      await fs.rename(path.join(dir, typo.name), dest);
      return `background${ext}`;
    }
    return canonical ? canonical.name : bgLike[0].name;
  } catch {
    return null;
  }
}

/** macOS may store Hangul as NFD; catalog/Pages use NFC. Rename on disk when needed. */
async function ensureNfcCollectionDirs() {
  for (const root of THEME_ROOTS) {
    let entries = [];
    try {
      entries = await fs.readdir(root.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const nfc = canon(entry.name);
      if (entry.name === nfc) continue;
      const from = path.join(root.dir, entry.name);
      const tmp = path.join(root.dir, `.__nfc__${Date.now()}`);
      const to = path.join(root.dir, nfc);
      try {
        await fs.rename(from, tmp);
        await fs.rename(tmp, to);
        console.log(`🔤 폴더명 NFC 정규화: ${entry.name} → ${nfc}`);
      } catch (err) {
        try {
          await fs.rename(tmp, from);
        } catch {
          // best effort restore
        }
        console.error(`❌ 폴더명 NFC 정규화 실패 (${entry.name}):`, err.message);
      }
    }
  }
}

async function getCollectionDirs() {
  await ensureNfcCollectionDirs();
  const names = new Set();
  for (const root of THEME_ROOTS) {
    try {
      const entries = await fs.readdir(root.dir, { withFileTypes: true });
      entries
        .filter((e) => e.isDirectory() && !e.name.startsWith("."))
        .forEach((e) => names.add(canon(e.name)));
    } catch {
      // theme folder may be missing
    }
  }
  return [...names];
}

function createdMsFromStat(stat) {
  const birth = (stat.birthtimeMs || (stat.birthtime && stat.birthtime.getTime()) || 0);
  const mtime = (stat.mtimeMs || (stat.mtime && stat.mtime.getTime()) || 0);
  if (birth > 0) return birth;
  return mtime;
}

function createdMsFromIso(value) {
  if (!value) return 0;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : 0;
}

async function getCollectionCreatedMs() {
  const map = new Map();
  for (const root of THEME_ROOTS) {
    try {
      const entries = await fs.readdir(root.dir, { withFileTypes: true });
      await Promise.all(
        entries
          .filter((e) => e.isDirectory())
          .map(async (e) => {
            const stat = await fs.stat(path.join(root.dir, e.name));
            const ms = createdMsFromStat(stat);
            if (!map.has(e.name) || ms < map.get(e.name)) map.set(e.name, ms);
          })
      );
    } catch {
      // theme folder may be missing
    }
  }
  return map;
}

function canon(id) {
  return String(id).normalize("NFC");
}

function entryForFolder(byId, folderName, renameFrom) {
  if (byId.has(folderName)) return byId.get(folderName);
  const key = canon(folderName);
  for (const entry of byId.values()) {
    if (entry && canon(entry.id) === key) return entry;
  }
  const oldId = renameFrom && renameFrom.get(folderName);
  if (!oldId) return null;
  if (byId.has(oldId)) return byId.get(oldId);
  const oldKey = canon(oldId);
  for (const entry of byId.values()) {
    if (entry && canon(entry.id) === oldKey) return entry;
  }
  return null;
}

function detectRenames(oldIds, newIds) {
  const removed = oldIds.filter((id) => !newIds.includes(id));
  const added = newIds.filter((id) => !oldIds.includes(id));
  const map = new Map();
  if (removed.length === 1 && added.length === 1) {
    map.set(added[0], removed[0]);
    return map;
  }
  // Several renames at once, e.g. 영월 → 2019_영월: match by title after year_ prefix.
  const used = new Set();
  added.forEach((add) => {
    const parsed = parseCollectionFolderName(add);
    if (!parsed.year || !parsed.title) return;
    const hits = removed.filter(
      (old) => !used.has(old) && canon(parseCollectionFolderName(old).title) === canon(parsed.title)
    );
    if (hits.length !== 1) return;
    map.set(add, hits[0]);
    used.add(hits[0]);
  });
  return map;
}

async function getCollectionImageList(collectionId) {
  const names = new Set();
  for (const root of THEME_ROOTS) {
    const dir = path.join(root.dir, collectionId);
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      entries
        .filter((e) => e.isFile() && e.name !== "images.json" && isImage(e.name) && !isGalleryExcludedFile(e.name))
        .forEach((e) => names.add(e.name));
    } catch {
      // missing theme copy
    }
  }
  return [...names].sort(comparePhotoNames);
}

async function getCollectionJsonList(collectionId) {
  const names = new Set();
  let saw = false;
  for (const root of THEME_ROOTS) {
    const file = path.join(root.dir, collectionId, "images.json");
    try {
      const raw = await fs.readFile(file, "utf8");
      const data = JSON.parse(raw);
      const list = Array.isArray(data) ? data : data.images || [];
      saw = true;
      (list || [])
        .filter((item) => item && item.src)
        .forEach((item) => names.add(path.basename(item.src)));
    } catch {
      // missing theme copy
    }
  }
  if (!saw) return null;
  return [...names].sort(comparePhotoNames);
}

/** images.json 안의 src가 모두 현재 폴더명(id)과 일치하는지 검사. 이름 변경 시 false */
async function imagesJsonPathsMatchId(collectionId) {
  for (const root of THEME_ROOTS) {
    const file = path.join(root.dir, collectionId, "images.json");
    try {
      const raw = await fs.readFile(file, "utf8");
      const data = JSON.parse(raw);
      const list = Array.isArray(data) ? data : data.images || [];
      const srcList = (list || []).filter((item) => item && item.src).map((item) => item.src);
      if (srcList.length === 0) continue;
      const prefix = `${root.url}/${collectionId}/`;
      if (!srcList.every((src) => src.startsWith(prefix))) return false;
    } catch {
      // missing theme copy
    }
  }
  return true;
}

function photoOrderForCollection() {
  return "asc";
}

function sortPhotoNames(names, order) {
  const copy = [...names];
  copy.sort(comparePhotoNames);
  if (order !== "asc") copy.reverse();
  return copy;
}

function arraysEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

async function loadCollectionsJson() {
  const file = path.join(WEB, "collections.json");
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function saveCollectionsJson(list) {
  const file = path.join(WEB, "collections.json");
  await fs.writeFile(file, JSON.stringify(list, null, 2), "utf8");
}

function run(cmd, cwd = ROOT) {
  execSync(cmd, { cwd, stdio: "inherit", shell: true });
}

/** 컬렉션 폴더의 사진 목록을 읽어 images.json 생성/갱신 (프로세스 분리 없이 직접 실행) */
async function generateCollectionImagesJson(collectionId, photoOrder = "asc", themeRoot) {
  const root = themeRoot || THEME_ROOTS[0];
  const dir = path.join(root.dir, collectionId);
  const outFile = path.join(dir, "images.json");
  try {
    await fs.mkdir(dir, { recursive: true });
  } catch (e) {}
  const backgroundFile = await normalizeBackgroundFilename(dir);
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = sortPhotoNames(
    entries
      .filter((e) => e.isFile() && e.name !== "images.json" && isImage(e.name) && !isGalleryExcludedFile(e.name))
      .map((e) => e.name),
    photoOrder
  );
  const images = files.map((file) => ({
    src: `${root.url}/${collectionId}/${file}`,
    alt: path.parse(file).name,
  }));
  const data = {
    background: backgroundFile ? `${root.url}/${collectionId}/${backgroundFile}` : null,
    images,
  };
  await fs.writeFile(outFile, JSON.stringify(data, null, 2), "utf8");
  return { count: images.length, background: backgroundFile };
}

async function loadBooksJson() {
  try {
    const raw = await fs.readFile(BOOKS_JSON, "utf8");
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function saveBooksJson(list) {
  await fs.mkdir(WEB, { recursive: true });
  await fs.writeFile(BOOKS_JSON, JSON.stringify(list, null, 2) + "\n", "utf8");
}

async function ensureNfcBookDirs() {
  try {
    const entries = await fs.readdir(BOOKS_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const nfc = canon(entry.name);
      if (entry.name === nfc) continue;
      const from = path.join(BOOKS_DIR, entry.name);
      const to = path.join(BOOKS_DIR, nfc);
      const tmp = path.join(BOOKS_DIR, `.nfc-tmp-${Date.now()}-${Math.random().toString(16).slice(2)}`);
      try {
        await fs.rename(from, tmp);
        await fs.rename(tmp, to);
        console.log(`🔤 북 폴더명 NFC 정규화: ${entry.name} → ${nfc}`);
      } catch (err) {
        try {
          await fs.rename(tmp, from);
        } catch {
          // ignore rollback errors
        }
        console.error(`❌ 북 폴더명 NFC 정규화 실패 (${entry.name}):`, err.message);
      }
    }
  } catch {
    // books folder may be missing
  }
}

async function getBookDirs() {
  await ensureNfcBookDirs();
  try {
    const entries = await fs.readdir(BOOKS_DIR, { withFileTypes: true });
    return entries
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => canon(e.name));
  } catch {
    return [];
  }
}

async function folderCreatedIso(dir) {
  try {
    const stat = await fs.stat(dir);
    const ms = createdMsFromStat(stat) || Date.now();
    return new Date(ms).toISOString();
  } catch {
    return new Date().toISOString();
  }
}

/** Persist book folder createdAt once so edits/renames do not reshuffle the books page. */
async function syncBooksJson() {
  const bookDirs = await getBookDirs();
  let books = await loadBooksJson();
  const byId = new Map(books.map((b) => [b.id, b]));
  const renameFrom = detectRenames(
    books.map((b) => b.id),
    bookDirs
  );
  let changed = false;

  for (const [newId, oldId] of renameFrom) {
    const prev = entryForFolder(byId, oldId, null) || byId.get(oldId);
    if (!prev) continue;
    byId.delete(oldId);
    byId.delete(canon(oldId));
    const parsed = parseCollectionFolderName(newId);
    byId.set(newId, {
      ...prev,
      id: newId,
      name: parsed.title || prev.name || newId,
      ...(parsed.year ? { year: parsed.year } : {}),
    });
    if (!parsed.year) delete byId.get(newId).year;
    changed = true;
    console.log(`📘 북 이름 변경: ${oldId} → ${newId}`);
  }

  const folderKeys = new Set(bookDirs.map((id) => canon(id)));
  const kept = [...byId.values()].filter((b) => folderKeys.has(canon(b.id)));
  if (kept.length !== byId.size) {
    byId.clear();
    kept.forEach((b) => byId.set(b.id, b));
    changed = true;
    console.log("📘 삭제된 북 폴더 반영 (books.json 정리)");
  }

  for (const id of bookDirs) {
    const existing = entryForFolder(byId, id, renameFrom);
    if (existing && existing.createdAt) {
      if (!byId.has(id)) byId.set(id, { ...existing, id });
      const parsed = parseCollectionFolderName(id);
      const entry = byId.get(id);
      entry.name = parsed.title || entry.name || id;
      if (parsed.year) entry.year = parsed.year;
      else delete entry.year;
      continue;
    }
    const parsed = parseCollectionFolderName(id);
    const createdAt = (existing && existing.createdAt) || (await folderCreatedIso(path.join(BOOKS_DIR, id)));
    byId.set(id, {
      id,
      name: parsed.title || id,
      createdAt,
      ...(parsed.year ? { year: parsed.year } : {}),
    });
    changed = true;
    console.log(`📘 새 북 추가: ${id}`);
  }

  const ordered = [];
  for (const id of bookDirs) {
    const b = entryForFolder(byId, id, renameFrom) || byId.get(id);
    const parsed = parseCollectionFolderName(id);
    const createdAt = (b && b.createdAt) || (await folderCreatedIso(path.join(BOOKS_DIR, id)));
    const entry = {
      id,
      name: parsed.title || (b && b.name) || id,
      createdAt,
    };
    if (parsed.year) entry.year = parsed.year;
    byId.set(id, entry);
    ordered.push(entry);
  }
  ordered.sort((a, b) => {
    const aPrefix = a.id.startsWith(TOP_COLLECTION_PREFIX);
    const bPrefix = b.id.startsWith(TOP_COLLECTION_PREFIX);
    if (aPrefix !== bPrefix) return aPrefix ? -1 : 1;
    return createdMsFromIso(b.createdAt) - createdMsFromIso(a.createdAt);
  });

  const prev = JSON.stringify(books);
  const next = JSON.stringify(ordered);
  if (prev !== next) {
    await saveBooksJson(ordered);
    changed = true;
    console.log("📘 books.json 갱신 (생성일 기준 순서 고정)");
  }
  return changed;
}

async function runSync() {
  process.chdir(ROOT);
  console.log("📷 collections 동기화\n");
  console.log("   작업 폴더:", ROOT, "\n");

  let changed = false;
  if (await syncBooksJson()) changed = true;

  const collectionDirs = await getCollectionDirs();
  let collections = await loadCollectionsJson();
  const byId = new Map(collections.map((c) => [c.id, c]));
  const renameFrom = detectRenames(
    collections.map((c) => c.id),
    collectionDirs
  );

  // Apply year_/rename map first so createdAt survives. Dropping old ids before this
  // made `2019_영월` look brand new and broke ordering.
  for (const [newId, oldId] of renameFrom) {
    const prev = entryForFolder(byId, oldId, null) || byId.get(oldId);
    if (!prev) continue;
    byId.delete(oldId);
    byId.delete(canon(oldId));
    const parsed = parseCollectionFolderName(newId);
    byId.set(newId, {
      ...prev,
      id: newId,
      name: parsed.title || prev.name || newId,
      path: `collection.html?collection=${encodeURIComponent(newId)}`,
      ...(parsed.year ? { year: parsed.year } : {}),
    });
    changed = true;
    console.log(`📁 컬렉션 이름 변경: ${oldId} → ${newId}`);
  }

  const folderKeys = new Set(collectionDirs.map((id) => canon(id)));
  const kept = [...byId.values()].filter((c) => folderKeys.has(canon(c.id)));
  if (kept.length !== byId.size) {
    byId.clear();
    kept.forEach((c) => byId.set(c.id, c));
    changed = true;
    console.log("📁 삭제된 컬렉션 폴더 반영 (collections.json 정리)");
  }

  const newIds = new Set();
  for (const id of collectionDirs) {
    const existing = entryForFolder(byId, id, renameFrom);
    if (existing && existing.createdAt) {
      if (!byId.has(id)) byId.set(id, { ...existing, id });
      continue;
    }
    newIds.add(id);
    const parsed = parseCollectionFolderName(id);
    byId.set(id, {
      id,
      name: parsed.title || id,
      path: `collection.html?collection=${encodeURIComponent(id)}`,
      photoOrder: "asc",
      createdAt: (existing && existing.createdAt) || new Date().toISOString(),
      ...(parsed.year ? { year: parsed.year } : {}),
    });
    changed = true;
    console.log(`📁 새 컬렉션 추가: ${id}`);
  }

  // 한 번 기록한 createdAt만 순서를 정한다. 폴더 생성일·수정일·배포 시각은 쓰지 않는다.
  // Non-test collections always use home scatter; layoutSeed is set once and kept on file edits.
  const ordered = [];
  for (const id of collectionDirs) {
    const c = entryForFolder(byId, id, renameFrom);
    const createdAt = (c && c.createdAt) || new Date().toISOString();
    const parsedName = parseCollectionFolderName(id);
    const entry = {
      ...c,
      id,
      // Keep display name in sync with `컬렉션_년도` folders; id stays the full folder name.
      name: parsedName.title || (c && c.name) || id,
      path: `collection.html?collection=${encodeURIComponent(id)}`,
      photoOrder: photoOrderForCollection(c, newIds.has(id) && !renameFrom.has(id)),
      createdAt,
    };
    if (parsedName.year) entry.year = parsedName.year;
    else delete entry.year;
    if (isLayoutTestCollection(id)) {
      delete entry.layout;
      delete entry.layoutSeed;
    } else {
      entry.layout = COLLECTION_LAYOUT;
      const keptSeed = readLayoutSeed(c && c.layoutSeed);
      if (keptSeed) {
        entry.layoutSeed = keptSeed;
      } else {
        entry.layoutSeed = hashLayoutSeed(id, createdAt);
        changed = true;
        console.log(`🧩 컬렉션 scatter 시드 배정: ${id} → ${entry.layoutSeed}`);
      }
      if (!c || c.layout !== COLLECTION_LAYOUT) {
        changed = true;
        console.log(`🧩 컬렉션 레이아웃: ${id} → ${COLLECTION_LAYOUT}`);
      }
    }
    byId.set(id, entry);
    ordered.push(entry);
  }
  ordered.sort((a, b) => {
    const aPrefix = a.id.startsWith(TOP_COLLECTION_PREFIX);
    const bPrefix = b.id.startsWith(TOP_COLLECTION_PREFIX);
    if (aPrefix !== bPrefix) return aPrefix ? -1 : 1;
    return createdMsFromIso(b.createdAt) - createdMsFromIso(a.createdAt);
  });
  await saveCollectionsJson(ordered);

  // 모든 컬렉션의 images.json을 매번 재생성 (사진 추가/삭제/변경 반영)
  const optCache = await loadOptCache();
  for (const id of collectionDirs) {
    const entry = byId.get(id);
    const photoOrder = photoOrderForCollection(entry, newIds.has(id));
    for (const root of THEME_ROOTS) {
      const themeDir = path.join(root.dir, id);
      try {
        await fs.access(themeDir);
      } catch {
        continue;
      }
      try {
        const compressed = await optimizeCollectionPhotos(themeDir, optCache);
        summarize(`${id}/${root.url}`, compressed);
        if (compressed.changed) changed = true;
        const { count, background } = await generateCollectionImagesJson(id, photoOrder, root);
        const bgNote = background ? `, 배경 ${background}` : "";
        console.log(`🖼 컬렉션 "${id}" (${root.url}) → images.json 갱신 (${count}개 이미지${bgNote})`);
        changed = true;
      } catch (err) {
        console.error(`❌ 컬렉션 "${id}" (${root.url}) images.json 생성 실패:`, err.message);
      }
    }
  }
  await saveOptCache(optCache);

  try {
    const wall = await buildAllWall(ordered);
    if (wall && wall.changed) changed = true;
  } catch (err) {
    console.error("❌ 전체 사진 벽 생성 실패:", err.message);
  }

  try {
    const thumbs = await buildGridThumbs();
    if (thumbs && thumbs.written) changed = true;
  } catch (err) {
    console.error("❌ 그리드 썸네일 생성 실패:", err.message);
  }

  if (!changed) {
    console.log("\n✅ 적용할 변경 없음 (컬렉션 폴더 없음).");
  } else {
    console.log("\n✅ 모든 컬렉션 갱신 완료.");
  }

  await generateSitemap({ bumpLastmod: changed });

  return changed;
}

module.exports = { runSync };
