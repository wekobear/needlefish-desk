// The desk from models/desk.glb, with the light that Blender baked for it.
//
// blender/bake.py wrote six light layers per atlas (desk, decor, room): the window and the
// screens, each of the four lamps, and the base again with the blinds shut. A baked material
// reads all six maps and blends them by weight, so a lamp switches or dims and the blinds close
// with no light in the scene at all. A part that moves after the bake takes the same layers
// from a probe instead. Reflections are a panorama of the room (blender/stills.py), faded down
// with the lamps.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export const LAYERS = ["base", "screenbar", "nightlight", "floor", "shelf", "closed"];
export const LAYER = {};                        // a layer's index, by name
LAYERS.forEach((name, i) => { LAYER[name] = i; });
// lamps come on at half: full is too bright for a first look at the desk
export const DIMMER_START = 0.5;

// Where the light of each layer comes from, in the page's coordinates. A bake has no direction;
// this is the direction given to the light a probe saw (for the parts that move after baking).
export const LIGHT_AT = {
  base: [-0.85, 1.4, 0.77],
  screenbar: [-0.05, 1.252, -0.256],
  nightlight: [-0.608, 0.86, -0.334],
  floor: [0.458, 1.43, -0.117],
  shelf: [-0.49, 1.575, -0.345],
  closed: [-0.85, 1.4, 0.77],
};

const ATLAS_NAMES = ["desk", "decor", "room"];
const DIMMED = [LAYER.screenbar, LAYER.nightlight, LAYER.floor, LAYER.shelf];   // the lamps: they follow the dimmer
const COUNT = LAYERS.length;

const GAMMA = 2.2;                 // each map is stored with this encoding, to spend its 256 steps well
const LUMA = [0.2126, 0.7152, 0.0722];
const SCREEN_SHEEN = 0.25, SCREEN_ROUGHNESS = 0.2;   // a display is glossy glass, but anti-glare
const LIGHT_EASE = 6;              // per second: how fast a weight follows its switch
const PROBE_GAIN = Math.PI * 1.25, PROBE_FLAT = 0.62, PROBE_FACING = 0.38;
const FUR_BOOST = 1.5, FUR_TILES = 6, FUR_DEPTH = 0.55;

// ---- the shader patches -------------------------------------------------------

// Both patches add their light where three.js adds its indirect light, and both declare these:
// the weights (every material shares them), the level of the environment, and the measure of
// how much of a part's light is switched on.
const SHARED_PARS = `
uniform float layerMix[${COUNT}];
uniform float envGain;
const vec3 LUMA = vec3( ${LUMA.join(", ")} );
float switchedOn( vec3 part, vec3 whole ) {
  return clamp( dot( part, LUMA ) / max( dot( whole, LUMA ), 1e-4 ), 0.0, 1.0 );
}`;

// the stock lines that read the environment's reflections
const RADIANCE = /((?:iblRadiance = |clearcoatRadiance \+= )getIBLRadiance\(.*\));/;
const ENV_DIFFUSE = "iblIrradiance += getIBLIrradiance";
const LIGHT_MAP = /vec4 lightMapTexel = .*;\n[ \t]*vec3 lightMapIrradiance = .*;/;

/** three.js's `lights_fragment_maps` as this page needs it: the environment brings no diffuse
 *  light (the bake or the probe brings it) and its reflections are scaled by how much light is
 *  on and by envGain. With `toBake`, three.js's own light-map line hands over to the bake. */
function indirectChunk(toBake) {
  const stock = THREE.ShaderChunk.lights_fragment_maps.split("\n")
    .filter((line) => !line.includes(ENV_DIFFUSE))
    .map((line) => line.replace(RADIANCE, "$1 * onShare * envGain;"))
    .join("\n");
  if (!toBake) return stock;
  return stock.replace(LIGHT_MAP, "vec3 lightMapIrradiance = bakedIrradiance;");
}

/** `glsl` with each line of `swaps` ([from, to]) replaced by its patch */
const withPatches = (glsl, swaps) => swaps.reduce((text, [from, to]) => text.replace(from, () => to), glsl);

// A baked material. A map holds the light that lands on white, matte skin, over pi: the bake
// leaves the surface's own colour out, and the manifest's gain undoes the normalisation that
// let the map fit in 8 bits. three.js divides a light map by pi once more, so the sum is
// brought back to full irradiance with a factor of pi and stands in the same light as a probe.
const BAKED_PARS = `
uniform sampler2D ${LAYERS.map((_, i) => `bake${i}`).join(", ")};
uniform float bakeGain[${COUNT}];
${SHARED_PARS}
vec3 bakeLayer( sampler2D image, int layer ) {
  return pow( texture2D( image, vLightMapUv ).rgb, vec3( ${GAMMA} ) ) * bakeGain[ layer ];
}`;

const BAKED_MAPS = [
  ...LAYERS.map((_, i) => `vec3 light${i} = bakeLayer( bake${i}, ${i} );`),
  `vec3 mixedLight = ${LAYERS.map((_, i) => `light${i} * layerMix[ ${i} ]`).join(" + ")};`,
  "vec3 bakedIrradiance = mixedLight * PI;",
  `float onShare = switchedOn( mixedLight, ${LAYERS.map((_, i) => `light${i}`).join(" + ")} );`,
].join("\n") + "\n" + indirectChunk(true);

// A part that moves after baking has no map of its own. It is lit by what a probe saw at its
// place: a white dome, baked once per layer, which gives one irradiance to all of its faces.
// A face gets a direction anyway: PROBE_FACING more of the light when it looks towards it.
const PROBE_PARS = `
uniform vec3 probeTint[${COUNT}];
uniform vec3 probeToward[${COUNT}];
${SHARED_PARS}`;

const PROBE_MAPS = `
#if defined( RE_IndirectDiffuse )
  vec3 probeMixed = vec3( 0.0 ), probeAll = vec3( 0.0 );
  for ( int layer = 0; layer < ${COUNT}; layer ++ ) {
    vec3 towards = normalize( ( viewMatrix * vec4( probeToward[ layer ], 0.0 ) ).xyz );
    vec3 onFace = probeTint[ layer ] * ( ${PROBE_FLAT} + ${PROBE_FACING} * max( dot( geometryNormal, towards ), 0.0 ) );
    probeMixed += onFace * layerMix[ layer ];
    probeAll += onFace;
  }
  irradiance += probeMixed;
  float onShare = switchedOn( probeMixed, probeAll );
#endif
${indirectChunk(false)}`;

// ---- the materials ------------------------------------------------------------

/** a material's own copy that adds the six maps of an atlas; `gain` is more of the same light,
 *  for a thing that sits in the shade */
function bakedMaterial(source, atlas, gain, state) {
  const material = source.clone();
  material.lightMap = atlas.maps[0];     // any map would do: it makes three.js pass UV set 1 as vLightMapUv
  material.onBeforeCompile = (shader) => {
    atlas.maps.forEach((map, i) => { shader.uniforms[`bake${i}`] = { value: map }; });
    shader.uniforms.bakeGain = { value: atlas.gain.map((scale) => scale * gain) };
    shader.uniforms.layerMix = state.mix;
    shader.uniforms.envGain = state.envGain;
    shader.fragmentShader = withPatches(shader.fragmentShader, [
      ["#include <lightmap_pars_fragment>", `#include <lightmap_pars_fragment>\n${BAKED_PARS}`],
      ["#include <lights_fragment_maps>", BAKED_MAPS],
    ]);
  };
  material.customProgramCacheKey = () => "scene-baked";
  return material;
}

/** a material's own copy for a part that moves after baking, lit by what a probe saw at the
 *  part's place (`origin`): one irradiance per layer, aimed at the layer's light */
function probedMaterial(source, probe, origin, state) {
  const material = source.clone();
  // the probe is a dome: its mean light, times pi, is a little under what an upward face receives
  const tint = probe.map((rgb) => new THREE.Vector3().fromArray(rgb).multiplyScalar(PROBE_GAIN));
  const toward = LAYERS.map((name) => new THREE.Vector3().fromArray(LIGHT_AT[name]).sub(origin).normalize());
  material.onBeforeCompile = (shader) => {
    shader.uniforms.probeTint = { value: tint };
    shader.uniforms.probeToward = { value: toward };
    shader.uniforms.layerMix = state.mix;
    shader.uniforms.envGain = state.envGain;
    shader.fragmentShader = withPatches(shader.fragmentShader, [
      ["#include <common>", `#include <common>\n${PROBE_PARS}`],
      ["#include <lights_fragment_maps>", PROBE_MAPS],
    ]);
  };
  material.customProgramCacheKey = () => "scene-probe";
  return material;
}

/** a display is black glass that emits its picture; its reflection is the environment at a
 *  strength of the display's own, so that it follows the lamps (lighting.update) */
function screenMaterial(source, environment) {
  const material = source.clone();
  material.map = null;
  material.color.set(0x000000);
  material.clearcoat = 0;                   // the coat doubled the glare at grazing angles
  material.roughness = Math.max(material.roughness, SCREEN_ROUGHNESS);
  material.envMap = environment;
  material.envMapIntensity = SCREEN_SHEEN;
  return material;
}

/** Blender's custom properties stay on the node. A node with several materials is loaded as a
 *  parent with a child mesh per material ("<node>_<n>"), and only the parent carries them. */
function customProperties(mesh) {
  const own = mesh.userData;
  return "lm" in own || own.probe || own.glow ? own : (mesh.parent?.userData ?? {});
}

// ---- loading ------------------------------------------------------------------

// Big images decode off the main thread: loaded as plain images, the 2048 px maps upload one
// at a time and the page stutters. They are data, not pictures: no colour management, no flip.
const RAW_BITMAP = { imageOrientation: "none", premultiplyAlpha: "none", colorSpaceConversion: "none" };
const asTexture = (bitmap) => new THREE.Texture(bitmap);
const decodeBitmap = (url) => new THREE.ImageBitmapLoader().setOptions(RAW_BITMAP).loadAsync(url).then(asTexture);

/** the scene file is Meshopt-compressed (blender/dlib.py, export_glb) */
const loadModel = (file, onGlb) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  .loadAsync(file, (e) => { if (e.total) onGlb?.(e.loaded / e.total); });

/** the six maps of each atlas as plain linear data, each with the gain the manifest gives it */
async function loadBakes(url, set, counted) {
  const manifest = await (await fetch(url("models/lightmaps/manifest.json"))).json();
  const bakes = {};
  for (const atlas of ATLAS_NAMES) {
    const mapName = (layer) => `LM_${atlas}__${layer}`;
    const file = (layer) => url(`models/lightmaps/${set}/${mapName(layer)}.webp`);
    const maps = await Promise.all(LAYERS.map((layer) => counted(decodeBitmap(file(layer)))));
    for (const map of maps) {
      map.flipY = false;                   // stored as written: no flip on upload
      map.colorSpace = THREE.NoColorSpace;
      map.channel = 1;                     // UV set 1: the atlas
      // no mipmaps: a thin chart would blur into its neighbours at small levels, and baked
      // light is smooth enough for plain linear filtering
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      map.needsUpdate = true;
    }
    bakes[atlas] = { maps, gain: LAYERS.map((layer) => manifest.maps[mapName(layer)] ?? 1) };
  }
  return bakes;
}

/** reflections without the panorama: a dark sheet with four soft lights about where the room's are */
function standInReflections() {
  const sheet = document.createElement("canvas");
  sheet.width = 256;
  sheet.height = 128;
  const g = sheet.getContext("2d");
  g.fillStyle = "#0b0806";
  g.fillRect(0, 0, 256, 128);
  const blobs = [                        // x, y, radius, colour, on the 256 × 128 sheet
    [170, 34, 46, "rgba(255,214,150,1)"],       // the amber dome
    [150, 70, 60, "rgba(255,236,200,0.5)"],     // the screen bar
    [52, 66, 40, "rgba(210,225,255,0.7)"],      // the window
    [100, 84, 20, "rgba(255,220,170,0.6)"],     // the mushroom lamp
  ];
  for (const [x, y, r, tint] of blobs) {
    const bloom = g.createRadialGradient(x, y, 0, x, y, r);
    bloom.addColorStop(0, tint);
    bloom.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = bloom;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const standIn = new THREE.CanvasTexture(sheet);
  standIn.mapping = THREE.EquirectangularReflectionMapping;
  standIn.colorSpace = THREE.SRGBColorSpace;
  return standIn;
}

async function loadReflections(url, counted) {
  try {
    return await counted(new HDRLoader().loadAsync(url("models/env/room.hdr")));
  } catch (e) {
    console.warn("[scene] the room panorama did not load: reflections use a stand-in", e);
    return standInReflections();
  }
}

// ---- the scene ----------------------------------------------------------------

/**
 * renderer   the page's renderer: it filters the panorama and says how sharp a texture may be
 * mobile     phones load the small maps and the small scene
 * version    a build stamp, so a new page never meets a cached old scene
 * counted    (promise) => promise; it counts one more file for the progress bar
 * onGlb      (fraction) => void; how much of the scene file has arrived
 */
export async function createScene({ renderer, mobile, version, counted, onGlb }) {
  const url = (path) => `${path}?v=${version}`;
  const world = new THREE.Scene();
  world.background = new THREE.Color(0x050506);
  const [model, atlases, panorama] = await Promise.all([
    loadModel(url(mobile ? "models/desk_mobile.glb" : "models/desk.glb"), onGlb),
    loadBakes(url, mobile ? "mobile" : "desktop", counted),
    loadReflections(url, counted),
  ]);
  const root = model.scene;
  world.add(root);

  // the panorama, filtered once into the levels of roughness that reflections need
  const prefilter = new THREE.PMREMGenerator(renderer);
  panorama.mapping = THREE.EquirectangularReflectionMapping;
  world.environment = prefilter.fromEquirectangular(panorama).texture;
  panorama.dispose();
  prefilter.dispose();

  // what every patched material shares: the weights (the switches, the dimmer and the blinds all
  // write them) and the level of the environment (it undoes the master dimming for a part that
  // carries light of its own)
  const start = (_, i) => (i === LAYER.closed ? 0 : DIMMED.includes(i) ? DIMMER_START : 1);
  const state = {
    mix: { value: LAYERS.map(start) },
    envGain: { value: 1 },
  };
  const targets = LAYERS.map(() => 1); // the switches; the two daylight weights are the blinds' to write
  const glow = [];                     // a lamp's glowing part: { material, base, layer }
  const screens = [];                  // displays: their reflection follows the lamps
  const bakedFrom = new WeakMap();     // a baked material -> the material and atlas it was made of
  const bake = (source, atlas, gain = 1) => {
    const material = bakedMaterial(source, atlas, gain, state);
    bakedFrom.set(material, { source, atlas });
    return material;
  };

  // short fur, tiled over the cat
  const furNormal = new THREE.TextureLoader().load("models/tex/fur_normal.png");
  furNormal.colorSpace = THREE.NoColorSpace;
  furNormal.wrapS = furNormal.wrapT = THREE.RepeatWrapping;
  furNormal.repeat.set(FUR_TILES, FUR_TILES);

  const sharp = renderer.capabilities.getMaxAnisotropy();
  const origin = new THREE.Vector3();
  root.traverse((node) => {
    if (!node.isMesh) return;
    const material = node.material, props = customProperties(node);
    for (const slot of ["map", "emissiveMap", "roughnessMap", "normalMap"]) {      // sharp at grazing angles: the mat's grid
      if (material[slot]) { material[slot].anisotropy = sharp; material[slot].needsUpdate = true; }
    }
    if (material.name === "TEX_stencil_thin_a") material.alphaTest = 0.5;         // the stencil's cut-outs are its alpha
    const glowLayer = LAYER[props.glow];
    const emits = material.emissiveIntensity > 0 && !material.name.startsWith("EM_led_");   // the keyboard lights its own LEDs
    const atlas = atlases[props.lm], fur = node.name.startsWith("cat_body_fur");
    if (props.probe) node.material = probedMaterial(material, props.probe, node.getWorldPosition(origin), state);
    else if (props.lm && atlas) {
      // its own copy, even where another mesh uses the same material: a module may add to one
      // mesh's shader (the keys sink, the blinds turn) without moving everything else
      node.material = bake(material, atlas, fur ? FUR_BOOST : 1);       // Tom sleeps in the shade: ×1.5, or he reads grey
      if (fur) {
        node.material.normalMap = furNormal;
        node.material.normalScale = new THREE.Vector2(FUR_DEPTH, FUR_DEPTH);
      }
    } else if (emits && glowLayer !== undefined) node.material = material.clone();     // its own copy: its glow follows its layer
    else if (material.emissiveMap && props.kind === "screen") screens.push(node.material = screenMaterial(material, world.environment));
    if (emits && glowLayer !== undefined) glow.push({ material: node.material, base: node.material.emissiveIntensity, layer: glowLayer });
  });

  const lighting = {
    weights: state.mix,
    targets,
    layers: LAYERS,
    /** the lamps' master dimmer, 0..1 (the keyboard's knob) */
    dimmer: DIMMER_START,
    set(layer, value) { targets[layer] = value; },
    /** once a frame: ease the weights, light the glowing parts, fade the reflections with the lamps */
    update(dt) {
      const mix = state.mix.value, ease = Math.min(1, dt * LIGHT_EASE);
      for (const i of DIMMED) mix[i] += (targets[i] * lighting.dimmer - mix[i]) * ease;
      for (const g of glow) g.material.emissiveIntensity = g.base * mix[g.layer];
      const on = DIMMED.reduce((sum, i) => sum + mix[i], 0) / DIMMED.length;
      world.environmentIntensity = 0.15 + 0.85 * on;        // for parts with no light of their own
      state.envGain.value = 1 / world.environmentIntensity;
      for (const m of screens) m.envMapIntensity = SCREEN_SHEEN * world.environmentIntensity;
    },
  };
  return {
    scene: world, root, gltf: model, atlases, lighting, screens,
    /** a thing's own copy of its baked material (the sketchbook's pages have their pictures swapped) */
    copy: (material) => {
      const from = bakedFrom.get(material);
      return from ? bake(from.source, from.atlas) : material.clone();
    },
  };
}
