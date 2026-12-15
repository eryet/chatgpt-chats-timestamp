
# Info 

## December 2026 pinned chat rows

Inspected on 2026-12-15 ([#24](https://github.com/eryet/chatgpt-chats-timestamp/issues/24)).

A pinned chat row (`.sidebar-item`) now starts with a visually hidden
description, `span.sr-only` with the text "Pinned chat", which the link names
in `aria-describedby`. A chat icon (`.icon-leading-slot`) and the link with the
title follow it. The `sr-only` span is clipped to 1px, but its text still
reports an 18px box at the row's left edge, above the title.

The timestamp is placed from the row's first text, so that text was taken as
the title. The stamp sat at 10px instead of 36px, over the icon, and 25px from
the row top instead of 34px, over the title. The title lookups now skip
`sr-only` elements as well as the injected timestamp. Unpinned rows have no
such description.

## October 2026 cached chat pages

Inspected on 2026-10-29 by switching between chats in the sidebar.

ChatGPT keeps every chat opened from the sidebar mounted after you leave it.
Each visited chat has its own page wrapper, `[data-app-shell-active-page]`.
The open chat's wrapper is `"true"`; earlier ones are `"false"` and sit inside a
`display: none` workspace. Each page has its own `main`, so a `main …` query
returns messages from every chat visited since the last reload. Switching back
to a chat reuses its page.

Messages are read only outside `[data-app-shell-active-page="false"]`. Before
that, numbering continued from the chats opened earlier (#3, #4 in the second
chat), and export returned the first visited chat's messages under the open
chat's title.

### "Worked for" block

Replies that worked or reasoned for a while (every Pro reply) show a "Worked
for 1m 39s" block between the user message and the reply. Each
`[data-turn-key]` turn holds a hidden `span[data-chatgpt-agent-turn-start]`
where the assistant's part begins:

- With a "Worked for" block, the marker is the block's first child, and the
  reply is in a later sibling block.
- Without one, the marker is the reply's previous sibling.

The reply's stamp goes right after the marker, so it sits above the block the
way the user's stamp sits above their message. Without a block, the stamp stays
inside the reply.

### Bookmarks section

The chat sidebar's sections sit in wrappers marked
`data-sidebar-project-container-id`: `"pinned"` for Pinned and `"chats"` for
Recents. The section headings are translated, and the Spaces sidebar also has a
Recents section without this wrapper, so the wrapper is how the chat Recents
section is found.

The bookmark filter used to hide unbookmarked rows one by one. That stopped
working well:

- Each Recents row now sits inside a `div[data-sidebar-chatgpt-conversation-key]`
  wrapper that draws a 1px separator. Hiding the row left the wrapper, so 300
  hidden chats made a 300px blank band.
- ChatGPT loads the next page of Recents when the end of the list is in view.
  With most rows hidden, the end stays in view, so it loaded the whole history,
  and each new page showed unfiltered until the next refresh.

With the filter on, the extension now hides the whole Recents section and adds
its own Bookmarks section in its place. A hidden list never comes into view, so
ChatGPT stops loading older chats. Pinned and project rows are never hidden.

- The section and its rows reuse class names read from Recents and a chat row,
  so they match ChatGPT's look and theme. They copy no attributes, so the
  extension's sidebar selectors never treat them as ChatGPT rows.
- Rows come from saved bookmarks (id, kind, title, date bookmarked). A chat
  ChatGPT has loaded shows its current title and dates. Others show the title
  saved with the bookmark and no dates; the extension doesn't fetch them.
- The open chat's row sets `data-app-action-sidebar-thread-selected="true"`,
  which ChatGPT's row classes highlight.
- Since December 2026 (inspected 2026-12-07) a section's rows sit in a
  `div[role="list"]`, which replaced the `[data-appearance]` list. Each row
  (`.sidebar-item`) is wrapped as `[role="listitem"] > div.mb-px >
  div.contents`, and the wrappers space the rows. The template copies the path
  from the list item down to the link, so bookmark rows keep that spacing.
  Before this fix, the missing `[data-appearance]` list made the template
  `null`, and the filter silently left Recents showing.
- A plain click calls `window.__reactRouterDataRouter.navigate()`, so the chat
  opens without a page reload. Modified clicks (new tab, new window) are left to
  the browser. A `/c/<id>` link to a project chat redirects to the project URL.

## October 2026 Spaces sidebar

Inspected on 2026-10-13 on `/spaces/<space id>` with console diagnostics of
`fiber.memoizedProps`. IDs below are illustrative.

The Spaces sidebar has a **Recents** section (pages and sites) and a
**Spaces** section. Its rows are not links:

| Area | Entry point | Notes |
| --- | --- | --- |
| Section | `section[data-app-action-sidebar-section]` | `data-app-action-sidebar-section-heading` is `Recents` or `Spaces`. The chat sidebar uses the same markup, including a `Recents` heading, so headings can't tell the two sidebars apart. |
| Row list | `[data-appearance]` inside the section | Holds the rows. The section heading toggle is also `[role="button"]`, but sits outside the list. |
| Row | `div[role="button"].sidebar-item` | No ID or href. A fixed 36px row whose 36px child centers the title, so `height: auto` plus bottom padding keeps the title in place. |
| Chat sidebar project rows | `[data-app-action-sidebar-project-row]` | Also `[role="button"]` inside a section list, so they are excluded from Spaces rows. |

Each row's own record sits a few fibers above the row and below the list's
host fiber (`stateNode` is the `[data-appearance]` element). Props above the
list are shared by every row, so the lookup stops at the list.

```js
// Page row (Recents): props.page, 6 ancestors up (list at 30)
{ page_id: "page_…", title: "Example page",
  created_at: "2026-10-01T00:00:00Z", updated_at: "2026-10-02T00:00:00Z" }

// Site or file row (Recents, *.html): props.item.node, 3 ancestors up (list at 5)
{ id: "libfile_…", file_name: "example.html", origination_thread_id: "…",
  record_creation_time: "2026-09-24T01:00:00Z", updated_at: "2026-09-25T01:00:00Z" }

// Space row: props.space, 19 ancestors up (list at 21)
{ id: "page_space_…", name: "Example space",
  created_at: "2026-10-13T05:00:00Z", updated_at: "2026-10-13T06:00:00Z" }
```

A page's `title` is empty for an untitled page, and its emoji icon is the
row's first text node. Titles start 36px from the row's left edge on every
row, so the offset is fixed instead of measured.

## September 2026 React Fiber update

Inspected on 2026-09-30 using the live ChatGPT DOM and console diagnostics of
`fiber.memoizedProps`. The examples below show selected fields with illustrative
IDs and text; they do not contain real conversation content. The older snapshots
below are retained because the extension still supports those layouts.

### DOM entry points

| Area | New entry point | Notes |
| --- | --- | --- |
| Regular chat messages | `[data-chatgpt-search-message-ids]` | Space-separated IDs; the same ID can appear twice. The inspected page had no `div[data-message-id]` or conversation `<article>` elements. |
| Message grouping | `[data-turn-key]` | Contains both user and assistant messages, rather than one message per wrapper. |
| Sidebar chat link | `a[data-interactive-row-link]` | The containing `.sidebar-item` is a fixed-height row. Timestamps, hover behavior, and bookmark filtering must operate on the row. |
| Project folder | `[data-app-action-sidebar-project-row]` | A `div[role="button"]`, not an anchor. Its ID is in `data-app-action-sidebar-project-id`. |
| Theme | `html[data-theme="dark"]` / `html[data-theme="light"]` | The inspected root used `class="chatgpt-theme"`; the site theme can differ from the operating-system preference. |

React still attaches a `__reactFiber$...` property to the DOM element. Walk its
`return` chain to read ancestor `memoizedProps`. Depths below are observations,
not stable contracts; `reactProps()` now allows up to 100 fibers.

### Sidebar metadata

The inspected chat link's `conversation` prop was at ancestor 27, beyond the old
25-fiber limit. The earlier `historyItem` variant remains supported.

```js
// Ancestor memoizedProps for a regular chat link
{
  conversation: {
    id: "conversation-id",
    title: "Example chat",
    create_time: "2026-09-29T12:00:00Z",
    update_time: "2026-09-29T12:05:00Z"
  },
  conversationId: "conversation-id",
  isPinned: false,
  isActive: true
}
```

Project folder props were under `project.gizmo` at ancestor 23. Older project
links used `gizmo.gizmo` instead. Both contain the project ID and
`created_at` / `updated_at` fields. Match the metadata ID to the row/link ID before
using its dates; do not take an unrelated conversation from a higher ancestor.

### Message items replace raw message props

The closest useful component supplied `item`, `items`, `index`, `conversationId`,
`localConversationId`, and `turnId`. The nearby `messages` prop was `undefined`.

```js
// User component, selected fields
{
  index: 0,
  item: {
    type: "user-message",
    messageId: "user-message-id",
    serverMessageId: "user-message-id",
    message: "Example question",
    sentAtMs: null,
    chatGptImageAttachments: [],
    chatGptFileAttachments: []
  }
}

// Assistant component, selected fields
{
  index: 2,
  item: {
    type: "assistant-message",
    messageId: "assistant-message-id",
    latestMessageId: "assistant-message-id",
    sourceMessageIds: ["assistant-message-id"],
    content: "Example answer",
    contentReferences: [],
    sentAtMs: null,
    completed: true
  }
}
```

The inspected turn's `items` contained a user message, a
`chatgpt-reasoning-group`, and an assistant message. Therefore `index: 2` is an
item index within that turn, not the displayed conversation message number.
The DOM search keys were `fallback-turn-0:0:user` and
`fallback-turn-0:2:assistant`; treat these as opaque search keys.

`normalizeItem()` maps `item.message` / `item.content` into export content and
preserves image/file placeholders. It excludes reasoning groups. Message lookup
matches the DOM IDs against `serverMessageId`, `messageId`, `latestMessageId`,
and `sourceMessageIds`, rather than assuming the first message is the right one.

### Creation dates are not guaranteed in Fiber

Both inspected items had **`sentAtMs: null`**. Do not convert that to zero or use
the current time. The compatibility adapter uses:

1. A matching server `create_time` captured by `response-data.js`.
2. A numeric `item.sentAtMs`, converted from milliseconds, when available.
3. No timestamp when neither source is available.

The response observer starts at `document_start`, reads clones of same-origin
`/backend-api/` JSON and SSE responses already requested by ChatGPT, and retains
only message IDs and creation dates in a bounded in-memory map. It makes no
additional requests. Refresh ChatGPT after loading/reloading the extension so
the observer can see the page's initial requests.

Legacy raw messages still use `message.create_time` with their ID, author, and
`content.parts`. Shared date parsing accepts Unix seconds, Unix milliseconds,
ISO strings, and `Date` objects (the last is needed by group-chat signals).

### Virtualized timeline and bookmark context

Higher ancestors exposed `turn.items`, `entry`, and an `entries` array. The adapter
uses loaded `entries[].turn.items` for export, including messages no longer
mounted in the DOM. Numbering counts user and assistant items in order and skips
reasoning groups. If no usable entries are available, it falls back to mounted
message elements. It does not fetch history that ChatGPT has not loaded.

Bookmark context also supports a draft `localConversationId` (`WEB:...`) paired
with a server `conversationId` in the newer props, while retaining the older
`conversation.id` / `conversation.serverId$()` path. An unresolved draft remains
unavailable for bookmarking.

### Feature compatibility and verification

The fix is based on v2.2 (`cc6b9d7`). It retains bookmarks, folders, notes, search,
sidebar filtering and badges, custom colors and font weights, all hover modes,
date formats and alignment, and Markdown/plain-text/JSON exports. The v2.2 popup,
storage bridge, and locale files are unchanged. Jump to Turn was removed upstream
in v2.1; this patch does not restore it.

The 18 regression tests cover the new layout, older props, timestamps, exports,
bookmark context/filtering, appearance, hover modes, and group-chat behavior.
Group-chat behavior remains based on the July observations below; it was not
separately re-inspected live for this update. See [compatibility notes](compatibility.md)
for the implementation files and manual verification steps.

## Props

### Sidebar : children of Link component

```json
{
  "id": "",
  "title": "",
  "create_time": "2025-12-11T23:53:52.397582Z",
  "update_time": "2025-12-11T23:54:45.683849Z",
  "pinned_time": null,
  "mapping": null,
  "current_node": null,
  "conversation_template_id": null,
  "gizmo_id": null,
  "is_archived": false,
  "is_starred": null,
  "is_do_not_remember": false,
  "memory_scope": "global_enabled",
  "context_scopes": null,
  "context_scopes_v2": {
    "context_scopes": [
      {
        "is_siloed": false,
        "scope_namespace": "global",
        "sub_scope": null
      }
    ]
  },
  "workspace_id": null,
  "async_status": null,
  "safe_urls": [],
  "blocked_urls": [],
  "conversation_origin": null,
  "snippet": null,
  "sugar_item_id": null,
  "sugar_item_visible": false
}
```

### chat（key:text-message-key）

```json
{
  "className": null,
  "message": {
    "id": null,
    "author": null,
    "create_time": 1763464858.260357,
    "update_time": 1763464864.601976,
    "content": null,
    "status": null,
    "end_turn": true,
    "weight": 1,
    "metadata": {
      "finish_details": {
        "type": null,
        "stop_tokens": null
      },
      "is_complete": true,
      "sonic_classification_result": {
        "latency_ms": 0.3175020101480186,
        "simple_search_prob": 0.28600987952416607,
        "complex_search_prob": 0.0031268603592872484,
        "no_search_prob": 0.7108632601165467,
        "search_complexity_decision": null,
        "search_decision": false,
        "simple_search_threshold": 0,
        "complex_search_threshold": 0.4,
        "no_search_threshold": 0.12,
        "threshold_order": null,
        "classifier_config_name": null,
        "classifier_config": null,
        "decision_source": null,
        "passthrough_tool_names": null
      },
      "content_references": [
        {
          "matched_text": "",
          "start_idx": 319,
          "end_idx": 365,
          "safe_urls": [""],
          "refs": [],
          "alt": "",
          "prompt_text": null,
          "type": "grouped_webpages",
          "items": [""],
          "fallback_items": null,
          "status": "done",
          "error": null,
          "style": null
        },
      ],
      "citations": [],
      "request_id": null,
      "message_type": null,
      "model_slug": null,
      "default_model_slug": null,
      "parent_id": null,
      "turn_exchange_id": null,
      "timestamp_": null,
      "model_switcher_deny": []
    },
    "recipient": null,
    "channel": null,
    "clientMetadata": null
  },
  "isFeedbackEnabled": true,
  "isFinalUserTurn": false,
  "isWithinFirstAssistantTurns": true,
  "isCompletionInProgress": false,
  "hasActiveRequest": false,
  "turnIndex": 2,
  "conversation": {
    "ctx": null,
    "id": null,
    "serverId$": null
  },
  "isUserTurn": false,
  "prevGroupedMessageType": 15,
  "prevGroupedMessages": [
    {
      "id": null,
      "author": {
        "role": null,
        "name": null,
        "metadata": null
      },
      "create_time": 1763464858.7070181,
      "update_time": null,
      "content": {
        "content_type": null,
        "model_set_context": null,
        "repository": null,
        "repo_summary": null,
        "structured_context": null
      },
      "status": null,
      "end_turn": null,
      "weight": 1,
      "metadata": {
        "request_id": null,
        "message_type": null,
        "model_slug": null,
        "default_model_slug": null,
        "parent_id": null,
        "turn_exchange_id": null,
        "timestamp_": null,
        "model_switcher_deny": null
      },
      "recipient": null,
      "channel": null,
      "clientMetadata": null
    }
  ],
  "citableMessages": [],
  "superWidgetContent": null
}

```

### project-pills (project folder)

```html
<a tabindex="0" data-fill="" class="group __menu-item hoverable" data-sidebar-item="true" href="/g/g-p-690dd49d9a748191bcc982ad699ff4d7-react-study/project" data-discover="true"><div class="flex min-w-0 items-center gap-1.5"><div class="flex items-center justify-center group-disabled:opacity-50 group-data-disabled:opacity-50 icon"><button class="icon" data-state="closed"><div class="[&amp;_path]:stroke-current text-token-text-primary" style="width: 20px; height: 20px;"><div><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 20 20" width="20" height="20" preserveAspectRatio="xMidYMid meet" style="width: 100%; height: 100%; transform: translate3d(0px, 0px, 0px); content-visibility: visible;"><defs><clipPath id="__lottie_element_18"><rect width="20" height="20" x="0" y="0"></rect></clipPath></defs><g clip-path="url(#__lottie_element_18)"><g transform="matrix(1,0,0,1,0,0)" opacity="1" style="display: block;"><g opacity="1" transform="matrix(1.0285816192626953,-0.006075212266296148,0.13446564972400665,0.9714184403419495,0.7259734272956848,3.885779857635498)"><path stroke-linecap="round" stroke-linejoin="miter" fill-opacity="0" stroke-miterlimit="4" stroke="rgb(0,0,0)" stroke-opacity="1" stroke-width="1.33" d=" M14.5,5.644999980926514 C14.5,5.572000026702881 14.5,5.498000144958496 14.5,5.425000190734863 C14.5,4.094880104064941 14.5,3.429810047149658 14.241100311279297,2.9217700958251953 C14.013400077819824,2.4748899936676025 13.650099754333496,2.111560106277466 13.203200340270996,1.8838599920272827 C12.695199966430664,1.625 12.030099868774414,1.625 10.699999809265137,1.625 C9.931366920471191,1.625 9.16273307800293,1.625 8.394100189208984,1.625 C8.242400169372559,1.625 8.166600227355957,1.625 8.093500137329102,1.6204999685287476 C7.561999797821045,1.5877100229263306 7.056839942932129,1.377210021018982 6.6593098640441895,1.0228099822998047 C6.604680061340332,0.974120020866394 6.551270008087158,0.9202499985694885 6.444439888000488,0.8125 C6.444439888000488,0.8125 6.444439888000488,0.8125 6.444439888000488,0.8125 C6.337619781494141,0.7047500014305115 6.284210205078125,0.650879979133606 6.229579925537109,0.6021900177001953 C5.83204984664917,0.24778999388217926 5.326930046081543,0.037289999425411224 4.795370101928711,0.0044999998062849045 C4.722330093383789,0 4.646470069885254,0 4.494740009307861,0 C4.263160228729248,0 4.031579971313477,0 3.799999952316284,0 C2.4698801040649414,0 1.8048100471496582,0 1.2967699766159058,0.2588599920272827 C0.8498899936676025,0.48655998706817627 0.48655998706817627,0.8498899936676025 0.2588599920272827,1.2967699766159058 C0,1.8048100471496582 0,2.469870090484619 0,3.799999952316284 C0,5.599999904632568 0,7.400000095367432 0,9.199999809265137 C0,10.530099868774414 0,11.195199966430664 0.2588599920272827,11.703200340270996 C0.48655998706817627,12.150099754333496 0.8498899936676025,12.513400077819824 1.2967699766159058,12.741100311279297 C1.8048100471496582,13 2.4698801040649414,13 3.799999952316284,13 C4.616666793823242,13 5.433333396911621,13 6.25,13"></path></g></g><g transform="matrix(1,0,0,1,0,0)" opacity="1" style="display: block;"><g opacity="1" transform="matrix(1,0,-0.3057306706905365,1,4.790250301361084,9.694989204406738)"><path stroke-linecap="round" stroke-linejoin="miter" fill-opacity="0" stroke-miterlimit="4" stroke="rgb(0,0,0)" stroke-opacity="1" stroke-width="1.33" d=" M0.5920000076293945,0 C0.38477998971939087,0 0.2811700105667114,0 0.20202000439167023,0.03518543392419815 C0.1324000060558319,0.06613081693649292 0.07580000162124634,0.11551953852176666 0.04033000022172928,0.17625868320465088 C0,0.2453034520149231 0,0.3356967568397522 0,0.5164834260940552 C0,1.5075702667236328 0,2.4986572265625 0,3.489743947982788 C0,4.650174140930176 0,5.230432510375977 0.2588599920272827,5.673631191253662 C0.48655998706817627,6.063523769378662 0.8498899936676025,6.380568027496338 1.2967699766159058,6.579222202301025 C1.8048100471496582,6.805009365081787 2.4698801040649414,6.805009365081787 3.799999952316284,6.805009365081787 C6.099999904632568,6.805009365081787 8.399999618530273,6.805009365081787 10.699999809265137,6.805009365081787 C12.030099868774414,6.805009365081787 12.695199966430664,6.805009365081787 13.203200340270996,6.579222202301025 C13.650099754333496,6.380568027496338 14.013400077819824,6.063523769378662 14.241100311279297,5.673631191253662 C14.5,5.230432510375977 14.5,4.650174140930176 14.5,3.489743947982788 C14.5,2.4986572265625 14.5,1.5075702667236328 14.5,0.5164834260940552 C14.5,0.3356967568397522 14.5,0.2453034520149231 14.459699630737305,0.17625868320465088 C14.424200057983398,0.11551953852176666 14.367600440979004,0.06613081693649292 14.29800033569336,0.03518543392419815 C14.218799591064453,0 14.11520004272461,0 13.907999992370605,0 C9.46933364868164,0 5.030666828155518,0 0.5920000076293945,0 C0.5920000076293945,0 0.5920000076293945,0 0.5920000076293945,0 C0.5920000076293945,0 0.5920000076293945,0 0.5920000076293945,0z"></path></g></g></g></svg></div></div></button></div><div class="flex min-w-0 grow items-center gap-2.5"><div class="truncate">React Study</div></div></div><div class="trailing highlight text-token-text-tertiary"><button tabindex="0" data-trailing-button="" class="__menu-item-trailing-btn" type="button" id="radix-_r_ef_" aria-haspopup="menu" aria-expanded="false" data-state="closed"><div><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" aria-hidden="true" class="icon"><use href="/cdn/assets/sprites-core-mr1omm3f.svg#f6d0e2" fill="currentColor"></use></svg></div></button></div></a>
```

```json
{
  "gizmo": {
    "gizmo": {
      "id": "",
      "organization_id": "",
      "short_url": "",
      "author": {
        "user_id": "",
        "user_email": "",
        "display_name": "",
        "link_to": null,
        "is_verified": true,
        "selected_display": "name",
        "will_receive_support_emails": null,
        "display_socials": "[]"
      },
      "voice": {
        "id": "ember"
      },
      "workspace_id": null,
      "model": null,
      "default_model": null,
      "instructions": "",
      "display": {
        "name": "",
        "description": "",
        "prompt_starters": "[]",
        "profile_pic_id": null,
        "profile_picture_url": null,
        "categories": "[]",
        "emoji": null,
        "theme": null
      },
      "share_recipient": "",
      "created_at": "2025-11-07T11:14:37.603418+00:00",
      "updated_at": "2025-11-07T11:14:40.115110+00:00",
      "last_interacted_at": "2025-11-07T11:52:25.002897+00:00",
      "num_interactions": 10,
      "tags": [
        "private"
      ],
      "is_unassigned": false,
      "version": 1,
      "version_author": null,
      "version_created_at": "2025-11-07T11:14:38.254514+00:00",
      "version_updated_at": "2025-11-07T11:14:39.928395+00:00",
      "live_version": 1,
      "training_disabled": false,
      "sharing_targets": [
        "{allowed: true, moderated_fields: null, recipient: …}",
        "{allowed: true, moderated_fields: null, recipient: …}"
      ],
      "appeal_info": null,
      "vanity_metrics": {
        "num_conversations": null,
        "num_conversations_str": null,
        "created_ago_str": null,
        "review_stats": null
      },
      "workspace_approval_date": null,
      "workspace_approved": null,
      "sharing": {
        "subjects": "[]",
        "recipient": "private"
      },
      "current_user_permission": {
        "can_delete": true,
        "can_export": true,
        "can_read": true,
        "can_write": true,
        "can_share": true,
        "can_view_config": true
      },
      "gizmo_type": "snorlax",
      "context_stuffing_budget": 49152,
      "conversation_copy_in_progress": false,
      "gizmo_snorlax_type": null,
      "memory_enabled": true,
      "memory_scope": "global",
      "goal": null
    },
    "tools": "[]",
    "files": "[]",
    "product_features": "{attachments: {…}}"
  },
  "isActive": true
}
```



### project-chat (class: ps-9)

```json
{
  "className": "ps-9",
  "conversation": {
    "id": "",
    "title": "",
    "create_time": "2025-11-07T09:42:01.352818Z",
    "update_time": "2025-11-07T11:52:07.399687Z",
    "pinned_time": null,
    "mapping": null,
    "current_node": null,
    "conversation_template_id": "",
    "gizmo_id": "",
    "is_archived": false,
    "is_starred": null,
    "is_do_not_remember": false,
    "memory_scope": "global_enabled",
    "context_scopes": null,
    "context_scopes_v2": null,
    "workspace_id": null,
    "async_status": null,
    "safe_urls": "[]",
    "blocked_urls": "[]",
    "conversation_origin": null,
    "snippet": "",
    "sugar_item_id": null,
    "sugar_item_visible": false,
    "owner": {
      "user_id": "",
      "user_email": "",
      "name": "",
      "avatar_url": ""
    }
  },
  "isActive": false
}
```

### group-chat

```json
{
  "room": {
    "id": "",
    "type": "GROUP_DM",
    "appSource$": "() => {}",
    "projectId": null,
    "name$": "() => {}",
    "assistantPersonality$": "() => {}",
    "assistantHeartbeatTaskList$": "() => {}",
    "members$": "() => {}",
    "memberProfileSnapshots$": "() => {}",
    "messages$": "() => {}",
    "optimisticMessages$": "() => {}",
    "threadSidebar$": "() => {}",
    "viewMessages$": "() => {}",
    "lastReadAt$": "() => {}",
    "isFetchingMessages$": "() => {}",
    "hasFetchedBeginning$": "() => {}",
    "createdAt": "Thu Jul 02 2026 12:00:40 GMT+0800 (Taiwan Standard Time)",
    "assistantHeartbeats$": "() => {}",
    "userHeartbeats$": "() => {}",
    "updatedAt$": "() => {}",
    "pinned$": "() => {}",
    "pinnedAt$": "() => {}",
    "unreadMessageCount$": "() => {}",
    "shouldAutoRespond$": "() => {}",
    "groupLink$": "() => {}",
    "groupLinkShareText$": "() => {}",
    "shouldInsertHeader$": "() => {}",
    "creatorAccountUserId$": "() => {}",
    "fetchSource$": "() => {}",
    "_oai_internal_roomSystemInstructions": null,
    "_oai_internal_speakDecisionToolDescription": null
  },
  "icon": "a() {}",
  "showPinnedIndicator": false
}
```

```html
<a tabindex="0" data-active="" data-fill="" class="group __menu-item hoverable" draggable="false" aria-label="Malaysia in August Tips" data-sidebar-item="true" href="/gg/" data-discover="true"><div class="flex min-w-0 grow items-center gap-2.5"><div class="truncate">Malaysia in August Tips</div></div><div class="trailing-pair"><div class="trailing highlight text-token-text-tertiary"><div class="flex items-center space-x-2"><button tabindex="0" data-trailing-button="" class="__menu-item-trailing-btn" aria-label="Open group chat options for Malaysia in August Tips" type="button" id="radix-_r_4o_" aria-haspopup="menu" aria-expanded="false" data-state="closed"><div><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" aria-hidden="true" class="icon"><use href="/cdn/assets/sprites-core-16f983c9.svg#f6d0e2" fill="currentColor"></use></svg></div></button></div></div><div class="trailing text-token-text-tertiary" data-trailing-style="default" tabindex="-1"><div class="flex items-center space-x-3"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" aria-hidden="true" class="icon-lg text-token-icon-primary -m-0.5 opacity-[0.15]"><use href="/cdn/assets/sprites-core-16f983c9.svg#115ad0" fill="currentColor"></use></svg></div></div></div></a>
```

#### Verified live (2026-07-02)

- Sidebar links are `a[href^="/gg/<32-hex-room-id>"]` (only the *active* room may render a bare `/gg/` href — use `room.id` from the fiber instead).
- The `room` prop sits ~5 fibers above the link. All `$`-suffixed fields are **callable getters**: `updatedAt$()` → Date (last activity), `name$()` → string, `pinned$()` → boolean, `hasFetchedBeginning$()` → boolean, `messages$()` → array of loaded messages.
- ⚠️ `room.createdAt` is the *client-side instantiation time*, not the room's creation time (it changes on every reload and can be later than `updatedAt$()`). The real creation time is `messages$()[0].createdAt` (the "X created the group chat" system notice) — trust it only when `hasFetchedBeginning$() === true`.
- Room messages: `div[data-message-id]` still matches; one fiber above each outer div is a `calpicoMessage` prop (`role`: system/user/assistant, `createdAt`: Date, user content: `content.text`, assistant content: `rawMessages[]` with standard `content.parts` + `metadata.content_references`, sender: `accountUserId`).
- ⚠️ Assistant bubbles nest *inner* `div[data-message-id]` divs (one per rawMessage segment) that carry a fake `turnIndex: 0` via the regular-chat props — anything iterating message divs in a room must skip nested ones (matters for export).
- The extension deliberately does **not** stamp messages inside group chats: the native room UI already shows message times, and injected full-width stamps break the row-flex bubble layout used for other members' messages (avatar beside a content column).
- `memberProfileSnapshots$()` stays an **empty array even in a room with 2 members** — don't rely on it. The member directory is `members$()`: array of `{role: "user", accountUserId, name, username, avatarUrl, isBlocked, canMessage}` (verified with a 2-member room; the assistant is not listed).
