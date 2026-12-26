// The printed photographs in the menus: the game's own guns, machines and people as one-ink halftones.
// The files hold only the ink, so a photo prints in the text colour of the card it lies on.
// Made by scripts/photograph-menu.cjs and scripts/print-menu-photos.py.

/** Who is on file, by their id in PEOPLE (lore_data.ts). */
const FACES: Record<string, string> = { operator: "you", juno: "juno_1" };
export const personPhoto = (id: string) => FACES[id] || id;
/** Whoever came that week; in week 36 it is the empty window. */
export const visitPhoto = (wave: number) => ({ 36: "nobody", 40: "vey", 44: "adeyemi" } as Record<number, string>)[wave] || `juno_${wave}`;

export function photo(name: string, label = "") {
  const url = `url('../assets/textures/menu/${name}.webp')`;
  return `<span class="photo" data-photo="${name}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}><i style="-webkit-mask-image:${url};mask-image:${url}"></i></span>`;
}
