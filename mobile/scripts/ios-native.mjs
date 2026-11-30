// Run after `npx cap sync ios`, on the project `npx cap add ios` has just generated (it is not
// kept in the repository). Adds what the push notifications plugin needs on iOS:
//  - AppDelegate passes the device token from Apple to the plugin;
//  - App.entitlements declares the aps-environment the archive must carry (see the workflows).
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const delegatePath = "ios/App/App/AppDelegate.swift";
const methods = `
    // Push notifications (@capacitor/push-notifications): hand Apple's answer to the plugin.
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
`;

let swift = readFileSync(delegatePath, "utf8");
if (!swift.includes("capacitorDidRegisterForRemoteNotifications")) {
  const anchor = "var window: UIWindow?\n";
  if (swift.includes(anchor)) {
    swift = swift.replace(anchor, anchor + methods);
  } else {
    // A newer template without the window property: add the methods at the end of the class.
    const end = swift.lastIndexOf("}");
    if (end < 0) throw new Error(`${delegatePath}: class end not found`);
    swift = swift.slice(0, end) + methods + swift.slice(end);
  }
  writeFileSync(delegatePath, swift);
}
console.log(`${delegatePath}: push notification methods present`);

const entitlementsPath = "ios/App/App/App.entitlements";
writeFileSync(
  entitlementsPath,
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>aps-environment</key>
  <string>production</string>
</dict>
</plist>
`,
);
console.log(`${entitlementsPath}: aps-environment production`);
if (!existsSync(entitlementsPath)) process.exit(1);
