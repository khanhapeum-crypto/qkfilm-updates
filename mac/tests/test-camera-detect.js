// node tools/test-camera-detect.js — reading the device lists of Windows and macOS.
const assert = require('assert'), d = require('../camera-detect');
const w = d.fromWindows(['Canon EOS R6m2\tUSB\\VID_04A9&PID_330B\\5&1A2B', 'USB Composite Device\tUSB\\VID_1004&PID_633E\\LM', 'Canon EOS R6m2\tUSB\\VID_04A9&PID_330B&MI_00\\7&3', ''].join('\r\n'));
assert.deepStrictEqual(w, { found: [{ usb: 0x330b, model: 'Canon EOS R6m2' }], broken: false });
assert.strictEqual(d.fromWindows('Unknown USB Device (Device Descriptor Request Failed)\tUSB\\VID_0000&PID_0002\\5&3').broken, true);
const m = d.fromMac(`+-o Root  <class IORegistryEntry>
  +-o AppleUSBXHCI Root Hub Simulation@00000000
  | { "idProduct" = 32775
  |   "idVendor" = 1452 }
  +-o Canon Digital Camera@01100000  <class IOUSBHostDevice>
    { "USB Product Name" = "Canon Digital Camera"
      "idProduct" = 13091
      "USB Serial Number" = "123456789"
      "idVendor" = 1193 }`);
assert.deepStrictEqual(m.found, [{ usb: 0x3323, model: 'Canon Digital Camera' }]); assert(!JSON.stringify(m).includes('123456789'));
d.detect().then((r) => { assert.strictEqual(r.supported, ['win32', 'darwin'].includes(process.platform)); console.log(`  ✓ device lists read; on this computer: ${r.cameras.length ? r.cameras.map((c) => c.model).join() : 'no Canon camera'}${r.broken ? ', one device with a bad cable' : ''}\ncamera-detect: 1 checks passed`); });
