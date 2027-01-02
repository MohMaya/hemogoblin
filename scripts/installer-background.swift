// Renders the Linetap macOS DMG installer backdrop (1x: 660x400 @72dpi, 2x: 1320x800 @144dpi).
// Finder supplies both draggable icons and their labels; coordinate math converts Finder top-down
// icon_locations (185, 214) and (475, 214) into AppKit bottom-up y = height - finder_y.
import AppKit

let output = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let width: CGFloat = 660
let height: CGFloat = 400
let headerHeight: CGFloat = 104
let stageHeight = height - headerHeight
let frame = NSRect(x: 0, y: 0, width: width, height: height)

// Matches POSITIONS in scripts/archive-macos.py (Finder top-down coordinates).
let leftIconX: CGFloat = 185
let rightIconX: CGFloat = 475
let iconFinderY: CGFloat = 214
let iconCenterY = height - iconFinderY // 186 in AppKit bottom-up coords

let obsidian = NSColor(srgbRed: 0x0e/255.0, green: 0x0f/255.0, blue: 0x12/255.0, alpha: 1)
let obsidianTop = NSColor(srgbRed: 0x14/255.0, green: 0x15/255.0, blue: 0x1a/255.0, alpha: 1)
let lightInk = NSColor(srgbRed: 0xf4/255.0, green: 0xf5/255.0, blue: 0xf7/255.0, alpha: 1)
let mutedLight = NSColor(srgbRed: 0xa0/255.0, green: 0xa6/255.0, blue: 0xb3/255.0, alpha: 1)
let coral = NSColor(srgbRed: 0xe5/255.0, green: 0x61/255.0, blue: 0x5b/255.0, alpha: 1)
let stageTop = NSColor(srgbRed: 0xf8/255.0, green: 0xf9/255.0, blue: 0xfb/255.0, alpha: 1)
let stageBottom = NSColor(srgbRed: 0xee/255.0, green: 0xf0/255.0, blue: 0xf4/255.0, alpha: 1)
let stageCaption = NSColor(srgbRed: 0x3f/255.0, green: 0x45/255.0, blue: 0x52/255.0, alpha: 1)

func drawDotGrid(in rect: NSRect, spacing: CGFloat, color: NSColor) {
    color.setFill()
    var y = rect.minY + spacing / 2
    while y < rect.maxY {
        var x = rect.minX + spacing / 2
        while x < rect.maxX {
            NSBezierPath(ovalIn: NSRect(x: x - 0.75, y: y - 0.75, width: 1.5, height: 1.5)).fill()
            x += spacing
        }
        y += spacing
    }
}

func drawLinetapMark(in ctx: CGContext, origin: CGPoint, size: CGFloat) {
    ctx.saveGState()
    // Flip into 64x64 y-down SVG coordinate space.
    ctx.translateBy(x: origin.x, y: origin.y + size)
    let s = size / 64.0
    ctx.scaleBy(x: s, y: -s)

    // Tile backing
    let tile = CGPath(roundedRect: CGRect(x: 1, y: 1, width: 62, height: 62), cornerWidth: 14, cornerHeight: 14, transform: nil)
    ctx.addPath(tile)
    ctx.setFillColor(NSColor(srgbRed: 0x08/255.0, green: 0x08/255.0, blue: 0x08/255.0, alpha: 1).cgColor)
    ctx.fillPath()
    ctx.addPath(tile)
    ctx.setStrokeColor(NSColor(white: 1.0, alpha: 0.14).cgColor)
    ctx.setLineWidth(1.5)
    ctx.strokePath()

    // Main vertical trunk
    ctx.setStrokeColor(lightInk.cgColor)
    ctx.setLineWidth(5.0)
    ctx.setLineCap(.round)
    ctx.beginPath()
    ctx.move(to: CGPoint(x: 20, y: 11))
    ctx.addLine(to: CGPoint(x: 20, y: 53))
    ctx.strokePath()

    // Three tapped branches
    ctx.setStrokeColor(coral.cgColor)
    ctx.setLineWidth(3.4)
    ctx.setLineJoin(.round)
    ctx.beginPath()
    ctx.move(to: CGPoint(x: 20, y: 32))
    ctx.addLine(to: CGPoint(x: 31, y: 32))
    ctx.addQuadCurve(to: CGPoint(x: 36, y: 27), control: CGPoint(x: 36, y: 32))
    ctx.addLine(to: CGPoint(x: 36, y: 20))
    ctx.addQuadCurve(to: CGPoint(x: 40, y: 16), control: CGPoint(x: 36, y: 16))
    ctx.addLine(to: CGPoint(x: 49, y: 16))
    ctx.move(to: CGPoint(x: 20, y: 32))
    ctx.addLine(to: CGPoint(x: 49, y: 32))
    ctx.move(to: CGPoint(x: 20, y: 32))
    ctx.addLine(to: CGPoint(x: 31, y: 32))
    ctx.addQuadCurve(to: CGPoint(x: 36, y: 37), control: CGPoint(x: 36, y: 32))
    ctx.addLine(to: CGPoint(x: 36, y: 44))
    ctx.addQuadCurve(to: CGPoint(x: 40, y: 48), control: CGPoint(x: 36, y: 48))
    ctx.addLine(to: CGPoint(x: 49, y: 48))
    ctx.strokePath()

    // Central junction with dark knockout ring
    ctx.setFillColor(NSColor(srgbRed: 0x0c/255.0, green: 0x0d/255.0, blue: 0x10/255.0, alpha: 1).cgColor)
    ctx.fillEllipse(in: CGRect(x: 20 - 7.0, y: 32 - 7.0, width: 14, height: 14))
    ctx.setFillColor(coral.cgColor)
    ctx.fillEllipse(in: CGRect(x: 20 - 5.5, y: 32 - 5.5, width: 11, height: 11))
    ctx.fillEllipse(in: CGRect(x: 49 - 3.5, y: 16 - 3.5, width: 7, height: 7))
    ctx.fillEllipse(in: CGRect(x: 49 - 3.5, y: 32 - 3.5, width: 7, height: 7))
    ctx.fillEllipse(in: CGRect(x: 49 - 3.5, y: 48 - 3.5, width: 7, height: 7))
    ctx.restoreGState()
}

func centered(_ text: String, at y: CGFloat, font: NSFont, color: NSColor) {
    let attributes: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color]
    let size = text.size(withAttributes: attributes)
    text.draw(at: NSPoint(x: ((width - size.width) / 2).rounded(), y: y), withAttributes: attributes)
}

for scale in [1, 2] {
    let bitmap = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: Int(width) * scale,
        pixelsHigh: Int(height) * scale,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    )!
    bitmap.size = frame.size

    let nsCtx = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = nsCtx
    let ctx = nsCtx.cgContext
    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)

    // 1. Light studio drag stage (guarantees crisp dark Finder icon labels in both Light & Dark Mode).
    let stageRect = NSRect(x: 0, y: 0, width: width, height: stageHeight)
    NSGradient(starting: stageBottom, ending: stageTop)!.draw(in: stageRect, angle: 90)
    drawDotGrid(in: stageRect, spacing: 20, color: NSColor(srgbRed: 0.06, green: 0.09, blue: 0.16, alpha: 0.065))

    // 2. Dark obsidian branded header band.
    let headerRect = NSRect(x: 0, y: stageHeight, width: width, height: headerHeight)
    NSGradient(starting: obsidian, ending: obsidianTop)!.draw(in: headerRect, angle: 90)
    drawDotGrid(in: headerRect, spacing: 20, color: NSColor(white: 1.0, alpha: 0.055))

    // Soft coral radial glow behind the header lockup.
    ctx.saveGState()
    ctx.clip(to: headerRect)
    let glow = NSGradient(colors: [coral.withAlphaComponent(0.18), coral.withAlphaComponent(0.0)])!
    glow.draw(
        fromCenter: NSPoint(x: width / 2, y: stageHeight + headerHeight * 0.56),
        radius: 0,
        toCenter: NSPoint(x: width / 2, y: stageHeight + headerHeight * 0.56),
        radius: 210,
        options: []
    )
    ctx.restoreGState()

    // Coral accent hairline separating header and stage.
    NSColor(white: 1.0, alpha: 0.10).setFill()
    NSRect(x: 0, y: stageHeight, width: width, height: 1).fill()
    coral.withAlphaComponent(0.55).setFill()
    NSRect(x: (width - 120) / 2, y: stageHeight, width: 120, height: 1.5).fill()

    // Header lockup: geometric mark + title + subtitle.
    let titleText = "Install Linetap"
    let titleFont = NSFont.systemFont(ofSize: 23, weight: .semibold)
    let titleAttrs: [NSAttributedString.Key: Any] = [.font: titleFont, .foregroundColor: lightInk]
    let titleSize = titleText.size(withAttributes: titleAttrs)
    let markSize: CGFloat = 34
    let lockupGap: CGFloat = 12
    let lockupWidth = markSize + lockupGap + titleSize.width
    let lockupX = ((width - lockupWidth) / 2).rounded()
    let lockupCenterY = stageHeight + 62
    drawLinetapMark(in: ctx, origin: CGPoint(x: lockupX, y: lockupCenterY - markSize / 2), size: markSize)
    titleText.draw(at: NSPoint(x: lockupX + markSize + lockupGap, y: (lockupCenterY - titleSize.height / 2 - 1).rounded()), withAttributes: titleAttrs)
    centered("Local MCP gateway  ·  macOS app & CLI", at: stageHeight + 21, font: .systemFont(ofSize: 12.5, weight: .medium), color: mutedLight)

    // 3. Subtle rounded drop-well cards enclosing both the 120px icons and Finder labels.
    let wellWidth: CGFloat = 164
    let wellHeight: CGFloat = 184
    let wellBottomY: CGFloat = 80 // AppKit 80..264 (Finder 136..320)
    let wellRadius: CGFloat = 28

    let leftWell = NSRect(x: leftIconX - wellWidth / 2, y: wellBottomY, width: wellWidth, height: wellHeight)
    let leftPath = NSBezierPath(roundedRect: leftWell, xRadius: wellRadius, yRadius: wellRadius)
    NSColor(white: 1.0, alpha: 0.72).setFill()
    leftPath.fill()
    NSColor(srgbRed: 0.06, green: 0.09, blue: 0.16, alpha: 0.09).setStroke()
    leftPath.lineWidth = 1.25
    leftPath.stroke()

    let rightWell = NSRect(x: rightIconX - wellWidth / 2, y: wellBottomY, width: wellWidth, height: wellHeight)
    let rightPath = NSBezierPath(roundedRect: rightWell, xRadius: wellRadius, yRadius: wellRadius)
    NSColor(white: 1.0, alpha: 0.52).setFill()
    rightPath.fill()
    coral.withAlphaComponent(0.45).setStroke()
    rightPath.lineWidth = 1.5
    rightPath.setLineDash([6, 5], count: 2, phase: 0)
    rightPath.stroke()

    // 4. Crisp coral drag arrow connecting the two wells.
    let arrowStartX: CGFloat = 294
    let arrowEndX: CGFloat = 366
    let arrowY = iconCenterY
    let shaft = NSBezierPath()
    shaft.lineWidth = 3.5
    shaft.lineJoinStyle = .round
    shaft.lineCapStyle = .round
    shaft.move(to: NSPoint(x: arrowStartX, y: arrowY))
    shaft.line(to: NSPoint(x: arrowEndX, y: arrowY))
    shaft.move(to: NSPoint(x: arrowEndX - 13, y: arrowY + 12))
    shaft.line(to: NSPoint(x: arrowEndX, y: arrowY))
    shaft.line(to: NSPoint(x: arrowEndX - 13, y: arrowY - 12))

    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -2), blur: 6, color: coral.withAlphaComponent(0.28).cgColor)
    coral.setStroke()
    shaft.stroke()
    ctx.restoreGState()

    // 5. Bottom instruction caption.
    centered("Drag Linetap to Applications, then open it from there.", at: 26, font: .systemFont(ofSize: 13, weight: .regular), color: stageCaption)

    NSGraphicsContext.restoreGraphicsState()
    let filename = scale == 1 ? "install.png" : "install@2x.png"
    try bitmap.representation(using: .png, properties: [:])!.write(to: output.appendingPathComponent(filename))
}
