"""Copy the shuriken logo into every place the app reads its icon from. Run make_logo.py first."""
from PIL import Image, ImageDraw
from pathlib import Path
import json, shutil, subprocess, tempfile

HERE = Path(__file__).parent
ROOT = HERE.parent
flat = Image.open(HERE / 'shurikly.png').convert('RGBA')
icon = Image.open(HERE / 'icon.png').convert('RGBA')

shutil.copy(HERE / 'shurikly.png', ROOT / 'public/shurikly.png')
shutil.copy(HERE / 'icon.png', ROOT / 'public/app-icon.png')
shutil.copy(HERE / 'icon.png', ROOT / 'build/icon.png')

# Windows: same small margin as the previous .ico
win = Image.new('RGBA', (256, 256))
win.paste(flat.resize((242, 242), Image.LANCZOS), (7, 7))
win.save(ROOT / 'build/icon.ico', sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])

# macOS .icns
with tempfile.TemporaryDirectory() as tmp:
    iconset = Path(tmp) / 'icon.iconset'
    iconset.mkdir()
    for n in (16, 32, 128, 256, 512):
        for scale, suffix in ((1, ''), (2, '@2x')):
            icon.resize((n * scale, n * scale), Image.LANCZOS).save(iconset / f'icon_{n}x{n}{suffix}.png')
    subprocess.run(['iconutil', '-c', 'icns', str(iconset), '-o', str(ROOT / 'build/icon.icns')], check=True)

# Layered macOS 26 icon: cream mark and orange dot on transparent layers (the fill comes from icon.json)
assets = ROOT / 'build/icon.icon/Assets'
dot_mask = Image.new('L', (4096, 4096))
ImageDraw.Draw(dot_mask).ellipse([(512 - 57) * 4, (512 - 57) * 4, (512 + 57) * 4, (512 + 57) * 4], fill=255)
dot = Image.new('RGBA', (1024, 1024), '#E8653A')
dot.putalpha(dot_mask.resize((1024, 1024), Image.LANCZOS))
dot.save(assets / 'dot.png')

# Mark alpha = how far each pixel is from the tile colour towards cream (dot area filled in).
import numpy as np
rgb = np.array(flat.convert('RGB'), float)
bg, cream = np.array([0x22, 0x23, 0x29], float), np.array([0xF0, 0xE7, 0xD9], float)
a = np.clip((rgb - bg) @ (cream - bg) / ((cream - bg) @ (cream - bg)), 0, 1)
a[np.array(dot_mask.resize((1024, 1024), Image.LANCZOS)) > 0] = 1
mark = Image.new('RGBA', (1024, 1024), '#F0E7D9')
mark.putalpha(Image.fromarray((a * 255).round().astype('uint8')))
mark.save(assets / 'shuriken.png')
(assets / 'prompt.png').unlink(missing_ok=True)
cfg = ROOT / 'build/icon.icon/icon.json'
cfg.write_text(cfg.read_text().replace('"prompt.png"', '"shuriken.png"').replace('"name" : "prompt"', '"name" : "shuriken"'))
