const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInContext } = require("node:vm");
const { JSDOM } = require("jsdom");

// Loads popup.html and its scripts with an in-memory chrome.storage.sync.
// Storage callbacks run as microtasks, like Chrome's, after popup.js has
// finished its top-level declarations.
function setupPopup(storage) {
  const html = readFileSync("src/popup.html", "utf8").replace(/<script\b[^>]*><\/script>/g, "");
  const dom = new JSDOM(html, { url: "https://popup.test/popup.html", runScripts: "outside-only" });
  const { window } = dom;
  const store = structuredClone(storage);
  const later = (cb, value) => queueMicrotask(() => cb?.(value));
  window.chrome = {
    i18n: { getMessage: () => "", getUILanguage: () => "en" },
    runtime: {},
    storage: {
      sync: {
        get: (_keys, cb) => later(cb, structuredClone(store)),
        set: (patch, cb) => { Object.assign(store, structuredClone(patch)); later(cb); },
        remove: (keys, cb) => { [].concat(keys).forEach((key) => delete store[key]); later(cb); },
      },
      onChanged: { addListener() {} },
    },
    tabs: { query: (_query, cb) => later(cb, []), sendMessage() {}, create() {} },
  };
  for (const file of ["utils.js", "popup.js"]) {
    runInContext(readFileSync(`src/${file}`, "utf8"), dom.getInternalVMContext());
  }
  return { window, store };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

function folderRow(document, name) {
  return [...document.querySelectorAll(".bm-row.is-folder")]
    .find((row) => row.querySelector(".bm-row-title")?.textContent === name);
}

test("a root folder offers one level of subfolders and lists them", async () => {
  const { window, store } = setupPopup({
    bookmarkSchemaVersion: 2,
    bookmarkFolders: {
      fld_work: { id: "fld_work", name: "Work", parentId: null, order: 0, createdAt: "2026-12-01T00:00:00Z" },
    },
  });
  const { document } = window;
  await settle();
  const newSubfolder = document.querySelector('[data-bm-action="new-subfolder"]');

  folderRow(document, "Work").click();
  assert.notEqual(newSubfolder.style.display, "none", "root folder menu offers New subfolder");

  newSubfolder.click();
  const input = document.querySelector("#bmListInlineArea .bm-inline-input");
  input.value = "Clients";
  input.dispatchEvent(new window.Event("input"));
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter" }));
  await settle();

  const child = Object.values(store.bookmarkFolders).find((folder) => folder.name === "Clients");
  assert.equal(child?.parentId, "fld_work");
  const childRow = folderRow(document.getElementById("bmListBody"), "Clients");
  assert.ok(childRow, "the parent folder lists its subfolder");

  childRow.click();
  assert.equal(newSubfolder.style.display, "none", "subfolders can't nest further");
  assert.equal(document.querySelectorAll("#bmListBody .bm-row.is-folder").length, 0);
});
