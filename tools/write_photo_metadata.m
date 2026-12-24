// Update JPEG capture date and GPS while retaining its existing metadata.
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
int main(int argc,const char **argv){@autoreleasepool{
 if(argc!=6)return 2;NSURL *srcURL=[NSURL fileURLWithPath:@(argv[1])],*dstURL=[NSURL fileURLWithPath:@(argv[2])];
 CGImageSourceRef src=CGImageSourceCreateWithURL((__bridge CFURLRef)srcURL,NULL);if(!src)return 3;
 NSDictionary *props=CFBridgingRelease(CGImageSourceCopyPropertiesAtIndex(src,0,NULL));NSMutableDictionary *all=[props mutableCopy];
 NSMutableDictionary *exif=[all[(id)kCGImagePropertyExifDictionary] mutableCopy]?:[NSMutableDictionary dictionary];
 NSString *date=@(argv[3]);NSString *stamp=[date stringByReplacingOccurrencesOfString:@"-" withString:@":"];
 NSString *old=exif[(id)kCGImagePropertyExifDateTimeOriginal]?:@"12:00:00";NSString *time=old.length>=19?[old substringFromIndex:11]:@"12:00:00";
 NSString *capture=[NSString stringWithFormat:@"%@ %@",stamp,time];exif[(id)kCGImagePropertyExifDateTimeOriginal]=capture;exif[(id)kCGImagePropertyExifDateTimeDigitized]=capture;all[(id)kCGImagePropertyExifDictionary]=exif;
 NSDictionary *gps=@{@"Latitude":@(strtod(argv[4],NULL)),@"LatitudeRef":argv[4][0]=='-'?@"S":@"N",@"Longitude":@(strtod(argv[5],NULL)),@"LongitudeRef":argv[5][0]=='-'?@"W":@"E"};all[(id)kCGImagePropertyGPSDictionary]=gps;
 CGImageDestinationRef out=CGImageDestinationCreateWithURL((__bridge CFURLRef)dstURL,CFSTR("public.jpeg"),1,NULL);if(!out)return 4;
 CGImageDestinationAddImageFromSource(out,src,0,(__bridge CFDictionaryRef)all);BOOL ok=CGImageDestinationFinalize(out);CFRelease(out);CFRelease(src);return ok?0:5;
}}
