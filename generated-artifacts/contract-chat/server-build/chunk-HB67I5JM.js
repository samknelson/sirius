import {
  init_entities,
  init_to_text
} from "./chunk-YNIAVKDD.js";
import {
  init_escape
} from "./chunk-HX3DTMN4.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/utils/html/policies.ts
var SAFE_URI_PATTERN, RICH_DOCUMENT_TAGS, RICH_DOCUMENT_ATTR, HTML_SANITIZE_POLICIES;
var init_policies = __esm({
  "shared/utils/html/policies.ts"() {
    "use strict";
    SAFE_URI_PATTERN = /^(?:https?|mailto|tel):|^[/#]|^[^:]*$/i;
    RICH_DOCUMENT_TAGS = [
      "strong",
      "b",
      "em",
      "i",
      "u",
      "ul",
      "ol",
      "li",
      "br",
      "p",
      "a",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "table",
      "thead",
      "tbody",
      "tfoot",
      "tr",
      "th",
      "td"
    ];
    RICH_DOCUMENT_ATTR = ["href", "target", "rel", "colspan", "rowspan", "scope"];
    HTML_SANITIZE_POLICIES = {
      /**
       * Long-form staff-authored body copy that may include tables and
       * headings: help entries, and the HTML fields of delivered/previewed
       * messages (which are shaped through the same sanitizer so preview and
       * delivery can never disagree).
       */
      "rich-document": {
        description: "Staff-authored body copy with headings, lists, links and tables",
        tags: RICH_DOCUMENT_TAGS,
        attributes: RICH_DOCUMENT_ATTR,
        uriPattern: SAFE_URI_PATTERN
      },
      /**
       * Documents composed in the rich-text editor and rendered back to
       * readers: contract section bodies, the worker time-off-sick banner.
       * Mirrors the editor's own authoring allowlist — see the note above.
       */
      "authored-document": {
        description: "Editor-composed documents rendered back read-only (contracts, banners)",
        tags: RICH_DOCUMENT_TAGS,
        attributes: RICH_DOCUMENT_ATTR,
        uriPattern: SAFE_URI_PATTERN
      },
      /**
       * Intermediate input policy ONLY for converting legacy token chips.
       * Events, active elements and unsafe URLs are still removed. The extra
       * span/data-token vocabulary survives just long enough to become text;
       * sanitizeTemplateHtml applies the normal document policy afterward.
       */
      "legacy-token-document": {
        description: "Safe intermediate document for legacy token-to-text conversion",
        tags: [...RICH_DOCUMENT_TAGS, "span"],
        attributes: [...RICH_DOCUMENT_ATTR, "data-token"],
        uriPattern: SAFE_URI_PATTERN
      },
      /**
       * Short admin-authored blurbs that get to carry presentation hooks
       * (`span`/`div` with a `class`) but no tables: the login page intro,
       * its admin preview on Site Information, dashboard welcome messages.
       */
      "styled-text": {
        description: "Short admin-authored blurbs with span/div/class styling hooks",
        tags: [
          "b",
          "i",
          "em",
          "strong",
          "u",
          "p",
          "br",
          "ul",
          "ol",
          "li",
          "h1",
          "h2",
          "h3",
          "h4",
          "h5",
          "h6",
          "a",
          "span",
          "div"
        ],
        attributes: ["href", "target", "rel", "class"],
        uriPattern: SAFE_URI_PATTERN
      },
      /**
       * Snapshots of documents a worker actually signed (`esigs.doc_render`),
       * rendered back in the signature modal and the signed-document view.
       *
       * Wider than `authored-document` on purpose, and the extra width is
       * evidence-driven rather than generous: a signed snapshot is the
       * definition body PLUS the blocks the signing page appends around it
       * (bargaining unit, acknowledged statements, rate), and those are built
       * as `div`/`span` carrying inline `style`. Narrowing to
       * `authored-document` would strip the rules, borders and check marks
       * out of documents people have already put their name to, which is a
       * worse outcome than the width: the point of sanitizing a signed
       * snapshot is to stop a script in it executing, NOT to re-edit what the
       * document says.
       *
       * `style` is the load-bearing addition. DOMPurify still parses and
       * filters its value, so `expression()`/`url(javascript:)` do not
       * survive; what survives is layout.
       *
       * Sized against the stored corpus, and that sizing is re-checkable:
       * `scripts/tools/audit-signed-document-sanitize.ts` sanitizes every
       * stored record under this policy and reports any whose bytes change.
       * It is a data audit a human runs deliberately, not an automatic gate.
       */
      "signed-document": {
        description: "Signed e-signature document snapshots, rendered back read-only",
        tags: [...RICH_DOCUMENT_TAGS, "div", "span"],
        attributes: [...RICH_DOCUMENT_ATTR, "style", "class"],
        uriPattern: SAFE_URI_PATTERN
      },
      /**
       * DOMPurify's built-in defaults — a broad HTML allowlist that still
       * removes scripts, event handlers and unsafe URI schemes. Used by the
       * site footer, whose markup is site-operator authored and has never
       * been narrowed. Deliberately left as-is: narrowing it is a visible
       * behavior change for existing footers, not a refactor.
       */
      "library-default": {
        description: "DOMPurify defaults \u2014 broad markup, operator-authored (site footer)"
      }
    };
  }
});

// shared/utils/html/sanitize.ts
import DOMPurify from "isomorphic-dompurify";
function sanitizeHtml(html, policy) {
  return DOMPurify.sanitize(html, sanitizerConfig(policy));
}
function sanitizerConfig(policy) {
  const allowlist = typeof policy === "string" ? HTML_SANITIZE_POLICIES[policy] : policy;
  const config = {};
  if (allowlist.tags) config.ALLOWED_TAGS = [...allowlist.tags];
  if (allowlist.attributes) config.ALLOWED_ATTR = [...allowlist.attributes];
  if (allowlist.uriPattern) config.ALLOWED_URI_REGEXP = allowlist.uriPattern;
  return config;
}
function sanitizeTemplateHtml(html, policy = "rich-document") {
  if (!/data-token/i.test(html)) return sanitizeHtml(html, policy);
  const root = DOMPurify.sanitize(html, {
    ...sanitizerConfig("legacy-token-document"),
    RETURN_DOM: true
  });
  root.querySelectorAll("span[data-token]").forEach((el) => {
    const token = el.getAttribute("data-token") || "";
    el.replaceWith(el.ownerDocument.createTextNode(`{{${token}}}`));
  });
  return sanitizeHtml(root.innerHTML, policy);
}
var init_sanitize = __esm({
  "shared/utils/html/sanitize.ts"() {
    "use strict";
    init_entities();
    init_policies();
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      const el = node;
      if (el.nodeType !== 1 || !el.getAttribute || !el.setAttribute) return;
      if (el.getAttribute("target") === "_blank") {
        el.setAttribute("rel", "noopener noreferrer");
      }
    });
  }
});

// shared/utils/html/index.ts
var init_html = __esm({
  "shared/utils/html/index.ts"() {
    "use strict";
    init_escape();
    init_entities();
    init_to_text();
    init_policies();
    init_sanitize();
  }
});

export {
  sanitizeHtml,
  sanitizeTemplateHtml,
  init_sanitize,
  init_html
};
