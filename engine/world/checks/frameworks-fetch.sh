#!/bin/bash
# frameworks-fetch.sh DIR: gets the released files of the frameworks at fixed versions. They are only served to the engine, never run here.
set -eu
mkdir -p "$1"; cd "$1"
get() { [ -s "$2" ] || { mkdir -p "$(dirname "$2")"; curl -fsSL --max-time 60 -o "$2" "https://unpkg.com/$1"; }; }
get react@18.3.1/umd/react.production.min.js react18.js
get react-dom@18.3.1/umd/react-dom.production.min.js react-dom18.js
get react@19.0.0/cjs/react.production.js react19.js
get react-dom@19.0.0/cjs/react-dom.production.js react-dom19.js
get react-dom@19.0.0/cjs/react-dom-client.production.js react-dom-client19.js
get scheduler@0.25.0/cjs/scheduler.production.js scheduler.js
get vue@3.5.13/dist/vue.global.prod.js vue.js
get vue@3.5.13/dist/vue.esm-browser.prod.js vue.esm.js
get preact@10.24.3/dist/preact.umd.js preact.js
get preact@10.24.3/hooks/dist/hooks.umd.js preact-hooks.js
get htmx.org@2.0.4/dist/htmx.min.js htmx.js
get alpinejs@3.14.8/dist/cdn.min.js alpine.js
get svelte@4.2.19/compiler.cjs svelte-compiler.js
[ -s lit.js ] || curl -fsSL --max-time 60 -o lit.js https://cdn.jsdelivr.net/gh/lit/dist@3.2.1/core/lit-core.min.js
# Svelte's own code for the browser, module by module.
if [ ! -s svelte.tgz ]; then curl -fsSL --max-time 60 -o svelte.tgz https://registry.npmjs.org/svelte/-/svelte-4.2.19.tgz; mkdir -p svelte; tar -xzf svelte.tgz -C svelte --strip-components 1 package/src; fi
shasum -a 256 *.js svelte.tgz > sums.txt
