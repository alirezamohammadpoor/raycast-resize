// Resizes Dia's front page window so its viewport matches a preset, in one process.
//
// Same rules as src/accessibility.ts + applyPreset in src/resize.ts, which stay as
// the fallback, but it talks to Dia's Accessibility API directly instead of going
// through osascript and System Events.
//
// Usage: dia-resize <bundle id> <viewport width> <viewport height>
// Prints JSON and exits 0, or prints a reason to stderr and exits 1.
import AppKit
import ApplicationServices

func fail(_ reason: String) -> Never {
  FileHandle.standardError.write(Data((reason + "\n").utf8))
  exit(1)
}

func nowMs() -> Double { Date().timeIntervalSince1970 * 1000 }
let startedAt = nowMs()

// MARK: - Accessibility helpers

func copy(_ el: AXUIElement, _ attribute: String) -> CFTypeRef? {
  var value: CFTypeRef?
  return AXUIElementCopyAttributeValue(el, attribute as CFString, &value) == .success ? value : nil
}

func elements(_ el: AXUIElement, _ attribute: String) -> [AXUIElement] {
  copy(el, attribute) as? [AXUIElement] ?? []
}

func role(_ el: AXUIElement) -> String { copy(el, kAXRoleAttribute) as? String ?? "" }

func size(_ el: AXUIElement) -> CGSize? {
  guard let value = copy(el, kAXSizeAttribute), CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
  var out = CGSize.zero
  return AXValueGetValue(value as! AXValue, .cgSize, &out) ? out : nil
}

func position(_ el: AXUIElement) -> CGPoint? {
  guard let value = copy(el, kAXPositionAttribute), CFGetTypeID(value) == AXValueGetTypeID() else { return nil }
  var out = CGPoint.zero
  return AXValueGetValue(value as! AXValue, .cgPoint, &out) ? out : nil
}

// Dia answers these with kAXErrorAttributeUnsupported and applies them anyway, so the
// result code says nothing. Callers read the window back instead.
func setPosition(_ el: AXUIElement, _ point: CGPoint) {
  var point = point
  AXUIElementSetAttributeValue(el, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &point)!)
}

func setSize(_ el: AXUIElement, _ size: CGSize) {
  var size = size
  AXUIElementSetAttributeValue(el, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
}

// MARK: - Finding the page

/// The page's viewport element under `el`: the scroll area that holds a web area.
/// The web area itself reports the document's layout size, which can be wider than
/// the window. Largest wins, so a docked DevTools pane isn't mistaken for the page.
func largestViewport(_ el: AXUIElement, depth: Int, isScroll: Bool) -> (el: AXUIElement, size: CGSize)? {
  var best: (el: AXUIElement, size: CGSize)?
  for child in elements(el, kAXChildrenAttribute) {
    let childRole = role(child)
    var found: (el: AXUIElement, size: CGSize)?
    if childRole == "AXWebArea" {
      let viewport = isScroll ? el : child
      found = size(viewport).map { (viewport, $0) }
    } else if depth < 3,
      childRole == kAXScrollAreaRole || childRole == kAXSplitGroupRole || (childRole == kAXGroupRole && depth == 0)
    {
      found = largestViewport(child, depth: depth + 1, isScroll: childRole == kAXScrollAreaRole)
    }
    if let found, found.size.width * found.size.height > (best.map { $0.size.width * $0.size.height } ?? 0) {
      best = found
    }
  }
  return best
}

/// Front window that holds a page (skips Settings and other page-less windows).
func pageWindow(_ app: AXUIElement) -> (window: AXUIElement, viewport: AXUIElement, inner: CGSize)? {
  for window in elements(app, kAXWindowsAttribute) {
    if let found = largestViewport(window, depth: 0, isScroll: false) { return (window, found.el, found.size) }
  }
  return nil
}

/// Visible frame, in top-left coordinates, of the display holding `frame`'s center.
func visibleFrame(for frame: CGRect) -> CGRect {
  guard let primary = screens.first else { fail("no display") }
  let primaryHeight = primary.frame.height
  let flip = { (r: CGRect) in CGRect(x: r.minX, y: primaryHeight - r.maxY, width: r.width, height: r.height) }
  let center = CGPoint(x: frame.midX, y: frame.midY)
  let screen = screens.last { flip($0.frame).contains(center) } ?? primary
  return flip(screen.visibleFrame)
}

// MARK: - Main

let args = CommandLine.arguments
guard args.count == 4, let wantW = Double(args[2]), let wantH = Double(args[3]) else {
  fail("usage: dia-resize <bundle id> <width> <height>")
}
guard let running = NSRunningApplication.runningApplications(withBundleIdentifier: args[1]).first else {
  fail("not running")
}
let pid = running.processIdentifier
let app = AXUIElementCreateApplication(pid)
AXUIElementSetMessagingTimeout(app, 2)

// The first call to Dia and the first call to the window server each cost about
// 45 ms in a new process, so do them side by side.
var page: (window: AXUIElement, viewport: AXUIElement, inner: CGSize)?
let pageReady = DispatchSemaphore(value: 0)
Thread.detachNewThread {
  var windows: CFTypeRef?
  if AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &windows) == .apiDisabled {
    fail("no Accessibility permission")
  }
  page = pageWindow(app)
  if page == nil {
    // Chromium hides page content from Accessibility until a client asks for it.
    AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
    let deadline = nowMs() + 500
    while page == nil, nowMs() < deadline {
      usleep(10_000)
      page = pageWindow(app)
    }
  }
  pageReady.signal()
}
let screens = NSScreen.screens
pageReady.wait()
guard let (window, viewport, inner) = page, let origin = position(window), let outer = size(window) else {
  fail("no window with a page")
}
let foundAt = nowMs()

let want = CGSize(width: wantW, height: wantH)
let chrome = CGSize(width: outer.width - inner.width, height: outer.height - inner.height)
let avail = visibleFrame(for: CGRect(origin: origin, size: outer))
let clamped = want.width + chrome.width > avail.width || want.height + chrome.height > avail.height

func fit(_ s: CGSize) -> CGSize {
  CGSize(width: min(s.width, avail.width).rounded(), height: min(s.height, avail.height).rounded())
}
func clampPosition(_ v: CGFloat, _ low: CGFloat, _ high: CGFloat) -> CGFloat {
  min(max(v, low), max(low, high)).rounded()
}

let target = fit(CGSize(width: want.width + chrome.width, height: want.height + chrome.height))
// Keep the window's position, but pull it fully into the display's visible frame.
let targetOrigin = CGPoint(
  x: clampPosition(origin.x, avail.minX, avail.maxX - target.width),
  y: clampPosition(origin.y, avail.minY, avail.maxY - target.height))

// Wakes the run loop as soon as Dia reports a change, instead of sleeping.
var observer: AXObserver?
let observeResult = AXObserverCreate(pid, { _, _, _, _ in CFRunLoopStop(CFRunLoopGetCurrent()) }, &observer)
if observeResult == .success, let observer {
  AXObserverAddNotification(observer, window, kAXWindowResizedNotification as CFString, nil)
  AXObserverAddNotification(observer, viewport, kAXResizedNotification as CFString, nil)
  CFRunLoopAddSource(CFRunLoopGetCurrent(), AXObserverGetRunLoopSource(observer), .defaultMode)
}

/// Set the window size, then wait for the page to follow it.
///
/// Chromium updates its accessibility tree after the relayout, so the page size lags
/// the window. Returns as soon as the page has the size this window should give it.
/// If it lands on another size, that only counts once it has held still for 100 ms,
/// so a correction never works from a stale size.
func resize(to newSize: CGSize, expecting expected: CGSize) -> CGSize {
  guard let before = size(viewport), let current = size(window) else { fail("lost the window") }
  if current == newSize { return before }
  setSize(window, newSize)
  // macOS may nudge the origin when the size changes.
  if let p = position(window), p != targetOrigin { setPosition(window, targetOrigin) }

  let deadline = nowMs() + 1000
  var last = before
  var changedAt = nowMs()
  while nowMs() < deadline {
    guard let now = size(viewport) else { fail("lost the page") }
    if now == expected { return now }
    if now != last {
      last = now
      changedAt = nowMs()
    }
    if now != before, nowMs() - changedAt >= 100 { return now }
    CFRunLoopRunInMode(.defaultMode, 0.004, true)
  }
  return last
}

// Move first so a grow isn't clamped by the screen edge.
if origin != targetOrigin { setPosition(window, targetOrigin) }
var achieved = resize(
  to: target, expecting: CGSize(width: target.width - chrome.width, height: target.height - chrome.height))
let resizedAt = nowMs()
if target != outer, size(window) == outer { fail("the window did not resize") }

// Correct for chrome that changes with width (e.g. a sidebar that collapses): nudge
// by the remaining error until exact, no progress, or 3 tries.
var corrections = 0
while corrections < 3, !clamped, achieved != want {
  guard let current = size(window) else { fail("lost the window") }
  let previous = achieved
  achieved = resize(
    to: fit(CGSize(width: current.width + want.width - previous.width, height: current.height + want.height - previous.height)),
    expecting: want)
  corrections += 1
  if achieved == previous { break }
}

let result: [String: Any] = [
  "w": Int(achieved.width.rounded()), "h": Int(achieved.height.rounded()),
  "clamped": clamped, "corrections": corrections,
  "ms": ["start": startedAt, "found": foundAt, "resized": resizedAt, "end": nowMs()],
]
print(String(data: try! JSONSerialization.data(withJSONObject: result), encoding: .utf8)!)
