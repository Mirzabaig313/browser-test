// The module loader of JavaScriptCore for Linux: what `modules.blood` does on a Mac with Objective-C. JavaScriptCore has no interface in C for
// modules, so this one file is C++. It decides nothing: which module is fetched and what is in it is said by `modules.blood`.
//
// Every function takes and gives numbers and texts. A `World` is a context with what belongs to it, a `Source` a text that was read once.

#include "cmakeconfig.h"

#include <wtf/Platform.h>

#include <JavaScriptCore/JSExportMacros.h>
#include <wtf/FastMalloc.h>
#include <wtf/TZoneMalloc.h>

#include <JavaScriptCore/JSCInlines.h>

#include <JavaScriptCore/APICast.h>
#include <JavaScriptCore/CachedBytecode.h>
#include <JavaScriptCore/Completion.h>
#include <JavaScriptCore/Error.h>
#include <JavaScriptCore/GlobalObjectMethodTable.h>
#include <JavaScriptCore/InitializeThreading.h>
#include <JavaScriptCore/JSCBytecodeCacheVersion.h>
#include <JavaScriptCore/JSContextRef.h>
#include <JavaScriptCore/JSContextRefPrivate.h>
#include <JavaScriptCore/JSTypedArray.h>
#include <JavaScriptCore/JSGlobalObject.h>
#include <JavaScriptCore/JSModuleLoader.h>
#include <JavaScriptCore/JSPromise.h>
#include <JavaScriptCore/JSSourceCode.h>
#include <JavaScriptCore/ObjectConstructor.h>
#include <JavaScriptCore/OpaqueJSString.h>
#include <JavaScriptCore/SourceCode.h>
#include <JavaScriptCore/StrongInlines.h>
#include <JavaScriptCore/TopExceptionScope.h>
#include <JavaScriptCore/VMEntryScope.h>
#include <mimalloc.h>
#include <pthread.h>
#include <time.h>
#include <unistd.h>
#include <unicode/ucal.h>
#include <unicode/uidna.h>
#include <unicode/uloc.h>
#include <wtf/CryptographicallyRandomNumber.h>
#include <wtf/NumberOfCores.h>
#include <wtf/RAMSize.h>
#include <wtf/URL.h>

using namespace JSC;

/// In `modules.blood`: a script needs this module.
extern "C" void owl_world_wanted(uint64_t state, JSStringRef name);

/// Our own JavaScript, which is a part of this program: the text, and what `cook.cpp` compiled from it. Nobody can write to either.
struct Own {
    const uint8_t* text;
    size_t textLength;
    const uint8_t* code;
    size_t codeLength;
    uint64_t sum;
};
constexpr unsigned ownTexts = 4;
extern "C" Own owl_own[ownTexts];

namespace {

struct Waiting {
    WTF::String name;
    Strong<JSPromise> promise;
};
struct World {
    JSGlobalContextRef context;
    uint64_t state;
    World* next;
    WTF::Vector<Waiting> waiting;
};
struct Source {
    SourceCode code;
    WTF::String name;
};

/// The text stays where it is in the program, and so does the compiled code: a function is only taken from there when it is called first.
class OwnProvider final : public SourceProvider {
public:
    static Ref<OwnProvider> create(const Own& own, const WTF::String& address)
    {
        return adoptRef(*new OwnProvider(own, address));
    }
    unsigned hash() const final { return static_cast<unsigned>(m_own.sum); }
    StringView source() const final { return m_text.get(); }
    RefPtr<CachedBytecode> cachedBytecode() const final { return m_code; }
    /// Called when the engine did not take the compiled code and read the text. That is a fault of the build, and is not to be slow without a word.
    void didGenerateUnlinkedCodeBlock(VM&, const SourceCodeKey&, UnlinkedCodeBlock*) const final
    {
        if (!m_code)
            return;
        static constexpr char what[] = "owl-world: our compiled code does not fit this engine\n";
        (void)!write(2, what, sizeof(what) - 1);
        abort();
    }

private:
    OwnProvider(const Own& own, const WTF::String& address)
        : SourceProvider(SourceOrigin { WTF::URL { address } }, WTF::String { address }, WTF::String(), SourceTaintedOrigin::Untainted, WTF::TextPosition(), SourceProviderSourceType::Program)
        , m_own(own)
        , m_text(StringImpl::createWithoutCopying(std::span<const Latin1Character> { reinterpret_cast<const Latin1Character*>(own.text), own.textLength }))
    {
        if (!own.codeLength)
            return;
        m_code = CachedBytecode::create(std::span<uint8_t> { const_cast<uint8_t*>(own.code), own.codeLength }, [](const void*) { }, { });
        m_code->setPayloadIsPersistent();
    }
    const Own& m_own;
    const Ref<StringImpl> m_text;
    RefPtr<CachedBytecode> m_code;
};

// The clock that looks at scripts that run. JavaScriptCore has one, but its timers are kept in a tree (RedBlackTree.h) in which a node that was
// taken out still counts its neighbours; when a neighbour is freed before it, the process is ended. Two timers at a time are enough for that,
// and every worker has one. This one is a list, a thread that sleeps until the next is due, and a sign to the machine that is meant.
// Once it gave the sign it waits until that machine asks again, so a page at rest wakes nobody.
struct Watched {
    VM* vm;
    double due; // 0: it was given the sign and did not ask again.
    JSShouldTerminateCallback ask;
    void* data;
    Watched* next;
};
pthread_mutex_t clockLock = PTHREAD_MUTEX_INITIALIZER;
pthread_cond_t clockWake;
Watched* watched;
double clockNext; // When the thread wakes next. 0: when it is called.
bool clockRuns;

double seconds()
{
    timespec now;
    clock_gettime(CLOCK_MONOTONIC, &now);
    return now.tv_sec + now.tv_nsec / 1e9;
}

void* clockThread(void*)
{
    pthread_mutex_lock(&clockLock);
    while (true) {
        double now = seconds();
        clockNext = 0;
        for (Watched* w = watched; w; w = w->next) {
            if (!w->due)
                continue;
            if (w->due <= now) {
                w->due = 0;
                // The machine cannot end meanwhile: it is taken from the list first, with the same lock.
                w->vm->notifyNeedShellTimeoutCheck();
            } else if (!clockNext || w->due < clockNext)
                clockNext = w->due;
        }
        if (clockNext) {
            timespec until;
            until.tv_sec = static_cast<time_t>(clockNext);
            until.tv_nsec = static_cast<long>((clockNext - until.tv_sec) * 1e9);
            pthread_cond_timedwait(&clockWake, &clockLock, &until);
        } else
            pthread_cond_wait(&clockWake, &clockLock);
    }
    return nullptr;
}

/// In the thread of the machine, between two steps of a script.
void clockAsks(VM& vm)
{
    JSShouldTerminateCallback ask = nullptr;
    void* data = nullptr;
    pthread_mutex_lock(&clockLock);
    for (Watched* w = watched; w; w = w->next) {
        if (w->vm == &vm) {
            ask = w->ask;
            data = w->data;
        }
    }
    pthread_mutex_unlock(&clockLock);
    if (ask && vm.entryScope && ask(toRef(vm.entryScope->globalObject()), data))
        vm.notifyNeedTermination();
}

void clockForgets(VM* vm)
{
    pthread_mutex_lock(&clockLock);
    for (Watched** at = &watched; *at; at = &(*at)->next) {
        if ((*at)->vm == vm) {
            Watched* gone = *at;
            *at = gone->next;
            delete gone;
            break;
        }
    }
    pthread_mutex_unlock(&clockLock);
}

// A world never leaves its thread.
thread_local World* worlds;

World* worldOf(JSGlobalObject* global)
{
    for (World* w = worlds; w; w = w->next) {
        if (toJS(w->context) == global)
            return w;
    }
    return nullptr;
}

WTF::String textOf(const uint8_t* at, size_t length)
{
    std::span<const uint8_t> bytes { at, length };
    if (WTF::charactersAreAllASCII(bytes))
        return WTF::String(std::span<const Latin1Character> { reinterpret_cast<const Latin1Character*>(at), length });
    return WTF::String::fromUTF8ReplacingInvalidSequences(std::span<const char8_t> { reinterpret_cast<const char8_t*>(at), length });
}

JSPromise* resolveNothing(JSGlobalObject* global)
{
    return JSPromise::create(global->vm(), global->promiseStructure());
}

// `import(name)` in a script.
JSPromise* importFrom(JSGlobalObject* global, JSModuleLoader*, JSString* name, RefPtr<ScriptFetchParameters> parameters, const SourceOrigin& origin, ModulePhase phase)
{
    VM& vm = global->vm();
    auto scope = DECLARE_THROW_SCOPE(vm);
    WTF::String text = name->value(global);
    RETURN_IF_EXCEPTION(scope, resolveNothing(global)->rejectWithCaughtException(vm, scope));
    Identifier from;
    if (!origin.string().isNull())
        from = Identifier::fromString(vm, origin.string());
    JSPromise* promise = importModule(global, Identifier::fromString(vm, text), from, WTF::move(parameters), nullptr, phase);
    RETURN_IF_EXCEPTION(scope, resolveNothing(global)->rejectWithCaughtException(vm, scope));
    return promise;
}

// The whole address of a module. Names from an import map are replaced before, see `modules.blood`.
Identifier wholeName(JSGlobalObject* global, JSModuleLoader*, JSValue name, JSValue from, RefPtr<ScriptFetcher>, bool)
{
    VM& vm = global->vm();
    auto scope = DECLARE_THROW_SCOPE(vm);
    WTF::String text = name.toWTFString(global);
    RETURN_IF_EXCEPTION(scope, { });
    WTF::URL url { text };
    if (!url.isValid() && (text.startsWith('/') || text.startsWith("./"_s) || text.startsWith("../"_s)) && from.isString()) {
        WTF::String base = from.toWTFString(global);
        RETURN_IF_EXCEPTION(scope, { });
        url = WTF::URL { WTF::URL { base }, text };
    }
    if (url.isValid())
        return Identifier::fromString(vm, url.string());
    throwException(global, scope, createError(global, makeString("the name of a module cannot be read: "_s, text)));
    return { };
}

JSPromise* fetchModule(JSGlobalObject* global, JSModuleLoader*, JSValue key, const WTF::String&, RefPtr<ScriptFetchParameters>, RefPtr<ScriptFetcher>)
{
    VM& vm = global->vm();
    auto scope = DECLARE_THROW_SCOPE(vm);
    JSPromise* promise = resolveNothing(global);
    WTF::String name = key.toWTFString(global);
    RETURN_IF_EXCEPTION(scope, promise->rejectWithCaughtException(vm, scope));
    scope.release();
    World* world = worldOf(global);
    if (!world || !world->state) {
        promise->reject(vm, createError(global, "this world is over"_s));
        return promise;
    }
    // First this, then the question: the answer may come at once.
    world->waiting.append(Waiting { name, Strong<JSPromise> { vm, promise } });
    JSStringRef text = OpaqueJSString::tryCreate(name).leakRef();
    owl_world_wanted(world->state, text);
    JSStringRelease(text);
    return promise;
}

JSObject* metaOf(JSGlobalObject* global, JSModuleLoader*, JSValue key, JSModuleRecord*, RefPtr<ScriptFetcher>)
{
    VM& vm = global->vm();
    JSObject* meta = constructEmptyObject(vm, global->nullPrototypeObjectStructure());
    meta->putDirect(vm, Identifier::fromString(vm, "url"_s), key);
    return meta;
}

void sayNothing(JSGlobalObject*, Exception*) { }

class OwlGlobal final : public JSGlobalObject {
public:
    using Base = JSGlobalObject;
    static constexpr DestructionMode needsDestruction = NeedsDestruction;
    template<typename CellType, SubspaceAccess mode> static GCClient::IsoSubspace* subspaceFor(VM& vm) { return vm.apiGlobalObjectSpace<mode>(); }
    DECLARE_INFO;

    static OwlGlobal* create(VM& vm)
    {
        Structure* structure = Structure::create(vm, nullptr, jsNull(), TypeInfo(GlobalObjectType, StructureFlags), info());
        auto* global = new (NotNull, allocateCell<OwlGlobal>(vm)) OwlGlobal(vm, structure);
        global->finishCreation(vm);
        return global;
    }

private:
    OwlGlobal(VM& vm, Structure* structure)
        : Base(vm, structure, table())
    {
    }
    static const GlobalObjectMethodTable* table()
    {
        static constexpr GlobalObjectMethodTable all = {
            .supportsRichSourceInfo = &supportsRichSourceInfo,
            .shouldInterruptScript = &shouldInterruptScript,
            .javaScriptRuntimeFlags = &javaScriptRuntimeFlags,
            .shouldInterruptScriptBeforeTimeout = &shouldInterruptScriptBeforeTimeout,
            .moduleTypeIsAllowed = nullptr,
            .moduleLoaderImportModule = &importFrom,
            .moduleLoaderResolve = &wholeName,
            .moduleLoaderFetch = &fetchModule,
            .moduleLoaderCreateImportMetaProperties = &metaOf,
            .moduleLoaderEvaluate = nullptr,
            .promiseRejectionTracker = &promiseRejectionTracker,
            .reportUncaughtExceptionAtEventLoop = &sayNothing,
            .currentScriptExecutionOwner = &currentScriptExecutionOwner,
            .scriptExecutionStatus = &scriptExecutionStatus,
            .reportViolationForUnsafeEval = [](JSGlobalObject*, const WTF::String&) { },
            .defaultLanguage = nullptr,
            .compileStreaming = nullptr,
            .instantiateStreaming = nullptr,
            .deriveShadowRealmGlobalObject = &deriveShadowRealmGlobalObject,
            .codeForEval = &codeForEval,
            .canCompileStrings = &canCompileStrings,
            .trustedScriptStructure = &trustedScriptStructure,
            .requireBuiltinModule = nullptr,
            .nativeBinding = nullptr,
        };
        return &all;
    }
};
// The space for these is made for the class of JavaScriptCore itself, so this one may not be larger.
static_assert(sizeof(OwlGlobal) == sizeof(JSGlobalObject));

const ClassInfo OwlGlobal::s_info = { "GlobalObject"_s, &Base::s_info, nullptr, nullptr, CREATE_METHOD_TABLE(OwlGlobal) };

} // namespace

extern "C" {

/// All that JavaScriptCore and ICU read from files or ask the system once. After this the process is closed in.
void owl_script_start()
{
    // What is free goes back to the system at once: 4 MB less for an empty page, and no time lost.
    mi_option_set(mi_option_purge_delay, 0);
    JSC::initialize();
    // Compiled code fits only the engine that made it. Both are of the one version that build.sh names, and this is the start of its sum.
    dangerouslyOverrideJSCBytecodeCacheVersion(OWL_ENGINE);
    g_jscConfig.shellTimeoutCheckCallback = clockAsks;
    pthread_condattr_t steady;
    pthread_condattr_init(&steady);
    pthread_condattr_setclock(&steady, CLOCK_MONOTONIC);
    pthread_cond_init(&clockWake, &steady);
    WTF::ramSize();
    WTF::numberOfProcessorCores();
    WTF::cryptographicallyRandomNumber<uint32_t>();
    UErrorCode code = U_ZERO_ERROR;
    char16_t zone[128];
    ucal_getDefaultTimeZone(zone, 128, &code);
    uloc_getDefault();
}

/// `beside`: 0, or a world in whose machine the new one is made.
World* owl_script_context(World* beside)
{
    JSContextGroupRef group = beside ? JSContextGetGroup(beside->context) : JSContextGroupCreate();
    World* world = nullptr;
    {
        VM& vm = *toJS(group);
        JSLockHolder lock(vm);
        JSGlobalContextRef context = JSGlobalContextRetain(toGlobalRef(OwlGlobal::create(vm)));
        world = new World { context, 0, worlds, { } };
        worlds = world;
    }
    // The context holds its machine.
    if (!beside)
        JSContextGroupRelease(group);
    return world;
}
JSGlobalContextRef owl_script_context_of(World* world) { return world->context; }
void owl_script_listen(World* world, uint64_t state) { world->state = state; }

void owl_script_release(World* world)
{
    if (!world)
        return;
    for (World** at = &worlds; *at; at = &(*at)->next) {
        if (*at == world) {
            *at = world->next;
            break;
        }
    }
    JSGlobalContextRef context = world->context;
    // With the last context its machine ends too, and that needs the lock, which outlives it.
    RefPtr<JSLock> lock = &toJS(context)->vm().apiLock();
    lock->lock();
    VM* vm = &toJS(context)->vm();
    delete world;
    bool last = true;
    for (World* w = worlds; w; w = w->next)
        last = last && &toJS(w->context)->vm() != vm;
    if (last)
        clockForgets(vm);
    JSGlobalContextRelease(context);
    lock->unlock();
}

/// `module`: 1 a module, 0 a script. 0: the address cannot be read.
Source* owl_script_read(const uint8_t* at, size_t length, const uint8_t* name, size_t nameLength, uint32_t module)
{
    WTF::String address = textOf(name, nameLength);
    WTF::URL url { address };
    if (!url.isValid())
        return nullptr;
    return new Source { makeSource(textOf(at, length), SourceOrigin { url }, SourceTaintedOrigin::Untainted, WTF::String { address }, WTF::TextPosition(), module ? SourceProviderSourceType::Module : SourceProviderSourceType::Program), address };
}
void owl_script_drop(Source* source) { delete source; }

/// Our own code: 0 the world of a page, 1 what the process has that draws, 2 the world of a worker.
Source* owl_script_own(uint32_t which)
{
    RELEASE_ASSERT(which < ownTexts);
    static constexpr ASCIILiteral names[ownTexts] = { "owl:world.js"_s, "owl:world.js"_s, "owl:worker.js"_s, "owl:stage.js"_s };
    WTF::String address = names[which];
    return new Source { SourceCode { Ref<SourceProvider> { OwnProvider::create(owl_own[which], address) } }, address };
}

/// What a script gives, or 0 when it throws.
JSValueRef owl_script_evaluate(World* world, Source* source)
{
    JSGlobalObject* global = toJS(world->context);
    JSLockHolder lock(global->vm());
    NakedPtr<Exception> thrown;
    JSValue value = evaluate(global, source->code, JSValue(), thrown);
    return thrown ? nullptr : toRef(global, value);
}

/// Runs the module of this name. Gives its promise.
JSValueRef owl_script_run(World* world, const uint8_t* name, size_t length)
{
    JSGlobalObject* global = toJS(world->context);
    VM& vm = global->vm();
    JSLockHolder lock(vm);
    auto scope = DECLARE_TOP_EXCEPTION_SCOPE(vm);
    JSPromise* promise = importModule(global, Identifier::fromString(vm, textOf(name, length)), Identifier(), nullptr, nullptr);
    if (scope.exception()) [[unlikely]] {
        JSValue why = scope.exception()->value();
        scope.clearException();
        promise = resolveNothing(global);
        promise->reject(vm, why);
    }
    return toRef(global, JSValue(promise));
}

/// Gives a module to all who wait for it, or says why there is none. Tells how many waited.
uint64_t owl_script_give(World* world, const uint8_t* name, size_t length, Source* source, const uint8_t* why, size_t whyLength)
{
    JSGlobalObject* global = toJS(world->context);
    VM& vm = global->vm();
    JSLockHolder lock(vm);
    WTF::String mine = textOf(name, length);
    // What is told here may ask for more modules, so those who wait are taken out before.
    WTF::Vector<Waiting> now, later;
    for (auto& one : world->waiting)
        (one.name == mine ? now : later).append(WTF::move(one));
    world->waiting = WTF::move(later);
    for (auto& one : now) {
        if (source)
            one.promise->resolve(global, vm, JSSourceCode::create(vm, SourceCode { source->code }));
        else
            one.promise->reject(vm, createError(global, textOf(why, whyLength)));
    }
    return now.size();
}

/// A text with one byte for each letter, as it is.
JSStringRef owl_script_narrow(const uint8_t* at, size_t length)
{
    return OpaqueJSString::tryCreate(WTF::String(std::span<const Latin1Character> { reinterpret_cast<const Latin1Character*>(at), length })).leakRef();
}

// These functions of the interface in C take no lock in this JavaScriptCore, and without it a collection can come where the engine does not expect one.

/// An ArrayBuffer of bytes that came from `malloc`. They are freed with it.
JSValueRef owl_script_buffer(JSContextRef context, uint64_t at, size_t length)
{
    JSLockHolder lock(toJS(context)->vm());
    return JSObjectMakeArrayBufferWithBytesNoCopy(context, reinterpret_cast<void*>(at), length, [](void* bytes, void*) { free(bytes); }, nullptr, nullptr);
}
/// A view of memory that stays.
JSValueRef owl_script_view(JSContextRef context, int32_t kind, uint64_t at, size_t length)
{
    JSLockHolder lock(toJS(context)->vm());
    return JSObjectMakeTypedArrayWithBytesNoCopy(context, static_cast<JSTypedArrayType>(kind), reinterpret_cast<void*>(at), length, [](void*, void*) { }, nullptr, nullptr);
}
/// `ask` is called once while a script runs, `after` seconds from now or sooner when that was asked before. `true` ends the script.
void owl_script_limit(JSContextGroupRef group, double after, JSShouldTerminateCallback ask, uint64_t data)
{
    VM& vm = *toJS(group);
    {
        JSLockHolder lock(vm);
        vm.ensureTerminationException();
    }
    double due = seconds() + after;
    pthread_mutex_lock(&clockLock);
    Watched* w = watched;
    while (w && w->vm != &vm)
        w = w->next;
    if (!w)
        w = watched = new Watched { &vm, 0, ask, nullptr, watched };
    w->ask = ask;
    w->data = reinterpret_cast<void*>(data);
    if (!w->due || due < w->due)
        w->due = due;
    if (!clockRuns) {
        pthread_attr_t small;
        pthread_attr_init(&small);
        pthread_attr_setstacksize(&small, 256 * 1024);
        pthread_attr_setdetachstate(&small, PTHREAD_CREATE_DETACHED);
        pthread_t thread;
        // Without it a script could run for ever, so then there is no page.
        RELEASE_ASSERT(!pthread_create(&thread, &small, clockThread, nullptr));
        clockRuns = true;
    } else if (!clockNext || w->due < clockNext)
        pthread_cond_signal(&clockWake);
    pthread_mutex_unlock(&clockLock);
}
/// So many bytes came that belong to objects of scripts, but lie outside of the engine's memory.
void owl_script_more(JSContextRef context, uint64_t bytes)
{
    VM& vm = toJS(context)->vm();
    JSLockHolder lock(vm);
    vm.heap.deprecatedReportExtraMemory(bytes);
}
void owl_script_collect(JSContextRef context)
{
    VM& vm = toJS(context)->vm();
    JSLockHolder lock(vm);
    vm.heap.collectNow(Sync, CollectionScope::Full);
}
/// Members of a class can be listed by scripts when they are those of a web interface. What `expose` in base.js does with a call for each one.
/// `maker`: this is the class itself, not what its objects share.
void owl_script_show(JSContextRef context, JSObjectRef it, uint32_t maker)
{
    JSObject* object = toJS(it);
    VM& vm = toJS(context)->vm();
    JSLockHolder lock(vm);
    WTF::Vector<RefPtr<UniquedStringImpl>, 64> names;
    object->structure()->forEachProperty(vm, [&](const auto& entry) {
        UniquedStringImpl* name = entry.key();
        unsigned is = entry.attributes();
        if ((is & PropertyAttribute::DontEnum) && !(is & PropertyAttribute::DontDelete) && !name->isSymbol() && !WTF::StringView(name).startsWith("o$"_s)
            && !(maker ? name == vm.propertyNames->length || name == vm.propertyNames->name || name == vm.propertyNames->prototype : name == vm.propertyNames->constructor))
            names.append(name);
        return true;
    });
    for (auto& name : names) {
        unsigned is = 0;
        PropertyName member { name.get() };
        if (object->structure()->get(vm, member, is) == invalidOffset)
            continue;
        object->setStructure(vm, Structure::attributeChangeTransition(vm, object->structure(), member, is & ~PropertyAttribute::DontEnum));
        if (object->mayBePrototype())
            vm.invalidateStructureChainIntegrity(VM::StructureChainIntegrityEvent::Change, object, name.get());
    }
}
void owl_script_forget(JSContextRef context)
{
    VM& vm = toJS(context)->vm();
    JSLockHolder lock(vm);
    vm.finalizeSynchronousJSExecution();
}
void owl_script_heard(JSGlobalContextRef context, JSObjectRef function)
{
    JSLockHolder lock(toJS(context)->vm());
    JSValueRef wrong = nullptr;
    JSGlobalContextSetUnhandledRejectionCallback(context, function, &wrong);
}

// The names of ICU without its version, as they are on a Mac.
#undef uidna_openUTS46
#undef uidna_nameToASCII_UTF8
#undef uidna_close
UIDNA* uidna_openUTS46(uint32_t options, UErrorCode* code) { return U_ICU_ENTRY_POINT_RENAME(uidna_openUTS46)(options, code); }
int32_t uidna_nameToASCII_UTF8(const UIDNA* names, const char* name, int32_t length, char* to, int32_t room, UIDNAInfo* info, UErrorCode* code)
{
    return U_ICU_ENTRY_POINT_RENAME(uidna_nameToASCII_UTF8)(names, name, length, to, room, info, code);
}
void uidna_close(UIDNA* names) { U_ICU_ENTRY_POINT_RENAME(uidna_close)(names); }

} // extern "C"
