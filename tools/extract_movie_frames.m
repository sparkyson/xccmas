// Extract five representative movie frames as local JPEGs for Ollama vision input.
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <AVFoundation/AVFoundation.h>

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 3) return 2;
        NSString *path = @(argv[1]);
        NSString *directory = @(argv[2]);
        [[NSFileManager defaultManager] createDirectoryAtPath:directory
                                  withIntermediateDirectories:YES attributes:nil error:nil];
        AVURLAsset *asset = [AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:path] options:nil];
        double duration = CMTimeGetSeconds(asset.duration);
        if (!isfinite(duration) || duration <= 0) return 3;
        AVAssetImageGenerator *generator = [AVAssetImageGenerator assetImageGeneratorWithAsset:asset];
        generator.appliesPreferredTrackTransform = YES;
        generator.maximumSize = CGSizeMake(1280, 1280);
        for (int i = 1; i <= 5; i++) {
            CMTime time = CMTimeMakeWithSeconds(duration * i / 6.0, 600);
            NSError *error = nil;
            CGImageRef image = [generator copyCGImageAtTime:time actualTime:NULL error:&error];
            if (!image) continue;
            NSString *outPath = [directory stringByAppendingPathComponent:[NSString stringWithFormat:@"frame-%02d.jpg", i]];
            NSURL *url = [NSURL fileURLWithPath:outPath];
            CGImageDestinationRef destination = CGImageDestinationCreateWithURL((__bridge CFURLRef)url, CFSTR("public.jpeg"), 1, NULL);
            if (destination) {
                CGImageDestinationAddImage(destination, image, (__bridge CFDictionaryRef)@{(id)kCGImageDestinationLossyCompressionQuality:@0.88});
                if (CGImageDestinationFinalize(destination)) puts(outPath.UTF8String);
                CFRelease(destination);
            }
            CGImageRelease(image);
        }
    }
    return 0;
}
