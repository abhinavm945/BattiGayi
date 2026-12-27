type Listener = () => void;

declare global {
  // eslint-disable-next-line no-var
  var __battigayiListeners: Set<Listener> | undefined;
}

function getListeners(): Set<Listener> {
  if (!global.__battigayiListeners) {
    global.__battigayiListeners = new Set<Listener>();
  }
  return global.__battigayiListeners;
}

export function subscribeMapUpdates(listener: Listener): () => void {
  const listeners = getListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function broadcastMapUpdate() {
  const listeners = getListeners();
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore disconnected listeners
    }
  }
}
