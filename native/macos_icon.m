#import <AppKit/AppKit.h>
#import <CoreGraphics/CoreGraphics.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

static CGColorRef hemo_srgb(CGFloat r, CGFloat g, CGFloat b, CGFloat a) {
    CGColorSpaceRef cs = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGFloat comps[4] = {r, g, b, a};
    CGColorRef color = CGColorCreate(cs, comps);
    CGColorSpaceRelease(cs);
    return color;
}

// Renders the horned blood-droplet emblem from docs/assets/cover.png (and docs/assets/logo.svg)
// at `px x px` using Apple macOS App Icon HIG tile proportions.
static CGImageRef hemo_render_icon_cgimage(size_t px) {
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
    CGColorRef shadowColor = hemo_srgb(0.0, 0.0, 0.0, 0.38);
    CGColorRef tileFillBase = hemo_srgb(0x08 / 255.0, 0x08 / 255.0, 0x08 / 255.0, 1.0);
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

    // Subtle soft coral radial glow behind the droplet.
    CGFloat glowColors[8] = {
        0xe5 / 255.0, 0x61 / 255.0, 0x5b / 255.0, 0.08,
        0xe5 / 255.0, 0x61 / 255.0, 0x5b / 255.0, 0.0
    };
    CGGradientRef glow = CGGradientCreateWithColorComponents(cs, glowColors, locations, 2);
    if (glow != NULL) {
        CGPoint center = CGPointMake(32.0, 36.0);
        CGContextDrawRadialGradient(ctx, glow, center, 0.0, center, 26.0, 0);
        CGGradientRelease(glow);
    }

    CGColorRef coral = hemo_srgb(0xe5 / 255.0, 0x61 / 255.0, 0x5b / 255.0, 1.0);
    CGColorRef darkCrimson = hemo_srgb(0x45 / 255.0, 0x1b / 255.0, 0x1a / 255.0, 1.0);

    // 1. Left & right goblin horns (miter joins, butt caps so attachments weld cleanly into drop).
    CGContextSetStrokeColorWithColor(ctx, coral);
    CGContextSetLineWidth(ctx, 2.5);
    CGContextSetLineJoin(ctx, kCGLineJoinMiter);
    CGContextSetMiterLimit(ctx, 6.0);
    CGContextSetLineCap(ctx, kCGLineCapButt);

    CGContextBeginPath(ctx);
    CGContextMoveToPoint(ctx, 23.8, 20.6);
    CGContextAddLineToPoint(ctx, 18.0, 16.5);
    CGContextAddLineToPoint(ctx, 15.5, 8.2);
    CGContextAddLineToPoint(ctx, 12.6, 16.4);
    CGContextAddLineToPoint(ctx, 14.8, 23.5);
    CGContextAddLineToPoint(ctx, 19.0, 28.8);
    CGContextMoveToPoint(ctx, 40.2, 20.6);
    CGContextAddLineToPoint(ctx, 46.0, 16.5);
    CGContextAddLineToPoint(ctx, 48.5, 8.2);
    CGContextAddLineToPoint(ctx, 51.4, 16.4);
    CGContextAddLineToPoint(ctx, 49.2, 23.5);
    CGContextAddLineToPoint(ctx, 45.0, 28.8);
    CGContextStrokePath(ctx);

    // 2. Outer blood-drop outline (sharp miter top tip).
    CGMutablePathRef outerDrop = CGPathCreateMutable();
    CGPathMoveToPoint(outerDrop, NULL, 32.0, 6.8);
    CGPathAddLineToPoint(outerDrop, NULL, 47.07, 32.30);
    CGPathAddCurveToPoint(outerDrop, NULL, 48.65, 34.97, 49.5, 38.01, 49.5, 41.2);
    CGPathAddCurveToPoint(outerDrop, NULL, 49.5, 50.865, 41.665, 58.7, 32.0, 58.7);
    CGPathAddCurveToPoint(outerDrop, NULL, 22.335, 58.7, 14.5, 50.865, 14.5, 41.2);
    CGPathAddCurveToPoint(outerDrop, NULL, 14.5, 38.01, 15.35, 34.97, 16.93, 32.30);
    CGPathCloseSubpath(outerDrop);

    CGContextAddPath(ctx, outerDrop);
    CGContextSetStrokeColorWithColor(ctx, coral);
    CGContextSetLineWidth(ctx, 2.6);
    CGContextSetLineJoin(ctx, kCGLineJoinMiter);
    CGContextSetMiterLimit(ctx, 6.0);
    CGContextStrokePath(ctx);
    CGPathRelease(outerDrop);

    // 3. Inner dark crimson blood drop fill (#451b1a).
    CGMutablePathRef innerDrop = CGPathCreateMutable();
    CGPathMoveToPoint(innerDrop, NULL, 32.0, 16.4);
    CGPathAddLineToPoint(innerDrop, NULL, 42.74, 35.0);
    CGPathAddCurveToPoint(innerDrop, NULL, 43.82, 36.87, 44.4, 39.0, 44.4, 41.2);
    CGPathAddCurveToPoint(innerDrop, NULL, 44.4, 48.05, 38.85, 53.6, 32.0, 53.6);
    CGPathAddCurveToPoint(innerDrop, NULL, 25.15, 53.6, 19.6, 48.05, 19.6, 41.2);
    CGPathAddCurveToPoint(innerDrop, NULL, 19.6, 39.0, 20.18, 36.87, 21.26, 35.0);
    CGPathCloseSubpath(innerDrop);

    CGContextAddPath(ctx, innerDrop);
    CGContextSetFillColorWithColor(ctx, darkCrimson);
    CGContextFillPath(ctx);
    CGPathRelease(innerDrop);
    CGColorRelease(darkCrimson);

    // 4. Inner left coral rim highlight crescent.
    CGMutablePathRef leftRim = CGPathCreateMutable();
    CGPathMoveToPoint(leftRim, NULL, 32.0, 16.4);
    CGPathAddLineToPoint(leftRim, NULL, 21.26, 35.0);
    CGPathAddCurveToPoint(leftRim, NULL, 20.18, 36.87, 19.6, 39.0, 19.6, 41.2);
    CGPathAddCurveToPoint(leftRim, NULL, 19.6, 45.2, 21.45, 48.75, 24.4, 51.0);
    CGPathAddCurveToPoint(leftRim, NULL, 22.7, 48.1, 21.6, 44.8, 21.6, 41.2);
    CGPathAddCurveToPoint(leftRim, NULL, 21.6, 39.3, 22.1, 37.5, 23.05, 35.85);
    CGPathAddLineToPoint(leftRim, NULL, 32.0, 20.2);
    CGPathCloseSubpath(leftRim);

    CGContextAddPath(ctx, leftRim);
    CGContextSetFillColorWithColor(ctx, coral);
    CGContextFillPath(ctx);
    CGPathRelease(leftRim);

    // 5. Inner bottom-right specular glint crescent.
    CGMutablePathRef glint = CGPathCreateMutable();
    CGPathMoveToPoint(glint, NULL, 40.1, 38.2);
    CGPathAddCurveToPoint(glint, NULL, 41.5, 43.2, 38.5, 48.4, 32.4, 49.4);
    CGPathAddCurveToPoint(glint, NULL, 36.6, 47.4, 39.2, 43.1, 40.1, 38.2);
    CGPathCloseSubpath(glint);

    CGContextAddPath(ctx, glint);
    CGContextSetFillColorWithColor(ctx, coral);
    CGContextFillPath(ctx);
    CGPathRelease(glint);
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
    CGColorRef borderColor = hemo_srgb(1.0, 1.0, 1.0, 0.14);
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

void hemo_macos_set_app_icon(void) {
    @autoreleasepool {
        if (NSApp == nil) return;
        CGImageRef cg1024 = hemo_render_icon_cgimage(1024);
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

int32_t hemo_macos_open_url(const uint8_t *url, size_t len) {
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

int32_t hemo_macos_chmod_0600(const uint8_t *path, size_t len) {
    if (path == NULL || len == 0 || len > 4096) return -1;
    char *buf = (char *)malloc(len + 1);
    if (buf == NULL) return -1;
    memcpy(buf, path, len);
    buf[len] = '\0';
    int rc = chmod(buf, 0600);
    free(buf);
    return rc == 0 ? 0 : -1;
}

#ifdef HEMO_ICON_GEN_MAIN
static int hemo_write_icon_png(const char *dir, const char *filename, size_t px) {
    @autoreleasepool {
        CGImageRef cg = hemo_render_icon_cgimage(px);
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
        fprintf(stderr, "usage: %s <out_iconset_dir>\n", argc > 0 ? argv[0] : "hemo_icon_gen");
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
        if (hemo_write_icon_png(dir, entries[i].name, entries[i].px) != 0) {
            return 1;
        }
    }
    return 0;
}
#endif
