import { useState, type DragEvent } from 'react';

export function moveItem<T>(list: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= list.length ||
    toIndex >= list.length
  ) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function moveItemById<T extends { id: string }>(
  list: readonly T[],
  draggedId: string,
  targetId: string
): T[] {
  const fromIndex = list.findIndex((item) => item.id === draggedId);
  const toIndex = list.findIndex((item) => item.id === targetId);
  return moveItem(list, fromIndex, toIndex);
}

export function useDragReorder(onDropReorder: (draggedId: string, targetId: string) => void) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const getDragProps = (id: string, enabled = true) => {
    if (!enabled) {
      return { draggable: false as const };
    }
    return {
      draggable: true as const,
      onDragStart: (e: DragEvent) => {
        setDraggingId(id);
        e.dataTransfer.effectAllowed = 'move';
        try {
          e.dataTransfer.setData('text/plain', id);
        } catch {
          // ignore browser restrictions
        }
      },
      onDragOver: (e: DragEvent) => {
        if (!draggingId || draggingId === id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dragOverId !== id) setDragOverId(id);
      },
      onDragLeave: () => {
        if (dragOverId === id) setDragOverId(null);
      },
      onDrop: (e: DragEvent) => {
        e.preventDefault();
        const sourceId = draggingId || e.dataTransfer.getData('text/plain');
        setDraggingId(null);
        setDragOverId(null);
        if (sourceId && sourceId !== id) {
          onDropReorder(sourceId, id);
        }
      },
      onDragEnd: () => {
        setDraggingId(null);
        setDragOverId(null);
      },
    };
  };

  return {
    draggingId,
    dragOverId,
    getDragProps,
  };
}
