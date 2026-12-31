#include <cassert>
#include <cmath>
#include <cstdint>
extern "C" {
void engine_reset(uint32_t);
void engine_resize(float);
void engine_limit(int);
void engine_spawn(int,float,float,int,float);
void engine_burst(int,float,float,int,float);
void engine_step(float);
int engine_count();
uintptr_t engine_vertices();
}
int main() {
  engine_reset(42); engine_resize(1.6f); engine_limit(500);
  for(int type=0;type<6;++type) {
    engine_reset(42); engine_burst(type,.8f,.7f,1,1);
    for(int i=0;i<30;++i) {
      engine_step(1.f/60);
      int n=engine_count(); assert(n>=0 && n<=500);
      auto* v=reinterpret_cast<float*>(engine_vertices());
      for(int j=0;j<n*10;++j) assert(std::isfinite(v[j]));
    }
    for(int i=0;i<400;++i) engine_step(1.f/60);
    assert(engine_count()==0);
    engine_spawn(type,.8f,.7f,2,1);
    for(int i=0;i<100;++i) engine_step(1.f/60);
    assert(engine_count()>0);
  }
}
