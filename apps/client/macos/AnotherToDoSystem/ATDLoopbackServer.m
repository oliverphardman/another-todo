#import "ATDLoopbackServer.h"

#import <arpa/inet.h>
#import <netinet/in.h>
#import <sys/socket.h>
#import <unistd.h>

static NSUInteger const ATDMaxHead = 16 * 1024;
static NSUInteger const ATDMaxBody = 1024 * 1024;
static NSUInteger const ATDMaxPending = 16;
static time_t const ATDTimeoutSeconds = 10;

static void ATDSend(int client, NSInteger status, NSString *body)
{
  NSData *payload = [body dataUsingEncoding:NSUTF8StringEncoding];
  NSString *head = [NSString stringWithFormat:@"HTTP/1.1 %ld %@\r\nContent-Type: application/json\r\n"
                                              @"Content-Length: %lu\r\nConnection: close\r\n\r\n",
                                              (long)status, status < 300 ? @"OK" : @"Error",
                                              (unsigned long)payload.length];
  NSMutableData *response = [[head dataUsingEncoding:NSUTF8StringEncoding] mutableCopy];
  [response appendData:payload];
  const uint8_t *bytes = response.bytes;
  NSUInteger sent = 0;
  while (sent < response.length) {
    ssize_t count = send(client, bytes + sent, response.length - sent, 0);
    if (count <= 0) {
      break;
    }
    sent += (NSUInteger)count;
  }
  close(client);
}

static NSInteger ATDContentLength(NSString *head)
{
  NSInteger length = -1;
  for (NSString *line in [head.lowercaseString componentsSeparatedByString:@"\r\n"]) {
    if ([line hasPrefix:@"transfer-encoding:"]) {
      return -1;
    }
    if (![line hasPrefix:@"content-length:"]) {
      continue;
    }
    NSString *value = [[line substringFromIndex:15] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
    BOOL digits = value.length > 0 && value.length <= 7 &&
        [value rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@"0123456789"].invertedSet].location == NSNotFound;
    if (length != -1 || !digits) {
      return -1;
    }
    length = value.integerValue;
  }
  return length == -1 ? 0 : length;
}

static NSDictionary *ATDReadRequest(int client)
{
  NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:ATDTimeoutSeconds];
  NSData *separator = [@"\r\n\r\n" dataUsingEncoding:NSUTF8StringEncoding];
  NSMutableData *received = [NSMutableData data];
  NSString *head = nil;
  NSUInteger bodyStart = 0;
  NSInteger bodyLength = 0;
  uint8_t buffer[4096];
  while (deadline.timeIntervalSinceNow > 0) {
    if (head == nil) {
      NSRange end = [received rangeOfData:separator options:0 range:NSMakeRange(0, received.length)];
      if (end.location != NSNotFound) {
        head = [[NSString alloc] initWithData:[received subdataWithRange:NSMakeRange(0, end.location)]
                                     encoding:NSUTF8StringEncoding];
        bodyStart = NSMaxRange(end);
        bodyLength = head == nil ? -1 : ATDContentLength(head);
        if (bodyLength < 0 || (NSUInteger)bodyLength > ATDMaxBody) {
          return nil;
        }
      } else if (received.length > ATDMaxHead) {
        return nil;
      }
    }
    if (head != nil && received.length >= bodyStart + (NSUInteger)bodyLength) {
      NSString *body = [[NSString alloc] initWithData:[received subdataWithRange:NSMakeRange(bodyStart, (NSUInteger)bodyLength)]
                                             encoding:NSUTF8StringEncoding];
      return body == nil ? nil : @{@"head" : head, @"body" : body};
    }
    ssize_t count = recv(client, buffer, sizeof(buffer), 0);
    if (count <= 0) {
      return nil;
    }
    [received appendBytes:buffer length:(NSUInteger)count];
  }
  return nil;
}

@implementation ATDLoopbackServer {
  dispatch_queue_t _state;
  dispatch_queue_t _accepting;
  dispatch_semaphore_t _closed;
  dispatch_source_t _source;
  NSMutableArray<NSDictionary *> *_queued;
  NSMutableDictionary<NSNumber *, NSNumber *> *_clients;
  ATDRequestHandler _waiting;
  NSInteger _lastId;
  NSUInteger _reading;
}

- (instancetype)init
{
  if ((self = [super init])) {
    _state = dispatch_queue_create("dev.oliverhardman.anothertodo.mcp", DISPATCH_QUEUE_SERIAL);
    _accepting = dispatch_queue_create("dev.oliverhardman.anothertodo.mcp.accept", DISPATCH_QUEUE_SERIAL);
    _queued = [NSMutableArray array];
    _clients = [NSMutableDictionary dictionary];
  }
  return self;
}

- (void)dealloc
{
  [self shutDown];
}

- (BOOL)startOnPort:(uint16_t)port error:(NSError **)error
{
  __block int failure = 0;
  dispatch_sync(_state, ^{
    [self shutDown];
    failure = [self listenOnPort:port];
  });
  if (failure != 0 && error != NULL) {
    *error = [NSError errorWithDomain:NSPOSIXErrorDomain code:failure userInfo:nil];
  }
  return failure == 0;
}

- (int)listenOnPort:(uint16_t)port
{
  int listener = socket(AF_INET, SOCK_STREAM, 0);
  if (listener < 0) {
    return errno;
  }
  int enabled = 1;
  setsockopt(listener, SOL_SOCKET, SO_REUSEADDR, &enabled, sizeof(enabled));
  struct sockaddr_in address = {
    .sin_len = sizeof(address),
    .sin_family = AF_INET,
    .sin_port = htons(port),
    .sin_addr.s_addr = htonl(INADDR_LOOPBACK),
  };
  if (bind(listener, (struct sockaddr *)&address, sizeof(address)) != 0 || listen(listener, 16) != 0) {
    int failure = errno;
    close(listener);
    return failure;
  }
  _source = dispatch_source_create(DISPATCH_SOURCE_TYPE_READ, (uintptr_t)listener, 0, _accepting);
  _closed = dispatch_semaphore_create(0);
  dispatch_source_t source = _source;
  dispatch_semaphore_t closed = _closed;
  dispatch_queue_t state = _state;
  __weak ATDLoopbackServer *weakSelf = self;
  dispatch_source_set_event_handler(source, ^{
    int client = accept(listener, NULL, NULL);
    if (client >= 0) {
      dispatch_async(state, ^{
        ATDLoopbackServer *server = weakSelf;
        if (server == nil) {
          close(client);
          return;
        }
        [server read:client from:source];
      });
    }
  });
  dispatch_source_set_cancel_handler(source, ^{
    close(listener);
    dispatch_semaphore_signal(closed);
  });
  dispatch_resume(source);
  return 0;
}

- (void)read:(int)client from:(dispatch_source_t)source
{
  int enabled = 1;
  setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &enabled, sizeof(enabled));
  struct timeval timeout = {.tv_sec = ATDTimeoutSeconds};
  setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof(timeout));
  setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof(timeout));
  if (source != _source || _reading + _clients.count >= ATDMaxPending) {
    close(client);
    return;
  }
  _reading += 1;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
    NSDictionary *request = ATDReadRequest(client);
    dispatch_async(self->_state, ^{
      self->_reading -= 1;
      if (request == nil || source != self->_source) {
        close(client);
        return;
      }
      [self deliver:request from:client];
    });
  });
}

- (void)deliver:(NSDictionary *)request from:(int)client
{
  _lastId += 1;
  _clients[@(_lastId)] = @(client);
  NSMutableDictionary *numbered = [request mutableCopy];
  numbered[@"id"] = @(_lastId);
  ATDRequestHandler waiting = _waiting;
  if (waiting != nil) {
    _waiting = nil;
    waiting(numbered);
    return;
  }
  [_queued addObject:numbered];
}

- (void)nextRequest:(ATDRequestHandler)handler
{
  dispatch_async(_state, ^{
    if (self->_waiting != nil) {
      self->_waiting(nil);
      self->_waiting = nil;
    }
    NSDictionary *queued = self->_queued.firstObject;
    if (queued != nil) {
      [self->_queued removeObjectAtIndex:0];
      handler(queued);
    } else if (self->_source == nil) {
      handler(nil);
    } else {
      self->_waiting = [handler copy];
    }
  });
}

- (void)respondTo:(NSInteger)requestId status:(NSInteger)status body:(NSString *)body
{
  dispatch_async(_state, ^{
    NSNumber *client = self->_clients[@(requestId)];
    if (client == nil) {
      return;
    }
    [self->_clients removeObjectForKey:@(requestId)];
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
      ATDSend(client.intValue, status, body);
    });
  });
}

- (void)stop
{
  dispatch_sync(_state, ^{
    [self shutDown];
  });
}

- (void)shutDown
{
  if (_source != nil) {
    dispatch_source_cancel(_source);
    dispatch_semaphore_wait(_closed, DISPATCH_TIME_FOREVER);
    _source = nil;
  }
  for (NSNumber *client in _clients.allValues) {
    close(client.intValue);
  }
  [_clients removeAllObjects];
  [_queued removeAllObjects];
  if (_waiting != nil) {
    _waiting(nil);
    _waiting = nil;
  }
}

@end
