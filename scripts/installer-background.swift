// Draw only the backdrop. Finder supplies both draggable icons and their labels.
import AppKit

let output = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let frame = NSRect(x: 0, y: 0, width: 560, height: 324)
let accent = NSColor(srgbRed: 0.83, green: 0.13, blue: 0.14, alpha: 1)

func centered(_ text: String, at y: CGFloat, font: NSFont, color: NSColor) {
    let attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
    let width = text.size(withAttributes: attributes).width
    text.draw(at: NSPoint(x: ((frame.width - width) / 2).rounded(), y: y),
              withAttributes: attributes)
}

for scale in [1, 2] {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 560 * scale,
        pixelsHigh: 324 * scale, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
        isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    bitmap.size = frame.size
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    NSGradient(starting: NSColor(srgbRed: 0.968, green: 0.971, blue: 0.984, alpha: 1),
               ending: .white)!.draw(in: frame, angle: 90)
    centered("Install Hemogoblin", at: 257, font: .systemFont(ofSize: 23, weight: .semibold),
             color: NSColor(white: 0.11, alpha: 1))
    let arrow = NSBezierPath()
    arrow.lineWidth = 3.5
    arrow.lineJoinStyle = .round
    arrow.lineCapStyle = .round
    arrow.move(to: NSPoint(x: 244, y: 175))
    arrow.line(to: NSPoint(x: 316, y: 175))
    arrow.move(to: NSPoint(x: 302, y: 189))
    arrow.line(to: NSPoint(x: 316, y: 175))
    arrow.line(to: NSPoint(x: 302, y: 161))
    accent.setStroke()
    arrow.stroke()
    centered("Drag Hemogoblin to Applications, then open it from there.", at: 32,
             font: .systemFont(ofSize: 14), color: NSColor(white: 0.32, alpha: 1))
    NSGraphicsContext.restoreGraphicsState()
    let filename = scale == 1 ? "install.png" : "install@2x.png"
    try bitmap.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent(filename))
}
