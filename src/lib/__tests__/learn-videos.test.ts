import { describe, expect, it } from "vitest";
import { GLOSSARY } from "../learn/glossary";
import { LEARN_VIDEOS } from "../learn/videos";
import { SOCIAL_LINKS } from "../social";

describe("learn videos", () => {
  it("hangs every video under an existing glossary entry", () => {
    const ids = new Set(GLOSSARY.map((e) => e.id));
    for (const id of Object.keys(LEARN_VIDEOS)) expect(ids.has(id), id).toBe(true);
  });

  it("links only to YouTube, with a title, each video once", () => {
    const urls = Object.values(LEARN_VIDEOS).flat().map((v) => {
      expect(v.title.trim()).not.toBe("");
      expect(v.url).toMatch(/^https:\/\/www\.youtube\.com\/(watch\?v=|shorts\/)[\w-]{11}$/);
      return v.url;
    });
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("lists the YouTube channel with the other networks", () => {
    expect(SOCIAL_LINKS.map((l) => l.label)).toContain("YouTube");
    for (const l of SOCIAL_LINKS) expect(l.href).toMatch(/^https:\/\//);
  });
});
