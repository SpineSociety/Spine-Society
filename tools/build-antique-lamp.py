#!/usr/bin/env python3
"""Writes the original, project-authored front-facing picture lamp (mirrored by construction)."""
import math, pathlib

W, CX = 420, 210
DARK, LIGHT = "#2b1d0c", "#d9bd7e"

def engraved(d, w=1.1):
    # A cut line: dark groove with a thin lit lip just below it.
    return (f'<path d="{d}" transform="translate(0 .9)" stroke="{LIGHT}" stroke-opacity=".6" stroke-width="{w*.7:.2f}"/>'
            f'<path d="{d}" stroke="{DARK}" stroke-opacity=".88" stroke-width="{w}"/>')

def leaf(x, y, ang, length, width):
    a = math.radians(ang); c, s = math.cos(a), math.sin(a)
    p = lambda u, v: f"{x+u*c-v*s:.1f} {y+u*s+v*c:.1f}"
    out = f"M{p(0,0)}C{p(length*.3,-width)} {p(length*.75,-width*.8)} {p(length,0)}C{p(length*.7,width*.35)} {p(length*.35,width*.55)} {p(0,0)}Z"
    return engraved(out, .95) + engraved(f"M{p(length*.12,0)}Q{p(length*.5,-width*.18)} {p(length*.82,-width*.05)}", .7)

def half_vine():
    g = engraved("M206 86C190 74 176 74 164 84S138 96 124 86S101 72 91 81C84 88 90 96 98 92C103 89 101 83 96 85", 1.35)
    g += engraved("M164 84C160 74 148 72 145 79C143 85 150 87 152 82", 1.0)
    g += engraved("M124 86C121 96 110 97 108 91", 1.0)
    for args in [(196,79.5,-152,17,6.5),(184,76.5,150,15,5),(171,79,-138,15,6),(155,90,28,0,0),
                 (152,91,158,17,6.5),(137,93,-150,14,5.5),(130,90,138,13,5),(113,77,-166,16,6),(106,76,154,13,4.5),(204,84,128,13,5)]:
        if args[3]: g += leaf(*args)
    for x, y in [(178,89),(142,77),(84,75),(117,94)]:
        g += f'<circle cx="{x}" cy="{y}" r="1.7" fill="{DARK}" opacity=".8"/><circle cx="{x-.4}" cy="{y-.5}" r=".7" fill="{LIGHT}"/>'
    return g

def beads(x0, x1, y, step, r):
    n = int((x1-x0)//step)
    return "".join(f'<circle cx="{x0+i*step:.1f}" cy="{y}" r="{r}" fill="url(#bead)"/>' for i in range(n+1))

def mirror(body):
    return body + f'<g transform="translate({W} 0) scale(-1 1)">{body}</g>'

def collar(x):
    return (f'<rect x="{x}" y="63" width="11" height="46" rx="3.5" fill="url(#turned)" stroke="{DARK}" stroke-width=".9"/>'
            + "".join(f'<circle cx="{x+5.5}" cy="{y}" r="2" fill="url(#bead)"/>' for y in range(68, 106, 6)))

end_cap = (f'<path d="M50 62H42C40 66 36 68 31 70C25 73 22 79 22 86S25 99 31 102C36 104 40 106 42 110H50Z" fill="url(#turned)" stroke="{DARK}" stroke-width="1"/>'
    f'<path d="M42 63V109M35 69V103" stroke="{DARK}" stroke-width="1.2" opacity=".75"/><path d="M45 65V107M38 70V102" stroke="{LIGHT}" stroke-width=".9" opacity=".6"/>'
    f'<path d="M23 80C18 79 17 82 15 82C12 79 7 81 7 86S12 93 15 90C17 90 18 93 23 92Z" fill="url(#turned)" stroke="{DARK}" stroke-width=".9"/>'
    + "".join(engraved(f"M33 {y}Q27 {y+(86-y)*.25:.0f} 26 86", .8) for y in (73, 79, 93, 99)))

petals = "".join(
    f'<path transform="rotate({a} 210 29)" d="M210 20C205 15 204 9 210 4C216 9 215 15 210 20Z" fill="url(#plate)" stroke="{DARK}" stroke-width=".8"/>'
    f'<path transform="rotate({a} 210 29)" d="M210 19V7" stroke="{DARK}" stroke-width=".7" opacity=".8"/>' for a in range(0, 360, 45))
ring = "".join(f'<circle cx="{210+16.2*math.cos(math.radians(a)):.1f}" cy="{29+16.2*math.sin(math.radians(a)):.1f}" r="1.5" fill="url(#bead)"/>' for a in range(0, 360, 18))

bracket = (f'<path d="M205 49C188 51 172 46 173 37C174 30 184 30 184 36C184 40 179 41 178 37" stroke="{DARK}" stroke-width="5.4" fill="none"/>'
    f'<path d="M205 49C188 51 172 46 173 37C174 30 184 30 184 36C184 40 179 41 178 37" stroke="url(#turned)" stroke-width="3.4" fill="none"/>'
    f'<path d="M204 48C189 49 176 45 175 38" stroke="{LIGHT}" stroke-width=".8" opacity=".7" fill="none"/>')

svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} 118" fill="none" stroke-linecap="round" stroke-linejoin="round">
<defs>
<linearGradient id="shade" x1="0" y1="66" x2="0" y2="106" gradientUnits="userSpaceOnUse">
<stop stop-color="#33240f"/><stop offset=".12" stop-color="#7c6134"/><stop offset=".26" stop-color="#c2a466"/><stop offset=".36" stop-color="#9c7f48"/>
<stop offset=".62" stop-color="#6e5429"/><stop offset=".84" stop-color="#3f2d14"/><stop offset=".94" stop-color="#8a6c39"/><stop offset="1" stop-color="#3a2810"/></linearGradient>
<linearGradient id="turned" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4a3617"/><stop offset=".25" stop-color="#bfa064"/><stop offset=".55" stop-color="#77592c"/><stop offset=".82" stop-color="#39280f"/><stop offset="1" stop-color="#80622f"/></linearGradient>
<linearGradient id="plate" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#bb9d61"/><stop offset=".45" stop-color="#7b5e30"/><stop offset="1" stop-color="#3b2a11"/></linearGradient>
<radialGradient id="bead" cx=".35" cy=".3" r=".75"><stop stop-color="#e7cd91"/><stop offset=".5" stop-color="#8b6c38"/><stop offset="1" stop-color="#2d1f0c"/></radialGradient>
<linearGradient id="ends" x1="50" y1="0" x2="370" y2="0" gradientUnits="userSpaceOnUse"><stop stop-color="#140c03" stop-opacity=".55"/><stop offset=".16" stop-color="#140c03" stop-opacity="0"/><stop offset=".84" stop-color="#140c03" stop-opacity="0"/><stop offset="1" stop-color="#140c03" stop-opacity=".55"/></linearGradient>
<filter id="patina" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
<feTurbulence type="fractalNoise" baseFrequency=".09 .16" numOctaves="4" seed="11" result="n"/>
<feColorMatrix in="n" type="matrix" values="0 0 0 0 .13  0 0 0 0 .12  0 0 0 0 .05  2.6 0 0 0 -1.05" result="stain"/>
<feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="5" result="g"/>
<feColorMatrix in="g" type="matrix" values="0 0 0 0 .95  0 0 0 0 .82  0 0 0 0 .52  0 1.5 0 0 -.72" result="grain"/>
<feMerge result="m"><feMergeNode in="stain"/><feMergeNode in="grain"/></feMerge>
<feComposite in="m" in2="SourceAlpha" operator="in"/>
</filter>
</defs>
{mirror(bracket)}
<path d="M205 40H215L213.5 66H206.5Z" fill="url(#turned)" stroke="{DARK}" stroke-width=".9"/>
<path d="M207.5 43V64" stroke="{LIGHT}" stroke-width="1" opacity=".65"/>
{petals}
<circle cx="210" cy="29" r="18" fill="url(#plate)" stroke="{DARK}" stroke-width="1.1"/>{ring}
<circle cx="210" cy="29" r="11.5" fill="url(#plate)" stroke="{DARK}" stroke-width="1"/>
{"".join(f'<path transform="rotate({a} 210 29)" d="M210 26C207 23 208 20 210 18.5C212 20 213 23 210 26" stroke="{DARK}" stroke-width=".9"/>' for a in range(0,360,60))}
<circle cx="210" cy="29" r="4" fill="url(#bead)" stroke="{DARK}" stroke-width=".7"/>
<ellipse cx="210" cy="49" rx="8" ry="6" fill="url(#turned)" stroke="{DARK}" stroke-width=".9"/>
<path d="M199 66C200 58 204 57 210 57S220 58 221 66Z" fill="url(#turned)" stroke="{DARK}" stroke-width=".9"/>
<rect x="50" y="66" width="320" height="40" rx="5" fill="url(#shade)" stroke="{DARK}" stroke-width="1.1"/>
<rect x="50" y="66" width="320" height="40" rx="5" filter="url(#patina)" fill="#000"/>
<rect x="50" y="66" width="320" height="40" rx="5" fill="url(#ends)"/>
<path d="M64 69.5H356M64 75H356M64 101H356" stroke="{DARK}" stroke-width="1" opacity=".75"/>
<path d="M64 70.8H356M64 102.3H356" stroke="{LIGHT}" stroke-width=".8" opacity=".55"/>
{beads(68, 352, 72.4, 5.68, 1.7)}
{mirror(half_vine())}
<g>{engraved("M210 99V88M210 88C203 86 201 80 204 76C206 80 208 81 210 81C212 81 214 80 216 76C219 80 217 86 210 88Z", 1.2)}{engraved("M210 81C206 79 207 75 210 72C213 75 214 79 210 81Z", 1)}{leaf(210,97,-150,13,5)}{leaf(210,97,-30,13,-5)}</g>
{mirror(collar(50) + end_cap)}
<path d="M56 108.5H364" stroke="#ffe4ae" stroke-width="3.2" opacity=".88"/>
<path d="M70 112H350" stroke="#ffd990" stroke-width="2" opacity=".4"/>
</svg>
'''
pathlib.Path(__file__).resolve().parent.parent.joinpath("assets/dog-eared-room/antique-picture-lamp.svg").write_text(svg)
