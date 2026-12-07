// Keep ChatGPT's changing DOM and React data shapes behind one adapter.
const MESSAGE_SELECTOR =
  '[data-message-id], [data-chatgpt-search-message-ids]';
const SIDEBAR_SELECTOR =
  'a[href^="/c/"], a[href*="/c/"][data-sidebar-item], ' +
  'a[href*="/c/"][data-interactive-row-link], ' +
  'a[href$="/project"][data-sidebar-item], [data-app-action-sidebar-project-row], a[href^="/gg/"]';
// Spaces sidebar rows (spaces, pages, sites) are buttons inside a section's
// list. The chat sidebar uses the same markup for project rows.
const SPACES_ROW_SELECTOR =
  'section[data-app-action-sidebar-section] [data-appearance] [role="button"]' +
  ':not([data-app-action-sidebar-project-row])';
// The chat sidebar's Recents section in any UI language. The Spaces sidebar
// has a Recents section too, without this wrapper.
const CHAT_RECENTS_SELECTOR =
  '[data-sidebar-project-container-id="chats"] > section[data-app-action-sidebar-section]';
// The list holding a sidebar section's rows: role="list" since December 2026,
// marked with data-appearance before.
const SIDEBAR_LIST_SELECTOR = '[role="list"], [data-appearance]';
// Chats opened earlier in the session stay mounted, hidden, in inactive pages.
const INACTIVE_PAGE_SELECTOR = '[data-app-shell-active-page="false"]';

function parseTimestamp(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }
  if (!["string", "number"].includes(typeof value) || value === "") return null;
  const numeric = typeof value === "number" || /^\d+(\.\d+)?$/.test(value);
  const number = numeric ? Number(value) : null;
  const date = new Date(numeric ? (number < 1e12 ? number * 1000 : number) : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// Stops before the fiber of `boundary`, an ancestor element, when given.
function* reactProps(element, boundary) {
  const key = Object.getOwnPropertyNames(element).find((name) =>
    name.startsWith("__reactFiber$") || name.startsWith("__reactInternalInstance$"),
  );
  let fiber = key && element[key];
  for (let depth = 0; fiber && depth < 100; depth++, fiber = fiber.return) {
    if (boundary && fiber.stateNode === boundary) return;
    if (fiber.memoizedProps) yield fiber.memoizedProps;
  }
}

// Search only bounded, plain data. Never invoke getters, stores or React callbacks.
function findData(root, predicate) {
  const queue = [[root, 0]];
  const seen = new Set();
  for (let i = 0; i < queue.length && i < 500; i++) {
    const [value, depth] = queue[i];
    if (!value || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    // Props can hold the window of an embedded frame (e.g. inline
    // visualizations). Reading a cross-origin window throws a SecurityError,
    // so skip windows and anything else that cannot be inspected.
    try {
      if (value.window === value) continue;
      if (predicate(value)) return value;
      if (depth >= 6 || value.nodeType || value.$$typeof) continue;
      // Read keys one at a time and stop once the queue holds everything that
      // will be visited; copying every descriptor of a large store or list
      // made unmatched lookups take ~1s per refresh.
      for (const key of Object.getOwnPropertyNames(value)) {
        if (queue.length >= 500) break;
        if (["children", "_owner", "return", "alternate", "stateNode"].includes(key)) continue;
        const child = Object.getOwnPropertyDescriptor(value, key).value;
        if (child && typeof child === "object") queue.push([child, depth + 1]);
      }
    } catch {
      continue;
    }
  }
  return null;
}

function getMessageElements() {
  const elements = Array.from(document.querySelectorAll(`main ${MESSAGE_SELECTOR.split(", ").join(", main ")}`));
  // Some layouts attach both selectors to nested wrappers for the same message.
  return elements.filter((element) => !element.parentElement?.closest(MESSAGE_SELECTOR) &&
    !element.closest(INACTIVE_PAGE_SELECTOR));
}

// Each turn has a hidden marker where the assistant's part starts. Returns it
// when `element` is the first message after it.
function getAgentTurnStart(element) {
  const turn = element.closest("[data-turn-key]");
  const marker = turn?.querySelector("[data-chatgpt-agent-turn-start]");
  if (!marker) return null;
  const first = Array.from(turn.querySelectorAll(MESSAGE_SELECTOR)).find((message) =>
    marker.compareDocumentPosition(message) & Node.DOCUMENT_POSITION_FOLLOWING);
  return first === element ? marker : null;
}

function itemMessageIds(item) {
  return [item?.serverMessageId, item?.messageId, item?.latestMessageId,
    ...(Array.isArray(item?.sourceMessageIds) ? item.sourceMessageIds : [])].filter(Boolean);
}

function normalizeItem(item) {
  if (!item || !["user-message", "assistant-message"].includes(item.type)) return null;
  const user = item.type === "user-message";
  const parts = [user ? item.message : item.content].filter(part => typeof part === "string");
  if (user) {
    // The new renderer keeps attachments outside the message text.
    for (const attachment of item.chatGptImageAttachments || []) {
      parts.push({ content_type: "image_asset_pointer" });
    }
    for (const attachment of item.chatGptFileAttachments || []) {
      parts.push({ content_type: "file", name: attachment.name || "File" });
    }
  }
  const ids = itemMessageIds(item);
  const capturedTime = ids.map(id => window.chatgptTimestampResponseData?.getTime(id))
    .find(value => value != null);
  return {
    id: ids[0],
    author: { role: user ? "user" : "assistant" },
    content: { parts },
    create_time: capturedTime ?? (typeof item.sentAtMs === "number" ? item.sentAtMs / 1000 : null),
    metadata: { content_references: Array.isArray(item.contentReferences) ? item.contentReferences : [] },
  };
}

function getMessageRecord(element, index) {
  const ids = (element.getAttribute("data-message-id") ||
    element.getAttribute("data-chatgpt-search-message-ids") || "").split(/\s+/).filter(Boolean);
  let message = null;
  let legacyTurn = null;
  const modern = element.hasAttribute("data-chatgpt-search-message-ids");
  for (const props of reactProps(element)) {
    if (legacyTurn == null && Number.isInteger(props.turnIndex)) legacyTurn = props.turnIndex;
    if (modern && itemMessageIds(props.item).some(id => ids.includes(id))) {
      message = normalizeItem(props.item);
    }
    message ||= findData(props, (value) =>
      ids.includes(value.id) && value.content && value.author?.role,
    );
    if (message && (modern || legacyTurn != null)) break;
  }
  return { element, message, turnIndex: modern ? index + 1 : (legacyTurn ?? index + 1) };
}

function getMessageRecords() {
  const records = getMessageElements().map(getMessageRecord);
  const entries = getConversationEntries(records[0]?.element);
  if (!entries) return records;
  const indices = new Map();
  let index = 0;
  for (const entry of entries) {
    for (const item of entry.turn.items) {
      if (!["user-message", "assistant-message"].includes(item.type)) continue;
      index++;
      for (const id of itemMessageIds(item)) indices.set(id, index);
    }
  }
  for (const record of records) {
    const ids = (record.element.getAttribute("data-chatgpt-search-message-ids") || "").split(/\s+/);
    const index = ids.map(id => indices.get(id)).find(index => index != null);
    if (index != null) record.turnIndex = index;
  }
  return records;
}

function getConversationEntries(element) {
  if (!element?.hasAttribute("data-chatgpt-search-message-ids")) return null;
  for (const props of reactProps(element)) {
    if (Array.isArray(props.entries) && props.entries.length &&
        props.entries.every(entry => Array.isArray(entry?.turn?.items))) return props.entries;
  }
  return null;
}

function getExportRecords() {
  const elements = getMessageElements();
  const entries = getConversationEntries(elements[0]);
  if (!entries) return elements.map(getMessageRecord);
  // The new timeline virtualizes turns. Export its loaded entries, including turns
  // currently outside the DOM, rather than silently exporting only the viewport.
  const records = [];
  for (const entry of entries) {
    for (const item of entry.turn.items) {
      const message = normalizeItem(item);
      if (message) records.push({ message, turnIndex: records.length + 1 });
    }
  }
  return records;
}

function getSidebarMetadata(element) {
  const href = element.getAttribute("href") || "";
  const id = element.getAttribute("data-app-action-sidebar-project-id") ||
    href.match(/\/c\/([^/?#]+)/)?.[1] || href.match(/\/g\/(g-p-[a-f0-9]+)/)?.[1];
  for (const props of reactProps(element)) {
    const data = [props.conversation, props.historyItem, props.project?.gizmo, props.gizmo?.gizmo]
      .find((value) => value && id && value.id === id);
    if (data) return {
      id: data.id,
      title: data.title ?? data.display?.name,
      create_time: data.create_time ?? data.created_at,
      update_time: data.update_time ?? data.updated_at,
    };
  }
  return null;
}

// Spaces rows have no id or href to match against. Each row's own page, file
// or space record sits below the list that holds the row; props above the
// list are shared by every row in it, so the walk stops there.
function getSpacesRowMetadata(element) {
  const list = element.parentElement?.closest("[data-appearance]");
  if (!list) return null;
  for (const props of reactProps(element, list)) {
    const { page, space } = props;
    const file = props.item?.node;
    if (page?.page_id) return {
      id: page.page_id,
      title: page.title,
      create_time: page.created_at,
      update_time: page.updated_at,
    };
    if (file?.id) return {
      id: file.id,
      title: file.file_name,
      create_time: file.record_creation_time ?? file.file_upload_time,
      update_time: file.updated_at,
    };
    if (space?.id && space.created_at) return {
      id: space.id,
      title: space.name,
      create_time: space.created_at,
      update_time: space.updated_at,
    };
  }
  return null;
}

function isDarkTheme() {
  const root = document.documentElement;
  if (root.classList.contains("dark") || root.getAttribute("data-theme") === "dark") return true;
  if (root.classList.contains("light") || root.getAttribute("data-theme") === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}
