"""Builds the subsetted book fonts in public/assets/library/fonts.bin.
usage: python build-fonts.py <npm dir with @fontsource/* and @expo-google-fonts/eb-garamond> <pdfjs-dist dir> <out dir>
needs: fonttools, brotli. All inputs are OFL; subsets are renamed because some carry Reserved Font Names.
"""
import glob, io, os, sys
from fontTools import subset
from fontTools.ttLib import TTFont

npm, pdfjs, out = sys.argv[1:4]
fs = f'{npm}/@fontsource'
eb = f'{npm}/@expo-google-fonts/eb-garamond'

LATIN = [*range(0x20, 0x7F), *range(0xA0, 0x100), *range(0x100, 0x180), 0x192, 0x218, 0x219, 0x21A, 0x21B,
         0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2020, 0x2021, 0x2022, 0x2026, 0x2032, 0x2033,
         0x2039, 0x203A, 0x20AC, 0x2116, 0x2122, 0x2212, 0xD7, 0xFB01, 0xFB02, 0x2042, 0x2767, 0x2766, 0x2010, 0x2011, 0x2015]
GREEK = [*range(0x370, 0x400)]
BASIC = [*range(0x20, 0x7F), *range(0xA0, 0x100), 0x152, 0x153, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2022]


def bake(font, tag):
    """Point the cmap at the alternates of a single-substitution feature, so canvas gets them without OpenType switches."""
    gsub = font['GSUB'].table
    idx = {i for r in gsub.FeatureList.FeatureRecord if r.FeatureTag == tag for i in r.Feature.LookupListIndex}
    m = {}
    for i in sorted(idx):
        for st in gsub.LookupList.Lookup[i].SubTable:
            st = getattr(st, 'ExtSubTable', st)
            if hasattr(st, 'mapping'):
                m.update(st.mapping)
    for t in font['cmap'].tables:
        for cp, g in list(t.cmap.items()):
            if g in m:
                t.cmap[cp] = m[g]


def rename(font, name):
    n = font['name']
    n.names = [r for r in n.names if r.nameID in (0, 13, 14)]
    for nid, v in ((1, name), (2, 'Regular'), (3, name + ' subset'), (4, name), (6, name.replace(' ', ''))):
        n.setName(v, nid, 3, 1, 0x409)


def make(src, name, cps, feats=('kern', 'liga', 'mark', 'mkmk'), bakes=(), flavor='woff2'):
    f = TTFont(src)
    for b in bakes:
        bake(f, b)
    o = subset.Options()
    o.layout_features = list(feats)
    o.hinting = False
    o.desubroutinize = True
    o.name_IDs = ['*']
    o.notdef_outline = True
    o.drop_tables += ['DSIG', 'STAT', 'meta']
    s = subset.Subsetter(o)
    s.populate(unicodes=cps)
    s.subset(f)
    rename(f, name)
    f.flavor = flavor
    b = io.BytesIO()
    f.save(b)
    return b.getvalue()


def text(s):
    return sorted({ord(c) for c in s + ' '})


one = lambda p: glob.glob(p)[0]
fonts = {
    'text.woff2': make(one(f'{eb}/400Regular/*.ttf'), 'Hearth Text', LATIN + GREEK, bakes=['onum']),
    'italic.woff2': make(one(f'{eb}/400Regular_Italic/*.ttf'), 'Hearth Text Italic', LATIN + GREEK, bakes=['onum']),
    'smallcaps.woff2': make(one(f'{eb}/400Regular/*.ttf'), 'Hearth Small Caps', BASIC, bakes=['onum', 'smcp']),
    'display.woff2': make(f'{fs}/im-fell-double-pica/files/im-fell-double-pica-latin-400-normal.woff2', 'Hearth Display', BASIC),
    'carol.woff2': make(f'{fs}/cinzel-decorative/files/cinzel-decorative-latin-700-normal.woff2', 'Hearth Carol', text('A Christmas Carol Charles Dickens')),
    'holmes.woff2': make(f'{fs}/federo/files/federo-latin-400-normal.woff2', 'Hearth Holmes', text('The Adventures of Sherlock Holmes Arthur Conan Doyle')),
    'poe.woff2': make(f'{fs}/grenze-gotisch/files/grenze-gotisch-latin-600-normal.woff2', 'Hearth Poe', text('The Fall of the House of Usher and Other Tales Edgar Allan Poe')),
    'pooh.woff2': make(f'{fs}/fondamento/files/fondamento-latin-400-normal.woff2', 'Hearth Pooh', text('Winnie-the-Pooh A. A. Milne HUNNY')),
    'willows.woff2': make(f'{fs}/elsie-swash-caps/files/elsie-swash-caps-latin-400-normal.woff2', 'Hearth Willows', text('The Wind in the Willows Kenneth Grahame')),
}
os.makedirs(f'{out}/fonts', exist_ok=True)
os.makedirs(f'{out}/std', exist_ok=True)
for k, v in fonts.items():
    open(f'{out}/fonts/{k}', 'wb').write(v)
    print(k, len(v))

# pdf.js stand-ins for Helvetica/Arial. Liberation is cut to Latin/Greek/Cyrillic + common symbols.
WGL = [*range(0x20, 0x7F), *range(0xA0, 0x180), *range(0x192, 0x193), *range(0x2C6, 0x2DE), *range(0x384, 0x3CF), *range(0x400, 0x460),
       *range(0x2010, 0x2040), 0x20AC, 0x2116, 0x2122, 0x2126, *range(0x2190, 0x2196), 0x2202, 0x2206, 0x220F, 0x2211, 0x2212, 0x221A, 0x221E, 0x222B, 0x2248,
       0x2260, 0x2264, 0x2265, 0x25A0, 0x25A1, 0x25AA, 0x25CF, 0x25CB, 0x2022, 0xFB01, 0xFB02]
for p in glob.glob(f'{pdfjs}/standard_fonts/*'):
    b = os.path.basename(p)
    if b.startswith('LICENSE'):
        continue
    data = make(p, 'Hearth Sans', WGL, feats=(), flavor=None) if b.endswith('.ttf') else open(p, 'rb').read()
    open(f'{out}/std/{b}', 'wb').write(data)
    print(b, len(data))
