/**
 * Interaction state for the views-chart tooltip.
 *
 * The tooltip is hidden by default. It becomes visible only while the user
 * is actively interacting with the chart:
 * - a mouse hovering over it (pointer enter/move with a mouse),
 * - a press/drag with any pointer (mouse, touch or pen), or
 * - keyboard focus on a chart point.
 * It hides again on release (touch/pen), on pointer leave, or on blur.
 * A touch merely entering the chart (without pressing) never shows it.
 */
export type ChartPointerType = "mouse" | "touch" | "pen";

export type ChartTooltipState = {
  /** Index of the pointed-at day, or null when nothing is targeted. */
  index: number | null;
  /** A mouse pointer is currently over the chart. */
  hovering: boolean;
  /** A pointer is currently pressed/dragging on the chart. */
  pressed: boolean;
  /** A chart point has keyboard focus. */
  focused: boolean;
  /** Derived in the reducer: visible only while interacting. */
  visible: boolean;
};

export type ChartTooltipEvent =
  | { type: "pointerEnter"; index: number; pointerType: ChartPointerType }
  | { type: "pointerMove"; index: number; pointerType: ChartPointerType }
  | { type: "pointerDown"; index: number; pointerType: ChartPointerType }
  | { type: "pointerUp"; pointerType?: ChartPointerType }
  | { type: "pointerLeave" }
  | { type: "pointerCancel"; pointerType?: ChartPointerType }
  | { type: "focus"; index: number }
  | { type: "blur" };

export function initialChartTooltipState(): ChartTooltipState {
  return { index: null, hovering: false, pressed: false, focused: false, visible: false };
}

export function isChartTooltipVisible(state: ChartTooltipState): boolean {
  return state.visible && state.index !== null;
}

function isValidIndex(index: number): boolean {
  return Number.isInteger(index) && index >= 0;
}

function derive(state: Omit<ChartTooltipState, "visible">): ChartTooltipState {
  const interacting = state.hovering || state.pressed || state.focused;
  const visible = interacting && state.index !== null;
  return { ...state, index: visible ? state.index : null, visible };
}

export function chartTooltipReducer(
  state: ChartTooltipState,
  event: ChartTooltipEvent,
): ChartTooltipState {
  switch (event.type) {
    case "pointerEnter": {
      if (!isValidIndex(event.index)) return state;
      // Touch/pen "enter" is just the start of a press sequence; only a
      // mouse hovering counts as interaction on enter.
      if (event.pointerType !== "mouse") {
        return derive({ ...state, index: event.index });
      }
      return derive({ ...state, index: event.index, hovering: true });
    }
    case "pointerMove": {
      if (!isValidIndex(event.index)) return state;
      if (event.pointerType === "mouse") {
        return derive({ ...state, index: event.index, hovering: true });
      }
      // Touch/pen moves only scrub the tooltip while pressed.
      if (!state.pressed) return state;
      return derive({ ...state, index: event.index });
    }
    case "pointerDown": {
      if (!isValidIndex(event.index)) return state;
      return derive({ ...state, index: event.index, pressed: true });
    }
    case "pointerUp": {
      // Releasing a touch/pen ends the interaction even if the tap also
      // focused the point. A mouse release keeps hover/focus semantics:
      // the tooltip stays only while the mouse is still over the chart.
      const clearFocus = event.pointerType !== undefined && event.pointerType !== "mouse";
      return derive({ ...state, pressed: false, focused: clearFocus ? false : state.focused });
    }
    case "pointerCancel": {
      const clearFocus = event.pointerType !== undefined && event.pointerType !== "mouse";
      return derive({ ...state, pressed: false, focused: clearFocus ? false : state.focused });
    }
    case "pointerLeave": {
      // Leaving the chart ends every pointer interaction, including a
      // click-focus left behind by the mouse.
      return derive({ ...state, hovering: false, pressed: false, focused: false });
    }
    case "focus": {
      if (!isValidIndex(event.index)) return state;
      return derive({ ...state, index: event.index, focused: true });
    }
    case "blur": {
      return derive({ ...state, focused: false });
    }
    default:
      return state;
  }
}
