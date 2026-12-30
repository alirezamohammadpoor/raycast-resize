import { environment } from "@raycast/api";
import { execFile } from "child_process";
import path from "path";

interface HelperResult {
  achieved: { w: number; h: number };
  clamped: boolean;
}

/**
 * Resize the browser's front page window with the compiled helper
 * (helper/main.swift, built by scripts/build-helper.sh), which does the whole
 * measure, resize and check in one process.
 *
 * Returns null when the helper is missing or fails, so the caller can fall back to
 * the osascript path, which also produces the user-facing errors.
 */
export function resizeViaHelper(bundleId: string, viewport: { w: number; h: number }): Promise<HelperResult | null> {
  const helper = path.join(environment.assetsPath, "dia-resize");
  return new Promise((resolve) => {
    execFile(helper, [bundleId, String(viewport.w), String(viewport.h)], { timeout: 5000 }, (error, stdout, stderr) => {
      if (error) {
        console.warn(`dia-resize failed, using osascript instead: ${stderr.trim() || error.message}`);
        return resolve(null);
      }
      try {
        const d = JSON.parse(stdout);
        if (!(d.w > 0) || !(d.h > 0)) throw new Error("bad size");
        resolve({ achieved: { w: d.w, h: d.h }, clamped: d.clamped === true });
      } catch {
        console.warn(`dia-resize returned something unreadable, using osascript instead: ${stdout}`);
        resolve(null);
      }
    });
  });
}
