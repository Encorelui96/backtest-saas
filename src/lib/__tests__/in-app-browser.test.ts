import { describe, expect, it } from "vitest";
import { inAppBrowserOf } from "../in-app-browser";

/** User agents as these apps send them (shortened to what matters). */
const UA = {
  tiktokIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_37.4.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/fr Region/FR",
  tiktokAndroid:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 trill_370403 BytedanceWebview/d8a21c6",
  instagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,2; iOS 18_1; fr_FR)",
  facebook:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.39.106;FBBV/123;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBLC/fr_FR]",
  facebookAndroid: "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0.0.52.106;]",
  safari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  chromeAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
};

describe("the browser built into an app", () => {
  it("is recognized in TikTok, on iPhone and Android", () => {
    expect(inAppBrowserOf(UA.tiktokIphone)).toBe("tiktok");
    expect(inAppBrowserOf(UA.tiktokAndroid)).toBe("tiktok");
  });

  it("is recognized in Instagram and Facebook", () => {
    expect(inAppBrowserOf(UA.instagram)).toBe("instagram");
    expect(inAppBrowserOf(UA.facebook)).toBe("facebook");
    expect(inAppBrowserOf(UA.facebookAndroid)).toBe("facebook");
  });

  it("leaves ordinary browsers alone, where Google sign-in works", () => {
    expect(inAppBrowserOf(UA.safari)).toBeNull();
    expect(inAppBrowserOf(UA.chrome)).toBeNull();
    expect(inAppBrowserOf(UA.chromeAndroid)).toBeNull();
    expect(inAppBrowserOf("")).toBeNull();
  });
});
