(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITPeekBreath = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 忙碌呼吸：按正弦曲线逐帧改目标视图的不透明度。
  var STEP = 0.08;
  var PERIOD = 1.6;
  var MIN_ALPHA = 0.35;

  function create(target) {
    var timer = null;
    var phase = 0;

    function stop() {
      if (timer) {
        try {
          timer.invalidate();
        } catch (error) {
          // 计时器可能已失效。
        }
        timer = null;
      }
      phase = 0;
      if (target) target.alpha = 1;
    }

    function start() {
      if (!target || timer) return;
      if (typeof NSTimer === "undefined" || typeof NSTimer.scheduledTimerWithTimeInterval !== "function") return;
      phase = 0;
      timer = NSTimer.scheduledTimerWithTimeInterval(STEP, true, function () {
        phase += (STEP / PERIOD) * 2 * Math.PI;
        if (phase > 2 * Math.PI) phase -= 2 * Math.PI;
        target.alpha = MIN_ALPHA + (1 - MIN_ALPHA) * (0.5 - 0.5 * Math.cos(phase));
      });
    }

    return {
      start: start,
      stop: stop,
      isRunning: function () { return Boolean(timer); },
    };
  }

  return { create: create, STEP: STEP, PERIOD: PERIOD, MIN_ALPHA: MIN_ALPHA };
});
