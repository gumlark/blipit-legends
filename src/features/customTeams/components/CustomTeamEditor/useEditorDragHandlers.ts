import * as React from "react";
import { flushSync } from "react-dom";

import type { CollisionDetection, DragEndEvent, PointerSensorProps } from "@dnd-kit/core";
import { closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import type { Coordinates } from "@dnd-kit/utilities";

import type { EditorAction, EditorPlayer } from "./editorState";

/** Sentinel droppable IDs for empty lineup/bench sections. */
export const LINEUP_DROPPABLE_ID = "lineup-droppable";
export const BENCH_DROPPABLE_ID = "bench-droppable";

/** Aims at players. A list itself only counts while nobody is on it. */
export const closestPlayer: CollisionDetection = (args) => {
  const { droppableContainers } = args;
  const isEmpty = (id: string) =>
    !droppableContainers.some(({ data }) => data.current?.sortable?.containerId === id);
  return closestCenter({
    ...args,
    droppableContainers: droppableContainers.filter(
      ({ id }) => (id !== LINEUP_DROPPABLE_ID && id !== BENCH_DROPPABLE_ID) || isEmpty(`${id}`),
    ),
  });
};

/** A stop for a list that never catches up, in frames. */
const LONGEST_WAIT = 60;

/**
 * Lets go of a player only when the list knows where they are. On a busy device the button can be
 * up again before the last move was drawn, and the player would stay where they were.
 */
export class PatientPointerSensor extends PointerSensor {
  constructor(props: PointerSensorProps) {
    const { context, onMove, onEnd } = props;
    let last: Coordinates | undefined;
    const endOnceSettled = (frames: number) => {
      const { collisions, over } = context.current;
      const nearest = collisions?.[0]?.id;
      if (frames === 0 || (nearest !== undefined && nearest === over?.id)) onEnd();
      else requestAnimationFrame(() => endOnceSettled(frames - 1));
    };
    super({
      ...props,
      onMove: (coordinates) => {
        last = coordinates;
        onMove(coordinates);
      },
      onEnd: () => {
        // The last move may still be waiting its turn, and who is nearest depends on it.
        if (last) flushSync(() => onMove(last!));
        endOnceSettled(LONGEST_WAIT);
      },
    });
  }
}

type Options = {
  lineup: EditorPlayer[];
  bench: EditorPlayer[];
  pitchers: EditorPlayer[];
  dispatch: React.Dispatch<EditorAction>;
};

type Return = {
  sensors: ReturnType<typeof useSensors>;
  handleLineupBenchDragEnd: (event: DragEndEvent) => void;
  handlePitchersDragEnd: (event: DragEndEvent) => void;
};

/** Returns configured DnD sensors and drag-end handlers for the team editor. */
export function useEditorDragHandlers({ lineup, bench, pitchers, dispatch }: Options): Return {
  const sensors = useSensors(
    useSensor(PatientPointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleLineupBenchDragEnd = React.useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      const activeInLineup = lineup.some((p) => p.id === active.id);
      const activeInBench = bench.some((p) => p.id === active.id);
      if (!activeInLineup && !activeInBench) return;

      const activeSection: "lineup" | "bench" = activeInLineup ? "lineup" : "bench";
      const overInLineup = lineup.some((p) => p.id === over.id);
      const overInBench = bench.some((p) => p.id === over.id);
      const overSectionId =
        over.id === LINEUP_DROPPABLE_ID
          ? "lineup"
          : over.id === BENCH_DROPPABLE_ID
            ? "bench"
            : null;
      if (!overInLineup && !overInBench && !overSectionId) return;

      const overSection: "lineup" | "bench" = overInLineup
        ? "lineup"
        : overInBench
          ? "bench"
          : (overSectionId as "lineup" | "bench");
      const currentSection = activeSection === "lineup" ? lineup : bench;

      if (activeSection === overSection && (overInLineup || overInBench)) {
        // Same-section reorder.
        const oldIndex = currentSection.findIndex((p) => p.id === active.id);
        const newIndex = currentSection.findIndex((p) => p.id === over.id);
        if (oldIndex === -1 || newIndex === -1) return;
        const reordered = arrayMove(currentSection, oldIndex, newIndex);
        dispatch({
          type: "REORDER",
          section: activeSection,
          orderedIds: reordered.map((p) => p.id),
        });
      } else if (activeSection === overSection && overSectionId !== null) {
        // Same section, dropped onto sentinel (move to end).
        const oldIndex = currentSection.findIndex((p) => p.id === active.id);
        if (oldIndex === -1 || oldIndex === currentSection.length - 1) return;
        const reordered = arrayMove(currentSection, oldIndex, currentSection.length - 1);
        dispatch({
          type: "REORDER",
          section: activeSection,
          orderedIds: reordered.map((p) => p.id),
        });
      } else if (activeSection !== overSection) {
        // Cross-section transfer.
        const overCurrentSection = overSection === "lineup" ? lineup : bench;
        const toIndex =
          overInBench || overInLineup
            ? overCurrentSection.findIndex((p) => p.id === over.id)
            : overCurrentSection.length;
        dispatch({
          type: "TRANSFER_PLAYER",
          fromSection: activeSection,
          toSection: overSection,
          playerId: String(active.id),
          toIndex: toIndex === -1 ? overCurrentSection.length : toIndex,
        });
      }
    },
    [lineup, bench, dispatch],
  );

  const handlePitchersDragEnd = React.useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIndex = pitchers.findIndex((p) => p.id === active.id);
      const newIndex = pitchers.findIndex((p) => p.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;
      const reordered = arrayMove(pitchers, oldIndex, newIndex);
      dispatch({ type: "REORDER", section: "pitchers", orderedIds: reordered.map((p) => p.id) });
    },
    [pitchers, dispatch],
  );

  return { sensors, handleLineupBenchDragEnd, handlePitchersDragEnd };
}
