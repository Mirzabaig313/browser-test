// A program of the build, not of the engine: compiles our own JavaScript once, so that a page process does not read it anew each time.
//   cook NUMBER TEXT SUM OUT   the text of this number in `owl_own`, its sum, and where the compiled code goes
// It ends with 1 when the engine does not take back what it made.
#include "script.cpp"

#include <JavaScriptCore/BytecodeCacheError.h>
#include <JavaScriptCore/CachedTypes.h>
#include <stdio.h>
#include <wtf/FileHandle.h>

Own owl_own[ownTexts];
void owl_world_wanted(uint64_t, JSStringRef) { }

static std::span<const uint8_t> file(const char* path)
{
    FILE* f = fopen(path, "rb");
    RELEASE_ASSERT(f);
    fseek(f, 0, SEEK_END);
    size_t n = ftell(f);
    rewind(f);
    auto* at = static_cast<uint8_t*>(malloc(n));
    RELEASE_ASSERT(fread(at, 1, n, f) == n);
    fclose(f);
    return { at, n };
}

int main(int count, char** words)
{
    RELEASE_ASSERT(count == 5);
    unsigned which = atoi(words[1]);
    RELEASE_ASSERT(which < ownTexts);
    auto text = file(words[2]);
    owl_own[which] = { text.data(), text.size(), nullptr, 0, strtoull(words[3], nullptr, 10) };
    owl_script_start();
    Ref<VM> vm = VM::create(HeapType::Small);
    JSLockHolder lock(vm.get());
    Source* source = owl_script_own(which);
    FileSystem::FileHandle none;
    BytecodeCacheError error;
    auto code = generateProgramBytecode(vm, source->code, none, error);
    if (!code || !code->size()) {
        fprintf(stderr, "our code %u cannot be compiled: %s\n", which, error.isValid() ? reinterpret_cast<const char*>(error.message().latin1().data()) : "");
        return 1;
    }
    size_t size = code->size();
    FILE* f = fopen(words[4], "wb");
    RELEASE_ASSERT(f && fwrite(code->span().data(), 1, size, f) == size && !fclose(f));
    // It is read back, all of it.
    auto back = digestOfAllCachedCode(vm, source->code, false, code.releaseNonNull());
    if (!back) {
        fprintf(stderr, "our compiled code %u is not taken\n", which);
        return 1;
    }
    printf("own code %u: %zu KB of text, %zu KB compiled, %u functions\n", which, text.size() / 1024, size / 1024, back->codeBlocks);
    fflush(stdout);
    _exit(0);
}
