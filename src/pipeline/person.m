// One RGBA frame in, one tightly packed Vision confidence mask out.
// Reuse the request across the stream, but never apply a previous frame's mask.
#import <Vision/Vision.h>

int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc != 3) return 1;
        size_t width = atoi(argv[1]), height = atoi(argv[2]);
        size_t bytes = width * height * 4;
        NSMutableData *pixels = [NSMutableData dataWithLength:bytes];
        CGColorSpaceRef rgb = CGColorSpaceCreateDeviceRGB();
        VNGeneratePersonSegmentationRequest *request = [VNGeneratePersonSegmentationRequest new];
        request.qualityLevel = VNGeneratePersonSegmentationRequestQualityLevelBalanced;
        request.outputPixelFormat = kCVPixelFormatType_OneComponent8;
        // Vision can assign high foreground confidence to empty, low-texture
        // scenes. Require a human detection on the same frame.
        VNDetectHumanRectanglesRequest *people = [VNDetectHumanRectanglesRequest new];
        people.upperBodyOnly = YES;
        while (fread(pixels.mutableBytes, 1, bytes, stdin) == bytes) {
            @autoreleasepool {
                CGDataProviderRef provider = CGDataProviderCreateWithCFData((__bridge CFDataRef)pixels);
                CGImageRef image = CGImageCreate(width, height, 8, 32, width * 4, rgb,
                    (CGBitmapInfo)kCGImageAlphaNoneSkipLast, provider, NULL, false, kCGRenderingIntentDefault);
                CGDataProviderRelease(provider);
                if (!image) return 1;
                VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
                CGImageRelease(image);
                NSError *error = nil;
                if (![handler performRequests:@[request, people] error:&error] || !request.results.count) {
                    fprintf(stderr, "Vision segmentation failed: %s\n", error.localizedDescription.UTF8String);
                    return 1;
                }
                CVPixelBufferRef mask = request.results.firstObject.pixelBuffer;
                if (CVPixelBufferLockBaseAddress(mask, kCVPixelBufferLock_ReadOnly)) return 1;
                uint32_t size[] = {CVPixelBufferGetWidth(mask), CVPixelBufferGetHeight(mask)};
                fwrite(size, sizeof(size), 1, stdout);
                const uint8_t *base = CVPixelBufferGetBaseAddress(mask);
                if (people.results.count == 0) {
                    NSData *empty = [NSMutableData dataWithLength:size[0] * size[1]];
                    fwrite(empty.bytes, 1, empty.length, stdout);
                } else {
                    for (size_t y = 0; y < size[1]; y++)
                        fwrite(base + y * CVPixelBufferGetBytesPerRow(mask), 1, size[0], stdout);
                }
                CVPixelBufferUnlockBaseAddress(mask, kCVPixelBufferLock_ReadOnly);
                if (fflush(stdout)) return 1;
            }
        }
        CGColorSpaceRelease(rgb);
    }
    return 0;
}
