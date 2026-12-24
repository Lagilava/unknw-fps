// The printed photographs in the menus: the game's own guns, machines and people as one-ink halftones.
// The files hold only the ink, so a photo prints in the text colour of the card it lies on.
// Made by scripts/photograph-menu.cjs and scripts/print-menu-photos.py.

/** Who is on file, by their id in PEOPLE (lore_data.ts). */
const FACES: Record<string, string> = { operator: "you", juno: "juno_1", daughter: "child" };
export const personPhoto = (id: string) => FACES[id] || id;
/** Juno as she looked on that visit; her granddaughter comes on the last one. */
export const visitPhoto = (wave: number) => wave === 22 ? "gran_22" : `juno_${wave}`;

export function photo(name: string, label = "") {
  const url = `url('../assets/textures/menu/${name}.webp')`;
  return `<span class="photo" data-photo="${name}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}><i style="-webkit-mask-image:${url};mask-image:${url}"></i></span>`;
}
