#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

static CGColorRef linetap_srgb(CGFloat r, CGFloat g, CGFloat b, CGFloat a) {
    CGColorSpaceRef cs = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGFloat comps[4] = {r, g, b, a};
    CGColorRef color = CGColorCreate(cs, comps);
    CGColorSpaceRelease(cs);
    return color;
}

// Renders the horned blood-droplet emblem from docs/assets/cover.svg (and docs/assets/logo.svg)
// at `px x px` using Apple macOS App Icon HIG tile proportions.
static CGImageRef linetap_render_icon_cgimage(size_t px) {
    CGColorSpaceRef cs = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    if (cs == NULL) {
        return NULL;
    }

    CGContextRef ctx = CGBitmapContextCreate(
        NULL,
        px,
        px,
        8,
        px * 4,
        cs,
        (uint32_t)kCGImageAlphaPremultipliedLast | (uint32_t)kCGBitmapByteOrder32Big
    );
    if (ctx == NULL) {
        CGColorSpaceRelease(cs);
        return NULL;
    }

    CGContextSetAllowsAntialiasing(ctx, true);
    CGContextSetShouldAntialias(ctx, true);
    CGContextSetInterpolationQuality(ctx, kCGInterpolationHigh);

    // Clear transparent canvas.
    CGContextClearRect(ctx, CGRectMake(0.0, 0.0, (CGFloat)px, (CGFloat)px));

    // Flip to SVG y-down coordinates.
    CGContextTranslateCTM(ctx, 0.0, (CGFloat)px);
    CGContextScaleCTM(ctx, 1.0, -1.0);

    // Standard macOS App Icon grid: 824x824 rounded tile centered in 1024x1024 canvas.
    CGFloat scaleCanvas = (CGFloat)px / 1024.0;
    CGFloat inset = 100.0 * scaleCanvas;
    CGFloat tile = 824.0 * scaleCanvas;
    CGFloat radius = tile * (185.0 / 824.0);
    CGRect tileRect = CGRectMake(inset, inset, tile, tile);

    CGPathRef tilePath = CGPathCreateWithRoundedRect(tileRect, radius, radius, NULL);

    // Subtle downward drop shadow (negative dy because CoreGraphics shadow offset is device y-up).
    CGColorRef shadowColor = linetap_srgb(0.0, 0.0, 0.0, 0.38);
    CGColorRef tileFillBase = linetap_srgb(0x08 / 255.0, 0x08 / 255.0, 0x08 / 255.0, 1.0);
    CGContextSaveGState(ctx);
    CGContextSetShadowWithColor(
        ctx,
        CGSizeMake(0.0, -12.0 * scaleCanvas),
        22.0 * scaleCanvas,
        shadowColor
    );
    CGContextAddPath(ctx, tilePath);
    CGContextSetFillColorWithColor(ctx, tileFillBase);
    CGContextFillPath(ctx);
    CGContextRestoreGState(ctx);
    CGColorRelease(shadowColor);
    CGColorRelease(tileFillBase);

    // Clip to rounded tile and fill rich dark gradient (#121215 top -> #070709 bottom).
    CGContextSaveGState(ctx);
    CGContextAddPath(ctx, tilePath);
    CGContextClip(ctx);

    CGFloat gradColors[8] = {
        0x12 / 255.0, 0x12 / 255.0, 0x15 / 255.0, 1.0,
        0x07 / 255.0, 0x07 / 255.0, 0x09 / 255.0, 1.0
    };
    CGFloat locations[2] = {0.0, 1.0};
    CGGradientRef grad = CGGradientCreateWithColorComponents(cs, gradColors, locations, 2);
    if (grad != NULL) {
        CGContextDrawLinearGradient(
            ctx,
            grad,
            CGPointMake(inset, inset),
            CGPointMake(inset, inset + tile),
            0
        );
        CGGradientRelease(grad);
    }

    // Map emblem 0..64 coordinate space directly onto tileRect.
    CGFloat s = tile / 64.0;
    CGContextTranslateCTM(ctx, inset, inset);
    CGContextScaleCTM(ctx, s, s);

    // Subtle soft coral radial glow centered behind the tap junction & branches.
    CGFloat glowColors[8] = {
        0xe5 / 255.0, 0x61 / 255.0, 0x5b / 255.0, 0.14,
        0xe5 / 255.0, 0x61 / 255.0, 0x5b / 255.0, 0.0
    };
    CGGradientRef glow = CGGradientCreateWithColorComponents(cs, glowColors, locations, 2);
    if (glow != NULL) {
        CGPoint center = CGPointMake(34.0, 32.0);
        CGContextDrawRadialGradient(ctx, glow, center, 0.0, center, 28.0, 0);
        CGGradientRelease(glow);
    }

    CGColorRef trunkInk = linetap_srgb(0xf4 / 255.0, 0xf5 / 255.0, 0xf7 / 255.0, 1.0);
    CGColorRef coral = linetap_srgb(0xe5 / 255.0, 0x61 / 255.0, 0x5b / 255.0, 1.0);

    // 1. Main vertical trunk ("the Line").
    CGContextSetStrokeColorWithColor(ctx, trunkInk);
    CGContextSetLineWidth(ctx, 5.0);
    CGContextSetLineCap(ctx, kCGLineCapRound);
    CGContextBeginPath(ctx);
    CGContextMoveToPoint(ctx, 20.0, 11.0);
    CGContextAddLineToPoint(ctx, 20.0, 53.0);
    CGContextStrokePath(ctx);
    CGColorRelease(trunkInk);

    // 2. Three right-side tapped branches from (20, 32).
    CGContextSetStrokeColorWithColor(ctx, coral);
    CGContextSetLineWidth(ctx, 3.4);
    CGContextSetLineJoin(ctx, kCGLineJoinRound);
    CGContextSetLineCap(ctx, kCGLineCapRound);

    // Upper tap
    CGContextBeginPath(ctx);
    CGContextMoveToPoint(ctx, 20.0, 32.0);
    CGContextAddLineToPoint(ctx, 31.0, 32.0);
    CGContextAddQuadCurveToPoint(ctx, 36.0, 32.0, 36.0, 27.0);
    CGContextAddLineToPoint(ctx, 36.0, 20.0);
    CGContextAddQuadCurveToPoint(ctx, 36.0, 16.0, 40.0, 16.0);
    CGContextAddLineToPoint(ctx, 49.0, 16.0);
    CGContextStrokePath(ctx);

    // Center tap
    CGContextBeginPath(ctx);
    CGContextMoveToPoint(ctx, 20.0, 32.0);
    CGContextAddLineToPoint(ctx, 49.0, 32.0);
    CGContextStrokePath(ctx);

    // Lower tap
    CGContextBeginPath(ctx);
    CGContextMoveToPoint(ctx, 20.0, 32.0);
    CGContextAddLineToPoint(ctx, 31.0, 32.0);
    CGContextAddQuadCurveToPoint(ctx, 36.0, 32.0, 36.0, 37.0);
    CGContextAddLineToPoint(ctx, 36.0, 44.0);
    CGContextAddQuadCurveToPoint(ctx, 36.0, 48.0, 40.0, 48.0);
    CGContextAddLineToPoint(ctx, 49.0, 48.0);
    CGContextStrokePath(ctx);

    // 3. Central tap junction with subtle obsidian knockout ring.
    CGColorRef knockout = linetap_srgb(0x0c / 255.0, 0x0d / 255.0, 0x10 / 255.0, 1.0);
    CGContextSetFillColorWithColor(ctx, knockout);
    CGContextFillEllipseInRect(ctx, CGRectMake(20.0 - 7.0, 32.0 - 7.0, 14.0, 14.0));
    CGColorRelease(knockout);

    CGContextSetFillColorWithColor(ctx, coral);
    CGContextFillEllipseInRect(ctx, CGRectMake(20.0 - 5.5, 32.0 - 5.5, 11.0, 11.0));

    // 4. Terminal dots on the three branches.
    CGContextFillEllipseInRect(ctx, CGRectMake(49.0 - 3.5, 16.0 - 3.5, 7.0, 7.0));
    CGContextFillEllipseInRect(ctx, CGRectMake(49.0 - 3.5, 32.0 - 3.5, 7.0, 7.0));
    CGContextFillEllipseInRect(ctx, CGRectMake(49.0 - 3.5, 48.0 - 3.5, 7.0, 7.0));
    CGColorRelease(coral);

    // Restore from tile clip & interior transform to draw hairline inner border.
    CGContextRestoreGState(ctx);
    CGPathRelease(tilePath);

    CGFloat borderInset = 0.75 * s;
    CGRect borderRect = CGRectInset(tileRect, borderInset, borderInset);
    CGFloat borderRadius = radius - borderInset;
    if (borderRadius < 0.0) {
        borderRadius = 0.0;
    }
    CGPathRef borderPath = CGPathCreateWithRoundedRect(borderRect, borderRadius, borderRadius, NULL);
    CGColorRef borderColor = linetap_srgb(1.0, 1.0, 1.0, 0.14);
    CGContextAddPath(ctx, borderPath);
    CGContextSetStrokeColorWithColor(ctx, borderColor);
    CGContextSetLineWidth(ctx, 1.5 * s);
    CGContextStrokePath(ctx);
    CGColorRelease(borderColor);
    CGPathRelease(borderPath);

    CGImageRef image = CGBitmapContextCreateImage(ctx);
    CGContextRelease(ctx);
    CGColorSpaceRelease(cs);
    return image;
}

void linetap_macos_set_app_icon(void) {
    @autoreleasepool {
        if (NSApp == nil) return;
        // .app bundles already provide multi-resolution Contents/Resources/AppIcon.icns;
        // skip 1024px CPU rasterization at launch inside packaged bundles.
        NSString *bundlePath = NSBundle.mainBundle.bundlePath;
        if (bundlePath.length > 0 && [bundlePath.lowercaseString hasSuffix:@".app"]) {
            return;
        }
        CGImageRef cg1024 = linetap_render_icon_cgimage(1024);
        if (cg1024 == NULL) return;
        NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithCGImage:cg1024];
        CGImageRelease(cg1024);
        if (rep == nil) return;
        [rep setSize:NSMakeSize(512.0, 512.0)];
        NSImage *img = [[NSImage alloc] initWithSize:NSMakeSize(512.0, 512.0)];
        [img addRepresentation:rep];
        [NSApp setApplicationIconImage:img];
        [[NSApp dockTile] display];
    }
}

int32_t linetap_macos_open_url(const uint8_t *url, size_t len) {
    @autoreleasepool {
        if (url == NULL || len == 0 || len > 16384) return -1;
        NSString *s = [[NSString alloc] initWithBytes:url length:len encoding:NSUTF8StringEncoding];
        if (s == nil) return -1;
        if (![s hasPrefix:@"https://"] && ![s hasPrefix:@"http://"]) return -1;
        NSURL *u = [NSURL URLWithString:s];
        if (u == nil) return -1;
        return [[NSWorkspace sharedWorkspace] openURL:u] ? 0 : -1;
    }
}

#ifdef LINETAP_ICON_GEN_MAIN
static int linetap_write_icon_png(const char *dir, const char *filename, size_t px) {
    @autoreleasepool {
        CGImageRef cg = linetap_render_icon_cgimage(px);
        if (cg == NULL) {
            fprintf(stderr, "error: failed to render %zu px icon\n", px);
            return 1;
        }
        NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithCGImage:cg];
        CGImageRelease(cg);
        if (rep == NULL) {
            fprintf(stderr, "error: failed to allocate bitmap rep for %s\n", filename);
            return 1;
        }
        NSData *png = [rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
        if (png == nil) {
            fprintf(stderr, "error: failed to encode PNG for %s\n", filename);
            return 1;
        }
        NSString *path = [NSString stringWithFormat:@"%s/%s", dir, filename];
        NSError *err = nil;
        if (![png writeToFile:path options:NSDataWritingAtomic error:&err]) {
            fprintf(stderr, "error: failed to write %s: %s\n",
                    path.UTF8String,
                    err ? err.localizedDescription.UTF8String : "unknown error");
            return 1;
        }
        return 0;
    }
}

int main(int argc, char **argv) {
    if (argc != 2) {
        fprintf(stderr, "usage: %s <out_iconset_dir>\n", argc > 0 ? argv[0] : "linetap_icon_gen");
        return 2;
    }
    const char *dir = argv[1];
    struct {
        const char *name;
        size_t px;
    } entries[10] = {
        {"icon_16x16.png", 16},
        {"icon_16x16@2x.png", 32},
        {"icon_32x32.png", 32},
        {"icon_32x32@2x.png", 64},
        {"icon_128x128.png", 128},
        {"icon_128x128@2x.png", 256},
        {"icon_256x256.png", 256},
        {"icon_256x256@2x.png", 512},
        {"icon_512x512.png", 512},
        {"icon_512x512@2x.png", 1024},
    };
    for (size_t i = 0; i < 10; i++) {
        if (linetap_write_icon_png(dir, entries[i].name, entries[i].px) != 0) {
            return 1;
        }
    }
    return 0;
}
#endif
