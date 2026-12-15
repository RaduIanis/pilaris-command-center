import { describe, expect, it } from "vitest";
import {
  chartTooltipReducer,
  initialChartTooltipState,
  isChartTooltipVisible,
  type ChartTooltipEvent,
} from "../lib/chartTooltip";

const run = (events: ChartTooltipEvent[]) =>
  events.reduce(chartTooltipReducer, initialChartTooltipState());

describe("chart tooltip visibility", () => {
  it("is hidden by default with no point targeted", () => {
    const state = initialChartTooltipState();
    expect(state.visible).toBe(false);
    expect(state.index).toBeNull();
    expect(isChartTooltipVisible(state)).toBe(false);
  });

  it("shows while a mouse hovers and follows the hovered point", () => {
    const entered = run([{ type: "pointerEnter", index: 3, pointerType: "mouse" }]);
    expect(isChartTooltipVisible(entered)).toBe(true);
    expect(entered.index).toBe(3);

    const moved = run([
      { type: "pointerEnter", index: 3, pointerType: "mouse" },
      { type: "pointerMove", index: 5, pointerType: "mouse" },
    ]);
    expect(isChartTooltipVisible(moved)).toBe(true);
    expect(moved.index).toBe(5);
  });

  it("hides again when the mouse leaves", () => {
    const state = run([
      { type: "pointerEnter", index: 3, pointerType: "mouse" },
      { type: "pointerLeave" },
    ]);
    expect(isChartTooltipVisible(state)).toBe(false);
    expect(state.index).toBeNull();
  });

  it("does not show for a touch merely entering the chart", () => {
    const state = run([{ type: "pointerEnter", index: 2, pointerType: "touch" }]);
    expect(isChartTooltipVisible(state)).toBe(false);
  });

  it("shows only while a touch is pressing/dragging, then hides on release", () => {
    const pressed = run([{ type: "pointerDown", index: 4, pointerType: "touch" }]);
    expect(isChartTooltipVisible(pressed)).toBe(true);
    expect(pressed.index).toBe(4);

    const dragged = run([
      { type: "pointerDown", index: 4, pointerType: "touch" },
      { type: "pointerMove", index: 6, pointerType: "touch" },
    ]);
    expect(isChartTooltipVisible(dragged)).toBe(true);
    expect(dragged.index).toBe(6);

    const released = run([
      { type: "pointerDown", index: 4, pointerType: "touch" },
      { type: "pointerMove", index: 6, pointerType: "touch" },
      { type: "pointerUp", pointerType: "touch" },
    ]);
    expect(isChartTooltipVisible(released)).toBe(false);
    expect(released.index).toBeNull();
  });

  it("ignores touch moves that are not part of a press", () => {
    const state = run([{ type: "pointerMove", index: 4, pointerType: "touch" }]);
    expect(isChartTooltipVisible(state)).toBe(false);
  });

  it("hides on pointer cancel during a pen drag", () => {
    const state = run([
      { type: "pointerDown", index: 1, pointerType: "pen" },
      { type: "pointerMove", index: 2, pointerType: "pen" },
      { type: "pointerCancel", pointerType: "pen" },
    ]);
    expect(isChartTooltipVisible(state)).toBe(false);
  });

  it("release after a tap-focus does not leave a touch tooltip pinned", () => {
    const state = run([
      { type: "pointerDown", index: 7, pointerType: "touch" },
      { type: "focus", index: 7 },
      { type: "pointerUp", pointerType: "touch" },
    ]);
    expect(isChartTooltipVisible(state)).toBe(false);
  });

  it("keeps a mouse tooltip after click-release only while still hovering, then hides on leave", () => {
    const released = run([
      { type: "pointerEnter", index: 2, pointerType: "mouse" },
      { type: "pointerDown", index: 2, pointerType: "mouse" },
      { type: "focus", index: 2 },
      { type: "pointerUp", pointerType: "mouse" },
    ]);
    expect(isChartTooltipVisible(released)).toBe(true);

    const left = run([
      { type: "pointerEnter", index: 2, pointerType: "mouse" },
      { type: "pointerDown", index: 2, pointerType: "mouse" },
      { type: "focus", index: 2 },
      { type: "pointerUp", pointerType: "mouse" },
      { type: "pointerLeave" },
    ]);
    expect(isChartTooltipVisible(left)).toBe(false);
  });

  it("shows for keyboard focus and hides on blur", () => {
    const focused = run([{ type: "focus", index: 9 }]);
    expect(isChartTooltipVisible(focused)).toBe(true);
    expect(focused.index).toBe(9);

    const blurred = run([
      { type: "focus", index: 9 },
      { type: "blur" },
    ]);
    expect(isChartTooltipVisible(blurred)).toBe(false);
    expect(blurred.index).toBeNull();
  });

  it("ignores invalid point indexes", () => {
    expect(isChartTooltipVisible(run([{ type: "pointerDown", index: -1, pointerType: "touch" }]))).toBe(false);
    expect(
      isChartTooltipVisible(run([{ type: "pointerEnter", index: 1.5, pointerType: "mouse" }])),
    ).toBe(false);
  });
});
