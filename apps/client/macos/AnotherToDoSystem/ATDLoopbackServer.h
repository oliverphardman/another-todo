#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^ATDRequestHandler)(NSDictionary *_Nullable request);

@interface ATDLoopbackServer : NSObject

- (BOOL)startOnPort:(uint16_t)port error:(NSError **)error;
- (void)nextRequest:(ATDRequestHandler)handler;
- (void)respondTo:(NSInteger)requestId status:(NSInteger)status body:(NSString *)body;
- (void)stop;

@end

NS_ASSUME_NONNULL_END
