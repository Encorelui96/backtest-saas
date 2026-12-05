import { describe, expect, it } from "vitest";
import { langOfTimeZone } from "../mcp-lang";

describe("the language of an AI connection, from the browser's time zone", () => {
  it("is French in France, overseas included, in Belgium and in French-speaking Africa", () => {
    for (const tz of ["Europe/Paris", "Europe/Brussels", "Indian/Reunion", "America/Martinique", "America/Cayenne", "Pacific/Noumea", "Africa/Casablanca", "Africa/Dakar", "Africa/Abidjan", "Africa/Kinshasa"]) {
      expect(langOfTimeZone(tz), tz).toBe("fr");
    }
  });

  it("is English everywhere else", () => {
    for (const tz of ["America/New_York", "Europe/London", "Europe/Zurich", "Europe/Luxembourg", "Europe/Monaco", "America/Toronto", "Asia/Tokyo", "Etc/UTC"]) {
      expect(langOfTimeZone(tz), tz).toBe("en");
    }
  });

  it("is left to the caller when there is no time zone to read", () => {
    for (const tz of [undefined, null, "", "Paris", "Europe/Paris<script>", "x".repeat(80), 42]) expect(langOfTimeZone(tz)).toBeNull();
  });
});
