import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import archiver from "archiver";
import * as esbuild from "esbuild";
import { minify as minifyHtml } from "html-minifier-terser";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");
const RELEASE_DIR = path.join(ROOT, "release");

const POPUP_SCRIPTS = [
  "utils/locales/en.js",
  "utils/locales/vi.js",
  "utils/locales/zh.js",
  "utils/i18n.js",
  "utils/helpers.js",
  "popup.js",
];

// Loaded by path at runtime (offscreen page, workers, WebAssembly), so the manifest does not list them
const OFFSCREEN_HTML = "offscreen/asr.html";
const OFFSCREEN_SCRIPTS = [
  "offscreen/asr-model.js",
  "offscreen/asr.js",
  "offscreen/asr-worker.js",
  "offscreen/model-download-worker.js",
  "offscreen/sample-clock.js",
];
const OFFSCREEN_VENDOR_DIR = "vendor/sherpa-onnx";

const EXTRA_CSS_FILES = ["assets/css/styles.css"];

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readUtf8(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function writeDist(relPath, content) {
  const fullPath = path.join(DIST_DIR, relPath);
  ensureDir(path.dirname(fullPath));
  fs.writeFileSync(fullPath, content);
}

function copyDist(relPath) {
  const srcPath = path.join(ROOT, relPath);
  const destPath = path.join(DIST_DIR, relPath);
  ensureDir(path.dirname(destPath));
  fs.copyFileSync(srcPath, destPath);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(2)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

async function buildJsBundle(files, { wrapIife = true } = {}) {
  const rawCombined = files
    .map((file) => readUtf8(file).trim())
    .join(";\n");

  const source = wrapIife ? `(() => {\n${rawCombined}\n})();` : rawCombined;

  const minified = await esbuild.transform(source, {
    loader: "js",
    minify: true,
    target: "chrome114",
    drop: ["debugger"],
    pure: ["console.log", "console.debug"],
  });

  return minified.code;
}

async function buildCss(relPath) {
  const css = readUtf8(relPath);
  const result = await esbuild.transform(css, {
    loader: "css",
    minify: true,
    target: "chrome114",
  });
  writeDist(relPath, result.code);
}

async function buildPopupHtml() {
  const html = readUtf8("index.html");
  const scriptBlockRegex =
    /(?:<script\s+src="(?:utils\/[^"]+|popup\.js)"><\/script>\s*)+/i;

  if (!scriptBlockRegex.test(html)) {
    throw new Error("Could not locate popup script tags in index.html");
  }

  const rewritten = html.replace(
    scriptBlockRegex,
    '<script src="popup.js"></script>\n  ',
  );

  const minified = await minifyHtml(rewritten, {
    collapseWhitespace: true,
    removeComments: true,
    removeRedundantAttributes: true,
    removeEmptyAttributes: true,
    minifyCSS: true,
    minifyJS: true,
  });

  writeDist("index.html", minified);
}

function copyIcons() {
  const iconsDir = path.join(ROOT, "assets/icons");
  for (const entry of fs.readdirSync(iconsDir)) {
    if (!entry.endsWith(".png")) continue;
    copyDist(path.join("assets/icons", entry));
  }
}

async function buildBackgroundAndOffscreen(manifest) {
  for (const file of [manifest.background.service_worker, ...OFFSCREEN_SCRIPTS]) {
    writeDist(file, await buildJsBundle([file], { wrapIife: false }));
  }
  copyDist(OFFSCREEN_HTML);
  for (const name of fs.readdirSync(path.join(ROOT, OFFSCREEN_VENDOR_DIR))) {
    copyDist(path.join(OFFSCREEN_VENDOR_DIR, name));
  }
}

function verifyDist(manifest) {
  const backgroundScript = manifest.background?.service_worker;
  const referencedFiles = new Set([
    OFFSCREEN_HTML,
    ...OFFSCREEN_SCRIPTS,
    ...(backgroundScript ? [backgroundScript] : []),
  ]);

  if (manifest.action?.default_popup) {
    referencedFiles.add(manifest.action.default_popup);
  }
  for (const iconPath of Object.values(manifest.icons || {})) {
    referencedFiles.add(iconPath);
  }
  for (const iconPath of Object.values(manifest.action?.default_icon || {})) {
    referencedFiles.add(iconPath);
  }
  for (const cs of manifest.content_scripts || []) {
    for (const cssPath of cs.css || []) referencedFiles.add(cssPath);
    for (const jsPath of cs.js || []) referencedFiles.add(jsPath);
  }

  for (const relPath of referencedFiles) {
    const fullPath = path.join(DIST_DIR, relPath);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Manifest references missing file in dist/: ${relPath}`);
    }
  }

  // Verify JS syntax & Manifest V3 CSP compliance (no eval / new Function)
  const jsToVerify = new Set(["popup.js", backgroundScript, ...OFFSCREEN_SCRIPTS]);
  for (const cs of manifest.content_scripts || []) {
    for (const jsPath of cs.js || []) {
      if (!jsPath.startsWith("vendor/")) {
        jsToVerify.add(jsPath);
      }
    }
  }

  for (const jsFile of jsToVerify) {
    const code = fs.readFileSync(path.join(DIST_DIR, jsFile), "utf8");
    new Function(code);
    if (/\beval\s*\(/.test(code) || /\bnew\s+Function\s*\(/.test(code)) {
      throw new Error(
        `CSP violation detected in dist/${jsFile}: contains eval() or new Function()`,
      );
    }
  }
}

function createZip(sourceDir, outZipPath) {
  return new Promise((resolve, reject) => {
    ensureDir(path.dirname(outZipPath));
    const output = fs.createWriteStream(outZipPath);
    const archive = archiver("zip", { zlib: { level: 9 } });

    output.on("close", () => resolve(archive.pointer()));
    archive.on("warning", (err) => {
      if (err.code === "ENOENT") console.warn(err);
      else reject(err);
    });
    archive.on("error", reject);

    archive.pipe(output);
    archive.directory(sourceDir, false);
    archive.finalize();
  });
}

function computeSha256(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function getDirectorySize(dirPath) {
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) total += getDirectorySize(full);
    else total += fs.statSync(full).size;
  }
  return total;
}

async function main() {
  const startMs = Date.now();
  console.log("\n🚀 Building LoopieCut (Minified & Bundled)\n");

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  ensureDir(DIST_DIR);

  const manifest = JSON.parse(readUtf8("manifest.json"));
  const version = manifest.version || "1.0.0";

  // 1. Bundle & minify content_scripts (supports both MAIN-world and ISOLATED-world entries)
  const distContentScripts = [];
  const copiedVendors = new Set();

  for (const entry of manifest.content_scripts || []) {
    const jsList = entry.js || [];
    const vendorFiles = jsList.filter((f) => f.startsWith("vendor/"));
    const appFiles = jsList.filter((f) => !f.startsWith("vendor/"));

    for (const vf of vendorFiles) {
      if (!copiedVendors.has(vf)) {
        copyDist(vf);
        copiedVendors.add(vf);
      }
    }

    if (entry.world === "MAIN") {
      const outName = appFiles.length === 1 ? appFiles[0] : "main-world.js";
      if (appFiles.length > 0) {
        const bundle = await buildJsBundle(appFiles, { wrapIife: false });
        writeDist(outName, bundle);
      }
      distContentScripts.push({
        ...entry,
        js: [...vendorFiles, ...(appFiles.length > 0 ? [outName] : [])],
      });
    } else {
      const contentBundle = await buildJsBundle(appFiles, { wrapIife: true });
      writeDist("content.js", contentBundle);
      distContentScripts.push({
        ...entry,
        js: [...vendorFiles, "content.js"],
      });
    }
  }

  // 2. Bundle & minify popup scripts
  const popupBundle = await buildJsBundle(POPUP_SCRIPTS, { wrapIife: true });
  writeDist("popup.js", popupBundle);

  await buildBackgroundAndOffscreen(manifest);

  // 3. Minify all CSS files referenced by popup & manifest, copy icons, rewrite manifest.json
  const cssFiles = new Set(EXTRA_CSS_FILES);
  for (const cs of manifest.content_scripts || []) {
    for (const cssPath of cs.css || []) {
      cssFiles.add(cssPath);
    }
  }
  for (const cssPath of cssFiles) {
    await buildCss(cssPath);
  }
  await buildPopupHtml();
  copyIcons();

  const distManifest = {
    ...manifest,
    content_scripts: distContentScripts,
  };
  writeDist("manifest.json", JSON.stringify(distManifest));

  // Verify dist integrity & MV3 CSP compliance
  verifyDist(distManifest);

  // 4. Zip with maximum compression
  const zipName = `loopie-cut-v${version}.zip`;
  const zipPath = path.join(RELEASE_DIR, zipName);
  const zipSize = await createZip(DIST_DIR, zipPath);
  const sha256 = computeSha256(zipPath);

  const distTotal = getDirectorySize(DIST_DIR);
  const elapsed = ((Date.now() - startMs) / 1000).toFixed(2);

  console.log("Build summary:");
  console.log(`  dist/content.js      ${formatBytes(fs.statSync(path.join(DIST_DIR, "content.js")).size)}`);
  console.log(`  dist/popup.js        ${formatBytes(fs.statSync(path.join(DIST_DIR, "popup.js")).size)}`);
  console.log(`  dist/vendor/lame.js  ${formatBytes(fs.statSync(path.join(DIST_DIR, "vendor/lame.min.js")).size)}`);
  console.log(`  dist/ total          ${formatBytes(distTotal)}`);
  console.log(`  release/${zipName}  ${formatBytes(zipSize)}`);
  console.log(`  SHA-256              ${sha256}`);
  console.log(`\n✅ Done in ${elapsed}s\n`);
}

main().catch((err) => {
  console.error("\n❌ Build failed:", err);
  process.exit(1);
});
