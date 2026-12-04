import {
  escapeHtml,
  init_escape
} from "./chunk-HX3DTMN4.js";
import {
  __esm
} from "./chunk-R4ZCV5SP.js";

// shared/utils/html/entities.ts
function isUnicodeScalarValue(code) {
  return Number.isInteger(code) && code >= 0 && code <= 1114111 && !(code >= 55296 && code <= 57343);
}
function decodeHtmlEntities(s) {
  return s.replace(
    /&([a-zA-Z]+);/g,
    (match, name) => HTML_NAMED_ENTITIES[name] ?? match
  ).replace(/&#(\d+);/g, (match, digits) => {
    const code = parseInt(digits, 10);
    return isUnicodeScalarValue(code) ? String.fromCodePoint(code) : match;
  }).replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => {
    const code = parseInt(hex, 16);
    return isUnicodeScalarValue(code) ? String.fromCodePoint(code) : match;
  });
}
var HTML_NAMED_ENTITIES;
var init_entities = __esm({
  "shared/utils/html/entities.ts"() {
    "use strict";
    HTML_NAMED_ENTITIES = {
      nbsp: " ",
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      copy: "\xA9",
      reg: "\xAE",
      trade: "\u2122",
      bull: "\u2022",
      ndash: "\u2013",
      mdash: "\u2014",
      hellip: "\u2026",
      sect: "\xA7",
      para: "\xB6",
      deg: "\xB0",
      ldquo: "\u201C",
      rdquo: "\u201D",
      lsquo: "\u2018",
      rsquo: "\u2019"
    };
  }
});

// shared/utils/html/to-text.ts
function htmlToPlainText(html) {
  if (!html) return "";
  let s = String(html);
  s = s.replace(/\r\n?/g, "\n");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<li[^>]*>/gi, "\u2022 ");
  s = s.replace(
    /<a\b[^>]*\bhref\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_m, href, inner) => {
      const text = inner.replace(/<[^>]+>/g, "").trim();
      const url = (href || "").trim();
      if (!url) return text;
      if (!text) return url;
      if (text === url) return text;
      return `${text} (${url})`;
    }
  );
  s = s.replace(/<\/(p|li|ul|ol|div|h[1-6])>/gi, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeHtmlEntities(s);
  s = s.split("\n").map((line) => line.replace(/[ \t]+$/g, "")).join("\n");
  s = s.replace(/\n{3,}/g, "\n\n").trim();
  return s;
}
var init_to_text = __esm({
  "shared/utils/html/to-text.ts"() {
    "use strict";
    init_entities();
  }
});

// shared/delivery-fields.ts
function tokenCleanerFor(spec) {
  if (spec.tokenized === false) return null;
  return CLEAN_BY_SYNTAX[spec.syntax];
}
function mediumField(medium, key) {
  const spec = MEDIUM_FIELDS[medium].find((f) => f.key === key);
  if (!spec) {
    throw new Error(`Medium '${medium}' declares no field '${key}'`);
  }
  return spec;
}
function authoredFieldValue(spec, value) {
  if (typeof value === "string") return value;
  return spec.requiredForMessage ? "" : void 0;
}
function deriveEmailPlainText(bodyHtml) {
  return htmlToPlainText(bodyHtml);
}
function undeliverableReason(medium, blankFields) {
  const fields = blankFields.length > 0 ? blankFields.join(", ") : "a required field";
  const name = MEDIUM_LABELS[medium];
  return `Not sent: this ${name} message's ${fields} rendered blank, and a message is never sent with a substituted stand-in in place of a field it needs.`;
}
function isSafeRelativePath(url) {
  return url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\");
}
function applyFieldEligibility(specs, shaped) {
  const values = { ...shaped };
  for (const spec of specs) {
    if (!spec.blankWithout) continue;
    if (!(spec.key in values)) continue;
    if (!values[spec.blankWithout]) delete values[spec.key];
  }
  const blankRequired = [];
  for (const spec of specs) {
    if (!spec.requiredForMessage) continue;
    if (!(spec.key in shaped)) continue;
    if (!values[spec.key]) blankRequired.push(spec.key);
  }
  return { values, deliverable: blankRequired.length === 0, blankRequired };
}
function validateDeliveryFieldSpecs(specs) {
  const problems = [];
  if (!Array.isArray(specs) || specs.length === 0) {
    return ["declares no fields"];
  }
  const syntaxes = new Set(DELIVERY_FIELD_SYNTAX);
  const safeties = new Set(DELIVERY_FIELD_SAFETY);
  const seen = /* @__PURE__ */ new Set();
  for (const raw of specs) {
    const field = raw;
    if (!field || typeof field !== "object" || typeof field.key !== "string" || !field.key) {
      problems.push("has a field with no key");
      continue;
    }
    if (seen.has(field.key)) {
      problems.push(`declares field '${field.key}' more than once`);
    }
    seen.add(field.key);
    if (!field.syntax) {
      problems.push(`field '${field.key}' declares no syntax`);
    } else if (!syntaxes.has(field.syntax)) {
      problems.push(`field '${field.key}' declares unknown syntax '${field.syntax}'`);
    }
    if (field.safety !== void 0 && !safeties.has(field.safety)) {
      problems.push(`field '${field.key}' declares unknown safety rule '${field.safety}'`);
    }
    if (field.tokenized !== void 0 && typeof field.tokenized !== "boolean") {
      problems.push(`field '${field.key}' has a non-boolean tokenized`);
    }
    if (field.blankWithout !== void 0 && typeof field.blankWithout !== "string") {
      problems.push(`field '${field.key}' has a non-string blankWithout`);
    }
  }
  for (const raw of specs) {
    const field = raw;
    if (!field || typeof field !== "object") continue;
    if (typeof field.blankWithout === "string" && !seen.has(field.blankWithout)) {
      problems.push(
        `field '${field.key}' depends on '${field.blankWithout}', which is not a declared field`
      );
    }
  }
  return problems;
}
var DELIVERY_FIELD_SYNTAX, DELIVERY_FIELD_SAFETY, CLEAN_BY_SYNTAX, MEDIUM_NAMES, MEDIUM_FIELDS, MEDIUM_LABELS;
var init_delivery_fields = __esm({
  "shared/delivery-fields.ts"() {
    init_escape();
    init_to_text();
    DELIVERY_FIELD_SYNTAX = [
      "text",
      "html"
    ];
    DELIVERY_FIELD_SAFETY = [
      "relative-url"
    ];
    CLEAN_BY_SYNTAX = {
      text: (value) => value,
      html: (value, token) => token.emitsHtml ? value : escapeHtml(value)
    };
    MEDIUM_NAMES = ["email", "sms", "postal", "inapp"];
    MEDIUM_FIELDS = {
      /**
       * A subject and an HTML body.
       *
       * The subject is trimmed and REQUIRED: an email with no subject is
       * not sent and is recorded as a failure, never sent under a
       * substituted stand-in — a subject built entirely out of tokens can
       * render blank for one recipient and not another, and quietly mailing
       * "(no subject)" hides that from the author.
       *
       * There is no plain-text field. An email's plain-text alternative
       * part is DERIVED from the HTML body at send (see
       * {@link deriveEmailPlainText}), so the two parts of one email cannot
       * disagree with each other.
       */
      email: [
        { key: "subject", syntax: "text", trim: true, requiredForMessage: true },
        // Authored HTML: token values are escaped on the way in, then the
        // finished body is sanitized (a body can be written through the API
        // without passing the rich-text editor).
        { key: "bodyHtml", syntax: "html", trim: true }
      ],
      /** One trimmed, required body. A text with nothing in it is not a text. */
      sms: [{ key: "body", syntax: "text", trim: true, requiredForMessage: true }],
      /**
       * A letter body plus the operator-facing description of the mailing.
       *
       * Both are OPTIONAL, because the printed content of a letter does not
       * have to come from here at all: it may come from a template held by
       * the print vendor, or from a whole document the author supplies. A
       * surface that cannot print an authored body simply does not offer
       * one.
       */
      postal: [
        { key: "body", syntax: "html", trim: true },
        { key: "description", syntax: "text", trim: true }
      ],
      /**
       * A title and a PLAIN-TEXT body — in-app notifications are displayed
       * as text, so a rich-text editor over the body would only promise
       * formatting the reader never sees.
       *
       * The link is tokenized like every other field: shipped links point
       * at the record the notification is about ("/dispatch/job/{{…}}"), so
       * a link that could not carry a token would be a link to nothing in
       * particular. What it RENDERS to is checked as a same-app path — an
       * absolute URL or a "javascript:" address is dropped, because the
       * alerts bell hands this to the browser — and the label disappears
       * with a link that was dropped or was never set.
       */
      inapp: [
        { key: "title", syntax: "text", trim: true, requiredForMessage: true },
        { key: "body", syntax: "text", trim: true, requiredForMessage: true },
        { key: "linkUrl", syntax: "text", safety: "relative-url", trim: true },
        { key: "linkLabel", syntax: "text", trim: true, blankWithout: "linkUrl" }
      ]
    };
    MEDIUM_LABELS = {
      email: "email",
      sms: "SMS",
      postal: "postal",
      inapp: "in-app"
    };
  }
});

export {
  init_entities,
  init_to_text,
  DELIVERY_FIELD_SYNTAX,
  DELIVERY_FIELD_SAFETY,
  tokenCleanerFor,
  MEDIUM_NAMES,
  MEDIUM_FIELDS,
  mediumField,
  authoredFieldValue,
  deriveEmailPlainText,
  undeliverableReason,
  isSafeRelativePath,
  applyFieldEligibility,
  validateDeliveryFieldSpecs,
  init_delivery_fields
};
