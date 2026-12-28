// What the ready made JavaScriptCore expects from the Bun program around it. Most of it serves programs that Bun compiled ahead of time. We have none, so
// the tables here are empty, and what only such a program could call ends the process with a word instead of going on with nothing.

#include "cmakeconfig.h"

#include <wtf/Platform.h>

#include <JavaScriptCore/JSExportMacros.h>
#include <wtf/FastMalloc.h>
#include <wtf/TZoneMalloc.h>

#include <JavaScriptCore/JSCInlines.h>

#include <JavaScriptCore/AOTBuiltinTable.h>
#include <JavaScriptCore/AOTRemovableFeature.h>
#include <mimalloc.h>
#include <unistd.h>
#include <wtf/SHA1.h>

namespace JSC { namespace AOT {

// An empty number in these lists means "not there".
inline namespace AOT_NAMESPACE_OF_ENGINE_LIST {
extern const BuiltinID builtinTableNamedBuiltins[numberOfNamedBuiltins] { };
extern const BuiltinName builtinTableNamedNames[numberOfNamedBuiltinNames] { };
extern const BuiltinClassID builtinTableNamedClasses[numberOfNamedBuiltinClasses] { };
}
extern const BuiltinTableData builtinTableData { };
extern const BuiltinClassID builtinTableMemberClasses[1] { };
extern const BuiltinFeatureUse builtinTableFeatureUses[1] { };
extern const BuiltinCalledFunction builtinTableCalledFunctions[1] { };
extern const BuiltinNameClasses builtinTableClassesByMemberName[1] { };

} } // namespace JSC::AOT

[[noreturn]] static void nobody(const char* what, size_t length)
{
    static constexpr char start[] = "owl-world: only a program compiled ahead of time has: ";
    (void)!write(2, start, sizeof(start) - 1);
    (void)!write(2, what, length);
    (void)!write(2, "\n", 1);
    abort();
}
#define NOBODY(what) nobody(what, sizeof(what) - 1)

extern "C" {

// No part of the script engine was taken out.
extern const JSC::RemovableFeatureState Bun__removableFeatureState { };
void Bun__abortForRemovedFeature(uint16_t) { NOBODY("a removed feature"); }
JSC::EncodedJSValue Bun__throwForRemovedFeature(JSC::JSGlobalObject*, uint16_t) { NOBODY("a removed feature"); }
JSC::EncodedJSValue Bun__throwForRemovedFunction(JSC::JSGlobalObject*, uint16_t, WTF::StringImpl*) { NOBODY("a removed function"); }

void Bun__didFinishFirstCollectionOfCompiledProgram() { NOBODY("a collection"); }

// WebAssembly names a module by this sum. The caller has 128 bytes for it.
static_assert(sizeof(WTF::SHA1) <= 128 && alignof(WTF::SHA1) <= 8);
void Bun__initializeSHA1(void* it) { new (it) WTF::SHA1; }
void Bun__updateSHA1(void* it, std::span<const uint8_t> bytes) { static_cast<WTF::SHA1*>(it)->addBytes(bytes); }
void Bun__finishSHA1(void* it, std::array<uint8_t, 20>& sum) { static_cast<WTF::SHA1*>(it)->computeHash(sum); }

/// Bun's allocator has this besides what mimalloc has: a thread is about to wait.
void mi_on_thread_idle() { mi_theap_collect(mi_theap_get_default(), false); }

}
