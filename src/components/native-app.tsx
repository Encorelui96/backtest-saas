"use client";

import { useEffect } from "react";
import { refreshPush } from "@/lib/client/native";

/**
 * Runs once per page in the phone app: listens for tapped notifications and, when they are allowed,
 * sends this phone's token again (Apple can change it). In a browser it does nothing.
 */
export function NativeApp() {
  useEffect(() => {
    void refreshPush();
  }, []);
  return null;
}
