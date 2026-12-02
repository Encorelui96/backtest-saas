import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GLOSSARY } from "../learn/glossary";
import { LEARN_VIDEOS, NOT_INDICATORS, thumbnailOf, videosOf, youtubeId } from "../learn/videos";
import { SOCIAL_LINKS } from "../social";

describe("learn videos", () => {
  it("hangs every video under an existing glossary entry", () => {
    const ids = new Set(GLOSSARY.map((e) => e.id));
    for (const id of Object.keys(LEARN_VIDEOS)) expect(ids.has(id), id).toBe(true);
  });

  it("links only to long YouTube videos (no Shorts), with a title, each video once", () => {
    const out = Object.values(LEARN_VIDEOS).flat().filter((v) => v.url !== undefined);
    for (const v of out) {
      expect(v.title?.trim()).toBeTruthy();
      expect(v.url).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
    }
    expect(new Set(out.map((v) => v.url)).size).toBe(out.length);
  });

  it("keeps each video's thumbnail in the site's own files", () => {
    for (const v of Object.values(LEARN_VIDEOS).flat()) {
      if (!v.url) continue;
      expect(youtubeId(v.url)).toHaveLength(11);
      expect(existsSync(join(process.cwd(), "public", thumbnailOf(v.url))), thumbnailOf(v.url)).toBe(true);
    }
  });

  it("puts a video box under every indicator, « Vidéo bientôt » until its video is out", () => {
    const rules = GLOSSARY.filter((e) => e.category === "regles");
    for (const id of NOT_INDICATORS) expect(rules.some((e) => e.id === id), id).toBe(true);
    for (const e of rules) {
      const boxes = videosOf(e);
      if (NOT_INDICATORS.includes(e.id)) expect(boxes, e.id).toEqual([]);
      else expect(boxes.length, e.id).toBeGreaterThan(0);
    }
    expect(videosOf({ id: "rsi", category: "regles" })[0].url).toBeDefined();
    expect(videosOf({ id: "frais", category: "couts" })).toEqual([]);
  });

  it("lists the YouTube channel with the other networks", () => {
    expect(SOCIAL_LINKS.map((l) => l.label)).toContain("YouTube");
    for (const l of SOCIAL_LINKS) expect(l.href).toMatch(/^https:\/\//);
  });
});
