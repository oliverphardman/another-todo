#pragma once

#include "pch.h"

#include <winsock2.h>
#include <ws2tcpip.h>
#include <bcrypt.h>

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <deque>
#include <map>
#include <memory>
#include <mutex>
#include <optional>
#include <string>
#include <thread>

#include "JSValue.h"
#include "NativeModules.h"

namespace AnotherToDoMcpSupport {

constexpr size_t MaxHead = 16 * 1024;
constexpr size_t MaxBody = 1024 * 1024;
constexpr int MaxPending = 16;
constexpr DWORD TimeoutMilliseconds = 10000;

using Request = winrt::Microsoft::ReactNative::JSValueObject;
using Waiter = winrt::Microsoft::ReactNative::ReactPromise<winrt::Microsoft::ReactNative::JSValue>;

inline std::optional<size_t> ContentLength(std::string head) {
  std::transform(head.begin(), head.end(), head.begin(), [](unsigned char character) {
    return static_cast<char>(std::tolower(character));
  });
  if (head.find("\r\ntransfer-encoding:") != std::string::npos) {
    return std::nullopt;
  }
  std::string const name = "\r\ncontent-length:";
  auto found = head.find(name);
  if (found == std::string::npos) {
    return 0;
  }
  if (head.find(name, found + 1) != std::string::npos) {
    return std::nullopt;
  }
  auto end = head.find("\r\n", found + name.size());
  auto value = head.substr(found + name.size(), end == std::string::npos ? end : end - found - name.size());
  auto first = value.find_first_not_of(" \t");
  auto last = value.find_last_not_of(" \t");
  if (first == std::string::npos) {
    return std::nullopt;
  }
  value = value.substr(first, last - first + 1);
  if (value.size() > 7 || value.find_first_not_of("0123456789") != std::string::npos) {
    return std::nullopt;
  }
  return static_cast<size_t>(std::stoul(value));
}

inline std::optional<std::pair<std::string, std::string>> Read(SOCKET client) {
  auto const deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(TimeoutMilliseconds);
  std::string received;
  std::optional<size_t> bodyStart;
  size_t bodyLength = 0;
  char buffer[4096];
  while (std::chrono::steady_clock::now() < deadline) {
    if (!bodyStart) {
      auto end = received.find("\r\n\r\n");
      if (end != std::string::npos) {
        auto length = ContentLength(received.substr(0, end));
        if (!length || *length > MaxBody) {
          return std::nullopt;
        }
        bodyStart = end + 4;
        bodyLength = *length;
      } else if (received.size() > MaxHead) {
        return std::nullopt;
      }
    }
    if (bodyStart && received.size() >= *bodyStart + bodyLength) {
      return std::make_pair(received.substr(0, *bodyStart - 4), received.substr(*bodyStart, bodyLength));
    }
    int count = recv(client, buffer, sizeof(buffer), 0);
    if (count <= 0) {
      return std::nullopt;
    }
    received.append(buffer, static_cast<size_t>(count));
  }
  return std::nullopt;
}

inline void Send(SOCKET client, int status, std::string const &body) {
  std::string response = "HTTP/1.1 " + std::to_string(status) + (status < 300 ? " OK" : " Error") +
      "\r\nContent-Type: application/json\r\nContent-Length: " + std::to_string(body.size()) +
      "\r\nConnection: close\r\n\r\n" + body;
  size_t sent = 0;
  while (sent < response.size()) {
    int count = send(client, response.data() + sent, static_cast<int>(response.size() - sent), 0);
    if (count <= 0) {
      break;
    }
    sent += static_cast<size_t>(count);
  }
  closesocket(client);
}

class Server : public std::enable_shared_from_this<Server> {
 public:
  Server() noexcept {
    WSADATA data;
    WSAStartup(MAKEWORD(2, 2), &data);
  }

  bool Start(uint16_t port) {
    Stop();
    SOCKET listener = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (listener == INVALID_SOCKET) {
      return false;
    }
    BOOL exclusive = TRUE;
    setsockopt(listener, SOL_SOCKET, SO_EXCLUSIVEADDRUSE, reinterpret_cast<char const *>(&exclusive), sizeof(exclusive));
    sockaddr_in address{};
    address.sin_family = AF_INET;
    address.sin_port = htons(port);
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (bind(listener, reinterpret_cast<sockaddr *>(&address), sizeof(address)) != 0 || listen(listener, 16) != 0) {
      closesocket(listener);
      return false;
    }
    std::scoped_lock lock{m_mutex};
    m_listener = listener;
    std::thread{[self = shared_from_this(), listener, generation = m_generation] {
      self->Accept(listener, generation);
    }}.detach();
    return true;
  }

  void Next(Waiter &&promise) {
    std::scoped_lock lock{m_mutex};
    Release();
    if (!m_queued.empty()) {
      promise.Resolve(winrt::Microsoft::ReactNative::JSValue{std::move(m_queued.front())});
      m_queued.pop_front();
    } else if (m_listener == INVALID_SOCKET) {
      promise.Resolve(winrt::Microsoft::ReactNative::JSValue{});
    } else {
      m_waiting.emplace(std::move(promise));
    }
  }

  void Respond(int64_t id, int status, std::string body) {
    std::scoped_lock lock{m_mutex};
    auto found = m_clients.find(id);
    if (found == m_clients.end()) {
      return;
    }
    std::thread{Send, found->second, status, std::move(body)}.detach();
    m_clients.erase(found);
  }

  void Stop() {
    std::scoped_lock lock{m_mutex};
    m_generation += 1;
    if (m_listener != INVALID_SOCKET) {
      closesocket(m_listener);
      m_listener = INVALID_SOCKET;
    }
    for (auto const &[id, client] : m_clients) {
      closesocket(client);
    }
    m_clients.clear();
    m_queued.clear();
    Release();
  }

 private:
  void Release() {
    if (m_waiting) {
      m_waiting->Resolve(winrt::Microsoft::ReactNative::JSValue{});
      m_waiting.reset();
    }
  }

  void Accept(SOCKET listener, uint64_t generation) {
    for (;;) {
      SOCKET client = accept(listener, nullptr, nullptr);
      if (client == INVALID_SOCKET) {
        return;
      }
      DWORD timeout = TimeoutMilliseconds;
      setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<char const *>(&timeout), sizeof(timeout));
      setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, reinterpret_cast<char const *>(&timeout), sizeof(timeout));
      std::scoped_lock lock{m_mutex};
      if (generation != m_generation || m_reading + static_cast<int>(m_clients.size()) >= MaxPending) {
        closesocket(client);
        continue;
      }
      m_reading += 1;
      std::thread{[self = shared_from_this(), client, generation] { self->Receive(client, generation); }}.detach();
    }
  }

  void Receive(SOCKET client, uint64_t generation) {
    auto request = Read(client);
    std::scoped_lock lock{m_mutex};
    m_reading -= 1;
    if (!request || generation != m_generation) {
      closesocket(client);
      return;
    }
    m_lastId += 1;
    m_clients[m_lastId] = client;
    Request numbered;
    numbered["id"] = m_lastId;
    numbered["head"] = std::move(request->first);
    numbered["body"] = std::move(request->second);
    if (m_waiting) {
      m_waiting->Resolve(winrt::Microsoft::ReactNative::JSValue{std::move(numbered)});
      m_waiting.reset();
    } else {
      m_queued.push_back(std::move(numbered));
    }
  }

  std::mutex m_mutex;
  SOCKET m_listener{INVALID_SOCKET};
  uint64_t m_generation{0};
  int64_t m_lastId{0};
  int m_reading{0};
  std::map<int64_t, SOCKET> m_clients;
  std::deque<Request> m_queued;
  std::optional<Waiter> m_waiting;
};

}

REACT_MODULE(AnotherToDoMcp, L"AnotherToDoMcp")
struct AnotherToDoMcp {
  ~AnotherToDoMcp() {
    m_server->Stop();
  }

  REACT_METHOD(Start, L"start")
  void Start(double port, winrt::Microsoft::ReactNative::ReactPromise<void> &&promise) noexcept {
    if (m_server->Start(static_cast<uint16_t>(port))) {
      promise.Resolve();
    } else {
      promise.Reject("The port is not available");
    }
  }

  REACT_METHOD(NextRequest, L"nextRequest")
  void NextRequest(AnotherToDoMcpSupport::Waiter &&promise) noexcept {
    m_server->Next(std::move(promise));
  }

  REACT_METHOD(Respond, L"respond")
  void Respond(double id, double status, std::string body) noexcept {
    m_server->Respond(static_cast<int64_t>(id), static_cast<int>(status), std::move(body));
  }

  REACT_METHOD(Stop, L"stop")
  void Stop(winrt::Microsoft::ReactNative::ReactPromise<void> &&promise) noexcept {
    m_server->Stop();
    promise.Resolve();
  }

  REACT_METHOD(Secret, L"secret")
  void Secret(winrt::Microsoft::ReactNative::ReactPromise<std::string> &&promise) noexcept {
    unsigned char bytes[32];
    if (BCryptGenRandom(nullptr, bytes, sizeof(bytes), BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0) {
      promise.Reject("Secure random numbers are unavailable");
      return;
    }
    std::string secret;
    char pair[3];
    for (auto byte : bytes) {
      snprintf(pair, sizeof(pair), "%02x", byte);
      secret += pair;
    }
    promise.Resolve(secret);
  }

 private:
  std::shared_ptr<AnotherToDoMcpSupport::Server> m_server{std::make_shared<AnotherToDoMcpSupport::Server>()};
};
