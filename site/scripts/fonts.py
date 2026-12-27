"""The letters that nearly every page needs, in one small file that hands them over before the first word is drawn: src/fonts/letters.js, which
components/Head.astro puts first. So nothing moves when they arrive, and a letter from inside a stylesheet would come one picture too late in Chrome. Any
other letter, and a browser without scripts, gets the whole files (src/styles/tokens.css).
python3 scripts/fonts.py        Needs fontTools. Without Python's brotli, Node does that part."""
import base64, io, subprocess, sys, types
from pathlib import Path

try:
    import brotli  # noqa: F401
except ImportError:
    js = ("const z=require('zlib'),p=z.constants,c=[];process.stdin.on('data',d=>c.push(d)).on('end',()=>{const b=Buffer.concat(c);process.stdout.write(process.argv[1]==='c'"
          "?z.brotliCompressSync(b,{params:{[p.BROTLI_PARAM_MODE]:p.BROTLI_MODE_FONT,[p.BROTLI_PARAM_QUALITY]:11,[p.BROTLI_PARAM_SIZE_HINT]:b.length}}):z.brotliDecompressSync(b))})")
    run = lambda way, data: subprocess.run(["node", "-e", js, way], input=bytes(data), stdout=subprocess.PIPE, check=True).stdout
    sys.modules["brotli"] = types.SimpleNamespace(MODE_FONT=2, error=Exception, compress=lambda data, **_: run("c", data), decompress=lambda data: run("d", data))

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

SITE = Path(__file__).resolve().parent.parent
# What stands on more than a few pages, and the letters in the names of places.
LETTERS = set(range(0x20, 0x7F)) | {ord(c) for c in "\u00a0¢§°·×¼½¾−–…‘’“”áéíóúüñÁÉÍÓÚÑçèê"}


def cut(source, weights):
    """The font file with those letters and weights only, and the letters that it has."""
    font = TTFont(SITE / f"node_modules/@fontsource-variable/{source}.woff2")
    if weights:
        font = instancer.instantiateVariableFont(font, {"wght": weights})
    less = subset.Subsetter(subset.Options(layout_features=["*"], name_IDs=["*"], notdef_outline=True))
    less.populate(unicodes=LETTERS)
    less.subset(font)
    font.flavor = "woff2"
    out = io.BytesIO()
    font.save(out)
    return out.getvalue(), sorted(font.getBestCmap())


def ranges(have):
    """U+20-7E, U+A0"""
    runs = []
    for c in have:
        if runs and runs[-1][1] == c - 1:
            runs[-1][1] = c
        else:
            runs.append([c, c])
    return ", ".join(f"U+{a:X}" + (f"-{b:X}" if b != a else "") for a, b in runs)


besley, have = cut("besley/files/besley-latin-wght-normal", None)
franklin, same = cut("libre-franklin/files/libre-franklin-latin-wght-normal", (400, 900))
assert have == same, "The two fonts have different letters."
text = f"""/* Besley and Libre Franklin, both under the SIL Open Font License, with the letters that nearly every page needs. Made by scripts/fonts.py. */
for (const [name, file] of [['Besley', '{base64.b64encode(besley).decode()}'], ['Libre Franklin', '{base64.b64encode(franklin).decode()}']]) try {{ document.fonts.add(new FontFace(name, Uint8Array.from(atob(file), (c) => c.charCodeAt(0)), {{ weight: '400 900', unicodeRange: '{ranges(have)}' }})); }} catch {{}}
"""
(SITE / "src/fonts/letters.js").write_text(text)
print(f"besley {len(besley):,} bytes, franklin {len(franklin):,} bytes, {len(have)} letters, the file {len(text):,}")
