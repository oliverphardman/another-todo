#pragma once

#include "pch.h"

#include <bcrypt.h>

#include <cstdint>
#include <vector>

#include "NativeModules.h"

#pragma comment(lib, "bcrypt.lib")

namespace AnotherToDoRandomModule {

REACT_MODULE(NativeRandom, L"AnotherToDoRandom")
struct NativeRandom {
  REACT_SYNC_METHOD(Bytes, L"bytes")
  winrt::Microsoft::ReactNative::JSValueArray Bytes(double count) noexcept {
    std::vector<uint8_t> raw(static_cast<size_t>(count));
    winrt::Microsoft::ReactNative::JSValueArray values;
    if (BCryptGenRandom(nullptr, raw.data(), static_cast<ULONG>(raw.size()), BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0) {
      return values;
    }
    for (uint8_t value : raw) {
      values.push_back(static_cast<int64_t>(value));
    }
    return values;
  }
};

}
