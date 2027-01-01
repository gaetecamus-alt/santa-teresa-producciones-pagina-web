"""Regenerar tras editar el titular. Requiere fonttools y brotli."""
from base64 import b64encode
from io import BytesIO
from pathlib import Path
import re
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

root = Path(__file__).resolve().parents[1]
page = root / 'index.html'
html = page.read_text()
title, emphasis = re.search(r'<p class="hero-title">\s*([^<]+)<br>\s*<em>([^<]+)</em>', html).groups()
styles = ['/* Titular generado por scripts/hero-fonts.py */']
for italic, text in [(False, title), (True, emphasis)]:
    suffix = '-italic' if italic else ''
    font = TTFont(root / f'fonts/cormorant-garamond{suffix}.woff2')
    instantiateVariableFont(font, {'wght': 300}, inplace=True)
    if not set(map(ord, text)).issubset(font.getBestCmap()):
        raise ValueError('Faltan glifos en la tipografía original')
    glyphs = subset.Subsetter()
    glyphs.populate(text=text)
    glyphs.subset(font)
    out = BytesIO()
    font.save(out)
    style = 'italic' if italic else 'normal'
    data = b64encode(out.getvalue()).decode()
    styles.append(f'@font-face{{font-family:STHero;font-style:{style};font-weight:300;font-display:block;src:url(data:font/woff2;base64,{data}) format("woff2")}}')
styles.append('.hero-title { font-family: STHero, "Cormorant Garamond", serif; }')
block = '<style id="hero-fonts">\n' + '\n'.join(styles) + '\n</style>'
page.write_text(re.sub(r'<style id="hero-fonts">.*?</style>', block, html, flags=re.S))
