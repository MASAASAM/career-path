import type { DatabaseStats, ReorderableEntity, WorkspaceData } from '../types.ts';

export interface WorkspaceResponse {
  workspace: WorkspaceData;
  stats: DatabaseStats;
}

export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const errMsg =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `リクエストに失敗しました (HTTP ${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export function fetchWorkspace(): Promise<WorkspaceResponse> {
  return apiRequest<WorkspaceResponse>('/api/workspace');
}

export function saveKvSection(key: string, value: unknown): Promise<WorkspaceResponse> {
  return apiRequest<WorkspaceResponse>(`/api/kv/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: JSON.stringify({ value }),
  });
}

export function toggleStepDone(stepId: number, completed: boolean): Promise<WorkspaceResponse> {
  return apiRequest<WorkspaceResponse>(`/api/step/${stepId}`, {
    method: 'PUT',
    body: JSON.stringify({ completed }),
  });
}

export function reorderEntitiesApi(
  entity: ReorderableEntity,
  orderedIds: string[]
): Promise<WorkspaceResponse> {
  return apiRequest<WorkspaceResponse>(`/api/reorder/${encodeURIComponent(entity)}`, {
    method: 'PUT',
    body: JSON.stringify({ orderedIds }),
  });
}
