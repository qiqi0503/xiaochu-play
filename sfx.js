/* ============================================================
 * 爆单外卖员 · 音效骨架（零素材 WebAudio 合成，P0 F-01）
 * 普通脚本（不是 ES module）：
 *   - 浏览器：web/index.html 在 game.js 之前引入本文件
 *   - 小游戏：tools/minigame/build.js 按 HTML 顺序拼进 bundle 函数体，
 *     拼接后运行在 "use strict" 下 —— 本文件禁止隐式全局赋值
 * 双端降级：浏览器 AudioContext / 微信 wx.createWebAudioContext；
 *   两者都不存在 → enabled=false，静默降级，不抛错、不阻塞游戏。
 * game.js 只调用：unlock / play / clear / resetPitch / toggleMute / isMuted
 * 调试入口：浏览器 window.SFX（微信 bundle 内裸标识符 SFX 即可见）
 * ============================================================ */

var SFX = (function () {
  'use strict';

  /* 静音状态持久化：浏览器 localStorage；微信小游戏没有 localStorage → 退化为内存变量 */
  var MUTE_KEY = 'xiaochu.muted';

  /* R8-3：优先用 game.js 的三层 STORE（微信 wx 存储），localStorage 仅兜底。
   * 注意脚本顺序：sfx.js 先加载，所以这里用 __XCH_STORE 惰性读取；game.js boot 时再回灌一次。 */
  function storeGet(key) {
    try {
      if (typeof window !== 'undefined' && window && window.__XCH_STORE) return window.__XCH_STORE.get(key);
    } catch (e) { /* 忽略 */ }
    try {
      if (typeof globalThis !== 'undefined' && globalThis && globalThis.__XCH_STORE) return globalThis.__XCH_STORE.get(key);
    } catch (e) { /* 忽略 */ }
    try {
      if (typeof localStorage !== 'undefined' && localStorage) return localStorage.getItem(key);
    } catch (e) { /* 隐私模式 / 无权限：退化为内存 */ }
    return null;
  }

  function storeSet(key, value) {
    var done = false;
    try {
      if (typeof window !== 'undefined' && window && window.__XCH_STORE) {
        window.__XCH_STORE.set(key, value); done = true;
      }
    } catch (e) { /* 忽略 */ }
    try {
      if (!done && typeof globalThis !== 'undefined' && globalThis && globalThis.__XCH_STORE) {
        globalThis.__XCH_STORE.set(key, value); done = true;
      }
    } catch (e) { /* 忽略 */ }
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(key, value); done = true;
      }
    } catch (e) { /* 忽略 */ }
    return done;
  }

  function readMuted() { return storeGet(MUTE_KEY) === '1'; }

  function writeMuted(v) { storeSet(MUTE_KEY, v ? '1' : '0'); }

  var st = {
    ctx: null,
    master: null,
    ready: false,
    muted: readMuted(),   /* 初始化即读回上次静音状态，图标与增益第一帧就正确 */
    enabled: true,
    volume: 0.6,
    voices: 0,      /* 当前活跃振荡器数，上限 6 */
    last: {},       /* 同音去重：key -> 上次播放时刻(ms) */
    count: { clear: 0, swapOk: 0, swapBad: 0, play: 0, lastClear: null },
  };

  function clockMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
    return Date.now();
  }

  /* ---------------- 初始化 ---------------- */
  function ensureCtx() {
    if (st.ctx) return st.ctx;
    var c = null;
    try {
      if (typeof wx !== 'undefined' && wx && typeof wx.createWebAudioContext === 'function') {
        c = wx.createWebAudioContext();                     /* 基础库 >= 2.19.0 */
      } else if (typeof AudioContext !== 'undefined') {
        c = new AudioContext();
      } else if (typeof webkitAudioContext !== 'undefined') {
        c = new webkitAudioContext();
      }
    } catch (e) {
      c = null;
    }
    if (!c) {
      st.enabled = false;                                   /* 静默降级 */
      return null;
    }
    try {
      st.master = c.createGain();
      st.master.gain.value = st.muted ? 0 : st.volume;      /* 持久化静音在创建增益时就生效 */
      st.master.connect(c.destination);
    } catch (e) {
      st.enabled = false;
      return null;
    }
    st.ctx = c;
    st.ready = true;
    return c;
  }

  /* 首次指针按下时调用；幂等。不受 muted 影响（静音解除后可直接发声）。 */
  function unlock() {
    if (!st.enabled || st.ready) return;
    var c = ensureCtx();
    if (!c) return;
    try {
      if (c.state === 'suspended' && typeof c.resume === 'function') c.resume();
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 合成基元 ---------------- */
  /* ADSR：A=0.004s / D=30% / S=0.6 / R=40%；peak 为相对 master 的峰值 */
  function tone(freq, dur, type, peak, delay, slideTo) {
    if (!st.ready || st.muted || !st.enabled) return;
    if (st.voices >= 6) return;                             /* 防爆音 */
    var c = st.ctx;
    var t0 = c.currentTime + (delay || 0);
    var a = 0.004, d = dur * 0.3, r = dur * 0.4;
    var hold = Math.max(t0 + a + d, t0 + dur - r);
    try {
      var o = c.createOscillator();
      var g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), t0 + a);
      g.gain.linearRampToValueAtTime(Math.max(0.0002, peak * 0.6), t0 + a + d);
      g.gain.setValueAtTime(Math.max(0.0002, peak * 0.6), hold);
      g.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(st.master);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
      st.voices++;
      o.onended = function () {
        if (st.voices > 0) st.voices--;
      };
    } catch (e) { /* 单音失败不影响游戏 */ }
  }

  function dedupe(key, ms) {
    var t = clockMs();
    if (st.last[key] !== undefined && t - st.last[key] < (ms || 60)) return false;
    st.last[key] = t;
    return true;
  }

  /* ---------------- 命名音效 ---------------- */
  function play(name) {
    if (!st.ready || st.muted || !st.enabled) return;
    if (!dedupe('n:' + name, 60)) return;

    if (name === 'invalid') {
      st.count.swapBad++;
      tone(180, 0.13, 'sawtooth', 0.10, 0, 120);            /* 低闷下滑，不震 */
    } else if (name === 'swap') {
      st.count.swapOk++;
      /* 方案 A：轻「嗒」—— 440Hz triangle，更轻更低，不抢消除声（原 660Hz sine 0.06/0.05） */
      tone(440, 0.035, 'triangle', 0.045, 0);
    } else if (name === 'deliver') {
      /* C5-E5-G5 琶音，骑手出发瞬间（T+0.42）播 */
      tone(523.25, 0.09, 'sine', 0.14, 0);
      tone(659.25, 0.09, 'sine', 0.14, 0.09);
      tone(783.99, 0.09, 'sine', 0.14, 0.18);
    } else if (name === 'fail') {
      tone(220, 0.32, 'triangle', 0.16, 0, 110);            /* 凉单下坠 */
    } else if (name === 'warn') {
      /* E5 双响：40ms 响 / 120ms 间隔 / 40ms 响 */
      tone(659.25, 0.04, 'sine', 0.12, 0);
      tone(659.25, 0.04, 'sine', 0.12, 0.16);
    } else if (name === 'tick') {
      tone(130.81, 0.09, 'sine', 0.10, 0);                  /* C3 心跳 */
    } else if (name === 'over') {
      tone(392.00, 0.22, 'sine', 0.15, 0);                  /* G4 -> C4 下行 */
      tone(261.63, 0.28, 'sine', 0.15, 0.22);
    } else if (name === 'spRocket') {
      /* 抄近路：低→高 whoosh + 冲击 */
      tone(220, 0.16, 'sawtooth', 0.08, 0, 520);
      tone(660, 0.10, 'triangle', 0.10, 0.12);
    } else if (name === 'spGift') {
      /* 团购：收银双 ding */
      tone(880, 0.08, 'sine', 0.12, 0);
      tone(1174.66, 0.10, 'sine', 0.12, 0.08);
    } else if (name === 'spSweep') {
      /* 扫楼：低咚 + 三连扫 */
      tone(160, 0.12, 'sine', 0.14, 0);
      tone(520, 0.06, 'triangle', 0.10, 0.10);
      tone(620, 0.06, 'triangle', 0.10, 0.18);
      tone(720, 0.06, 'triangle', 0.10, 0.26);
    } else if (name === 'goal') {
      /* 金牌目标（9 单）首次达成高光：C5-E5-G5-C6 快速上行，一局只响一次 */
      tone(523.25, 0.10, 'sine', 0.16, 0);
      tone(659.25, 0.10, 'sine', 0.16, 0.10);
      tone(783.99, 0.10, 'sine', 0.16, 0.20);
      tone(1046.50, 0.16, 'sine', 0.18, 0.30);
    }
    st.count.play++;
  }

  /* ---------------- 消除音 ---------------- */
  /* 方案 A（老大 2026-12-01 拍板）：
   *   - 基础音 C5=523.25；连锁逐轮按音阶升 [C5, D5, E5, G5]，chain>4 封顶 G5
   *   - 音色 triangle，音量 0.12（原 0.18 降 30%）；**不叠八度**（旧的「第 2 轮起叠高八度」已删除）
   *   - 音高阶梯只在本轮消除序列内有效：序列边界由 game.js 在每次有效交换进 resolve 前
   *     调 resetPitch() 显式标记。**绝不跨序列持久** —— 旧的 lastPitch 单调钳制会把一次连锁的
   *     高音永久记住，导致后续普通消除再也回不到基础音（本次修复的 bug）。
   * n 仍传「本轮最长连续段」，只记录到 lastClear 供桩测/调试，不参与音高。 */
  var PITCH_STEPS = [523.25, 587.33, 659.25, 783.99]; /* C5 D5 E5 G5 */

  function clear(n, chain) {
    if (!st.ready || st.muted || !st.enabled) return;
    var ch = Math.max(1, Math.floor(chain || 1));
    var step = Math.min(ch, PITCH_STEPS.length);
    var freq = PITCH_STEPS[step - 1];
    st.count.clear++;
    st.count.lastClear = { n: n, chain: ch, freq: freq, step: step }; /* 桩测/调试：最后一次消除音 */
    tone(freq, 0.12, 'triangle', 0.12, 0);
  }

  /* 消除序列边界：把本轮音高阶梯归零。
   * 本实现音高只由本轮 chain 决定、无持久状态，所以是 no-op；保留函数与调用点是为了让
   * 「序列边界」显式，并防止未来重新引入跨序列状态（game.js 每次有效交换都会调用）。 */
  function resetPitch() { /* no-op：音高不跨序列持久 */ }

  /* ---------------- 静音 ---------------- */
  function setMuted(v) {
    st.muted = !!v;
    writeMuted(st.muted);                                  /* 持久化：刷新/下次启动仍然静音 */
    if (!st.muted && !st.ready) unlock();
    try {
      if (st.master) st.master.gain.value = st.muted ? 0 : st.volume;
    } catch (e) { /* 忽略 */ }
    return st.muted;
  }

  function toggleMute() { return setMuted(!st.muted); }

  function isMuted() { return st.muted; }

  function setVolume(v) {
    st.volume = Math.max(0, Math.min(1, v));
    try {
      if (st.master && !st.muted) st.master.gain.value = st.volume;
    } catch (e) { /* 忽略 */ }
  }

  return {
    unlock: unlock,
    play: play,
    clear: clear,
    resetPitch: resetPitch,
    toggleMute: toggleMute,
    setMuted: setMuted,
    isMuted: isMuted,
    setVolume: setVolume,
    count: st.count,
  };
})();

/* 仅浏览器控制台调试用；game.js / bundle 内都靠裸标识符 SFX 解析 */
if (typeof window !== 'undefined' && window) window.SFX = SFX;
