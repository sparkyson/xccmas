// Reads one local image using macOS ImageIO and the built-in Vision classifier.
// stdout is one JSON record. The optional second path receives an oriented JPEG.
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <Vision/Vision.h>

static void addTags(NSMutableOrderedSet *tags, id value) {
    if ([value isKindOfClass:NSArray.class]) {
        for (id part in value) addTags(tags, part);
    } else if ([value isKindOfClass:NSString.class]) {
        NSString *tag = [value stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        if (tag.length && tag.length <= 100) [tags addObject:tag];
    }
}

static NSNumber *coordinate(id value, NSString *ref, NSString *positive, NSString *negative, double limit) {
    if (![value isKindOfClass:NSNumber.class]) return nil;
    double v = [value doubleValue];
    if (!isfinite(v) || fabs(v) > limit) return nil;
    if ([ref isEqual:negative]) return @(-fabs(v));
    if ([ref isEqual:positive]) return @(fabs(v));
    return ref ? nil : @(v);
}

// Also gives untagged images searchable visual descriptors when Vision is unavailable.
static NSArray *appearance(CGImageRef image) {
    uint8_t rgb[32 * 32 * 4] = {0};
    CGColorSpaceRef space = CGColorSpaceCreateDeviceRGB();
    CGContextRef ctx = CGBitmapContextCreate(rgb,32,32,8,128,space,kCGImageAlphaNoneSkipLast | kCGBitmapByteOrder32Big);
    CGColorSpaceRelease(space);
    if (!ctx) return @[];
    CGContextDrawImage(ctx,CGRectMake(0,0,32,32),image);
    CGContextRelease(ctx);
    double light = 0, saturation = 0;
    for (int i=0; i<32*32*4; i+=4) {
        double r=rgb[i], g=rgb[i+1], b=rgb[i+2];
        light += (.2126*r + .7152*g + .0722*b)/255;
        saturation += (fmax(r,fmax(g,b))-fmin(r,fmin(g,b)))/255;
    }
    NSMutableArray *tags = [NSMutableArray array];
    if (light/1024 < .28) [tags addObject:@"Dark tones"];
    if (light/1024 > .72) [tags addObject:@"Light tones"];
    if (saturation/1024 < .08) [tags addObject:@"Muted colors"];
    size_t w=CGImageGetWidth(image), h=CGImageGetHeight(image);
    [tags addObject:w>h ? @"Horizontal" : h>w ? @"Vertical" : @"Square"];
    return tags;
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc < 2 || argc > 3) return 2;
        NSURL *url = [NSURL fileURLWithPath:@(argv[1])];
        CGImageSourceRef src = CGImageSourceCreateWithURL((__bridge CFURLRef)url,NULL);
        if (!src) return 3;
        NSDictionary *props = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(src,0,NULL));
        NSDictionary *opts = @{(id)kCGImageSourceCreateThumbnailFromImageAlways:@YES,
                               (id)kCGImageSourceCreateThumbnailWithTransform:@YES,
                               (id)kCGImageSourceThumbnailMaxPixelSize:argc==3 ? @2400 : @640};
        CGImageRef image=CGImageSourceCreateThumbnailAtIndex(src,0,(__bridge CFDictionaryRef)opts);
        if (!image) {CFRelease(src); return 3;}
        if (argc==3) {
            NSURL *dest=[NSURL fileURLWithPath:@(argv[2])];
            CGImageDestinationRef out=CGImageDestinationCreateWithURL((__bridge CFURLRef)dest,CFSTR("public.jpeg"),1,NULL);
            if (!out) return 4;
            CGImageDestinationAddImage(out,image,(__bridge CFDictionaryRef)@{(id)kCGImageDestinationLossyCompressionQuality:@0.9});
            BOOL ok=CGImageDestinationFinalize(out); CFRelease(out);
            if (!ok) return 4;
        }
        NSDictionary *gps=props[(id)kCGImagePropertyGPSDictionary];
        NSDictionary *iptc=props[(id)kCGImagePropertyIPTCDictionary];
        NSDictionary *exif=props[(id)kCGImagePropertyExifDictionary];
        NSNumber *lat=coordinate(gps[@"Latitude"],gps[@"LatitudeRef"],@"N",@"S",90);
        NSNumber *lng=coordinate(gps[@"Longitude"],gps[@"LongitudeRef"],@"E",@"W",180);
        NSMutableOrderedSet *tags=[NSMutableOrderedSet orderedSet];
        addTags(tags,iptc[@"Keywords"]);
        CGImageMetadataRef meta=CGImageSourceCopyMetadataAtIndex(src,0,NULL);
        if (meta) {
            CGImageMetadataTagRef tag=CGImageMetadataCopyTagWithPath(meta,NULL,CFSTR("dc:subject"));
            if (tag) {addTags(tags,CFBridgingRelease(CGImageMetadataTagCopyValue(tag))); CFRelease(tag);}
            CFRelease(meta);
        }
        VNClassifyImageRequest *request=[VNClassifyImageRequest new];
        VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
        NSError *error=nil;
        BOOL ok=[handler performRequests:@[request] error:&error];
        NSUInteger count=0;
        if (ok) {
            for (VNClassificationObservation *item in request.results) {
                if (item.confidence < .25 || count >= 8) continue;
                addTags(tags,[item.identifier stringByReplacingOccurrencesOfString:@"_" withString:@" "]);
                count++;
            }
        }
        addTags(tags,appearance(image));
        NSMutableOrderedSet *place=[NSMutableOrderedSet orderedSet];
        for (NSString *key in @[@"SubLocation",@"City",@"Province/State",@"Country/PrimaryLocationName"]) addTags(place,iptc[key]);
        NSArray *labels=tags.array;
        NSDictionary *result=@{@"lat":lat && lng ? lat : NSNull.null,@"lng":lat && lng ? lng : NSNull.null,
          @"place":[place.array componentsJoinedByString:@", "],@"tags":[labels subarrayWithRange:NSMakeRange(0,MIN(labels.count,30))],
          @"taken":exif[@"DateTimeOriginal"] ?: exif[@"DateTimeDigitized"] ?: @"",
          @"vision":@(ok),@"visionError":error.localizedDescription ?: @""};
        NSData *json=[NSJSONSerialization dataWithJSONObject:result options:0 error:nil];
        CGImageRelease(image); CFRelease(src);
        if (!json) return 5;
        fwrite(json.bytes,1,json.length,stdout);
        return 0;
    }
}
