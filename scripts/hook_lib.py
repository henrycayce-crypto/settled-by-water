"""Shared helpers for building the Jōmon fish hook model from two photos."""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi


def load_rgb(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32)


def segment(rgb):
    """Bone vs grey card: bone is brighter and warmer (R noticeably above B).
    Ink marks and stains inside the hook are filled in afterwards."""
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    bg = np.median(rgb.reshape(-1, 3), axis=0)  # the card dominates the frame
    warm = (r - b) - (bg[0] - bg[2])
    bright = rgb.mean(-1) - bg.mean()
    mask = (warm > 18) | ((bright > 35) & (warm > 6))
    mask = ndi.binary_opening(mask, iterations=2)
    lab, n = ndi.label(mask)
    if n == 0:
        raise SystemExit('no object found')
    sizes = ndi.sum(mask, lab, range(1, n + 1))
    mask = lab == (1 + int(np.argmax(sizes)))
    mask = ndi.binary_closing(mask, iterations=6)
    mask = ndi.binary_fill_holes(mask)
    return mask
