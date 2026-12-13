/**
 * D66: one signal between the pages of the embed in this browser (the fitting room, the size peek on the product
 * page): "Forget me" was pressed. It carries nothing about the shopper and nothing is stored for it. In a browser
 * without BroadcastChannel the other pages are empty from their next load, as before.
 */
const CHANNEL = 'curtain-embed';
const FORGOTTEN = 'forgotten';

export function tellForgotten(): void {
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.postMessage(FORGOTTEN);
    channel.close();
  } catch {
    /* no BroadcastChannel */
  }
}

/** Calls `then` when another page of the embed says so; returns how to stop listening. */
export function onForgotten(then: () => void): () => void {
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (e: MessageEvent) => {
      if (e.data === FORGOTTEN) then();
    };
    return () => channel.close();
  } catch {
    return () => undefined;
  }
}
