export const globeVertex = /* glsl */ `
  uniform sampler2D surface;
  varying vec2 vUv;
  varying vec3 vPos;
  void main() {
    vUv = uv;
    vec3 n = normalize(position);
    vPos = n * (100.0 + texture2D(surface, uv).g * 1.5);
    gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
  }`;

export const globeFragment = /* glsl */ `
  // Lines of latitude and longitude every 15 degrees, one pixel wide at any zoom.
  float graticule(vec2 uv, float width) {
    vec2 g = uv * vec2(24.0, 12.0);
    vec2 d = abs(fract(g - 0.5) - 0.5) / max(fwidth(g), vec2(1e-6));
    return 1.0 - smoothstep(0.0, width, min(d.x, d.y));
  }
  uniform sampler2D map;
  uniform sampler2D surface;
  uniform sampler2D visited;
  uniform sampler2D night;
  uniform int mood;
  uniform vec3 light;
  varying vec2 vUv;
  varying vec3 vPos;
  void main() {
    vec3 n = normalize(vPos);
    vec3 view = normalize(cameraPosition - vPos);
    vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n) + 1e-5);
    vec3 north = cross(n, east);
    vec2 px = vec2(1.0 / 2048.0, 1.0 / 1024.0);
    float dx = texture2D(surface, vUv + vec2(px.x, 0.0)).g - texture2D(surface, vUv - vec2(px.x, 0.0)).g;
    float dy = texture2D(surface, vUv + vec2(0.0, px.y)).g - texture2D(surface, vUv - vec2(0.0, px.y)).g;
    float water = texture2D(surface, vUv).r;
    vec3 bumped = normalize(n - (east * dx + north * dy) * 3.0 * (1.0 - water));

    vec3 photo = texture2D(map, vUv).rgb;
    float been = texture2D(visited, vUv).r;
    float lit = smoothstep(-0.5, 1.0, dot(bumped, light));
    float glint = pow(max(dot(bumped, normalize(light + view)), 0.0), 22.0);
    float edge = 1.0 - max(dot(n, view), 0.0);
    float rim = pow(edge, 3.2);
    float grey = dot(photo, vec3(0.3, 0.5, 0.2));
    vec3 colour;
    if (mood == 1) {
      // Moonlit ground with city lights glowing on their own.
      vec3 lamps = max(texture2D(night, vUv).rgb - 0.012, 0.0) * 2.4
        + max(texture2D(night, vUv, 2.5).rgb - 0.014, 0.0) * 3.2;
      colour = photo * vec3(0.07, 0.11, 0.22) * (0.5 + lit) + vec3(0.001, 0.003, 0.010);
      colour += been * (1.0 - water) * vec3(0.030, 0.016, 0.003);
      colour += lamps * vec3(2.6, 1.9, 1.1);
      colour = mix(colour, vec3(0.05, 0.14, 0.40), rim * 0.5);
    } else if (mood == 2) {
      // Ink and parchment.
      vec3 land = mix(vec3(0.34, 0.20, 0.08), vec3(0.80, 0.62, 0.36), smoothstep(0.0, 0.42, grey));
      vec3 sea = mix(vec3(0.46, 0.38, 0.24), vec3(0.62, 0.54, 0.37), smoothstep(0.0, 0.16, grey));
      colour = mix(land, sea, water);
      colour = mix(colour, vec3(0.62, 0.20, 0.07), been * (1.0 - water) * 0.5);
      colour = mix(colour, vec3(0.20, 0.11, 0.04), graticule(vUv, 1.4) * 0.28);
      colour *= 0.62 + 0.5 * lit;
      colour = mix(colour, vec3(0.12, 0.06, 0.02), rim * 0.75);
    } else if (mood == 3) {
      // Dark glass, lit edges.
      colour = mix(vec3(0.030, 0.010, 0.085) + grey * vec3(0.10, 0.03, 0.22), vec3(0.003, 0.003, 0.018), water);
      colour += been * (1.0 - water) * vec3(0.42, 0.015, 0.25);
      colour += graticule(vUv, 1.5) * vec3(0.0, 0.10, 0.16) * (0.35 + 0.65 * water);
      colour *= 0.6 + 0.6 * lit;
      colour += rim * vec3(0.45, 0.03, 0.42);
    } else {
      colour = mix(photo, photo * vec3(1.45, 1.08, 0.62) + vec3(0.045, 0.022, 0.0), been * 0.8);
      colour *= 0.35 + 0.95 * lit;
      colour += water * glint * vec3(0.018, 0.055, 0.10);
      colour = mix(colour, vec3(0.22, 0.50, 0.95), rim * 0.42);
    }
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }`;

/** Glow by how close each line of sight passes to the planet, so it stays even when tilted. */
export const airVertex = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
export const airFragment = /* glsl */ `
  uniform vec3 tint;
  varying vec3 vPos;
  void main() {
    float miss = length(cross(cameraPosition, normalize(vPos - cameraPosition)));
    float h = max(miss - 100.0, 0.0);
    float glow = 0.5 * exp(-h / 1.3) + 0.22 * exp(-h / 6.0);
    glow *= 1.0 - smoothstep(16.0, 24.0, h);
    gl_FragColor = vec4(tint * glow, 1.0);
    #include <colorspace_fragment>
  }`;

/** Border lines ignore depth so mountains cannot swallow them, and hide themselves past the horizon. */
export const borderVertex = /* glsl */ `
  varying float vFacing;
  void main() {
    vFacing = dot(normalize(position), normalize(cameraPosition - position));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
export const borderFragment = /* glsl */ `
  uniform vec3 colour;
  uniform float opacity;
  varying float vFacing;
  void main() {
    float a = opacity * smoothstep(0.02, 0.3, vFacing);
    if (a < 0.01) discard;
    gl_FragColor = vec4(colour, a);
    #include <colorspace_fragment>
  }`;
