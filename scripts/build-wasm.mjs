import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const localPython = resolve('.tools/emsdk/python/3.13.3_64bit/python.exe');
const localCompiler = resolve('.tools/emsdk/upstream/emscripten/em++.py');
const useLocal = !process.env.EMXX && existsSync(localPython) && existsSync(localCompiler);
const compiler = useLocal ? localPython : (process.env.EMXX || 'em++');
mkdirSync('public/wasm', { recursive: true });
const exports = ['reset','resize','spawn','burst','step','count','vertices','limit'].map(x => `'_engine_${x}'`).join(',');
const args = ['src/cpp/engine.cpp', '-std=c++17', '-O3', '--no-entry', '-sMODULARIZE=1',
  '-sEXPORT_ES6=1', '-sENVIRONMENT=web,node', '-sALLOW_MEMORY_GROWTH=0', '-sINITIAL_MEMORY=16777216',
  `-sEXPORTED_FUNCTIONS=[${exports}]`, '-o', 'public/wasm/engine.mjs'];
const env = useLocal ? {...process.env, EMSDK:resolve('.tools/emsdk'),
  EM_CONFIG:resolve('.tools/emsdk/.emscripten')} : process.env;
const result = spawnSync(compiler, useLocal ? ['-E','-X','utf8',localCompiler,...args] : args,
  { stdio:'inherit', env, shell:!useLocal && process.platform==='win32' });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
