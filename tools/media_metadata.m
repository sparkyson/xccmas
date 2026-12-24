// Read date and GPS from an image or QuickTime movie without Vision or network access.
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <AVFoundation/AVFoundation.h>

static NSString *isoDate(NSString *value, BOOL quickTime) {
    if (![value isKindOfClass:NSString.class] || value.length < 10) return @"";
    if (quickTime && value.length >= 19 && [value characterAtIndex:4] == '-') return [value substringToIndex:19];
    NSDateFormatter *input = [NSDateFormatter new];
    input.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
    input.timeZone = [NSTimeZone timeZoneForSecondsFromGMT:0];
    input.dateFormat = quickTime ? @"yyyy-MM-dd'T'HH:mm:ssXXXXX" : @"yyyy:MM:dd HH:mm:ss";
    NSDate *date = [input dateFromString:value];
    if (!date) return @"";
    NSDateFormatter *output = [NSDateFormatter new];
    output.locale = input.locale;
    output.timeZone = input.timeZone;
    output.dateFormat = @"yyyy-MM-dd'T'HH:mm:ss";
    return [output stringFromDate:date];
}

static NSDictionary *movieMetadata(NSString *path) {
    AVURLAsset *asset = [AVURLAsset URLAssetWithURL:[NSURL fileURLWithPath:path] options:nil];
    NSString *taken = @"";
    NSString *location = @"";
    for (AVMetadataItem *item in asset.commonMetadata) {
        if ([item.commonKey isEqualToString:AVMetadataCommonKeyCreationDate]) taken = item.stringValue ?: @"";
        if ([item.commonKey isEqualToString:AVMetadataCommonKeyLocation]) location = item.stringValue ?: @"";
    }
    if (!location.length) {
        for (AVMetadataItem *item in [asset metadataForFormat:AVMetadataFormatQuickTimeMetadata]) {
            if ([item.identifier isEqualToString:@"mdta/com.apple.quicktime.location.ISO6709"]) location = item.stringValue ?: @"";
            if ([item.identifier isEqualToString:@"mdta/com.apple.quicktime.creationdate"] && !taken.length) taken = item.stringValue ?: @"";
        }
    }
    NSRegularExpression *regex = [NSRegularExpression regularExpressionWithPattern:@"^([+-]\\d{2}(?:\\.\\d+)?)([+-]\\d{3}(?:\\.\\d+)?)" options:0 error:nil];
    NSTextCheckingResult *match = [regex firstMatchInString:location options:0 range:NSMakeRange(0, location.length)];
    NSNumber *lat = match ? @([[location substringWithRange:[match rangeAtIndex:1]] doubleValue]) : NSNull.null;
    NSNumber *lng = match ? @([[location substringWithRange:[match rangeAtIndex:2]] doubleValue]) : NSNull.null;
    return @{ @"lat":lat,@"lng":lng,@"taken":isoDate(taken,YES) };
}

static NSDictionary *imageMetadata(NSString *path) {
    CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:path], NULL);
    if (!source) return @{ @"lat":NSNull.null,@"lng":NSNull.null,@"taken":@"" };
    NSDictionary *properties = CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(source,0,NULL));
    NSDictionary *gps = properties[(id)kCGImagePropertyGPSDictionary];
    NSDictionary *exif = properties[(id)kCGImagePropertyExifDictionary];
    NSNumber *rawLat = gps[(id)kCGImagePropertyGPSLatitude];
    NSNumber *rawLng = gps[(id)kCGImagePropertyGPSLongitude];
    NSString *latRef = gps[(id)kCGImagePropertyGPSLatitudeRef];
    NSString *lngRef = gps[(id)kCGImagePropertyGPSLongitudeRef];
    NSNumber *lat = rawLat ? @([latRef isEqualToString:@"S"] ? -fabs(rawLat.doubleValue) : fabs(rawLat.doubleValue)) : NSNull.null;
    NSNumber *lng = rawLng ? @([lngRef isEqualToString:@"W"] ? -fabs(rawLng.doubleValue) : fabs(rawLng.doubleValue)) : NSNull.null;
    NSString *taken = exif[(id)kCGImagePropertyExifDateTimeOriginal] ?: exif[(id)kCGImagePropertyExifDateTimeDigitized] ?: @"";
    CFRelease(source);
    return @{ @"lat":lat,@"lng":lng,@"taken":isoDate(taken,NO) };
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 2) return 2;
        NSString *path = @(argv[1]);
        NSString *ext = path.pathExtension.lowercaseString;
        NSDictionary *metadata = [@[@"mov",@"mp4",@"m4v",@"avi",@"mkv"] containsObject:ext]
            ? movieMetadata(path) : imageMetadata(path);
        NSData *json = [NSJSONSerialization dataWithJSONObject:metadata options:0 error:nil];
        if (!json) return 3;
        fwrite(json.bytes,1,json.length,stdout);
        return 0;
    }
}
