"""Torii profile avatars: original illustrations of Japanese culture, 256x256, square (the apps crop them to a circle)."""
import sys, os, cairosvg

INK = "#1d1a24"

def svg(bg, body, bg2=None):
    grad = ""
    fill = bg
    if bg2:
        grad = f'<defs><radialGradient id="g" cx="50%" cy="38%" r="70%"><stop offset="0" stop-color="{bg2}"/><stop offset="1" stop-color="{bg}"/></radialGradient></defs>'
        fill = "url(#g)"
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">{grad}<rect width="256" height="256" fill="{fill}"/>{body}</svg>'

A = {}

# Kitsune: white fox mask with red markings
A["fox"] = svg("#7a1622", f'''
<path d="M64 52 L98 104 L158 104 L192 52 L200 130 Q200 196 128 216 Q56 196 56 130 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M70 66 L92 102 L76 108 Z" fill="#d4343f"/><path d="M186 66 L164 102 L180 108 Z" fill="#d4343f"/>
<path d="M86 136 Q104 124 116 140 Q102 146 86 136 Z" fill="{INK}"/><path d="M170 136 Q152 124 140 140 Q154 146 170 136 Z" fill="{INK}"/>
<path d="M80 128 Q100 112 118 132" fill="none" stroke="#d4343f" stroke-width="5" stroke-linecap="round"/>
<path d="M176 128 Q156 112 138 132" fill="none" stroke="#d4343f" stroke-width="5" stroke-linecap="round"/>
<path d="M128 108 L120 92 M128 108 L136 92 M128 108 L128 88" stroke="#d4343f" stroke-width="5" stroke-linecap="round"/>
<ellipse cx="128" cy="184" rx="11" ry="8" fill="{INK}"/>
<path d="M108 198 Q128 210 148 198" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>
<path d="M60 150 L84 160 M60 164 L84 168 M196 150 L172 160 M196 164 L172 168" stroke="#d4343f" stroke-width="4" stroke-linecap="round"/>
''', "#b2283a")

# Maneki-neko: beckoning cat
A["cat"] = svg("#c9962a", f'''
<ellipse cx="128" cy="196" rx="70" ry="44" fill="#f6f1e7" stroke="{INK}" stroke-width="5"/>
<path d="M78 70 L86 32 L110 62 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M178 70 L170 32 L146 62 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M86 44 L92 62 L102 60 Z" fill="#e58fa6"/><path d="M170 44 L164 62 L154 60 Z" fill="#e58fa6"/>
<path d="M186 150 L204 96 Q212 80 196 76 Q180 74 178 92 L168 140 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<ellipse cx="128" cy="110" rx="62" ry="54" fill="#f6f1e7" stroke="{INK}" stroke-width="5"/>
<path d="M150 66 Q164 64 170 78 Q156 86 150 66 Z" fill="#e8772e"/><path d="M80 80 Q90 66 102 70 Q96 84 80 80 Z" fill="{INK}"/>
<path d="M96 104 Q104 96 112 104" fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>
<path d="M144 104 Q152 96 160 104" fill="none" stroke="{INK}" stroke-width="5" stroke-linecap="round"/>
<path d="M122 120 L134 120 L128 127 Z" fill="#d4343f"/>
<path d="M128 127 Q120 136 112 130 M128 127 Q136 136 144 130" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>
<path d="M70 118 L94 122 M70 130 L94 128 M186 118 L162 122 M186 130 L162 128" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>
<path d="M82 156 Q128 172 174 156" fill="none" stroke="#d4343f" stroke-width="10" stroke-linecap="round"/>
<circle cx="128" cy="174" r="11" fill="#e8b830" stroke="{INK}" stroke-width="4"/>
<ellipse cx="96" cy="200" rx="24" ry="30" fill="#e8b830" stroke="{INK}" stroke-width="5"/>
<rect x="86" y="190" width="20" height="20" rx="2" fill="none" stroke="#7a1622" stroke-width="4"/><path d="M80 182 Q96 176 112 182 M80 218 Q96 224 112 218" fill="none" stroke="#7a1622" stroke-width="3"/>
''', "#e8bb4a")

# Oni mask
A["dragon"] = svg("#20242e", f'''
<path d="M82 64 L66 18 L104 52 Z" fill="#f2e6c8" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M174 64 L190 18 L152 52 Z" fill="#f2e6c8" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M54 116 Q54 46 128 46 Q202 46 202 116 Q202 200 128 222 Q54 200 54 116 Z" fill="#c62f2f" stroke="{INK}" stroke-width="5"/>
<path d="M70 96 Q96 74 118 102" fill="none" stroke="{INK}" stroke-width="9" stroke-linecap="round"/>
<path d="M186 96 Q160 74 138 102" fill="none" stroke="{INK}" stroke-width="9" stroke-linecap="round"/>
<ellipse cx="96" cy="120" rx="17" ry="13" fill="#f6d34a" stroke="{INK}" stroke-width="4"/><circle cx="98" cy="121" r="6" fill="{INK}"/>
<ellipse cx="160" cy="120" rx="17" ry="13" fill="#f6d34a" stroke="{INK}" stroke-width="4"/><circle cx="158" cy="121" r="6" fill="{INK}"/>
<path d="M112 150 Q128 140 144 150 L138 160 L118 160 Z" fill="#8e1d22" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M78 176 Q128 206 178 176 Q128 192 78 176 Z" fill="{INK}"/>
<path d="M86 172 L96 196 L104 178 Z M170 172 L160 196 L152 178 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>
<path d="M118 66 Q128 78 138 66" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>
''', "#3a4152")

# Sakura branch
A["sakura"] = svg("#f3c6d2", f'''
<path d="M20 230 Q90 180 120 120 Q150 70 236 40" fill="none" stroke="#5a3a2e" stroke-width="11" stroke-linecap="round"/>
<path d="M120 120 Q170 130 210 170" fill="none" stroke="#5a3a2e" stroke-width="7" stroke-linecap="round"/>
''' + "".join(
    f'<g transform="translate({x} {y}) scale({s})">' + "".join(
        f'<path transform="rotate({a})" d="M0 0 C -14 -12 -12 -34 0 -38 L4 -32 L8 -38 C 18 -30 14 -12 0 0 Z" fill="#fbe3ea" stroke="#d6607d" stroke-width="2.5"/>' for a in (0, 72, 144, 216, 288)
    ) + '<circle r="7" fill="#e14d73"/></g>'
    for x, y, s in [(124, 116, 1.25), (190, 60, 0.9), (70, 182, 1.0), (196, 166, 0.85), (162, 96, 0.6)]
) + '<circle cx="40" cy="60" r="7" fill="#fbe3ea" stroke="#d6607d" stroke-width="2"/><circle cx="66" cy="96" r="5" fill="#fbe3ea" stroke="#d6607d" stroke-width="2"/>', "#fde7ee")

# Torii gate under the moon
A["moon"] = svg("#1b2a4a", f'''
<circle cx="168" cy="82" r="44" fill="#f6eccf"/>
<circle cx="40" cy="50" r="2.5" fill="#f6eccf"/><circle cx="76" cy="30" r="2" fill="#f6eccf"/><circle cx="220" cy="160" r="2" fill="#f6eccf"/>
<rect x="0" y="212" width="256" height="44" fill="#13203a"/>
<path d="M30 92 Q128 74 226 92 L222 106 Q128 92 34 106 Z" fill="#d4343f" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<rect x="46" y="118" width="164" height="12" fill="#d4343f" stroke="{INK}" stroke-width="4"/>
<rect x="72" y="102" width="16" height="116" fill="#d4343f" stroke="{INK}" stroke-width="4"/>
<rect x="168" y="102" width="16" height="116" fill="#d4343f" stroke="{INK}" stroke-width="4"/>
<rect x="120" y="102" width="16" height="18" fill="#d4343f" stroke="{INK}" stroke-width="4"/>
<rect x="66" y="208" width="28" height="12" fill="{INK}"/><rect x="162" y="208" width="28" height="12" fill="{INK}"/>
''', "#2c4373")

# Paper lantern
A["star"] = svg("#2a1f2b", f'''
<path d="M128 10 L128 40" stroke="{INK}" stroke-width="5"/>
<rect x="100" y="36" width="56" height="16" rx="4" fill="{INK}"/>
<ellipse cx="128" cy="130" rx="74" ry="82" fill="#e64a3b" stroke="{INK}" stroke-width="5"/>
''' + "".join(f'<path d="M{128-74*k} 130 Q{128-74*k} {130-82} 128 48 M{128+74*k} 130 Q{128+74*k} {130-82} 128 48 M{128-74*k} 130 Q{128-74*k} {130+82} 128 212 M{128+74*k} 130 Q{128+74*k} {130+82} 128 212" fill="none" stroke="#a82a22" stroke-width="2.5"/>' for k in (0.35, 0.7)) + f'''
<path d="M58 96 Q128 86 198 96 M54 130 L202 130 M58 164 Q128 174 198 164" fill="none" stroke="#a82a22" stroke-width="2.5"/>
<ellipse cx="128" cy="130" rx="44" ry="56" fill="#ffd27a" opacity="0.35"/>
<circle cx="128" cy="130" r="24" fill="none" stroke="{INK}" stroke-width="6"/><path d="M128 110 Q140 124 128 130 Q116 136 128 150" fill="none" stroke="{INK}" stroke-width="6" stroke-linecap="round"/>
<rect x="100" y="208" width="56" height="16" rx="4" fill="{INK}"/>
<path d="M118 224 L114 250 M128 224 L128 252 M138 224 L142 250" stroke="#e8b830" stroke-width="4" stroke-linecap="round"/>
''', "#4a3346")

# Daruma
A["fire"] = svg("#f2e3c4", f'''
<path d="M128 26 Q212 26 212 138 Q212 228 128 228 Q44 228 44 138 Q44 26 128 26 Z" fill="#cf2f2f" stroke="{INK}" stroke-width="5"/>
<path d="M128 60 Q182 60 182 116 Q182 168 128 168 Q74 168 74 116 Q74 60 128 60 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="4"/>
<circle cx="104" cy="110" r="16" fill="#fff" stroke="{INK}" stroke-width="4"/><circle cx="104" cy="110" r="8" fill="{INK}"/>
<circle cx="152" cy="110" r="16" fill="#fff" stroke="{INK}" stroke-width="4"/>
<path d="M86 88 Q104 80 120 90 M136 90 Q152 80 170 88" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>
<path d="M98 140 Q112 132 128 142 Q144 132 158 140 Q150 152 128 150 Q106 152 98 140 Z" fill="{INK}"/>
<path d="M88 192 Q128 176 168 192" fill="none" stroke="#e8b830" stroke-width="7" stroke-linecap="round"/>
<path d="M100 208 Q114 200 128 208 Q142 216 156 208" fill="none" stroke="#e8b830" stroke-width="5" stroke-linecap="round"/>
''', "#fbf1dc")

# Koi
A["wave"] = svg("#1f6f87", f'''
<path d="M0 200 Q40 180 80 200 T160 200 T256 196 L256 256 L0 256 Z" fill="#185a6e"/>
<path d="M60 70 Q128 30 176 92 Q204 128 196 168 Q160 140 120 150 Q70 160 54 118 Q46 90 60 70 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M190 156 Q226 150 240 120 Q224 168 238 204 Q214 182 192 176 Z" fill="#e8592f" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M92 64 Q128 50 150 76 Q128 96 104 88 Z" fill="#e8592f"/>
<path d="M140 112 Q168 104 182 128 Q162 140 146 130 Z" fill="#e8592f"/>
<path d="M120 150 Q118 176 96 188 Q104 166 100 152 Z" fill="#e8592f" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<circle cx="76" cy="90" r="7" fill="{INK}"/>
<path d="M56 112 Q40 124 30 140 M60 120 Q50 136 48 152" fill="none" stroke="{INK}" stroke-width="3" stroke-linecap="round"/>
<path d="M40 40 Q56 30 72 40 M196 40 Q212 30 228 40" fill="none" stroke="#9fd3df" stroke-width="4" stroke-linecap="round"/>
''', "#2d8aa6")

# Mount Fuji
A["mountain"] = svg("#f3b47a", f'''
<circle cx="70" cy="70" r="34" fill="#d4343f"/>
<path d="M0 224 L92 106 Q128 92 164 106 L256 224 Z" fill="#3d5a80" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M92 106 Q128 92 164 106 L190 140 L172 132 L158 146 L140 132 L124 148 L110 132 L94 146 L82 132 L66 140 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M150 70 Q180 62 210 70 Q232 64 246 74" fill="none" stroke="#f6f1e7" stroke-width="6" stroke-linecap="round"/>
<rect x="0" y="222" width="256" height="34" fill="#2b3f5c"/>
<path d="M20 238 Q40 230 60 238 M150 240 Q170 232 190 240" fill="none" stroke="#9fb6d4" stroke-width="4" stroke-linecap="round"/>
''', "#f8d2a2")

# Onigiri
A["snow"] = svg("#8bbf9f", f'''
<path d="M128 40 Q148 40 192 128 Q226 196 188 206 Q128 220 68 206 Q30 196 64 128 Q108 40 128 40 Z" fill="#fdfbf5" stroke="{INK}" stroke-width="5" stroke-linejoin="round"/>
<path d="M82 160 L174 160 Q186 186 184 204 Q128 216 72 204 Q70 186 82 160 Z" fill="#263228" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<circle cx="108" cy="124" r="7" fill="{INK}"/><circle cx="148" cy="124" r="7" fill="{INK}"/>
<path d="M118 138 Q128 148 138 138" fill="none" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>
<ellipse cx="94" cy="142" rx="10" ry="6" fill="#f2a7b4"/><ellipse cx="162" cy="142" rx="10" ry="6" fill="#f2a7b4"/>
<circle cx="112" cy="80" r="3" fill="#e6dfcf"/><circle cx="146" cy="96" r="3" fill="#e6dfcf"/><circle cx="96" cy="108" r="3" fill="#e6dfcf"/>
''', "#a9d6b8")

# Origami crane
A["bird"] = svg("#3a7d6b", f'''
<circle cx="190" cy="66" r="26" fill="#f6eccf" opacity="0.9"/>
<path d="M128 146 L56 52 L116 156 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M128 146 L86 60 L116 156 Z" fill="#e2d9c6" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>
<path d="M128 146 L214 44 L142 156 Z" fill="#f6f1e7" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M128 146 L176 58 L142 156 Z" fill="#e2d9c6" stroke="{INK}" stroke-width="3" stroke-linejoin="round"/>
<path d="M104 166 L46 118 L60 116 L112 160 Z" fill="#d4343f" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M46 118 L36 140 L54 120 Z" fill="#d4343f" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M152 166 L222 124 L212 118 L144 160 Z" fill="#d4343f" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M100 166 L128 144 L156 166 L128 196 Z" fill="#b82a33" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M128 144 L128 196" stroke="{INK}" stroke-width="3"/>
<path d="M0 222 Q64 210 128 222 T256 220 L256 256 L0 256 Z" fill="#2c6153"/>
''', "#4c9a85")

# Katana
A["sword"] = svg("#2e2a36", f'''
<circle cx="128" cy="128" r="92" fill="#d4343f" opacity="0.9"/>
<g transform="rotate(-40 128 128)">
<path d="M128 18 Q136 70 134 150 L122 150 Q124 70 128 18 Z" fill="#e7ecf2" stroke="{INK}" stroke-width="4" stroke-linejoin="round"/>
<path d="M128 30 Q131 80 129 148" fill="none" stroke="#a9b4c2" stroke-width="2"/>
<ellipse cx="128" cy="156" rx="24" ry="8" fill="#c9a227" stroke="{INK}" stroke-width="4"/>
<rect x="121" y="162" width="14" height="72" rx="4" fill="#1d1a24" stroke="{INK}" stroke-width="3"/>
''' + "".join(f'<path d="M128 {168+i*12} L134 {174+i*12} L128 {180+i*12} L122 {174+i*12} Z" fill="#f6f1e7"/>' for i in range(5)) + '''
</g>
''', "#3e3848")

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for k, v in A.items():
    open(f"{out}/{k}.svg", "w").write(v)
    cairosvg.svg2png(bytestring=v.encode(), write_to=f"{out}/{k}.png", output_width=256, output_height=256)
print(list(A))
