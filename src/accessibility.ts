import { runAppleScript } from "@raycast/utils";
import type { Browser } from "./browser";
import type { Measurement } from "./chrome";

// Measure and resize through macOS Accessibility (System Events) instead of the
// browser's own AppleScript. Dia's dictionary has no window `bounds` and only runs
// JavaScript when launched with a flag, but it exposes the page as an AXWebArea
// whose size is the viewport in points (= CSS px at 100% zoom).
//
// Every Apple Event to System Events is a round trip, so the script fetches child
// roles in bulk, only descends into containers that can hold the page, and does
// resize + re-measure in one osascript run.
const script = (app: string, target?: { x: number; y: number; w: number; h: number }) => `
ObjC.import("AppKit");
const se = Application("System Events");
const proc = se.processes.byName(${JSON.stringify(app)});

// The page's viewport element under el: the AXScrollArea that holds an AXWebArea.
// The web area itself reports the document's layout size, which can be wider
// than the window, so the scroll area's frame is the real viewport. Largest wins,
// so a docked DevTools pane isn't mistaken for the page.
function largestWebArea(el, depth, elIsScroll) {
  let roles;
  try { roles = el.uiElements.role(); } catch (e) { return null; }
  let best = null, bestArea = 0;
  roles.forEach((role, i) => {
    let found = null;
    if (role === "AXWebArea") found = elIsScroll ? el : el.uiElements[i];
    else if (depth < 3 && (role === "AXScrollArea" || role === "AXSplitGroup" || (role === "AXGroup" && depth === 0)))
      found = largestWebArea(el.uiElements[i], depth + 1, role === "AXScrollArea");
    if (!found) return;
    const s = found.size();
    if (s[0] * s[1] > bestArea) { best = found; bestArea = s[0] * s[1]; }
  });
  return best;
}

// Front window that holds a page (skips Settings and other page-less windows).
function pageWindow() {
  const n = proc.windows.length;
  for (let i = 0; i < n; i++) {
    const w = proc.windows[i];
    const web = largestWebArea(w, 0, false);
    if (web) return { w, web };
  }
  return null;
}

(() => {
  if (!proc.exists()) return "ERR:NO_WINDOW";
  let found = pageWindow();
  if (!found) {
    // Chromium hides page content from Accessibility until a client asks for it.
    try { proc.attributes.byName("AXManualAccessibility").value = true; } catch (e) {}
    delay(0.2);
    found = pageWindow();
  }
  if (!found) return "ERR:NO_WINDOW";
  ${
    target
      ? `// Each AX set is a visible window step, so only touch what differs. Move
  // first so a grow isn't clamped by the screen edge, then size, then re-check
  // the origin, which macOS may nudge when the size changes.
  const want = [${target.x}, ${target.y}];
  const p0 = found.w.position();
  if (p0[0] !== want[0] || p0[1] !== want[1]) found.w.position = want;
  const sz = found.w.size();
  if (sz[0] !== ${target.w} || sz[1] !== ${target.h}) {
    const before = found.web.size();
    found.w.size = [${target.w}, ${target.h}];
    const p1 = found.w.position();
    if (p1[0] !== want[0] || p1[1] !== want[1]) found.w.position = want;
    // Chromium updates its accessibility tree after the relayout, so the page
    // size lags the window. Wait until it has moved off the old value and then
    // held still for two reads (max ~1s), or the correction works from a stale
    // size and the window bounces between viewports.
    let last = before, moved = false, stable = 0;
    for (let i = 0; i < 20; i++) {
      delay(0.05);
      const now = found.web.size();
      if (now[0] !== before[0] || now[1] !== before[1]) moved = true;
      stable = now[0] === last[0] && now[1] === last[1] ? stable + 1 : 0;
      last = now;
      if (moved && stable >= 2) break;
    }
  }`
      : ""
  }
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

/** Measure the browser's front page window, optionally resizing it first in the same run. */
export async function measureViaAccessibility(
  browser: Browser,
  target?: { x1: number; y1: number; x2: number; y2: number },
): Promise<Measurement> {
  const t = target && {
    x: Math.round(target.x1),
    y: Math.round(target.y1),
    w: Math.round(target.x2 - target.x1),
    h: Math.round(target.y2 - target.y1),
  };
  let out: string;
  try {
    out = (await runAppleScript(script(browser.app, t), { language: "JavaScript", timeout: 15000 })).trim();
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
