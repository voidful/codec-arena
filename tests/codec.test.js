const test = require("node:test");
const assert = require("node:assert/strict");
const {openSync, closeSync, readSync, fstatSync} = require("node:fs");
const path = require("node:path");
const pcm = require("../codecs");

// Signed PCM test vectors cross-checked with Python 3.12 audioop.
const samples = Int16Array.from([0, 1, -1, 123, -487, 10000, -10000, 32767, -32768, 15]);

test("μ-law codewords and reconstructed PCM", () => {
    assert.deepEqual(Array.from(samples, pcm.encodeMu), [255, 255, 126, 240, 92, 156, 28, 128, 0, 253]);
    assert.deepEqual([...pcm.roundTrip(samples, "ulaw")], [0, 0, -8, 120, -492, 9852, -9852, 32124, -32124, 16]);
});
test("IMA high nibble first, independent decoder state, no added sample for odd lengths", () => {
    assert.deepEqual([...pcm.encodeIMA(samples)], [1, 151, 247, 247, 242]);
    const expected = [0, 1, 0, 11, -19, 44, -92, 201, -430, 22];
    assert.deepEqual([...pcm.roundTrip(samples, "ima")], expected);
    assert.deepEqual([...pcm.roundTrip(samples.slice(0, 9), "ima")], expected.slice(0, 9));
});
test("PCM WAV readback and rejection of broken or incompatible input", () => {
    const wav = pcm.write(samples);
    assert.deepEqual(pcm.read(wav), samples);
    assert.throws(() => pcm.read(wav.slice(0, -1)));
    for (const offset of [0, 8, 12, 16, 20, 22, 25, 32, 34, 36, 40]) {
        const broken = wav.slice(0);
        new Uint8Array(broken)[offset] ^= 17;
        assert.throws(() => pcm.read(broken));
    }
    assert.throws(() => pcm.read(new ArrayBuffer(pcm.maxBytes + 2)));
});
test("WAV with an odd-sized padded metadata chunk", () => {
    const wav = new Uint8Array(pcm.write(samples));
    const extra = new Uint8Array(wav.length + 10);
    extra.set(wav.subarray(0, 36));
    extra.set([74, 85, 78, 75, 1, 0, 0, 0, 88, 0], 36);
    extra.set(wav.subarray(36), 46);
    new DataView(extra.buffer).setUint32(4, extra.length - 8, true);
    assert.deepEqual(pcm.read(extra.buffer), samples);
});
test("15 expected local files have canonical PCM16 mono 24 kHz headers", () => {
    for (const id of ["taiwan_news_sample", "hokkien_drama_sample", "hook_sample", "rayduenglish_sample", "librispeech"]) {
        for (const n of ["00", "01", "02"]) {
            const filename = "audio_decoded_audio_" + id + "-" + n + ".wav";
            const fd = openSync(path.join(__dirname, "../audio", filename), "r");
            try {
                const h = Buffer.alloc(44);
                assert.equal(readSync(fd, h, 0, 44, 0), 44);
                assert.equal(h.toString("ascii", 0, 4), "RIFF");
                assert.equal(h.toString("ascii", 8, 16), "WAVEfmt ");
                assert.equal(h.readUInt16LE(20), 1);
                assert.equal(h.readUInt16LE(22), 1);
                assert.equal(h.readUInt32LE(24), 24000);
                assert.equal(h.readUInt16LE(34), 16);
                assert.equal(h.toString("ascii", 36, 40), "data");
                assert.equal(h.readUInt32LE(40) + 44, fstatSync(fd).size);
            } finally {
                closeSync(fd);
            }
        }
    }
});
