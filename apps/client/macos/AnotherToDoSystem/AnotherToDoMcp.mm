#undef OS_OBJECT_USE_OBJC
#define OS_OBJECT_USE_OBJC 1

#import <React/RCTBridgeModule.h>
#import <Security/SecRandom.h>

#import "ATDLoopbackServer.h"

@interface AnotherToDoMcp : NSObject <RCTBridgeModule>
@end

@implementation AnotherToDoMcp {
  ATDLoopbackServer *_server;
}

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (instancetype)init
{
  if ((self = [super init])) {
    _server = [ATDLoopbackServer new];
  }
  return self;
}

- (void)invalidate
{
  [_server stop];
}

RCT_EXPORT_METHOD(start:(double)port resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSError *error = nil;
  if ([_server startOnPort:(uint16_t)port error:&error]) {
    resolve(nil);
  } else {
    reject(@"listen", error.localizedDescription, error);
  }
}

RCT_EXPORT_METHOD(nextRequest:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [_server nextRequest:^(NSDictionary *request) {
    resolve(request ?: (id)[NSNull null]);
  }];
}

RCT_EXPORT_METHOD(respond:(double)requestId status:(double)status body:(NSString *)body)
{
  [_server respondTo:(NSInteger)requestId status:(NSInteger)status body:body];
}

RCT_EXPORT_METHOD(stop:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [_server stop];
  resolve(nil);
}

RCT_EXPORT_METHOD(secret:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  uint8_t bytes[32];
  if (SecRandomCopyBytes(kSecRandomDefault, sizeof(bytes), bytes) != errSecSuccess) {
    reject(@"random", @"Secure random numbers are unavailable", nil);
    return;
  }
  NSMutableString *secret = [NSMutableString stringWithCapacity:sizeof(bytes) * 2];
  for (NSUInteger index = 0; index < sizeof(bytes); index += 1) {
    [secret appendFormat:@"%02x", bytes[index]];
  }
  resolve(secret);
}

@end
