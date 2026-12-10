import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { AnswerMarkdown } from "../client/src/answer-markdown";

describe("Contract Chat answer Markdown", () => {
  it("formats bold labels, paragraphs, headings and lists", () => {
    const html = renderToStaticMarkup(<AnswerMarkdown>{[
      "**Direct answer:** Meet with the Supervisor.",
      "",
      "## If the meeting doesn't resolve it",
      "",
      "- File a grievance.",
      "- Observe the deadline.",
    ].join("\n")}</AnswerMarkdown>);
    expect(html).toContain("<strong>Direct answer:</strong>");
    expect(html).toContain("<h2>");
    expect(html).toContain("<ul>");
    expect(html.match(/<li>/g)).toHaveLength(2);
    expect(html).not.toContain("**");
  });

  it("does not render raw HTML or remote images", () => {
    const html = renderToStaticMarkup(<AnswerMarkdown>{
      '<script>alert(1)</script>\n\n<img src="https://example.com/track" onerror="alert(1)">\n\n![tracking](https://example.com/track)\n\nSafe text'
    }</AnswerMarkdown>);
    expect(html).not.toMatch(/<script|<img|onerror=/);
    expect(html).not.toContain("https://example.com/track");
    expect(html).toContain("Safe text");
  });

  it("rejects executable URLs while securing ordinary links", () => {
    const html = renderToStaticMarkup(<AnswerMarkdown>{
      "[Bad](javascript:alert%281%29)\n\n[Reference](https://example.com/agreement)"
    }</AnswerMarkdown>);
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="https://example.com/agreement"');
    expect(html).toContain('rel="noopener noreferrer"');
  });
});
