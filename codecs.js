// Two deterministic round trips for mono PCM. No sample-rate conversion.
const PCM = (() => {
    const rate = 24000;
    const maxBytes = 4 * 1024 * 1024;
    const steps = [
        7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31,
        34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130,
        143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449,
        494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411,
        1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026,
        4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487,
        12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767
    ];
    const indexChange = [-1, -1, -1, -1, 2, 4, 6, 8];

    // IMA DVI with predictor and step index initially zero. High nibble first.
    function advance(state, code) {
        const step = steps[state.index];
        let diff = step >> 3;
        if (code & 4) diff += step;
        if (code & 2) diff += step >> 1;
        if (code & 1) diff += step >> 2;
        state.value = Math.max(-32768, Math.min(32767, state.value + (code & 8 ? -diff : diff)));
        state.index = Math.max(0, Math.min(88, state.index + indexChange[code & 7]));
        return state.value;
    }

    function encodeIMA(input) {
        const state = {value: 0, index: 0};
        const bytes = new Uint8Array(Math.ceil(input.length / 2));
        for (let i = 0; i < input.length; i++) {
            let diff = Math.abs(input[i] - state.value);
            let code = input[i] < state.value ? 8 : 0;
            let step = steps[state.index];
            for (let bit = 4; bit; bit >>= 1) {
                if (diff >= step) {
                    diff -= step;
                    code |= bit;
                }
                step >>= 1;
            }
            advance(state, code);
            bytes[i >> 1] |= i % 2 ? code : code << 4;
        }
        return bytes;
    }

    function decodeIMA(bytes, count) {
        const state = {value: 0, index: 0};
        const samples = new Int16Array(count);
        for (let i = 0; i < count; i++) {
            const pair = bytes[i >> 1];
            samples[i] = advance(state, i % 2 ? pair & 15 : pair >> 4);
        }
        return samples;
    }

    // μ-law companding with 14-bit linear input and 8-bit codes.
    function encodeMu(sample) {
        const biased = Math.min(32635, Math.abs(sample >> 2) * 4) + 132;
        const segment = 24 - Math.clz32(biased);
        const mantissa = (biased >> (segment + 3)) & 15;
        return ((segment << 4) | mantissa) ^ (sample < 0 ? 127 : 255);
    }

    function decodeMu(byte) {
        const code = byte ^ 255;
        const magnitude = ((132 + 8 * (code & 15)) << ((code >> 4) & 7)) - 132;
        return code & 128 ? -magnitude : magnitude;
    }

    function roundTrip(samples, condition) {
        if (condition === "ima") return decodeIMA(encodeIMA(samples), samples.length);
        if (condition === "ulaw") return Int16Array.from(Uint8Array.from(samples, encodeMu), decodeMu);
        throw new Error("Unknown codec");
    }

    // Read named chunks rather than assuming every WAV has a 44-byte header.
    function read(buffer) {
        if (buffer.byteLength < 44 || buffer.byteLength > maxBytes) throw new Error("WAV size");
        const v = new DataView(buffer);
        const id = offset => v.getUint32(offset, false);
        const u32 = offset => v.getUint32(offset, true);
        const u16 = offset => v.getUint16(offset, true);
        if (id(0) !== 0x52494646 || id(8) !== 0x57415645 || u32(4) + 8 !== buffer.byteLength) {
            throw new Error("RIFF/WAVE");
        }
        let samples;
        let format = false;
        for (let pos = 12; pos + 8 <= buffer.byteLength;) {
            const size = u32(pos + 4);
            const start = pos + 8;
            if (start + size > buffer.byteLength) throw new Error("WAV chunk");
            if (id(pos) === 0x666d7420) {
                if (format || size < 16 || u16(start) !== 1 || u16(start + 2) !== 1 ||
                    u32(start + 4) !== rate || u16(start + 12) !== 2 || u16(start + 14) !== 16) {
                    throw new Error("24 kHz PCM16 mono");
                }
                format = true;
            } else if (id(pos) === 0x64617461) {
                if (samples || !size || size % 2) throw new Error("PCM data");
                samples = new Int16Array(size / 2);
                for (let i = 0; i < samples.length; i++) samples[i] = v.getInt16(start + i * 2, true);
            }
            pos = start + size + (size % 2);
        }
        if (!format || !samples) throw new Error("Missing WAV chunk");
        return samples;
    }

    function write(samples) {
        const buffer = new ArrayBuffer(44 + samples.length * 2);
        const v = new DataView(buffer);
        const tag = (offset, s) => [...s].forEach((ch, i) => v.setUint8(offset + i, ch.charCodeAt(0)));
        tag(0, "RIFF");
        v.setUint32(4, buffer.byteLength - 8, true);
        tag(8, "WAVEfmt ");
        v.setUint32(16, 16, true);
        v.setUint16(20, 1, true);
        v.setUint16(22, 1, true);
        v.setUint32(24, rate, true);
        v.setUint32(28, rate * 2, true);
        v.setUint16(32, 2, true);
        v.setUint16(34, 16, true);
        tag(36, "data");
        v.setUint32(40, samples.length * 2, true);
        for (let i = 0; i < samples.length; i++) v.setInt16(44 + i * 2, samples[i], true);
        return buffer;
    }
    return {read, write, encodeMu, decodeMu, encodeIMA, decodeIMA, roundTrip, rate, maxBytes};
})();
if (typeof module !== "undefined") module.exports = PCM;
