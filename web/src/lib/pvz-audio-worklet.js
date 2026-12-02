const STATE_SILENT = 0;
const STATE_FADING_IN = 1;
const STATE_PLAYING = 2;
const STATE_FADING_OUT = 3;

class PvzRingBufferProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    this.channels = Math.max(1, Number(opts.channels) || 2);
    this.blockFrames = Math.max(128, Number(opts.blockFrames) || 2048);
    this.capacityFrames = Math.max(
      this.blockFrames * 2,
      Number(opts.capacityFrames) || this.blockFrames * 14
    );
    this.fadeFrames = Math.max(1, Number(opts.fadeFrames) || 256);
    this.resumeThreshold = this.blockFrames;

    this.ring = new Array(this.channels);
    for (let c = 0; c < this.channels; c++) {
      this.ring[c] = new Float32Array(this.capacityFrames);
    }

    this.readIdx = 0;
    this.writeIdx = 0;
    this.queuedFrames = 0;
    this.state = STATE_SILENT;
    this.fadePos = 0;
    this.lastGain = 0;
    this.lastAckSeq = 0;
    this.underruns = 0;
    this.quantaCount = 0;
    this.stopped = false;

    // Reused message object to avoid allocations inside process()
    this._levelMsg = {
      type: 'level',
      ackSeq: 0,
      queuedFrames: 0,
      underruns: 0,
    };

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'chunk') {
        this._pushChunk(msg.seq, msg.channels);
      } else if (msg.type === 'reset') {
        this.readIdx = 0;
        this.writeIdx = 0;
        this.queuedFrames = 0;
        this.fadePos = 0;
        this.lastGain = 0;
        this.state = STATE_SILENT;
      } else if (msg.type === 'stop') {
        this.stopped = true;
      }
    };
  }

  _pushChunk(seq, incomingChannels) {
    if (typeof seq === 'number') {
      this.lastAckSeq = seq;
    }
    if (!Array.isArray(incomingChannels) || incomingChannels.length === 0) {
      return;
    }
    const firstChannel = incomingChannels[0];
    if (!firstChannel || !firstChannel.length) {
      return;
    }

    const frames = firstChannel.length;
    const cap = this.capacityFrames;

    if (frames >= cap) {
      const srcStart = frames - cap;
      for (let c = 0; c < this.channels; c++) {
        const src = incomingChannels[c < incomingChannels.length ? c : 0];
        this.ring[c].set(src.subarray(srcStart, frames), 0);
      }
      this.readIdx = 0;
      this.writeIdx = 0;
      this.queuedFrames = cap;
      return;
    }

    if (this.queuedFrames + frames > cap) {
      const drop = this.queuedFrames + frames - cap;
      this.readIdx = (this.readIdx + drop) % cap;
      this.queuedFrames -= drop;
    }

    const firstPart = Math.min(frames, cap - this.writeIdx);
    const secondPart = frames - firstPart;

    for (let c = 0; c < this.channels; c++) {
      const src = incomingChannels[c < incomingChannels.length ? c : 0];
      if (secondPart === 0) {
        this.ring[c].set(src, this.writeIdx);
      } else {
        this.ring[c].set(src.subarray(0, firstPart), this.writeIdx);
        this.ring[c].set(src.subarray(firstPart, frames), 0);
      }
    }

    this.writeIdx = (this.writeIdx + frames) % cap;
    this.queuedFrames += frames;
  }

  process(_inputs, outputs) {
    if (this.stopped) {
      return false;
    }

    const output = outputs[0];
    if (output && output.length > 0) {
      const outCh = output.length;
      const renderFrames = output[0].length;
      const ringCh = this.channels;
      const cap = this.capacityFrames;
      const fadeFrames = this.fadeFrames;

      if (this.state === STATE_SILENT) {
        if (this.queuedFrames >= this.resumeThreshold) {
          this.state = STATE_FADING_IN;
          this.fadePos = 0;
        }
      }

      if (this.state === STATE_SILENT) {
        for (let c = 0; c < outCh; c++) {
          output[c].fill(0);
        }
        this.lastGain = 0;
      } else {
        for (let i = 0; i < renderFrames; i++) {
          if (this.queuedFrames <= 0) {
            this.state = STATE_SILENT;
            this.lastGain = 0;
            for (let c = 0; c < outCh; c++) {
              output[c][i] = 0;
            }
            continue;
          }

          if (this.state === STATE_PLAYING && this.queuedFrames <= fadeFrames) {
            this.state = STATE_FADING_OUT;
          } else if (this.state === STATE_FADING_OUT && this.queuedFrames > fadeFrames) {
            this.state = STATE_FADING_IN;
            this.fadePos = Math.min(
              fadeFrames,
              Math.max(0, Math.round(this.lastGain * fadeFrames))
            );
          }

          const idx = this.readIdx;
          this.readIdx = idx + 1 >= cap ? 0 : idx + 1;
          this.queuedFrames -= 1;

          let gain = 1.0;
          if (this.state === STATE_FADING_IN) {
            this.fadePos += 1;
            gain = this.fadePos / fadeFrames;
            if (this.fadePos >= fadeFrames) {
              gain = 1.0;
              this.state = STATE_PLAYING;
            }
            if (this.queuedFrames === 0 && this.state !== STATE_SILENT) {
              this.state = STATE_SILENT;
              this.underruns += 1;
            }
          } else if (this.state === STATE_FADING_OUT) {
            gain = this.queuedFrames / fadeFrames;
            if (this.queuedFrames === 0) {
              this.state = STATE_SILENT;
              this.underruns += 1;
            }
          } else if (this.queuedFrames === 0) {
            this.state = STATE_SILENT;
            this.underruns += 1;
          }

          this.lastGain = gain;
          for (let c = 0; c < outCh; c++) {
            const srcCh = c < ringCh ? c : 0;
            output[c][i] = this.ring[srcCh][idx] * gain;
          }
        }
      }
    }

    this.quantaCount += 1;
    if (this.quantaCount >= 8) {
      this.quantaCount = 0;
      this._levelMsg.ackSeq = this.lastAckSeq;
      this._levelMsg.queuedFrames = this.queuedFrames;
      this._levelMsg.underruns = this.underruns;
      this.port.postMessage(this._levelMsg);
    }

    return true;
  }
}

registerProcessor('pvz-ring-buffer-processor', PvzRingBufferProcessor);
