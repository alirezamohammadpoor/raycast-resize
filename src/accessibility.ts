import { runAppleScript } from "@raycast/utils";
import type { Browser } from "./browser";
import type { Measurement } from "./chrome";

// Measure and resize through macOS Accessibility (System Events) instead of the
// browser's own AppleScript. Dia's dictionary has no window `bounds` and only runs
// JavaScript when launched with a flag, but it exposes the page as an AXWebArea
// whose size is the viewport in points (= CSS px at 100% zoom).
//
// Shared JXA prelude: finds the front window that actually holds a page (skips
// Settings and other page-less windows) and its largest AXWebArea, so a docked
// DevTools pane isn't mistaken for the page.
const prelude = (app: string) => `
ObjC.import("AppKit");
const se = Application("System Events");
const proc = se.processes.byName(${JSON.stringify(app)});
function largestWebArea(el, depth) {
  if (depth > 3) return null;
  let kids;
  try { kids = el.uiElements(); } catch (e) { return null; }
  let best = null, bestArea = 0;
  for (const c of kids) {
    let role;
    try { role = c.role(); } catch (e) { continue; }
    let found = null;
    if (role === "AXWebArea") found = c;
    else if (role === "AXScrollArea" || role === "AXGroup" || role === "AXSplitGroup") found = largestWebArea(c, depth + 1);
    if (!found) continue;
    const s = found.size();
    if (s[0] * s[1] > bestArea) { best = found; bestArea = s[0] * s[1]; }
  }
  return best;
}
function pageWindow() {
  for (const name of ["AXManualAccessibility", "AXEnhancedUserInterface"]) {
    try { proc.attributes.byName(name).value = true; } catch (e) {}
  }
  for (const w of proc.windows()) {
    const web = largestWebArea(w, 0);
    if (web) return { w, web };
  }
  return null;
}`;

const measureScript = (app: string) => `${prelude(app)}
(() => {
  if (!proc.exists()) return "ERR:NO_WINDOW";
  const found = pageWindow();
  if (!found) return "ERR:NO_WINDOW";
  const [x, y] = found.w.position();
  const [w, h] = found.w.size();
  const [iw, ih] = found.web.size();
  // AppKit screens are bottom-left based; flip to the top-left space System Events uses.
  const screens = $.NSScreen.screens;
  const primaryH = screens.objectAtIndex(0).frame.size.height;
  const cx = x + w / 2, cy = y + h / 2;
  let pick = screens.objectAtIndex(0);
  for (let i = 0; i < screens.count; i++) {
    const s = screens.objectAtIndex(i), f = s.frame;
    const top = primaryH - (f.origin.y + f.size.height);
    if (cx >= f.origin.x && cx < f.origin.x + f.size.width && cy >= top && cy < top + f.size.height) pick = s;
  }
  const v = pick.visibleFrame;
  return JSON.stringify({
    x, y, w, h, iw, ih, dpr: pick.backingScaleFactor,
    aw: v.size.width, ah: v.size.height, al: v.origin.x, at: primaryH - (v.origin.y + v.size.height),
  });
})()`;

const setBoundsScript = (app: string, x: number, y: number, w: number, h: number) => `${prelude(app)}
(() => {
  const found = pageWindow();
  if (!found) return "ERR:NO_WINDOW";
  // Position, size, position again: macOS may nudge the origin when the size changes.
  found.w.position = [${x}, ${y}];
  found.w.size = [${w}, ${h}];
  found.w.position = [${x}, ${y}];
  return "ok";
})()`;

export async function measureViaAccessibility(browser: Browser): Promise<Measurement> {
  let out: string;
  try {
    out = (await runAppleScript(measureScript(browser.app), { language: "JavaScript", timeout: 15000 })).trim();
  } catch (e) {
    throw permissionError(browser, e);
  }
  if (out === "ERR:NO_WINDOW") throw new Error(`No ${browser.label} window with a page open`);
  const d = JSON.parse(out);
  if ([d.x, d.y, d.w, d.h, d.iw, d.ih].some((n) => !Number.isFinite(n)) || d.iw <= 0) {
    throw new Error(`Could not parse ${browser.label} measurement: ${out}`);
  }
  return {
    bounds: { x1: d.x, y1: d.y, x2: d.x + d.w, y2: d.y + d.h },
    inner: { w: Math.round(d.iw), h: Math.round(d.ih) },
    dpr: d.dpr,
    zoom: null,
    avail: { w: d.aw, h: d.ah, left: d.al, top: d.at },
    browser,
  };
}

export async function setBoundsViaAccessibility(
  browser: Browser,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): Promise<void> {
  const [x, y, w, h] = [x1, y1, x2 - x1, y2 - y1].map(Math.round);
  let out: string;
  try {
    out = (
      await runAppleScript(setBoundsScript(browser.app, x, y, w, h), { language: "JavaScript", timeout: 15000 })
    ).trim();
  } catch (e) {
    throw permissionError(browser, e);
  }
  if (out === "ERR:NO_WINDOW") throw new Error(`No ${browser.label} window with a page open`);
}

function permissionError(browser: Browser, e: unknown): Error {
  const msg = e instanceof Error ? e.message : String(e);
  // -1743: Automation (Apple Events) to System Events denied; -1719/-25211: no Accessibility.
  if (msg.includes("-1743")) {
    return new Error(
      "Allow Raycast to control System Events: System Settings → Privacy & Security → Automation → Raycast",
    );
  }
  return new Error(`Couldn't read ${browser.label}'s window — Raycast needs Accessibility permission (${msg})`);
}
