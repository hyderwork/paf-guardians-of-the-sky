// Downloads the voice model (Kokoro-82M, 8 bit, Apache-2.0, 88 MB) that speaks player names. It is too big for the repository.
import fs from 'node:fs'; import { createHash } from 'node:crypto';
const F = new URL('../server/voice/names.onnx', import.meta.url), SHA = '6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb'; const ok = () => fs.existsSync(F) && createHash('sha256').update(fs.readFileSync(F)).digest('hex') === SHA;
if (!ok()) { const r = await fetch('https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx'); if (!r.ok) throw new Error('voice model: ' + r.status); fs.writeFileSync(F, Buffer.from(await r.arrayBuffer())); if (!ok()) throw new Error('voice model: wrong checksum'); } console.log('voice model ready');
