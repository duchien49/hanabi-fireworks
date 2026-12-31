cmake_minimum_required(VERSION 3.20)
project(hanabi LANGUAGES CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(EMSCRIPTEN)
  add_executable(engine src/cpp/engine.cpp)
  set_target_properties(engine PROPERTIES SUFFIX ".mjs" RUNTIME_OUTPUT_DIRECTORY "${CMAKE_SOURCE_DIR}/public/wasm")
  target_compile_options(engine PRIVATE -O3)
  target_link_options(engine PRIVATE -O3 --no-entry
    "-sMODULARIZE=1" "-sEXPORT_ES6=1" "-sENVIRONMENT=web,node"
    "-sALLOW_MEMORY_GROWTH=0" "-sINITIAL_MEMORY=16777216"
    "-sEXPORTED_FUNCTIONS=['_engine_reset','_engine_resize','_engine_spawn','_engine_burst','_engine_step','_engine_count','_engine_vertices','_engine_limit']")
else()
  add_executable(engine_test src/cpp/engine.cpp tests/engine_test.cpp)
  enable_testing()
  add_test(NAME engine_test COMMAND engine_test)
endif()
