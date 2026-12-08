# jts_vendor.py: setjmp-free rewrite of the frozen JTS TU for wasm32.
# Freestanding wasm clang rejects __builtin_setjmp/longjmp, so the b4_rewind
# protocol (runtime.h enter/leave + 1 RTS-site longjmp + 4 bank7 call sites
# wrapping noreturn b7_L8000) becomes a flag protocol:
#   enter/leave keep names/signatures, setjmp state replaced by b4_rewind_fired;
#   RTS site: longjmp -> { fired=1; return; };
#   4 sites: after b7_L8000(), fired ? (clear, skip epilogue) : (S+=2, leave);
#   blanket: after every other bare lifted call, `if (fired) return;`
#   (void-safe; lifted code holds no live C locals across calls).
# Traps: __builtin_trap() -> jts_trap(__func__) (record + unreachable).
# Rest-of-line rule for the blanket: skip when the remainder is `return;...`
# or `}...` (nothing to skip); patch before `break;` (must skip the switch
# tail); site lines excluded (handled explicitly).
import re
RT = 'build/vendor_jts/runtime.h'
TU = 'build/vendor_jts/combined_jts.c'
s = open(RT).read()
assert s.count('#include <setjmp.h>') == 1
s = s.replace('#include <setjmp.h>', '/* setjmp removed for wasm: flag protocol below */')
old_blk = 'static jmp_buf b4_rewind_jb[4];'
assert s.count(old_blk) == 1
s = s.replace(old_blk, 'static int b4_rewind_fired = 0;')
old_enter = '''    if (setjmp(b4_rewind_jb[b4_rewind_depth]) == 0) {
        b4_rewind_ret[b4_rewind_depth] = ((hi << 8) | lo) & 0xFFFF;
        b4_rewind_depth++;
        return 0;
    }
    return 1;'''
new_enter = '''    b4_rewind_ret[b4_rewind_depth] = ((hi << 8) | lo) & 0xFFFF;
    b4_rewind_depth++;
    return 0;'''
assert s.count(old_enter) == 1
s = s.replace(old_enter, new_enter)
open(RT, 'w').write(s)
print('runtime.h: setjmp-free')
s = open(TU).read()
old_rts = 'b4_rewind_depth--; longjmp(b4_rewind_jb[b4_rewind_depth], 1);'
assert s.count(old_rts) == 1
s = s.replace(old_rts, 'b4_rewind_depth--; b4_rewind_fired = 1; return;')
site_re = re.compile(r'if \(!b4_rewind_enter\((0x[0-9A-F]+), (0x[0-9A-F]+)\)\) \{ (stk\[S\] = 0x[0-9A-F]+; S = \(uint8_t\)\(S - 1\); stk\[S\] = 0x[0-9A-F]+; S = \(uint8_t\)\(S - 1\);) b7_L8000\(\); S = \(uint8_t\)\(S \+ 2\); b4_rewind_leave\(\); \}')
s2, n = site_re.subn(lambda m: 'if (!b4_rewind_enter(%s, %s)) { %s b7_L8000(); if (b4_rewind_fired) { b4_rewind_fired = 0; } else { S = (uint8_t)(S + 2); b4_rewind_leave(); } }' % (m.group(1), m.group(2), m.group(3)), s)
assert n == 4, n
s = s2
print('sites rewritten: 4')
ntrap = s.count('__builtin_trap();')
s = s.replace('__builtin_trap();', 'jts_trap(__func__);')
print('traps rewritten:', ntrap)
# musttail FIRST (pristine tail calls, same-line and split-line forms alike):
# game-level branches/JMPs lift as C call+return chains; deep gameplay loops
# recurse hundreds deep and overflow the browser wasm stack at -O0. Lifted
# functions hold no live C locals across calls, so every tail-position game
# call is a pure jump: force tail-call lowering (return_call on wasm).
tail_re = re.compile(r'\b(b7_[A-Za-z0-9_]+)\(\);\s*return;')
s, ntail = tail_re.subn(r'__attribute__((musttail)) return \1();', s)
print('musttail jumps:', ntail)
call_re = re.compile(r'([A-Za-z_][A-Za-z0-9_]*\(\);)')
skip_re = re.compile(r'^\s*(return;|\})')
out = []
nblank = 0
for ln in s.split('\n'):
    if 'b4_rewind_enter' in ln or 'musttail' in ln:
        out.append(ln)
        continue
    m = call_re.search(ln)
    if m and not skip_re.match(ln[m.end():]):
        ln = ln[:m.end()] + ' if (b4_rewind_fired) return;' + ln[m.end():]
        nblank += 1
    out.append(ln)
s = '\n'.join(out)
print('blanket checks:', nblank)
# ---- stats hook payload (jts_stats_hook_applied) ----
# Editor-driven stats (same hook idea as BM patch_hook7): lifted HP/lives
# immediates + all three lifted damage paths become sticky-global reads with
# stock defaults / passthrough (bit-identical with no pack). nmi_pc-anchored:
# unrelated 0x0F/0x03 uses are untouched. Counts asserted; relift coverage
# changes fail loudly.
hp_anchors = ['0xC093', '0xDE14', '0x8093', '0xE858']
n_hp = 0
for _a in hp_anchors:
    _pat = re.compile(r'(nmi_pc = ' + _a + r';\nnmi_poll\("[^"]+"\);\n)A = 0x0F; setZN\(A\);')
    s, _n = _pat.subn(r'\1A = jts_hp_max; setZN(A);', s)
    assert _n == 1, (_a, _n)
    n_hp += _n
print('stats hp inits:', n_hp)
_pat = re.compile(r'(nmi_pc = 0xE854;\nnmi_poll\("[^"]+"\);\n)\{ uint8_t _m = 0x0F;')
s, _n = _pat.subn(r'\1{ uint8_t _m = jts_hp_max;', s)
assert _n == 1, _n
print('stats hp clamp cmp: 1')
lv_anchors = ['0xDBCA', '0xDBE2', '0xDE18']
n_lv = 0
for _a in lv_anchors:
    _pat = re.compile(r'(nmi_pc = ' + _a + r';\nnmi_poll\("[^"]+"\);\n)A = 0x03; setZN\(A\);')
    s, _n = _pat.subn(r'\1A = jts_lives_init; setZN(A);', s)
    assert _n == 1, (_a, _n)
    n_lv += _n
print('stats lives inits:', n_lv)
_old_dec = '{ uint8_t _v = (uint8_t)(RD(0xB0) - 1); WR(0xB0, _v); setZN(_v); }\ncycles += 5;\nnmi_pc = 0x9E6F;\nnmi_poll("b6_entry_9E4D");\n{ uint8_t _v = (uint8_t)(RD(0xB0) - 1); WR(0xB0, _v); setZN(_v); }'
_new_dec = '{ uint8_t _k; uint8_t _nd = jts_dmg_ovr ? jts_dmg : 2; for (_k = 0; _k < _nd; _k++) { uint8_t _v = (uint8_t)(RD(0xB0) - 1); WR(0xB0, _v); } setZN(RD(0xB0)); }'
assert s.count(_old_dec) == 1, s.count(_old_dec)
s = s.replace(_old_dec, _new_dec)
print('stats stage-1 damage: hooked')
_pat = re.compile(r'(nmi_pc = 0xAD38;\nnmi_poll\("b6_LAD35"\);\n)\{ uint8_t _m = RD\(0x03\);')
s, _n = _pat.subn(r'\1{ uint8_t _m = jts_dmg_ovr ? jts_dmg : RD(0x03);', s)
assert _n == 1, _n
print('stats LAD35 damage: hooked')
_pat = re.compile(r'(nmi_pc = 0xEA39;\nnmi_poll\("b7_LEA36"\);\n)\{ uint8_t _m = RD\(0x0000\);')
s, _n = _pat.subn(r'\1{ uint8_t _m = jts_dmg_ovr ? jts_dmg : RD(0x0000);', s)
assert _n == 1, _n
print('stats LEA36 damage: hooked')
_pat = re.compile(r'(nmi_pc = 0xE852;\nnmi_poll\("b7_LE846"\);\n\{ uint8_t _m = )0x02;')
s, _n = _pat.subn(r'\g<1>jts_heal;', s)
assert _n == 1, _n
print('stats heal step: hooked')

open(TU, 'w').write(s)
