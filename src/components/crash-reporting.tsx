"use client";
import { useEffect } from "react";
import { installBrowserCrashReporting } from "@/lib/crash-browser";
export function CrashReporting() {
  useEffect(installBrowserCrashReporting, []);
  return null;
}
