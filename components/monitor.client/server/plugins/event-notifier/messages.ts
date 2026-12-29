/**
 * The fixed wording of the monitor notifiers, per medium. Every value that
 * comes from an incident, poll, connection or site is plain text: it is
 * escaped for email HTML, and left as it is for SMS and in-app.
 */
import type { NotifierMessageContent } from "../../../../../server/plugins/event-notifier/types";
import { absoluteUrl } from "../../../../../server/utils/base-url";
import { escapeHtml } from "../../../../../shared/utils/html/escape";
import type { MonitorPoll, MonitorPollStatus, MonitorSite } from "../../../shared/schema/monitor/schema";
import type { ConnectionDetails, ConnectionLatestPoll, IncidentDetails } from "./details";

/** One provider send. */
const SMS_MAX = 1600;
/** The in-app sender refuses anything longer. */
const INAPP_TITLE_MAX = 100;
const INAPP_BODY_MAX = 500;
/** Poll JSON allowed in one email (HTML and plain text together), leaving room in about 10 MB for the rest. */
const EMAIL_JSON_MAX_BYTES = 9 * 1024 * 1024;

export type MonitorMedium = "email" | "sms" | "inapp";
export type MonitorMessages = Record<MonitorMedium, () => NotifierMessageContent>;

const sitePath = (site: MonitorSite) => `/monitor/site/${encodeURIComponent(site.id)}`;
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const messageText = (message: string | null) => (message ? oneLine(message) : "(no message)");

/** Cuts to `max` characters, marking the cut and never splitting a surrogate pair. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…`;
}

/** Cuts several texts to share `max` characters; short ones leave their spare room to long ones. */
function share(texts: string[], max: number): string[] {
  const result = [...texts];
  let left = max;
  texts.map((_, index) => index)
    .sort((a, b) => texts[a].length - texts[b].length)
    .forEach((index, done) => {
      result[index] = clip(texts[index], Math.floor(left / (texts.length - done)));
      left -= result[index].length;
    });
  return result;
}

const smsBody = (text: string, site: MonitorSite) => {
  const url = absoluteUrl(sitePath(site));
  return `${clip(text, SMS_MAX - url.length - 1)} ${url}`;
};

const inapp = (title: string, body: string, site: MonitorSite): NotifierMessageContent => ({
  title: clip(oneLine(title), INAPP_TITLE_MAX),
  body: clip(body, INAPP_BODY_MAX),
  linkUrl: sitePath(site),
  linkLabel: "View Site",
});

// Stored times are the server's wall clock, so they are printed as stored and labelled.
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const time = (wallClock: string) => `${wallClock.slice(0, 19)} (${zone()})`;

function elapsed(start: string, end: string): string {
  const instant = (value: string) => new Date(value.replace(" ", "T")).getTime();
  let seconds = Math.max(0, Math.round((instant(end) - instant(start)) / 1000));
  const parts: string[] = [];
  for (const [unit, size] of [["d", 86400], ["h", 3600], ["m", 60]] as const) {
    if (seconds >= size) parts.push(`${Math.floor(seconds / size)}${unit}`);
    seconds %= size;
  }
  if (seconds || !parts.length) parts.push(`${seconds}s`);
  return parts.join(" ");
}

const heading = (text: string) => `<h3>${escapeHtml(text)}</h3>`;
const field = (label: string, value: string) => `<div><strong>${label}:</strong> ${escapeHtml(value)}</div>`;
const note = (text: string) => `<div>${escapeHtml(text)}</div>`;
const longField = (label: string, value: string | null) =>
  `<div><strong>${label}:</strong></div><div>${escapeHtml(value || "(no message)").replace(/\r\n?|\n/g, "<br>")}</div>`;
const link = (label: string, url: string) =>
  `<div>${label}: <a href="${escapeHtml(url)}">${escapeHtml(url)}</a></div>`;
const siteBlock = (site: MonitorSite) =>
  field("Site", site.name) + field("Sirius ID", site.siriusId || "None");
const linkBlock = (site: MonitorSite) =>
  `<br>${link("View the site", absoluteUrl(sitePath(site)))}` +
  link("Incidents", absoluteUrl(`${sitePath(site)}/incidents`));

/** Poll JSON in full until the email would grow too large; from then on every further block is left out. */
function jsonWriter(site: MonitorSite) {
  let used = 0;
  let full = false;
  return (data: unknown): string => {
    if (data === null || data === undefined) return note("No JSON was stored for this poll.");
    const json = JSON.stringify(data, null, 2);
    const escaped = escapeHtml(json);
    used += full ? 0 : Buffer.byteLength(escaped) + Buffer.byteLength(json);
    full ||= used > EMAIL_JSON_MAX_BYTES;
    if (full) {
      return note("The JSON is left out because this email would be too large. See it on the site:") +
        link("View the site", absoluteUrl(sitePath(site)));
    }
    return `<div><strong>JSON:</strong></div><div><pre style="white-space:pre-wrap;overflow-wrap:break-word;` +
      `font-family:monospace;font-size:12px">${escaped}</pre></div>`;
  };
}

const pollSummary = (poll: MonitorPoll) =>
  field("Time", time(poll.timestamp)) +
  field("Status", poll.status) +
  field("Duration", poll.duration === null ? "Not recorded" : `${poll.duration} ms`);

function pollBlock(title: string, poll: MonitorPoll | null, missing: string, json: (data: unknown) => string) {
  if (!poll) return heading(title) + note(missing);
  return heading(title) + field("Poll ID", poll.id) + pollSummary(poll) +
    field("Metric", poll.metric ?? "None") + longField("Message", poll.message) + json(poll.data);
}

const connectionLines = (connection: ConnectionDetails) =>
  field("Name", connection.name) + field("Type", connection.type) +
  (connection.url ? field("Address", connection.url) : "") +
  (connection.path ? field("Path", connection.path) : "");

function incidentBlock(title: string, details: IncidentDetails, json: (data: unknown) => string): string {
  const { incident, worst, connection, startPoll, endPoll } = details;
  const closed = !incident.active;
  return heading(title) +
    field("Incident ID", incident.id) +
    field("Current status", incident.status) +
    field("Worst status reached", worst) +
    field("State", closed ? "Closed" : "Open") +
    field("Started", time(incident.startDate)) +
    (closed || incident.endDate ? field("Ended", incident.endDate ? time(incident.endDate) : "Not recorded") : "") +
    (closed ? field("Duration", incident.endDate ? elapsed(incident.startDate, incident.endDate) : "Not recorded") : "") +
    longField("Incident message", incident.message) +
    heading("Connection") +
    (connection ? connectionLines(connection)
      : note("No connection is recorded for this incident (none was chosen, or it has since been deleted).")) +
    pollBlock("Opening poll", startPoll,
      "No opening poll is recorded: the incident was entered by hand, or the poll has since been removed.", json) +
    (closed ? pollBlock("Closing poll", endPoll,
      "No closing poll is recorded: the incident was closed by hand, or the poll has since been removed.", json) : "");
}

export function incidentMessages(
  event: "opened" | "closed",
  site: MonitorSite,
  details: IncidentDetails,
): MonitorMessages {
  const { incident, endPoll } = details;
  const headline = `Monitor incident ${event}`;
  const summary = [messageText(incident.message)];
  const labels = [""];
  if (event === "closed") {
    labels[0] = "Incident: ";
    labels.push("Closing poll: ");
    summary.push(endPoll ? messageText(endPoll.message) : "none recorded");
  }
  const lines = (texts: string[]) => texts.map((text, i) => `${labels[i]}${text}`).join("\n");
  return {
    email: () => ({
      subject: oneLine(`${headline}: ${site.name} - ${incident.status}`),
      bodyHtml: `<h2>${headline}</h2>` + siteBlock(site) + linkBlock(site) +
        incidentBlock("Incident", details, jsonWriter(site)),
    }),
    sms: () => ({
      body: smsBody(`${headline} (${incident.status}): ${clip(oneLine(site.name), 100)}\n${lines(summary)}`, site),
    }),
    inapp: () => {
      const name = clip(oneLine(site.name), 80);
      const fixed = name.length + 1 + lines(summary.map(() => "")).length;
      return inapp(`Incident ${event} (${incident.status}): ${site.name}`,
        `${name}\n${lines(share(summary, INAPP_BODY_MAX - fixed))}`, site);
    },
  };
}

export interface HeartbeatDetails {
  date: string;
  status: MonitorPollStatus;
  open: IncidentDetails[];
  connections: ConnectionLatestPoll[];
}

/** The open incidents' messages within `max` characters; any that cannot fit are counted. */
function openList(open: IncidentDetails[], max: number): string {
  if (!open.length) return "No open incidents.";
  const shown = open.slice(0, Math.max(1, Math.floor((max - 40) / 60)));
  const lead = shown.map(({ incident }, i) => `${i + 1}) ${incident.status}: `);
  const more = open.length > shown.length ? `\n…and ${open.length - shown.length} more` : "";
  const fixed = lead.join("").length + shown.length + more.length;
  const texts = share(shown.map(({ incident }) => messageText(incident.message)), max - fixed);
  return texts.map((text, i) => `${lead[i]}${text}`).join("\n") + more;
}

export function heartbeatMessages(site: MonitorSite, heartbeat: HeartbeatDetails): MonitorMessages {
  const { date, status, open, connections } = heartbeat;
  const count = `${open.length} open incident${open.length === 1 ? "" : "s"}`;
  const summary = (name: string, max: number) => {
    const head = `${name}: ${status} on ${date}, ${count}.`;
    return `${head}\n${openList(open, max - head.length - 1)}`;
  };
  return {
    email: () => {
      const json = jsonWriter(site);
      return {
        subject: oneLine(`Monitor heartbeat: ${site.name} - ${status}`),
        bodyHtml: "<h2>Monitor heartbeat</h2>" + siteBlock(site) +
          field("Date", `${date} (${zone()})`) +
          field("Overall status", status) +
          field("Open incidents", String(open.length)) +
          linkBlock(site) +
          (open.length
            ? open.map((details, i) => incidentBlock(`Open incident ${i + 1} of ${open.length}`, details, json)).join("")
            : "<br>" + note("There are no open incidents.")) +
          heading("Latest poll of each connection") +
          (connections.length ? connections.map(({ connection, enabled, poll }) =>
            "<br>" + field("Connection", `${connection.name} (${connection.type})${enabled ? "" : ", switched off"}`) +
            (poll ? pollSummary(poll) + longField("Message", poll.message) : note("No poll is recorded."))).join("")
            : note("The site has no connections.")),
      };
    },
    sms: () => {
      const url = absoluteUrl(sitePath(site));
      return { body: smsBody(summary(`Monitor heartbeat: ${clip(oneLine(site.name), 100)}`, SMS_MAX - url.length - 1), site) };
    },
    inapp: () => inapp(`Heartbeat (${status}): ${site.name}`,
      summary(clip(oneLine(site.name), 80), INAPP_BODY_MAX), site),
  };
}
