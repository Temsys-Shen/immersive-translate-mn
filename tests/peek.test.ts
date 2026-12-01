import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { beforeAll, describe, expect, it } from "vitest";

type Box = { x: number; y: number; width: number; height: number };

type MockViewInstance = {
  frame: Box;
  bounds: Box;
  subviews: MockViewInstance[];
  superview: MockViewInstance | null;
  hidden: boolean;
  alpha: number;
  userInteractionEnabled: boolean;
  layer: Record<string, unknown>;
  gestures: MockGestureInstance[];
  addSubview(child: MockViewInstance): void;
  removeFromSuperview(): void;
  addGestureRecognizer(gesture: MockGestureInstance): void;
  removeGestureRecognizer(gesture: MockGestureInstance): void;
  bringSubviewToFront(child: MockViewInstance): void;
};

type MockGestureInstance = {
  target: unknown;
  action: string;
  minimumPressDuration: number;
  allowableMovement: number;
  cancelsTouchesInView: boolean;
  state: number;
  translationInView(view: unknown): { x: number; y: number };
};

type PeekControl = {
  create(config: {
    peekTarget?: unknown;
    mainPath?: string;
    getAnchor?(): number;
    onPeek?(hidden: boolean): void;
    onAnchor?(index: number): void;
  }): {
    place(host: unknown, region: unknown, visible: boolean): void;
    hide(): void;
    setPressed(value: boolean): void;
    setBusy(value: boolean): void;
    handleGesture(state: number, recognizer: unknown): void;
    handlePanGesture(state: number, recognizer: unknown): void;
    detach(): void;
    isVisible(): boolean;
    getAnchor(): number;
  };
};

let Peek: PeekControl;
let MockUIView: new (frame: Box) => MockViewInstance;
let panTranslation: { x: number; y: number } = { x: 0, y: 0 };

beforeAll(() => {
  MockUIView = class UIView {
    frame: Box;
    bounds: Box;
    subviews: MockViewInstance[] = [];
    superview: MockViewInstance | null = null;
    hidden = false;
    alpha = 1;
    userInteractionEnabled = true;
    layer: Record<string, unknown> = {};
    gestures: MockGestureInstance[] = [];

    constructor(frame: Box) {
      this.frame = frame;
      this.bounds = frame;
    }

    addSubview(child: MockViewInstance): void {
      child.removeFromSuperview();
      this.subviews.push(child);
      child.superview = this;
    }

    removeFromSuperview(): void {
      if (!this.superview) return;
      const index = this.superview.subviews.indexOf(this);
      if (index >= 0) this.superview.subviews.splice(index, 1);
      this.superview = null;
    }

    addGestureRecognizer(gesture: MockGestureInstance): void {
      this.gestures.push(gesture);
    }

    removeGestureRecognizer(gesture: MockGestureInstance): void {
      this.gestures = this.gestures.filter((item) => item !== gesture);
    }

    bringSubviewToFront(): void {
      // 记录调用即可。
    }
  };

  class MockGesture {
    target: unknown;
    action: string;
    minimumPressDuration = 0;
    allowableMovement = 0;
    cancelsTouchesInView = true;
    state = 0;
    minimumNumberOfTouches = 1;
    maximumNumberOfTouches = 1;

    constructor(target: unknown, action: string) {
      this.target = target;
      this.action = action;
    }

    translationInView(): { x: number; y: number } {
      return panTranslation;
    }
  }

  const timers: { interval: number; repeats: boolean; fn: () => void; live: boolean }[] = [];
  (globalThis as unknown as { __peekTimers?: unknown }).__peekTimers = timers;
  class MockTimer {
    interval: number;
    repeats: boolean;
    fn: () => void;
    live = true;
    constructor(interval: number, repeats: boolean, fn: () => void) {
      this.interval = interval;
      this.repeats = repeats;
      this.fn = fn;
      timers.push(this);
    }
    invalidate(): void {
      this.live = false;
    }
  }
  const context = vm.createContext({
    Math,
    Number,
    String,
    Object,
    Error,
    Boolean,
    isFinite,
    UIView: MockUIView,
    UILabel: MockUIView,
    UIImageView: MockUIView,
    UIColor: {
      // 返回色值本身，测试据此核对按钮底色。
      colorWithHexString: (hex: string) => hex,
      clearColor: () => ({}),
    },
    UIFont: { systemFontOfSize: () => ({}) },
    UILongPressGestureRecognizer: MockGesture,
    UIPanGestureRecognizer: MockGesture,
    UITapGestureRecognizer: MockGesture,
    NSData: { dataWithContentsOfFile: () => ({}) },
    NSTimer: {
      scheduledTimerWithTimeInterval: (interval: number, repeats: boolean, fn: () => void) =>
        new MockTimer(interval, repeats, fn),
    },
    UIImage: {
      imageWithDataScale: () => ({}),
      imageWithContentsOfFile: () => ({}),
    },
  });
  const dir = fileURLToPath(new URL("../native/", import.meta.url));
  for (const name of ["PeekAnchors", "PeekIcon", "PeekBreath", "PeekGlyph", "PeekAnchor", "PeekDrag", "PeekControl"]) {
    vm.runInContext(readFileSync(dir + name + ".js", "utf8"), context);
  }
  const scope = context as unknown as { MNITPeekControl: PeekControl };
  Peek = scope.MNITPeekControl;
});

function makeHost(width = 600, height = 800): MockViewInstance {
  return new MockUIView({ x: 0, y: 0, width, height });
}

function region(width = 600, height = 800): Box {
  return { x: 0, y: 0, width, height };
}

function backgroundColorOf(host: MockViewInstance): unknown {
  return (host.subviews[0] as unknown as { backgroundColor: unknown }).backgroundColor;
}

function recognizer(host: MockViewInstance, action: string): MockGestureInstance {
  const found = host.subviews[0].gestures.find((item) => item.action === action);
  if (!found) throw new Error("未找到手势：" + action);
  return found;
}

describe("PeekControl 原文对照按钮", () => {
  it("默认停在文档区右侧中间", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);

    expect(host.subviews).toHaveLength(1);
    const button = host.subviews[0];
    expect(button.hidden).toBe(false);
    expect(button.frame).toEqual({ x: 548, y: 380, width: 40, height: 40 });
  });

  it("翻译中眼睛呼吸，结束后恢复不透明并停掉定时器", () => {
    const timers = (globalThis as unknown as { __peekTimers: { live: boolean; fn: () => void; repeats: boolean }[] }).__peekTimers;
    timers.length = 0;
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    const button = host.subviews[0];
    const icon = button.subviews[0];
    expect(button.subviews).toHaveLength(1);
    expect(icon.alpha).toBe(1);
    control.setBusy(true);
    expect(timers).toHaveLength(1);
    const timer = timers[0];
    expect(timer.repeats).toBe(true);
    const first = icon.alpha;
    timer.fn();
    expect(icon.alpha).not.toBe(first);
    // 半个周期后达到最亮，一个周期后回到最暗，中间不超出区间。
    for (let tick = 0; tick < 9; tick++) timer.fn();
    expect(icon.alpha).toBeGreaterThan(0.95);
    for (let tick = 0; tick < 10; tick++) timer.fn();
    expect(icon.alpha).toBeLessThan(0.42);
    expect(icon.alpha).toBeGreaterThanOrEqual(0.35);
    control.setBusy(false);
    expect(timer.live).toBe(false);
    expect(icon.alpha).toBe(1);
  });

  it("关闭全文翻译时立即停止呼吸并复位不透明度", () => {
    // 呼吸只表达全文译文的生成进度：关闭全文翻译之后按钮不呼吸。
    const timers = (globalThis as unknown as { __peekTimers: { live: boolean; fn: () => void; repeats: boolean }[] }).__peekTimers;
    timers.length = 0;
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    control.setMode({ peekMode: true, active: false });
    control.setBusy(true);
    const icon = host.subviews[0].subviews[0];
    timers[0].fn();
    expect(icon.alpha).toBeLessThan(1);

    control.setMode({ peekMode: false });
    expect(timers[0].live).toBe(false);
    expect(icon.alpha).toBe(1);
  });

  it("全文翻译关闭时上报忙碌不启动呼吸", () => {
    const timers = (globalThis as unknown as { __peekTimers: { live: boolean; fn: () => void; repeats: boolean }[] }).__peekTimers;
    timers.length = 0;
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    control.setMode({ peekMode: false, active: true });
    control.setBusy(true);
    expect(timers).toHaveLength(0);
    expect(host.subviews[0].subviews[0].alpha).toBe(1);
  });

  it("重新开启全文翻译后按残留的忙碌状态恢复呼吸", () => {
    const timers = (globalThis as unknown as { __peekTimers: { live: boolean; fn: () => void; repeats: boolean }[] }).__peekTimers;
    timers.length = 0;
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    control.setMode({ peekMode: false, active: false });
    control.setBusy(true);
    expect(timers).toHaveLength(0);

    control.setMode({ peekMode: true });
    expect(timers).toHaveLength(1);
    expect(timers[0].live).toBe(true);
  });

  it("忙碌状态重复上报不叠加计时器，断开后可以再次呼吸", () => {
    const timers = (globalThis as unknown as { __peekTimers: { live: boolean; fn: () => void; repeats: boolean }[] }).__peekTimers;
    timers.length = 0;
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    control.setBusy(true);
    control.setBusy(true);
    control.setBusy(true);
    expect(timers).toHaveLength(1);
    control.detach();
    expect(timers[0].live).toBe(false);
    control.setBusy(false);
    control.setBusy(true);
    expect(timers).toHaveLength(2);
    expect(timers[1].live).toBe(true);
  });

  it("读取持久化的停靠点", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg", getAnchor: () => 0 });
    const host = makeHost();
    control.place(host, region(), true);
    expect(host.subviews[0].frame).toEqual({ x: 12, y: 32, width: 40, height: 40 });
  });

  it("停靠点按传入边界计算，不按宿主视图计算", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost(600, 800);
    control.place(host, { x: 100, y: 50, width: 300, height: 500 }, true);
    expect(host.subviews[0].frame).toEqual({ x: 348, y: 280, width: 40, height: 40 });
  });

  it("窗口尺寸变化后按新边界重新取点", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg", getAnchor: () => 7 });
    const host = makeHost(600, 800);
    control.place(host, region(600, 800), true);
    expect(host.subviews[0].frame).toEqual({ x: 548, y: 748, width: 40, height: 40 });

    control.place(host, region(900, 1000), true);
    expect(host.subviews[0].frame).toEqual({ x: 848, y: 948, width: 40, height: 40 });
  });

  it("拖动夹紧边界与停靠点同源", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost(600, 800);
    control.place(host, region(600, 800), true);
    const pan = recognizer(host, "handlePeekPan:");
    control.handlePanGesture(1, pan);
    panTranslation = { x: 4000, y: 4000 };
    control.handlePanGesture(2, pan);
    expect(host.subviews[0].frame).toEqual({ x: 560, y: 760, width: 40, height: 40 });
    panTranslation = { x: 0, y: 0 };
  });

  it("顶栏遮挡上排时上排停靠点失效并退到有效点", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg", getAnchor: () => 0 });
    const host = makeHost(600, 800);
    control.place(host, {
      x: 0, y: 0, width: 600, height: 800,
      blocks: [{ x: 0, y: 0, width: 600, height: 120 }],
    }, true);
    expect(host.subviews[0].frame).toEqual({ x: 12, y: 380, width: 40, height: 40 });
  });

  it("顶栏只遮挡右侧时，左上停靠点仍然有效", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg", getAnchor: () => 0 });
    const host = makeHost(600, 800);
    control.place(host, {
      x: 0, y: 0, width: 600, height: 800,
      blocks: [{ x: 400, y: 0, width: 200, height: 120 }],
    }, true);
    expect(host.subviews[0].frame).toEqual({ x: 12, y: 32, width: 40, height: 40 });
  });

  it("顶栏遮挡右侧时，右上停靠点失效并退到有效点", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg", getAnchor: () => 2 });
    const host = makeHost(600, 800);
    control.place(host, {
      x: 0, y: 0, width: 600, height: 800,
      blocks: [{ x: 400, y: 0, width: 200, height: 120 }],
    }, true);
    expect(host.subviews[0].frame).toEqual({ x: 280, y: 32, width: 40, height: 40 });
  });

  it("同时绑定长按手势与拖动手势", () => {
    const peekTarget = { name: "addon" };
    const control = Peek.create({ peekTarget, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);

    const peek = recognizer(host, "handlePeekGesture:");
    const pan = recognizer(host, "handlePeekPan:");
    expect(peek.target).toBe(peekTarget);
    expect(peek.minimumPressDuration).toBeGreaterThan(0);
    expect(pan.target).toBe(peekTarget);
  });

  it("长按显示原文，结束恢复译文", () => {
    const events: boolean[] = [];
    const control = Peek.create({
      peekTarget: {},
      mainPath: "/pkg",
      onPeek: (hidden: boolean) => events.push(hidden),
    });
    const host = makeHost();
    control.place(host, region(), true);
    const peek = recognizer(host, "handlePeekGesture:");

    control.handleGesture(1, peek);
    expect(events).toEqual([true]);
    expect(host.subviews[0].alpha).toBeCloseTo(0.7);

    control.handleGesture(3, peek);
    expect(events).toEqual([true, false]);
    expect(host.subviews[0].alpha).toBe(1);
  });

  it("拖动期间不隐藏译文，松手吸附并上报新位置", () => {
    const events: boolean[] = [];
    const anchors: number[] = [];
    const control = Peek.create({
      peekTarget: {},
      mainPath: "/pkg",
      getAnchor: () => 4,
      onPeek: (hidden: boolean) => events.push(hidden),
      onAnchor: (index: number) => anchors.push(index),
    });
    const host = makeHost();
    control.place(host, region(), true);
    const pan = recognizer(host, "handlePeekPan:");

    control.handlePanGesture(1, pan);
    panTranslation = { x: -536, y: -368 };
    control.handlePanGesture(2, pan);
    expect(host.subviews[0].frame.x).toBe(12);
    expect(host.subviews[0].frame.y).toBe(12);
    expect(events.includes(true)).toBe(false);

    control.handlePanGesture(3, pan);
    expect(anchors).toEqual([0]);
    expect(host.subviews[0].frame).toEqual({ x: 12, y: 32, width: 40, height: 40 });
    expect(control.getAnchor()).toBe(0);
  });

  it("拖动从触摸起点按位移跟手，范围限制在文档区", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    const pan = recognizer(host, "handlePeekPan:");

    control.handlePanGesture(1, pan);
    panTranslation = { x: -502, y: -340 };
    control.handlePanGesture(2, pan);
    expect(host.subviews[0].frame.x).toBe(46);
    expect(host.subviews[0].frame.y).toBe(40);

    panTranslation = { x: -5000, y: -5000 };
    control.handlePanGesture(2, pan);
    expect(host.subviews[0].frame.x).toBe(0);
    expect(host.subviews[0].frame.y).toBe(0);

    panTranslation = { x: 5000, y: 5000 };
    control.handlePanGesture(2, pan);
    expect(host.subviews[0].frame.x).toBe(560);
    expect(host.subviews[0].frame.y).toBe(760);
  });

  it("全文翻译开启时长按显示原文", () => {
    let hidden: boolean | null = null;
    const control = Peek.create({
      peekTarget: {},
      mainPath: "/pkg",
      onPeek: (value) => { hidden = value; },
    });
    control.place(makeHost(), region(), true);
    control.setMode({ peekMode: true, active: false });

    control.handleGesture(1);
    expect(hidden).toBe(true);
    control.handleGesture(3);
    expect(hidden).toBe(false);
  });

  it("全文翻译关闭时长按不再隐藏译文", () => {
    let hidden: boolean | null = null;
    const control = Peek.create({
      peekTarget: {},
      mainPath: "/pkg",
      onPeek: (value) => { hidden = value; },
    });
    control.place(makeHost(), region(), true);
    control.setMode({ peekMode: false, active: false });

    control.handleGesture(1);
    expect(hidden).toBeNull();
  });

  it("全文翻译关闭时点击切换选区翻译", () => {
    let toggled = 0;
    const control = Peek.create({
      peekTarget: {},
      mainPath: "/pkg",
      onToggle: () => { toggled += 1; },
    });
    control.place(makeHost(), region(), true);
    control.setMode({ peekMode: false, active: false });

    control.handleTap();
    expect(toggled).toBe(1);
  });

  it("全文翻译开启时点击不切换选区翻译", () => {
    let toggled = 0;
    const control = Peek.create({
      peekTarget: {},
      mainPath: "/pkg",
      onToggle: () => { toggled += 1; },
    });
    control.place(makeHost(), region(), true);
    control.setMode({ peekMode: true, active: false });

    control.handleTap();
    expect(toggled).toBe(0);
  });

  it("图标随全文翻译开关切换", () => {
    // 全文翻译开启时是眼睛，关闭时是软件标识。
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    control.setMode({ peekMode: false });
    expect(host.subviews).toHaveLength(1);
    // 换图后按钮仍然只有一个图形视图。
    expect(host.subviews[0].subviews).toHaveLength(1);
    control.setMode({ peekMode: true });
    expect(host.subviews[0].subviews).toHaveLength(1);
  });

  it("active 为真时底色为绿", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    control.setMode({ peekMode: false, active: true });
    expect(backgroundColorOf(host)).toBe("#1F9D55");
  });

  it("active 为假时底色为白", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    control.setMode({ peekMode: false, active: false });
    expect(backgroundColorOf(host)).toBe("#FFFFFF");
  });

  it("缺少长按手势时按钮仍然显示", () => {
    // 宿主未提供长按识别器时，按钮不应因此整体隐藏。
    const control = Peek.create({ mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    expect(host.subviews).toHaveLength(1);
    expect(host.subviews[0].hidden).toBe(false);
  });

  it("隐藏与卸载", () => {
    const control = Peek.create({ peekTarget: {}, mainPath: "/pkg" });
    const host = makeHost();
    control.place(host, region(), true);
    control.hide();
    expect(host.subviews[0].hidden).toBe(true);
    control.place(host, region(), false);
    expect(host.subviews[0].hidden).toBe(true);
    control.detach();
    expect(host.subviews).toHaveLength(0);
  });
});
