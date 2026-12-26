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
  uniform sampler2D map;
  uniform sampler2D surface;
  uniform sampler2D visited;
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

    vec3 colour = texture2D(map, vUv).rgb;
    colour = mix(colour, colour * vec3(1.45, 1.08, 0.62) + vec3(0.045, 0.022, 0.0), texture2D(visited, vUv).r * 0.8);
    float lit = smoothstep(-0.5, 1.0, dot(bumped, light));
    colour *= 0.35 + 0.95 * lit;
    float glint = pow(max(dot(bumped, normalize(light + view)), 0.0), 22.0);
    colour += water * glint * vec3(0.018, 0.055, 0.10);
    float rim = pow(1.0 - max(dot(n, view), 0.0), 3.2);
    colour = mix(colour, vec3(0.22, 0.50, 0.95), rim * 0.42);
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
  varying vec3 vPos;
  void main() {
    float miss = length(cross(cameraPosition, normalize(vPos - cameraPosition)));
    float h = max(miss - 100.0, 0.0);
    float glow = 0.5 * exp(-h / 1.3) + 0.22 * exp(-h / 6.0);
    glow *= 1.0 - smoothstep(16.0, 24.0, h);
    gl_FragColor = vec4(vec3(0.30, 0.58, 1.0) * glow, 1.0);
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
