import sys
# Writes app/admin/(protected)/admin-dark.css. Run: python3 scripts/generate-admin-dark-css.py "app/admin/(protected)/admin-dark.css"
out_path = sys.argv[1]

S = '.admin-root[data-admin-theme="dark"] .admin-main'
rules = []
def esc(cls):
    return cls.replace(':', '\\:').replace('/', '\\/').replace('.', '\\.')
def r(cls, decl, hover=False):
    sel = f"{S} .{esc(cls)}" + (":hover" if hover else "")
    rules.append(f"{sel} {{ {decl} }}")

NEUTRALS = ['slate', 'gray']
# Text: keep hierarchy, light on dark. 300/200/white stay as they are.
TEXT = {'950': '#f1f5f9', '900': '#f1f5f9', '800': '#e2e8f0', '700': '#cbd5e1', '600': '#b4c0cf', '500': '#9aa7b8', '400': '#7d8a9d'}
BG = {'50': '#172033', '100': '#1e293b', '200': '#334155', '300': '#475569', '700': '#475569', '800': '#475569', '900': '#334155'}
HOVER_BG = {'50': 'rgba(30, 41, 59, 0.6)', '100': '#1e293b', '200': '#334155', '300': '#475569', '700': '#52627a', '800': '#475569'}
BORDER = {'50': '#1e293b', '100': '#1e293b', '200': '#273449', '300': '#334155', '400': '#475569', '900': '#475569'}
for n in NEUTRALS:
    for k, v in TEXT.items():
        r(f'text-{n}-{k}', f'color: {v}')
        r(f'hover:text-{n}-{k}', f'color: {v}', hover=True)
    for k, v in BG.items():
        r(f'bg-{n}-{k}', f'background-color: {v}')
    for k, v in HOVER_BG.items():
        r(f'hover:bg-{n}-{k}', f'background-color: {v}', hover=True)
    for a in ('60', '70', '50'):
        r(f'hover:bg-{n}-50/{a}', 'background-color: rgba(30, 41, 59, 0.6)', hover=True)
        r(f'bg-{n}-50/{a}', 'background-color: rgba(23, 32, 51, 0.7)')
    for k, v in BORDER.items():
        r(f'border-{n}-{k}', f'border-color: {v}')
        r(f'hover:border-{n}-{k}', f'border-color: {v}', hover=True)
        rules.append(f"{S} .{esc(f'divide-{n}-{k}')} > :not(:last-child) {{ border-color: {v} }}")
    rules.append(f"{S} .{esc(f'divide-{n}-200/70')} > :not(:last-child) {{ border-color: #273449 }}")

# White surfaces become the dark card colour.
r('bg-white', 'background-color: #0f172a')
for a, alpha in (('95', 0.95), ('60', 0.6), ('20', 0.2)):
    r(f'bg-white/{a}', f'background-color: rgba(15, 23, 42, {alpha})')

# Colour tints: pastel backgrounds become translucent, dark text becomes light.
HUES = {
    'red': ('#fecaca', '#fca5a5', '#f87171', '239, 68, 68'),
    'orange': ('#fed7aa', '#fdba74', '#fb923c', '249, 115, 22'),
    'amber': ('#fde68a', '#fcd34d', '#fbbf24', '245, 158, 11'),
    'yellow': ('#fef08a', '#fde047', '#facc15', '234, 179, 8'),
    'lime': ('#d9f99d', '#bef264', '#a3e635', '132, 204, 22'),
    'green': ('#bbf7d0', '#86efac', '#4ade80', '34, 197, 94'),
    'emerald': ('#a7f3d0', '#6ee7b7', '#34d399', '16, 185, 129'),
    'teal': ('#99f6e4', '#5eead4', '#2dd4bf', '20, 184, 166'),
    'cyan': ('#a5f3fc', '#67e8f9', '#22d3ee', '6, 182, 212'),
    'sky': ('#bae6fd', '#7dd3fc', '#38bdf8', '14, 165, 233'),
    'blue': ('#bfdbfe', '#93c5fd', '#60a5fa', '59, 130, 246'),
    'indigo': ('#c7d2fe', '#a5b4fc', '#818cf8', '99, 102, 241'),
    'violet': ('#ddd6fe', '#c4b5fd', '#a78bfa', '139, 92, 246'),
    'purple': ('#e9d5ff', '#d8b4fe', '#c084fc', '168, 85, 247'),
    'fuchsia': ('#f5d0fe', '#f0abfc', '#e879f9', '217, 70, 239'),
    'pink': ('#fbcfe8', '#f9a8d4', '#f472b6', '236, 72, 153'),
    'rose': ('#fecdd3', '#fda4af', '#fb7185', '244, 63, 94'),
}
for h, (c200, c300, c400, rgb) in HUES.items():
    for k, a in (('50', 0.10), ('100', 0.16), ('200', 0.26)):
        r(f'bg-{h}-{k}', f'background-color: rgba({rgb}, {a})')
        r(f'hover:bg-{h}-{k}', f'background-color: rgba({rgb}, {a + 0.08:.2f})', hover=True)
    for k, a in (('50', 0.18), ('100', 0.22), ('200', 0.32), ('300', 0.45)):
        r(f'border-{h}-{k}', f'border-color: rgba({rgb}, {a})')
    for k, c in (('600', c400), ('700', c300), ('800', c300), ('900', c200), ('950', c200)):
        r(f'text-{h}-{k}', f'color: {c}')
        r(f'hover:text-{h}-{k}', f'color: {c}', hover=True)
    r(f'hover:text-{h}-500', f'color: {c400}', hover=True)
    for a in ('40', '50', '60'):
        r(f'bg-{h}-50/{a}', f'background-color: rgba({rgb}, 0.08)')
        r(f'hover:bg-{h}-50/{a}', f'background-color: rgba({rgb}, 0.14)', hover=True)
    for a in ('70', '80'):
        r(f'text-{h}-800/{a}', f'color: color-mix(in srgb, {c300} {a}%, transparent)')

header = '''/*
 * Admin dark mode. Generated from the colours the admin pages use (bg-white, slate/gray greys and
 * pastel tints), remapped for a dark background. Applies only inside the admin main area when
 * AdminThemeScript / AdminThemeToggle set data-admin-theme="dark" on .admin-root; the sidebar is
 * already dark and the public site is untouched. Unlayered on purpose: it beats Tailwind's
 * @layer utilities. Regenerate rather than hand-editing if the admin palette changes.
 */
.admin-root[data-admin-theme="dark"] {
  background-color: #020617;
}
.admin-root[data-admin-theme="dark"] .admin-main {
  color-scheme: dark;
  color: #e2e8f0;
}
.admin-root[data-admin-theme="dark"] .admin-main :is(input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"]), select, textarea) {
  background-color: #0b1222;
  color: #e2e8f0;
  border-color: #334155;
}
.admin-root[data-admin-theme="dark"] .admin-main :is(input, textarea)::placeholder {
  color: #64748b;
}
'''
with open(out_path, 'w') as f:
    f.write(header + '\n'.join(rules) + '\n')
print(len(rules), 'rules')
