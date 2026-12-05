import { describe, expect, it } from "vitest";
import { deletionDay, deletionEmail } from "../deletion-email";

const at = new Date("2027-01-04T15:00:00Z");

describe("the receipt of a deletion", () => {
  it("gives the date, the way back and, for a subscriber, the end of the subscription", () => {
    const e = deletionEmail({ at, subscribed: true, lang: "fr", site: "https://backtestlab.fr" });
    expect(e.subject).toBe("Suppression de ton compte prévue le 4 janvier 2027");
    expect(e.text).toContain("Ton compte sera supprimé le 4 janvier 2027");
    expect(e.text).toContain("Ton abonnement s'arrête au plus tard à cette date, sans renouvellement.");
    expect(e.html).toContain("https://backtestlab.fr/compte#donnees");
    expect(e.text).toContain("Annuler la suppression");
  });

  it("says nothing of a subscription to an account without one, and speaks English when asked", () => {
    const e = deletionEmail({ at, subscribed: false, lang: "en", site: "https://backtestlab.fr" });
    expect(e.subject).toBe("Your account's deletion is scheduled for 4 January 2027");
    expect(e.text).not.toContain("subscription");
    expect(e.html).toContain("https://backtestlab.fr/en/compte#donnees");
  });

  it("reads the day in Paris time", () => {
    expect(deletionDay(new Date("2027-01-04T23:30:00Z"), "fr")).toBe("5 janvier 2027");
  });
});
