(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MNITSelectionLoading = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // 占位动画：骨架加扫光，整体再做呼吸。
  // 单个计时器同时推进扫光位置与呼吸相位，避免多个计时器互相叠加。

  var STEP = 1 / 30;
  var SWEEP_PERIOD = 1.2;
  var BREATH_PERIOD = 1.6;
  var SWEEP_WIDTH = 60;
  var MIN_ALPHA = 0.72;
  var SHEEN_ALPHA = 0.55;

  function create(target) {
    var timer = null;
    var elapsed = 0;

    function paint() {
      if (!target) return;
      var width = Number(target.bounds && target.bounds.width) || 0;
      var phase = (elapsed % SWEEP_PERIOD) / SWEEP_PERIOD;
      var x = -SWEEP_WIDTH + phase * (width + SWEEP_WIDTH);
      try {
        target.sweepFrame = { x: x, y: 0, width: SWEEP_WIDTH, height: Number(target.bounds && target.bounds.height) || 0 };
      } catch (error) {
        // 扫光位置属于装饰，取不到尺寸时保持原位。
      }
      var breath = (elapsed % BREATH_PERIOD) / BREATH_PERIOD;
      var wave = 0.5 - 0.5 * Math.cos(breath * 2 * Math.PI);
      try {
        target.alpha = MIN_ALPHA + (1 - MIN_ALPHA) * wave;
      } catch (error) {
        // 呼吸属于装饰。
      }
    }

    function stop() {
      if (timer) {
        try {
          timer.invalidate();
        } catch (error) {
          // 计时器可能已失效。
        }
        timer = null;
      }
      elapsed = 0;
      if (target) {
        try { target.alpha = 1; } catch (error) { /* 复位失败不影响收起。 */ }
      }
    }

    function start() {
      if (!target || timer) return;
      if (typeof NSTimer === "undefined" || typeof NSTimer.scheduledTimerWithTimeInterval !== "function") return;
      elapsed = 0;
      paint();
      timer = NSTimer.scheduledTimerWithTimeInterval(STEP, true, function () {
        elapsed += STEP;
        paint();
      });
    }

    return {
      start: start,
      stop: stop,
      isRunning: function () { return Boolean(timer); },
      advance: function (seconds) { elapsed += Number(seconds) || 0; paint(); },
    };
  }

  return {
    create: create,
    STEP: STEP,
    SWEEP_PERIOD: SWEEP_PERIOD,
    BREATH_PERIOD: BREATH_PERIOD,
    SWEEP_WIDTH: SWEEP_WIDTH,
    MIN_ALPHA: MIN_ALPHA,
    SHEEN_ALPHA: SHEEN_ALPHA,
  };
});
