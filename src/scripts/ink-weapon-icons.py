"""Inks the renders from render-weapon-icons.cjs into assets/textures/hud/guns.webp.

One column per gun (order: ORDER, the same as GUN_ICON_ORDER in modules/hud_icons.ts), two rows:
carried in white, in the hand in yellow. Each cell is 264 x 92, drawn on the HUD at a third of that.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ORDER = "rifle shotgun sniper pistol smg lmg dmr akimbo flak flamethrower".split()
LENGTH = dict(rifle=1.71, shotgun=1.61, sniper=2.14, pistol=.51, smg=1.0, lmg=2.06, dmr=1.8, akimbo=.55, flak=1.66, flamethrower=1.11)
CELL_W, CELL_H, PAD, SS = 264, 92, 5, 3
INK = np.array([18, 36, 32])
PAINTS = [np.array([255, 255, 255]), np.array([248, 196, 48])]
OUT = Path(__file__).resolve().parents[2] / "assets/textures/hud/guns.webp"


def fitted(path, gun):
    """The render at SS times cell size. Long guns stay longer, but a pistol is not a speck."""
    image = Image.open(path).convert("RGBA")
    room_w, room_h = (CELL_W - 2 * PAD) * SS, (CELL_H - 2 * PAD) * SS
    scale = min(room_w * (LENGTH[gun] / 2.14) ** .5 / image.width, room_h / image.height)
    if gun in ("pistol", "akimbo"):
        scale = room_h * .8 / image.height
    return image.resize((round(image.width * scale), round(image.height * scale)), Image.LANCZOS)


def ink(image, paint):
    """Flat paint, a darker underside, cut lines where the surface turns, and an ink outline."""
    canvas = Image.new("RGBA", (image.width + 2 * PAD * SS, image.height + 2 * PAD * SS))
    canvas.paste(image, (PAD * SS, PAD * SS))
    data = np.asarray(canvas).astype(np.float32) / 255
    alpha, normal = data[..., 3], data[..., :3] * 2 - 1
    turn = np.zeros_like(alpha)
    for axis in (0, 1):
        turn = np.maximum(turn, np.abs(np.roll(normal, 2, axis) - np.roll(normal, -2, axis)).sum(-1))
    line = np.clip((turn - .45) * 1.6, 0, 1) * .8
    shade = np.where(normal[..., 1] < -.3, .62, 1.0)
    colour = paint * shade[..., None] * (1 - line[..., None]) + INK * line[..., None]
    solid = Image.fromarray((alpha * 255).astype(np.uint8))
    outline = np.asarray(solid.filter(ImageFilter.MaxFilter(6 * SS + 1))).astype(np.float32) / 255
    colour = colour * alpha[..., None] + INK * (1 - alpha[..., None])
    return Image.fromarray(np.dstack([colour, outline * 255]).clip(0, 255).astype(np.uint8), "RGBA")


def main(folder):
    sheet = Image.new("RGBA", (CELL_W * len(ORDER), CELL_H * 2))
    for column, gun in enumerate(ORDER):
        image = fitted(Path(folder) / f"{gun}.png", gun)
        for row, paint in enumerate(PAINTS):
            art = ink(image, paint)
            cell = Image.new("RGBA", (CELL_W * SS, CELL_H * SS))
            x, y = cell.width - art.width, (cell.height - art.height) // 2
            if gun == "akimbo":  # one for each hand
                cell.alpha_composite(art, (x - round(art.width * .62), y - 5 * SS))
                y += 5 * SS
            cell.alpha_composite(art, (x, y))
            sheet.paste(cell.resize((CELL_W, CELL_H), Image.LANCZOS), (column * CELL_W, row * CELL_H))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(OUT, quality=88, method=6)
    print(OUT, sheet.size, OUT.stat().st_size)


main(sys.argv[1])
