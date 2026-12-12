export type ImpactSurface = "concrete" | "brick" | "metal" | "wood" | "glass" | "dirt" | "rubber" | "water";

export const SURFACE_IMPACTS = {
  concrete: { effect: "bulletConcrete", decal: "chip", tint: 0xaaa69e, size: 1.15, noise: 1500, duration: .08, tone: 0 },
  brick: { effect: "bulletBrick", decal: "chip", tint: 0xb77b58, size: 1.25, noise: 1100, duration: .09, tone: 0 },
  metal: { effect: "bulletMetal", decal: "dent", tint: 0xc0c8cc, size: .65, noise: 6200, duration: .055, tone: 2600 },
  wood: { effect: "bulletWood", decal: "splinter", tint: 0xc59a65, size: 1.05, noise: 650, duration: .07, tone: 180 },
  glass: { effect: "bulletGlass", decal: "crack", tint: 0xcde9f4, size: 1.8, noise: 9500, duration: .12, tone: 4200 },
  dirt: { effect: "bulletDirt", decal: "chip", tint: 0x70604a, size: 1.35, noise: 380, duration: .09, tone: 0 },
  rubber: { effect: "bulletRubber", decal: "dent", tint: 0x363638, size: .8, noise: 450, duration: .055, tone: 0 },
  water: { effect: "bulletWater", decal: null, tint: 0xffffff, size: 0, noise: 2400, duration: .14, tone: 0 },
} as const;

export function normalizeImpactSurface(value: unknown): ImpactSurface {
  return typeof value === "string" && Object.hasOwn(SURFACE_IMPACTS, value) ? value as ImpactSurface : "concrete";
}

/** Use the triangle's material, including on merged and instanced meshes. */
export function getImpactSurface(hit: { object?: any; face?: { materialIndex?: number } | null }): ImpactSurface {
  const object = hit?.object;
  const material = Array.isArray(object?.material) ? object.material[hit.face?.materialIndex ?? 0] : object?.material;
  for (const value of [object?.userData?.impactSurface, material?.userData?.impactSurface]) {
    if (typeof value === "string" && Object.hasOwn(SURFACE_IMPACTS, value)) return value as ImpactSurface;
  }
  for (let parent = object?.parent; parent; parent = parent.parent) {
    const value = parent.userData?.impactSurface;
    if (typeof value === "string" && Object.hasOwn(SURFACE_IMPACTS, value)) return value as ImpactSurface;
  }
  // Imported models may not have authored tags; material names and PBR properties
  // supply a conservative fallback. Transparency alone does not mean glass.
  const name = `${material?.name || ""} ${object?.name || ""}`.toLowerCase();
  if (/water|puddle/.test(name)) return "water";
  if (/glass|window|windscreen/.test(name) || material?.transmission > .1 ||
      (material?.transparent && material.opacity < .9 && material.roughness < .2)) return "glass";
  if (/rubber|tire|tyre/.test(name)) return "rubber";
  if (/wood|timber|crate|bark/.test(name)) return "wood";
  if (/soil|dirt|grass/.test(name)) return "dirt";
  if (/brick/.test(name)) return "brick";
  if (/metal|steel|iron|chrome|rebar/.test(name) || material?.metalness >= .45) return "metal";
  return "concrete";
}

/** Shared procedural masks, created once; pooled decals only switch textures. */
export function drawImpactDecal(ctx: CanvasRenderingContext2D, style: string, size = 64): void {
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);
  if (style === "crack") {
    ctx.strokeStyle = "rgba(220,245,255,.82)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const a = i * Math.PI * 2 / 9;
      ctx.beginPath(); ctx.moveTo(c, c);
      ctx.lineTo(c + Math.cos(a + .12) * 12, c + Math.sin(a + .12) * 12);
      ctx.lineTo(c + Math.cos(a) * 28, c + Math.sin(a) * 28); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(c, c, 7, 0, Math.PI * 2); ctx.stroke();
  } else {
    const grad = ctx.createRadialGradient(c, c, 1, c, c, style === "dent" ? 13 : 24);
    grad.addColorStop(0, "rgba(3,3,3,.98)");
    grad.addColorStop(.3, "rgba(18,16,14,.9)");
    grad.addColorStop(.6, style === "dent" ? "rgba(190,200,210,.65)" : "rgba(148,134,114,.7)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.save();
    if (style === "splinter") { ctx.translate(c, c); ctx.scale(.45, 1); ctx.translate(-c, -c); }
    ctx.fillStyle = grad; ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(35,28,20,.85)";
    ctx.lineWidth = style === "splinter" ? 2 : 1;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + .11;
      const r = style === "dent" ? 10 : 19 + i % 3 * 3;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * 5, c + Math.sin(a) * 5);
      ctx.lineTo(c + Math.cos(a) * r, c + Math.sin(a) * r); ctx.stroke();
    }
    ctx.restore();
  }
}
