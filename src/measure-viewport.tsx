import { Detail } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { measure } from "./chrome";

export default function Command() {
  const { data, error, isLoading } = usePromise(measure, []);

  let md: string;
  if (error) {
    md = `# Measurement failed\n\n${error.message}`;
  } else if (!data) {
    md = "Measuring…";
  } else {
    const outerW = data.bounds.x2 - data.bounds.x1;
    const outerH = data.bounds.y2 - data.bounds.y1;
    const zoom = data.zoom;
    md = [
      `# Current ${data.browser.label} Window`,
      "",
      `**Viewport:** ${data.inner.w}×${data.inner.h} CSS px`,
      `**Outer window:** ${outerW}×${outerH} at (${data.bounds.x1}, ${data.bounds.y1})`,
      `**Browser UI delta:** +${outerW - data.inner.w} wide / +${outerH - data.inner.h} tall`,
      `**devicePixelRatio:** ${data.dpr}`,
      zoom === null
        ? `**Zoom:** not readable in ${data.browser.label} — keep it at 100% (⌘0)`
        : `**Zoom:** ${Math.round(zoom * 100)}% ${Math.abs(zoom - 1) <= 0.01 ? "✓" : "— not 100%, press ⌘0"}`,
      `**Display visible frame:** ${data.avail.w}×${data.avail.h} at (${data.avail.left}, ${data.avail.top})`,
    ].join("\n\n");
  }

  return <Detail isLoading={isLoading} markdown={md} />;
}
