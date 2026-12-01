#import <React/RCTBridgeModule.h>
#import <Security/Security.h>

@interface AnotherToDoRandom : NSObject <RCTBridgeModule>
@end

@implementation AnotherToDoRandom

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

RCT_EXPORT_BLOCKING_SYNCHRONOUS_METHOD(bytes:(double)count)
{
  NSMutableData *data = [NSMutableData dataWithLength:(NSUInteger)count];
  if (SecRandomCopyBytes(kSecRandomDefault, data.length, data.mutableBytes) != errSecSuccess) {
    return @[];
  }
  const uint8_t *raw = (const uint8_t *)data.bytes;
  NSMutableArray<NSNumber *> *values = [NSMutableArray arrayWithCapacity:data.length];
  for (NSUInteger index = 0; index < data.length; index++) {
    [values addObject:@(raw[index])];
  }
  return values;
}

@end
