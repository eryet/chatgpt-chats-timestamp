const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { runInContext } = require("node:vm");
const { JSDOM } = require("jsdom");

function setup(html, fetch) {
  const dom = new JSDOM(html, { url: "https://chatgpt.com/c/chat-1", runScripts: "outside-only" });
  const { window } = dom;
  window.matchMedia = () => ({ matches: false });
  window.setTimeout = () => 0;
  window.setInterval = () => 0;
  window.fetch = fetch;
  window.TextDecoder = TextDecoder;
  for (const file of ["response-data.js", "utils.js", "page-data.js", "main.js"]) {
    runInContext(readFileSync(`src/${file}`, "utf8"), dom.getInternalVMContext());
  }
  return window;
}

function attach(element, ...props) {
  element.__reactFiber$test = props.reverse().reduce((parent, memoizedProps) =>
    ({ memoizedProps, return: parent }), null);
}

function message(id, role, content, create_time = 1790683200) {
  return { id, author: { role }, content: { parts: [content] }, create_time };
}

function modernPage() {
  const window = setup(`<title>Fixture chat</title>
    <div class="sidebar-item"><div><a data-interactive-row-link href="/c/chat-1" aria-label="Fixture chat"><span data-thread-title>Fixture chat</span></a></div></div>
    <div class="sidebar-item" data-app-action-sidebar-project-row data-app-action-sidebar-project-id="g-p-abc"></div>
    <main><div data-turn-key="user-1">
      <div data-chatgpt-search-message-ids="user-1" data-chatgpt-search-unit-key="fallback-turn-0:0:user"></div>
      <div data-chatgpt-search-message-ids="assistant-1 assistant-1" data-chatgpt-search-unit-key="fallback-turn-0:2:assistant"></div>
    </div></main>`);
  const elements = window.document.querySelectorAll("[data-chatgpt-search-message-ids]");
  // Shape confirmed by consolelog.txt: raw message objects are no longer passed
  // to these components, and both sentAtMs fields can be null for saved chats.
  const user = { type: "user-message", message: "Hello", messageId: "user-1",
    serverMessageId: "user-1", sentAtMs: null, chatGptImageAttachments: [], chatGptFileAttachments: [] };
  const assistant = { type: "assistant-message", content: "**Answer**", messageId: "assistant-1",
    latestMessageId: "assistant-1", sourceMessageIds: ["assistant-1"], sentAtMs: null, contentReferences: [] };
  const items = [user, { type: "chatgpt-reasoning-group", items: [], reasoningRecap: { content: "hidden" } }, assistant];
  attach(elements[0], {}, { item: user, items, index: 0 });
  attach(elements[1], {}, { item: assistant, items, index: 2 });
  window.chatgptTimestampResponseData = { getTime: id => ({ "user-1": 1790683200, "assistant-1": 1790683205 })[id] ?? null };
  // Live September layout: conversation data is 27 ancestors above the link.
  attach(window.document.querySelector("a"), ...Array.from({ length: 27 }, () => ({})), { conversation: {
    id: "chat-1", title: "Fixture chat", create_time: 1790683200, update_time: "2026-09-30T00:00:00Z",
  } });
  attach(window.document.querySelector("[data-app-action-sidebar-project-row]"),
    ...Array.from({ length: 23 }, () => ({})), { project: { gizmo: {
    id: "g-p-abc", created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-02T00:00:00Z",
  } } });
  return window;
}

test("updated layout renders each message with its own timestamp and no duplicates", () => {
  const window = modernPage();
  window.eval('userSettings.dateFormat = "iso"');
  window.addChatTimestamps();
  window.addChatTimestamps();
  const timestamps = window.document.querySelectorAll(".chatgpt-timestamp");
  assert.equal(timestamps.length, 2);
  assert.match(timestamps[0].textContent, /^#1/);
  assert.match(timestamps[1].textContent, /^#2/);
  assert.notEqual(timestamps[0].lastChild.textContent, timestamps[1].lastChild.textContent);
  window.close();
});

test("sidebar chat and project dates render on the row and honor settings", () => {
  const window = modernPage();
  window.eval('userSettings.dateFormat = "iso"; userSettings.hoverMode = "classic"');
  window.addSidebarTimestampsFiber();
  const row = window.document.querySelector(".sidebar-item");
  assert.ok(row.querySelector(":scope > .timestamp-stack-container"));
  assert.equal(window.document.querySelectorAll(".timestamp-stack-container").length, 2);
  assert.equal(row.style.height, "auto");
  window.setHoverExpanded(row, true);
  assert.equal(row.querySelector(".timestamp-secondary").style.display, "block");
  window.eval('userSettings.displayMode = "updated"; userSettings.hoverMode = "disabled"');
  window.addSidebarTimestampsFiber();
  assert.equal(row.querySelector(".timestamp-primary").textContent, "2026-09-30 00:00:00");
  assert.equal(row.querySelector(".timestamp-secondary").style.display, "none");
  window.close();
});

test("bookmark context works without timestamps or message React data", () => {
  const window = modernPage();
  window.eval("userSettings.chatTimestampEnabled = false");
  const elements = window.document.querySelectorAll("[data-chatgpt-search-message-ids]");
  delete elements[1].__reactFiber$test;
  const context = window.getChatContext();
  assert.equal(context.conversationId, "chat-1");
  assert.equal(context.title, "Fixture chat");
  assert.equal(context.isDraft, false);
  // This feature was intentionally removed upstream in v2.1.
  assert.equal(typeof window.scrollToTurn, "undefined");
  window.close();
});

test("all export formats preserve ordered content and normalize dates", () => {
  const window = modernPage();
  for (const format of ["markdown", "plain", "json"]) {
    const result = window.exportCurrentChat(format);
    assert.equal(result.success, true, result.message);
    assert.equal(result.messageCount, 2);
    assert.ok(result.content.includes("Hello"));
    assert.ok(result.content.includes("**Answer**"));
    assert.ok(!result.content.includes("hidden"));
  }
  const data = JSON.parse(window.exportCurrentChat("json").content);
  assert.equal(data.title, "Fixture chat");
  assert.equal(data.created, new Date(1790683200000).toISOString());
  assert.equal(data.messages[1].timestamp, new Date(1790683205000).toISOString());
  assert.deepEqual(data.messages.map(m => m.turn), [1, 2]);
  window.close();
});

test("legacy message and project layouts remain supported", () => {
  const window = setup('<a href="/g/g-p-abc-name/project" data-sidebar-item="true"></a><main><article data-testid="conversation-turn-8"><div data-message-id="old"></div></article></main>');
  const element = window.document.querySelector("[data-message-id]");
  attach(element, { message: message("old", "user", "Legacy") }, { turnIndex: 8 });
  attach(window.document.querySelector("a"), { gizmo: { gizmo: { id: "g-p-abc", created_at: "2025-01-01T00:00:00Z" } } });
  window.addChatTimestamps();
  window.addSidebarTimestampsFiber();
  assert.equal(element.querySelector(".chatgpt-turn-index").textContent, "#8");
  assert.equal(window.document.querySelectorAll(".timestamp-stack-container").length, 1);
  assert.equal(window.exportCurrentChat().success, true);
  window.close();
});

test("reused message elements refresh dates and settings remove timestamps", () => {
  const window = modernPage();
  window.addChatTimestamps();
  const element = window.document.querySelector("[data-chatgpt-search-message-ids]");
  const before = element.querySelector(".chatgpt-turn-time").textContent;
  attach(element, { message: message("user-1", "user", "Edited", "2026-10-01T00:00:00Z") });
  window.addChatTimestamps();
  assert.notEqual(element.querySelector(".chatgpt-turn-time").textContent, before);
  window.eval('userSettings.chatTimestampPosition = "right"');
  window.addChatTimestamps();
  assert.equal(element.firstChild.style.justifyContent, "flex-end");
  window.eval("userSettings.chatTimestampEnabled = false");
  window.addChatTimestamps();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 0);
  window.close();
});

test("invalid dates do not break ISO export and theme follows ChatGPT", () => {
  const window = modernPage();
  const element = window.document.querySelector("[data-chatgpt-search-message-ids]");
  attach(element, { message: message("user-1", "user", "Hello", "invalid") });
  window.document.documentElement.className = "dark";
  assert.equal(window.isDarkTheme(), true);
  window.document.documentElement.className = "chatgpt-theme";
  window.document.documentElement.setAttribute("data-theme", "dark");
  assert.equal(window.isDarkTheme(), true);
  window.eval('userSettings.dateFormat = "iso"');
  window.addChatTimestamps();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 1);
  assert.equal(window.exportCurrentChat("json").success, true);
  for (const value of [1790683200, 1790683200000, "1790683200", "2026-09-29T12:00:00Z"]) {
    assert.equal(window.parseTimestamp(value).toISOString(), "2026-09-29T12:00:00.000Z");
  }
  for (const value of [null, undefined, false, {}, [], "invalid", NaN, Infinity]) {
    assert.equal(window.parseTimestamp(value), null);
  }
  window.close();
});

test("new message items export attachments and use sentAtMs only when available", () => {
  const window = modernPage();
  window.chatgptTimestampResponseData = { getTime: () => null };
  const element = window.document.querySelector("[data-chatgpt-search-message-ids]");
  attach(element, { item: { type: "user-message", messageId: "user-1", message: "Photo and file",
    sentAtMs: 1790683200000, chatGptImageAttachments: [{ fileId: "image" }],
    chatGptFileAttachments: [{ name: "notes.txt" }] } });
  window.addChatTimestamps();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 1);
  const data = JSON.parse(window.exportCurrentChat("json").content);
  assert.match(data.messages[0].content, /\[Image\]/);
  assert.match(data.messages[0].content, /\[File: notes.txt\]/);
  assert.equal(data.messages[0].timestamp, "2026-09-29T12:00:00.000Z");
  assert.equal(data.messages[1].timestamp, null);
  window.close();
});

test("virtualized timeline exports unmounted messages and keeps visible numbering stable", () => {
  const window = modernPage();
  const visible = window.document.querySelectorAll("[data-chatgpt-search-message-ids]");
  const entries = [
    { turn: { items: [
      { type: "user-message", messageId: "older-user", message: "Earlier question", sentAtMs: null },
      { type: "chatgpt-reasoning-group", items: [] },
      { type: "assistant-message", messageId: "older-answer", content: "Earlier answer", sentAtMs: null },
    ] } },
    { turn: { items: [visible[0].__reactFiber$test.return.memoizedProps.item,
      visible[1].__reactFiber$test.return.memoizedProps.item] } },
  ];
  for (const element of visible) {
    element.__reactFiber$test.return.return = { memoizedProps: { entries }, return: null };
  }
  window.addChatTimestamps();
  assert.equal(visible[0].querySelector(".chatgpt-turn-index").textContent, "#3");
  assert.equal(visible[1].querySelector(".chatgpt-turn-index").textContent, "#4");
  const data = JSON.parse(window.exportCurrentChat("json").content);
  assert.equal(data.messageCount, 4);
  assert.deepEqual(data.messages.map(message => message.content),
    ["Earlier question", "Earlier answer", "Hello", "**Answer**"]);
  window.close();
});

test("chats kept mounted in inactive pages are not numbered, stamped or exported", () => {
  const window = setup(`
    <div data-app-shell-active-page="false"><main><div data-turn-key="old">
      <div data-chatgpt-search-message-ids="old-user"></div>
      <div data-chatgpt-search-message-ids="old-answer"></div>
    </div></main></div>
    <div data-app-shell-active-page="true"><main><div data-turn-key="new">
      <div data-chatgpt-search-message-ids="new-user"></div>
      <div data-chatgpt-search-message-ids="new-answer"></div>
    </div></main></div>`);
  const [oldUser, oldAnswer, newUser, newAnswer] =
    window.document.querySelectorAll("[data-chatgpt-search-message-ids]");
  const turn = (prefix, text) => [
    { type: "user-message", messageId: `${prefix}-user`, message: `${text} question`, sentAtMs: 1790683200000 },
    { type: "assistant-message", messageId: `${prefix}-answer`, content: `${text} answer`, sentAtMs: 1790683205000 },
  ];
  for (const [elements, items] of [[[oldUser, oldAnswer], turn("old", "Old")], [[newUser, newAnswer], turn("new", "New")]]) {
    const entries = [{ turn: { items } }];
    elements.forEach((element, index) => attach(element, { item: items[index], items, index }, { entries }));
  }
  window.addChatTimestamps();
  assert.equal(oldUser.querySelector(".chatgpt-timestamp"), null);
  assert.equal(newUser.querySelector(".chatgpt-turn-index").textContent, "#1");
  assert.equal(newAnswer.querySelector(".chatgpt-turn-index").textContent, "#2");
  const data = JSON.parse(window.exportCurrentChat("json").content);
  assert.deepEqual(data.messages.map(message => message.content), ["New question", "New answer"]);
  window.close();
});

test("replies that worked first are stamped above the Worked for block", () => {
  const window = setup(`<main>
    <div data-turn-key="worked">
      <div><div data-chatgpt-search-message-ids="user-1"></div></div>
      <div><span hidden data-chatgpt-agent-turn-start></span><div class="worked">Worked for 1m 39s</div></div>
      <div><div data-chatgpt-search-message-ids="answer-1 answer-1"></div></div>
    </div>
    <div data-turn-key="direct">
      <div><div data-chatgpt-search-message-ids="user-2"></div></div>
      <div><span hidden data-chatgpt-agent-turn-start></span><div data-chatgpt-search-message-ids="answer-2"></div></div>
    </div></main>`);
  const [user1, answer1, user2, answer2] = window.document.querySelectorAll("[data-chatgpt-search-message-ids]");
  const markers = window.document.querySelectorAll("[data-chatgpt-agent-turn-start]");
  for (const [element, id] of [[user1, "user-1"], [answer1, "answer-1"], [user2, "user-2"], [answer2, "answer-2"]]) {
    attach(element, { message: message(id, id.startsWith("user") ? "user" : "assistant", id) });
  }
  window.addChatTimestamps();
  window.addChatTimestamps();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 4);
  assert.ok(user1.firstChild.classList.contains("chatgpt-timestamp"));
  assert.equal(markers[0].nextElementSibling.querySelector(".chatgpt-turn-index").textContent, "#2");
  assert.equal(answer1.querySelector(".chatgpt-timestamp"), null);
  // Without a block in between, the stamp stays inside the reply.
  assert.ok(answer2.firstChild.classList.contains("chatgpt-timestamp"));
  window.eval("userSettings.chatTimestampEnabled = false");
  window.addChatTimestamps();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 0);
  window.close();
});

const tick = () => new Promise(resolve => setImmediate(resolve));
async function waitForTime(window, id) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (window.chatgptTimestampResponseData.getTime(id) != null) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

test("response observer captures server dates without consuming or replacing the response", async () => {
  const payload = { mapping: { node: { message: message("server-id", "user", "Private text") } } };
  const response = new Response(JSON.stringify(payload), { headers: { "Content-Type": "application/json" } });
  const originalPromise = Promise.resolve(response);
  let callCount = 0;
  const window = setup("<main></main>", () => { callCount++; return originalPromise; });
  const result = window.fetch("/backend-api/conversation/chat-1");
  assert.equal(result, originalPromise);
  assert.equal(await result, response);
  assert.deepEqual(await response.json(), payload);
  await waitForTime(window, "server-id");
  assert.equal(callCount, 1);
  assert.equal(window.chatgptTimestampResponseData.getTime("server-id"), 1790683200);
  assert.deepEqual(Object.keys(window.chatgptTimestampResponseData), ["getTime"]);
  window.close();
});

test("response observer handles streamed messages and split CRLF boundaries", async () => {
  const payload = JSON.stringify({ v: { message: message("stream-id", "assistant", "Answer", 1790683205) } });
  const chunks = [`event: delta\r\ndata: ${payload}\r`, "\n\r", "\ndata: [DONE]\r\n\r\n"];
  const stream = new ReadableStream({ start(controller) {
    for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
    controller.close();
  } });
  const response = new Response(stream, { headers: { "Content-Type": "text/event-stream" } });
  const window = setup("<main></main>", () => Promise.resolve(response));
  await window.fetch("/backend-api/conversation");
  assert.equal(await response.text(), chunks.join(""));
  await waitForTime(window, "stream-id");
  assert.equal(window.chatgptTimestampResponseData.getTime("stream-id"), 1790683205);
  window.close();
});

test("response observer ignores unrelated endpoints and preserves rejected requests", async () => {
  const payload = JSON.stringify(message("unrelated", "assistant", "Text"));
  const window = setup("<main></main>", () => Promise.resolve(new Response(payload,
    { headers: { "Content-Type": "application/json" } })));
  await window.fetch("https://example.com/backend-api/conversation");
  await window.fetch("/unrelated");
  await tick();
  assert.equal(window.chatgptTimestampResponseData.getTime("unrelated"), null);
  window.close();
  const error = new Error("aborted");
  const failure = setup("<main></main>", () => Promise.reject(error));
  await assert.rejects(failure.fetch("/backend-api/conversation"), error);
  failure.close();
});

test("bookmarked rows get a star badge and the filter never hides ChatGPT's rows", () => {
  const window = modernPage();
  const doc = window.document;
  const other = doc.createElement("div");
  other.className = "sidebar-item";
  other.innerHTML = '<a href="/c/other" data-interactive-row-link>Other chat</a><button>Actions</button>';
  doc.body.prepend(other);
  window.eval('userSettings.starredIds = ["chat-1"]; userSettings.sidebarFilterMode = "starred"');
  window.addSidebarTimestampsFiber();
  assert.equal(other.style.display, "");
  const current = doc.querySelector('a[href="/c/chat-1"]').closest(".sidebar-item");
  assert.equal(current.querySelector(".timestamp-star").style.display, "flex");
  assert.equal(doc.querySelector("[data-app-action-sidebar-project-row]").style.display, "");
  window.eval('userSettings.sidebarFilterMode = "all"; userSettings.starredIds = []');
  window.addSidebarTimestampsFiber();
  assert.equal(current.querySelector(".timestamp-star").style.display, "none");
  window.close();
});

// Live December layout: Recents sits in the "chats" project container, its rows
// in list items inside a role="list"; Pinned rows are not wrapped. The October
// layout marked the list with data-appearance instead.
function bookmarksPage(listAttribute = 'role="list"') {
  const recentsRow = (id, title) => `<div role="listitem" class="item-class" data-sidebar-chatgpt-conversation-key="${id}">
    <div class="spacing-class"><div class="contents">
    <div class="sidebar-item row-class"><div class="trigger-class">
      <a class="link-class" data-interactive-row-link href="/c/${id}"><span data-thread-title>${title}</span></a>
    </div></div>
  </div></div></div>`;
  const section = (container, heading, rows) => `<div data-sidebar-project-container-id="${container}">
    <section data-app-action-sidebar-section class="section-class"><div class="nav-section-class">
      <div class="heading-class"><div class="heading-text-class"><button>${heading}</button></div></div>
      <div class="wrapper-class"><div ${listAttribute} class="list-class">${rows}</div></div>
    </div></section></div>`;
  const window = setup(`<nav>
    ${section("pinned", "Pinned", '<div class="sidebar-item"><a data-interactive-row-link href="/c/pinned-1">Pinned chat</a></div>')}
    ${section("chats", "Recents", recentsRow("chat-1", "Live title") + recentsRow("other", "Other chat"))}
  </nav><main></main>`);
  attach(window.document.querySelector('a[href="/c/chat-1"]'), {}, { conversation: {
    id: "chat-1", title: "Stale fiber title", create_time: 1790683200, update_time: 1790683205,
  } });
  window.eval(`userSettings.sidebarFilterMode = "starred";
    userSettings.starredIds = ["chat-1", "old-chat", "room-1"];
    userSettings.bookmarks = [
      { id: "old-chat", kind: "chat", title: "Old chat", starredAt: "2026-01-01T00:00:00Z" },
      { id: "chat-1", kind: "chat", title: "Snapshot title", starredAt: "2026-10-01T00:00:00Z" },
      { id: "room-1", kind: "group", title: "", starredAt: "2026-05-01T00:00:00Z" },
    ];`);
  return window;
}

test("bookmark filter shows a Bookmarks section in place of Recents", async () => {
  const window = bookmarksPage();
  const doc = window.document;
  window.addSidebarTimestampsFiber();
  const recents = doc.querySelector(window.eval("CHAT_RECENTS_SELECTOR"));
  const section = recents.previousElementSibling;
  assert.equal(section.hasAttribute("data-app-action-sidebar-section"), false);
  // Recents is hidden as a whole, so ChatGPT stops loading older chats into it.
  assert.equal(recents.style.display, "none");
  assert.equal(recents.querySelector(".timestamp-stack-container"), null);
  assert.equal(section.className, "section-class");
  assert.equal(section.querySelector(".heading-text-class").textContent, "Bookmarks");
  const links = [...section.querySelectorAll("a")];
  assert.deepEqual(links.map(a => a.getAttribute("href")), ["/c/chat-1", "/gg/room-1", "/c/old-chat"]);
  // Loaded chats show their current title; others the title saved with the bookmark.
  assert.deepEqual(links.map(a => a.textContent), ["Live title", "Untitled Chat", "Old chat"]);
  // Rows copy ChatGPT's classes but not its markers, so they aren't read as ChatGPT rows.
  assert.equal(links[0].className, "link-class");
  assert.equal(links[0].hasAttribute("data-interactive-row-link"), false);
  const rows = links.map(a => a.closest(".sidebar-item"));
  // Each row keeps the list item wrappers that space ChatGPT's rows.
  const item = rows[0].closest(".item-class");
  assert.equal(item.parentElement.className, "list-class");
  assert.equal(item.firstElementChild.className, "spacing-class");
  assert.equal(rows[0].getAttribute("data-app-action-sidebar-thread-selected"), "true");
  assert.equal(rows[2].hasAttribute("data-app-action-sidebar-thread-selected"), false);
  // Only chats ChatGPT has loaded have dates to show.
  assert.ok(rows[0].querySelector(":scope > .timestamp-stack-container"));
  assert.equal(rows[2].querySelector(".timestamp-stack-container"), null);
  assert.equal(doc.querySelector('a[href="/c/pinned-1"]').closest(".sidebar-item").style.display, "");

  const records = [];
  const observer = new window.MutationObserver(list => records.push(...list));
  observer.observe(doc.body, { subtree: true, childList: true, attributes: true, characterData: true });
  window.addSidebarTimestampsFiber();
  await tick();
  observer.disconnect();
  assert.equal(records.length, 0);

  // Plain clicks open the chat in place; modified clicks are left to the browser.
  const navigated = [];
  window.__reactRouterDataRouter = { navigate: href => navigated.push(href) };
  const prevented = [];
  doc.addEventListener("click", event => { prevented.push(event.defaultPrevented); event.preventDefault(); });
  links[2].firstChild.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
  links[1].dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
  assert.deepEqual(prevented, [true, false]);
  assert.deepEqual(navigated, ["/c/old-chat"]);

  window.eval("userSettings.bookmarks = []");
  window.addSidebarTimestampsFiber();
  assert.equal(section.querySelector("a"), null);
  assert.match(section.textContent, /No bookmarks yet/);

  window.eval('userSettings.sidebarFilterMode = "all"');
  window.addSidebarTimestampsFiber();
  assert.equal(section.isConnected, false);
  assert.equal(recents.style.display, "");
  assert.ok(recents.querySelector(".timestamp-stack-container"));
  window.close();
});

test("bookmark filter still reads the October data-appearance list", () => {
  const window = bookmarksPage("data-appearance");
  window.addSidebarTimestampsFiber();
  const recents = window.document.querySelector(window.eval("CHAT_RECENTS_SELECTOR"));
  const section = recents.previousElementSibling;
  assert.equal(recents.style.display, "none");
  assert.deepEqual([...section.querySelectorAll("a")].map(a => a.getAttribute("href")),
    ["/c/chat-1", "/gg/room-1", "/c/old-chat"]);
  assert.equal(section.querySelector(".list-class").firstElementChild.className, "item-class");
  window.close();
});

test("v2.2 hover modes, custom colors and font weights apply to the new layout", () => {
  const window = modernPage();
  window.document.documentElement.setAttribute("data-theme", "dark");
  window.eval(`Object.assign(userSettings, {
    colorSidebarPrimaryDark: "#123456", colorSidebarSecondaryDark: "#abcdef",
    colorChatDark: "#654321", boldSidebarTimestamp: true, boldChatTimestamp: false
  })`);
  window.addSidebarTimestampsFiber();
  window.addChatTimestamps();
  const row = window.document.querySelector(".sidebar-item");
  const primary = row.querySelector(".timestamp-primary");
  const secondary = row.querySelector(".timestamp-secondary");
  assert.equal(primary.style.color, "rgb(18, 52, 86)");
  assert.equal(secondary.style.color, "rgb(171, 205, 239)");
  assert.equal(primary.parentElement.style.fontWeight, "600");
  row.dispatchEvent(new window.Event("mouseenter"));
  assert.equal(primary.style.opacity, "0");
  assert.equal(secondary.style.opacity, "1");
  row.dispatchEvent(new window.Event("mouseleave"));
  assert.equal(primary.style.opacity, "1");
  const stamp = window.document.querySelector(".chatgpt-timestamp");
  assert.equal(stamp.style.color, "rgb(101, 67, 33)");
  assert.equal(stamp.style.fontWeight, "400");
  window.eval('userSettings.hoverMode = "classic"');
  window.addSidebarTimestampsFiber();
  row.dispatchEvent(new window.Event("mouseenter"));
  assert.equal(secondary.style.display, "block");
  assert.equal(row.style.paddingBottom, "28px");
  window.eval('userSettings.hoverMode = "disabled"; userSettings.colorChatDark = "invalid"');
  window.addSidebarTimestampsFiber();
  window.addChatTimestamps();
  assert.equal(secondary.style.display, "none");
  assert.equal(stamp.style.color, "rgb(175, 175, 175)");
  window.close();
});

test("historyItem sidebar props still supply dates and export metadata", () => {
  const window = modernPage();
  attach(window.document.querySelector("a"), { historyItem: {
    id: "chat-1", title: "History title", create_time: "2026-08-01T00:00:00Z",
  } });
  window.addSidebarTimestampsFiber();
  const data = JSON.parse(window.exportCurrentChat("json").content);
  assert.equal(data.title, "History title");
  assert.equal(data.created, "2026-08-01T00:00:00.000Z");
  window.close();
});

test("new message props resolve WEB draft IDs for bookmark context and star badges", () => {
  const window = modernPage();
  window.history.replaceState(null, "", "/c/server-chat");
  const link = window.document.querySelector("a");
  link.setAttribute("href", "/c/WEB:client-chat");
  attach(link, { conversation: { id: "WEB:client-chat", create_time: 1790683200 } });
  const element = window.document.querySelector("[data-chatgpt-search-message-ids]");
  attach(element, { localConversationId: "WEB:client-chat", conversationId: "server-chat" });
  const context = window.getChatContext();
  assert.equal(context.conversationId, "server-chat");
  assert.equal(context.title, "Fixture chat");
  assert.equal(context.isDraft, false);
  window.eval('userSettings.starredIds = ["server-chat"]');
  window.addSidebarTimestampsFiber();
  assert.equal(link.closest(".sidebar-item").querySelector(".timestamp-star").style.display, "flex");
  window.close();
});

test("unresolved WEB drafts are not exposed as bookmarkable conversations", () => {
  const window = modernPage();
  window.history.replaceState(null, "", "/c/WEB:unresolved");
  const context = window.getChatContext();
  assert.equal(context.conversationId, null);
  assert.equal(context.isDraft, true);
  window.close();
});

test("group chat export preserves sender names, excludes notices and nested segments", () => {
  const window = setup(`<title>Group</title><a href="/gg/room-1">Group</a><main>
    <div data-message-id="notice"></div><div data-message-id="group-user"></div>
    <div data-message-id="group-answer"><div data-message-id="segment"></div></div></main>`);
  window.history.replaceState(null, "", "/gg/room-1");
  const room = { id: "room-1", updatedAt$: () => "2026-09-29T12:01:00Z",
    name$: () => "Our group", hasFetchedBeginning$: () => true,
    messages$: () => [{ createdAt: "2026-09-01T00:00:00Z" }],
    members$: () => [{ accountUserId: "member-1", name: "Example member" }] };
  attach(window.document.querySelector("a"), ...Array.from({ length: 35 }, () => ({})), { room });
  attach(window.document.querySelector('[data-message-id="notice"]'), { calpicoMessage: { role: "system", preview: "Created group" } });
  attach(window.document.querySelector('[data-message-id="group-user"]'), { calpicoMessage: {
    role: "user", accountUserId: "member-1", content: { text: "Group question" }, createdAt: "2026-09-29T12:00:00Z",
  } });
  const answer = { role: "assistant", rawMessages: [message("raw-answer", "assistant", "Group answer")], createdAt: "2026-09-29T12:00:05Z" };
  attach(window.document.querySelector('[data-message-id="group-answer"]'), { calpicoMessage: answer });
  attach(window.document.querySelector('[data-message-id="segment"]'), { calpicoMessage: answer });
  window.eval('userSettings.starredIds = ["room-1"]');
  window.addSidebarTimestampsFiber();
  assert.equal(window.document.querySelector(".timestamp-star").style.display, "flex");
  window.addChatTimestamps();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 0);
  const result = window.exportCurrentChat("json");
  assert.equal(result.success, true, result.message);
  const data = JSON.parse(result.content);
  assert.equal(data.messageCount, 2);
  assert.equal(data.title, "Our group");
  assert.equal(data.created, "2026-09-01T00:00:00.000Z");
  assert.equal(data.messages[0].sender, "Example member");
  assert.equal(data.messages[1].content, "Group answer");
  assert.equal(window.getChatContext().conversationId, "room-1");
  window.close();
});

test("cached date formatters match toLocaleString for every format", () => {
  const window = setup("<main></main>");
  const date = new Date("2026-09-29T12:34:56Z");
  const expected = {
    us: ["en-US", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
      minute: "2-digit", second: "2-digit", hour12: true }],
    eu: ["en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
      minute: "2-digit", second: "2-digit", hour12: false }],
    uk: ["en-GB", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit",
      minute: "2-digit", second: "2-digit", hour12: true }],
    short: [undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }],
    dateOnly: [undefined, { month: "short", day: "numeric", year: "numeric" }],
    timeOnly: [undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }],
  };
  const locale = window.eval("DEFAULT_LOCALE");
  for (const [format, [formatLocale, options]] of Object.entries(expected)) {
    for (let i = 0; i < 2; i++) {
      assert.equal(window.formatDate(date, format), date.toLocaleString(formatLocale ?? locale, options), format);
    }
  }
  window.close();
});

test("refreshing unchanged sidebar rows and messages leaves the DOM untouched", async () => {
  const window = modernPage();
  window.addSidebarTimestampsFiber();
  window.addChatTimestamps();
  const star = window.document.querySelector(".timestamp-star svg");
  const records = [];
  const observer = new window.MutationObserver(list => records.push(...list));
  observer.observe(window.document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  window.addSidebarTimestampsFiber();
  window.addChatTimestamps();
  await tick();
  observer.disconnect();
  assert.equal(records.length, 0);
  assert.equal(window.document.querySelector(".timestamp-star svg"), star);
  // Changed inputs still re-render.
  window.eval('userSettings.dateFormat = "iso"');
  window.addSidebarTimestampsFiber();
  window.addChatTimestamps();
  assert.match(window.document.querySelector(".timestamp-primary").textContent, /^\d{4}-\d{2}-\d{2} /);
  assert.match(window.document.querySelector(".chatgpt-turn-time").textContent, /^\d{4}-\d{2}-\d{2} /);
  window.close();
});

function mockRowLayout(window, row, height, title) {
  let measured = 0;
  row.getBoundingClientRect = () => { measured++; return { left: 0, width: 240, top: 0, height }; };
  window.document.createRange = () => ({ selectNode() {}, getClientRects: () => [{ left: 36, width: 80, ...title }] });
  return () => measured;
}

test("sidebar row layout is measured once per row, not on every refresh", () => {
  const window = modernPage();
  const row = window.document.querySelector(".sidebar-item");
  const measured = mockRowLayout(window, row, 41, { top: 7, bottom: 25, height: 18 });
  window.addSidebarTimestampsFiber();
  window.addSidebarTimestampsFiber();
  // Once for the leading icon before any writes, once for the title after.
  assert.equal(measured(), 2);
  const container = row.querySelector(".timestamp-stack-container");
  assert.equal(container.style.left, "36px");
  // A regular row keeps the same timestamp position and padding as before.
  assert.equal(container.style.top, "25px");
  assert.equal(container.style.bottom, "auto");
  assert.equal(row.style.paddingBottom, "15px");
  window.close();
});

test("taller pinned and project rows keep the timestamp right under the title", () => {
  const window = modernPage();
  window.eval('userSettings.hoverMode = "classic"');
  const row = window.document.querySelector(".sidebar-item");
  // 9px taller than a regular row, all of it below the title.
  mockRowLayout(window, row, 50, { top: 7, bottom: 25, height: 18 });
  window.addSidebarTimestampsFiber();
  const container = row.querySelector(".timestamp-stack-container");
  assert.equal(container.style.top, "25px");
  assert.equal(row.style.paddingBottom, "6px");
  window.setHoverExpanded(row, true);
  assert.equal(row.style.paddingBottom, "19px");
  window.setHoverExpanded(row, false);
  assert.equal(row.style.paddingBottom, "6px");
  window.close();
});

// December 2026 pinned row (inspected 2026-12-15): a visually hidden
// description comes first, then the chat icon, then the link with the title.
test("pinned rows place the timestamp under the title, not the hidden description", () => {
  const window = setup(`<div class="sidebar-item" role="button" data-sidebar-archive-chatgpt-id="pinned-1">
    <span id="r1-description" class="sr-only">Pinned chat</span>
    <div><div><span class="icon-leading-slot" role="presentation"><svg></svg></span></div>
    <div><div data-thread-title-trigger><a data-interactive-row-link href="/c/pinned-1" aria-describedby="r1-description">
      <span data-thread-title>Pinned title</span></a></div></div></div>
  </div>`);
  const link = window.document.querySelector("a");
  attach(link, { conversation: { id: "pinned-1", title: "Pinned title", create_time: 1790683200 } });
  const row = window.document.querySelector(".sidebar-item");
  row.getBoundingClientRect = () => ({ left: 0, width: 252, top: 0, height: 42 });
  // The hidden description's text still reports a box at the row's left edge,
  // above the real title.
  const rects = {
    "Pinned chat": { left: -1, width: 73, top: 6, bottom: 24, height: 18 },
    "Pinned title": { left: 36, width: 80, top: 14, bottom: 34, height: 20 },
  };
  window.document.createRange = () => {
    let text;
    return { selectNode(node) { text = node.textContent.trim(); }, getClientRects: () => [rects[text]] };
  };
  window.addSidebarTimestampsFiber();
  const container = row.querySelector(".timestamp-stack-container");
  assert.equal(container.style.left, "36px");
  assert.equal(container.style.top, "34px");
  window.close();
});

test("refresh loop skips hidden tabs and catches up when shown", () => {
  const window = modernPage();
  let hidden = true;
  Object.defineProperty(window.document, "hidden", { get: () => hidden });
  let refresh;
  window.setInterval = (callback) => { refresh = callback; return 1; };
  window.startRehydrationLoop();
  refresh();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 0);
  hidden = false;
  window.document.dispatchEvent(new window.Event("visibilitychange"));
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 2);
  assert.equal(window.document.querySelectorAll(".timestamp-stack-container").length, 2);
  window.close();
});

test("embedded frame windows in message props do not break timestamps or export", () => {
  const window = setup('<title>Frames</title><main><div data-message-id="a"></div><div data-message-id="b"></div></main>');
  // Stand-in for a cross-origin frame's window: every property read throws.
  const blocked = () => { throw new window.DOMException("Blocked a frame", "SecurityError"); };
  const frame = new Proxy({}, { get: blocked, getOwnPropertyDescriptor: blocked, ownKeys: blocked });
  const [first, second] = window.document.querySelectorAll("[data-message-id]");
  attach(first, { frame }, { message: message("a", "user", "Question") });
  attach(second, { view: window }, { message: message("b", "assistant", "Answer") });
  window.addChatTimestamps();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 2);
  const result = window.exportCurrentChat("json");
  assert.equal(result.success, true, result.message);
  assert.equal(result.messageCount, 2);
  window.close();
});

test("dots rooms keep their native message times and skip message lookups", () => {
  const window = setup('<main><div data-message-id="dot-1"><span class="chatgpt-timestamp">old</span></div></main>');
  window.history.replaceState(null, "", "/dots/room-1");
  const element = window.document.querySelector("[data-message-id]");
  attach(element, {}, { room: { id: "room-1" }, message: { id: "dot-1", role: "user",
    text: "Hi", createdAt: "2026-09-30T00:00:00Z" } });
  let lookups = 0;
  const findData = window.findData;
  window.findData = (...args) => { lookups++; return findData(...args); };
  window.addChatTimestamps();
  assert.equal(window.document.querySelectorAll(".chatgpt-timestamp").length, 0);
  assert.equal(lookups, 0);
  window.close();
});

// Like attach(), but each entry is a whole fiber, so one can carry the DOM
// element it renders as stateNode.
function attachFibers(element, ...fibers) {
  element.__reactFiber$test = fibers.reverse().reduce((parent, fiber) =>
    ({ ...fiber, return: parent }), null);
}

function spacesPage() {
  const window = setup(`
    <section data-app-action-sidebar-section data-app-action-sidebar-section-heading="Recents">
      <div role="button">Recents</div>
      <div data-appearance="plain">
        <div role="button" class="sidebar-item" id="page"><div><span>Fixture page</span></div></div>
        <div role="button" class="sidebar-item" id="site"><div><span>fixture.html</span></div></div>
        <div role="button" class="sidebar-item" id="bare"><div><span>No record</span></div></div>
      </div>
    </section>
    <section data-app-action-sidebar-section data-app-action-sidebar-section-heading="Spaces">
      <div data-appearance="plain">
        <div role="button" class="sidebar-item" id="space"><div><span>Fixture space</span></div></div>
      </div>
    </section>`);
  const doc = window.document;
  const [recents, spaces] = doc.querySelectorAll("[data-appearance]");
  const empty = n => Array.from({ length: n }, () => ({ memoizedProps: {} }));
  // A space record above a list is shared by all of its rows and never used.
  const above = list => [{ stateNode: list, memoizedProps: {} }, { memoizedProps: { space: {
    id: "page_space_shared", name: "Shared", created_at: "2026-01-01T00:00:00Z",
  } } }];
  // Live October layout: each row's own record sits below its list, 6
  // ancestors up for pages, 3 for sites and 19 for spaces.
  attachFibers(doc.getElementById("page"), ...empty(6), { memoizedProps: { page: {
    page_id: "page_1", title: "Fixture page",
    created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-02T00:00:00Z",
  } } }, ...empty(23), ...above(recents));
  attachFibers(doc.getElementById("site"), ...empty(3), { memoizedProps: { item: { node: {
    id: "libfile_1", file_name: "fixture.html",
    record_creation_time: "2026-09-24T01:00:00Z", updated_at: "2026-09-25T01:00:00Z",
  } } } }, ...empty(1), ...above(recents));
  attachFibers(doc.getElementById("bare"), ...empty(4), ...above(recents));
  attachFibers(doc.getElementById("space"), ...empty(19), { memoizedProps: { space: {
    id: "page_space_1", name: "Fixture space",
    created_at: "2026-10-13T05:00:00Z", updated_at: "2026-10-13T06:00:00Z",
  } } }, ...empty(1), ...above(spaces));
  return window;
}

const stampText = (window, id) =>
  window.document.querySelector(`#${id} > .timestamp-stack-container > .timestamp-primary`)?.textContent;

test("spaces, pages and sites show their own dates, never a shared record", () => {
  const window = spacesPage();
  window.eval('userSettings.dateFormat = "iso"; userSettings.hoverMode = "classic"');
  window.addSidebarTimestampsFiber();
  assert.equal(stampText(window, "page"), "2026-10-01 00:00:00");
  assert.equal(stampText(window, "site"), "2026-09-24 01:00:00");
  assert.equal(stampText(window, "space"), "2026-10-13 05:00:00");
  // The record above the list belongs to no single row, and section
  // headings are not rows.
  assert.equal(window.document.querySelectorAll(".timestamp-stack-container").length, 3);
  const space = window.document.getElementById("space");
  assert.equal(space.style.height, "auto");
  assert.equal(space.querySelector(".timestamp-stack-container").style.left, "36px");
  window.setHoverExpanded(space, true);
  assert.equal(space.querySelector(".timestamp-secondary").textContent, "2026-10-13 06:00:00");
  window.eval('userSettings.displayMode = "updated"');
  window.addSidebarTimestampsFiber();
  assert.equal(stampText(window, "page"), "2026-10-02 00:00:00");
  window.close();
});

test("spaces rows have no bookmark star and the bookmark filter leaves them visible", () => {
  const window = spacesPage();
  window.eval('userSettings.starredIds = ["page_1", "page_space_1"]; userSettings.sidebarFilterMode = "starred"');
  window.addSidebarTimestampsFiber();
  for (const id of ["page", "site", "bare", "space"]) {
    assert.equal(window.document.getElementById(id).style.display, "");
  }
  for (const star of window.document.querySelectorAll(".timestamp-star")) {
    assert.equal(star.style.display, "none");
  }
  window.close();
});

test("chat sidebar project rows in section lists are not treated as spaces rows", () => {
  const window = setup(`
    <section data-app-action-sidebar-section data-app-action-sidebar-section-heading="Projects">
      <div data-appearance="plain">
        <div role="button" class="sidebar-item" data-app-action-sidebar-project-row
          data-app-action-sidebar-project-id="g-p-abc"><span>Project</span></div>
      </div>
    </section>`);
  const row = window.document.querySelector("[data-app-action-sidebar-project-row]");
  attach(row, {}, { project: { gizmo: {
    id: "g-p-abc", created_at: "2026-09-01T00:00:00Z", updated_at: "2026-09-02T00:00:00Z",
  } }, page: { page_id: "page_x", created_at: "2026-01-01T00:00:00Z" } });
  window.eval('userSettings.dateFormat = "iso"');
  window.addSidebarTimestampsFiber();
  assert.equal(row.querySelectorAll(".timestamp-stack-container").length, 1);
  assert.equal(row.querySelector(".timestamp-primary").textContent, "2026-09-01 00:00:00");
  window.close();
});

test("compact mode keeps native layout, independent sources, no missing-date fallback, and switches cleanly", () => {
  const window = modernPage();
  const row = window.document.querySelector(".sidebar-item");
  window.addSidebarTimestampsFiber(); // Enter through an existing legacy mode.
  window.eval('Object.assign(userSettings, {hoverMode:"inline",displayMode:"created",hoverDetailSource:"updated",inlineDateFormat:"date",hoverDetailFormat:"time"})');
  window.addSidebarTimestampsFiber();
  assert.equal(row.style.height, "");
  assert.equal(row.style.paddingBottom, "");
  assert.equal(row.querySelector(".timestamp-stack-container"), null);
  assert.equal(row.querySelector(".timestamp-inline-primary").textContent, window.formatCompactDate(1790683200, "date"));
  assert.equal(row.querySelector(".timestamp-inline-secondary").textContent, window.formatCompactDate("2026-09-30T00:00:00Z", "time"));
  // Project folders keep their native rows.
  assert.equal(window.document.querySelector("[data-app-action-sidebar-project-row] .timestamp-stack-container"), null);
  const observer = new window.MutationObserver(() => {});
  observer.observe(row, {subtree:true, childList:true, attributes:true, characterData:true});
  window.addSidebarTimestampsFiber();
  assert.equal(observer.takeRecords().length, 0);
  observer.disconnect();
  window.eval('userSettings.displayMode="updated";userSettings.hoverDetailSource="created";userSettings.hoverDetailFormat="datetime"');
  window.addSidebarTimestampsFiber();
  assert.equal(row.querySelector(".timestamp-inline-primary").textContent, window.formatCompactDate("2026-09-30T00:00:00Z", "date"));
  assert.equal(row.querySelector(".timestamp-inline-secondary").textContent, window.formatCompactDate(1790683200, "datetime"));
  attach(row.querySelector("a"), {conversation:{id:"chat-1",create_time:1790683200}});
  window.addSidebarTimestampsFiber();
  assert.equal(row.querySelector(".timestamp-inline-primary").textContent, "");
  window.eval('userSettings.hoverMode="classic"');
  window.addSidebarTimestampsFiber();
  assert.equal(row.querySelector(".timestamp-inline-container"), null);
  assert.ok(row.querySelector(".timestamp-stack-container"));
  window.eval('userSettings.hoverMode="inline"');
  window.addSidebarTimestampsFiber();
  assert.equal(row.style.height, "");
  assert.equal(row.style.paddingBottom, "");
  assert.equal(row.querySelectorAll(".timestamp-inline-container").length, 1);
  window.close();
});

test("compact format uses local date, 24-hour minute precision and preserves existing formats", () => {
  const window = modernPage();
  const date = new Date(2026, 10, 1, 13, 7, 59);
  assert.equal(window.formatCompactDate(date, "date"), "11/01");
  assert.equal(window.formatCompactDate(date, "time"), "13:07");
  assert.equal(window.formatCompactDate(date, "fullDate"), "2026/11/01");
  assert.equal(window.formatCompactDate(date, "datetime"), "2026/11/01 13:07");
  assert.equal(window.formatCompactDate(date, "inherit", "iso"), window.formatDate(date, "iso"));
  for (const invalid of [undefined,null,"","invalid"]) assert.equal(window.formatCompactDate(invalid, "time"), "");
  window.close();
});

test("compact mode accepts update-only metadata without inventing creation time", () => {
  const window = modernPage();
  const link = window.document.querySelector("a");
  attach(link, {conversation:{id:"chat-1",update_time:"2026-09-30T00:00:00Z"}});
  window.eval('userSettings.hoverMode="inline";userSettings.displayMode="updated";userSettings.hoverDetailSource="created"');
  window.addSidebarTimestampsFiber();
  assert.equal(link.querySelector(".timestamp-inline-primary").textContent, window.formatCompactDate("2026-09-30T00:00:00Z","date"));
  assert.equal(link.querySelector(".timestamp-inline-secondary").textContent, "");
  window.close();
});

test("compact mode leaves rows native when neither selected source has a date", () => {
  const window = modernPage();
  const row = window.document.querySelector(".sidebar-item");
  const link = row.querySelector("a");
  attach(link, {conversation:{id:"chat-1",update_time:"2026-09-30T00:00:00Z"}});
  window.eval('Object.assign(userSettings,{hoverMode:"inline",displayMode:"updated",hoverDetailSource:"created"})');
  window.addSidebarTimestampsFiber();
  assert.ok(row.hasAttribute("data-timestamp-inline-row"));
  // Both sources now point at the missing creation time.
  window.eval('userSettings.displayMode="created"');
  window.addSidebarTimestampsFiber();
  assert.equal(row.querySelector(".timestamp-inline-container"), null);
  assert.ok(!row.hasAttribute("data-timestamp-inline-row"));
  window.close();
});

test("leaving compact mode clears stamps on rows the two-line modes skip", () => {
  const window = modernPage();
  const row = window.document.querySelector(".sidebar-item");
  // Update-only chats get no two-line stamp, so the legacy path never visits them.
  attach(row.querySelector("a"), {conversation:{id:"chat-1",update_time:"2026-09-30T00:00:00Z"}});
  window.eval('Object.assign(userSettings,{hoverMode:"inline",displayMode:"updated"})');
  window.addSidebarTimestampsFiber();
  assert.ok(row.querySelector(".timestamp-inline-container"));
  window.eval('userSettings.hoverMode="swap"');
  window.addSidebarTimestampsFiber();
  assert.equal(row.querySelector(".timestamp-inline-container"), null);
  assert.ok(!row.hasAttribute("data-timestamp-inline-row"));
  assert.ok(!row.querySelector("[data-timestamp-inline-link]"));
  window.close();
});

test("compact star follows the theme's star color", () => {
  const window = modernPage();
  window.eval('Object.assign(userSettings,{hoverMode:"inline",starredIds:["chat-1"]})');
  window.addSidebarTimestampsFiber();
  const star = window.document.querySelector(".timestamp-inline-star");
  assert.equal(star.style.display, "");
  assert.equal(star.style.color, "rgb(180, 83, 9)");
  window.document.documentElement.classList.add("dark");
  window.addSidebarTimestampsFiber();
  assert.equal(star.style.color, "rgb(251, 191, 36)");
  window.close();
});


test("compact timestamps clear when a recycled row loses its metadata", () => {
  const window = modernPage();
  window.eval('userSettings.hoverMode="inline"');
  window.addSidebarTimestampsFiber();
  const row = window.document.querySelector(".sidebar-item");
  assert.ok(row.querySelector(".timestamp-inline-container"));
  attach(row.querySelector("a"), {});
  window.addSidebarTimestampsFiber();
  assert.equal(row.querySelector(".timestamp-inline-container"), null);
  assert.equal(row.style.getPropertyValue("--timestamp-inline-width"), "");
  window.close();
});


test("compact hover hue follows independent sources and refreshes on theme or color changes", () => {
  const window = modernPage();
  // Equal rendered strings must not mask a change in the selected source.
  attach(window.document.querySelector("a"), {conversation:{
    id:"chat-1",create_time:"2026-11-01T00:00:00Z",update_time:"2026-11-01T00:00:00Z"
  }});
  window.eval('Object.assign(userSettings,{hoverMode:"inline",displayMode:"updated",hoverDetailSource:"created",inlineDateFormat:"date",hoverDetailFormat:"date"})');
  window.addSidebarTimestampsFiber();
  const detail = window.document.querySelector(".timestamp-inline-secondary");
  assert.equal(detail.dataset.differentSource, "true");
  assert.equal(detail.style.color, "rgb(21, 128, 61)");
  window.document.documentElement.classList.add("dark");
  window.addSidebarTimestampsFiber();
  assert.equal(detail.style.color, "rgb(129, 201, 149)");
  window.eval('userSettings.colorSidebarSecondaryDark="#6495ed"');
  window.addSidebarTimestampsFiber();
  assert.equal(detail.style.color, "rgb(100, 149, 237)");
  // Same source: the detail keeps the primary color, and Appearance applies.
  window.eval('userSettings.hoverDetailSource="updated";userSettings.boldSidebarTimestamp=true');
  window.addSidebarTimestampsFiber();
  assert.equal(detail.dataset.differentSource, "false");
  assert.equal(detail.style.color, "rgb(227, 227, 227)");
  assert.equal(window.document.querySelector(".timestamp-inline-primary").style.color, "rgb(227, 227, 227)");
  assert.equal(window.document.querySelector(".timestamp-inline-container").style.fontWeight, "600");
  window.eval('userSettings.displayMode="created"');
  window.addSidebarTimestampsFiber();
  assert.equal(detail.dataset.differentSource, "true");
  assert.equal(detail.style.color, "rgb(100, 149, 237)");
  window.close();
});


test("compact widths are measured after all changed rows have been written", () => {
  const window = modernPage();
  const first = window.document.querySelector(".sidebar-item");
  const second = first.cloneNode(true);
  second.querySelector("a").setAttribute("href", "/c/chat-2");
  first.after(second);
  attach(second.querySelector("a"), {conversation:{
    id:"chat-2",create_time:1790683200,update_time:"2026-09-30T00:00:00Z"
  }});
  // ChatGPT's hover actions: a button group inside a display: contents wrapper.
  first.insertAdjacentHTML("beforeend", '<div class="contents"><div class="test-actions"><button></button></div></div>');
  window.eval('userSettings.hoverMode="inline"');
  let reads = 0;
  const widths = {"timestamp-inline-primary": 40, "timestamp-inline-secondary": 50, "test-actions": 48};
  const original = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.classList.contains("timestamp-inline-container")) {
      reads++;
      assert.equal(window.document.querySelectorAll(".timestamp-inline-container").length, 2);
      return {width:52};
    }
    const name = Object.keys(widths).find((key) => this.classList.contains(key));
    return name ? {width: widths[name]} : original.call(this);
  };
  window.addSidebarTimestampsFiber();
  assert.equal(reads, 2);
  // The resting date and the hover detail reserve their own widths, and the
  // detail is placed before the native actions, which keep their position.
  assert.equal(first.style.getPropertyValue("--timestamp-inline-width"), "40px");
  assert.equal(first.style.getPropertyValue("--timestamp-inline-detail-width"), "50px");
  assert.equal(first.style.getPropertyValue("--timestamp-inline-actions"), "48px");
  assert.equal(second.style.getPropertyValue("--timestamp-inline-width"), "40px");
  assert.equal(second.style.getPropertyValue("--timestamp-inline-actions"), "0px");
  assert.equal(first.querySelector(".test-actions").getAttribute("style"), null);
  window.addSidebarTimestampsFiber();
  assert.equal(reads, 2);
  window.close();
});

test("compact rows keep their layout hooks through ChatGPT re-renders", () => {
  const window = modernPage();
  window.eval('userSettings.hoverMode="inline"');
  window.addSidebarTimestampsFiber();
  const row = window.document.querySelector(".sidebar-item");
  const link = row.querySelector("a");
  // React rewrites class names on re-render; the hooks are attributes.
  row.className = "sidebar-item rerendered";
  link.className = "rerendered";
  assert.ok(row.hasAttribute("data-timestamp-inline-row"));
  assert.ok(link.hasAttribute("data-timestamp-inline-link"));
  // A lost hook is restored on the next refresh even though the text is unchanged.
  row.removeAttribute("data-timestamp-inline-row");
  window.addSidebarTimestampsFiber();
  assert.ok(row.hasAttribute("data-timestamp-inline-row"));
  assert.equal(row.querySelectorAll(".timestamp-inline-container").length, 1);
  window.eval('userSettings.hoverMode="classic"');
  window.addSidebarTimestampsFiber();
  assert.ok(!row.hasAttribute("data-timestamp-inline-row"));
  assert.ok(!link.hasAttribute("data-timestamp-inline-link"));
  window.close();
});

test("compact widths read while the sidebar is hidden are measured again later", () => {
  const window = modernPage();
  window.eval('userSettings.hoverMode="inline"');
  const row = window.document.querySelector(".sidebar-item");
  let width = 0;
  const original = window.HTMLElement.prototype.getBoundingClientRect;
  window.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this.classList.contains("timestamp-inline-container")) return {width};
    if (this.classList.contains("timestamp-inline-primary")) return {width: width && 40};
    return original.call(this);
  };
  window.addSidebarTimestampsFiber();
  assert.equal(row.style.getPropertyValue("--timestamp-inline-width"), "");
  width = 52;
  window.addSidebarTimestampsFiber();
  assert.equal(row.style.getPropertyValue("--timestamp-inline-width"), "40px");
  window.close();
});
