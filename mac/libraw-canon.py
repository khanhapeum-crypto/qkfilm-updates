# Adds newer Canon bodies to LibRaw 0.22.3: EOS R6 Mark III, R50 V, C50 (values from LibRaw's own development tree, commit 81b02b2)
# and EOS R6 V, which LibRaw does not list yet: it is read like the R6 Mark III, so its colour is approximate.
# usage: libraw-canon.py <LibRaw-0.22.3 folder>     Safe to run again.
import os, sys
root = sys.argv[1]
def edit(name, pairs):
    path = os.path.join(root, *name.split('/'))
    data = open(path, 'rb').read(); crlf = b'\r\n' in data
    text = data.replace(b'\r\n', b'\n').decode('latin-1')
    if 'QKFilm: newer Canon' in text: print('=', name); return
    for old, new in pairs:
        if text.count(old) != 1: sys.exit('%s: found %d times: %s' % (name, text.count(old), old[:60]))
        text = text.replace(old, new)
    text += '\n/* QKFilm: newer Canon bodies added by libraw-canon.py */\n'
    open(path, 'wb').write((text.replace('\n', '\r\n') if crlf else text).encode('latin-1')); print('+', name)

edit('internal/libraw_cameraids.h', [(
    '#define CanonID_EOS_R100 ',
    '#define CanonID_EOS_C50           (0x40000000ULL + 0x227ULL)\n#define CanonID_EOS_R50_V         (0x80000000ULL + 0x516ULL)\n#define CanonID_EOS_R6_Mark_III   (0x80000000ULL + 0x518ULL)\n#define CanonID_EOS_R100 ')])
edit('src/metadata/normalize_model.cpp', [(
    '      { CanonID_EOS_R100,          "EOS R100"}\n',
    '      { CanonID_EOS_R100,          "EOS R100"},\n      { CanonID_EOS_R50_V,         "EOS R50 V"},\n      { CanonID_EOS_R6_Mark_III,   "EOS R6 Mark III"}\n')])
SAME = '{ 8309, -1786, -1095, -4851, 12736,  2353,  -956,  1911,  5534 } },\n'
row = lambda name, m=SAME: '\t{ LIBRAW_CAMERAMAKER_Canon, "%s", 0, 0,\n\t  %s' % (name, m)
edit('src/tables/colordata.cpp', [(
    '\t{ LIBRAW_CAMERAMAKER_Canon, "EOS R100", 0, 0,',
    row('EOS R50 V', '{ 9089, -1810, -1209, -4294, 12116, 2454, -498, 1862, 4923 } },\n') + row('EOS R6 Mark III') + row('EOS R6m3') + row('EOS R6 V') + row('EOS R6V') + row('EOS C50')
    + '\t{ LIBRAW_CAMERAMAKER_Canon, "EOS R100", 0, 0,')])
edit('src/metadata/identify.cpp', [(
    '\t  { 6160, 4144, 128, 120, 0, 0}, // EOS R1, FF\n',
    '\t  { 6160, 4144, 128, 120, 0, 0}, // EOS R1, FF\n\t  { 7144, 4760, 158, 96, 0, 0}, // EOS C50, R6 Mark III\n\t  { 4512, 2994, 160, 96, 0, 0}, // EOS R6 Mark III crop\n')])
NEW = '''fseek(ifp, save1 + ((0x006d+0x0001) << 1), SEEK_SET);
        Canon_WBpresets(2, 2);
        fseek(ifp, save1 + ((0x0069+0x00d7) << 1), SEEK_SET);
        Canon_WBCTpresets(0);
        offsetChannelBlackLevel2 = save1 + ((0x0069+0x0116) << 1);
        offsetChannelBlackLevel  = save1 + ((0x0069+0x0227) << 1);
        offsetWhiteLevels        = save1 + ((0x0069+0x022b) << 1);
        break;
      }
'''
edit('src/metadata/canon.cpp', [(
    '      imCanon.ColorDataVer = 11;\n      AsShot_Auto_MeasuredWB(0x0069);\n',
    '      imCanon.ColorDataVer = 11;\n      AsShot_Auto_MeasuredWB(0x0069);\n      if (imCanon.ColorDataSubVer >= 64) // R50 V: 65, R6 Mark III and C50: 66\n      {\n        ' + NEW), (
    '      imCanon.ColorDataSubVer = get2();\n      break;\n    }\n\n    if (offsetChannelBlackLevel)',
    '''      imCanon.ColorDataSubVer = get2();
      if (imCanon.ColorDataSubVer >= 64 && imCanon.ColorDataSubVer < 100) // a newer body: every one since 2024 keeps this layout
      {
        fseek(ifp, -2, SEEK_CUR);
        AsShot_Auto_MeasuredWB(0x0069);
        ''' + NEW + '''      break;
    }

    if (offsetChannelBlackLevel)''')])