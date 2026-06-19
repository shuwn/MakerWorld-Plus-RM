#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const manifestPath = path.join(root, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const version = manifest.version;
const packageName = `makerworld-plus-${version}`;
const distDir = path.join(root, "dist");
const stagingDir = path.join(distDir, packageName);
const zipPath = path.join(distDir, `${packageName}.zip`);

const packageEntries = [
    "_locales",
    "calculations.js",
    "content.js",
    "i18n.js",
    "icon128.png",
    "icon48.png",
    "icon64.png",
    "manifest.json",
    "options.html",
    "options.js",
    "popup.html",
    "popup.js",
    "popupImages",
    "route-controller.js",
    "routes.js",
    "storage.js"
];

function assertExists(relativePath) {
    const absolutePath = path.join(root, relativePath);
    if (!fs.existsSync(absolutePath)) {
        throw new Error(`Missing package entry: ${relativePath}`);
    }
}

function copyEntry(relativePath) {
    const source = path.join(root, relativePath);
    const target = path.join(stagingDir, relativePath);
    fs.cpSync(source, target, {
        recursive: true,
        filter: (sourcePath) => !path.basename(sourcePath).startsWith(".")
    });
}

function validateLocaleJson() {
    const localeRoot = path.join(root, "_locales");
    for (const localeDir of fs.readdirSync(localeRoot)) {
        if (localeDir.startsWith(".")) continue;
        if (!fs.statSync(path.join(localeRoot, localeDir)).isDirectory()) continue;

        const messagesPath = path.join(localeRoot, localeDir, "messages.json");
        const messages = JSON.parse(fs.readFileSync(messagesPath, "utf8"));
        if (!messages.extensionName?.message || !messages.extensionDescription?.message) {
            throw new Error(`Locale messages are incomplete: ${messagesPath}`);
        }
    }
}

function validateManifestScripts() {
    const scripts = manifest.content_scripts?.flatMap((contentScript) => contentScript.js || []) || [];
    for (const scriptPath of scripts) assertExists(scriptPath);
}

function checkJavaScriptSyntax() {
    const scripts = new Set([
        "options.js",
        "popup.js",
        "scripts/package-extension.js",
        "test/extension.test.js",
        ...(manifest.content_scripts?.flatMap((contentScript) => contentScript.js || []) || [])
    ]);

    for (const scriptPath of scripts) {
        execFileSync(process.execPath, ["--check", path.join(root, scriptPath)], { stdio: "inherit" });
    }
}

function createZip() {
    fs.mkdirSync(distDir, { recursive: true });
    fs.rmSync(stagingDir, { recursive: true, force: true });
    fs.rmSync(zipPath, { force: true });
    fs.mkdirSync(stagingDir, { recursive: true });

    for (const entry of packageEntries) {
        assertExists(entry);
        copyEntry(entry);
    }

    execFileSync("zip", ["-qr", zipPath, "."], { cwd: stagingDir, stdio: "inherit" });
}

execFileSync(process.execPath, [path.join(root, "test/extension.test.js")], { stdio: "inherit" });
validateLocaleJson();
validateManifestScripts();
checkJavaScriptSyntax();
createZip();

console.log(`Created ${zipPath}`);
console.log(`Staging folder: ${stagingDir}`);
