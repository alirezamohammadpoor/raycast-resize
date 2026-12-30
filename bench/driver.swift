// Benchmark driver. Fires the apply-preset deeplink and watches Dia's window from
// outside (window server, no Accessibility), so old and new builds are timed the
// same way. Usage: driver <window-id> <runs-each-way> <out.jsonl> <trace.jsonl>
import AppKit

let args = CommandLine.arguments
let wid = CGWindowID(args[1])!, runs = Int(args[2])!
let out = args[3], trace = args[4]
func now() -> Double { Date().timeIntervalSince1970 * 1000 }
func bounds() -> [Int] {
  guard let l = CGWindowListCopyWindowInfo([.optionIncludingWindow], wid) as? [[String: Any]],
    let b = l.first?["kCGWindowBounds"] as? [String: CGFloat] else { return [] }
  return [Int(b["X"]!), Int(b["Y"]!), Int(b["Width"]!), Int(b["Height"]!)]
}
func traceSize() -> Int { ((try? FileManager.default.attributesOfItem(atPath: trace))?[.size] as? Int) ?? 0 }
FileManager.default.createFile(atPath: out, contents: nil)
let fh = FileHandle(forWritingAtPath: out)!
let cfg = NSWorkspace.OpenConfiguration()
cfg.activates = false

// MARK=1 shows a red square in the bottom-left corner at the moment of the trigger, so
// frames can be counted from it in a screen recording.
var marker: NSWindow?
if ProcessInfo.processInfo.environment["MARK"] != nil {
  NSApplication.shared.setActivationPolicy(.accessory)
  let w = NSWindow(contentRect: NSRect(x: 0, y: 70, width: 120, height: 120), styleMask: .borderless, backing: .buffered, defer: false)
  w.backgroundColor = .red; w.level = .screenSaver; w.ignoresMouseEvents = true; w.alphaValue = 0; w.orderFrontRegardless()
  marker = w; CATransaction.flush(); RunLoop.current.run(until: Date() + 0.3)
}
func showMarker(_ on: Bool) { guard let marker else { return }; marker.alphaValue = on ? 1 : 0; CATransaction.flush() }

func run(_ preset: String, _ i: Int) {
  let url = URL(string: "raycast://extensions/ali_reza_mohammad_poor/chrome-viewport/apply-preset?launchType=background&arguments=%7B%22preset%22%3A%22\(preset)%22%7D")!
  let size0 = traceSize()
  var last = bounds(), changes: [[String: Any]] = [], polls = 0
  let from = last, t0 = now()
  NSWorkspace.shared.open(url, configuration: cfg) { _, e in if let e { print("open failed", e) } }
  showMarker(true)
  var doneAt: Double? = nil
  while now() - t0 < 12000 {
    let b = bounds(); polls += 1
    if b != last { changes.append(["t": now(), "b": b]); last = b }
    if doneAt == nil, polls % 5 == 0, traceSize() > size0 { doneAt = now() }
    if let d = doneAt, now() - d > 300 { break }  // keep watching for late moves
    usleep(500)
  }
  showMarker(false)
  let rec: [String: Any] = ["i": i, "preset": preset, "t0": t0, "from": from, "to": last, "changes": changes, "polls": polls, "timeout": doneAt == nil]
  fh.write(try! JSONSerialization.data(withJSONObject: rec, options: [.sortedKeys])); fh.write("\n".data(using: .utf8)!)
  usleep(300_000)
}
if runs == 0 { run(args.count > 5 ? args[5] : "mbp14", -1) }
for i in 0..<runs { run("mbp14", i); run("iphone-standard", i) }
