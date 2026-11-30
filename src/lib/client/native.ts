/**
 * The phone app's native features, seen from the site.
 *
 * The app (mobile/, Capacitor) shows backtestlab.fr and injects its native bridge into the page:
 * window.Capacitor, with nativePromise() and nativeCallback(). The site calls the plugins through it
 * directly, without bundling @capacitor/core: in a browser, window.Capacitor is absent and every
 * function here answers "not available".
 */

interface PluginHeader {
  name: string;
}

interface Bridge {
  nativePromise: (plugin: string, method: string, options?: object) => Promise<unknown>;
  nativeCallback: (plugin: string, method: string, options: object, callback: (data: unknown, error?: unknown) => void) => unknown;
  getPlatform?: () => string;
  PluginHeaders?: PluginHeader[];
}

function bridge(): Bridge | null {
  if (typeof window === "undefined") return null;
  const cap = (window as unknown as { Capacitor?: Partial<Bridge> }).Capacitor;
  return cap && typeof cap.nativePromise === "function" && typeof cap.nativeCallback === "function" ? (cap as Bridge) : null;
}

/** "ios", "android", or null in a browser. */
export function nativePlatform(): "ios" | "android" | null {
  const platform = bridge()?.getPlatform?.();
  return platform === "ios" || platform === "android" ? platform : null;
}

/** Whether the installed app has this plugin: an older build may not. */
export function hasPlugin(name: string): boolean {
  return Boolean(bridge()?.PluginHeaders?.some((h) => h.name === name));
}

function call<T>(plugin: string, method: string, options: object = {}): Promise<T> {
  const cap = bridge();
  if (!cap) return Promise.reject(new Error("not-native"));
  return cap.nativePromise(plugin, method, options) as Promise<T>;
}

/** Listens to a plugin event for the page's lifetime (the page reloads on each navigation of the app). */
function listen<T>(plugin: string, eventName: string, fn: (data: T) => void) {
  bridge()?.nativeCallback(plugin, "addListener", { eventName }, (data) => {
    if (data) fn(data as T);
  });
}

/* ---------- Share sheet ---------- */

export const canShareNatively = () => hasPlugin("Share");

/** The phone's share sheet (Messages, WhatsApp, Mail…). False when the person closed it without sharing. */
export async function shareNatively(options: { title?: string; text?: string; url?: string }): Promise<boolean> {
  try {
    await call("Share", "share", { ...options, dialogTitle: options.title });
    return true;
  } catch {
    return false;
  }
}

/* ---------- Notifications ---------- */

export type PushState = "granted" | "denied" | "prompt" | "unavailable";

/** Notifications work in the iPhone app only: on Android they would need Firebase, not set up. */
export const canPush = () => nativePlatform() === "ios" && hasPlugin("PushNotifications");

export async function pushState(): Promise<PushState> {
  if (!canPush()) return "unavailable";
  try {
    const { receive } = await call<{ receive: string }>("PushNotifications", "checkPermissions");
    return receive === "granted" ? "granted" : receive === "denied" ? "denied" : "prompt";
  } catch {
    return "unavailable";
  }
}

let listening = false;
let tokenWaiters: ((token: string | null) => void)[] = [];
let lastToken: string | null = null;

async function saveToken(token: string) {
  lastToken = token;
  // Signed out: the server answers 401 and the token is sent again at the next launch.
  await fetch("/api/push", {
    method: "POST",
    headers: { "content-type": "application/json", "x-lang": document.documentElement.lang === "en" ? "en" : "fr" },
    body: JSON.stringify({ token, platform: "ios" }),
  }).catch(() => {});
}

function listenOnce() {
  if (listening) return;
  listening = true;
  listen<{ value: string }>("PushNotifications", "registration", ({ value }) => {
    void saveToken(value);
    tokenWaiters.forEach((w) => w(value));
    tokenWaiters = [];
  });
  listen<unknown>("PushNotifications", "registrationError", () => {
    tokenWaiters.forEach((w) => w(null));
    tokenWaiters = [];
  });
  // A tapped notification opens the page it is about (a report, Live).
  listen<{ notification?: { data?: { url?: unknown } } }>("PushNotifications", "pushNotificationActionPerformed", ({ notification }) => {
    const url = notification?.data?.url;
    if (typeof url === "string" && url.startsWith("/")) window.location.href = url;
  });
}

/** Asks Apple for this phone's token and saves it. Resolves with the token, or null after 15 s without one. */
function register(): Promise<string | null> {
  listenOnce();
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), 15_000);
    tokenWaiters.push((token) => {
      clearTimeout(timer);
      resolve(token);
    });
    call("PushNotifications", "register").catch(() => {
      clearTimeout(timer);
      resolve(null);
    });
  });
}

/** The "Turn on notifications" button: iOS asks the person once; afterwards only the Settings app can change it. */
export async function enablePush(): Promise<PushState> {
  if (!canPush()) return "unavailable";
  const { receive } = await call<{ receive: string }>("PushNotifications", "requestPermissions");
  if (receive !== "granted") return receive === "denied" ? "denied" : "prompt";
  setOff(false);
  await register();
  return "granted";
}

/** At each launch, when notifications are already allowed: the token can change, so it is sent again. */
export async function refreshPush() {
  if (!canPush()) return;
  listenOnce();
  if (!pushTurnedOff() && (await pushState()) === "granted") await register();
}

/** Remembered on the phone: "turned off here" must survive the next launch, which would otherwise send the token again. */
const OFF_KEY = "push-off";
function setOff(off: boolean) {
  try {
    if (off) localStorage.setItem(OFF_KEY, "1");
    else localStorage.removeItem(OFF_KEY);
  } catch {
    // Storage refused: the choice lasts until the app closes.
  }
}
export function pushTurnedOff(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

/** "Turn off on this phone": the server forgets the token and Apple stops delivering to the app. */
export async function disablePush() {
  setOff(true);
  if (lastToken) {
    await fetch("/api/push", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: lastToken }) }).catch(() => {});
  }
  await call("PushNotifications", "unregister").catch(() => {});
}
