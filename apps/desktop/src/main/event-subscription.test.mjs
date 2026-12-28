import { describe, expect, it, vi } from "vitest";

import { createEventSubscription } from "./event-subscription.mjs";

function setup(options = {}) {
  const streams = [];
  const events = [];
  const errors = [];
  const subscription = createEventSubscription({
    openStream: async (signal) => {
      const queue = new TransformStream();
      const writer = queue.writable.getWriter();
      signal.addEventListener("abort", () => writer.close().catch(() => {}));
      streams.push(writer);
      return queue.readable;
    },
    onEvent: (event) => events.push(event),
    onError: (error) => errors.push(error.message),
    shouldReconnect: () => true,
    reconnectDelay: 1,
    ...options,
  });

  return { subscription, streams, events, errors };
}

describe("event subscription", () => {
  it("opens one stream for several callers and waits for its first event", async () => {
    const { subscription, streams, events } = setup();
    let ready = false;
    const waiting = Promise.all([subscription.start(), subscription.start()]).then(() => {
      ready = true;
    });

    await vi.waitFor(() => expect(streams).toHaveLength(1));
    expect(ready).toBe(false);
    await streams[0].write("connected");
    await waiting;
    expect(events).toEqual(["connected"]);
  });

  it("keeps a new stream when the stopped one ends", async () => {
    const { subscription, streams, events } = setup();
    void subscription.start();
    await vi.waitFor(() => expect(streams).toHaveLength(1));

    subscription.stop();
    void subscription.start();
    await vi.waitFor(() => expect(streams).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 20));
    void subscription.start();

    await streams[1].write("once");
    await vi.waitFor(() => expect(events).toEqual(["once"]));
    expect(streams).toHaveLength(2);
  });

  it("reconnects after the stream breaks", async () => {
    const { subscription, streams, errors } = setup();
    void subscription.start();
    await vi.waitFor(() => expect(streams).toHaveLength(1));

    await streams[0].abort(new Error("lost"));
    await vi.waitFor(() => expect(streams).toHaveLength(2));
    expect(errors).toEqual(["lost"]);
  });

  it("does not wait forever for a silent stream", async () => {
    const { subscription } = setup({ readyTimeout: 5 });
    await subscription.start();
  });
});
