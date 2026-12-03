import { getPreferenceValues } from "@raycast/api";
import { runAppleScript } from "@raycast/utils";

export interface Browser {
  /** AppleScript application name, also the System Events process name. */
  app: string;
  /** Short name for HUDs and errors. */
  label: string;
}

// Chromium browsers that expose Chrome's AppleScript suite (`bounds`, `execute javascript`).
const BROWSERS: Record<string, Browser> = {
  chrome: { app: "Google Chrome", label: "Chrome" },
  dia: { app: "Dia", label: "Dia" },
};

const BY_BUNDLE_ID: Record<string, Browser> = {
  "com.google.chrome": BROWSERS.chrome,
  "company.thebrowser.dia": BROWSERS.dia,
};

// JXA: the app macOS opens https links with. Returns "bundleId|name".
const DEFAULT_BROWSER_JXA = `
ObjC.import("AppKit");
const url = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString("https://example.com"));
const bundle = $.NSBundle.bundleWithURL(url);
const name = ObjC.unwrap(url.lastPathComponent).replace(/\\.app$/, "");
ObjC.unwrap(bundle.bundleIdentifier) + "|" + name;`;

let cached: Promise<Browser> | undefined;

/**
 * The browser to drive: the Browser preference when it names one, otherwise the
 * system default browser. A default we can't script (Safari, Firefox, …) throws
 * with a pointer to the preference.
 */
export function getBrowser(): Promise<Browser> {
  cached ??= resolveBrowser();
  return cached;
}

async function resolveBrowser(): Promise<Browser> {
  const { browser } = getPreferenceValues<{ browser?: string }>();
  if (browser && BROWSERS[browser]) return BROWSERS[browser];

  let out: string;
  try {
    out = (await runAppleScript(DEFAULT_BROWSER_JXA, { language: "JavaScript" })).trim();
  } catch {
    throw new Error("Couldn't detect your default browser — pick Chrome or Dia in the Browser preference");
  }
  const [bundleId, name] = out.split("|");
  const match = BY_BUNDLE_ID[bundleId.toLowerCase()] ?? Object.values(BROWSERS).find((b) => b.app === name);
  if (match) return match;
  throw new Error(
    `Your default browser (${name || bundleId}) isn't supported — set Browser to Chrome or Dia in preferences`,
  );
}
