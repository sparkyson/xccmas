"""Generate the demo's deterministic, code-native illustrated atlas."""
from pathlib import Path
import math
import random

random.seed(19)
ROOT = Path(__file__).resolve().parents[1]

def point(lat, lng):
    return ((lng - 25.2) / .7 * 1400, (45.8 - lat) / .55 * 1100)

parts = ['''<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="1100" viewBox="0 0 1400 1100">
<defs>
 <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".38" numOctaves="3" seed="6" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope=".065"/></feComponentTransfer><feBlend in="SourceGraphic" mode="multiply"/></filter>
 <linearGradient id="land" x2=".8" y2="1"><stop stop-color="#e4e6d3"/><stop offset="1" stop-color="#d7dfca"/></linearGradient>
 <g id="fir"><path d="M0-12 5-4 3-5 8 4 5 2 10 11 1 8 0 15-1 8-10 11-5 2-8 4-3-5-5-4Z" fill="#819879"/><path d="M0-10V13" stroke="#627d61" stroke-width="1"/></g>
 <g id="peak"><path d="m-70 50 70-110 75 110-55-27-20-65-22 60Z" fill="#f2f1e4"/><path d="m0-60 24 83 51 27-48-55Z" fill="#abb9a1" opacity=".7"/><path d="m0-60-22 78-48 32 41-40Z" fill="#c6d0b9"/></g>
</defs>
<rect width="1400" height="1100" fill="url(#land)"/>
''']

# Broad forested relief and nested topographic contours.
for cx, cy, rx, ry in [(180, 170, 390, 250), (240, 810, 390, 650), (1130, 620, 480, 430), (790, 1050, 360, 390), (1190, 35, 360, 190)]:
    for level in range(9):
        factor = 1 - level * .08
        points = []
        for i in range(81):
            angle = i / 80 * math.tau
            wobble = 1 + .06 * math.sin(angle * 5 + cx) + .035 * math.cos(angle * 9 + cy)
            points.append((cx + math.cos(angle) * rx * factor * wobble, cy + math.sin(angle) * ry * factor * wobble))
        d = 'M' + ' L'.join(f'{x:.1f},{y:.1f}' for x, y in points) + 'Z'
        color = ['#d3ddc5', '#cdd8be', '#c5d1b6', '#bbcbb0'][min(3, level // 2)]
        parts.append(f'<path d="{d}" fill="{color}" fill-opacity=".36" stroke="#8ca181" stroke-opacity=".17" stroke-width="1.3"/>')

# Light valley patches around the principal settlements.
parts.append('<path d="M410 70C580 30 710 80 920 180S1030 320 800 430 710 580 710 780 820 1040 650 1100L470 1100C540 910 600 830 550 650S280 650 230 530 350 280 410 70Z" fill="#e9e7d0" opacity=".65"/>')

# Forest symbols; keep the central valley less dense.
for _ in range(840):
    x, y = random.uniform(-20, 1420), random.uniform(-20, 1120)
    valley = abs(x - (700 + 90 * math.sin(y / 170))) < 125
    if valley and random.random() < .9:
        continue
    scale = random.uniform(.45, .95)
    opacity = random.uniform(.15, .42)
    parts.append(f'<use href="#fir" transform="translate({x:.0f} {y:.0f}) scale({scale:.2f})" opacity="{opacity:.2f}"/>')

# Thin rivers and road networks are intentionally illustrative.
parts.append('<g fill="none" stroke="#9cbfc1" stroke-width="3" opacity=".8"><path d="M20 200Q300 190 420 340T700 440 840 730 760 1100"/><path d="M1360 50Q1010 100 900 190T750 330 420 580 290 780"/></g>')
routes = [
 'M40 190Q180 140 370 280T780 315 1310 210 1460 250',
 'M350 570Q380 470 510 430T780 315Q850 390 800 500T770 650Q710 790 710 890T760 1170',
 'M350 570Q460 600 590 520T700 420 780 315',
 'M510 430Q600 480 700 420T800 500',
 'M60 1000Q250 820 350 570T510 430',
 'M350 570Q410 680 440 840T530 1120',
 'M780 315Q900 390 1010 350T1470 540',
 'M700 420Q640 560 690 650T710 890',
]
for d in routes:
    parts.append(f'<path d="{d}" fill="none" stroke="#c6b79c" stroke-width="9" stroke-linecap="round" opacity=".7"/><path d="{d}" fill="none" stroke="#fffdf2" stroke-width="5" stroke-linecap="round"/>')
for _ in range(28):
    x, y = random.randint(500, 930), random.randint(210, 390)
    d = f'M{x} {y}l{random.randint(-40,50)} {random.randint(10,30)} 50 10 35 -20'
    parts.append(f'<path d="{d}" fill="none" stroke="#fbf9ed" stroke-width="3" opacity=".8"/>')

for x, y, scale in [(120, 780, 1.1), (250, 890, 1.35), (375, 980, 1.15), (1030, 750, 1), (1160, 800, .8), (1080, 550, .9)]:
    parts.append(f'<use href="#peak" transform="translate({x} {y}) scale({scale})" opacity=".75"/>')

parts.append('<g font-family="Georgia,serif" fill="#667858" text-anchor="middle"><text x="240" y="830" font-size="23" font-style="italic" letter-spacing="7" transform="rotate(-22 240 830)">BUCEGI MOUNTAINS</text><text x="1110" y="610" font-size="25" font-style="italic">Piatra Mare</text><text x="1110" y="637" font-size="18">1,843 m</text><text x="866" y="410" font-size="23" font-style="italic">Tâmpa</text><text x="866" y="436" font-size="17">1,295 m</text></g>')

towns = [('BRAȘOV',45.6427,25.5887,82,2,34),('Râșnov',45.593,25.459,-25,-30,27),('Bran',45.5154,25.3672,-55,35,27),('Poiana Brașov',45.589,25.55,0,45,24),('Predeal',45.503,25.575,25,40,27),('Sinaia',45.355,25.551,30,40,29),('Hărman',45.716,25.685,25,-20,23),('Azuga',45.445,25.565,23,20,20)]
parts.append('<g font-family="Georgia,serif" fill="#424f38">')
for name,lat,lng,dx,dy,size in towns:
    x,y=point(lat,lng)
    parts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5" fill="#fbf8e9" stroke="#607151" stroke-width="2"/><text x="{x+dx:.1f}" y="{y+dy:.1f}" font-size="{size}" paint-order="stroke" stroke="#ececda" stroke-width="5" stroke-linejoin="round">{name}</text>')
parts.append('</g>')
for x,y,label,color in [(710,165,'E60','#5d7855'),(665,700,'E574','#5d7855'),(515,360,'73A','#a35a4b'),(780,830,'1','#a35a4b')]:
    parts.append(f'<rect x="{x}" y="{y}" width="53" height="28" rx="4" fill="{color}" stroke="#faf8ec" stroke-width="2"/><text x="{x+26.5}" y="{y+20}" fill="#fffdf5" text-anchor="middle" font-family="sans-serif" font-size="17">{label}</text>')
parts.append('<rect width="1400" height="1100" filter="url(#paper)" opacity=".7" fill="transparent" pointer-events="none"/></svg>')
(ROOT/'assets/winter-map.svg').write_text(''.join(parts))
print('Created assets/winter-map.svg')
