"""Self-host the site's three typefaces instead of loading them from Google.

Two wins: the render-blocking cross-origin stylesheet leaves the critical path,
and Google stops seeing a request (and an IP) for every visitor.

The faces (DESIGN.md says which role each one takes):
  Hubot Sans   condensed (wdth 75), 800  -- display: names, titles
  Mona Sans    normal width, 400-600     -- text: sentences, nav, controls
  Martian Mono semi-condensed (87.5), 500 -- labels: numbers, tags, dates

Each is asked for at the one width and the weights the site uses, so Google
cuts a small file instead of the whole design space. Only latin and latin-ext
are kept; unicode-range means a visitor reading English downloads the latin
file alone.

The 3D room keeps its own Inter in cad/fonts.css; nothing here touches it.
"""
import io, os, re, glob, urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(REPO)
OUT = "assets/fonts"
os.makedirs(OUT, exist_ok=True)

STEMS = ("hubot-sans", "mona-sans", "martian-mono")
for stale in [f for stem in STEMS for f in glob.glob(os.path.join(OUT, stem + "*.woff2"))]:
    os.remove(stale)

CSS_URL = ("https://fonts.googleapis.com/css2"
           "?family=Hubot+Sans:wdth,wght@75,800"
           "&family=Mona+Sans:wght@400..600"
           "&family=Martian+Mono:wdth,wght@87.5,500&display=swap")
HDRS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                      "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"}

css = urllib.request.urlopen(
    urllib.request.Request(CSS_URL, headers=HDRS), timeout=60).read().decode("utf-8")

faces, total = [], 0
for subset_name, block in re.findall(
        r"/\*\s*([\w\-\[\]]+)\s*\*/\s*(@font-face\s*\{[^}]+\})", css):
    if subset_name not in ("latin", "latin-ext"):
        continue
    family = re.search(r"font-family:\s*'([^']+)'", block).group(1)
    weight = re.search(r"font-weight:\s*([\d ]+);", block).group(1).strip()
    url = re.search(r"url\((https://[^)]+\.woff2)\)", block).group(1)
    urange = re.search(r"unicode-range:\s*([^;]+);", block)
    data = urllib.request.urlopen(
        urllib.request.Request(url, headers=HDRS), timeout=60).read()
    name = "%s-%s.woff2" % (family.lower().replace(" ", "-"), subset_name)
    open(os.path.join(OUT, name), "wb").write(data)
    total += len(data)
    faces.append(
        "@font-face {\n"
        "    font-family: '%s';\n"
        "    font-style: normal;\n"
        "    font-weight: %s;\n"
        "    font-display: swap;\n"
        "    src: url('%s/%s') format('woff2');\n"
        "%s}" % (family, weight, OUT, name,
                 "    unicode-range: %s;\n" % urange.group(1).strip() if urange else ""))

FALLBACK = '''/* Fallbacks drawn to the faces' measure: a system face scaled so a line of
   it is as long and as tall as the real one, so nothing rewraps or moves
   when the real face lands. Ratios measured on a line of the words each face sets
   (sentences for Mona, capitals for Hubot and Martian); redo
   them (and the overrides, which are the --face-* metrics over the ratio)
   when a face changes. */
@font-face {
    font-family: 'Mona Sans Fallback';
    src: local('Arial'), local('ArialMT');
    size-adjust: 103.4%;
    ascent-override: 105.4%;
    descent-override: 31%;
    line-gap-override: 0%;
}
@font-face {
    font-family: 'Hubot Sans Fallback';
    font-weight: 800;
    src: local('Arial Bold'), local('Arial-BoldMT');
    size-adjust: 67.65%;
    ascent-override: 161.1%;
    descent-override: 47.3%;
    line-gap-override: 0%;
}
@font-face {
    font-family: 'Martian Mono Fallback';
    src: local('Courier New'), local('CourierNewPSMT');
    size-adjust: 108.3%;
    ascent-override: 92.3%;
    descent-override: 18.5%;
    line-gap-override: 0%;
}'''

io.open("fonts.css", "w", encoding="utf-8", newline="\n").write(
    """/*!
 * Hubot Sans, Mona Sans and Martian Mono, self-hosted.
 * All three are SIL Open Font License 1.1 -- https://openfontlicense.org
 * Latin subsets only, so no visitor request ever leaves this origin.
 * Regenerate with tools/build-fonts.py; DESIGN.md says what each face is for.
 */
%s

%s
""" % ("\n".join(faces), FALLBACK))

print("wrote fonts.css -- %d new faces, %.1f KB on disk" % (len(faces), total / 1024))
for f in sorted(glob.glob(os.path.join(OUT, "*.woff2"))):
    print("  %-42s %6.1f KB" % (os.path.basename(f), os.path.getsize(f) / 1024))
