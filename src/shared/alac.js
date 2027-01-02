/* Apple Lossless (ALAC) MP4/M4A & CAF Demuxer + Decoder -> RIFF WAV.
 * Core ALAC entropy, LPC, and stereo matrix algorithms derived from Apple Inc.'s
 * open-source ALAC reference implementation and Audiocogs alac.js (Apache-2.0). */
(function (root, factory) {
  const api = factory();
  api._factorySource = factory.toString();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.StudioAlac = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- Bitstream reader (MSB-first) ----
  class BitReader {
    constructor(u8, offset = 0, length = u8.length - offset) {
      this.buf = u8;
      this.start = offset;
      this.end = offset + length;
      this.bytePos = offset;
      this.bitPosition = 0; // 0..7 within current byte
    }

    copy() {
      const c = new BitReader(this.buf, this.start, this.end - this.start);
      c.bytePos = this.bytePos;
      c.bitPosition = this.bitPosition;
      return c;
    }

    get pos() {
      return (this.bytePos - this.start) * 8 + this.bitPosition;
    }

    get length() {
      return (this.end - this.start) * 8;
    }

    byteAt(i) {
      return i < this.end ? this.buf[i] : 0;
    }

    // Peek 32-bit big-endian word starting at current bytePos, shifted left by bitPosition.
    // Leaves bottom `bitPosition` bits filled from bytePos + 4 so up to 32 bits are valid.
    peek32() {
      const p = this.bytePos;
      const b0 = this.byteAt(p);
      const b1 = this.byteAt(p + 1);
      const b2 = this.byteAt(p + 2);
      const b3 = this.byteAt(p + 3);
      const w = ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
      const o = this.bitPosition;
      if (o === 0) return w;
      const b4 = this.byteAt(p + 4);
      return (((w << o) >>> 0) | (b4 >>> (8 - o))) >>> 0;
    }

    advance(bits) {
      const total = this.bitPosition + bits;
      this.bytePos += total >>> 3;
      this.bitPosition = total & 7;
    }

    align() {
      if (this.bitPosition !== 0) {
        this.bytePos += 1;
        this.bitPosition = 0;
      }
    }

    read(bits) {
      if (bits === 0) return 0;
      if (bits <= 24) {
        const v = this.peek32() >>> (32 - bits);
        this.advance(bits);
        return v;
      }
      if (bits === 32) {
        const v = this.peek32();
        this.advance(32);
        return v >>> 0;
      }
      const hiBits = bits - 16;
      const hi = this.read(hiBits);
      const lo = this.read(16);
      return (hi * 65536 + lo) >>> 0;
    }

    readSigned16() {
      const v = this.read(16);
      return (v << 16) >> 16;
    }
  }

  // ---- Adaptive Golomb / Rice decoder (ag_dec) ----
  const PB0 = 40;
  const MB0 = 10;
  const KB0 = 14;
  const MAX_PREFIX_16 = 9;
  const MAX_PREFIX_32 = 9;
  const QBSHIFT = 9;
  const QB = 1 << QBSHIFT;
  const MMULSHIFT = 2;
  const MDENSHIFT = QBSHIFT - MMULSHIFT - 1;
  const MOFF = 1 << (MDENSHIFT - 2);
  const BITOFF = 24;
  const MAX_DATATYPE_BITS_16 = 16;
  const N_MAX_MEAN_CLAMP = 0xffff;
  const N_MEAN_CLAMP_VAL = 0xffff;

  const clz32 = Math.clz32 || function (x) {
    x = x >>> 0;
    if (x === 0) return 32;
    let n = 0;
    if ((x & 0xffff0000) === 0) { n += 16; x <<= 16; }
    if ((x & 0xff000000) === 0) { n += 8; x <<= 8; }
    if ((x & 0xf0000000) === 0) { n += 4; x <<= 4; }
    if ((x & 0xc0000000) === 0) { n += 2; x <<= 2; }
    if ((x & 0x80000000) === 0) n += 1;
    return n;
  };

  function dynGet16(data, m, k) {
    let stream = data.peek32();
    const bitsInPrefix = clz32((~stream) >>> 0);
    if (bitsInPrefix >= MAX_PREFIX_16) {
      data.advance(MAX_PREFIX_16 + MAX_DATATYPE_BITS_16);
      stream = (stream << MAX_PREFIX_16) >>> 0;
      return stream >>> (32 - MAX_DATATYPE_BITS_16);
    }
    data.advance(bitsInPrefix + k);
    stream = (stream << (bitsInPrefix + 1)) >>> 0;
    const v = k === 0 ? 0 : (stream >>> (32 - k));
    let result = bitsInPrefix * m + v - 1;
    if (v < 2) {
      result -= v - 1;
    } else {
      data.advance(1);
    }
    return result >>> 0;
  }

  function dynGet32(data, m, k, maxbits) {
    let stream = data.peek32();
    let result = clz32((~stream) >>> 0);
    if (result >= MAX_PREFIX_32) {
      data.advance(MAX_PREFIX_32);
      return data.read(maxbits);
    }
    data.advance(result + 1);
    if (k !== 1) {
      stream = (stream << (result + 1)) >>> 0;
      result *= m;
      const v = k === 0 ? 0 : (stream >>> (32 - k));
      data.advance(k - 1);
      if (v > 1) {
        result += v - 1;
        data.advance(1);
      }
    }
    return result >>> 0;
  }

  function dynDecomp(pb, kb, mb0, data, pc, samples, maxSize) {
    const wb = (1 << kb) - 1;
    let mb = mb0;
    let zmode = 0;
    let c = 0;

    while (c < samples) {
      let m = mb >>> QBSHIFT;
      let k = 31 - clz32((m + 3) >>> 0);
      if (k > kb) k = kb;
      m = (1 << k) - 1;

      const n = dynGet32(data, m, k, maxSize);
      const ndecode = n + zmode;
      const multiplier = -(ndecode & 1) | 1;
      pc[c++] = (((ndecode + 1) >>> 1) * multiplier) | 0;

      mb = pb * (n + zmode) + mb - ((pb * mb) >> QBSHIFT);
      if (n > N_MAX_MEAN_CLAMP) mb = N_MEAN_CLAMP_VAL;

      zmode = 0;
      if (((mb << MMULSHIFT) < QB) && c < samples) {
        zmode = 1;
        let kz = clz32(mb >>> 0) - BITOFF + ((mb + MOFF) >> MDENSHIFT);
        if (kz < 0) kz = 0;
        const mz = ((1 << kz) - 1) & wb;
        const run = dynGet16(data, mz, kz);
        if (c + run > samples) return false;
        for (let j = 0; j < run; j++) pc[c++] = 0;
        if (run >= 65535) zmode = 0;
        mb = 0;
      }
    }
    return true;
  }

  // ---- Dynamic Predictor / LPC decoder (dp_dec) ----
  function signExtend(val, bits) {
    if (bits >= 32) return val | 0;
    const shift = 32 - bits;
    return (val << shift) >> shift;
  }

  function unpcBlock(pc1, out, num, coefs, active, chanbits, denshift) {
    const denhalf = denshift > 0 ? (1 << (denshift - 1)) : 0;
    out[0] = signExtend(pc1[0], chanbits);
    if (active === 0) {
      for (let i = 1; i < num; i++) out[i] = signExtend(pc1[i], chanbits);
      return;
    }
    if (active === 31) {
      let prev = out[0];
      for (let i = 1; i < num; i++) {
        prev = signExtend((pc1[i] + prev) | 0, chanbits);
        out[i] = prev;
      }
      return;
    }
    for (let i = 1; i <= active && i < num; i++) {
      out[i] = signExtend((pc1[i] + out[i - 1]) | 0, chanbits);
    }

    const lim = active + 1;
    if (active === 4) {
      let a0 = coefs[0], a1 = coefs[1], a2 = coefs[2], a3 = coefs[3];
      for (let j = lim; j < num; j++) {
        const top = out[j - lim];
        const off = j - 1;
        const b0 = (top - out[off]) | 0;
        const b1 = (top - out[off - 1]) | 0;
        const b2 = (top - out[off - 2]) | 0;
        const b3 = (top - out[off - 3]) | 0;
        const sum1 = Math.floor((denhalf - a0 * b0 - a1 * b1 - a2 * b2 - a3 * b3) / (1 << denshift));
        let del = pc1[j] | 0;
        let del0 = del;
        const sg = (-del >>> 31) | (del >> 31);
        del = (del + top + sum1) | 0;
        out[j] = signExtend(del, chanbits);

        if (sg > 0) {
          let sgn = (-b3 >>> 31) | (b3 >> 31);
          a3 = (a3 - sgn) << 16 >> 16;
          del0 -= 1 * ((sgn * b3) >> denshift);
          if (del0 <= 0) continue;
          sgn = (-b2 >>> 31) | (b2 >> 31);
          a2 = (a2 - sgn) << 16 >> 16;
          del0 -= 2 * ((sgn * b2) >> denshift);
          if (del0 <= 0) continue;
          sgn = (-b1 >>> 31) | (b1 >> 31);
          a1 = (a1 - sgn) << 16 >> 16;
          del0 -= 3 * ((sgn * b1) >> denshift);
          if (del0 <= 0) continue;
          a0 = (a0 - ((-b0 >>> 31) | (b0 >> 31))) << 16 >> 16;
        } else if (sg < 0) {
          let sgn = -((-b3 >>> 31) | (b3 >> 31));
          a3 = (a3 - sgn) << 16 >> 16;
          del0 -= 1 * ((sgn * b3) >> denshift);
          if (del0 >= 0) continue;
          sgn = -((-b2 >>> 31) | (b2 >> 31));
          a2 = (a2 - sgn) << 16 >> 16;
          del0 -= 2 * ((sgn * b2) >> denshift);
          if (del0 >= 0) continue;
          sgn = -((-b1 >>> 31) | (b1 >> 31));
          a1 = (a1 - sgn) << 16 >> 16;
          del0 -= 3 * ((sgn * b1) >> denshift);
          if (del0 >= 0) continue;
          a0 = (a0 + ((-b0 >>> 31) | (b0 >> 31))) << 16 >> 16;
        }
      }
      coefs[0] = a0; coefs[1] = a1; coefs[2] = a2; coefs[3] = a3;
    } else if (active === 8) {
      let a0 = coefs[0], a1 = coefs[1], a2 = coefs[2], a3 = coefs[3];
      let a4 = coefs[4], a5 = coefs[5], a6 = coefs[6], a7 = coefs[7];
      for (let j = lim; j < num; j++) {
        const top = out[j - lim];
        const off = j - 1;
        const b0 = (top - out[off]) | 0;
        const b1 = (top - out[off - 1]) | 0;
        const b2 = (top - out[off - 2]) | 0;
        const b3 = (top - out[off - 3]) | 0;
        const b4 = (top - out[off - 4]) | 0;
        const b5 = (top - out[off - 5]) | 0;
        const b6 = (top - out[off - 6]) | 0;
        const b7 = (top - out[off - 7]) | 0;
        const sum1 = Math.floor((denhalf - a0 * b0 - a1 * b1 - a2 * b2 - a3 * b3 - a4 * b4 - a5 * b5 - a6 * b6 - a7 * b7) / (1 << denshift));
        let del = pc1[j] | 0;
        let del0 = del;
        const sg = (-del >>> 31) | (del >> 31);
        del = (del + top + sum1) | 0;
        out[j] = signExtend(del, chanbits);

        if (sg > 0) {
          let sgn = (-b7 >>> 31) | (b7 >> 31);
          a7 = (a7 - sgn) << 16 >> 16; del0 -= 1 * ((sgn * b7) >> denshift); if (del0 <= 0) continue;
          sgn = (-b6 >>> 31) | (b6 >> 31);
          a6 = (a6 - sgn) << 16 >> 16; del0 -= 2 * ((sgn * b6) >> denshift); if (del0 <= 0) continue;
          sgn = (-b5 >>> 31) | (b5 >> 31);
          a5 = (a5 - sgn) << 16 >> 16; del0 -= 3 * ((sgn * b5) >> denshift); if (del0 <= 0) continue;
          sgn = (-b4 >>> 31) | (b4 >> 31);
          a4 = (a4 - sgn) << 16 >> 16; del0 -= 4 * ((sgn * b4) >> denshift); if (del0 <= 0) continue;
          sgn = (-b3 >>> 31) | (b3 >> 31);
          a3 = (a3 - sgn) << 16 >> 16; del0 -= 5 * ((sgn * b3) >> denshift); if (del0 <= 0) continue;
          sgn = (-b2 >>> 31) | (b2 >> 31);
          a2 = (a2 - sgn) << 16 >> 16; del0 -= 6 * ((sgn * b2) >> denshift); if (del0 <= 0) continue;
          sgn = (-b1 >>> 31) | (b1 >> 31);
          a1 = (a1 - sgn) << 16 >> 16; del0 -= 7 * ((sgn * b1) >> denshift); if (del0 <= 0) continue;
          a0 = (a0 - ((-b0 >>> 31) | (b0 >> 31))) << 16 >> 16;
        } else if (sg < 0) {
          let sgn = -((-b7 >>> 31) | (b7 >> 31));
          a7 = (a7 - sgn) << 16 >> 16; del0 -= 1 * ((sgn * b7) >> denshift); if (del0 >= 0) continue;
          sgn = -((-b6 >>> 31) | (b6 >> 31));
          a6 = (a6 - sgn) << 16 >> 16; del0 -= 2 * ((sgn * b6) >> denshift); if (del0 >= 0) continue;
          sgn = -((-b5 >>> 31) | (b5 >> 31));
          a5 = (a5 - sgn) << 16 >> 16; del0 -= 3 * ((sgn * b5) >> denshift); if (del0 >= 0) continue;
          sgn = -((-b4 >>> 31) | (b4 >> 31));
          a4 = (a4 - sgn) << 16 >> 16; del0 -= 4 * ((sgn * b4) >> denshift); if (del0 >= 0) continue;
          sgn = -((-b3 >>> 31) | (b3 >> 31));
          a3 = (a3 - sgn) << 16 >> 16; del0 -= 5 * ((sgn * b3) >> denshift); if (del0 >= 0) continue;
          sgn = -((-b2 >>> 31) | (b2 >> 31));
          a2 = (a2 - sgn) << 16 >> 16; del0 -= 6 * ((sgn * b2) >> denshift); if (del0 >= 0) continue;
          sgn = -((-b1 >>> 31) | (b1 >> 31));
          a1 = (a1 - sgn) << 16 >> 16; del0 -= 7 * ((sgn * b1) >> denshift); if (del0 >= 0) continue;
          a0 = (a0 + ((-b0 >>> 31) | (b0 >> 31))) << 16 >> 16;
        }
      }
      coefs[0] = a0; coefs[1] = a1; coefs[2] = a2; coefs[3] = a3;
      coefs[4] = a4; coefs[5] = a5; coefs[6] = a6; coefs[7] = a7;
    } else {
      const div = 1 << denshift;
      for (let i = lim; i < num; i++) {
        let sum1 = 0;
        const top = out[i - lim];
        const off = i - 1;
        for (let j = 0; j < active; j++) {
          sum1 += coefs[j] * ((out[off - j] - top) | 0);
        }
        let del = pc1[i] | 0;
        let del0 = del;
        const sg = (-del >>> 31) | (del >> 31);
        del = (del + top + Math.floor((sum1 + denhalf) / div)) | 0;
        out[i] = signExtend(del, chanbits);

        if (sg > 0) {
          for (let j = active - 1; j >= 0; j--) {
            const dd = (top - out[off - j]) | 0;
            const sgn = (-dd >>> 31) | (dd >> 31);
            coefs[j] = (coefs[j] - sgn) << 16 >> 16;
            del0 -= (active - j) * ((sgn * dd) >> denshift);
            if (del0 <= 0) break;
          }
        } else if (sg < 0) {
          for (let j = active - 1; j >= 0; j--) {
            const dd = (top - out[off - j]) | 0;
            const sgn = (-dd >>> 31) | (dd >> 31);
            coefs[j] = (coefs[j] + sgn) << 16 >> 16;
            del0 -= (active - j) * ((-sgn * dd) >> denshift);
            if (del0 >= 0) break;
          }
        }
      }
    }
  }

  // ---- ALAC Frame Decoder (16 / 20 / 24 / 32-bit, mono / stereo / multichannel) ----
  const ID_SCE = 0;
  const ID_CPE = 1;
  const ID_CCE = 2;
  const ID_LFE = 3;
  const ID_DSE = 4;
  const ID_PCE = 5;
  const ID_FIL = 6;
  const ID_END = 7;

  function parseCookie(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let pos = 0;
    const tagAt = (p) => (p + 4 <= u8.byteLength ? String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]) : '');
    if (u8.byteLength >= 36 && tagAt(4) === 'frma') pos += 12;
    if (u8.byteLength - pos >= 36 && tagAt(pos + 4) === 'alac') pos += 12;
    if (u8.byteLength - pos < 24) throw new Error('Invalid ALAC magic cookie');
    return {
      frameLength: dv.getUint32(pos, false) || 4096,
      compatibleVersion: u8[pos + 4],
      bitDepth: u8[pos + 5],
      pb: u8[pos + 6] || PB0,
      mb: u8[pos + 7] || MB0,
      kb: u8[pos + 8] || KB0,
      numChannels: u8[pos + 9],
      maxRun: dv.getUint16(pos + 10, false) || 255,
      maxFrameBytes: dv.getUint32(pos + 12, false),
      avgBitRate: dv.getUint32(pos + 16, false),
      sampleRate: dv.getUint32(pos + 20, false)
    };
  }

  class AlacFrameDecoder {
    constructor(config) {
      this.config = config;
      const fl = config.frameLength;
      this.mix0 = new Int32Array(fl);
      this.mix1 = new Int32Array(fl);
      this.predictor = new Int32Array(fl);
      this.shiftBuf = new Uint16Array(fl * 2);
      this.coefs0 = new Int16Array(32);
      this.coefs1 = new Int16Array(32);
    }

    // Decodes one ALAC packet into `outInterleaved` (Int32Array) at `outFrameOffset * numChannels`, returns frame count.
    decodePacket(u8, byteOffset, byteLength, outInterleaved, outFrameOffset) {
      const cfg = this.config;
      const data = new BitReader(u8, byteOffset, byteLength);
      let frameSamples = cfg.frameLength;
      const numChannels = cfg.numChannels;
      let channelIndex = 0;

      while (data.pos < data.length) {
        if (data.length - data.pos < 3) break;
        const tag = data.read(3);
        if (tag === ID_END) {
          data.align();
          break;
        }
        if (tag === ID_DSE) {
          data.read(4);
          const alignFlag = data.read(1);
          let count = data.read(8);
          if (count === 255) count += data.read(8);
          if (alignFlag) data.align();
          data.advance(count * 8);
          continue;
        }
        if (tag === ID_FIL) {
          let count = data.read(4);
          if (count === 15) count += data.read(8) - 1;
          data.advance(count * 8);
          continue;
        }
        if (tag !== ID_SCE && tag !== ID_LFE && tag !== ID_CPE) {
          throw new Error(`Unsupported ALAC element tag: ${tag}`);
        }

        const channels = tag === ID_CPE ? 2 : 1;
        if (channelIndex + channels > numChannels) {
          throw new Error('ALAC channel count mismatch');
        }

        data.read(4); // elementInstanceTag
        const unused = data.read(12);
        if (unused !== 0) throw new Error('Corrupt ALAC element header');
        const partialFrame = data.read(1);
        let bytesShifted = data.read(2);
        const escapeFlag = data.read(1);
        if (bytesShifted === 3) throw new Error('Invalid ALAC shift');
        let samples = cfg.frameLength;
        if (partialFrame) samples = data.read(32);
        frameSamples = samples;

        const mixBuffers = [this.mix0, this.mix1];
        const coefsArr = [this.coefs0, this.coefs1];
        let mixBits = 0;
        let mixRes = 0;
        let shiftbits = null;

        if (escapeFlag === 0) {
          const shift = bytesShifted * 8;
          const chanBits = cfg.bitDepth - shift + channels - 1;
          mixBits = data.read(8);
          mixRes = (data.read(8) << 24) >> 24; // signed int8 in ALAC spec!

          const mode = [0, 0];
          const denShift = [0, 0];
          const pbFactor = [0, 0];
          const num = [0, 0];

          for (let ch = 0; ch < channels; ch++) {
            mode[ch] = data.read(4);
            denShift[ch] = data.read(4);
            pbFactor[ch] = data.read(3);
            num[ch] = data.read(5);
            const table = coefsArr[ch];
            for (let i = 0; i < num[ch]; i++) {
              table[i] = data.readSigned16();
            }
          }

          if (bytesShifted > 0) {
            shiftbits = data.copy();
            data.advance(shift * channels * samples);
          }

          for (let ch = 0; ch < channels; ch++) {
            const pb = Math.floor((cfg.pb * pbFactor[ch]) / 4);
            const ok = dynDecomp(pb, cfg.kb, cfg.mb, data, this.predictor, samples, chanBits);
            if (!ok) throw new Error('ALAC Rice decompression error');
            if (mode[ch] === 0) {
              unpcBlock(this.predictor, mixBuffers[ch], samples, coefsArr[ch], num[ch], chanBits, denShift[ch]);
            } else {
              unpcBlock(this.predictor, this.predictor, samples, null, 31, chanBits, 0);
              unpcBlock(this.predictor, mixBuffers[ch], samples, coefsArr[ch], num[ch], chanBits, denShift[ch]);
            }
          }
        } else {
          const chanBits = cfg.bitDepth;
          bytesShifted = 0;
          for (let i = 0; i < samples; i++) {
            for (let ch = 0; ch < channels; ch++) {
              mixBuffers[ch][i] = signExtend(data.read(chanBits), chanBits);
            }
          }
        }

        const shift = bytesShifted * 8;
        if (bytesShifted > 0 && shiftbits) {
          const totalShiftSamples = samples * channels;
          for (let i = 0; i < totalShiftSamples; i++) {
            this.shiftBuf[i] = shiftbits.read(shift);
          }
        }

        const baseIdx = outFrameOffset * numChannels + channelIndex;
        if (channels === 2) {
          const u = this.mix0;
          const v = this.mix1;
          const div = mixBits > 0 ? (1 << mixBits) : 1;
          for (let i = 0; i < samples; i++) {
            let l, r;
            if (mixRes !== 0) {
              l = u[i] + v[i] - Math.floor((mixRes * v[i]) / div);
              r = l - v[i];
            } else {
              l = u[i];
              r = v[i];
            }
            if (shift > 0) {
              l = l * (1 << shift) + this.shiftBuf[i * 2];
              r = r * (1 << shift) + this.shiftBuf[i * 2 + 1];
            }
            const dst = baseIdx + i * numChannels;
            outInterleaved[dst] = signExtend(l | 0, cfg.bitDepth);
            outInterleaved[dst + 1] = signExtend(r | 0, cfg.bitDepth);
          }
        } else {
          const u = this.mix0;
          for (let i = 0; i < samples; i++) {
            let s = u[i];
            if (shift > 0) s = s * (1 << shift) + this.shiftBuf[i];
            outInterleaved[baseIdx + i * numChannels] = signExtend(s | 0, cfg.bitDepth);
          }
        }

        channelIndex += channels;
      }

      return frameSamples;
    }
  }

  // ---- Container Demuxers: ISO BMFF (.m4a/.mp4) & Apple CAF (.caf) ----
  function fourCC(u8, pos) {
    if (pos + 4 > u8.byteLength) return '';
    return String.fromCharCode(u8[pos], u8[pos + 1], u8[pos + 2], u8[pos + 3]);
  }

  function readUint64BE(dv, pos) {
    const hi = dv.getUint32(pos, false);
    const lo = dv.getUint32(pos + 4, false);
    return hi * 4294967296 + lo;
  }

  function iterMp4Boxes(u8, dv, start, end) {
    const boxes = [];
    let pos = start;
    while (pos + 8 <= end) {
      let size = dv.getUint32(pos, false);
      const type = fourCC(u8, pos + 4);
      let hdr = 8;
      if (size === 1) {
        if (pos + 16 > end) break;
        size = readUint64BE(dv, pos + 8);
        hdr = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < hdr || pos + size > end) break;
      boxes.push({ type, start: pos, body: pos + hdr, end: pos + size });
      pos += size;
    }
    return boxes;
  }

  function findAlacCookieInSampleEntry(u8, dv, entryBody, entryEnd) {
    // Scan inside AudioSampleEntry for child 'alac' or 'wave' -> 'alac' box containing the 24-byte ALACSpecificConfig.
    // Standard AudioSampleEntry header is 28 bytes (v0), 44 bytes (QT v1), or 64 bytes (QT v2).
    const qtVer = entryBody + 10 <= entryEnd ? dv.getUint16(entryBody + 8, false) : 0;
    const candidates = [
      entryBody + (qtVer === 1 ? 44 : qtVer === 2 ? 64 : 28),
      entryBody + 28,
      entryBody + 44,
      entryBody + 64
    ];
    for (const childStart of candidates) {
      if (childStart >= entryEnd) continue;
      for (const b of iterMp4Boxes(u8, dv, childStart, entryEnd)) {
        if (b.type === 'alac' && b.end - b.body >= 28) {
          return u8.subarray(b.body + 4, b.end);
        }
        if (b.type === 'wave') {
          for (const wb of iterMp4Boxes(u8, dv, b.body, b.end)) {
            if (wb.type === 'alac' && wb.end - wb.body >= 28) {
              return u8.subarray(wb.body + 4, wb.end);
            }
          }
        }
      }
    }
    return null;
  }

  function demuxMp4(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const top = iterMp4Boxes(u8, dv, 0, u8.byteLength);
    const moov = top.find((b) => b.type === 'moov');
    if (!moov) return null;

    for (const trak of iterMp4Boxes(u8, dv, moov.body, moov.end).filter((b) => b.type === 'trak')) {
      const mdia = iterMp4Boxes(u8, dv, trak.body, trak.end).find((b) => b.type === 'mdia');
      if (!mdia) continue;
      const minf = iterMp4Boxes(u8, dv, mdia.body, mdia.end).find((b) => b.type === 'minf');
      if (!minf) continue;
      const stbl = iterMp4Boxes(u8, dv, minf.body, minf.end).find((b) => b.type === 'stbl');
      if (!stbl) continue;

      const sb = iterMp4Boxes(u8, dv, stbl.body, stbl.end);
      const stsd = sb.find((b) => b.type === 'stsd');
      if (!stsd || stsd.end - stsd.body < 16) continue;

      const entryCount = dv.getUint32(stsd.body + 4, false);
      let p = stsd.body + 8;
      let cookie = null;
      for (let i = 0; i < entryCount && p + 8 <= stsd.end; i++) {
        const esz = dv.getUint32(p, false);
        const etype = fourCC(u8, p + 4);
        if (esz < 8 || p + esz > stsd.end) break;
        if (etype === 'alac') {
          cookie = findAlacCookieInSampleEntry(u8, dv, p + 8, p + esz);
          if (cookie) break;
        }
        p += esz;
      }
      if (!cookie) continue;

      const config = parseCookie(cookie);
      const stsz = sb.find((b) => b.type === 'stsz');
      const stsc = sb.find((b) => b.type === 'stsc');
      const stco = sb.find((b) => b.type === 'stco');
      const co64 = sb.find((b) => b.type === 'co64');
      const stts = sb.find((b) => b.type === 'stts');
      if (!stsz || !stsc || (!stco && !co64)) throw new Error('Incomplete MP4 sample table for ALAC track');

      // Sample sizes
      const defaultSize = dv.getUint32(stsz.body + 4, false);
      const sampleCount = dv.getUint32(stsz.body + 8, false);
      const sampleSizes = new Uint32Array(sampleCount);
      if (defaultSize !== 0) {
        sampleSizes.fill(defaultSize);
      } else {
        for (let i = 0; i < sampleCount; i++) {
          sampleSizes[i] = dv.getUint32(stsz.body + 12 + i * 4, false);
        }
      }

      // Chunk offsets
      let chunkOffsets;
      if (stco) {
        const n = dv.getUint32(stco.body + 4, false);
        chunkOffsets = new Float64Array(n);
        for (let i = 0; i < n; i++) chunkOffsets[i] = dv.getUint32(stco.body + 8 + i * 4, false);
      } else {
        const n = dv.getUint32(co64.body + 4, false);
        chunkOffsets = new Float64Array(n);
        for (let i = 0; i < n; i++) chunkOffsets[i] = readUint64BE(dv, co64.body + 8 + i * 8);
      }

      // Sample-to-chunk mapping
      const stscCount = dv.getUint32(stsc.body + 4, false);
      const stscEntries = [];
      for (let i = 0; i < stscCount; i++) {
        const q = stsc.body + 8 + i * 12;
        stscEntries.push({
          firstChunk: dv.getUint32(q, false),
          samplesPerChunk: dv.getUint32(q + 4, false)
        });
      }

      const packets = [];
      let sampleIdx = 0;
      for (let c = 0; c < chunkOffsets.length && sampleIdx < sampleCount; c++) {
        const chunkNum = c + 1;
        let spc = stscEntries[0].samplesPerChunk;
        for (let j = 0; j < stscEntries.length; j++) {
          if (stscEntries[j].firstChunk <= chunkNum) spc = stscEntries[j].samplesPerChunk;
          else break;
        }
        let byteOff = chunkOffsets[c];
        for (let k = 0; k < spc && sampleIdx < sampleCount; k++) {
          const sz = sampleSizes[sampleIdx++];
          packets.push({ offset: byteOff, length: sz });
          byteOff += sz;
        }
      }

      let totalDurationSamples = 0;
      if (stts && stts.end - stts.body >= 8) {
        const tc = dv.getUint32(stts.body + 4, false);
        for (let i = 0; i < tc; i++) {
          const q = stts.body + 8 + i * 8;
          if (q + 8 <= stts.end) {
            totalDurationSamples += dv.getUint32(q, false) * dv.getUint32(q + 4, false);
          }
        }
      }

      return { container: 'mp4', config, packets, totalFrames: totalDurationSamples || packets.length * config.frameLength };
    }
    return null;
  }

  function demuxCaf(u8) {
    if (u8.byteLength < 16 || fourCC(u8, 0) !== 'caff') return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let pos = 8;
    let isAlac = false;
    let cookie = null;
    let paktBox = null;
    let dataStart = -1;

    while (pos + 12 <= u8.byteLength) {
      const type = fourCC(u8, pos);
      const hi = dv.getInt32(pos + 4, false);
      const lo = dv.getUint32(pos + 8, false);
      const body = pos + 12;
      const size = hi === -1 && lo === 0xffffffff ? u8.byteLength - body : hi * 4294967296 + lo;
      if (size < 0 || body + size > u8.byteLength) break;

      if (type === 'desc' && size >= 12) {
        if (fourCC(u8, body + 8) === 'alac') isAlac = true;
      } else if (type === 'kuki') {
        cookie = u8.subarray(body, body + size);
      } else if (type === 'pakt') {
        paktBox = { body, end: body + size };
      } else if (type === 'data' && size >= 4) {
        dataStart = body + 4; // skip 4-byte mEditCount
      }
      pos = body + size;
    }

    if (!isAlac || !cookie || !paktBox || dataStart < 0) return null;
    const config = parseCookie(cookie);
    const numPackets = readUint64BE(dv, paktBox.body);
    const validFrames = readUint64BE(dv, paktBox.body + 8);
    let q = paktBox.body + 24;
    let byteOff = dataStart;
    const packets = [];
    for (let i = 0; i < numPackets && q < paktBox.end; i++) {
      let sz = 0;
      while (q < paktBox.end) {
        const b = u8[q++];
        sz = (sz << 7) | (b & 0x7f);
        if ((b & 0x80) === 0) break;
      }
      packets.push({ offset: byteOff, length: sz });
      byteOff += sz;
    }
    return { container: 'caf', config, packets, totalFrames: validFrames || packets.length * config.frameLength };
  }

  function toUint8(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    throw new Error('Expected ArrayBuffer or Uint8Array');
  }

  function isAlacContainer(input) {
    try {
      const u8 = toUint8(input);
      if (u8.byteLength < 16) return { isAlac: false, container: null };
      if (fourCC(u8, 0) === 'caff') {
        const info = demuxCaf(u8);
        return { isAlac: !!info, container: info ? 'caf' : null };
      }
      if (fourCC(u8, 4) === 'ftyp' || fourCC(u8, 4) === 'moov' || fourCC(u8, 4) === 'mdat') {
        const info = demuxMp4(u8);
        return { isAlac: !!info, container: info ? 'mp4' : null };
      }
      return { isAlac: false, container: null };
    } catch {
      return { isAlac: false, container: null };
    }
  }

  function decodeToPcm(input) {
    const u8 = toUint8(input);
    const demuxed = fourCC(u8, 0) === 'caff' ? demuxCaf(u8) : demuxMp4(u8);
    if (!demuxed) throw new Error('No ALAC audio track found in file');

    const { config, packets, totalFrames } = demuxed;
    const maxFrames = Math.max(totalFrames, packets.length * config.frameLength);
    const pcm = new Int32Array(maxFrames * config.numChannels);
    const dec = new AlacFrameDecoder(config);

    let framesDecoded = 0;
    for (let i = 0; i < packets.length; i++) {
      const pkt = packets[i];
      if (pkt.offset + pkt.length > u8.byteLength) break;
      const n = dec.decodePacket(u8, pkt.offset, pkt.length, pcm, framesDecoded);
      framesDecoded += n;
    }

    const finalFrames = totalFrames > 0 && totalFrames < framesDecoded ? totalFrames : framesDecoded;
    return {
      sampleRate: config.sampleRate,
      numChannels: config.numChannels,
      bitDepth: config.bitDepth,
      numFrames: finalFrames,
      samples: pcm.subarray(0, finalFrames * config.numChannels)
    };
  }

  function encodeWavFromPcm(pcmInfo) {
    const { sampleRate, numChannels, bitDepth, numFrames, samples } = pcmInfo;
    // Output 16-bit PCM WAV for <=16-bit ALAC, 24-bit PCM WAV for 20/24/32-bit ALAC (lossless & universally supported by HTMLAudioElement).
    const outBits = bitDepth <= 16 ? 16 : 24;
    const bytesPerSample = outBits / 8;
    const dataBytes = numFrames * numChannels * bytesPerSample;
    const wav = new Uint8Array(44 + dataBytes);
    const dv = new DataView(wav.buffer);

    const writeAscii = (pos, s) => { for (let i = 0; i < s.length; i++) wav[pos + i] = s.charCodeAt(i); };
    writeAscii(0, 'RIFF');
    dv.setUint32(4, 36 + dataBytes, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); // PCM
    dv.setUint16(22, numChannels, true);
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
    dv.setUint16(32, numChannels * bytesPerSample, true);
    dv.setUint16(34, outBits, true);
    writeAscii(36, 'data');
    dv.setUint32(40, dataBytes, true);

    const total = numFrames * numChannels;
    if (outBits === 16) {
      let p = 44;
      for (let i = 0; i < total; i++) {
        const s = samples[i];
        wav[p] = s & 0xff;
        wav[p + 1] = (s >> 8) & 0xff;
        p += 2;
      }
    } else {
      let p = 44;
      const shiftLeft = bitDepth === 20 ? 4 : 0;
      const shiftRight = bitDepth === 32 ? 8 : 0;
      for (let i = 0; i < total; i++) {
        const s = shiftRight ? (samples[i] >> shiftRight) : (samples[i] << shiftLeft);
        wav[p] = s & 0xff;
        wav[p + 1] = (s >> 8) & 0xff;
        wav[p + 2] = (s >> 16) & 0xff;
        p += 3;
      }
    }

    return { wav, sampleRate, numChannels, bitDepth, outBits, numFrames };
  }

  function decodeToWav(input) {
    return encodeWavFromPcm(decodeToPcm(input));
  }

  // Off-main-thread Web Worker decoder so large Hi-Res ALAC tracks never block UI frames.
  function decodeToWavAsync(arrayBuffer) {
    const canWorker = typeof Worker === 'function' && typeof Blob === 'function' && typeof URL === 'function' && StudioAlacRef._factorySource;
    if (!canWorker) {
      return Promise.resolve(decodeToWav(arrayBuffer));
    }
    return new Promise((resolve, reject) => {
      const workerCode = `const api = (${StudioAlacRef._factorySource})();\nself.onmessage = (e) => {\n  try {\n    const res = api.decodeToWav(e.data);\n    self.postMessage({ ok: true, res }, [res.wav.buffer]);\n  } catch (err) {\n    self.postMessage({ ok: false, error: String(err && err.message || err) });\n  }\n};`;
      const url = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }));
      let worker;
      const cleanup = () => {
        if (worker) worker.terminate();
        URL.revokeObjectURL(url);
      };
      try {
        worker = new Worker(url);
      } catch {
        URL.revokeObjectURL(url);
        try { resolve(decodeToWav(arrayBuffer)); } catch (err) { reject(err); }
        return;
      }
      worker.onmessage = (e) => {
        cleanup();
        if (e.data && e.data.ok) resolve(e.data.res);
        else reject(new Error((e.data && e.data.error) || 'ALAC worker failed'));
      };
      worker.onerror = () => {
        cleanup();
        try { resolve(decodeToWav(arrayBuffer)); } catch (err) { reject(err); }
      };
      const copy = arrayBuffer instanceof ArrayBuffer ? arrayBuffer.slice(0) : toUint8(arrayBuffer).slice().buffer;
      worker.postMessage(copy, [copy]);
    });
  }

  const StudioAlacRef = {
    isAlacContainer,
    decodeToPcm,
    decodeToWav,
    decodeToWavAsync,
    _factorySource: ''
  };

  return StudioAlacRef;
});
