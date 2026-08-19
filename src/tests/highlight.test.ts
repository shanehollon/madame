import { describe, it, expect } from "vitest";
import { renderHighlight, renderHighlightLines } from "../highlight";

// The existing assertions below describe the per-line token markup, without
// the line wrappers renderHighlight adds for measurement. Join the lines the
// same way renderHighlight does so those assertions keep testing the tokens.
function renderTokens(source: string): string {
  if (source === "") return "";
  const html = renderHighlightLines(source).join("\n");
  return source.endsWith("\n") ? `${html} ` : html;
}

describe("renderHighlight line wrappers", () => {
  it("wraps every source line in its own measurable span", () => {
    const out = renderHighlight("alpha\nbravo\ncharlie");
    expect(out.match(/<span class="hl-line">/g)?.length).toBe(3);
  });

  it("emits a wrapper for blank lines too, so they stay measurable", () => {
    const out = renderHighlight("alpha\n\nbravo");
    expect(out.match(/<span class="hl-line">/g)?.length).toBe(3);
    expect(out).toContain('<span class="hl-line"></span>');
  });

  it("keeps token markup intact inside the wrapper", () => {
    expect(renderHighlight("# Title")).toBe(
      '<span class="hl-line"><span class="tok-heading"><span class="tok-markup"># </span>Title</span></span>',
    );
  });

  it("returns empty string for empty input", () => {
    expect(renderHighlight("")).toBe("");
  });
});

describe("renderHighlight", () => {
  it("returns empty string for empty input", () => {
    expect(renderTokens("")).toBe("");
  });

  it("passes plain text through unchanged", () => {
    expect(renderTokens("just words")).toBe("just words");
  });

  it("escapes HTML special characters in plain text", () => {
    expect(renderTokens("a < b & c > d \"e\"")).toBe(
      "a &lt; b &amp; c &gt; d &quot;e&quot;",
    );
  });

  it("preserves multi-line plain text with newlines", () => {
    expect(renderTokens("line one\nline two")).toBe("line one\nline two");
  });

  it("appends a trailing space when source ends with newline (so <pre> renders the empty line)", () => {
    expect(renderTokens("hello\n")).toBe("hello\n ");
  });

  it("wraps an h1 with tok-heading and the # in tok-markup", () => {
    const out = renderTokens("# Title");
    expect(out).toBe(
      '<span class="tok-heading"><span class="tok-markup"># </span>Title</span>',
    );
  });

  it("supports h2 through h6", () => {
    expect(renderTokens("## Two")).toContain('tok-markup">## </span>Two');
    expect(renderTokens("###### Six")).toContain(
      'tok-markup">###### </span>Six',
    );
  });

  it("does not treat 7+ hashes as a heading", () => {
    expect(renderTokens("####### nope")).toBe("####### nope");
  });

  it("does not treat # without trailing space as a heading", () => {
    expect(renderTokens("#nope")).toBe("#nope");
  });

  it("highlights inline code", () => {
    const out = renderTokens("foo `bar` baz");
    expect(out).toContain('<span class="tok-code">');
    expect(out).toContain('<span class="tok-markup">`</span>bar<span class="tok-markup">`</span>');
  });

  it("escapes HTML inside inline code", () => {
    expect(renderTokens("`<script>`")).toContain("&lt;script&gt;");
  });

  it("highlights strong with **", () => {
    const out = renderTokens("**bold**");
    expect(out).toContain('<span class="tok-strong">');
    expect(out).toContain('<span class="tok-markup">**</span>bold<span class="tok-markup">**</span>');
  });

  it("highlights em with single *", () => {
    const out = renderTokens("*italic*");
    expect(out).toContain('<span class="tok-em">');
    expect(out).toContain('<span class="tok-markup">*</span>italic<span class="tok-markup">*</span>');
  });

  it("prefers strong over em for **", () => {
    const out = renderTokens("**bold**");
    expect(out).toContain('tok-strong');
    expect(out).not.toContain('tok-em');
  });

  it("highlights links with [text](url)", () => {
    const out = renderTokens("see [docs](https://example.com) here");
    expect(out).toContain('<span class="tok-link-text">docs</span>');
    expect(out).toContain('<span class="tok-link-url">https://example.com</span>');
    expect(out).toContain('<span class="tok-markup">[</span>');
    expect(out).toContain('<span class="tok-markup">](</span>');
    expect(out).toContain('<span class="tok-markup">)</span>');
  });

  it("leaves unclosed inline code as plain text", () => {
    expect(renderTokens("`unclosed")).toBe("`unclosed");
  });

  it("combines inline tokens within a heading", () => {
    const out = renderTokens("# Hello **world**");
    expect(out).toContain('tok-heading');
    expect(out).toContain('tok-strong');
  });

  it("highlights unordered list markers", () => {
    expect(renderTokens("- item")).toContain('<span class="tok-list-marker">-</span>');
    expect(renderTokens("* item")).toContain('<span class="tok-list-marker">*</span>');
    expect(renderTokens("+ item")).toContain('<span class="tok-list-marker">+</span>');
  });

  it("highlights ordered list markers", () => {
    expect(renderTokens("1. first")).toContain('<span class="tok-list-marker">1.</span>');
    expect(renderTokens("42. forty-two")).toContain('<span class="tok-list-marker">42.</span>');
  });

  it("preserves leading whitespace before list markers", () => {
    const out = renderTokens("  - nested");
    expect(out).toContain('  <span class="tok-list-marker">-</span>');
  });

  it("inline-tokenizes the body of a list item", () => {
    const out = renderTokens("- **bold** item");
    expect(out).toContain('tok-list-marker');
    expect(out).toContain('tok-strong');
  });

  it("highlights blockquotes", () => {
    const out = renderTokens("> quoted");
    expect(out).toContain('<span class="tok-quote">');
    expect(out).toContain('<span class="tok-markup">&gt; </span>');
  });

  it("inline-tokenizes the body of a blockquote", () => {
    const out = renderTokens("> see *this*");
    expect(out).toContain('tok-quote');
    expect(out).toContain('tok-em');
  });

  it("wraps fence delimiter lines in tok-codeblock + tok-markup", () => {
    const out = renderTokens("```\ncode\n```");
    const lines = out.split("\n");
    expect(lines[0]).toBe('<span class="tok-codeblock"><span class="tok-markup">```</span></span>');
    expect(lines[2]).toBe('<span class="tok-codeblock"><span class="tok-markup">```</span></span>');
  });

  it("treats lines inside a fence as tok-codeblock with no inline parsing", () => {
    const out = renderTokens("```\n**not bold**\n```");
    const lines = out.split("\n");
    expect(lines[1]).toBe('<span class="tok-codeblock">**not bold**</span>');
  });

  it("supports a language tag on the opening fence", () => {
    const out = renderTokens("```js\nx\n```");
    const lines = out.split("\n");
    expect(lines[0]).toContain('tok-codeblock');
    expect(lines[0]).toContain('```js');
  });

  it("preserves leading whitespace on a fence line (alignment with textarea)", () => {
    const out = renderTokens("  ```\n  code\n  ```");
    const lines = out.split("\n");
    expect(lines[0]).toBe('<span class="tok-codeblock"><span class="tok-markup">  ```</span></span>');
  });

  it("escapes HTML inside fenced code", () => {
    const out = renderTokens("```\n<div>\n```");
    expect(out).toContain('&lt;div&gt;');
  });

  it("returns to normal parsing after the closing fence", () => {
    const out = renderTokens("```\ncode\n```\n# After");
    expect(out).toContain('tok-heading');
  });
});
