#import <AppKit/AppKit.h>
#import <Carbon/Carbon.h>
#import <React/RCTEventEmitter.h>

static NSString *const ATDShortcutEvent = @"ATDShortcut";

@interface AnotherToDoKeys : RCTEventEmitter
@end

@implementation AnotherToDoKeys {
  id _monitor;
  BOOL _steppingTasks;
}

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (NSArray<NSString *> *)supportedEvents
{
  return @[ ATDShortcutEvent ];
}

- (void)startObserving
{
  __weak AnotherToDoKeys *weakSelf = self;
  _monitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskKeyDown
                                                   handler:^NSEvent *(NSEvent *event) {
                                                     return [weakSelf consume:event] ? nil : event;
                                                   }];
}

- (void)stopObserving
{
  if (_monitor != nil) {
    [NSEvent removeMonitor:_monitor];
    _monitor = nil;
  }
}

- (void)invalidate
{
  [self stopObserving];
  [super invalidate];
}

- (BOOL)consume:(NSEvent *)event
{
  if (event.keyCode != kVK_UpArrow && event.keyCode != kVK_DownArrow) {
    return NO;
  }
  NSWindow *window = event.window;
  if (window == nil || (window.styleMask & NSWindowStyleMaskResizable) == 0 || window.attachedSheet != nil) {
    return NO;
  }
  NSEventModifierFlags held = event.modifierFlags &
      (NSEventModifierFlagShift | NSEventModifierFlagControl | NSEventModifierFlagOption | NSEventModifierFlagCommand);
  BOOL views = held == NSEventModifierFlagOption;
  if (!views && (held != 0 || !_steppingTasks || [self editsMultipleLines:window.firstResponder])) {
    return NO;
  }
  [self sendEventWithName:ATDShortcutEvent
                     body:@{
                       @"target" : views ? @"view" : @"task",
                       @"direction" : event.keyCode == kVK_UpArrow ? @-1 : @1,
                     }];
  return YES;
}

- (BOOL)editsMultipleLines:(NSResponder *)responder
{
  return [responder isKindOfClass:NSTextView.class] && !((NSTextView *)responder).isFieldEditor;
}

RCT_EXPORT_METHOD(setSteppingTasks:(BOOL)stepping)
{
  _steppingTasks = stepping;
}

@end
