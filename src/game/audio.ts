import type { MusicTrack, SfxName } from './types';

const SFX_FILES: Record<SfxName, string> = {
  enter: './assets/sounds/enter.wav',
  fail: './assets/sounds/fail.wav',
  intro: './assets/sounds/intro.wav',
  jump: './assets/sounds/jump.wav',
  shroom: './assets/sounds/shroom.wav',
  snake: './assets/sounds/snake.wav',
  win: './assets/sounds/win.wav',
};

const MUSIC_FILES: Record<MusicTrack, string> = {
  intro: './assets/sounds/intro.m4a',
  menu: './assets/sounds/menu.m4a',
  game: './assets/sounds/game.m4a',
  end: './assets/sounds/end.m4a',
};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxBuffers = new Map<SfxName, AudioBuffer>();
  private sfxLoaded = false;
  private sfxLoading = false;

  private musicEl: HTMLAudioElement | null = null;
  private currentTrack: MusicTrack | null = null;
  private pendingTrack: MusicTrack | null = null;

  public sfxEnabled = true;
  public musicEnabled = true;
  private unlocked = false;

  public unlock(): void {
    this.unlocked = true;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.sfxLoaded && !this.sfxLoading) {
      void this.preloadSfx();
    }
    if (this.pendingTrack && this.musicEnabled) {
      const track = this.pendingTrack;
      this.pendingTrack = null;
      this.playMusic(track);
    } else if (this.musicEl && this.musicEl.paused && this.musicEnabled && this.currentTrack) {
      void this.musicEl.play().catch(() => {});
    }
  }

  public async preloadSfx(): Promise<void> {
    if (this.sfxLoaded || this.sfxLoading || !this.ctx) return;
    this.sfxLoading = true;
    const entries = Object.entries(SFX_FILES) as Array<[SfxName, string]>;
    await Promise.all(
      entries.map(async ([name, url]) => {
        try {
          const resp = await fetch(url);
          if (!resp.ok) return;
          const arr = await resp.arrayBuffer();
          if (!this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(arr);
          this.sfxBuffers.set(name, decoded);
        } catch {
          // Fallback synth will cover any missing buffer
        }
      }),
    );
    this.sfxLoaded = true;
    this.sfxLoading = false;
  }

  public playSfx(name: SfxName): void {
    if (!this.sfxEnabled) return;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const buf = this.sfxBuffers.get(name);
    if (buf) {
      const src = this.ctx.createBufferSource();
      const gain = this.ctx.createGain();
      src.buffer = buf;
      gain.gain.value = name === 'jump' ? 0.55 : 0.65;
      src.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(0);
      return;
    }

    // Lightweight synthesized fallback while buffers finish decoding
    this.playFallbackTone(name);
  }

  private playFallbackTone(name: SfxName): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const spec: Record<SfxName, { freq: number; endFreq: number; dur: number; type: OscillatorType }> = {
      jump: { freq: 380, endFreq: 560, dur: 0.08, type: 'square' },
      fail: { freq: 180, endFreq: 110, dur: 0.16, type: 'sawtooth' },
      enter: { freq: 520, endFreq: 780, dur: 0.11, type: 'triangle' },
      shroom: { freq: 500, endFreq: 960, dur: 0.18, type: 'sine' },
      snake: { freq: 260, endFreq: 130, dur: 0.25, type: 'sawtooth' },
      win: { freq: 440, endFreq: 880, dur: 0.3, type: 'triangle' },
      intro: { freq: 320, endFreq: 640, dur: 0.2, type: 'sine' },
    };

    const s = spec[name];
    osc.type = s.type;
    osc.frequency.setValueAtTime(s.freq, now);
    osc.frequency.exponentialRampToValueAtTime(s.endFreq, now + s.dur);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + s.dur);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + s.dur + 0.02);
  }

  public playMusic(track: MusicTrack): void {
    if (this.currentTrack === track && this.musicEl) {
      if (this.musicEnabled && this.musicEl.paused && this.unlocked) {
        void this.musicEl.play().catch(() => {});
      }
      return;
    }

    this.currentTrack = track;
    if (!this.musicEnabled) {
      this.stopMusicElement();
      return;
    }

    if (!this.unlocked) {
      this.pendingTrack = track;
      return;
    }

    this.stopMusicElement();
    const audio = new Audio(MUSIC_FILES[track]);
    audio.loop = true;
    audio.volume = track === 'game' ? 0.34 : 0.38;
    this.musicEl = audio;
    void audio.play().catch(() => {
      this.pendingTrack = track;
    });
  }

  private stopMusicElement(): void {
    if (this.musicEl) {
      this.musicEl.pause();
      this.musicEl.currentTime = 0;
      this.musicEl = null;
    }
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (!enabled) {
      this.stopMusicElement();
    } else if (this.currentTrack) {
      const t = this.currentTrack;
      this.currentTrack = null;
      this.playMusic(t);
    }
  }
}
