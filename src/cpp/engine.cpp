#include <algorithm>
#include <cmath>
#include <cstdint>

// Coordinates are measured in viewport heights, with the origin at bottom left.
namespace {
constexpr int capacity = 24000, stride = 10, queueCapacity = 128;
constexpr float pi = 3.14159265359f;
struct Particle {
    float x, y, vx, vy, ax, ay, age, life, size, r, g, b, drag, fade;
    int kind, payload, palette;
    float tx, ty, startX, startY;
};
struct Pending { float delay, x, y, power; int type, palette; };
Particle particles[capacity];
float vertices[capacity * stride];
Pending pending[queueCapacity];
int count = 0, limit = capacity, queued = 0;
float aspect = 1;
uint32_t rng = 1;
float random01() {
    rng ^= rng << 13; rng ^= rng >> 17; rng ^= rng << 5;
    return (rng >> 8) * (1.0f / 16777216.0f);
}
float signedRandom() { return random01() * 2 - 1; }
struct Color { float r, g, b; };
constexpr Color colors[] = {
    {1.0f, .18f, .12f}, {1.0f, .65f, .22f}, {.20f, .49f, 1.0f},
    {.68f, .27f, 1.0f}, {1.0f, .91f, .71f}
};
Color colorFor(int p) { return colors[std::clamp(p, 0, 4)]; }
Particle* add(float x, float y, float vx, float vy, float life, float size,
              Color c, float drag, float gravity, float fade, int kind = 0) {
    if (count >= limit) return nullptr;
    auto* p = &particles[count++];
    *p = {x, y, vx, vy, 0, -gravity, 0, life, size, c.r, c.g, c.b,
          drag, fade, kind, 0, 0, 0, 0, 0, 0};
    return p;
}
void burst(int type, float x, float y, int palette, float power);
void schedule(int type, float x, float y, int palette, float power, float delay) {
    if (queued < queueCapacity) pending[queued++] = {delay, x, y, power, type, palette};
}
void burst(int type, float x, float y, int palette, float power) {
    power = std::clamp(power, .35f, 1.65f);
    if (type == 5) {
        for (int i = 0; i < 5; ++i)
            schedule(i % 3 == 0 ? 1 : (i % 2 ? 3 : 0),
                std::clamp(x + signedRandom() * .20f, .06f, std::max(.06f, aspect - .06f)),
                std::clamp(y + signedRandom() * .14f, .28f, .91f), (palette + i % 2) % 5,
                power * .83f, i * .20f);
        return;
    }
    Color base = colorFor(type == 2 ? 1 : palette);
    int n = static_cast<int>((type == 1 ? 190 : type == 2 ? 150 : type == 3 ? 120 : 125) * power);
    for (int i = 0; i < n; ++i) {
        float angle = 2 * pi * (i / static_cast<float>(n)) + signedRandom() * .025f;
        float speed, life, drag, gravity, size;
        Color c = base;
        if (type == 3) {
            int ring = i % 2;
            speed = (.20f + .12f * ring) * power;
            if (ring) c = colorFor((palette + 1) % 5);
            life = 1.65f; drag = .50f; gravity = .055f; size = .0042f;
        } else if (type == 2) {
            speed = (.10f + random01() * .25f) * power;
            life = 2.5f + random01() * 1.4f; drag = .58f; gravity = .16f; size = .0035f;
        } else if (type == 1) {
            speed = (.19f + random01() * .23f) * power;
            life = 1.7f + random01() * .9f; drag = .75f; gravity = .105f; size = .0040f;
        } else {
            // Project a spherical distribution onto the screen.
            float z = signedRandom();
            speed = (.23f + random01() * .12f) * std::sqrt(1 - z * z) * power;
            life = 1.25f + random01() * .7f; drag = .85f; gravity = .075f; size = .0048f;
        }
        float vx = std::cos(angle) * speed, vy = std::sin(angle) * speed;
        if (type == 1 && random01() < .16f) c = colorFor(4);
        int kind = type == 1 ? 3 : type == 2 ? 4 : 0;
        add(x, y, vx, vy, life, size * (.75f + random01() * .5f), c, drag, gravity, .7f, kind);
        if (type == 1 && i % 3 == 0)
            add(x, y, vx * .52f, vy * .52f, life * .8f, size * .8f, colorFor(4), drag, gravity, .8f);
    }
    // Small, sparse falling embers are independent of the main shell.
    for (int i = 0; i < static_cast<int>(22 * power); ++i) {
        float a = random01() * 2 * pi, s = random01() * .13f * power;
        add(x, y, std::cos(a) * s, std::sin(a) * s, 2.1f + random01() * 1.2f,
            .0022f, colorFor(1), .65f, .15f, .85f, 1);
    }
}
}

extern "C" {
void engine_reset(uint32_t seed) { count = queued = 0; rng = seed ? seed : 1; }
void engine_resize(float a) { aspect = std::clamp(a, .25f, 5.0f); }
void engine_limit(int n) { limit = std::clamp(n, 500, capacity); }
void engine_burst(int type, float x, float y, int palette, float power) {
    burst(std::clamp(type, 0, 5), x, y, palette, power);
}
void engine_spawn(int type, float x, float y, int palette, float power) {
    type = std::clamp(type, 0, 5);
    // The rocket carries the eventual shell. Its target is fixed at launch.
    float start = std::clamp(x + signedRandom() * .08f, 0.0f, aspect);
    auto* p = add(start, -.035f, 0, 0, .85f + random01() * .28f, .007f,
                  colorFor(1), 0, 0, 0, 2);
    if (!p) return;
    p->payload = type; p->palette = palette; p->tx = x; p->ty = y;
    p->startX = start; p->startY = -.035f; p->fade = power;
}
void engine_step(float dt) {
    dt = std::clamp(dt, 0.0f, .06f);
    if (dt <= 0) return;
    for (int i = 0; i < queued;) {
        pending[i].delay -= dt;
        if (pending[i].delay <= 0) {
            Pending q = pending[i]; pending[i] = pending[--queued];
            burst(q.type, q.x, q.y, q.palette, q.power);
        } else ++i;
    }
    // Newly emitted particles are appended and updated on the next frame.
    int remaining = count;
    for (int i = 0; i < remaining && i < count;) {
        Particle& p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
            Particle dead = p;
            particles[i] = particles[--count]; --remaining;
            if (dead.kind == 2) burst(dead.payload, dead.tx, dead.ty, dead.palette, dead.fade);
            continue;
        }
        if (p.kind == 2) {
            float t = p.age / p.life, oldX = p.x, oldY = p.y;
            p.x = p.startX + (p.tx - p.startX) * t + std::sin(t * pi) * .025f;
            p.y = p.startY + (p.ty - p.startY) * (1 - (1-t)*(1-t));
            p.vx = (p.x - oldX) / dt; p.vy = (p.y - oldY) / dt;
            float x = p.x, y = p.y, vx = p.vx, vy = p.vy;
            add(x, y, vx * .10f + signedRandom() * .025f, vy * .10f,
                .35f + random01() * .3f, .0032f, colorFor(1), 1.1f, .11f, .8f, 1);
        } else {
            float resistance = std::exp(-p.drag * dt);
            p.vx = (p.vx + p.ax * dt) * resistance;
            p.vy = (p.vy + p.ay * dt) * resistance;
            p.x += p.vx * dt; p.y += p.vy * dt;
        }
        ++i;
    }
}
int engine_count() { return count; }
uintptr_t engine_vertices() {
    for (int i = 0; i < count; ++i) {
        const Particle& p = particles[i]; float t = std::clamp(p.age / p.life, 0.0f, 1.0f);
        float alpha = std::pow(1 - t, p.kind == 2 ? 0.1f : p.fade + .35f);
        if (p.kind == 1) alpha *= .65f + .35f * std::sin(p.age * 42 + i * 2.1f);
        if (p.kind == 3 || p.kind == 4)
            alpha *= .86f + .14f * std::sin(p.age * 28 + i * 2.1f);
        float trail = p.kind == 2 ? .14f : p.kind == 1 ? .075f :
                      p.kind == 3 ? .095f : p.kind == 4 ? .14f : .042f;
        float* v = vertices + i * stride;
        v[0] = p.x; v[1] = p.y; v[2] = p.x - p.vx * trail; v[3] = p.y - p.vy * trail;
        v[4] = p.size * (.65f + .35f * (1-t)); v[5] = alpha;
        v[6] = p.r; v[7] = p.g; v[8] = p.b; v[9] = 0;
    }
    return reinterpret_cast<uintptr_t>(vertices);
}
}
